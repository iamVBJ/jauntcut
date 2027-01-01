// Hearing one line, and joining lines into the voice of the whole video. Nothing is recorded for real: a stand-in answers for ElevenLabs,
// with sounds that ffmpeg made. One test cuts and joins the real recording of a finished video, where it is on this Mac.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import type { Story } from "../src/story/schema";
import { type Alignment, cueTime, lineTimes, matchSound, sceneLines, spokenText, type StoryLine, type Voice } from "../src/story/timing";
import { pausesIn, readVoiceSound, VOICE_RATE, writeVoiceSound } from "./audio";
import { appServer } from "./app";
import { saveVoiceKey } from "./env-file";
import { ENDED, FIRST_VOICES } from "./first-voices";
import { dayHere } from "./fresh-rules";
import { gather } from "./post-files";
import { APART, cutAlone, cutFrom, evened, joinCuts, loudness, PAUSE, type Whole } from "./voice-join";
import { hadPaid, type Plan, seen } from "./voice-plan";
import { lineToRecord, toRecord } from "./voice-print";
import { drawnFrom } from "./wizard/drawn-from";
import { saveStory } from "./wizard/files";
import { cantSay, lineSound, linesIn } from "./wizard/line-takes";
import { type LineVoices, lineVoices } from "./wizard/line-voices";
import { plain, unfit, voiceStands } from "./wizard/stands";
import { stateOf } from "./wizard/state";
import { daysOf, inPlace, lineFile, lineKept, soundPrint, takesDir } from "./wizard/takes";
import { setUp } from "./wizard/testing";
import type { Refused, Reply } from "./wizard/types";
import { voiceWith } from "./wizard/voice";

const lab = mkdtempSync(join(tmpdir(), "lines-"));
after(() => rmSync(lab, { recursive: true, force: true }));
const close = (a: number, b: number, most: number, what: string) => assert.ok(Math.abs(a - b) <= most, `${what}: ${a} and ${b} are ${Math.abs(a - b)} apart, ${most} at most`);

// ---- the sound ----
// A line of tones, one for each word, with silence around it as the service gives it.
const R = VOICE_RATE, DB35 = 10 ** (-35 / 20);
const spoken = (words: number, { lead = 0.2, tail = 0.3, level = 0.3 } = {}) => {
  const each = 0.3, x = new Float32Array(Math.round((lead + words * each + tail) * R));
  for (let i = 0; i < words * each * R; i++) x[Math.round(lead * R) + i] = level * Math.sin((2 * Math.PI * 220 * i) / R);
  return x;
};
const lettersOf = (text: string, from: number, to: number): Alignment => {
  const c = text.split(""), one = (to - from) / c.length;
  return { characters: c, character_start_times_seconds: c.map((_, i) => from + i * one), character_end_times_seconds: c.map((_, i) => from + (i + 1) * one) };
};
const heardAt = (x: Float32Array) => { // each stretch that is heard, with silences of 0.12 s and more between them, as pausesIn hears them
  const all: [number, number][] = [];
  x.forEach((v, i) => {
    if (Math.abs(v) < DB35) return;
    if (all.length && i - all.at(-1)![1] < 0.12 * R) all.at(-1)![1] = i;
    else all.push([i, i]);
  });
  return all.map(([a, b]) => [a / R, b / R]);
};
test("lines recorded one by one are joined with the pause of a whole recording, without a click and with every letter in its place", () => {
  const texts = ["One two.", "[softly] Three four five.", "Six."], x = [spoken(2), spoken(3, { lead: 0.02, tail: 0.9, level: 0.15 }), spoken(1, { lead: 0.5, tail: 0 })];
  const cuts = x.map((s, i) => cutAlone(s, lettersOf(texts[i], [0.25, 0, 0.6][i], [0.9, 1.0, 0.85][i]), [])), { x: out, heard } = joinCuts(cuts);
  const parts = heardAt(out);
  assert.equal(parts.length, 3);
  parts.slice(1).forEach(([from], i) => close(from - parts[i][1], PAUSE, 0.002, "the pause between two lines"));
  assert.deepEqual(parts.map(([a, b]) => Math.round((b - a) * 10) / 10), [0.6, 0.9, 0.3], "all of each line is there");
  const lines = lineTimes(texts.map((caption) => ({ caption })), heard);
  lines.forEach((l, i) => (close(l.from, parts[i][0], 0.002, `line ${i + 1} begins`), close(l.to, parts[i][1], 0.002, `line ${i + 1} ends`)));
  const all = [...heard.character_start_times_seconds];
  assert.deepEqual(all, [...all].sort((a, b) => a - b), "no letter is spoken before the one before it");
  // No jump where silence is put in: nothing changes faster there than the tone itself does.
  const steepest = (0.3 * 2 * Math.PI * 220) / R;
  for (let i = 1; i < out.length; i++) assert.ok(Math.abs(out[i] - out[i - 1]) <= steepest * 1.05, `a click at ${i / R} s`);
});
test("a soft end of a word below what counts as heard is kept with its line", () => {
  const x = spoken(1, { tail: 0.4 }), from = Math.round(0.5 * R);
  for (let i = 0; i < 0.1 * R; i++) x[from + i] = 0.008 * Math.sin((2 * Math.PI * 3000 * i) / R); // an s at -42 dB
  const c = cutAlone(x, lettersOf("Seas.", 0.2, 0.5), []), { x: out } = joinCuts([c, c]);
  const energy = (s: Float32Array, a: number, b: number) => s.subarray(Math.round(a * R), Math.round(b * R)).reduce((t, v) => t + v * v, 0), [first] = heardAt(out);
  close(energy(out, first[1] + 0.005, first[1] + 0.2) / energy(x, 0.505, 0.7), 1, 0.05, "the s of the first line");
});
test("lines are brought together in loudness only if they are clearly apart, and never louder than can be played", () => {
  const plain = (...loud: number[]) => loud.map((l) => ({ loud: l, told: false }));
  assert.deepEqual(evened(plain(-18, -20.9, -18.4, -19.9)), [0, 0, 0, 0], "as far apart as the lines of one real recording");
  assert.deepEqual(evened([...plain(-18, -19, -20), { loud: -25.8, told: true }]), [0, 0, 0, 0], "one that was asked to be soft stays soft");
  assert.deepEqual(evened(plain(-19, -19, -29)).map(Math.round), [0, 0, 10 - APART.plain]);
  assert.deepEqual(evened(plain(-19, -19, -9)).map(Math.round), [0, 0, APART.plain - 10]);
  assert.deepEqual(evened([...plain(-19, -19), { loud: -39, told: true }]).map(Math.round), [0, 0, 20 - APART.told]);
  assert.deepEqual(evened([{ loud: -30, told: true }]), [0]);
  const loud = [spoken(2, { level: 0.999 }), spoken(2, { level: 0.02 }), spoken(2, { level: 0.9 })].map((x) => cutAlone(x, lettersOf("Two too.", 0.2, 0.8), []));
  const { x } = joinCuts(loud), top = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0), levels = heardAt(x).map(([a, b]) => loudness({ x, begins: a * R, ends: b * R }));
  assert.ok(top <= 0.951, `${top}`);
  close([...levels].sort((a, b) => a - b)[1] - Math.min(...levels), APART.plain, 0.3, "the quiet one beside the middle one");
  const file = join(lab, "loud.mp3");
  writeVoiceSound(x, file);
  assert.ok(readVoiceSound(file).every((v) => Math.abs(v) < 1), "it is cut off once it is encoded");
});

test("a very soft start or end of a line is its own, and one that begins or ends at once loses nothing", () => {
  const soft = (x: Float32Array, from: number, to: number, level = 0.0126) => { for (let i = Math.round(from * R); i < to * R; i++) x[i] = level * Math.sin((2 * Math.PI * 220 * i) / R); return x; }; // -38 dB
  const energy = (s: Float32Array, a: number, b: number) => s.subarray(Math.round(a * R), Math.round(b * R)).reduce((t, v) => t + v * v, 0);
  const x = soft(soft(spoken(2, { lead: 0.7, tail: 0.8 }), 0.2, 0.7), 1.3, 1.8), c = cutAlone(x, lettersOf("Two too.", 0.7, 1.3), []);
  close(c.begins / R, 0.2, 0.002, "the soft start is the start");
  close(c.ends / R, 1.8, 0.002, "the soft end is the end");
  const { x: out } = joinCuts([c, c, c]), first = heardAt(out)[0][0];
  close(energy(out, first - 0.5, first) / energy(x, 0.2, 0.7), 1, 0.01, "the soft start of the first line");
  const [, [second]] = heardAt(out);
  close(energy(out, second - 0.5, second) / energy(x, 0.2, 0.7), 1, 0.01, "the soft start of the second line");
  // The same in a whole recording, where the pause that is heard runs over it.
  const both = new Float32Array(x.length * 2), at = x.length / R, text = "Two too. Two too.";
  both.set(x);
  both.set(x, x.length);
  const one = lettersOf("Two too.", 0.7, 1.3), later = (all: number[]) => all.map((s) => s + at), alignment = { characters: text.split(""), character_start_times_seconds: [...one.character_start_times_seconds, 1.3, ...later(one.character_start_times_seconds)], character_end_times_seconds: [...one.character_end_times_seconds, at + 0.7, ...later(one.character_end_times_seconds)] };
  const w: Whole = { take: "w", lines: [{ from: 0.7, to: 1.3 }, { from: at + 0.7, to: at + 1.3 }], alignment }, pauses: [number, number][] = [[0, 0.7], [1.3, at + 0.7], [at + 1.3, 2 * at]];
  close(cutFrom(both, w, 1, { from: 9, to: 17 }, pauses)!.begins / R, at + 0.2, 0.002, "the soft start of the second line of a whole one");
  close(cutFrom(both, w, 0, { from: 0, to: 8 }, pauses)!.ends / R, 1.8, 0.002, "the soft end of the first line of a whole one");
  // No silence at all at either end.
  const bare = cutAlone(spoken(1, { lead: 0, tail: 0 }), lettersOf("One.", 0, 0.3), []), { x: row } = joinCuts([bare, bare, bare]), [, [from, to]] = heardAt(row);
  close(energy(row, from - 0.002, from + 0.01) / energy(bare.x, 0, 0.01), 1, 0.1, "its first 10 ms");
  close(energy(row, to - 0.01, to + 0.002) / energy(bare.x, 0.29, 0.3), 1, 0.1, "its last 10 ms");
  assert.throws(() => cutAlone(new Float32Array(R).fill(0.0001), lettersOf("One.", 0, 0.3), []), /nothing is heard/);
});
test("the pause between two lines is found by where the line ends, whatever mark it ends with, and not where it isn't clear", () => {
  // Two lines of a whole recording. The letters come 0.4 s late, as the service's do. `extra`: other pauses.
  const pausing = (a: string, b: string, pauses: [number, number][], late: number) => {
    const text = `${a} ${b}`, one = 0.05, gap = 0.5, starts: number[] = [], ends: number[] = [];
    let at = 0.2 + late;
    [...text].forEach((_, i) => { starts.push(at); at += i === a.length ? gap : one; ends.push(at); });
    const heard: Alignment = { characters: text.split(""), character_start_times_seconds: starts, character_end_times_seconds: ends }, alignment = matchSound(heard, pauses), lines = lineTimes([{ caption: a }, { caption: b }], alignment), x = new Float32Array(Math.round((at + 0.3) * R)).fill(0.2);
    for (const [p, q] of pauses) x.fill(0, Math.round(p * R), Math.round(q * R));
    return [cutFrom(x, { take: "w", lines, alignment, heard }, 0, { from: 0, to: a.length }, pauses), cutFrom(x, { take: "w", lines, alignment, heard }, 1, { from: a.length + 1, to: text.length }, pauses)] as const;
  };
  const words = "the water rose at night", ends = 0.2 + (words.length + 1) * 0.05, pause: [number, number] = [ends, ends + 0.5];
  for (const mark of [".", "”", "…", "—", ",", "x"]) {
    const [first, second] = pausing(`${words}${mark}`, "nobody had felt it.", [[0, 0.2], pause], 0.4);
    assert.ok(first && second, `“${mark}” ends the line`);
    close(first.ends / R, pause[0], 0.002, `“${mark}” the first line ends`);
    close(second.begins / R, pause[1], 0.002, `“${mark}” the second line begins`);
    close(lineTimes([{ caption: "nobody had felt it." }], second.times)[0].from, pause[1], 0.002, `“${mark}” its first letter`);
  }
  // Both a pause in front of the last word and the one behind it could be it, and no mark says whose the other is.
  const inner: [number, number] = [ends - 0.55, ends - 0.05];
  assert.deepEqual(pausing(`${words}”`, "nobody had felt it.", [[0, 0.2], inner, pause], 0.05), [undefined, undefined]);
  // Where a comma stands at the other one, it is clear.
  const told = "the water rose, at night”", from = 0.2 + 16 * 0.05;
  assert.ok(pausing(told, "nobody had felt it.", [[0, 0.2], [from - 0.05, from], [0.2 + told.length * 0.05, 0.7 + told.length * 0.05]], 0).every(Boolean));
  assert.deepEqual(pausing(`${words}.`, "nobody had felt it.", [[0, 0.2]], 0), [undefined, undefined], "no pause at all");
});

