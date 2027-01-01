// Joins the recordings of single lines into one, with the times of all its letters. Pure: sound and times in, sound and times out.
// Which recording is of which line: wizard/line-takes.ts. Putting the result in place: line-voice.ts.
import type { Alignment, LineTime, Pause } from "../src/story/timing";
import { VOICE_RATE as RATE } from "./audio";

// Measured in public/lost-wave/voice.mp3: its seven pauses between two lines are 0.43 to 0.65 s, 0.51 on average and 0.46 in the middle.
// The six of another recording by the same service are 0.50 to 0.61, so half a second. All as pausesIn() hears them, below -35 dB.
export const PAUSE = 0.5;
const HEARD = 10 ** (-35 / 20), HEAD = 0.1, TAIL = 0.25; // what is below it still belongs to the first and last letter for so long
const SOFT = 10 ** (-30 / 20); // of the loudest moment of a line: in one that is quiet, what is this far below it is heard too
const FADE = 0.01; // where the sound of one line ends and silence is put in, so that nothing clicks. It lies in the silence beside the line,
const CLICK = 0.001; // and where there is less of that, on no more than this of its sound
const TOP = 0.95; // no louder at any moment: the encoding adds a little
// The lines of one whole recording are 3 dB apart, and one that is said [softly] is 7 dB quieter than the rest. So lines this close to the
// middle one stay as they were spoken, and one that is further away is brought to this distance and no closer.
export const APART = { plain: 4, told: 9 }; // dB. told: it has a tag, such as [softly]

export type Cut = {
  x: Float32Array; // the recording it is in
  begins: number; ends: number; // where it is heard first and last, in samples
  opens: number; closes: number; // how far the sound before and after it is its own
  times: Alignment; // of its letters, in seconds of that recording
  told: boolean;
  of?: { take: string; line: number }; // its place in a whole recording: two that follow each other there keep the pause they had
  goesOn?: true; // no pause is known before it, so it stays as loud as the line before it
};
export const isHeard = (x: Float32Array) => x.some((v) => Math.abs(v) >= HEARD);
const samples = (s: number) => Math.round(s * RATE);
// Where sound is heard first and last between two moments of it.
const soundIn = (x: Float32Array, from: number, to: number): { begins: number; ends: number } => {
  let top = 0, begins = from, ends = to;
  for (let i = from; i < to; i++) top = Math.max(top, Math.abs(x[i]));
  if (top < HEARD) throw new Error("nothing is heard in it");
  const least = Math.min(HEARD, top * SOFT);
  while (Math.abs(x[begins]) < least) begins++;
  while (Math.abs(x[ends - 1]) < least) ends--;
  return { begins, ends };
};

