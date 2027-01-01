// Learning from a carousel: its slides and where it is from, then what the assistant saw in it, for the person to put
// right. Nothing counts before Save the style, and nothing of it stays on this Mac after Don’t save. After Save a small picture stays (style-thumb.ts).
import { statSync } from "node:fs";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { ASSISTANT } from "../assistant";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { accountOf, type Answer, isShelf, linkOf, type Notes, numberIn, type Pattern, type Said, SAID, SHELVES, type Shelf, timesUsual } from "../study-rules";
import { notReady, sayDay } from "./idea-view";
import { dropDraft, dropSlide, isDraft, isOver, LEAST_SLIDES, moveSlide, MOST_BYTES, newDraft, putSlide, slidesOf } from "./study-files";
import { type AskedOf, askedOf, deckOf, type Seen, seenIn } from "./study-jobs";
import { fromSlides, LEARN_FROM, linkedPost, refuseVideo } from "./learn-files";
import { KEEPS, keepThumb, saidSaved, tryThumb } from "./style-thumb";
import { nameWords, said as typed, styleFields, styleIn } from "./style-form";
import { crumb, happens, PANE } from "./learn";
import { HALF, LEARNED, toStyle } from "./styles-top";
import { type Action, type At, type Body, type Ctx, type JobRecord, number, Refused, type StepPage } from "./types";
import { icon } from "../look/icons";
import { act, choose, field, group, head, jobBox, more, note, panels, picks, safe, split, tick, toLink, workNote } from "./ui";

export const SAYS: Record<Said, string> = { yes: "Yes", no: "No", unsure: "Can’t tell" };
export const toShelf = (shelf: Shelf) => `${LEARNED}?shelf=${shelf}`, toAdd = fromSlides;
const toJob = (id: number) => `/styles/learn/carousel?job=${id}`;
const open = (memory: Memory) => memory.jobs({ kind: "study" }).filter((j) => !j.settled);
// Whether it is counted with the others. Not without a link, as nothing would tell that it is the same post, and never twice.
const already = (memory: Memory, link: string) => (link ? memory.studied().find((p) => p.link === link) : undefined);
const isGoing = (j: JobRecord) => j.state === "going" || j.state === "waiting";
// On the Styles page: those that wait to be read, or were not finished.
export const waiting = (memory: Memory) => open(memory).map((j) => { const done = j.state === "done" && seenIn(j); return note(`${isGoing(j) ? "Jauntcut is learning from a carousel" : done ? "A new style is ready. Check it, then save it or not" : "Learning from a carousel was not finished"}. <a class="next" href="${toJob(j.id)}">${done ? "Check the style" : "Open it"}</a>`); }).join("");

