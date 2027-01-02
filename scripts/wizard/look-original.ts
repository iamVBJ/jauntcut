// The slides of a carousel as they were when they were finished, kept beside its designs in .cache/designs/<post>/original/, and brought back
// by Reset: their words, order, photos and design. It is kept right before the first change that is asked for after a wholly new design, so
// looking at a page writes nothing. One that is there stays until there is another new design.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { artsOf, type Carousel } from "../../src/carousel/schema";
import { Files, versionOf } from "../mcp-files";
import type { Memory } from "../memory";
import { readJson } from "../topic-files";
import { carouselAt, loadCarousel, saveCarousel, topicDir, versionIn, wizardKind } from "./files";
import { LOOK_KINDS } from "./look-jobs";
import { coverFor, keepDesign, postOf, standing } from "./look-keep";
import { LATE, notWaiting, putInOrder } from "./look-order";
import { photoFile } from "./look-photos";
import { inTurn, writeWhole } from "./photo-list";
import { free } from "./stands";
import { approve, stateOf } from "./state";
import { type Ctx, type JobRecord, Refused } from "./types";
import { loadWords, SAID_NO } from "./words-keep";

const WORDS = "carousel.ts", DESIGN = "slides.tsx", OTHERS = ["photos.json", "map.json", "borders.json"]; // these may be missing, and are then missing in the original too
const STEPS = ["words", "photos"] as const;
const ABOUT = z.object({ made: z.string(), job: z.number().optional(), open: z.array(z.object({ text: z.string(), why: z.string(), agreed: z.boolean() })), pictures: z.record(z.string(), z.string()).optional(), approved: z.object({ words: z.string().optional(), photos: z.string().optional() }) });
const dirOf = (root: string, slug: string) => join(root, ".cache", "designs", slug, "original");
const read = (dir: string, file: string) => (existsSync(join(dir, file)) ? readFileSync(join(dir, file), "utf8") : undefined);
const isLook = (j: JobRecord) => (LOOK_KINDS as readonly string[]).includes(j.kind);
const newest = (memory: Memory, slug: string) => memory.jobs({ slug, kind: "design", states: ["done"] }).reduce<number | undefined>((n, j) => Math.max(n ?? 0, j.id), undefined);

const aboutOf = (root: string, memory: Memory, slug: string) => {
  const dir = dirOf(root, slug);
  try {
    const a = existsSync(join(dir, "about.json")) ? ABOUT.safeParse(readJson(join(dir, "about.json"))).data : undefined;
    return a && a.job === newest(memory, slug) ? a : undefined; // that of a design before this one is over
  } catch {
    return undefined;
  }
};
const wordsIn = (root: string, slug: string) => carouselAt(resolve(dirOf(root, slug), WORDS));
// By what they say: the same words written down in another way are the same, and so are those of a post that got another name.
const same = (a: Carousel, b: Carousel) => JSON.stringify(sorted({ ...a, slug: "" })) === JSON.stringify(sorted({ ...b, slug: "" }));
const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])) : x);

export type Original = { it: Carousel; about: z.infer<typeof ABOUT>; words: boolean; files: string[]; caption: boolean }; // what is another now: its words or their order, and which files
export const originalOf = async ({ root, memory }: Pick<Ctx, "root" | "memory">, slug: string): Promise<Original | undefined> => {
  const about = aboutOf(root, memory, slug), dir = dirOf(root, slug);
  if (!about) return undefined;
  try {
    const it = await wordsIn(root, slug), now = await loadCarousel(root, slug);
    return { it, about, words: !same(it, now), caption: it.caption !== now.caption, files: [DESIGN, ...OTHERS].filter((f) => read(dir, f) !== read(topicDir(root, slug), f)) };
  } catch {
    return undefined; // it can't be opened, and so not brought back either
  }
};
export const differs = (o: Original | undefined): o is Original => !!o && (o.words || o.files.length > 0);

// Of all that Reset writes over, as the page shows it: a page from before any change of them can't undo it.
export const allPrint = (root: string, slug: string) => versionOf([WORDS, DESIGN, ...OTHERS].map((f) => read(topicDir(root, slug), f) ?? "-").join("\0"));
const printOfPicture = (root: string, slug: string, name: string) => createHash("sha256").update(readFileSync(photoFile(root, slug, name))).digest("hex").slice(0, 16);
const namesIn = (photos: string | undefined) => Object.keys(JSON.parse(photos ?? "{}") as object);

