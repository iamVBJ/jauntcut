// How the Research step looks (its code name is words): the heading, a track of the lines or slides, the list of them (words-list.ts), a
// panel beside it with the viewer questions and the sources, what opens over the page, and at the foot what is left to do. What its buttons do is in words.ts, and in the browser in look/client-research.ts.
// Every word from a file, a job or a page goes through safe().
import type { Carousel, Slide } from "../../src/carousel/schema";
import { NAMES } from "../../src/language";
import { spokenText, type StoryLine } from "../../src/story/timing";
import { ASSISTANT } from "../assistant";
import { icon, type IconName } from "../look/icons";
import { versionOf } from "../mcp-files";
import { dayOf, voiceOn } from "../next-step";
import { inFull, plainProblem } from "../plain-words";
import { SECONDS } from "../script-rules";
import { lineToRecord } from "../voice-print";
import { pickedOf } from "./directions-plan";
import { byHand } from "./files";
import { alsoAgain, credits, forVideo, toRecord, voicesOf } from "./line-costs";
import type { LineVoices } from "./line-voices";
import { and, NAMED } from "./look-view";
import { LOST } from "./series-number";
import type { State } from "./state";
import { inspector } from "./step-parts";
import { styleOf, styleWrong } from "./style-keep";
import { sweepingIn } from "./sweeping";
import { type Ctx, type JobRecord, Refused, STEP } from "./types";
import { act, facts, field, group, head, link, more, NEXT, note, safe, split, toLink, workNote } from "./ui";
import { arrivedHtml, askedIn, boxHtml, chipOf, entriesOf, type Entry, entryHtml, extrasOf, fieldsOf, fixHtml, isPart, leadHtml, type LineJob, leftOf, type Off, pictureOf, picturesHtml, type Shown, tap, reasonOf, shownOf, trackHtml, two, voiceOf, whyOff } from "./words-list";
import { isCleared, standsIn } from "./words-check";
import { FILE, putIn, resultOf, type Swept, sweptOf, type Told, toldOf } from "./words-keep";
import { aboutWhich, alongside, cueProblems, draftedIn, draftedWords, isEmpty, type Judged, judge, nameOf, newProblems, onlyMoved, printOf, type Result, saidHere, saidOtherwise, stepsOf, stillSaid, textsOf, unitOf, withDraft, type Words } from "./words-shape";
import { spoken } from "./words-type";

export const WAY = "words";
const LEAD = "The text of your post, and the web pages its facts come from.";
const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") || url : url);

// ---- what a change costs ----
export const recordedNow = (ctx: Ctx, slug: string, w: Words) => w.kind === "story" && voiceOn(ctx.root, slug, w.it).recorded;
const LOSES = (ctx: Ctx, slug: string, w: Words) => (byHand(ctx.root, slug, FILE[w.kind]) && !isEmpty(w) ? LOST : undefined); // asked before anything is saved
const costsOf = (ctx: Ctx, s: State, w: Words, next: Words, n?: number): string[] => {
  const says: string[] = [];
  if (w.kind === "story" && next.kind === "story") {
    const v = voicesOf(ctx, s.slug, w)!, was = n && w.it.lines[n - 1], now = n && next.it.lines[n - 1], lines = next.it.lines, again = toRecord(v, lines, lines.map((l) => lineToRecord(l, next.it))), about = `for about ${credits(spokenText(again).length)} ElevenLabs credits.`;
    const many = again.length === lines.length ? `You will have to record again, ${about}` : `${again.length} ${again.length === 1 ? "line has" : "lines have"} to be recorded again, ${about}`;
    if (was && now && v.lines[n - 1]?.src) { if (spokenText([was]) !== spokenText([now])) says.push(`This line is recorded. The new text has to be recorded again, for about ${credits(spokenText([now]).length)} ElevenLabs credits.${alsoAgain(v.lines[n - 1])}`); }
    else if (again.length && spokenText(w.it.lines) !== spokenText(lines) && recordedNow(ctx, s.slug, w)) says.push(`${n ? "This line" : "The voice"} is already recorded. ${many}`);
  }
  if (s.approved.length) says.push(`You will have to approve ${and(s.approved.map((a) => NAMED[a]))} again.`);
  return says;
};
const cost = (ctx: Ctx, s: State, w: Words, next: Words): string | undefined => {
  const lost = LOSES(ctx, s.slug, w), says = [...costsOf(ctx, s, w, next), ...(lost ? [lost] : [])];
  return says.length ? `${says.join(" ")} Use the new version?` : undefined;
};
// The check again, on what would be written: one piece may leave what was wrong before, all of it may not. A correction may leave what
// the typed text it began from lacked too: saving asks for that.
export const stillWrong = (ctx: Ctx, w: Words, next: Words, r: Exclude<Result, { cannot: string }>) => {
  const today = dayOf(ctx.now), after = judge(next, today).problems;
  if (r.part === "all") return after;
  const wrong = newProblems(judge(w, today).problems, after), bare = (p: string) => p.replace(/"[\s\S]*"/, ""), had = r.how === "correct" && r.draft ? judge(withDraft(next, r.n, r.draft), today).problems.filter((p) => aboutWhich(p) === r.n).map(bare) : [];
  return wrong.filter((p) => !had.includes(bare(p)));
};