// ---- where a line is ----
const REACH = { early: 0.8, late: 0.15 }; // how far behind its sound, or before it, the service's time of a letter may be, as in matchSound
const inReach = (was: number, heard: number) => was - heard <= REACH.early && heard - was <= REACH.late;
// Where a phrase begins after a mark: one after which matchSound looks for a pause, or any after which there can be one.
const MARK = /[.,!?;:।]\s+(\[[^\]]*\]\s*)*/g, ANY_MARK = /[.,!?;:।॥—–…”’"')]\s+(\[[^\]]*\]\s*)*/g;
const phrases = (a: Alignment, after = MARK) => [...a.characters.join("").matchAll(after)].map((m) => m.index + m[0].length);
// As matchSound, but where some letters are known to be heard counts before all else (`known`: which letter, and when). With the nearest
// pause alone, a line that starts with a short word and a comma would begin after that comma: the times come up to half a second late.
const matchKnown = (a: Alignment, pauses: Pause[], known: Map<number, number>): Alignment => {
  const starts = a.character_start_times_seconds, ends = a.character_end_times_seconds, last = ends[ends.length - 1], sure = [...known].sort(([i], [j]) => i - j);
  const fixed: [was: number, is: number][] = sure[0]?.[0] === 0 || !starts.length ? [] : [[0, 0]];
  const nearest = (was: number, heard: number[]) => heard.filter((h) => inReach(was, h)).sort((p, q) => Math.abs(p - was) - Math.abs(q - was))[0] as number | undefined;
  const fix = (was: number, is?: number) => {
    const before = fixed.at(-1);
    if (is !== undefined && (!before || (was > before[0] && is > before[1]))) fixed.push([was, is]);
  };
  for (const at of [...new Set([...known.keys(), ...phrases(a)])].sort((i, j) => i - j)) {
    const next = sure.find(([i]) => i > at)?.[1] ?? Infinity;
    fix(starts[at], known.get(at) ?? nearest(starts[at], pauses.map(([, q]) => q).filter((q) => q < next)));
  }
  fix(last, nearest(last, pauses.map(([p]) => p)));
  const move = (t: number) => {
    const i = fixed.findIndex(([was]) => was > t), [w0, s0] = fixed[i < 0 ? fixed.length - 1 : Math.max(0, i - 1)];
    if (i <= 0) return t + s0 - w0;
    const [w1, s1] = fixed[i];
    return s0 + ((t - w0) / (w1 - w0)) * (s1 - s0);
  };
  return { characters: a.characters, character_start_times_seconds: starts.map(move), character_end_times_seconds: ends.map(move) };
};
const TOLD = /^\s*\[[^\]]*\]/;
// One that was recorded on its own: all of its recording is of it, so its first letter is where it is heard first.
export const cutAlone = (x: Float32Array, heard: Alignment, pauses: Pause[]): Cut => {
  const { begins, ends } = soundIn(x, 0, x.length), from = begins / RATE, to = ends / RATE, text = heard.characters.join(""), first = /^(\s*\[[^\]]*\]\s*)*/.exec(text)![0].length;
  const m = matchKnown(heard, [...pauses.filter(([p, q]) => p > from && q < to), [to, Infinity]], new Map([[first, from]])), within = (all: number[]) => all.map((s) => Math.min(to, Math.max(from, s)));
  return { x, begins, ends, opens: 0, closes: x.length, times: { characters: heard.characters, character_start_times_seconds: within(m.character_start_times_seconds), character_end_times_seconds: within(m.character_end_times_seconds) }, told: TOLD.test(text) };
};
// `heard`: the service's own times, before they were matched to the sound.
export type Whole = { take: string; lines: LineTime[]; alignment: Alignment; heard?: Alignment };
const NEAR = 0.02; // s. A pause that begins this close to the start of a recording is the silence before it
// The pause before each line, whatever mark the line before it ends with, and the times once more with every line beginning after its own.
// The times come late, by up to half a second and not by the same everywhere, so the nearest pause can be the wrong one. So all pauses and
// all places where a phrase begins are laid beside each other, in their order, and each way to do that has a price: a pause that belongs to
// no phrase, a phrase without a pause, a pause far from its letter, one before a line that is short beside the others in this recording. A
// voice that rests less than another is measured by itself, never in seconds. The pause of the cheapest way is taken if every way with
// another pause there, or none, is clearly dearer. Else it is undefined: a cut there could go through a line.
const PRICE = { stop: 4, comma: 1, rests: 0.3, stray: 6, late: 2, short: 5, like: 1 }, CLEAR = 1.5, LONGER = 1.15; // chosen by trying others on made-up recordings, with other pauses, breaths and missing ones
const placed = new WeakMap<Whole, { pauses: Pause[]; times: Alignment; first: number[]; before: (Pause | undefined)[] }>();
const atEnd = (p: Pause | undefined, seconds: number) => !!p && p[1] >= seconds - 0.06; // the silence after the last word
const placeLines = (w: Whole, pauses: Pause[], seconds: number) => {
  const done = placed.get(w);
  if (done?.pauses === pauses) return done;
  const heard = w.heard ?? w.alignment, was = heard.character_start_times_seconds, text = heard.characters.join("");
  // The first letter of each line. Others can have the same time, those of a [tag] too: then it is the one after a mark, or else after a space.
  const marks = phrases(heard, ANY_MARK).filter((at) => at < text.length), words = [...text.matchAll(/(^|\s)\s*(\[[^\]]*\]\s*)*/g)].map((m) => m.index + m[0].length);
  let last = -1;
  const first = w.lines.map((l) => {
    const same = w.alignment.character_start_times_seconds.flatMap((t, i) => (i > last && t === l.from ? [i] : [])), at = same.find((i) => marks.includes(i)) ?? same.find((i) => words.includes(i)) ?? same[0] ?? -1;
    return (last = Math.max(last, at), at);
  });
  const starts = [...new Set([...first.slice(1).filter((at) => at > 0), ...marks])].filter((at) => at !== first[0]).sort((i, j) => i - j), ofLine = starts.map((at) => first.indexOf(at) > 0);
  const stops = starts.map((at, j) => ofLine[j] || /[.!?।॥]\S*\s+(\[[^\]]*\]\s*)*$/.test(text.slice(0, at)));
  const between = pauses.filter((p) => p[0] > NEAR && !atEnd(p, seconds)), long = between.map(([p, q]) => q - p), n = between.length, m = starts.length, near = between.map(([, q]) => starts.map((at) => inReach(was[at], q)));
  // How long this voice rests between two lines: the middle one of the longest pauses near each. And after a comma, at most, where no line begins near it.
  const rests = starts.flatMap((_, j) => { const its = long.filter((_, i) => near[i][j]); return ofLine[j] && its.length ? [Math.max(...its)] : []; }).sort((a, b) => a - b), usual = rests[rests.length >> 1] ?? PAUSE;
  const comma = Math.max(0, ...long.filter((_, i) => near[i].some(Boolean) && !near[i].some((is, j) => is && ofLine[j])));
  // How often it rests at a mark inside a line, of 1. Where it does as a rule, one without a pause is less likely.
  const inside = starts.flatMap((_, j) => { const its = near.flatMap((of, i) => (of[j] ? [i] : [])); return stops[j] ? [] : !its.length ? [0] : its.some((i) => !near[i].some((is, k) => is && ofLine[k])) ? [1] : []; });
  const rest = inside.length ? inside.reduce<number>((t, is) => t + is, 0) / inside.length : 0.5;
  const stray = (i: number) => PRICE.stray * (long[i] / usual), none = (j: number) => (stops[j] ? PRICE.stop : PRICE.comma + PRICE.rests * rest);
  const both = (i: number, j: number) => (near[i][j] ? PRICE.late * Math.abs(was[starts[j]] - between[i][1]) + (ofLine[j] ? PRICE.short * Math.max(0, 1 - long[i] / usual) + (long[i] <= comma * LONGER ? PRICE.like : 0) : 0) : Infinity);
  // The least that the first i pauses and j phrases cost, and the least that all after them do.
  const till = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(Infinity)), from = till.map((row) => [...row]);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) till[i][j] = i || j ? Math.min(i ? till[i - 1][j] + stray(i - 1) : Infinity, j ? till[i][j - 1] + none(j - 1) : Infinity, i && j ? till[i - 1][j - 1] + both(i - 1, j - 1) : Infinity) : 0;
  for (let i = n; i >= 0; i--) for (let j = m; j >= 0; j--) from[i][j] = i < n || j < m ? Math.min(i < n ? from[i + 1][j] + stray(i) : Infinity, j < m ? from[i][j + 1] + none(j) : Infinity, i < n && j < m ? from[i + 1][j + 1] + both(i, j) : Infinity) : 0;
  const before = first.map((at, line) => {
    const j = line && at > 0 ? starts.indexOf(at) : -1;
    if (j < 0) return undefined;
    const ways: { cost: number; it?: Pause }[] = [{ cost: Math.min(...till.map((row, i) => row[j] + from[i][j + 1])) + none(j) }, ...between.map((it, i) => ({ cost: till[i][j] + both(i, j) + from[i + 1][j + 1], it }))].sort((a, b) => a.cost - b.cost);
    return ways[0].it && ways[1].cost - ways[0].cost >= CLEAR ? ways[0].it : undefined;
  });
  const is = { pauses, times: matchKnown(heard, pauses, new Map(before.flatMap((it, i): [number, number][] => (it ? [[first[i], it[1]]] : [])))), first, before };
  placed.set(w, is);
  return is;
};
// The pauses on both sides of a line, each only where it is known. `seconds`: how long the recording is, or about (within 0.06)
export const edgesIn = (w: Whole, line: number, pauses: Pause[], seconds: number): { before?: Pause; after?: Pause } => {
  const { before: all } = placeLines(w, pauses, seconds), last = pauses.at(-1);
  const before = line ? all[line] : ([0, pauses[0]?.[0] <= NEAR ? pauses[0][1] : 0] as Pause);
  const after = line + 1 < w.lines.length ? all[line + 1] : ([atEnd(last, seconds) ? last![0] : seconds, seconds] as Pause);
  return before && after && after[0] <= before[1] ? {} : { before, after };
};
// One line of a whole recording, from the pause before it to the pause after it. Undefined where one of them is not known. `beside`: the line
// on that side comes out of the same recording too, so nothing is cut there, and where the one ends and the other begins need not be sure.
// `at`: where its letters are among all of them.
export const cutFrom = (x: Float32Array, w: Whole, line: number, at: { from: number; to: number }, pauses: Pause[], beside = false): Cut | undefined => {
  const seconds = x.length / RATE, { before, after } = edgesIn(w, line, pauses, seconds);
  if (!beside && !(before && after)) return undefined;
  const { times: all, first, before: found } = placeLines(w, pauses, seconds), part = <T>(t: T[]) => t.slice(at.from, at.to);
  const times = { characters: part(all.characters), character_start_times_seconds: part(all.character_start_times_seconds), character_end_times_seconds: part(all.character_end_times_seconds) };
  const begin = (n: number) => { const p = found[n]; return samples(p ? (p[0] + p[1]) / 2 : all.character_start_times_seconds[first[n]]); }; // the same for the line that ends there and the one that begins
  const opens = line ? begin(line) : 0, closes = line + 1 < w.lines.length ? begin(line + 1) : x.length;
  return { x, ...soundIn(x, opens, closes), opens, closes, times, told: TOLD.test(times.characters.join("")), of: { take: w.take, line }, ...(line && !found[line] ? { goesOn: true } : {}) };
};

