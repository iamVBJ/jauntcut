// Puts a post together from what is on disk, and finds files that no longer match what they were made from.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { borrowed } from "../src/story/sound";
import { creditLine, type Photo } from "../src/photos";
import { checkCarousel, freshUntil } from "./carousel-rules";
import { jpegProblems } from "./jpeg";
import { type HandPost, type Media, type Post, type Ready, timeOf, tooOld, type VideoFacts } from "./post-rules";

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

// The last check of a finished video (story-qa.ts, or qa.py --post) leaves the fingerprint of the upload
// copy it passed. It takes it away when it starts, so a video that failed, or was not checked, has none.
const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const passFile = (root: string, slug: string) => join(root, "out", "instagram", `${slug}-checked.txt`);
export const unpass = (root: string, slug: string) => rmSync(passFile(root, slug), { force: true });
export const hasPassed = (root: string, slug: string) => existsSync(passFile(root, slug)) && readFileSync(passFile(root, slug), "utf8").trim() === sha(readFileSync(join(root, "out", "instagram", `${slug}.mp4`)));
export const passed = (root: string, slug: string) => writeFileSync(passFile(root, slug), `${sha(readFileSync(join(root, "out", "instagram", `${slug}.mp4`)))}\n`);

// What of a topic a finished file was made from, and which of it changed since: that file is out of date.
const FROM = { carousel: ["carousel.ts", "slides.tsx", "photos.json", "map.json"], story: ["story.ts", "scenes.tsx", "voice.json", "sound.json", "map.json", "photos.json"], reel: ["reel.ts", "layout.json", "music.json"] };
export const changedSince = (root: string, slug: string, kind: keyof typeof FROM, made: string): string[] =>
  [...FROM[kind].map((f) => join("topics", slug, f)), ...(kind === "story" ? [join("public", slug, "voice.mp3")] : [])]
    .filter((f) => existsSync(join(root, f)) && statSync(join(root, f)).mtimeMs > statSync(join(root, made)).mtimeMs);

const mediaOf = (path: string, type: Media["type"], alt?: string): Media => {
  const data = readFileSync(path);
  return { path, type, bytes: data.length, sha256: sha(data), ...(alt === undefined ? {} : { alt }) };
};

// `byHand`: for a person to post, so without accounts, and a time only if one is planned.
export const gather = async (slug: string, root: string, now: Date, byHand = false): Promise<{ ready: Ready; problems: string[]; song?: string; freshUntil?: string }> => {
  const topic = resolve(root, "topics", slug), problems: string[] = [];
  const has = (f: string) => existsSync(join(topic, f));
  // The time in the address makes a changed file be read again.
  const load = async (f: string) => await import(`${pathToFileURL(join(topic, f)).href}?${statSync(join(topic, f)).mtimeMs}`);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || !existsSync(topic)) throw new Error(`no topics/${slug}`);
  const kind = has("carousel.ts") ? "carousel" : has("story.ts") ? "story" : has("reel.ts") ? "reel" : undefined;
  if (!kind) throw new Error(`topics/${slug} has no carousel.ts, story.ts or reel.ts`);
  if (!has("post.ts") && !byHand) throw new Error(`write topics/${slug}/post.ts first: docs/posting.md shows how`);
  if (!has("post.ts") && kind !== "carousel") throw new Error(`write topics/${slug}/post.ts first, with the caption: docs/posting.md shows how`);
  const given: HandPost = has("post.ts") ? ((await load("post.ts")).post ?? {}) : {};
  const missing = byHand ? [] : (["at", "to", "generated"] as const).filter((k) => given[k] === undefined).map((k) => `\`${k}\``);
  if (missing.length) throw new Error(`to send it, topics/${slug}/post.ts also needs ${missing.join(", ")}: docs/posting.md shows how. To post it by hand it is enough: npm run pack ${slug}`);
  const post = byHand ? { at: "", to: [], generated: { instagram: kind === "story", youtube: false }, ...given } : (given as Post);
  const base = { slug, kind, at: post.at, to: post.to, generated: post.generated } as const;
  problems.push(...tooOld(given, [dayOf(now), ...(post.at ? [post.at.slice(0, 10)] : [])]));
  // Anything changed after the file that is about to go out was made from it.
  const newer = (path: string) => {
    const made = path.slice(resolve(root).length + 1);
    problems.push(...changedSince(root, slug, kind, made).map((f) => `${f} changed after ${made} was made: make it again`));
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
    newer(files[0]);
    const caption = readFileSync(at("caption.txt"), "utf8").replace(/\n$/, "");
    if (caption !== c.caption && !caption.startsWith(`${c.caption}\n\nPhotos:\n`)) problems.push("caption.txt is not the caption in carousel.ts with its photo credits");
    if (post.caption !== undefined) problems.push("a carousel's caption belongs in carousel.ts, not in post.ts");
    // Its facts have to be fresh on the day it is read, and may not claim to be checked in the future.
    problems.push(...new Set([dayOf(now), ...(byHand && !((timeOf(post.at) ?? now) > now) ? [] : [post.at.slice(0, 10)])].filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).flatMap((d) => checkCarousel(c, d).problems)));
    return { ready: { ...base, caption, media: files.map((f, i) => mediaOf(f, "image/jpeg", c.slides[i]?.alt)) }, problems, freshUntil: [freshUntil(c), given.goodUntil].filter((d) => d !== undefined).sort()[0] };
  }

  const file = resolve(root, "out", "instagram", `${slug}.mp4`), caption = post.caption ?? "";
  let song: string | undefined; // how to line up a song that is added in the app
  if (!existsSync(file)) throw new Error(`no video yet: npm run render ${slug}`);
  if (kind === "story") {
    const { story } = (await load("story.ts")) as { story: Story };
    const voice = resolve(root, "public", slug, "voice.mp3");
    newer(file);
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
    if (reel.music?.mode === "instagram") {
      const card = resolve(root, "out", "instagram", `${slug}-audio.txt`);
      if (!byHand) problems.push(`this reel's song is added in Instagram, so it has to be posted by hand there: npm run pack ${slug}`);
      else if (!existsSync(card)) problems.push(`out/instagram/${slug}-audio.txt is missing, which says how to line up the song: npm run render ${slug}`);
      else {
        song = readFileSync(card, "utf8");
        newer(card);
      }
    }
    newer(file);
  }
  const film = mediaOf(file, "video/mp4"), pass = passFile(root, slug);
  if (!existsSync(pass)) problems.push(`the video has not passed its last check. See what it says: ${kind === "story" ? `npx tsx scripts/story-qa.ts ${slug}` : `npm run qa ${slug}`}. If something is wrong, make it again: npm run render ${slug}`);
  else if (readFileSync(pass, "utf8").trim() !== film.sha256) problems.push(`the video is not the file that passed its last check: npm run render ${slug}`);
  return {
    ready: { ...base, caption, media: [film], video: videoFacts(file), ...(post.youtube ? { youtube: { description: caption, ...post.youtube } } : {}) },
    problems, song, freshUntil: given.goodUntil,
  };
};
