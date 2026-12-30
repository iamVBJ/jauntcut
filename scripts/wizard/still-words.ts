// Where the words stand in each still of a story, as the drawing itself found them: out/stories/<post>/words.json, by
// line. Each entry has a print of the very still it is of, so none is ever taken for another drawing's.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { DrawnText } from "../../src/carousel/words";
import { writeWhole } from "./photo-list";

export type Box = [left: number, top: number, right: number, bottom: number]; // in the pixels of a frame 1080 wide
const WORDS = z.record(z.string(), z.object({ still: z.string(), boxes: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])),
  across: z.union([z.number(), z.literal("photo")]).optional() })); // what acrossIn in legible.ts found. A photo is not measured: it is busy by nature
export const printOfStill = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16);
export const wordsIn = (dir: string): z.infer<typeof WORDS> => {
  const file = join(dir, "words.json");
  try {
    return existsSync(file) ? (WORDS.safeParse(JSON.parse(readFileSync(file, "utf8"))).data ?? {}) : {};
  } catch {
    return {}; // not one that was written here: as if it had not said
  }
};
// Called by frames.ts after each still. A line that is drawn alone takes only its own place.
export const keepWords = (dir: string, n: number, texts: DrawnText[]) => {
  const file = join(dir, "words.json"), boxes = texts.filter((t) => !t.hidden).flatMap((t) => t.boxes.map((b): Box => [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]));
  try {
    writeWhole(file, JSON.stringify({ ...wordsIn(dir), [n]: { still: printOfStill(join(dir, `${n}.png`)), boxes } }));
  } catch { /* a line fails for how it looks and not for this: its words are then counted, and look-near.ts says so */ }
};
// Called once what is behind the words was drawn too. What can't be measured has no number, and look-near.ts says so.
export const keepAcross = (dir: string, n: number, measure: () => number | "photo" | undefined) => {
  try {
    const all = wordsIn(dir), across = measure();
    if (all[n]?.still === printOfStill(join(dir, `${n}.png`))) writeWhole(join(dir, "words.json"), JSON.stringify({ ...all, [n]: { ...all[n], across } }));
  } catch { /* as above */ }
};
