// The shapes behind paper.tsx: torn edges, where eyes look, and a bubble's tail. No drawing here.
import { random } from "remotion";
import type { XY } from "./path";

// A sheet with a torn top and bottom, or torn all round. The edge only ever goes inwards, by `rough` px at most, so
// what stands on the sheet stays on it. The same `seed` tears the same way in every frame.
export const torn = (w: number, h: number, seed: string, rough = 10, round = false): XY[] => {
  const bite = (side: string, i: number) => random(`${seed}${side}${i}`) * Math.min(rough, h / 4, w / 4);
  const across = Math.max(6, Math.round(w / 38)), down = Math.max(3, Math.round(h / 38));
  const row = (side: string, y: (b: number) => number): XY[] => Array.from({ length: across + 1 }, (_, i) => [(w * i) / across, y(bite(side, i))]);
  const col = (side: string, x: (b: number) => number): XY[] => Array.from({ length: down - 1 }, (_, i) => [x(bite(side, i + 1)), (h * (i + 1)) / down]);
  return [...row("top", (b) => b), ...(round ? col("right", (b) => w - b) : []), ...row("bottom", (b) => h - b).reverse(), ...(round ? col("left", (b) => b).reverse() : [])];
};

// Where the pupil sits in an eye of radius `r` at `eye` that looks at `target`: towards it, and never past the rim.
export const gaze = (eye: XY, r: number, target: XY, pupil: number): XY => {
  const dx = target[0] - eye[0], dy = target[1] - eye[1], far = Math.hypot(dx, dy), reach = Math.min((r - pupil) * 0.85, far);
  return far ? [eye[0] + (dx / far) * reach, eye[1] + (dy / far) * reach] : eye;
};

// The three corners of a bubble's tail: two on the ellipse, on the side of the point it comes from, and that point.
export const tail = ([x, y]: XY, w: number, h: number, tip: XY): [XY, XY, XY] => {
  const turn = Math.atan2((tip[1] - y) / h, (tip[0] - x) / w), on = (t: number): XY => [x + Math.cos(t) * w * 0.46, y + Math.sin(t) * h * 0.46];
  if (((tip[0] - x) / (w / 2)) ** 2 + ((tip[1] - y) / (h / 2)) ** 2 <= 1) throw new Error("a bubble's tip has to lie outside the bubble");
  return [on(turn - 0.24), tip, on(turn + 0.24)];
};
