// Whether words can be read over what is behind them, from a picture drawn without its letters.
import { execFileSync } from "node:child_process";
import type { DrawnText } from "../src/carousel/words";
import { lostPart, readable, type RGB } from "./photo-rules";

type Picture = { pixels: Buffer; width: number; height: number };
export const pixelsOf = (file: string, width: number, height: number): Picture => {
  const pixels = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: width * height * 4 });
  if (pixels.length !== width * height * 3) throw new Error(`${file} is the wrong size`);
  return { pixels, width, height };
};

// The colours where a line of words stands.
const behind = ({ pixels, width, height }: Picture, { left, top, right, bottom }: DrawnText["boxes"][number]): RGB[] => {
  const found: RGB[] = [], rise = (bottom - top) * 0.2; // empty space above and below the letters
  for (let y = Math.max(0, Math.round(top + rise)); y < Math.min(height, bottom - rise); y += 3)
    for (let x = Math.max(0, Math.round(left)); x < Math.min(width, right); x += 3) found.push([...pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)] as RGB);
  return found;
};

export const hardToRead = (texts: DrawnText[], picture: Picture): string[] =>
  texts.filter((t) => !t.hidden && !t.loose).flatMap((t) =>
    (t.inks ?? []).flatMap(({ colour: [r, g, b, solid], size, boxes }) => {
      // A letter is about half as wide as it is tall.
      const letters = boxes.flatMap((box) => {
        const count = Math.max(1, Math.round((box.right - box.left) / (size / 2))), wide = (box.right - box.left) / count;
        return Array.from({ length: count }, (_, i) => behind(picture, { ...box, left: box.left + i * wide, right: box.left + (i + 1) * wide }));
      });
      const hard = readable([r, g, b], letters.flat(), size, solid) ?? lostPart([r, g, b], letters, size, solid);
      return hard ? [`"${t.text.trim()}" ${hard}`] : [];
    }),
  );
