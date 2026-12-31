// Learning from a carousel: its slides and where it is from, then what the assistant saw in it, for the person to put
// right. Nothing counts before Save the style, and nothing of it stays on this Mac after Throw away.
import { statSync } from "node:fs";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { ASSISTANT } from "../assistant";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { accountOf, type Answer, isShelf, linkOf, type Notes, numberIn, type Pattern, type Said, SAID, SHELVES, type Shelf, timesUsual } from "../study-rules";
import { notReady, sayDay } from "./idea-view";
import { dropDraft, dropSlide, isDraft, isOver, LEAST_SLIDES, moveSlide, MOST_BYTES, newDraft, putSlide, slidesOf } from "./study-files";
import { type AskedOf, askedOf, deckOf, type Seen, seenIn } from "./study-jobs";
import { linkedPost } from "./learn-files";
import { said as typed, styleFields, styleIn } from "./style-form";
import { HALF } from "./styles-top";
import { type Action, type At, type Body, type Ctx, type JobRecord, number, Refused, type StepPage } from "./types";
import { act, choose, field, group, jobBox, more, note, panels, picks, safe, tick } from "./ui";

export const SAYS: Record<Said, string> = { yes: "Yes", no: "No", unsure: "Can’t tell" };
export const toShelf = (shelf: Shelf) => `${HALF.carousels}&shelf=${shelf}`, toAdd = (shelf: Shelf) => `/styles/learn/carousel?shelf=${shelf}`;
const toJob = (id: number) => `/styles/learn/carousel?job=${id}`;
const open = (memory: Memory) => memory.jobs({ kind: "study" }).filter((j) => !j.settled);
// Whether it is counted with the others. Not without a link, as nothing would tell that it is the same post, and never twice.
const already = (memory: Memory, link: string) => (link ? memory.studied().find((p) => p.link === link) : undefined);
const isGoing = (j: JobRecord) => j.state === "going" || j.state === "waiting";
// On the Styles page: those that wait to be read, or were not finished.
export const waiting = (memory: Memory) => open(memory).map((j) => note(`${isGoing(j) ? "Jauntcut is learning from a carousel" : seenIn(j) && j.state === "done" ? "A style learned from a carousel is ready for you to read. Save it, or throw it away" : "Learning from a carousel was not finished"}. <a href="${toJob(j.id)}">${j.state === "done" ? "Read it" : "See it"}</a>`)).join("");

// ---- the slides ----
const slideAt = (root: string, draft: string) => slidesOf(root, draft).map((f, i) => `/styles/slide/${draft}/${i + 1}?${Math.round(statSync(f).mtimeMs)}-${statSync(f).size}`);
const small = (label: string, says: string, does: string, given: object) => `<button type="button" class="b q" data-do="${does}" data-with="${safe(JSON.stringify(given))}" aria-label="${safe(says)}">${label}</button>`;
const dropHtml = (root: string, draft: string) => {
  const all = slideAt(root, draft), room = MOST_SLIDES - all.length;
  return `<div class="slides-in"><h2>Its slides, in order</h2><p class="soft">Screenshots of ${LEAST_SLIDES} to ${MOST_SLIDES} slides. Crop away comments and names that aren’t part of the post. They are made smaller here first, which also takes out the place and time stored in them.</p>
${all.length ? `<ol class="slides">${all.map((src, i) => `<li><img src="${src}" alt="Slide ${i + 1}"><div><b>${i + 1}</b>${i ? small("‹", `Move slide ${i + 1} earlier`, "study/move", { draft, n: i + 1, to: i }) : ""}${i < all.length - 1 ? small("›", `Move slide ${i + 1} later`, "study/move", { draft, n: i + 1, to: i + 2 }) : ""}${small("×", `Take out slide ${i + 1}`, "study/out", { draft, n: i + 1 })}</div></li>`).join("")}</ol>` : ""}
${room ? `<div class="drop" data-drop="study/slide" data-with="${safe(JSON.stringify({ draft }))}" data-most="${MOST_BYTES}"><label><input type="file" accept="image/*" multiple><span><b>${all.length ? "Add more slides" : "Drop the slides here"}</b> or choose them. They are put in order by their names.</span></label><p role="status"></p></div>` : `<p class="soft">That is as many as a post can have.</p>`}</div>`;
};
const addForm = (ctx: Ctx, draft: string, shelf: Shelf): StepPage => {
  const n = slidesOf(ctx.root, draft).length, off = notReady(ctx) ?? (n < LEAST_SLIDES ? `Add at least ${LEAST_SLIDES} slides` : undefined);
  return { title: "Learn from a carousel", body: `<p class="lead">A carousel that made you stop, whoever made it. Jauntcut takes how it is told, never its words or pictures. You save that as a style, or throw it away.</p>
${dropHtml(ctx.root, draft)}
${group(`${tick("whole", [{ value: "yes", label: "These are all its slides", note: "Else its last slide and its length can’t be told" }], ["yes"])}
${field("link", "Link to the post, if you have it", { value: linkedPost(ctx.root, draft)?.url, hint: "https://www.instagram.com/p/…" })}<p class="soft">Without a link the style is saved, but the post isn’t counted with the others.</p>${choose("shelf", Object.entries(SHELVES).map(([value, label]) => ({ value, label })), shelf, "What it is about")}
${more("How did it do? You can leave this out", `<p class="soft">With these Jauntcut works out how many times the account’s usual it had. Twice or more says that it did well. Without them it counts as one you like.</p>${field("likes", "Likes of this post", { hint: "12.4K" })}<div class="four">${[1, 2, 3, 4].map((i) => field(`other${i}`, i === 1 ? "Likes of four others there" : `Other ${i}`)).join("")}</div>`)}
<p class="soft">Learning sends these slides to ${ASSISTANT.name}, under your own plan, with what you kept about earlier posts of this kind. The link and the likes you type are not sent. The pictures are deleted once you save the style or throw it away, or after a day.</p>
<div class="acts">${act("Learn from this post", "study/start", { draft }, { off })}${n ? act("Throw away", "study/throw", { draft }, { quiet: true, ask: "Throw these slides away?" }) : `<a class="b q" href="${toShelf(shelf)}">Back</a>`}</div>`, "add")}` };
};

