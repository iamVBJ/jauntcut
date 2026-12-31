// Checks captions of a few words at a time, against the voice, and the frame of a series. No browser, no render.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { FPS } from "../src/lib";
import type { Story } from "../src/story/schema";
import { progress, seriesText } from "../src/story/series";
import { keyed, LEAST, type Short, shortCaptions } from "../src/story/short";
import { checkScript, onlyDrawn } from "./script-rules";
import { type Alignment, cueTime, estimateVoice, lineTimes, sceneLines, spokenText, type StoryLine } from "../src/story/timing";

const frame = (s: number) => Math.round(s * FPS);
const startsOf = (lines: StoryLine[], a: Alignment) => {
  const t = lineTimes(lines, a);
  return [...t.map((l, i) => (i ? frame(l.from) : 0)), frame(t.at(-1)!.to + 0.6)];
};
const cut = (lines: StoryLine[], held = lines.map((_, i) => i), a = estimateVoice(lines).alignment) => shortCaptions(lines, a, held, startsOf(lines, a));
const said = (s: Short[]) => s.map((p) => p.words);
const count = (s: string) => s.split(/\s+/).length;

test("two to four words each, and all of them in order", () => {
  const caption = "India is nearly two pieces joined by one very thin strip of land near Nepal";
  const pieces = said(cut([{ caption }]));
  assert.equal(pieces.join(" "), caption);
  for (const p of pieces) assert.ok(count(p) >= 2 && count(p) <= 4, p);
});

test("a pause in the sentence is where it is cut, before anything else", () => {
  assert.deepEqual(said(cut([{ caption: "Two countries refuse it, and nobody knows why." }])), ["Two countries refuse it,", "and nobody knows why."]);
});

test("one word before a pause goes with what follows, and a line of one word stands alone", () => {
  assert.deepEqual(said(cut([{ caption: "Why, then, did both say no?" }])).join(" "), "Why, then, did both say no?");
  for (const p of said(cut([{ caption: "Why, then, did both say no?" }]))) assert.ok(count(p) > 1, p);
  assert.deepEqual(said(cut([{ caption: "Why?" }, { caption: "It is a long tale." }]))[0], "Why?");
});

test("five words left over are three and two, never four and one", () => {
  assert.deepEqual(said(cut([{ caption: "The shore dropped very fast" }])).map(count), [3, 2]);
});

test("a number stays with the word it counts, and a small word with what it leads to", () => {
  for (const caption of ["It cost them about 2 million pounds in all", "They were just 22 kilometres apart there"]) for (const p of said(cut([{ caption }]))) assert.doesNotMatch(p, /\d$/, p);
  for (const p of said(cut([{ caption: "The sea came over the wall that night" }]))) assert.doesNotMatch(p, / the$/, p);
});

test("a number in words is never cut, however long, so that no other number is read", () => {
  for (const [caption, whole] of [["Nearly two hundred and fifty thousand people died that night.", "two hundred and fifty thousand"], ["The wave was twenty one metres high and very fast", "twenty one metres"]]) {
    const pieces = said(cut([{ caption }])), s = { lines: [{ caption }], sources: [] } as unknown as Story;
    assert.equal(pieces.join(" "), caption);
    assert.ok(pieces.some((p) => p.includes(whole)), pieces.join(" | "));
    assert.deepEqual(pieces.flatMap((p) => onlyDrawn(p, s)), []);
  }
});

test("\"not\" is never cut from what it denies", () => {
  for (const caption of ["The people there did not feel a thing at all", "We know that they cannot ever go back home"]) for (const p of said(cut([{ caption }]))) assert.doesNotMatch(p, / (not|cannot)$/, p);
});

test("a quick word on a line of its own stays for as long as it is said", () => {
  assert.deepEqual(shortCaptions([{ caption: "No." }], estimateVoice([{ caption: "No." }]).alignment, [0], [0, 26]), [{ words: "No.", from: 0, frames: 26 }]);
});

test("a longer line that is over too soon is refused, also when it is one piece", () => {
  assert.throws(() => shortCaptions([{ caption: "Nobody saw it" }], estimateVoice([{ caption: "Nobody saw it" }]).alignment, [0], [0, 20]), /too short to read it in 1 piece/);
});

test("words of two lines are never in one piece", () => {
  const all = said(cut([{ caption: "One thin strip" }, { caption: "holds it together" }]));
  assert.deepEqual(all, ["One thin strip", "holds it together"]);
});

test("each piece starts as its first word is spoken, and stays until the next", () => {
  const lines = [{ caption: "Nobody there had felt a thing, and then the sea came in." }], { alignment: a } = estimateVoice(lines), pieces = cut(lines);
  assert.equal(pieces[0].from, 0);
  assert.equal(pieces.find((p) => p.words.startsWith("and then"))!.from, frame(cueTime(lines, a, [0], "and then")));
  pieces.slice(1).forEach((p, i) => assert.equal(p.from, pieces[i].from + pieces[i].frames));
  assert.equal(pieces.at(-1)!.from + pieces.at(-1)!.frames, startsOf(lines, a)[1]);
});

test("in a later scene, time is counted from where that scene starts", () => {
  const lines = [{ caption: "The first scene has these words." }, { caption: "The second has others in it." }], pieces = cut(lines, [1]);
  assert.equal(pieces[0].from, 0);
  assert.deepEqual(pieces.map((p) => p.words).join(" "), lines[1].caption);
});

