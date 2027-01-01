// Reads and writes sound through ffmpeg.
import { spawnSync } from "node:child_process";
import type { Pause } from "../src/story/timing";
import { RATE, type Stereo } from "./mix-rules";

const ffmpeg = (args: string[], what: string, input?: Uint8Array) => {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { input, maxBuffer: 1 << 29 });
  if (run.status !== 0) throw new Error(`ffmpeg could not ${what}: ${run.error?.message ?? run.stderr.toString().slice(-300)}`);
  return run;
};
export const pausesIn = (file: string): Pause[] => {
  const heard = ffmpeg(["-i", file, "-af", "silencedetect=n=-35dB:d=0.12", "-f", "null", "-"], `read ${file}`).stderr.toString();
  return [...heard.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
};
// One channel is played at 3 dB less in each of two ears, by ffmpeg and by the video alike. Reading
// everything as two keeps what is measured here the same as what is heard there.
export const readStereo = (file: string, rate = RATE): Stereo => {
  const raw = ffmpeg(["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "2", "-ar", String(rate), "-f", "f32le", "-"], `read the sound of ${file}`).stdout;
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return [0, 1].map((ear) => Float32Array.from({ length: x.length / 2 }, (_, i) => x[i * 2 + ear])) as Stereo;
};
export const readMono = (file: string, rate = RATE) => {
  const [l, r] = readStereo(file, rate);
  return l.map((v, i) => (v + r[i]) / 2);
};
export const writeSound = ([l, r]: Stereo, file: string) => {
  const x = new Float32Array(l.length * 2);
  l.forEach((v, i) => { x[i * 2] = v; x[i * 2 + 1] = r[i]; });
  ffmpeg(["-v", "error", "-y", "-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", file], `write ${file}`, new Uint8Array(x.buffer));
};

// A voice alone, as it was recorded: one channel, at the rate and with the encoding ElevenLabs gives (mp3_44100_128).
export const VOICE_RATE = 44_100;
export const readVoiceSound = (file: string): Float32Array => {
  const raw = ffmpeg(["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", String(VOICE_RATE), "-f", "f32le", "-"], `read the sound of ${file}`).stdout;
  return new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
};
export const writeVoiceSound = (x: Float32Array, file: string) =>
  void ffmpeg(["-v", "error", "-y", "-f", "f32le", "-ar", String(VOICE_RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "128k", "-fflags", "+bitexact", "-flags:a", "+bitexact", file], `write ${file}`, new Uint8Array(x.buffer, x.byteOffset, x.byteLength));
