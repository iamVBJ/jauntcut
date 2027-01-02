// The words of a post as the Words step handles them: what the assistant may hand in, how that is put into the
// post's own words, and what is then still wrong. Nothing here writes a file; see words-keep.ts.
import { z } from "zod";
import { artsOf, type Carousel, type Fact, type Slide } from "../../src/carousel/schema";
import { day, goesStale, mustShow, spans } from "../../src/carousel/words";
import type { Language } from "../../src/language";
import type { Differ, Question, Source, Story } from "../../src/story/schema";
import type { StorySound } from "../../src/story/sound";
import { spokenText, wordCount } from "../../src/story/timing";
import { checkCarousel } from "../carousel-rules";
import { versionOf } from "../mcp-files";
import { numbersIn } from "../number-rules";
import { checkPost } from "../post-rules";
import { checkScript } from "../script-rules";
import { sayDay } from "./idea-view";
import { samePage } from "./opened";
import type { Searches } from "./searches";
import { breaks, changesIn, clauseOf, corrected, isNot, isTurned, lostDoubt, type Read as Reading, says, sentenceOf, spellIn, statedIn, wordsIn, worstOf } from "./spelling";
import { sweepingIn, sweepsAt } from "./sweeping";
import { counted, pairsOf, placeOf, sayAgain, spokenPairs, TAG } from "./words-voice";
export { counted } from "./words-voice";

export type Words = { kind: "story"; it: Story } | { kind: "carousel"; it: Carousel; photos?: boolean }; // photos: real ones, so what they show is written in the Look step, once they are there
export const isEmpty = (w: Words) => (w.kind === "story" ? w.it.lines.length <= 1 : w.it.slides.length <= 1 && !w.it.caption.trim()); // a new post brings its opening line
export const countOf = (w: Words) => (w.kind === "story" ? w.it.lines : w.it.slides).length;
// A line, a slide, or with 0 a carousel's caption. The print says whether it is still the one that was asked about.
export const unitOf = (w: Words, n: number): Story["lines"][number] | Slide | string | undefined => (w.kind === "story" ? w.it.lines[n - 1] : n === 0 ? w.it.caption : w.it.slides[n - 1]);
// Not by the picture a slide has: in another place it still says the same.
// A number a slide keeps when slides change places. What is typed and not sent comes back by it, and never to another slide.
export const staysOf = (w: Words, n: number) => (w.kind === "carousel" && n ? artsOf(w.it.slides)[n - 1] : n);
export const printOf = (w: Words, n: number) => versionOf(JSON.stringify(bare(unitOf(w, n)) ?? null));
export const bare = <T>(u: T): T => (typeof u === "object" && u !== null && "art" in u ? { ...u, art: undefined } : u);
export const nameOf = (w: Words, n: number) => (w.kind === "story" ? `Line ${n}` : n === 0 ? "The caption" : `Slide ${n}`);

// ---- what is handed in ----
const LINK = /^https?:\/\/[^\s/]+\.[^\s/]+/;
const TURNED = /[\u202a-\u202e\u2066-\u2069\ufeff]/g; // unseen signs that turn words round, so that they read as something else
export const flat = (s: string) => s.normalize("NFC").replace(TURNED, "").replace(/[\s\p{Cc}]+/gu, " ").trim(); // on one line, letters stored the way the check reads them
export const kept = (s: string) => s.normalize("NFC").replace(TURNED, "").replace(/\r\n?/g, "\n").replace(/[^\n\P{Cc}]/gu, " ").trim();
const line = (most: number) => z.string().overwrite(flat).min(1).max(most);
const orNone = (most: number) => z.string().overwrite(flat).max(most);
const PIN = { name: line(120), at: z.array(z.number()).length(2).refine(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90, "is longitude, then latitude"), known: line(200).optional() };
const WAY = z.strictObject({ by: z.enum(["walk", "bike", "road", "train", "boat", "flight"]), minutes: z.number().positive(), says: line(200).optional() });
const SLIDE = {
  words: z.record(z.string().regex(/^[a-z][A-Za-z0-9]{0,30}$/, "a name is small letters and numbers, like title or fare2"), line(400)),
  alt: line(1000).optional(), // the check asks for it where a post is drawn
  pins: z.array(z.strictObject(PIN)).max(20).optional(),
  stops: z.array(z.strictObject({ ...PIN, from: line(5), to: line(5), way: WAY.optional() })).max(12).optional(),
  passport: line(120).optional(),
};
const source = { claim: line(600), url: line(500), backs: z.array(line(600)).max(60), lasting: z.boolean().optional() };
// `read`: whether the page was opened in this job, or its fact is taken from one read earlier.
export const GIVEN_SOURCE = z.strictObject({ ...source, read: z.enum(["now", "before"]) });
const STORED_SOURCE = z.strictObject({ ...source, checked: z.string() }); // the day, worked out here from `read`
const reasons = z.array(z.strictObject({ text: line(2500), why: line(400) })).max(80);
const link = line(500).refine((s) => LINK.test(s) && URL.canParse(s), "is not a link to a page");
// What the pages read do not agree on. Asked for each time, so that an empty list says somebody looked.
const DIFFER = z.array(z.strictObject({ about: line(200), says: z.array(z.strictObject({ who: line(120), what: line(400), url: link })).min(2).max(8), does: line(400) })).max(20);
const moves = z.array(z.strictObject({ was: line(600), now: orNone(600) })).max(60);
const all = {
  title: line(120),
  lines: z.array(z.strictObject({ caption: line(400), say: line(500).optional(), stay: z.boolean().optional(), photo: z.boolean().optional() })).min(2).max(60).optional(),
  questions: z.array(z.strictObject({ ask: line(300), answer: line(600).optional(), leftOpen: line(400).optional() })).max(40).optional(),
  type: z.enum(["itinerary", "tips"]).optional(),
  slides: z.array(z.strictObject({ kind: z.enum(["cover", "route", "day", "travel", "visa", "costs", "tip", "summary"]), ...SLIDE })).min(2).max(20).optional(),
  caption: z.string().overwrite(kept).min(1).max(5000).optional(),
  own: reasons.optional(),
  noSource: reasons,
  cues: moves.optional(),
  searches: z.array(z.strictObject({ n: z.number().int().nonnegative(), words: z.array(line(80)).min(1).max(4) })).max(61).optional(),
};
const one = {
  caption: z.string().overwrite(kept).min(1).max(5000).optional(),
  say: line(500).optional(),
  slide: z.strictObject({ words: SLIDE.words.optional(), alt: SLIDE.alt, pins: SLIDE.pins, stops: SLIDE.stops, passport: SLIDE.passport }).optional(),
  moves: moves.optional(),
  cues: moves.optional(),
  own: reasons.optional(),
  noSource: reasons.optional(),
  searches: z.array(line(80)).max(4).optional(),
};
// The lines whose writer is not sure that their sources say just that. 0 is the caption of a carousel.
export const DOUBTS = z.array(z.strictObject({ n: z.number().int().min(0), why: line(160) })).max(61);
export const GIVEN_ALL = z.strictObject({ ...all, doubts: DOUBTS, differ: DIFFER, sources: z.array(GIVEN_SOURCE).max(80) });
export const GIVEN_ONE = z.strictObject({ ...one, differ: DIFFER.optional(), sources: z.array(GIVEN_SOURCE).max(20).optional() });
const STORED_ALL = z.strictObject({ ...all, doubts: DOUBTS.optional(), differ: DIFFER.optional(), sources: z.array(STORED_SOURCE).max(80) });
const STORED_ONE = z.strictObject({ ...one, differ: DIFFER.optional(), sources: z.array(STORED_SOURCE).max(20) });
export type StoredSource = z.infer<typeof STORED_SOURCE>;
export type StoredAll = z.infer<typeof STORED_ALL>;
export type StoredOne = z.infer<typeof STORED_ONE>;

