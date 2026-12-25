// Checks and exports a carousel. The guide is docs/carousels.md.
//   npm run carousel <slug> check   the words and facts only, nothing is drawn
//   npm run carousel <slug> look    every slide side by side, drawn even if a check fails
//   npm run carousel <slug>         the slides to post, only if every check passes
// Writes to out/carousels/<slug>/. Exits 1 if anything is wrong.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";
import { type Carousel, HEIGHT, WIDTH } from "../src/carousel/schema";
import { type Drawn, type DrawnText, REPORT } from "../src/carousel/words";
import { outsideFonts } from "../src/fonts";
import { makeBundle } from "./bundle";
import { checkCarousel, slideProblems } from "./carousel-rules";
import { jpegProblems } from "./jpeg";
import { creditLine, lostPart, type Photo, photoProblems, readable, type RGB } from "./photo-rules";

type Edges = DrawnText["boxes"][number];
// The colours of a slide drawn without its letters, where a line of them stands.
const behind = (pixels: Buffer, { left, top, right, bottom }: Edges): RGB[] => {
  const found: RGB[] = [], rise = (bottom - top) * 0.2; // empty space above and below the letters
  for (let y = Math.max(0, Math.round(top + rise)); y < Math.min(HEIGHT, bottom - rise); y += 3)
    for (let x = Math.max(0, Math.round(left)); x < Math.min(WIDTH, right); x += 3) found.push([...pixels.subarray((y * WIDTH + x) * 3, (y * WIDTH + x) * 3 + 3)] as RGB);
  return found;
};