// Lines of a whole recording: a twentieth of a second for each letter, half a second after a line or as `quiet` says, `comma` after a comma,
// and all letters `late`. `hesitates`: after which word it does, and for how long.
const recorded = (texts: string[], late: number, comma = 0.25, quiet: Record<number, number> = {}, hesitates: Record<string, number> = {}) => {
  const text = texts.join(" "), ends = texts.map((_, i) => texts.slice(0, i + 1).join(" ").length), starts: number[] = [], stops: number[] = [], pauses: [number, number][] = [[0, 0.2]];
  let at = 0.2;
  [...text].forEach((c, i) => {
    const line = ends.indexOf(i), rest = c !== " " ? 0 : line >= 0 ? (quiet[line] ?? 0.5) : text[i - 1] === "," ? comma : hesitates[/\S*$/.exec(text.slice(0, i))![0]] ?? 0;
    starts.push(at);
    if (rest >= 0.12) pauses.push([at, at + rest]); // as pausesIn hears them
    stops.push((at += rest || 0.05));
  });
  const x = new Float32Array(Math.round((at + 0.3) * R)), said = (all: number[]) => all.map((t) => t + late);
  for (let i = 0; i < at * R; i++) if (!pauses.some(([p, q]) => i >= p * R && i < q * R)) x[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / R);
  pauses.push([at, at + 0.3]);
  const heard: Alignment = { characters: [...text], character_start_times_seconds: said(starts), character_end_times_seconds: said(stops) }, alignment = matchSound(heard, pauses);
  const w: Whole = { take: "w", lines: lineTimes(texts.map((caption) => ({ caption })), alignment), alignment, heard }, places = texts.map((t, i) => ({ from: ends[i] - t.length, to: ends[i] }));
  return { x, w, pauses, starts, places, cuts: places.map((p, i) => cutFrom(x, w, i, p, pauses)) };
};
test("a line that starts with a short word and a comma begins at the pause before it, however late its letters come", () => {
  const texts = ["The water rose at night.", "Now, the water moved slowly over the fields.", "So, nobody had felt it, they said.", "Yes, in the end, it went back."];
  for (const late of [0, 0.1, 0.2, 0.29, 0.39, 0.5, 0.6]) for (const comma of [0.15, 0.25, 0.37, 0.5]) {
    const { x, cuts, starts, places } = recorded(texts, late, comma), what = `${late} s late, ${comma} s after a comma`;
    cuts.forEach((c, i) => {
      assert.ok(c, `${what}: line ${i + 1} is found`);
      close(c.begins / R, starts[places[i].from], 0.002, `${what}: line ${i + 1} begins`);
      if (i) close(c.times.character_start_times_seconds[0], starts[places[i].from], 0.002, `${what}: the first letter of line ${i + 1}`);
      close(c.ends / R, i < 3 ? starts[places[i].to] : x.length / R - 0.3, 0.002, `${what}: line ${i + 1} ends`);
    });
    const second = texts[1].indexOf("the");
    close(cuts[1]!.times.character_start_times_seconds[second], starts[places[1].from + second], 0.002, `${what}: the word after the comma`);
  }
  // A pause in the middle of the line before it that is about as long, with no mark that says whose it is: still not clear.
  const { x, w, pauses, places, starts } = recorded(texts, 0.1), inner = starts[places[1].from] - 0.55, more: [number, number][] = [...pauses, [inner - 0.45, inner] as [number, number]].sort((a, b) => a[0] - b[0]);
  assert.ok(cutFrom(x, w, 1, places[1], more) === undefined);
});
const everyLine = ({ cuts, starts, places }: ReturnType<typeof recorded>, what: string) => cuts.forEach((c, i) => {
  assert.ok(c, `${what}: line ${i + 1} is found`);
  close(c.begins / R, starts[places[i].from], 0.002, `${what}: line ${i + 1} begins`);
  if (i + 1 < cuts.length) close(c.ends / R, starts[places[i].to], 0.002, `${what}: line ${i + 1} ends`);
});
test("a voice that rests less between two lines has them found all the same", () => {
  const texts = ["The water rose at night, on the whole coast.", "Now, the water moved slowly over the fields.", "Nobody had felt it, they said.", "Yes, in the end, it went back.", "Old books kept the night."];
  for (const rest of [0.25, 0.3, 0.38, 0.41]) for (const comma of [0.02, 0.15, 0.25]) for (const late of [0, 0.1, 0.3, 0.5]) everyLine(recorded(texts, late, comma, { 0: rest, 1: rest, 2: rest, 3: rest }), `${rest} s between lines, ${comma} s after a comma, ${late} s late`);
  for (const late of [0, 0.1, 0.3]) everyLine(recorded(texts, late, 0.2, { 0: 0.6, 1: 0.32, 2: 0.45, 3: 0.35 }), `each another pause, ${late} s late`);
});
test("a voice that hesitates where no mark is has its lines found all the same", () => {
  const texts = ["The water rose at night, on the whole coast.", "Nobody had felt it, they said.", "Then the wave went back.", "Old books kept the night."], rests = { 0: 0.45, 1: 0.45, 2: 0.45 };
  for (const word of ["whole", "Nobody", "had", "it,", "they", "Then", "wave", "went", "Old"]) for (const rest of [0.2, 0.22, 0.25, 0.3]) for (const late of [0.05, 0.1, 0.3]) everyLine(recorded(texts, late, 0.25, rests, { [word]: rest }), `${rest} s after “${word}”, ${late} s late`);
});
test("where no pause parts two lines, one after a comma beside it is not taken for it", () => {
  const texts = ["Rice, salt, and fish were gone.", "Boats, too.", "Uphill, in the dark.", "Then, nothing."];
  for (const comma of [0.25, 0.37, 0.45, 0.5]) for (const late of [0, 0.1, 0.3]) for (const gone of [0, 1, 2]) {
    const { cuts, starts, places } = recorded(texts, late, comma, { [gone]: 0.02 });
    cuts.forEach((c, i) => {
      if (i === gone || i === gone + 1) return assert.ok(!c, `${comma} s after a comma, ${late} s late, no pause after line ${gone + 1}: line ${i + 1}`);
      if (c) close(c.begins / R, starts[places[i].from], 0.002, `${comma} s after a comma, ${late} s late, no pause after line ${gone + 1}: line ${i + 1} begins`);
    });
  }
});
test("a line that starts with a short word and a comma, recorded on its own, begins with its sound", () => {
  for (const text of ["Now, the water moved slowly.", "अब, यह लहर कहाँ से आई थी?", "[softly] So, nobody had felt it."]) for (const late of [0, 0.2, 0.39, 0.6]) {
    const spokenAt = text.indexOf("]") < 0 ? 0 : text.indexOf("]") + 2, { x, starts, w, pauses } = recorded([text.slice(spokenAt)], late), tag = [...text.slice(0, spokenAt)], a = w.heard!, none = tag.map(() => a.character_start_times_seconds[0]);
    const c = cutAlone(x, { characters: [...tag, ...a.characters], character_start_times_seconds: [...none, ...a.character_start_times_seconds], character_end_times_seconds: [...none, ...a.character_end_times_seconds] }, pauses), second = text.indexOf(",") + 2, now = c.times.character_start_times_seconds;
    close(now[spokenAt], 0.2, 0.002, `“${text}”, ${late} s late: its start`);
    close(now[second], starts[second - spokenAt], 0.002, `“${text}”, ${late} s late: after the comma`);
    assert.deepEqual(now, [...now].sort((p, q) => p - q), "no letter comes before the one before it");
  }
});
test("two lines of one recording that no pause parts stay together as they were spoken", () => {
  const texts = ["The water rose at night.", "Nobody had felt it.", "It went back.", "Old books kept the night."], { x, w, places, pauses, cuts } = recorded(texts, 0.1, 0.25, { 1: 0.02 });
  assert.deepEqual(cuts.map((c) => !!c), [true, false, false, true]);
  const all = places.map((p, i) => cutFrom(x, w, i, p, pauses, true)!), { x: out, heard } = joinCuts(all), from = all[0].begins - Math.round(0.1 * R);
  assert.equal(all[1].closes, all[2].opens);
  assert.ok(out.every((v, i) => v === x[i + from]), "it is the same recording again, sound for sound");
  assert.equal(heard.characters.join(""), texts.join(" "));
  // Beside another recording they are cut only at the pauses outside, and nothing changes in loudness between the two.
  const other = cutAlone(spoken(4, { level: 0.9 }), lettersOf(texts[0], 0.2, 1.4), []), { x: row } = joinCuts([other, all[1], all[2], other]), at = heardAt(row);
  assert.equal(at.length, 3);
  close(at[1][1] - at[1][0], (all[2].ends - all[1].begins) / R, 0.002, "both lines are whole");
});

const REAL = resolve("topics/lost-wave/voice.json"), MP3 = resolve("public/lost-wave/voice.mp3");
test("a real recording, cut into its lines and joined again, has its words where they were", { skip: existsSync(REAL) && existsSync(MP3) ? false : "the video lost-wave is not on this Mac" }, async (t) => {
  const { story } = (await import(resolve("topics/lost-wave/story.ts"))) as { story: Story }, was = JSON.parse(readFileSync(REAL, "utf8")) as Voice & { heard: Alignment };
  const x = readVoiceSound(MP3), pauses = pausesIn(MP3), whole = { take: "real", lines: was.lines, alignment: was.alignment };
  let from = 0;
  const at = story.lines.map((l) => { const to = from + spokenText([l]).length, is = { from, to }; from = to + 1; return is; });
  const cuts = at.map((a, i) => cutFrom(x, whole, i, a, pauses)!);
  assert.ok(cuts.every(Boolean), "each line has a pause on both sides");
  const between = cuts.slice(1).map((c, i) => (c.begins - cuts[i].ends) / R), said = (all: number[]) => all.map((s) => s.toFixed(2)).join(", ");
  t.diagnostic(`pauses between the lines of the real recording: ${said(between)}`);

  // As they are, one after the other: it is the same recording again, sound for sound, but for the silence at both ends.
  const same = joinCuts(cuts), head = Math.max(0, cuts[0].begins - Math.round(0.1 * R));
  assert.ok(x.length - same.x.length < 0.2 * R);
  assert.ok(same.x.every((v, i) => v === x[i + head]), "the sound is another one");
  assert.ok(x.subarray(head + same.x.length).every((v) => Math.abs(v) < DB35));
  const words = same.heard.characters.map((c, i) => ({ c, i })).filter(({ c }) => c !== " ");
  for (const { i } of words) { // one the service put past the middle of the pause beside its line is at that middle now
    const n = at.findIndex((a) => i >= a.from && i < a.to), had = was.alignment.character_start_times_seconds[i], ends = Math.min(cuts[n].closes, head + same.x.length);
    close(same.heard.character_start_times_seconds[i], Math.max(n ? cuts[n].opens / R : head / R, Math.min(had, ends / R)) - head / R, 0.001, `letter ${i}`);
  }

  // Each as a recording of its own, with the times the service gave for it.
  const alone = cuts.map((c, i) => {
    const file = join(lab, `real-${i}.mp3`), begin = c.opens / R, slice = (all: number[]) => all.slice(at[i].from, at[i].to).map((s) => Math.max(0, s - begin));
    writeVoiceSound(x.slice(c.opens, c.closes), file);
    const heard = { characters: was.heard.characters.slice(at[i].from, at[i].to), character_start_times_seconds: slice(was.heard.character_start_times_seconds), character_end_times_seconds: slice(was.heard.character_end_times_seconds) };
    return cutAlone(readVoiceSound(file), heard, pausesIn(file));
  });
  const { x: out, heard } = joinCuts(alone), file = join(lab, "real.mp3");
  writeVoiceSound(out, file);
  const joined = matchSound(heard, pausesIn(file)), lines = lineTimes(story.lines, joined), now = pausesIn(file);
  const gaps = lines.slice(1).map((l) => { const p = now.find(([, q]) => Math.abs(q - l.from) < 0.03); assert.ok(p, `no pause before ${l.from}`); return p[1] - p[0]; });
  t.diagnostic(`pauses between the lines once joined:                ${said(gaps)}`);
  gaps.forEach((g) => close(g, PAUSE, 0.05, "a pause once joined"));
  assert.equal(joined.characters.join(""), was.alignment.characters.join(""));
  // Letter by letter, from the moment its line begins. The service's times run up to half a second past the end of a line's sound, and
  // of a line alone that end is heard. So a letter may be as far from the time it had as that time was from the sound, and no further.
  const by: number[] = [];
  at.forEach((a, n) => {
    const wrong = Math.abs(was.lines[n].to - cuts[n].ends / R), quiet = /^(\s*\[[^\]]*\]\s*)*/.exec(spokenText([story.lines[n]]))![0].length; // a tag is not said
    for (let i = a.from + quiet; i < a.to; i++) {
      const now = joined.character_start_times_seconds[i] - lines[n].from, had = was.alignment.character_start_times_seconds[i] - was.lines[n].from;
      close(now, had, wrong + 0.1, `line ${n + 1}, “${joined.characters.slice(i, i + 12).join("")}”`);
      by.push(Math.abs(now - had));
    }
    close(lines[n].to - lines[n].from, (cuts[n].ends - cuts[n].begins) / R, 0.05, `line ${n + 1} is as long as its sound`);
  });
  by.sort((a, b) => a - b);
  t.diagnostic(`letters: ${by.length}, half of them within ${(by[by.length >> 1] * 1000).toFixed(0)} ms, nine of ten within ${(by[Math.floor(by.length * 0.9)] * 1000).toFixed(0)} ms, the furthest ${(by.at(-1)! * 1000).toFixed(0)} ms`);
});