export const HOWS = ["shorter", "simpler", "correct", "own", "source", "narrow"] as const; // correct: spelling, grammar and punctuation only. narrow: say no more than the source does
export type How = (typeof HOWS)[number];
export const NO_MISTAKES = "No mistakes found."; // what a job that was to correct the writing says when nothing is wrong
export const LONGEST = 5000; // letters of one text
// Only these words of the line may change. `at`: the text they are in, see fieldsOf(). from and to count in that text as it is stored.
export const PART = z.strictObject({ at: z.string().min(1).max(40), from: z.number().int().min(0), to: z.number().int().min(1), was: z.string().min(1).max(LONGEST) });
export type Part = z.infer<typeof PART>;
const DRAFT = z.record(z.string().min(1).max(40), z.string().min(1).max(LONGEST)); // what the person typed and has not saved, by the text it is for
// What a job about one line is asked. One that an older version started has no part, draft, texts or job.
export const ONE = z.object({ n: z.number().int().min(0), print: z.string(), how: z.enum(HOWS), wish: z.string().optional(), text: z.string().optional(), texts: z.array(z.string().min(1).max(LONGEST)).min(1).max(60).optional(), part: PART.optional(), draft: DRAFT.optional(), job: z.number().int().optional() }); // texts: those that need a source. job: the new version this one starts from
// The line a job is about, if it changes one line and nothing else.
export const lineOf = (j: { kind: string; input: unknown }): number | undefined => (j.kind === "change-line" ? ONE.safeParse(j.input).data?.n : undefined);
// One change of a line, as it was asked for and handed in. only: the part that was asked about.
const STEP = { how: z.enum(HOWS), text: z.string().optional(), texts: ONE.shape.texts, only: PART.optional(), draft: DRAFT.optional(), given: STORED_ONE, unsure: z.array(z.string()).optional() }; // unsure: what a correction made of words that may have been right, as “was” is now “is”. Using it asks what stood behind them
export type Step = z.infer<z.ZodObject<typeof STEP>>;
// What a job's result can be. `written`: the first words of a post went in at once, as this version of the file.
export const RESULT = z.union([
  z.strictObject({ cannot: line(1000) }),
  z.strictObject({ part: z.literal("one"), n: z.number().int().min(0), print: z.string(), ...STEP, first: z.array(z.strictObject(STEP)).max(50).optional() }), // first: the new versions this one started from, the oldest first, so that it can be used without them
  z.strictObject({ part: z.literal("all"), version: z.string(), written: z.string().optional(), given: STORED_ALL }),
]);
export type Result = z.infer<typeof RESULT>;
// The lines or slides of a first text that were handed in so far, while the rest is still being written. It is no result: whatever reads one finds none.
export const GIVEN_LINES = z.strictObject({ from: z.number().int().min(1).max(60), lines: z.array(all.lines.unwrap().element).min(1).max(60).optional(), slides: z.array(all.slides.unwrap().element).min(1).max(20).optional(), ends: z.boolean().optional(), sources: z.array(GIVEN_SOURCE).max(80) });
const DRAFTED = z.strictObject({ part: z.literal("draft"), lines: z.array(all.lines.unwrap().element).min(1).max(60).optional(), slides: z.array(all.slides.unwrap().element).min(1).max(20).optional(), sources: z.array(GIVEN_SOURCE) });
export type Drafted = z.infer<typeof DRAFTED>;
export const draftedIn = (result: unknown): Drafted | undefined => DRAFTED.safeParse(result).data;
export const draftedWords = (w: Words, d: Drafted): Words => (w.kind === "story" ? { ...w, it: { ...w.it, lines: (d.lines ?? []) as Story["lines"] } } : { ...w, it: { ...w.it, slides: (d.slides ?? []) as Slide[] } });
type Whole = Exclude<Result, { cannot: string }>;
export type OneResult = Extract<Whole, { part: "one" }>;
export const stepsOf = ({ first = [], how, text, texts, only, draft, given }: OneResult): Step[] => [...first, { how, ...(text === undefined ? {} : { text }), ...(texts ? { texts } : {}), ...(only ? { only } : {}), ...(draft ? { draft } : {}), given }];
// Said back to the assistant, so that it can put it right.
export const zodSays = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "it"}: ${i.message}`);

// ---- the texts of a line, and parts of them ----
// The texts of a line or slide that can be typed or asked about by themselves, by their name in `at`.
export const fieldsOf = (w: Words, n: number): Record<string, string> => {
  const u = unitOf(w, n);
  return u === undefined ? {} : typeof u === "string" ? { caption: u } : "caption" in u ? { caption: u.caption } : { ...u.words };
};
// A text as it is kept once it was typed: only the caption of a carousel has lines of its own.
export const cleanFor = (w: Words, n: number) => (w.kind === "carousel" && n === 0 ? kept : flat);
// Whether a part is still what stands there. It may not cut a letter from the sign that belongs to it.
export const fits = (p: Part, text: string | undefined): boolean => {
  const cut = (i: number) => /^[\p{M}\u200c\u200d\udc00-\udfff]/u.test(text!.slice(i)) || /[\ud800-\udbff]$/.test(text!.slice(0, i));
  return text !== undefined && p.from < p.to && p.to <= text.length && text.slice(p.from, p.to) === p.was && !!p.was.trim() && !cut(p.from) && !cut(p.to);
};
// Reads a text in which only a part of `stored` may have changed: what stands in its place now, and the whole with
// every other letter as it is stored. undefined: something else changed too. Where the part is taken out, one of the
// spaces beside it may go with it.
export const inPart = (stored: string, p: Pick<Part, "from" | "to">, now: string, clean = flat): { mid: string; text: string } | undefined => {
  const open = (s: string) => clean(`.${s}.`).slice(1, -1), before = stored.slice(0, p.from), after = stored.slice(p.to); // the dots keep the spaces at its ends
  const b = open(before).trimStart(), a = open(after).trimEnd(), head = b.trimEnd(), tail = a.trimStart(), lead = b.slice(head.length), trail = a.slice(0, a.length - tail.length), is = clean(now);
  if (is.length < head.length + tail.length || !is.startsWith(head) || !is.endsWith(tail)) return undefined;
  const all = is.slice(head.length, is.length - tail.length);
  if (!all.trim()) {
    const glued = !all && !!(lead || trail) && /[\p{L}\p{M}\p{N}]$/u.test(head) && /^[\p{L}\p{N}]/u.test(tail);
    return glued || (lead && trail && !all) ? undefined : { mid: "", text: `${before.trimEnd()}${all}${after.trimStart()}` };
  }
  if (all.length < lead.length + trail.length || !all.startsWith(lead) || !all.endsWith(trail)) return undefined;
  const mid = all.slice(lead.length, all.length - trail.length);
  return !mid.trim() || /^[\p{M}\u200c\u200d]/u.test(mid) ? undefined : { mid, text: `${before}${mid}${after}` };
};
// The same part in a version of the line that changed nothing outside it.
export const partIn = (stored: string, p: Part, now: string): Part | undefined => {
  const after = stored.slice(p.to), to = now.length - after.length;
  return to >= p.from && now.startsWith(stored.slice(0, p.from)) && now.endsWith(after) ? { ...p, to, was: now.slice(p.from, to) } : undefined;
};
// What was typed over a stored text, with everything that did not change as it is stored: its letters, its spaces and the
// lines it has. A field of one line gives no line breaks back, so there those of the stored text count.
export const respace = (old: string, typed: string, clean = flat): string => {
  const is = clean(typed), given = typed.replace(TURNED, ""), lines = clean === kept;
  if (is === clean(old)) return old;
  if (old !== old.replace(TURNED, "") || /\p{Cc}/u.test((old + given).replace(/\s/g, ""))) return is;
  const read = (s: string) => [...s.matchAll(/\S+/g)].map((m) => ({ raw: m[0], word: m[0].normalize("NFC"), from: m.index, to: m.index + m[0].length })), a = read(old), b = read(given);
  const at = new Map(pairsOf(a.map((x) => x.word), b.map((x) => x.word)).map(([i, k]) => [k, i])), gap = (i: number) => old.slice(a[i].to, a[i + 1]?.from), used = new Set<number>(), even = (x: string) => x.replace(/\r\n?/g, "\n"), flattened = !/[\r\n]/.test(given.trim());
  const between = (k: number) => {
    const now = given.slice(b[k - 1].to, b[k].from), p = at.get(k - 1), q = at.get(k), near = [...new Set([p, q === undefined ? undefined : q - 1])].filter((i) => i !== undefined && i >= 0 && i < a.length - 1 && !used.has(i)) as number[];
    if (lines) return p !== undefined && q === p + 1 && even(gap(p)) === even(now) ? gap(p) : kept(`.${now}.`).slice(1, -1);
    const i = p !== undefined && q === p + 1 ? p : near.find((x) => even(gap(x)) === even(now) && now !== " ") ?? near.find((x) => /\n/.test(gap(x)) && (flattened || /\n/.test(even(now))));
    if (i === undefined) return " ";
    used.add(i);
    return gap(i);
  };
  const all = b.map((x, k) => `${k ? between(k) : ""}${at.has(k) ? a[at.get(k)!].raw : x.word}`).join("");
  const text = `${at.get(0) === 0 ? old.slice(0, a[0].from) : ""}${all}${a.length && at.get(b.length - 1) === a.length - 1 ? old.slice(a.at(-1)!.to) : ""}`;
  return clean(text) === is ? text : is;
};
// What the voice says of a caption that changed, unless that gives a number the caption does not have.
export const voiceAfter = (w: Words, old: { caption: string; say?: string }, caption: string): string | undefined => {
  const say = sayAgain(old, caption), tone = TAG.exec(old.say ?? "")?.[0];
  return say !== undefined && say !== old.say && saidBeyond({ caption, say }, w).length ? (tone ? `${tone}${caption}` : undefined) : say;
};
// The words with what a person typed for one line in them, before it is saved.
export const withDraft = (w: Words, n: number, draft: Record<string, string>): Words => {
  if (w.kind === "story") return { kind: "story", it: { ...w.it, lines: w.it.lines.map((l, i) => {
    if (i !== n - 1 || draft.caption === undefined) return l;
    const { say: _, ...rest } = l, caption = draft.caption, say = voiceAfter(w, l, caption);
    return { ...rest, caption, ...(say ? { say } : {}) };
  }) } };
  if (n === 0) return { ...w, it: { ...w.it, caption: draft.caption ?? w.it.caption } };
  return { ...w, it: { ...w.it, slides: w.it.slides.map((s, i) => (i === n - 1 ? { ...s, words: Object.fromEntries(Object.entries(s.words).map(([k, v]) => [k, Object.hasOwn(draft, k) ? draft[k] : v])) } : s)) } };
};
// The words of one line, or of a part of it, that say more than most pages do.
export const sweptIn = (w: Words, n: number, p?: Part): string[] => {
  const of = Object.entries(fieldsOf(w, n)).filter(([at]) => !p || at === p.at).flatMap(([, text]) => sweepsAt(text, w.it.language).filter((s) => !p || (s.from < p.to && s.to > p.from)).map((s) => s.word));
  return of.filter((x, i) => of.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);
};

// ---- what is wrong with the words ----
// Words that stand on no page: a line that states no fact, a number of our own, an estimate, or something worked out.
export type Alone = { text: string; n: number; sort: "nofact" | "own" | "estimate" | "worked"; why?: string };
// A line that stands on a page and says every, only or the oldest: whether the page says that too is for a person to
// confirm. One that stands on none is among those alone already.
export type Sweep = { text: string; n: number; says: string[]; from: { url: string; claim?: string }[] };
export type Judged = {
  problems: string[]; alone: Alone[]; sweeping: Sweep[]; undated: { url: string }[]; // undated: sources without the day they were read
  words?: number; seconds?: number; answered: { ask: string; answer: string; line: number }[]; open: { ask: string; leftOpen: string }[];
};
// The lines, from 1, that some words are said in.
export const linesSaying = (lines: { caption: string }[], words: string): number[] => {
  const script = lines.map((l) => l.caption).join(" "), found = new Set<number>();
  if (words.trim()) for (let i = script.indexOf(words); i >= 0; i = script.indexOf(words, i + 1)) {
    let at = 0;
    lines.forEach((l, k) => {
      if (at < i + words.length && i < at + l.caption.length) found.add(k + 1);
      at += l.caption.length + 1;
    });
  }
  return [...found].sort((a, b) => a - b);
};
export const textsOf = (s: Slide) => [...mustShow(s), ...(s.alt ? [s.alt] : [])];
const slideSaying = (c: Carousel, words: string) => c.slides.findIndex((s) => textsOf(s).some((t) => t.includes(words))) + 1; // 0: only the caption
const sweptLines = (s: Story): Sweep[] => s.lines.flatMap((l, i): Sweep[] => {
  // What the voice says counts too: it is heard, and the check reads only the caption.
  const shown = sweepingIn(l.caption, s.language), has = new Set(shown.map((x) => x.toLowerCase()));
  const says = [...shown, ...(l.say ? sweepingIn(l.say.replace(/\[[^\]]*\]/g, " ").trim(), s.language).filter((x) => !has.has(x.toLowerCase())) : [])];
  const from = says.length ? s.sources.filter((o) => LINK.test(o.url) && (o.backs ?? []).some((b) => linesSaying(s.lines, b).includes(i + 1))) : [];
  return from.length ? [{ text: l.caption, n: i + 1, says, from: from.map(({ url, claim }) => ({ url, claim })) }] : [];
});
// Sentence by sentence: a caption is long, and a source stands behind part of it.
const sweptSlides = (c: Carousel): Sweep[] => [...c.slides.flatMap((s, i) => mustShow(s).map((text) => ({ text, n: i + 1 }))), { text: c.caption, n: 0 }].flatMap(({ text, n }) =>
  [...text.matchAll(/[^\s][\s\S]*?(?:[.!?।](?=\s)|(?=\n)|$)/g)].flatMap((m): Sweep[] => {
    const says = sweepingIn(m[0], c.language), end = m.index + m[0].length;
    const from = says.length ? c.facts.filter((f) => f.backs.some((b) => spans(text, b).some(([a, z]) => a < end && z > m.index))) : [];
    return from.length ? [{ text: m[0], n, says, from: from.map((f) => ({ url: f.url })) }] : [];
  }));
const judged = (w: Words, today: string): Judged => {
  const seen = new Set<string>(), once = (a: Alone[]) => a.filter((x) => !seen.has(x.text) && seen.add(x.text));
  if (w.kind === "story") {
    const r = checkScript(w.it, today);
    const worked = w.it.sources.filter((s) => !LINK.test(s.url)).flatMap((s) => (s.backs ?? []).map((text): Alone => ({ text, n: linesSaying(w.it.lines, text)[0] ?? 1, sort: "worked", why: `${s.claim}: ${s.url}` })));
    return { ...r, alone: once([...r.unsourced.map((n): Alone => ({ text: w.it.lines[n - 1].caption, n, sort: "nofact" })), ...worked]), sweeping: sweptLines(w.it) };
  }
  const c = w.it, r = checkCarousel(c, today, w.photos ? "apart" : "asked");
  // Packing takes fewer hashtags and names than the check of the slides does, so it is asked here already.
  const pack = checkPost({ slug: c.slug, kind: "carousel", caption: c.caption, media: c.slides.map((s) => ({ path: "", type: "image/jpeg" as const, bytes: 0, sha256: "", alt: s.alt })), generated: { instagram: false, youtube: false } });
  const at = (sort: Alone["sort"]) => (text: string): Alone => ({ text, n: slideSaying(c, text), sort });
  const estimate = (text: string): Alone => ({ text, n: c.slides.findIndex((s) => s.stops?.some((p) => p.way && text.includes(` to ${p.name}: `))) + 1, sort: "estimate" });
  return { problems: [...r.problems, ...pack.filter((p) => /hashtags, the app|accounts named/.test(p))], alone: once([...r.own.map(at("own")), ...r.estimates.map(estimate), ...r.unsourced.map(at("nofact"))]).sort((a, b) => (a.n || 99) - (b.n || 99)), sweeping: sweptSlides(c), undated: [], answered: [], open: [] };
};
// Which words a list of them is of, so that what a person said no to is found beside it: see toldOf().
const JUDGED = new WeakMap<Alone[], Words>();
export const judgedIn = (alone: Alone[]) => JUDGED.get(alone);
export const judge = (w: Words, today: string): Judged => {
  const j = judged(w, today);
  JUDGED.set(j.alone, w);
  return j;
};
// Where a line, a slide or the caption stands: a line in all of the script, since a page may back words of two lines.
const placesIn = (w: Words, n: number): { text: string; from: number; to: number }[] => {
  if (w.kind === "carousel") return shownIn(w, n).map((text) => ({ text, from: 0, to: text.length }));
  const all = w.it.lines.map((l) => l.caption), from = all.slice(0, n - 1).join(" ").length + (n > 1 ? 1 : 0);
  return n < 1 || n > all.length ? [] : [{ text: all.join(" "), from, to: from + all[n - 1].length }];
};
const heldIn = (w: Words, text: string) => (w.kind === "story" ? w.it.sources.flatMap((s) => s.backs ?? []) : [...w.it.facts.flatMap((f) => f.backs), ...(w.it.own ?? [])]).flatMap((b) => spans(text, b));
export const WORD = /\p{Sc}?\p{N}+(?:[.,:]\p{N}+)+[%°]?|[\p{L}\p{M}\p{N}\p{Sc}%°\u200c\u200d]+(?:['’‘][\p{L}\p{M}]+)*/gu;
type Span = [from: number, to: number];
// The texts of a line or slide, each with where something stands behind it. What the voice says beyond the text on the screen is a text of
// its line too, the last one. shown: where in it only the screen is read, a name or a number in its own way.
export type Behind = { text: string; held: Span[]; shown?: Span[] };
export const behindIn = (w: Words, n: number): Behind[] => {
  if (w.kind === "carousel") return textsBy(w, n).map((text) => ({ text, held: heldIn(w, text) }));
  return placesIn(w, n).flatMap(({ text, from, to }) => {
    const caption: Behind = { text: text.slice(from, to), held: heldIn(w, text).filter(([a, z]) => a < to && z > from).map(([a, z]): Span => [Math.max(a, from) - from, Math.min(z, to) - from]) }, heard = heardIn(w, n, caption);
    return heard ? [caption, heard] : [caption];
  });
};
const heardIn = (w: Words, n: number, { text: caption, held }: Behind): Behind | undefined => {
  const say = lineIn(w, n)?.say, l = w.it.language;
  if (say === undefined) return undefined;
  const text = flat(say.replace(/\[[^\]]*\]/g, " ")), a = readIn(caption, l), b = readIn(text, l), at = (x: Reading): Span => [x.from, x.to], nots = (all: Reading[]) => all.filter((x) => isNot(x.key, l)).length;
  const as = pairsOf(a.map((x) => x.key), b.map((x) => x.key)).map(([i, k]) => ({ was: a[i], now: b[k] })), loud = as.filter(({ was }) => !was.little);
  const reads = spokenPairs(caption, say).flatMap(([was, now]) => spans(text, now).flatMap((to) => spans(caption, was).slice(0, 1).map((x): [Span, Span] => [x, to])));
  const plain = (all: Reading[], k: 0 | 1) => all.filter((x) => !within(at(x), reads.map((r) => r[k]))); // how a name or a number is read turns nothing
  // A sentence of the voice that leaves out a "not" or a doubt of the screen, has one "not" more, or is turned by a small word, does not say
  // the same, whichever words they share. Where the "not" stands in a sentence that the other text does not have, none of it does.
  const less = nots(a) !== nots(b), turned = less && (a.some((x) => isNot(x.key, l) && !sentenceOf(caption, a, x).some((y) => loud.some(({ was }) => was === y))) || b.some((x) => isNot(x.key, l) && !sentenceOf(text, b, x).some((y) => loud.some(({ now }) => now === y))));
  const other = b.filter((x, i) => !i || breaks(text, b[i - 1], x)).map((x) => sentenceOf(text, b, x)).filter((s) => {
    const kept = loud.filter(({ now }) => s.includes(now)), first = kept[0], last = kept.at(-1);
    if (turned || !first || !last) return less;
    if (less && nots(sentenceOf(caption, a, first.was, last.was)) !== nots(s)) return true;
    const was = statedIn(caption, a, last.was, l), now = statedIn(text, b, last.now, l);
    // The voice has commas of its own, so a word beside them counts where the other text has it too.
    const from = clauseOf(caption, a, first.was, last.was, l), to = clauseOf(text, b, first.now, last.now, l), both = as.filter((x) => from.includes(x.was) || to.includes(x.now));
    return lostDoubt({ ...was, words: plain(was.words, 0) }, { ...now, words: plain(now.words, 1) }, l)
      || isTurned(plain(a.filter((x) => from.includes(x) || both.some((p) => p.was === x)), 0), plain(b.filter((x) => to.includes(x) || both.some((p) => p.now === x)), 1), (x) => as.some((p) => p.was === x), l);
  }).flat();
  const same = [...as.map(({ was, now }): [Span, Span] => [at(was), at(now)]), ...reads].filter(([, to]) => !other.some((x) => within(at(x), [to])));
  const shown = same.map(([, to]) => to), beyond = b.filter((x) => !within(at(x), shown));
  return says(beyond.map((x) => text.slice(x.from, x.to)).join(" "), l) ? { text, held: [...heldIn(w, text), ...same.filter(([x]) => within(x, held)).map(([, to]) => to)], shown } : undefined;
};
// The words of a text as they are compared. "It's" is said as "it is", so it is two of them.
const readIn = (s: string, l?: Language): Reading[] => [...s.matchAll(WORD)].flatMap((m) => {
  const cut = l ? undefined : /^(?:it|he|she|they|we|you|i|that|there|here|what|who)(?=['’‘](s|re|m)$)/i.exec(m[0]), be = cut && { s: "is", re: "are", m: "am" }[cut[1].toLowerCase()], word = (key: string, from: number, to: number): Reading => ({ key, from: m.index + from, to: m.index + to, little: !says(m[0], l) });
  return be ? [word(cut[0].toLowerCase(), 0, cut[0].length), word(be, cut[0].length, m[0].length)] : [word(m[0].normalize("NFC").toLowerCase().replace(/['’‘]/g, ""), 0, m[0].length)];
});
export const within = ([a, z]: Span, all: Span[]) => all.some(([from, to]) => from <= a && z <= to);
// The words of a line's voice that the screen does not have.
const beyondIn = ({ text, shown }: Behind, l?: Language): Span[] => [...text.matchAll(WORD)].map((m): Span => [m.index, m.index + m[0].length]).filter((x) => !within(x, shown!) && says(text.slice(...x), l));
// The same as looseIn(), for words that only the voice says.
export const looseHeard = (w: Words, n: number, words: string): string[] => {
  const heard = behindIn(w, n).find((t) => t.shown), l = w.it.language;
  if (!heard) return [];
  const { text, held } = heard, beyond = beyondIn(heard, l);
  return [...new Set(spans(text, words).flatMap((at) => leftOf(at, held)).filter((at) => beyond.some((x) => within(x, [at]))).map((at) => tidy(text.slice(...at), l)))];
};
// What the voice says of line n, and where in it such words stand that only it says. Said there twice, the place that the screen has too is no such.
export const heardAt = (w: Words, n: number, words: string): { text: string; at: Span[] } | undefined => {
  const heard = behindIn(w, n).find((t) => t.shown), beyond = heard ? beyondIn(heard, w.it.language) : [];
  return heard && { text: heard.text, at: spans(heard.text, words).filter((at) => leftOf(at, heard.held).some((left) => beyond.some((x) => within(x, [left])))) };
};
// What is left of a stretch without those that something stands behind.
const leftOf = ([from, to]: Span, held: Span[]): Span[] => {
  const left: Span[] = [];
  let i = from;
  for (const [a, z] of [...[...held].sort((x, y) => x[0] - y[0]), [to, to]]) { if (a > i) left.push([i, Math.min(a, to)]); i = Math.max(i, z); if (i >= to) break; }
  return left;
};
// What of some words in line n has nothing behind it, and is not among those that stand alone already. A word such as "then" is left out.
export const looseIn = (w: Words, n: number, words: string, alone: Alone[]): string[] => placesIn(w, n).flatMap(({ text, from, to }) => {
  // Words stand alone only as a whole line or sentence. The same ones inside another sentence do not.
  const lone = alone.flatMap((a) => spans(text, a.text)).filter(([a, z]) => (w.kind === "story" ? a === from && z === to : /(?:^|\n|[.!?।…]["”’)]*\s)\s*$/.test(text.slice(0, a)) && (/[.!?।…]["”’)]*$/.test(text.slice(a, z)) || /^\s*(?:\n|$)/.test(text.slice(z))))), held = [...heldIn(w, text), ...lone];
  const left = spans(text, words).filter(([a, z]) => a >= from && z <= to).flatMap((at) => leftOf(at, held)); // said twice, a source may stand behind only one of them
  return [...new Set(left.map((at) => tidy(text.slice(...at), w.it.language)).filter((s) => says(s, w.it.language)))];
});
// Without the marks around it, and without an ", and" that led on to words that are not in it.
export const tidy = (s: string, l?: Language) => s.replace(/^[^\p{L}\p{N}\p{Sc}]+|[^\p{L}\p{M}\p{N}\p{Sc}%°]+$/gu, "").replace(/\s*[,;:—–]\s[^,;:—–]*$/u, (m) => (says(m, l) ? m : ""));
// A page may back words that run over two lines of a script. here: those in line n. out: those in the lines beside it.
export const cutTo = (w: Words, n: number, words: string): { here: string; out: string[] } => {
  if (w.kind === "carousel") return { here: words, out: [] };
  for (const { text, from, to } of placesIn(w, n)) for (const [a, z] of spans(text, words)) if (a < to && z > from && (a < from || z > to))
    return { here: text.slice(Math.max(a, from), Math.min(z, to)).trim(), out: [text.slice(a, Math.max(a, from)), text.slice(Math.min(z, to), z)].map((s) => s.trim()).filter((s) => says(s, w.it.language)) };
  return { here: words, out: [] };
};
// Which line or slide a problem is about, if it says so.
export const aboutWhich = (p: string): number | undefined => {
  const m = /^(?:line|slide) (\d+)\b/.exec(p);
  return m ? Number(m[1]) : /^the first (?:line|slide) is/.test(p) ? 1 : /^(?:the caption|no caption|Instagram: )/.test(p) ? 0 : undefined;
};
// Those that a change brought. A length that was wrong and is still wrong is not a new one, whatever it is now.
export const newProblems = (before: string[], after: string[]) => {
  const key = (p: string) => {
    const q = p.indexOf('"'), head = q < 0 ? p : p.slice(0, q);
    return head.replace(/(?<!(?:line|slide) \d*)\d+/g, "#") + (q < 0 ? "" : p.slice(q));
  };
  const old = before.map(key);
  return after.filter((p) => {
    const i = old.indexOf(key(p));
    if (i >= 0) old.splice(i, 1);
    return i < 0;
  });
};

const amounts = (s: string, w: Words) => numbersIn(s, w.it.language).filter((n) => n.amount).map((n) => n.value);
// "The twenty-sixth" is how 26 is said, and "ten thirty" how 10:30 is, so both count as what they stand for.
const partsOf = (s: string) => [...s.matchAll(/\p{Nd}+(?:[.:]\p{Nd}+)+/gu)].flatMap(([m]) => [...m.split(/[.:]/).map((p) => String(Number(p))), ...(m.includes(":") ? [String(Number(m.replace(/:/g, "")))] : []), ...(/(?:[.]5|:30)$/.test(m) ? ["half"] : [])]);
// A number the voice says and the words on the screen don't: the check reads only the screen's.
export const onlySaid = (l: { caption: string; say?: string }, w: Words): string[] => {
  const seen = new Set([...amounts(counted(l.caption), w), ...partsOf(l.caption)]);
  return l.say ? numbersIn(counted(l.say.replace(/\[[^\]]*\]/g, " ")), w.it.language).filter((n) => n.amount && !seen.has(n.value)).map((n) => n.said) : [];
};
// The same, but for a number of the caption that is spoken in another way: "nineteen oh five" is 1905.
export const saidBeyond = (l: { caption: string; say?: string }, w: Words): string[] => {
  const only = onlySaid(l, w);
  if (!only.length) return only;
  const say = spokenPairs(l.caption, l.say!).reduce((t, [, spoken]) => t.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${spoken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "gu"), " , "), l.say!);
  return onlySaid({ caption: l.caption, say }, w);
};
// The numbers of a text as they stand in it. "Twenty-seventh" is one number, 27, and not 20, and so is "3 million".
export type Num = { said: string; value: string; from: number; to: number };
export const numbersOf = (t: string, w: Words): Num[] => {
  const all: Num[] = [];
  for (const { said, value, from, to } of numbersIn(t, w.it.language).filter((x) => x.amount)) {
    const last = all.at(-1), more = last && /^[\d.]+$/.test(last.value) && /^\p{Nd}/u.test(last.said) && /^[ \u00a0-]$/.test(t.slice(last.to, from)) && /^(?:hundred|thousand|million|billion)$/i.test(said);
    if (more) { all[all.length - 1] = { said: t.slice(last.from, to), value: String(Number((Number(last.value) * Number(value)).toPrecision(12))), from: last.from, to }; continue; }
    // दो तिहाई is two thirds. "Two" is no amount by itself, so it would be lost.
    const two = commonOf(value) === "a third" ? /(?:दो|दोन)[ \u00a0]$/u.exec(t.slice(0, from))?.[0] : undefined;
    if (two) { all.push({ said: two + said, value: "two thirds", from: from - two.length, to }); continue; }
    const day = `${said}${/^-\p{L}+/u.exec(t.slice(to))?.[0] ?? ""}`, as = counted(day);
    all.push(as === day ? { said, value, from, to } : { said: day, value: amounts(as, w)[0] ?? value, from, to: from + day.length });
  }
  return all;
};
// The same, and "two metres" too: one and two are no amounts by themselves, but they are when something is measured.
const MEASURE = /(?<![\p{L}\p{M}\p{N}-])(one|two|एक|दो|दोन)[ -]((?:kilo|centi|milli)?(?:met(?:re|er)|gram|lit(?:re|er))s?|km|cm|mm|kg|feet|foot|inch(?:es)?|miles?|yards?|tonnes?|tons?|acres?|hectares?|degrees?|per ?cent|मीटर|किलोमीटर|किमी|फुट|फीट|फ़ीट|इंच|मील|मैल|टन|किलो|लीटर|लिटर|एकड़|एकर|डिग्री|अंश|प्रतिशत|टक्के)(?![\p{L}\p{M}\p{N}])/giu;
export const measured = (t: string, w: Words): Num[] => [...numbersOf(t, w), ...[...t.matchAll(MEASURE)].map((m) => ({ said: m[0], value: /^(?:one|एक)$/i.test(m[1]) ? "1" : "2", from: m.index, to: m.index + m[0].length }))];
// Words for an amount that have no digits to compare them by, with what they are worth in every language: what a page says in English
// has to count for a post in Hindi or Marathi too.
const COMMON: [worth: string, english: RegExp, indian: string][] = [
  ["hundreds", /\bhundreds\b/i, "सैकड़ा सैकड़ों शेकडो"], ["thousands", /\bthousands\b/i, "हज़ारों हजारो"],
  ["lakhs", /\b(?:hundreds of thousands|millions|lakhs|lacs)\b/i, "लाखों लाखो लक्षावधी"], ["crores", /\b(?:(?:tens|hundreds) of millions|crores)\b/i, "करोड़ों कोट्यवधी कोट्यावधी"], ["billions", /\bbillions\b/i, "अरबों अब्जावधी"],
  ["dozens", /\bdozens\b/i, "दर्जनों"], ["a dozen", /\b(?:dozens?|twelve|12)\b/i, "दर्जन डझन डझनभर"],
  ["twice", /\b(?:twice|doubl(?:e|ed|es|ing)|twofold|(?:two|2)(?: times|x))\b/i, "दोगुना दोगुनी दोगुने दुगुना दुगुनी दुगुने दुगना दुगनी दुगने दुप्पट"], ["three times", /\b(?:thrice|tripl(?:e|ed|es|ing)|threefold|(?:three|3)(?: times|x))\b/i, "तिगुना तिगुनी तिगुने तिप्पट"], ["four times", /\b(?:quadrupl(?:e|ed|es|ing)|fourfold|(?:four|4)(?: times|x))\b/i, "चौपट"],
  ["a third", /\bone[- ]third\b|\ba third(?= (?:of|more|less|fewer|as)\b|[^\p{L}\p{N} ]|$)|\b33(?:\.3+)?(?: ?%| per ?cent)/iu, "तिहाई तृतीयांश"], ["two thirds", /\btwo[- ]thirds\b|\b6(?:6|7|6\.[67]+)(?: ?%| per ?cent)/i, ""], ["a quarter", /\b(?:a|one|three)[- ](?:quarter|fourth)s?\b|\bquarters? of\b|\b25(?: ?%| per ?cent)/i, "चौथाई चतुर्थांश"],
  ["0.5", /\bhalf\b|\b50(?: ?%| per ?cent)/i, ""],
];
const INDIAN = new Map(COMMON.flatMap(([worth, , indian]) => indian.split(" ").filter(Boolean).flatMap((x) => (["hi", "mr"] as const).flatMap((l) => numbersIn(x, l).map((n): [string, string] => [n.value, worth])))));
const commonOf = (v: string) => (v === "half" ? "0.5" : (INDIAN.get(v) ?? v));
// "Two and a half" and "an hour and a half" are one number: ढाई, डेढ़.
const halves = (t: string, w: Words) => [...t.matchAll(/(?:([\p{L}\p{N}]+) )?([\p{L}\p{N}]+) and a half\b/giu)].flatMap(([, before = "", x]) => {
  const n = [x, before].flatMap((s) => (/^an?$/i.test(s) ? [1] : numbersIn(s, w.it.language).map((f) => Number(f.value))))[0];
  return n ? [String(n + 0.5)] : [];
});
const valuesOf = (t: string, w: Words): string[] => [...amounts(t, w), ...amounts(counted(t), w), ...numbersOf(t, w).map((x) => x.value)];
// The numbers that some texts give, also where they are said as a day: "the twenty-sixth" is 26.
export const numbersGiven = (texts: string[], w: Words): Set<string> => new Set(texts.flatMap((t) => [...valuesOf(t, w).flatMap((v) => [v, commonOf(v)]), ...COMMON.flatMap(([worth, english]) => (english.test(t) ? [worth] : [])), ...halves(t, w)]));
export const isGiven = (v: string, all: Set<string>) => all.has(v) || all.has(commonOf(v)) || (v.includes(":") && all.has(String(Number(v.replace(/:/g, ""))))) || (/^\d+\.0+$/.test(v) && all.has(String(Number(v))));

// ---- what stands behind the words of one line ----
// The pages behind the words of one spot, and the questions of a viewer they answer.
export type Leans = { sort: "source" | "answer"; was: string; about: string; url?: string };
// Whether some words are said in this very line, slide or caption.
export const saidHere = (w: Words, n: number, words: string): boolean =>
  w.kind === "story" ? linesSaying(w.it.lines, words).includes(n) : (n ? textsOf(w.it.slides[n - 1]) : [w.it.caption]).some((t) => spans(t, words).length > 0);
export const leansOn = (w: Words, n: number): Leans[] => {
  const here = (b: string) => saidHere(w, n, b);
  if (w.kind === "carousel") return w.it.facts.flatMap((f) => f.backs.filter(here).map((was): Leans => ({ sort: "source", was, about: "", url: f.url })));
  return [...w.it.sources.flatMap((s) => (s.backs ?? []).filter(here).map((was): Leans => ({ sort: "source", was, about: s.claim, url: s.url }))),
    ...(w.it.questions ?? []).flatMap((q): Leans[] => ("answer" in q && here(q.answer) ? [{ sort: "answer", was: q.answer, about: q.ask }] : []))];
};
const shownIn = (w: Words, n: number): string[] => { const u = unitOf(w, n); return u === undefined ? [] : typeof u === "string" ? [u] : "caption" in u ? [u.caption] : textsOf(u); };
// The same, each text always at the same place, in whatever order the texts of a slide were handed in.
export const textsBy = (w: Words, n: number): string[] => { const f = fieldsOf(w, n), names = Object.keys(f).sort(); return [...names.map((k) => f[k]), ...shownIn(w, n).slice(names.length)]; };
const lineIn = (w: Words, n: number) => (w.kind === "story" ? w.it.lines[n - 1] : undefined);
// What gives a line its numbers: the notes and the words of each page behind it, and in a carousel our own. A page that is handed
// in just now (`handed`) gives only what its claim says: its backs are copied from the post.
const givenTo = (w: Words, n: number, handed: StoredSource[] = []): string[] => [
  ...leansOn(w, n).filter((l) => l.sort === "source" && !handed.some((s) => s.url === l.url && s.backs.includes(l.was))).flatMap((l) => [l.was, l.about]),
  ...handed.filter((s) => s.backs.some((b) => saidHere(w, n, b))).map((s) => s.claim), ...(w.kind === "carousel" ? (w.it.own ?? []).filter((o) => saidHere(w, n, o)) : [])];
// The numbers of a line that nothing behind it gives. With `stored`, the line as it is in the post, only those that are new.
// What only the voice says is no exception: it is heard.
export const sourceless = (w: Words, n: number, stored?: Words, more: string[] = [], handed: StoredSource[] = []): { shown: string[]; heard: string[] } => {
  const from = numbersGiven([...givenTo(w, n, handed), ...more], w), had = stored ? numbersGiven(shownIn(stored, n), stored) : new Set<string>(), once = (l: string[]) => [...new Set(l)];
  const l = lineIn(w, n), old = stored && lineIn(stored, n), before = old ? saidBeyond(old, stored) : [];
  return {
    shown: once(shownIn(w, n).flatMap((t) => numbersOf(t, w).filter((x) => !isGiven(x.value, from) && !isGiven(x.value, had)).map((x) => x.said))),
    heard: once(l ? saidBeyond(l, w).filter((x) => !before.includes(x) && !valuesOf(x, w).some((v) => isGiven(v, from))) : []),
  };
};
// The numbers in some words of the voice that the text on the screen does not give with a source of its own.
export const beyondScreen = (w: Words, n: number, words: string): Num[] => {
  const l = lineIn(w, n);
  if (!l) return measured(words, w);
  const none = sourceless(w, n).shown, given = new Set(measured(l.caption, w).filter((x) => !none.includes(x.said)).map((x) => x.value)), beyond = new Set(saidBeyond(l, w).flatMap((x) => valuesOf(x, w))), amounts = numbersOf(words, w);
  return measured(words, w).filter((x) => !isGiven(x.value, given) && (none.length > 0 || beyond.has(x.value) || !amounts.some((y) => y.from === x.from && y.value === x.value)));
};
// Numbers in the words that a page handed in just now stands behind, and that no claim gives.
const unclaimed = (w: Words, n: number, handed: StoredSource[]): string[] => {
  const from = numbersGiven(givenTo(w, n, handed), w);
  return [...new Set(handed.flatMap((s) => s.backs).flatMap((b) => numbersOf(b, w).filter((x) => !isGiven(x.value, from)).map((x) => x.said)))];
};

// The voice's words where they are more than the caption with a tag or other commas.
export const saidOtherwise = (l: { caption: string; say?: string }) => {
  const plain = (s: string) => s.replace(/\[[^\]]*\]/g, " ").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().toLowerCase();
  return l.say !== undefined && plain(l.say) !== plain(l.caption);
};
// The same without numbers written out, which is most of what a voice reads differently.
export const saysMore = (l: { caption: string; say?: string }, w: Words) => {
  const left = (s: string) => {
    const at = counted(s.replace(/\[[^\]]*\]/g, " "));
    return numbersIn(at, w.it.language).reduceRight((t, n) => `${t.slice(0, n.from)} ${t.slice(n.to)}`, at).toLowerCase().match(/[\p{L}\p{M}]+/gu)?.filter((x) => !/^(the|of|and)$/.test(x)) ?? [];
  };
  const seen = new Set(left(l.caption));
  return l.say !== undefined && (onlySaid(l, w).length > 0 || left(l.say).some((x) => !seen.has(x)));
};

// ---- sounds, which land on words of the voice ----
type Cue = { what: string; on: string; until?: string };
const cuesOf = (s: StorySound | undefined): Cue[] => [
  ...(s?.places ?? []).map((p) => ({ what: p.play, on: p.on, until: p.until })),
  ...(s?.effects ?? []).map((e) => ({ what: "play" in e ? e.play : e.file, on: e.on })),
];
export const cueProblems = (s: Story): string[] => {
  const text = spokenText(s.lines);
  const wrong = (words: string) => (!text.includes(words) ? "which the voice does not say" : text.indexOf(words, text.indexOf(words) + 1) >= 0 ? "which the voice says twice" : undefined);
  return cuesOf(s.sound).flatMap(({ what, on, until }) => {
    const bad = [on, ...(until === undefined ? [] : [until])].flatMap((c) => (wrong(c) ? [`the sound ${what} lands on "${c}", ${wrong(c)}`] : []));
    return !bad.length && until !== undefined && text.indexOf(until) <= text.indexOf(on) ? [`the sound ${what} ends on "${until}", which is said before "${on}"`] : bad;
  });
};
type Move = { was: string; now: string };
const moved = (words: string, by: Move[]) => by.find((m) => m.was === words)?.now ?? words;
const moveCues = (sound: StorySound | undefined, by: Move[]): StorySound | undefined => {
  if (!sound || !by.length) return sound;
  const places = sound.places?.flatMap(({ until, ...p }) => {
    const on = moved(p.on, by), to = until === undefined ? "" : moved(until, by);
    return on ? [{ ...p, on, ...(to ? { until: to } : {}) }] : [];
  });
  const effects = sound.effects?.flatMap((e) => (moved(e.on, by) ? [{ ...e, on: moved(e.on, by) }] : []));
  return { ...sound, ...(places ? { places } : {}), ...(effects ? { effects } : {}) };
};
const strayCues = (s: Story, by: Move[]) => by.filter((m) => !cuesOf(s.sound).some((c) => c.on === m.was || c.until === m.was)).map((m) => `cues: no sound lands on "${m.was}"`);

// ---- putting it in ----
export type Put = { next: Words; errors: string[]; unsure?: string[] };
const asFact = ({ backs, url, checked, lasting }: StoredSource): Fact => ({ backs, url, checked, ...(lasting ? { lasting: true as const } : {}) });
const asSource = ({ claim, url, backs, checked, lasting }: StoredSource): Source => ({ claim, url, backs, ...(checked ? { checked } : {}), ...(lasting ? { lasting: true as const } : {}) });
const differing = (all: Differ[] | undefined) => (all ? { differ: all } : {});
// Who changed one line read a page or two for it. That can add a point the sources disagree on, or say one anew,
// and never that there is none in the whole post: with nothing given, what was known of it stays, also that it was
// never looked at.
const withThese = (was: Differ[] | undefined, now: Differ[] = []): Differ[] | undefined =>
  now.length ? [...(was ?? []).map((d) => now.find((x) => x.about === d.about) ?? d), ...now.filter((x) => !was?.some((d) => d.about === x.about))] : was;

// As many slides as before keep the pictures of their places. With more or fewer, one that says what it said keeps its picture, one that
// was reworded has the picture that came next, and a new one gets a number that no other had: a photo may still go by an old one.
const saysOf = (s: Slide) => JSON.stringify([s.kind, Object.entries(s.words).sort(([a], [b]) => (a < b ? -1 : 1))]);
const withArts = (slides: Slide[], before: Slide[]): Slide[] => {
  if (slides.length === before.length) return slides.map((s, i) => (before[i].art === undefined ? s : { ...s, art: before[i].art }));
  if (!before.length) return slides;
  const arts = artsOf(before), from = new Map<number, number>(), taken = new Set<number>(), give = (i: number, k: number) => { from.set(i, k); taken.add(k); };
  slides.forEach((s, i) => { const k = before.findIndex((b, x) => !taken.has(x) && saysOf(b) === saysOf(s)); if (k >= 0) give(i, k); });
  for (const [i, k] of [[0, 0], [slides.length - 1, before.length - 1]]) if (!from.has(i) && !taken.has(k) && slides[i].kind === before[k].kind) give(i, k);
  let next = 0, fresh = Math.max(...arts) + 1;
  return slides.map((s, i) => {
    if (!from.has(i) && next < before.length && !taken.has(next)) give(i, next);
    const k = from.get(i), art = k === undefined ? fresh++ : arts[k];
    if (k !== undefined) next = k + 1;
    return art === i + 1 ? s : { ...s, art };
  });
};
export const putAll = (w: Words, g: StoredAll): Put => {
  const errors: string[] = [];
  if (w.kind === "carousel") {
    if (!g.slides) errors.push("slides: a carousel needs them");
    if (!g.caption) errors.push("caption: a carousel needs one");
    if (g.lines || g.questions || g.cues) errors.push("this is a carousel: it has slides, no lines, questions or cues");
    const slides = withArts((g.slides ?? []) as Slide[], w.it.slides), own = (g.own ?? []).map((o) => o.text);
    const { differ: _, ...rest } = w.it;
    return { next: { ...w, it: { ...rest, title: g.title, type: g.type ?? w.it.type, slides, caption: g.caption ?? "", facts: g.sources.map(asFact), ...differing(g.differ), own } }, errors };
  }
  if (!g.lines) errors.push("lines: a narrated video needs them");
  if (g.slides || g.caption || g.type || g.own) errors.push("this is a narrated video: it has lines, no slides, type, caption or own");
  if (g.lines?.[0]?.stay) errors.push("the first line has no scene to stay in");
  const lines = (g.lines ?? []).map(({ caption, say, stay, photo }) => ({ caption, ...(say && say !== caption ? { say } : {}), ...(stay ? { stay: true as const } : {}), ...(photo ? { photo: true as const } : {}) }));
  const questions = (g.questions ?? []).map(({ ask, answer, leftOpen }): Question => {
    if (!answer === !leftOpen) errors.push(`"${ask}": give either its answer, in words of the script, or why it is left open`);
    return answer ? { ask, answer } : { ask, leftOpen: leftOpen ?? "" };
  });
  // What is only drawn was not asked about, so a source keeps what it shows.
  const drawn = w.it.sources.filter((s) => s.shows?.length), urls = new Set(g.sources.map((s) => s.url));
  const sources = [...g.sources.map((s, i) => {
    const shows = g.sources.findIndex((o) => o.url === s.url) === i ? drawn.filter((d) => d.url === s.url).flatMap((d) => d.shows!) : [];
    return { ...asSource(s), ...(shows.length ? { shows } : {}) };
  }), ...drawn.filter((d) => !urls.has(d.url)).map(({ backs: _, ...d }) => d)];
  const sound = moveCues(w.it.sound, g.cues ?? []);
  const { differ: _, ...rest } = w.it;
  const it: Story = { ...rest, title: g.title, lines, questions, sources, ...differing(g.differ), ...(sound ? { sound } : {}) };
  return { next: { kind: "story", it }, errors: [...errors, ...strayCues(w.it, g.cues ?? []), ...cueProblems(it)] };
};

// Whether some words are still said, in a line, on a slide or in the caption.
export const stillSaid = (w: Words, words: string) =>
  w.kind === "story" ? w.it.lines.map((l) => l.caption).join(" ").includes(words) : [...w.it.slides.flatMap(textsOf), w.it.caption].some((t) => spans(t, words).length > 0);
// `only`: the part that may change. `draft`: what the person had typed, which this was made from. `post`: the words as they are
// in the post, where `w` is a new version that nobody saved yet.
export const putOne = (w: Words, { n, how, text, texts, only, draft, given: g }: { n: number } & Step, post: Words = w): Put => {
  const errors: string[] = [], correct = how === "correct", by = correct ? [] : [...(g.moves ?? [])], unit = unitOf(w, n), base = draft ? withDraft(w, n, draft) : w, stored = fieldsOf(w, n), clean = cleanFor(w, n);
  if (only && !fits(only, stored[only.at])) return { next: w, errors: ["The text has changed since then. Ask for this change again"] };
  const within = (now: string) => inPart(stored[only!.at], only!, now, clean);
  const outside = () => {
    const near = [stored[only!.at].slice(0, only!.from).slice(-60), stored[only!.at].slice(only!.to).slice(0, 60)];
    errors.push(`only "${only!.was}" may change. Everything before and after it stays letter for letter, spaces and commas too${near[0].trim() ? `: before it stands "${near[0]}"` : ""}${near[1].trim() ? `${near[0].trim() ? "," : ":"} after it "${near[1]}"` : ""}`);
  };
  if (unit === undefined) return { next: w, errors: [`there is no ${nameOf(w, n).toLowerCase()} any more`] };
  if (correct && (g.sources.length || g.differ?.length)) errors.push("a correction brings no source and no point that sources disagree on: hand in neither");
  // First only the words, to see which sources and answers they leave behind.
  let next: Words;
  if (w.kind === "story") {
    const was = (base.it as Story).lines[n - 1], read = g.caption === undefined ? undefined : only ? within(g.caption) : { text: flat(g.caption) };
    if (g.caption !== undefined && !read) outside();
    const caption = read?.text ?? (draft || only ? was.caption : flat(was.caption)), say = g.say ?? (g.caption === undefined ? was.say : only || draft || correct ? voiceAfter(w, was, caption) : undefined);
    if (g.slide || g.own) errors.push("this is a line of a narrated video: give caption and say, no slide or own");
    next = { kind: "story", it: { ...w.it, lines: w.it.lines.map((l, i) => (i === n - 1 ? { caption, ...(say && say !== caption ? { say } : {}), ...(l.stay ? { stay: true as const } : {}), ...(l.photo ? { photo: true as const } : {}) } : l)) } };
  } else {
    if (g.say || g.cues) errors.push("a carousel has no voice: give no say or cues");
    if (n === 0 ? g.slide : g.caption) errors.push(n === 0 ? "this is the caption: give caption, no slide" : "this is a slide: give slide, no caption");
    const typed = base.it as Carousel;
    if (n === 0) {
      const read = g.caption === undefined ? undefined : only ? within(g.caption) : { text: g.caption };
      if (g.caption !== undefined && !read) outside();
      next = { ...w, it: { ...w.it, caption: read?.text ?? typed.caption } };
    } else {
      const s = typed.slides[n - 1], given = Object.fromEntries(Object.entries(g.slide ?? {}).filter(([, v]) => v !== undefined)) as Partial<Slide>;
      let is: Slide = { ...s, ...given };
      if (only) {
        // The slide stays as it is but for this one text, whatever else is handed in with it.
        const { words = {}, ...others } = given, plain = (v: unknown) => JSON.stringify(v ?? null, (_, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x)).normalize("NFC"), now = Object.hasOwn(words, only.at) ? within(words[only.at]) : { text: s.words[only.at] };
        const more = [...Object.keys(words).filter((k) => k !== only.at && (!Object.hasOwn(s.words, k) || flat(s.words[k]) !== flat(words[k]))), ...Object.entries(others).filter(([k, v]) => plain(v) !== plain(s[k as keyof Slide])).map(([k]) => k)];
        if (!now) outside();
        if (more.length) errors.push(`only words of ${only.at} may change, so ${more.join(", ")} ${more.length > 1 ? "stay" : "stays"} as ${more.length > 1 ? "they are" : "it is"}`);
        is = { ...s, words: { ...s.words, [only.at]: now?.text ?? s.words[only.at] } };
      }
      next = { ...w, it: { ...w.it, slides: w.it.slides.map((x, i) => (i === n - 1 ? is : x)) } };
    }
  }
  const own = w.kind === "carousel" ? (w.it.own ?? []) : [], pages = w.kind === "story" ? w.it.sources.map((s) => ({ url: s.url, backs: s.backs ?? [], claim: s.claim })) : w.it.facts.map((f) => ({ url: f.url, backs: f.backs, claim: "" }));
  const asked = w.kind === "story" ? (w.it.questions ?? []).flatMap((q) => ("answer" in q ? [q.answer] : [])) : [];
  // What stands in the file in another way of storing letters is the same words.
  const has = (all: string[], words: string) => all.some((x) => x === words || flat(x) === words);
  for (const m of by) {
    const from = pages.filter((p) => has(p.backs, m.was)), isAnswer = has(asked, m.was), isOwn = has(own, m.was);
    if (!from.length && !isAnswer && !isOwn) errors.push(`moves: "${m.was}" is not what a source backs${w.kind === "story" ? " or a question is answered by" : " or our own words"}`);
    else if (stillSaid(next, m.was) && how !== "source" && !(isOwn && !m.now)) errors.push(`moves: "${m.was}" is still said, so it stays as it is`);
    if (isAnswer && !m.now) errors.push(`moves: "${m.was}" answers a viewer's question, so give the words that answer it now`);
    // A source that stood behind 240 does not stand behind 300 because the line changed. It does once the same page is
    // handed in again for the new words, with the number in what it says: settleSources asks whether it was opened.
    for (const p of m.now ? from : []) {
      const again = g.sources.filter((s) => samePage(s.url) === samePage(p.url) && s.backs.includes(m.now)).map((s) => s.claim);
      const known = numbersGiven([m.was, p.claim, ...again], w), other = numbersOf(m.now, w).filter((x) => !isGiven(x.value, known)).map((x) => x.value);
      if (other.length) errors.push(`moves: "${m.now}" has a number (${other.join(", ")}) that its source was not read for: open ${p.url} and give it under sources, with the number in its claim and these words in its backs. If another page says it, give that one and leave now empty here`);
    }
  }
  by.push(...sameWords(w, next, n, by, [...pages.flatMap((p) => p.backs), ...asked], own, correct));
  const goes = (x: string) => (by.some((m) => m.was === x) ? moved(x, by) : moved(flat(x), by) === flat(x) ? x : moved(flat(x), by));
  const backs = (b: string[]) => b.map(goes).filter(Boolean);
  // A page that was read again for the same words takes the place of its earlier reading, and is not listed twice.
  const readAgain = (url: string, b: string[]) => b.filter((x) => !g.sources.some((s) => samePage(s.url) === samePage(url) && s.backs.includes(x)));
  if (next.kind === "story") {
    const it = next.it, left = it.sources.flatMap((s) => {
      const now = s.backs && readAgain(s.url, backs(s.backs));
      return s.backs?.length && !now!.length && !s.shows?.length ? [] : [{ ...s, ...(now ? { backs: now } : {}) }];
    });
    const sound = moveCues(it.sound, g.cues ?? []);
    const done: Story = { ...it, sources: [...left, ...g.sources.map(asSource)], ...differing(withThese(it.differ, g.differ)), ...(it.questions ? { questions: it.questions.map((q) => ("answer" in q ? { ...q, answer: goes(q.answer) || q.answer } : q)) } : {}), ...(sound ? { sound } : {}) };
    errors.push(...strayCues(w.it as Story, g.cues ?? []), ...newProblems(cueProblems((correct ? base : w).it as Story), cueProblems(done)));
    next = { kind: "story", it: done };
    const hadPage = !checkScript(w.it as Story).unsourced.includes(n), hasPage = !checkScript(done).unsourced.includes(n);
    if (!correct && hadPage && !hasPage) errors.push(`line ${n} stood on a source and now stands on none: keep what the source says, or say with cannot_do why it can't be done`);
  } else {
    const facts = next.it.facts.map((f) => ({ ...f, backs: readAgain(f.url, backs(f.backs)) })).filter((f, i) => f.backs.length || !(w.it as Carousel).facts[i].backs.length);
    const ours = [...new Set([...backs(own), ...(g.own ?? []).map((o) => o.text)])];
    next = { ...next, it: { ...next.it, facts: [...facts, ...g.sources.map(asFact)], ...differing(withThese(next.it.differ, g.differ)), ...(next.it.own || ours.length ? { own: ours } : {}) } };
  }
  // A correction is held against what it began from, so what has no source there is no fault of it. Saving asks for that.
  const { shown, heard } = correct ? { shown: [], heard: [] } : sourceless(next, n, post, [], g.sources), many = shown.length > 1, loose = unclaimed(next, n, g.sources).filter((x) => !shown.includes(x));
  if (shown.length) errors.push(`${shown.map((x) => `"${x}"`).join(", ")} ${many ? "are new here and no page behind these words gives them" : "is new here and no page behind these words gives it"}: open a page that says ${many ? "them" : "it"} and give it under sources, with ${many ? "the numbers in its claim and those words" : "the number in its claim and those words"} in its backs, or leave ${many ? "them" : "it"} out`);
  if (loose.length) errors.push(`${loose.map((x) => `"${x}"`).join(", ")} ${loose.length > 1 ? "stand" : "stands"} in the backs of a source whose claim does not give ${loose.length > 1 ? "them" : "it"}: put the number in the claim if the page says it, or back only the words that the page does say`);
  if (heard.length) errors.push(`the voice says ${heard.map((x) => `"${x}"`).join(", ")}, and no page behind this line gives that: leave it out`);
  // A source for what the person typed may leave their words as they are, and so may one for words that had none.
  const found = how === "own" && !!(g.sources.length || g.moves?.length) && (!!draft || lacksLess(base, next, n));
  if (printOf(next, n) === printOf(base, n) && how !== "source" && !found) errors.push(`nothing is changed in it${correct ? `. If nothing is wrong in it, say with cannot_do exactly: ${NO_MISTAKES}` : ""}`);
  if (how === "shorter") {
    const [was, is] = only ? [base, next].map((x) => Array.from(within(fieldsOf(x, n)[only.at])?.mid.trim() ?? "").length) : [sizeOf(base, n), sizeOf(next, n)];
    if (!(is < was)) errors.push(`it has to be shorter: it was ${was} ${only ? "letters" : "words"} and is now ${is}`);
  }
  const spelling = correct ? onlySpelling(base, next, n) : undefined;
  errors.push(...(spelling?.errors ?? []));
  if (how === "source") {
    const need = text ? [text] : (texts ?? lacking(base, n));
    if (!need.some((x) => foundFor(base, next, n, x, g))) errors.push(`${need.length ? need.map((x) => `"${x}"`).join(", ") : "this"} still ${need.length > 1 ? "have" : "has"} no source: give a page that says it, with those words in its backs`);
  }
  if (how === "narrow" && (only || draft)) errors.push(...stillWide(base, next, n, text ? text.toLowerCase().split(", ") : [], only, only && (draft ? within(fieldsOf(base, n)[only.at])?.mid : only.was), only && within(fieldsOf(next, n)[only.at])?.mid));
  const wide = how === "narrow" && text && !only && !draft ? text.toLowerCase().split(", ") : [];
  const still = wide.length ? judge(next, "2000-01-01").sweeping.filter((s) => s.n === n).flatMap((s) => s.says).filter((s) => wide.includes(s.toLowerCase())) : [];
  if (still.length) errors.push(`it still says "${still.join('", "')}": say no more than the source does, or say with cannot_do that the page says just that, and in which words`);
  return { next, errors, ...(spelling?.unsure.length ? { unsure: spelling.unsure } : {}) };
};
// Words a source or an answer holds on to that are gone only because their letters are stored in another way now. In a
// correction also those that stand there with another spelling, or with what the person typed in their place: that is how it is
// shown, and before it is saved the person is asked about each that is more than spelling. Our own numbers take only a correction.
const sameWords = (w: Words, next: Words, n: number, by: Move[], held: string[], own: string[], correct: boolean): Move[] => {
  const old = textsBy(w, n), now = textsBy(next, n), others = correct ? otherWords(w, next, n) : new Set<string>();
  return [...new Set([...held, ...own])].filter((b) => b && !by.some((m) => m.was === b || m.was === flat(b)) && stillSaid(w, b) && !stillSaid(next, b)).flatMap((was): Move[] => {
    if (stillSaid(next, flat(was))) return [{ was, now: flat(was) }];
    const i = correct ? old.findIndex((t) => t.includes(was)) : -1;
    if (i < 0) return [];
    const is = corrected(old[i], was, now[i] ?? "", others, w.it.language)?.now ?? (held.includes(was) ? (placeOf(old[i], was, now[i] ?? "") ?? now[i]) : undefined);
    return is ? [{ was, now: is }] : [];
  });
};
const sameNumbers = (a: string, b: string, w: Words) => amounts(a, w).sort().join() === amounts(b, w).sort().join();

