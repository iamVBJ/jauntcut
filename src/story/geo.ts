// Map maths for stories: a Mercator view of any part of the world, as a function from
// [longitude, latitude] to pixels in the 1080x1920 frame.
import { HEIGHT, WIDTH } from "../lib";

export type Point = [number, number]; // [longitude, latitude]
export type Box = [west: number, south: number, east: number, north: number];
export type View = (p: Point) => [number, number];

const rad = Math.PI / 180;
const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * rad) / 2)) / rad;

// `x`/`y` place the centre somewhere other than the middle of the frame.
export type Camera = { lon: number; lat: number; pxPerDeg: number; x?: number; y?: number };
export const view = (c: Camera): View => ([lon, lat]) => [
  (c.x ?? WIDTH / 2) + (lon - c.lon) * c.pxPerDeg,
  (c.y ?? HEIGHT / 2) - (mercator(lat) - mercator(c.lat)) * c.pxPerDeg,
];

// A move between two views: even zoom speed, about one fixed point, so nothing swings past.
export const cameraBetween = (a: Camera, b: Camera, p: number): Camera => {
  const pxPerDeg = a.pxPerDeg * (b.pxPerDeg / a.pxPerDeg) ** p;
  const u = a.pxPerDeg === b.pxPerDeg ? p : (pxPerDeg - a.pxPerDeg) / (b.pxPerDeg - a.pxPerDeg);
  const [x0, y0] = view(a)([a.lon, a.lat]), [x1, y1] = view(b)([a.lon, a.lat]);
  return { lon: a.lon, lat: a.lat, pxPerDeg, x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u };
};

// How to move something already drawn for camera `from` so it fits camera `to`.
export const cameraTransform = (from: Camera, to: Camera) => {
  const k = to.pxPerDeg / from.pxPerDeg;
  const [ax, ay] = view(from)([0, 0]), [bx, by] = view(to)([0, 0]);
  return { x: bx - k * ax, y: by - k * ay, k };
};

export const ringPath = (rings: Point[][], v: View) =>
  rings.map((r) => "M" + r.map((p) => v(p).map((n) => n.toFixed(1)).join(",")).join("L") + "Z").join("");

export const kmBetween = (a: Point, b: Point) => {
  const h =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

// Sutherland-Hodgman: cut a closed ring to a box, one side at a time.
export const clipRing = (ring: Point[], [w, s, e, n]: Box): Point[] => {
  const sides: [axis: 0 | 1, limit: number, keep: 1 | -1][] = [[0, w, 1], [0, e, -1], [1, s, 1], [1, n, -1]];
  return sides.reduce<Point[]>((pts, [axis, limit, keep]) => {
    const inside = (p: Point) => (p[axis] - limit) * keep >= 0;
    return pts.flatMap((p, i) => {
      const prev = pts[(i + pts.length - 1) % pts.length];
      const out: Point[] = [];
      if (inside(p) !== inside(prev)) {
        const t = (limit - prev[axis]) / (p[axis] - prev[axis]);
        out.push([prev[0] + (p[0] - prev[0]) * t, prev[1] + (p[1] - prev[1]) * t]);
      }
      if (inside(p)) out.push(p);
      return out;
    });
  }, ring);
};

// Longitudes jump from 180 to -180 at the date line. Carry on counting instead, so a shape
// that straddles it keeps its real width.
export const unwrap = (ring: Point[]): Point[] => {
  let turn = 0;
  return ring.map(([lon, lat], i) => {
    if (i) turn -= Math.round((lon - ring[i - 1][0]) / 360) * 360;
    return [lon + turn, lat];
  });
};

// A coast has far more detail than a wide view can show. Keep the points that move the line by
// half a pixel or more, for each zoom level, and only the land that reaches the frame.
const thin = (ring: Point[], gap: number): Point[] => {
  if (ring.length < 5) return ring;
  const keep = new Uint8Array(ring.length);
  const off = (p: Point, a: Point, b: Point) => {
    const x = b[0] - a[0], y = mercator(b[1]) - mercator(a[1]), l = x * x + y * y;
    const px = p[0] - a[0], py = mercator(p[1]) - mercator(a[1]);
    const t = l ? Math.max(0, Math.min(1, (px * x + py * y) / l)) : 0;
    return Math.hypot(px - t * x, py - t * y);
  };
  // Split where the ring strays furthest from a straight line, until nothing strays too far.
  const half = ring.length >> 1;
  const todo: [number, number][] = [[0, half], [half, ring.length - 1]];
  for (const i of [0, half, ring.length - 1]) keep[i] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let worst = gap, at = 0;
    for (let i = a + 1; i < b; i++) {
      const d = off(ring[i], ring[a], ring[b]);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at) {
      keep[at] = 1;
      todo.push([a, at], [at, b]);
    }
  }
  return ring.filter((_, i) => keep[i]);
};
export const landFor = (rings: Point[][]) => {
  const levels = new Map<number, Point[][]>();
  const margin = 160; // px: wider than the widest water-line, so cut edges stay out of sight
  return (cam: Camera, [x0, y0, x1, y1]: Box = [0, 0, WIDTH, HEIGHT]): Point[][] => {
    const zoom = Math.ceil(Math.log2(cam.pxPerDeg)); // the level is always at least as fine as the view
    if (!levels.has(zoom)) levels.set(zoom, rings.map((r) => thin(r, 0.5 / 2 ** zoom)));
    const [ox, oy] = view(cam)([0, 0]), k = cam.pxPerDeg;
    const lat = (y: number) => (2 * Math.atan(Math.exp(((oy - y) / k) * rad)) - Math.PI / 2) / rad;
    const box: Box = [(x0 - margin - ox) / k, lat(y1 + margin), (x1 + margin - ox) / k, lat(y0 - margin)];
    return levels.get(zoom)!.map((r) => clipRing(r, box)).filter((r) => r.length > 2);
  };
};
