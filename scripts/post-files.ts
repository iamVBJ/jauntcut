// Puts a post together from what is on disk, and finds files that no longer match what they were made from.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { borrowed } from "../src/story/sound";
import { creditLine, type Photo } from "../src/photos";
import { checkCarousel } from "./carousel-rules";
import { jpegProblems } from "./jpeg";
import type { Media, Post, Ready, VideoFacts } from "./post-rules";

const dayOf = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

// Whether an MP4 has its index (moov) before its picture (mdat).
const indexFirst = (file: string): boolean => {
  const fd = openSync(file, "r"), head = Buffer.alloc(16);
  try {
    for (let at = 0; readSync(fd, head, 0, 16, at) >= 8; ) {
      const kind = head.toString("latin1", 4, 8), size = head.readUInt32BE(0);
      if (kind === "moov") return true;
      const long = size === 1 ? Number(head.readBigUInt64BE(8)) : size;
      if (kind === "mdat" || long < 8) return false;
      at += long;
    }
    return false;
  } finally {
    closeSync(fd);
  }
};

export const videoFacts = (file: string): VideoFacts => {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file], { encoding: "utf8" }));
  const v = j.streams.find((s: { codec_type: string }) => s.codec_type === "video"), a = j.streams.find((s: { codec_type: string }) => s.codec_type === "audio");
  if (!v) throw new Error(`${file} has no picture`);
  const [frames, second] = v.avg_frame_rate.split("/").map(Number);
  return {
    codec: v.codec_name, width: v.width, height: v.height, fps: Math.round((frames / second) * 100) / 100, seconds: Number(j.format.duration), bytes: statSync(file).size,
    faststart: indexFirst(file), ...(a ? { audio: { codec: a.codec_name, rate: Number(a.sample_rate), channels: a.channels } } : {}),
  };
};

const mediaOf = (path: string, type: Media["type"], alt?: string): Media => {
  const data = readFileSync(path);
  return { path, type, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), ...(alt === undefined ? {} : { alt }) };
};

export const gather = async (slug: string, root: string, now: Date): Promise<{ ready: Ready; problems: string[] }> => {
  const topic = resolve(root, "topics", slug), problems: string[] = [];
  const has = (f: string) => existsSync(join(topic, f));
  // The time in the address makes a changed file be read again.
  const load = async (f: string) => await import(`${pathToFileURL(join(topic, f)).href}?${statSync(join(topic, f)).mtimeMs}`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || !existsSync(topic)) throw new Error(`no topics/${slug}`);
  const kind = has("carousel.ts") ? "carousel" : has("story.ts") ? "story" : has("reel.ts") ? "reel" : undefined;
  if (!kind) throw new Error(`topics/${slug} has no carousel.ts, story.ts or reel.ts`);
  if (!has("post.ts")) throw new Error(`write topics/${slug}/post.ts first: docs/posting.md shows how`);
  const { post } = (await load("post.ts")) as { post: Post };
  const base = { slug, kind, at: post.at, to: post.to, generated: post.generated } as const;
  // Anything changed after the file that is about to go out was made from it.
  const newer = (made: string, from: string[]) => {
    for (const f of from) if (existsSync(f) && statSync(f).mtimeMs > statSync(made).mtimeMs) problems.push(`${f.slice(resolve(root).length + 1)} changed after ${made.slice(resolve(root).length + 1)} was made: make it again`);
  };

  if (kind === "carousel") {
    const { carousel: c } = (await load("carousel.ts")) as { carousel: Carousel };
    const dir = resolve(root, "out", "carousels", slug), at = (f: string) => join(dir, f);
    if (!existsSync(at("caption.txt")) || !existsSync(at("1.jpg"))) throw new Error(`no slides yet: npm run carousel ${slug}`);
    const count = readdirSync(dir).filter((f) => /^\d+\.jpg$/.test(f)).length;
    if (count !== c.slides.length) problems.push(`${count} slides were exported, carousel.ts has ${c.slides.length}`);
    const files = Array.from({ length: count }, (_, i) => at(`${i + 1}.jpg`));
    for (const f of files) if (!existsSync(f)) throw new Error(`${f} is missing`);
    files.forEach((f, i) => problems.push(...jpegProblems(readFileSync(f)).map((p) => `slide ${i + 1}: ${p}`)));
    newer(files[0], ["carousel.ts", "slides.tsx", "photos.json", "map.json"].map((f) => join(topic, f)));
    const caption = readFileSync(at("caption.txt"), "utf8").replace(/\n$/, "");
    if (caption !== c.caption && !caption.startsWith(`${c.caption}\n\nPhotos:\n`)) problems.push("caption.txt is not the caption in carousel.ts with its photo credits");
    if (post.caption !== undefined) problems.push("a carousel's caption belongs in carousel.ts, not in post.ts");
    // Its facts have to be fresh on the day it is read, and may not claim to be checked in the future.
    problems.push(...new Set([dayOf(now), post.at.slice(0, 10)].filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).flatMap((d) => checkCarousel(c, d).problems)));
    return { ready: { ...base, caption, media: files.map((f, i) => mediaOf(f, "image/jpeg", c.slides[i]?.alt)) }, problems };
  }

  const file = resolve(root, "out", "instagram", `${slug}.mp4`), caption = post.caption ?? "";
  if (!existsSync(file)) throw new Error(`no video yet: npm run render ${slug}`);
  if (kind === "story") {
    const { story } = (await load("story.ts")) as { story: Story };
    const voice = resolve(root, "public", slug, "voice.mp3");
    newer(file, [...["story.ts", "scenes.tsx", "voice.json", "sound.json", "map.json", "photos.json"].map((f) => join(topic, f)), voice]);
    for (const b of story.sound ? borrowed(story.sound) : [])
      if (![b.title, b.by, b.licence, b.url].every((w) => caption.includes(w))) problems.push(`the caption has to credit "${b.title}" by ${b.by}, ${b.licence}, ${b.url}`);
    const photos = has("photos.json") ? (JSON.parse(readFileSync(join(topic, "photos.json"), "utf8")) as Record<string, Photo>) : {};
    for (const p of Object.values(photos)) {
      const credit = creditLine(p);
      if (credit && !caption.includes(credit)) problems.push(`the caption has to credit a photo, word for word: ${credit}`);
    }
    const since = post.paidVoiceSince;
    if (!since || !/^\d{4}-\d\d-\d\d$/.test(since)) problems.push("the free voice plan allows no commercial use: give paidVoiceSince, the day the paid plan started");
    else if (since > dayOf(now)) problems.push(`paidVoiceSince ${since} has not come yet`);
    else if (!existsSync(voice)) problems.push(`${voice} is missing, so the day it was recorded is unknown`);
    else if (dayOf(statSync(voice).mtime) < since) problems.push(`the voice was recorded on ${dayOf(statSync(voice).mtime)}, before the paid plan started on ${since}: npm run voice ${slug} again`);
  } else {
    const { reel } = (await load("reel.ts")) as { reel: { music?: { mode?: string } } };
    if (reel.music?.mode === "instagram") problems.push("this reel's song is added in Instagram, so it has to be posted by hand there");
    newer(file, ["reel.ts", "layout.json", "music.json"].map((f) => join(topic, f)));
  }
  return {
    ready: { ...base, caption, media: [mediaOf(file, "video/mp4")], video: videoFacts(file), ...(post.youtube ? { youtube: { description: caption, ...post.youtube } } : {}) },
    problems,
  };
};
