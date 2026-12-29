// Checks that a footage reel can't pass on an old song, old footage or a lost sound. Nothing is drawn.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { clipSchema } from "../src/schema";
import { frameChanges, letterProblem, musicProblem, originalProblem, soundProblem } from "./reel-rules";

const roots: string[] = [];
after(() => roots.forEach((d) => rmSync(d, { recursive: true, force: true })));

// ---- footage ----
const clip = { slug: "tide", src: "a.mov", original: { name: "a.mov", bytes: 100, at: 50 }, twins: [] as string[] };
test("a title in Hindi or Marathi is refused, wherever it stands, as it would be drawn in pieces", () => {
  const reel = { hook: "The café by the sea", place: "Chiang Mai", closing: null as string | null, clips: [{ src: "हिंदी.mov" }, { src: "a.mov", scene: { text: "RACE DAY" } }] };
  assert.equal(letterProblem(reel), undefined);
  assert.match(letterProblem({ ...reel, hook: "समुद्र के किनारे" })!, /"समुद्र के किनारे".*letter by letter/);
  assert.match(letterProblem({ ...reel, closing: "फिर मिलेंगे" })!, /फिर मिलेंगे/);
  assert.match(letterProblem({ ...reel, clips: [{ src: "a.mov", scene: { text: "रेस" } }] })!, /रेस/);
});

test("footage prepared from the file that is there passes", () => {
  assert.equal(originalProblem({ ...clip, made: { from: "a.mov\t100\t50", at: 60 } }), undefined);
  assert.equal(originalProblem({ ...clip, original: undefined, made: { from: "a.mov\t100\t50", at: 60 } }), undefined);
});
test("footage replaced under the same name fails, even when the new file has an older date", () => {
  for (const from of ["a.mov\t99\t50", "a.mov\t100\t51"]) assert.match(originalProblem({ ...clip, made: { from, at: 60 } })!, /a\.mov changed after it was prepared.*npm run media tide/);
});
test("without a note of what it was made from, a newer original fails", () => {
  assert.match(originalProblem({ ...clip, made: { at: 49 } })!, /changed after it was prepared/);
  assert.equal(originalProblem({ ...clip, made: { at: 50 } }), undefined);
});
test("two originals that share one prepared file are never mixed up", () => {
  assert.match(originalProblem({ ...clip, twins: ["a.mp4"], made: { from: "a.mp4\t7\t7", at: 60 } })!, /made from a\.mp4/);
  assert.equal(originalProblem({ ...clip, twins: ["a.mp4"], made: { from: "a.mov\t100\t50", at: 60 } }), undefined);
  assert.match(originalProblem({ ...clip, twins: ["a.mp4"], made: { at: 60 } })!, /a\.mov and a\.mp4/);
});

test("a name in reel.ts with other capitals is still the same file, as it is for the Mac", () => {
  const other = { ...clip, src: "a.MOV", original: { name: "a.MOV", bytes: 100, at: 50 }, twins: ["a.mov"] };
  assert.equal(originalProblem({ ...other, made: { from: "a.mov\t100\t50", at: 60 } }), undefined);
  assert.equal(originalProblem({ ...other, made: { at: 60 } }), undefined);
  assert.match(originalProblem({ ...other, made: { from: "a.mov\t99\t50", at: 60 } })!, /changed after it was prepared/);
  assert.match(originalProblem({ ...other, twins: ["a.mov", "a.mp4"], made: { at: 60 } })!, /a\.MOV and a\.mp4 share/);
});

