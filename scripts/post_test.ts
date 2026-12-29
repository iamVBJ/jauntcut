// Checks what may be posted, and that an approval covers one exact post. No network.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type Accounts, checkPost, codeOf, type Ready, timeOf } from "./post-rules";
import { gather, passed, videoFacts } from "./post-files";

const now = new Date("2026-12-25T12:00:00Z");
const video = { codec: "h264", width: 1080, height: 1920, fps: 60, seconds: 40, bytes: 12e6, faststart: true, audio: { codec: "aac", rate: 48000, channels: 2 } };
const reel = (change: Partial<Ready> = {}): Ready => ({
  slug: "tide", kind: "story", at: "2027-01-26T18:30:00+05:30", to: ["places", "channel"], caption: "A wave. #japan",
  media: [{ path: "out/instagram/tide.mp4", type: "video/mp4", bytes: 12e6, sha256: "a".repeat(64) }], video,
  youtube: { title: "The wave", description: "A wave. #japan", category: "education" }, generated: { instagram: true, youtube: false }, ...change,
});
const slides = (n: number, change: Partial<Ready> = {}): Ready => ({
  slug: "coast", kind: "carousel", at: "2027-01-26T18:30:00+05:30", to: ["places"], caption: "Three days. #galle", generated: { instagram: false, youtube: false },
  media: Array.from({ length: n }, (_, i) => ({ path: `${i + 1}.jpg`, type: "image/jpeg" as const, bytes: 1e5, sha256: String(i).padStart(64, "0"), alt: `Slide ${i + 1}` })), ...change,
});
const accounts: Accounts = {
  places: { service: "instagram", id: "17", name: "places.daily" }, history: { service: "instagram", id: "18", name: "history.daily" },
  channel: { service: "youtube", id: "UC1", name: "Places" }, second: { service: "youtube", id: "UC2", name: "History" },
};
const finds = (r: Ready, words: RegExp) => {
  const problems = checkPost(r, accounts, now);
  assert.ok(problems.some((p) => words.test(p)), `expected ${words}, got: ${problems.join(" | ") || "nothing"}`);
};

test("a good reel and a good carousel have nothing wrong", () => {
  assert.deepEqual(checkPost(reel(), accounts, now), []);
  assert.deepEqual(checkPost(slides(8), accounts, now), []);
});

test("a time needs a zone and has to exist", () => {
  assert.equal(timeOf("2027-01-26T18:30:00+05:30")?.toISOString(), "2027-01-26T13:00:00.000Z");
  assert.equal(timeOf("2027-01-26T18:30Z")?.toISOString(), "2027-01-26T18:30:00.000Z");
  for (const bad of ["2027-01-26T18:30:00", "2027-02-30T10:00:00Z", "2027-01-26", "tomorrow", "2027-01-26T25:00:00Z"]) assert.equal(timeOf(bad), undefined, bad);
});

test("a time too close, past, or a year out is refused", () => {
  finds(reel({ at: "2026-12-25T12:10:00Z" }), /at least 20 minutes/);
  finds(reel({ at: "2025-12-26T12:00:00Z" }), /at least 20 minutes/);
  finds(reel({ at: "2028-01-26T12:00:00Z" }), /90 days/);
  finds(reel({ at: "2027-01-26T18:30:00" }), /time zone/);
});

test("where it goes", () => {
  finds(reel({ to: [] }), /nowhere/);
  finds(reel({ to: ["places", "places"] }), /twice/);
  finds(slides(8, { to: ["places", "channel"] }), /YouTube takes videos/);
  finds(reel({ to: ["places", "chanel"] }), /"chanel" is not one of your accounts/);
  assert.deepEqual(checkPost(reel({ to: ["places", "history", "channel", "second"] }), accounts, now), []);
});

test("Instagram's limits for the words", () => {
  finds(reel({ caption: " " }), /no caption/);
  finds(reel({ caption: "x".repeat(2201) }), /2201 letters/);
  finds(reel({ caption: Array.from({ length: 31 }, (_, i) => `#a${i}`).join(" ") }), /31 hashtags/);
  finds(reel({ caption: Array.from({ length: 21 }, (_, i) => `@a${i}`).join(" ") }), /21 accounts/);
});

test("YouTube's limits for the words", () => {
  const yt = (change: object) => reel({ youtube: { title: "The wave", description: "A wave", category: "travel", ...change } });
  finds(reel({ youtube: undefined }), /no YouTube title/);
  finds(yt({ title: "x".repeat(101) }), /101 letters/);
  finds(yt({ title: "A <b>" }), /< or >/);
  finds(yt({ description: "a > b" }), /< or >/);
  finds(yt({ description: "é".repeat(2501) }), /5002 bytes/);
});