// Every other word of the post and its notes, with those that still stand in this line: a word found there is one.
export const otherWords = (base: Words, next: Words, n: number): Set<string> => {
  const { it } = base, units = base.kind === "story" ? base.it.lines.map((_, i) => i + 1) : [0, ...base.it.slides.map((_, i) => i + 1)];
  const notes = base.kind === "story" ? [...base.it.sources.map((s) => s.claim), ...(base.it.questions ?? []).flatMap((q) => ("leftOpen" in q ? [q.ask, q.leftOpen] : [q.ask]))] : [];
  return new Set([it.title, ...(it.differ ?? []).flatMap((d) => [d.about, d.does, ...d.says.map((s) => s.what)]), ...notes, ...units.filter((x) => x !== n).flatMap((x) => shownIn(base, x)), ...shownIn(next, n)].flatMap(wordsIn));
};
// Whether each tag of the voice stands where it stood: as far from the last word before it, or the first after it, that both texts have.
const tagsStay = (old: string, now: string) => {
  const read = (s: string) => s.split(/\[[^\]]*\]/).map(wordsIn), at = (all: string[][]) => all.slice(0, -1).map((_, i) => all.slice(0, i + 1).flat().length), a = read(old), b = read(now), [p, q] = [a.flat(), b.flat()], [from, to] = [at(a), at(b)];
  const both = [[-1, -1], ...pairsOf(p, q), [p.length, q.length]];
  return from.every((x, i) => [both.filter(([k]) => k < x).at(-1)!, both.find(([k]) => k >= x)!].some(([k, m]) => to[i] - m === x - k));
};
// A correction leaves what is said as it is. unsure: words that may have been right, and that a person is asked about.
const onlySpelling = (base: Words, next: Words, n: number): { errors: string[]; unsure: string[] } => {
  const errors: string[] = [], u = unitOf(base, n), v = unitOf(next, n), was = textsBy(base, n), is = textsBy(next, n), l = base.it.language, others = otherWords(base, next, n);
  const facts = (s: typeof u) => (s && typeof s === "object" && "words" in s ? JSON.stringify([Object.keys(s.words).sort(), s.pins?.map((p) => p.at), s.stops?.map((p) => [p.at, p.from, p.to, p.way?.by, p.way?.minutes])]) : "");
  if (facts(u) !== facts(v) || was.length !== is.length) errors.push("a correction leaves the names of the texts, the places and the times as they are");
  const all = was.flatMap((t, i) => changesIn(t, is[i] ?? "", others, l)), a = spellIn(was.join("\n"), all), b = is.join("\n");
  if (!sameNumbers(a, b, base)) errors.push(`a correction leaves the numbers as they are: they were ${amounts(a, base).join(", ") || "none"} and are now ${amounts(b, base).join(", ") || "none"}`);
  // The voice may say the line as it is now, or have the same mistake put right. How it speaks stays.
  const old = lineIn(base, n), now = lineIn(next, n), bare = (s: string) => s.replace(/\[[^\]]*\]/g, " "), plain = (s: string) => wordsIn(bare(s)).join(" "), tags = (s = "") => (s.match(/\[[^\]]*\]/g) ?? []).join(" ");
  if (old && now?.say && plain(now.say) !== plain(now.caption) && now.say !== voiceAfter(base, old, now.caption)) all.push(...changesIn(bare(old.say ?? old.caption), bare(now.say), others, l));
  if (tags(old?.say) !== tags(now?.say) || (old?.say && now?.say && !tagsStay(old.say, now.say))) errors.push(`a correction leaves how the voice speaks as it is, which is ${tags(old?.say) || "without a tag"}: give say with just that, in the same places`);
  const more = all.filter((c) => c.grade === 2);
  if (more.length) errors.push(`correct only the spelling, the punctuation and small mistakes of grammar, never what is said: ${more.map((c) => (c.was && c.now ? `"${c.was}" became "${c.now}"` : c.was ? `"${c.was}" is gone` : `"${c.now}" is new`)).join(", ")}. A word stays unless one or two letters of it are wrong, and a number, month, weekday or a word such as no, nobody, one, before or after stays unless it is itself misspelt. If only such a word is wrong, say so with cannot_do and name it, so that the person can put it right`);
  return { errors, unsure: [...new Set(all.filter((c) => c.grade === 1).map((c) => `“${c.was}” is now “${c.now}”`))] };
};
const times = (all: string[]) => all.reduce((m, x) => m.set(x.toLowerCase(), (m.get(x.toLowerCase()) ?? 0) + 1), new Map<string, number>());
const wideIn = (w: Words, n: number) => times(Object.values(fieldsOf(w, n)).flatMap((t) => sweepsAt(t, w.it.language).map((s) => s.word)));
const wideSaid = (w: Words, n: number) => {
  const l = w.kind === "story" ? w.it.lines[n - 1] : undefined;
  return times(l?.say === undefined ? [] : sweepsAt(l.say.replace(/\[[^\]]*\]/g, " "), w.it.language).map((s) => s.word));
};
// Sweeping words that were not there, or not as often. The voice may say what the caption shows.
const newWide = (base: Words, next: Words, n: number): string[] => {
  const was = wideIn(base, n), is = wideIn(next, n), said = wideSaid(base, n), says = wideSaid(next, n);
  const come = [...new Set([...[...is].filter(([x, k]) => k > (was.get(x) ?? 0)), ...[...says].filter(([x, k]) => k > Math.max(said.get(x) ?? 0, is.get(x) ?? 0))].map(([x]) => x))];
  return come.length ? [`now it says "${come.join('", "')}", which says a lot too and was not there: leave it out`] : [];
};
// `asked`: the words that say too much. The same word elsewhere in the text is not what was asked about.
const stillWide = (base: Words, next: Words, n: number, asked: string[], only?: Part, was?: string, is?: string): string[] => {
  const at = (w: Words, mid = "") => sweptIn(w, n, only && { ...only, to: only.from + mid.length, was: mid }).map((x) => x.toLowerCase());
  const here = at(base, was), about = here.filter((x) => asked.includes(x)), gone = about.length ? about : only ? here : asked, shown = wideIn(next, n), says = wideSaid(next, n), had = wideIn(base, n);
  const still = is === "" ? [] : at(next, is).filter((x) => gone.includes(x)), voice = gone.filter((x) => (had.get(x) ?? 0) > 0 && (says.get(x) ?? 0) > (shown.get(x) ?? 0));
  return [
    ...(still.length ? [`it still says "${still.join('", "')}": say no more than the source does, or say with cannot_do that the page says just that, and in which words`] : []),
    ...(!still.length && voice.length ? [`the voice still says "${voice.join('", "')}": give a say that does not`] : []),
    ...newWide(base, next, n),
  ];
};
const sizeOf = (w: Words, n: number) => {
  const u = unitOf(w, n);
  return wordCount(typeof u === "string" ? u : u && "caption" in u ? u.caption : u ? mustShow(u as Slide).join(" ") : "");
};
// Whether less of a line needs a source than before: what stands alone in it, and the problems of the whole text.
// Both are looked at on the last day a page was read, so that a page read just now is no problem of its own.
const lacksLess = (base: Words, next: Words, n: number) => {
  const last = lastRead(base, next);
  const [was, is] = [base, next].map((w) => ((j) => j.alone.filter((a) => a.n === n).length + j.problems.length)(judge(w, last)));
  return is < was;
};
const lastRead = (...all: Words[]) => all.flatMap((w) => (w.kind === "story" ? w.it.sources : w.it.facts).map((s) => s.checked ?? "")).sort().at(-1) || "2000-01-01";
// What of a line has no source, as it stands there: the words that stand alone, and the numbers that nothing behind it gives.
export const lacking = (w: Words, n: number): string[] => {
  const j = judge(w, lastRead(w)), named = j.problems.filter((p) => aboutWhich(p) === n).flatMap((p) => /^(?:slide \d+|the caption): "([\s\S]*)" has no source for /.exec(p)?.[1] ?? []), { shown, heard } = sourceless(w, n);
  return [...new Set([...j.alone.filter((a) => a.n === n && (a.sort === "nofact" || a.sort === "own")).map((a) => a.text), ...named, ...shown, ...heard])];
};
// Whether some words that had no source have one now: a page that was handed in stands behind them, or behind those that took their place.
const foundFor = (base: Words, next: Words, n: number, words: string, g: StoredOne): boolean => {
  const news = [...g.sources.flatMap((s) => s.backs), ...(g.moves ?? []).map((m) => m.now)].filter((b) => b && saidHere(next, n, b));
  if (!news.length) return false;
  const now = shownIn(next, n), value = numbersOf(words, base), number = value.length === 1 && value[0].said === words ? value[0].value : undefined;
  const left = looseIn(next, n, words, []);
  if (number === undefined ? now.some((t) => t.includes(words)) : now.some((t) => numbersOf(t, next).some((x) => x.value === number)))
    return !lacking(next, n).includes(words) && !judge(next, lastRead(next)).alone.some((a) => a.text === words) && (number !== undefined || !left.length || left.join() !== looseIn(base, n, words, []).join()); // a part is enough: the rest stays open
  const old = fieldsOf(base, n), is = fieldsOf(next, n), places = Object.keys(old).flatMap((k) => placeOf(old[k], words, is[k] ?? "") ?? []);
  if (!places.length) return !Object.values(old).some((t) => t.includes(words)); // taken out, nothing of it found a source
  return news.some((b) => places.some((p) => p.includes(b) || b.includes(p)));
};

