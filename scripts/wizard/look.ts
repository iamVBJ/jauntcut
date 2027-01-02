// Step 4, shown as Design. A post with real photos starts with those; then the design, which is looked at, changed and approved.
// Approve works out again itself whether the pictures are newer than all they were drawn from and passed every check.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { altProblems } from "../alts";
import { lookedFile } from "../looked-at";
import { Files } from "../mcp-files";
import { dayOf } from "../next-step";
import { plainProblem } from "../plain-words";
import { topicDir, versionIn, wizardKind } from "./files";
import { LOOK_KINDS, stopsOf } from "./look-jobs";
import { APPROVED, bringBack, captionRoom, coverFor, drawSteps, FILE, jobsBehind, keepDesign, keepTold, lookFaults, postOf, type Post, sheetFile, standing, toldOf, versionPicture } from "./look-keep";
import { addSearch, FIND, findsFor, forPhoto, keptPicture, NAME, nameFor, ownPicture, photoFile, photosOf, photosStand, placesOf, renamed, searchesFor, searchWords, smallOf, textOfDesign } from "./look-photos";
import { LATE, putInOrder } from "./look-order";
import { and, asked, cap, designBody, photosBody, WHAT } from "./look-view";
import { offeredOrder, ORDER } from "./order-job";
import { changeNumber } from "./series-number";
import { slidesBody } from "./slides-view";
import { free, notApproved, refuseFor, working } from "./stands";
import { approve, stateOf } from "./state";
import { type Action, type Body, type Ctx, type JobRecord, number, Refused, STEP, stepName, type StepModule, text, withPhotos } from "./types";

