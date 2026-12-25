// Sound effects made from scratch, so nobody else has a claim on them. Each is the same every time.
// Phones play almost nothing under 200 Hz, so even the deep ones carry some sound above that.
import type { EffectName, PlaceName } from "../src/story/sound";
import { RATE, type Stereo } from "./mix-rules";

const noise = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
};
// Keeps what is below a pitch, which may change as it goes.
const below = () => {
  let a = 0, b = 0;
  return (x: number, hz: number) => {
    const k = 1 - Math.exp((-2 * Math.PI * hz) / RATE);
    a += k * (x - a);
    b += k * (a - b);
    return b;
  };
};
// Rises to 1 at `hit`, then dies away.
const swell = (t: number, hit: number, rise: number, fall: number) => (t < hit ? Math.exp(-(((t - hit) / rise) ** 2)) : Math.exp(-(t - hit) / fall));
const turn = (hz: number, t: number) => Math.sin(2 * Math.PI * hz * t);

type Side = (t: number) => number;
type Made = { seconds: number; hit: number; side: (ear: 0 | 1) => Side };
export const EFFECTS: Record<EffectName, Made> = {
  // The ground shaking: builds, hits, rolls away.
  rumble: { seconds: 3.6, hit: 0.7, side: (ear) => {
    const n = noise(11 + ear), deep = below(), mid = below();
    return (t) => { const x = n(); return (deep(x, 90) * 3 + mid(x, 420) * (0.6 + 0.4 * turn(9, t))) * swell(t, 0.7, 0.3, 0.55); };
  } },
  // Something heavy landing.
  thud: { seconds: 0.9, hit: 0.03, side: (ear) => {
    const n = noise(21 + ear), dull = below();
    return (t) => (Math.sin(2 * Math.PI * (62 * t + 7 * (1 - Math.exp(-t * 22)))) + dull(n(), 700) * 2.5 * Math.exp(-t * 40)) * Math.min(1, t / 0.006) * Math.exp(-t * 8);
  } },
  // Air moving past, from left to right.
  whoosh: { seconds: 1.1, hit: 0.5, side: (ear) => {
    const n = noise(31 + ear), top = below(), bottom = below();
    return (t) => {
      const x = n(), hz = 500 + 2600 * swell(t, 0.5, 0.25, 0.25), across = Math.min(1, t / 1.1);
      return (top(x, hz) - bottom(x, hz / 4)) * swell(t, 0.5, 0.2, 0.16) * Math.cos((Math.PI / 2) * (ear ? 1 - across : across) * 0.8);
    };
  } },
  // One wave coming in and drawing back.
  surf: { seconds: 4.5, hit: 1.5, side: (ear) => {
    const n = noise(41 + ear), body = below(), hiss = below();
    return (t) => { const x = n(), near = swell(t, 1.5, 0.45, 0.8); return (body(x, 500) * 1.5 + hiss(x, 1500 + 4500 * near) * 0.5) * near; };
  } },
  // A small mark being made.
  tick: { seconds: 0.2, hit: 0.01, side: () => (t) => (turn(1900, t) + 0.5 * turn(3150, t)) * Math.min(1, t / 0.001) * Math.exp(-t * 90) },
  // A struck bell: its overtones are not in tune with each other, and the high ones die first.
  bell: { seconds: 3.2, hit: 0.03, side: (ear) => (t) =>
    [[0.5, 0.5, 0.9], [1, 1, 1.3], [1.19, 0.6, 1.6], [1.5, 0.4, 2], [2, 0.7, 2.6], [2.74, 0.35, 4], [4.1, 0.2, 7]]
      .reduce((sum, [ratio, loud, fade]) => sum + loud * turn(440 * ratio * (1 + ear * 0.0007), t) * Math.exp(-t * fade), 0) * Math.min(1, t / 0.004) },
};

const level = (sound: Stereo) => {
  const peak = sound.reduce((m, c) => c.reduce((n, v) => Math.max(n, Math.abs(v)), m), 0);
  return sound.map((c) => c.map((v) => v / peak)) as Stereo;
};

export const effect = (name: EffectName): { sound: Stereo; hit: number } => {
  const { seconds, hit, side } = EFFECTS[name];
  const length = Math.round(seconds * RATE), fade = Math.min(0.3, seconds / 3) * RATE;
  const sound = ([0, 1] as const).map((ear) => {
    const at = side(ear);
    return Float32Array.from({ length }, (_, i) => at(i / RATE) * Math.min(1, i / 48, (length - 1 - i) / fade));
  }) as Stereo;
  return { sound: level(sound), hit };
};

// Sounds of a place, made as long as they are needed. Uneven on purpose: an even one sounds like a machine.
export const PLACES: Record<PlaceName, (seconds: number, ear: 0 | 1) => Side> = {
  // The sea on a shore: a steady wash, and a wave every four to seven seconds.
  waves: (seconds, ear) => {
    const n = noise(51 + ear), when = noise(53), body = below(), hiss = below();
    const hits: number[] = [];
    for (let t = 1.5; t < seconds + 4; t += 5.5 + 1.5 * when()) hits.push(t + ear * 0.12);
    return (t) => {
      const x = n(), near = hits.reduce((sum, h) => (Math.abs(t - h) < 9 ? sum + swell(t, h, 1.1, 1.5) : sum), 0);
      return body(x, 450) * (0.5 + near) * 1.4 + hiss(x, 1200 + 4200 * Math.min(1, near)) * (0.12 + near * 0.5);
    };
  },
  // Wind over open ground: it rises, drops and changes pitch, never twice the same way.
  wind: (_, ear) => {
    const n = noise(61 + ear), top = below(), bottom = below();
    return (t) => {
      const u = t + ear * 0.3, gust = 0.5 + 0.22 * Math.sin(u * 0.83) + 0.17 * Math.sin(u * 1.37 + 1) + 0.11 * Math.sin(u * 2.9 + 2);
      const x = n(), hz = 260 + 900 * gust;
      return (top(x, hz) - bottom(x, hz * 0.45)) * (0.25 + gust);
    };
  },
};
export const place = (name: PlaceName, seconds: number): Stereo =>
  level(([0, 1] as const).map((ear) => {
    const at = PLACES[name](seconds, ear);
    return Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => at(i / RATE));
  }) as Stereo);
