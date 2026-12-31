// Records a story's narration and the time of every spoken letter.
//   npm run voice <slug>          records it (uses ElevenLabs credits)
//   npm run voice <slug> again    records a new take even if the words didn't change
// The screen adds as=<print>: what the person said yes to. A recording can stand in line, so it is held
// against the file once more here, and nothing is recorded if the words or the voice changed meanwhile.
// It also adds over=<hash>, the take that a new one was asked for in place of, so that a run that is started
// afresh does not pay for one more, and `kept`: use what was paid for, and never charge.
// Writes public/<slug>/voice.mp3 and topics/<slug>/voice.json. Unchanged words are never
// charged twice, and what was paid for is saved before anything else is done with it (wizard/takes.ts).
// Letter times are matched to the pauses heard in the recording (needs ffmpeg).
// A script that fails `npm run script <slug>` is not recorded. Needs ELEVENLABS_API_KEY in .env.
// Right before it is charged, ElevenLabs is asked which plan it is: nothing is recorded on a free one (voice-plan.ts).
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { type Alignment, type LineTime, lineTimes, matchSound, spokenText } from "../src/story/timing";
import { pausesIn } from "./audio";
import { Memory } from "./memory";
import { dayOf, sayNext } from "./next-step";
import { type HandPost, tooOld } from "./post-rules";
import { checkScript } from "./script-rules";
import { mayRecord, type PlanChoices, planWhy, readPlan, seen } from "./voice-plan";
import { toRecord } from "./voice-print";
import { bringHome, heardIn, inPlace, keepPaid, mend, type Paid, paidFor, putInPlace, putWhole, recordAlone, soundPrint, takeRoom, takesDir } from "./wizard/takes";

const MODEL = "eleven_v4";

// `heard` is the service's own timing, kept so the match can be made again.
const timesOf = (story: Story, sound: string, heard: Alignment, model: string, of: { recorded?: string; mp3?: string }) => {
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
  const { lines, text } = timesOf(story, take, heard, paid.model, { recorded: paid.recorded, mp3 });
  putInPlace(".", slug, paid, mp3, text);
  sayTimes(story, lines);
};
// The free plan has no licence for posts, and the plan can have changed since somebody said yes.
const askPlan = async (key: string, today: string) => {
  const none = "Nothing was recorded or charged", plan = await readPlan(key).catch((e) => { throw new Error(`${(e as Error).message}. ${none}`); });
  let now: PlanChoices;
  try {
    const memory = new Memory(".");
    try {
      memory.choose(seen(memory.choices(), plan, today)); // unsaved, the recording would count as one from no paid plan
      now = memory.choices();
    } finally {
      memory.close();
    }
  } catch (e) {
    throw new Error(`Your ElevenLabs plan could not be saved: ${inOneLine(e)}. ${none}`);
  }
  if (!mayRecord(now, today)) throw new Error(`${planWhy(now) ?? "You did not say today that your ElevenLabs plan is paid"}. ${none}. Open Settings in Jauntcut, under ElevenLabs`);
};
const inOneLine = (e: unknown) => (e as Error).message.trim().replace(/\s*\n\s*/g, "; "); // the screen shows the last line of what a command said
// From the moment it is asked for it is charged for, so a Stop waits for the answer and for it to be saved. Not for
// ever: whoever sent the signal (mcp-jobs.ts) waits a little longer than this before it ends it by force.
const HOLDS = 120_000;
const holdingStop = async <T>(what: () => Promise<T>): Promise<T> => {
  let stopped = false;
  const hold = () => {
    if (stopped) return;
    stopped = true;
    console.log("Stopping once the recording that is being paid for has arrived");
    setTimeout(() => {
      console.error("the recording did not arrive in time, so there is nothing to use. ElevenLabs may have charged for it");
      process.exit(143);
    }, HOLDS).unref();
  };
  const signals = ["SIGTERM", "SIGINT", "SIGHUP"] as const;
  signals.forEach((s) => process.on(s, hold));
  try {
    return await what();
  } catch (e) {
    if (stopped) console.error((e as Error).message);
    throw e;
  } finally {
    signals.forEach((s) => process.off(s, hold));
    if (stopped) process.exit(143);
  }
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
      const { lines, text: now } = timesOf(story, mp3, old.heard ?? old.alignment, MODEL, { ...(old.recorded ? { recorded: old.recorded } : {}), ...(old.mp3 ? { mp3: inPlace(".", slug) } : {}) });
      if (now !== readFileSync(json, "utf8")) putWhole(json, now); // the same file written again would put the video out of date
      sayTimes(story, lines);
      return sayNext(slug);
    }
  }
  const { problems } = checkScript(story);
  if (problems.length) throw new Error(`the script is not ready, so nothing was recorded or charged:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const post = join("topics", slug, "post.ts"), today = new Date();
  const words: HandPost = existsSync(post) ? ((await import(pathToFileURL(resolve(post)).href)).post ?? {}) : {};
  const old = tooOld(words, dayOf(today));
  if (old.length) throw new Error(`nothing was recorded or charged: ${old[0]}`);
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
  const letGo = takeRoom(".", slug, text.length);
  process.on("exit", letGo);
  await askPlan(key, dayOf(today));
  const got = await holdingStop(async (): Promise<Paid> => {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${story.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      redirect: "error", // the key goes to no other address
      headers: { "xi-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({ text, model_id: MODEL, ...(story.language ? { language_code: story.language } : {}), voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });
    if (!res.ok) throw new Error(`voice service said ${res.status}: ${await res.text()}`);
    const answer = await res.text().catch(() => {
      throw new Error("the recording did not arrive whole, so there is nothing to use. ElevenLabs may have charged for it");
    });
    const p = { print, slug, model: MODEL, recorded: new Date().toISOString(), answer };
    console.log(`voice: ${res.headers.get("character-cost")} credits`);
    try {
      if (keepPaid(".", slug, p) === "elsewhere") console.log("The disk is full, so the recording is kept in the temporary folder. Make room soon and use it: the next try finds it there, and is not charged");
    } catch (e) {
      throw new Error(`the recording arrived and was charged, but could not be saved: ${inOneLine(e)}`);
    }
    return p;
  });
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
