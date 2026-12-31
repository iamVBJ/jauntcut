// The words of a post as the Words step handles them: what the assistant may hand in, how that is put into the
// post's own words, and what is then still wrong. Nothing here writes a file; see words-keep.ts.
import { z } from "zod";
import type { Carousel, Fact, Slide } from "../../src/carousel/schema";
import { day, goesStale, mustShow, spans } from "../../src/carousel/words";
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
import { sweepingIn } from "./sweeping";

export type Words = { kind: "story"; it: Story } | { kind: "carousel"; it: Carousel; photos?: boolean }; // photos: real ones, so what they show is written in the Look step, once they are there
export const isEmpty = (w: Words) => (w.kind === "story" ? w.it.lines.length <= 1 : w.it.slides.length <= 1 && !w.it.caption.trim()); // a new post brings its opening line
export const countOf = (w: Words) => (w.kind === "story" ? w.it.lines : w.it.slides).length;
// A line, a slide, or with 0 a carousel's caption. The print says whether it is still the one that was asked about.
export const unitOf = (w: Words, n: number): Story["lines"][number] | Slide | string | undefined => (w.kind === "story" ? w.it.lines[n - 1] : n === 0 ? w.it.caption : w.it.slides[n - 1]);
export const printOf = (w: Words, n: number) => versionOf(JSON.stringify(unitOf(w, n) ?? null));
export const nameOf = (w: Words, n: number) => (w.kind === "story" ? `Line ${n}` : n === 0 ? "The caption" : `Slide ${n}`);

// ---- what is handed in ----
const LINK = /^https?:\/\/[^\s/]+\.[^\s/]+/;
const TURNED = /[\u202a-\u202e\u2066-\u2069\ufeff]/g; // unseen signs that turn words round, so that they read as something else
const flat = (s: string) => s.normalize("NFC").replace(TURNED, "").replace(/[\s\p{Cc}]+/gu, " ").trim(); // on one line, letters stored the way the check reads them
const kept = (s: string) => s.normalize("NFC").replace(TURNED, "").replace(/\r\n?/g, "\n").replace(/[^\n\P{Cc}]/gu, " ").trim();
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
export const GIVEN_ALL = z.strictObject({ ...all, differ: DIFFER, sources: z.array(GIVEN_SOURCE).max(80) });
export const GIVEN_ONE = z.strictObject({ ...one, differ: DIFFER.optional(), sources: z.array(GIVEN_SOURCE).max(20).optional() });
const STORED_ALL = z.strictObject({ ...all, differ: DIFFER.optional(), sources: z.array(STORED_SOURCE).max(80) });
const STORED_ONE = z.strictObject({ ...one, differ: DIFFER.optional(), sources: z.array(STORED_SOURCE).max(20) });
export type StoredSource = z.infer<typeof STORED_SOURCE>;
export type StoredAll = z.infer<typeof STORED_ALL>;
export type StoredOne = z.infer<typeof STORED_ONE>;

