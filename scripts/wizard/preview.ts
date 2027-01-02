// The Preview step of a video: it plays as it will be, before anything is made. Where it is stopped, that line can
// be put right beside it: the words, the photo, or anything else by asking. What was changed is drawn and checked
// again, and one yes here stands for the look and the voice together. The slides of a carousel have a page of their own (slides-view.ts).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { videoOf } from "../app-data";
import { inFull } from "../plain-words";
import { FILE as DESIGN, lookFaults, postOf, standing } from "./look-keep";
import { forPhoto, photosStand, renamed, textOfDesign } from "./look-photos";
import { lookStep } from "./look";
import { and, cap, comment, findHtml, imageOf, jobNews, offLine, type Seen } from "./look-view";
import { notApproved, notConnected, refuseFor, unfit, voiceStands, working } from "./stands";
import { stateOf } from "./state";
import { BUSY_SHORT, type Ctx, Refused, STEP, type StepModule, text, withPhotos } from "./types";
import { inspector, panelHead } from "./step-parts";
import { act, bottomBar, head, jobBox, more, NEXT, note, panels, picks, safe, split, toLink } from "./ui";
import { voiceStep } from "./voice";
import { typeHtml } from "./words-type";
import { loadWords } from "./words-keep";

const read = async (ctx: Ctx, slug: string) => {
  const st = await stateOf(ctx.memory, ctx.root, slug), p = await postOf(ctx.root, slug), stand = standing(ctx.root, slug, p);
  const swapped = withPhotos(st.look) ? renamed(ctx.root, slug, p.unit, textOfDesign(ctx.root, slug, DESIGN[p.kind]) ?? "") : [];
  if (p.kind !== "story") throw new Refused("Carousels have no preview. Open their slides");
  const v = voiceStands(ctx.root, slug, p.it);
  return { st, p, stand, swapped, v, stale: !stand.passed && (stand.pictures.some((x) => !x.fresh) || !stand.pictures.length) };
};

