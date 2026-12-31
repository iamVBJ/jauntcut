// The pictures kept for a style of your own, beside the memory in .cache/styles: never in git, in the backup, and gone with the style.
//   <id>.jpg        the collage: up to four pictures of the post it was learned from, chosen here. It is all that stays of them
//   <id>-mine.jpg   the picture you put in its place
//   <id>-drawn.jpg  an example Jauntcut drew in this style. Never one of the post it was learned from
//   <id>-as.txt     of a copy: the built-in style whose example it shows
// Which of them is shown, and what is said of it, is in style-picture.ts.
import { execFile } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { FIRST } from "../styles-first";
import { isJpeg } from "./study-files";
import { Refused } from "./types";

export type Kind = "video" | "carousel";
export const THUMBS = join(".cache", "styles");
export const KEEPS = "When you save, up to four of them stay as the thumbnail of the style. All others are deleted when you save the style or not, and at the latest after one day.";
export type Which = "collage" | "mine" | "drawn";
const END = { collage: ".jpg", mine: "-mine.jpg", drawn: "-drawn.jpg" } as const, AS = "-as.txt";
const OWN = /^own-[0-9a-f]{10}$/; // the ids memory.ts gives, which are never used twice
const fileOf = (root: string, id: string, end: string = END.collage) => join(root, THUMBS, `${id}${end}`);
// Only a file of its own: a link there could lead to anything on this Mac.
const there = (root: string, id: string, end: string): string | undefined => {
  try {
    return OWN.test(id) && lstatSync(fileOf(root, id, end)).isFile() ? fileOf(root, id, end) : undefined;
  } catch {
    return undefined; // it isn't there
  }
};
// One that is damaged is as good as none: another picture takes its place, never an empty tile.
export const thumbOf = (root: string, id: string, which: Which = "collage") => {
  const file = there(root, id, END[which]);
  return file && isJpeg(readFileSync(file)) ? file : undefined;
};
// Which built-in style it was copied from, if it shows the example of that one.
export const asOf = (root: string, id: string): string | undefined => {
  const file = there(root, id, AS), as = file && readFileSync(file, "utf8").trim();
  return FIRST.find((f) => f.id === as)?.id;
};

// ---- which pictures ----
const MOST = 4, W = 24, HIGH = 32, SAME = 0.05, EMPTY = 10, BLACK = 20; // SAME: how far two are apart at most to be alike, 0 to 1. EMPTY: the spread of a plain screen at most, and BLACK: its grey, both of 255
export type Picture = { file: string; at: number }; // at: its second, or the number of its slide
export type Look = Picture & { px: Buffer; spread: number; grey: number }; // spread: how much its greys differ, so how much there is to see. grey: the middle of them
const run = promisify(execFile);
const ffmpeg = async (args: string[]) => (await run("ffmpeg", ["-v", "error", ...args], { encoding: "buffer", maxBuffer: 1e8, timeout: 30_000 })).stdout;
const opened = (file: string) => ["-f", "jpeg_pipe", "-i", file]; // read as a JPEG and nothing else, whatever a stranger put in it
// Small, and only the middle of it: names, buttons and black bars stand at the edges, and are alike in every picture.
const lookAt = async ({ file, at }: Picture): Promise<Look | undefined> => {
  const px = await ffmpeg([...opened(file), "-vf", `crop=iw*0.8:ih*0.6,scale=${W}:${HIGH}:flags=area`, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") throw new Error("ffmpeg is missing");
    return undefined; // this one doesn't open: the others may
  });
  if (px?.length !== W * HIGH * 3) return undefined;
  const grey = Array.from({ length: W * HIGH }, (_, i) => px[i * 3] * 0.3 + px[i * 3 + 1] * 0.6 + px[i * 3 + 2] * 0.1), mean = grey.reduce((a, b) => a + b) / grey.length;
  return { file, at, px, grey: mean, spread: Math.sqrt(grey.reduce((a, g) => a + (g - mean) ** 2, 0) / grey.length) };
};
const apart = (a: Look, b: Look) => { let n = 0; for (let i = 0; i < a.px.length; i++) n += Math.abs(a.px[i] - b.px[i]); return n / a.px.length / 255; };
// Those with something to see. One that is fading in or out has less than half of what the others have.
const clearOf = (all: Look[]): Look[] => {
  const some = all.filter((l) => l.spread > EMPTY), usual = some.map((l) => l.spread).sort((a, b) => a - b)[Math.floor(some.length / 2)], lit = all.filter((l) => l.grey > BLACK);
  return some.length ? some.filter((l) => l.spread >= usual / 2) : lit.length ? lit : all;
};
// The first clear one of a video, or the cover, then those that differ most: of a video one from each third first, so that they are spread over it.
export const picked = (all: Look[], kind: Kind): Look[] => {
  const from = clearOf(all), first = kind === "carousel" ? all[0] : from[0];
  if (!first) return [];
  const taken = [first], add = (some: Look[]) => {
    let best: Look | undefined, far = SAME;
    for (const l of some) { const d = Math.min(...taken.map((t) => apart(l, t))); if (d > far) [best, far] = [l, d]; }
    if (best) taken.push(best);
    return !!best;
  };
  const third = (from.at(-1)!.at - first.at) / 3;
  if (kind === "video") for (const n of [0, 1, 2]) add(from.filter((l) => l.at > first.at + n * third && l.at <= first.at + (n + 1) * third));
  while (taken.length < MOST && add(from));
  return taken.sort((a, b) => a.at - b.at);
};

