// The Preview step: the post plays as it will be, before anything is made. Where it is stopped, that line or slide can
// be put right beside it: the words, the photo, or anything else by asking. What was changed is drawn and checked
// again, and one yes here stands for the look and the voice together.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { dayOf } from "../next-step";
import { videoOf } from "../app-data";
import { ASSISTANT } from "../assistant";
import { FILE as DESIGN, lookFaults, postOf, standing, toldOf } from "./look-keep";
import { forPhoto, photosStand, renamed, textOfDesign } from "./look-photos";
import { lookStep } from "./look";
import { and, asked, cap, comment, findHtml, imageOf, jobNews, offLine, type Seen, toldHtml } from "./look-view";
import { notApproved, refuseFor, unfit, voiceStands, working } from "./stands";
import { stateOf } from "./state";
import { type Ctx, Refused, type StepModule, text, withPhotos } from "./types";
import { act, jobBox, more, note, panels, picks, safe } from "./ui";
import { voiceStep } from "./voice";
import { typeHtml } from "./words-type";
import { loadWords } from "./words-keep";

const WAIT = "Wait until it is done";
const read = async (ctx: Ctx, slug: string) => {
  const st = await stateOf(ctx.memory, ctx.root, slug), p = await postOf(ctx.root, slug), stand = standing(ctx.root, slug, p);
  const swapped = withPhotos(st.look) ? renamed(ctx.root, slug, p.unit, textOfDesign(ctx.root, slug, DESIGN[p.kind]) ?? "") : [];
  const v = p.kind === "story" ? voiceStands(ctx.root, slug, p.it) : undefined;
  return { st, p, stand, swapped, v, stale: !stand.passed && (stand.pictures.some((x) => !x.fresh) || !stand.pictures.length) };
};

