// What is there of a post while its style is learned, beside the slides of study-files.ts: where it is from, and the stills
// of a video. All in the same folder, .cache/study/<draft>/, and gone with it: when the style is saved or thrown away, and
// at the latest a day after the last picture came. What stays of a saved one is the small collage of style-thumb.ts.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { isShelf, linkOf, type Shelf } from "../study-rules";
import type { Kind } from "./style-thumb";
import { folder, isJpeg, isOver, slidesOf } from "./study-files";
import { Refused } from "./types";

export const MOST_SECONDS = 180, A_SECOND = 2, MOST_SEEN = 40, LEAST_STILLS = 10, STILL_BYTES = 300_000;
const MOST_CUTS = 28; // of the 40: the rest is spread evenly, so that a video of quick cuts is seen to its end
// as: what the person said it is, from the first page on. shelf: the topic they came from, for a carousel.
const POST = z.object({ site: z.enum(["youtube", "instagram"]), id: z.string().regex(/^[\w-]{5,40}$/), url: z.string(), as: z.enum(["video", "carousel", "either"]), shelf: z.string().refine(isShelf).optional() });
export type Post = { site: "youtube" | "instagram"; id: string; url: string; as: Kind; shelf?: Shelf };
export const FROM = { video: "/styles/learn/from-video", carousel: "/styles/learn/from-carousel" } as const; // where each begins
// With the topic somebody came from, which is then chosen beforehand.
export const fromSlides = (shelf?: Shelf) => `${FROM.carousel}${shelf ? `?shelf=${shelf}` : ""}`;
export const LEARN_FROM = { video: "Learn from a video", carousel: "Learn from a carousel" } as const;

const YOUTUBE = ["youtube.com", "youtu.be", "youtube-nocookie.com"], INSTAGRAM = ["instagram.com", "instagr.am"];
const notSlides = () => new Refused("This link leads to a video, not to a carousel", { go: FROM.video, label: LEARN_FROM.video });
// Which post a link leads to. Nothing is fetched: it is only read. An Instagram /p/ link can be either, and is what the person said.
export const postIn = (typed: string, as: Kind): Post => {
  const url = linkOf(typed), u = new URL(url), host = u.host.replace(/^(www|m|music)\./, ""), parts = u.pathname.split("/").filter(Boolean);
  if (YOUTUBE.includes(host)) {
    const id = host === "youtu.be" ? parts[0] : ["shorts", "embed", "live"].includes(parts[0]) ? parts[1] : parts[0] === "watch" ? u.searchParams.get("v") : undefined;
    if (!id || !/^[\w-]{11}$/.test(id)) throw new Refused("This is not a link to one YouTube video. Open the video and copy its link");
    if (as === "carousel") throw notSlides();
    return { site: "youtube", id, url: `https://www.youtube.com/watch?v=${id}`, as };
  }
  if (INSTAGRAM.includes(host)) {
    const at = parts.findIndex((p) => ["p", "reel", "reels", "tv"].includes(p)), id = at < 0 || at > 1 ? undefined : parts[at + 1];
    if (!id || !/^[\w-]{5,40}$/.test(id)) throw new Refused("This is not a link to one Instagram post. Open the post and copy its link");
    if (as === "carousel" && parts[at] !== "p") throw notSlides();
    return { site: "instagram", id, url: `https://instagram.com/${parts[at] === "p" ? "p" : "reel"}/${id}`, as };
  }
  throw new Refused(as === "video" ? "Jauntcut can open videos on YouTube and Instagram. For other videos, add a screen recording" : "Jauntcut can open carousels on Instagram. For other carousels, add screenshots");
};
// For a link that comes with screenshots, which may be to any site: only one that is certainly a video is refused.
export const refuseVideo = (link: string) => {
  try {
    postIn(link, "video");
  } catch {
    return; // of another site, and nothing can be said of it
  }
  postIn(link, "carousel");
};
// The page of the post that its own site makes for showing it elsewhere. No other address is ever put in a frame.
export const FRAMES = { youtube: "https://www.youtube-nocookie.com", instagram: "https://www.instagram.com" } as const;
export const frameOf = ({ site, id }: Post) => (site === "youtube" ? `${FRAMES.youtube}/embed/${id}?enablejsapi=1&playsinline=1&rel=0` : `${FRAMES.instagram}/p/${id}/embed/`);

