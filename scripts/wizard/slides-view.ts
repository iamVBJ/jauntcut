// The step Slides of a carousel, in place of Design and Preview: the slides as they are now, large and to swipe through, all of them small
// below to choose and to drag, and in the pale pane what can be done with the one that is shown. It plays the post itself, so new words and
// another order are seen at once. The pictures that are checked and posted are made once, when all of it is as it should be.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { ASSISTANT } from "../assistant";
import { lookedDir } from "../looked-at";
import { inFull, plainProblem } from "../plain-words";
import { versionIn } from "./files";
import { LOOK_KINDS, PICKED } from "./look-jobs";
import { captionRoom, currentVersion, FILE, lookedAt, lookFaults, standing, toldOf, versionsOf } from "./look-keep";
import { orderOffer } from "./order-job";
import { photosStand, renamed, textOfDesign } from "./look-photos";
import { and, apartHtml, asked, cap, comment, connect, costs, credit, edited, everyDesign, findHtml, imageOf, itsArt, jobNews, offLine, question, type Seen, toldHtml, WHAT, wentWrong } from "./look-view";
import { inspector, panelHead } from "./step-parts";
import { BUSY_SHORT, STEP, stepName, withPhotos } from "./types";
import { act, bottomBar, field, group, head, jobBox, more, NEXT, note, panels, picks, safe, split, toLink } from "./ui";
import { loadWords } from "./words-keep";
import { typeHtml } from "./words-type";

const KEY = "slide"; // which one is shown, in the address
// Two that change places, as an order: by new place, the place each had.
const swapped = (count: number, a: number, b: number) => Array.from({ length: count }, (_, i) => (i + 1 === a ? b : i + 1 === b ? a : i + 1));