// ---- the collage ----
const SIZE = { video: [368, 654], carousel: [368, 460] } as const, ROW = { video: 170, carousel: 120 } as const, GAP = 4; // twice what the card shows, for sharp screens
type Box = { x: number; y: number; w: number; h: number };
// The first is large, and the others stand in a row below it. Two share the height.
const boxesFor = (n: number, kind: Kind): Box[] => {
  const [w, h] = SIZE[kind], low = n === 2 ? (h - GAP) / 2 : ROW[kind], small = (w - GAP * (n - 2)) / (n - 1);
  return n === 1 ? [{ x: 0, y: 0, w, h }] : [{ x: 0, y: 0, w, h: h - GAP - low }, ...Array.from({ length: n - 1 }, (_, i) => ({ x: i * (small + GAP), y: h - low, w: small, h: low }))];
};
export const collageOf = async (pictures: Picture[], kind: Kind): Promise<Buffer> => {
  const looks: Look[] = [];
  for (let i = 0; i < pictures.length; i += 8) looks.push(...(await Promise.all(pictures.slice(i, i + 8).map(lookAt))).filter((l) => l !== undefined));
  const some = picked(looks, kind), boxes = boxesFor(some.length, kind);
  if (!some.length) throw new Error("none of the pictures could be opened");
  const parts = boxes.map(({ w, h }, i) => `[${i}:v]scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1,format=gbrp[p${i}]`);
  const whole = some.length === 1 ? "[p0]null[all]" : `${boxes.map((_, i) => `[p${i}]`).join("")}xstack=inputs=${boxes.length}:layout=${boxes.map(({ x, y }) => `${x}_${y}`).join("|")}:fill=white[all]`;
  return ffmpeg([...some.flatMap((l) => opened(l.file)), "-filter_complex", [...parts, whole].join(";"), "-map", "[all]", "-frames:v", "1", "-map_metadata", "-1", "-bitexact", "-c:v", "mjpeg", "-pix_fmt", "yuvj420p", "-q:v", "4", "-f", "image2pipe", "-"]);
};

// ---- kept with the style ----
// It never stands in the way of saving: whatever goes wrong here, the style is saved without it.
export const tryCollage = async (pictures: Picture[], kind: Kind): Promise<Buffer | undefined> => {
  if (!pictures.length) return undefined; // deleted after a day
  return collageOf(pictures, kind).catch((e: Error) => void console.error(`No thumbnail was made: ${e.message}`));
};
const inPlace = (root: string, id: string, write: (file: string) => void, end?: string): boolean => {
  const file = fileOf(root, id, end), part = `${file}.part`;
  try {
    mkdirSync(join(root, THUMBS), { recursive: true, mode: 0o700 });
    write(part);
    renameSync(part, file);
    return true;
  } catch (e) {
    console.error(`The thumbnail could not be saved: ${(e as Error).message}`);
    try { rmSync(part, { force: true }); } catch { /* there is no folder it could be in */ }
    return false;
  }
};
export const keepThumb = (root: string, id: string, jpeg: Buffer | undefined): boolean => !!jpeg && inPlace(root, id, (f) => writeFileSync(f, jpeg, { mode: 0o600 }));
// The picture you chose, cut to the shape of the shelf and small, with nothing that was saved in it.
export const keepMine = async (root: string, id: string, jpeg: Buffer, kind: Kind) => {
  if (!OWN.test(id)) throw new Refused("A built-in style keeps its picture. Make a copy and change that");
  const bad = () => new Refused("This file is not a usable picture");
  if (!isJpeg(jpeg)) throw bad();
  const dir = mkdtempSync(join(tmpdir(), "picture-")), file = join(dir, "1.jpg");
  try {
    writeFileSync(file, jpeg, { mode: 0o600 });
    const small = await collageOf([{ file, at: 0 }], kind).catch((e: Error) => { throw /ffmpeg is missing/.test(e.message) ? e : bad(); });
    if (!inPlace(root, id, (f) => writeFileSync(f, small, { mode: 0o600 }), END.mine)) throw new Refused("The picture could not be saved");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
export const dropMine = (root: string, id: string) => { if (OWN.test(id)) rmSync(fileOf(root, id, END.mine), { force: true }); };
// `from` may be a built-in style, which has no pictures here: then only its name is noted.
export const copyThumb = (root: string, from: string, to: string) => {
  for (const end of Object.values(END)) { const was = there(root, from, end); if (was) inPlace(root, to, (f) => copyFileSync(was, f), end); }
  const as = FIRST.find((f) => f.id === from)?.id ?? asOf(root, from);
  if (as) inPlace(root, to, (f) => writeFileSync(f, as, { mode: 0o600 }), AS);
};
export const dropThumb = (root: string, id: string) => { if (OWN.test(id)) for (const end of [...Object.values(END), AS]) rmSync(fileOf(root, id, end), { force: true }); };
export const saidSaved = (name: string, kind: Kind, thumb: boolean) => `“${name}” is saved${thumb ? "" : ". Its picture is a cover made from its name"}. Press “Use for my next ${kind}” to use it`;
