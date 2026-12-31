// A video's caption: what it has to credit, and all that is wrong with it. The rules are those packing goes
// by (post-rules.ts and post-files.ts), asked before the video is made instead of after.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { creditLines, type Photo } from "../../src/photos";
import { borderCredits, type Borders } from "../../src/story/borders";
import type { Story } from "../../src/story/schema";
import { borrowed } from "../../src/story/sound";
import { checkPost, type HandPost, type VideoFacts } from "../post-rules";
import { onlyDrawn } from "../script-rules";
import { readJson } from "../topic-files";

export const CATEGORIES = ["travel", "education"] as const;
export const Proposal = z.object({ caption: z.string().trim().min(1).max(2200), youtubeTitle: z.string().trim().max(100).optional(), category: z.enum(CATEGORIES).optional() });
export type Proposal = z.infer<typeof Proposal>;

type Credit = { line: string; parts: string[] }; // parts: what has to be in the caption, letter for letter
// What has to be said of a map with country borders.
export const borderLines = (root: string, slug: string): string[] => {
  const file = join(root, "topics", slug, "borders.json");
  return existsSync(file) ? borderCredits(readJson<Borders>(file)) : [];
};
export const creditsOf = (root: string, slug: string, s: Story): Credit[] => {
  const file = join(root, "topics", slug, "photos.json"), photos = existsSync(file) ? Object.values(readJson<Record<string, Photo>>(file)) : [];
  const lines = creditLines(photos);
  return [
    ...(s.sound ? borrowed(s.sound) : []).map((c) => ({ line: `"${c.title}" by ${c.by}, ${c.licence}, ${c.url}`, parts: [c.title, c.by, c.licence, c.url] })),
    ...[...lines, ...borderLines(root, slug)].map((line) => ({ line, parts: [line] })),
  ];
};
// A story's voice is made by a computer, so Instagram's label is always on.
export const labelOf = (post: HandPost) => ({ youtube: false, ...post.generated, instagram: true });

// The video itself is measured once it is there. Until then one that is right stands in, so that only the words are judged.
const ANY_VIDEO: VideoFacts = { codec: "h264", width: 1080, height: 1920, fps: 60, seconds: 90, bytes: 2e7, faststart: true };
export const captionProblems = (slug: string, post: HandPost, credits: Credit[]): string[] => {
  const caption = post.caption ?? "";
  return [
    ...checkPost({ slug, kind: "story", caption, media: [], video: ANY_VIDEO, generated: labelOf(post), ...(post.youtube ? { youtube: { description: caption, ...post.youtube } } : {}) }),
    ...credits.filter((c) => !c.parts.every((p) => caption.includes(p))).map((c) => `the caption has to credit, word for word: ${c.line}`),
  ];
};
// The caption without its credits, links and hashtags. Only on the line where a credit stands is it taken out: a
// photo called "1923" must not hide that year anywhere else.
export const ownWords = (caption: string, credits: Credit[]) =>
  caption.split("\n").map((l) => credits.filter((c) => c.parts.every((p) => l.includes(p))).flatMap((c) => [c.line, ...c.parts]).reduce((t, p) => (p ? t.replaceAll(p, " ") : t), l))
    .join("\n").replace(/https?:\/\/\S+/g, " ").replace(/#[\p{L}\p{M}\p{N}_]+/gu, " ").trim();
// Numbers in these that the script does not say and no source shows.
export const newNumbers = (texts: string[], s: Story) => [...new Set(texts.flatMap((t) => t.split("\n")).flatMap((t) => onlyDrawn(t, s)))];