// ---- how loud ----
const db = (power: number) => 10 * Math.log10(power);
// Of what is spoken in it, without the pauses, in steps of 20 ms.
export const loudness = ({ x, begins, ends }: Pick<Cut, "x" | "begins" | "ends">) => {
  const step = samples(0.02), powers: number[] = [];
  for (let at = begins; at < ends; at += step) {
    const part = x.subarray(at, Math.min(at + step, ends));
    powers.push(part.reduce((t, v) => t + v * v, 0) / part.length);
  }
  const spoken = powers.filter((p) => p >= HEARD ** 2);
  return db((spoken.length ? spoken : powers).reduce((a, b) => a + b, 0) / (spoken.length || powers.length));
};
// By how many dB each is changed. The middle is that of the lines without a tag, or of all where each has one.
export const evened = (lines: { loud: number; told: boolean }[]): number[] => {
  const plain = lines.filter((l) => !l.told), all = (plain.length ? plain : lines).map((l) => l.loud).sort((a, b) => a - b), half = all.length >> 1;
  const middle = all.length % 2 ? all[half] : (all[half - 1] + all[half]) / 2;
  return lines.map(({ loud, told }) => {
    const most = told ? APART.told : APART.plain, away = loud - middle;
    return Math.abs(away) <= most ? 0 : Math.sign(away) * most - away;
  });
};

