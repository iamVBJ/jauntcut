// Checks what may be packed for posting by hand. No network.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MOST_SLIDES } from "../src/carousel/schema";
import { checkPost, type Ready } from "./post-rules";
import { gather, passed, videoFacts } from "./post-files";

const now = new Date("2026-12-25T12:00:00Z");
const video = { codec: "h264", width: 1080, height: 1920, fps: 60, seconds: 40, bytes: 12e6, faststart: true, audio: { codec: "aac", rate: 48000, channels: 2 } };
const reel = (change: Partial<Ready> = {}): Ready => ({
  slug: "tide", kind: "story", caption: "A wave. #japan",
  media: [{ path: "out/instagram/tide.mp4", type: "video/mp4", bytes: 12e6, sha256: "a".repeat(64) }], video,
  youtube: { title: "The wave", description: "A wave. #japan", category: "education" }, generated: { instagram: true, youtube: false }, ...change,
});
const slides = (n: number, change: Partial<Ready> = {}): Ready => ({
  slug: "coast", kind: "carousel", caption: "Three days. #galle", generated: { instagram: false, youtube: false },
  media: Array.from({ length: n }, (_, i) => ({ path: `${i + 1}.jpg`, type: "image/jpeg" as const, bytes: 1e5, sha256: String(i).padStart(64, "0"), alt: `Slide ${i + 1}` })), ...change,
});
const finds = (r: Ready, words: RegExp) => {
  const problems = checkPost(r);
  assert.ok(problems.some((p) => words.test(p)), `expected ${words}, got: ${problems.join(" | ") || "nothing"}`);
};

test("a good reel and a good carousel have nothing wrong", () => {
  assert.deepEqual(checkPost(reel()), []);
  assert.deepEqual(checkPost(slides(8)), []);
});

test("Instagram's limits for the words", () => {
  finds(reel({ caption: " " }), /no caption/);
  finds(reel({ caption: "x".repeat(2201) }), /2201 letters/);
  finds(reel({ caption: Array.from({ length: 6 }, (_, i) => `#a${i}`).join(" ") }), /6 hashtags, the app takes 5/);
  finds(reel({ caption: Array.from({ length: 21 }, (_, i) => `@a${i}`).join(" ") }), /21 accounts/);
});

test("YouTube's limits for the words", () => {
  const yt = (change: object) => reel({ youtube: { title: "The wave", description: "A wave", category: "travel", ...change } });
  finds(yt({ title: " " }), /no YouTube title/);
  assert.deepEqual(checkPost(reel({ youtube: undefined })), [], "only if it goes there too");
  finds(yt({ title: "x".repeat(101) }), /101 letters/);
  finds(yt({ title: "A <b>" }), /< or >/);
  finds(yt({ description: "a > b" }), /< or >/);
  finds(yt({ description: "é".repeat(2501) }), /5002 bytes/);
});

test("video limits, YouTube's only if it goes there", () => {
  finds(reel({ video: { ...video, seconds: 181 } }), /YouTube.*180/);
  assert.deepEqual(checkPost(reel({ video: { ...video, seconds: 181 }, youtube: undefined })), []);
  finds(reel({ video: { ...video, width: 1920, height: 1080 } }), /wider than tall/);
  finds(reel({ video: { ...video, seconds: 2 } }), /Instagram.*3 seconds/);
  finds(reel({ video: { ...video, fps: 120 } }), /120 frames/);
  finds(reel({ video: { ...video, codec: "prores" } }), /prores/);
  finds(reel({ video: { ...video, faststart: false } }), /start of the file/);
  finds(reel({ video: { ...video, audio: { codec: "aac", rate: 96000, channels: 2 } } }), /96000/);
  finds(reel({ media: [{ ...reel().media[0], bytes: 301e6 }], video: { ...video, bytes: 301e6 } }), /300 MB/);
  finds(reel({ video: { ...video, bytes: 200e6 } }), /25 Mbps/);
  finds(reel({ video: undefined }), /could not be measured/);
});

test("a carousel needs 2 to 20 described pictures, as many as a carousel may have", () => {
  finds(slides(1), /1 slide, needs 2 to 20/);
  for (const n of [2, 11, MOST_SLIDES]) assert.deepEqual(checkPost(slides(n)), [], `${n} slides`);
  finds(slides(21), /21 slides, needs 2 to 20/);
  const undescribed = slides(3);
  delete undescribed.media[1].alt;
  finds(undescribed, /slide 2.*description/);
});

