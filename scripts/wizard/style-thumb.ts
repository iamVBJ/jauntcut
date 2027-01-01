// The pictures kept for a style of your own, beside the memory in .cache/styles: never in git, in the backup, and gone with the style.
//   <id>.jpg        one picture of the post it was learned from, small. It is all that stays of them
//   <id>-drawn.jpg  an example Jauntcut drew in this style. Never one of the post it was learned from
//   <id>-as.txt     of a copy: the built-in style whose example it shows
// Which of them is shown, and what is said of it, is in style-picture.ts.
import { execFile } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { FIRST } from "../styles-first";
import { isJpeg } from "./study-files";

export type Kind = "video" | "carousel";
export const THUMBS = join(".cache", "styles");
export const KEEPS = "When you save, one of them stays as the picture of the style. All others are deleted when you save the style or not, and at the latest after one day.";
export type Which = "learned" | "drawn";
const END = { learned: ".jpg", drawn: "-drawn.jpg" } as const, AS = "-as.txt";
const OWN = /^own-[0-9a-f]{10}$/; // the ids memory.ts gives, which are never used twice
const fileOf = (root: string, id: string, end: string = END.learned) => join(root, THUMBS, `${id}${end}`);
// Only a file of its own: a link there could lead to anything on this Mac.
const there = (root: string, id: string, end: string): string | undefined => {
  try {
    return OWN.test(id) && lstatSync(fileOf(root, id, end)).isFile() ? fileOf(root, id, end) : undefined;
  } catch {
    return undefined; // it isn't there
  }
};
// One that is damaged is as good as none: another picture takes its place, never an empty tile.
export const thumbOf = (root: string, id: string, which: Which = "learned") => {
  const file = there(root, id, END[which]);
  return file && isJpeg(readFileSync(file)) ? file : undefined;
};
// Which built-in style it was copied from, if it shows the example of that one.
export const asOf = (root: string, id: string): string | undefined => {
  const file = there(root, id, AS), as = file && readFileSync(file, "utf8").trim();
  return FIRST.find((f) => f.id === as)?.id;
};

// ---- which picture ----
const W = 24, HIGH = 32, EMPTY = 10, BLACK = 20; // EMPTY: the spread of a plain screen at most, and BLACK: its grey, both of 255
export type Picture = { file: string; at: number }; // at: its second, or the number of its slide
export type Look = Picture & { spread: number; grey: number }; // spread: how much its greys differ, so how much there is to see. grey: the middle of them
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
  return { file, at, grey: mean, spread: Math.sqrt(grey.reduce((a, g) => a + (g - mean) ** 2, 0) / grey.length) };
};
// Those with something to see. One that is fading in or out has less than half of what the others have.
const clearOf = (all: Look[]): Look[] => {
  const some = all.filter((l) => l.spread > EMPTY), usual = some.map((l) => l.spread).sort((a, b) => a - b)[Math.floor(some.length / 2)], lit = all.filter((l) => l.grey > BLACK);
  return some.length ? some.filter((l) => l.spread >= usual / 2) : lit.length ? lit : all;
};
// The cover of a carousel, and of a video the first clear picture.
export const picked = (all: Look[], kind: Kind): Look | undefined => (kind === "carousel" ? all : clearOf(all))[0];

// ---- the file ----
const SIZE = { video: [368, 654], carousel: [368, 460] } as const; // more than twice what the card shows, for sharp screens
export const thumbFrom = async (pictures: Picture[], kind: Kind): Promise<Buffer> => {
  const looks: Look[] = [], [w, h] = SIZE[kind];
  for (let i = 0; i < pictures.length; i += 8) looks.push(...(await Promise.all(pictures.slice(i, i + 8).map(lookAt))).filter((l) => l !== undefined));
  const one = picked(looks, kind);
  if (!one) throw new Error("none of the pictures could be opened");
  return ffmpeg([...opened(one.file), "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1`, "-frames:v", "1", "-map_metadata", "-1", "-bitexact", "-c:v", "mjpeg", "-pix_fmt", "yuvj420p", "-q:v", "4", "-f", "image2pipe", "-"]);
};

// ---- kept with the style ----
// It never stands in the way of saving: whatever goes wrong here, the style is saved without it.
export const tryThumb = async (pictures: Picture[], kind: Kind): Promise<Buffer | undefined> => {
  if (!pictures.length) return undefined; // deleted after a day
  return thumbFrom(pictures, kind).catch((e: Error) => void console.error(`No thumbnail was made: ${e.message}`));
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
// `from` may be a built-in style, which has no pictures here: then only its name is noted.
export const copyThumb = (root: string, from: string, to: string) => {
  for (const end of Object.values(END)) { const was = there(root, from, end); if (was) inPlace(root, to, (f) => copyFileSync(was, f), end); }
  const as = FIRST.find((f) => f.id === from)?.id ?? asOf(root, from);
  if (as) inPlace(root, to, (f) => writeFileSync(f, as, { mode: 0o600 }), AS);
};
export const dropThumb = (root: string, id: string) => { if (OWN.test(id)) for (const end of [...Object.values(END), AS]) rmSync(fileOf(root, id, end), { force: true }); };
export const saidSaved = (name: string, kind: Kind, thumb: boolean) => `“${name}” is saved${thumb ? "" : ". Its picture is a cover made from its name"}. To use it, choose “Create ${kind}” in its menu`;
