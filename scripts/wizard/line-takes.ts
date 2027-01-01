// Which recording each line of a video has: one of its own, or its place in a whole one. Only looks. What was paid for is in takes/
// (takes.ts); recording and joining are in ../line-voice.ts, and what the page shows of it in line-voices.ts.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEVANAGARI, type Language, NAMES } from "../../src/language";
import type { Story } from "../../src/story/schema";
import { type Alignment, type LineTime, lineTimes, matchSound, type Pause, spokenText, type StoryLine } from "../../src/story/timing";
import { pausesIn, readVoiceSound } from "../audio";
import { readJson } from "../topic-files";
import { type Cut, cutAlone, cutFrom, edgesIn, isHeard, type Whole } from "../voice-join";
import { lineToRecord, MODEL, toRecord } from "../voice-print";
import { allKept, heardIn, inPlace, type Joined, joinedOf, lineKept, lineTakes, type Paid, soundPrint, takeOf, takesDir, timesFile } from "./takes";

// ---- whole recordings ----
// Only those whose sound and times are known to belong together, by the hash. The lines of one that was joined are not looked for in it: they
// are here as they were. So does one answer of the service, which can be there without being in place: it is of a text that was changed
// before it could be used.
type WholeTake = Whole & { voice: string; language: string; text: string; recorded: string; seconds: number; joined?: Joined[]; open<T>(what: (file: string) => T): T };
type Spoken = Pick<Story, "lines" | "voice" | "language">;
const lasts = (sound: Buffer) => sound.length / 16_000; // 128 kbit in a second
const known = new Map<string, WholeTake | undefined>(); // by the files as they are: none of these changes, and a page asks for all of them each time
const wholeTakes = (root: string, slug: string): WholeTake[] => {
  const dir = takesDir(root, slug);
  return (existsSync(dir) ? readdirSync(dir) : []).filter((f) => /^[0-9a-f]{12}\.json$/.test(f)).flatMap((f) => {
    const take = f.slice(0, 12), file = join(dir, `${take}.mp3`), sound = statSync(file, { throwIfNoEntry: false }), times = statSync(join(dir, f), { throwIfNoEntry: false });
    if (!sound?.isFile() || !times) return [];
    const now = [file, sound.mtimeMs, sound.size, times.mtimeMs, times.size].join(" ");
    if (!known.has(now)) known.set(now, readWhole(join(dir, f), file, take));
    return known.get(now) ?? [];
  });
};
const readWhole = (json: string, file: string, take: string): WholeTake | undefined => {
  try {
    const j = readJson<{ text: string; voice: string; model: string; language?: string; lines: LineTime[]; alignment: Alignment; heard?: Alignment; recorded?: string; mp3?: string; joined?: Joined[] }>(json), sound = readFileSync(file);
    if (!j.recorded || j.model !== MODEL || j.mp3 !== take || soundPrint(sound) !== take || j.alignment.characters.join("") !== j.text) return undefined;
    return { take, lines: j.lines, alignment: j.alignment, heard: j.heard, voice: j.voice, language: j.language ?? "en", text: j.text, recorded: j.recorded, seconds: lasts(sound), ...(j.joined ? { joined: j.joined } : {}), open: (what) => what(file) };
  } catch {
    return undefined; // it can't be read, so nothing is known of it
  }
};
const quiet = new Map<string, Pause[]>();
const pausesOf = (w: Pick<WholeTake, "take" | "open">) => {
  if (!quiet.has(w.take)) quiet.set(w.take, w.open(pausesIn));
  return quiet.get(w.take)!;
};
const aside = <T>(sound: Buffer, what: (file: string) => T): T => {
  const dir = mkdtempSync(join(tmpdir(), "jauntcut-line-"));
  try {
    writeFileSync(join(dir, "line.mp3"), sound);
    return what(join(dir, "line.mp3"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};
// Its print says whether it is by the voice and in the language that this post has now. Its lines it has to say itself.
const wholeOf = (p: Paid, { voice, language }: Spoken): WholeTake | undefined => {
  const lines = p.lines?.map((caption) => ({ caption }));
  if (p.line || !lines || p.model !== MODEL || p.print !== toRecord({ lines, voice, language })) return undefined;
  try {
    const { sound, heard } = heardIn(p), take = soundPrint(sound), open = <T>(what: (file: string) => T) => aside(sound, what), alignment = matchSound(heard, pausesOf({ take, open }));
    return { take, lines: lineTimes(lines, alignment), alignment, heard, voice: voice.id, language: language ?? "en", text: spokenText(lines), recorded: p.recorded, seconds: lasts(sound), open };
  } catch {
    return undefined; // the Voice step says so, if it is of the text as it is now
  }
};
// The newest recording of all of this text that is kept, in place or not: made in one go, or joined from these lines, by the newest of them.
export const keptWhole = (root: string, slug: string, s: Spoken): WholeTake | undefined => {
  const prints = s.lines.map((l) => lineToRecord(l, s)).join(), newest = (w: WholeTake) => (w.joined ?? [w]).map((j) => j.recorded).sort().at(-1)!;
  return wholeTakes(root, slug).filter((w) => w.voice === s.voice.id && w.language === (s.language ?? "en") && w.text === spokenText(s.lines) && (!w.joined || w.joined.map((j) => j.print).join() === prints)).sort((a, b) => newest(b).localeCompare(newest(a)))[0];
};
// Which take each line of the recording in place is from, and its place in it, if that recording is of this very text.
const inVideo = (root: string, slug: string, s: Spoken): { take: string; line?: number }[] => {
  try {
    const j = readJson<{ text: string; voice: string; model: string; language?: string; mp3?: string }>(timesFile(root, slug)), joined = joinedOf(root, slug);
    if (!j.mp3 || j.text !== spokenText(s.lines) || j.voice !== s.voice.id || (j.language ?? "en") !== (s.language ?? "en") || j.model !== MODEL || inPlace(root, slug) !== j.mp3) return [];
    return s.lines.map((_, line) => (joined.length ? joined[line] : { take: j.mp3!, line }));
  } catch {
    return []; // nothing is there
  }
};
// Where that very line stands in it, from the start of one of its lines to the end of it.
const placeIn = (w: WholeTake, l: StoryLine, i: number): { line: number; from: number; to: number } | undefined => {
  const text = spokenText([l]), found: { line: number; from: number; to: number }[] = [];
  for (let at = w.text.indexOf(text); at >= 0; at = w.text.indexOf(text, at + 1)) {
    const to = at + text.length, part = <T>(all: T[]) => all.slice(at, to);
    if ((at && w.text[at - 1] !== " ") || (to < w.text.length && w.text[to] !== " ")) continue;
    const [t] = lineTimes([l], { characters: part(w.alignment.characters), character_start_times_seconds: part(w.alignment.character_start_times_seconds), character_end_times_seconds: part(w.alignment.character_end_times_seconds) });
    const line = w.lines.findIndex((o) => o.from === t.from && o.to === t.to);
    if (line >= 0) found.push({ line, from: at, to });
  }
  return found.find((f) => f.line === i) ?? found[0];
};

// ---- the lines ----
export type Piece = {
  recorded: string; take: string; // when, as an ISO time, and which one
  seconds: number;
  whole?: { line: number; from: number; to: number }; // its place in a whole recording: which line, and the seconds to play
  older?: true; // of its own, and not the newest one
  clean: boolean; // whether it can be joined with any other. A line of a whole recording needs a pause on both sides
  open?: { before: boolean; after: boolean }; // where it has none: on that side it can only follow what it followed there
  cut(): Cut;
};
// piece: what is played. joins: what goes into a joined recording, if it can. That is another one only where the line can't be cut out of
// the recording in place, and an older one of it can be used. video: its place in the recording in place, if nothing newer is there.
// other: the newest one without regard to that. take: the newest recording of it there is, whichever is used. wrong: why that can't be
// used, though it was paid for.
export type LineStand = { n: number; line: StoryLine; print: string; piece?: Piece; joins?: Piece; video?: Piece; other?: Piece; take?: string; wrong?: string };

const loud = new Map<string, boolean>(); // by take: whether anything is heard in it
const alone = (l: StoryLine, p: Paid): Piece => {
  const { sound, heard } = heardIn(p), take = takeOf(p);
  lineTimes([l], heard); // throws if it is not of these words
  if (!loud.has(take)) loud.set(take, aside(sound, (file) => isHeard(readVoiceSound(file))));
  if (!loud.get(take)) throw new Error("nothing is heard in it");
  return { recorded: p.recorded, take, seconds: Math.max(...heard.character_end_times_seconds), clean: true, cut: () => aside(sound, (file) => cutAlone(readVoiceSound(file), heard, pausesIn(file))) };
};
// What of each line goes into a joined recording. A line that no pause parts from the one beside it comes along with that one, out of the
// same recording. Where that one is another now, the line needs a recording that can be cut, or a new one. `anew`: prints of what is recorded again.
const joining = (lines: Pick<LineStand, "print" | "video" | "other">[], anew: string[] = []): (Piece | undefined)[] => {
  const use = lines.map((l) => (anew.includes(l.print) ? undefined : (l.video ?? (l.other?.clean ? l.other : undefined))));
  const follow = (a?: Piece, b?: Piece) => !!a?.whole && !!b?.whole && a.take === b.take && a.whole.line + 1 === b.whole.line;
  const left = use.findIndex((p, i) => (p?.open?.before && !follow(use[i - 1], p)) || (p?.open?.after && !follow(p, use[i + 1])));
  if (left < 0) return use;
  return lines[left].other?.clean ? joining(lines.map((l, i) => (i === left ? { ...l, video: undefined } : l)), anew) : joining(lines, [...anew, lines[left].print]);
};
// Which other lines have to be recorded too before line n, recorded again, can go into the video.
export const alsoNeeded = (all: LineStand[], n: number): LineStand[] => {
  const { print } = all[n - 1], use = joining(all, [print]);
  return all.filter((l, i) => l.print !== print && !use[i]);
};
// The letters of these lines. The same words are recorded once.
export const costOf = (lines: LineStand[]) => [...new Map(lines.map((l) => [l.print, spokenText([l.line]).length])).values()].reduce((a, b) => a + b, 0);
const LEAD = 0.05, REST = 0.1; // of the pauses beside it, when it is played out of a whole recording
// What the video has of a line stays, unless there is a newer recording of it that can be joined. Else the newest one that can be joined is
// used: a newer one that can't be is no reason to pay for the line again. Only where none can be is one taken that can just be played.
export const linesIn = (root: string, slug: string, s: Spoken): LineStand[] => {
  const kept = allKept(root, slug), language = s.language ?? "en", sounds = new Map<string, Float32Array>();
  const there = wholeTakes(root, slug).filter((w) => !w.joined && w.voice === s.voice.id && w.language === language), more = kept.flatMap((p) => wholeOf(p, s) ?? []).filter((w) => !there.some((t) => t.take === w.take));
  const whole = [...there, ...more].sort((a, b) => b.recorded.localeCompare(a.recorded));
  const soundOf = (w: WholeTake) => {
    if (!sounds.has(w.take)) sounds.set(w.take, w.open(readVoiceSound));
    return sounds.get(w.take)!;
  };
  const from = (w: WholeTake, at: { line: number; from: number; to: number }): Piece => {
    const { before, after } = edgesIn(w, at.line, pausesOf(w), w.seconds), t = w.lines[at.line], begins = before ? Math.max(0, before[1] - LEAD) : t.from, ends = after ? Math.min(after[1], after[0] + REST) : t.to, clean = !!before && !!after;
    return { recorded: w.recorded, take: w.take, seconds: ends - begins, whole: { line: at.line, from: begins, to: ends }, clean, ...(clean ? {} : { open: { before: !before, after: !after } }), cut: () => cutFrom(soundOf(w), w, at.line, at, pausesOf(w), true)! };
  };
  const video = inVideo(root, slug, s);
  const all = s.lines.map((line, i): LineStand => {
    const print = lineToRecord(line, s), newest = lineKept(root, slug, print, kept);
    let own: Piece | undefined, wrong: string | undefined, played: Piece | undefined;
    if (newest) try {
      own = alone(line, newest);
    } catch (e) {
      wrong = (e as Error).message;
      for (const p of lineTakes(root, slug, print, kept)) try {
        own ??= { ...alone(line, p), older: true };
      } catch {
        // nor that one
      }
    }
    const places = whole.flatMap((w) => { const at = placeIn(w, line, i); return at ? [{ w, at }] : []; }), last = places[0]?.w, over = !!last && last.recorded > (newest?.recorded ?? "");
    let piece: Piece | undefined;
    for (const { w, at } of places) {
      if (own && own.recorded >= w.recorded) break;
      const p = from(w, at);
      if (p.clean) { piece = p; break; }
      played ??= p;
    }
    piece ??= own ?? played;
    const has = video[i], w = whole.find((o) => o.take === has?.take), at = w && placeIn(w, line, has.line ?? i), now = w && at && !(piece?.clean && piece.recorded > w.recorded) ? from(w, at) : undefined;
    const take = over ? last.take : newest && takeOf(newest);
    return { n: i + 1, line, print, piece: now ?? piece, video: now, other: piece, ...(take ? { take } : {}), ...(wrong && !over ? { wrong } : {}) };
  });
  const use = joining(all);
  return all.map((l, i) => ({ ...l, joins: use[i] }));
};
export const isDone = (l: LineStand) => !!l.joins;

// Why a line can't be recorded, whatever is still wrong with the others.
export const cantSay = (l: StoryLine, language?: Language): string | undefined => {
  const text = spokenText([l]).replace(/\[[^\]]*\]/g, " "), many = (what: RegExp) => text.match(new RegExp(what.source, "gu"))?.length ?? 0, ours = many(DEVANAGARI), latin = many(/\p{Script=Latin}/u);
  if (!/[\p{L}\p{N}]/u.test(text)) return "This line is empty. Write it first";
  if (language ? latin > ours : ours > latin) return `This line is in ${language ? "Latin" : "Devanagari"} letters, but this post is in ${NAMES[language ?? "en"]}`;
  return undefined;
};

// What a page may play, by its name: only what belongs to this post.
export const lineSound = (root: string, slug: string, name: string): { data: Buffer; type: string } | { file: string; type: string } | undefined => {
  const [, line, older, take] = /^(?:line-([0-9a-f]{12})(?:-([0-9a-f]{12}))?|take-([0-9a-f]{12}))\.mp3$/.exec(name) ?? [], type = "audio/mpeg", file = take && join(takesDir(root, slug), `${take}.mp3`);
  if (file && existsSync(file)) return { file, type };
  const sounds = (all: (Paid | undefined)[]) => all.flatMap((p) => { try { return p ? [heardIn(p).sound] : []; } catch { return []; } }); // of what can't be read linesIn() says so
  const [data] = take ? sounds(allKept(root, slug)).filter((x) => soundPrint(x) === take) : line ? sounds(older ? lineTakes(root, slug, line).filter((p) => takeOf(p) === older) : [lineKept(root, slug, line)]) : [];
  return data && { data, type };
};