export const slidesBody = async (s: Seen, query: URLSearchParams): Promise<string> => {
  const { ctx, slug, st, p, busy } = s, { root, memory } = ctx;
  if (p.kind !== "carousel") throw new Error("only a carousel has this step");
  if (!ctx.live) throw new Error("There is nothing here that could play it");
  const stand = standing(root, slug, p), { w, version } = await loadWords(ctx, slug), real = withPhotos(st.look), early = st.next === "words", off = busy ? BUSY_SHORT : undefined, none = off ?? connect(ctx), lost = edited(ctx, slug, p), at = `/create/${safe(slug)}`;
  const faults = lookFaults(root, memory, slug, p, ctx.now, stand), photos = photosStand(root, slug, p), told = real ? toldOf(root, slug, p, stand) : [], room = real ? captionRoom(root, slug, p) : {}, design = textOfDesign(root, slug, FILE[p.kind]) ?? "";
  const fresh = real ? renamed(root, slug, p.unit, design) : [], inNew = fresh.length > 0 || st.next === "photos", src = await ctx.live.at(slug, st.prints.voice);
  await lookedAt(root, slug);

  const units = Array.from({ length: p.count }, (_, i) => i + 1), wanted = Number(query.get(KEY)), chosen = units.includes(wanted) ? wanted : (units.find((n) => stand.failed.get(n)?.length) ?? 1);
  const all = memory.jobs({ slug }), pick = all[0]?.kind === "pick-photos" && all[0].state === "done" ? all[0] : undefined, got = PICKED.safeParse(pick?.result).data;
  const change = none ?? (inNew ? "Add the new photo first" : undefined), ask = question(lost, costs(ctx, st, p, ["look"]));
  const items = units.map((n) => {
    const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [], here = photos.taken.find((t) => t.at.includes(n)), moves = n > 1 && n < p.count && p.count > 3, which = `slide ${n}`;
    const move = (by: -1 | 1) => act(by < 0 ? "Move left" : "Move right", "look/order", { slug, version, n, order: swapped(p.count, n, n + by) }, { quiet: true, icon: by < 0 ? "left" : "right", about: which, ask: lost || undefined, off: off ?? (n + by === 1 ? "The cover stays first" : n + by === p.count ? "The last slide stays last" : undefined) });
    const anew = early ? "" : !real ? act("New picture", "look/change", { slug, n, ...itsArt(p, n), wish: "Draw another picture for this slide, with a new idea. Its words stay." }, { quiet: true, icon: "same", about: which, off: change, ask })
      : here && here.photo.from !== "own" ? act("New photo", "look/another", { slug, n, ...itsArt(p, n), old: here.name }, { quiet: true, icon: "same", about: which, off: none }) : "";
    const isNew = here && fresh.some((f) => f.now === here.name), notFound = pick && got && !got.picked.length && pick.input.art === p.arts[n - 1] && !busy ? got.left[0]?.why : undefined; // by its picture, as it may have moved since
    const told1 = told.find((t) => t.n === n);
    return {
      key: n, bad: wrong.length > 0, label: `Slide ${n}${wrong.length ? ", needs fixing" : ""}`, html: `${img ? `<img src="${img.src}" alt="">` : '<i class="blank"></i>'}<span>${n}</span>`,
      panel: `${panelHead("spot", `Slide ${n}`, units, n, p.unit)}${wrong.length ? `<div class="check wrong"><h3>To fix</h3><ul class="rows">${wrong.map((x) => `<li class="fix">${safe(inFull(x))}</li>`).join("")}</ul></div>` : ""}${(stand.notes.get(n) ?? []).map((x) => `<div class="check"><h3>Please check, this may be fine</h3><p>${safe(inFull(x))}</p></div>`).join("")}
${moves || anew ? `<div class="pairs">${moves ? move(-1) + move(1) : ""}${anew}</div>` : ""}${isNew ? `<div class="photo"><img src="${at}/look/file/photo-${safe(here.name)}.jpg?${safe(here.photo.id)}" alt="The new photo"></div>${credit(here)}` : ""}${notFound ? note(`No other photo fits. ${safe(inFull(notFound))}`) : ""}
${more("Edit the text", typeHtml(ctx, w, n, { slug, version, from: "slides", off }), true)}
${early || !real ? "" : here || !photos.loose.length ? more(here ? "Replace the photo" : "Find a photo", findHtml(s, n, here?.name)) : more("Replace the photo", `<p>Jauntcut can’t tell which photo is on this slide: ${safe(and(photos.loose.map((t) => t.name)))}. Ask for the change below.</p>`)}
${early ? "" : more("Ask for a change", comment(s, n, change))}${told1 && !early ? more("Picture description", toldHtml(s, told1, off), !told1.stands && stand.passed) : ""}`,
    };
  });

  // What stands between this and the files, one thing at a time.
  const wrongs = [...stand.failed.values()].flat().length + stand.general.length, stale = !stand.pictures.length || stand.pictures.some((x) => !x.fresh), drawn = stand.pictures.length > 0, untold = stand.passed ? told.filter((t) => !t.stands) : [], done = !st.next;
  const offer = busy ? "" : orderOffer(s, version, (n) => imageOf(s, stand, n)?.src); // while it waits, its button is the one that counts
  const draw = act(drawn ? "Make the pictures again" : "Make the pictures", "look/draw", { slug }, { icon: drawn ? "same" : "photos", quiet: offer.includes("Use this order") });
  const bar = busy ? bottomBar(BUSY_SHORT, "", "clock")
    : early ? bottomBar("Approve the text first", toLink(`${at}/words`, `Open ${STEP.words}`, { icon: "next" }), "flag")
    : inNew ? bottomBar(fresh.length ? `Your ${fresh.length === 1 ? "new photo is" : `${fresh.length} new photos are`} not on the slides yet` : "The photos changed", act("Update the slides", "look/put", { slug, print: st.prints.photos }, { icon: "same", off: photos.wrong[0] }), "flag")
    : stale ? bottomBar(drawn ? "The slides changed. Make their pictures again when you are done" : "The pictures are not made yet", draw, "flag")
    : wrongs ? bottomBar(`${wrongs} ${wrongs === 1 ? "problem" : "problems"} to fix`, act(wrongs === 1 ? "Fix the problem" : "Fix the problems", "look/fix", { slug }, { off: none, ask: question(lost) }), "warn")
    : untold.length && !connect(ctx) ? bottomBar(`Slide${untold.length === 1 ? "" : "s"} ${and(untold.map((t) => t.n))} ${untold.length === 1 ? "has" : "have"} no up-to-date picture description yet`, act(`Let ${ASSISTANT.name} describe the pictures`, "look/tell", { slug }), "flag")
    : done ? bottomBar("You approved these slides", toLink(`${at}/finish`, NEXT, { icon: "next" }), "tick")
    : !stand.passed && !faults.length ? bottomBar("The pictures are not checked yet", draw, "flag")
    : faults.length ? bottomBar(cap(plainProblem(faults[0])), act(NEXT, "look/approve", { slug, print: st.prints.look }, { icon: "next", off: faults[0] }), "warn")
    : bottomBar("Ready to approve", act(NEXT, "look/approve", { slug, print: st.prints.look }, { icon: "next" }), "tick");

  const last = all.find((j) => (LOOK_KINDS as readonly string[]).includes(j.kind));
  const box = busy ? jobBox(busy) : wentWrong(s, [WHAT.picking, WHAT.another, WHAT.taking, WHAT.finding, WHAT.changing, WHAT.designing, WHAT.telling, WHAT.ordering, ...(wrongs ? [] : [WHAT.drawing, WHAT.back])]);
  const general = stand.general.length ? `<section class="tofix"><h2>Problems with all slides</h2><ul class="rows">${stand.general.map((g) => `<li class="fix">${safe(inFull(g))}</li>`).join("")}</ul></section>` : "";
  // Dragging sends the same as Move left and Move right, by this button that nobody sees: its question and what went wrong belong to it.
  const mover = `<div class="mover" data-mover="spot">${act("Move", "look/order", { slug, version }, { quiet: true, ask: lost || undefined, off })}</div>`;
  const work = `${head(stepName("look", p.kind))}${offLine(ctx)}${box}${offer || (busy ? "" : jobNews(s, last))}${general}${room.fault ? apartHtml(room.fault) : ""}${room.warn ? note(safe(room.warn), "warn") : ""}
<p class="note wrong" data-live-wrong role="alert" hidden></p>
<div class="playing"><iframe src="${safe(src)}" title="The slides, to swipe through" sandbox="allow-scripts allow-same-origin" class="slide-frame"></iframe></div>
${picks("spot", items, chosen, { row: true, key: KEY }).replace('class="film"', 'class="film strip"')}${mover}
${p.count > 4 ? `<div class="acts mid">${act("Order for me", "look/arrange", { slug }, { quiet: true, icon: "wand", off: none })}</div>` : ""}`;
  const versions = versionsOf(root, slug), now = await currentVersion(root, slug, versions);
  const aside = inspector(`${panels("spot", items.map((i) => ({ key: i.key, html: i.panel })), chosen)}
${early ? "" : `<div class="other">${everyDesign(s, versions, now?.n, off)}
${more("Make a completely new design", group(`${field("wish", "What should the new design look like? (optional)", { rows: 2 })}<div class="acts">${act("Make a completely new design", "look/design", { slug }, { quiet: true, off: none, ask: question(`${ASSISTANT.name} makes a new design from the beginning. Your current design is kept.`, lost, costs(ctx, st, p, ["look"])) })}</div>`, "again"))}${real ? `<p><a href="${at}/look?show=photos">All photos of this post</a></p>` : ""}</div>`}`);
  return `${split(work, aside, "The slide it is at", `data-live="${p.count}" data-spots="spot"`)}${bar}`;
};
