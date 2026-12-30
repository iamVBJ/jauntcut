// Checks and exports a carousel. The guide is docs/carousels.md.
//   npm run carousel <slug> check   the words and facts only, nothing is drawn
//   npm run carousel <slug> look    every slide side by side, drawn even if a check fails
//   npm run carousel <slug>         the slides to post, only if every check passes
// Writes to out/carousels/<slug>/. Slides that were drawn and not exported go in its folder look, with what was wrong
// (looked-at.ts), so that they can be looked at. Exits 1 if anything is wrong.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { renderStill, selectComposition } from "@remotion/renderer";
import { type Carousel, HEIGHT, WIDTH } from "../src/carousel/schema";
import { type Drawn, REPORT } from "../src/carousel/words";
import { outsideFonts } from "../src/fonts";
import { DEVANAGARI } from "../src/language";
import { altsMissing, described, hasPhotos, notOfTheDrawing, tooLong } from "./alts";
import { checkCarousel, slideProblems } from "./carousel-rules";
import { startDrawing } from "./drawing";
import { jpegProblems } from "./jpeg";
import { crossedNotes, hardToRead, notMeasured, partsOf } from "./legible";
import { dropLooked, keepLooked, keepNoted } from "./looked-at";
import { sayNext } from "./next-step";
import { LONGEST_CAPTION, type Photo, photoProblems, withCredits } from "./photo-rules";
import { missingToDraw } from "./topic-files";
import { isAs, stillApproved } from "./wizard/approved";
import { printOfStill } from "./wizard/still-words";

