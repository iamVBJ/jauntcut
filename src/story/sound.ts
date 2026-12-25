// What a story sounds like besides the voice. `npm run sound <slug>` mixes it; see scripts/sound.ts.
import { type Alignment, cueTime, type LineTime, type StoryLine } from "./timing";

export type Credit = { title: string; by: string; licence: string; url: string };
// A file in music/, from `start` seconds in.
export type Music = Credit & { file: string; start?: number };
export type EffectName = "rumble" | "thud" | "whoosh" | "surf" | "tick" | "bell";
// Where the story is. It lasts from the words in `on` to the end of that line, or `until` other words.
export type PlaceName = "waves" | "wind";
export type Lasting = { on: string; until?: string; db?: number; play: PlaceName };
// `on`: the words it lands on, as the voice says them. `play` is one this tool makes itself, so
// it needs no licence; `file` is one from music/, whose loudest moment is `hit` seconds in.
// `db` makes it louder or quieter than usual.
export type Effect = { on: string; db?: number } & ({ play: EffectName } | (Credit & { file: string; hit?: number }));
export type StorySound = { music?: Music; effects?: Effect[]; places?: Lasting[] };
export type MadeFor = { sound: StorySound; lines: LineTime[] };

// Everything borrowed needs to say what it is, who made it, and why it may be used.
export const borrowed = (s: StorySound): (Credit & { file: string })[] => [...(s.music ? [s.music] : []), ...(s.effects ?? []).flatMap((e) => ("file" in e ? [e] : []))];
export const creditProblems = (s: StorySound): string[] =>
  borrowed(s).flatMap((c) => (["title", "by", "licence", "url"] as const).filter((k) => !c[k]?.trim()).map((k) => `${c.file}: no ${k}`));

// Whether a mix was made for this story as it is now.
export const isFresh = (made: unknown, sound: StorySound, lines: LineTime[]): boolean => JSON.stringify(made) === JSON.stringify({ sound, lines });

export const lasts = (p: Lasting, lines: StoryLine[], voice: { lines: LineTime[]; alignment: Alignment }): { from: number; to: number } => {
  const when = (words: string) => cueTime(lines, voice.alignment, lines.map((_, i) => i), words);
  const from = when(p.on), to = p.until ? when(p.until) : voice.lines.find((l) => from < l.to)!.to;
  if (to <= from) throw new Error(`"${p.until}" is said before "${p.on}"`);
  return { from, to };
};