test("in real recordings each line is found, whatever mark the lines end with", async (t) => {
  let tried = 0;
  for (const slug of ["lost-wave", "capital-across-the-sea"]) {
    const json = resolve("topics", slug, "voice.json"), mp3 = resolve("public", slug, "voice.mp3");
    if (!existsSync(json) || !existsSync(mp3)) { t.diagnostic(`not tried: ${slug} is not on this Mac`); continue; }
    const { story } = (await import(resolve("topics", slug, "story.ts"))) as { story: Story }, was = JSON.parse(readFileSync(json, "utf8")) as Voice & { heard?: Alignment }, x = readVoiceSound(mp3), pauses = pausesIn(mp3), heard = was.heard ?? was.alignment;
    const all = (texts: string[]) => {
      const alignment = matchSound({ ...heard, characters: texts.join(" ").split("") }, pauses), w: Whole = { take: "w", lines: lineTimes(texts.map((caption) => ({ caption })), alignment), alignment, heard };
      let at = 0;
      return texts.map((l, i) => { const from = at; at += l.length + 1; return cutFrom(x, w, i, { from, to: at - 1 }, pauses); });
    };
    const texts = story.lines.map((l) => spokenText([l])), right = all(texts);
    assert.ok(right.every(Boolean), slug);
    for (const mark of ["”", "…", "—", ",", "x"]) for (const n of [...texts.slice(1).keys(), -1]) { // -1: all lines at once
      const now = all(texts.map((l, i) => (i === n || n < 0 ? l.slice(0, -1) + mark : l)));
      now.forEach((c, i) => assert.deepEqual([c?.begins, c?.ends], [right[i]!.begins, right[i]!.ends], `${slug}, line ${i + 1}, with “${mark}” at the end of ${n < 0 ? "each" : `line ${n + 1}`}`));
      tried++;
    }
  }
  t.diagnostic(`${tried} texts tried`);
});

// ---- recording, with a stand-in for ElevenLabs ----
// A tone while something is said, a twentieth of a second for each letter, and half a second of silence after a sentence.
const STAND_IN = join(lab, "service.cjs"), S = "tide";
writeFileSync(STAND_IN, `
const fs = require("node:fs"), rename = fs.renameSync, log = process.env.CHARGES, wait = (ms) => new Promise((ok) => setTimeout(ok, Number(ms || 0)));
let n = 0;
fs.renameSync = (a, b) => {
  if (++n === Number(process.env.AT)) {
    if (process.env.KILL) process.kill(process.pid, "SIGKILL");
    throw new Error("made to fail");
  }
  return rename(a, b);
};
require("node:module").syncBuiltinESMExports();
process.on("exit", () => process.env.STEPS && fs.writeFileSync(process.env.STEPS, String(n)));
const speak = (text, nth) => {
  const c = [...text], starts = [], ends = [], R = 44100, silent = [];
  let t = 0.2;
  c.forEach((x, i) => { const comma = x === " " && c[i - 1] === "," ? Number(process.env.COMMA || 0) : 0, rests = x === " " && /[.!?।”…]/.test(c[i - 1] || "") && !(process.env.NO_PAUSE && c.slice(0, i).join("").endsWith(process.env.NO_PAUSE)); starts.push(t); if (rests || comma) silent.push([t, t + (rests ? 0.5 : comma)]); t += rests ? 0.5 : comma || 0.05; ends.push(t); });
  const x = new Float32Array(Math.round((t + 0.3) * R));
  if (!process.env.SILENT) for (let i = Math.round(0.2 * R); i < t * R; i++) if (!silent.some(([a, b]) => i >= a * R && i < b * R)) x[i] = 0.2 * Math.sin((2 * Math.PI * (300 + nth * 40) * i) / R);
  const mp3 = require("node:child_process").spawnSync("ffmpeg", ["-v", "error", "-f", "f32le", "-ar", "44100", "-ac", "1", "-i", "-", "-b:a", "128k", "-f", "mp3", "-"], { input: Buffer.from(x.buffer), maxBuffer: 1 << 28 }).stdout;
  // LATE: the letters of every other sentence come behind their sound, as the service's do. ALL_LATE: all of them.
  const late = (all) => all.map((s, i) => s + Number(process.env.ALL_LATE || 0) + (process.env.LATE && silent.filter(([a]) => a < starts[i]).length % 2 ? Number(process.env.LATE) : 0));
  return JSON.stringify({ audio_base64: mp3.toString("base64"), alignment: { characters: c, character_start_times_seconds: late(starts), character_end_times_seconds: late(ends) } });
};
globalThis.fetch = async (url, { body, redirect } = {}) => {
  if (!String(url).startsWith("https://api.elevenlabs.io/")) throw new Error("asked for " + url);
  if (redirect !== "error") throw new Error("the key would go along to another address");
  if (String(url).endsWith("/v1/user/subscription")) {
    const [status, answer] = JSON.parse(process.env.PLAN || '[200,{"tier":"creator","status":"active"}]');
    return { ok: status < 300, status, json: async () => answer };
  }
  fs.appendFileSync(log, JSON.stringify({ url: String(url), ...JSON.parse(body) }) + "\\n");
  const nth = fs.readFileSync(log, "utf8").trim().split("\\n").length;
  if (process.env.REFUSE && nth >= Number(process.env.REFUSE)) return { ok: false, status: 500, text: async () => "no" };
  if (process.env.FILL) {
    if (process.env.NO_ROOM) for (const f of fs.readdirSync("topics/tide/takes")) if (f.startsWith("room-")) fs.rmSync("topics/tide/takes/" + f);
    const to = fs.openSync(process.env.FILL, "a");
    for (let size = 1 << 20; size >= 512; ) try { fs.writeSync(to, require("node:crypto").randomBytes(size)); fs.fsyncSync(to); } catch { size /= 2; }
    try { fs.closeSync(to); } catch {}
  }
  if (process.env.DROP) throw new TypeError("fetch failed");
  await wait(process.env.THINKS);
  return { ok: true, headers: { get: () => "9" }, text: async () => (process.env.BROKEN ? "{}" : speak(JSON.parse(body).text, nth)) + " ".repeat(Number(process.env.BIG || 0)) };
};`);
const node = (script: string) => ["--require", STAND_IN, "--import", resolve("node_modules/tsx/dist/loader.mjs"), resolve("scripts", script)];
const TALIA = FIRST_VOICES.en, SARAH = { id: ENDED, name: "Sarah" }, KEY = "sk_not_a_real_key_0123456789", PAID: Plan = { tier: "creator", status: "active" }, FREE: Plan = { tier: "free", status: "free" };
const TIDE: Story = {
  slug: S, title: "The wave", voice: { id: TALIA.id, name: TALIA.name },
  lines: [{ caption: "In 1700 the sea rose at midnight." }, { caption: "Nobody had felt the ground shake.", say: "[softly] Nobody had felt the ground shake." }, { caption: "The wave came from another shore.", stay: true }, { caption: "Old books kept the night." }],
  questions: [], sources: [],
};
// One that may be recorded in one go: long enough, with its questions and its source.
const MORE = ["the harbour wall and the storehouses where the winter rice of the whole valley had been kept", "a temple on the hill whose bell was heard far out over the dark fields before the morning came", "the road along the coast that every traveller took on the way to the capital in those years", "the market square where the fishermen dried their nets and mended them through the long nights", "the old bridge near the mill that had stood there since the grandfathers of the people were young", "the garden of the headman and the low stone wall that he had built himself in the spring", "the first houses of the next village and the narrow path that led from there up to the pass", "the salt pans by the beach whose fires had burned every evening for as long as anybody knew"].map((w) => ({ caption: `The water moved slowly and reached ${w}.` }));
const LONG: Story = {
  ...TIDE, lines: [...TIDE.lines, ...MORE], sources: [{ claim: "The day", url: "https://example.org/a", backs: ["In 1700 the sea rose"] }],
  questions: [["When?", "In 1700"], ["Was it felt?", "Nobody had felt"], ["From where?", "another shore"], ["How far?", "a temple on the hill"], ["How do we know?", "Old books"]].map(([ask, answer]) => ({ ask, answer })),
};
const world = (story = TIDE, plan: Plan = PAID) => {
  const w = setUp({ now: new Date() }), { root, memory, ctx } = w, log = join(mkdtempSync(join(lab, "log-")), "charges"), { ELEVENLABS_API_KEY: _, ...own } = process.env, theirs = { plan, asked: 0 };
  w.put({ [`topics/${S}/scenes.tsx`]: "// a design" });
  saveStory(root, S, story);
  saveVoiceKey(root, KEY);
  memory.choose(seen(memory.choices(), PAID, dayHere()));
  const step = voiceWith(async () => (theirs.asked++, theirs.plan)), env = (more: Record<string, string>) => ({ ...own, ELEVENLABS_API_KEY: "a-stand-in", CHARGES: log, ...more });
  const go = (script: string) => (words: string[], more: Record<string, string> = {}, cwd = root) => {
    const r = spawnSync(process.execPath, [...node(script), S, ...words], { cwd, encoding: "utf8", env: env(more) });
    return { status: r.status, signal: r.signal, said: r.stdout + r.stderr };
  };
  const it = {
    ...w, theirs, step, env, line: go("line-voice.ts"), voice: go("voice.ts"),
    begin: (words: string[], more: Record<string, string> = {}) => {
      const child = spawn(process.execPath, [...node("line-voice.ts"), S, ...words], { cwd: root, env: env(more), stdio: ["ignore", "pipe", "pipe"] });
      let said = "";
      for (const s of [child.stdout, child.stderr]) s.on("data", (d) => (said += d));
      return { child, ended: new Promise<{ status: number | null; said: string }>((ok) => child.on("close", (status) => ok({ status, said }))) };
    },
    charges: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>) : []),
    print: (n: number, s = story) => lineToRecord(s.lines[n - 1], s),
    all: (s = story) => `as=${s.lines.map((l) => lineToRecord(l, s)).join(",")}`,
    takes: () => (existsSync(takesDir(root, S)) ? readdirSync(takesDir(root, S)) : []).sort(),
    json: () => JSON.parse(readFileSync(join(root, "topics", S, "voice.json"), "utf8")) as Voice & { heard: Alignment; mp3: string; recorded: string; joined?: { print: string; take: string; line?: number; recorded: string }[] },
    says: (s = story) => lineVoices(ctx, S, s),
    does: (name: string, b: object = {}): Promise<Reply> => step.actions[name](ctx, { slug: S, ...b }),
    page: async () => (await step.page(ctx, { slug: S, query: new URLSearchParams() })).body,
    approve: async (...steps: ("words" | "look" | "voice")[]) => { for (const a of steps) memory.approve(S, a, (await stateOf(memory, root, S)).prints[a], ctx.now); },
    ran: () => w.asked.filter((a) => a.run).at(-1)!.run!,
  };
  return it;
};
const ok = (r: { status: number | null; said: string }) => assert.equal(r.status, 0, r.said);
const refused = (what: Promise<unknown>, why: RegExp) => assert.rejects(what, (e: Refused) => e.name !== "AssertionError" && why.test(e.message) || assert.fail(`said: ${e.message}`));
const until = async (what: () => boolean, name: string) => {
  for (const began = Date.now(); !what(); await new Promise((r) => setTimeout(r, 30))) if (Date.now() - began > 20_000) throw new Error(`waited 20 seconds for ${name}`);
};