// ---- what it saw ----
const said = (name: string, value: Said, label: string) => choose(name, SAID.map((s) => ({ value: s, label: SAYS[s] })), value, label);
const answerRow = (p: Pattern, a: { said: Said; slide: number | null } | undefined, whole: boolean) =>
  `<li class="answer">${p.whole && !whole ? `<p>${safe(p.says)}</p><p class="soft">Can’t tell, as not all slides are here</p>` : `${said(`say-${p.id}`, a?.said ?? "unsure", p.says)}${field(`at-${p.id}`, "Slide", { value: a?.slide ? String(a.slide) : "" })}`}</li>`;
const readForm = ({ root, memory }: Ctx, j: JobRecord, { draft, shelf, slides, whole, account, link }: AskedOf, seen: Seen): StepPage => {
  const there = already(memory, link), counts = !!link && !there;
  const patterns = memory.patterns(shelf), earlier = memory.studied(shelf), src = slideAt(root, draft), { notes } = seen;
  const fresh = seen.fresh.map((f, i) => `<li>${choose(`keep-${i}`, [{ value: "yes", label: "Add it" }, { value: "no", label: "Leave it out" }], "yes", `Something new it does: ${f.says}`)}${field(`says-${i}`, "In words that can be asked of any carousel", { value: f.says, rows: 2 })}${field(`slide-${i}`, "Slide", { value: f.slide ? String(f.slide) : "" })}
${earlier.length ? more(`What the ${earlier.length === 1 ? "earlier post does" : `${earlier.length} earlier posts do`}`, earlier.map((p) => f.whole && !p.whole ? `<p class="soft">@${safe(p.account)}, ${sayDay(p.day)}: can’t tell, as not all its slides were there</p>` : said(`was-${i}-${p.id}`, f.before.find((b) => b.post === p.id)?.said ?? "unsure", `@${p.account}, ${sayDay(p.day)}`)).join("")) : ""}</li>`);
  const saw = `${field("promise", "What the first slide promises, or leaves unfinished", { value: notes.promise, rows: 2 })}${field("second", "What the second slide gives straight away", { value: notes.second, rows: 2 })}${field("rule", "What holds the slides together", { value: notes.rule, rows: 2 })}
${field("gives", `What each slide gives, one line for each of the ${slides}`, { value: notes.gives.map((g) => g.replace(/\s+/g, " ")).join("\n"), rows: Math.min(slides + 1, 14) })}${whole ? field("ask", "What the last slide asks for", { value: notes.ask, rows: 2 }) : `<p class="soft">What the last slide asks for can’t be told, as not all slides are here.</p>`}
${patterns.length ? `<h2>Does it do this?</h2><p class="soft">“Can’t tell” counts neither way.</p><ul class="rows">${patterns.map((p) => answerRow(p, seen.answers.find((a) => a.pattern === p.id), whole)).join("")}</ul>` : ""}${fresh.length ? `<h2>New in this post</h2><ul class="rows">${fresh.join("")}</ul>` : ""}`;
  const form = group(`${styleFields(deckOf(seen, slides, whole), true, true)}${account || !counts ? "" : field("account", "Whose post it is", { value: seen.account ?? "", hint: "@name" })}
${counts ? more("What it saw, slide by slide, and what it has in common with others", saw) : ""}
<div class="acts">${act("Save the style", "study/keep", { job: j.id })}${throwAway(j)}</div>`, `read-${j.id}`);
  const beside = src.length ? `<div class="big-slide">${panels("slide", src.map((s, i) => ({ key: i + 1, html: `<img src="${s}" alt="Slide ${i + 1}">` })))}${picks("slide", src.map((s, i) => ({ key: i + 1, html: `<img src="${s}" alt="" loading="lazy">${i + 1}`, label: `Slide ${i + 1}` })), undefined, { row: true })}</div>` : `<p class="soft">Its slides are gone: they are kept for a day. You can still save the style.</p>`;
  return { title: "What it learned", body: `<p class="lead">${account ? `From the post of @${safe(account)}. ` : ""}Put right what is wrong and give it a name you will know again. ${counts ? `Saving also counts it with the other carousels about ${SHELVES[shelf].toLowerCase()}` : there ? "The post is counted already, so only the style is saved" : "Without a link the post isn’t counted with others, so only the style is saved"}. This is how one carousel is told, and no proof that it works.</p><div class="read">${form}${beside}</div>` };
};
const throwAway = (j: JobRecord) => act("Throw away", "study/throw", { job: j.id }, { quiet: true, ask: "Throw this style away? Its slides and what was learned from them are deleted. This can’t be undone." });

