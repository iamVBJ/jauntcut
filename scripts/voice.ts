// Records a story's narration and the time of every spoken letter.
//   npm run voice <slug>          records it (uses ElevenLabs credits)
//   npm run voice <slug> again    records a new take even if the words didn't change
// Writes public/<slug>/voice.mp3 and topics/<slug>/voice.json. Unchanged words are never
// charged twice. Needs ELEVENLABS_API_KEY in .env.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { lineTimes, spokenText } from "../src/story/timing";

const MODEL = "eleven_v4";

(async () => {
  const [slug, again] = process.argv.slice(2);
  if (!slug) throw new Error("usage: npm run voice <slug> [again]");
  const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story };
  const text = spokenText(story.lines);
  const mp3 = join("public", slug, "voice.mp3");
  const json = join("topics", slug, "voice.json");
  if (again !== "again" && existsSync(mp3) && existsSync(json)) {
    const old = JSON.parse(readFileSync(json, "utf8"));
    if (old.text === text && old.voice === story.voice.id && old.model === MODEL) return console.log("voice: words unchanged, nothing recorded or charged");
  }
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY is missing: add it to .env");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${story.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  });
  if (!res.ok) throw new Error(`voice service said ${res.status}: ${await res.text()}`);
  const { audio_base64, alignment } = (await res.json()) as { audio_base64: string; alignment: Parameters<typeof lineTimes>[1] };
  const lines = lineTimes(story.lines, alignment); // throws if the timings don't match the words
  mkdirSync(join("public", slug), { recursive: true });
  writeFileSync(mp3, Buffer.from(audio_base64, "base64"));
  writeFileSync(json, JSON.stringify({ text, voice: story.voice.id, model: MODEL, lines, alignment }) + "\n");
  console.log(`voice: ${res.headers.get("character-cost")} credits`);
  lines.forEach((t, i) => console.log(`${t.from.toFixed(2)}-${t.to.toFixed(2)}  ${story.lines[i].caption}`));
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
