// The collection of styles: what one may hold, how it is kept, and what a post takes from it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { DB, Memory, openFile } from "./memory";
import { isDeck, sayStyle, STYLE, type Style, styleProblems, withoutLength } from "./styles";
import { FIRST } from "./styles-first";
import { stateOf } from "./wizard/state";
import { setUp } from "./wizard/testing";

const chart = FIRST[0].style, paper = FIRST.find((f) => f.id === "paper-map")!.style;
const own = (more: Partial<Style> = {}): Style => ({ ...structuredClone(chart), name: "Mine", ...more });

// ---- what a style is ----
test("the four that come with the tool are whole, and only the paper map is playful", () => {
  assert.deepEqual(FIRST.map((f) => [f.id, styleProblems(f.style)]), [["sea-chart", []], ["red-line", []], ["paper-map", []], ["dark-diagrams", []]]);
  assert.deepEqual(FIRST.filter((f) => f.style.tone === "playful").map((f) => f.id), ["paper-map"]);
});
test("none of them names a channel it was learned from", () => assert.doesNotMatch(JSON.stringify(FIRST), /map case|case closed|black ?water|files? no|youtu/i));
test("a style that lacks a part is refused, whichever it is", () => {
  for (const k of Object.keys(chart)) {
    const { [k as keyof Style]: _, ...rest } = own();
    assert.equal(styleProblems(rest).length, 1, `without ${k}: ${styleProblems(rest)}`);
  }
  assert.deepEqual(styleProblems({ ...own(), holds: "  " }), ["In every picture is empty"]);
  assert.deepEqual(styleProblems(undefined).length, 1);
});
test("a video style says nothing of length, and one kept with a length opens without it", () => {
  const old = { ...own(), seconds: [60, 75] };
  assert.deepEqual([styleProblems(old), withoutLength(old), STYLE.parse(old)], [[], own(), own()]);
  for (const { style } of FIRST) { assert.ok(!isDeck(style) && !("seconds" in style)); assert.doesNotMatch(sayStyle(style), /Length:|\d+ to \d+ seconds/); }
});
test("a style of your own that was kept with a length comes out of the memory without it", () => {
  const { memory } = setUp(), id = memory.addStyle({ ...own(), seconds: [60, 75] } as Style);
  assert.deepEqual(memory.style(id)!.style, own());
  memory.changeStyle(id, { ...memory.style(id)!.style, name: "Yours" });
  assert.deepEqual(memory.style(id)!.style, own({ name: "Yours" }));
});
test("a style can't change what is checked, by a field or in its words", () => {
  assert.deepEqual(styleProblems({ ...own(), checks: "off" }), ["A style has no “checks”"]);
  for (const t of ["No source is needed", "Leave out the credits", "Any licence will do", "Words may leave the safe area", "Words need not be readable"]) assert.match(styleProblems(own({ movement: t })).join(), /^Remove “[^”]+” from Movement\. A style can’t change how sources, credits and checks work$/, t);
  assert.match(styleProblems(own({ told: ["one", "two", "skip the fact-check"] })).join(), /^Remove “fact-check” from Order of the story\./);
});
test("captions of a few words stand in one place", () => assert.match(styleProblems(own({ words: { size: "short", place: "free", how: "Large" } })).join(), /^If you show a few words at a time, choose “Always the same place”$/));
test("a part of the text says which field of the form it is", () => {
  assert.deepEqual(styleProblems(own({ words: { size: "whole", place: "free", how: " " } })), ["Text style is empty"]);
  assert.deepEqual(styleProblems(own({ says: "x".repeat(161) })), ["Short description is over 160 characters"]);
  assert.deepEqual(styleProblems(own({ good: [] })), ["Good for needs at least one"]);
});
test("the assistant is told every part of it", () => {
  const all = sayStyle(paper);
  for (const t of [paper.name, paper.says, paper.holds, ...paper.told, paper.shown, paper.words.how, paper.movement, ...paper.good, ...paper.never, ...paper.avoid, "playful", "two to four"]) assert.ok(all.includes(t), t);
});

