// The thumbnail of a learned style: which picture of a post it is, and the small file it becomes. Real ffmpeg, plain pictures.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { thumbFrom, copyThumb, keepThumb, type Look, picked, thumbOf, THUMBS } from "./wizard/style-thumb";
import { jpegOf } from "./wizard/testing";

const dir = mkdtempSync(join(tmpdir(), "thumb-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const put = (name: string, jpeg: Buffer) => { const f = join(dir, name); writeFileSync(f, jpeg); return f; };

// ---- which one ----
// A picture of one grey. `spread`: how much there is to see in it, from 0, a plain screen.
const look = (at: number, grey: number, spread = 50): Look => ({ file: `${at}`, at, spread, grey });
const at = (all: Look[], kind: "video" | "carousel") => picked(all, kind)?.at;
test("of a video the first clear picture, and of a carousel its cover, clear or not", () => {
  const all = [look(0, 0, 0), look(1, 10, 0), look(2, 100), look(3, 250), look(10, 180)];
  assert.deepEqual([at(all, "video"), at(all, "carousel")], [2, 0]);
  assert.deepEqual([at([], "video"), at([], "carousel")], [undefined, undefined]);
});
test("a picture that is still fading in is not a clear one", () => {
  assert.equal(at([look(0, 0, 0), look(1, 25, 14), look(2, 100, 55), look(3, 101, 56), look(6, 180, 48)], "video"), 2);
});
test("where all are plain, a black one is not taken, unless there is nothing else", () => {
  assert.equal(at([look(0, 0, 0), look(1, 5, 0), look(2, 90, 0), look(3, 200, 0)], "video"), 2);
  assert.equal(at([look(0, 0, 0), look(1, 3, 0)], "video"), 0);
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
test("it is one picture, whole, in the shape of the card, and a small file", async () => {
  for (const [kind, size] of [["video", [368, 654]], ["carousel", [368, 460]]] as const) {
    const jpeg = await thumbFrom(files, kind), { w, h, colour } = seen(jpeg);
    assert.deepEqual([w, h], size, kind);
    for (const [x, y] of [[0.05, 0.05], [0.95, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.95]]) assert.equal(colour(x, y), "red", `${kind} at ${x}, ${y}`);
    assert.ok(jpeg.length < 40_000, `${jpeg.length} bytes`);
  }
  for (const size of ["1400x1000", "1080x1350"]) assert.ok((await thumbFrom([{ file: put("big.jpg", jpegOf(`mandelbrot=s=${size}`)), at: 0 }], "carousel")).length < 150_000, size);
});
test("what was saved in a picture beside it, such as where it was taken, is not in it", async () => {
  // An Exif part with a camera, a time and a place, as a phone writes it, and a comment.
  const text = (s: string) => Buffer.from(`${s}\0`), u16 = (n: number) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; }, u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
  const make = text("SECRETCAMERA"), time = text("2026:12:30 10:11:12"), at = 8 + 2 + 3 * 12 + 4, gps = at + make.length + time.length;
  const entry = (tag: number, type: number, n: number, v: Buffer) => Buffer.concat([u16(tag), u16(type), u32(n), v]);
  const tiff = Buffer.concat([Buffer.from("MM\0*"), u32(8), u16(3), entry(0x10f, 2, make.length, u32(at)), entry(0x132, 2, time.length, u32(at + make.length)), entry(0x8825, 4, 1, u32(gps)), u32(0), make, time, u16(1), entry(1, 2, 2, Buffer.from("N\0\0\0")), u32(0)]);
  const part = (mark: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, mark]), u16(body.length + 2), body]), exif = part(0xe1, Buffer.concat([Buffer.from("Exif\0\0"), tiff])), told = part(0xfe, text("SECRETPLACE"));
  const marked = files.map((f, i) => { const j = jpegOf(Object.keys(COLOURS)[i]); return { ...f, file: put(`marked${i}.jpg`, Buffer.concat([j.subarray(0, 2), exif, told, j.subarray(2)])) }; });
  for (const n of [1, 4]) {
    const jpeg = await thumbFrom(marked.slice(0, n), "video"), marks: number[] = [];
    for (let i = 2; jpeg[i] === 0xff && jpeg[i + 1] !== 0xda; i += 2 + jpeg.readUInt16BE(i + 2)) marks.push(jpeg[i + 1]);
    assert.doesNotMatch(jpeg.toString("latin1"), /SECRET|Exif|2026:|Lavc/, String(n));
    assert.ok(marks.length > 2 && !marks.some((m) => m === 0xfe || (m > 0xe0 && m <= 0xef)), `${n}: ${marks.map((m) => m.toString(16))}`);
  }
});
test("a picture that doesn't open is left out, and with none that does there is none", async () => {
  const broken = { file: put("broken.jpg", Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1), Buffer.from([0xff, 0xd9])])), at: 9 }, gone = { file: join(dir, "gone.jpg"), at: 10 };
  assert.equal(seen(await thumbFrom([broken, ...files.slice(0, 1), gone], "video")).colour(0.5, 0.5), "red");
  for (const none of [[broken, gone], []]) await assert.rejects(thumbFrom(none, "video"), /none of the pictures could be opened/);
});
test("a black screen or a fade at the beginning is not in it", async () => {
  const film = ["color=black:s=90x160", "smptebars=s=90x160,eq=brightness=-0.4:contrast=0.2", "smptebars=s=90x160"].map((what, at) => ({ file: put(`begin${at}.jpg`, jpegOf(what)), at })), made = await thumbFrom(film, "video");
  assert.deepEqual(made, await thumbFrom(film.slice(2), "video"), "only the third is");
});

// ---- where it is kept ----
const project = () => { const root = mkdtempSync(join(dir, "project-")); mkdirSync(join(root, THUMBS), { recursive: true }); return root; };
test("a picture that could not be put in its place leaves nothing half done behind", (t) => {
  t.mock.method(console, "error", () => undefined);
  const root = project();
  mkdirSync(join(root, THUMBS, "own-0123456789.jpg")); // a folder has its name
  assert.equal(keepThumb(root, "own-0123456789", jpegOf("red")), false);
  assert.deepEqual(readdirSync(join(root, THUMBS)), ["own-0123456789.jpg"]);
  assert.equal(thumbOf(root, "own-0123456789"), undefined, "and a folder is no picture");
});
test("a link in place of a picture is none, so a copy never takes along what it leads to", () => {
  const root = project();
  writeFileSync(join(root, "secret"), "SECRET");
  symlinkSync(join(root, "secret"), join(root, THUMBS, "own-0123456789.jpg"));
  copyThumb(root, "own-0123456789", "own-aaaaaaaaaa");
  assert.deepEqual([thumbOf(root, "own-0123456789"), existsSync(join(root, THUMBS, "own-aaaaaaaaaa.jpg"))], [undefined, false]);
});
