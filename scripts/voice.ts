// Records a story's narration and the time of every spoken letter.
//   npm run voice <slug>          records it (uses ElevenLabs credits)
//   npm run voice <slug> again    records a new take even if the words didn't change
// Writes public/<slug>/voice.mp3 and topics/<slug>/voice.json. Unchanged words are never
// charged twice. Letter times are matched to the pauses heard in the recording (needs ffmpeg).
// A script that fails `npm run script <slug>` is not recorded. Needs ELEVENLABS_API_KEY in .env.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { type Alignment, lineTimes, matchSound, type Pause, spokenText } from "../src/story/timing";
import { checkScript } from "./script-rules";

const MODEL = "eleven_v4";

const pausesIn = (mp3: string): Pause[] => {
  const run = spawnSync("ffmpeg", ["-hide_banner", "-i", mp3, "-af", "silencedetect=n=-35dB:d=0.12", "-f", "null", "-"], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(`ffmpeg could not read ${mp3}: ${run.error?.message ?? run.stderr}`);
  return [...run.stderr.matchAll(/silence_start: ([\d.]+)[\s\S]*?silence_end: ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
};
// `heard` is the service's own timing, kept so the match can be made again.
const save = (story: Story, mp3: string, json: string, heard: Alignment) => {
  const alignment = matchSound(heard, pausesIn(mp3));
  const lines = lineTimes(story.lines, alignment); // throws if the timings don't match the words
  writeFileSync(json, JSON.stringify({ text: spokenText(story.lines), voice: story.voice.id, model: MODEL, lines, alignment, heard }) + "\n");
  lines.forEach((t, i) => console.log(`${t.from.toFixed(2)}-${t.to.toFixed(2)}  ${story.lines[i].caption}`));
};

(async () => {
  const [slug, again] = process.argv.slice(2);
  if (!slug) throw new Error("usage: npm run voice <slug> [again]");
  const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story };
  const text = spokenText(story.lines);
  const mp3 = join("public", slug, "voice.mp3");
  const json = join("topics", slug, "voice.json");
  if (again !== "again" && existsSync(mp3) && existsSync(json)) {
    const old = JSON.parse(readFileSync(json, "utf8"));
    if (old.text === text && old.voice === story.voice.id && old.model === MODEL) {
      console.log("voice: words unchanged, nothing recorded or charged; timing matched to the sound again");
      return save(story, mp3, json, old.heard ?? old.alignment);
    }
  }
  const { problems } = checkScript(story);
  if (problems.length) throw new Error(`the script is not ready, so nothing was recorded or charged:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${story.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  });
  if (!res.ok) throw new Error(`voice service said ${res.status}: ${await res.text()}`);
  const { audio_base64, alignment } = (await res.json()) as { audio_base64: string; alignment: Alignment };
  lineTimes(story.lines, alignment); // refuse timings for other words before replacing anything
  mkdirSync(join("public", slug), { recursive: true });
  writeFileSync(mp3, Buffer.from(audio_base64, "base64"));
  console.log(`voice: ${res.headers.get("character-cost")} credits`);
  save(story, mp3, json, alignment);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