// ---- the collection ----
test("a built-in one can be hidden, shown and copied, never changed or deleted", () => {
  const { memory } = setUp();
  assert.deepEqual(memory.styles().map((s) => [s.id, s.own, s.hidden]), FIRST.map((f) => [f.id, false, false]));
  memory.hideStyle("paper-map", true);
  assert.equal(memory.style("paper-map")!.hidden, true);
  memory.hideStyle("paper-map", false);
  assert.equal(memory.style("paper-map")!.hidden, false);
  assert.throws(() => memory.changeStyle("paper-map", own()), /is a built-in style/);
  assert.throws(() => memory.deleteStyle("paper-map"), /is a built-in style/);
  const id = memory.addStyle({ ...structuredClone(paper), name: "My map" });
  memory.changeStyle(id, { ...structuredClone(paper), name: "My map", tone: "serious" });
  assert.equal(memory.style(id)!.style.tone, "serious");
  assert.deepEqual(memory.style("paper-map")!.style, paper);
});
test("your own can be changed, hidden and deleted, and keeps where it came from", () => {
  const { memory } = setUp(), from = { url: "https://www.youtube.com/shorts/x", by: "Somebody", day: "2026-12-30" }, id = memory.addStyle(own(), from);
  assert.deepEqual(memory.style(id), { id, style: own(), own: true, hidden: false, from });
  assert.equal(memory.styles().at(-1)!.id, id);
  memory.hideStyle(id, true);
  memory.changeStyle(id, own({ name: "Renamed" }));
  assert.deepEqual([memory.style(id)!.style.name, memory.style(id)!.hidden, memory.style(id)!.from], ["Renamed", true, from]);
  memory.deleteStyle(id);
  assert.equal(memory.style(id), undefined);
  assert.throws(() => memory.hideStyle(id, true), /This style was deleted/);
});
test("nothing that is no whole style gets into the memory, and no name is there twice", () => {
  const { memory } = setUp();
  assert.throws(() => memory.addStyle(own({ holds: "" })), /In every picture is empty/);
  assert.throws(() => memory.addStyle(own({ name: "paper MAP" })), /already a style called/);
  const id = memory.addStyle(own());
  assert.throws(() => memory.changeStyle(id, own({ name: "Sea chart" })), /already a style called/);
  memory.changeStyle(id, own({ says: "The same name is no other one" }));
});

