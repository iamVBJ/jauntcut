// What a post needs before it is packed to be posted by hand. The guide is docs/posting.md.
import { MOST_SLIDES } from "../src/carousel/schema";
import { day } from "../src/carousel/words";

export type Service = "instagram" | "youtube";
export type Label = Record<Service, boolean>; // whether to label it there as made by computer

// topics/<slug>/post.ts
export type HandPost = {
  caption?: string; // a carousel brings its own
  youtube?: { title: string; category: "travel" | "education"; description?: string }; // the caption, unless given
  generated?: Label;
  goodUntil?: string; // news: the last day it may go out, 2027-01-12
  paidVoiceSince?: string; // from which day on the voice plan was a paid one: the free one allows no commercial use
};

export type Media = { path: string; type: "image/jpeg" | "video/mp4"; bytes: number; sha256: string; alt?: string };
export type VideoFacts = {
  codec: string; width: number; height: number; fps: number; seconds: number; bytes: number;
  faststart: boolean; // its index comes first, so a service can start reading at once
  audio?: { codec: string; rate: number; channels: number };
};
// A post with its files read and its words settled.
export type Ready = {
  slug: string; kind: "carousel" | "story" | "reel"; caption: string; media: Media[]; video?: VideoFacts;
  youtube?: Required<NonNullable<HandPost["youtube"]>>; generated: Label;
};

const TAGS = 5; // Instagram's own limit in the app, since December 2025

export const tooOld = ({ goodUntil }: HandPost, today: string): string[] => {
  if (goodUntil === undefined) return [];
  if (day(goodUntil) === undefined) return [`goodUntil "${goodUntil}" in post.ts is not a day like 2027-01-12`];
  return today > goodUntil ? [`it was only good until ${goodUntil}: read its sources again, and give a later goodUntil in post.ts only if it still holds`] : [];
};

const videoProblems = (v: VideoFacts | undefined, youtube: boolean): string[] => {
  if (!v) return ["the video could not be measured"];
  const problems: string[] = [], a = v.audio, mbps = (v.bytes * 8) / v.seconds / 1e6;
  if (v.width > v.height) problems.push(`the video is wider than tall: ${v.width}x${v.height}`);
  if (youtube && v.seconds > 180) problems.push(`YouTube: ${v.seconds.toFixed(1)} seconds, a Short is 180 at most`);
  const say = (p: string) => problems.push(`Instagram: ${p}`);
  if (v.seconds < 3 || v.seconds > 900) say(`${v.seconds.toFixed(1)} seconds, a reel is 3 seconds to 15 minutes`);
  if (v.bytes > 300e6) say(`${(v.bytes / 1e6).toFixed(0)} MB, 300 MB at most`);
  if (mbps > 25) say(`${mbps.toFixed(1)} Mbps, 25 Mbps at most`);
  if (v.width > 1920) say(`${v.width} px wide, 1920 at most`);
  if (!["h264", "hevc"].includes(v.codec)) say(`the video is ${v.codec}, needs h264 or hevc`);
  if (v.fps < 23 || v.fps > 60) say(`${v.fps} frames a second, 23 to 60`);
  if (!v.faststart) say("the video's index is not at the start of the file");
  if (a && a.codec !== "aac") say(`the sound is ${a.codec}, needs aac`);
  if (a && a.rate > 48000) say(`the sound is ${a.rate} Hz, 48000 at most`);
  if (a && a.channels > 2) say(`the sound has ${a.channels} channels, 2 at most`);
  return problems;
};

// Every post is held to Instagram's limits, and to YouTube's too when it has a title for it.
export const checkPost = (r: Ready): string[] => {
  const problems: string[] = [], y = r.youtube;
  const tags = r.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length ?? 0, names = r.caption.match(/(?<![\p{L}\p{M}\p{N}_.])@[\p{L}\p{M}\p{N}_.]+/gu)?.length ?? 0;
  if (!r.caption.trim()) problems.push("no caption");
  if (r.caption.length > 2200) problems.push(`Instagram: the caption is ${r.caption.length} letters, 2200 at most`);
  if (tags > TAGS) problems.push(`Instagram: ${tags} hashtags, the app takes ${TAGS}`);
  if (names > 20) problems.push(`Instagram: ${names} accounts named, 20 at most`);
  if (r.kind === "story" && !r.generated.instagram) problems.push("Instagram: label a story as computer-made, its voice is: generated.instagram");
  if (r.kind === "carousel") {
    if (r.media.length < 2 || r.media.length > MOST_SLIDES) problems.push(`${r.media.length} slide${r.media.length === 1 ? "" : "s"}, needs 2 to ${MOST_SLIDES}`);
    r.media.forEach((m, i) => !m.alt?.trim() && problems.push(`slide ${i + 1} has no description of the picture`));
    return problems;
  }
  problems.push(...videoProblems(r.video, !!y));
  if (y && !y.title.trim()) problems.push("no YouTube title");
  else if (y) {
    const long = Buffer.byteLength(y.description);
    if (y.title.length > 100) problems.push(`YouTube: the title is ${y.title.length} letters, 100 at most`);
    if (/[<>]/.test(y.title + y.description)) problems.push("YouTube: the title and description can't have < or >");
    if (long > 5000) problems.push(`YouTube: the description is ${long} bytes, 5000 at most`);
  }
  return problems;
};
