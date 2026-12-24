// Draws one still per line of a story: the way to look at a design without rendering video.
//   npm run frames <slug>          every line
//   npm run frames <slug> 3 5      only these lines
//   npm run frames <slug> strip    small stills three times a second, to judge the movement
//   npm run frames <slug> strip 5  the same, for one line
// Writes out/stories/<slug>/<n>.png at full size, or strip-<n>.jpg.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBrowser, renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import { sceneStarts, storyFrames } from "../src/story/StoryReel";
import { stories } from "../src/topics.generated";
import { makeBundle } from "./bundle";

(async () => {
  const [slug, ...rest] = process.argv.slice(2);
  const strip = rest[0] === "strip";
  const only = strip ? rest.slice(1) : rest;
  const t = stories.find((s) => s.story.slug === slug);
  if (!t) throw new Error(`no story ${slug}: it needs story.ts, voice.json, map.json and scenes.tsx, then npx tsx scripts/topics.ts`);
  const starts = sceneStarts(t.voice.lines);
  const lines = only.length ? only.map(Number) : starts.map((_, i) => i + 1);
  const bad = lines.filter((n) => !(n >= 1 && n <= starts.length));
  if (bad.length) throw new Error(`no line ${bad.join(", ")}: the story has ${starts.length}`);
  const dir = join("out/stories", slug);
  mkdirSync(dir, { recursive: true });
  const serveUrl = await makeBundle();
  const browser = await openBrowser("chrome");
  const composition = await selectComposition({ serveUrl, id: slug, puppeteerInstance: browser });
  for (const n of lines) {
    const next = starts[n] ?? storyFrames(t.voice.lines);
    if (strip) {
      const tmp = mkdtempSync(join(tmpdir(), "strip-"));
      const began = Date.now();
      let count = 0;
      await renderFrames({
        composition, serveUrl, puppeteerInstance: browser, outputDir: tmp, inputProps: {}, imageFormat: "jpeg", jpegQuality: 85, scale: 0.3, concurrency: 2,
        frameRange: [starts[n - 1], next - 1], everyNthFrame: 20, onStart: () => undefined, onFrameUpdate: () => void count++, imageSequencePattern: "[frame].[ext]",
      });
      execFileSync("ffmpeg", ["-v", "error", "-y", "-pattern_type", "glob", "-i", join(tmp, "*.jpeg"), "-vf", "tile=8x3:padding=8:color=white", "-frames:v", "1", "-update", "1", join(dir, `strip-${n}.jpg`)]);
      rmSync(tmp, { recursive: true });
      console.log(`${n}. ${count} stills, one every 1/3 s, ${((Date.now() - began) / count / 1000).toFixed(2)} s each`);
      continue;
    }
    const frame = Math.round(starts[n - 1] + (next - starts[n - 1]) * 0.8); // late enough that the scene has settled
    await renderStill({ composition, serveUrl, output: join(dir, `${n}.png`), frame, puppeteerInstance: browser });
    console.log(`${n}. ${(frame / 60).toFixed(1)}s  ${t.story.lines[n - 1].caption}`);
  }
  await browser.close({ silent: true });
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
