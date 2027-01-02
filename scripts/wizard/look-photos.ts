// The photos of a post, as the Design step sees them: what was found for each line or slide, what was taken, and
// where each goes. That is in its name: line-3, or slide-1-2 for one that runs over two. The app gives the names, so
// nothing a stranger called a picture gets into a design. photos.json stays the only record of licence and credit.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { WIDTH } from "../../src/carousel/schema";
import { ASSISTANT } from "../assistant";
import { type Found, type Photo, shownOf, titlesFor } from "../photo-rules";
import { readJson } from "../topic-files";
import { topicDir } from "./files";
import { keepSearches, type Searches, searchesOf } from "./searches";
import { Refused } from "./types";

export const NAME = /^[a-z0-9][a-z0-9-]*$/;
export const FIND = /^(commons|pexels)-\d+$/;
const HEAVIEST = 60_000_000;
const PHOTO = z.object({ id: z.string(), title: z.string(), by: z.string(), from: z.enum(["Wikimedia Commons", "Pexels", "own"]), page: z.string(), licence: z.string(), licenceUrl: z.string(), width: z.number().positive(), height: z.number().positive(), people: z.boolean() });
const FINDS = z.record(z.string(), z.array(PHOTO.extend({ file: z.string(), thumb: z.string() })));

export const photosOf = (root: string, slug: string): Record<string, Photo> => {
  const file = join(topicDir(root, slug), "photos.json");
  if (!existsSync(file)) return {};
  let list: unknown;
  try {
    list = readJson(file);
  } catch { /* said below */ }
  const p = z.record(z.string().regex(NAME), PHOTO).safeParse(list);
  if (!p.success) throw new Refused(`The photo list of this post can’t be read, because its file was edited outside Jauntcut. Ask ${ASSISTANT.name} to repair it. It holds the credits of your photos, so do not delete it`);
  return p.data;
};
export const photoFile = (root: string, slug: string, name: string) => join(root, "public", slug, "photos", `${name}.jpg`);