(async () => {
  const words = process.argv.slice(2), as = words.find(isAs), [slug, mode = "export"] = words.filter((w) => w !== as); // as=<print>: from the screen
  if (!slug || !["check", "look", "export"].includes(mode)) throw new Error("usage: npm run carousel <slug> [check|look]");
  const began = new Date(); // a change made from here on may not be in the pictures
  const seen = await stillApproved(".", slug, as);
  const file = resolve("topics", slug, "carousel.ts");
  if (!existsSync(file)) throw new Error(`no topics/${slug}/carousel.ts`);
  const { carousel: c } = (await import(pathToFileURL(file).href)) as { carousel: Carousel };
  if (c.slug !== slug) throw new Error(`topics/${slug}/carousel.ts says its slug is ${c.slug}`);

  const now = new Date(), real = hasPhotos(".", slug);
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  const { problems, unsourced, own, estimates } = real ? checkCarousel(described(".", slug, c), today, "later") : checkCarousel(c, today);
  const list = (title: string, items: string[]) => items.length && console.log(`\n${title}: ${items.length}\n${items.map((s) => `  ${s}`).join("\n")}`);
  console.log(`${c.title}\n${c.slides.length} slides: ${c.slides.map((s) => s.kind).join(", ")}`);
  list("Backed by a source", c.facts.flatMap((f) => f.backs.map((b) => `"${b}"\n     ${f.checked}${f.lasting ? ", lasting" : ""}  ${f.url}`)));
  list("Our own, not claims", own);
  list("Travel times we worked out ourselves", estimates);
  list("No source, and no number (fine if it states no fact)", unsourced);

  const finish = async () => {
    console.log("");
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.log(`carousel ${mode}: ${problems.length} problems`);
    if (!problems.length) await sayNext(slug);
    process.exit(problems.length ? 1 : 0); // a stopped drawing may leave something open that would wait for ever
  };
  if (mode === "check") return finish();
  if (!c.slides.length) throw new Error(`${slug} has no slides yet: write them in topics/${slug}/carousel.ts, then: npm run carousel ${slug} check`);
  const missing = missingToDraw(slug, "carousel");
  if (missing) throw new Error(missing);
  const dir = join("out", "carousels", slug);
  mkdirSync(dir, { recursive: true });
  // The last export goes first, so after a failed one there are no old slides to post by mistake.
  if (mode === "export") for (const f of readdirSync(dir)) if (/^(\d+\.jpg|(caption|descriptions|sources)\.txt)$/.test(f)) rmSync(join(dir, f));
  if (mode === "export" && problems.length) return finish(); // nothing to draw yet

  execFileSync("npx", ["tsx", "scripts/topics.ts"]);
  const tmp = mkdtempSync(join(dir, ".drawing-"));
  const photosFile = join("topics", slug, "photos.json");
  const onFile = existsSync(photosFile) ? (JSON.parse(readFileSync(photosFile, "utf8")) as Record<string, Photo>) : {};
  const used = new Set<string>();
  const skipped: string[] = [], notes: string[] = [], foreign: string[] = [], drawn: { n: number; file: string }[] = [];
  const drawing = await startDrawing(slug), { serveUrl } = drawing.on, browser = await drawing.open();
  try {
    const composition = await selectComposition({ serveUrl, id: `${slug}-carousel`, inputProps: {}, puppeteerInstance: browser });
    for (let n = 1; n <= c.slides.length; n++) {
      const reports: (Drawn & { n: number })[] = [], errors: string[] = [];
      const output = join(tmp, `${n}.jpg`);
      try {
        await renderStill({
          composition, serveUrl, output, frame: n - 1, puppeteerInstance: browser, imageFormat: "jpeg", jpegQuality: 92, overwrite: true, logLevel: "error",
          onBrowserLog: ({ text, type }) => {
            if (text.startsWith(REPORT)) reports.push(JSON.parse(text.slice(REPORT.length)));
            else if (type === "error") errors.push(text.split("\n")[0]);
          },
        });
        drawn.push({ n, file: output });
      } catch (e) {
        errors.push((e as Error).message.split("\n")[0]);
      }
      const measured = reports.filter((r) => r.n === n).at(-1);
      for (const p of [...errors, ...slideProblems(c, n, measured), ...(existsSync(output) ? jpegProblems(readFileSync(output)) : [])]) problems.push(`slide ${n}: ${p}`);
      const photos = photoProblems(slug, measured?.photos ?? [], onFile);
      for (const p of photos.problems) problems.push(`slide ${n}: ${p}`);
      for (const p of photos.used) used.add(p);
      if (measured) {
        const [ground, letters] = await Promise.all((["ground", "letters"] as const).map(async (part) => {
          const file = join(tmp, `${n}-${part}.png`);
          await renderStill({ composition: { ...composition, props: { part } }, serveUrl, output: file, frame: n - 1, puppeteerInstance: browser, imageFormat: "png", inputProps: { part }, logLevel: "error" });
          return file;
        }));
        if (existsSync(output)) {
          const parts = partsOf(output, ground, letters, WIDTH, HEIGHT);
          for (const hard of hardToRead(measured.texts, parts)) problems.push(`slide ${n}: ${hard}`);
          for (const note of crossedNotes(measured.texts, parts)) notes.push(`slide ${n}: ${note}`);
        }
        for (const s of notMeasured(measured.texts)) skipped.push(`slide ${n}: ${s}`);
      }
      for (const t of measured?.texts ?? []) {
        const others = outsideFonts(t.text.trim()).filter((ch) => !c.language || !DEVANAGARI.test(ch)); // those are judged above
        if (others.length) foreign.push(`slide ${n}: ${others.join(" ")} in "${t.text.trim()}"`);
      }
    }
    keepNoted(dir, notes, began);
    for (const note of notes) console.log(`NOTE  ${note}`);
    list("Not measured: a word marked loose is not checked for size or place either", skipped);
    list("Photos: does each really show what the slide says?", [...used].map((name) => `${name}: ${onFile[name].from === "own" ? "your own" : `"${onFile[name].title}", ${onFile[name].licence}`}${onFile[name].people ? ", shows people who can be recognised" : ""}`));
    const caption = withCredits(c.caption, [...used].map((name) => onFile[name]));
    if (caption !== c.caption && caption.length > LONGEST_CAPTION) problems.push(tooLong(caption.length, LONGEST_CAPTION));
    // With `as` the descriptions were approved with these pictures, so only that there is one is asked.
    if (real) problems.push(...altsMissing(".", slug, c, as ? undefined : (n) => drawn.flatMap((d) => (d.n === n ? [printOfStill(d.file)] : []))[0]));
    list("Letters our fonts don't have, drawn in this Mac's own", foreign);
    if (drawn.length) {
      const inputs = drawn.flatMap((d) => ["-i", d.file]);
      const [w, h, gap] = [540, 675, 12], across = Math.min(5, drawn.length);
      const at = drawn.map((_, i) => `${(i % across) * (w + gap)}_${Math.floor(i / across) * (h + gap)}`).join("|");
      const small = drawn.map((_, i) => `[${i}]scale=${w}:${h}[s${i}]`).join(";");
      const sheet = drawn.length > 1 ? `${small};${drawn.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${drawn.length}:layout=${at}:fill=white` : `[0]scale=${w}:${h}`;
      execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", sheet, "-frames:v", "1", "-update", "1", "-q:v", "3", join(dir, "look.jpg")]);
      utimesSync(join(dir, "look.jpg"), began, began);
      console.log(`\n${join(dir, "look.jpg")}`);
    }
    if (mode === "export" && !problems.length) {
      await stillApproved(".", slug, as, seen); // or what was drawn may be of a change made meanwhile
      drawn.forEach(({ n, file: f }) => (utimesSync(f, began, began), renameSync(f, join(dir, `${n}.jpg`))));
      writeFileSync(join(dir, "caption.txt"), `${caption}\n`);
      writeFileSync(join(dir, "descriptions.txt"), described(".", slug, c).slides.map((s, i) => `${i + 1}. ${s.alt}\n`).join(""));
      writeFileSync(join(dir, "sources.txt"), c.facts.map((f) => `${f.backs.join(" / ")}\n  ${f.url} (${f.checked})\n`).join(""));
      dropLooked(slug);
      console.log(`${dir}: ${drawn.length} slides, caption.txt, descriptions.txt, sources.txt`);
    } else if (drawn.length) keepLooked(".", slug, tmp, drawn, problems.filter((p) => !notOfTheDrawing(p)), began);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await browser.close({ silent: true }).catch(() => undefined);
  }
  await finish();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
