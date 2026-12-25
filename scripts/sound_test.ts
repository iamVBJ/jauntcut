// Checks the sound maths against hand-worked cases and published reference levels. Plays nothing.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { creditProblems, isFresh, lasts } from "../src/story/sound";
import { readMono, readStereo, writeSound } from "./audio";
import { EFFECTS, effect, PLACES, place } from "./effects";
import { balance, bed, gain, loudest, loudness, musicDb, RATE, sameSound, spokenSpans, type Stereo, weigh } from "./mix-rules";

const near = (a: number, b: number, off = 1e-6) => assert.ok(Math.abs(a - b) <= off, `${a} is not ${b}`);
const tone = (seconds: number, amp: number, hz = 997): Float32Array => Float32Array.from({ length: seconds * RATE }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));
const silent = (seconds: number) => new Float32Array(seconds * RATE);

test("loudness reads the level the broadcast standard gives for its reference tone", () => {
  // ITU-R BS.1770: a full-scale 997 Hz tone in one front channel reads -3.01.
  near(loudness(weigh([tone(4, 1), silent(4)])), -3.01, 0.02);
  near(loudness(weigh([tone(4, 1), tone(4, 1)])), 0, 0.02);
  near(loudness(weigh([tone(4, 0.1), silent(4)])), -23.01, 0.02);
});

test("silence around a sound does not make it measure quieter", () => {
  const padded = new Float32Array(12 * RATE);
  padded.set(tone(4, 1), 4 * RATE);
  // 37 full blocks and, at the edges, two each of 75%, 50% and 25%: 40 / 43 of the tone's power.
  near(loudness(weigh([padded, silent(12)])), -3.01 + 10 * Math.log10(40 / 43), 0.02);
  assert.equal(loudness(weigh([silent(2), silent(2)])), -Infinity);
});

test("the voice fills short pauses; only a long one lets the music up", () => {
  assert.deepEqual(spokenSpans([[0, 0.1], [2, 2.3], [5, 6], [9, 9.6]], 9.6), [[0.1, 5], [6, 9]]);
  assert.deepEqual(spokenSpans([], 4), [[0, 4]]);
});

test("music is down before the first word of a line and back up after the last", () => {
  const spans: [number, number][] = [[1, 3], [6, 8]];
  const db = (t: number) => musicDb(t, spans);
  near(db(1), -20);
  near(db(2), -20);
  near(db(3), -20);
  near(db(6), -20);
  near(db(4.5), -12);
  assert.ok(db(3.2) > -20 && db(3.2) < -12, "it rises, it does not jump");
  assert.ok(db(5.9) > -20 && db(5.9) < -12, "and falls the same way");
  for (let t = 0; t < 9; t += 0.01) assert.ok(Math.abs(db(t + 0.01) - db(t)) < 0.6, `a jump at ${t}`);
});

test("gain is counted in decibels", () => {
  near(gain(-20), 0.1);
  near(gain(6.0206), 2, 1e-4);
});

const flat = (amp: number): Stereo => [tone(4, amp), tone(4, amp)];
test("a line where the music is too close to the voice is named, with the numbers", () => {
  const lines = [{ from: 0, to: 2 }, { from: 2, to: 4 }];
  const music: Stereo = [Float32Array.from(tone(4, 1), (v, i) => v * (i < 2 * RATE ? 0.05 : 0.4)), silent(4)];
  const { problems, rows } = balance(lines, flat(0.5), music, [silent(4), silent(4)]);
  assert.equal(rows.length, 2);
  near(rows[0].music, 23, 0.2); // 0.05 in one channel against 0.5 in two
  assert.equal(problems.length, 1);
  assert.match(problems[0], /line 2: music is 4\.9 dB under the voice, needs 15/);
});

test("an effect that would cover a line's words is named", () => {
  const { problems } = balance([{ from: 0, to: 4 }], flat(0.5), flat(0.02), flat(0.4));
  assert.equal(problems.length, 1);
  assert.match(problems[0], /line 1: music and effects are 1\.\d dB under the voice, needs 8/);
});