// ---- the slides ----
const slideAt = (root: string, draft: string) => slidesOf(root, draft).map((f, i) => `/styles/slide/${draft}/${i + 1}?${Math.round(statSync(f).mtimeMs)}-${statSync(f).size}`);
const small = (label: string, says: string, does: string, given: object) => `<button type="button" class="b q" data-do="${does}" data-with="${safe(JSON.stringify(given))}" aria-label="${safe(says)}">${label}</button>`;
const dropHtml = (root: string, draft: string) => {
  const all = slideAt(root, draft), room = MOST_SLIDES - all.length;
  return `<div class="slides-in"><h2>Slides, in order</h2><p class="soft">Add ${LEAST_SLIDES} to ${MOST_SLIDES} screenshots. Cut off comments and names. Jauntcut makes them smaller and removes the location and time saved in them.</p>
${all.length ? `<ol class="slides">${all.map((src, i) => `<li><img src="${src}" alt="Slide ${i + 1}"><div><b>${i + 1}</b>${i ? small("‹", `Move slide ${i + 1} earlier`, "study/move", { draft, n: i + 1, to: i }) : ""}${i < all.length - 1 ? small("›", `Move slide ${i + 1} later`, "study/move", { draft, n: i + 1, to: i + 2 }) : ""}${small("×", `Remove slide ${i + 1}`, "study/out", { draft, n: i + 1 })}</div></li>`).join("")}</ol>` : ""}
${room ? `<div class="drop" data-drop="study/slide" data-with="${safe(JSON.stringify({ draft }))}" data-most="${MOST_BYTES}"><label>${icon("upload")}<span><b>Drop screenshots here, or</b> <span class="b q">Add screenshots</span><small>They are sorted by file name.</small></span><input type="file" accept="image/*" multiple></label><p role="status"></p></div>` : `<p class="soft">You have reached the maximum of ${MOST_SLIDES} slides.</p>`}</div>`;
};
const addForm = (ctx: Ctx, draft: string, shelf: Shelf | undefined): StepPage => {
  const n = slidesOf(ctx.root, draft).length, off = notReady(ctx) ?? (n < LEAST_SLIDES ? `Add at least ${LEAST_SLIDES} slides` : undefined);
  return { title: LEARN_FROM.carousel, body: split(`${crumb(toAdd(shelf), LEARN_FROM.carousel)}${head("Learn from screenshots", { lead: "Add a carousel you like, from any account. Jauntcut learns how it is built, never its text or pictures. You see the style first, then you save it or not." })}
${dropHtml(ctx.root, draft)}
${group(`${tick("whole", [{ value: "yes", label: "These are all the slides", note: "Take the tick away if some are missing" }], ["yes"])}
${field("link", "Link to the post (optional)", { value: linkedPost(ctx.root, draft)?.url, hint: "https://www.instagram.com/p/…" })}<p class="soft">Without a link you still get the style, but the post is not counted in what Jauntcut has learned from carousels.</p>${choose("shelf", Object.entries(SHELVES).map(([value, label]) => ({ value, label })), shelf, "Topic")}
${more("Likes (optional)", `<p class="soft">Fill in all five or none. Jauntcut compares the likes with four other posts of the same account. At least twice as many counts as a success.</p>${field("likes", "Likes on this post", { hint: "12.4K" })}<div class="four">${[1, 2, 3, 4].map((i) => field(`other${i}`, i === 1 ? "Likes on another post (1)" : `Another post (${i})`)).join("")}</div>`)}
<div class="acts">${act("Create the style", "study/start", { draft }, { off })}${n ? act("Delete these slides", "study/throw", { draft }, { look: "tint", bad: true, icon: "bin", ask: "Delete these slides?" }) : ""}</div>${workNote()}`, "add")}`, happens("carousel", false, `<p class="soft fine">The slides are sent to ${ASSISTANT.name}, through your own account, with your notes on earlier posts about this topic. The link and the likes are not sent. ${KEEPS}</p>`), PANE) };
};

// ---- what it saw ----
const LABEL = { promise: "What the first slide promises, or leaves unfinished", second: "What the second slide gives straight away", rule: "What stays the same on every slide", ask: "What the last slide asks for", fresh: "In words that fit any carousel" };
const said = (name: string, value: Said, label: string) => choose(name, SAID.map((s) => ({ value: s, label: SAYS[s] })), value, label);
const answerRow = (p: Pattern, a: { said: Said; slide: number | null } | undefined, whole: boolean) =>
  `<li class="answer">${p.whole && !whole ? `<p>${safe(p.says)}</p><p class="soft">Can’t tell, as not all slides are here</p>` : `${said(`say-${p.id}`, a?.said ?? "unsure", p.says)}${field(`at-${p.id}`, "Slide", { value: a?.slide ? String(a.slide) : "" })}`}</li>`;
