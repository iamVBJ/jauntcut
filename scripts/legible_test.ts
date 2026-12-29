// Checks which moments of a line count when its words are measured several times. Nothing is drawn.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DrawnText } from "../src/carousel/words";
import { type Moment, momentsIn, overTime } from "./legible";

const SOLID = 1;
const text = (words: string, solid = SOLID): DrawnText => ({ text: words, boxes: [{ left: 0, top: 0, right: 9, bottom: 9 }], size: 70, hidden: solid < 0.3, inks: [{ colour: [255, 255, 255, solid], gone: solid < 0.02, size: 70, boxes: [{ left: 0, top: 0, right: 9, bottom: 9 }] }] });
// One moment each half second. `solid` is how solid the word is at each; `hard` marks the moments it can't be read.
const run = (solid: (number | undefined)[], hard: number[], must: number[] = [solid.length - 1]) => {
  const judged: number[] = [];
  const moments: Moment[] = solid.map((s, i) => ({ f: i * 30, texts: s === undefined ? [] : [text("word", s)], must: must.includes(i) }));
  const said = overTime(moments, (texts, i) => {
    const ink = texts[0]?.inks![0];
    if (!ink || ink.gone || ink.changing || texts[0].hidden) return [];
    judged.push(i);
    return hard.includes(i) ? [{ key: ink.key!, said: '"word"', why: "is hard" }] : [];
  });
  return { ...said, judged };
};
const same = (n: number) => Array<number>(n).fill(1);

test("half a second or more of it fails, and says when", () => {
  assert.deepEqual(run(same(6), [2, 3, 4]).fails, ['"word" is hard (1.0 to 2.0 s)']);
});
test("a single moment is told, not failed", () => {
  const { fails, brief } = run(same(6), [2]);
  assert.deepEqual([fails, brief], [[], ['"word" is hard (at 1.0 s)']]);
});
test("two single moments apart are each told", () => {
  const { fails, brief } = run(same(6), [1, 3]);
  assert.deepEqual([fails, brief], [[], ['"word" is hard (at 0.5 s, at 1.5 s)']]);
});
test("in the still, or at the end, one moment is enough to fail", () => {
  assert.equal(run(same(6), [5]).fails.length, 1);
  assert.equal(run(same(6), [4], [4, 5]).fails.length, 1);
});
test("a word that is never readable fails, however short it is there", () => {
  assert.equal(run([undefined, 1, undefined, undefined], [1]).fails.length, 1);
});
test("words coming or going are not judged, and are judged once they are there", () => {
  assert.deepEqual(run([0.4, 0.8, 1, 1, 0.6, undefined], []).judged, [2, 3]);
});
test("words left dim are judged, also in the middle of a line", () => {
  assert.deepEqual(run([1, 0.4, 0.4, 0.4, 1, 1], [2]).judged, [0, 1, 2, 4, 5]);
  assert.deepEqual(run([1, 1, 0.4], []).judged, [0, 1, 2]);
});
test("words seen but never judged are listed, with the reason", () => {
  assert.match(run([undefined, 0.5, undefined, undefined], []).skipped[0], /"word" never stood still/);
  assert.match(run([0.2, 0.2, 0.2], []).skipped[0], /"word" is too faint/);
  assert.deepEqual(run([0.2, 1, 1], []).skipped, []); // faint only on its way in
});
test("a number that is counting is one thing, whatever it says", () => {
  const moments: Moment[] = ["5", "210", "1,480", "1,600", "1,600"].map((n, i) => ({ f: i * 30, texts: [text(`${n} km`)], must: i === 4 }));
  const said = (hard: number[]) => overTime(moments, (texts, i) => (hard.includes(i) ? [{ key: texts[0].inks![0].key!, said: `"${texts[0].text}"`, why: "is hard" }] : []));
  assert.deepEqual([said([1]).fails, said([1]).brief], [[], ['"210 km" is hard (at 0.5 s)']]);
  assert.deepEqual(said([1, 2]).fails, ['"210 km" is hard (0.5 to 1.0 s)']);
});
test("moments are half a second apart, and the last is the end of the line", () => {
  assert.deepEqual(momentsIn(100, 200), [110, 140, 170, 200]);
  assert.deepEqual(momentsIn(100, 110), [110]);
  assert.deepEqual(momentsIn(100, 99), []); // a line too short to have an end of its own
});
