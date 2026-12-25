// Draws one still per line of a story: the way to look at a design without rendering video.
//   npm run frames <slug>          every line
//   npm run frames <slug> 3 5      only these lines
//   npm run frames <slug> strip    small stills three times a second, to judge the movement
//   npm run frames <slug> strip 5  the same, for one line
// A line whose words leave the safe area is reported, the rest are still drawn, and it exits 1.
// Writes out/stories/<slug>/<n>.png at full size, or strip-<n>.jpg.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBrowser, renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import { lineStarts, storyFrames } from "../src/story/StoryReel";
import { stories } from "../src/topics.generated";
import { makeBundle } from "./bundle";

(async () => {
  const [slug, ...rest] = process.argv.slice(2);
  const strip = rest[0] === "strip";
  const only = strip ? rest.slice(1) : rest;
  const t = stories.find((s) => s.story.slug === slug);
  if (!t) throw new Error(`no story ${slug}: it needs story.ts, voice.json, map.json and scenes.tsx, then npx tsx scripts/topics.ts`);
  const starts = lineStarts(t.voice.lines);
  const lines = only.length ? only.map(Number) : starts.map((_, i) => i + 1);
  const bad = lines.filter((n) => !(n >= 1 && n <= starts.length));
  if (bad.length) throw new Error(`no line ${bad.join(", ")}: the story has ${starts.length}`);
  const dir = join("out/stories", slug);
  mkdirSync(dir, { recursive: true });
  const serveUrl = await makeBundle();
  let browser = await openBrowser("chrome");
  const composition = await selectComposition({ serveUrl, id: slug, puppeteerInstance: browser });
  const failed: string[] = [];
  // Closing the browser of a stopped drawing rejects whatever it still had open. Only that, and
  // only after a failure that is already going to be reported, is let past.
  process.on("unhandledRejection", (e) => {
    if (failed.length && String(e).includes("Target closed")) return;
    console.error(e);
    process.exit(1);
  });
  const draw = async (n: number) => {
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
      return;
    }
    const frame = Math.round(starts[n - 1] + (next - starts[n - 1]) * 0.8); // late enough that the scene has settled
    await renderStill({ composition, serveUrl, output: join(dir, `${n}.png`), frame, puppeteerInstance: browser });
    console.log(`${n}. ${(frame / 60).toFixed(1)}s  ${t.story.lines[n - 1].caption}`);
  };
  for (const n of lines) {
    try {
      await draw(n);
    } catch (e) {
      failed.push(`${n}. ${(e as Error).message.split("\n")[0]}`);
      // A stopped drawing can take its browser with it, so the next line gets a new one.
      await browser.close({ silent: true }).catch(() => undefined);
      browser = await openBrowser("chrome");
    }
  }
  await browser.close({ silent: true });
  for (const f of failed) console.error(`FAIL ${f}`);
  process.exit(failed.length ? 1 : 0); // a stopped drawing may leave something open that would wait for ever
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
