// Draws one still per line of a story: the way to look at a design without rendering video.
//   npm run frames <slug>          every line
//   npm run frames <slug> 3 5      only these lines
//   npm run frames <slug> first 6  the first six, or all if there are fewer
//   npm run frames <slug> strip    small stills three times a second, to judge the movement
//   npm run frames <slug> strip 5  the same, for one line
// Works before the voice is recorded: the times are then estimated from the words, and it says so.
// A line whose words leave the safe area is reported, the rest are still drawn, and it exits 1. So is
// one whose words can't be read, over a photo or a drawing, in the still, at the end of the line, or for
// half a second in between. That is measured every half second.
// A number that is only drawn, not said, needs a source that `shows` it, in story.ts.
// Writes out/stories/<slug>/<n>.png at full size, or strip-<n>.jpg, and
// credits.txt with the credit of every photo, and of borders on a map, to go under the post. When every line was drawn and nothing
// failed it leaves checked.txt, which `npm run status` goes by; anything that fails takes it away. What failed
// when every line was asked for is kept in failed.txt, for `npm run app` to show. words.json says where the words
// stood in each still and whether they lie across something drawn, for wizard/look-near.ts. Nothing fails by it.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import type { DrawnText } from "../src/carousel/words";
import { HEIGHT, WIDTH } from "../src/lib";
import type { Part } from "../src/measure";
import { creditLines } from "../src/photos";
import { borderCredits, bordersWrong, disputeProblems } from "../src/story/borders";
import { sec } from "../src/story/motion";
import { lineStarts, REPORT, storyFrames, voiceOf } from "../src/story/StoryReel";
import { stories } from "../src/topics.generated";
import { STORY_GL } from "./bundle";
import { startDrawing } from "./drawing";
import { acrossIn, allHardIn, crossedNotes, momentsIn, overTime, partsOf } from "./legible";
import { keepNoted } from "./looked-at";
import { drawMoments } from "./moments";
import { sayNext } from "./next-step";
import { onlyDrawn, shownWrong } from "./script-rules";
import { missingToDraw } from "./topic-files";
import { keepAcross, keepWords } from "./wizard/still-words";

