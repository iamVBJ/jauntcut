// Step 4, Look. A post with real photos starts with those; then the design, which is looked at, changed and approved.
// Approve works out again itself whether the pictures are newer than all they were drawn from and passed every check.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { altProblems } from "../alts";
import { lookedFile } from "../looked-at";
import { Files } from "../mcp-files";
import { dayOf } from "../next-step";
import { topicDir, versionIn } from "./files";
import { LOOK_KINDS, stopsOf } from "./look-jobs";
import { bringBack, captionRoom, coverFor, drawSteps, FILE, keepDesign, keepTold, lookFaults, postOf, type Post, sheetFile, standing, toldOf, versionPicture } from "./look-keep";
import { addSearch, FIND, findsFor, forPhoto, NAME, nameFor, ownPicture, photoFile, photosOf, photosStand, placesOf, renamed, searchesFor, searchWords, smallOf, textOfDesign } from "./look-photos";
import { and, asked, designBody, photosBody, WHAT } from "./look-view";
import { changeNumber } from "./series-number";
import { free, notApproved, refuseFor, working } from "./stands";
import { approve, stateOf } from "./state";
import { type Action, type Body, type Ctx, number, Refused, type StepModule, text, withPhotos } from "./types";

const read = async (ctx: Ctx, slug: string) => ({ st: await stateOf(ctx.memory, ctx.root, slug), p: await postOf(ctx.root, slug) });
const LONGEST = 2000;
const wishIn = (b: Body) => {
  const wish = typeof b.wish === "string" ? b.wish.trim() : "";
  if (wish.length > LONGEST) throw new Refused(`Say it in fewer words: up to ${LONGEST} letters`);
  return wish;
};
const needsHelp = (ctx: Ctx) => {
  if (asked(ctx)) throw new Refused(`${asked(ctx)}. Open Settings`);
};
const which = (b: Body, p: Post, name = "n") => {
  const n = number(b, name);
  if (n < 1 || n > p.count) throw new Refused(`There is no ${p.unit} ${n}`);
  return n;
};
// The photo steps only take part in a post that has photos, and only once the words are approved.
const forPhotos = async (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), { st, p } = await read(ctx, slug);
  if (!withPhotos(st.look)) throw new Refused("This post is drawn, and a post is drawn or has photos, never both");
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
  if (!forPhoto(p).includes(n)) throw new Refused(`Line ${n} is drawn in this video, so it takes no photo`);
  return n;
};
// The one it takes the place of, if it still has the same place.
const oldOf = (ctx: Ctx, slug: string, p: Post, n: number, b: Body) => {
  if (b.old === undefined) return undefined;
  const old = text(b, "old");
  if (!NAME.test(old) || !Object.hasOwn(photosOf(ctx.root, slug), old) || !placesOf(old, p.unit).includes(n)) throw new Refused("The photo changed since this page was loaded. Load the page again");
  return old;
};
const swapIn = (ctx: Ctx, slug: string, p: Post, n: number, old: string | undefined, take: (name: string) => string[]) => {
  const at = old ? placesOf(old, p.unit).filter((x) => x <= p.count) : [n];
  free(ctx, slug);
  return { job: ctx.runner.run([["photos", slug, ...take(nameFor(ctx.root, slug, p.unit, at))], ...(old ? [["photos", slug, "drop", old]] : [])], { slug, what: WHAT.taking, heavy: false }) };
};
const settle = (ctx: Ctx, slug: string) => {
  for (const j of ctx.memory.jobs({ slug, states: ["done"] })) if (!j.settled && (LOOK_KINDS as readonly string[]).includes(j.kind)) ctx.memory.changeJob(j.id, { settled: true });
};
// What was broken off would go on with a design that is decided.
const closeLeft = (ctx: Ctx, slug: string) => {
  for (const j of ctx.memory.jobs({ slug, states: ["paused", "stopped", "failed"] })) if (!j.settled && (LOOK_KINDS as readonly string[]).includes(j.kind)) ctx.memory.changeJob(j.id, { state: "stopped", settled: true, until: undefined, why: "Closed, as you approved the look meanwhile. To change it, ask for a change in Look" });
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
  if (!j || j.slug !== slug || !(LOOK_KINDS as readonly string[]).includes(j.kind) || j.state !== "done") throw new Refused("That change isn’t there any more. Load the page again");
  return j;
};

