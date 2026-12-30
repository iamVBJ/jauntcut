// Checks which moments of a line count when its words are measured several times. Nothing is drawn.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DrawnText } from "../src/carousel/words";
import { crossedIn, crossedNotes, hardIn, hardToRead, type Moment, momentsIn, overTime, type Parts } from "./legible";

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

// ---- a line through the letters ----
// Four rows of letters of 38 px, each letter two uprights 6 px wide and a bar, on red, as on the slide where this was missed.
const W = 1080, H = 700, SIZE = 38, ROWS = [387, 436, 486, 535], WORDS: [number, number] = [72, 630], INK = [246, 243, 236] as const;
type Line = { x?: [number, number]; y: number; thick: number; colour?: readonly number[]; upright?: boolean };
const drawnWith = (lines: Line[]): { texts: DrawnText[]; parts: Parts } => {
  const ground = Buffer.alloc(W * H * 3), letters = Buffer.alloc(W * H), whole = Buffer.alloc(W * H * 3);
  const fill = (to: Buffer, x: number, y: number, colour: readonly number[]) => colour.forEach((c, i) => (to[(y * W + x) * 3 + i] = c));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) fill(ground, x, y, [186, 51, 32]);
  for (const { x = [72, 1008], y, thick, colour = INK, upright } of lines) {
    if (upright) for (let v = y; v < y + 200; v++) for (let u = x[0]; u < x[0] + thick; u++) fill(ground, u, v, colour);
    else for (let v = y; v < y + thick; v++) for (let u = x[0]; u < x[1]; u++) fill(ground, u, v, colour);
  }
  // The box of a row is higher than its letters, which stand from 9 to 36 in it.
  for (const top of ROWS) for (let x = WORDS[0]; x + 18 <= WORDS[1]; x += 24) for (let y = top + 9; y < top + 36; y++) for (let u = 0; u < 18; u++) if (u < 6 || u >= 12 || (y >= top + 20 && y < top + 25)) letters[y * W + x + u] = 255;
  ground.copy(whole);
  for (let i = 0; i < W * H; i++) if (letters[i]) fill(whole, i % W, Math.floor(i / W), INK);
  const boxes = ROWS.map((top) => ({ left: WORDS[0], top, right: WORDS[1], bottom: top + 46 }));
  return {
    texts: [{ text: "Four rows of words", boxes, size: SIZE, hidden: false, loose: false, counting: false, inks: [{ colour: [...INK, 1], gone: false, size: SIZE, boxes }] }],
    parts: { whole: { pixels: whole, width: W, height: H }, ground: { pixels: ground, width: W, height: H }, letters: { pixels: letters, width: W, height: H } },
  };
};
const kinds = (lines: Line[]) => {
  const { texts, parts } = drawnWith(lines);
  return crossedIn(texts, parts).map((c) => (c.sure ? "fault" : "note"));
};

test("a line as heavy as the letters that runs through a row of them fails, and the check of the contrast alone lets it through", () => {
  const { texts, parts } = drawnWith([{ y: 554, thick: 5 }]);
  assert.deepEqual(hardIn(texts, parts), [], "5% of what is behind the four rows, and less than half behind each letter");
  assert.deepEqual(hardToRead(texts, parts), ['"Four rows of words" has a line in nearly its own colour running through its letters, about 5 px thick']);
  assert.deepEqual(crossedNotes(texts, parts), []);
});
test("the same line 40 px lower, under the feet of the letters, or in another colour is nothing", () => {
  for (const line of [{ y: 594, thick: 5 }, { y: 573, thick: 5 }, { y: 554, thick: 5, colour: [120, 20, 10] }]) assert.deepEqual(kinds([line]), [], JSON.stringify(line));
  assert.deepEqual(kinds([]), []);
});
test("in nearly the colour of the words, slanting through part of a row, or upright through a letter it fails too", () => {
  assert.deepEqual(kinds([{ y: 554, thick: 5, colour: [225, 205, 195] }]), ["fault"]);
  assert.deepEqual(kinds([{ y: 554, thick: 5, x: [300, 1008] }]), ["fault"]);
  assert.deepEqual(kinds([{ y: 420, thick: 5, x: [72 + 24 * 5, 0], upright: true }]), ["fault"]);
});
test("one far thinner than the letters, or that begins and ends with the words, may be meant: a note, no fault", () => {
  assert.deepEqual(kinds([{ y: 554, thick: 2 }]), ["note"]);
  assert.deepEqual(kinds([{ y: 554, thick: 5, x: [70, 632] }]), ["note"]);
  const { texts, parts } = drawnWith([{ y: 554, thick: 5, x: [70, 632] }]);
  assert.deepEqual(hardToRead(texts, parts), []);
  assert.match(crossedNotes(texts, parts).join(), /If it is meant, such as to cross the words out/);
});
test("words on a panel of nearly their own colour are told once, as standing out too little, and not as crossed by a line", () => {
  const { texts, parts } = drawnWith([{ y: 380, thick: 210, colour: [225, 222, 215] }]);
  assert.ok(crossedIn(texts, parts).length, "by its shape alone the panel would be a line");
  const said = hardToRead(texts, parts);
  assert.equal(said.length, 1);
  assert.match(said[0], /^"Four rows of words" stands out 1\.\d to 1 /);
  assert.deepEqual(crossedNotes(texts, parts), []);
});
