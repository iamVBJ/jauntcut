// How loud a story's music and effects may be, measured the way broadcasters and apps measure it.
import type { LineTime, Pause } from "../src/story/timing";

export const RATE = 48000;
export type Stereo = [Float32Array, Float32Array];
export const gain = (db: number) => 10 ** (db / 20);

// ITU-R BS.1770: two filters shape the sound like an ear, for 48 kHz only.
const SHELF = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const LOWS = [1, -2, 1, -1.99004745483398, 0.99007225036621];
const filter = (x: Float32Array, [b0, b1, b2, a1, a2]: number[]) => {
  const y = new Float32Array(x.length);
  let z1 = 0, z2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + z1;
    z1 = b1 * x[i] - a1 * v + z2;
    z2 = b2 * x[i] - a2 * v;
    y[i] = v;
  }
  return y;
};
export const weigh = (s: Stereo): Stereo => s.map((c) => filter(filter(c, SHELF), LOWS)) as Stereo;

// The power of every 0.4 s, a new one starting each 0.1 s. All take a sound already weighed.
const BLOCK = 0.4 * RATE, STEP = 0.1 * RATE;
const blocks = ([l, r]: Stereo) => {
  const out: number[] = [];
  for (let from = 0; from === 0 || from + BLOCK <= l.length; from += STEP) {
    let sum = 0;
    for (let i = from; i < Math.min(from + BLOCK, l.length); i++) sum += l[i] * l[i] + r[i] * r[i];
    out.push(sum / BLOCK);
  }
  return out;
};
const lufs = (power: number) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity);
const mean = (p: number[]) => (p.length ? p.reduce((a, v) => a + v, 0) / p.length : 0);
export const loudness = (s: Stereo) => {
  const heard = blocks(s).filter((p) => lufs(p) > -70);
  const floor = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter((p) => lufs(p) > floor)));
};
export const loudest = (s: Stereo) => lufs(Math.max(...blocks(s)));

// Where the voice is talking. Short pauses are part of it: music that rose in each would pump.
const LONG = 0.7; // seconds
export const spokenSpans = (pauses: Pause[], end: number): Pause[] => {
  const spans: Pause[] = [];
  let from = 0;
  for (const [a, b] of pauses) {
    const edge = a <= 0 || b >= end;
    if (!edge && b - a < LONG) continue;
    if (a > from) spans.push([from, a]);
    from = b;
  }
  if (end > from) spans.push([from, end]);
  return spans;
};

// Music against the voice, in decibels: well under it while it talks, a little nearer in a long pause.
const UNDER = -20, OPEN = -12;
const DOWN = 0.4, UP = 0.6; // seconds it takes, done by the first word and begun after the last
const ease = (x: number) => (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, x)))) / 2;
export const musicDb = (t: number, spans: Pause[]) => {
  let open = 1;
  for (const [a, b] of spans) open = Math.min(open, t < a ? ease((a - t) / DOWN) : t > b ? ease((t - b) / UP) : 0);
  return UNDER + (OPEN - UNDER) * open;
};

// Every line has to be easy to follow. Music is judged over the whole line; with the effects
// added, by the loudest moment, as one bang can cover a word.
const NEEDS = { music: 15, all: 8 };
export const balance = (lines: LineTime[], voice: Stereo, music: Stereo, effects: Stereo) => {
  const both = music.map((c, k) => c.map((v, i) => v + effects[k][i])) as Stereo;
  const [v, m, a] = [voice, music, both].map(weigh);
  const problems: string[] = [];
  const rows = lines.map(({ from, to }, i) => {
    const cut = (s: Stereo) => s.map((c) => c.subarray(Math.round(from * RATE), Math.round(to * RATE))) as Stereo;
    const said = loudness(cut(v));
    const row = { music: said - loudness(cut(m)), all: said - loudest(cut(a)) };
    if (said === -Infinity) problems.push(`line ${i + 1}: no voice`);
    else if (row.music < NEEDS.music) problems.push(`line ${i + 1}: music is ${row.music.toFixed(1)} dB under the voice, needs ${NEEDS.music}`);
    else if (row.all < NEEDS.all) problems.push(`line ${i + 1}: music and effects are ${row.all.toFixed(1)} dB under the voice, needs ${NEEDS.all}`);
    return row;
  });
  return { problems, rows };
};