const readForm = ({ root, memory }: Ctx, j: JobRecord, { draft, shelf, slides, whole, account, link }: AskedOf, seen: Seen): StepPage => {
  const there = already(memory, link), counts = !!link && !there;
  const patterns = memory.patterns(shelf), earlier = memory.studied(shelf), src = slideAt(root, draft), { notes } = seen;
  const fresh = seen.fresh.map((f, i) => `<li>${choose(`keep-${i}`, [{ value: "yes", label: "Add" }, { value: "no", label: "Skip" }], "yes", `New: ${f.says}`)}${field(`says-${i}`, LABEL.fresh, { value: f.says, rows: 2 })}${field(`slide-${i}`, "Slide", { value: f.slide ? String(f.slide) : "" })}
${earlier.length ? more(`What the ${earlier.length === 1 ? "earlier post does" : `${earlier.length} earlier posts do`}`, earlier.map((p) => f.whole && !p.whole ? `<p class="soft">@${safe(p.account)}, ${sayDay(p.day)}: can’t tell, as not all its slides were there</p>` : said(`was-${i}-${p.id}`, f.before.find((b) => b.post === p.id)?.said ?? "unsure", `@${p.account}, ${sayDay(p.day)}`)).join("")) : ""}</li>`);
  const saw = `${field("promise", LABEL.promise, { value: notes.promise, rows: 2 })}${field("second", LABEL.second, { value: notes.second, rows: 2 })}${field("rule", LABEL.rule, { value: notes.rule, rows: 2 })}
${field("gives", `What each slide gives (${slides} lines, one per slide)`, { value: notes.gives.map((g) => g.replace(/\s+/g, " ")).join("\n"), rows: Math.min(slides + 1, 14) })}${whole ? field("ask", LABEL.ask, { value: notes.ask, rows: 2 }) : `<p class="soft">What the last slide asks for can’t be told, as not all slides are here.</p>`}
${patterns.length ? `<h2>Does this carousel do this?</h2><p class="soft">“Can’t tell” is not counted.</p><ul class="rows">${patterns.map((p) => answerRow(p, seen.answers.find((a) => a.pattern === p.id), whole)).join("")}</ul>` : ""}${fresh.length ? `<h2>New things it does</h2><ul class="rows">${fresh.join("")}</ul>` : ""}`;
  const s = deckOf(seen, slides, whole);
  const form = group(`${styleFields(s, true, true, true)}${account || !counts ? "" : field("account", "Account", { value: seen.account ?? "", hint: "@name" })}
${counts ? more("What each slide does", saw) : ""}
<div class="acts">${act("Save the style", "study/keep", { job: j.id }, { ask: "Name this style", yes: "Save", words: nameWords(s.name, s.says) })}${throwAway(j)}</div>`, `read-${j.id}`);
  const beside = src.length ? `<div class="big-slide">${panels("slide", src.map((s, i) => ({ key: i + 1, html: `<img src="${s}" alt="Slide ${i + 1}">` })))}${picks("slide", src.map((s, i) => ({ key: i + 1, html: `<img src="${s}" alt="" loading="lazy">${i + 1}`, label: `Slide ${i + 1}` })), undefined, { row: true })}</div>` : `<p class="soft">The screenshots were deleted after one day. You can still save the style. Its thumbnail is then a cover made from its name.</p>`;
  return { title: "Check the new style", body: `<h1>Check the new style</h1><p class="lead">${account ? `From the post of @${safe(account)}. ` : ""}Correct anything that is wrong. ${counts ? `Saving also adds the post to what Jauntcut has learned about ${SHELVES[shelf].toLowerCase()}` : there ? "The post is already counted, so only the style is saved" : "Without a link the post is not counted, so only the style is saved"}. This comes from one post, so it may not work every time.</p><div class="read">${form}${beside}</div>` };
};
const throwAway = (j: JobRecord) => act("Don’t save", "study/throw", { job: j.id }, { quiet: true, bad: true, ask: "Don’t save this style? Its slides and what was learned are deleted. You can’t undo this.", no: "Go back" });

export const addPage = async (ctx: Ctx, { query }: At): Promise<StepPage | { to: string }> => {
  const id = query.get("job"), draft = query.get("draft"), asked = query.get("shelf"), shelf = isShelf(asked) ? asked : undefined; // none is chosen beforehand
  if (id !== null) {
    const j = /^[1-9]\d*$/.test(id) ? ctx.memory.job(Number(id)) : undefined;
    if (j?.kind !== "study") throw new Refused("This isn’t there any more");
    if (j.settled) return { to: HALF.carousels };
    const a = askedOf(j), seen = seenIn(j);
    if (a && seen && j.state === "done") return readForm(ctx, j, a, seen);
    const src = a ? slideAt(ctx.root, a.draft) : [];
    return { title: "Learning from a carousel", body: `${jobBox(j)}${src.length ? `<ol class="slides">${src.map((s, i) => `<li><img src="${s}" alt="Slide ${i + 1}"></li>`).join("")}</ol>` : ""}<p class="soft">If this is interrupted, it starts again from the first slide.</p><div class="acts">${throwAway(j)}${toLink(HALF.carousels, "Back to Styles", { look: "tint" })}</div>` };
  }
  if (!isDraft(draft) || isOver(ctx.root, draft)) return { to: `/styles/learn/carousel?${shelf ? `shelf=${shelf}&` : ""}draft=${newDraft()}` };
  const begun = open(ctx.memory).find((j) => askedOf(j)?.draft === draft), post = linkedPost(ctx.root, draft);
  return begun ? { to: toJob(begun.id) } : post?.as === "video" ? { to: `/styles/learn/video?draft=${draft}` } : addForm(ctx, draft, shelf ?? post?.shelf);
};

