// Draws one still per line of a story: the way to look at a design without rendering video.
//   npm run frames <slug>          every line
//   npm run frames <slug> 3 5      only these lines
//   npm run frames <slug> first 6  the first six, or all if there are fewer
//   npm run frames <slug> strip    small stills three times a second, to judge the movement
//   npm run frames <slug> strip 5  the same, for one line
// Works before the voice is recorded: the times are then estimated from the words, and it says so.
// A line whose words leave the safe area is reported, the rest are still drawn, and it exits 1. So is
// one whose words can't be read over a photo; words over a drawing are not measured.
// Writes out/stories/<slug>/<n>.png at full size, or strip-<n>.jpg, and
// credits.txt with the credit of every photo, to go under the post.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openBrowser, renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import type { DrawnText } from "../src/carousel/words";
import { HEIGHT, WIDTH } from "../src/lib";
import { creditLine } from "../src/photos";
import { sec } from "../src/story/motion";
import { lineStarts, REPORT, storyFrames, voiceOf } from "../src/story/StoryReel";
import { stories } from "../src/topics.generated";
import { makeBundle } from "./bundle";
import { hardToRead, pixelsOf } from "./over-photo";

(async () => {
  const [slug, ...rest] = process.argv.slice(2);
  const strip = rest[0] === "strip";
  const only = strip ? rest.slice(1) : rest;
  const t = stories.find((s) => s.story.slug === slug);
  if (!t) throw new Error(`no story ${slug}: it needs story.ts and scenes.tsx, and map.json if the scenes draw a map`);
  const { lines: times, estimated } = voiceOf(t);
  const starts = lineStarts(times), all = starts.map((_, i) => i + 1);
  if (only[0] === "first" && !(Number(only[1]) >= 1)) throw new Error("first how many? npm run frames <slug> first 6");
  const lines = only[0] === "first" ? all.slice(0, Number(only[1])) : only.length ? only.map(Number) : all;
  const bad = lines.filter((n) => !(n >= 1 && n <= starts.length));
  if (bad.length) throw new Error(`no line ${bad.join(", ")}: the story has ${starts.length}`);
  console.log(`${slug}: ${starts.length} lines, ${estimated ? `about ${Math.round(storyFrames(times) / 60)} s. ESTIMATED TIMES: ${estimated}. Look at the stills again once it is recorded` : `${(storyFrames(times) / 60).toFixed(1)} s`}`);
  const dir = join("out/stories", slug);
  mkdirSync(dir, { recursive: true });
  const serveUrl = await makeBundle();
  let browser = await openBrowser("chrome");
  const composition = await selectComposition({ serveUrl, id: slug, puppeteerInstance: browser, inputProps: { stills: true } });
  const failed: string[] = [];
  // Closing the browser of a stopped drawing rejects whatever it still had open. Only that, and
  // only after a failure that is already going to be reported, is let past.
  process.on("unhandledRejection", (e) => {
    if (failed.length && String(e).includes("Target closed")) return;
    console.error(e);
    process.exit(1);
  });
  type Seen = { f: number; texts: DrawnText[]; photos: string[] };
  const still = async (frame: number, output: string, how: { bare?: boolean; report?: boolean }): Promise<Seen | undefined> => {
    const inputProps = { ...how, stills: true };
    let seen: Seen | undefined;
    await renderStill({
      composition: { ...composition, props: { ...composition.props, ...inputProps } }, serveUrl, output, frame, puppeteerInstance: browser, inputProps,
      onBrowserLog: ({ text }) => {
        if (text.startsWith(REPORT)) seen = JSON.parse(text.slice(REPORT.length)) as Seen;
      },
    });
    if (how.report && seen?.f !== frame) throw new Error("the page did not say what it drew");
    return seen;
  };
  const shown = new Map<string, number[]>(); // photo: the lines it is seen in
  // The words of a line over its photos, in the still and just before they clear.
  const overPhotos = async (first: Seen, last: number) => {
    const tmp = mkdtempSync(join(tmpdir(), "over-"));
    try {
      const end = last > first.f ? (await still(last, join(tmp, "end.png"), { report: true }))! : first, hard = new Set<string>();
      for (const at of end === first ? [first] : [first, end]) {
        if (!at.photos.length) continue;
        await still(at.f, join(tmp, "bare.png"), { bare: true });
        // Words still fading in are judged at the end, when they are there.
        const texts = at.texts.map((t) => {
          const later = at === end ? undefined : end.texts.find((u) => u.text === t.text);
          return { ...t, inks: t.inks?.filter((ink, i) => !((later?.inks?.[i]?.colour[3] ?? 0) > ink.colour[3] + 0.01)) };
        });
        for (const h of hardToRead(texts, pixelsOf(join(tmp, "bare.png"), WIDTH, HEIGHT))) hard.add(h);
      }
      return [...hard];
    } finally {
      rmSync(tmp, { recursive: true });
    }
  };
  const draw = async (n: number) => {
    const next = starts[n] ?? storyFrames(times);
    if (strip) {
      const tmp = mkdtempSync(join(tmpdir(), "strip-"));
      const began = Date.now();
      let count = 0;
      await renderFrames({
        composition, serveUrl, puppeteerInstance: browser, outputDir: tmp, inputProps: { stills: true }, imageFormat: "jpeg", jpegQuality: 85, scale: 0.3, concurrency: 2,
        frameRange: [starts[n - 1], next - 1], everyNthFrame: 20, onStart: () => undefined, onFrameUpdate: () => void count++, imageSequencePattern: "[frame].[ext]",
      });
      execFileSync("ffmpeg", ["-v", "error", "-y", "-pattern_type", "glob", "-i", join(tmp, "*.jpeg"), "-vf", "tile=8x3:padding=8:color=white", "-frames:v", "1", "-update", "1", join(dir, `strip-${n}.jpg`)]);
      rmSync(tmp, { recursive: true });
      console.log(`${n}. ${count} stills, one every 1/3 s, ${((Date.now() - began) / count / 1000).toFixed(2)} s each`);
      return;
    }
    const frame = Math.round(starts[n - 1] + (next - starts[n - 1]) * 0.8); // late enough that the scene has settled
    const seen = (await still(frame, join(dir, `${n}.png`), { report: true }))!;
    console.log(`${n}. ${(frame / 60).toFixed(1)}s  ${t.story.lines[n - 1].caption}${seen.photos.map((p) => `\n     photo ${p}: "${t.photos![p].title}"${t.photos![p].people ? ", shows people who can be recognised" : ""}`).join("")}`);
    for (const p of seen.photos) shown.set(p, [...(shown.get(p) ?? []), n]);
    if (seen.photos.length) for (const h of await overPhotos(seen, next - 1 - sec(0.25))) failed.push(`${n}. ${h}`);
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
  const onFile = Object.entries(t.photos ?? {});
  if (onFile.length) {
    writeFileSync(join(dir, "credits.txt"), onFile.flatMap(([, p]) => creditLine(p) ?? []).map((c) => `${c}\n`).join(""));
    console.log(`credits for the post: ${join(dir, "credits.txt")}\nDoes each photo really show what its line says? Only a person can tell.`);
    const unseen = onFile.filter(([name]) => !shown.has(name)).map(([name]) => name);
    if (!strip && !only.length && unseen.length) console.log(`on file but in none of these stills: ${unseen.join(", ")}. If the story does not use one, take it out of topics/${slug}/photos.json, or it is credited all the same`);
  }
  for (const f of failed) console.error(`FAIL ${f}`);
  process.exit(failed.length ? 1 : 0); // a stopped drawing may leave something open that would wait for ever
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