export const HOWS = ["shorter", "simpler", "own", "source", "narrow"] as const; // narrow: say no more than the source does
export type How = (typeof HOWS)[number];
// What a job's result can be. `written`: the first words of a post went in at once, as this version of the file.
export const RESULT = z.union([
  z.strictObject({ cannot: line(1000) }),
  z.strictObject({ part: z.literal("one"), n: z.number().int().min(0), print: z.string(), how: z.enum(HOWS), text: z.string().optional(), given: STORED_ONE }),
  z.strictObject({ part: z.literal("all"), version: z.string(), written: z.string().optional(), given: STORED_ALL }),
]);
export type Result = z.infer<typeof RESULT>;
// Said back to the assistant, so that it can put it right.
export const zodSays = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "it"}: ${i.message}`);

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
export const judge = (w: Words, today: string): Judged => {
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
const NTH = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
const counted = (s: string) => s.replace(new RegExp(`\\b(?:${NTH.join("|")}|thirtieth)\\b`, "gi"), (m) => UNITS[NTH.indexOf(m.toLowerCase())] ?? "thirty");
const partsOf = (s: string) => [...s.matchAll(/\p{Nd}+(?:[.:]\p{Nd}+)+/gu)].flatMap(([m]) => [...m.split(/[.:]/).map((p) => String(Number(p))), ...(m.includes(":") ? [String(Number(m.replace(/:/g, "")))] : []), ...(/(?:[.]5|:30)$/.test(m) ? ["half"] : [])]);
// A number the voice says and the words on the screen don't: the check reads only the screen's.
export const onlySaid = (l: { caption: string; say?: string }, w: Words): string[] => {
  const seen = new Set([...amounts(counted(l.caption), w), ...partsOf(l.caption)]);
  return l.say ? numbersIn(counted(l.say.replace(/\[[^\]]*\]/g, " ")), w.it.language).filter((n) => n.amount && !seen.has(n.value)).map((n) => n.said) : [];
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
export type Put = { next: Words; errors: string[] };
const asFact = ({ backs, url, checked, lasting }: StoredSource): Fact => ({ backs, url, checked, ...(lasting ? { lasting: true as const } : {}) });
const asSource = ({ claim, url, backs, checked, lasting }: StoredSource): Source => ({ claim, url, backs, ...(checked ? { checked } : {}), ...(lasting ? { lasting: true as const } : {}) });
const differing = (all: Differ[] | undefined) => (all ? { differ: all } : {});
// Who changed one line read a page or two for it. That can add a point the sources disagree on, or say one anew,
// and never that there is none in the whole post: with nothing given, what was known of it stays, also that it was
// never looked at.
const withThese = (was: Differ[] | undefined, now: Differ[] = []): Differ[] | undefined =>
  now.length ? [...(was ?? []).map((d) => now.find((x) => x.about === d.about) ?? d), ...now.filter((x) => !was?.some((d) => d.about === x.about))] : was;

export const putAll = (w: Words, g: StoredAll): Put => {
  const errors: string[] = [];
  if (w.kind === "carousel") {
    if (!g.slides) errors.push("slides: a carousel needs them");
    if (!g.caption) errors.push("caption: a carousel needs one");
    if (g.lines || g.questions || g.cues) errors.push("this is a carousel: it has slides, no lines, questions or cues");
    const slides = (g.slides ?? []) as Slide[], own = (g.own ?? []).map((o) => o.text);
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
const stillSaid = (w: Words, words: string) =>
  w.kind === "story" ? w.it.lines.map((l) => l.caption).join(" ").includes(words) : [...w.it.slides.flatMap(textsOf), w.it.caption].some((t) => spans(t, words).length);
export const putOne = (w: Words, { n, how, text, given: g }: { n: number; how: How; text?: string; given: StoredOne }): Put => {
  const errors: string[] = [], by = g.moves ?? [], unit = unitOf(w, n);
  if (unit === undefined) return { next: w, errors: [`there is no ${nameOf(w, n).toLowerCase()} any more`] };
  // First only the words, to see which sources and answers they leave behind.
  let next: Words;
  if (w.kind === "story") {
    const was = w.it.lines[n - 1], caption = flat(g.caption ?? was.caption), say = g.caption === undefined ? (g.say ?? was.say) : g.say;
    if (g.slide || g.own) errors.push("this is a line of a narrated video: give caption and say, no slide or own");
    next = { kind: "story", it: { ...w.it, lines: w.it.lines.map((l, i) => (i === n - 1 ? { caption, ...(say && say !== caption ? { say } : {}), ...(l.stay ? { stay: true as const } : {}), ...(l.photo ? { photo: true as const } : {}) } : l)) } };
  } else {
    if (g.say || g.cues) errors.push("a carousel has no voice: give no say or cues");
    if (n === 0 ? g.slide : g.caption) errors.push(n === 0 ? "this is the caption: give caption, no slide" : "this is a slide: give slide, no caption");
    next = { ...w, it: n === 0 ? { ...w.it, caption: g.caption ?? w.it.caption } : { ...w.it, slides: w.it.slides.map((s, i) => (i === n - 1 ? { ...s, ...(Object.fromEntries(Object.entries(g.slide ?? {}).filter(([, v]) => v !== undefined)) as Partial<Slide>) } : s)) } };
  }
  const own = w.kind === "carousel" ? (w.it.own ?? []) : [], pages = w.kind === "story" ? w.it.sources.map((s) => ({ url: s.url, backs: s.backs ?? [], claim: s.claim })) : w.it.facts.map((f) => ({ url: f.url, backs: f.backs, claim: "" }));
  const asked = w.kind === "story" ? (w.it.questions ?? []).flatMap((q) => ("answer" in q ? [q.answer] : [])) : [];
  for (const m of by) {
    const from = pages.filter((p) => p.backs.includes(m.was)), isAnswer = asked.includes(m.was), isOwn = own.includes(m.was);
    if (!from.length && !isAnswer && !isOwn) errors.push(`moves: "${m.was}" is not what a source backs${w.kind === "story" ? " or a question is answered by" : " or our own words"}`);
    else if (stillSaid(next, m.was) && how !== "source" && !(isOwn && !m.now)) errors.push(`moves: "${m.was}" is still said, so it stays as it is`);
    if (isAnswer && !m.now) errors.push(`moves: "${m.was}" answers a viewer's question, so give the words that answer it now`);
    // A source that stood behind 240 does not stand behind 300 because the line changed. It does once the same page is
    // handed in again for the new words, with the number in what it says: settleSources asks whether it was opened.
    for (const p of m.now ? from : []) {
      const again = g.sources.filter((s) => samePage(s.url) === samePage(p.url) && s.backs.includes(m.now)).map((s) => s.claim);
      const known = new Set([m.was, p.claim, ...again].flatMap((t) => amounts(t, w))), other = amounts(m.now, w).filter((v) => !known.has(v));
      if (other.length) errors.push(`moves: "${m.now}" has a number (${other.join(", ")}) that its source was not read for: open ${p.url} and give it under sources, with the number in its claim and these words in its backs. If another page says it, give that one and leave now empty here`);
    }
  }
  const backs = (b: string[]) => b.map((x) => moved(x, by)).filter(Boolean);
  // A page that was read again for the same words takes the place of its earlier reading, and is not listed twice.
  const readAgain = (url: string, b: string[]) => b.filter((x) => !g.sources.some((s) => samePage(s.url) === samePage(url) && s.backs.includes(x)));
  if (next.kind === "story") {
    const it = next.it, left = it.sources.flatMap((s) => {
      const now = s.backs && readAgain(s.url, backs(s.backs));
      return s.backs?.length && !now!.length && !s.shows?.length ? [] : [{ ...s, ...(now ? { backs: now } : {}) }];
    });
    const sound = moveCues(it.sound, g.cues ?? []);
    const done: Story = { ...it, sources: [...left, ...g.sources.map(asSource)], ...differing(withThese(it.differ, g.differ)), ...(it.questions ? { questions: it.questions.map((q) => ("answer" in q ? { ...q, answer: moved(q.answer, by) || q.answer } : q)) } : {}), ...(sound ? { sound } : {}) };
    errors.push(...strayCues(w.it as Story, g.cues ?? []), ...newProblems(cueProblems(w.it as Story), cueProblems(done)));
    next = { kind: "story", it: done };
    const hadPage = !checkScript(w.it as Story).unsourced.includes(n), hasPage = !checkScript(done).unsourced.includes(n);
    if (hadPage && !hasPage) errors.push(`line ${n} stood on a source and now stands on none: keep what the source says, or say with cannot_do why it can't be done`);
  } else {
    const facts = next.it.facts.map((f) => ({ ...f, backs: readAgain(f.url, backs(f.backs)) })).filter((f, i) => f.backs.length || !(w.it as Carousel).facts[i].backs.length);
    next = { ...next, it: { ...next.it, facts: [...facts, ...g.sources.map(asFact)], ...differing(withThese(next.it.differ, g.differ)), own: [...new Set([...backs(own), ...(g.own ?? []).map((o) => o.text)])] } };
  }
  if (printOf(next, n) === printOf(w, n) && how !== "source") errors.push("nothing is changed in it");
  if (how === "shorter" && !(sizeOf(next, n) < sizeOf(w, n))) errors.push(`it has to be shorter: it was ${sizeOf(w, n)} words and is now ${sizeOf(next, n)}`);
  if (how === "source" && text && stillAlone(next, text)) errors.push(`"${text}" still has no source: give a page that says it, with those words in its backs`);
  const wide = how === "narrow" && text ? text.toLowerCase().split(", ") : [];
  const still = wide.length ? judge(next, "2000-01-01").sweeping.filter((s) => s.n === n).flatMap((s) => s.says).filter((s) => wide.includes(s.toLowerCase())) : [];
  if (still.length) errors.push(`it still says "${still.join('", "')}": say no more than the source does, or say with cannot_do that the page says just that, and in which words`);
  return { next, errors };
};
const sizeOf = (w: Words, n: number) => {
  const u = unitOf(w, n);
  return wordCount(typeof u === "string" ? u : u && "caption" in u ? u.caption : u ? mustShow(u as Slide).join(" ") : "");
};
const stillAlone = (w: Words, text: string) => judge(w, "2000-01-01").alone.some((a) => a.text === text); // what stands alone does not depend on the day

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