const open = (root: string, draft: string) => {
  const dir = folder(root, draft);
  if (isOver(root, draft)) throw new Refused("This isn’t there any more. Start again");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
};
export const keepPost = (root: string, draft: string, post: Post) => writeFileSync(join(open(root, draft), "post.json"), JSON.stringify(post), { mode: 0o600 });
export const linkedPost = (root: string, draft: string): Post | undefined => {
  const file = join(folder(root, draft), "post.json");
  if (!existsSync(file)) return undefined;
  try {
    const post = POST.parse(JSON.parse(readFileSync(file, "utf8")));
    // "either" is from before each had its own page: what was taken of it tells, if anything was.
    const as = post.as !== "either" ? post.as : slidesOf(root, draft).length ? "carousel" : stillsOf(root, draft).length ? "video" : undefined;
    return as && ({ ...post, as } as Post);
  } catch {
    return undefined;
  }
};

// ---- the stills ----
// One for each half second of the video's own clock, in t<n>.jpg, or in t<n>c.jpg where the picture is another than before.
const NAME = /^t(\d{1,3})(c?)\.jpg$/, SLOTS = MOST_SECONDS * A_SECOND + A_SECOND;
export type Still = { file: string; n: number; at: number; cut: boolean };
export const stillsOf = (root: string, draft: string): Still[] => {
  const dir = folder(root, draft);
  if (!existsSync(dir)) return [];
  const all = readdirSync(dir).flatMap((f): Still[] => { const m = NAME.exec(f); return m ? [{ file: join(dir, f), n: Number(m[1]), at: Number(m[1]) / A_SECOND, cut: !!m[2] }] : []; });
  return all.sort((a, b) => a.n - b.n);
};
export const putStill = (root: string, draft: string, n: number, cut: boolean, jpeg: Buffer) => {
  if (!Number.isInteger(n) || n < 0 || n >= SLOTS) throw new Refused(`Videos can be up to ${MOST_SECONDS / 60} minutes long`);
  if (jpeg.length > STILL_BYTES) throw new Refused("This still is too large");
  if (!isJpeg(jpeg)) throw new Refused("This file is not a usable picture");
  const dir = open(root, draft), had = [`t${n}.jpg`, `t${n}c.jpg`].find((f) => existsSync(join(dir, f)));
  if (!had) writeFileSync(join(dir, `t${n}${cut ? "c" : ""}.jpg`), jpeg, { mode: 0o600 }); // played again, it fills only the holes
};
// Every picture of an earlier try, stills and slides. Where the post is from stays.
export const dropPictures = (root: string, draft: string) => { for (const f of [...stillsOf(root, draft).map((s) => s.file), ...slidesOf(root, draft)]) rmSync(f, { force: true }); };
const spread = <T>(all: T[], most: number): T[] => (all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.round((i * (all.length - 1)) / Math.max(1, most - 1))]));
// Those the assistant sees: the first and the last, the first one of each new picture, and between them as evenly as it goes.
export const chosen = (all: Still[], most = MOST_SEEN): Still[] => {
  const ends = all.length > 1 ? [all[0], all.at(-1)!] : all, taken = new Set([...ends, ...spread(all.filter((s) => s.cut && !ends.includes(s)), MOST_CUTS)]);
  while (taken.size < Math.min(most, all.length)) {
    // The one that is farthest from any that is taken.
    let best: Still | undefined, far = -1;
    for (const s of all) if (!taken.has(s)) { const d = Math.min(...[...taken].map((t) => Math.abs(t.n - s.n))); if (d > far) [best, far] = [s, d]; }
    taken.add(best!);
  }
  return [...taken].sort((a, b) => a.n - b.n);
};
