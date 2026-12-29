// Whether words can be read where they stand, over a photo or a drawing. The picture is drawn three
// times: whole, without its letters, and the letters alone.
import { execFileSync } from "node:child_process";
import type { DrawnText } from "../src/carousel/words";
import { FPS } from "../src/lib";
import { lostPart, readable, type RGB } from "./photo-rules";

type Box = DrawnText["boxes"][number];
type Picture = { pixels: Buffer; width: number; height: number };
export type Parts = { whole: Picture; ground: Picture; letters: Picture };
const read = (file: string, width: number, height: number, each: number, how: string[]): Picture => {
  const pixels = execFileSync("ffmpeg", ["-v", "error", "-i", file, ...how, "-f", "rawvideo", "-"], { maxBuffer: width * height * 4 });
  if (pixels.length !== width * height * each) throw new Error(`${file} is the wrong size`);
  return { pixels, width, height };
};
// The letters are a file with nothing behind them: how solid it is says where they are.
export const partsOf = (whole: string, ground: string, letters: string, width: number, height: number): Parts => ({
  whole: read(whole, width, height, 3, ["-pix_fmt", "rgb24"]),
  ground: read(ground, width, height, 3, ["-pix_fmt", "rgb24"]),
  letters: read(letters, width, height, 1, ["-vf", "format=rgba,alphaextract", "-pix_fmt", "gray"]),
});
const at = ({ pixels, width }: Picture, x: number, y: number) => [...pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)] as RGB;

// The colours where a line of words stands.
const behind = (ground: Picture, { left, top, right, bottom }: Box): RGB[] => {
  const found: RGB[] = [], rise = (bottom - top) * 0.2; // empty space above and below the letters
  for (let y = Math.max(0, Math.round(top + rise)); y < Math.min(ground.height, bottom - rise); y += 3)
    for (let x = Math.max(0, Math.round(left)); x < Math.min(ground.width, right); x += 3) found.push(at(ground, x, y));
  return found;
};
// Whether most of a letter is not to be seen where it was drawn: something lies over it.
const covered = ({ whole, ground, letters }: Parts, { left, top, right, bottom }: Box, [r, g, b, solid]: [...RGB, number], size: number) => {
  let there = 0, lost = 0;
  for (let y = Math.max(0, Math.round(top)); y < Math.min(whole.height, bottom); y++)
    for (let x = Math.max(0, Math.round(left)); x < Math.min(whole.width, right); x++) {
      if (letters.pixels[y * whole.width + x] < 255 * solid * 0.6) continue; // the soft edge of a letter, or none
      there++;
      const w = at(whole, x, y), u = at(ground, x, y);
      const off = (c: RGB) => Math.max(...c.map((v, i) => Math.abs(v - u[i])));
      if (off(w) < (off([r, g, b]) * solid) / 2) lost++;
    }
  return there > 0.03 * size * size && lost > there / 2; // less than that is a full stop, or the tip of a letter
};

// `key` is the same for the same letters at every moment; `changing` is while they fade in or out.
type Timed = Omit<DrawnText, "inks"> & { inks?: (NonNullable<DrawnText["inks"]>[number] & { key?: string; changing?: boolean })[] };
export type Hard = { key: string; said: string; why: string };
export const hardIn = (texts: Timed[], parts: Parts): Hard[] =>
  texts.filter((t) => !t.hidden && !t.loose).flatMap((t) =>
    (t.inks ?? []).filter((ink) => !ink.gone && !ink.changing).flatMap(({ colour, size, boxes, key = "" }) => {
      const [r, g, b, solid] = colour, said = `"${t.text.trim()}"`;
      if (!solid) return [{ key, said, why: "is not in one plain colour, so it can't be measured" }];
      // A letter is about half as wide as it is tall.
      const letters = boxes.flatMap((box) => {
        const count = Math.max(1, Math.round((box.right - box.left) / (size / 2))), wide = (box.right - box.left) / count;
        return Array.from({ length: count }, (_, i) => ({ ...box, left: box.left + i * wide, right: box.left + (i + 1) * wide }));
      });
      const stands = letters.map((l) => behind(parts.ground, l));
      const hard = readable([r, g, b], stands.flat(), size, solid) ?? lostPart([r, g, b], stands, size, solid);
      if (hard) return [{ key, said, why: hard }];
      return letters.some((l) => covered(parts, l, colour, size)) ? [{ key, said, why: "is covered, at least in part, by something drawn over it" }] : [];
    }),
  );
export const hardToRead = (texts: DrawnText[], parts: Parts): string[] => hardIn(texts, parts).map((h) => `${h.said} ${h.why}`);