test("video limits, each service its own", () => {
  finds(reel({ video: { ...video, seconds: 181 } }), /YouTube.*180/);
  assert.deepEqual(checkPost(reel({ video: { ...video, seconds: 181 }, to: ["places"] }), accounts, now), []);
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

test("a carousel needs 2 to 10 described pictures", () => {
  finds(slides(1), /1 slide/);
  finds(slides(11), /11 slides/);
  const undescribed = slides(3);
  delete undescribed.media[1].alt;
  finds(undescribed, /slide 2.*description/);
});

test("a story's computer-made voice is labelled on Instagram", () => {
  finds(reel({ generated: { instagram: false, youtube: false } }), /label/);
  assert.deepEqual(checkPost(reel({ kind: "reel", generated: { instagram: false, youtube: false } }), accounts, now), []);
});

test("the code changes with every single thing that was approved", () => {
  const base = reel(), code = codeOf(base, accounts);
  assert.match(code, /^[0-9a-f]{10}$/);
  assert.equal(codeOf(structuredClone(base), structuredClone(accounts)), code);
  const others: [string, Ready, Accounts][] = [
    ["time", reel({ at: "2027-01-26T18:31:00+05:30" }), accounts],
    ["caption", reel({ caption: "A wave.  #japan" }), accounts],
    ["file", reel({ media: [{ ...base.media[0], sha256: "b".repeat(64) }] }), accounts],
    ["title", reel({ youtube: { ...base.youtube!, title: "A wave" } }), accounts],
    ["description", reel({ youtube: { ...base.youtube!, description: "A" } }), accounts],
    ["category", reel({ youtube: { ...base.youtube!, category: "travel" } }), accounts],
    ["label", reel({ generated: { instagram: true, youtube: true } }), accounts],
    ["where", reel({ to: ["places"] }), accounts],
    ["Instagram account", base, { ...accounts, places: accounts.history }],
    ["YouTube channel", base, { ...accounts, channel: accounts.second }],
  ];
  const codes = others.map(([what, r, a]) => { const c = codeOf(r, a); assert.notEqual(c, code, what); return c; });
  assert.equal(new Set(codes).size, codes.length);
  assert.equal(codeOf(base, { ...accounts, other: accounts.second }), code, "an account it does not go to changes nothing");
  const three = slides(3), swapped = slides(3), described = slides(3);
  swapped.media.reverse();
  described.media[0].alt = "Another";
  assert.equal(new Set([three, swapped, described].map((r) => codeOf(r, accounts))).size, 3);
});

test("no code without knowing the account it goes to", () => {
  assert.throws(() => codeOf(reel(), { places: accounts.places }), /"channel" is not one of your accounts/);
  assert.throws(() => codeOf(reel(), {}), /"places" is not one of your accounts/);
});

// ---- from the files on disk ----
const old = new Date("2026-12-20T10:00:00Z"), later = new Date("2026-12-21T10:00:00Z");
const put = (root: string, path: string, data: string | Buffer, when = old) => {
  const file = join(root, path);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, data);
  utimesSync(file, when, when);
};
const postFile = (more: string) => `export const post = { at: "2027-01-26T18:30:00+05:30", generated: { instagram: true, youtube: false }, ${more} };`;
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

const story = async (change: { post?: string; story?: string; voice?: Date; scenes?: Date; photos?: string; photosAt?: Date; unchecked?: boolean; swapped?: boolean } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  put(root, "topics/tide/story.ts", `export const story = ${change.story ?? `{ slug: "tide", title: "The wave" }`};`);
  put(root, "topics/tide/scenes.tsx", "", change.scenes);
  put(root, "public/tide/voice.mp3", "voice", change.voice);
  if (change.photos) put(root, "topics/tide/photos.json", change.photos, change.photosAt);
  put(root, "topics/tide/post.ts", postFile(change.post ?? `to: ["places", "channel"], caption: "A wave.", youtube: { title: "The wave", category: "education" }, paidVoiceSince: "2026-12-19"`), later);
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
  const words = `to: ["places"], caption: "A wave."`;
  assert.match((await story({ post: `${words}, paidVoiceSince: "2026-12-21"` })).problems.join(), /recorded on 2026-12-20, before the paid plan/);
  assert.match((await story({ post: words })).problems.join(), /paidVoiceSince/);
  assert.match((await story({ post: `${words}, paidVoiceSince: "2027-01-01"` })).problems.join(), /has not come yet/);
});

test("a video older than its own scenes is refused", async () => {
  assert.match((await story({ scenes: new Date("2026-12-22T10:00:00Z") })).problems.join(), /scenes\.tsx changed after/);
});

