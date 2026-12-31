// The screenshots of a post while it is studied, in .cache/study/<draft>/1.jpg and on. They are somebody else's
// pictures: they go as soon as the study is kept or thrown away, and at the latest a day after the last one came. Of one that is kept a
// small collage of up to four stays as the thumbnail of its style: style-thumb.ts.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { Refused } from "./types";

export const LEAST_SLIDES = 3, MOST_BYTES = 700_000; // in base64 it still fits one request
export const DRAFTS = join(".cache", "study");
const DAY = 24 * 60 * 60 * 1000;
const NAME = /^[a-z0-9]{16}$/, SLIDE = /^([1-9]\d?)\.jpg$/;
const over = new Set<string>(); // folders of posts that were kept or thrown away: a picture still on its way must not make one anew
export const isDraft = (s: unknown): s is string => typeof s === "string" && NAME.test(s);
export const newDraft = (): string => randomBytes(8).toString("hex");
export const folder = (root: string, draft: string) => {
  if (!isDraft(draft)) throw new Refused("These slides are no longer here. Add the post again");
  return join(root, DRAFTS, draft);
};
export const isOver = (root: string, draft: string): boolean => over.has(folder(root, draft));
// In order. A gap ends them, so a number always means the same slide.
export const slidesOf = (root: string, draft: string): string[] => {
  const dir = folder(root, draft), all: string[] = [];
  while (existsSync(join(dir, `${all.length + 1}.jpg`))) all.push(join(dir, `${all.length + 1}.jpg`));
  return all;
};
// By what is in it, whatever it is called: a JPEG begins and ends like this.
export const isJpeg = (b: Buffer) => b.length > 100 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b.at(-2) === 0xff && b.at(-1) === 0xd9;
export const putSlide = (root: string, draft: string, n: number, jpeg: Buffer) => {
  const dir = folder(root, draft);
  if (over.has(dir)) throw new Refused("These slides are no longer here. Add the post again");
  if (!Number.isInteger(n) || n < 1 || n > MOST_SLIDES) throw new Refused(`A post has ${MOST_SLIDES} slides at most`);
  if (jpeg.length > MOST_BYTES) throw new Refused("This picture is too large");
  if (!isJpeg(jpeg)) throw new Refused("This file is not a usable picture");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, `${n}.jpg`), jpeg, { mode: 0o600 });
};
// Puts slide `n` at place `to`, and the others close up.
export const moveSlide = (root: string, draft: string, n: number, to: number) => {
  const all = slidesOf(root, draft), order = all.map((_, i) => i + 1);
  if (!order.includes(n) || !order.includes(to)) throw new Refused("This slide was already removed. Reload the page");
  order.splice(to - 1, 0, ...order.splice(n - 1, 1));
  const aside = all.map((f) => `${f}.was`);
  all.forEach((f, i) => renameSync(f, aside[i]));
  order.forEach((was, i) => renameSync(aside[was - 1], all[i]));
};
export const dropSlide = (root: string, draft: string, n: number) => {
  const all = slidesOf(root, draft);
  if (!all[n - 1]) throw new Refused("This slide was already removed. Reload the page");
  rmSync(all[n - 1]);
  all.slice(n).forEach((f, i) => renameSync(f, all[n - 1 + i]));
};
export const dropDraft = (root: string, draft: string) => {
  const dir = folder(root, draft);
  over.add(dir);
  rmSync(dir, { recursive: true, force: true });
};
// What nobody finished. Only our own folders in there, and never through a link that leads elsewhere.
export const sweepDrafts = (root: string, now: Date) => {
  const at = join(root, DRAFTS);
  if (!existsSync(at) || realpathSync(at) !== join(realpathSync(root), DRAFTS)) return;
  for (const d of readdirSync(at, { withFileTypes: true })) {
    if (!d.isDirectory() || !NAME.test(d.name)) continue;
    const dir = join(at, d.name), last = Math.max(...[dir, ...readdirSync(dir).filter((f) => SLIDE.test(f)).map((f) => join(dir, f))].map((f) => statSync(f).mtimeMs));
    if (now.getTime() - last >= DAY) rmSync(dir, { recursive: true, force: true });
  }
};
