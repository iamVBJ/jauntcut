// Puts the slides of a carousel in another order. The design is not touched: a slide keeps the number its picture has in slides.tsx
// (`art`, src/carousel/schema.ts), and its photos go by that number too. What is kept by place elsewhere moves along: its picture and the
// description of that, its searches, and what was said about its words. The pictures are out of date after it, and have to be made again:
// a picture can run on into the next one, and that is for the drawing and its check to show.
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Carousel } from "../../src/carousel/schema";
import { ALTS, altsOf } from "../alts";
import { checkCarousel } from "../carousel-rules";
import { lookedDir } from "../looked-at";
import { dayOf } from "../next-step";
import { plainProblem } from "../plain-words";
import { saveCarousel, topicDir, versionIn } from "./files";
import { type Post, postOf } from "./look-keep";
import { LOOK_KINDS } from "./look-jobs";
import { moveSearches, tornIn } from "./look-photos";
import { inTurn, writeWhole } from "./photo-list";
import { free } from "./stands";
import { approve, stateOf } from "./state";
import { type Ctx, type JobRecord, Refused, STEP, withPhotos } from "./types";
import { loadWords, moveOpen, resultOf } from "./words-keep";
import { lineOf, printOf, type Words } from "./words-shape";

export const LATE = "The slides changed after you opened the page. Reload it and try again";
// By new place: which place each slide had before. The cover and the last slide stay where they are.
export const isOrder = (order: unknown, count: number): order is number[] =>
  Array.isArray(order) && order.length === count && new Set(order).size === count && order.every((n) => Number.isInteger(n) && n >= 1 && n <= count) && order[0] === 1 && order[count - 1] === count;
export const ordered = (c: Carousel, arts: number[], order: number[]): Carousel => ({ ...c, slides: order.map((was, i) => {
  const { art: _, ...slide } = c.slides[was - 1], art = arts[was - 1];
  return art === i + 1 ? slide : { ...slide, art };
}) });
// What an order makes wrong that was right before, such as the days of a trip. Each slide goes by the place it had.
export const orderFaults = (c: Carousel, next: Carousel, order: number[], today: string): string[] => {
  const before = new Set(checkCarousel(c, today, "apart").problems);
  return checkCarousel(next, today, "apart").problems.filter((p) => !before.has(p.replace(/^slide (\d+)/, (_, n) => `slide ${order[Number(n) - 1]}`)));
};
// Photos that run over slides, which an order takes apart or turns round.
export const newlyTorn = (root: string, slug: string, p: Post, order: number[]) => {
  const before = new Set(tornIn(root, slug, p).map((t) => t.name));
  return tornIn(root, slug, { unit: p.unit, arts: order.map((n) => p.arts[n - 1]) }).filter((t) => !before.has(t.name));
};
// Work that broke off and goes by the places the slides had. Gone on with after a move, it would change another slide.
const byPlace = ({ kind, input }: JobRecord) => kind === "pick-photos" || (kind === "run" && !!input.then) || ((LOOK_KINDS as readonly string[]).includes(kind) && (kind !== "change-look" || Number(input.n) > 0));

// The pictures there are go with their slides, so that the page shows the right ones until they are made again. By way of a folder beside
// them, as two change places. They keep their dates, and stay out of date.
const movePictures = (dir: string, name: (n: number) => string, to: (n: number) => number, count: number) => {
  if (!existsSync(dir)) return;
  const there = new Set(readdirSync(dir)), moved = Array.from({ length: count }, (_, i) => i + 1).filter((n) => to(n) !== n && there.has(name(n))), aside = join(dir, ".moving");
  if (!moved.length) return;
  rmSync(aside, { recursive: true, force: true });
  mkdirSync(aside);
  for (const n of moved) renameSync(join(dir, name(n)), join(aside, name(n)));
  for (const n of moved) renameSync(join(aside, name(n)), join(dir, name(to(n))));
  rmSync(aside, { recursive: true, force: true });
};