(async () => {
  const [slug, ...rest] = process.argv.slice(2), began = new Date();
  const strip = rest[0] === "strip";
  const only = strip ? rest.slice(1) : rest;
  const t = stories.find((s) => s.story.slug === slug);
  if (!t) throw new Error(slug ? (missingToDraw(slug, "story") ?? `topics/${slug}/story.ts says another slug`) : "usage: npm run frames <slug> [lines | first 6 | strip]");
  if (!t.story.lines.length) throw new Error(`${slug} has no lines yet: write them in topics/${slug}/story.ts, then: npm run script ${slug}`);
  const stale = bordersWrong(t.story, t.borders);
  if (stale) throw new Error(stale);
  const { lines: times, estimated } = voiceOf(t);
  const starts = lineStarts(times), all = starts.map((_, i) => i + 1);
  if (only[0] === "first" && !(Number(only[1]) >= 1)) throw new Error("first how many? npm run frames <slug> first 6");
  const lines = only[0] === "first" ? all.slice(0, Number(only[1])) : only.length ? only.map(Number) : all;
  const bad = lines.filter((n) => !(n >= 1 && n <= starts.length));
  if (bad.length) throw new Error(`no line ${bad.join(", ")}: the story has ${starts.length}`);
  console.log(`${slug}: ${starts.length} lines, ${estimated ? `about ${Math.round(storyFrames(times) / 60)} s. ESTIMATED TIMES: ${estimated}. Look at the stills again once it is recorded` : `${(storyFrames(times) / 60).toFixed(1)} s`}`);
  const dir = join("out/stories", slug);
  mkdirSync(dir, { recursive: true });
  const drawing = await startDrawing(slug), { serveUrl } = drawing.on;
  let browser = await drawing.open(STORY_GL);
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
  const still = async (frame: number, output: string, how: { part?: Part; report?: boolean }): Promise<Seen | undefined> => {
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
  const skipped = new Set<string>();
  const brief: string[] = [], notes: string[] = []; // notes: what may be meant, on the still
  const drawn = new Map<number, Set<string>>(); // line: all the words that were on the screen
  // The same frames of a line, one every half second, drawn in one go.
  const passes = (frames: number[], tmp: string, part?: Part) => drawMoments({ composition, serveUrl, browser, inputProps: { stills: true }, report: REPORT }, frames, tmp, part);
  // Whether the words of a line can be read, from its start until just before they clear.
  const unreadable = async (n: number, first: Seen, start: number, last: number) => {
    const tmp = mkdtempSync(join(tmpdir(), "over-"));
    try {
      const ground = join(tmp, "ground.png"), letters = join(tmp, "letters.png"), between = momentsIn(start, last);
      await Promise.all([still(first.f, ground, { part: "ground" }), still(first.f, letters, { part: "letters" })]);
      keepAcross(dir, n, () => (first.photos.length ? "photo" : acrossIn(first.texts, partsOf(join(dir, `${n}.png`), ground, letters, WIDTH, HEIGHT))));
      const moments = [{ f: first.f, texts: first.texts, must: true, files: [join(dir, `${n}.png`), ground, letters] }];
      if (between.length) {
        const [whole, under, alone] = await Promise.all([passes(between, tmp), passes(between, tmp, "ground"), passes(between, tmp, "letters")]);
        between.forEach((f, i) => {
          const texts = whole.texts.get(f)!;
          if (f !== first.f) moments.push({ f, texts, must: f === last, files: [whole.files[i], under.files[i], alone.files[i]] });
        });
      }
      moments.sort((a, b) => a.f - b.f);
      drawn.set(n, new Set(moments.flatMap((m) => m.texts.filter((x) => !x.hidden && !x.counting).map((x) => x.text))));
      const said = overTime(moments, (texts, i) => {
        const [whole, under, alone] = moments[i].files;
        const parts = partsOf(whole, under, alone, WIDTH, HEIGHT);
        if (moments[i].f === first.f) for (const note of crossedNotes(first.texts, parts)) notes.push(`${n}. ${note}`);
        return allHardIn(texts, parts);
      });
      for (const s of said.skipped) skipped.add(`${n}. ${s}`);
      for (const s of said.brief) brief.push(`${n}. ${s}`);
      return said.fails;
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
    keepWords(dir, n, seen.texts);
    console.log(`${n}. ${(frame / 60).toFixed(1)}s  ${t.story.lines[n - 1].caption}${seen.photos.map((p) => `\n     photo ${p}: "${t.photos![p].title}"${t.photos![p].people ? ", shows people who can be recognised" : ""}`).join("")}`);
    for (const p of seen.photos) shown.set(p, [...(shown.get(p) ?? []), n]);
    for (const h of await unreadable(n, seen, starts[n - 1], next - 1 - sec(0.25))) failed.push(`${n}. ${h}`);
    const numbers = new Set([...drawn.get(n)!].flatMap((words) => onlyDrawn(words, t.story)));
    if (numbers.size) failed.push(`${n}. ${[...numbers].map((x) => `"${x}"`).join(", ")} ${numbers.size > 1 ? "are" : "is"} only drawn, not said, and no source shows ${numbers.size > 1 ? "them" : "it"}: add the words to the \`shows\` of a source in story.ts. (One still counting up to the real number can be marked data-counting; <Counter> does that itself.)`);
  };
  for (const n of lines) {
    try {
      await draw(n);
    } catch (e) {
      failed.push(`${n}. ${(e as Error).message.split("\n")[0]}`);
      // A stopped drawing can take its browser with it, so the next line gets a new one.
      await browser.close({ silent: true }).catch(() => undefined);
      browser = await drawing.open(STORY_GL);
    }
  }
  await browser.close({ silent: true });
  // Only once every line was drawn whole can it be said that a source shows something that is not there.
  if (drawn.size === starts.length) failed.push(...shownWrong(t.story, [...drawn.values()].flatMap((d) => [...d])), ...disputeProblems(t.story, t.borders, [...drawn.values()].map((d) => [...d])));
  else if (!strip) {
    if (t.story.sources.some((s) => s.shows?.length)) console.log("not every line was drawn, so whether each source's `shows` is on the screen was not checked");
    if (t.borders) console.log("not every line was drawn, so whether a disputed border is told on the picture was not checked");
  }
  const onFile = Object.entries(t.photos ?? {});
  const credits = [...creditLines(onFile.map(([, p]) => p)), ...(t.borders ? borderCredits(t.borders) : [])];
  if (credits.length || onFile.length) writeFileSync(join(dir, "credits.txt"), credits.map((c) => `${c}\n`).join(""));
  else rmSync(join(dir, "credits.txt"), { force: true }); // of photos or borders it had before
  if (t.borders) console.log(`its map has borders, so the words for under the post say how they are drawn: ${join(dir, "credits.txt")}`);
  if (onFile.length) {
    console.log(`credits for the post: ${join(dir, "credits.txt")}\nDoes each photo really show what its line says? Only a person can tell.`);
    const unseen = onFile.filter(([name]) => !shown.has(name)).map(([name]) => name);
    if (!strip && !only.length && unseen.length) console.log(`on file but in none of these stills: ${unseen.join(", ")}. If the story does not use one, take it out of topics/${slug}/photos.json, or it is credited all the same`);
  }
  if (brief.length) console.log(`\nFor a moment: ${brief.length}, hard to read at a single half second. Look whether it matters\n${brief.map((s) => `  ${s}`).join("\n")}`);
  if (skipped.size) console.log(`\nNot measured: ${skipped.size}\n${[...skipped].map((s) => `  ${s}`).join("\n")}`);
  for (const note of notes) console.log(`NOTE ${note}`);
  for (const f of failed) console.error(`FAIL ${f}`);
  const note = join(dir, "checked.txt"), wrong = join(dir, "failed.txt");
  if (!strip && !only.length) {
    rmSync(wrong, { force: true });
    keepNoted(dir, notes, began);
    if (failed.length) {
      writeFileSync(wrong, failed.map((f) => `${f.replace(/\s*\n\s*/g, " ")}\n`).join(""));
      utimesSync(wrong, began, began);
    }
  }
  if (failed.length) rmSync(note, { force: true });
  else {
    if (drawn.size === starts.length) {
      writeFileSync(note, `every line was drawn and passed, begun ${began.toISOString()}\n`);
      utimesSync(note, began, began); // a file changed while it was drawing is newer, so it is not covered
    }
    await sayNext(slug);
  }
  process.exit(failed.length ? 1 : 0); // a stopped drawing may leave something open that would wait for ever
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
