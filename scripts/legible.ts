// Whether words can be read where they stand, over a photo or a drawing. The picture is drawn three
// times: whole, without its letters, and the letters alone.
import { execFileSync } from "node:child_process";
import type { DrawnText } from "../src/carousel/words";
import { FPS } from "../src/lib";
import { contrast, lostPart, readable, type RGB } from "./photo-rules";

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
// Words that can't be read as it is are told once: a panel of nearly their colour is no line through them.
const crossedOnly = (texts: Timed[], parts: Parts, hard: Hard[]) => crossedIn(texts, parts).filter((c) => !hard.some((h) => h.key === c.key && h.said === c.said));
export const allHardIn = (texts: Timed[], parts: Parts): Hard[] => {
  const hard = hardIn(texts, parts);
  return [...hard, ...crossedOnly(texts, parts, hard).filter((c) => c.sure)];
};
export const hardToRead = (texts: DrawnText[], parts: Parts): string[] => allHardIn(texts, parts).map((h) => `${h.said} ${h.why}`);

// ---- a line through the letters ----
// A thin line in the colour of the words takes up little of what is behind them, so hardIn lets it through: on the slide
// this was made for, 5 px through the last of four rows was 5% of it, and of the place of a letter less than half. So it is looked
// for by its shape: what hangs together in the ground, has nearly the ink's colour, and runs on through the letters.
// Between the feet of the letters and their tops only, so that an underline is not meant. One that CSS draws, under or
// through the words, is part of the letters and never in the ground at all.
// `sure`: it is as heavy as the strokes of the letters, and runs on past the words. Anything else may well be meant, such as
// a fine rail behind a large title or a stroke that crosses out just these words. That can't be told apart, so it is a note.
export type Crossed = Hard & { sure: boolean };
const NEAR_INK = 2, HEAVY = 0.35, HIGH = 0.72; // to 1, less is not told apart. A share of a stroke. Of the size: feet to tops
export const crossedIn = (texts: Timed[], { ground, letters }: Pick<Parts, "ground" | "letters">): Crossed[] =>
  texts.filter((t) => !t.hidden && !t.loose).flatMap((t) =>
    (t.inks ?? []).filter((ink) => !ink.gone && !ink.changing && ink.colour[3]).flatMap(({ colour: [r, g, b, solid], size, boxes, key = "" }) => {
      const found = boxes.flatMap((box) => throughRow([r, g, b], solid, size, box, ground, letters)).sort((a, z) => Number(z.sure) - Number(a.sure) || z.thick - a.thick)[0];
      return found ? [{ key, said: `"${t.text.trim()}"`, sure: found.sure, why: `has a line in nearly its own colour running through its letters, about ${Math.max(1, Math.round(found.thick))} px thick` }] : [];
    }),
  );
const throughRow = (ink: RGB, solid: number, size: number, box: Box, ground: Picture, letters: Picture) => {
  const [left, top, right, bottom] = [Math.max(0, Math.round(box.left)), Math.max(0, Math.round(box.top)), Math.min(ground.width, Math.round(box.right)), Math.min(ground.height, Math.round(box.bottom))], wide = right - left;
  const isLetter = (x: number, y: number) => letters.pixels[y * letters.width + x] >= 255 * solid * 0.6, isNear = (x: number, y: number) => contrast(at(ground, x, y), ink) < NEAR_INK;
  if (wide < 1 || bottom - top < 3) return [];
  // The feet of the letters: where, going down from the middle, most of them end. The boxes of two rows overlap, so they don't say it.
  const count = Array.from({ length: bottom - top }, (_, i) => {
    let n = 0;
    for (let x = left; x < right; x++) if (isLetter(x, top + i)) n++;
    return n;
  });
  let feet = count.length >> 1, drop = 0;
  for (let i = count.length >> 1; i < count.length - 2; i++) if (count[i] - count[i + 2] > drop) [drop, feet] = [count[i] - count[i + 2], i + 1];
  const head = Math.max(0, Math.round(feet - HIGH * size)), high = feet - head, from = top + head, strokes: number[] = [];
  if (!drop || high < 3) return [];
  for (let y = from; y < from + high; y++) for (let x = left, n = 0; x <= right; x++) {
    if (x < right && isLetter(x, y)) n++;
    else if (n) (strokes.push(n), (n = 0));
  }
  const stroke = strokes.sort((a, z) => a - z)[strokes.length >> 1], near = new Uint8Array(wide * high), out: { sure: boolean; thick: number }[] = [];
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) if (isNear(left + x, from + y)) near[y * wide + x] = 1;
  for (let s = 0; s < near.length; s++) {
    if (!near[s]) continue;
    const todo = [s], first: number[] = [], last: number[] = []; // first, last: the rows where it touches the two ends of the words
    let [x0, x1, y0, y1, all, on] = [wide, 0, high, 0, 0, 0];
    near[s] = 0;
    while (todo.length) {
      const c = todo.pop()!, x = c % wide, y = (c - x) / wide;
      all++;
      if (isLetter(left + x, from + y)) on++;
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      if (x < 3) first.push(y);
      if (x >= wide - 3) last.push(y);
      for (const [u, v] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (u >= 0 && v >= 0 && u < wide && v < high && near[v * wide + u]) (near[v * wide + u] = 0), todo.push(v * wide + u);
    }
    const long = x1 - x0 + 1, tall = y1 - y0 + 1, across = long >= Math.min(1.5 * size, Math.max(0.9 * wide, 0.5 * size)), down = !across && tall >= 0.95 * high;
    if (!(across || down) || !on || y0 >= 0.88 * high || y1 <= 0.08 * high) continue;
    const thick = all / Math.max(long, tall), past = Math.round(size / 2);
    const goesOn = (rows: number[], x: number) => x >= 0 && x < ground.width && rows.some((y) => isNear(x, from + y));
    // Down through a word nothing is crossed out, and a line that ends inside the words doesn't cross out all of them.
    const isMeant = across && long >= 0.95 * wide && !goesOn(first, left - past) && !goesOn(last, right + past);
    out.push({ thick, sure: thick >= HEAVY * stroke && !isMeant });
  }
  return out;
};
// Told to whoever designs and to whoever looks, and nothing fails by it.
export const crossedNotes = (texts: DrawnText[], parts: Parts): string[] =>
  crossedOnly(texts, parts, hardIn(texts, parts)).filter((c) => !c.sure).map((c) => `${c.said} ${c.why}. If it is meant, such as to cross the words out or as a fine line behind a title, leave it`);