export const lookStep: StepModule = {
  async page(ctx, { slug = "", query }) {
    const { st, p } = await read(ctx, slug), seen = { ctx, slug, st, p, busy: working(ctx, slug) };
    const photos = withPhotos(st.look) && (query.get("show") === "photos" || !st.approved.includes("photos"));
    return { title: photos ? "Photos" : "Look", body: photos ? photosBody(seen) : await designBody(seen) };
  },

  actions: {
    // ---- photos ----
    async find(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), all = forPhoto(p), whole = searchesFor(ctx.root, slug, 0), words = [...new Set(all.flatMap((n) => searchesFor(ctx.root, slug, n)))].filter((w) => !whole.includes(w)), stops = all.some((n) => stopsOf(p, n).length);
      if (!words.length && !whole.length && !stops) throw new Refused(`There are no words to search with yet. Open a ${p.unit} and search in your own`);
      const without = photosStand(ctx.root, slug, p.unit, p.count, forPhoto(p)).without;
      free(ctx, slug);
      return { job: ctx.runner.run([["photos", slug, "gather", ...(stops ? ["--stops"] : []), ...whole.flatMap((w) => ["--whole", w]), ...words]], { slug, what: WHAT.finding, heavy: false, evenIfFailed: true, ...(without.length && !asked(ctx) ? { then: { kind: "pick-photos", what: WHAT.picking, input: { ns: without } } } : {}) }) };
    },
    async pick(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), ns = photosStand(ctx.root, slug, p.unit, p.count, forPhoto(p)).without;
      needsHelp(ctx);
      if (!ns.length) throw new Refused(`Every ${p.unit} has a photo`);
      if (!ns.some((n) => findsFor(ctx.root, slug, n, stopsOf(p, n)).length)) throw new Refused("Nothing was found for those yet. Search first");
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
      if (!FIND.test(id) || !findsFor(ctx.root, slug, n, stopsOf(p, n)).some((f) => f.id === id)) throw new Refused("That photo isn’t among the finds any more. Load the page again");
      return swapIn(ctx, slug, p, n, old, (name) => ["take", id, name]);
    },
    async own(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), n = whichPhoto(b, p), old = oldOf(ctx, slug, p, n, b), path = ownPicture(text(b, "path"));
      return swapIn(ctx, slug, p, n, old, (name) => ["own", path, name]);
    },
    async drop(ctx, b) {
      const { slug } = await forPhotos(ctx, b), name = text(b, "name");
      if (!NAME.test(name) || !Object.hasOwn(photosOf(ctx.root, slug), name)) throw new Refused("That photo is off already");
      free(ctx, slug);
      return { job: ctx.runner.run([["photos", slug, "drop", name]], { slug, what: WHAT.taking, heavy: false }) };
    },
    async "approve-photos"(ctx, b) {
      const { slug, p } = await forPhotos(ctx, b), stand = photosStand(ctx.root, slug, p.unit, p.count, forPhoto(p));
      if (!stand.taken.length) throw new Refused("There are no photos yet");
      if (stand.wrong.length) throw new Refused(stand.wrong.join(". "));
      const { fault } = captionRoom(ctx.root, slug, p);
      if (fault) throw new Refused(fault.says);
      free(ctx, slug);
      await approve(ctx.memory, ctx.root, slug, "photos", text(b, "print"), ctx.now);
      return { go: `/create/${slug}/look`, ...(stand.without.length ? { say: `Approved, with no photo for ${p.unit} ${and(stand.without)}` } : {}) };
    },

    // ---- the design ----
    async number(ctx, b) {
      const { slug } = await forDesign(ctx, b);
      free(ctx, slug);
      return (await changeNumber(ctx.root, slug, b.number)) ? { say: "Saved. The pictures are drawn again before you approve them" } : {};
    },
    async design(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), wish = wishIn(b);
      needsHelp(ctx);
      return think(ctx, slug, "design", WHAT.designing, p, wish ? { wish } : {});
    },
    change: change((b) => {
      const wish = wishIn(b);
      if (!wish) throw new Refused("Say what should be different");
      return wish;
    }),
    fix: change(() => ""),
    // What the slides show, for people who can't see them: by the assistant, which only looks, or in the person's own words.
    async tell(ctx, b) {
      const { slug, st, p } = await forDesign(ctx, b), s = standing(ctx.root, slug, p);
      if (st.look !== "photos" || p.kind !== "carousel") throw new Refused("What these pictures show is written with the words");
      hasDesign(ctx, slug, p);
      needsHelp(ctx);
      if (!s.passed) throw new Refused("The slides have to be drawn and right first");
      return think(ctx, slug, "change-look", WHAT.telling, p, { n: 0, wish: "", alts: true });
    },
    async describe(ctx, b) {
      const { slug, st, p } = await forDesign(ctx, b), n = which(b, p), of = text(b, "of"), says = (typeof b.text === "string" ? b.text : "").replace(/\s+/g, " ").trim();
      if (st.look !== "photos" || p.kind !== "carousel") throw new Refused("What these pictures show is written with the words");
      if (!says) throw new Refused(`Say in one sentence what slide ${n} shows`);
      if (toldOf(ctx.root, slug, p, standing(ctx.root, slug, p))[n - 1].of !== of) throw new Refused("The slide was drawn again since this page was loaded. Load the page again");
      const wrong = altProblems(p.it, n, says, dayOf(ctx.now));
      if (wrong.length) throw new Refused(wrong.join(". "));
      free(ctx, slug);
      keepTold(ctx.root, slug, p, [{ n, text: says, of }]);
      return { say: `Saved for slide ${n}` };
    },
    async draw(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), file = FILE[p.kind];
      hasDesign(ctx, slug, p);
      const design = textOfDesign(ctx.root, slug, file)!, was = versionIn(ctx.root, slug, file), swapped = renamed(ctx.root, slug, p.unit, design);
      free(ctx, slug);
      if (swapped.length) {
        await keepDesign(ctx.root, slug, { why: "Before the photos were swapped", now: ctx.now, picture: coverFor(ctx.root, slug, standing(ctx.root, slug, p)) });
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
      settle(ctx, slug);
      free(ctx, slug);
      return { job: ctx.runner.run(steps, { slug, what: WHAT.back, heavy: true }), say: `Design ${n} is back.${lost ? ` ${lost === 1 ? "One sound was" : `${lost} sounds were`} left out, as the words changed since.` : ""}` };
    },
    async approve(ctx, b) {
      const { slug, p } = await forDesign(ctx, b), stand = standing(ctx.root, slug, p), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand);
      if (faults.length) throw new Refused(faults.join(". "));
      free(ctx, slug);
      const print = text(b, "print");
      await approve(ctx.memory, ctx.root, slug, "look", print, ctx.now);
      settle(ctx, slug);
      closeLeft(ctx, slug);
      await keepDesign(ctx.root, slug, { why: "The one you approved", now: ctx.now, approved: true, picture: coverFor(ctx.root, slug, stand) });
      return { go: `/create/${slug}/${p.kind === "story" ? "voice" : "preview"}` };
    },
    async keep(ctx, b) {
      ctx.memory.changeJob(jobIn(ctx, text(b, "slug"), b).id, { settled: true });
      return {};
    },
    async remember(ctx, b) {
      const j = jobIn(ctx, text(b, "slug"), b), wish = typeof j.input.wish === "string" ? j.input.wish.trim() : "";
      if (!wish) throw new Refused("There is nothing to remember here");
      ctx.memory.together(() => {
        ctx.memory.addPreference(wish);
        ctx.memory.changeJob(j.id, { settled: true });
      });
      return { say: "Remembered for every post. You can change it in Settings" };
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
