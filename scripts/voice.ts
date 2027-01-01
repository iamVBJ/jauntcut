// Records a story's narration and the time of every spoken letter.
//   npm run voice <slug>          records it (uses ElevenLabs credits)
//   npm run voice <slug> again    records a new take even if the words didn't change
// The screen adds as=<print>: what the person said yes to. A recording can stand in line, so it is held
// against the file once more here, and nothing is recorded if the words or the voice changed meanwhile.
// It also adds over=<hash>, the take that a new one was asked for in place of, so that a run that is started
// afresh does not pay for one more, and `kept`: use what was paid for, and never charge.
// Writes public/<slug>/voice.mp3 and topics/<slug>/voice.json. Unchanged words are never
// charged twice, also when they were changed and changed back: a recording of all of them that is kept is put
// back in place, and else, if every line has one, the lines are joined (join-lines.ts). With `again` neither is done.
// What was paid for is saved before anything else is done with it (wizard/takes.ts).
// Letter times are matched to the pauses heard in the recording (needs ffmpeg).
// A script that fails `npm run script <slug>` is not recorded. Needs ELEVENLABS_API_KEY in .env.
// Right before it is charged, ElevenLabs is asked which plan it is: nothing is recorded on a free one (voice-service.ts).
// One line on its own, and lines joined into a whole recording: line-voice.ts.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { type Alignment, type LineTime, lineTimes, matchSound, spokenText } from "../src/story/timing";
import { pausesIn } from "./audio";
import { joinLines } from "./join-lines";
import { dayOf, sayNext } from "./next-step";
import { type HandPost, tooOld } from "./post-rules";
import { checkScript } from "./script-rules";
import { MODEL, toRecord } from "./voice-print";
import { askPlan, inOneLine, record } from "./voice-service";
import { isDone, keptWhole, linesIn } from "./wizard/line-takes";
import { bringHome, heardIn, inPlace, mend, type Paid, paidFor, putInPlace, putKept, putWhole, recordAlone, soundPrint, takeRoom, takesDir } from "./wizard/takes";

// `heard` is the service's own timing, kept so the match can be made again.
const timesOf = (story: Story, sound: string, heard: Alignment, model: string, of: { recorded?: string; mp3?: string; language?: string; joined?: unknown }) => {
  const alignment = matchSound(heard, pausesIn(sound));
  const lines = lineTimes(story.lines, alignment); // throws if the timings don't match the words
  return { lines, text: JSON.stringify({ text: spokenText(story.lines), voice: story.voice.id, model, lines, alignment, heard, ...of }) + "\n" };
};
const sayTimes = (story: Story, lines: LineTime[]) => lines.forEach((t, i) => console.log(`${t.from.toFixed(2)}-${t.to.toFixed(2)}  ${story.lines[i].caption}`));
// From the answer that is kept, so it can be done again after any failure and costs nothing.
const use = (story: Story, slug: string, paid: Paid) => {
  const { sound, heard } = heardIn(paid), mp3 = soundPrint(sound), take = join(takesDir(".", slug), `${mp3}.mp3`);
  lineTimes(story.lines, heard);
  if (!existsSync(take)) putWhole(take, sound, new Date(paid.recorded));
  const { lines, text } = timesOf(story, take, heard, paid.model, { ...(story.language ? { language: story.language } : {}), recorded: paid.recorded, mp3 });
  putInPlace(".", slug, paid, mp3, text);
  sayTimes(story, lines);
};