// ---- the song ----
const music = { slug: "tide", file: "music.wav" as string | null, source: "a.mp3" as string | null, made: { from: "a.mp3\t10\t5", at: 9 } as { from?: string; at: number }, files: [{ name: "a.mp3", bytes: 10, at: 5 }] };
const guide = { name: "song:funkytown", bytes: 30, at: 3, title: "Funkytown - Lipps Inc." };
test("the song that was prepared passes", () => {
  assert.deepEqual(musicProblem(music), {});
  assert.deepEqual(musicProblem({ ...music, song: guide, files: [], source: guide.title, made: { from: "song:funkytown\t30\t3", at: 9 } }), {});
});
test("a song named in reel.ts but not prepared fails, whether another track was prepared or none", () => {
  assert.match(musicProblem({ ...music, song: guide }).problem!, /cut to a\.mp3.*funkytown.*npm run media tide/);
  assert.match(musicProblem({ ...music, song: guide, made: { at: 9 } }).problem!, /cut to a\.mp3.*funkytown/);
  assert.match(musicProblem({ ...music, song: guide, file: null, source: null }).problem!, /funkytown.*not prepared.*npm run media tide/);
});
test("a song whose guide was made again fails until it is prepared again", () => {
  const made = { from: "song:funkytown\t30\t2", at: 9 };
  assert.match(musicProblem({ ...music, song: guide, source: guide.title, made }).problem!, /changed after it was prepared/);
  assert.match(musicProblem({ ...music, song: { ...guide, at: 10 }, source: guide.title, made: { at: 9 } }).problem!, /changed after it was prepared/);
});
test("a song taken out of reel.ts fails while the reel is still cut to it", () => {
  const made = { from: "song:funkytown\t30\t3", at: 9 };
  assert.match(musicProblem({ ...music, source: guide.title, made }).problem!, /cut to Funkytown.*a\.mp3/);
  assert.match(musicProblem({ ...music, files: [], source: guide.title, made }).problem!, /cut to Funkytown.*names no song/);
});
test("a file in the music folder that was not prepared, or was changed or swapped since, fails", () => {
  assert.match(musicProblem({ ...music, file: null, source: null }).problem!, /a\.mp3.*not prepared/);
  assert.match(musicProblem({ ...music, files: [{ name: "a.mp3", bytes: 11, at: 5 }] }).problem!, /a\.mp3 changed after it was prepared/);
  assert.match(musicProblem({ ...music, files: [{ name: "b.mp3", bytes: 10, at: 5 }] }).problem!, /cut to a\.mp3.*b\.mp3/);
});
test("a second track, and an original that is gone, are said", () => {
  assert.match(musicProblem({ ...music, files: [...music.files, { name: "b.mp3", bytes: 1, at: 1 }] }).note!, /2 tracks.*a\.mp3/);
  assert.match(musicProblem({ ...music, files: [] }).note!, /a\.mp3.*no longer/);
  assert.deepEqual(musicProblem({ ...music, files: [], file: null, source: null }), {});
});

// ---- a clip's own sound ----
const sounds = (extra: object) => clipSchema.parse({ src: "a.mov", beats: 4, sound: 0.6, ...extra });
test("a clip that asks for its own sound fails with anything that makes a silent copy of it", () => {
  for (const [extra, said] of [[{ reverse: true }, "reverse"], [{ smooth: true, speed: 0.5 }, "smooth"], [{ stabilize: true }, "stabilize"], [{ enhance: true }, "enhance"], [{ faceLift: 0.3 }, "faceLift"], [{ paint: 0.5 }, "paint"], [{ interpolate: true }, "interpolate"]] as const)
    assert.match(soundProblem(sounds(extra), { audio: true, mode: "embed" })!, new RegExp(`own sound.*${said}`), said);
});
test("it fails too when the footage has no sound, or the upload carries none", () => {
  assert.match(soundProblem(sounds({}), { audio: false, mode: "embed" })!, /has no sound/);
  assert.match(soundProblem(sounds({}), { audio: true, mode: "instagram" })!, /instagram/);
  assert.equal(soundProblem(sounds({}), { audio: true, mode: "embed" }), undefined);
  assert.equal(soundProblem(sounds({ sound: 0, reverse: true }), { audio: false, mode: "instagram" }), undefined);
});

// ---- old reels against their saved frames ----
test("a reel with no saved frames is not reported as unchanged", () => {
  assert.deepEqual(frameChanges({ "tide@0": "x" }, { "tide@0": "x" }), { compared: 1, changed: [], missing: [], unsaved: [] });
  assert.deepEqual(frameChanges({ "tide@0": "x", "tide@60": "y" }, { "tide@0": "z", "coast@0": "x" }), { compared: 1, changed: ["tide@0"], missing: ["tide@60"], unsaved: ["coast@0"] });
});

