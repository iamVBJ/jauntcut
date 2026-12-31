// What the directions of an idea are built on: what most carousels on its shelf in Styles do, where that is on, and a few hunches, told as
// such. They are patterns and not causes. How a pattern becomes a rule is in ../study-rules.ts.
import { z } from "zod";
import type { Idea } from "../idea-rules";
import type { Memory } from "../memory";
import { countPattern, FIRST_NINE, NINE, type Shelf, shelfOf } from "../study-rules";

const NOTE = z.object({ key: z.string(), says: z.string(), seen: z.number().int(), of: z.number().int(), rule: z.boolean() });
export type Note = z.infer<typeof NOTE>;
// Kept with the directions as it was on that day. So they can still be read once a pattern is off or gone.
export const NOTED = z.object({ notes: z.array(NOTE), posts: z.number().int() });
export type Noted = z.infer<typeof NOTED>;

const HUNCHES = 3;
export const shelfFor = (idea: Pick<Idea, "kind">): Shelf => shelfOf(idea.kind ?? "story");
const asNote = ({ id, says, seen, of, rule }: { id: string; says: string; seen: number; of: number; rule: boolean }): Note => ({ key: id, says, seen, of, rule });
export const notesFor = (memory: Memory, idea: Pick<Idea, "kind">): Note[] => {
  const on = memory.patterns(shelfFor(idea)).filter((p) => !p.off), hunches = on.filter((p) => !p.rule && p.seen).sort((a, b) => b.seen - a.seen);
  return [...on.filter((p) => p.rule), ...hunches.slice(0, HUNCHES)].map(asNote);
};
export const postsOn = (memory: Memory, idea: Pick<Idea, "kind">): number => memory.studied(shelfFor(idea)).length + (shelfFor(idea) === "go" ? NINE : 0);
export const studiedFor = (memory: Memory, idea: Pick<Idea, "kind">): Noted => ({ notes: notesFor(memory, idea), posts: postsOn(memory, idea) });
// What directions from before Jauntcut counted carousels were made with.
export const firstNotes = (idea: Pick<Idea, "kind">): Noted => (shelfFor(idea) === "go" ? { notes: FIRST_NINE.map((p) => asNote({ ...p, ...countPattern(p, []) })), posts: NINE } : { notes: [], posts: 0 });
