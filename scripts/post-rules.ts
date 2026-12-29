// What a post needs before it may go out, and the code that ties an approval to one exact post.
// The guide is docs/posting.md.
import { createHash } from "node:crypto";
import { day } from "../src/carousel/words";

export type Service = "instagram" | "youtube";
// An account by the nickname posts use for it. `id` is the service's own, so a renamed account is still the same.
export type Accounts = Record<string, { service: Service; id: string; name: string }>;
export type Label = Record<Service, boolean>; // whether to label it there as made by computer

// topics/<slug>/post.ts
export type Post = {
  at: string; // 2027-01-26T18:30:00+05:30, always with its time zone
  to: string[]; // nicknames of your accounts: npm run accounts
  caption?: string; // a carousel brings its own
  youtube?: { title: string; category: "travel" | "education"; description?: string }; // the caption, unless given
  generated: Label;
  goodUntil?: string; // news: the last day it may go out, 2027-01-12
  paidVoiceSince?: string; // the day the paid voice plan started: the free one allows no commercial use
};

// To post by hand (npm run pack) only the words are needed.
export type HandPost = Partial<Post>;

export type Media = { path: string; type: "image/jpeg" | "video/mp4"; bytes: number; sha256: string; alt?: string };
export type VideoFacts = {
  codec: string; width: number; height: number; fps: number; seconds: number; bytes: number;
  faststart: boolean; // its index comes first, so a service can start reading at once
  audio?: { codec: string; rate: number; channels: number };
};
// A post with its files read and its words settled.
export type Ready = Omit<Post, "youtube" | "caption" | "paidVoiceSince" | "goodUntil"> & {
  slug: string; kind: "carousel" | "story" | "reel"; caption: string; media: Media[]; video?: VideoFacts;
  youtube?: Required<NonNullable<Post["youtube"]>>;
};

const MINUTES = 20; // Instagram needs time to fetch and prepare a video
const DAYS = 90; // further ahead is more likely a mistyped year

// The moment a written time means, or undefined if it has no zone or no such day exists.
export const timeOf = (at: string): Date | undefined => {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d)(:\d\d)?(Z|([+-])(\d\d):(\d\d))$/.exec(at), t = new Date(at);
  if (!m || Number.isNaN(t.getTime())) return undefined;
  const offset = m[4] ? (m[4] === "-" ? -1 : 1) * (Number(m[5]) * 60 + Number(m[6])) : 0;
  return new Date(t.getTime() + offset * 60_000).toISOString().startsWith(m[1]) ? t : undefined;
};

// `days`: today, and the day it is planned for.
export const tooOld = ({ goodUntil }: HandPost, days: string[]): string[] => {
  if (goodUntil === undefined) return [];
  if (day(goodUntil) === undefined) return [`goodUntil "${goodUntil}" in post.ts is not a day like 2027-01-12`];
  return days.some((d) => d > goodUntil) ? [`it was only good until ${goodUntil}: read its sources again, and give a later goodUntil in post.ts only if it still holds`] : [];
};

const unknown = (nick: string) => `"${nick}" is not one of your accounts: npm run accounts`;

const videoProblems = (v: VideoFacts | undefined, on: Set<Service>): string[] => {
  if (!v) return ["the video could not be measured"];
  const problems: string[] = [], a = v.audio, mbps = (v.bytes * 8) / v.seconds / 1e6;
  if (v.width > v.height) problems.push(`the video is wider than tall: ${v.width}x${v.height}`);
  if (on.has("youtube") && v.seconds > 180) problems.push(`YouTube: ${v.seconds.toFixed(1)} seconds, a Short is 180 at most`);
  if (!on.has("instagram")) return problems;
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

export const checkPost = (r: Ready, accounts: Accounts, now: Date): string[] => {
  const problems: string[] = [], at = timeOf(r.at);
  if (!at) problems.push(`"${r.at}" is not a time with its time zone, like 2027-01-26T18:30:00+05:30`);
  else if (at.getTime() - now.getTime() < MINUTES * 60_000) problems.push(`${r.at} is too soon: at least ${MINUTES} minutes from now`);
  else if (at.getTime() - now.getTime() > DAYS * 86_400_000) problems.push(`${r.at} is more than ${DAYS} days away`);

  if (!r.to.length) problems.push("it goes nowhere: name an account in `to`");
  if (new Set(r.to).size !== r.to.length) problems.push("an account is in `to` twice");
  const known = r.to.filter((nick) => Object.hasOwn(accounts, nick));
  for (const nick of r.to) if (!known.includes(nick)) problems.push(unknown(nick));
  if (new Set(known.map((n) => accounts[n].id)).size !== new Set(known).size) problems.push("two nicknames in `to` are the same account");
  const on = new Set(known.map((n) => accounts[n].service));

  if (!r.caption.trim()) problems.push("no caption");
  if (on.has("instagram")) {
    const tags = r.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length ?? 0, names = r.caption.match(/(?<![\p{L}\p{M}\p{N}_.])@[\p{L}\p{M}\p{N}_.]+/gu)?.length ?? 0;
    if (r.caption.length > 2200) problems.push(`Instagram: the caption is ${r.caption.length} letters, 2200 at most`);
    if (tags > 30) problems.push(`Instagram: ${tags} hashtags, 30 at most`);
    if (names > 20) problems.push(`Instagram: ${names} accounts named, 20 at most`);
    if (r.kind === "story" && !r.generated.instagram) problems.push("Instagram: label a story as computer-made, its voice is: generated.instagram");
  }
  if (r.kind === "carousel") {
    if (on.has("youtube")) problems.push("YouTube takes videos, not carousels");
    if (r.media.length < 2 || r.media.length > 10) problems.push(`${r.media.length} slide${r.media.length === 1 ? "" : "s"}, needs 2 to 10`);
    r.media.forEach((m, i) => !m.alt?.trim() && problems.push(`slide ${i + 1} has no description of the picture`));
  } else problems.push(...videoProblems(r.video, on));
  if (on.has("youtube") && r.kind !== "carousel") {
    const y = r.youtube;
    if (!y?.title.trim()) problems.push("no YouTube title");
    else {
      const long = Buffer.byteLength(y.description);
      if (y.title.length > 100) problems.push(`YouTube: the title is ${y.title.length} letters, 100 at most`);
      if (/[<>]/.test(y.title + y.description)) problems.push("YouTube: the title and description can't have < or >");
      if (long > 5000) problems.push(`YouTube: the description is ${long} bytes, 5000 at most`);
    }
  }
  return problems;
};

// The code of one exact post: every file, word, label and account, and the time.
export const codeOf = (r: Ready, accounts: Accounts): string => {
  const to = r.to.map((nick) => {
    if (!Object.hasOwn(accounts, nick)) throw new Error(unknown(nick));
    return [nick, accounts[nick].service, accounts[nick].id];
  });
  const y = r.youtube;
  const all = [r.slug, r.kind, r.at, to, r.caption, y ? [y.title, y.description, y.category] : null, [r.generated.instagram, r.generated.youtube], r.media.map((m) => [m.type, m.sha256, m.alt ?? null])];
  return createHash("sha256").update(JSON.stringify(all)).digest("hex").slice(0, 10);
};
