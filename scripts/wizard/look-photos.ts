// The photos of a post, as the Look step sees them: what was found for each line or slide, what was taken, and
// where each goes. That is in its name: line-3, or slide-1-2 for one that runs over two. The app gives the names, so
// nothing a stranger called a picture gets into a design. photos.json stays the only record of licence and credit.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { z } from "zod";
import { WIDTH } from "../../src/carousel/schema";
import { type Found, type Photo, shownOf, titlesFor } from "../photo-rules";
import { readJson } from "../topic-files";
import { topicDir } from "./files";
import { type Searches, searchesOf } from "./searches";
import { Refused } from "./types";

export const NAME = /^[a-z0-9][a-z0-9-]*$/;
export const FIND = /^(commons|pexels)-\d+$/;
const HEAVIEST = 60_000_000;
const PHOTO = z.object({ id: z.string(), title: z.string(), by: z.string(), from: z.enum(["Wikimedia Commons", "Pexels", "own"]), page: z.string(), licence: z.string(), licenceUrl: z.string(), width: z.number().positive(), height: z.number().positive(), people: z.boolean() });
const FINDS = z.record(z.string(), z.array(PHOTO.extend({ file: z.string(), thumb: z.string() })));

export const photosOf = (root: string, slug: string): Record<string, Photo> => {
  const file = join(topicDir(root, slug), "photos.json");
  if (!existsSync(file)) return {};
  const p = z.record(z.string().regex(NAME), PHOTO).safeParse(readJson(file));
  if (!p.success) throw new Refused("The list of photos of this post can’t be read: topics/…/photos.json was changed by hand");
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
export const placesOf = (name: string, unit: Unit): number[] => {
  const m = PLACED.exec(name);
  return m && m[1] === unit ? m[2].split("-").map(Number) : [];
};
// Never one that was used before, also by a photo that was taken off again: an older design still goes by it.
export const nameFor = (root: string, slug: string, unit: Unit, at: number[]) => {
  const base = `${unit}-${[...new Set(at)].sort((a, b) => a - b).join("-")}`, on = photosOf(root, slug);
  for (let i = 0; ; i++) {
    const name = base + (i ? String.fromCharCode(97 + (i % 26)).repeat(Math.floor(i / 26) + 1) : "");
    if (!Object.hasOwn(on, name) && !existsSync(photoFile(root, slug, name))) return name;
  }
};
export type Taken = { name: string; photo: Photo; at: number[] }; // at: none for one that was named by hand
export const takenOf = (root: string, slug: string, unit: Unit, count: number): Taken[] =>
  Object.entries(photosOf(root, slug)).map(([name, photo]) => ({ name, photo, at: placesOf(name, unit).filter((n) => n >= 1 && n <= count) }));
// Which lines or slides are to have a photo: all of them, but in a video with photos and drawings only those that say so.
export const forPhoto = (p: { kind: "story"; it: { lines: { photo?: true }[] }; count: number } | { kind: "carousel"; count: number }): number[] => {
  const all = Array.from({ length: p.count }, (_, i) => i + 1), said = p.kind === "story" ? all.filter((n) => p.it.lines[n - 1].photo) : [];
  return said.length ? said : all;
};
export const photosStand = (root: string, slug: string, unit: Unit, count: number, need = Array.from({ length: count }, (_, i) => i + 1)) => {
  const taken = takenOf(root, slug, unit, count);
  return {
    // spare: only for lines that are drawn now, as after a change of the words.
    taken, loose: taken.filter((t) => !t.at.length), spare: taken.filter((t) => t.at.length && !t.at.some((n) => need.includes(n))), without: need.filter((n) => !taken.some((t) => t.at.includes(n))),
    // What a photo needs to be used at all. The same is asked again when it is drawn, and when the post is packed.
    wrong: taken.flatMap(({ name, photo: p }) => [
      ...(existsSync(photoFile(root, slug, name)) ? [] : [`The picture ${name} is gone from this Mac: swap it for another`]),
      ...(p.from !== "own" && (!p.licence || !p.page || (/^CC BY/i.test(p.licence) && !p.by)) ? [`The photo ${name} has no licence or name to credit: swap it for another`] : []),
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
  if (!isAbsolute(path)) throw new Refused("Give the whole path of the file. In Finder, click the picture with the right button, hold the Option key and choose Copy as Pathname");
  const st = statSync(path, { throwIfNoEntry: false });
  if (!st?.isFile()) throw new Refused("There is no such file");
  if (st.size > HEAVIEST) throw new Refused(`This file is over ${HEAVIEST / 1e6} MB`);
  const head = Buffer.alloc(16), fd = openSync(path, "r");
  try {
    readSync(fd, head, 0, 16, 0);
  } finally {
    closeSync(fd);
  }
  if (!isPicture(head)) throw new Refused("This file is not a picture. JPEG, PNG, HEIC, WebP and TIFF can be used");
  let sides: number[] = [];
  try {
    const said = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", path], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    sides = [...said.matchAll(/pixel(?:Width|Height): (\d+)/g)].map((m) => Number(m[1]));
  } catch { /* said below */ }
  if (sides.length !== 2) throw new Refused("This picture can’t be opened");
  if (Math.min(...sides) < WIDTH) throw new Refused(`This picture is ${sides.join(" by ")}. It needs at least ${WIDTH} each way, or it would look soft`);
  return path;
};
export const searchWords = (typed: string) => {
  const words = typed.normalize("NFC").replace(/[\s\p{Cc}]+/gu, " ").replace(/^[\s-]+/, "").trim();
  if (!words) throw new Refused("Say what to look for");
  if (words.length > 80) throw new Refused("Use fewer words: up to 80 letters");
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
    const at = placesOf(was, unit).join("-"), now = on.filter((o) => at && placesOf(o, unit).join("-") === at);
    return now.length === 1 ? [{ was, now: now[0] }] : [];
  });
};