export const addPage = async (ctx: Ctx, { query }: At): Promise<StepPage | { to: string }> => {
  const id = query.get("job"), draft = query.get("draft"), asked = query.get("shelf"), shelf: Shelf = isShelf(asked) ? asked : "go";
  if (id !== null) {
    const j = /^[1-9]\d*$/.test(id) ? ctx.memory.job(Number(id)) : undefined;
    if (j?.kind !== "study") throw new Refused("This isn’t there any more");
    if (j.settled) return { to: HALF.carousels };
    const a = askedOf(j), seen = seenIn(j);
    if (a && seen && j.state === "done") return readForm(ctx, j, a, seen);
    const src = a ? slideAt(ctx.root, a.draft) : [];
    return { title: "Learning from a carousel", body: `${jobBox(j)}${src.length ? `<ol class="slides">${src.map((s, i) => `<li><img src="${s}" alt="Slide ${i + 1}"></li>`).join("")}</ol>` : ""}<p class="soft">Its conversation is not saved on your Mac, so after a break it starts from the first slide again.</p><div class="acts">${throwAway(j)}<a class="b q" href="${toShelf(a?.shelf ?? "go")}">Back to Styles</a></div>` };
  }
  if (!isDraft(draft) || isOver(ctx.root, draft)) return { to: `${toAdd(shelf)}&draft=${newDraft()}` };
  const begun = open(ctx.memory).find((j) => askedOf(j)?.draft === draft);
  return begun ? { to: toJob(begun.id) } : addForm(ctx, draft, shelf);
};

