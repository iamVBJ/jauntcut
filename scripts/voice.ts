// Records a story's narration and the time of every spoken letter.
//   npm run voice <slug>          records it (uses ElevenLabs credits)
//   npm run voice <slug> again    records a new take even if the words didn't change
// Writes public/<slug>/voice.mp3 and topics/<slug>/voice.json. Unchanged words are never
// charged twice. Letter times are matched to the pauses heard in the recording (needs ffmpeg).
// A script that fails `npm run script <slug>` is not recorded. Needs ELEVENLABS_API_KEY in .env.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { type Alignment, lineTimes, matchSound, spokenText } from "../src/story/timing";
import { pausesIn } from "./audio";
import { sayNext } from "./next-step";
import { type HandPost, tooOld } from "./post-rules";
import { checkScript } from "./script-rules";
import { writeChanged } from "./topic-files";

const MODEL = "eleven_v4";

// `heard` is the service's own timing, kept so the match can be made again.
const save = (story: Story, mp3: string, json: string, heard: Alignment) => {
  const alignment = matchSound(heard, pausesIn(mp3));
  const lines = lineTimes(story.lines, alignment); // throws if the timings don't match the words
  writeChanged(json, JSON.stringify({ text: spokenText(story.lines), voice: story.voice.id, model: MODEL, lines, alignment, heard }) + "\n");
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
      save(story, mp3, json, old.heard ?? old.alignment);
      return sayNext(slug);
    }
  }
  const { problems } = checkScript(story);
  if (problems.length) throw new Error(`the script is not ready, so nothing was recorded or charged:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  const post = join("topics", slug, "post.ts"), today = new Date();
  const words: HandPost = existsSync(post) ? ((await import(pathToFileURL(resolve(post)).href)).post ?? {}) : {};
  const old = tooOld(words, [[today.getFullYear(), today.getMonth() + 1, today.getDate()].map((n) => String(n).padStart(2, "0")).join("-")]);
  if (old.length) throw new Error(`nothing was recorded or charged: ${old[0]}`);
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${story.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, ...(story.language ? { language_code: story.language } : {}), voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  });
  if (!res.ok) throw new Error(`voice service said ${res.status}: ${await res.text()}`);
  const { audio_base64, alignment } = (await res.json()) as { audio_base64: string; alignment: Alignment };
  lineTimes(story.lines, alignment); // refuse timings for other words before replacing anything
  mkdirSync(join("public", slug), { recursive: true });
  writeFileSync(mp3, Buffer.from(audio_base64, "base64"));
  console.log(`voice: ${res.headers.get("character-cost")} credits`);
  save(story, mp3, json, alignment);
  await sayNext(slug);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
