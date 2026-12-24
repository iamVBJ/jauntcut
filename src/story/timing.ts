// When each line of a story is spoken, read from the voice's own letter timings.
export type StoryLine = {
  caption: string; // what the viewer reads
  say?: string; // what the voice reads, when a name needs respelling or a line a [tag]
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

// The second a phrase starts being spoken, so a movement can land on the word it belongs to.
// `words` is as the voice says it, not as the caption spells it.
export const phraseTime = (lines: StoryLine[], a: Alignment, line: number, words: string) => {
  const text = said(lines[line]);
  const i = text.indexOf(words);
  if (i < 0) throw new Error(`"${words}" is not in line ${line + 1}: "${text}"`);
  if (text.indexOf(words, i + 1) >= 0) throw new Error(`"${words}" is said twice in line ${line + 1}: use a longer phrase`);
  const before = lines.slice(0, line).reduce((n, l) => n + said(l).length + 1, 0);
  return a.character_start_times_seconds[before + i];
};
