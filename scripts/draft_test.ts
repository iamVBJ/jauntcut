// Checks that a story can be drawn before its voice is recorded, on estimated times, and that
// nothing but stills and the live preview ever takes them for a recording. No voice service, no render.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { cueTime, estimateVoice, lineTimes, spokenText, voiceFor } from "../src/story/timing";
import { videoProblem } from "../src/story/draft";

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const LINES = [
  { caption: "In 1700, the sea came in.", say: "[softly] In seventeen hundred, the sea came in." },
  { caption: "Nobody there had felt a thing." },
  { caption: "Why?" },
];

test("an estimate lasts as long as the script check says the script does", () => {
  const { lines } = estimateVoice(LINES);
  near(lines[2].to, (14 / 135) * 60); // 7 + 6 + 1 words
});

test("lines follow one another, and no letter runs backwards", () => {
  const { lines, alignment: a } = estimateVoice(LINES);
  assert.equal(a.characters.join(""), spokenText(LINES));
  assert.deepEqual(lines, lineTimes(LINES, a));
  for (let i = 1; i < lines.length; i++) assert.ok(lines[i].from > lines[i - 1].to, `line ${i + 1} starts after line ${i} ends`);
  const s = a.character_start_times_seconds, e = a.character_end_times_seconds;
  assert.ok(s.every((t, i) => e[i] >= t && (!i || t >= e[i - 1] - 1e-9)));
});

test("a tag takes no time, a full stop is a longer rest than a comma, and a comma than a space", () => {
  const { lines, alignment } = estimateVoice(LINES);
  near(lines[0].from, 0);
  const at = (words: string) => cueTime(LINES, alignment, [0, 1, 2], words);
  const { alignment: b } = estimateVoice([{ caption: "aa aa, aa. aa" }]), s = b.character_start_times_seconds;
  const rest = (from: number, to: number) => s[to] - s[from]; // from the last letter of one word to the first of the next
  assert.ok(rest(4, 7) > rest(1, 3) && rest(8, 11) > rest(4, 7), `${rest(1, 3)}, ${rest(4, 7)}, ${rest(8, 11)}`);
  assert.ok(at("the sea") > at("seventeen") && at("Nobody") > at("came in"));
});

test("a year written in digits takes longer to say than a word as long", () => {
  const long = (w: string) => estimateVoice([{ caption: `${w} was a hard year for them` }]).alignment.character_start_times_seconds[4];
  assert.ok(long("1700") > 2 * long("That"));
});

test("a recording of these words is used as it is", () => {
  const { lines, alignment } = estimateVoice(LINES);
  const recorded = { lines: lines.map((l) => ({ from: l.from + 1, to: l.to + 1 })), alignment };
  const v = voiceFor(LINES, recorded);
  assert.equal(v.estimated, undefined);
  assert.equal(v.lines, recorded.lines);
  assert.equal(v.alignment, alignment);
});

test("without a recording, or with one of other words, the times are estimated and it says why", () => {
  assert.match(voiceFor(LINES, undefined).estimated!, /no voice is recorded/);
  const old = estimateVoice([{ caption: "Other words." }, LINES[1], LINES[2]]);
  const v = voiceFor(LINES, old);
  assert.match(v.estimated!, /words have changed/);
  assert.deepEqual(v.lines, estimateVoice(LINES).lines);
});

test("estimated times may be drawn as stills and in the live preview, never as a video", () => {
  const why = "no voice is recorded yet";
  assert.match(videoProblem("tide", why, { isRendering: true, stills: false })!, /npm run voice tide/);
  assert.equal(videoProblem("tide", why, { isRendering: true, stills: true }), undefined);
  assert.equal(videoProblem("tide", why, { isRendering: false, stills: false }), undefined);
  assert.equal(videoProblem("tide", undefined, { isRendering: true, stills: false }), undefined);
});

// ---- the commands, in a folder of their own ----
const inFolder = (files: Record<string, string>, script: string, ...args: string[]) => {
  const root = mkdtempSync(join(tmpdir(), "draft-"));
  try {
    for (const [f, body] of Object.entries({ "src/x": "", ...files })) {
      mkdirSync(join(root, f, ".."), { recursive: true });
      writeFileSync(join(root, f), body);
    }
    const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts", script), ...args], { cwd: root, encoding: "utf8" });
    let made = "";
    try { made = readFileSync(join(root, "src/topics.generated.ts"), "utf8"); } catch { /* not every command writes it */ }
    return { exit: r.status, said: r.stdout + r.stderr, made };
  } finally {
    rmSync(root, { recursive: true });
  }
};
const STORY = `export const story = ${JSON.stringify({ slug: "tide", title: "Tide", voice: { id: "v", name: "V" }, map: [0, 0, 1, 1], lines: LINES, sources: [], sound: { effects: [{ play: "thud", on: "the sea" }] } })};`;

test("a story with scenes and no voice is one of the stories, and has none", () => {
  const { exit, said, made } = inFolder({ "topics/tide/story.ts": STORY, "topics/tide/scenes.tsx": "export const Scene = () => null;" }, "topics.ts");
  assert.equal(exit, 0, said);
  assert.match(said, /stories: tide/);
  assert.match(made, /const voice0 = undefined;/);
  assert.doesNotMatch(made, /voice\.json/);
});

test("a recorded story still brings its voice", () => {
  const { made } = inFolder({ "topics/tide/story.ts": STORY, "topics/tide/scenes.tsx": "", "topics/tide/voice.json": "{}" }, "topics.ts");
  assert.match(made, /import voice0 from "\.\.\/topics\/tide\/voice\.json";/);
});

test("a story whose scenes draw a map it does not have is left out, by name", () => {
  const { exit, said, made } = inFolder({ "topics/tide/story.ts": STORY, "topics/tide/scenes.tsx": 'import land from "./map.json";' }, "topics.ts");
  assert.equal(exit, 0, said);
  assert.match(said, /story tide left out: its scenes need a map: npm run map tide/);
  assert.doesNotMatch(made, /tide/);
});

test("sound is not mixed under a voice that is not there", () => {
  const { exit, said } = inFolder({ "topics/tide/story.ts": STORY }, "sound.ts", "tide");
  assert.equal(exit, 1);
  assert.match(said, /no voice is recorded yet: npm run voice tide/);
});
