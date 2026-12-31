// The thumbnail of a learned style: which pictures of a post stand in it, and the one small file they become. Real ffmpeg, plain pictures.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { collageOf, copyThumb, keepThumb, type Look, picked, thumbOf, THUMBS } from "./wizard/style-thumb";
import { jpegOf } from "./wizard/testing";

const dir = mkdtempSync(join(tmpdir(), "thumb-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const put = (name: string, jpeg: Buffer) => { const f = join(dir, name); writeFileSync(f, jpeg); return f; };

// ---- which ones ----
// A picture of one grey. `spread`: how much there is to see in it, from 0, a plain screen.
const look = (at: number, grey: number, spread: number | false = 50): Look => ({ file: `${at}`, at, px: Buffer.alloc(30, grey), spread: spread || 0, grey });
const ats = (all: Look[]) => all.map((l) => l.at);
test("of a video: the first clear picture, and one from each third of the rest that differs most", () => {
  const all = [look(0, 0, false), look(1, 10, false), look(2, 100), look(3, 101), look(10, 180), look(12, 102), look(20, 103), look(24, 20), look(30, 240), look(32, 104)];
  assert.deepEqual(ats(picked(all, "video")), [2, 10, 24, 30]);
});
test("of a carousel: the cover, clear or not, and the slides that differ most, in their order", () => {
  const all = [look(1, 100, false), look(2, 104), look(3, 250), look(4, 98), look(5, 0), look(6, 175)];
  assert.deepEqual(ats(picked(all, "carousel")), [1, 3, 5, 6]);
});
test("pictures that look the same are not shown twice, so there can be fewer than four", () => {
  for (const kind of ["video", "carousel"] as const) {
    assert.deepEqual(ats(picked([look(0, 50), look(1, 51), look(2, 50), look(3, 52), look(4, 50)], kind)), [0], kind);
    assert.deepEqual(ats(picked([look(0, 50), look(1, 51), look(2, 200)], kind)), [0, 2], kind);
    assert.deepEqual(picked([], kind), [], kind);
  }
});
test("a picture that is still fading in or out is not a clear one", () => {
  assert.deepEqual(ats(picked([look(0, 0, 0), look(1, 25, 14), look(2, 100, 55), look(3, 101, 56), look(6, 180, 48), look(8, 30, 60), look(9, 10, 12)], "video")), [2, 6, 8]);
  assert.deepEqual(ats(picked([look(1, 10, 12), look(2, 200, 60)], "carousel")), [1, 2], "but the cover is the cover");
});
test("where all are plain, a black one is not taken", () => {
  assert.deepEqual(ats(picked([look(0, 0, 0), look(1, 5, 0), look(2, 90, 0), look(3, 200, 0)], "video")), [2, 3]);
  assert.deepEqual(ats(picked([look(0, 0, 0), look(1, 3, 0)], "video")), [0], "unless there is nothing else");
});
test("four that differ are found also where they stand close together, and a video with no clear picture has some all the same", () => {
  assert.deepEqual(ats(picked([look(0, 0), look(1, 80), look(2, 160), look(3, 240), ...[40, 50, 60].map((n) => look(n, 1))], "video")), [0, 1, 2, 3]);
  assert.deepEqual(ats(picked([look(0, 60, false), look(1, 200, false)], "video")), [0, 1]);
});

// ---- the file ----
const COLOURS = { red: [254, 0, 0], green: [0, 128, 0], blue: [0, 0, 254], yellow: [255, 255, 0] };
const files = Object.keys(COLOURS).map((c, i) => ({ file: put(`${c}.jpg`, jpegOf(c)), at: i }));
const seen = (jpeg: Buffer) => {
  const f = put("made.jpg", jpeg), [w, h] = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], { encoding: "utf8" }).trim().split(",").map(Number);
  const px = execFileSync("ffmpeg", ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e8 });
  const colour = (x: number, y: number) => { const at = (Math.round(y * h) * w + Math.round(x * w)) * 3, rgb = [...px.subarray(at, at + 3)]; return Object.entries(COLOURS).find(([, c]) => c.every((v, i) => Math.abs(v - rgb[i]) < 12))?.[0] ?? rgb.join(); };
  return { w, h, colour };
};
test("the first is large, and the three others stand small in a row below it, in the shape of the card", async () => {
  for (const [kind, shape] of [["video", 9 / 16], ["carousel", 4 / 5]] as const) {
    const jpeg = await collageOf(files, kind), { w, h, colour } = seen(jpeg);
    assert.ok(Math.abs(w / h - shape) < 0.002 && w >= 336 && w <= 400, `${kind} is ${w} by ${h}`);
    assert.deepEqual([colour(0.5, 0.3), colour(0.05, 0.05), colour(0.95, 0.65), colour(0.15, 0.85), colour(0.5, 0.85), colour(0.85, 0.85)], ["red", "red", "red", "green", "blue", "yellow"], kind);
    assert.ok(jpeg.length < 40_000, `${jpeg.length} bytes`);
  }
});
test("one, two and three pictures fill the same shape", async () => {
  for (const [n, want] of [[1, ["red", "red", "red"]], [2, ["red", "green", "green"]], [3, ["red", "green", "blue"]]] as const) {
    const { w, h, colour } = seen(await collageOf(files.slice(0, n), "video"));
    assert.deepEqual([w, h, colour(0.5, 0.2), colour(0.2, 0.85), colour(0.8, 0.85)], [368, 654, ...want], String(n));
  }
});
test("full pictures of any size stay a small file", async () => {
  const big = [0, 7, 14, 21].map((h, i) => ({ file: put(`big${i}.jpg`, jpegOf(`mandelbrot=s=${i % 2 ? "1400x1000" : "1080x1350"}:start_scale=${3 - h / 10}`)), at: i }));
  assert.ok((await collageOf(big, "carousel")).length < 150_000);
});
test("what was saved in a picture beside it, such as where it was taken, is not in the collage", async () => {
  // An Exif part with a camera, a time and a place, as a phone writes it, and a comment.
  const text = (s: string) => Buffer.from(`${s}\0`), u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }, u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const make = text("SECRETCAMERA"), time = text("2026:12:30 10:11:12"), at = 8 + 2 + 3 * 12 + 4, gps = at + make.length + time.length;
  const entry = (tag: number, type: number, n: number, v: Buffer) => Buffer.concat([u16(tag), u16(type), u32(n), v]);
  const tiff = Buffer.concat([Buffer.from("MM\0*"), u32(8), u16(3), entry(0x10f, 2, make.length, u32(at)), entry(0x132, 2, time.length, u32(at + make.length)), entry(0x8825, 4, 1, u32(gps)), u32(0), make, time, u16(1), entry(1, 2, 2, Buffer.from("N\0\0\0")), u32(0)]);
  const part = (mark: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, mark]), u16(body.length + 2), body]), exif = part(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff])), told = part(0xfe, text("SECRETPLACE"));
  const marked = files.map((f, i) => { const j = jpegOf(Object.keys(COLOURS)[i]); return { ...f, file: put(`marked${i}.jpg`, Buffer.concat([j.subarray(0, 2), exif, told, j.subarray(2)])) }; });
  for (const n of [1, 4]) {
    const jpeg = await collageOf(marked.slice(0, n), "video"), marks: number[] = [];
    for (let i = 2; jpeg[i] === 0xff && jpeg[i + 1] !== 0xda; i += 2 + jpeg.readUInt16BE(i + 2)) marks.push(jpeg[i + 1]);
    assert.doesNotMatch(jpeg.toString("latin1"), /SECRET|Exif|2026:|Lavc/, String(n));
    assert.ok(marks.length > 2 && !marks.some((m) => m === 0xfe || (m > 0xe0 && m <= 0xef)), `${n}: ${marks.map((m) => m.toString(16))}`);
  }
});
test("a picture that doesn't open is left out, and with none that does there is no collage", async () => {
  const broken = { file: put("broken.jpg", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1), Buffer.from([0xff, 0xd9])])), at: 9 }, gone = { file: join(dir, "gone.jpg"), at: 10 };
  assert.equal(seen(await collageOf([broken, ...files.slice(0, 1), gone], "video")).colour(0.5, 0.5), "red");
  for (const none of [[broken, gone], []]) await assert.rejects(collageOf(none, "video"), /none of the pictures could be opened/);
});
test("a black screen or a fade at the beginning is not in it", async () => {
  const film = ["color=black:s=90x160", "smptebars=s=90x160,eq=brightness=-0.4:contrast=0.2", "smptebars=s=90x160"].map((what, at) => ({ file: put(`begin${at}.jpg`, jpegOf(what)), at })), made = await collageOf(film, "video");
  assert.deepEqual(made, await collageOf(film.slice(2), "video"), "only the third is");
});

// ---- where it is kept ----
const project = () => { const root = mkdtempSync(join(dir, "project-")); mkdirSync(join(root, THUMBS), { recursive: true }); return root; };
test("a collage that could not be put in its place leaves nothing half done behind", (t) => {
  t.mock.method(console, "error", () => undefined);
  const root = project();
  mkdirSync(join(root, THUMBS, "own-0123456789.jpg")); // a folder has its name
  assert.equal(keepThumb(root, "own-0123456789", jpegOf("red")), false);
  assert.deepEqual(readdirSync(join(root, THUMBS)), ["own-0123456789.jpg"]);
  assert.equal(thumbOf(root, "own-0123456789"), undefined, "and a folder is no picture");
});
test("a link in place of a collage is none, so a copy never takes along what it leads to", () => {
  const root = project();
  writeFileSync(join(root, "secret"), "SECRET");
  symlinkSync(join(root, "secret"), join(root, THUMBS, "own-0123456789.jpg"));
  copyThumb(root, "own-0123456789", "own-aaaaaaaaaa");
  assert.deepEqual([thumbOf(root, "own-0123456789"), existsSync(join(root, THUMBS, "own-aaaaaaaaaa.jpg"))], [undefined, false]);
});