test("a line with no voice in it is a problem, not a pass", () => {
  assert.match(balance([{ from: 0, to: 4 }], flat(0), flat(0), flat(0)).problems[0], /line 1: no voice/);
});

test("the loudest moment of an effect is found wherever it is", () => {
  const late = new Float32Array(3 * RATE);
  late.set(tone(1, 1), 2 * RATE);
  near(loudest(weigh([late, silent(3)])), -3.01, 0.05);
  assert.ok(loudest(weigh([tone(1, 1).slice(0, 480), silent(1).slice(0, 480)])) > -30, "a sound shorter than the window still counts");
});

for (const name of Object.keys(EFFECTS) as (keyof typeof EFFECTS)[])
  test(`the ${name} is a clean sound with its hit where it says`, () => {
    const { sound: [l, r], hit } = effect(name);
    assert.equal(l.length, r.length);
    const peak = l.reduce((m, v, i) => Math.max(m, Math.abs(v), Math.abs(r[i])), 0);
    assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite));
    near(peak, 1, 1e-3);
    assert.ok(Math.abs(l[0]) < 0.02 && Math.abs(l[l.length - 1]) < 0.02, "it starts and ends without a click");
    // The strongest 50 ms is where the hit is said to be.
    const w = Math.round(0.05 * RATE), power = Array.from({ length: Math.floor(l.length / w) }, (_, i) => l.subarray(i * w, i * w + w).reduce((a, v) => a + v * v, 0));
    near((power.indexOf(Math.max(...power)) + 0.5) * 0.05, hit, 0.12);
    assert.deepEqual(effect(name).sound[0], l, "the same every time it is made");
  });

const credit = { title: "Tide", by: "A. Person", licence: "CC0", url: "https://example.org/tide" };
test("music and borrowed effects need a title, a maker, a licence and where it came from", () => {
  assert.deepEqual(creditProblems({ music: { file: "tide.mp3", ...credit } }), []);
  assert.deepEqual(creditProblems({ music: { file: "tide.mp3", ...credit, licence: " " } }), ["tide.mp3: no licence"]);
  assert.deepEqual(creditProblems({ effects: [{ on: "x", file: "bell.wav", ...credit, url: "" }, { on: "y", play: "tick" }] }), ["bell.wav: no url"]);
});

test("a mix made for other words, times or sounds is out of date", () => {
  const sound = { music: { file: "tide.mp3", ...credit } }, lines = [{ from: 0, to: 1 }];
  const made = { sound, lines };
  assert.equal(isFresh(made, sound, lines), true);
  assert.equal(isFresh(made, sound, [{ from: 0, to: 1.2 }]), false);
  assert.equal(isFresh(made, { music: { ...sound.music, start: 4 } }, lines), false);
  assert.equal(isFresh(undefined, sound, lines), false);
});

const both = (x: Float32Array): Stereo => [x, x];
const part = ([l, r]: Stereo, from: number, to: number): Stereo => [l.subarray(from * RATE, to * RATE), r.subarray(from * RATE, to * RATE)];
test("the mix puts music under the voice whatever level the file came at", () => {
  for (const amp of [0.02, 0.9]) {
    const { music } = bed({ seconds: 10, voice: both(tone(10, 0.3)), spans: [[0, 4], [7, 10]], music: both(tone(10, amp)), effects: [] });
    const said = loudness(weigh(both(tone(10, 0.3))));
    near(said - loudness(weigh(part(music, 1, 4))), 20, 0.1);
    near(said - loudness(weigh(part(music, 5, 6))), 12, 0.1);
    assert.ok(Math.abs(music[0][music[0].length - 1]) < 1e-3, "it fades out at the end");
  }
});

