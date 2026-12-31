// Checks the shapes of the paper pieces, and that they bring no colour of their own. No browser, no render.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { XY } from "../src/story/path";
import { gaze, tail, torn } from "../src/story/torn";

test("a sheet is torn the same way in every frame, and another seed tears another way", () => {
  assert.deepEqual(torn(700, 150, "a"), torn(700, 150, "a"));
  assert.notDeepEqual(torn(700, 150, "a"), torn(700, 150, "b"));
});

test("the edge goes inwards only, by no more than it is told, and really is ragged", () => {
  for (const round of [false, true]) for (const [w, h, rough] of [[700, 150, 10], [90, 40, 30], [300, 600, 0]]) {
    const sheet = torn(w, h, "s", rough, round), off = (p: XY) => Math.min(p[0], w - p[0], p[1], h - p[1]);
    for (const p of sheet) assert.ok(off(p) >= 0 && off(p) <= rough + 1e-9, `${p} of ${w}x${h}`);
    if (rough) assert.ok(new Set(sheet.map((p) => p[1].toFixed(2))).size > 6);
  }
});

test("the outline goes round once, without crossing itself", () => {
  const sheet = torn(700, 150, "s", 10, true);
  const area = sheet.reduce((sum, [x, y], i) => sum + x * sheet[(i + 1) % sheet.length][1] - sheet[(i + 1) % sheet.length][0] * y, 0) / 2;
  assert.ok(area > 0.85 * 700 * 150 && area < 700 * 150, `${area}`);
});

test("an eye looks at the thing, near or far, and its pupil stays inside", () => {
  assert.deepEqual(gaze([100, 100], 40, [100, 100], 20), [100, 100]);
  const right = gaze([100, 100], 40, [900, 100], 20);
  assert.ok(right[0] > 110 && right[1] === 100);
  for (const to of [[900, -50], [0, 0], [101, 100], [100, 4000]] as XY[]) {
    const [x, y] = gaze([100, 100], 40, to, 20);
    assert.ok(Math.hypot(x - 100, y - 100) + 20 <= 40 + 1e-9, `${to}`);
  }
});

test("a bubble's tail ends at whoever speaks, starts at the bubble, and can't end inside it", () => {
  for (const tip of [[400, 300], [-300, 80], [10, -200]] as XY[]) {
    const [a, b, c] = tail([0, 0], 330, 124, tip);
    assert.deepEqual(b, tip);
    for (const [x, y] of [a, c]) assert.ok(Math.abs((x / (330 * 0.46)) ** 2 + (y / (124 * 0.46)) ** 2 - 1) < 1e-9);
  }
  assert.throws(() => tail([0, 0], 330, 124, [20, 10]), /outside the bubble/);
});

test("no paper piece has a colour or a typeface written into it", () => {
  const code = readFileSync("src/story/paper.tsx", "utf8").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|fontFamily|fill="(?!none)|stroke="/i);
});