// What is on the picture and was not measured, and why.
export const notMeasured = (texts: DrawnText[]): string[] =>
  texts.flatMap((t) => (t.loose ? [`"${t.text.trim()}" is marked loose`] : t.hidden && t.inks?.some((ink) => !ink.gone && ink.boxes.length) ? [`"${t.text.trim()}" is too faint to be meant for reading`] : []));

// ---- a line of a video, measured at several moments ----
export const STEP = FPS / 2;
// Every half second, counted back from the last moment the line is whole.
export const momentsIn = (start: number, last: number): number[] =>
  Array.from({ length: Math.max(0, Math.floor((last - start) / STEP) + 1) }, (_, i) => last - i * STEP).reverse();

// `must`: words have to be readable at this very moment. It is the still, or the end of the line.
export type Moment = { f: number; texts: DrawnText[]; must?: boolean };
const SAME = 0.01, WHOLE = 0.99; // how solid
const secs = (f: number) => (f / FPS).toFixed(1);

// Judges the words at each moment, oldest first. Words that can't be read for half a second, at a moment
// that must be readable, or whenever they are there, fail. At a single moment between, they are told.
export const overTime = (moments: Moment[], hardAt: (texts: Timed[], i: number) => Hard[]) => {
  // A number that is counting says something else at each moment, so its digits don't name it.
  const seen = new Map<string, number>();
  for (const m of moments) for (const said of new Set(m.texts.map((t) => t.text))) seen.set(said, (seen.get(said) ?? 0) + 1);
  const nameOf = (said: string) => (seen.get(said) === 1 ? said.replace(/\d[\d.,]*/g, "0") : said);
  const timed = moments.map((m) => {
    const nth = new Map<string, number>();
    return m.texts.map((t): Timed => {
      const name = nameOf(t.text), n = (nth.get(name) ?? 0) + 1;
      nth.set(name, n);
      return { ...t, inks: t.inks?.map((ink, i) => ({ ...ink, key: JSON.stringify([name, n, i]) })) };
    });
  });
  const solid = timed.map((texts) => new Map(texts.flatMap((t) => (t.inks ?? []).map((ink) => [ink.key!, ink.gone ? 0 : ink.colour[3]] as const))));
  timed.forEach((texts, i) => {
    if (i === moments.length - 1) return; // nothing after it to compare with, so it is judged as it is
    for (const ink of texts.flatMap((t) => t.inks ?? [])) {
      const now = solid[i].get(ink.key!)!, next = solid[i + 1].get(ink.key!) ?? 0, before = i ? (solid[i - 1].get(ink.key!) ?? 0) : undefined;
      const held = before !== undefined && Math.abs(before - now) <= SAME;
      ink.changing = next > now + SAME || (next < now - SAME && now < WHOLE && !held);
    }
  });

  const judged = new Map<string, number[]>(), hard = new Map<string, { i: number; h: Hard }[]>();
  const add = <T,>(to: Map<string, T[]>, key: string, what: T) => void to.set(key, [...(to.get(key) ?? []), what]);
  timed.forEach((texts, i) => {
    for (const t of texts) if (!t.hidden && !t.loose) for (const ink of t.inks ?? []) if (!ink.gone && !ink.changing) add(judged, ink.key!, i);
    for (const h of hardAt(texts, i)) if (hard.get(h.key)?.at(-1)?.i !== i) add(hard, h.key, { i, h });
  });

  const fails = new Set<string>(), brief = new Set<string>(), skipped = new Set<string>();
  for (const [key, all] of hard) {
    const runs: number[][] = [];
    for (const { i } of all) if (runs.at(-1)?.at(-1) === i - 1) runs.at(-1)!.push(i); else runs.push([i]);
    const when = runs.map((r) => (r.length > 1 ? `${secs(moments[r[0]].f)} to ${secs(moments[r.at(-1)!].f)} s` : `at ${secs(moments[r[0]].f)} s`)).join(", ");
    const must = all.find(({ i }) => moments[i].must), long = runs.find((r) => moments[r.at(-1)!].f - moments[r[0]].f >= STEP);
    const { said, why } = (must ?? all.find(({ i }) => i === long?.[0]) ?? all[0]).h;
    (must || long || all.length === judged.get(key)?.length ? fails : brief).add(`${said} ${why} (${when})`);
  }
  for (const t of timed.flat()) {
    const said = `"${t.text.trim()}"`, there = (t.inks ?? []).filter((ink) => !ink.gone && ink.boxes.length && !judged.has(ink.key!));
    if (t.loose) skipped.add(`${said} is marked loose`);
    else if (there.length) skipped.add(there.some((ink) => solid.some((s) => (s.get(ink.key!) ?? 0) >= 0.3)) ? `${said} never stood still long enough to be measured` : `${said} is too faint to be meant for reading`);
  }
  return { fails: [...fails], brief: [...brief], skipped: [...skipped] };
};