test("an effect's hit lands on its word, at its level, and is cut where the story starts and ends", () => {
  const click = (hit: number): Stereo => { const x = new Float32Array(RATE); x[hit * RATE] = 1; return both(x); };
  const loudAt = (x: Float32Array) => x.reduce((best, v, i) => (Math.abs(v) > Math.abs(x[best]) ? i : best), 0) / RATE;
  const mix = (at: number, db?: number) => bed({ seconds: 6, voice: both(tone(6, 0.3)), spans: [[0, 6]], effects: [{ at, sound: click(0.5), hit: 0.5, db }] }).effects;
  near(loudAt(mix(3)[0]), 3, 1e-4);
  near(loudAt(mix(0.2)[0]), 0.2, 1e-4);
  assert.equal(mix(5.9)[0].length, 6 * RATE);
  const said = loudness(weigh(both(tone(6, 0.3))));
  near(said - loudest(weigh(mix(3))), 12, 0.1);
  near(said - loudest(weigh(mix(3, 3))), 9, 0.1);
});

test("music too short for the story is refused, not looped or left to stop", () => {
  assert.throws(() => bed({ seconds: 10, voice: both(tone(10, 0.3)), spans: [[0, 10]], music: both(tone(8, 0.3)), effects: [] }), /music is 8\.0 s, the story needs 10\.0 s/);
});

// For the finished video: 8 kHz, one channel. A voice that comes and goes, over a steady hum.
const low = (f: (t: number) => number, late = 0) => Float32Array.from({ length: 12 * 8000 }, (_, i) => f(i / 8000 - late));
const talk = (t: number) => (t > 0 && Math.sin(t * 5) + Math.sin(t * 2.3) > 0 ? 0.3 * Math.sin(t * 1800) * (1 + 0.5 * Math.sin(t * 13)) : 0);
const other = (t: number) => (Math.sin(t * 3.1 + 1) > 0 ? 0.3 * Math.sin(t * 1500) : 0);
const hum = (t: number) => 0.04 * (1 + 0.5 * Math.sin(t * 1.7)) * Math.sin(t * 900);
const passed = (r: { ok: boolean }[]) => r.map((c) => c.ok);
test("a finished video must hold the voice, in time, and the music and effects made for it", () => {
  const voice = low(talk), under = low(hum), full = low((t) => 1.7 * (talk(t) + hum(t)));
  assert.deepEqual(passed(sameSound(full, voice, under)), [true, true, true]);
  assert.deepEqual(passed(sameSound(low((t) => 1.7 * talk(t)), voice, under)), [true, true, false], "music missing");
  assert.deepEqual(passed(sameSound(low((t) => talk(t) + hum(t), 0.1), voice, under)), [true, false, true], "100 ms late");
  assert.equal(sameSound(low((t) => other(t) + hum(t)), voice, under)[0].ok, false, "another voice");
  assert.deepEqual(passed(sameSound(low((t) => 1.7 * talk(t)), voice)), [true, true, true], "a story with only a voice");
  assert.equal(sameSound(full, voice)[2].ok, false, "music nobody asked for");
});

test("music drops further under a line spoken softly, and smoothly", () => {
  const voice = Float32Array.from(tone(12, 0.3), (v, i) => v * (i > 4 * RATE && i < 8 * RATE ? 0.3 : 1));
  const lines = [{ from: 0, to: 3.9 }, { from: 4.1, to: 7.9 }, { from: 8.1, to: 12 }];
  const { music } = bed({ seconds: 12, voice: both(voice), spans: [[0, 12]], lines, music: both(tone(12, 0.5)), effects: [] });
  const { problems, rows } = balance(lines, both(voice), music, both(silent(12)));
  assert.deepEqual(problems, []);
  assert.ok(rows.slice(0, 2).every((r) => r.music >= 19.5 && r.music < 23), JSON.stringify(rows));
  const level = Array.from({ length: 110 }, (_, i) => loudness(weigh(part(music, 0, 12)).map((c) => c.subarray(i * 4800, i * 4800 + 4800)) as Stereo));
  level.slice(2).forEach((v, i) => assert.ok(Math.abs(v - level[i + 1]) < 5, `a jump at ${i / 10} s`));
});