const read = async (ctx: Ctx, slug: string) => ({ st: await stateOf(ctx.memory, ctx.root, slug), p: await postOf(ctx.root, slug) });
const LONGEST = 2000, CHANGED = "The photos have changed. Reload the page";
const wishIn = (b: Body) => {
  const wish = typeof b.wish === "string" ? b.wish.trim() : "";
  if (wish.length > LONGEST) throw new Refused(`Your text is too long. The limit is ${LONGEST.toLocaleString("en-GB")} characters`);
  return wish;
};
const needsHelp = (ctx: Ctx) => {
  if (asked(ctx)) throw new Refused(`${asked(ctx)}. Connect it in Settings`);
};
const which = (b: Body, p: Post, name = "n") => {
  const n = number(b, name);
  if (n < 1 || n > p.count) throw new Refused(`${p.unit === "line" ? "Line" : "Slide"} ${n} does not exist. Reload the page`);
  if (b.art !== undefined && b.art !== p.arts[n - 1]) throw new Refused(LATE); // the page is from before the slides changed places
  return n;
};
// The photo steps only take part in a post that has photos, and only once the words are approved.
const forPhotos = async (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), { st, p } = await read(ctx, slug);
  if (!withPhotos(st.look)) throw new Refused("This post uses drawings, so it has no photos");
  refuseFor(notApproved(st, "words"));
  return { slug, st, p };
};
const forDesign = async (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), { st, p } = await read(ctx, slug);
  refuseFor(notApproved(st, "words", ...(withPhotos(st.look) ? ["photos" as const] : [])));
  return { slug, st, p };
};
const hasDesign = (ctx: Ctx, slug: string, p: Post) => {
  if (textOfDesign(ctx.root, slug, FILE[p.kind]) === undefined) throw new Refused("There is no design yet");
};
const whichPhoto = (b: Body, p: Post) => {
  const n = which(b, p);
  if (!forPhoto(p).includes(n)) throw new Refused(`Line ${n} has a drawing, so it can’t have a photo`);
  return n;
};
// The one it takes the place of, if it still has the same place.
const oldOf = (ctx: Ctx, slug: string, p: Post, n: number, b: Body) => {
  if (b.old === undefined) return undefined;
  const old = text(b, "old");
  if (!NAME.test(old) || !Object.hasOwn(photosOf(ctx.root, slug), old) || !placesOf(old, p).includes(n)) throw new Refused(CHANGED);
  return old;
};
const swapIn = (ctx: Ctx, slug: string, p: Post, n: number, old: string | undefined, take: (name: string) => string[]) => {
  const at = old ? placesOf(old, p) : [n];
  free(ctx, slug);
  return { job: ctx.runner.run([["photos", slug, ...take(nameFor(ctx.root, slug, p, at))], ...(old ? [["photos", slug, "drop", old]] : [])], { slug, what: WHAT.taking, heavy: false }) };
};
const ofLook = (j: JobRecord) => (LOOK_KINDS as readonly string[]).includes(j.kind);
// What came of it is kept. A wholly new design takes the place of all that was asked of the one before, but only now that there is one: asked for
// and then stopped, the one before is still in use.
const took = (ctx: Ctx, slug: string, j: JobRecord) => {
  ctx.memory.changeJob(j.id, { settled: true, outcome: "used" });
  if (j.kind === "design") for (const o of ctx.memory.jobs({ slug, states: ["done"] })) if (ofLook(o) && o.id < j.id && o.outcome === "used") ctx.memory.changeJob(o.id, { outcome: "overtaken" });
};
const settle = (ctx: Ctx, slug: string) => {
  for (const j of ctx.memory.jobs({ slug, states: ["done"] }).filter((x) => ofLook(x) && !x.settled).sort((a, b) => a.id - b.id)) took(ctx, slug, j);
};
// Going back to a design: what it was made with counts as kept again, what came after it as turned down, and what it doesn't stand on as replaced.
const wentBack = (ctx: Ctx, slug: string, n: number) => {
  const { kept, later, aside } = jobsBehind(ctx.root, slug, n, (id) => ctx.memory.job(id));
  for (const j of ctx.memory.jobs({ slug, states: ["done"] })) if (ofLook(j)) ctx.memory.changeJob(j.id, { settled: true, ...(kept.has(j.id) ? { outcome: "used" } : later.has(j.id) ? { outcome: "refused" } : aside.has(j.id) && j.outcome === "used" ? { outcome: "overtaken" } : {}) });
};
// What was broken off would go on with a design that is decided.
const closeLeft = (ctx: Ctx, slug: string) => {
  for (const j of ctx.memory.jobs({ slug, states: ["paused", "stopped", "failed"] })) if (!j.settled && (LOOK_KINDS as readonly string[]).includes(j.kind)) ctx.memory.changeJob(j.id, { state: "stopped", settled: true, until: undefined, why: `Closed, because you approved the design. To change it, ask for a change in the ${stepName("look", wizardKind(ctx.root, slug))} step` });
};
const think = (ctx: Ctx, slug: string, kind: (typeof LOOK_KINDS)[number], what: string, p: Post, input: Record<string, unknown>) => {
  free(ctx, slug);
  settle(ctx, slug);
  return { job: ctx.runner.think(kind, { slug, what, input: { ...input, version: versionIn(ctx.root, slug, FILE[p.kind]) } }) };
};
const change: (wishFor: (b: Body) => string) => Action = (wishFor) => async (ctx, b) => {
  const { slug, p } = await forDesign(ctx, b), n = b.n === undefined || Number(b.n) === 0 ? 0 : which(b, p), wish = wishFor(b);
  hasDesign(ctx, slug, p);
  needsHelp(ctx);
  return think(ctx, slug, "change-look", WHAT.changing, p, { n, wish });
};
const jobIn = (ctx: Ctx, slug: string, b: Body) => {
  const j = ctx.memory.job(number(b, "job"));
  if (!j || j.slug !== slug || !(LOOK_KINDS as readonly string[]).includes(j.kind) || j.state !== "done") throw new Refused("This change was already closed. Reload the page");
  return j;
};

