// The frame that stays the same from one video of a series to the next: its name and number, and how far it is.
export type Series = { name: string; number: number };

// The one way the number is written. The number is no claim about the world, so it needs no source; see script-rules.ts.
export const seriesText = ({ name, number }: Series) => `${name.trim()} · ${number}`;
export const seriesProblem = ({ name, number }: Series): string | undefined => (!name.trim() ? "the series has no name" : !Number.isInteger(number) || number < 1 ? `${number} is no number for a post in a series: 1, 2, 3` : undefined);

// A line across the frame, one piece for each scene and as long as the scene lasts. `starts`: the frame each scene
// starts at, and the end of the last. `done`: how much of a piece is filled.
export const progress = (starts: number[], now: number, wide: number, gap = 8): { x: number; w: number; done: number }[] => {
  const all = starts.at(-1)! - starts[0], room = wide - gap * (starts.length - 2);
  return starts.slice(0, -1).map((from, i) => {
    const w = (room * (starts[i + 1] - from)) / all;
    return { x: (room * (from - starts[0])) / all + gap * i, w, done: w * Math.min(1, Math.max(0, (now - from) / (starts[i + 1] - from))) };
  });
};
