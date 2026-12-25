// Where a photo sits in its box, and how it moves there. No drawing: see Photo in kit.tsx.
type Size = [width: number, height: number];
// `at`: the point of the photo to keep in the middle, each way from 0 to 1. `zoom` 1 just fills the box.
export type Look = { at: [number, number]; zoom?: number };
export type Placed = { left: number; top: number; width: number; height: number };

const mix = (a: number, b: number, p: number) => a + (b - a) * p;

export const placePicture = ([w, h]: Size, [bw, bh]: Size, { at, zoom = 1 }: Look): Placed => {
  if (!(zoom >= 1)) throw new Error(`zoom ${zoom} leaves part of the box empty: 1 just fills it`);
  if (!at.every((n) => n >= 0 && n <= 1)) throw new Error(`the point ${at.join(", ")} is not on the photo: each goes from 0 to 1`);
  const k = Math.max(bw / w, bh / h) * zoom, width = w * k, height = h * k;
  // As near the middle as it can be with the photo still reaching every edge.
  const slide = (box: number, size: number, point: number) => Math.min(0, Math.max(box - size, box / 2 - size * point));
  return { left: slide(bw, width, at[0]), top: slide(bh, height, at[1]), width, height };
};

// Part-way from one view to another. The zoom grows by the same share every moment, and all four
// edges go straight from one place to the other, so a photo that fills the box at both ends always does.
export const movePicture = (size: Size, box: Size, from: Look, to: Look, p: number): Placed => {
  const a = placePicture(size, box, from), b = placePicture(size, box, to);
  if (p <= 0) return a;
  if (p >= 1) return b;
  const grown = b.width / a.width, u = Math.abs(grown - 1) < 1e-6 ? p : (grown ** p - 1) / (grown - 1);
  return { left: mix(a.left, b.left, u), top: mix(a.top, b.top, u), width: mix(a.width, b.width, u), height: mix(a.height, b.height, u) };
};
