// Time for scenes: everything is counted in frames and written in seconds.
import { Easing, interpolate } from "remotion";
import { FPS } from "../lib";

export const sec = (s: number) => Math.round(s * FPS);
export const glide = Easing.bezier(0.45, 0, 0.2, 1); // sets off gently, settles for longer

// 0 before frame `from`, 1 once `seconds` have passed.
export const go = (f: number, from: number, seconds: number, easing: (t: number) => number = glide) =>
  interpolate(f, [from, from + sec(seconds)], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing });
// The same between two frames, such as two cues. Both are frames, never shares of 0 to 1.
export const between = (f: number, a: number, b: number, easing: (t: number) => number = Easing.linear) => go(f, a, Math.max(1, b - a) / FPS, easing);
