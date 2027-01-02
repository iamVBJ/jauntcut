// The list of the Research page: each line, slide or the caption as a plain row, and what opens in its place when it is pressed:
// its text with what is to check marked in it, and for the panel beside the list what there is to check and the sources. What a press does is in look/client-research.ts, which
// only shows and hides what is written here; words-view.ts puts the page around it. Every word from a file or a job goes through safe().
//   data-rs-line      one entry of the list, by its number (0 the caption, pics the picture descriptions, fix the problems)
//   data-rs-view      one of the things that can be seen in an open entry; the browser shows one of them
//   data-rs-end       where, at the end of a row of a video, the browser puts the button that records the line again
//   data-rs-beside    what is to check in the line and its sources, for the panel beside the list, and below the open line where there is no panel
//   data-rs-check     one of the things to check, by its name; the browser shows one of them. data-rs-own: with the sources it is about, so no others are shown
//   data-rs-voiced    a view whose words only the voice says, so the box it leads to shows those at once
//   data-rs-press     a text that is pressed to change it, by its field. data-rs-m: marked words in it: the field, and from where to where in its stored text
//   data-rs-do        what a button does, and in data-rs-with what it needs for that
//   data-v            a print of what the server wrote there. As long as it is the same, the browser leaves that part alone
import type { Slide } from "../../src/carousel/schema";
import { mustShow } from "../../src/carousel/words";
import { icon, type IconName } from "../look/icons";
import { versionOf } from "../mcp-files";
import { inFull, plainProblem } from "../plain-words";
import { ENDS } from "./spelling";
import { sweepingIn, sweepsAt } from "./sweeping";
import type { JobRecord } from "./types";
import { safe } from "./ui";
import type { Doubt } from "./words-check";
import { HEARD, SAID_NO, type Swept, type Told } from "./words-keep";
import { aboutWhich, countOf, heardAt, nameOf, printOf, saidOtherwise, sweptIn, unitOf, type Words } from "./words-shape";
import { labelsOf } from "./words-type";
import { spokenPairs, TAG, TONES } from "./words-voice";

// ---- what is written, field by field ----
export type Field = { at: string; name: string; text: string };
export const fieldsOf = (w: Words, n: number): Field[] => {
  const u = unitOf(w, n);
  if (u === undefined) return [];
  if (typeof u === "string") return [{ at: "caption", name: "The caption", text: u }];
  if ("caption" in u) return [{ at: "caption", name: "The text", text: u.caption }];
  const names = labelsOf(u.words);
  return Object.entries(u.words).map(([at, text]) => ({ at, name: names.get(at)!, text }));
};
// What a slide shows beside its texts: places, times, whose passport. It is read here, and changed by describing the change.
export const extrasOf = (w: Words, n: number): string[] => {
  const u = unitOf(w, n);
  if (u === undefined || typeof u === "string" || "caption" in u) return [];
  return [
    ...(u.passport ? [`Passport: ${u.passport}`] : []),
    ...(u.stops ?? []).map((p) => `${p.from} to ${p.to} ${p.name}${p.known ? `, ${p.known}` : ""}${p.way ? `. ${p.way.minutes} minutes by ${p.way.by}${p.way.says ? `, shown as ${p.way.says}` : ""}` : ""}`),
    ...(u.pins ?? []).map((p) => `${p.name}${p.known ? `: ${p.known}` : ""}`),
  ];
};
export const pictureOf = (w: Words, n: number) => (w.kind === "carousel" && !w.photos && n ? (w.it.slides[n - 1]?.alt ?? "") : "");
export const said = (s: string, w: Words) => (w.it.language ? `<span lang="${w.it.language}">${safe(s)}</span>` : safe(s));
export const quoted = (all: string[], w: Words) => all.map((x) => `“${said(x, w)}”`).join(" and ");
const bare = (s: string) => s.replace(/[.!?।…]+$/, "").trim();

// ---- where words stand in it ----
export type Mark = { at: string; from: number; to: number };
const placeOf = (fields: Field[], text: string): Mark | undefined => {
  for (const f of fields) { const from = f.text.indexOf(text); if (from >= 0) return { at: f.at, from, to: from + text.length }; }
  return undefined;
};
const wideMarks = (w: Words, fields: Field[], t: Swept): Mark[] => {
  const at = placeOf(fields, t.text), f = at && fields.find((x) => x.at === at.at), words = new Set(t.says.map((x) => x.toLowerCase()));
  return f ? sweepsAt(f.text, w.it.language).filter((s) => s.from >= at.from && s.to <= at.to && words.has(s.word.toLowerCase())).map(({ from, to }) => ({ at: f.at, from, to })) : [];
};

