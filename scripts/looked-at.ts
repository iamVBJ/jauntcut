// The slides of a drawing that was not exported, to be looked at: out/carousels/<post>/look/slide-1.jpg and so on, and in
// failed.txt what was wrong with it. They are never what is posted. Those are 1.jpg and so on, one folder further
// up, and nothing that packs or posts looks in here.
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { list } from "./topic-files";

export const lookedDir = (slug: string) => join("out", "carousels", slug, "look");
export const lookedFile = (slug: string, n: number) => join(lookedDir(slug), `slide-${n}.jpg`);
export const lookedFailed = (slug: string) => join(lookedDir(slug), "failed.txt");
export const lookedSlides = (root: string, slug: string) =>
  list(join(root, lookedDir(slug))).flatMap((f) => {
    const n = Number(/^slide-(\d+)\.jpg$/.exec(f)?.[1]), file = n ? lookedFile(slug, n) : "", made = n ? statSync(join(root, file), { throwIfNoEntry: false })?.mtimeMs : undefined;
    return made === undefined ? [] : [{ n, file, made }];
  }).sort((a, b) => a.n - b.n);
const asLines = (all: string[]) => all.map((f) => `${f.replace(/\s*\n\s*/g, " ")}\n`).join("");
// What was seen in a drawing and may be meant: no fault, and still to be looked at. Beside the pictures, exported or not.
export const notedFile = (dir: string) => join(dir, "noted.txt");
export const keepNoted = (dir: string, notes: string[], began: Date) => {
  rmSync(notedFile(dir), { force: true });
  if (!notes.length) return;
  writeFileSync(notedFile(dir), asLines(notes));
  utimesSync(notedFile(dir), began, began);
};
// Takes the pictures out of `tmp`, in the same folder as the others, so that all of them change place at once. `began`: a
// change made from then on may not be in them.
export const keepLooked = (root: string, slug: string, tmp: string, slides: { n: number; file: string }[], failed: string[], began: Date) => {
  const from = join(tmp, "look"), to = join(root, lookedDir(slug));
  mkdirSync(from, { recursive: true });
  for (const { n, file } of slides) renameSync(file, join(from, `slide-${n}.jpg`));
  writeFileSync(join(from, "failed.txt"), asLines(failed));
  for (const f of readdirSync(from)) utimesSync(join(from, f), began, began);
  rmSync(to, { recursive: true, force: true });
  renameSync(from, to);
};
export const dropLooked = (slug: string) => rmSync(lookedDir(slug), { recursive: true, force: true });