export const previewStep: StepModule = {
  async page(ctx, { slug = "" }) {
    const { st, p, stand, swapped, v, stale } = await read(ctx, slug), { w, version } = await loadWords(ctx, slug), busy = working(ctx, slug), off = busy ? BUSY_SHORT : undefined, early = st.next === "words", at = `/create/${safe(slug)}`;
    if (!ctx.live) throw new Error("There is nothing here that could play it");
    const s: Seen = { ctx, slug, st, p, busy }, src = await ctx.live.at(slug, st.prints.voice), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand);
    const inNew = swapped.length > 0 || st.next === "photos", takes = forPhoto(p), photos = photosStand(ctx.root, slug, p, takes);

    const units = Array.from({ length: p.count }, (_, i) => i + 1), lang = p.it.language ? ` lang="${p.it.language}"` : "";
    const items = units.map((n) => {
      const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [], here = photos.taken.find((t) => t.at.includes(n));
      return {
        key: n, bad: wrong.length > 0, label: `${cap(p.unit)} ${n}${wrong.length ? ", needs fixing" : ""}`, html: `${img?.fresh ? `<img src="${img.src}" alt="">` : ""}${n}`,
        panel: `${panelHead("spot", `${cap(p.unit)} ${n}`, units, n, p.unit)}<p class="quote"${lang}>${safe(p.it.lines[n - 1].caption)}</p>${wrong.length ? `<div class="check wrong"><h3>To fix</h3><ul class="rows">${wrong.map((x) => `<li class="fix">${safe(inFull(x))}</li>`).join("")}</ul></div>` : ""}
${more("Edit the text", typeHtml(ctx, w, n, { slug, version, from: "preview", off }))}
${early ? "" : !withPhotos(st.look) || !takes.includes(n) ? "" : here || !photos.loose.length ? more(here ? "Replace the photo" : "Find a photo", findHtml(s, n, here?.name)) : more("Replace the photo", `<p>Jauntcut can’t tell which photo is on this ${p.unit}: ${safe(and(photos.loose.map((t) => t.name)))}. To replace photos here, first make the design again in <a href="${at}/look">${STEP.look}</a>.</p>`)}
${early ? "" : more("Change the picture", comment(s, n, off ?? (inNew ? "Add the new photo to the post first" : notConnected(ctx))))}`,
      };
    });

    // What stands between this and the files, one thing at a time.
    const yes = { slug, look: st.prints.look, voice: st.prints.voice }, voiced = v.recorded && !unfit(ctx.memory, ctx.now, v).length, done = !st.next;
    const wrong = stand.failed.size > 0 || stand.general.length > 0, off2 = notConnected(ctx), blocks = !busy && !done && st.next !== "words" && !inNew && !stale && faults.length > 0;
    const fix = act("Fix the problems", "look/fix", { slug }, { off: off2 });
    const bar = busy ? bottomBar(BUSY_SHORT, "", "clock")
      : st.next === "words" ? bottomBar("Approve the text first", toLink(`${at}/words`, `Open ${STEP.words}`, { icon: "next" }), "flag")
      : inNew ? bottomBar(swapped.length ? `Your ${swapped.length === 1 ? "new photo is" : `${swapped.length} new photos are`} saved but not in the preview yet` : "The photos changed", act("Update the preview", "preview/put", { slug, print: st.prints.photos }, { off: photos.wrong[0] }), "flag")
      : done ? bottomBar("You approved this video", toLink(`${at}/finish`, NEXT, { icon: "next" }), "tick")
      : stale ? bottomBar("Something changed, so the pictures need a new check", act("Make the pictures again", "look/draw", { slug }, { icon: "same" }), "flag")
      : faults.length ? bottomBar(`${faults.length} ${faults.length === 1 ? "thing" : "things"} to fix first`, `${toLink(`${at}/look`, `Open ${STEP.look}`, { look: wrong ? "tint" : "main" })}${wrong ? fix : ""}`, "warn")
      : voiced ? bottomBar("Ready to approve", act(NEXT, "preview/right", yes, { icon: "next" }), "tick")
      : st.approved.includes("look") ? bottomBar("The voice comes next", toLink(`${at}/voice`, NEXT, { icon: "next" }), "voice") : bottomBar("Ready to approve", act(NEXT, "preview/right", yes, { icon: "next" }), "tick");
    const about = st.next === "words" && !busy ? note(`You can watch it and edit the text. Approve the text in ${STEP.words} before you change anything else.`) : done && existsSync(join(ctx.root, videoOf(slug))) ? note(`There is already a finished video. ${STEP.finish} shows whether it is up to date.`) : "";
    const silent = !v.recorded ? note(`There is no sound yet, and the timing is estimated. Make the recording in the ${STEP.voice} step.`) : v.missing.includes("sound") ? note(`The background sounds are not added yet. <a href="${at}/voice">Add them in ${STEP.voice}</a>.`, "warn") : "";

    const work = `${head(STEP.preview, { lead: "Press play. Pause at a line you want to change, and edit it on this page." })}${offLine(ctx)}${busy ? jobBox(busy) : jobNews(s, ctx.memory.jobs({ slug }).find((j) => j.kind === "design" || j.kind === "change-look"))}
${blocks ? `<section class="tofix"><h2>Fix these first</h2><ul class="rows">${faults.map((f) => `<li class="fix">${safe(inFull(f))}</li>`).join("")}</ul></section>` : ""}${about}${silent}
<p class="note wrong" data-live-wrong role="alert" hidden></p>
${picks("spot", items, undefined, { row: true })}<div class="playing"><iframe src="${safe(src)}" title="Video preview" sandbox="allow-scripts allow-same-origin" allow="autoplay" class="film-frame"></iframe></div>
<p class="soft">The final video is made in the ${STEP.finish} step.</p>`;
    // Which line or slide it is at is listened to for the whole of it: the pane beside it shows that one.
    const page = split(work, inspector(panels("spot", items.map((i) => ({ key: i.key, html: i.panel })))), "The line it is at").replace('<div class="split">', `<div class="split" data-live="${p.count}" data-spots="spot">`);
    return { title: STEP.preview, body: `${page}${bar}` };
  },

  actions: {
    put: lookStep.actions.put,
    async right(ctx, b) {
      const slug = text(b, "slug"), { st, p } = await read(ctx, slug);
      refuseFor(notApproved(st, "words", ...(withPhotos(st.look) ? ["photos" as const] : [])));
      if (!st.approved.includes("look")) await lookStep.actions.approve(ctx, { slug, print: text(b, "look") });
      const v = voiceStands(ctx.root, slug, p.it);
      if (!v.recorded || unfit(ctx.memory, ctx.now, v).length) return { go: `/create/${slug}/voice` };
      if (!(await stateOf(ctx.memory, ctx.root, slug)).approved.includes("voice")) await voiceStep.actions.approve(ctx, { slug, print: text(b, "voice") });
      return { go: `/create/${slug}/finish` };
    },
  },
};