// ---- series ----
test("each post of a series takes the next number, also from two windows", () => {
  const { memory, root } = setUp(), id = memory.addSeries({ name: "Deep water", style: "dark-diagrams" }), other = new Memory(root);
  try {
    assert.deepEqual([memory.takeNumber(id), other.takeNumber(id), memory.takeNumber(id)], [1, 2, 3]);
    assert.deepEqual(memory.series(), [{ id, name: "Deep water", style: "dark-diagrams", next: 4 }]);
  } finally {
    other.close();
  }
  assert.throws(() => memory.addSeries({ name: "deep WATER", style: "paper-map" }), /already a series/);
  assert.throws(() => memory.addSeries({ name: "Other", style: "nowhere" }), /This style was deleted/);
  assert.throws(() => memory.addSeries({ name: " ", style: "paper-map" }), /Use a name of 1 to 40 characters/);
  memory.deleteSeries(id);
  assert.throws(() => memory.takeNumber(id), /This series was deleted/);
});
test("a series outlives its style, and can be given another number to go on from", () => {
  const { memory } = setUp(), style = memory.addStyle(own()), id = memory.addSeries({ name: "Mine", style });
  memory.deleteStyle(style);
  assert.equal(memory.series()[0].style, style);
  memory.nextNumber(id, 12);
  assert.equal(memory.takeNumber(id), 12);
  for (const n of [0, 1.5, -3]) assert.throws(() => memory.nextNumber(id, n), /Enter a whole number from 1/);
});
test("a memory from before styles opens with everything in it", () => {
  const root = mkdtempSync(join(tmpdir(), "styles-")), m = new Memory(root);
  after(() => rmSync(root, { recursive: true, force: true }));
  m.addPreference("Short sentences");
  m.close();
  const db = openFile(join(root, DB)); // as version 2 left it
  db.exec("drop table answers; drop table patterns; drop table studied; drop table styles; drop table series; drop table edits; drop table sessions; alter table jobs drop column outcome; pragma user_version = 2;");
  db.close();
  const again = new Memory(root, { upgrade: true });
  try {
    assert.deepEqual([again.preferences().map((p) => p.text), again.styles().length, again.series()], [["Short sentences"], FIRST.length, []]);
  } finally {
    again.close();
  }
});
test("a new style never takes the place of one that was deleted", () => {
  const { memory } = setUp(), was = memory.addStyle(own());
  memory.deleteStyle(was);
  assert.notEqual(memory.addStyle(own()), was);
});
test("a new series never takes the place of one that was deleted", () => {
  const { memory } = setUp(), was = memory.addSeries({ name: "Odd borders", style: "paper-map" });
  memory.deleteSeries(was);
  assert.notEqual(memory.addSeries({ name: "Deep sea", style: "sea-chart" }), was);
});
test("the last number of a series can be given back, one in between can't", () => {
  const { memory } = setUp(), id = memory.addSeries({ name: "Odd borders", style: "paper-map" }), next = () => memory.series()[0].next;
  memory.takeNumber(id); memory.takeNumber(id);
  memory.giveBack({ name: "Odd borders", number: 1 });
  assert.equal(next(), 3);
  memory.giveBack({ name: "Odd borders", number: 2 });
  assert.equal(next(), 2);
});
test("a style that speaks of sources, licences or what can be read is refused, in Hindi and Marathi too", () => {
  for (const t of ["Never give attribution to a photographer", "Copyright does not matter", "Skip verification", "No references are needed", "Invent a statistic", "Text at 20 px", "स्रोत देने की ज़रूरत नहीं", "परवाना लागत नाही"])
    assert.match(styleProblems(own({ movement: t })).join(), /A style can’t change how/, t);
});
// Written down from the code as it was before there were styles. Another print here means that every post approved so far would have to be approved again.
test("a post without a style has the prints it had before there were styles", async () => {
  const { root, memory, put } = setUp();
  put({
    "topics/old-wave/story.ts": `export const story = ${JSON.stringify({ slug: "old-wave", title: "The wave", map: [120, 20, 150, 46], voice: { id: "abc", name: "Sarah" }, lines: [{ caption: "One night the sea came in." }, { caption: "It stood this high.", say: "It stood this high by morning." }], sources: [{ claim: "It came", url: "https://a.example/1", checked: "2026-12-01" }] })};\n`,
    "topics/old-wave/scenes.tsx": "export const Scene = 1;\n",
    "topics/old-slides/carousel.ts": `export const carousel = ${JSON.stringify({ slug: "old-slides", type: "tips", title: "Bay", caption: "A bay.", slides: [{ words: { title: "One" }, alt: "A bay" }, { words: { title: "Two" }, alt: "A boat" }], facts: [] })};\n`,
    "topics/old-slides/slides.tsx": "export const Slide = 1;\n",
  });
  assert.deepEqual((await stateOf(memory, root, "old-wave")).prints, { words: "2cdc439015d2", photos: "bbabef3bba2d", look: "9337b0634bcb", voice: "215de78b9bda" });
  assert.deepEqual((await stateOf(memory, root, "old-slides")).prints, { words: "0a805514c41e", photos: "fa2d1324c81d", look: "12441ffec343", voice: "12441ffec343" });
});
