// When each line of a story is spoken, read from the voice's own letter timings.
export type StoryLine = {
  caption: string; // what the viewer reads
  say?: string; // what the voice reads, when a name needs respelling or a line a [tag]
  stay?: true; // plays in the scene of the line before it, instead of opening a new one
};
export type Alignment = {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
};
export type LineTime = { from: number; to: number }; // seconds

const said = (l: StoryLine) => l.say ?? l.caption;
export const spokenText = (lines: StoryLine[]) => lines.map(said).join(" ");

export const lineTimes = (lines: StoryLine[], a: Alignment): LineTime[] => {
  const heard = a.characters.join("");
  if (heard !== spokenText(lines)) throw new Error("the voice timings are for a different script: record the voice again");
  let at = 0;
  return lines.map((l) => {
    const text = said(l);
    const lead = /^(\s*\[[^\]]*\]\s*)*/.exec(text)![0].length;
    const time = { from: a.character_start_times_seconds[at + lead], to: a.character_end_times_seconds[at + text.length - 1] };
    at += text.length + 1;
    return time;
  });
};

// The voice service's letter times can run up to half a second behind the sound. Pauses heard in
// the recording show where each phrase really starts; everything between them is moved to fit.
export type Pause = [start: number, end: number]; // seconds
const REACH = { early: 0.8, late: 0.15 }; // how far a phrase may be moved back, or on
export const matchSound = (a: Alignment, pauses: Pause[]): Alignment => {
  const text = a.characters.join("");
  const starts = a.character_start_times_seconds, ends = a.character_end_times_seconds;
  const fixed: [was: number, is: number][] = [[0, 0]];
  const fix = (was: number, heard: number[]) => {
    const [is] = heard.filter((h) => was - h <= REACH.early && h - was <= REACH.late).sort((p, q) => Math.abs(p - was) - Math.abs(q - was));
    const last = fixed[fixed.length - 1];
    if (is !== undefined && was > last[0] && is > last[1]) fixed.push([was, is]);
  };
  for (const m of text.matchAll(/[.,!?;:]\s+(\[[^\]]*\]\s*)*/g)) fix(starts[m.index + m[0].length], pauses.map((p) => p[1]));
  fix(ends[ends.length - 1], pauses.map((p) => p[0]));
  const move = (t: number) => {
    const i = fixed.findIndex(([was]) => was > t);
    const [w0, s0] = fixed[i < 0 ? fixed.length - 1 : i - 1];
    if (i < 0) return t + s0 - w0;
    const [w1, s1] = fixed[i];
    return s0 + ((t - w0) / (w1 - w0)) * (s1 - s0);
  };
  return { characters: a.characters, character_start_times_seconds: starts.map(move), character_end_times_seconds: ends.map(move) };
};

// The lines each scene holds, counted from 0.
export const sceneLines = (lines: StoryLine[]): number[][] => {
  if (lines[0]?.stay) throw new Error("the first line has no scene to stay in");
  const scenes: number[][] = [];
  lines.forEach((l, i) => (l.stay ? scenes[scenes.length - 1].push(i) : scenes.push([i])));
  return scenes;
};

// The second a phrase starts being spoken, so a movement can land on the word it belongs to.
// It is looked for in the lines of one scene. `words` is as the voice says it, not as the
// caption spells it.
export const cueTime = (lines: StoryLine[], a: Alignment, scene: number[], words: string) => {
  const where = scene.length > 1 ? `lines ${scene[0] + 1} to ${scene[scene.length - 1] + 1}` : `line ${scene[0] + 1}`;
  const from = spokenText(lines.slice(0, scene[0])).length + (scene[0] ? 1 : 0);
  const text = spokenText(scene.map((i) => lines[i]));
  const i = text.indexOf(words);
  if (i < 0) throw new Error(`"${words}" is not in ${where}: "${text}"`);
  if (text.indexOf(words, i + 1) >= 0) throw new Error(`"${words}" is said twice in ${where}: use a longer phrase`);
  return a.character_start_times_seconds[from + i];
};