// ---- the day a page was read ----
const LASTS = 180, USUAL = 14; // days a page needs no second reading: for a fact that stays true, and for others
export type Read = { url: string; day: string };
type Given = z.infer<typeof GIVEN_SOURCE>;
const OR = "open it and read it, take another page that says it, or drop the claim";
// `opened`: the day this job really read a page, which can be before today if it was paused. `untouched`: the day of a source that is as it was, behind words that are as they were.
export const settleSources = (given: Given[], { today, read, news, opened, untouched }: { today: string; read: Read[]; news: boolean; opened: (url: string) => string | undefined; untouched?: (s: Given) => { checked: string } | undefined }): { sources: StoredSource[]; errors: string[] } => {
  const errors: string[] = [], now = day(today)!;
  const sources = given.map((g) => {
    const { read: when, lasting, ...rest } = g, same = untouched?.(g), s = { ...rest, ...(lasting && !news ? { lasting } : {}) }; // nothing in the news lasts
    if (when === "before" && same) return { ...s, checked: same.checked };
    if (!(LINK.test(s.url) && URL.canParse(s.url))) errors.push(`"${s.url}" is not a link to a page${same ? ': it is as it was, so say read: "before"' : ""}`);
    else if (when === "now") {
      const read = opened(s.url), stale = read !== undefined && day(read)! < now && (news || [s.claim, ...s.backs].some(goesStale));
      if (stale) errors.push(`${s.url} was read on ${read}, and prices, visa rules and news are read again each time: ${OR.replace("open it", "open it again")}`);
      if (read) return { ...s, checked: read };
      errors.push(`${s.url} was not opened in this job, and a search result is not a page read: ${same ? 'it is as it was, so say read: "before", or ' : ""}${OR}`);
    } else {
      const last = read.filter((r) => samePage(r.url) === samePage(s.url) && (day(r.day) ?? Infinity) <= now).map((r) => r.day).sort().at(-1);
      const quick = news || [s.claim, ...s.backs].some(goesStale);
      if (!last) errors.push(`${s.url} was not read before: ${OR}`);
      else if (now - day(last)! > (quick ? 0 : lasting ? LASTS : USUAL)) errors.push(`${s.url} was read on ${last}${quick ? ", and prices, visa rules and news are read again each time" : ""}: ${OR.replace("open it", "open it again")}`);
      return { ...s, checked: last ?? today };
    }
    return { ...s, checked: today };
  });
  return { sources, errors };
};
// In a new version of all the words, the sources nobody touched: the same page and claim, behind lines or texts that all were there.
export const untouchedIn = (w: Words, g: Pick<StoredAll, "lines" | "slides" | "caption">) => (s: Given): { checked: string } | undefined => {
  const saying = (story: { caption: string }[] | undefined, texts: string[], b: string) => (story ? linesSaying(story, b).map((n) => story[n - 1].caption) : texts.filter((t) => spans(t, b).length));
  const textsIn = (slides: Slide[], caption: string) => [...slides.flatMap(textsOf), caption];
  const was = w.kind === "story" ? { lines: w.it.lines, texts: [] } : { lines: undefined, texts: textsIn(w.it.slides, w.it.caption) };
  const is = w.kind === "story" ? { lines: g.lines ?? [], texts: [] } : { lines: undefined, texts: textsIn((g.slides ?? []) as Slide[], g.caption ?? "") };
  const stands = s.backs.length > 0 && s.backs.every((b) => {
    const old = saying(was.lines, was.texts, b), now = saying(is.lines, is.texts, b);
    return now.length > 0 && now.every((t) => old.includes(t));
  });
  if (!stands) return undefined;
  if (w.kind === "story") {
    const old = w.it.sources.find((o) => o.url === s.url && o.claim === s.claim && !!o.lasting === !!s.lasting && s.backs.every((b) => o.backs?.includes(b)));
    return old && { checked: old.checked ?? "" }; // one without a day stays without: nobody read it now
  }
  const fact = w.it.facts.find((o) => o.url === s.url && !!o.lasting === !!s.lasting && s.backs.every((b) => o.backs.includes(b)) && day(o.checked) !== undefined);
  return fact && { checked: fact.checked };
};