// ---- what was found ----
export const findsOf = (root: string, slug: string): Record<string, Found[]> => {
  const file = join(root, ".cache", "photos", `${slug}.json`);
  if (!existsSync(file)) return {};
  try {
    return FINDS.parse(readJson(file));
  } catch {
    return {}; // as if nothing was searched yet: searching again writes it anew
  }
};
export const smallOf = (root: string, slug: string, id: string) => join(root, ".cache", "photos", slug, `${id}.jpg`);
const ownSearches = (root: string, slug: string) => join(root, ".cache", "designs", slug, "searches.json");
const readOwn = (root: string, slug: string): Searches => {
  const p = z.record(z.string().regex(/^(0|[1-9]\d*)$/), z.array(z.string())).safeParse(existsSync(ownSearches(root, slug)) ? readJson(ownSearches(root, slug)) : {});
  return p.success ? p.data : {};
};
// The person's own words first, then those handed in with the words of the post. 0: for the whole post.
export const searchesFor = (root: string, slug: string, n: number): string[] => [...new Set([...(readOwn(root, slug)[n] ?? []), ...(searchesOf(root, slug)[n] ?? [])])];
export const addSearch = (root: string, slug: string, n: number, words: string) => {
  const file = ownSearches(root, slug), all = readOwn(root, slug);
  all[n] = [words, ...(all[n] ?? []).filter((w) => w !== words)].slice(0, 8);
  mkdirSync(join(root, ".cache", "designs", slug), { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify(all));
  renameSync(`${file}.new`, file);
};
// Slides that change places take their searches along: what was typed for each, as what came with the words. Both are read at once, so that
// a list that can't be read stops it before anything has moved. What comes back writes them.
export const moveSearches = (root: string, slug: string, to: (n: number) => number) => {
  const typed = readOwn(root, slug), given = searchesOf(root, slug), moved = (s: Searches): Searches => Object.fromEntries(Object.entries(s).map(([n, words]) => [Number(n) ? to(Number(n)) : 0, words])), file = ownSearches(root, slug);
  return () => {
    if (existsSync(file)) {
      writeFileSync(`${file}.new`, JSON.stringify(moved(typed)));
      renameSync(`${file}.new`, file);
    }
    if (Object.keys(given).length) keepSearches(root, slug, moved(given));
  };
};
// The finds of a line or slide alone that have a small picture here, those of the first search first. 0: those for the whole post.
export const ownFinds = (root: string, slug: string, n: number, stops: string[] = [], finds = findsOf(root, slug)): Found[] => {
  const titles = [...searchesFor(root, slug, n).flatMap((w) => titlesFor(w, n === 0)), ...stops.map((s) => `Near ${s}`)];
  const all = titles.flatMap((t) => (Object.hasOwn(finds, t) ? shownOf(t, finds[t]) : []));
  return [...new Map(all.filter((p) => FIND.test(p.id) && existsSync(smallOf(root, slug, p.id))).map((p) => [p.id, p])).values()];
};
// What a line or slide may take: its own finds, then those for the whole post.
export const findsFor = (root: string, slug: string, n: number, stops: string[] = [], finds = findsOf(root, slug)): Found[] =>
  [...new Map([...ownFinds(root, slug, n, stops, finds), ...ownFinds(root, slug, 0, [], finds)].map((p) => [p.id, p])).values()];

// ---- what was taken ----
export type Unit = "line" | "slide";
const PLACED = /^(line|slide)-(\d+(?:-\d+)*)([a-z]*)$/;
const numbersIn = (name: string, unit: Unit): number[] => {
  const m = PLACED.exec(name);
  return m && m[1] === unit ? m[2].split("-").map(Number) : [];
};
// A name goes by the number a slide has in the design (`arts`), which it keeps when it changes places. Everything else goes by places.
export type Placed = { unit: Unit; arts: number[] };
const partsAt = (name: string, { unit, arts }: Placed): number[] => numbersIn(name, unit).flatMap((a) => (arts.includes(a) ? [arts.indexOf(a) + 1] : []));
export const placesOf = (name: string, p: Placed): number[] => partsAt(name, p).sort((a, b) => a - b);
// Photos that run on from one slide into the next, and do not with the slides as they stand: apart, or the wrong way round. at: part by part.
export const tornIn = (root: string, slug: string, p: Placed): { name: string; at: number[] }[] =>
  Object.keys(photosOf(root, slug)).map((name) => ({ name, at: partsAt(name, p) })).filter(({ at }) => at.some((n, i) => i > 0 && n !== at[i - 1] + 1));
// Never one that was used before, also by a photo that was taken off again: an older design still goes by it.
export const nameFor = (root: string, slug: string, { unit, arts }: Placed, at: number[]) => {
  const base = `${unit}-${[...new Set(at.map((n) => arts[n - 1]))].sort((a, b) => a - b).join("-")}`, on = photosOf(root, slug);
  for (let i = 0; ; i++) {
    const name = base + (i ? String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1) : "");
    if (!Object.hasOwn(on, name) && !existsSync(photoFile(root, slug, name))) return name;
  }
};
export type Taken = { name: string; photo: Photo; at: number[] }; // at: none for one that was named by hand
export const takenOf = (root: string, slug: string, p: Placed): Taken[] => Object.entries(photosOf(root, slug)).map(([name, photo]) => ({ name, photo, at: placesOf(name, p) }));
// Which lines or slides are to have a photo: all of them, but in a video with photos and drawings only those that say so.
export const forPhoto = (p: { kind: "story"; it: { lines: { photo?: true }[] }; count: number } | { kind: "carousel"; count: number }): number[] => {
  const all = Array.from({ length: p.count }, (_, i) => i + 1), said = p.kind === "story" ? all.filter((n) => p.it.lines[n - 1].photo) : [];
  return said.length ? said : all;
};
export const photosStand = (root: string, slug: string, p: Placed, need = p.arts.map((_, i) => i + 1)) => {
  const taken = takenOf(root, slug, p);
  return {
    // spare: only for lines that are drawn now, as after a change of the words.
    taken, loose: taken.filter((t) => !t.at.length), spare: taken.filter((t) => t.at.length && !t.at.some((n) => need.includes(n))), without: need.filter((n) => !taken.some((t) => t.at.includes(n))),
    // What a photo needs to be used at all. The same is asked again when it is drawn, and when the post is packed.
    wrong: taken.flatMap(({ name, photo: p }) => [
      ...(existsSync(photoFile(root, slug, name)) ? [] : [`The photo ${name} is no longer on this Mac. Choose another one`]),
      ...(p.from !== "own" && (!p.licence || !p.page || (/^CC BY/i.test(p.licence) && !p.by)) ? [`The photo ${name} has no licence or no name for the credit. Choose another one`] : []),
    ]),
  };
};