test("a story's computer-made voice is labelled on Instagram", () => {
  finds(reel({ generated: { instagram: false, youtube: false } }), /label/);
  assert.deepEqual(checkPost(reel({ kind: "reel", generated: { instagram: false, youtube: false } })), []);
});

// ---- from the files on disk ----
const old = new Date("2026-12-20T10:00:00Z"), later = new Date("2026-12-21T10:00:00Z");
const put = (root: string, path: string, data: string | Buffer, when = old) => {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
  utimesSync(file, when, when);
};
const postFile = (more: string) => `export const post = { ${more} };`;
const clip = (args: string[] = []) => {
  const file = join(mkdtempSync(join(tmpdir(), "clip-")), "a.mp4");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=navy:s=1080x1920:r=30:d=4", "-f", "lavfi", "-i", "sine=r=48000:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", ...args, file]);
  return file;
};
const flat = clip(["-movflags", "+faststart"]), late = clip();

test("a video is measured from the file itself", () => {
  const good = videoFacts(flat);
  assert.deepEqual({ ...good, bytes: 0, seconds: Math.round(good.seconds) }, { codec: "h264", width: 1080, height: 1920, fps: 30, seconds: 4, bytes: 0, faststart: true, audio: { codec: "aac", rate: 48000, channels: 1 } });
  assert.equal(videoFacts(late).faststart, false);
});

const story = async (change: { post?: string; story?: string; voice?: Date; scenes?: Date; photos?: string; borders?: string; photosAt?: Date; unchecked?: boolean; swapped?: boolean } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  put(root, "topics/tide/story.ts", `export const story = ${change.story ?? `{ slug: "tide", title: "The wave" }`};`);
  put(root, "topics/tide/scenes.tsx", "", change.scenes);
  put(root, "public/tide/voice.mp3", "voice", change.voice);
  if (change.photos) put(root, "topics/tide/photos.json", change.photos, change.photosAt);
  if (change.borders) put(root, "topics/tide/borders.json", change.borders, change.photosAt);
  put(root, "topics/tide/post.ts", postFile(change.post ?? `caption: "A wave.", youtube: { title: "The wave", category: "education" }, paidVoiceSince: "2026-12-19"`), later);
  put(root, "out/instagram/tide.mp4", execFileSync("cat", [flat]), later);
  if (!change.unchecked) passed(root, "tide");
  if (change.swapped) put(root, "out/instagram/tide.mp4", execFileSync("cat", [late]), later);
  return gather("tide", root, now);
};

test("a story is put together from its files", async () => {
  const { ready, problems } = await story();
  assert.deepEqual(problems, []);
  assert.equal(ready.kind, "story");
  assert.equal(ready.youtube?.description, "A wave.");
  assert.equal(ready.media[0].sha256, execFileSync("shasum", ["-a", "256", flat]).toString().slice(0, 64));
});

test("a video that did not pass its last check, or was made again since, is refused", async () => {
  assert.match((await story({ unchecked: true })).problems.join(), /has not passed its last check.*npm run render tide/);
  assert.match((await story({ swapped: true })).problems.join(), /is not the file that passed its last check/);
});

test("a story voice from before the paid plan is refused", async () => {
  const words = `caption: "A wave."`;
  assert.match((await story({ post: `${words}, paidVoiceSince: "2026-12-21"` })).problems.join(), /recorded on 2026-12-20, before the paid plan/);
  assert.match((await story({ post: words })).problems.join(), /paidVoiceSince/);
  assert.match((await story({ post: `${words}, paidVoiceSince: "2027-01-01"` })).problems.join(), /has not come yet/);
});

test("a video older than its own scenes is refused", async () => {
  assert.match((await story({ scenes: new Date("2026-12-22T10:00:00Z") })).problems.join(), /scenes\.tsx changed after/);
});

test("borrowed music has to be credited in the caption", async () => {
  const withMusic = `{ slug: "tide", title: "The wave", sound: { music: { file: "p.mp3", title: "Plaint", by: "Kevin MacLeod", licence: "CC BY 4.0", url: "https://x.org/p" } } }`;
  const says = (caption: string) => story({ story: withMusic, post: `caption: ${JSON.stringify(caption)}, paidVoiceSince: "2026-12-19"` });
  assert.match((await says("A wave.")).problems.join(), /credit "Plaint"/);
  assert.deepEqual((await says("A wave.\nMusic: Plaint by Kevin MacLeod, CC BY 4.0, https://x.org/p")).problems, []);
});