test("one line is asked for as a whole text is, with its own words only, and is never charged twice", async () => {
  const w = world(), p = w.print(2);
  ok(w.line([`as=${p}`]));
  const [asked, ...more] = w.charges();
  assert.deepEqual(more, []);
  assert.deepEqual(asked, { url: `https://api.elevenlabs.io/v1/text-to-speech/${TALIA.id}/with-timestamps?output_format=mp3_44100_128`, text: "[softly] Nobody had felt the ground shake.", model_id: "eleven_v4", voice_settings: { stability: 0.5, similarity_boost: 0.75 } });
  assert.deepEqual(w.takes(), [`line-${p}.json`, `line-${p}.mp3`]);
  const kept = lineKept(w.root, S, p)!, first = readFileSync(lineFile(w.root, S, p, "mp3"));
  assert.equal(soundPrint(first), soundPrint(Buffer.from(JSON.parse(kept.answer).audio_base64, "base64")), "what is to play is the answer's own sound");

  assert.match((ok(w.line([`as=${p}`])), w.line([`as=${p}`]).said), /recorded already; nothing is charged/);
  // The line is changed, recorded, and changed back.
  const other = { ...TIDE, lines: TIDE.lines.map((l, i) => (i === 1 ? { caption: "Nobody felt it." } : l)) };
  saveStory(w.root, S, other);
  assert.equal(w.says(other).lines[1].state, "none");
  ok(w.line([`as=${w.print(2, other)}`]));
  saveStory(w.root, S, TIDE);
  ok(w.line([`as=${p}`]));
  assert.equal(w.charges().length, 2);
  assert.equal(w.says().lines[1].state, "ready");
  // Another voice, another language: another recording. The caption, where the voice reads something else: the same.
  const prints = [TIDE, { ...TIDE, voice: SARAH }, { ...TIDE, language: "hi" as const }, { ...TIDE, lines: TIDE.lines.map((l) => ({ ...l, stay: undefined, caption: l.say ? "x" : l.caption })) }].map((s) => lineToRecord(s.lines[1], s));
  assert.equal(new Set(prints).size, 3);
  assert.equal(prints[3], prints[0]);
});
test("from two windows at once it is charged once", async () => {
  const w = world(), words = [`as=${w.print(1)}`], both = await Promise.all([1, 2].map(() => w.begin(words, { THINKS: "700" }).ended));
  assert.ok(w.charges().length <= 1, `${w.charges().length} charges`);
  assert.ok(both.every((r) => r.status === 0 || /still running, so nothing was recorded or charged/.test(r.said)), both.map((r) => r.said).join("\n"));
  ok(w.line(words));
  assert.equal(w.charges().length, 1);
});
test("again on purpose is charged, keeps the older take, and one yes is one take", () => {
  const w = world(), p = w.print(1), take = () => linesIn(w.root, S, TIDE)[0].piece!.take;
  ok(w.line([`as=${p}`]));
  const old = readFileSync(lineFile(w.root, S, p)), sound = readFileSync(lineFile(w.root, S, p, "mp3")), was = take(), words = [`as=${p}`, "again", `over=${was}`];
  ok(w.line(words));
  assert.equal(w.charges().length, 2);
  assert.notEqual(take(), was);
  assert.ok(readFileSync(join(takesDir(w.root, S), `line-${p}-${was}.json`)).equals(old));
  assert.ok(readFileSync(join(takesDir(w.root, S), `line-${p}-${was}.mp3`)).equals(sound));
  assert.ok(!readFileSync(lineFile(w.root, S, p, "mp3")).equals(sound));
  ok(w.line(words));
  assert.equal(w.charges().length, 2, "the same yes once more");
  assert.equal(w.line([`as=${p}`, "again"]).status, 1);
  assert.equal(w.charges().length, 2);
});
test("nothing is charged on a plan that is not paid, for other words than were agreed to, for an empty line or the wrong letters", () => {
  const real = { ...TIDE, lines: [...TIDE.lines, { caption: "[softly] …" }, { caption: "यह लहर जापान से आई थी।" }] }, w = world(real), none = (words: string[], why: RegExp, more: Record<string, string> = {}) => {
    const r = w.line(words, more);
    assert.equal(r.status, 1, r.said);
    assert.match(r.said, why);
    assert.match(plain(r.said.trim().split("\n").at(-1)!), /[Nn]othing was recorded or charged|not recorded or charged|missing/);
    assert.deepEqual(w.charges(), []);
    assert.deepEqual(w.takes(), [], "the room it took is given back");
  };
  const one = [`as=${w.print(1)}`];
  none(one, /not a paid one: Free/, { PLAN: JSON.stringify([200, FREE]) });
  none(one, /can’t tell/, { PLAN: JSON.stringify([200, { tier: "creator", status: "past_due" }]) });
  none(one, /could not say which plan you have/, { PLAN: "[500,{}]" });
  none(one, /ELEVENLABS_API_KEY is missing/, { ELEVENLABS_API_KEY: "" });
  none([`as=${w.print(1)},${"0".repeat(12)}`], /changed after you said yes/);
  none([`as=${w.print(5)}`], /line 5: This line is empty/);
  none([`as=${w.print(6)}`], /line 6: This line is in Devanagari letters, but this post is in English/);
  saveStory(w.root, S, { ...real, voice: SARAH });
  none(one, /changed after you said yes/);
  assert.equal(cantSay({ caption: "1700." }), undefined);
  assert.equal(cantSay({ caption: "x", say: "[softly] यह लहर जापान से आई थी।" }, "hi"), undefined);
  assert.match(cantSay({ caption: "The wave came." }, "mr")!, /Latin letters, but this post is in Marathi/);
});
test("a line in Hindi says its language to the service, and its sound is joined like any other", () => {
  const hindi: Story = { ...TIDE, language: "hi", voice: { id: FIRST_VOICES.hi.id, name: "Pratham" }, lines: [{ caption: "यह लहर जापान से आई थी।" }, { caption: "किसी ने भूकंप महसूस नहीं किया।", stay: true }] }, w = world(hindi);
  ok(w.line([w.all()]));
  assert.deepEqual(w.charges().map((c) => [c.text, c.language_code]), hindi.lines.map((l) => [l.caption, "hi"]));
  ok(w.line(["join", `as=${toRecord(hindi)}`]));
  assert.equal(w.json().alignment.characters.join(""), spokenText(hindi.lines));
  assert.equal(voiceStands(w.root, S, hindi).recorded, true);
});
test("words that change while lines are being recorded: what arrived is kept, and the rest is not charged", async () => {
  const w = world(), r = w.begin([w.all()], { THINKS: "1500" });
  await until(() => w.charges().length === 1, "the first charge");
  saveStory(w.root, S, { ...TIDE, lines: TIDE.lines.map((l, i) => (i ? { caption: `${l.caption} Now.` } : l)) });
  const { status, said } = await r.ended;
  assert.equal(status, 1);
  assert.match(plain(said.trim().split("\n").at(-1)!), /The lines that were left were not recorded or charged/);
  assert.equal(w.charges().length, 1);
  assert.ok(lineKept(w.root, S, w.print(1)));
});
test("a stop waits for the line that is being paid for and keeps it, and starts no other", async () => {
  const w = world(), r = w.begin([w.all()], { THINKS: "1500" });
  await until(() => w.charges().length === 2, "the second charge");
  r.child.kill("SIGTERM");
  assert.equal((await r.ended).status, 143);
  assert.equal(w.charges().length, 2);
  assert.deepEqual(w.says().lines.map((l) => l.state), ["ready", "ready", "none", "none"]);
  ok(w.line([w.all()]));
  assert.deepEqual(w.charges().map((c) => c.text), TIDE.lines.map((l) => spokenText([l])), "each line once");
});
test("a line that fails or is killed at any step is not paid for twice, and its older take is never lost", () => {
  for (const again of [false, true]) for (const KILL of ["yes", ""]) for (let at = 1, over = false; !over; at++) {
    assert.ok(at < 20, "it never got through");
    const w = world(), p = w.print(1), what = `${again ? "again" : "first"}, ${KILL ? "killed" : "failing"} at ${at}`, steps = join(lab, "steps");
    if (again) ok(w.line([`as=${p}`]));
    const was = again ? linesIn(w.root, S, TIDE)[0].piece!.take : "", base = again ? 1 : 0, words = [`as=${p}`, ...(again ? ["again", `over=${was}`] : [])];
    rmSync(steps, { force: true });
    const r = w.line(words, { AT: String(at), KILL, STEPS: steps });
    over = r.signal === null && Number(readFileSync(steps, "utf8")) < at;
    if (w.charges().length > base) assert.notEqual(lineKept(w.root, S, p)?.recorded, undefined, `${what}: what was paid for is found`);
    const next = w.line(words);
    assert.equal(next.status, 0, `${what}: ${next.said}`);
    assert.equal(w.charges().length, base + 1, what);
    if (again) assert.ok(existsSync(join(takesDir(w.root, S), `line-${p}-${was}.json`)), `${what}: the older take`);
    assert.deepEqual(w.takes().filter((f) => /^(room-\d+\.part|recording-\d+\.json)$/.test(f)), [], what);
  }
});
test("on a full disk no line is charged, and one that is charged is kept when the disk fills up meanwhile", () => {
  const dir = mkdtempSync(join(lab, "disk-")), image = join(dir, "small.dmg"), disk = join(dir, "disk"), temp = join(dir, "temp"), full = join(disk, "full"), w = world();
  execFileSync("hdiutil", ["create", "-quiet", "-size", "60m", "-fs", "APFS", "-volname", "jauntcut-lines", image]);
  execFileSync("hdiutil", ["attach", "-quiet", "-nobrowse", "-mountpoint", disk, image]);
  try {
    const root = join(disk, "project"), words = [`as=${w.print(1)}`], press = (more: Record<string, string> = {}, what = words) => w.line(what, { TMPDIR: temp, ...more }, root);
    for (const d of [temp, join(root, "topics", S)]) mkdirSync(d, { recursive: true });
    saveStory(root, S, TIDE);
    writeFileSync(full, Buffer.alloc(1 << 20, 1));
    for (let size = 1 << 20; size > (1 << 18); ) try { writeFileSync(full, Buffer.alloc(size, 7), { flag: "a" }); } catch { size /= 2; }
    const none = press();
    assert.equal(none.status, 1);
    assert.deepEqual(w.charges(), [], none.said);
    rmSync(full);
    ok(press({ FILL: full }));
    assert.equal(w.charges().length, 1);
    assert.ok(lineKept(root, S, w.print(1)), "it went into the room that was taken");
    rmSync(full);
    // As if even the room were gone: kept in the temporary folder, and found there.
    const two = [`as=${w.print(2)}`], worst = press({ FILL: full, NO_ROOM: "yes", BIG: "3000000" }, two);
    assert.equal(w.charges().length, 2, worst.said);
    assert.match(worst.said, /temporary folder/);
    rmSync(full);
    ok(press({}, two));
    assert.equal(w.charges().length, 2);
    assert.ok(existsSync(lineFile(root, S, w.print(2))), "it came home");
    assert.deepEqual(readdirSync(temp).filter((f) => f.startsWith("jauntcut-paid-")), []);
  } finally {
    execFileSync("hdiutil", ["detach", "-quiet", "-force", disk]);
  }
});