// What waits for an answer goes by the slides as they are, so they stay until that is given. `of`: the slides it is asked for, or all.
// What broke off, or was for words that are gone, is over once they change: close(). Not async, as no job may begin between this and the writing.
export const notWaiting = (ctx: Ctx, slug: string, version: string, w: Words, of: (n: number) => boolean = () => true) => {
  const { memory } = ctx;
  free(ctx, slug);
  const asked = memory.jobs({ slug, kind: "change-line" }).filter((j) => !j.settled && of(lineOf(j) ?? 0));
  const waits = asked.find((j) => j.state === "done" && j.input.print === printOf(w, lineOf(j)!));
  if (waits) throw new Refused(`${lineOf(waits) ? `Slide ${lineOf(waits)}` : "The caption"} has a new text that waits for your answer. Accept or discard it in ${STEP.words} first`);
  const whole = memory.jobs({ slug, kind: "change-words", states: ["done"] }).find((j) => { const r = j.settled ? undefined : resultOf(j); return r && "part" in r && r.part === "all" && r.version === version; });
  if (whole) throw new Refused(`A whole new text waits for your answer. Accept or discard it in ${STEP.words} first`);
  const broken = memory.jobs({ slug, states: ["paused", "stopped", "failed"] }).filter((j) => !j.settled && byPlace(j)), paused = broken.find((j) => j.state === "paused");
  if (paused) throw new Refused(`“${paused.what}” is paused. Let it finish or stop it first`);
  return { broken, close: () => {
    for (const j of asked) memory.changeJob(j.id, { settled: true });
    for (const j of broken) memory.changeJob(j.id, { state: "stopped", settled: true, until: undefined, why: "Closed, because the slides changed places. Ask again" });
  } };
};

// `back`: to the order they once had, which was right then.
export const putInOrder = async (ctx: Ctx, slug: string, order: unknown, version: string, { back = false } = {}): Promise<{ say?: string }> => {
  const { root, memory, now } = ctx, before = await stateOf(memory, root, slug), p = await postOf(root, slug);
  if (p.kind !== "carousel") throw new Refused("Only the slides of a carousel can change places");
  if (versionIn(root, slug, "carousel.ts") !== version) throw new Refused(LATE);
  if (!isOrder(order, p.count)) throw new Refused(Array.isArray(order) && order.length === p.count ? "The cover stays first and the last slide stays last" : LATE);
  const to = (n: number) => order.indexOf(n) + 1, place = (n: number) => (n >= 1 && n <= p.count ? to(n) : n), moved = order.filter((was, i) => was !== i + 1);
  if (!moved.length) return {};
  const next = ordered(p.it, p.arts, order), faults = back ? [] : orderFaults(p.it, next, order, dayOf(now));
  if (faults.length) throw new Refused(`This order does not work: ${faults.map(plainProblem).join("; ")}`);
  const { w } = await loadWords(ctx, slug);
  const { broken, close } = notWaiting(ctx, slug, version, w, (n) => moved.includes(n)); // from here on nothing is waited for until all is written
  const alts = altsOf(root, slug), searches = moveSearches(root, slug, place), dir = join(root, "out", "carousels", slug);
  memory.together(() => {
    close();
    moveOpen(memory, slug, place);
    memory.moveEdits(slug, place);
    saveCarousel(root, slug, next, version); // last: if it can't be written, nothing has moved
  });
  if (alts) inTurn(root, () => writeWhole(join(topicDir(root, slug), ALTS), `${JSON.stringify(Object.fromEntries(Object.entries(alts).map(([n, x]) => [place(Number(n)), x])), null, 1)}\n`));
  searches();
  // Nobody's words and no photo is another one, so what was approved of them stays approved.
  const again = async (step: "words" | "photos") => approve(memory, root, slug, step, (await stateOf(memory, root, slug)).prints[step], now).catch((e) => { if (!(e instanceof Refused)) throw e; }); // then it is asked for on the page
  if (before.approved.includes("words")) await again("words");
  if (withPhotos(before.look) && before.approved.includes("photos")) await again("photos");
  movePictures(dir, (n) => `${n}.jpg`, to, p.count); // last, as they are made again anyway
  movePictures(join(root, lookedDir(slug)), (n) => `slide-${n}.jpg`, to, p.count);
  const torn = newlyTorn(root, slug, p, order)[0]?.at, says = [
    ...(torn ? [torn.every((n, i) => !i || Math.abs(n - torn[i - 1]) === 1) ? `The photo over slides ${[...torn].sort((a, b) => a - b).join(" and ")} is now the wrong way round. Check them` : `One photo ran over slides that are now apart: ${torn.join(" and ")}. Check them`] : []),
    ...(broken.length ? ["What was not finished before is closed. Ask for it again"] : []),
  ];
  return says.length ? { say: says.join(". ") } : {};
};