// ---- what the buttons do ----
const draftIn = (b: Body): string => {
  if (!isDraft(b.draft)) throw new Refused("This isn’t there any more. Add the post again");
  return b.draft;
};
// Of a post that is not studied yet. Afterwards what was seen would speak of other slides than those that are there.
const freeDraft = ({ memory }: Ctx, b: Body): string => {
  const draft = draftIn(b);
  if (open(memory).some((j) => askedOf(j)?.draft === draft)) throw new Refused("Jauntcut is learning from this post already, so its slides stay as they are");
  return draft;
};
const timesIn = (b: Body): number | undefined => {
  const all = ["likes", "other1", "other2", "other3", "other4"].map((n) => typed(b, n));
  if (all.every((s) => !s)) return undefined;
  if (all.some((s) => !s)) throw new Refused("Give the likes of this post and of four others there, or leave all five empty");
  const [likes, ...others] = all.map((s) => {
    const n = numberIn(s);
    if (n === undefined) throw new Refused(`“${s.slice(0, 40)}” is not a number of likes. Write 1234 or 12.4K`);
    return n;
  });
  return timesUsual(likes, others);
};
const theStudy = ({ memory }: Ctx, b: Body): JobRecord => {
  const j = memory.job(number(b, "job"));
  if (j?.kind !== "study" || j.settled) throw new Refused("This isn’t there any more: it was saved or thrown away");
  return j;
};
const line = (b: Body, name: string, what: string, most = 300) => {
  const s = typed(b, name);
  if (!s) throw new Refused(`Say ${what}`);
  if (s.length > most) throw new Refused(`Too long: say ${what} in ${most} letters at most`);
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
    if (!isShelf(shelf)) throw new Refused("Choose the kind of topic it is about");
    const there = already(memory, link), begun = open(memory).find((j) => { const a = askedOf(j); return (!!link && a?.link === link) || a?.draft === draft; });
    if (there && memory.styles().some((s) => s.from?.url === link)) return { go: `${toShelf(there.shelf)}#post-${there.id}`, say: `Jauntcut learned from this post already, on ${sayDay(there.day)}` };
    if (begun) return { go: toJob(begun.id), say: "This post is there already, and waits for you" };
    const times = timesIn(b), job = runner.think("study", { what: "Learning from a carousel", input: { draft, shelf, slides, whole: Array.isArray(b.whole) && b.whole.includes("yes"), link, account, ...(times === undefined ? {} : { times }) } satisfies AskedOf });
    return { go: toJob(job), job };
  },
  async keep(ctx, b) {
    const { memory, root, now } = ctx, j = theStudy(ctx, b), a = askedOf(j), seen = seenIn(j);
    if (!a || !seen || j.state !== "done") throw new Refused("This isn’t finished");
    const { slides, whole, shelf, link } = a, there = already(memory, link), style = styleIn(b, true), from = (by: string) => ({ ...(link ? { url: link } : {}), ...(by ? { by: `@${by}` } : {}), day: dayOf(now) });
    const saved = () => { dropDraft(root, a.draft); return { go: toShelf(shelf), say: `“${style.name}” is saved. Press Use it for your next carousel` }; };
    if (!link || there) {
      memory.together(() => { memory.addStyle(style, from(there?.account ?? a.account)); memory.emptyJob(j.id); });
      return saved();
    }
    const gives = typed(b, "gives").split("\n").map((l) => l.trim()).filter(Boolean);
    if (gives.length !== slides) throw new Refused(`Say what each of the ${slides} slides gives, one line for each. There ${gives.length === 1 ? "is 1 line" : `are ${gives.length} lines`}`);
    const notes: Notes = { promise: line(b, "promise", "what the first slide promises"), second: line(b, "second", "what the second slide gives"), rule: line(b, "rule", "what holds the slides together"), gives, ask: whole ? line(b, "ask", "what the last slide asks for, or that it asks for nothing") : "" };
    const answers = Object.fromEntries(memory.patterns(shelf).map((p): [string, Answer] => [p.id, p.whole && !whole ? { said: "unsure" } : answerIn(b, `say-${p.id}`, `at-${p.id}`, slides)]));
    const fresh = seen.fresh.flatMap((f, i) => (b[`keep-${i}`] !== "yes" ? [] : [{
      says: line(b, `says-${i}`, "what is new in one sentence, or leave it out", 160), ...(f.whole ? { whole: true } : {}), said: f.said, slide: slideIn(b, `slide-${i}`, slides),
      before: Object.fromEntries(memory.studied(shelf).map((p) => [p.id, saidIn(b, `was-${i}-${p.id}`)])),
    }]));
    const { times } = a, account = a.account || accountOf(typed(b, "account"));
    memory.together(() => {
      memory.addStyle(style, from(account));
      memory.keepStudy({ link, account, shelf, day: dayOf(now), slides, whole, ...(times === undefined ? {} : { times }), notes }, answers, fresh);
      memory.emptyJob(j.id);
    });
    return saved();
  },
  async throw(ctx, b) {
    if (b.job === undefined) {
      dropDraft(ctx.root, freeDraft(ctx, b));
      return { go: "/styles/learn" };
    }
    const j = theStudy(ctx, b), a = askedOf(j);
    if (isGoing(j)) await ctx.runner.stop(j.id);
    if (a) dropDraft(ctx.root, a.draft);
    ctx.memory.emptyJob(j.id);
    return { go: toShelf(a?.shelf ?? "go"), say: "Thrown away. Nothing of it is left" };
  },
};