// ---- the words themselves ----
const words = (s: string, w: Words) => (w.it.language ? `<span lang="${w.it.language}">${safe(s)}</span>` : safe(s));
const quoted = (says: string[], w: Words) => says.map((x) => `“${words(x, w)}”`).join(", ");
const list = (items: string[], cls = "rows") => (items.length ? `<ul class="${cls}">${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const small = (html: string) => `<small class="soft">${html}</small>`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
// What the check found, for the screen. It is put into plain words only here, after it was compared and sorted.
export const found = inFull;
const lineHtml = (l: StoryLine, w: Words) => `${words(l.caption, w)}${saidOtherwise(l) ? `<br>${small(spoken(l.say!, w))}` : ""}`;
const slideHtml = (s: Slide, w: Words) => [
  ...Object.values(s.words).map((t) => words(t, w)),
  ...(s.passport ? [words(s.passport, w)] : []),
  ...(s.stops ?? []).map((p) => `${safe(`${p.from} to ${p.to}`)} ${words(p.name, w)}${p.known ? `, ${words(p.known, w)}` : ""}${p.way ? `<br>${small(`${safe(`${p.way.minutes} minutes by ${p.way.by}`)}${p.way.says ? `, shown as ${words(p.way.says, w)}` : ""}`)}` : ""}`),
  ...(s.pins ?? []).map((p) => `${words(p.name, w)}${p.known ? `: ${words(p.known, w)}` : ""}`),
].join("<br>");
const pictureHtml = (s: Slide, w: Words) => (w.kind === "carousel" && w.photos ? "" : `<p class="soft">Picture: ${words(s.alt ?? "", w)}</p>`);
const unitHtml = (w: Words, n: number) => {
  const u = unitOf(w, n);
  if (u === undefined) return "";
  return typeof u === "string" ? `<p class="caption">${words(u, w)}</p>` : "caption" in u ? `<p>${lineHtml(u, w)}</p>${u.stay ? small("Same picture as the line before") : ""}` : `<p>${slideHtml(u, w)}</p>${pictureHtml(u, w)}`;
};
// check: what the fact check found, and checking: that of an older text is at work. off: why the assistant can't be asked. busy: why nothing can be saved or agreed to. line: what jobs are at or made for one line, and writing: one of them still runs. rewriting: a job works on all of the text.
export type Seen = { ctx: Ctx; slug: string; version: string; s: State; w: Words; j: Judged; told: Told[]; swept: Swept[]; check: ReturnType<typeof standsIn>; checking?: boolean; off?: string; busy?: string; lines?: Map<number, LineJob>; writing?: boolean; rewriting?: boolean };

// ---- where the facts come from ----
const source = (url: string, claim?: string, more = "", brief = false) => `<div class="source${brief ? " rs-short" : ""}">${/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${icon("link", "s")}<span>${safe(host(url))}</span></a>` : "<b>Worked out by Jauntcut</b>"}${claim ? `<p>${safe(claim)}</p>` : ""}${/^https?:/.test(url) ? "" : small(safe(inFull(url)))}${more}</div>`;
// Nobody noted when these were read, so what they say may be old. That is said as what to do about it. all: of how many sources.
const undatedOf = (n: number, all: number) => `Some facts may have changed. Look at ${n < all ? `${n} of the ${all} sources` : all === 1 ? "the source" : `the ${all} sources`} once more?`;
const textsIn = (w: Words, n: number) => (w.kind === "story" ? (w.it.lines[n - 1] ? [w.it.lines[n - 1].caption] : []) : n ? (w.it.slides[n - 1] ? textsOf(w.it.slides[n - 1]) : []) : [w.it.caption]);
type Behind = { url: string; claim?: string; backs: string[]; day?: string }; // backs: only the words of this line. day: when it was read, which only tells a new reading from an old one
type Read = (url: string) => string | undefined; // what a page was noted to say
const behindAll = (w: Words, read: Read): Behind[] => (w.kind === "story" ? w.it.sources.map((s) => ({ url: s.url, claim: s.claim, day: s.checked, backs: s.backs ?? [] })) : w.it.facts.map((f) => ({ url: f.url, claim: read(f.url), day: f.checked, backs: f.backs })));
const onlyFor = (all: Behind[], is: (words: string) => boolean): Behind[] => all.map((s) => ({ ...s, backs: s.backs.filter(is) })).filter((s) => s.backs.length);
const behind = (w: Words, n: number, read: Read) => onlyFor(behindAll(w, read), (b) => saidHere(w, n, b));
// One of them on the page. With several texts on a slide each says which of them it is for.
const cardHtml = (w: Words, n: number, { url, claim, backs }: Behind) => {
  const texts = textsIn(w, n), part = texts.length > 1 ? backs : backs.filter((b) => !texts.includes(b)); // all of it needs no saying
  return source(url, claim, part.length ? small(`For ${quoted(part, w)}`) : "", !claim);
};
const differHtml = (w: Words, approved = false) => {
  const all = w.it.differ;
  if (!all?.length) return all ? `<p class="soft">No disagreement was found between the sources.</p>` : approved ? "" : note("Jauntcut did not note if the sources disagree. For important facts, compare them yourself.");
  return `<section class="differ"><h2>Where the sources disagree</h2>${approved ? "" : `<p class="soft">Read this part before you approve the text.</p>`}${list(all.map((d) => `<b>${safe(d.about)}</b>${d.says.map((s) => `<br>${safe(s.who)}: ${safe(s.what)} <small>${link(s.url, host(s.url))}</small>`).join("")}<br>What the text does: ${safe(d.does)}`))}</section>`;
};
// ---- the panel beside the list: viewer questions, sources, and the sources of the line that is open ----
const usedBy = (entries: Entry[], w: Words, backs: string[]) => entries.flatMap((e) => { const words = backs.find((b) => saidHere(w, e.n, b)); return words === undefined ? [] : [{ e, words }]; });
const leads = (all: { e: Entry; words: string }[]) => (all.length ? `<span class="rs-nums">${all.map(({ e, words }) => leadHtml(e, words)).join("")}</span>` : "");
const siteHtml = (url: string) => (/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${safe(host(url))}</a>` : "<b>Worked out by Jauntcut</b>");
// Where one name stands several times in a list and nothing is written below it, each says which page it is: the title in an address of
// Wikipedia, or else, and where that is the same too, the first words it stands for. On one line, cut where that ends.
const titleIn = (url: string) => { const at = /^https?:\/\/[^/]+\/wiki\/([^?#]+)/.exec(url)?.[1]; try { return at ? decodeURIComponent(at).replaceAll("_", " ") : ""; } catch { return ""; } };
// What an address says of its page, where two pages of one site would have the same name: its last part, without the numbers in it.
const addressIn = (url: string) => { const at = /^https?:\/\/[^/]+\/(?:[^?#]*\/)?([^/?#]+)\/?(?:[?#]|$)/.exec(url)?.[1].replace(/\.\w{2,5}$/, "").split(/[-_]+/).filter((x) => x && !/^\d+$/.test(x)) ?? []; return at.length > 1 && at.every((x) => /^[\w’']+$/.test(x)) ? at.join(" ").replace(/^./, (x) => x.toUpperCase()) : ""; };
const whichPage = (all: Behind[], s: Behind, w: Words) => {
  const same = all.filter((x) => host(x.url) === host(s.url)), title = titleIn(s.url);
  if (same.length < 2 || s.claim || !/^https?:/.test(s.url)) return "";
  const own = title && same.filter((x) => titleIn(x.url) === title).length === 1;
  return own ? `<span class="rs-which-page" title="${safe(title)}">${safe(title)}</span>` : s.backs.length ? `<span class="rs-which-page" title="${safe(s.backs[0])}">“${words(s.backs[0], w)}”</span>` : "";
};
const saysHtml = (url: string, claim?: string) => `${claim ? `<p>${safe(claim)}</p>` : ""}${/^https?:/.test(url) ? "" : small(safe(inFull(url)))}`;
// Words it stands behind that are in no line, such as those of a map, are shown, as no number leads to them.
const everySource = (w: Words, entries: Entry[]) => list((w.kind === "story" ? w.it.sources.map((s) => ({ ...s, backs: s.backs ?? [] })) : (w.it as Carousel).facts.map((f) => ({ claim: "", url: f.url, backs: f.backs, shows: [] as string[] })))
  .map((s, _, all) => `<div class="rs-by">${siteHtml(s.url)}${whichPage(all, s, w)}${leads(usedBy(entries, w, s.backs))}</div>${saysHtml(s.url, s.claim)}${[...s.backs.filter((b) => !entries.some((e) => saidHere(w, e.n, b))), ...(s.shows ?? [])].map((b) => small(`“${words(b, w)}”`)).join("")}`), "rs-ss") || `<p class="soft">There are no sources yet.</p>`;
const everyQuestion = (j: Judged, w: Words, entries: Entry[]) => `<ul class="rs-qs">${j.answered.map((a) => { const e = entries.find((x) => x.n === a.line); return `<li><button type="button" data-rs-do="show" data-rs-with="${a.line}"><span>${words(a.ask, w)}</span>${e ? chipOf(e) : ""}</button></li>`; }).join("")}${j.open.map((o) => `<li class="rs-un"><span>${words(o.ask, w)}</span><small>Not answered: ${safe(o.leftOpen)}</small></li>`).join("")}</ul>`;
// The sources of one line: a sign and what the page says, and both of them open it. Where nothing was noted, which page it is, or the site.
// data-rs-backs: the words a source stands for. They are not written again here, but shown in the open line when somebody points at it.
const linksHtml = (all: Behind[]) => {
  const twin = (s: Behind) => all.some((o) => o.url !== s.url && !o.claim && host(o.url) === host(s.url));
  const its = all.map((s) => ({ ...s, says: s.claim || titleIn(s.url) || (twin(s) && addressIn(s.url)) || host(s.url) })), each = its.filter((s, i) => its.findIndex((o) => o.url === s.url && o.says === s.says) === i);
  const item = (s: (typeof its)[number]) => {
    const web = /^https?:\/\//.test(s.url), says = `<span>${safe(web ? s.says : `Worked out by Jauntcut${s.claim ? `: ${s.claim}` : ""}`)}</span>`, backs = its.filter((o) => o.url === s.url && o.says === s.says).flatMap((o) => o.backs);
    return `<li data-rs-backs="${safe(JSON.stringify(backs))}">${web ? `<a href="${safe(s.url)}" target="_blank" rel="noreferrer" title="${safe(host(s.url))}">${icon("link", "s")}${says}${s.says === host(s.url) ? "" : `<span class="hid">, ${safe(host(s.url))}</span>`}</a>` : `<span title="${safe(inFull(s.url))}">${icon("rule", "s")}${says}</span>`}</li>`;
  };
  return each.length ? `<ul class="rs-about">${each.map(item).join("")}</ul>` : "";
};
const ofLine = ({ ctx, w }: Seen, n: number) => behind(w, n, (url) => ctx.memory.pagesRead(url)[0]?.claim);
// Only the pages a question is about, with what they were noted to say: that is what a yes is given to.
const askedHtml = (seen: Seen, n: number, from: { url: string; claim?: string }[]) => linksHtml(ofLine(seen, n).flatMap((s) => { const asked = from.find((f) => f.url === s.url); return asked ? [{ ...s, claim: asked.claim ?? "Open the page to check" }] : []; }));
const besideHtml = (seen: Seen, e: Entry) => linksHtml(ofLine(seen, e.n)) || noneHtml(e);
const noneHtml = (e: Entry) => `<p class="soft">${!e.points.length && !e.problems.length && (e.agreed || e.checked) ? "No source needed" : "No source yet"}</p>`;

// What a picture shows, for somebody who can't see it, is no claim of the post: those are read and confirmed together.
export const describes = (w: Words, t: Told) => t.sort === "nofact" && w.kind === "carousel" && w.it.slides.some((s) => s.alt === t.text) && !sweepingIn(t.text, w.it.language).length;

// ---- a new version, beside the one there is ----
// How long it may be is said only where it is not.
const longOf = (w: Words, j: Judged) => {
  const [least, most] = SECONDS, long = j.seconds ?? 0;
  return w.kind === "story" ? `${clock(long)}${long < least ? ` (at least ${clock(least)})` : long > most ? ` (limit ${clock(most)})` : ""}` : `${w.it.slides.length} slides`;
};
const measured = (w: Words, ctx: Ctx, j = judge(w, dayOf(ctx.now))) => {
  const wrong = j.problems.length;
  return facts([
    { icon: w.kind === "story" ? "clock" : "carousel", text: longOf(w, j) },
    { icon: wrong ? "warn" : "tick", text: wrong ? `${wrong} ${wrong === 1 ? "problem" : "problems"} to fix` : "No problems found" },
  ]);
};
const beside = (old: string, fresh: string) => `<div class="versus"><div><h3>Now</h3>${old}</div><div><h3>New</h3>${fresh}</div></div>`;
// Only what differs, the old text above the new one. What stayed is folded, so that nobody looks for the difference in it.
type Pair = { old?: number; now?: number };
export const pairsIn = (a: string[], b: string[]): Pair[] => {
  const long = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0)), all: Pair[] = [];
  for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) long[i][k] = a[i] === b[k] ? long[i + 1][k + 1] + 1 : Math.max(long[i + 1][k], long[i][k + 1]);
  let i = 0, k = 0;
  while (i < a.length || k < b.length) {
    const from = i, start = k;
    while (i < a.length || k < b.length) {
      if (i < a.length && k < b.length && a[i] === b[k]) break;
      if (k >= b.length || (i < a.length && long[i + 1][k] >= long[i][k + 1])) i++; else k++;
    }
    for (let n = 0; n < Math.max(i - from, k - start); n++) all.push({ ...(from + n < i ? { old: from + n } : {}), ...(start + n < k ? { now: start + n } : {}) });
    if (i < a.length && k < b.length) all.push({ old: i++, now: k++ });
  }
  return all;
};
const compareHtml = (w: Words, next: Words) => {
  const units = (x: Words) => [...Array.from({ length: x.kind === "story" ? x.it.lines.length : x.it.slides.length }, (_, i) => i + 1), ...(x.kind === "story" ? [] : [0])];
  const a = units(w), b = units(next), [was, now] = [a.map((n) => unitHtml(w, n)), b.map((n) => unitHtml(next, n))], name = (n: number) => nameOf(next, n);
  const rows = pairsIn(was, now), same = rows.filter((r) => r.old !== undefined && r.now !== undefined && was[r.old] === now[r.now]), other = rows.filter((r) => !same.includes(r));
  const row = ({ old, now: k }: Pair) => `<li><small>${k === undefined ? `${name(a[old!])}, removed` : old === undefined ? `${name(b[k])}, new` : name(b[k])}</small>${old === undefined ? "" : `<div class="rs-gone"><span class="hid">Now: </span>${was[old]}</div>`}${k === undefined ? "" : `<div class="rs-come"><span class="hid">New: </span>${now[k]}</div>`}</li>`;
  const unit = w.kind === "story" ? "line" : "slide", texts = same.length;
  return `${other.length ? `<ul class="rs-diff">${other.map(row).join("")}</ul>` : `<p class="soft">Every ${unit} stays the same.</p>`}${texts ? more(`${texts} ${texts === 1 ? `${w.kind === "story" ? "line stays" : "text stays"}` : `${w.kind === "story" ? "lines" : "texts"} stay`} the same`, `<ul class="rs-diff">${same.map((r) => `<li><small>${name(b[r.now!])}</small>${now[r.now!]}</li>`).join("")}</ul>`) : ""}`;
};
// What a new version changes beside its text. come: pages that are new. gone: those that stand there no more. moved: the same page
// behind other words. again: the same page, with something else noted from it, or with `days` read on another day.
// less: the same page, no longer behind words that are still there (`said`).
const pagesMoved = (old: Behind[], now: Behind[], said: (words: string) => boolean, days = false) => {
  const same = (a: Behind, b: Behind) => a.url === b.url && a.claim === b.claim, known = (s: Behind) => old.some((o) => o.url === s.url), changed = now.filter((s) => known(s) && !old.some((o) => same(o, s) && (!days || o.day === s.day)));
  return {
    come: now.filter((s) => !known(s)), again: changed, gone: old.filter((o) => !now.some((s) => same(o, s) || (o.url === s.url && changed.includes(s)))),
    moved: now.filter((s) => !changed.includes(s) && old.some((o) => same(o, s)) && s.backs.some((b) => !old.some((o) => same(o, s) && o.backs.includes(b)))),
    less: onlyFor(old.filter((o) => now.some((s) => o.url === s.url)), said).map((o) => ({ ...o, backs: o.backs.filter((b) => !now.some((s) => s.url === o.url && s.backs.some((x) => x.includes(b)))) })).filter((o) => o.backs.length),
  };
};
// With what a job noted from it just now, if it did.
const claimsIn = (ctx: Ctx, r?: Exclude<Result, { cannot: string }>): Read => (url) => (r?.part === "one" ? stepsOf(r).flatMap((s) => s.given.sources) : (r?.given.sources ?? [])).filter((x) => x.url === url).at(-1)?.claim ?? ctx.memory.pagesRead(url)[0]?.claim;
const under = (title: string, cards: string[]) => (cards.length ? `<h3>${title}</h3>${cards.join("")}` : "");
// Which words a page stands behind now. Text that stands above it already is not said again.
const pageHtml = (w: Words, s: Behind, n?: number) => {
  const all = n !== undefined && s.backs.some((b) => textsIn(w, n).length === 1 && textsIn(w, n)[0] === b);
  return source(s.url, s.claim, `${s.backs.length ? small(`For ${all ? `the whole ${n === 0 ? "caption" : w.kind === "story" ? "line" : "slide"}` : quoted(s.backs, w)}`) : ""}`, !s.claim);
};
const pagesHtml = (w: Words, next: Words, { come, gone, moved, again, less }: ReturnType<typeof pagesMoved>, n?: number) => {
  const of = (x: Words, all: Behind[]) => all.map((s) => pageHtml(x, s, n));
  return `${under(gone.length > 1 ? "These sources go away" : "This source goes away", of(w, gone))}${under("No longer the source for these words", of(w, less))}${under(come.length > 1 ? "New sources" : "New source", of(next, come))}${under("Same source, read again", of(next, again))}${under("Same source, for other words", of(next, moved))}`;
};
// The rest of it: viewer questions, the title, sounds, where the sources disagree.
const restHtml = (w: Words, next: Words, n?: number) => {
  const { gone, come } = alongside(w, next), rest = (all: string[]) => all.filter((x) => !/^(?:Source for “|The question “)/.test(x)).map((x) => safe(x)), asks = (x: Words) => (x.kind === "story" ? (x.it.questions ?? []) : []), old = asks(w), now = asks(next), line = n && next.kind === "story" ? next.it.lines[n - 1]?.caption : undefined;
  const answers = [...now.filter((q) => !old.some((o) => JSON.stringify(o) === JSON.stringify(q))).map((q) => `<b>${words(q.ask, next)}</b><br><span class="soft">${"answer" in q ? `The answer is now ${q.answer === line ? "the whole line" : quoted([q.answer], next)}` : `Not answered: ${safe(q.leftOpen)}`}</span>`), ...old.filter((o) => !now.some((q) => q.ask === o.ask)).map((o) => `<b>${words(o.ask, w)}</b><br><span class="soft">No longer a viewer question</span>`)];
  return `${answers.length ? `<h3>Viewer questions</h3>${list(answers)}` : ""}${rest(come).length ? `<h3>Added</h3>${list(rest(come))}` : ""}${rest(gone).length ? `<h3>Removed</h3>${list(rest(gone))}` : ""}`;
};
// For one line: the new pages (news), what else happens to those behind it (pages), and everything beside them (rest). moved: only the
// words before the same page are others, which is said in one line, with the page to open (then it is in rest).
const pagesOf = (ctx: Ctx, w: Words, next: Words, n: number, r: Exclude<Result, { cannot: string }>, stays: boolean) => {
  const [had, has] = [claimsIn(ctx), claimsIn(ctx, r)], all = pagesMoved(behind(w, n, had), behind(next, n, has), (b) => saidHere(next, n, b)), { come, gone, again, moved, less } = all, news = stays ? [...come, ...again, ...moved] : come;
  // What stands behind other lines changes only with words that are said there too.
  const other = (b: string) => !saidHere(w, n, b) && !saidHere(next, n, b), beyond = pagesHtml(w, next, pagesMoved(onlyFor(behindAll(w, had), other), onlyFor(behindAll(next, has), other), (b) => stillSaid(next, b)));
  const rest = `${restHtml(w, next, n)}${beyond && `<h3>Behind other lines</h3>${beyond}`}`, still = !stays && onlyMoved(w, next, n) === "moved" && moved.length > 0 && !gone.length && !again.length && !less.length;
  return {
    news, pages: still ? "" : pagesHtml(w, next, stays ? { ...all, come: [], again: [], moved: [] } : { ...all, come: [] }, n), rest: still ? `${moved.map((s) => pageHtml(next, s, n)).join("")}${rest}` : rest,
    moved: still ? (moved.length > 1 ? "Same sources as before. Check that they say the new text too." : "Same source as before. Check that it says the new text too.") : "",
  };
};
const changesHtml = (ctx: Ctx, w: Words, next: Words, r: Exclude<Result, { cannot: string }>) => {
  const html = `${pagesHtml(w, next, pagesMoved(behindAll(w, claimsIn(ctx)), behindAll(next, claimsIn(ctx, r)), (b) => stillSaid(next, b), true))}${restHtml(w, next)}`;
  return html ? more("What else changes", html) : "";
};
export const startAgain = (slug: string, job: number) => act("Start again", `${WAY}/keep`, { slug, job }, { quiet: true, ask: "Start again? What was written so far goes away." });
export const keepOld = (slug: string, job: number, label = "Keep the old one") => act(label, `${WAY}/keep`, { slug, job }, { quiet: true });
const SORT: Record<Told["sort"], string> = { nofact: "Not a fact", own: "A number or time Jauntcut chose", estimate: "An estimate", worked: "Worked out from other facts" };
const toldHtml = (t: Told, w: Words) => {
  const loud = t.sort === "nofact" ? sweepingIn(t.text, w.it.language) : [], why = t.why ? reasonOf(t, SORT) : t.sort === "nofact" ? "" : `${SORT[t.sort]}. No reason given`;
  return `<p>“${words(shownOf(t), w)}”</p>${why || loud.length ? small([why && (/[.?!]$/.test(why) ? why : `${why}.`), loud.length ? `Is it really ${quoted(loud, w)}?` : ""].filter(Boolean).join(" ")) : ""}`;
};
// What a new version brings that is asked about once it is in the post: text without a source, and words that say a lot. It can't be answered
// before, so it is only said. Where the sources disagree is read here, if that is new.
const bringsOf = (seen: Seen, next: Words, whys: { text: string; why: string }[]) => {
  const { ctx, slug, w } = seen, cleared = isCleared(ctx.memory, slug), given = new Map(whys.map((x) => [x.text, x.why])), had = new Set(seen.told.map((t) => t.text)), asked = new Set(seen.swept.map((t) => t.key)), after = judge(next, dayOf(ctx.now));
  return { alone: toldOf(ctx.memory, slug, after.alone).map((a) => ({ ...a, why: given.get(a.text) ?? a.why })).filter((a) => !had.has(a.text) && !cleared(a.text, a.why)), wide: sweptOf(ctx.memory, slug, after.sweeping).filter((t) => !asked.has(t.key) && !t.agreed), differ: JSON.stringify(next.it.differ) === JSON.stringify(w.it.differ) ? "" : differHtml(next) };
};
const bringsHtml = (seen: Seen, next: Words, whys: { text: string; why: string }[]) => {
  const { alone, wide, differ } = bringsOf(seen, next, whys), n = alone.length + wide.length;
  return `${differ}${n ? more(`${n} new ${n === 1 ? "text" : "texts"} to check after that`, list([...wide.map((t) => `<p>“${words(t.text, next)}”</p>${small(`You check ${quoted(t.says, next)}`)}`), ...alone.map((t) => toldHtml(t, next))])) : ""}`;
};
// A long reason is shown by its first sentence, and the rest where it is asked for.
export const inShort = (why: string): string => {
  const first = why.length > 200 ? /^.{20,200}?[.!?।](?=[”"’)]*\s+[\p{Lu}\p{Lo}“"(])[”"’)]*/u.exec(why)?.[0] : undefined;
  return first ? `${safe(first)} ${more("Read the rest", `<p>${safe(why.slice(first.length).trim())}</p>`)}` : safe(why);
};
const cannotSay = (why: string) => (/^No mistakes found\.?$/.test(why) ? "No mistakes found." : `This change is not possible: ${why}`);
// The check also tells the assistant what to do about it. A person reads only what is wrong.
const toPerson = (all: string[]) => all.map((x) => found(x.replace(/[:.]\s[^:.]*\bcannot_do\b.*$/s, ""))).map((x) => (/[.!?]$/.test(x) ? x : `${x}.`)).join(" ");
// What a job made, held against the text as it is now: the new words, or why they can't be used.
const madeOf = (seen: Seen, job: JobRecord): { why: string; word: string } | { r: Exclude<Result, { cannot: string }>; next: Words; whys: { text: string; why: string }[] } => {
  const { ctx, w, version } = seen, r = resultOf(job);
  if (!r) return { why: "The new version could not be opened. Ask again.", word: "Failed" };
  if ("cannot" in r) return { why: cannotSay(r.cannot), word: cannotSay(r.cannot) === "No mistakes found." ? "No mistakes" : "Not possible" };
  const { next, errors, whys } = putIn(w, version, r, (n) => printOf(w, n)), wrong = [...errors, ...stillWrong(ctx, w, next, r)];
  return wrong.length ? { why: `This version no longer fits. ${toPerson(wrong)}`, word: "Not possible" } : { r, next, whys };
};
export const usable = (seen: Seen, job: JobRecord) => "r" in madeOf(seen, job);
// A whole new version, above the list. One line's stands in that line, unless the line is gone.
export const offerHtml = (seen: Seen, job: JobRecord, main = true): string => {
  const { ctx, slug, s, w, off } = seen, top = `<h2 id="rs-new-${job.id}">${safe(job.what)}</h2>`, wish = typeof job.input.wish === "string" && job.input.wish ? `<p class="soft">You asked: ${safe(job.input.wish)}</p>` : "", made = madeOf(seen, job);
  const all = (html: string) => `<section class="offer" tabindex="-1" aria-labelledby="rs-new-${job.id}" data-rs-top="offer-${job.id}">${top}${wish}${html}</section>`;
  if ("why" in made) return all(`${note(safe(made.why), "warn")}<div class="acts">${keepOld(slug, job.id, "OK")}</div>`);
  const { next, whys, r } = made, n = r.part === "one" ? r.n : undefined;
  const acts = `<div class="acts">${act("Use it", `${WAY}/use`, { slug, job: job.id }, { off, quiet: !main, icon: "tick", ask: cost(ctx, s, w, next) })}${keepOld(slug, job.id)}</div>`;
  return all(n !== undefined ? `${beside(unitHtml(w, n), unitHtml(next, n))}${bringsHtml(seen, next, whys)}${changesHtml(ctx, w, next, r)}${acts}` : `${measured(next, ctx)}${acts}${compareHtml(w, next)}${bringsHtml(seen, next, whys)}${changesHtml(ctx, w, next, r)}${acts}`);
};
// What each line's jobs are at. The newest counts; those before it are settled with it.
export const lineJobsOf = (seen: Seen, jobs: JobRecord[]): Map<number, LineJob> => {
  const { ctx, slug, w, s } = seen, all = new Map<number, LineJob>();
  for (const job of jobs) {
    const n = job.input.n as number, had = all.get(n);
    if (had) { had.older.push(job.id); continue; }
    const base = { job, older: [] };
    if (job.state === "waiting" || job.state === "going") { all.set(n, { ...base, is: "writing" }); continue; }
    if (job.state !== "done") { all.set(n, { ...base, is: "stopped" }); continue; }
    const made = madeOf(seen, job);
    if ("why" in made || made.r.part !== "one") { all.set(n, { ...base, is: "closed", ...("why" in made ? { word: made.word, why: inShort(made.why) } : { word: "Failed", why: "The new version could not be opened. Ask again." }) }); continue; }
    const { next, whys, r } = made, texts = (x: Words) => Object.fromEntries(fieldsOf(x, n).map((f) => [f.at, f.text])), text = texts(next), was = texts(w), draft = job.input.draft as Record<string, string> | undefined, before = { ...was, ...(draft ?? {}) };
    const beside = [...extrasOf(next, n), ...(pictureOf(next, n) ? [`Picture: ${pictureOf(next, n)}`] : [])], had_ = [...extrasOf(w, n), ...(pictureOf(w, n) ? [`Picture: ${pictureOf(w, n)}`] : [])], fresh = beside.filter((x) => !had_.includes(x)), gone = had_.filter((x) => !beside.includes(x));
    const voice = next.kind === "story" ? voiceOf(next.it.lines[n - 1]) : undefined, costs = costsOf(ctx, s, w, next, n);
    // Where the words stayed it is only about the pages: whether one that is new, or now stands behind more of them, is right.
    const stays = JSON.stringify(text) === JSON.stringify(before) && !fresh.length && !gone.length, { pages, news, rest, moved } = pagesOf(ctx, w, next, n, r, stays), found = stays && news.length > 0;
    // Only what the picture shows is said in other words: then that is all there is to read.
    const alt = !stays && JSON.stringify(text) === JSON.stringify(was) && [...fresh, ...gone].every((x) => x.startsWith("Picture: ")) ? pictureOf(next, n) : undefined;
    const { differ } = bringsOf(seen, next, whys);
    const also = alt !== undefined ? differ : `${fresh.length ? `<h3>Also new</h3>${list(fresh.map((x) => words(x, next)))}` : ""}${gone.length ? `<h3>No longer there</h3>${list(gone.map((x) => words(x, w)))}` : ""}${differ}`;
    all.set(n, { ...base, is: "offer", text, ...(alt === undefined ? {} : { alt }), before, fixed: Object.keys(text).join() !== Object.keys(was).join(), voice, found, news: news.map((x) => cardHtml(next, n, x)), more: `${costs.length ? `<p class="rs-cost">${safe(costs.join(" "))}</p>` : ""}${also}${found ? `${pages}${rest}` : moved ? more(moved, rest) : pages || rest ? more("What else changes", `${pages}${rest}`, onlyMoved(w, next, n) === "changed") : ""}` });
  }
  return all;
};

// ---- a post with no text yet ----
const follows = (ctx: Ctx, slug: string) => {
  try {
    const p = pickedOf(ctx.root, slug);
    const style = styleOf(ctx.root, slug)?.style;
    return p ? `<p>It follows the outline you chose, “${safe(p.plan.name)}”. The facts are checked now.${style ? ` Style: “${safe(style.name)}”.` : ""}</p>` : "";
  } catch (e) {
    if (e instanceof Refused) return styleWrong(ctx.root, slug) ? "" : note(`${safe(e.message)}.`, "warn"); // the page still opens, and says what to do. Of the style the app says it on every page
    throw e;
  }
};
const GOING = ["waiting", "going"];
// What a job that writes the text handed in so far, while it goes on or can go on.
export const arrivedOf = (j: JobRecord) => (GOING.includes(j.state) || j.session ? draftedIn(j.result) : undefined);
// by: the job that writes it, or that broke off and can go on. What it handed in so far stands in the place of the button, and the browser
// puts in what is new of it while it goes on (app-client.ts).
export const emptyHtml = (seen: Seen, top: string, by?: JobRecord) => {
  const { ctx, slug, w, off } = seen, d = by && arrivedOf(by);
  return besideIdea(seen, `${head(STEP.words, { lead: LEAD })}${top}<div data-arrives>${d ? arrivedHtml(draftedWords(w, d)) : `${SAYS}${follows(ctx, slug)}
${group(`${field("wish", `Anything ${ASSISTANT.name} should know? (optional)`, { rows: 3 })}<div class="acts">${act("Research and write the text", `${WAY}/write`, { slug }, { off, icon: "research" })}</div>${workNote()}`, "write")}`}</div>`);
};
// It is still being written and checked.
export const findingHtml = (seen: Seen, top: string) => besideIdea(seen, `${head(STEP.words, { lead: LEAD })}${top}${SAYS}`);
const SAYS = `<p>${safe(ASSISTANT.name)} reads the sources, writes the text and checks every line against its sources. Then you read it and approve it. Nothing is drawn before that.</p>`;
const besideIdea = ({ ctx, slug }: Seen, work: string) => {
  const id = ctx.memory.post(slug)?.idea, idea = id === undefined ? undefined : ctx.memory.idea(id)?.idea;
  return idea ? split(work, inspector(`<h2 class="s">${safe(idea.hook)}</h2><h3>Questions it will answer</h3>${list(idea.questions.map((q) => safe(q)), "dash")}<h3>First sources</h3>${idea.sources.map((s) => source(s.url, s.claim)).join("")}`), "Your idea") : work;
};

// ---- the page ----
const part = (name: string, html: string) => `<div ${isPart(name, html)}>${html}</div>`;
// Without html the browser puts the part of the panel in it, where the window has no room for a panel.
// asks: it asks something, so its buttons are the way out, the answer first and then Cancel, as in the one before a recording.
const pop = (id: string, title: string, html?: string, asks = false) => `<dialog class="rs-dialog" id="rs-${id}" aria-labelledby="rs-${id}-h"><div class="rs-pop"><div class="rs-pop-top"><h2 tabindex="-1" id="rs-${id}-h">${title}</h2>${asks ? "" : tap("Close", "unpop", undefined, { look: "rs-round", icon: "close", named: "Close" })}</div>${html === undefined ? `<div data-rs-slot></div>` : `<p data-rs-typed hidden></p>${part(id, html)}`}</div></dialog>`;
// What is asked before a line is recorded. The browser writes it, as it depends on the line and on how that stands at this moment.
const RECORD = `<dialog class="rs-dialog" id="rs-record" aria-labelledby="rs-record-h"><div class="rs-pop"><div class="rs-pop-top"><h2 tabindex="-1" id="rs-record-h"></h2>${tap("Close", "unpop", undefined, { look: "rs-round", icon: "close", named: "Close", more: " data-rs-away" })}</div><div data-rs-asks></div></div></dialog>`;
// What the browser needs to play each line, and to ask before one is recorded. A job that records one is noted here, so that the band
// above the page leaves it out. off: why nothing can be recorded, which is said when it is asked for.
const voicesHtml = (v: LineVoices | undefined) => {
  if (!v) return "";
  const off = v.key ? v.plan[0] : { says: "Your ElevenLabs key is missing", to: "/settings?part=elevenlabs", label: "Open Settings" }, is = safe(JSON.stringify({ lines: v.lines, by: v.voice.name, ...(off ? { off } : {}), ...(v.sayPaid ? { paid: v.sayPaid } : {}), ...(v.voiceQuestion ? { ask: v.voiceQuestion } : {}) }));
  return `<div hidden data-rs-part="voices" data-v="${versionOf(is)}" data-rs-voices="${is}">${v.lines.flatMap((l) => (l.job === undefined ? [] : [`<i data-job="${l.job}" data-from="voice"></i>`])).join("")}</div>`;
};
// Whose voice reads this post: asked in that pop-up before the first recording, and the answer records.
const whoseHtml = (v: LineVoices | undefined) => {
  const q = v?.voiceQuestion;
  if (!q) return "";
  const use = tap(`Use ${q.wanted.name}`, "usevoice", q.wanted.id, { look: q.ended ? "b" : "b q" }), says = q.ended ? `ElevenLabs has ended ${q.now.name}’s voice, so it may fail.` : q.says;
  return `<p>${safe(says)}</p>${q.loses ? `<p class="soft">${safe(q.loses)}</p>` : ""}${two("", use, ...(q.now.id ? [tap(`Keep ${q.now.name}`, "keepvoice", { narrator: q.now.id, wanted: q.wanted.id })] : []))}`;
};
// What was recorded to hear it is used for the video, and that is said below the lines.
const heardHtml = (v: LineVoices | undefined) => {
  const n = v?.lines.filter(forVideo).length ?? 0, all = v?.lines.length ?? 0;
  return n ? `${all === 1 ? "The line is" : n === all ? `All ${n} lines are` : `${n} of ${all} ${n === 1 ? "lines is" : "lines are"}`} recorded. The video will use ${n === 1 ? "it" : "them"}.` : "";
};
// Both lists are folded until somebody opens one.
const section = (id: string, title: string, n: number, html: string) => `<section class="rs-sec" data-rs-sec="${id}"><h3><button type="button" class="rs-sec-h" data-rs-do="sec" data-rs-with="${safe(JSON.stringify(id))}" aria-expanded="false" aria-controls="rs-in-${id}"><span>${title}</span><span class="n" data-rs-n="${id}">${n}</span>${icon("down", "s")}</button></h3><div class="rs-sec-in" id="rs-in-${id}" hidden><div ${isPart(id, html)} data-n="${n}">${html}</div></div></section>`;
const strip = (id: string, title: string, sign: IconName, n: number) => `<button type="button" data-rs-do="unfold" data-rs-with="${safe(JSON.stringify(id))}" aria-label="${title}">${icon(sign)}<span data-rs-n="${id}">${n}</span><span class="rs-tip" aria-hidden="true">${title}</span></button>`;
const sideHtml = (questions: { n: number; html: string } | undefined, sources: { n: number; html: string }) => `<aside class="rs-side" data-rs-side aria-label="${questions ? "Viewer questions and sources" : "Sources"}"><div class="rs-side-in"><div class="rs-side-top"><h2 data-rs-side-name hidden></h2>${tap("Fold the panel", "fold", undefined, { look: "rs-round", icon: "side", named: "Fold the panel" })}</div><div class="rs-line" data-rs-line-about hidden></div>${questions ? section("questions", "Viewer questions", questions.n, questions.html) : ""}${section("sources", "Sources", sources.n, sources.html)}</div>
<div class="rs-strip"><button type="button" data-rs-do="fold" aria-label="Open the panel">${icon("side")}<span class="rs-tip" aria-hidden="true">Open the panel</span></button>${questions ? strip("questions", "Viewer questions", "question", questions.n) : ""}${strip("sources", "Sources", "link", sources.n)}</div></aside>`;
// A button that sends. Where it is off, the reason stands before it.
const sends = (label: string, does: string, given: Record<string, unknown>, off: string | undefined, sign?: IconName) => (off ? `${whyOff(off)}<button type="button" class="b" disabled title="${safe(off)}" aria-describedby="rs-off">${sign ? icon(sign) : ""}<span>${safe(label)}</span></button>` : act(label, does, given, { icon: sign }));
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
// ready: one of the offers can be used, so there are two versions to compare. ended: a job of the whole text gave none, and says why.
export type Around = { top: string; offers: string[]; never: boolean; ready: boolean; ended: boolean; show: string | null };
export const wordsHtml = (seen: Seen, { top, offers, never, ready, ended, show }: Around): string => {
  const { ctx, slug, s, w, j, told, swept, busy, off: cannotAsk } = seen, approved = s.approved.includes("words"), pictures = told.filter((t) => describes(w, t)), texts = told.filter((t) => !pictures.includes(t));
  const off: Off = { ask: cannotAsk, agree: busy, change: busy }, entries = entriesOf(w, j.problems, texts, swept, seen.lines ?? new Map(), seen.check), differ = w.it.differ?.length ?? 0, cues = w.kind === "story" ? cueProblems(w.it) : [];
  const shown: Shown = { w, off, sources: (n, from) => askedHtml(seen, n, from), told: texts, swept, beside: (e) => besideHtml(seen, e) }, voices = voicesOf(ctx, slug, w), heard = heardHtml(voices);
  const questions = j.answered.length + j.open.length, hasAsks = questions > 0, link_ = (label: string, id: string) => tap(label, "pop", id, { look: "b text q" });
  const title = `<div class="rs-top"><div><h1>${STEP.words}</h1><span class="soft">${longOf(w, j)}</span></div><div>${hasAsks ? link_("Viewer questions", "questions") : ""}${link_("Sources", "sources")}</div></div>`;
  const yellow = entries.filter((e) => e.points.length).length, unit = w.kind === "story" ? "line" : "slide";
  const offer = never && yellow && !j.problems.length ? `<div class="rs-ask-check"><p>${safe(ASSISTANT.name)} can open the sources and check every ${unit} for you.</p>${act("Check for me", `${WAY}/check`, { slug }, { off: cannotAsk, quiet: true })}</div>` : "";
  const notes = `${top}${offer}${w.it.language && !approved ? note(`Ask someone who speaks ${NAMES[w.it.language]} to read the text before you approve it. The check can’t tell if it sounds natural.`, "warn") : ""}${cues.length ? note(`Some background sounds no longer match the text: ${safe(cues.map(plainProblem).join(". "))}. They are checked again in the ${STEP.look} step.`, "warn") : ""}${offers.join("")}`;
  const costs = [...(w.kind === "story" && recordedNow(ctx, slug, w) && !voices?.lines.some((l) => l.src) ? [`The voice is already recorded. If it says something new, you have to record again, for about ${credits(spokenText(w.it.lines).length)} ElevenLabs credits.`] : []), ...(s.approved.length ? [`You will have to approve ${and(s.approved.map((a) => NAMED[a]))} again.`] : [])];
  // What has to be known before the text is approved. Where there is nothing, the button in the bar approves it by itself. What is not checked
  // stands here with the rest of it, and one press is the yes to all of it. Only what the next step can't begin with has to be put right first.
  const left = leftOf(w, entries, pictures), line = w.kind === "story" ? "line" : "slide", wrong = j.problems.length, waits = busy ?? (seen.writing ? "A line is still being written" : undefined), read = entries.filter((e) => e.line?.is === "offer").map((e) => e.name.toLowerCase());
  const undated = j.undated.length && !approved ? undatedOf(j.undated.length, (w.kind === "story" ? w.it.sources : w.it.facts).filter((x) => /^https?:/.test(x.url)).length) : ""; // said once, above the sources themselves
  const warns = approved || waits || wrong ? [] : [
    ...(left.n ? [`${!left.lines ? many(left.pics, "picture description") : `Facts in ${left.pics || entries.some((e) => !e.n && e.points.length) ? many(left.n, "text") : many(left.n, line)}`} ${!left.lines && left.pics === 1 ? "is" : "are"} not reviewed yet.`] : []),
    ...(seen.checking ? ["The automatic check is not done yet. If you go on, it stops."] : []),
    ...(ready || read.length ? [`${ready ? "A new version is not used yet" : `There is a new version of ${and(read)}`}. The text goes on as it is now.`] : []),
    ...(differ ? [`The sources disagree on ${differ === 1 ? "one point" : `${differ} points`}. Read that first.`] : []),
  ], speaker = !approved && !waits && !wrong && w.it.language ? `Did someone who speaks ${NAMES[w.it.language]} read the text? The check can’t tell if it sounds natural.` : "";
  const p = (x: string) => `<p>${x}</p>`, asks = warns.length > 0 || !!speaker || !!waits || (wrong > 0 && !approved), stops = waits ? `${p(`${safe(waits)}. Wait until it is done.`)}${two("", tap("OK", "unpop", undefined, { look: "b" }))}` : `${p(`Fix ${many(wrong, "problem")} first. The next step can’t begin with ${wrong === 1 ? "it" : "them"}.`)}${two("", tap("Cancel", "unpop"), tap(wrong === 1 ? "Show the problem" : "Show the problems", "show", "fix", { look: "b" }))}`;
  const sources = differ ? tap("See sources", "pop", "sources", { look: "rs-link" }) : "";
  const done = !asks ? "" : waits || wrong ? stops : `${left.n ? `${p(warns[0])}${left.html}` : ""}${[...warns.slice(left.n ? 1 : 0), ...(speaker ? [speaker] : [])].map(p).join("")}${sources}${two("", tap("Cancel", "unpop"), act(left.n > 1 ? "Accept all" : "Accept", `${WAY}/approve`, { slug, print: s.prints.words, ...(left.n ? { lines: left.yes } : {}) }))}`;
  const is = { slug, version: seen.version, ...(LOSES(ctx, slug, w) ? { lost: `${LOST} Save it?` } : {}), ...(show ? { show } : {}) };
  return `<div class="rs" data-rs="${safe(JSON.stringify(is))}">${part("head", title)}${part("top", notes)}<div data-rs-lost></div>${trackHtml(w, entries, pictures)}
<div class="rs-ground"><div class="rs-work"><ul class="rs-list" data-rs-list>${fixHtml(w, j.problems, sends(`Fix ${j.problems.length === 1 ? "it" : `all ${j.problems.length}`}`, `${WAY}/all`, { slug, how: "fix" }, cannotAsk ?? (seen.writing ? "A line is still being written" : undefined)))}${entries.map((e) => entryHtml(shown, e)).join("")}${picturesHtml(w, pictures, off)}</ul>${voices ? part("heard", heard && `<p class="rs-heard">${heard}</p>`) : ""}</div>
${sideHtml(hasAsks ? { n: questions, html: everyQuestion(j, w, entries) } : undefined, { n: w.kind === "story" ? w.it.sources.length : w.it.facts.length, html: `${undated ? `<p class="soft">${undated}</p>` : ""}${differ ? differHtml(w, approved) : ""}${everySource(w, entries)}${differ ? "" : differHtml(w, approved)}` })}</div>
${hasAsks ? pop("questions", "Viewer questions") : ""}${pop("sources", "Sources")}${pop("done", "Before you continue", done, true)}${voices ? RECORD : ""}${voicesHtml(voices)}${voices ? `<div hidden ${isPart("whose", whoseHtml(voices))}>${whoseHtml(voices)}</div>` : ""}
${boxHtml(w, { off, costs })}</div>${barHtml(approved && !busy ? toLink(`/create/${slug}/look`, NEXT, { icon: "next" }) : asks ? tap(NEXT, "pop", "done", { look: "b", icon: "next" }) : act(NEXT, `${WAY}/approve`, { slug, print: s.prints.words }, { icon: "next" }))}`;
};
// The bar has one button, to the next step, and it can always be pressed: what is left to do then stands in the pop-up before it.
const barHtml = (on: string) => { const html = `<div class="acts">${on}</div>`; return `<div class="bar rs-bar" ${isPart("bar", html)}>${html}</div>`; };