export const previewStep: StepModule = {
  async page(ctx, { slug = "" }) {
    const { st, p, stand, swapped, v, stale } = await read(ctx, slug), { w, version } = await loadWords(ctx, slug), busy = working(ctx, slug), off = busy ? WAIT : undefined, early = st.next === "words", film = p.kind === "story", at = `/create/${safe(slug)}`;
    if (!ctx.live) throw new Error("There is nothing here that could play it");
    const s: Seen = { ctx, slug, st, p, busy }, src = await ctx.live.at(slug, st.prints.voice), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand);
    const inNew = swapped.length > 0 || st.next === "photos", takes = forPhoto(p), photos = photosStand(ctx.root, slug, p.unit, p.count, takes);
    // What a slide of photos shows, for who can’t see it, is written once it is drawn: until then there is nothing to ask.
    const told = withPhotos(st.look) && stand.passed ? toldOf(ctx.root, slug, p, stand).filter((t) => !t.stands) : [];

    const items = Array.from({ length: p.count }, (_, i) => i + 1).map((n) => {
      const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [], here = photos.taken.find((t) => t.at.includes(n));
      return {
        key: n, bad: wrong.length > 0, label: `${cap(p.unit)} ${n}${wrong.length ? ", something is wrong" : ""}`, html: `${img?.fresh ? `<img src="${img.src}" alt=""><br>` : ""}${n}`,
        panel: `<h2>${cap(p.unit)} ${n}</h2>${wrong.length ? `<h3>To put right</h3><ul class="rows">${wrong.map((x) => `<li class="fix">${safe(x)}</li>`).join("")}</ul>` : ""}
${more("Change the words", typeHtml(ctx, w, n, { slug, version, from: "preview", off }), true)}
${early ? "" : !withPhotos(st.look) || !takes.includes(n) ? "" : here || !photos.loose.length ? more(here ? "Swap the photo" : "Find a photo", findHtml(s, n, here?.name)) : more("Swap the photo", `<p>This post’s photos were named by hand, so it can’t be told which of them is on this ${p.unit}: ${safe(and(photos.loose.map((t) => t.name)))}. A photo put here would be saved and never shown. Have the design made again in <a href="${at}/look">Look</a>, and each photo can be swapped here.</p>`)}
${early ? "" : more(film ? "Ask for another picture" : "Ask for a change of the slide", comment(s, n, off ?? (inNew ? "Put the new photo in first" : asked(ctx))))}${told.filter((t) => t.n === n).map((t) => toldHtml(s, t, off)).join("")}`,
      };
    });

    // What stands between this and the files, one thing at a time.
    const yes = { slug, look: st.prints.look, ...(film ? { voice: st.prints.voice } : {}) }, voiced = !v || (v.recorded && !unfit(ctx.memory, ctx.now, v).length), done = !st.next;
    const next = busy ? "" : st.next === "words" ? `${note("You can watch it and change its words. Before anything else can be changed or made, the words have to be approved.")}<div class="acts"><a class="b" href="${at}/words">Open Words</a></div>` : inNew ? `${note(swapped.length ? `${swapped.length === 1 ? "A new photo is" : `${swapped.length} new photos are`} saved, and not in the ${film ? "video" : "slides"} yet` : "The photos changed", "warn")}<div class="acts">${act("Put it in", "preview/put", { slug, print: st.prints.photos }, { off: photos.wrong[0] })}</div>`
      : done ? `${note(film && existsSync(join(ctx.root, videoOf(slug))) ? "You approved it as it plays here. There is a video already: Finish says whether it is of this version." : "You approved it as it plays here.")}<div class="acts"><a class="b" href="${at}/finish">Go on to Finish</a></div>`
      : stale ? `${note("The pictures have to be checked again after the last change", "warn")}<div class="acts">${act("Check the pictures", "look/draw", { slug })}</div>`
      : faults.length ? `<h3>To put right first</h3><ul class="rows">${faults.map((f) => `<li class="fix">${safe(f)}</li>`).join("")}</ul><div class="acts">${told.length ? act(`Let ${ASSISTANT.name} describe the pictures`, "look/tell", { slug }, { off: asked(ctx) }) : ""}${stand.failed.size || stand.general.length ? act("Put right what is wrong", "look/fix", { slug }, { off: asked(ctx) }) : ""}<a class="b q" href="${at}/look">Open Look</a></div>`
      : voiced ? `<div class="acts">${act(film ? "It looks and sounds right" : "It looks right", "preview/right", yes)}</div>`
      : `<div class="acts">${st.approved.includes("look") ? `<a class="b" href="${at}/voice">Go on to Voice</a>` : act("It looks right, go on to Voice", "preview/right", yes)}</div>`;
    const silent = !v ? "" : !v.recorded ? note("Silent, and with estimated times: these words are not recorded yet. Recording is in Voice.") : v.missing.includes("sound") ? note(`It plays without its background sounds: they are not mixed with this voice yet. <a href="${at}/voice">Do that in Voice</a>`, "warn") : "";

    return { title: film ? "How it will play" : "How it will look", body: `${offLine(ctx)}${busy ? jobBox(busy) : jobNews(s, ctx.memory.jobs({ slug }).find((j) => j.kind === "design" || j.kind === "change-look"))}
<div class="live" data-live="${p.count}" data-spots="spot"><div class="screen"><iframe src="${safe(src)}" title="${safe(film ? "The video, played live" : "The slides, to swipe through")}" sandbox="allow-scripts allow-same-origin" allow="autoplay" class="${film ? "film-frame" : "slide-frame"}"></iframe>
<p class="soft">${film ? "Press play. Stop where something should be different, and change it here." : "Swipe, or press the arrows. What is beside it belongs to the slide you see."} Nothing is made yet.</p><p class="note wrong" data-live-wrong role="alert" hidden></p>${silent}</div>
<div>${picks("spot", items, undefined, { row: true })}${panels("spot", items.map((i) => ({ key: i.key, html: i.panel })))}<section class="side">${next}</section></div></div>` };
  },

  actions: {
    // The new photos are approved with the press that puts them in: the person chose each of them a moment ago.
    async put(ctx, b) {
      const slug = text(b, "slug"), { st } = await read(ctx, slug);
      if (!withPhotos(st.look)) throw new Refused("This post is drawn, so it has no photos");
      if (st.next === "photos") await lookStep.actions["approve-photos"](ctx, { slug, print: text(b, "print") });
      return { ...(await lookStep.actions.draw(ctx, { slug })), go: undefined };
    },
    async right(ctx, b) {
      const slug = text(b, "slug"), { st, p } = await read(ctx, slug);
      refuseFor(notApproved(st, "words", ...(withPhotos(st.look) ? ["photos" as const] : [])));
      if (!st.approved.includes("look")) await lookStep.actions.approve(ctx, { slug, print: text(b, "look") });
      if (p.kind === "carousel") return { go: `/create/${slug}/finish` };
      const v = voiceStands(ctx.root, slug, p.it);
      if (!v.recorded || unfit(ctx.memory, ctx.now, v).length) return { go: `/create/${slug}/voice` };
      if (!(await stateOf(ctx.memory, ctx.root, slug)).approved.includes("voice")) await voiceStep.actions.approve(ctx, { slug, print: text(b, "voice") });
      return { go: `/create/${slug}/finish` };
    },
  },
};