test("a one-channel voice is read as the video plays it, 3 dB down in each ear", () => {
  const dir = mkdtempSync(join(tmpdir(), "sound-"));
  const file = join(dir, "mono.wav"), two = join(dir, "two.wav");
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "aevalsrc=0.5*sin(2*PI*997*t):s=48000:d=2", "-c:a", "pcm_f32le", file]).status, 0);
  const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const [l, r] = readStereo(file);
  near(peak(l), 0.5 * Math.SQRT1_2, 1e-3);
  assert.deepEqual(l, r);
  near(peak(readMono(file)), 0.5 * Math.SQRT1_2, 1e-3);
  writeSound([l, r], two); // and a file with two channels comes back as it was
  near(peak(readStereo(two)[0]), 0.5 * Math.SQRT1_2, 1e-3);
  near(peak(readMono(two)), 0.5 * Math.SQRT1_2, 1e-3);
  rmSync(dir, { recursive: true });
});

for (const name of Object.keys(PLACES) as (keyof typeof PLACES)[])
  test(`${name} carries on for as long as it is asked to, never stopping or jumping`, () => {
    const made = place(name, 30);
    assert.equal(made[0].length, 30 * RATE);
    assert.ok(made.every((c) => c.every(Number.isFinite)));
    assert.notDeepEqual(made[0].slice(0, 100), made[1].slice(0, 100), "the two ears differ");
    assert.deepEqual(place(name, 30)[0], made[0], "the same every time it is made");
    const heard = weigh(made), whole = loudness(heard);
    const each = Array.from({ length: 60 }, (_, i) => loudest(heard.map((c) => c.subarray(i * 24000, i * 24000 + 24000)) as Stereo) - whole);
    assert.ok(Math.min(...each) > -14, `it all but stops: ${Math.min(...each).toFixed(1)} dB`);
    assert.ok(Math.max(...each) < 7, `it jumps out: ${Math.max(...each).toFixed(1)} dB`);
    assert.ok(Math.max(...each) - Math.min(...each) > 4, "it is flat, like a machine");
  });

test("a sound that lasts sits under the voice, comes up in a pause, and is gone outside its words", () => {
  const { effects } = bed({ seconds: 20, voice: both(tone(20, 0.3)), spans: [[0, 8], [11, 20]], effects: [], lasting: [{ from: 4, to: 15, sound: both(tone(20, 0.7)) }] });
  const under = (a: number, b: number) => loudness(weigh(both(tone(20, 0.3)))) - loudness(weigh(part(effects, a, b)));
  near(under(5, 8), 18, 0.1);
  near(under(9, 10), 10, 0.1);
  near(under(12, 15), 18, 0.1);
  assert.equal(under(0, 2.9), Infinity);
  assert.equal(under(16.1, 20), Infinity);
  assert.ok(under(3, 4) > 18 && under(3, 4) < 40, "it fades in ahead of its first word");
});

test("a sound that lasts goes to the end of its line, or until other words", () => {
  const lines = [{ caption: "the sea rose." }, { caption: "it fell. then calm." }];
  const chars = [..."the sea rose. it fell. then calm."];
  const alignment = { characters: chars, character_start_times_seconds: chars.map((_, i) => i), character_end_times_seconds: chars.map((_, i) => i + 1) };
  const voice = { alignment, lines: [{ from: 0, to: 13 }, { from: 14, to: 33 }] };
  assert.deepEqual(lasts({ on: "sea", play: "waves" }, lines, voice), { from: 4, to: 13 });
  assert.deepEqual(lasts({ on: "sea", play: "waves", until: "then calm" }, lines, voice), { from: 4, to: 23 });
  assert.throws(() => lasts({ on: "it fell", play: "waves", until: "the sea" }, lines, voice), /"the sea" is said before "it fell"/);
});