// ---- one after the other ----
export const joinCuts = (cuts: Cut[]): { x: Float32Array; heard: Alignment } => {
  if (!cuts.length) throw new Error("there are no lines to join");
  const follows = cuts.map((c, i) => !!c.of && i > 0 && cuts[i - 1].of?.take === c.of.take && cuts[i - 1].of!.line + 1 === c.of.line);
  const gains = evened(cuts.map((c) => ({ loud: loudness(c), told: c.told }))).map((g) => 10 ** (g / 20));
  cuts.forEach((c, i) => { if (c.goesOn && i) gains[i] = gains[i - 1]; });
  const pieces: { at: number; from: number; to: number; begins: number }[] = [];
  let at = 0;
  cuts.forEach((c, i) => {
    const before = pieces[i - 1], from = follows[i] ? c.opens : Math.max(c.opens, c.begins - samples(HEAD)), to = follows[i + 1] ? c.closes : Math.min(c.closes, c.ends + samples(TAIL));
    if (before && !follows[i]) at = before.begins + (cuts[i - 1].ends - cuts[i - 1].begins) + samples(PAUSE) - (c.begins - from);
    pieces.push({ at, from, to, begins: at + c.begins - from });
    at += to - from;
  });
  const x = new Float32Array(at), fade = (silence: number) => Math.min(samples(FADE), Math.max(samples(CLICK), silence));
  pieces.forEach((p, i) => {
    const { x: its, begins, ends } = cuts[i], long = p.to - p.from, opens = i > 0 && !follows[i], closes = i + 1 < cuts.length && !follows[i + 1], rise = fade(begins - p.from), fall = fade(p.to - ends);
    for (let k = 0; k < long; k++) {
      const up = opens ? Math.min(1, k / rise) : 1, down = closes ? Math.min(1, (long - 1 - k) / fall) : 1;
      x[p.at + k] += its[p.from + k] * gains[i] * up * down;
    }
  });
  const top = x.reduce((most, v) => Math.max(most, Math.abs(v)), 0);
  if (top > TOP) x.forEach((v, k) => (x[k] = (v * TOP) / top));

  // The letters go along with their sound. The space between two lines is the pause.
  const characters: string[] = [], starts: number[] = [], ends: number[] = [];
  cuts.forEach((c, i) => {
    const move = (p: (typeof pieces)[number], its: Cut) => (t: number) => Math.min(p.at + p.to - p.from, Math.max(p.at, p.begins + t * RATE - its.begins)) / RATE, on = move(pieces[i], c);
    if (i) {
      characters.push(" ");
      starts.push(ends.at(-1)!);
      ends.push(Math.max(ends.at(-1)!, on(c.times.character_start_times_seconds[0])));
    }
    characters.push(...c.times.characters);
    starts.push(...c.times.character_start_times_seconds.map(on));
    ends.push(...c.times.character_end_times_seconds.map(on));
  });
  return { x, heard: { characters, character_start_times_seconds: starts, character_end_times_seconds: ends } };
};