test("borrowed music has to be credited in the caption", async () => {
  const withMusic = `{ slug: "tide", title: "The wave", sound: { music: { file: "p.mp3", title: "Plaint", by: "Kevin MacLeod", licence: "CC BY 4.0", url: "https://x.org/p" } } }`;
  const says = (caption: string) => story({ story: withMusic, post: `to: ["places"], caption: ${JSON.stringify(caption)}, paidVoiceSince: "2026-12-19"` });
  assert.match((await says("A wave.")).problems.join(), /credit "Plaint"/);
  assert.deepEqual((await says("A wave.\nMusic: Plaint by Kevin MacLeod, CC BY 4.0, https://x.org/p")).problems, []);
});

test("every photo in a story has to be credited in the caption, one of your own does not", async () => {
  const harbour = { id: "commons-7", title: "Harbour", by: "Ann", from: "Wikimedia Commons", page: "https://c.example/7", licence: "CC BY 4.0", licenceUrl: "https://l.example/by", width: 4000, height: 3000, people: false };
  const says = (caption: string, photos: object = { harbour }) => story({ photos: JSON.stringify(photos), post: `to: ["places"], caption: ${JSON.stringify(caption)}, paidVoiceSince: "2026-12-19"` });
  const { problems } = await says("A wave.");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /credit.*"Harbour" by Ann, CC BY 4\.0/);
  assert.deepEqual((await says('A wave.\n"Harbour" by Ann, CC BY 4.0 (https://l.example/by), cropped. https://c.example/7')).problems, []);
  assert.deepEqual((await says("A wave.", { harbour: { ...harbour, from: "own", title: "", by: "", page: "", licence: "own", licenceUrl: "" } })).problems, []);
});

test("a story video older than its photos is refused", async () => {
  assert.match((await story({ photos: "{}", photosAt: new Date("2026-12-22T10:00:00Z") })).problems.join(), /photos\.json changed after/);
});

test("a reel whose song is added in the app can't be sent from here", async () => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  put(root, "topics/race/reel.ts", `export const reel = { slug: "race", music: { song: "x", mode: "instagram" } };`);
  put(root, "topics/race/post.ts", postFile(`to: ["places"], caption: "Go"`));
  put(root, "out/instagram/race.mp4", execFileSync("cat", [flat]), later);
  assert.match((await gather("race", root, now)).problems.join(), /song is added in Instagram/);
});

test("the real sample carousel is read as exported, and one changed word is noticed", async (t) => {
  if (!existsSync("out/carousels/zz-south-coast/1.jpg")) return t.skip("no sample on this machine");
  const root = mkdtempSync(join(tmpdir(), "post-"));
  execFileSync("mkdir", ["-p", join(root, "out/carousels"), join(root, "topics")]);
  execFileSync("cp", ["-Rp", "out/carousels/zz-south-coast", join(root, "out/carousels/")]);
  execFileSync("cp", ["-Rp", "topics/zz-south-coast", join(root, "topics/")]);
  put(root, "topics/zz-south-coast/post.ts", `export const post = { at: "2027-01-10T18:30:00+05:30", generated: { instagram: false, youtube: false }, to: ["places"] };`);
  const good = await gather("zz-south-coast", root, now);
  assert.deepEqual(good.problems, []);
  assert.equal(good.ready.media.length, 8);
  assert.ok(good.ready.media.every((m) => m.alt));
  put(root, "out/carousels/zz-south-coast/caption.txt", "Something else\n", later);
  assert.match((await gather("zz-south-coast", root, now)).problems.join(), /caption\.txt/);
  // its fares were read on 25 December: too old by February
  put(root, "topics/zz-south-coast/post.ts", `export const post = { at: "2027-02-10T18:30:00+05:30", generated: { instagram: false, youtube: false }, to: ["places"] };`, later);
  assert.match((await gather("zz-south-coast", root, new Date("2027-01-01T00:00:00Z"))).problems.join(), /days ago/);
});

test("a post.ts with only the words can't be sent, and it says what sending needs", async () => {
  const only = async (body: string) => {
    const root = mkdtempSync(join(tmpdir(), "post-"));
    put(root, "topics/tide/reel.ts", 'export const reel = { slug: "tide" };');
    put(root, "topics/tide/post.ts", `export const post = { caption: "A wave"${body} };`);
    return gather("tide", root, now);
  };
  await assert.rejects(only(""), /post\.ts.*`at`, `to`, `generated`.*npm run pack tide/s);
  await assert.rejects(only(', at: "2027-01-10T18:30:00Z", to: ["x"]'), (e: Error) => /`generated`/.test(e.message) && !/`at`/.test(e.message));
});

test("missing pieces are named", async () => {
  const root = mkdtempSync(join(tmpdir(), "post-"));
  await assert.rejects(gather("nothing", root, now), /no topics\/nothing/);
  put(root, "topics/a/story.ts", `export const story = { slug: "a", title: "A" };`);
  await assert.rejects(gather("a", root, now), /post\.ts/);
  put(root, "topics/a/post.ts", postFile(`to: ["places"], caption: "A"`));
  await assert.rejects(gather("a", root, now), /npm run render a/);
});