export const lookStep: StepModule = {
  async page(ctx, { slug = "", query }) {
    const { st, p } = await read(ctx, slug), seen = { ctx, slug, st, p, busy: working(ctx, slug) };
    // The slides of a carousel are all on one page, from when they are designed. Until then it is as with a video: the photos, then the design.
    const made = p.kind === "carousel" && textOfDesign(ctx.root, slug, FILE[p.kind]) !== undefined, photos = withPhotos(st.look) && (query.get("show") === "photos" || (!made && !st.approved.includes("photos")));
    return { title: stepName("look", p.kind), body: photos ? photosBody(seen) : made ? await slidesBody(seen, query) : await designBody(seen) };
  },

  actions: {
    // ---- photos ----
    async find(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), all = forPhoto(p), whole = searchesFor(ctx.root, slug, 0), words = [...new Set(all.flatMap((n) => searchesFor(ctx.root, slug, n)))].filter((w) => !whole.includes(w)), stops = all.some((n) => stopsOf(p, n).length);
      if (!words.length && !whole.length && !stops) throw new Refused(`There are no search words yet. Open a ${p.unit} and type your own`);
      const without = photosStand(ctx.root, slug, p, forPhoto(p)).without;
      free(ctx, slug);
      return { job: ctx.runner.run([["photos", slug, "gather", ...(stops ? ["--stops"] : []), ...whole.flatMap((w) => ["--whole", w]), ...words]], { slug, what: WHAT.finding, heavy: false, evenIfFailed: true, ...(without.length && !asked(ctx) ? { then: { kind: "pick-photos", what: WHAT.picking, input: { ns: without } } } : {}) }) };
    },
    async pick(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), ns = photosStand(ctx.root, slug, p, forPhoto(p)).without;
      needsHelp(ctx);
      if (!ns.length) throw new Refused(`Every ${p.unit} already has a photo`);
      if (!ns.some((n) => findsFor(ctx.root, slug, n, stopsOf(p, n)).length)) throw new Refused(`No photos were found for these ${p.unit}s yet. Search first`);
      free(ctx, slug);
      return { job: ctx.runner.think("pick-photos", { slug, what: WHAT.picking, input: { ns } }) };
    },
    async search(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), n = whichPhoto(b, p), words = searchWords(text(b, "words"));
      free(ctx, slug);
      addSearch(ctx.root, slug, n, words);
      return { job: ctx.runner.run([["photos", slug, "gather", words]], { slug, what: WHAT.finding, heavy: false }) };
    },
    async swap(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), n = whichPhoto(b, p), id = text(b, "id"), old = oldOf(ctx, slug, p, n, b);
      if (!FIND.test(id) || !findsFor(ctx.root, slug, n, stopsOf(p, n)).some((f) => f.id === id)) throw new Refused(CHANGED);
      return swapIn(ctx, slug, p, n, old, (name) => ["take", id, name]);
    },
    async own(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), n = whichPhoto(b, p), old = oldOf(ctx, slug, p, n, b);
      if (b.picture !== undefined) free(ctx, slug); // before the last one that was sent is thrown away
      const path = ownPicture(b.picture === undefined ? text(b, "path") : keptPicture(ctx.root, slug, text(b, "picture")));
      return swapIn(ctx, slug, p, n, old, (name) => ["own", path, name]);
    },
    // Another photo for one slide, which the assistant chooses. Not the one there is, nor one that was there before and was not liked.
    async another(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), n = whichPhoto(b, p), old = oldOf(ctx, slug, p, n, b), ns = old ? placesOf(old, p) : [n], art = p.arts[n - 1];
      if (old && photosOf(ctx.root, slug)[old].from === "own") throw new Refused("This is your own photo. Choose another one with Replace the photo");
      needsHelp(ctx);
      const before = ctx.memory.jobs({ slug, kind: "pick-photos" }).filter((j) => j.input.art === art).flatMap((j) => (Array.isArray(j.input.not) ? j.input.not : []));
      free(ctx, slug);
      return { job: ctx.runner.think("pick-photos", { slug, what: WHAT.another, input: { ns, art, not: [...new Set([...before, ...(old ? [photosOf(ctx.root, slug)[old].id] : [])])] } }) };
    },
    async drop(ctx, b) {
      const { slug } = await forPhotos(ctx, b), name = text(b, "name");
      if (!NAME.test(name) || !Object.hasOwn(photosOf(ctx.root, slug), name)) throw new Refused("This photo is already removed");
      free(ctx, slug);
      return { job: ctx.runner.run([["photos", slug, "drop", name]], { slug, what: WHAT.removing, heavy: false }) };
    },
    async "approve-photos"(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), stand = photosStand(ctx.root, slug, p, forPhoto(p));
      if (!stand.taken.length) throw new Refused("Choose at least one photo first");
      if (stand.wrong.length) throw new Refused(stand.wrong.join(". "));
      const { fault } = captionRoom(ctx.root, slug, p);
      if (fault) throw new Refused(fault.says);
      free(ctx, slug);
      await approve(ctx.memory, ctx.root, slug, "photos", text(b, "print"), ctx.now);
      return { go: `/create/${slug}/look`, ...(stand.without.length ? { say: `Photos approved. ${p.unit === "line" ? "Line" : "Slide"}${stand.without.length > 1 ? "s" : ""} ${and(stand.without)} ${stand.without.length > 1 ? "have" : "has"} no photo` } : {}) };
    },

    // ---- the design ----
    // New photos are approved with the press that puts them in: the person chose each of them a moment ago.
    async put(ctx, b) {
      const slug = text(b, "slug"), { st } = await read(ctx, slug);
      if (!withPhotos(st.look)) throw new Refused("This post uses drawings, so it has no photos");
      if (st.next === "photos") await lookStep.actions["approve-photos"](ctx, { slug, print: text(b, "print") });
      return { ...(await lookStep.actions.draw(ctx, { slug })), go: undefined };
    },
    // ---- the order of the slides ----
    async order(ctx, b) {
      const slug = text(b, "slug"), n = Number(b.n), version = text(b, "version"), offer = b.job === undefined ? undefined : offeredOrder(ctx.memory.jobs({ slug }), version);
      if (b.job !== undefined && offer?.job.id !== b.job) throw new Refused("This order is for slides that changed since. Reload the page");
      const { say } = await putInOrder(ctx, slug, b.order, version), to = Array.isArray(b.order) ? b.order.indexOf(n) + 1 : 0;
      if (offer) ctx.memory.changeJob(offer.job.id, { settled: true, outcome: "used" });
      if (versionIn(ctx.root, slug, "carousel.ts") !== version) settle(ctx, slug); // what the last change says of slides goes by their old places
      return { ...(to ? { go: `/create/${slug}/look?slide=${to}`, stay: true } : {}), ...(say ? { say } : {}) };
    },
    async arrange(ctx, b) {
      const slug = text(b, "slug"), { p } = await read(ctx, slug);
      if (p.kind !== "carousel" || p.count < 4) throw new Refused("There are not enough slides to put in another order");
      needsHelp(ctx);
      free(ctx, slug);
      return { job: ctx.runner.think(ORDER, { slug, what: WHAT.ordering, input: { version: versionIn(ctx.root, slug, "carousel.ts") } }) };
    },
    async unarrange(ctx, b) {
      const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job"));
      if (!j || j.slug !== slug || j.kind !== ORDER || j.state !== "done" || j.settled) throw new Refused("You already answered this. Reload the page");
      ctx.memory.changeJob(j.id, { settled: true, outcome: "refused" });
      return {};
    },
    async number(ctx, b) {
      const { slug } = await forDesign(ctx, b);
      free(ctx, slug);
      return (await changeNumber(ctx.root, slug, b.number)) ? { say: "Saved. Make the pictures again before you approve the design" } : {};
    },
    async design(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), wish = wishIn(b);
      needsHelp(ctx);
      return think(ctx, slug, "design", WHAT.designing, p, wish ? { wish } : {});
    },
    change: change((b) => {
      const wish = wishIn(b);
      if (!wish) throw new Refused("First write what should change");
      return wish;
    }),
    fix: change(() => ""),
    // What the slides show, for people who can't see them: by the assistant, which only looks, or in the person's own words.
    async tell(ctx, b) {
      const { slug, st, p } = await forDesign(ctx, b), s = standing(ctx.root, slug, p);
      if (st.look !== "photos" || p.kind !== "carousel") throw new Refused(`The picture descriptions of this post are in the ${STEP.words} step`);
      hasDesign(ctx, slug, p);
      needsHelp(ctx);
      if (!s.passed) throw new Refused("Make the pictures again and fix the problems first");
      return think(ctx, slug, "change-look", WHAT.telling, p, { n: 0, wish: "", alts: true });
    },
    async describe(ctx, b) {
      const { slug, st, p } = await forDesign(ctx, b), n = which(b, p), of = text(b, "of"), says = (typeof b.text === "string" ? b.text : "").replace(/\s+/g, " ").trim();
      if (st.look !== "photos" || p.kind !== "carousel") throw new Refused(`The picture descriptions of this post are in the ${STEP.words} step`);
      if (!says) throw new Refused(`First write what slide ${n} shows, in one sentence`);
      if (toldOf(ctx.root, slug, p, standing(ctx.root, slug, p))[n - 1].of !== of) throw new Refused("The picture of this slide was made again. Reload the page");
      const wrong = altProblems(p.it, n, says, dayOf(ctx.now));
      if (wrong.length) throw new Refused(wrong.map((w) => cap(plainProblem(w))).join(". "));
      free(ctx, slug);
      keepTold(ctx.root, slug, p, [{ n, text: says, of }]);
      return { say: `Description of slide ${n} saved` };
    },
    async draw(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), file = FILE[p.kind];
      hasDesign(ctx, slug, p);
      const design = textOfDesign(ctx.root, slug, file)!, was = versionIn(ctx.root, slug, file), swapped = renamed(ctx.root, slug, p.unit, design);
      free(ctx, slug);
      if (swapped.length) {
        await keepDesign(ctx.root, slug, { why: "Before you changed the photos", now: ctx.now, picture: coverFor(ctx.root, slug, standing(ctx.root, slug, p)) });
        // Only whole names in quotes, and both are names the app gave: small letters, numbers and dashes.
        new Files(ctx.root).write(slug, file, swapped.reduce((d, { was: old, now }) => d.replaceAll(`"${old}"`, `"${now}"`), design), was);
      }
      const steps = await drawSteps(ctx.root, slug);
      free(ctx, slug);
      return { job: ctx.runner.run(steps, { slug, what: WHAT.drawing, heavy: true }) };
    },
    async back(ctx, b) {
      const slug = text(b, "slug"), { st } = await read(ctx, slug), n = number(b, "version");
      refuseFor(notApproved(st, "words"));
      free(ctx, slug);
      const { map, lost } = await bringBack(ctx.root, slug, n, ctx.now), steps = await drawSteps(ctx.root, slug, { map });
      wentBack(ctx, slug, n);
      free(ctx, slug);
      return { job: ctx.runner.run(steps, { slug, what: WHAT.back, heavy: true }), say: `You are using design ${n} again.${lost ? ` ${lost === 1 ? "One sound was" : `${lost} sounds were`} removed, because the text has changed.` : ""}` };
    },
    async approve(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), stand = standing(ctx.root, slug, p), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand);
      if (faults.length) throw new Refused(faults.join(". "));
      free(ctx, slug);
      const print = text(b, "print");
      await approve(ctx.memory, ctx.root, slug, "look", print, ctx.now);
      settle(ctx, slug);
      closeLeft(ctx, slug);
      await keepDesign(ctx.root, slug, { why: APPROVED, now: ctx.now, approved: true, picture: coverFor(ctx.root, slug, stand) });
      return { go: `/create/${slug}/${p.kind === "story" ? "voice" : "finish"}` };
    },
    async keep(ctx, b) {
      const slug = text(b, "slug"), j = jobIn(ctx, slug, b);
      ctx.memory.together(() => took(ctx, slug, j));
      return {};
    },
  },

  async file({ root }, slug, name) {
    topicDir(root, slug);
    const jpeg = (file?: string) => (file && existsSync(file) && readFileSync(file).subarray(0, 2).equals(Buffer.from([0xff, 0xd8])) ? { file, type: "image/jpeg" } : undefined);
    const [, kind, what] = /^(find|photo|slide|version)-([a-z0-9-]+)\.jpg$/.exec(name) ?? [];
    if (name === "sheet.jpg") return jpeg(join(root, sheetFile(slug)));
    if (kind === "find" && FIND.test(what)) return jpeg(smallOf(root, slug, what));
    if (kind === "photo" && Object.hasOwn(photosOf(root, slug), what)) return jpeg(photoFile(root, slug, what));
    if (kind === "version" && /^[1-9]\d*$/.test(what)) return jpeg(versionPicture(root, slug, Number(what)));
    if (kind === "slide" && /^[1-9]\d*$/.test(what)) {
      const p = await postOf(root, slug);
      return p.kind === "carousel" && Number(what) <= p.count ? jpeg(join(root, lookedFile(slug, Number(what)))) : undefined;
    }
    return undefined;
  },
};