// ---- what the buttons do ----
const draftIn = (b: Body): string => {
  if (!isDraft(b.draft)) throw new Refused("These slides are no longer here. Add the post again");
  return b.draft;
};
// Of a post that is not studied yet. Afterwards what was seen would speak of other slides than those that are there.
const freeDraft = ({ memory }: Ctx, b: Body): string => {
  const draft = draftIn(b);
  if (open(memory).some((j) => askedOf(j)?.draft === draft)) throw new Refused("Jauntcut is already learning from this post. You can’t change the slides now");
  return draft;
};
const timesIn = (b: Body): number | undefined => {
  const all = ["likes", "other1", "other2", "other3", "other4"].map((n) => typed(b, n));
  if (all.every((s) => !s)) return undefined;
  if (all.some((s) => !s)) throw new Refused("Enter all five numbers or leave all five empty");
  const [likes, ...others] = all.map((s) => {
    const n = numberIn(s);
    if (n === undefined) throw new Refused(`“${s.slice(0, 40)}” is not a number. Write 1234 or 12.4K`);
    return n;
  });
  return timesUsual(likes, others);
};
const theStudy = ({ memory }: Ctx, b: Body): JobRecord => {
  const j = memory.job(number(b, "job"));
  if (j?.kind !== "study" || j.settled) throw new Refused("This style was already saved or deleted");
  return j;
};
const line = (b: Body, name: string, label: string, most = 300) => {
  const s = typed(b, name);
  if (!s) throw new Refused(`Fill in “${label}”`);
  if (s.length > most) throw new Refused(`Use ${most} characters or fewer for “${label}”`);
  return s;
};
const saidIn = (b: Body, name: string): Said => {
  const s = b[name] ?? "unsure";
  if (!(SAID as readonly unknown[]).includes(s)) throw new Refused("An answer is yes, no or can’t tell");
  return s as Said;
};
const slideIn = (b: Body, name: string, slides: number): number | undefined => {
  const s = typed(b, name);
  if (s && (!/^\d{1,2}$/.test(s) || Number(s) < 1 || Number(s) > slides)) throw new Refused(`There is no slide “${s.slice(0, 20)}”: give a number from 1 to ${slides}`);
  return s ? Number(s) : undefined;
};
const answerIn = (b: Body, say: string, at: string, slides: number): Answer => {
  const s = saidIn(b, say), slide = s === "yes" ? slideIn(b, at, slides) : undefined;
  return { said: s, ...(slide ? { slide } : {}) };
};