// Music and effects set against the voice, each on its own so they can be judged apart.
// `spans` is where the voice talks; `at` is the second an effect's `hit` lands on.
export type Placed = { at: number; sound: Stereo; hit: number; db?: number };
export type Lasts = { from: number; to: number; sound: Stereo; db?: number }; // `sound` starts a second before `from`
const EFFECT = -12; // an effect's loudest moment against the voice
const FADE = 1; // seconds
const PLACE = -18; // a sound that lasts, while the voice talks
type Parts = { seconds: number; voice: Stereo; spans: Pause[]; lines?: LineTime[]; music?: Stereo; effects: Placed[]; lasting?: Lasts[] };
export const bed = ({ seconds, voice, spans, lines = [], music, effects, lasting = [] }: Parts) => {
  const length = Math.round(seconds * RATE), heard = weigh(voice), said = loudness(heard);
  const empty = (): Stereo => [new Float32Array(length), new Float32Array(length)];
  const out = { music: empty(), effects: empty() };
  // Lays a long sound under the voice, up in its pauses. A line spoken softly, or a loud part of
  // the sound, gets more room than the rest.
  const lay = (sound: Stereo, under: number, shape: (t: number) => number) => {
    const level = said - loudness(weigh(sound)) + under - UNDER;
    const laid = sound.map((c) => c.map((v, i) => { const s = shape(i / RATE); return s && v * gain(level + musicDb(i / RATE, spans)) * s; })) as Stereo;
    const m = weigh(laid);
    const lower = lines.map(({ from, to }) => {
      const cut = (s: Stereo) => s.map((c) => c.subarray(Math.round(from * RATE), Math.round(to * RATE))) as Stereo;
      const over = loudness(cut(m)) - loudness(cut(heard)) - under;
      return { from, to, db: Number.isFinite(over) ? Math.min(0, -over) : 0 };
    });
    for (let i = 0; i < length; i++) {
      const t = i / RATE;
      const db = lower.reduce((d, l) => Math.min(d, l.db * ease(1 - Math.max(l.from - t, t - l.to, 0) / DOWN)), 0);
      if (db) laid.forEach((c) => (c[i] *= gain(db)));
    }
    return laid;
  };
  const ending = (t: number) => Math.max(0, Math.min(1, (seconds - 1 / RATE - t) / FADE));
  if (music) {
    if (music[0].length < length) throw new Error(`the music is ${(music[0].length / RATE).toFixed(1)} s, the story needs ${seconds.toFixed(1)} s`);
    out.music = lay(music.map((c) => c.subarray(0, length)) as Stereo, UNDER, ending);
  }
  for (const { from, to, sound, db = 0 } of lasting) {
    const whole = empty(), start = Math.round((from - FADE) * RATE);
    whole.forEach((c, k) => { for (let i = Math.max(0, start); i < Math.min(length, start + sound[k].length); i++) c[i] = sound[k][i - start]; });
    const laid = lay(whole, PLACE + db, (t) => ease((t - from) / FADE + 1) * ease((to - t) / FADE + 1) * ending(t));
    out.effects.forEach((c, k) => laid[k].forEach((v, i) => (c[i] += v)));
  }
  for (const { at, sound, hit, db = 0 } of effects) {
    const g = gain(said + EFFECT + db - loudest(weigh(sound))), from = Math.round((at - hit) * RATE);
    out.effects.forEach((c, k) => sound[k].forEach((v, i) => from + i >= 0 && from + i < length && (c[from + i] += v * g)));
  }
  return out;
};

// Is this what the finished video plays? Compares loudness every 10 ms, all at 8 kHz in one
// channel, so a change of volume on the way out does not matter.
const TICK = 80; // samples in 10 ms
const envelope = (x: Float32Array) =>
  Array.from({ length: Math.floor(x.length / TICK) }, (_, i) => Math.log10(1e-4 + Math.sqrt(x.subarray(i * TICK, i * TICK + TICK).reduce((a, v) => a + v * v, 0) / TICK)));
const likeness = (a: number[], b: number[], lag: number) => {
  const pairs = a.map((v, i) => [v, b[i + lag]]).filter((p) => p[1] !== undefined);
  const mid = (k: 0 | 1) => pairs.reduce((s, p) => s + p[k], 0) / pairs.length;
  const ma = mid(0), mb = mid(1);
  const sum = (f: (x: number, y: number) => number) => pairs.reduce((s, [x, y]) => s + f(x - ma, y - mb), 0);
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((_, y) => y * y));
};
const bestFit = (made: Float32Array, heard: number[]) => {
  const want = envelope(made);
  let best = { lag: 0, r: -1 };
  for (let lag = -50; lag <= 50; lag++) {
    const r = likeness(want, heard, lag);
    if (r > best.r) best = { lag, r };
  }
  return best;
};
// Where the voice pauses there should be next to nothing, once any change of volume is allowed for.
const onlyVoice = (voice: number[], heard: number[], lag: number) => {
  const louder = (keep: (v: number) => boolean) => {
    const by = voice.flatMap((v, i) => (keep(v) && heard[i + lag] !== undefined ? [heard[i + lag] - v] : [])).sort((a, b) => a - b);
    return by[Math.floor(by.length / 2)] * 20;
  };
  const extra = louder((v) => v < -2.7) - louder((v) => v > -1.7); // under -54 dB, and over -34 dB
  return { ok: extra < 10, what: `nothing but the voice: pauses are ${extra.toFixed(1)} dB louder than recorded (under 10)` }; // no pause at all gives NaN, which fails
};
export const sameSound = (video: Float32Array, voice: Float32Array, under?: Float32Array): { ok: boolean; what: string }[] => {
  const heard = envelope(video), alone = bestFit(voice, heard);
  const mixed = under && bestFit(voice.map((v, i) => v + (under[i] ?? 0)), heard);
  const best = mixed && mixed.r > alone.r ? mixed : alone;
  const pc = (r: number) => `${(r * 100).toFixed(1)}%`;
  return [
    { ok: best.r > 0.9, what: `sound is the recorded voice: ${pc(best.r)} alike` },
    { ok: Math.abs(best.lag) <= 3, what: `voice against picture: ${best.lag * 10} ms off (at most 30)` },
    mixed ? { ok: mixed.r > alone.r, what: `music and effects are in it: ${pc(mixed.r)} like the mix, ${pc(alone.r)} like the voice alone` } : onlyVoice(envelope(voice), heard, alone.lag),
  ];
};