test("a map with borders has to say under the post how they are drawn and which are disputed", async () => {
  const borders = JSON.stringify({ box: [0, 0, 1, 1], countries: {}, disputed: [{ name: "Green Hill", names: [], note: "", rings: [] }] }), old = new Date("2026-12-20T10:00:00Z");
  const says = (caption: string) => story({ borders, photosAt: old, post: `caption: ${JSON.stringify(caption)}, youtube: { title: "The wave", category: "education" }, paidVoiceSince: "2026-12-19"` });
  const { problems } = await says("A wave.");
  assert.equal(problems.length, 2);
  assert.match(problems.join(), /Borders follow India's official view.*Disputed, on this map: Green Hill\./);
  assert.deepEqual((await says("A wave.\n\nMap: Natural Earth. Borders follow India's official view.\nDisputed, on this map: Green Hill.")).problems, []);
});

test("every photo in a story has to be credited in the caption, one of your own does not", async () => {
  const harbour = { id: "commons-7", title: "Harbour", by: "Ann", from: "Wikimedia Commons", page: "https://c.example/7", licence: "CC BY 4.0", licenceUrl: "https://l.example/by", width: 4000, height: 3000, people: false };
  const says = (caption: string, photos: object = { harbour }) => story({ photos: JSON.stringify(photos), post: `caption: ${JSON.stringify(caption)}, paidVoiceSince: "2026-12-19"` });
  const { problems } = await says("A wave.");
  assert.equal(problems.length, 2);
  assert.match(problems[0], /credit.*"Harbour" by Ann, CC BY 4\.0/);
  assert.match(problems[1], /credit.*cropped\. CC BY 4\.0: https:\/\/l\.example\/by/);
  assert.deepEqual((await says('A wave.\n"Harbour" by Ann, CC BY 4.0. https://commons.wikimedia.org/?curid=7\nThis photo is cropped. CC BY 4.0: https://l.example/by')).problems, []);
  assert.deepEqual((await says("A wave.", { harbour: { ...harbour, from: "own", title: "", by: "", page: "", licence: "own", licenceUrl: "" } })).problems, []);
});

test("a story video older than its photos is refused", async () => {
  assert.match((await story({ photos: "{}", photosAt: new Date("2026-12-22T10:00:00Z") })).problems.join(), /photos\.json changed after/);
});

test("a reel whose song is added in the app needs the card that says how to line it up", async () => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  put(root, "topics/race/reel.ts", `export const reel = { slug: "race", music: { song: "x", mode: "instagram" } };`);
  put(root, "topics/race/post.ts", postFile(`caption: "Go"`));
  put(root, "out/instagram/race.mp4", execFileSync("cat", [flat]), later);
  assert.match((await gather("race", root, now)).problems.join(), /race-audio\.txt is missing/);
});

test("the real sample carousel is read as exported, and one changed word is noticed", async (t) => {
  if (!existsSync("out/carousels/zz-south-coast/1.jpg")) return t.skip("no sample on this machine");
  const root = mkdtempSync(join(tmpdir(), "post-"));
  execFileSync("mkdir", ["-p", join(root, "out/carousels"), join(root, "topics")]);
  execFileSync("cp", ["-Rp", "out/carousels/zz-south-coast", join(root, "out/carousels/")]);
  execFileSync("cp", ["-Rp", "topics/zz-south-coast", join(root, "topics/")]);
  const good = await gather("zz-south-coast", root, now);
  assert.deepEqual(good.problems, []);
  assert.equal(good.ready.media.length, 8);
  assert.ok(good.ready.media.every((m) => m.alt));
  put(root, "out/carousels/zz-south-coast/caption.txt", "Something else\n", later);
  assert.match((await gather("zz-south-coast", root, now)).problems.join(), /caption\.txt/);
  // its fares were read on 25 December: too old by February
  assert.match((await gather("zz-south-coast", root, new Date("2027-02-10T12:00:00Z"))).problems.join(), /days ago/);
});

test("missing pieces are named", async () => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  await assert.rejects(gather("nothing", root, now), /no topics\/nothing/);
  put(root, "topics/a/story.ts", `export const story = { slug: "a", title: "A" };`);
  await assert.rejects(gather("a", root, now), /post\.ts/);
  put(root, "topics/a/post.ts", postFile(`caption: "A"`));
  await assert.rejects(gather("a", root, now), /npm run render a/);
});