(async () => {
  const [slug, ...rest] = process.argv.slice(2), again = rest.includes("again"), given = (name: string) => rest.find((r) => r.startsWith(name))?.slice(name.length), agreed = given("as="), over = given("over=");
  if (!slug || rest.some((r) => !/^(again|kept|as=.*|over=.*)$/.test(r))) throw new Error("usage: npm run voice <slug> [again]");
  const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story };
  if (agreed !== undefined && agreed !== toRecord(story)) throw new Error("the words or the voice changed after you said yes, so nothing was recorded or charged");
  for (const s of [process.stdout, process.stderr]) s.on("error", () => undefined); // whoever started this may be gone, and it still has to finish
  recordAlone(".", slug);
  const print = toRecord(story);
  bringHome(".", slug, print);
  if (mend(".", slug).includes(print)) {
    console.log("voice: the last recording was stopped just before it was in place; it is now, and nothing is charged");
    return sayNext(slug);
  }
  const paid = paidFor(".", slug, print);
  if (paid) {
    console.log("voice: these words were recorded and paid for already; that recording is used, and nothing is charged");
    try {
      use(story, slug, paid);
    } catch (e) {
      throw new Error(`the recording that was paid for could not be put in place: ${inOneLine(e)}. It is kept in ${join("topics", slug, "takes", `paid-${print}.json`)}, and nothing was charged this time`);
    }
    return sayNext(slug);
  }
  if (rest.includes("kept")) throw new Error("the recording that was paid for is not there any more, so nothing was recorded or charged");
  const text = spokenText(story.lines);
  const mp3 = join("public", slug, "voice.mp3");
  const json = join("topics", slug, "voice.json");
  if ((!again || (over !== undefined && over !== inPlace(".", slug))) && existsSync(mp3) && existsSync(json)) {
    const old = JSON.parse(readFileSync(json, "utf8"));
    if (old.text === text && old.voice === story.voice.id && old.model === MODEL) {
      console.log("voice: words unchanged, nothing recorded or charged; timing matched to the sound again");
      // A recording from before there were hashes stays without one: nothing says which sound its times are of.
      const { lines, text: now } = timesOf(story, mp3, old.heard ?? old.alignment, MODEL, { ...(old.language ? { language: old.language } : {}), ...(old.recorded ? { recorded: old.recorded } : {}), ...(old.mp3 ? { mp3: inPlace(".", slug) } : {}), ...(old.joined ? { joined: old.joined } : {}) });
      if (now !== readFileSync(json, "utf8")) putWhole(json, now); // the same file written again would put the video out of date
      sayTimes(story, lines);
      return sayNext(slug);
    }
  }
  const before = again ? undefined : keptWhole(".", slug, story);
  if (before) {
    console.log("voice: a recording of these words is kept from before; it is used again, and nothing is charged");
    const { recorded, take, language, joined } = before, { lines, text: times, sound } = before.open((file) => ({ sound: readFileSync(file), ...timesOf(story, file, before.heard ?? before.alignment, MODEL, { ...(story.language ? { language } : {}), recorded, mp3: take, ...(joined ? { joined } : {}) }) }));
    putKept(".", slug, print, sound, times, new Date(recorded));
    sayTimes(story, lines);
    return sayNext(slug);
  }
  const { problems } = checkScript(story);
  if (problems.length) throw new Error(`the script is not ready, so nothing was recorded or charged:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const post = join("topics", slug, "post.ts"), today = new Date();
  const words: HandPost = existsSync(post) ? ((await import(pathToFileURL(resolve(post)).href)).post ?? {}) : {};
  const old = tooOld(words, dayOf(today));
  if (old.length) throw new Error(`nothing was recorded or charged: ${old[0]}`);
  if (!again && linesIn(".", slug, story).every(isDone)) {
    console.log("voice: every line is recorded already; they are joined, and nothing is charged");
    try {
      await joinLines(slug);
    } catch (e) {
      throw new Error(`the lines could not be joined: ${inOneLine(e)}. Nothing was recorded or charged. With “again” the whole text is recorded, which is charged`);
    }
    return sayNext(slug);
  }
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
  const letGo = takeRoom(".", slug, text.length);
  process.on("exit", letGo);
  await askPlan(key, dayOf(today));
  const got = await record(key, slug, story, text, { print, lines: story.lines.map((l) => spokenText([l])) });
  try {
    use(story, slug, got);
  } catch (e) {
    throw new Error(`the recording arrived and is kept, but could not be put in place: ${inOneLine(e)}. The next try uses it, and is not charged`);
  }
  await sayNext(slug);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
