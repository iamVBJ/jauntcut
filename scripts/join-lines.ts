// Joins the recordings of all lines of a story into the voice of the whole one, and puts it in place. Costs nothing: which recording each
// line has is known already (wizard/line-takes.ts). For the two commands that record, line-voice.ts and voice.ts, with nobody else recording.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lineTimes, matchSound, spokenText } from "../src/story/timing";
import { pausesIn, writeVoiceSound } from "./audio";
import { joinCuts } from "./voice-join";
import { MODEL, toRecord } from "./voice-print";
import { loadStory } from "./wizard/files";
import { isDone, linesIn } from "./wizard/line-takes";
import { inPlace, type Joined, putKept, soundPrint } from "./wizard/takes";

export const joinLines = async (slug: string) => {
  const story = await loadStory(".", slug), all = linesIn(".", slug, story), none = all.filter((l) => !isDone(l));
  if (none.length) throw new Error(`${none.length === 1 ? `line ${none[0].n} has` : `lines ${none.map((l) => l.n).join(", ")} have`} no recording to join yet`);
  const { x, heard } = joinCuts(all.map((l) => {
    try {
      return l.joins!.cut();
    } catch (e) {
      throw new Error(`line ${l.n}: ${(e as Error).message}. Record it again`);
    }
  }));
  const joined = all.map(({ print, joins: p }): Joined => ({ print, take: p!.take, ...(p!.whole ? { line: p!.whole.line } : {}), recorded: p!.recorded }));
  const recorded = joined.map((j) => j.recorded).sort()[0], dir = mkdtempSync(join(tmpdir(), "jauntcut-join-"));
  try {
    const file = join(dir, "voice.mp3");
    writeVoiceSound(x, file);
    const sound = readFileSync(file), mp3 = soundPrint(sound), alignment = matchSound(heard, pausesIn(file)), lines = lineTimes(story.lines, alignment);
    const times = `${JSON.stringify({ text: spokenText(story.lines), voice: story.voice.id, model: MODEL, lines, alignment, heard, ...(story.language ? { language: story.language } : {}), recorded, mp3, joined })}\n`, json = join("topics", slug, "voice.json");
    if (inPlace(".", slug) === mp3 && existsSync(json) && readFileSync(json, "utf8") === times) console.log("voice: these lines are joined already");
    else putKept(".", slug, toRecord(story), sound, times, new Date(recorded));
    lines.forEach((t, i) => console.log(`${t.from.toFixed(2)}-${t.to.toFixed(2)}  ${story.lines[i].caption}`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