(async () => {
  const [slug, mode = "export"] = process.argv.slice(2);
  if (!slug || !["check", "look", "export"].includes(mode)) throw new Error("usage: npm run carousel <slug> [check|look]");
  const file = resolve("topics", slug, "carousel.ts");
  if (!existsSync(file)) throw new Error(`no topics/${slug}/carousel.ts`);
  const { carousel: c } = (await import(pathToFileURL(file).href)) as { carousel: Carousel };
  if (c.slug !== slug) throw new Error(`topics/${slug}/carousel.ts says its slug is ${c.slug}`);

  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
  const { problems, unsourced, own, estimates } = checkCarousel(c, today);
  const list = (title: string, items: string[]) => items.length && console.log(`\n${title}: ${items.length}\n${items.map((s) => `  ${s}`).join("\n")}`);
  console.log(`${c.title}\n${c.slides.length} slides: ${c.slides.map((s) => s.kind).join(", ")}`);
  list("Backed by a source", c.facts.flatMap((f) => f.backs.map((b) => `"${b}"\n     ${f.checked}${f.lasting ? ", lasting" : ""}  ${f.url}`)));
  list("Our own, not claims", own);
  list("Travel times we worked out ourselves", estimates);
  list("No source, and no number (fine if it states no fact)", unsourced);

  const finish = () => {
    console.log("");
    for (const p of problems) console.error(`FAIL  ${p}`);
    console.log(`carousel ${mode}: ${problems.length} problems`);
    process.exit(problems.length ? 1 : 0); // a stopped drawing may leave something open that would wait for ever
  };
  if (mode === "check") return finish();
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
  const loose: string[] = [], foreign: string[] = [], drawn: string[] = [];
  const serveUrl = await makeBundle();
  const browser = await openBrowser("chrome");
  try {
    const composition = await selectComposition({ serveUrl, id: `${slug}-carousel`, inputProps: {}, puppeteerInstance: browser });
    const bare = await selectComposition({ serveUrl, id: `${slug}-carousel`, inputProps: { bare: true }, puppeteerInstance: browser });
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
        drawn.push(output);
      } catch (e) {
        errors.push((e as Error).message.split("\n")[0]);
      }
      const measured = reports.filter((r) => r.n === n).at(-1);
      for (const p of [...errors, ...slideProblems(c, n, measured), ...(existsSync(output) ? jpegProblems(readFileSync(output)) : [])]) problems.push(`slide ${n}: ${p}`);
      const photos = photoProblems(slug, measured?.photos ?? [], onFile);
      for (const p of photos.problems) problems.push(`slide ${n}: ${p}`);
      for (const p of photos.used) used.add(p);
      if (measured) {
        // Drawn once more without its letters, to see what is behind them.
        const under = join(tmp, `${n}-bare.png`);
        await renderStill({ composition: bare, serveUrl, output: under, frame: n - 1, puppeteerInstance: browser, imageFormat: "png", inputProps: { bare: true }, logLevel: "error" });
        const pixels = execFileSync("ffmpeg", ["-v", "error", "-i", under, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: WIDTH * HEIGHT * 4 });
        if (pixels.length !== WIDTH * HEIGHT * 3) throw new Error(`slide ${n} without its letters is the wrong size`);
        for (const t of measured.texts) {
          if (t.hidden || t.loose) continue;
          for (const { colour: [r, g, b, solid], size, boxes } of t.inks ?? []) {
            // A letter is about half as wide as it is tall.
            const letters = boxes.flatMap((box) => {
              const count = Math.max(1, Math.round((box.right - box.left) / (size / 2))), wide = (box.right - box.left) / count;
              return Array.from({ length: count }, (_, i) => behind(pixels, { ...box, left: box.left + i * wide, right: box.left + (i + 1) * wide }));
            });
            const hard = readable([r, g, b], letters.flat(), size, solid) ?? lostPart([r, g, b], letters, size, solid);
            if (hard) problems.push(`slide ${n}: "${t.text.trim()}" ${hard}`);
          }
        }
      }
      for (const t of measured?.texts ?? []) {
        if (t.loose) loose.push(`slide ${n}: ${t.text.trim()}`);
        const others = outsideFonts(t.text.trim());
        if (others.length) foreign.push(`slide ${n}: ${others.join(" ")} in "${t.text.trim()}"`);
      }
    }
    list("Marked loose, so not checked for size, place or being readable", loose);
    list("Photos: does each really show what the slide says?", [...used].map((name) => `${name}: ${onFile[name].from === "own" ? "your own" : `"${onFile[name].title}", ${onFile[name].licence}`}${onFile[name].people ? ", shows people who can be recognised" : ""}`));
    const credits = [...used].flatMap((name) => creditLine(onFile[name]) ?? []);
    const caption = credits.length ? `${c.caption}\n\nPhotos:\n${credits.join("\n")}` : c.caption;
    if (credits.length && caption.length > 2200) problems.push(`the caption is ${caption.length} letters with its photo credits, 2200 at most`);
    list("Letters our fonts don't have, drawn in this Mac's own", foreign);
    if (drawn.length) {
      const inputs = drawn.flatMap((f) => ["-i", f]);
      const [w, h, gap] = [540, 675, 12], across = Math.min(5, drawn.length);
      const at = drawn.map((_, i) => `${(i % across) * (w + gap)}_${Math.floor(i / across) * (h + gap)}`).join("|");
      const small = drawn.map((_, i) => `[${i}]scale=${w}:${h}[s${i}]`).join(";");
      const sheet = drawn.length > 1 ? `${small};${drawn.map((_, i) => `[s${i}]`).join("")}xstack=inputs=${drawn.length}:layout=${at}:fill=white` : `[0]scale=${w}:${h}`;
      execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", sheet, "-frames:v", "1", "-update", "1", "-q:v", "3", join(dir, "look.jpg")]);
      console.log(`\n${join(dir, "look.jpg")}`);
    }
    if (mode === "export") {
      if (!problems.length) {
        drawn.forEach((f, i) => renameSync(f, join(dir, `${i + 1}.jpg`)));
        writeFileSync(join(dir, "caption.txt"), `${caption}\n`);
        writeFileSync(join(dir, "descriptions.txt"), c.slides.map((s, i) => `${i + 1}. ${s.alt}\n`).join(""));
        writeFileSync(join(dir, "sources.txt"), c.facts.map((f) => `${f.backs.join(" / ")}\n  ${f.url} (${f.checked})\n`).join(""));
        console.log(`${dir}: ${drawn.length} slides, caption.txt, descriptions.txt, sources.txt`);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    await browser.close({ silent: true }).catch(() => undefined);
  }
  finish();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