// ---- joining ----
test("all lines joined are the voice of the video: its times, its scenes and its cues, and the same file each time", async () => {
  const w = world();
  ok(w.line([w.all()]));
  await w.approve("words", "look");
  const { prints } = await stateOf(w.memory, w.root, S);
  assert.match(w.line(["join", `as=${"0".repeat(12)}`]).said, /nothing was joined/);
  ok(w.line(["join", `as=${toRecord(TIDE)}`]));
  assert.equal(w.charges().length, 4, "joining asks for nothing");
  const j = w.json(), mp3 = join(w.root, "public", S, "voice.mp3"), stands = voiceStands(w.root, S, TIDE);
  assert.equal(stands.recorded, true);
  assert.equal(j.mp3, inPlace(w.root, S));
  assert.deepEqual(j.joined!.map((l) => l.print), TIDE.lines.map((_, i) => w.print(i + 1)));
  assert.deepEqual(j.joined!.map((l) => l.take), linesIn(w.root, S, TIDE).map((l) => l.piece!.take));
  assert.deepEqual(j.lines, lineTimes(TIDE.lines, j.alignment));
  const pauses = pausesIn(mp3), parts = heardAt(readVoiceSound(mp3));
  assert.equal(parts.length, 4);
  j.lines.forEach((l, i) => (close(l.from, parts[i][0], 0.02, `line ${i + 1} begins`), close(l.to, parts[i][1], 0.02, `line ${i + 1} ends`)));
  j.lines.slice(1).forEach((l) => { const p = pauses.find(([, q]) => Math.abs(q - l.from) < 0.02)!; close(p[1] - p[0], PAUSE, 0.03, "the pause before it"); });
  assert.deepEqual(sceneLines(TIDE.lines), [[0], [1, 2], [3]]);
  close(cueTime(TIDE.lines, j.alignment, [1, 2], "another shore"), j.lines[2].from + "The wave came from ".length * 0.05, 0.03, "a cue within a line");
  const file = readFileSync(mp3), text = readFileSync(join(w.root, "topics", S, "voice.json"), "utf8");
  assert.match(w.line(["join", `as=${toRecord(TIDE)}`]).said, /joined already/);
  rmSync(mp3);
  rmSync(join(w.root, "topics", S, "voice.json"));
  ok(w.line(["join", `as=${toRecord(TIDE)}`]));
  assert.ok(readFileSync(mp3).equals(file), "the same lines, the same file");
  assert.equal(readFileSync(join(w.root, "topics", S, "voice.json"), "utf8"), text);
  ok(w.voice([]));
  assert.equal(w.charges().length, 4, "a recording of these words is there, so voice.ts records nothing either");
  assert.equal(w.json().joined!.length, 4, "and what it was joined from stays noted");
  assert.deepEqual((await stateOf(w.memory, w.root, S)).prints.words, prints.words);
});
test("a video of one line only, and lines that are missing", () => {
  const one = { ...TIDE, lines: TIDE.lines.slice(0, 1) }, w = world(one);
  const none = w.line(["join", `as=${toRecord(one)}`]);
  assert.equal(none.status, 1);
  assert.equal(plain(none.said.trim()), "The lines could not be joined. Not recorded yet: 1");
  ok(w.line([w.all()]));
  ok(w.line(["join", `as=${toRecord(one)}`]));
  assert.equal(w.json().lines.length, 1);
  assert.notEqual(lineToRecord(one.lines[0], one), toRecord(one));
});
test("a join that fails or is killed at any step leaves the old recording or the new one, never a mix", () => {
  const made = world(LONG);
  ok(made.voice([]));
  const changed = { ...LONG, lines: LONG.lines.map((l, i) => (i === 3 ? { caption: "New books keep it too." } : l)) };
  saveStory(made.root, S, changed);
  ok(made.line([`as=${lineToRecord(changed.lines[3], changed)}`]));
  const pairOf = (root: string) => [join(root, "public", S, "voice.mp3"), join(root, "topics", S, "voice.json")].map((f) => readFileSync(f).toString("base64")), old = pairOf(made.root);
  for (const KILL of ["yes", ""]) for (let at = 1, over = false; !over; at++) {
    assert.ok(at < 20, "it never got through");
    const root = mkdtempSync(join(lab, "join-")), steps = join(lab, "steps"), what = `${KILL ? "killed" : "failing"} at ${at}`;
    execFileSync("cp", ["-Rp", `${made.root}/topics`, `${made.root}/public`, root]);
    rmSync(steps, { force: true });
    const words = ["join", `as=${toRecord(changed)}`], r = made.line(words, { AT: String(at), KILL, STEPS: steps }, root), now = pairOf(root), stands = voiceStands(root, S, changed);
    over = r.signal === null && Number(readFileSync(steps, "utf8")) < at;
    if (now[1] === old[1]) assert.deepEqual(now, old, what);
    else assert.equal(stands.recorded, JSON.parse(readFileSync(join(root, "topics", S, "voice.json"), "utf8")).mp3 === inPlace(root, S), `${what}: a recording counts only with its own sound`);
    ok(made.line(words, {}, root));
    assert.equal(voiceStands(root, S, changed).recorded, true, what);
    assert.deepEqual(readdirSync(takesDir(root, S)).filter((f) => /^joining-[0-9a-f]+\.json$/.test(f)), [], what);
    assert.ok(existsSync(join(takesDir(root, S), `${soundPrint(Buffer.from(old[0], "base64"))}.mp3`)), `${what}: the old one is among the takes`);
  }
  assert.equal(made.charges().length, 2);
});
test("lines of a whole recording play from it, from their own second to their own second, also after others changed", () => {
  const w = world(LONG);
  ok(w.voice([]));
  const whole = inPlace(w.root, S)!, says = w.says(), heard = heardAt(readVoiceSound(join(w.root, "public", S, "voice.mp3")));
  assert.equal(heard.length, LONG.lines.length);
  assert.equal(w.charges().length, 1);
  says.lines.forEach((l, i) => {
    assert.deepEqual([l.state, l.src, l.days], ["ready", `/voice/${S}/take-${whole}.mp3`, [dayHere()]]);
    assert.ok(l.from! <= heard[i][0] && l.to! >= heard[i][1] && l.from! >= (heard[i - 1]?.[1] ?? 0) && l.to! <= (heard[i + 1]?.[0] ?? 99), `line ${i + 1} plays itself and nothing of another: ${l.from} to ${l.to}`);
  });
  // One line changed, one came in between, and the order of two is another one.
  const s: Story = { ...LONG, lines: [TIDE.lines[0], { caption: "It was a cold night." }, TIDE.lines[3], TIDE.lines[1], { caption: "The wave came from a far shore." }] };
  saveStory(w.root, S, s);
  assert.deepEqual(w.says(s).lines.map((l) => l.state), ["ready", "none", "ready", "ready", "none"]);
  assert.deepEqual(w.says(s).lines[2].from, says.lines[3].from);
  // Only by the same voice, and only where the sound is known to be the one of these times.
  assert.ok(w.says({ ...s, voice: SARAH }).lines.every((l) => l.state === "none"));
  const file = join(takesDir(w.root, S), `${whole}.mp3`), good = readFileSync(file);
  writeFileSync(file, Buffer.concat([good, Buffer.from("x")]));
  assert.equal(w.says(s).lines[0].state, "none");
  writeFileSync(file, good);
  // A line of its own that is newer goes before it, and the whole one before one that is older.
  ok(w.line([`as=${lineToRecord(s.lines[1], s)},${lineToRecord(s.lines[4], s)}`]));
  assert.equal(w.charges().length, 3);
  ok(w.line(["join", `as=${toRecord(s)}`]));
  assert.deepEqual(w.json().joined!.map((l) => [l.take === whole, l.line]), [[true, 0], [false, undefined], [true, 3], [true, 1], [false, undefined]]);
  const parts = heardAt(readVoiceSound(join(w.root, "public", S, "voice.mp3")));
  assert.equal(parts.length, 5);
  const first = linesIn(w.root, S, s)[0].piece!.take;
  ok(w.line([`as=${lineToRecord(s.lines[0], s)}`, "again", `over=${first}`]));
  assert.equal(w.says(s).lines[0].src, `/voice/${S}/line-${lineToRecord(s.lines[0], s)}.mp3?made=${linesIn(w.root, S, s)[0].piece!.take}`);
});
const EDITED: Story = { ...LONG, lines: LONG.lines.map((l, i) => (i === 5 ? { caption: "The water moved on and reached the temple." } : l)) };
const softly = (w: ReturnType<typeof world>) => w.charges().filter((c) => c.text === spokenText([LONG.lines[1]])).length;
test("a line of its own that can be joined is not paid for again when a newer whole recording has no pause beside it", async () => {
  const w = world(LONG);
  ok(w.line([`as=${w.print(2)}`]));
  ok(w.voice([], { NO_PAUSE: "ground shake." }));
  await w.approve("words", "look");
  assert.doesNotMatch(await w.page(), /Join the lines again/, "nothing is newer than the recording that is there");
  assert.deepEqual(w.says().lines.map((l) => l.playOnly), LONG.lines.map(() => undefined), "it is in place, and the video uses all of it");
  saveStory(w.root, S, EDITED);
  const stands = linesIn(w.root, S, EDITED), says = w.says(EDITED).lines;
  assert.deepEqual([stands[1].piece!.clean, stands[1].piece!.whole], [true, undefined], "its own one");
  assert.equal(says[1].src, `/voice/${S}/line-${w.print(2)}.mp3?made=${stands[1].piece!.take}`);
  assert.deepEqual(says.map((l) => [l.state, !!l.playOnly]), EDITED.lines.map((_, i) => [i === 5 ? "none" : "ready", i === 2])); // line 3 begins where no pause is heard, and has none of its own
  await w.approve("words", "look");
  const html = await w.page();
  assert.match(html, /10 of 12 lines are recorded/);
  assert.equal(says.filter((l) => l.state === "ready" && !l.playOnly).length, 10, "the page of the text counts the same");
  ok(w.line([`as=${EDITED.lines.map((l) => lineToRecord(l, EDITED)).join(",")}`]));
  assert.deepEqual(w.charges().slice(2).map((c) => c.text), [EDITED.lines[2], EDITED.lines[5]].map((l) => spokenText([l])));
  assert.equal(softly(w), 1);
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  assert.equal(voiceStands(w.root, S, EDITED).recorded, true);
});
test("a line that is clean in an older whole recording is taken from there, not paid for again", () => {
  const w = world(LONG);
  ok(w.voice([]));
  const older = inPlace(w.root, S)!;
  ok(w.voice(["again"], { NO_PAUSE: "ground shake." }));
  const newer = inPlace(w.root, S)!;
  assert.notEqual(newer, older);
  saveStory(w.root, S, EDITED);
  assert.deepEqual(linesIn(w.root, S, EDITED).map((l) => l.piece && [l.piece.take === older ? "older" : "newer", l.piece.clean]), EDITED.lines.map((_, i) => (i === 5 ? undefined : [i === 1 || i === 2 ? "older" : "newer", true])));
  // "Record again" is held against the newest recording of the line there is, whichever is played.
  assert.deepEqual(w.says(EDITED).lines.slice(0, 2).map((l) => l.take), [newer, newer]);
  ok(w.line([`as=${EDITED.lines.map((l) => lineToRecord(l, EDITED)).join(",")}`]));
  assert.equal(w.charges().length, 3, "only the line that changed");
});
test("lines that end in a quote or in … stay recorded when another line changes", () => {
  const ends = (s: Story): Story => ({ ...s, lines: s.lines.map((l, i) => (i === 2 ? { ...l, caption: "“It came from another shore.”" } : i === 3 ? { caption: "Old books kept the night…" } : l)) }), was = ends(LONG), now = ends(EDITED), w = world(was);
  ok(w.voice([], { LATE: "0.35" }));
  saveStory(w.root, S, now);
  assert.deepEqual(linesIn(w.root, S, now).map((l) => !!l.piece?.clean), now.lines.map((_, i) => i !== 5));
});
test("lines that start with a short word and a comma stay recorded when another line changes", async () => {
  // Without the tag, for which the stand-in takes time and the service does not.
  const starts = ["Now", "So", "But", "Yes"], was: Story = { ...LONG, lines: LONG.lines.map((l, i) => (i === 1 ? { caption: l.caption } : i > 5 && i < 10 ? { caption: `${starts[i - 6]}, ${l.caption[0].toLowerCase()}${l.caption.slice(1)}` } : l)) }, now = { ...was, lines: was.lines.map((l, i) => (i === 10 ? { caption: "The water went back at last." } : l)) };
  for (const ALL_LATE of ["0.2", "0.39", "0.55"]) {
    const w = world(was);
    ok(w.voice([], { COMMA: "0.3", ALL_LATE }));
    const heard = linesIn(w.root, S, was).map((l) => l.piece!.whole!);
    saveStory(w.root, S, now);
    assert.deepEqual(w.says(now).lines.map((l) => [l.state, !!l.playOnly]), now.lines.map((_, i) => [i === 10 ? "none" : "ready", false]), `${ALL_LATE} s late`);
    assert.deepEqual(linesIn(w.root, S, now).map((l) => l.piece?.whole), heard.map((h, i) => (i === 10 ? undefined : h)));
    await w.approve("words", "look");
    assert.match(await w.page(), /11 of 12 lines are recorded/);
  }
});
test("while a recording of the whole text is in place each line plays and joins from it, unless a newer one is there", async () => {
  const w = world(LONG), own = (n: number) => `line-${w.print(n)}`;
  ok(w.line([`as=${w.print(2)},${w.print(3)}`]));
  ok(w.voice([], { NO_PAUSE: "ground shake." }));
  await w.approve("words", "look");
  const whole = inPlace(w.root, S)!, line = (n: number) => w.says().lines[n - 1], again = (n: number) => ok(w.line([`as=${w.print(n)}`, "again", `over=${line(n).take}`]));
  assert.ok(w.says().lines.every((l) => l.src === `/voice/${S}/take-${whole}.mp3` && !l.playOnly), "what is in the video is what is played");
  again(1);
  assert.ok(line(1).src!.includes(own(1)));
  const html = await w.page();
  assert.match(html, /You recorded line 1 on its own\./);
  assert.match(html, /Join the lines again/);
  const kept = w.json();
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  const joined = w.json().joined!;
  assert.deepEqual(joined.map((j) => [j.take === whole, j.line]), LONG.lines.map((_, i) => (i ? [true, i] : [false, undefined])), "one line changed, not three");
  const long = (v: Voice, i: number) => v.lines[i].to - v.lines[i].from;
  LONG.lines.forEach((_, i) => i > 2 && close(long(w.json(), i), long(kept, i), 0.03, `line ${i + 1} is as long as before`));
  assert.equal(heardAt(readVoiceSound(join(w.root, "public", S, "voice.mp3"))).length, 11, "lines 2 and 3 are still one stretch of sound");
  assert.doesNotMatch(await w.page(), /You recorded line/);
  // The same after that, with the joined one in place.
  assert.ok(w.says().lines.slice(1).every((l) => l.src === `/voice/${S}/take-${whole}.mp3`));
  again(4);
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  assert.deepEqual(w.json().joined!.map((j) => j.take === whole), LONG.lines.map((_, i) => i !== 0 && i !== 3));
  assert.equal(w.json().joined![0].take, joined[0].take);
  // Line 3 anew: no pause is known after line 2 there, but line 2 has an older one of its own. It is used, not paid for, and that is said.
  assert.equal(line(3).needs, undefined);
  again(3);
  const said = await w.page();
  assert.match(said, /You recorded line 3 on its own\./);
  assert.match(said, /Line 2 goes back to an older recording/);
  assert.equal(line(2).src, `/voice/${S}/take-${whole}.mp3`, "until then the video has the other one");
  const charges = w.charges().length;
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  assert.equal(w.charges().length, charges);
  assert.equal(w.json().joined![1].take, linesIn(w.root, S, LONG)[1].joins!.take);
  assert.equal(heardAt(readVoiceSound(join(w.root, "public", S, "voice.mp3"))).length, 12);
});
test("a line recorded again is always named in the Voice step, with what else the video needs, and the page can say so before", async () => {
  const w = world(LONG), cost = (...n: number[]) => n.reduce((t, i) => t + spokenText([LONG.lines[i - 1]]).length, 0), needs = () => w.says().lines.map((l) => l.needs);
  ok(w.voice([], { NO_PAUSE: "ground shake." }));
  await w.approve("words", "look");
  assert.deepEqual(needs(), LONG.lines.map((_, i) => (i === 1 ? { lines: [3], cost: cost(3) } : i === 2 ? { lines: [2], cost: cost(2) } : undefined)));
  assert.doesNotMatch(await w.page(), /You recorded line/);
  // One away from there needs nothing else.
  ok(w.line([`as=${w.print(9)}`, "again", `over=${w.says().lines[8].take}`]));
  assert.match(await w.page(), /You recorded line 9 on its own\.[^]*Join the lines again/);
  // Line 3 does.
  ok(w.line([`as=${w.print(3)}`, "again", `over=${w.says().lines[2].take}`]));
  const html = await w.page(), { prints } = await stateOf(w.memory, w.root, S), yes = { words: prints.words, narrator: TALIA.id };
  assert.match(html, /You recorded lines 3 and 9 on their own\./);
  assert.match(html, new RegExp(`<summary>Record 1 more line, about ${cost(2)} credits</summary>`));
  assert.match(html, /line 2 [^<]*needs a recording of its own too/);
  await refused(w.does("join", yes), /Not all lines are recorded/);
  await w.does("lines", yes);
  assert.deepEqual(w.ran(), [["line-voice", S, `as=${w.print(2)}`], ["line-voice", S, "join", `as=${toRecord(LONG)}`], ["frames", S]]);
  for (const [, , ...words] of w.ran().slice(0, 2)) ok(w.line(words));
  w.memory.changeJob(w.memory.jobs()[0].id, { state: "done" });
  assert.equal(w.charges().length, 4);
  assert.deepEqual(w.json().joined!.map((j) => j.line), LONG.lines.map((_, i) => ([1, 2, 8].includes(i) ? undefined : i)));
  assert.doesNotMatch(await w.page(), /You recorded line/);
  await w.approve("words", "look");
  await refused(w.does("lines", yes), /already recorded/);
});
test("“Record in one go” makes a new recording, as the yes says, also where an older one of these words is kept", async () => {
  const w = world(LONG), rest = async () => ({ words: (await stateOf(w.memory, w.root, S)).prints.words, narrator: TALIA.id });
  ok(w.voice([]));
  const first = inPlace(w.root, S);
  saveStory(w.root, S, EDITED);
  ok(w.line([`as=${lineToRecord(EDITED.lines[5], EDITED)}`]));
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  saveStory(w.root, S, LONG);
  await w.approve("words", "look");
  assert.match(await w.page(), /All 12 lines are recorded\.[^]*Record the whole text in one go with the voice Talia\? This uses about 1,170 ElevenLabs credits/);
  await w.does("record", await rest());
  const [command] = w.ran(), charged = w.charges().length;
  ok(w.voice(command.slice(2)));
  assert.equal(w.charges().length, charged + 1, "it is recorded");
  assert.ok(![first, undefined].includes(inPlace(w.root, S)), "and it is the new one that is in place");
  assert.ok(w.takes().includes(`${first}.mp3`), "the older one stays");
  ok(w.voice(command.slice(2)));
  assert.equal(w.charges().length, charged + 1, "one yes is one recording, also when the same command is started once more");
  // With no sound in place at all the same holds.
  w.memory.changeJob(w.memory.jobs()[0].id, { state: "done" });
  rmSync(join(w.root, "public", S, "voice.mp3"));
  await w.approve("words", "look");
  await w.does("record", await rest());
  const [other] = w.ran();
  ok(w.voice(other.slice(2)));
  ok(w.voice(other.slice(2)));
  assert.equal(w.charges().length, charged + 2);
});
test("lines out of a newer whole recording are not said to be recorded on their own", async () => {
  const w = world(LONG), other: Story = { ...LONG, lines: LONG.lines.map((l, i) => (i === 8 ? { caption: l.caption.replace("old bridge", "new bridge") } : l)) }, text = async () => (await w.page()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  ok(w.voice([]));
  saveStory(w.root, S, other);
  ok(w.voice([]));
  saveStory(w.root, S, LONG);
  ok(w.voice([]));
  await w.approve("words", "look");
  assert.equal(w.charges().length, 2);
  assert.match(await text(), /There is a newer recording of 11 lines\. The video still has the older one\./);
  assert.doesNotMatch(await text(), /on (their|its) own\. The video/);
  ok(w.line([`as=${w.print(9)}`, "again", `over=${w.says().lines[8].take}`]));
  assert.match(await text(), /You recorded line 9 on its own, and there is a newer recording of 11 other lines\. The video still has the older ones\./);
});
test("beside a recording from before there were hashes a new line is named too, with all the others it needs", async () => {
  const w = world(LONG), json = join(w.root, "topics", S, "voice.json");
  ok(w.voice([]));
  const { mp3: _, ...old } = w.json();
  writeFileSync(json, JSON.stringify(old));
  for (const f of w.takes()) rmSync(join(takesDir(w.root, S), f));
  await w.approve("words", "look");
  const others = LONG.lines.filter((_, i) => i !== 8), cost = others.reduce((t, l) => t + spokenText([l]).length, 0);
  assert.deepEqual([w.says().lines[8].state, w.says().lines[8].needs], ["none", { lines: LONG.lines.map((_, i) => i + 1).filter((n) => n !== 9), cost }]);
  ok(w.line([`as=${w.print(9)}`]));
  const html = await w.page();
  assert.match(html, /You recorded line 9 on its own\./);
  assert.match(html, new RegExp(`<summary>Record 11 more lines, about ${cost.toLocaleString("en-US")} credits</summary>`));
});
test("npm run voice puts a kept whole recording of these words back, and charges nothing", () => {
  const w = world(LONG), mp3 = join(w.root, "public", S, "voice.mp3");
  ok(w.voice([]));
  const first = inPlace(w.root, S)!, times = w.json(), sound = readFileSync(mp3), on = statSync(mp3).mtimeMs;
  saveStory(w.root, S, EDITED);
  ok(w.line([`as=${lineToRecord(EDITED.lines[5], EDITED)}`]));
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  const joined = inPlace(w.root, S)!;
  saveStory(w.root, S, LONG);
  // Stopped in between, it is put right by the next one.
  const cut = join(lab, "back");
  for (let at = 1, over = false; !over; at++) {
    assert.ok(at < 20, "it never got through");
    const root = mkdtempSync(join(lab, "back-"));
    execFileSync("cp", ["-Rp", `${w.root}/topics`, `${w.root}/public`, root]);
    rmSync(cut, { force: true });
    const r = w.voice([], { AT: String(at), KILL: "yes", STEPS: cut }, root);
    over = r.signal === null;
    ok(w.voice([], {}, root));
    assert.deepEqual([inPlace(root, S), voiceStands(root, S, LONG).recorded], [first, true], `killed at ${at}`);
  }
  const back = w.voice([]);
  ok(back);
  assert.match(back.said, /nothing is charged/);
  assert.equal(w.charges().length, 2);
  assert.ok(readFileSync(mp3).equals(sound));
  assert.deepEqual([w.json(), statSync(mp3).mtimeMs, voiceStands(w.root, S, LONG).recorded], [times, on, true]);
  assert.ok(w.takes().includes(`${joined}.mp3`), "the one that was in place is kept");
  // On purpose it is charged, by another voice too, and a file that was changed is not used.
  ok(w.voice(["again"]));
  assert.equal(w.charges().length, 3);
  const newest = inPlace(w.root, S)!;
  assert.notEqual(newest, first);
  saveStory(w.root, S, EDITED);
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  saveStory(w.root, S, LONG);
  ok(w.voice([]));
  assert.equal(inPlace(w.root, S), newest, "the newest of them");
  saveStory(w.root, S, { ...LONG, voice: SARAH });
  ok(w.voice([]));
  assert.equal(w.charges().length, 4);
  saveStory(w.root, S, LONG);
  for (const f of [first, newest]) writeFileSync(join(takesDir(w.root, S), `${f}.mp3`), "x");
  ok(w.voice([]));
  assert.equal(w.charges().length, 5);
});
test("npm run voice puts a kept recording of these words back that was joined from lines, and charges nothing", () => {
  const w = world(LONG), mp3 = join(w.root, "public", S, "voice.mp3");
  ok(w.line([w.all()]));
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  const first = inPlace(w.root, S)!, file = join(w.root, "topics", S, "voice.json"), times = readFileSync(file, "utf8"), sound = readFileSync(mp3), changed = statSync(file).mtimeMs;
  ok(w.voice([]));
  assert.deepEqual([readFileSync(file, "utf8"), statSync(file).mtimeMs], [times, changed], "unchanged words leave its times as they are");
  saveStory(w.root, S, EDITED);
  ok(w.line([w.all(EDITED)]));
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  saveStory(w.root, S, LONG);
  const charged = w.charges().length, back = w.voice([]);
  ok(back);
  assert.match(back.said, /is kept from before; it is used again, and nothing is charged/);
  assert.equal(w.charges().length, charged);
  assert.deepEqual([inPlace(w.root, S), readFileSync(mp3).equals(sound), readFileSync(file, "utf8"), voiceStands(w.root, S, LONG).recorded], [first, true, times, true]);
  // The newest of all that are kept: one that was joined counts from the newest line in it.
  ok(w.line([`as=${w.print(2)}`, "again", `over=${w.says().lines[1].take}`]));
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  const newer = inPlace(w.root, S);
  assert.notEqual(newer, first);
  saveStory(w.root, S, EDITED);
  ok(w.voice([]));
  saveStory(w.root, S, LONG);
  ok(w.voice([]));
  assert.deepEqual([inPlace(w.root, S), w.charges().length], [newer, charged + 1]);
});
test("npm run voice joins the lines where each has a recording, and charges nothing", () => {
  const w = world(LONG);
  ok(w.line([w.all()]));
  const n = w.charges().length, r = w.voice([]);
  ok(r);
  assert.match(r.said, /every line is recorded already; they are joined, and nothing is charged/);
  assert.equal(w.charges().length, n);
  assert.deepEqual([w.json().joined!.length, voiceStands(w.root, S, LONG).recorded], [LONG.lines.length, true]);
  assert.match(w.voice([]).said, /words unchanged/);
  // One line changed: a recording of all of it is what this command is for.
  saveStory(w.root, S, { ...LONG, lines: LONG.lines.map((l, i) => (i === 8 ? { caption: l.caption.replace("old bridge", "new bridge") } : l)) });
  ok(w.voice([]));
  assert.equal(w.charges().length, n + 1);
  // On purpose a new one is made.
  ok(w.voice(["again"]));
  assert.equal(w.charges().length, n + 2);
  // Stopped at any step of that, the next try ends it, and nothing is charged.
  const v = world(LONG);
  ok(v.line([v.all()]));
  for (const at of ["1", "2", "3"]) {
    assert.notEqual(v.voice([], { AT: at, KILL: "yes" }).status, 0, `stopped at ${at}`);
    ok(v.voice([]));
    assert.equal(v.charges().length, n, `killed at ${at}`);
    assert.equal(voiceStands(v.root, S, LONG).recorded, true);
    rmSync(join(v.root, "topics", S, "voice.json"));
  }
});
test("npm run voice joins no text that the script check turns down", () => {
  const bad: Story = { ...LONG, lines: LONG.lines.map((l, i) => (i === 8 ? { caption: "In 2099 it was the biggest one ever." } : l)) }, w = world(bad);
  ok(w.line([w.all()]));
  const n = w.charges().length, r = w.voice([]);
  assert.equal(r.status, 1, r.said);
  assert.match(r.said, /the script is not ready, so nothing was recorded or charged/);
  assert.deepEqual([w.charges().length, existsSync(join(w.root, "topics", S, "voice.json"))], [n, false]);
});
test("a kept sound that was damaged is written whole again when its lines are joined", () => {
  const w = world(LONG), mp3 = join(w.root, "public", S, "voice.mp3");
  ok(w.line([w.all()]));
  ok(w.line(["join", `as=${toRecord(LONG)}`]));
  const good = inPlace(w.root, S)!, kept = join(takesDir(w.root, S), `${good}.mp3`);
  saveStory(w.root, S, EDITED);
  ok(w.line([w.all(EDITED)]));
  ok(w.line(["join", `as=${toRecord(EDITED)}`]));
  saveStory(w.root, S, LONG);
  writeFileSync(kept, readFileSync(kept).subarray(0, 9000));
  const n = w.charges().length;
  ok(w.voice([]));
  assert.equal(w.charges().length, n);
  assert.equal(w.json().mp3, soundPrint(readFileSync(mp3)), "the times are of the sound that is there");
  assert.deepEqual([soundPrint(readFileSync(mp3)), soundPrint(readFileSync(kept))], [good, good]);
});
test("an answer in which nothing is heard is no recording: the take before it is used, or the line is left to record", async () => {
  const w = world(), of = (n: number) => w.says().lines[n - 1], { take: _, ...none } = of(1);
  assert.equal(none.state, "none");
  const silent = w.line([`as=${w.print(1)}`], { SILENT: "yes" });
  assert.equal(silent.status, 1);
  assert.match(plain(silent.said.trim().split("\n").at(-1)!), /^The recording of this line was paid for and is kept, but can’t be used: nothing is heard in it$/);
  assert.deepEqual([of(1).state, of(1).src], ["failed", undefined]);
  assert.match(of(1).why!, /paid for and can’t be used: nothing is heard in it/);
  ok(w.line([w.all()]));
  const good = of(1);
  assert.equal(w.line([`as=${w.print(1)}`, "again", `over=${good.take}`], { SILENT: "yes" }).status, 1);
  const now = of(1);
  assert.deepEqual([now.state, now.src], ["ready", `/voice/${S}/line-${w.print(1)}-${good.take}.mp3?made=${good.take}`]);
  assert.match(now.why!, /nothing is heard in it\. This is an older recording/);
  const charges = w.charges().length;
  ok(w.line([`as=${w.print(1)}`]));
  ok(w.line(["join", `as=${toRecord(TIDE)}`]));
  assert.equal(w.charges().length, charges);
  assert.equal(w.json().joined![0].take, good.take);
});
test("what recording the missing lines costs counts lines with the same words once", async () => {
  const twice: Story = { ...LONG, lines: [...LONG.lines, LONG.lines[4]] }, w = world(twice), rest = twice.lines.slice(1, 12), cost = rest.reduce((t, l) => t + spokenText([l]).length, 0);
  await w.approve("words", "look");
  ok(w.line([`as=${w.print(1)}`]));
  assert.match(await w.page(), new RegExp(`Record 12 lines with the voice Talia\\? This uses about ${cost.toLocaleString("en-US")} ElevenLabs credits\\.`));
});
test("a whole recording that was paid for and is not in place yet gives its lines, also once one of them changed", async () => {
  for (const AT of ["2", "3", "4", "5"]) {
    const w = world(LONG);
    assert.equal(w.voice([], { AT, KILL: "yes" }).signal, "SIGKILL");
    assert.equal(w.charges().length, 1);
    saveStory(w.root, S, EDITED);
    const files = w.takes(), says = w.says(EDITED);
    assert.ok(files.some((f) => /^(paid-|room-)/.test(f)), `${AT}: ${files}`);
    assert.deepEqual(says.lines.map((l) => l.state), EDITED.lines.map((_, i) => (i === 5 ? "none" : "ready")), `killed at ${AT}: ${files}`);
    const [, , file] = says.lines[0].src!.split(/^\/voice\/([^/]+)\//), sound = lineSound(w.root, S, file)!;
    assert.equal(soundPrint("data" in sound ? sound.data : readFileSync(sound.file)), /^take-([0-9a-f]{12})/.exec(file)![1], "it can be played");
    assert.deepEqual(w.takes(), files, "looking changes nothing");
    await w.approve("words", "look");
    assert.match(await w.page(), /11 of 12 lines are recorded/);
    assert.ok(w.says({ ...EDITED, voice: SARAH }).lines.every((l) => l.state === "none"), "only of the voice it was asked for");
    ok(w.line([`as=${lineToRecord(EDITED.lines[5], EDITED)}`]));
    ok(w.line(["join", `as=${toRecord(EDITED)}`]));
    assert.equal(w.charges().length, 2);
    assert.equal(w.json().joined!.filter((j) => j.line !== undefined).length, 11);
  }
});
test("when recording again brings what can't be read, the take before it is used, and the reason is said", async () => {
  const w = world(), one = { n: 1, print: w.print(1) }, of = () => w.says().lines[0];
  ok(w.line([w.all()]));
  const good = of(), words = [`as=${one.print}`, "again", `over=${good.take}`];
  assert.equal(w.line(words, { BROKEN: "yes" }).status, 1);
  const now = of(), name = now.src!.split("/").at(-1)!.split("?")[0], sound = lineSound(w.root, S, name)!;
  assert.deepEqual([now.state, now.seconds, now.src], ["ready", good.seconds, `/voice/${S}/line-${one.print}-${good.take}.mp3?made=${good.take}`]);
  assert.match(now.why!, /paid for and can’t be used: the file from ElevenLabs can’t be read\. This is an older recording/);
  assert.equal(soundPrint("data" in sound ? sound.data : readFileSync(sound.file)), soundPrint(readFileSync(join(takesDir(w.root, S), `line-${one.print}-${good.take}.mp3`))));
  assert.notEqual(now.take, good.take, "the newest one is another one all the same");
  ok(w.line(words));
  ok(w.line([`as=${one.print}`]));
  assert.equal(w.charges().length, 5, "neither the same yes once more nor asking for the line is charged");
  await refused(w.does("line", one), /already recorded, so nothing was charged/);
  ok(w.line(["join", `as=${toRecord(TIDE)}`]));
  assert.equal(w.json().joined![0].take, good.take);
  // And once more on purpose: it is the newest one again.
  ok(w.line([`as=${one.print}`, "again", `over=${now.take}`]));
  assert.deepEqual([of().why, w.charges().length], [undefined, 6]);
  assert.notEqual(of().take, now.take);
});
test("“Record again” from a page that shows another take than the newest one is not charged", async () => {
  const w = world(), one = { n: 1, print: w.print(1), again: true };
  ok(w.line([`as=${one.print}`]));
  const { take } = w.says().lines[0];
  assert.equal(take, linesIn(w.root, S, TIDE)[0].piece!.take);
  ok(w.line([`as=${one.print}`, "again", `over=${take}`]));
  await refused(w.does("line", { ...one, take }), /recording changed after you opened this page.*Nothing was recorded or charged/);
  assert.equal(w.asked.length + w.theirs.asked, 0);
  await w.does("line", { ...one, take: w.says().lines[0].take });
  assert.deepEqual(w.ran(), [["line-voice", S, `as=${one.print}`, "again", `over=${w.says().lines[0].take}`]]);
  w.memory.changeJob(w.memory.jobs()[0].id, { state: "done" });
  assert.ok((await w.does("line", one)).job, "without it, as before");
});
test("a connection that breaks after a recording was asked for says that it may have been charged", () => {
  const w = world(LONG);
  for (const r of [w.line([`as=${w.print(1)}`], { DROP: "yes" }), w.voice([], { DROP: "yes" })]) {
    assert.equal(r.status, 1);
    assert.equal(plain(r.said.trim().split("\n").at(-1)!), "The connection to ElevenLabs broke. Nothing was saved, but you may have been charged");
  }
  assert.equal(w.charges().length, 2);
  assert.deepEqual(w.takes(), []);
});
test("each day of the lines has to be a paid one, wherever that is asked", async () => {
  const w = world(), other = "2026-12-14";
  ok(w.line([w.all()]));
  const file = lineFile(w.root, S, w.print(3)), p = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...p, recorded: new Date(`${other}T12:00:00`).toISOString() }));
  ok(w.line(["join", `as=${toRecord(TIDE)}`]));
  const stands = () => voiceStands(w.root, S, TIDE), whys = () => unfit(w.memory, new Date(), { ...stands(), missing: [] }).map((y) => y.says);
  assert.deepEqual([stands().recordedOn, stands().days, daysOf(w.root, S)], [other, [other, dayHere()], [other, dayHere()]]);
  assert.equal(whys().length, 1);
  assert.match(whys()[0], /14 December 2026/);
  await w.approve("words", "look");
  const html = await w.page();
  assert.match(html, /Joined from 4 lines/);
  const [, tag] = /<button ([^>]*data-do="voice\/had"[^>]*)>/.exec(html)!;
  assert.match(tag, /2026-12-14/);
  // The other way round: the first day was paid, and a later one was not.
  w.memory.choose({ voicePlan: undefined, paidVoiceSince: undefined, voicePaid: [] });
  w.memory.choose(hadPaid(w.memory.choices(), other));
  assert.equal(whys().length, 1);
  assert.doesNotMatch(whys()[0], /14 December/);
  await refused(w.does("had", { take: stands().take, day: "2026-12-20" }), /changed after you opened/);
  await w.does("had", { take: stands().take, day: dayHere() });
  assert.deepEqual(whys(), []);
  // The folder with the finished post: by the date in post.ts too.
  w.put({ [`topics/${S}/post.ts`]: `export const post = { caption: "x", paidVoiceSince: "2026-12-20" };`, [`out/instagram/${S}.mp4`]: "film" });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:s=90x160:d=1", join(w.root, `out/instagram/${S}.mp4`)]);
  assert.match((await gather(S, w.root, new Date())).problems.join("\n"), /recorded on 2026-12-14, before the paid plan started on 2026-12-20/);
});

