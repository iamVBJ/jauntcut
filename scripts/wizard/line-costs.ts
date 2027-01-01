// What a changed text of a video costs to record: one place for Research and for Preview. A line that was recorded is used again, and
// joining the lines is free, so only what has no recording of its very words is recorded.
import type { StoryLine } from "../../src/story/timing";
import { type LineVoice, type LineVoices, lineVoices } from "./line-voices";
import type { Ctx } from "./types";
import type { Words } from "./words-shape";

export const credits = (n: number) => (n < 100 ? n : Math.round(n / 100) * 100).toLocaleString("en-GB");
// How each line of a video can be heard, looked up once for one page.
const heardOf = new WeakMap<Words, LineVoices>();
export const voicesOf = (ctx: Ctx, slug: string, w: Words) => {
  if (w.kind !== "story") return undefined;
  if (!heardOf.has(w)) heardOf.set(w, lineVoices(ctx, slug, w.it));
  return heardOf.get(w)!;
};
// Whether the video can use what was recorded of a line. One that can only be played it can't.
export const forVideo = (l: LineVoice) => !!l.src && !l.playOnly;
// What has to be recorded for the new text: only lines with no recording of these very words, and those the old recording can't be cut beside.
export const toRecord = (v: LineVoices, next: StoryLine[], prints: string[]) => {
  const kept = new Set(v.lines.filter(forVideo).map((l) => l.print)), beside = new Set(v.lines.filter((l) => !prints.includes(l.print)).flatMap((l) => l.needs?.lines ?? []).map((n) => v.lines[n - 1].print));
  return next.filter((_, i) => !kept.has(prints[i]) || beside.has(prints[i]));
};
// Said after what one line costs: the lines that have to be recorded with it.
export const alsoAgain = ({ needs }: LineVoice) => (needs ? ` So ${needs.lines.length === 1 ? "has line" : "have lines"} ${and(needs.lines.map(String))}, for about ${credits(needs.cost)} more.` : "");
const and = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
// Before the new text of line n is known, so for about the letters it has now. recorded: a recording of the whole text is in place, also one no line can be cut from.
export const changing = (v: LineVoices, n: number, recorded: boolean, where: string): string => {
  const l = v.lines[n - 1], { needs } = l, all = needs && needs.lines.length === v.lines.length - 1;
  if (!l.src && !recorded) return `${v.lines.some((x) => x.src) ? "This line is not" : "Nothing is"} recorded yet, so this is free`;
  if (all) return `All lines have to be recorded again in the ${where} step, for about ${credits(l.cost + needs.cost)} ElevenLabs credits`;
  return `${needs ? "This" : "Only this"} line has to be recorded again in the ${where} step, for about ${credits(l.cost)} ElevenLabs credits${needs ? `.${alsoAgain(l)}`.replace(/\.$/, "") : ""}`;
};
