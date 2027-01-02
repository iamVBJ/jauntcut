// The step Slides of a carousel, in place of Design and Preview: the slides as they are now, large, to swipe through and to type on, all of them
// small below to choose and to drag, and two buttons beside the large one for its photo and for a wish. It plays the post itself, so new words
// and another order are seen at once. The pictures that are checked and posted are made once, when all of it is as it should be.
import { ASSISTANT } from "../assistant";
import { icon, type IconName } from "../look/icons";
import { inFull, plainProblem } from "../plain-words";
import { LOOK_KINDS, PICKED } from "./look-jobs";
import { captionRoom, currentVersion, FILE, lookedAt, lookFaults, standing, toldOf, versionsOf } from "./look-keep";
import { allPrint, differs, originalOf } from "./look-original";
import { photosStand, renamed, textOfDesign } from "./look-photos";
import { and, apartHtml, asked, cap, comment, connect, costs, credit, edited, designList, imageOf, itsArt, jobNews, offLine, ownPhoto, question, type Seen, toldHtml, WHAT, wentWrong } from "./look-view";
import { BUSY_SHORT, STEP, stepName, withPhotos } from "./types";
import { act, bottomBar, field, group, head, jobBox, moreMenu, NEXT, note, panels, picks, safe, toLink } from "./ui";
import { loadWords } from "./words-keep";
import { typeHidden } from "./words-type";