// ---- the page and its buttons ----
test("what the page is told of each line, from nothing to ready, and why one failed", async () => {
  const w = world(), of = (v: LineVoices, n: number) => v.lines[n - 1];
  assert.deepEqual([w.says().voice, w.says().key, w.says().plan, w.says().voiceQuestion], [{ id: TALIA.id, name: "Talia" }, true, [], undefined]);
  assert.deepEqual(of(w.says(), 2), { n: 2, print: w.print(2), state: "none", cost: "[softly] Nobody had felt the ground shake.".length, days: [] });
  const { job } = await w.does("line", { n: 1, print: w.print(1) });
  assert.deepEqual(w.ran(), [["line-voice", S, `as=${w.print(1)}`]]);
  assert.deepEqual([of(w.says(), 1).state, of(w.says(), 1).job], ["recording", job]);
  assert.deepEqual(await w.does("line", { n: 1, print: w.print(1) }), { job }, "a second press is the same recording");
  assert.equal(w.asked.length, 1);
  assert.equal(w.theirs.asked, 1);
  assert.deepEqual(w.memory.jobs({ slug: S }), [], "all else of the post goes on beside it");
  w.memory.changeJob(job!, { state: "failed", why: "voice service said 500: no", ended: new Date().toISOString() });
  assert.deepEqual([of(w.says(), 1).state, of(w.says(), 1).why], ["failed", "ElevenLabs refused the request (500)"]);
  ok(w.line([`as=${w.print(1)}`]));
  const ready = of(w.says(), 1);
  assert.deepEqual([ready.state, ready.why, ready.from, ready.days, ready.src], ["ready", undefined, undefined, [dayHere()], `/voice/${S}/line-${w.print(1)}.mp3?made=${linesIn(w.root, S, TIDE)[0].piece!.take}`]);
  await refused(w.does("line", { n: 1, print: w.print(1) }), /already recorded, so nothing was charged/);
  await w.does("line", { n: 1, print: w.print(1), again: true });
  assert.deepEqual(w.ran(), [["line-voice", S, `as=${w.print(1)}`, "again", `over=${linesIn(w.root, S, TIDE)[0].piece!.take}`]]);
  assert.equal(of(w.says(), 1).src, ready.src, "the older one can be played meanwhile");
  // One that came and can't be used: said, and it can be recorded anew.
  assert.equal(w.line([`as=${w.print(2)}`], { BROKEN: "yes" }).status, 1);
  assert.deepEqual([of(w.says(), 2).state, /paid for and can’t be used/.test(of(w.says(), 2).why!)], ["failed", true]);
  ok(w.line([`as=${w.print(2)}`]));
  assert.equal(of(w.says(), 2).state, "ready");
});
test("a line is refused before anything is started, in words", async () => {
  const w = world({ ...TIDE, lines: [...TIDE.lines, { caption: "[softly]" }] }), one = { n: 1, print: w.print(1) }, was = w.asked.length;
  await refused(w.does("line", { ...one, print: w.print(2) }), /changed after you opened this page\. Nothing was recorded or charged/);
  await refused(w.does("line", { n: 9, print: w.print(1) }), /changed after you opened/);
  await refused(w.does("line", { n: 5, print: w.print(5) }), /empty/);
  w.theirs.plan = FREE;
  await refused(w.does("line", one), /not a paid one: Free.*Nothing was recorded or charged/);
  assert.equal(w.says().plan.length, 1);
  w.theirs.plan = PAID;
  const whole = w.memory.addJob({ kind: "run", what: "Recording the voice", slug: S, input: { steps: [["voice", S], ["frames", S]] } }, new Date());
  await refused(w.does("line", one), /This post is being recorded/);
  w.memory.changeJob(whole, { state: "going", result: { did: 1 } });
  assert.ok((await w.does("line", one)).job, "its pictures are being checked: a line can be recorded beside that");
  assert.equal(w.asked.length, was + 1);
  // And the other way: a whole recording waits for the line, all else does not.
  w.memory.changeJob(whole, { state: "done" });
  await w.approve("words", "look");
  const { prints } = await stateOf(w.memory, w.root, S);
  await refused(w.does("record", { words: prints.words, narrator: TALIA.id }), /A line is being recorded/);
});
test("a post that still uses another voice than the one in Settings is asked about, once", async () => {
  const w = world({ ...TIDE, voice: SARAH }), old = { ...TIDE, voice: SARAH }, one = { n: 1, print: w.print(1) };
  assert.deepEqual(await w.does("line", one), { ask: [{ sort: "voice", was: "Sarah", about: "Talia" }] });
  assert.equal(w.asked.length + w.theirs.asked, 0);
  assert.deepEqual(w.says().voiceQuestion, { now: SARAH, wanted: { id: TALIA.id, name: "Talia" }, ended: true, says: "This post still uses Sarah. Your voice is Talia now." });
  await refused(w.does("keep-voice", { narrator: SARAH.id, wanted: "AbCdEf0123456789" }), /changed after you opened/);
  const files = JSON.stringify(drawnFrom(w.root, S, [])), before = (await stateOf(w.memory, w.root, S)).prints;
  assert.ok((await w.does("keep-voice", { narrator: SARAH.id, wanted: TALIA.id, ...one })).job);
  assert.equal(w.says().voiceQuestion, undefined);
  assert.deepEqual((await stateOf(w.memory, w.root, S)).prints, before);
  assert.equal(JSON.stringify(drawnFrom(w.root, S, [])), files);
  w.memory.choose({ narrators: { ...w.memory.choices().narrators, en: { id: "AbCdEf0123456789", name: "Asha" } } });
  assert.equal(w.says().voiceQuestion?.wanted.name, "Asha", "asked again when another one is chosen");

  const two = world({ ...TIDE, voice: SARAH });
  two.theirs.plan = FREE;
  await refused(two.does("use-voice", { narrator: TALIA.id, ...one }), /not a paid one/);
  assert.equal(two.says(old).voiceQuestion?.now.name, "Sarah");
  assert.match(readFileSync(join(two.root, "topics", S, "story.ts"), "utf8"), /Sarah/, "nothing changed");
  two.theirs.plan = PAID;
  assert.ok((await two.does("use-voice", { narrator: TALIA.id, ...one })).job);
  assert.deepEqual(two.ran(), [["line-voice", S, `as=${lineToRecord(TIDE.lines[0], TIDE)}`]]);
  assert.match(readFileSync(join(two.root, "topics", S, "story.ts"), "utf8"), /Talia/);
});
test("hearing a line makes no approval old, and no file of a line is taken for something else", async () => {
  const w = world(LONG);
  ok(w.voice([]));
  await w.approve("words", "look", "voice");
  const stands = async () => { const { approved, prints } = await stateOf(w.memory, w.root, S); return { approved, prints, take: voiceStands(w.root, S, LONG).take, paid: voiceStands(w.root, S, LONG).paid }; }, was = await stands();
  assert.deepEqual(was.approved, ["words", "look", "voice"]);
  ok(w.line([`as=${w.print(1)}`, "again", `over=${inPlace(w.root, S)}`]));
  assert.deepEqual(await stands(), was);
  const html = await w.page();
  assert.match(html, /Join the lines again/);
  ok(w.voice([]));
  assert.equal(w.charges().length, 2);
  assert.deepEqual(await stands(), was);
});
test("the Voice step: some lines are there, one yes records the others and joins, or all in one go", async () => {
  const w = world(LONG), rest = LONG.lines.slice(2), left = rest.length, button = (html: string, does: string) => new RegExp(`<button ([^>]*data-do="${does}"[^>]*)>([^]*?)</button>`).exec(html);
  await w.approve("words", "look");
  assert.ok(button(await w.page(), "voice/record"));
  assert.equal(button(await w.page(), "voice/lines"), null, "as it was, while no line is recorded");
  ok(w.line([`as=${w.print(1)},${w.print(2)}`]));
  const html = await w.page(), cost = rest.reduce((t, l) => t + spokenText([l]).length, 0);
  assert.match(html, /2 of 12 lines are recorded\./);
  assert.match(button(html, "voice/lines")![0], new RegExp(`Record ${left} lines with the voice Talia\\? This uses about ${cost.toLocaleString("en-US")} ElevenLabs credits\\.`));
  assert.match(html, /can sound smoother/);
  assert.match(html, new RegExp(`<summary>Record in one go, about ${spokenText(LONG.lines).length.toLocaleString("en-US")} credits</summary>`), "what it costs is seen before it is opened");
  assert.match(button(html, "voice/record")![0], new RegExp(`about ${spokenText(LONG.lines).length.toLocaleString("en-US")} ElevenLabs credits`));
  assert.equal((html.match(/class="b"/g) ?? []).length, 1, "one main button");
  const { prints } = await stateOf(w.memory, w.root, S), yes = { words: prints.words, narrator: TALIA.id };
  await refused(w.does("join", yes), /Not all lines are recorded/);
  const { job } = await w.does("lines", yes);
  assert.deepEqual(w.ran(), [["line-voice", S, `as=${rest.map((_, i) => w.print(i + 3)).join(",")}`], ["line-voice", S, "join", `as=${toRecord(LONG)}`], ["frames", S]]);
  assert.deepEqual(w.says().lines.map((l) => l.state), ["ready", "ready", ...rest.map(() => "recording")]);
  // One of them fails: those before it stay, and the others are left to pay for.
  assert.equal(w.line(w.ran()[0].slice(2), { REFUSE: "4" }).status, 1);
  w.memory.changeJob(job!, { state: "failed", why: "voice service said 500: no", ended: new Date().toISOString() });
  const after = await w.page();
  assert.match(after, /3 of 12 lines are recorded\./);
  assert.match(after, /The ones that were recorded are safe/);
  assert.match(after, /Record 9 lines</);
  ok(w.line(w.ran()[0].slice(2)));
  const full = await w.page();
  assert.match(full, /All 12 lines are recorded\./);
  assert.match(full, /This uses no ElevenLabs credits/);
  assert.ok(button(full, "voice/join"));
  await refused(w.does("lines", yes), /All lines are recorded already/);
  await w.does("join", yes);
  ok(w.line(w.ran()[0].slice(2)));
  w.memory.changeJob(w.memory.jobs()[0].id, { state: "done" });
  assert.match(await w.page(), /The voice is recorded\. Next, check that the pictures fit/);
  assert.ok(button(await w.page(), "voice/again"), "a new recording can still be made");
});
test("the sound of a line comes in parts, and only for its own post", async () => {
  const w = world(LONG), s = appServer(w.root, () => new Date(), { memory: w.memory, runner: w.ctx.runner, connected: async () => "missing" });
  await new Promise<void>((go) => s.listen(0, "127.0.0.1", go));
  const { port } = s.address() as AddressInfo, get = (path: string, range?: string) => new Promise<{ status: number; type?: string; body: Buffer; range?: string }>((done, no) => {
    request({ host: "127.0.0.1", port, path, headers: { host: `localhost:${port}`, ...(range ? { range } : {}) } }, (r) => {
      const parts: Buffer[] = [];
      r.on("data", (d) => parts.push(d)).on("end", () => done({ status: r.statusCode!, type: r.headers["content-type"], range: r.headers["content-range"], body: Buffer.concat(parts) }));
    }).on("error", no).end();
  });
  try {
    ok(w.voice([]));
    ok(w.line([`as=${w.print(1)}`, "again", `over=${inPlace(w.root, S)}`]));
    const [own, whole] = w.says().lines, line = readFileSync(lineFile(w.root, S, w.print(1), "mp3"));
    assert.deepEqual([(await get(own.src!)).status, (await get(own.src!)).type], [200, "audio/mpeg"]);
    assert.ok((await get(own.src!)).body.equals(line));
    const part = await get(own.src!, "bytes=10-19");
    assert.deepEqual([part.status, part.range], [206, `bytes 10-19/${line.length}`]);
    assert.ok(part.body.equals(line.subarray(10, 20)));
    const all = await get(whole.src!, "bytes=0-99");
    assert.equal(all.status, 206);
    assert.ok(all.body.equals(readFileSync(join(w.root, "public", S, "voice.mp3")).subarray(0, 100)));
    w.put({ "topics/other/story.ts": "", [`topics/${S}/takes/secret.mp3`]: "x" });
    for (const path of [own.src!.replace(S, "other"), whole.src!.replace(S, "other"), `/voice/${S}/secret.mp3`, `/voice/${S}/line-${w.print(1)}.json`, `/voice/${S}/..%2Fstory.ts`, `/voice/${S}/take-000000000000.mp3`, `/voice/none/take-${inPlace(w.root, S)}.mp3`, `/voice/${S}`, `/voice/${S}/`, `${whole.src}/more`])
      assert.equal((await get(path)).status, 404, path);
  } finally {
    await new Promise((done) => s.close(done));
  }
});
test("a line can be asked for while its text is not approved, and nothing else of the Voice step can", async () => {
  const w = world(), s = appServer(w.root, () => new Date(), { memory: w.memory, runner: w.ctx.runner, connected: async () => "missing" });
  await new Promise<void>((go) => s.listen(0, "127.0.0.1", go));
  const { port } = s.address() as AddressInfo, ask = (path: string, body?: object, secret = "") => new Promise<{ status: number; body: string }>((done, no) => {
    const r = request({ host: "127.0.0.1", port, path, method: body ? "POST" : "GET", headers: { host: `localhost:${port}`, ...(body ? { origin: `http://localhost:${port}`, "content-type": "application/json", "x-jauntcut": secret } : {}) } }, (a) => {
      let said = "";
      a.setEncoding("utf8").on("data", (d) => (said += d)).on("end", () => done({ status: a.statusCode!, body: said }));
    }).on("error", no);
    r.end(body && JSON.stringify(body));
  });
  try {
    const secret = /content="([^"]+)"><script/.exec((await ask("/")).body)![1], press = (does: string, body: object) => ask(`/do/${does}`, body, secret);
    for (const does of ["voice/lines", "voice/join", "voice/record", "voice/approve"]) assert.equal((await press(does, { slug: S })).status, 409, does);
    // Past the door: the real step asks for the plan at ElevenLabs, so this one is refused before that, by its print.
    const r = await press("voice/line", { slug: S, n: 1, print: "0".repeat(12) });
    assert.deepEqual([r.status, /changed after you opened this page/.test(r.body)], [400, true]);
    assert.equal((await press("voice/line", { slug: "none", n: 1, print: "x" })).status, 404);
    // Going on with a recording that was stopped is no yes to a charge; joining costs nothing.
    const job = (steps: string[][], result?: unknown) => { const id = w.memory.addJob({ kind: "run", what: "x", input: { steps } }, new Date()); w.memory.changeJob(id, { state: "stopped", result }); return id; };
    const lines = [["line-voice", S, "as=aa"], ["line-voice", S, "join", "as=bb"], ["frames", S]], of = async (id: number) => { const { goOn, paid } = JSON.parse((await ask(`/job/${id}`)).body); return [goOn, paid]; };
    assert.deepEqual([await of(job(lines)), await of(job(lines, { did: 1 }))], [[false, true], [true, undefined]]);
    assert.equal((await press("job/go-on", { id: job(lines) })).status, 400);
  } finally {
    await new Promise((done) => s.close(done));
  }
});
test("two lines with the same words are one recording, and looking at any of this changes no file", async () => {
  const twice = { ...TIDE, lines: [TIDE.lines[0], TIDE.lines[3], TIDE.lines[0]] }, w = world(twice);
  ok(w.line([w.all()]));
  assert.equal(w.charges().length, 2);
  ok(w.line(["join", `as=${toRecord(twice)}`]));
  assert.equal(w.json().lines.length, 3);
  const files = () => readdirSync(w.root, { recursive: true, withFileTypes: true }).filter((f) => !/jauntcut\.db/.test(f.name)).map((f) => { const s = lstatSync(join(f.parentPath, f.name)); return `${f.parentPath}/${f.name} ${s.mtimeMs} ${s.size}`; }).sort(), was = files();
  w.says();
  await w.page();
  assert.deepEqual(files(), was);
});