export const addActions: Record<string, Action> = {
  async slide(ctx, b) {
    const { root } = ctx, draft = freeDraft(ctx, b), jpeg = Buffer.from(typeof b.jpeg === "string" ? b.jpeg : "", "base64");
    putSlide(root, draft, slidesOf(root, draft).length + 1, jpeg);
    return {};
  },
  async move(ctx, b) {
    moveSlide(ctx.root, freeDraft(ctx, b), number(b, "n"), number(b, "to"));
    return {};
  },
  async out(ctx, b) {
    dropSlide(ctx.root, freeDraft(ctx, b), number(b, "n"));
    return {};
  },
  async start(ctx, b) {
    const { memory, root, runner } = ctx, draft = draftIn(b), slides = slidesOf(root, draft).length, off = notReady(ctx);
    if (off) throw new Refused(off);
    if (slides < LEAST_SLIDES) throw new Refused(`Add at least ${LEAST_SLIDES} slides`);
    const link = typed(b, "link") ? linkOf(typed(b, "link")) : "", account = typed(b, "account") ? accountOf(typed(b, "account")) : "", { shelf } = b;
    if (link) refuseVideo(link);
    if (!isShelf(shelf)) throw new Refused("Choose a topic");
    const there = already(memory, link), begun = open(memory).find((j) => { const a = askedOf(j); return (!!link && a?.link === link) || a?.draft === draft; });
    if (there && memory.styles().some((s) => s.from?.url === link)) return { go: `${toShelf(there.shelf)}#post-${there.id}`, say: `You already added this post on ${sayDay(there.day)}` };
    if (begun) return { go: toJob(begun.id), say: "You already added this post. Check it here" };
    const times = timesIn(b), job = runner.think("study", { what: "Learning from a carousel", input: { draft, shelf, slides, whole: Array.isArray(b.whole) && b.whole.includes("yes"), link, account, ...(times === undefined ? {} : { times }) } satisfies AskedOf });
    return { go: toJob(job), job };
  },
  async keep(ctx, b) {
    const { memory, root, now } = ctx, j = theStudy(ctx, b), a = askedOf(j), seen = seenIn(j);
    if (!a || !seen || j.state !== "done") throw new Refused("This is not finished yet");
    const { slides, whole, shelf, link } = a, there = already(memory, link), style = styleIn(b, true), from = (by: string) => ({ ...(link ? { url: link } : {}), ...(by ? { by: `@${by}` } : {}), day: dayOf(now) });
    const picture = () => tryThumb(slidesOf(root, a.draft).map((file, i) => ({ file, at: i + 1 })), "carousel"); // before the slides go
    const saved = (id: string, jpeg: Buffer | undefined) => { const thumb = keepThumb(root, id, jpeg); dropDraft(root, a.draft); return { go: toStyle(id, true), say: saidSaved(style.name, "carousel", thumb) }; };
    if (!link || there) {
      const jpeg = await picture();
      return saved(memory.together(() => { const id = memory.addStyle(style, from(there?.account ?? a.account)); memory.emptyJob(j.id); return id; }), jpeg);
    }
    const gives = typed(b, "gives").split("\n").map((l) => l.trim()).filter(Boolean);
    if (gives.length !== slides) throw new Refused(`Write ${slides} lines, one per slide. You have ${gives.length}`);
    const notes: Notes = { promise: line(b, "promise", LABEL.promise), second: line(b, "second", LABEL.second), rule: line(b, "rule", LABEL.rule), gives, ask: whole ? line(b, "ask", LABEL.ask) : "" };
    const answers = Object.fromEntries(memory.patterns(shelf).map((p): [string, Answer] => [p.id, p.whole && !whole ? { said: "unsure" } : answerIn(b, `say-${p.id}`, `at-${p.id}`, slides)]));
    const fresh = seen.fresh.flatMap((f, i) => (b[`keep-${i}`] !== "yes" ? [] : [{
      says: line(b, `says-${i}`, LABEL.fresh, 160), ...(f.whole ? { whole: true } : {}), said: f.said, slide: slideIn(b, `slide-${i}`, slides),
      before: Object.fromEntries(memory.studied(shelf).map((p) => [p.id, saidIn(b, `was-${i}-${p.id}`)])),
    }]));
    const { times } = a, account = a.account || accountOf(typed(b, "account")), jpeg = await picture();
    return saved(memory.together(() => {
      const id = memory.addStyle(style, from(account));
      memory.keepStudy({ link, account, shelf, day: dayOf(now), slides, whole, ...(times === undefined ? {} : { times }), notes }, answers, fresh);
      memory.emptyJob(j.id);
      return id;
    }), jpeg);
  },
  async throw(ctx, b) {
    if (b.job === undefined) {
      const draft = freeDraft(ctx, b), go = toAdd(linkedPost(ctx.root, draft)?.shelf);
      dropDraft(ctx.root, draft);
      return { go };
    }
    const j = theStudy(ctx, b), a = askedOf(j);
    if (isGoing(j)) await ctx.runner.stop(j.id);
    if (a) dropDraft(ctx.root, a.draft);
    ctx.memory.emptyJob(j.id);
    return { go: HALF.carousels, say: "Not saved" };
  },
};
