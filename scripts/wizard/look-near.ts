// What the checks can't say: whether a picture shows anything new against the one before it, and how much of it is
// only flat colour. It is measured on the stills as they were drawn, small and in grey, and it is advice: nothing
// fails by it. The limits come from the designs there were on 2026-12-30, words not counted. From one picture to the
// next at least 32% changed in the drawn video of a capital, 40% in the drawn one of a wave, 70% in the one with
// photos, 56% in the carousel on a visa. In the first one made by a job it was 0 to 12% for seven of its 23 lines, and
// each of those looks like the line before. Flat was at most 73% of a picture in those, and 79 to 93% where that first one is empty.
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import { standing, type Post } from "./look-keep";
import { type Box, printOfStill, wordsIn } from "./still-words";

// Whether words lie across something drawn is measured by acrossIn in legible.ts, in steps of 255. In the drawn posts it
// was at most 40, where the words of the wave stand on rings from dark to pale, and 60 to 113 where they lay over a
// mason, a spire or a ledge.
export const SAME = 12, LITTLE = 30, FLAT = 76, ACROSS = 50; // percent, but for the last
const W = 108, HIGH = { story: 192, carousel: 135 }, TILE = 9, STEP = 12; // STEP: of 255 greys, less is not seen
export const greyOf = (file: string, kind: Post["kind"]): Buffer => {
  const px = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `scale=${W}:${HIGH[kind]},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1e7 });
  if (px.length !== W * HIGH[kind]) throw new Error(`${file} could not be measured`);
  return px;
};
// 1 where words stand, with a little room for their edges. The boxes are in the pixels of a frame 1080 wide.
export const maskOf = (boxes: Box[], kind: Post["kind"]): Uint8Array => {
  const m = new Uint8Array(W * HIGH[kind]), at = (n: number, max: number) => Math.min(max, Math.max(0, n));
  for (const [l, t, r, b] of boxes) for (let y = at(Math.floor(t / 10) - 2, HIGH[kind]); y < at(Math.ceil(b / 10) + 2, HIGH[kind]); y++) m.fill(1, y * W + at(Math.floor(l / 10) - 2, W), y * W + at(Math.ceil(r / 10) + 2, W));
  return m;
};
// How much of the picture is another than before, in percent, where neither has words.
export const changeOf = (a: Buffer, b: Buffer, ma?: Uint8Array, mb?: Uint8Array): number => {
  let all = 0, other = 0;
  for (let i = 0; i < a.length; i++) if (!ma?.[i] && !mb?.[i]) {
    all++;
    if (Math.abs(a[i] - b[i]) > STEP) other++;
  }
  return all ? (100 * other) / all : 100;
};
// How much of it is tiles in which nothing is drawn: one colour, or one that changes too slowly to be seen as a shape.
export const flatOf = (p: Buffer, m?: Uint8Array): number => {
  let all = 0, flat = 0;
  for (let y = 0; (y + 1) * TILE * W <= p.length; y++) for (let x = 0; x < W / TILE; x++) {
    let low = 255, high = 0, words = 0;
    for (let i = 0; i < TILE * TILE; i++) {
      const at = (y * TILE + Math.floor(i / TILE)) * W + x * TILE + (i % TILE);
      if (m?.[at]) words++;
      low = Math.min(low, p[at]);
      high = Math.max(high, p[at]);
    }
    if (words * 4 > TILE * TILE) continue;
    all++;
    if (high - low <= STEP) flat++;
  }
  return all ? (100 * flat) / all : 0;
};
const SOME = z.array(z.tuple([z.number(), z.number()])); // the number of the line, and the percent
export const NEAR = z.object({
  same: SOME, little: SOME, flat: SOME, words: z.boolean(), across: SOME.default([]),
  missing: z.array(z.number()).default([]), blind: z.array(z.number()).default([]), // lines with no still to measure, and those where it is not known what the words lie on
});
export type Near = z.infer<typeof NEAR>;
// Of the stills of the last drawing, but for those in `not`, which are of an older one. One that is missing is said,
// and costs none of the others. `words`: whether the words were left out everywhere.
// Where the drawing didn't say where they stand in this very still they are counted, which can hide a line that shows
// nothing new, and never blames one wrongly.
export const nearIn = (root: string, slug: string, { kind, count }: Pick<Post, "kind" | "count">, not: number[] = []): Near | undefined => {
  const all = standing(root, slug, { kind, count }).pictures.filter((p) => !not.includes(p.n)), told = join(root, "out", "stories", slug);
  if (!all.length) return undefined;
  const where = kind === "story" ? wordsIn(told) : {}, near: Near = { same: [], little: [], flat: [], words: true, across: [], missing: Array.from({ length: count }, (_, i) => i + 1).filter((n) => !all.some((p) => p.n === n)), blind: [] };
  let before: { n: number; px: Buffer; mask?: Uint8Array } | undefined;
  for (const { n, file } of all) {
    const at = join(root, file), px = greyOf(at, kind), own = where[n]?.still === printOfStill(at) ? where[n] : undefined, mask = own && maskOf(own.boxes, kind), flat = Math.round(flatOf(px, mask));
    if (!mask) near.words = false;
    if (flat >= FLAT) near.flat.push([n, flat]);
    if (kind === "story" && own?.across === undefined) near.blind.push(n);
    if (typeof own?.across === "number" && own.across >= ACROSS) near.across.push([n, own.across]);
    if (before?.n === n - 1) {
      const change = changeOf(before.px, px, before.mask, mask);
      if (change < LITTLE) (change < SAME ? near.same : near.little).push([n, Math.round(change)]);
    }
    before = { n, px, mask };
  }
  return near;
};