// ---- one of the person's own ----
const isPicture = (b: Buffer) => {
  const head = b.toString("latin1");
  return head.startsWith("\xff\xd8\xff") || head.startsWith("\x89PNG\r\n\x1a\n") || head.startsWith("II*\0") || head.startsWith("MM\0*") || (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") || /^ftyp(heic|heix|hevc|mif1|msf1|avif)/.test(head.slice(4, 12));
};
// A path as it is typed, or as Finder copies it: with quotes round it, or ~ for the home folder.
export const ownPicture = (typed: string): string => {
  const path = typed.trim().replace(/^(['"])(.*)\1$/, "$2").replace(/^~(?=\/)/, homedir());
  if (!isAbsolute(path)) throw new Refused("Paste the full file path. In Finder, select the picture and press Option + Command + C");
  const st = statSync(path, { throwIfNoEntry: false });
  if (!st?.isFile()) throw new Refused("No file was found there. Check the path");
  if (st.size > HEAVIEST) throw new Refused(`This photo is too large. The limit is ${HEAVIEST / 1e6} MB`);
  const head = Buffer.alloc(16), fd = openSync(path, "r");
  try {
    readSync(fd, head, 0, 16, 0);
  } finally {
    closeSync(fd);
  }
  if (!isPicture(head)) throw new Refused("This file is not a photo Jauntcut can use. Use JPEG, PNG, HEIC, WebP or TIFF");
  let sides: number[] = [];
  try {
    const said = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    sides = [...said.matchAll(/pixel(?:Width|Height): (\d+)/g)].map((m) => Number(m[1]));
  } catch { /* said below */ }
  if (sides.length !== 2) throw new Refused("This photo could not be opened. Try another one");
  if (Math.min(...sides) < WIDTH) throw new Refused(`This photo is too small: ${sides.join(" by ")} pixels. Each side needs at least ${WIDTH} pixels`);
  return path;
};
// One that was chosen in the browser comes as the letters of a JPEG. It is kept until the next one, so that the command can read it.
export const keptPicture = (root: string, slug: string, letters: string): string => {
  const picture = /^[A-Za-z0-9+/]+={0,2}$/.test(letters) ? Buffer.from(letters, "base64") : Buffer.alloc(0);
  if (!picture.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) throw new Refused("This photo did not arrive whole. Choose it again");
  const dir = join(root, ".cache", "own", slug), file = join(dir, `${createHash("sha256").update(picture).digest("hex").slice(0, 16)}.jpg`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, picture);
  return file;
};
export const searchWords = (typed: string) => {
  const words = typed.normalize("NFC").replace(/[\s\p{Cc}]+/gu, " ").replace(/^[\s-]+/, "").trim();
  if (!words) throw new Refused("First type what to search for");
  if (words.length > 80) throw new Refused("Use fewer words. The limit is 80 characters");
  return words;
};
export const textOfDesign = (root: string, slug: string, file: string) => {
  const path = join(topicDir(root, slug), file);
  return existsSync(path) ? readFileSync(path, "utf8") : undefined;
};
// The names of photos a design draws that are not on the list any more, and the one that took each place.
export const renamed = (root: string, slug: string, unit: Unit, design: string): { was: string; now: string }[] => {
  const on = Object.keys(photosOf(root, slug)), used = [...new Set([...design.matchAll(/"((?:line|slide)-\d+(?:-\d+)*[a-z]*)"/g)].map((m) => m[1]))];
  return used.filter((u) => !on.includes(u)).flatMap((was) => {
    const at = numbersIn(was, unit).join("-"), now = on.filter((o) => at && numbersIn(o, unit).join("-") === at);
    return now.length === 1 ? [{ was, now: now[0] }] : [];
  });
};