// Each photo by its picture, as its credit holds for that one only.
const picturesOf = (root: string, slug: string) => {
  try {
    return Object.fromEntries(namesIn(read(topicDir(root, slug), "photos.json")).filter((n) => existsSync(photoFile(root, slug, n))).map((n) => [n, printOfPicture(root, slug, n)]));
  } catch {
    return undefined; // a list that can't be read: Reset says so
  }
};
// Before anything is changed. While a design is being made its files are half of one and half of another, and nothing is kept.
export const keepOriginal = async ({ root, memory, now }: Ctx, slug: string): Promise<void> => {
  const topic = topicDir(root, slug);
  if (!existsSync(join(topic, DESIGN)) || !existsSync(join(topic, WORDS)) || wizardKind(root, slug) !== "carousel" || memory.jobs({ slug, states: ["going", "waiting"] }).some(isLook)) return;
  const had = aboutOf(root, memory, slug);
  if (had && differs(await originalOf({ root, memory }, slug))) return;
  const st = await stateOf(memory, root, slug), approved = Object.fromEntries(STEPS.filter((s) => st.approved.includes(s)).map((s) => [s, st.prints[s]]));
  const about = { made: had?.made ?? now.toISOString(), job: newest(memory, slug), open: memory.noSource(slug), approved, pictures: had ? had.pictures : picturesOf(root, slug) };
  const dir = dirOf(root, slug), part = `${dir}.part`;
  // Nothing was changed yet: only what was approved and agreed to since is noted.
  if (had) {
    if (JSON.stringify(had) !== JSON.stringify(ABOUT.parse(about)) && existsSync(dir)) writeWhole(join(dir, "about.json"), JSON.stringify(about, null, 1));
    return;
  }
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  for (const f of [WORDS, DESIGN, ...OTHERS]) if (existsSync(join(topic, f))) copyFileSync(join(topic, f), join(part, f));
  writeWhole(join(part, "about.json"), JSON.stringify(about, null, 1));
  rmSync(dir, { recursive: true, force: true });
  renameSync(part, dir); // in one step, so that a half one never counts
};

// Brings it back. What is there now stays among the designs, and its words among the copies that every saving leaves.
export const resetSlides = async (ctx: Ctx, slug: string, print: string): Promise<void> => {
  const { root, memory, now } = ctx, o = await originalOf(ctx, slug), topic = topicDir(root, slug), dir = dirOf(root, slug);
  if (allPrint(root, slug) !== print) throw new Refused(LATE);
  const version = versionIn(root, slug, WORDS)!;
  if (!o) throw new Refused("There is no original of these slides to go back to");
  if (!differs(o)) throw new Refused("These are the original slides already");
  let photos: string[];
  try {
    photos = namesIn(read(dir, "photos.json"));
  } catch {
    throw new Refused("The photos of the original slides can’t be read. Nothing was changed");
  }
  const gone = photos.filter((name) => !existsSync(photoFile(root, slug, name)));
  if (gone.length) throw new Refused(`The original slides need ${gone.length === 1 ? "a photo that is" : "photos that are"} no longer on this Mac: ${gone.join(", ")}. Nothing was changed`);
  const other = photos.filter((name) => o.about.pictures?.[name] && o.about.pictures[name] !== printOfPicture(root, slug, name));
  if (other.length) throw new Refused(`The original slides need a photo that was replaced since: ${other.join(", ")}. Nothing was changed`);
  const p = await postOf(root, slug), arts = artsOf(o.it.slides), order = arts.map((a) => p.arts.indexOf(a) + 1);
  const { w } = await loadWords(ctx, slug);
  notWaiting(ctx, slug, version, w);
  await keepDesign(root, slug, { why: "Before the slides were reset", now, picture: coverFor(root, slug, standing(root, slug, p)) });
  if (allPrint(root, slug) !== print) throw new Refused(LATE); // that took a moment
  notWaiting(ctx, slug, version, w).close();
  // First each slide goes back to its place, with all that is kept by place. Slides that are not the same ones any more stay where they are.
  if (arts.length === p.count && order.every((n) => n > 0) && order.some((n, i) => n !== i + 1)) await putInOrder(ctx, slug, order, version, { back: true });
  const files = new Files(root), put = (file: string) => {
    const was = read(dir, file);
    if (was === read(topic, file)) return;
    if (was !== undefined) return void files.write(slug, file, was, versionIn(root, slug, file));
    files.keep(slug, join(topic, file), file);
    rmSync(join(topic, file));
  };
  free(ctx, slug); // nothing is waited for from here until all is written
  put(DESIGN);
  inTurn(root, () => OTHERS.forEach(put));
  // A No that was given since, to words that come back, still holds.
  const its = JSON.stringify(o.it), denied = memory.noSource(slug).filter((l) => l.why === SAID_NO && !l.agreed && its.includes(JSON.stringify(l.text).slice(1, -1)));
  memory.together(() => {
    memory.keepNoSource(slug, [...o.about.open.filter((l) => !denied.some((d) => d.text === l.text)), ...denied].map(({ text, why }) => ({ text, why })));
    memory.agree(slug, o.about.open.filter((l) => l.agreed && !denied.some((d) => d.text === l.text)).map((l) => l.text));
    // What was asked of the design since went with it.
    for (const j of memory.jobs({ slug, states: ["done"] })) if (isLook(j) && Date.parse(j.ended ?? j.began) > Date.parse(o.about.made)) memory.changeJob(j.id, { settled: true, outcome: "refused" });
    // Last: as long as it is another, Reset can be pressed again. As it was written down, unless the post has another name since.
    if (o.words) { if (o.it.slug === slug) put(WORDS); else saveCarousel(root, slug, { ...o.it, slug }); }
  });
  // What was approved of these very words and photos is approved again. Not over a No: the yes from before it no longer counts.
  if (denied.length) memory.approve(slug, "words", "", now);
  for (const s of STEPS) {
    if (denied.length) break;
    const st = await stateOf(memory, root, slug), print = o.about.approved[s];
    if (print && !st.approved.includes(s) && st.prints[s] === print) await approve(memory, root, slug, s, print, now).catch((e) => { if (!(e instanceof Refused)) throw e; });
  }
};