export const searchesIn = (g: StoredAll): Searches => Object.fromEntries((g.searches ?? []).map((s) => [s.n, s.words]));

// ---- what else a change touches, for a person to see ----
const differs = (d: Differ[] | undefined) => (d ?? []).map((x) => `The sources disagree on ${x.about}: ${x.says.map((s) => `${s.who} says ${s.what}`).join("; ")}. What the text does: ${x.does}`);
const said = (w: Words): string[] => (w.kind === "story"
  ? [`The title is “${w.it.title}”`, ...w.it.sources.flatMap((s) => (s.backs ?? []).map((b) => `Source for “${b}”: ${s.url}${s.checked ? `, checked on ${sayDay(s.checked)}` : ""}`)), ...differs(w.it.differ), ...(w.it.questions ?? []).map((q) => ("answer" in q ? `The question “${q.ask}” is answered with “${q.answer}”` : `The question “${q.ask}” is not answered: ${q.leftOpen}`)), ...cuesOf(w.it.sound).map((c) => `The sound ${c.what} starts at “${c.on}”${c.until ? ` and ends at “${c.until}”` : ""}`)]
  : [`The title is “${w.it.title}”`, ...w.it.facts.flatMap((f) => f.backs.map((b) => `Source for “${b}”: ${f.url}, ${f.checked ? `checked on ${sayDay(f.checked)}` : "no check date"}`)), ...differs(w.it.differ), ...(w.it.own ?? []).map((o) => `“${o}” is our own number or time`)]);
