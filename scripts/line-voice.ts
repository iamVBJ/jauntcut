// Records single lines of a story, one after the other, each kept as it arrives, or joins them into the voice of the whole one.
//   npm run line-voice <slug> as=<print>[,<print>...]           the lines, by the print of what was said yes to (voice-print.ts)
//   npm run line-voice <slug> as=<print> again over=<take>      a new take on purpose. The older one is kept
//   npm run line-voice <slug> join as=<print of the whole>      costs nothing
// Money: a line that is kept is used, and never charged twice, whoever asks for it and however often. Before each one that is charged the
// text is read again, there is room for the answer, and ElevenLabs is asked which plan it is. All of that as in voice.ts.
import type { Story } from "../src/story/schema";
import { spokenText } from "../src/story/timing";
import { joinLines } from "./join-lines";
import { dayOf } from "./next-step";
import { tooOld } from "./post-rules";
import { toRecord } from "./voice-print";
import { askPlan, inOneLine, record } from "./voice-service";
import { loadPost, loadStory } from "./wizard/files";
import { cantSay, isDone, linesIn } from "./wizard/line-takes";
import { bringHome, keepOlder, lineSounds, mend, recordAlone, takeRoom } from "./wizard/takes";

const CHANGED = "the words or the voice changed after you said yes, so nothing was recorded or charged";
let letGo = () => {};
process.on("exit", () => letGo());

const recordLines = async (slug: string, prints: string[], again: boolean, over?: string) => {
  const has = (s: Story, print: string) => linesIn(".", slug, s).find((l) => l.print === print);
  const first = await loadStory(".", slug);
  if (!prints.length || prints.some((p) => !has(first, p))) throw new Error(CHANGED);
  const old = tooOld(await loadPost(".", slug), dayOf(new Date()));
  for (const [i, print] of prints.entries()) {
    const story = await loadStory(".", slug), l = has(story, print), name = l && `line ${l.n}`;
    if (!l) throw new Error("the words or the voice changed in between, so the lines that were left were not recorded or charged");
    if (again ? l.take !== over : isDone(l)) {
      console.log(`${name} is recorded already; nothing is charged`);
      continue;
    }
    const why = cantSay(l.line, story.language);
    if (why) throw new Error(`${name}: ${why}. Nothing was recorded or charged for it`);
    if (old.length) throw new Error(`nothing was recorded or charged: ${old[0]}`);
    const key = process.env.ELEVENLABS_API_KEY, today = new Date();
    if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
    console.log(`Recording ${name} (${i + 1} of ${prints.length})`);
    const text = spokenText([l.line]);
    letGo = takeRoom(".", slug, text.length);
    keepOlder(".", slug, print);
    await askPlan(key, dayOf(today));
    const p = await record(key, slug, story, text, { print, line: true });
    letGo();
    lineSounds(".", slug);
    const now = has(story, print);
    if (now?.wrong) throw new Error(`the recording of ${name} arrived and is kept, but can't be used: ${now.wrong}`);
    console.log(`${name} is recorded and kept (${p.recorded})`);
  }
};

(async () => {
  const [slug, ...rest] = process.argv.slice(2), given = (name: string) => rest.find((r) => r.startsWith(name))?.slice(name.length), as = given("as="), over = given("over=");
  const joins = rest.includes("join"), again = rest.includes("again"), prints = as?.split(",") ?? [];
  if (!slug || !as || rest.some((r) => !/^(join|again|as=[0-9a-f,]+|over=[0-9a-f]+)$/.test(r)) || (joins && again) || (again && (!over || prints.length !== 1))) throw new Error("usage: npm run line-voice <slug> as=<print>[,<print>...] [again over=<take>], or <slug> join as=<print>");
  const story = await loadStory(".", slug);
  if (joins && as !== toRecord(story)) throw new Error("the words or the voice changed after you asked for this, so nothing was joined");
  for (const s of [process.stdout, process.stderr]) s.on("error", () => undefined); // whoever started this may be gone, and it still has to finish
  recordAlone(".", slug);
  for (const print of joins ? [as] : prints) bringHome(".", slug, print);
  lineSounds(".", slug);
  mend(".", slug);
  try {
    await (joins ? joinLines(slug) : recordLines(slug, [...new Set(prints)], again, over));
  } catch (e) {
    throw joins ? new Error(`the lines could not be joined: ${inOneLine(e)}`) : e;
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