// ---- words that lie across something drawn ----
// How far the picture behind one piece of text changes from one part of it to another, in steps of 255: the mean
// colour of each square as high as a line, against the middle one of them all. An even pattern has one mean colour
// everywhere, so rings and stripes stay low, and a figure or an edge that only some of the words lie on does not.
// It is no check. A halo stays in the ground, so what is within EDGE px of a letter is left out, and what shows
// between the letters counts. Something no larger than a letter or two can hide there, and is missed.
const EDGE = 14, CELL = 2;
export const acrossIn = (texts: Pick<DrawnText, "boxes" | "hidden" | "loose">[], { ground, letters }: Pick<Parts, "ground" | "letters">): number | undefined => {
  const wide = Math.floor(ground.width / CELL), high = Math.floor(ground.height / CELL), reach = EDGE / CELL;
  // The letters, made wider by EDGE on every side: first along the rows, then down.
  const near = new Uint8Array(wide * high), row = new Uint8Array(wide * high);
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) if (letters.pixels[y * CELL * letters.width + x * CELL] > 25) row.fill(1, y * wide + Math.max(0, x - reach), y * wide + Math.min(wide, x + reach + 1));
  for (let y = 0; y < high; y++) for (let up = Math.max(0, y - reach); up < Math.min(high, y + reach + 1); up++) for (let x = 0; x < wide; x++) if (row[up * wide + x]) near[y * wide + x] = 1;
  let far: number | undefined;
  for (const t of texts) {
    if (t.hidden || t.loose) continue;
    let all = 0;
    const means: RGB[] = [];
    for (const b of t.boxes) {
      const [left, top, right, bottom] = [b.left, b.top, b.right, b.bottom].map((n) => Math.round(n / CELL)), side = bottom - top, half = Math.max(1, side >> 1);
      for (let x = left; x < Math.max(left + 1, right - half); x += half) {
        const sum = [0, 0, 0];
        let seen = 0, size = 0;
        for (let v = Math.max(0, top); v < Math.min(high, bottom); v++) for (let u = Math.max(0, x); u < Math.min(wide, x + side, right); u++) {
          size++;
          if (near[v * wide + u]) continue;
          seen++;
          at(ground, u * CELL, v * CELL).forEach((c, i) => (sum[i] += c));
        }
        all++;
        if (seen && seen >= size * 0.05) means.push(sum.map((c) => c / seen) as RGB);
      }
    }
    if (!all) continue;
    if (means.length * 2 < all) return undefined; // too little is seen between its letters to say anything
    const middle = [0, 1, 2].map((i) => means.map((m) => m[i]).sort((a, b) => a - b)[means.length >> 1]);
    far = Math.max(far ?? 0, ...means.map((m) => Math.max(...m.map((c, i) => Math.abs(c - middle[i])))));
  }
  return far === undefined ? undefined : Math.round(far);
};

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
