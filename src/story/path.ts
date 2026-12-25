// The kit's maths: moving along a line, placing dates on one, and counting. Works on pixels,
// and on [longitude, latitude] too. No drawing here; see kit.tsx.
export type XY = [number, number];

export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const mixXY = (a: XY, b: XY, p: number): XY => [mix(a[0], b[0], p), mix(a[1], b[1], p)];

// A smooth line through every place given, as many short steps.
const STEPS = 24;
export const curve = (places: XY[]): XY[] =>
  places.slice(1).flatMap((p, i) => {
    const a = places[Math.max(0, i - 1)], b = places[i], c = places[Math.min(places.length - 1, i + 2)];
    return Array.from({ length: STEPS }, (_, n): XY => {
      const t = n / STEPS, u = 1 - t;
      const at = (k: 0 | 1) => u ** 3 * b[k] + 3 * u * u * t * (b[k] + (p[k] - a[k]) / 6) + 3 * u * t * t * (p[k] - (c[k] - b[k]) / 6) + t ** 3 * p[k];
      return [at(0), at(1)];
    });
  }).concat([places[places.length - 1]]);

// Where a traveller is after `share` (0 to 1) of a line's length: the part already travelled,
// the place reached, and the way it faces in degrees (0 is right, 90 is down the screen).
export const along = (line: XY[], share: number): { track: XY[]; at: XY; turn: number } => {
  const pts = line.filter((p, i) => !i || p[0] !== line[i - 1][0] || p[1] !== line[i - 1][1]);
  if (pts.length < 2) throw new Error("a route needs two different places");
  const run = [0];
  for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const want = Math.min(1, Math.max(0, share)) * run[run.length - 1];
  const i = Math.max(1, run.findIndex((d) => d >= want));
  const [a, b] = [pts[i - 1], pts[i]];
  const at = mixXY(a, b, (want - run[i - 1]) / (run[i] - run[i - 1]));
  return { track: [...pts.slice(0, i), at], at, turn: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
};

export const svgPath = (line: XY[]) => "M" + line.map((p) => p.map((n) => n.toFixed(1)).join(",")).join("L");

// Where each date sits on a timeline drawn from `start` to `end`, in any direction.
export type Axis = { from: number; to: number; start: XY; end: XY };
export const axis = ({ from, to, start, end }: Axis) => {
  if (from === to) throw new Error(`a timeline from ${from} to ${to} has no length`);
  return (year: number): XY => {
    const p = (year - from) / (to - from);
    if (!(p >= 0 && p <= 1)) throw new Error(`${year} is not between ${from} and ${to}`);
    return mixXY(start, end, p);
  };
};

// The number a counter shows `share` of the way. It reaches its last number only at the end, so
// the real figure is never on screen before it is said.
export type CountStyle = { year?: boolean; decimals?: number }; // year: no comma in 1700
export const countTo = (from: number, to: number, share: number, { year, decimals = 0 }: CountStyle = {}) => {
  const unit = 10 ** decimals, p = Math.min(1, Math.max(0, share));
  const n = p === 1 ? to : from + Math.trunc((to - from) * p * unit + Math.sign(to - from) * 1e-9) / unit;
  return n.toLocaleString("en-US", { useGrouping: !year, minimumFractionDigits: decimals, maximumFractionDigits: decimals });
};
