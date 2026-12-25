// Checks a rendered story: npx tsx scripts/story-qa.ts <slug>
// Looks at both files, the master and the upload copy, and exits 1 if anything fails.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { FPS, HEIGHT, WIDTH } from "../src/lib";
import { lineStarts, storyFrames } from "../src/story/StoryReel";
import { sceneLines } from "../src/story/timing";
import { stories } from "../src/topics.generated";

const slug = process.argv[2];
const t = stories.find((s) => s.story.slug === slug);
if (!t) throw new Error(`no story ${slug}`);
let fails = 0;
const say = (ok: boolean, what: string) => {
  if (!ok) fails++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};
const tool = (cmd: string, args: string[]) => {
  const r = spawnSync(cmd, args, { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr.toString().slice(-300)}`);
  return r;
};
const ff = (args: string[]) => tool("ffmpeg", ["-hide_banner", "-nostats", ...args]);

// Loudness of the sound every 10 ms: enough to line two recordings of the same voice up.
const envelope = (file: string) => {
  const raw = ff(["-v", "error", "-i", file, "-map", "0:a:0", "-ac", "1", "-ar", "8000", "-f", "f32le", "-"]).stdout;
  const x = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  return Array.from({ length: Math.floor(x.length / 80) }, (_, i) => Math.log10(1e-4 + Math.sqrt(x.subarray(i * 80, i * 80 + 80).reduce((a, v) => a + v * v, 0) / 80)));
};
const likeness = (a: number[], b: number[], lag: number) => {
  const pairs = a.map((v, i) => [v, b[i + lag]]).filter((p) => p[1] !== undefined);
  const mean = (k: 0 | 1) => pairs.reduce((s, p) => s + p[k], 0) / pairs.length;
  const ma = mean(0), mb = mean(1);
  const sum = (f: (x: number, y: number) => number) => pairs.reduce((s, [x, y]) => s + f(x - ma, y - mb), 0);
  return sum((x, y) => x * y) / Math.sqrt(sum((x) => x * x) * sum((_, y) => y * y));
};

const frames = storyFrames(t.voice.lines);
const voice = envelope(join("public", slug, "voice.mp3"));
const starts = sceneLines(t.story.lines).map(([first]) => lineStarts(t.voice.lines)[first]);
for (const file of [`out/${slug}.mp4`, `out/instagram/${slug}.mp4`]) {
  console.log(file);
  if (!existsSync(file)) {
    say(false, "the file is missing");
    continue;
  }
  const info = JSON.parse(tool("ffprobe", ["-v", "error", "-count_packets", "-show_streams", "-show_format", "-of", "json", file]).stdout.toString());
  const v = info.streams.find((s: any) => s.codec_type === "video"), a = info.streams.find((s: any) => s.codec_type === "audio");
  say(v.codec_name === "h264" && v.width === WIDTH && v.height === HEIGHT && v.pix_fmt === "yuv420p" && v.avg_frame_rate === `${FPS}/1`, `picture: ${v.codec_name} ${v.width}x${v.height} ${v.pix_fmt} ${v.avg_frame_rate} fps`);
  say(Number(v.nb_read_packets) === frames, `length: ${v.nb_read_packets} frames, the story has ${frames} (${(frames / FPS).toFixed(2)} s)`);
  const tags = [info.format, ...info.streams].flatMap((s: any) => Object.keys(s.tags ?? {})).filter((k) => !["language", "handler_name", "vendor_id", "major_brand", "minor_version", "compatible_brands"].includes(k));
  say(tags.length === 0, `identifying tags: ${tags.join(", ") || "none"}`);

  const seen = ff(["-i", file, "-an", "-vf", "blackdetect=d=0.1:pix_th=0.06,freezedetect=n=0.001:d=0.8", "-f", "null", "-"]).stderr.toString();
  const black = [...seen.matchAll(/black_start:([\d.]+)/g)].map((m) => m[1]);
  say(black.length === 0, `black frames: ${black.join(", ") || "none"}`);
  // A story may hold still on purpose, so this is listed for a person to judge, not passed.
  const from = [...seen.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1])), to = [...seen.matchAll(/freeze_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  const holds = from.map((f, i) => `scene ${starts.filter((s) => s <= f * FPS + 1).length}, ${f.toFixed(1)}-${(to[i] ?? frames / FPS).toFixed(1)} s`);
  console.log(`note picture holds still: ${holds.join("; ") || "never"}`);

  if (!a) {
    say(false, "there is no sound");
    continue;
  }
  const heard = envelope(file);
  let best = { lag: 0, r: -1 };
  for (let lag = -50; lag <= 50; lag++) {
    const r = likeness(voice, heard, lag);
    if (r > best.r) best = { lag, r };
  }
  say(best.r > 0.9, `sound is the recorded voice: ${(best.r * 100).toFixed(1)}% alike`);
  say(Math.abs(best.lag) <= 3, `voice against picture: ${best.lag * 10} ms off (at most 30)`);
  if (file.includes("instagram")) {
    const l = ff(["-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr.toString();
    const lufs = Number([...l.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)![1]), peak = Number([...l.matchAll(/Peak:\s+(-?[\d.]+) dBFS/g)].at(-1)![1]);
    say(lufs >= -16 && lufs <= -10, `loudness: ${lufs} LUFS (Instagram plays at about -14)`);
    say(peak <= -1, `loudest peak: ${peak} dBFS (at most -1)`);
  }
}
console.log(`${fails} failed`);
process.exit(fails ? 1 : 0);