export const alongside = (before: Words, after: Words) => {
  const a = said(before), b = said(after);
  return { gone: a.filter((x) => !b.includes(x)), come: b.filter((x) => !a.includes(x)) };
};
// What of the things behind line n a change touched. "same": nothing to say, or only the spelling of its words. "moved": the same
// pages with the same notes stand behind it, and their words are others, those of its answers too. "changed": a page is gone or new,
// a note or an answer is, or something else of the post is another: its title, its sounds, where the sources disagree.
export type Moved = "same" | "moved" | "changed";
export const onlyMoved = (before: Words, after: Words, n: number): Moved => {
  const rest = ({ kind, it }: Words) => JSON.stringify([it.title, it.differ, [...new Set((kind === "story" ? it.sources : it.facts).filter((s) => s.backs?.length).map((s) => s.url))].sort(), kind === "story" ? [(it.questions ?? []).map((q) => ("answer" in q ? q.ask : q)), cuesOf(it.sound).map((c) => c.what)] : (it.own ?? [])]);
  const pages = (w: Words) => JSON.stringify([...new Set(leansOn(w, n).filter((l) => l.sort === "source").map((l) => JSON.stringify([l.url, l.about])))].sort());
  if (rest(before) !== rest(after) || pages(before) !== pages(after)) return "changed";
  const others = otherWords(before, after, n), whole = textsBy(before, n).join("\n"), spelled = (a: string, b: string) => worstOf(changesIn(a, b, others, before.it.language, whole)) === 0;
  const backs = (w: Words) => leansOn(w, n).filter((l) => l.sort === "source"), [was, is] = [backs(before), backs(after)];
  const alike = (x: Leans, y: Leans) => x.url === y.url && spelled(x.was, y.was), stands = was.every((x) => is.some((y) => alike(x, y))) && is.every((y) => was.some((x) => alike(x, y)));
  const answers = (w: Words) => (w.kind === "story" ? (w.it.questions ?? []).flatMap((q) => ("answer" in q ? [q] : [])) : []), stay = answers(before).every((q) => answers(after).some((x) => x.ask === q.ask && spelled(q.answer, x.answer)));
  return !stands ? "moved" : stay ? "same" : "changed";
};