test("what is written \"1700\" comes when \"seventeen hundred\" is said", () => {
  const lines = [{ caption: "It happened on one cold night, 1700 was the year, they say.", say: "[softly] It happened on one cold night, seventeen hundred was the year, they say." }], { alignment: a } = estimateVoice(lines);
  assert.equal(cut(lines).find((p) => p.words.startsWith("1700"))!.from, frame(cueTime(lines, a, [0], "seventeen")));
  assert.equal(cut(lines).find((p) => p.words.startsWith("they"))!.from, frame(cueTime(lines, a, [0], "they say")));
});

test("a tag for the voice is never on the screen", () => {
  assert.ok(!said(cut([{ caption: "The sea came in.", say: "[whispers] The sea [pause] came in." }])).join(" ").includes("["));
});

test("none is shown for less than half a second, however fast it is said", () => {
  const lines = [{ caption: "Go now, run fast, up there, no stops, then on and on we went for hours." }], { alignment: a } = estimateVoice(lines);
  const fast = { ...a, character_start_times_seconds: a.character_start_times_seconds.map((t) => t / 4), character_end_times_seconds: a.character_end_times_seconds.map((t) => t / 4) };
  const pieces = cut(lines, [0], fast);
  assert.equal(said(pieces).join(" "), lines[0].caption);
  for (const p of pieces) assert.ok(p.frames >= LEAST, `${p.words}: ${p.frames}`);
});

test("a line too short for its words says so, and doesn't show them for an instant", () => {
  const lines = [{ caption: "One two three four five six." }], { alignment: a } = estimateVoice(lines);
  assert.throws(() => shortCaptions(lines, a, [0], [0, 20]), /"One two three four five six\." is on the screen for 0\.3 s/);
});

test("key words are found across a piece's words, and one that isn't said is refused", () => {
  const pieces = cut([{ caption: "It hangs on one thin strip of land." }]);
  const marked = keyed(pieces, ["thin strip"]).flat().filter((w) => w.key).map((w) => w.text);
  assert.deepEqual(marked, ["thin", "strip"]);
  assert.throws(() => keyed(pieces, ["thick strip"]), /"thick strip"/);
});

test("in Hindi a danda ends a sentence too", () => {
  assert.deepEqual(said(cut([{ caption: "यह ज़मीन किसी की नहीं है। क्यों नहीं है भला?" }])).some((p) => /।\s/.test(p)), false);
});

test("every recording on this Mac keeps all of its words, two to four at a time", async (t) => {
  let read = 0;
  for (const slug of readdirSync("topics")) {
    const voice = join("topics", slug, "voice.json");
    if (!existsSync(voice) || !existsSync(join("topics", slug, "story.ts"))) continue;
    const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story }, { alignment } = JSON.parse(readFileSync(voice, "utf8")) as { alignment: Alignment };
    if (alignment.characters.join("") !== spokenText(story.lines)) {
      t.diagnostic(`NOT CHECKED: ${slug}, its recording is of other words`);
      continue;
    }
    const starts = startsOf(story.lines, alignment);
    for (const held of sceneLines(story.lines)) {
      const pieces = shortCaptions(story.lines, alignment, held, starts);
      assert.equal(said(pieces).join(" "), held.map((i) => story.lines[i].caption.trim().replace(/\s+/g, " ")).join(" "), slug);
      for (const p of pieces) assert.ok(p.frames >= LEAST && count(p.words) <= 4, `${slug}: ${p.words}, ${p.frames} frames`);
    }
    read++;
  }
  t.diagnostic(`${read} recordings read`);
});

// ---- the frame of a series ----
const inSeries = { slug: "x", title: "X", voice: { id: "v", name: "V" }, series: { name: "Case files", number: 4 }, lines: [{ caption: "A thin strip." }], sources: [] } as Story;
test("the number of the series needs no source, and the same number in any other words does", () => {
  assert.equal(seriesText(inSeries.series!), "Case files · 4");
  assert.deepEqual(onlyDrawn("Case files · 4", inSeries), []);
  for (const words of ["4", "Case files · 5", "Case files · 4 km", "4 countries"]) assert.equal(onlyDrawn(words, inSeries).length, 1, words);
  assert.equal(onlyDrawn("Case files · 4", { ...inSeries, series: undefined }).length, 1);
});
test("a series without a name, or with half a number, is told by the script check", () => {
  for (const series of [{ name: " ", number: 1 }, { name: "Case files", number: 1.5 }, { name: "Case files", number: 0 }]) assert.match(checkScript({ ...inSeries, series }, "2026-12-30").problems.join(), /series/);
  assert.doesNotMatch(checkScript(inSeries, "2026-12-30").problems.join(), /series/);
});
test("the line has a piece for each scene, as long as it lasts, and fills in time", () => {
  const starts = [0, 100, 400, 500], at = (now: number) => progress(starts, now, 840);
  const pieces = at(0);
  assert.equal(pieces.length, 3);
  assert.equal(pieces.at(-1)!.x + pieces.at(-1)!.w, 840);
  assert.ok(Math.abs(pieces[1].w - 3 * pieces[0].w) < 1e-9);
  assert.deepEqual(at(0).map((p) => p.done), [0, 0, 0]);
  const half = at(250);
  assert.deepEqual([half[0].done === half[0].w, half[1].done === half[1].w / 2, half[2].done], [true, true, 0]);
  assert.deepEqual(at(900).map((p) => p.done), at(0).map((p) => p.w));
  assert.equal(progress([0, 60], 30, 840)[0].done, 420, "a story of one scene");
});
