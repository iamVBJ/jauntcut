// Checks the scene kit's maths against hand-worked cases. No browser, no render.
import assert from "node:assert/strict";
import { test } from "node:test";
import { along, axis, countTo, curve, svgPath, type XY } from "../src/story/path";
import { collide } from "../src/story/safe";

const near = (a: number, b: number, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);
const at = (p: XY, q: XY, off?: number) => (near(p[0], q[0], off), near(p[1], q[1], off));
const corner: XY[] = [[0, 0], [30, 0], [30, 10]]; // 30 across, then 10 down

test("part-way along a route is measured by distance, not by counting its points", () => {
  at(along(corner, 0.5).at, [20, 0]);
  at(along(corner, 0.875).at, [30, 5]);
});

test("the part already travelled ends exactly where the traveller is", () => {
  const { track, at: here } = along(corner, 0.875);
  assert.deepEqual(track, [[0, 0], [30, 0], [30, 5]]);
  at(track[track.length - 1], here);
});

test("a route starts at its first point and ends at its last, and never goes past either", () => {
  for (const p of [0, -1]) at(along(corner, p).at, [0, 0]);
  for (const p of [1, 7]) at(along(corner, p).at, [30, 10]);
  assert.deepEqual(along(corner, 1).track, corner);
});

test("a traveller faces the way it is going, from the first moment", () => {
  near(along(corner, 0).turn, 0);
  near(along(corner, 0.5).turn, 0);
  near(along(corner, 1).turn, 90); // down the screen
  near(along([[10, 0], [0, 0]], 0.5).turn, 180);
});

test("a place given twice does not stop the traveller", () => {
  const { at: here, turn } = along([[0, 0], [0, 0], [10, 0], [10, 0]], 0.5);
  at(here, [5, 0]);
  near(turn, 0);
  near(along([[0, 0], [10, 0], [10, 0]], 1).turn, 0);
});

test("a route needs two different places", () => {
  assert.throws(() => along([[3, 3]], 0.5), /two different places/);
  assert.throws(() => along([[3, 3], [3, 3]], 0.5), /two different places/);
});

test("a curve passes through every place it was given", () => {
  const through: XY[] = [[0, 0], [100, 40], [140, 200], [20, 260]];
  const line = curve(through);
  for (const p of through) assert.ok(line.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9), `${p} is missed`);
  at(line[0], through[0]);
  at(line[line.length - 1], through[3]);
  assert.ok(line.length > 40, "and is smooth between them");
});

test("a curve between two places is the straight line", () => {
  for (const [, y] of curve([[0, 5], [90, 5]])) near(y, 5);
});

test("a line is written for the page to a tenth of a pixel", () => {
  assert.equal(svgPath([[0, 0], [10.04, 5.26]]), "M0.0,0.0L10.0,5.3");
});

test("a year sits in proportion between the two ends of its timeline", () => {
  const place = axis({ from: 1700, to: 2000, start: [100, 900], end: [700, 900] });
  at(place(1700), [100, 900]);
  at(place(1850), [400, 900]);
  at(place(2000), [700, 900]);
  at(axis({ from: 0, to: 10, start: [50, 1000], end: [50, 0] })(4), [50, 600]); // upwards
});

test("a date that is off the timeline is refused, not squeezed onto the end", () => {
  const place = axis({ from: 1700, to: 2000, start: [0, 0], end: [300, 0] });
  assert.throws(() => place(1699), /1699 is not between 1700 and 2000/);
  assert.throws(() => axis({ from: 1700, to: 1700, start: [0, 0], end: [300, 0] }), /no length/);
});

test("a counter starts and ends on its exact numbers, and never shows one past them", () => {
  assert.equal(countTo(0, 3924, 0), "0");
  assert.equal(countTo(0, 3924, 1), "3,924");
  assert.equal(countTo(0, 3924, 1.2), "3,924");
  assert.equal(countTo(0, 3924, 0.999), "3,920");
  assert.equal(countTo(10, 0, 0.5), "5"); // counting down
});

test("the last number is not shown before the count is over", () => {
  assert.equal(countTo(0, 10, 0.99), "9");
  assert.equal(countTo(10, 0, 0.99), "1");
});

test("a year has no comma, and a part number keeps its decimals", () => {
  assert.equal(countTo(1600, 1700, 1, { year: true }), "1700");
  assert.equal(countTo(0, 7.2, 1, { decimals: 1 }), "7.2");
  assert.equal(countTo(0, 7.2, 0.5, { decimals: 1 }), "3.6");
});

test("two pieces of text collide when their letters would touch, not when their line boxes graze", () => {
  const box = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
  const words = box(100, 100, 400, 200);
  assert.equal(collide(words, box(300, 150, 600, 250)), true);
  assert.equal(collide(words, box(150, 120, 200, 140)), true); // one inside the other
  assert.equal(collide(words, box(100, 185, 400, 285)), false); // empty space above and below letters
  assert.equal(collide(words, box(400, 100, 600, 200)), false); // side by side
  assert.equal(collide(words, box(100, 300, 400, 400)), false);
});

test("a box measured by the browser keeps its edges on its class, and still collides", () => {
  class Rect { get left() { return 100; } get right() { return 400; } get top() { return 100; } get bottom() { return 200; } }
  assert.equal(collide(new Rect(), new Rect()), true);
});
