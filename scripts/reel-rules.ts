// What `npm run check` asks about a footage reel besides its cut: that it is made from the footage and
// the song that are there now, and that nothing asked for is lost on the way. No files are read here.
import { DEVANAGARI } from "../src/language";
import type { Clip } from "../src/schema";

// The title styles are Latin typefaces, and most move letter by letter: Hindi or Marathi would come out broken.
export const letterProblem = (reel: { hook: string; place: string; closing?: string | null; clips: object[] }): string | undefined => {
  const onClips = reel.clips.flatMap((c) => Object.values(c)).flatMap((v) => (v && typeof v === "object" && "text" in v ? [String(v.text)] : []));
  const words = [reel.hook, reel.place, reel.closing ?? "", ...onClips].filter((w) => DEVANAGARI.test(w));
  return words.length ? `${words.map((w) => `"${w}"`).join(", ")}: a reel's titles are drawn letter by letter, which breaks Hindi and Marathi. Write them in Latin letters, or make a narrated video or a carousel` : undefined;
};

// prepare.sh leaves a note beside each prepared file of what it was made from: name, bytes and the
// time it was last changed, in seconds, with tabs between. Files prepared before it did have none.
export type Original = { name: string; bytes: number; at: number };
export type Made = { from?: string; at: number }; // at: when the prepared file was written
// The Mac finds a.mov under a.MOV too: other capitals, or an accent written another way, are the same file.
const sameFile = (a: string, b: string) => a.normalize().toLowerCase() === b.normalize().toLowerCase();
const noted = (from: string): Original => {
  const [name, bytes, at] = from.trim().split("\t");
  return { name, bytes: Number(bytes), at: Number(at) };
};
const replaced = (now: Original, made: Made) => {
  if (!made.from) return now.at > made.at;
  const was = noted(made.from);
  return was.bytes !== now.bytes || was.at !== now.at;
};

// `twins`: other originals that would be prepared under the same name.
export const originalProblem = ({ slug, src, original, twins, made }: { slug: string; src: string; original?: Original; twins: string[]; made: Made }): string | undefined => {
  const was = made.from ? noted(made.from).name : undefined, others = twins.filter((t) => !sameFile(t, src));
  if (was && !sameFile(was, src)) return `the prepared file was made from ${was}, not ${src}: rename one of them, then run npm run media ${slug}`;
  if (!was && others.length) return `${[src, ...others].join(" and ")} share one prepared file, and there is no note of which one it was made from: rename one of them, then run npm run media ${slug}`;
  if (original && replaced(original, made)) return `${src} changed after it was prepared: run npm run media ${slug}`;
  return undefined;
};

// `song`: the one reel.ts names, by its guide, or why it has none. `files`: those in topics/<slug>/music/.
export const musicProblem = ({ slug, song, file, source, made, files }: { slug: string; song?: Original & { title: string }; file: string | null; source: string | null; made: Made; files: Original[] }): { problem?: string; note?: string } => {
  const prepare = `run npm run media ${slug}`, named = (name: string) => name.replace(/^song:/, "");
  if (!file) {
    const waiting = song ? `the song ${named(song.name)}` : files[0]?.name;
    return waiting ? { problem: `${waiting} is not prepared yet, so nothing is cut to it: ${prepare}` } : {};
  }
  const was = made.from ? noted(made.from).name : undefined;
  if (song) {
    if (was ? was !== song.name : source !== song.title) return { problem: `the reel is cut to ${source}, but reel.ts asks for the song ${named(song.name)}: ${prepare}` };
    return replaced(song, made) ? { problem: `the guide of ${named(song.name)} changed after it was prepared: ${prepare}` } : {};
  }
  const now = files.find((f) => f.name === (was ?? source));
  if (now && replaced(now, made)) return { problem: `${now.name} changed after it was prepared: ${prepare}` };
  if (now) return files.length > 1 ? { note: `${files.length} tracks in topics/${slug}/music, the reel is cut to ${now.name}` } : {};
  if (files.length) return { problem: `the reel is cut to ${source}, but topics/${slug}/music has ${files.map((f) => f.name).join(", ")}: ${prepare}` };
  if (was?.startsWith("song:")) return { problem: `the reel is still cut to ${source}, but reel.ts names no song. Name it, or put a track in topics/${slug}/music, then ${prepare}` };
  return { note: `the reel is cut to ${source}, which is no longer in topics/${slug}/music` };
};

// What plays from a copy made without sound (derive.ts).
const SILENT = ["reverse", "smooth", "stabilize", "enhance", "faceLift", "paint", "glow", "interpolate"] as const;
export const soundProblem = (clip: Clip, { audio, mode }: { audio: boolean; mode: string }): string | undefined => {
  if (!clip.sound) return undefined;
  const asks = `asks for its own sound (sound: ${clip.sound})`, by = SILENT.filter((k) => clip[k]);
  if (!audio) return `${asks}, but the file has no sound`;
  if (by.length) return `${asks}, but ${by.join(" and ")} plays a copy without any: take one of them out`;
  if (mode === "instagram") return `${asks}, but with music mode instagram the upload carries none: set sound to 0, or use mode embed`;
  return undefined;
};

// Copies made from an earlier version of the footage (derive.ts): anything older than what it was made from.
export const outOfDate = (copies: { name: string; at: number }[], src: string, preparedAt: number) =>
  copies.filter((c) => c.name.startsWith(`${src.replace(/\.[^.]+$/, "")}.`) && c.at < preparedAt).map((c) => c.name);

// Frames of the reels as they are now against the saved ones. `unsaved` can't be compared with anything.
export const frameChanges = (old: Record<string, string>, now: Record<string, string>) => {
  const both = Object.keys(old).filter((k) => k in now);
  return { compared: both.length, changed: both.filter((k) => old[k] !== now[k]), missing: Object.keys(old).filter((k) => !(k in now)), unsaved: Object.keys(now).filter((k) => !(k in old)) };
};