// ---- what is asked about it ----
type Yes = { text: string; why: string };
type Item = { text: string; all: Yes[]; notes: string[]; loud: string[]; mark?: Mark; worked: boolean; heard: boolean }; // worked: Jauntcut worked it out, so what is asked is whether it is right. heard: only the voice says it, so it is changed there
// lit: words that stand in a place, a time or the picture line, where nothing can be typed. unseen: words that are shown nowhere in the line.
export type Point = { sort: "wide" | "none" | "doubt"; ask: string; why?: string; notes: string[]; marks: Mark[]; lit: string[]; unseen: string[]; yes: Yes[]; items: Item[]; swept?: Swept };
const WHY: Record<Told["sort"], string> = { nofact: "Not a fact", own: "Jauntcut chose this", estimate: "An estimate", worked: "Worked out from other facts" };
// What is known of a text a person typed is no reason: it is not said that it states no fact, only, after a No, that the old source does not say it, or that only the voice does.
export const reasonOf = (t: Told, names: Record<Told["sort"], string> = WHY) => (t.why === "You wrote this yourself" ? "" : t.why === SAID_NO || t.why === HEARD ? t.why : t.why ? `${names[t.sort]}: ${safe(t.why)}` : "");
const notesOf = (t: Told, w: Words, loud: string[]): string[] => {
  const why = t.why ? reasonOf(t) : t.sort === "nofact" ? "" : `Jauntcut chose ${quoted([bare(shownOf(t))], w)} and gave no reason`;
  return [...(why ? [/[.?!”]$/.test(why) ? why : `${why}.`] : []), ...(loud.length ? [`Is it really ${quoted(loud, w)}?`] : [])];
};
// What is shown of it. What only the voice says can stand under a longer text, which only tells two lines apart and is what a yes is sent with.
export const shownOf = (t: Told) => (t.heard && t.shows ? t.shows : t.text);
// "Nine photos" and the sentence that begins with it are one thing to answer.
const itemsOf = (w: Words, fields: Field[], told: Told[]): Item[] => {
  const all = told.map((t): Item => {
    const loud = t.sort === "nofact" ? sweepingIn(t.text, w.it.language) : [], mark = t.heard ? undefined : placeOf(fields, t.text);
    return { text: shownOf(t), all: [{ text: t.text, why: t.why }], notes: notesOf(t, w, loud), loud, worked: t.sort === "worked", heard: !!t.heard, ...(mark ? { mark } : {}) };
  });
  const homeOf = (x: Item) => all.find((y) => y !== x && y.heard === x.heard && y.text.length > x.text.length && y.text.includes(bare(x.text)));
  for (const x of all) { const home = homeOf(x); if (home && !homeOf(home)) { home.all.push(...x.all); home.notes.push(...x.notes.filter((n) => !home.notes.includes(n))); } }
  return all.filter((x) => { const home = homeOf(x); return !home || homeOf(home); });
};
// The sentences of the voice that hold what only it says, with those words marked: they stand nowhere else on the page. …: one between them is left out.
const heardIn = (w: Words, n: number, items: Item[]): { html: string; of: Item[] } => {
  const found = items.flatMap((x) => { const h = x.heard ? heardAt(w, n, x.text) : undefined; return h?.at.length ? [{ x, ...h }] : []; }), text = found[0]?.text ?? "", marks = found.flatMap((f) => f.at.map(([from, to]): Mark => ({ at: "say", from, to })));
  let end = 0;
  const all = text.split(new RegExp(`(?<=${ENDS.source})`)).map((s, i): Block & { i: number } => ({ at: "say", from: end, to: (end += s.length) - s.length + s.trimEnd().length, text, i })), its = all.filter((b) => inBlock(b, marks).length);
  return { html: its.map((b, k) => `${k ? (its[k - 1].i === b.i - 1 ? " " : " … ") : ""}${cut(b, marks, (from, to) => said(text.slice(from, to), w), (m) => `<b class="rs-lit">${said(text.slice(m.from, m.to), w)}</b>`)}`).join(""), of: found.map((f) => f.x) };
};
const restOf = (w: Words, n: number) => (w.kind === "story" ? "line" : n ? "slide" : "caption");
const isWhole = (fields: Field[], items: Item[]) => fields.length === 1 && items.length === 1 && bare(items[0].text) === bare(fields[0].text);
export const pointsOf = (w: Words, n: number, told: Told[], swept: Swept[]): Point[] => {
  const fields = fieldsOf(w, n), items = itemsOf(w, fields, told);
  const wide = swept.map((t): Point => {
    const marks = wideMarks(w, fields, t);
    return { sort: "wide", ask: `${quoted(t.says, w)} ${t.says.length > 1 ? "are strong words" : "is a strong word"}. Check that the source says so.`, notes: marks.length ? [] : [`The voice says ${quoted(t.says, w)} here.`], marks, lit: [], unseen: [], yes: [{ text: t.key, why: t.why }], items: [], swept: t };
  });
  if (!items.length) return wide;
  const one = items.length === 1 ? bare(items[0].text) : "", whole = isWhole(fields, items), named = whole || (!!one && one.length < 60), about = whole ? `This ${restOf(w, n)}` : named ? quoted([one], w) : "The marked words", many = !whole && !named, ask = items.every((x) => x.worked) ? `${about} ${many ? "were" : "was"} worked out, so no web page says ${many ? "them" : "it"}. Check that ${many ? "they are" : "it is"} right.` : `${about} ${many ? "have" : "has"} no source. A fact needs one. Your own words don’t.`;
  // Each thing is said once: words that are marked are not said again, and those that can't be seen are said with where they stand.
  const u = unitOf(w, n), beside = [...extrasOf(w, n), pictureOf(w, n)], alt = u && typeof u === "object" && "words" in u ? (u.alt ?? "") : "", rest = items.filter((x) => !x.mark), lit = rest.filter((x) => beside.some((b) => b.includes(x.text))), unseen = rest.filter((x) => !lit.includes(x));
  const voice = heardIn(w, n, items), notes = items.flatMap((x) => {
    const heard = voice.of.includes(x), name = quoted([bare(x.text)], w), out = unseen.includes(x) && !heard, inAlt = out && alt.includes(x.text), where = inAlt ? "In the picture description: " : "";
    const says = x.notes.filter((note) => !heard || note !== `${HEARD}.`).map((note) => (named ? note.replace(`chose ${name} and`, "chose this and") : items.length === 1 || note.includes(name) ? note : `${name}: ${note}`));
    if (named) return [...(inAlt ? ["It stands in the picture description."] : []), ...says];
    return out && !says.some((note) => note.includes(name)) ? [`${where}${name}`, ...says] : says.map((note, i) => (i ? note : `${where}${note}`));
  });
  return [...wide, { sort: "none", ask, notes: [...(voice.html ? [`The voice says: ${voice.html}`] : []), ...notes], marks: items.flatMap((x) => (x.mark ? [x.mark] : [])), lit: lit.map((x) => x.text), unseen: unseen.map((x) => x.text), yes: items.flatMap((x) => x.all), items }];
};

