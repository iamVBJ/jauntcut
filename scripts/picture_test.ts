// Checks how a photo is placed and moved in a story, and how the photo command treats a story.
// No network, no drawing.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { movePicture, placePicture } from "../src/story/picture";
import { placeOf } from "./photo-rules";

const FRAME: [number, number] = [1080, 1920];
const covers = (r: { left: number; top: number; width: number; height: number }, [w, h] = FRAME) => r.left <= 1e-9 && r.top <= 1e-9 && r.left + r.width >= w - 1e-9 && r.top + r.height >= h - 1e-9;

test("a photo fills its box, with the point asked for in the middle", () => {
  // 4000x3000 in 1080x1920: 0.64 of its size, so 2560 wide. Its middle goes to 540.
  assert.deepEqual(placePicture([4000, 3000], FRAME, { at: [0.5, 0.5] }), { left: -740, top: 0, width: 2560, height: 1920 });
  assert.deepEqual(placePicture([4000, 3000], FRAME, { at: [0.25, 0.5], zoom: 1.5 }), { left: -420, top: -480, width: 3840, height: 2880 });
});
test("a point near the edge never pulls the photo off its box", () => {
  assert.equal(placePicture([4000, 3000], FRAME, { at: [0, 0.5] }).left, 0);
  assert.equal(placePicture([4000, 3000], FRAME, { at: [1, 0.5] }).left, 1080 - 2560);
});
test("a photo smaller than its box, or a point outside it, is refused", () => {
  assert.throws(() => placePicture([4000, 3000], FRAME, { at: [0.5, 0.5], zoom: 0.9 }), /zoom/);
  assert.throws(() => placePicture([4000, 3000], FRAME, { at: [1.2, 0.5] }), /from 0 to 1/);
});
test("a move starts and ends on its two views, and never shows an edge on the way", () => {
  const a = { at: [0, 0] as [number, number], zoom: 1 }, b = { at: [1, 1] as [number, number], zoom: 1.8 };
  const at = (p: number) => movePicture([4000, 3000], FRAME, a, b, p);
  assert.deepEqual(at(0), placePicture([4000, 3000], FRAME, a));
  assert.deepEqual(at(1), placePicture([4000, 3000], FRAME, b));
  for (let p = 0; p <= 1; p += 0.05) assert.ok(covers(at(p)), `at ${p}: ${JSON.stringify(at(p))}`);
});
test("a zoom grows by the same share every moment", () => {
  const wide = (p: number) => movePicture([4000, 3000], FRAME, { at: [0.5, 0.5] }, { at: [0.5, 0.5], zoom: 4 }, p).width;
  assert.ok(Math.abs(wide(0.5) / wide(0) - 2) < 1e-9);
  assert.ok(Math.abs(wide(1) / wide(0.5) - 2) < 1e-9);
});
test("a move without a zoom slides evenly", () => {
  const left = (p: number) => movePicture([4000, 3000], FRAME, { at: [0.3, 0.5] }, { at: [0.7, 0.5] }, p).left;
  assert.ok(Math.abs(left(0.5) - (left(0) + left(1)) / 2) < 1e-9);
});

test("a place can be given as latitude and longitude", () => {
  assert.deepEqual(placeOf("39.65,141.97"), [141.97, 39.65]);
  assert.deepEqual(placeOf("-6.16, 39.19"), [39.19, -6.16]);
  assert.equal(placeOf("Galle Fort"), undefined);
  assert.throws(() => placeOf("141.97,39.65"), /latitude/); // the wrong way round
});

const photos = (kind: "story" | "carousel", ...args: string[]) => {
  const root = mkdtempSync(join(tmpdir(), "photos-"));
  mkdirSync(join(root, "topics", "tide"), { recursive: true });
  writeFileSync(join(root, "topics", "tide", `${kind}.ts`), "export {};");
  writeFileSync(join(root, "package.json"), "{}");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=teal:s=5000x3000", "-frames:v", "1", join(root, "mine.png")]);
  const said = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/photos.ts"), "tide", ...args], { cwd: root, encoding: "utf8" });
  return { root, ...said };
};
test("a story takes photos too, and keeps enough of them to fill a tall frame", () => {
  const { root, status, stderr } = photos("story", "own", "mine.png", "harbour");
  assert.equal(status, 0, stderr);
  const onFile = JSON.parse(readFileSync(join(root, "topics/tide/photos.json"), "utf8"));
  assert.deepEqual([onFile.harbour.width, onFile.harbour.height, onFile.harbour.licence], [4000, 2400, "own"]);
});
test("a carousel's photos keep the size they had", () => {
  const { root, status, stderr } = photos("carousel", "own", "mine.png", "harbour");
  assert.equal(status, 0, stderr);
  assert.equal(JSON.parse(readFileSync(join(root, "topics/tide/photos.json"), "utf8")).harbour.width, 2700);
});
test("a story has no stops to search near, so it is told to give a place", () => {
  const { status, stderr } = photos("story", "near");
  assert.equal(status, 1);
  assert.match(stderr, /latitude,longitude/);
});
