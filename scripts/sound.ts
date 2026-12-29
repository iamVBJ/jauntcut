// Mixes the sounds a story asks for (places, effects, music) under its recorded voice.
//   npm run sound <slug>
// Reads `sound` in topics/<slug>/story.ts and files from music/. Writes public/<slug>/bed.wav
// (everything but the voice), topics/<slug>/sound.json, and out/stories/<slug>/sound.m4a to
// listen to. If a line would be hard to follow it says which and exits 1, and the story will not
// render until that is put right.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { FPS } from "../src/lib";
import type { Story } from "../src/story/schema";
import { borrowed, creditProblems, lasts } from "../src/story/sound";
import { storyFrames } from "../src/story/StoryReel";
import { cueTime } from "../src/story/timing";
import { pausesIn, readStereo, writeSound } from "./audio";
import { effect, place } from "./effects";
import { balance, bed, RATE, spokenSpans, type Stereo } from "./mix-rules";
import { sayNext } from "./next-step";
import { readVoice } from "./voice-file";

(async () => {
  const [slug] = process.argv.slice(2);
  if (!slug) throw new Error("usage: npm run sound <slug>");
  const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story };
  const { sound, lines } = story;
  if (!sound?.music && !sound?.effects?.length && !sound?.places?.length) throw new Error(`topics/${slug}/story.ts asks for no sound but the voice`);
  const made = join("topics", slug, "sound.json"), mp3 = join("public", slug, "voice.mp3"), out = join("out/stories", slug);
  rmSync(made, { force: true }); // an older mix must not pass for this one
  const missing = borrowed(sound).filter((c) => !existsSync(join("music", c.file))).map((c) => `music/${c.file} is not there`);
  const wrong = [...creditProblems(sound), ...missing];
  if (wrong.length) throw new Error(wrong.join("\n"));

  const voice = readVoice(story);
  const seconds = storyFrames(voice.lines) / FPS;
  const said = readStereo(mp3).map((c) => {
    const whole = new Float32Array(Math.round(seconds * RATE)); // the story runs on a little after the last word
    whole.set(c.subarray(0, whole.length));
    return whole;
  }) as Stereo;
  const all = lines.map((_, i) => i);
  const { music, effects } = bed({
    seconds,
    voice: said,
    spans: spokenSpans(pausesIn(mp3), voice.lines[lines.length - 1].to),
    lines: voice.lines,
    music: sound.music && (readStereo(join("music", sound.music.file)).map((c) => c.subarray(Math.round((sound.music!.start ?? 0) * RATE))) as Stereo),
    effects: (sound.effects ?? []).map((e) => {
      const at = cueTime(lines, voice.alignment, all, e.on);
      console.log(`${at.toFixed(2)} s  ${"play" in e ? e.play : e.file} on "${e.on}"`);
      return { at, db: e.db, ...("play" in e ? effect(e.play) : { sound: readStereo(join("music", e.file)), hit: e.hit ?? 0 }) };
    }),
    lasting: (sound.places ?? []).map((p) => {
      const { from, to } = lasts(p, lines, voice);
      console.log(`${from.toFixed(2)}-${to.toFixed(2)} s  ${p.play} from "${p.on}"`);
      return { from, to, db: p.db, sound: place(p.play, to - from + 2) };
    }),
  });
  const under = music.map((c, k) => c.map((v, i) => v + effects[k][i])) as Stereo;
  mkdirSync(out, { recursive: true });
  writeSound(under, join("public", slug, "bed.wav"));
  writeSound(under.map((c, k) => c.map((v, i) => v + said[k][i])) as Stereo, join(out, "sound.m4a"));

  const { problems, rows } = balance(voice.lines, said, music, effects);
  rows.forEach((r, i) => console.log(`line ${i + 1}: ${sound.music ? `music ${r.music.toFixed(1)} dB under the voice, ` : ""}${Number.isFinite(r.all) ? `loudest moment ${r.all.toFixed(1)} dB under` : "only the voice"}`));
  const peak = under.reduce((m, c, k) => c.reduce((n, v, i) => Math.max(n, Math.abs(v + said[k][i])), m), 0);
  if (peak > 1) problems.push(`voice, music and effects together are ${(20 * Math.log10(peak)).toFixed(1)} dB too loud at their peak: lower an effect`);
  console.log(`listen: ${join(out, "sound.m4a")}`);
  if (problems.length) throw new Error(problems.join("\n"));
  writeFileSync(made, JSON.stringify({ sound, lines: voice.lines }) + "\n");
  for (const c of borrowed(sound)) console.log(`credit: "${c.title}" by ${c.by}, ${c.licence}, ${c.url}`);
  await import("./topics"); // the story now has a mix
  await sayNext(slug);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