// ---- the real prepare.sh, on small films it makes itself ----
const film = (file: string, colour: string) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=${colour}:s=1080x1920:r=30:d=0.5`, "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", file]).status, 0);
const topic = () => {
  const root = mkdtempSync(join(tmpdir(), "reel-")), raw = join(root, "topics/tide/raw"), pub = join(root, "public/tide");
  roots.push(root);
  for (const d of [raw, join(root, "bin"), join(root, "scripts")]) mkdirSync(d, { recursive: true });
  writeFileSync(join(root, "bin/npx"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(root, "bin/npx"), 0o755);
  cpSync("scripts/prepare.sh", join(root, "scripts/prepare.sh"));
  const media = (what = "tide") => spawnSync("bash", ["scripts/prepare.sh", what], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` } });
  const colour = () => [...spawnSync("ffmpeg", ["-v", "error", "-i", join(pub, "a.mp4"), "-vf", "scale=1:1", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]).stdout];
  return { root, raw, pub, media, colour };
};
test("preparing again leaves what has not changed, and takes a replaced file", () => {
  const { raw, pub, media, colour } = topic();
  film(join(raw, "a.mov"), "red");
  assert.equal(media().status, 0);
  assert.ok(colour()[0] > 200 && colour()[2] < 60);
  assert.match(media().stdout, /== tide\n(?!.*video a)/);
  film(join(raw, "a.mov"), "blue");
  const again = media();
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /video a .*replaced/);
  assert.ok(colour()[2] > 200 && colour()[0] < 60, String(colour()));
  assert.match(readFileSync(join(pub, ".a.mp4.from"), "utf8"), /^a\.mov\t\d+\t[\d.]+$/);
  assert.deepEqual(readdirSync(pub).filter((f) => f.includes("part")), []);
});
test("footage that was prepared ends with what comes next, one that failed or was one of many does not", () => {
  const { root, raw, media } = topic(), log = join(root, "asked.txt"), asked = () => (existsSync(log) ? readFileSync(log, "utf8") : "");
  writeFileSync(join(root, "bin/npx"), `#!/bin/sh\necho "$@" >> "${log}"\n`);
  film(join(raw, "a.mov"), "red");
  assert.equal(media("all").status, 0);
  assert.doesNotMatch(asked(), /status\.ts/);
  assert.equal(media().status, 0);
  assert.match(asked(), /tsx scripts\/status\.ts tide\n$/);
  rmSync(log);
  writeFileSync(join(raw, "b.mov"), "not a film");
  assert.equal(media().status, 1);
  assert.doesNotMatch(asked(), /status\.ts/);
});
test("two files that would share one prepared file are said, and it exits with an error", () => {
  const { raw, pub, media } = topic();
  for (const [f, colour] of [["my film.mov", "red"], ["My Film.mp4", "blue"], ["a.mov", "red"]]) film(join(raw, f), colour);
  const r = media();
  assert.equal(r.status, 1);
  for (const f of ["my film.mov", "My Film.mp4"]) assert.match(r.stdout, new RegExp(`FAIL ${f} shares its name`));
  assert.deepEqual(readdirSync(pub).filter((f) => !f.startsWith(".")), ["a.mp4"], "the rest is prepared");
});
test("a file cut short while it was being prepared is not taken for a finished one", () => {
  const { root, raw, pub, media } = topic();
  film(join(raw, "a.mov"), "red");
  const real = spawnSync("which", ["ffmpeg"], { encoding: "utf8" }).stdout.trim();
  // Writes a little of the file, then stops as Ctrl-C would.
  writeFileSync(join(root, "bin/ffmpeg"), `#!/bin/bash\n"${real}" "$@"\nexit 130\n`);
  chmodSync(join(root, "bin/ffmpeg"), 0o755);
  assert.notEqual(media().status, 0);
  assert.ok(!existsSync(join(pub, "a.mp4")), "nothing under the finished name");
  rmSync(join(root, "bin/ffmpeg"));
  assert.equal(media().status, 0);
  assert.ok(existsSync(join(pub, "a.mp4")));
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(root, "topics/tide/media.json"), "utf8"))), ["a"]);
});
test("preparing every topic passes over what has no footage, and one that fails does not stop the rest", () => {
  const { root, raw, pub, media } = topic();
  film(join(raw, "a.mov"), "red");
  for (const [f, body] of [["topics/dunes/carousel.ts", ""], ["topics/bad/raw/b.mov", "not a film"], ["topics/lost/reel.ts", ""]]) {
    mkdirSync(join(root, f, ".."), { recursive: true });
    writeFileSync(join(root, f), body);
  }
  const r = media("all");
  assert.ok(existsSync(join(pub, "a.mp4")), "tide comes after all of those");
  assert.match(r.stdout, /dunes: a carousel, with no footage to prepare/);
  assert.match(r.stdout, /FAIL bad/);
  assert.match(r.stdout, /FAIL lost: .*topics\/lost\/raw/);
  assert.equal(r.status, 1);
  for (const d of ["bad", "lost"]) rmSync(join(root, "topics", d), { recursive: true });
  assert.equal(media("all").status, 0);
});
test("asked by name, a topic with no footage is not called missing", () => {
  const { root, media } = topic();
  mkdirSync(join(root, "topics/dunes"), { recursive: true });
  writeFileSync(join(root, "topics/dunes/story.ts"), "");
  const r = media("dunes");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /dunes: a story, with no footage to prepare/);
  assert.match(media("nowhere").stdout, /no topics\/nowhere/);
});
test("preparing again does not make the beats look newer than the finished video, unless the song was replaced", () => {
  const { root, media } = topic(), beats = join(root, "topics/tide/music.json"), song = join(root, "topics/tide/music/a.wav"), old = new Date("2026-10-01T10:00:00Z");
  cpSync("scripts/beats.py", join(root, "scripts/beats.py"));
  mkdirSync(join(root, "topics/tide/music"));
  const sing = (hz: number) => assert.equal(spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=${hz}:d=8,tremolo=f=2:d=0.9`, song]).status, 0);
  sing(440);
  assert.equal(media().status, 0);
  utimesSync(beats, old, old);
  assert.equal(media().status, 0);
  assert.equal(statSync(beats).mtimeMs, old.getTime());
  sing(441);
  assert.equal(media().status, 0);
  assert.ok(statSync(beats).mtimeMs > old.getTime());
});
