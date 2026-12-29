// What one command leaves, the next can use: the real commands, one after another, in a copy of the
// project with posts that are only just started. It draws in its own folder, so it can run beside the others.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, before, test } from "node:test";

const root = mkdtempSync(join(tmpdir(), "path-"));
after(() => rmSync(root, { recursive: true, force: true }));
const put = (f: string, body: string) => {
  mkdirSync(dirname(join(root, f)), { recursive: true });
  writeFileSync(join(root, f), body);
};
const run = (...args: string[]) => {
  const r = spawnSync("npm", ["run", "-s", ...args], { cwd: root, encoding: "utf8" });
  return { exit: r.status, said: r.stdout + r.stderr };
};
const lines = [{ caption: "The sea went out" }, { caption: "and came back" }];
before(() => {
  for (const d of ["src", "scripts", "topics/_template", "public/fonts", "package.json", "tsconfig.json", "remotion.config.ts", ".cache/saliency", ".cache/bin"]) if (existsSync(d)) cpSync(d, join(root, d), { recursive: true, preserveTimestamps: true });
  symlinkSync(resolve("node_modules"), join(root, "node_modules"));
  // One of each kind that is far enough to draw.
  put("topics/wave/story.ts", `export const story = ${JSON.stringify({ slug: "wave", title: "Wave", voice: { id: "none", name: "none" }, lines, questions: [], sources: [] })};\n`);
  put("topics/wave/scenes.tsx", 'import React from "react";\nexport const Scene: React.FC<{ lines: { caption: string }[] }> = ({ lines }) => <div style={{ position: "absolute", inset: 0, background: "#123", color: "#fff", fontSize: 80, padding: "600px 150px" }}>{lines[0].caption}</div>;\n');
  mkdirSync(join(root, "topics/tide/raw"), { recursive: true });
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", join(root, "topics/tide/raw/a.mov")]).status, 0);
});

test("sorted footage goes on to a reel that can be drawn", () => {
  let r = run("new", "tide");
  assert.equal(r.exit, 0, r.said);
  r = run("media", "tide");
  assert.equal(r.exit, 0, r.said);
  put("topics/tide/reel.ts", readFileSync(join(root, "topics/tide/reel.ts"), "utf8").replace("clips: [", 'clips: [{ src: "a.mov", beats: 4 },'));
  r = run("peek", "tide", "1");
  assert.equal(r.exit, 0, r.said);
});

test("posts that are only just started do not stop the others", () => {
  for (const [name, kind] of [["dunes", "reel"], ["pier", "story"], ["reef", "carousel"]]) assert.equal(run("new", name, kind).exit, 0);
  put("topics/pier/scenes.tsx", "export const Scene = () => null;\n");
  put("topics/reef/slides.tsx", "export const Slide = () => null;\n");
  let r = run("frames", "wave");
  assert.equal(r.exit, 0, r.said);
  r = run("regress", "save");
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /dunes.*no clips yet/);
  assert.match(r.said, /baseline saved: 3 frames/);
  r = run("titles", "all");
  assert.match(r.said, /FAIL dunes.*no clips yet/);
  assert.match(r.said, /== tide/);
  assert.equal(r.exit, 1);
});

test("asked for by name, each of those says what it still needs", () => {
  for (const [args, said] of [
    [["frames", "pier"], /pier.*no lines yet/], [["carousel", "reef", "look"], /reef.*no slides yet/],
    [["titles", "dunes"], /dunes.*no clips yet/], [["derive", "dunes"], /dunes.*no clips yet/], [["check", "dunes"], /FAIL dunes.*no clips yet/],
    [["derive", "reef"], /reef is a carousel: npm run carousel reef/], [["derive", "pier"], /pier is a story: npm run frames pier/], [["check", "nowhere"], /no topics\/nowhere/],
  ] as const) {
    const r = run(...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.match(r.said, said);
    assert.doesNotMatch(r.said, /\n    at /, `${args} ends in code`);
  }
});

test("placing the titles again does not make them look newer than the finished video", () => {
  const file = join(root, "topics/tide/layout.json"), old = new Date("2026-10-01T10:00:00Z");
  let r = run("layout", "tide");
  assert.equal(r.exit, 0, r.said);
  utimesSync(file, old, old);
  r = run("layout", "tide");
  assert.equal(r.exit, 0, r.said);
  assert.equal(statSync(file).mtimeMs, old.getTime());
});

test("saving the old frames again keeps those of a reel that can't be drawn just now", () => {
  const file = "topics/tide/reel.ts", good = readFileSync(join(root, file), "utf8"), saved = () => readFileSync(join(root, ".cache/regress/baseline.json"), "utf8");
  const before = JSON.parse(saved());
  assert.ok(before["tide@0"]);
  put(file, good.replace("beats: 4", 'beats: "four"'));
  const r = run("regress", "save");
  put(file, good);
  assert.equal(r.exit, 1, r.said);
  assert.match(r.said, /FAIL tide/);
  assert.deepEqual(JSON.parse(saved()), before);
});

test("when a clip can't be steadied, the reason is said", () => {
  const file = "topics/tide/reel.ts", good = readFileSync(join(root, file), "utf8");
  put(".cache/bin/stab", "#!/bin/sh\necho 'no frames in this film' >&2\nexit 1\n");
  chmodSync(join(root, ".cache/bin/stab"), 0o755);
  put(file, good.replace("beats: 4", "beats: 4, stabilize: true"));
  const r = run("derive", "tide");
  put(file, good);
  assert.equal(r.exit, 1, r.said);
  assert.match(r.said, /a\.mov.*no frames in this film/);
  assert.deepEqual(readdirSync(join(root, "public/tide/derived")).filter((f) => f.endsWith(".said")), []);
});
