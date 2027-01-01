// What the fact check of a text found. Whoever writes it checks it in the same go (written-check.ts), and an older text has a job for it
// (check-job.ts), which opens the sources again and holds every line against them. Its
// result stays with the job: what it cleared is asked of nobody, and what it doubts is said in its line until the line changes or a person
// says that it is right. It is bound to the very text that was read, so a line that changed since was not checked.
import { z } from "zod";
import type { Memory } from "../memory";
import { versionOf } from "../mcp-files";
import type { JobRecord } from "./types";
import { countOf, leansOn, textsBy, unitOf, type Words } from "./words-shape";

export const CHECK = "check-words";
export const CHECKING = "Checking every line against its sources";
export const isCheck = (j: { kind: string }) => j.kind === CHECK;
// key: the text it is about, see keyOf(). cleared: what need not be asked any more, each with the reason it was cleared with: another
// reason, such as another claim of the page, is asked about again. why: what is doubtful. kept: a person said that it is right as it is.
const LINE = z.strictObject({ key: z.string(), cleared: z.array(z.strictObject({ text: z.string(), why: z.string() })), why: z.string().optional(), kept: z.literal(true).optional() });
export const CHECKED = z.strictObject({ lines: z.array(LINE), left: z.array(z.number().int()) }); // left: the lines it still has to answer for
export type Line = z.infer<typeof LINE>;
export type Checked = z.infer<typeof CHECKED>;

export const unitsOf = (w: Words): number[] => [...Array.from({ length: countOf(w) }, (_, i) => i + 1), ...(w.kind === "carousel" ? [0] : [])];
// All that is read or heard of a line.
export const keyOf = (w: Words, n: number): string => {
  const u = unitOf(w, n);
  return versionOf(JSON.stringify([textsBy(w, n), u && typeof u === "object" && "caption" in u ? (u.say ?? "") : ""]));
};
export const checkedIn = (j: Pick<JobRecord, "result">): Checked | undefined => CHECKED.safeParse(j.result).data;
// The newest word on each text counts.
export const linesChecked = (memory: Memory, slug: string): Map<string, Line> => {
  const all = new Map<string, Line>();
  for (const j of memory.jobs({ slug, kind: CHECK })) for (const l of checkedIn(j)?.lines ?? []) if (!all.has(l.key)) all.set(l.key, l);
  return all;
};
export const isCleared = (memory: Memory, slug: string): ((text: string, why: string) => boolean) => {
  const all = new Set([...linesChecked(memory, slug).values()].flatMap((l) => l.cleared.map((c) => JSON.stringify([c.text, c.why]))));
  return (text, why) => all.has(JSON.stringify([text, why]));
};
// The check once offered better texts of its own, which nobody had asked for. Those that were never answered are shown no more.
export const isUnasked = (j: Pick<JobRecord, "input">) => j.input.unasked === true;
// How each line stands with it: checked, or what is doubtful, in words that a yes is given to.
export type Doubt = { n: number; text: string; why: string };
export const standsIn = (memory: Memory, slug: string, w: Words): { fine: Set<number>; doubts: Doubt[] } => {
  const all = linesChecked(memory, slug), its = unitsOf(w).flatMap((n) => { const l = all.get(keyOf(w, n)); return l ? [{ n, l }] : []; });
  return { fine: new Set(its.filter(({ l }) => !l.why).map(({ n }) => n)), doubts: its.flatMap(({ n, l }) => (l.why && !l.kept ? [{ n, text: textsBy(w, n).join("\n"), why: l.why }] : [])) };
};
// What the check found of a line goes along where the line says what it said and only the way the voice says it is new. A doubt also stays
// while a text that a page stands behind is the same as before: a slide with another title, a caption with another hashtag, a voice with a comma.
export const carryOver = (memory: Memory, slug: string, was: Words, next: Words, n: number) => {
  const spoken = (w: Words) => { const u = unitOf(w, n); return u && typeof u === "object" && "caption" in u ? (u.say ?? u.caption).replace(/\s*\[[^\]]*\]\s*/g, " ").trim() : ""; }, parts = (w: Words) => textsBy(w, n).flatMap((x) => x.split(/\n+/)).filter((x) => x.trim());
  const old = parts(was), now = parts(next), same = old.join("\n") === now.join("\n"), leans = leansOn(was, n).filter((l) => l.sort === "source"), backed = old.filter((p) => leans.some((l) => p.includes(l.was)));
  const line = linesChecked(memory, slug).get(keyOf(was, n)), key = keyOf(next, n);
  if (!line || key === line.key || !((same && spoken(was) === spoken(next)) || (line.why && (same || backed.some((p) => now.includes(p)))))) return;
  const j = memory.jobs({ slug, kind: CHECK }).find((x) => checkedIn(x)?.lines.some((l) => l.key === line.key))!, r = checkedIn(j)!;
  memory.changeJob(j.id, { result: { ...r, lines: [...r.lines.filter((l) => l.key !== key), { ...line, key }] } });
};
// A person's yes to a line that was doubted.
export const keepDoubted = (memory: Memory, slug: string, keys: string[]) => {
  for (const j of memory.jobs({ slug, kind: CHECK })) {
    const r = checkedIn(j);
    if (r?.lines.some((l) => l.why && keys.includes(l.key))) memory.changeJob(j.id, { result: { ...r, lines: r.lines.map((l) => (l.why && keys.includes(l.key) ? { ...l, kept: true as const } : l)) } });
  }
};