const KEY = "slide"; // which one is shown, in the address
const beside = (n: number) => `data-beside="spot-${n}"`; // shown with slide n only
// A button beside the slide with a sign alone, and what it opens.
const tool = (name: string, sign: IconName, n: number, html: string) => `<details class="menu" data-menu><summary aria-label="${name} of slide ${n}" title="${name}">${icon(sign)}</summary><div class="pop">${html}</div></details>`;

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
  const change = none ?? (inNew ? "Add the new photo first" : undefined), ask = question(lost, costs(ctx, st, p, ["look"])), textFirst = `<p class="soft">Approve the text first</p>`, hide = (n: number) => (n === chosen ? "" : " hidden");
  const photoOf = (n: number) => photos.taken.find((t) => t.at.includes(n));
  const photoTool = (n: number) => {
    const here = photoOf(n), which = `slide ${n}`;
    if (!real) return tool("Picture", "photos", n, early ? textFirst : act("New picture", "look/change", { slug, n, ...itsArt(p, n), wish: "Draw another picture for this slide, with a new idea. Its words stay." }, { look: "plain", icon: "same", about: which, off: change, ask }));
    return tool("Photo", "photos", n, early ? textFirst : !here && photos.loose.length ? `<p class="soft">Jauntcut can’t tell which photo is on this slide. Ask for a change instead.</p>`
      : `${here && here.photo.from !== "own" ? act("New photo", "look/another", { slug, n, ...itsArt(p, n), old: here.name }, { look: "plain", icon: "same", about: which, off: none }) : ""}${ownPhoto(s, n, here?.name, "Use your own", "plain", off)}`);
  };
  const items = units.map((n) => {
    const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [], here = photoOf(n);
    const isNew = here && fresh.some((f) => f.now === here.name), notFound = pick && got && !got.picked.length && pick.input.art === p.arts[n - 1] && !busy ? got.left[0]?.why : undefined; // by its picture, as it may have moved since
    return {
      key: n, bad: wrong.length > 0, label: `Slide ${n}${wrong.length ? ", needs fixing" : ""}`, html: `${img ? `<img src="${img.src}" alt="">` : '<i class="blank"></i>'}<span>${n}</span>`,
      tools: `<div class="tools" ${beside(n)}${hide(n)}>${photoTool(n)}${tool("Change", "wand", n, early ? textFirst : comment(s, n, change))}</div>`,
      panel: `<div data-anew="under-${n}">${wrong.length ? `<div class="check wrong"><h3>To fix</h3><ul class="rows">${wrong.map((x) => `<li class="fix">${safe(inFull(x))}</li>`).join("")}</ul></div>` : ""}${(stand.notes.get(n) ?? []).map((x) => `<div class="check"><h3>Please check, this may be fine</h3><p>${safe(inFull(x))}</p></div>`).join("")}${isNew ? `<div class="photo"><img src="${at}/look/file/photo-${safe(here.name)}.jpg?${safe(here.photo.id)}" alt="The new photo"></div>${credit(here)}` : ""}${notFound ? note(`No other photo fits. ${safe(inFull(notFound))}`) : ""}</div>${typeHidden(ctx, w, n, { slug, version, off })}`,
    };
  });

  // What stands between this and the files, one thing at a time.
  const wrongs = [...stand.failed.values()].flat().length + stand.general.length, stale = !stand.pictures.length || stand.pictures.some((x) => !x.fresh), drawn = stand.pictures.length > 0, untold = stand.passed ? told.filter((t) => !t.stands) : [], done = !st.next;
  const draw = act(drawn ? "Make the pictures again" : "Make the pictures", "look/draw", { slug }, { icon: drawn ? "same" : "photos" });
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
  const box = busy ? jobBox(busy) : wentWrong(s, [WHAT.picking, WHAT.another, WHAT.taking, WHAT.finding, WHAT.changing, WHAT.designing, WHAT.telling, ...(wrongs ? [] : [WHAT.drawing, WHAT.back])]);
  const general = stand.general.length ? `<section class="tofix"><h2>Problems with all slides</h2><ul class="rows">${stand.general.map((g) => `<li class="fix">${safe(inFull(g))}</li>`).join("")}</ul></section>` : "";
  // Dragging presses this button that nobody sees: its question and what went wrong belong to it.
  const mover = `<div class="mover unseen" data-mover="spot">${act("Move", "look/order", { slug, version }, { quiet: true, ask: lost || undefined, off })}</div>`;
  // Back to how they were finished. It is always there, so that the page stays as it is once something differs.
  const first = busy ? undefined : await originalOf(ctx, slug), can = differs(first), undo = st.approved.includes("words") && first?.words && !first.about.approved.words ? "You will have to approve the text again." : "";
  const reset = act("Reset", "look/reset", { slug, print: allPrint(root, slug) }, { quiet: true, icon: "undo", ask: question(`Your changes to ${can && first.files.includes(FILE[p.kind]) ? "the design, " : ""}the text, the order and the photos are undone${can && first.caption ? ", and those to the caption" : ""}.`, costs(ctx, st, p, ["look"]), undo), no: "Cancel", yes: "Reset" }).replace("<button ", `<button data-clears${can ? "" : ` disabled title="${busy ? BUSY_SHORT : "Nothing was changed yet"}"`} `);
  const versions = versionsOf(root, slug), now = await currentVersion(root, slug, versions), parts = early ? [] : [
    ...(told.length ? [{ id: "told", label: "Picture description", icon: "text" as const, html: units.map((n) => `<div ${beside(n)}${hide(n)}>${toldHtml(s, told[n - 1], off).replace("<h3>Picture description</h3>", `<h2>Picture description of slide ${n}</h2>`)}</div>`).join("") }] : []),
    ...(versions.length ? [{ id: "designs", label: "All designs", icon: "styles" as const, html: `<h2>All designs</h2>${designList(s, versions, now?.n, off)}` }] : []),
    { id: "anew", label: "New design", icon: "wand" as const, html: group(`<h2>New design</h2>${field("wish", "What should the new design look like? (optional)", { rows: 2 })}<div class="acts">${act("Make a new design", "look/design", { slug }, { quiet: true, off: none, ask: question(`${ASSISTANT.name} makes a new design from the beginning. Your current design is kept.`, lost, costs(ctx, st, p, ["look"])) })}</div>`, "again") },
  ];
  const menu = moreMenu("these slides", [real && !early && { label: "All photos", icon: "photos", to: `${at}/look?show=photos` }, ...parts.map(({ id, label, icon: sign }) => ({ label, icon: sign, shows: `part-${id}` }))]);
  return `<div class="onslides" data-live="${p.count}" data-spots="spot">${head(stepName("look", p.kind), { right: `${reset}${menu}` })}<div data-anew="top">${offLine(ctx)}${box}${busy ? "" : jobNews(s, last)}${general}${room.fault ? apartHtml(room.fault) : ""}${room.warn ? note(safe(room.warn), "warn") : ""}</div>
<p class="note wrong" data-live-wrong role="alert" hidden></p>
<div class="playing"><iframe src="${safe(src)}" title="The slides, to swipe through and to type on" sandbox="allow-scripts allow-same-origin" class="slide-frame"></iframe>${items.map((i) => i.tools).join("")}</div>
${panels("spot", items.map((i) => ({ key: i.key, html: i.panel })), chosen)}
${picks("spot", items, chosen, { row: true, key: KEY }).replace('class="film"', 'class="film strip"')}${mover}
${parts.map(({ id, html }) => `<section class="part" id="part-${id}" tabindex="-1"${id === "told" && untold.length ? "" : " hidden"}>${html}</section>`).join("")}</div>${bar}`;
};