// ---- the text itself, as words that can be pressed ----
const PEN = icon("edit", "s");
// The caption is long, so each of its paragraphs stands and is pressed by itself.
const blocksOf = (f: Field, lines: boolean) => (lines ? [...f.text.matchAll(/[^\n]+/g)].filter((m) => m[0].trim()).map((m) => ({ at: f.at, from: m.index, to: m.index + m[0].length, text: f.text })) : [{ at: f.at, from: 0, to: f.text.length, text: f.text }]);
type Block = ReturnType<typeof blocksOf>[number];
const textsShown = (w: Words, n: number) => fieldsOf(w, n).flatMap((f) => blocksOf(f, n === 0 && w.kind === "carousel"));
const askedAbout = (w: Words, n: number, marks: Mark[]) => { const all = textsShown(w, n), here = n === 0 && w.kind === "carousel" ? all.filter((b) => inBlock(b, marks).length) : []; return here.length ? here : all; };
const wholeOf = (html: string) => `<details class="more rs-whole"><summary>Show the whole caption</summary>${html}</details>`;
const inBlock = (b: Block, marks: Mark[]) => {
  const at = marks.filter((m) => m.at === b.at && m.from < b.to && m.to > b.from).map((m) => ({ ...m, from: Math.max(m.from, b.from), to: Math.min(m.to, b.to) })).sort((x, y) => x.from - y.from || y.to - x.to);
  return at.filter((m, i) => !at.slice(0, i).some((o) => o.to > m.from)); // never one inside another
};
const cut = (b: Block, marks: Mark[], plain: (from: number, to: number) => string, mark: (m: Mark) => string) => {
  let at = b.from, out = "";
  for (const m of inBlock(b, marks)) { out += (m.from > at ? plain(at, m.from) : "") + mark(m); at = m.to; }
  return out + (at < b.to ? plain(at, b.to) : "");
};
const blockHtml = (w: Words, b: Block, marks: Mark[]) => {
  const words = (from: number, to: number) => said(b.text.slice(from, to), w);
  return `<span role="button" tabindex="0" class="rs-ln" data-rs-press="${safe(b.at)}" title="Change this text">${cut(b, marks, words, (m) => `<mark data-rs-m="${safe(`${m.at} ${m.from} ${m.to}`)}">${words(m.from, m.to)}</mark>`)}${PEN}</span>`;
};
const untoned = (s: string) => s.replace(/\s*\[[^\]]*\]\s*/g, " ").trim();
// whole: names and numbers alone do not say how the voice differs, so all of what it says is shown.
// tone: how it begins, which stays with new words. One further on stands among the words it belongs to, so then all of them are shown there.
export const voiceOf = (l: { caption: string; say?: string }) => {
  const flat = (s = "") => s.replace(/\[[^\]]*\]/g, " ").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().toLowerCase(), pairs = l.say ? spokenPairs(l.caption, l.say) : [];
  const as = pairs.reduce((t, [a, b]) => t.replace(a, () => b), l.caption), full = l.say ?? l.caption, starts = TAG.exec(full)?.[0] ?? "", later = /\[[^\]]*\]/.test(full.slice(starts.length));
  return { says: later ? full.trim() : untoned(full), tone: toneOf(starts), inner: tonesIn(full.slice(starts.length)), pairs, whole: saidOtherwise(l) && flat(as) !== flat(l.say) };
};
const tonesIn = (say: string) => [...say.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
export const toneOf = (say = "") => tonesIn(say).join(", ");
const small = (html: string) => (html ? `<small>${html}</small>` : "");
// Words that are asked about in a text where nothing can be typed.
const litIn = (text: string, w: Words, lit: string[]) => {
  const at = lit.map((x) => ({ from: text.indexOf(x), to: text.indexOf(x) + x.length })).filter((x) => x.from >= 0).sort((x, y) => x.from - y.from || y.to - x.to).filter((x, i, all) => !all.slice(0, i).some((o) => o.to > x.from));
  let done = 0, out = "";
  for (const { from, to } of at) { out += `${from > done ? said(text.slice(done, from), w) : ""}<b class="rs-lit">${said(text.slice(from, to), w)}</b>`; done = to; }
  return done < text.length ? out + said(text.slice(done), w) : out;
};
// head: whether the focus goes to the text itself. Where something is asked it goes to the question.
export const textHtml = (w: Words, n: number, marks: Mark[] = [], { lit = [] as string[], head = true } = {}) => {
  const blocks = textsShown(w, n), here = askedAbout(w, n, marks), extras = extrasOf(w, n), picture = pictureOf(w, n), html = (b: Block) => blockHtml(w, b, marks);
  // Of a caption only the paragraph that is asked about, so that the question stands on the screen with it. The rest is there to open.
  if (here.length < blocks.length) return `<div class="rs-part">${here.map((b, i) => `<p class="${i ? "rs-more" : "rs-q"}">${html(b)}</p>`).join("")}</div>${wholeOf(blocks.map((b) => `<p class="rs-more">${html(b)}</p>`).join(""))}`;
  const [first, ...rest] = blocks;
  const more = rest.length > 6 && n ? `<p class="rs-more">${rest.map(html).join("; ")}</p>` : rest.map((b) => `<p class="rs-more">${html(b)}</p>`).join("");
  return `<p class="rs-q"${head ? ` tabindex="-1" data-rs-head` : ""}>${first ? html(first) : safe(nameOf(w, n))}</p>${more}${extras.map((x) => `<p class="rs-more">${litIn(x, w, lit)}</p>`).join("")}${picture ? small(`Picture: ${litIn(picture, w, lit)}`) : ""}`;
};
const rowText = (w: Words, n: number, marks: Mark[], lit: string[]) => {
  const blocks = fieldsOf(w, n).flatMap((f) => blocksOf(f, n === 0 && w.kind === "carousel")), [first, ...rest] = n || w.kind === "story" ? blocks : blocks.slice(0, 1), extras = extrasOf(w, n);
  const html = (b: Block) => cut(b, marks, (from, to) => said(b.text.slice(from, to), w), (m) => `<mark>${said(b.text.slice(m.from, m.to), w)}</mark>`);
  const under = [...rest.map(html), ...extras.map((x) => litIn(x, w, lit))];
  return `${n || w.kind === "story" ? "" : small("Caption")}${first ? html(first) : under.shift() ?? ""}${under.length ? small(under.join("<br>")) : ""}`;
};

// A part of the page that is put in place anew when what the server writes there has changed. How a job stands changes by itself.
export const isPart = (name: string, html: string) => `data-rs-part="${name}" data-v="${versionOf(html.replace(/<p class="last"[^>]*>.*?<\/p>/g, ""))}"`;
// ---- buttons that stay on the page ----
type Tap = { look?: "b" | "b q" | "b text q" | "rs-link" | "rs-round" | "rs-item"; icon?: IconName; off?: string; about?: string; named?: string; more?: string };
// `off`: why it can't be pressed. It is said once, at the top of the page, and here to whoever points at it.
// What sets work going at a press, or changes the voice of the post. Such a press goes by one rule, in look/client-research.ts.
const COSTS = ["usevoice", "keepvoice"];
export const tap = (label: string, does: string, given: unknown = undefined, { look = "b q", icon: sign, off, about, named, more = "" }: Tap = {}) =>
  `<button type="button" class="${look}" data-rs-do="${safe(does)}"${given === undefined ? "" : ` data-rs-with="${safe(JSON.stringify(given))}"`}${named ? ` aria-label="${safe(named)}" title="${safe(named)}"` : about ? ` aria-label="${safe(`${label}: ${about}`)}"` : ""}${off ? ` disabled title="${safe(off)}" aria-describedby="rs-off"` : ""}${COSTS.includes(does) ? " data-rs-costs" : ""}${more}>${sign ? icon(sign, look === "rs-round" ? undefined : "s") : ""}${named ? "" : `<span>${safe(label)}</span>`}</button>`;
// Why a button beside it is off, where it is off. The way to put it right is a link.
export const whyOff = (...off: (string | undefined)[]) => [...new Set(off.filter((x) => !!x))].map((x) => `<p class="rs-why">${/ in Settings\b/.test(x!) ? `<a href="/settings?part=assistant">${safe(x!)}</a>` : safe(x!)}</p>`).join("");
export const two = (why: string, ...buttons: string[]) => `<div class="rs-two">${why}${buttons.join("")}</div>`;
// What there is to check in a line, as it stands in the panel: one plain sentence, what else is known, and what can be done.
const checkHtml = (name: string, ask: string, html: string, own = false) => `<div class="rs-check-it" data-rs-check="${name}"${own ? " data-rs-own" : ""} hidden><p class="rs-ask" tabindex="-1" data-rs-head>${ask}</p>${html}</div>`;
const CHECKED = "Mark as checked";
const view = (name: string, html: string, voiced = false) => `<div data-rs-view="${name}"${voiced ? " data-rs-voiced" : ""} hidden>${html}</div>`;
const shut = tap("Close", "shut", undefined, { look: "rs-round", icon: "close", named: "Close", more: " data-rs-shut" });
const notes = (all: string[]) => (all.length ? `<ul class="rs-notes">${all.map((n) => `<li>${n}</li>`).join("")}</ul>` : "");

// ---- one entry ----
// What a job is at, or has made, for one line. offer: its new text, the cards of the pages that are new (news), and what else is said
// below it (more). found: the words stayed, so it is only about those pages. alt: only the picture description is new. closed: why there is nothing to use, and in one or two words for the row.
export type LineJob = { job: JobRecord; older: number[] } & ({ is: "writing" | "stopped" } | { is: "closed"; word: string; why: string } | { is: "offer"; text: Record<string, string>; alt?: string; before?: Record<string, string>; fixed: boolean; voice?: ReturnType<typeof voiceOf>; found: boolean; news: string[]; more: string });
export type Entry = { n: number; name: string; points: Point[]; problems: string[]; agreed: number; checked?: boolean; line?: LineJob };
export type Off = { ask?: string; agree?: string; change?: string }; // why the assistant can't be asked, nothing be agreed to, nothing be saved
// sources: those a question is about, as links. beside: all that belong to a line, or that there is none.
export type Shown = { w: Words; off: Off; sources: (n: number, from: { url: string; claim?: string }[]) => string; told: Told[]; swept: Swept[]; beside: (e: Entry) => string };
// What the fact check doubts is said in place of a question about the same words, and one yes answers both.
const doubted = (points: Point[], d: Doubt | undefined): Point[] => {
  if (!d) return points;
  const says = inFull(d.why), yes = { text: d.text, why: d.why }, [first, ...rest] = points;
  if (!first) return [{ sort: "doubt", ask: safe(says), why: says, notes: [], marks: [], lit: [], unseen: [], yes: [yes], items: [] }];
  return [{ ...first, why: says, yes: [yes, ...first.yes], ask: safe(says), notes: first.sort === "wide" ? first.notes : [first.ask, ...first.notes] }, ...rest];
};
export const entriesOf = (w: Words, problems: string[], told: Told[], swept: Swept[], lines: Map<number, LineJob>, check?: { fine: Set<number>; doubts: Doubt[] }): Entry[] => {
  const units = Array.from({ length: countOf(w) }, (_, i) => i + 1);
  return (w.kind === "carousel" ? [...units, 0] : units).map((n) => {
    const t = told.filter((x) => x.n === n), s = swept.filter((x) => x.n === n);
    return { n, name: nameOf(w, n), points: doubted(pointsOf(w, n, t.filter((x) => !x.agreed), s.filter((x) => !x.agreed)), check?.doubts.find((d) => d.n === n)), ...(check?.fine.has(n) ? { checked: true } : {}), problems: problems.filter((p) => aboutWhich(p) === n), agreed: [...t, ...s].filter((x) => x.agreed).length, line: lines.get(n) };
  });
};
// Those that wait for an answer now: not where something has to be put right first, or is being written.
export const askedIn = (e: Entry) => (e.problems.length || e.line ? [] : e.points);
export const stateOfEntry = (e: Entry) => (e.problems.length ? "err" : e.points.length || e.line ? "chk" : e.agreed || e.checked ? "ok" : "");
const SAID = { err: "to fix", chk: "to check", ok: "checked", "": "" };
const OVER: Partial<Record<JobRecord["state"], string>> = { failed: "Failed", paused: "Paused" };
const LABEL = (l: LineJob) => (l.is === "writing" ? (l.job.state === "waiting" ? "Waiting…" : "Writing…") : l.is === "stopped" ? (OVER[l.job.state] ?? "Stopped") : l.is === "closed" ? l.word : l.is === "offer" && l.found ? "Source found" : "New text");
const markHtml = (e: Entry) => { const s = SAID[stateOfEntry(e)]; return e.line ? `<span class="rs-new">${LABEL(e.line)}</span>` : s ? `<span class="hid">, ${s}</span>` : ""; };
// The number of a line says how it stands, in the list, in the open line and in the panel: yellow waits for an answer, red has to be
// put right, green was checked. What has no number has a sign.
type State = ReturnType<typeof stateOfEntry>;
const SIGN: Record<string, IconName> = { "0": "ask", pics: "photos" };
const face = (key: string, name: string) => (SIGN[key] ? icon(SIGN[key]) : key) + (SIGN[key] && name ? `<span class="hid">${safe(name)}</span>` : "");
const noHtml = (key: string, state: State, name: string) => `<span class="rs-no${state ? ` ${state}` : ""}">${face(key, name)}</span>`;
export const chipOf = (e: Entry) => { const s = stateOfEntry(e); return `<span class="rs-no${s ? ` ${s}` : ""}">${face(String(e.n), e.name)}${s ? `<span class="hid">, ${SAID[s]}</span>` : ""}</span>`; };
// The same as a button that opens the line. words: what it is about there.
export const leadHtml = (e: Entry, words = "") => { const s = stateOfEntry(e); return `<button type="button" class="rs-no${s ? ` ${s}` : ""}" data-rs-do="show" data-rs-with="${e.n}" aria-label="${safe(e.name)}${s ? `, ${SAID[s]}` : ""}"${words ? ` title="${safe(`“${words}”`)}"` : ""}>${SIGN[e.n] ? icon(SIGN[e.n]) : e.n}</button>`; };
const SOURCE_NEEDED = /without a source|no source/;

// One thing to check: in the line only its text, with the words marked, and all else in the panel.
const pointHtml = (s: Shown, e: Entry, p: Point, k: number): { text: string; check: string } => {
  const { w, off } = s, heard = p.items.some((x) => x.heard), voiced = heard || (w.kind === "story" && p.sort === "wide" && !p.marks.length);
  const text = view(`p${k}`, textHtml(w, e.n, p.marks, { lit: p.lit }), voiced), ok = tap(CHECKED, "yes", p.yes, { look: "b", icon: "tick", off: off.agree });
  if (p.sort === "wide") return { text, check: checkHtml(`p${k}`, p.ask, `${notes(p.notes)}${s.sources(e.n, p.swept!.from)}${two(whyOff(off.agree), ok)}`, true) };
  return { text, check: checkHtml(`p${k}`, p.ask, `${notes(p.notes)}${two(whyOff(off.agree), ok)}`) };
};
const UNSOURCED = [/^line \d+ gives a number without a source: "(.*)"$/s, /^(?:slide \d+|the caption): "(.*)" has no source for every number in it$/s];
const unsourced = (p: string) => UNSOURCED.map((x) => x.exec(p)?.[1]).find((x) => x !== undefined); // the text that has such a number
// A problem said in the line it is about: without the number of the line, and without a quote that is the line itself.
export const problemHere = (p: string, w: Words, n: number) => {
  const all = fieldsOf(w, n), here = `this ${restOf(w, n)}`, text = unsourced(p);
  if (text !== undefined) return `A number in ${all.length > 1 || (n === 0 && w.kind === "carousel" && all[0]?.text !== text) ? `“${text}”` : here} has no source.`;
  const says = plainProblem(p).replace(/^(?:line|slide) \d+: /, "").replace(/^(?:line|slide) \d+(?= )/, here).replace(/^the first (?:line|slide)(?= )/, here);
  return inFull(says);
};
// The same in the list of all of them: the line by its number, as its text is one press away.
const problemThere = (p: string, w: Words, n: number, all: string[]) => {
  const same = all.filter((x) => unsourced(x) !== undefined && aboutWhich(x) === n).length;
  return unsourced(p) === undefined ? inFull(p) : `${nameOf(w, n)}: ${same > 1 ? `${same} texts have a number without a source` : "a number has no source"}.`;
};
const problemHtml = (s: Shown, e: Entry) => {
  const find = e.problems.some((p) => SOURCE_NEEDED.test(p)), marks = e.n ? [] : e.problems.flatMap((p) => { const text = unsourced(p); return (text && placeOf(fieldsOf(s.w, 0), text)) || []; });
  return view("err", `${textHtml(s.w, e.n, marks)}<ul class="rs-problem">${e.problems.map((p) => `<li>${safe(problemHere(p, s.w, e.n))}</li>`).join("")}</ul>${find ? two(whyOff(s.off.ask), tap("Find a source", "number", undefined, { off: s.off.ask })) : ""}`);
};
const jobHtml = (s: Shown, e: Entry) => {
  const l = e.line;
  if (!l) return "";
  const wish = typeof l.job.input.wish === "string" && l.job.input.wish ? small(`You asked: ${safe(l.job.input.wish)}`) : "", draft = l.job.input.draft && typeof l.job.input.draft === "object" ? (l.job.input.draft as Record<string, unknown>) : {};
  const its = l.is === "offer" ? Object.values(l.text) : fieldsOf(s.w, e.n).map((f) => (typeof draft[f.at] === "string" ? (draft[f.at] as string) : f.text)), [first = e.name, ...rest] = its;
  const text = (cls = "", head = true) => `<p class="rs-q${cls}"${head ? ` tabindex="-1" data-rs-head` : ""}>${said(first, s.w)}</p>${rest.map((x) => `<p class="rs-more">${said(x, s.w)}</p>`).join("")}`;
  // data-from: the page's own script follows this one, so the general one for jobs leaves it alone.
  if (l.is === "writing") return view("job", `${text(" rs-dim")}${wish}<div class="rs-going" data-job="${l.job.id}" data-from="list" data-state="${l.job.state}"><p role="status"><b data-rs-is>${LABEL(l)}</b> <span class="last"></span></p>${tap("Stop", "stop", l.job.id)}</div>`);
  if (l.is === "stopped") return view("job", `${text()}${wish}<div class="job" data-job="${l.job.id}" data-state="${l.job.state}"><p class="what"><b>${safe(l.job.what)}</b></p><p class="last" role="status">${safe(l.job.why?.split("\n")[0] ?? "")}</p></div><div class="acts">${tap("OK", "close", l.job.id)}</div>`);
  if (l.is === "closed") return view("job", `${text("", false)}${wish}<div class="rs-told" tabindex="-1" data-rs-head>${l.why}</div><div class="acts">${tap("OK", "close", l.job.id)}</div>`);
  if (l.is !== "offer") return "";
  return `${l.found ? view("found", text()) : ""}<div data-rs-more hidden>${wish}${l.news.length ? `<h3>New ${l.news.length === 1 ? "source" : "sources"}</h3>${l.news.join("")}` : ""}${l.more}</div>`;
};
// A source that was found for it, which is right or not.
const foundHtml = (s: Shown, l: LineJob | undefined) => (l?.is === "offer" && l.found ? checkHtml("found", l.news.length > 1 ? "Sources were found. Check that they say the same." : "A source was found. Check that it says the same.", `${l.news.join("")}${l.more ? `<div class="rs-else">${l.more}</div>` : ""}${two(whyOff(s.off.change), tap("Use it", "take", l.job.id, { look: "b", icon: "tick", off: s.off.change }), tap("Don’t use it", "refuse"))}`, true) : "");
const entry = (key: string, cls: string, row: string, inside: string, data: unknown, open: number, name: string, state: State = "", beside = "") => {
  const html = `${row}<div class="rs-open" hidden>${key === "fix" ? "" : `<span class="rs-no${state === "ok" ? "" : ` ${state}`}">${face(key, name)}</span>`}<div class="rs-in">${inside}</div><div class="rs-mine"></div><div class="rs-src" data-rs-beside>${beside}</div></div>`, is = safe(JSON.stringify(data));
  return `<li class="rs-li${cls}" data-rs-line="${key}" data-rs-open="${open}" data-rs-name="${safe(name)}" data-rs-is="${is}" data-v="${versionOf(html.replace(/<p class="last"[^>]*>.*?<\/p>/g, "") + is)}">${html}</li>`;
};
// Each row of a video begins with the button that plays it, or asks before it is recorded: the browser knows how the line stands. It is
// beside the row and not in it, as a press on it opens nothing.
const RING = '<svg class="rs-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="100"/><circle cx="20" cy="20" r="18" pathLength="100"/></svg>';
const playHtml = (n: number, name: string) => `<button type="button" class="rs-play" data-rs-do="hear" data-rs-with="${n}" aria-label="Play ${safe(name.toLowerCase())}">${RING}<i>${icon("play")}</i></button>`;
const rowOf = (no: string, html: string, mark: string) => `<button type="button" class="rs-row" data-rs-do="go" aria-expanded="false">${no}<span class="rs-say">${html}</span><span class="rs-mark"><span data-rs-mark>${mark}</span><span class="rs-new" data-rs-unsaved hidden>Not saved</span></span></button>`;
export const entryHtml = (s: Shown, e: Entry) => {
  const { w } = s, { n } = e, l = w.kind === "story" ? w.it.lines[n - 1] : undefined;
  const open = askedIn(e), first = open[0], single = first && (first.sort === "doubt" || first.sort === "wide" || (first.items.length === 1 && !/^This /.test(first.ask))) ? first : undefined;
  // A line that waits for nothing: the browser opens its text in the box at once.
  const calm = e.problems.length || e.points.length ? undefined : view("calm", textHtml(w, n)), points = e.problems.length ? [] : e.points.map((p, k) => pointHtml(s, e, p, k));
  const inside = `${shut}${e.problems.length ? problemHtml(s, e) : calm ?? points.map((p) => p.text).join("")}${jobHtml(s, e)}`; // one question at a time
  const offer = e.line?.is === "offer" ? { job: e.line.job.id, text: e.line.text, ...(e.line.alt === undefined ? {} : { alt: e.line.alt }), before: e.line.before, fixed: e.line.fixed, voice: e.line.voice, ...(e.line.found ? { found: true } : {}) } : undefined, draft = e.line?.job.input.draft;
  const also = [...extrasOf(w, n), ...(pictureOf(w, n) ? [`Picture: ${pictureOf(w, n)}`] : [])]; // what nothing can be typed in, read below the box
  const data = { n, print: printOf(w, n), unit: restOf(w, n), fields: fieldsOf(w, n), ...(sweptIn(w, n).length ? { wide: true } : {}), ...(also.length ? { also } : {}), ...(pictureOf(w, n) ? { alt: pictureOf(w, n) } : {}), ...(l ? { voice: voiceOf(l) } : {}), ...(w.it.language ? { lang: w.it.language } : {}), ...(offer ? { offer } : {}), ...(draft ? { draft } : {}), ...(e.line ? { is: e.line.is, job: e.line.job.id, asked: e.line.job.input.print, older: e.line.older } : {}) };
  const row = rowOf(noHtml(String(n), stateOfEntry(e), n ? e.name : ""), rowText(w, n, single?.marks ?? [], single?.lit ?? []), markHtml(e));
  return entry(String(n), "", l ? `${playHtml(n, e.name)}${row}<span class="rs-end" data-rs-end></span>` : row, inside, data, open.length, e.name, stateOfEntry(e), `${points.map((p) => p.check).join("")}${e.line?.is === "offer" && !e.line.found && e.points[0]?.why ? checkHtml("why", safe(e.points[0].why), "") : ""}${foundHtml(s, e.line)}<div data-rs-from>${s.beside(e)}</div>`);
};
// The lines of a text that is still being written, as they were handed in. Nothing can be done with them yet.
export const arrivedHtml = (w: Words) => `<ul class="rs-list">${(w.kind === "story" ? w.it.lines : w.it.slides).map((_, i) => `<li class="rs-li"><div class="rs-row">${noHtml(String(i + 1), "", "")}<span class="rs-say">${rowText(w, i + 1, [], [])}</span></div></li>`).join("")}</ul>`;
// What is not checked yet, before the next step: each line with its marked words, which leads there, and the descriptions of pictures. What
// one yes for all of it is sent with is exactly what stands here.
export const leftOf = (w: Words, entries: Entry[], pictures: Told[]) => {
  const its = entries.filter((e) => !e.problems.length && e.points.length), pics = pictures.filter((t) => !t.agreed), yes: Yes[] = [...its.flatMap((e) => e.points.flatMap((p) => p.yes)), ...pics.map(({ text, why }) => ({ text, why }))];
  const why = (p: Point) => p.why ? safe(p.why.replace(/\.$/, "")) : p.sort === "wide" ? (p.marks.length ? "Strong word" : `Only the voice says ${quoted(p.swept!.says, w)}`) : p.items.every((x) => x.worked) ? "Worked out" : p.items.every((x) => x.heard) ? `Only the voice says ${quoted(p.items.map((x) => bare(x.text)), w)}` : "No source";
  const row = (key: string, sign: string, html: string, says: string, name: string) => `<li><button type="button" data-rs-do="show" data-rs-with="${safe(JSON.stringify(key))}" title="Open ${safe(name)}"><span class="rs-no chk">${sign}</span><span>${html}<small>${says}</small></span>${icon("next", "s")}</button></li>`;
  const html = `<ul class="rs-left">${its.map((e) => row(String(e.n), face(String(e.n), e.name), rowText(w, e.n, e.points.flatMap((p) => p.marks), e.points.flatMap((p) => p.lit)), [...new Set(e.points.map(why))].join(". "), e.name.toLowerCase())).join("")}${pics.map((t) => row("pics", face("pics", ""), said(t.text, w), `Picture description, ${safe(nameOf(w, t.n).toLowerCase())}`, "the picture descriptions")).join("")}</ul>`;
  return { n: its.length + pics.length, lines: its.length, pics: pics.length, yes, html: yes.length ? html : "" };
};
// What the pictures show, for somebody who can't see them: read and answered in one go, last in the list.
export const picturesHtml = (w: Words, all: Told[], off: Off) => {
  if (!all.length) return "";
  const open = all.filter((t) => !t.agreed), inside = `${shut}${view(open.length ? "p0" : "calm", `<h2 class="rs-q" tabindex="-1" data-rs-head>${open.length ? `${all.length === 1 ? "Does this describe the picture" : "Do these describe the pictures"}?` : "Picture descriptions"}</h2><p class="soft">For people who can’t see the pictures.</p><ul class="rs-all">${(open.length ? open : all).map((t) => `<li><small>${safe(nameOf(w, t.n))}</small><span role="button" tabindex="0" class="rs-ln" data-rs-do="picture" data-rs-with="${t.n}" title="Change this description">${said(t.text, w)}${PEN}</span></li>`).join("")}</ul>${open.length ? two(whyOff(off.agree), tap(open.length === 1 ? "Yes, it does" : "Yes, they do", "yes", open.map(({ text, why }) => ({ text, why })), { look: "b", icon: "tick", off: off.agree })) : `<p class="rs-ok">${icon("tick", "s")}<span>Confirmed</span></p>`}`)}`;
  const state = open.length ? "chk" : "ok";
  return entry("pics", "", rowOf(noHtml("pics", state, ""), `Picture descriptions${small(open.length ? `${open.length} to read` : `${all.length}`)}`, `<span class="hid">, ${SAID[state]}</span>`), inside, {}, open.length ? 1 : 0, "Picture descriptions", state);
};
export const fixHtml = (w: Words, problems: string[], how: string) => (problems.length ? entry("fix", " rs-fix", "", `${shut}${view("p0", `<h2 class="rs-q" tabindex="-1" data-rs-head>${problems.length} ${problems.length === 1 ? "problem" : "problems"} to fix first</h2><ul class="rs-bad">${[...new Set(problems.map((p) => { const n = aboutWhich(p), there = n !== undefined && unitOf(w, n) !== undefined && !(n === 0 && w.kind === "story"); return `<li>${there ? `<span role="button" tabindex="0" class="rs-ln" data-rs-do="show" data-rs-with="${n}" title="Open ${safe(nameOf(w, n).toLowerCase())}">${safe(problemThere(p, w, n, problems))}</span>` : safe(inFull(p))}</li>`; }))].join("")}</ul><div class="rs-two" data-group="fix">${how}${tap("Not now", "shut")}</div>`)}`, {}, 0, "Problems") : "");

// ---- the track ----
export const trackHtml = (w: Words, entries: Entry[], pictures: Told[]) => {
  const size = (n: number) => { const u = unitOf(w, n); return Math.max(4, Math.min(26, (typeof u === "string" ? u : u && "caption" in u ? u.caption : u ? mustShow(u as Slide).join(" ") : "").split(/\s+/).length)); };
  const part = (key: string, label: string, state: keyof typeof SAID, grow: number, name: string, title: string) => `<button type="button" class="rs-seg ${state}" data-rs-do="jump" data-rs-with="${safe(JSON.stringify(key))}" data-rs-to="${key}" tabindex="-1" style="flex-grow:${grow}" title="${safe(title)}" aria-label="${safe(name)}${SAID[state] ? `, ${SAID[state]}` : ""}"><span>${label}</span></button>`;
  const first = (n: number) => fieldsOf(w, n)[0]?.text.split("\n")[0] ?? extrasOf(w, n)[0] ?? "";
  const all = `${entries.map((e) => part(String(e.n), e.n ? String(e.n) : "Caption", stateOfEntry(e), size(e.n), e.name, first(e.n))).join("")}${pictures.length ? part("pics", "Pictures", pictures.some((t) => !t.agreed) ? "chk" : "ok", 6, "Picture descriptions", "Picture descriptions") : ""}`;
  return `<div class="rs-track" role="toolbar" aria-label="Go to a ${w.kind === "story" ? "line" : "slide"}" ${isPart("track", all)}>${all}</div>`;
};

// ---- the box in which a text is changed ----
// One of each on the page. The browser fills them with the line that is open.
const choice = (how: string, sign: IconName, label: string, off?: string) => `<button type="button" role="menuitem" tabindex="-1" data-rs-do="how" data-rs-with="${safe(JSON.stringify(how))}"${off ? ` disabled title="${safe(off)}"` : ""}>${icon(sign)}<span>${label}</span></button>`;
// Without the assistant the menu still opens where there is a voice: how a line is said is changed by hand.
const wand = (w: Words, { ask, change }: Off) => { const off = w.kind === "story" ? change : ask, label = ask && !off ? "Change how it is said" : "Rewrite it for me"; return `<button type="button" class="rs-wand" data-rs-do="wand" aria-haspopup="menu" aria-expanded="false" aria-label="${label}" title="${safe(off || label)}"${off ? ` disabled aria-describedby="rs-off"` : ""}>${icon("wand")}</button>`; };
// off: why it can't be pressed now, which is its title then.
const round = (label: string, does: string, sign: IconName, cls: string, off?: string) => `<button type="button" class="rs-round ${cls}" data-rs-do="${does}" aria-label="${label}" title="${safe(off ?? label)}"${off ? ' aria-describedby="rs-off" data-rs-off' : ""}>${icon(sign)}</button>`;
export const boxHtml = (w: Words, { off, costs }: { off: Off; costs: string[] }) => `<template id="rs-box"><div class="rs-edit" tabindex="-1"><div class="rs-write">
<div class="rs-tell" data-rs-tell role="status" hidden><p>This changed since you typed. Your text is kept.</p><p data-rs-now></p></div>
<div class="rs-main">${w.kind === "carousel" ? `<div class="rs-pic" data-rs-pic hidden><small>Picture description</small><p class="rs-q" tabindex="-1" data-rs-head${w.it.language ? ` lang="${w.it.language}"` : ""}></p></div>` : ""}<div class="rs-box"><div class="rs-texts" data-rs-texts></div></div><div class="rs-acts"><div class="rs-tools" data-rs-tools>${wand(w, off)}<div class="rs-menu" role="menu" aria-label="Rewrite it for me" hidden>${choice("narrow", "weaker", "Use a weaker word", off.ask)}${choice("shorter", "shorter", "Make it shorter", off.ask)}${choice("simpler", "text", "Make it simpler", off.ask)}${choice("correct", "tick", "Correct the writing", off.ask)}${choice("own", "ask", "Describe a change", off.ask)}${w.kind === "story" ? choice("voice", "voice", "Change how it is said") : ""}</div></div>${round("Save", "save", "tick", "rs-save", off.change)}${round("Cancel", "cancel", "close", "rs-cancel")}</div></div>
<div class="rs-wish" data-rs-wish hidden><input type="text" id="rs-wish" aria-label="What should change?" placeholder="What should change?" autocomplete="off" maxlength="1000"><button type="button" class="b" data-rs-do="wish">Rewrite</button>${tap("Close", "nowish", undefined, { look: "rs-round", icon: "close", named: "Close" })}</div>
<p class="rs-says" role="status" data-rs-says hidden></p>${whyOff(off.change, off.ask)}
<div class="rs-problem" role="alert" tabindex="-1" data-rs-err hidden><span></span></div>
<p class="rs-was" data-rs-was hidden>Before: <span></span> ${tap("Restore", "back", undefined, { look: "rs-link" })}</p>
${w.kind === "story" ? `<div class="rs-sound" data-rs-sound hidden><label for="rs-tone">How it sounds</label><select id="rs-tone">${TONES.map(([name, tone]) => `<option value="${tone}">${name}</option>`).join("")}</select></div><div class="rs-own" data-rs-own hidden><label for="rs-say">The voice says</label><textarea id="rs-say" rows="1"${w.it.language ? ` lang="${w.it.language}"` : ""}></textarea><p class="rs-ways">${tap("Use the text", "says", "same", { look: "rs-link" })}${tap("As before", "says", "keep", { look: "rs-link", more: " hidden" })}</p></div><p class="rs-without" data-rs-without hidden><span></span> ${tap("Put it back", "says", "tones", { look: "rs-link" })}</p>` : ""}
<div data-rs-also hidden></div>
<p class="rs-cost" data-rs-cost hidden><span data-rs-again hidden></span> ${costs.map(safe).join(" ")}</p>
<div class="rs-else" data-rs-else hidden></div></div></div></template>`;
