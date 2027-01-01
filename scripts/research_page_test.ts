// The Research page: what the server writes for each line, and what the browser makes of a text that is typed and not saved.
// What its buttons do on the post is in words_step_test.ts and words_change_test.ts. How it looks in a real browser is not tested here.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { VOICE_RATE, writeVoiceSound } from "./audio";
import { RESEARCH, RESEARCH_TEXT } from "./look/client-research";
import { CSS_BASE } from "./look/css-base";
import { CSS_RESEARCH } from "./look/css-research";
import { saveCarousel, saveStory } from "./wizard/files";
import { setUp } from "./wizard/testing";
import { wordsStep } from "./wizard/words";
import { entriesOf, entryHtml, extrasOf, fieldsOf, fixHtml, type Off, pointsOf, problemHere, textHtml, voiceOf } from "./wizard/words-list";
import { HEARD, type Swept, type Told } from "./wizard/words-keep";
import { onlyMoved, printOf, type Words } from "./wizard/words-shape";
import { lineToRecord, MODEL } from "./voice-print";
import { lineFile, putWhole } from "./wizard/takes";
import { type LineVoice, lineVoices } from "./wizard/line-voices";
import { LINE_VOICE } from "./wizard/types";
import { ENDED } from "./first-voices";
import { placeOf, sayAgain, TONES } from "./wizard/words-voice";
import { inShort, pairsIn } from "./wizard/words-view";

const S = "tide", A = "https://www.example.org/wave";
const story = (lines: Story["lines"], more: Partial<Story> = {}): Story => ({ slug: S, title: "The tide", voice: { id: "v", name: "Sarah" }, map: [0, 0, 100, 100], lines, questions: [], sources: [], ...more });
const carousel = (more: Partial<Carousel> = {}): Carousel => ({
  slug: S, title: "A visa again", type: "tips", facts: [], caption: "Going with someone?\n\nSend them this.\n\n#malaysia",
  slides: [{ kind: "cover", alt: "A closed door", words: { title: "A visa again" } }, { kind: "tip", alt: "A calendar", words: { title: "Ask in time", apply: "Apply 14 days before.", more: "Print it." }, pins: [{ name: "Kuala Lumpur", at: [101.7, 3.1] }], passport: "For Indian passports" }], ...more,
});
const told = (text: string, more: Partial<Told> = {}): Told => ({ text, n: 1, sort: "nofact", why: "", agreed: false, ...more }) as Told;
const swept = (text: string, says: string[], more: Partial<Swept> = {}): Swept => ({ text, says, n: 1, key: `“${says.join(", ")}” in: ${text}`, why: `${A}: x`, from: [{ url: A, claim: "x" }], agreed: false, ...more }) as Swept;
const ofStory = (...all: string[]): Words => ({ kind: "story", it: story(all.map((caption) => ({ caption }))) });
const FREE: Off = {};
const plainOf = (x: string) => x.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const page = async (it: Story | Carousel, { jobs = [], query = "", ...o }: { jobs?: { input: Record<string, unknown>; state: "going" | "waiting" | "done" | "stopped" | "failed"; result?: unknown; why?: string }[]; query?: string } & NonNullable<Parameters<typeof setUp>[0]> = {}) => {
  const kit = setUp(o);
  mkdirSync(join(kit.root, "topics", S), { recursive: true });
  if ("slides" in it) saveCarousel(kit.root, S, it); else saveStory(kit.root, S, it);
  const ids = jobs.map(({ input, ...more }) => { const id = kit.memory.addJob({ kind: "change-line", what: "One line", slug: S, input }, kit.ctx.now); kit.memory.changeJob(id, more); return id; });
  return { html: (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams(query) })).body, kit, ids };
};
const lineOf = (html: string, n: number | string) => { const p = html.split(new RegExp(`<li class="rs-li[^"]*" data-rs-line="${n}"`)); assert.equal(p.length, 2, `one entry ${n}`); return p[1].split(/<li class="rs-li|<aside class="rs-side"/)[0]; };
const isOf = (html: string, n: number) => JSON.parse(plainOf(/ data-rs-is="([^"]*)"/.exec(lineOf(html, n))![1]));

// ---- what is asked ----
test("words are marked where they stand in the text, and only those a source has to say", () => {
  const w = ofStory("Every note is new, and every note shows a fort."), t = "every note shows a fort";
  const [p] = pointsOf(w, 1, [], [swept(t, ["every"])]);
  assert.deepEqual(p.marks, [{ at: "caption", from: 23, to: 28 }]); // the second one, as the first stands outside what is asked about
  assert.equal(p.ask, "“every” is a strong word. Check that the source says so.");
});
test("a sweeping word only the voice says has no mark, and that is said", () => {
  const [p] = pointsOf(ofStory("The researchers went back."), 1, [], [swept("The researchers went back.", ["all"])]);
  assert.deepEqual([p.marks, p.notes], [[], ["The voice says “all” here."]]);
});
test("one text without a source and the sentence that begins with it are one question, and a yes answers both", () => {
  const w = ofStory("Nine photos. We chose nine photos for you."), long = "We chose nine photos for you.", [p, ...more] = pointsOf(w, 1, [told("nine photos", { sort: "own" }), told(long)], []);
  assert.deepEqual([more.length, p.items.length, p.yes.map((y) => y.text).sort()], [0, 1, ["nine photos", long].sort()]);
  assert.deepEqual(p.notes, ["Jauntcut chose “nine photos” and gave no reason."]);
});
test("a line with a source to check and words without one asks one after the other", () => {
  const w = ofStory("Nobody felt it. Then came the sea."), all = pointsOf(w, 1, [told("Then came the sea.")], [swept("Nobody felt it.", ["Nobody"])]);
  assert.deepEqual(all.map((p) => [p.sort, p.ask]), [["wide", "“Nobody” is a strong word. Check that the source says so."], ["none", "“Then came the sea” has no source. A fact needs one. Your own words don’t."]]);
});
test("nothing is agreed to that does not stand beside the button", async () => {
  const lines = ["Nobody had felt it, and it was 40 metres high.", "The sea came in.", "It is always cold there."].map((caption) => ({ caption })), { html } = await page(story(lines, { sources: [{ claim: "No one felt it", url: A, backs: ["Nobody had felt it"] }] }));
  let seen = 0;
  for (const n of [1, 2, 3]) for (const v of lineOf(html, n).split('<div data-rs-view="').slice(1)) for (const [, given] of v.matchAll(/data-rs-do="yes" data-rs-with="([^"]*)"/g)) for (const { text } of JSON.parse(plainOf(given)) as { text: string }[]) {
    const says = plainOf(v.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]*>/g, ""));
    assert.ok(says.includes(text.replace(/^“.*?” in: /, "")), `${text} | ${says}`);
    seen++;
  }
  assert.ok(seen >= 2, `${seen}`);
});

// ---- a slide and the caption ----
test("a slide’s texts can be changed one by one, and what is no text of it is read and not in a box", async () => {
  const w: Words = { kind: "carousel", it: carousel() };
  assert.deepEqual(fieldsOf(w, 2).map((f) => [f.at, f.name]), [["title", "Title"], ["apply", "Text 1"], ["more", "Text 2"]]);
  assert.deepEqual(extrasOf(w, 2), ["Passport: For Indian passports", "Kuala Lumpur"]);
  const { html } = await page(carousel()), two = lineOf(html, 2);
  assert.deepEqual(isOf(html, 2).fields.map((f: { text: string }) => f.text), ["Ask in time", "Apply 14 days before.", "Print it."]);
  for (const x of ["Passport: For Indian passports", "Kuala Lumpur", "Picture: A calendar"]) assert.ok(two.includes(x), x);
  assert.equal(isOf(html, 2).voice, undefined);
});
test("the caption keeps its empty lines, and a press on any of its paragraphs opens all of it", async () => {
  const { html } = await page(carousel()), text = carousel().caption;
  assert.equal(isOf(html, 0).fields[0].text, text);
  assert.equal(isOf(html, 0).unit, "caption");
  const at = [...new Set([...lineOf(html, 0).matchAll(/data-rs-press="caption"[^>]*>([^]*?)<svg/g)].map((m) => plainOf(m[1].replace(/<[^>]*>/g, ""))))];
  for (const p of ["Going with someone?", "Send them this.", "#malaysia"]) assert.ok(at.some((x) => x.includes(p) && !x.includes("\n")), `${p} | ${at.join(" | ")}`);
  assert.ok(html.indexOf('data-rs-line="2"') < html.indexOf('data-rs-line="0"'), "after the slides");
});

// ---- one line at work ----
const LONG = ["The sea came in at night.", "It went out by the morning.", "Then it rained for a week."].map((caption) => ({ caption }));
const W: Words = { kind: "story", it: story(LONG) };
const made = (n: number, caption: string, more = {}) => ({ part: "one", n, print: printOf(W, n), how: "own", given: { caption, sources: [], ...more } });
test("a line that is being written says so and can be stopped, and the others are asked about and changed meanwhile", async () => {
  for (const state of ["waiting", "going"] as const) {
    const { html, ids: [id] } = await page(story(LONG), { jobs: [{ input: { n: 1, how: "shorter", draft: { caption: "The sea <i>came</i>." } }, state }] }), one = lineOf(html, 1);
    assert.match(one, state === "waiting" ? /rs-new">Waiting…</ : /rs-new">Writing…</);
    assert.match(one, new RegExp(`data-job="${id}" data-from="list"[^]*data-rs-do="stop" data-rs-with="${id}"`));
    assert.match(one, /The sea &lt;i&gt;came&lt;\/i&gt;\./, "what was typed is what is worked on");
    assert.doesNotMatch(lineOf(html, 2), / disabled/);
    assert.equal(isOf(html, 1).is, "writing");
  }
});
test("a line whose job stopped or can’t be done says why, keeps what was typed, and is closed", async () => {
  const draft = { caption: "Typed by hand." };
  const stopped = await page(story(LONG), { jobs: [{ input: { n: 1, how: "shorter", draft }, state: "failed", why: "The connection was lost\nmore" }] });
  assert.match(lineOf(stopped.html, 1), /rs-new">Failed<[^]*data-rs-head>Typed by hand\.<[^]*The connection was lost<[^]*data-rs-do="close"[^>]*><span>OK</);
  const byHand = await page(story(LONG), { jobs: [{ input: { n: 1, how: "shorter" }, state: "stopped" }] });
  assert.match(lineOf(byHand.html, 1), /rs-new">Stopped</);
  assert.deepEqual(isOf(stopped.html, 1).draft, draft);
  const cannot = await page(story(LONG), { jobs: [{ input: { n: 1, how: "own", wish: "Add <b>dates</b>", draft }, state: "done", result: { cannot: "No page says it" } }] });
  assert.match(lineOf(cannot.html, 1), /rs-new">Not possible<[^]*Typed by hand\.<[^]*You asked: Add &lt;b&gt;dates&lt;\/b&gt;[^]*data-rs-head>This change is not possible: No page says it[^]*data-rs-do="close"[^>]*><span>OK</);
  assert.deepEqual(isOf(cannot.html, 1).draft, draft);
  const right = await page(story(LONG), { jobs: [{ input: { n: 1, how: "correct" }, state: "done", result: { cannot: "No mistakes found." } }] });
  assert.match(lineOf(right.html, 1), /rs-new">No mistakes<[^]*data-rs-view="job"[^]*The sea came in at night\.[^]*data-rs-head>No mistakes found\.<\/div>/, "with the text it is about");
  assert.doesNotMatch(right.html, /not possible/);
});
test("a new text comes with what it was before, and the newest of two jobs counts and settles the other", async () => {
  const fresh = "At night the sea came in.", older = "The sea came.";
  const { html, ids: [first, last] } = await page(story(LONG), { jobs: [{ input: { n: 1, how: "own" }, state: "done", result: made(1, older) }, { input: { n: 1, how: "own", draft: { caption: "The sea came in at noon." } }, state: "done", result: made(1, fresh) }] });
  const is = isOf(html, 1);
  assert.deepEqual([is.job, is.older, is.offer.text, is.offer.before, is.fields[0].text], [last, [first], { caption: fresh }, { caption: "The sea came in at noon." }, LONG[0].caption]);
  assert.match(lineOf(html, 1), /<div data-rs-more hidden>/);
  assert.doesNotMatch(html, new RegExp(older.replace(".", "\\.")));
});
test("a new text comes without a word on what would be checked after it", async () => {
  const caption = "The sea came in and nobody knew why.", { html } = await page(story(LONG), { jobs: [{ input: { n: 1, how: "own" }, state: "done", result: made(1, caption, { noSource: [{ text: caption, why: "A guess" }] }) }] });
  const more = lineOf(html, 1).split("<div data-rs-more hidden>")[1].split("data-rs-beside")[0];
  assert.doesNotMatch(more, /After saving/);
  assert.doesNotMatch(more, /<h2|rs-ask|has no source|Is it really/, "nothing is asked where it can’t be answered");
  // Once it is in the post it is asked, with what it is asked for.
  const { html: after } = await page(story([{ caption }, ...LONG.slice(1)]));
  assert.match(lineOf(after, 1), /This line has no source\.[^]*Is it really “nobody”\?[^]*data-rs-do="yes"/);
});
test("why a new text does not fit is said to a person, without what the assistant is told to do about it", async () => {
  const it = story(LONG, { sources: [{ claim: "It came in at night", url: A, backs: [LONG[0].caption], checked: "2026-12-30" }] }), w: Words = { kind: "story", it };
  const { html } = await page(it, { jobs: [{ input: { n: 1, how: "own" }, state: "done", result: { ...made(1, "Something else."), print: printOf(w, 1) } }] }), one = lineOf(html, 1);
  assert.match(one, /rs-new">Not possible<[^]*This version no longer fits\./);
  assert.match(one, /Line 1 stood on a source and now stands on none\./);
  assert.doesNotMatch(one, /cannot_do|\.\./);
});
test("a source found for words that stayed is a question about that source, with what the page says", async () => {
  const claim = "The gauge rose at 23:10 & fell by dawn", found = { claim, url: A, backs: [LONG[0].caption], checked: "2026-12-30" };
  const { html, ids: [id] } = await page(story(LONG), { jobs: [{ input: { n: 1, how: "source", text: LONG[0].caption }, state: "done", result: { ...made(1, LONG[0].caption, { sources: [found] }), how: "source" } }] }), one = lineOf(html, 1), asks = one.split('data-rs-check="found"')[1]?.split("data-rs-from")[0] ?? "";
  assert.match(one, /rs-new">Source found</);
  assert.match(asks, /<p class="rs-ask" tabindex="-1" data-rs-head>A source was found\. Check that it says the same\.<\/p>/);
  assert.match(asks, /<a href="https:\/\/www\.example\.org\/wave"[^>]*>(?:<svg[^]*?<\/svg>)<span>example\.org<\/span><\/a><p>The gauge rose at 23:10 &amp; fell by dawn<\/p>/);
  assert.doesNotMatch(html, /Read on |Not known when/, "on which day it was read is said nowhere on the page");
  assert.match(asks, new RegExp(`data-rs-do="take" data-rs-with="${id}"[^]*Use it[^]*data-rs-do="refuse"[^]*Don’t use it<`));
  assert.equal(isOf(html, 1).offer.found, true);
  assert.match(one, /data-rs-check="found" data-rs-own hidden>/);
  assert.match(RESEARCH, /from\.hidden = !!on && \("rsOwn" in on\.dataset/, "the panel does not say that there is none below a card with its own source");
  // With other words it is a new text, and the same card stands under it.
  const now = "The sea came in after dark.", other = await page(story(LONG), { jobs: [{ input: { n: 1, how: "own" }, state: "done", result: made(1, now, { sources: [{ ...found, backs: [now] }] }) }] }), line = lineOf(other.html, 1);
  assert.match(line, /rs-new">New text<[^]*<h3>New source<\/h3><div class="source"><a href="https:\/\/www\.example\.org\/wave"[^]*The gauge rose/);
  assert.doesNotMatch(line, /data-rs-(?:view|check)="found"|checked on|<h3>Added<\/h3>[^]*example\.org/);
});
// ---- what else a new text changes ----
const B = "https://www.example.com/trees", BACKED = "The sea came in at night and wrecked 13 houses.";
const backed = story([{ caption: BACKED }, ...LONG], { sources: [{ claim: "13 houses were wrecked", url: A, backs: [BACKED], checked: "2026-12-30" }], questions: [{ ask: "What did it do?", answer: "wrecked 13 houses" }] });
const change = async (given: Record<string, unknown>, how = "simpler", more = {}) => {
  const it = await page(backed, { jobs: [{ input: { n: 1, print: printOf({ kind: "story", it: backed }, 1), how, ...more }, state: "done", result: { part: "one", n: 1, print: printOf({ kind: "story", it: backed }, 1), how, ...more, given: { sources: [], ...given } } }] });
  return { ...it, line: lineOf(it.html, 1), more: lineOf(it.html, 1).split("<div data-rs-more hidden>")[1] ?? "" };
};
const saidIn = (html: string) => plainOf(html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ");
test("the same page behind other words is said in one line, folded, with the page to open and no text in full", async () => {
  const now = "At night the sea wrecked 13 houses.", { more, line } = await change({ caption: now, moves: [{ was: BACKED, now }] });
  assert.match(line, /rs-new">New text</);
  assert.match(more, /<details class="more"><summary>Same source as before\. Check that it says the new text too\.<\/summary><div class="source"><a href="https:\/\/www\.example\.org\/wave"[^]*?13 houses were wrecked<[^]*?For the whole line</);
  assert.doesNotMatch(saidIn(more), /https?:|At night the sea|came in at night/);
});
test("a page or an answer that goes with a new text is open to see, as a card with its link", async () => {
  const now = "At night the sea wrecked 13 houses.", claim = "The trees tell of 13 houses", { more } = await change({ caption: now, moves: [{ was: BACKED, now: "" }], sources: [{ claim, url: B, backs: [now], checked: "2026-12-30" }] });
  assert.match(more, /<h3>New source<\/h3><div class="source"><a href="https:\/\/www\.example\.com\/trees"[^]*<details class="more" open><summary>What else changes<\/summary><h3>This source goes away<\/h3><div class="source"><a href="https:\/\/www\.example\.org\/wave"[^]*?13 houses were wrecked</);
  assert.doesNotMatch(saidIn(more), /https?:/);
});
test("the question about a found source also says which one goes away, and that before its buttons", async () => {
  const now = "At night the sea wrecked 13 houses.", claim = "The trees tell of 13 houses", { line, html } = await change({ caption: now, moves: [{ was: BACKED, now: "" }], sources: [{ claim, url: B, backs: [now], checked: "2026-12-30" }] }, "source", { draft: { caption: now } });
  const asks = line.split('data-rs-check="found"')[1]?.split("data-rs-from")[0] ?? "";
  assert.equal(isOf(html, 1).offer?.found, true, line.slice(-900));
  assert.match(asks, /A source was found\.[^]*The trees tell of 13 houses[^]*<h3>This source goes away<\/h3>[^]*13 houses were wrecked[^]*data-rs-do="take"/);
});
test("a source Jauntcut worked out says so, and the answer about it is that it is right", async () => {
  const it = (await page(story([{ caption: "It lies 7,000 kilometres away." }, ...LONG], { sources: [{ claim: "7,200 km in a straight line", url: "computed from the two places’ coordinates", backs: ["7,000 kilometres away"] }] }))), one = lineOf(it.html, 1);
  assert.match(one, /“7,000 kilometres away” was worked out, so no web page says it\. Check that it is right\.<[^]*Mark as checked</);
  assert.doesNotMatch(one, /has no source/);
  await wordsStep.actions.agree(it.kit.ctx, { slug: S, lines: JSON.parse(plainOf(/data-rs-do="yes" data-rs-with="([^"]*)"/.exec(one)![1])) });
  const after = lineOf((await wordsStep.page(it.kit.ctx, { slug: S, query: new URLSearchParams() })).body, 1);
  assert.match(after, /data-rs-beside[^]*<span title="computed from the two places’ coordinates\.?">(?:<svg[^]*?<\/svg>)<span>Worked out by Jauntcut: 7,200 km in a straight line<\/span><\/span>/i, "what it was worked out from is no page, so it is no link");
  assert.match(after, /class="rs-no ok"/, "that it was answered the number says");
  assert.doesNotMatch(after, /no source|You said/i);
});
test("a new text for a line that is gone is not lost: it stands above the list", async () => {
  const { html } = await page(story(LONG), { jobs: [{ input: { n: 9, how: "own" }, state: "done", result: { ...made(1, "Something new."), n: 9 } }] });
  assert.match(html.split("rs-track")[0], /<section class="offer"[^>]*data-rs-top="offer-\d+"[^]*One line[^]*OK/);
});

test("where a word is asked about beside the source, the one answer is right for both", () => {
  const w = ofStory("It went out again."), yes = (text: string, caption: string) => { const all = [told(text)], it = ofStory(caption), [e] = entriesOf(it, [], all, [], new Map()); return /data-rs-do="yes"[^>]*>(?:<svg.*?<\/svg>)?<span>([^<]*)/.exec(entryHtml({ w: it, off: FREE, sources: () => "", told: all, swept: [], beside: () => "" }, e))?.[1]; };
  assert.equal(w.kind, "story");
  assert.deepEqual([yes("Nobody knew why.", "Nobody knew why."), yes("It went out again.", "It went out again.")], ["Mark as checked", "Mark as checked"]);
});
test("a line that was checked looks like any other: its number, and no mark on it", async () => {
  const { html, kit } = await page(story([{ caption: "It went out again." }, ...LONG]));
  await wordsStep.actions.agree(kit.ctx, { slug: S, lines: JSON.parse(plainOf(/data-rs-do="yes" data-rs-with="([^"]*)"/.exec(lineOf(html, 1))![1])) });
  assert.match(lineOf((await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body, 1), /<span class="rs-no ok">1<\/span>/);
  assert.doesNotMatch(CSS_RESEARCH, /\.ok\b|rs-tick/, "nor is it drawn in another colour, in the list or on the track");
});
test("two pages of one site behind one line are told apart by their addresses, and one alone is the site", async () => {
  const of = async (...urls: string[]) => { const { html } = await page(carousel({ facts: urls.map((url) => ({ url, backs: ["Apply 14 days before"], checked: "2026-12-30" })) })); return [...lineOf(html, 2).split("data-rs-from")[1].matchAll(/<\/svg><span>([^<]*)</g)].map((m) => m[1]); };
  assert.deepEqual(await of("https://www.holidify.com/pages/trams-of-kolkata-773.html", "https://www.holidify.com/places/howrah/smaranika-tram-museum--sightseeing-1255226.html"), ["Trams of kolkata", "Smaranika tram museum sightseeing"]);
  assert.deepEqual(await of("https://www.holidify.com/pages/trams-of-kolkata-773.html"), ["holidify.com"]);
  assert.deepEqual(await of("https://www.holidify.com/a/12", "https://www.holidify.com/b/13"), ["holidify.com", "holidify.com"], "an address that says nothing is not shown");
});

// ---- the open row, and the closed ones ----
const PAIR = [{ caption: "Nobody felt the Huu-ay-aht wave.", say: "[somber] Nobody felt the Hoo-ay-aht wave." }, { caption: "It came at night.", stay: true as const }, { caption: "It went out again." }];
const pairs = () => page(story(PAIR, { sources: [{ claim: "No one felt it", url: A, backs: ["Nobody felt the Huu-ay-aht wave", "It came at night"] }], questions: [{ ask: "Who felt it?", answer: "Nobody felt" }, { ask: "When is the next one?", leftOpen: "nobody can say" }] }));
test("a closed row is one button that opens the line, also on its yellow words, and says nothing of how the voice reads it", async () => {
  const { html } = await pairs(), one = lineOf(html, 1), row = /<button type="button" class="rs-row"[^]*?<\/button>/.exec(one)![0];
  assert.match(row, /data-rs-do="go"/);
  assert.match(row, /<mark>Nobody<\/mark>/);
  assert.doesNotMatch(row, /data-rs-press|role="button"/);
  const picks = /<select id="rs-tone">[^]*?<\/select>/; // the list of tones, the same for every line: none in it is picked for this one
  assert.doesNotMatch(picks.exec(html)![0], /selected/);
  assert.doesNotMatch(html.replace(picks, "").replace(/ data-rs-[a-z]+="[^"]*"/g, ""), /The voice says “|How the voice says it|Hoo-ay-aht|somber/, "nowhere on the page as text");
  assert.match(lineOf(html, 1).split('class="rs-in"')[1], /data-rs-press="caption" title="Change this text"><mark data-rs-m="caption 0 6">Nobody<\/mark> felt/, "in the open line they are marked in the one text that opens");
});
test("the number of a line says how it stands: to check, to fix, or checked", async () => {
  const { html, kit } = await pairs(), no = (h: string, n: number) => /<span class="(rs-no[^"]*)"/.exec(lineOf(h, n))![1];
  assert.deepEqual([no(html, 1), no(html, 2), no(html, 3)], ["rs-no chk", "rs-no", "rs-no chk"]);
  const yes = JSON.parse(plainOf(/data-rs-do="yes" data-rs-with="([^"]*)"/.exec(lineOf(html, 3))![1]));
  await wordsStep.actions.agree(kit.ctx, { slug: S, lines: yes });
  const after = (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body;
  assert.equal(no(after, 3), "rs-no ok");
  assert.equal(no((await page(story([{ caption: "It cost 5000 rupees." }, ...LONG]))).html, 1), "rs-no err");
});
test("after a No the old reason is said as it is, and a text a person wrote gets no note that calls it no fact", () => {
  const w = ofStory("It went out again."), notes = (why: string) => pointsOf(w, 1, [told("It went out again.", { why })], [])[0].notes;
  assert.deepEqual(notes("The old source does not say this"), ["The old source does not say this."]);
  assert.deepEqual(notes("You wrote this yourself"), []);
  assert.deepEqual(notes("It sums up what was said"), ["Not a fact: It sums up what was said."]);
});
test("every row of a video starts with a button that plays it, before its number and beside the button that opens it", async () => {
  const { html } = await pairs();
  for (const n of [1, 2, 3]) assert.match(lineOf(html, n), new RegExp(`^[^>]*><button type="button" class="rs-play" data-rs-do="hear" data-rs-with="${n}" aria-label="Play line ${n}">(?:(?!</button>)[^])*</button><button type="button" class="rs-row"[^]*?<span class="rs-no`), `line ${n}`);
  assert.equal(html.split('data-rs-do="hear"').length, 4, "one on each row, and none in an open line");
  assert.doesNotMatch((await page(carousel())).html, /data-rs-do="hear"|data-rs-end/, "slides have no voice");
});
test("no button of an open line plays it, opens its text or shows what the voice says", async () => {
  const offer = { input: { n: 2, how: "shorter" }, state: "done" as const, result: made(2, "It went out by morning.") };
  for (const { html } of [await pairs(), await page(story(LONG), { jobs: [offer] }), await page(story([{ caption: "It cost 5000 rupees." }, ...LONG])), await page(carousel())])
    assert.doesNotMatch(html.replace(/ (?:data-rs-is|data-rs-voices)="[^"]*"/g, ""), /Hear it|<span>Change it<|>What the voice says<\/span>|data-rs-hear|data-rs-then|data-rs-do="voice"|You said/);
});
test("a line with nothing to check has only its text, which the browser opens in the box at once", async () => {
  const { html } = await pairs(), calm = lineOf(html, 2).split('data-rs-view="calm"')[1].split("</div>")[0];
  assert.match(calm, /^ hidden><p class="rs-q"[^>]*><span role="button"[^>]*data-rs-press="caption"/);
  assert.doesNotMatch(calm, /<button/);
  const code = RESEARCH.replace(RESEARCH_TEXT, "");
  assert.match(code, /if \(d\.fields && !eds\[open\] && \(at === "calm" \? !one\("\[data-rs-after\]", li\) : \/\^p\\d\/\.test\(at\) && d\.fields\.length\)\) eds\[open\] = begun\(d, /);
});
test("the source of an open line is its sign and what the page says, and both of them are the link", async () => {
  const { html } = await pairs(), beside = lineOf(html, 2).split("data-rs-beside")[1];
  assert.match(beside, /<ul class="rs-about"><li[^>]*><a href="https:\/\/www\.example\.org\/wave" target="_blank" rel="noreferrer" title="example\.org"><svg[^]*?<\/svg><span>No one felt it<\/span><span class="hid">, example\.org<\/span><\/a><\/li><\/ul>/);
  for (const n of [1, 2, 3]) assert.doesNotMatch(lineOf(html, n).split("data-rs-beside")[1], /Who felt it|Also for|Same picture as|Not known when|Read on/, `line ${n}`);
  assert.doesNotMatch(lineOf(html, 1).split("data-rs-from")[1], /<button/, "nothing else stands there");
});
test("what to check stands in the open line only where there is no panel, its source above its answers", async () => {
  const { html } = await pairs(), [text, asks] = lineOf(html, 1).split("data-rs-beside");
  assert.doesNotMatch(text.split('data-rs-view="p0"')[1], /rs-ask|data-rs-do="yes"|No one felt it/, "the line itself has only its text, with the words marked");
  assert.match(asks, /data-rs-check="p0" data-rs-own hidden><p class="rs-ask"[^]*<ul class="rs-about">[^]*No one felt it[^]*data-rs-do="yes"/);
  assert.match(CSS_RESEARCH, /@media\(min-width:901px\)\{\.rs-ground:not\(\.rs-shut\) \.rs-src\{display:none\}\}/, "hidden while the panel is there");
  assert.equal(CSS_RESEARCH.match(/\.rs-src\{[^}]*display:none/g)?.length, 1, "and nowhere else");
  assert.match(CSS_RESEARCH, /@media\(max-width:900px\)\{[^@]*\.rs-side\{display:none\}/, "and that is up to this width");
});
test("a line that needs no source says so, and none is looked for from there", async () => {
  const it = await pairs(), before = lineOf(it.html, 3).split("data-rs-from")[1];
  assert.match(before, /No source yet/);
  await wordsStep.actions.agree(it.kit.ctx, { slug: S, lines: JSON.parse(plainOf(/data-rs-do="yes" data-rs-with="([^"]*)"/.exec(lineOf(it.html, 3))![1])) });
  const after = lineOf((await wordsStep.page(it.kit.ctx, { slug: S, query: new URLSearchParams() })).body, 3).split("data-rs-beside")[1];
  assert.match(after, /No source needed/);
  assert.doesNotMatch(it.html + after + RESEARCH, /Find a source|data-rs-do="(?:find|picked)"/, "no line of a text that is right offers it");
});
test("a source in the panel notes the words it stands for only to show them in the open text", async () => {
  const { html } = await page(carousel({ facts: [{ url: A, backs: ["Apply 14 days before"], checked: "2026-12-30" }] })), beside = lineOf(html, 2).split("data-rs-beside")[1];
  assert.match(beside, /data-rs-backs="\[&quot;Apply 14 days before&quot;\]"[^]*example\.org/);
  assert.doesNotMatch(beside.replace(/<[^>]*>/g, ""), /Apply 14 days/);
});
test("a source without a description is named by its page or its site, and in the list each of several pages of one site by which it is", async () => {
  const wiki = (page: string, backs: string) => ({ url: `https://en.wikipedia.org/wiki/${page}`, backs: [backs], checked: "2026-12-30" }), names = (html: string) => [...html.matchAll(/class="rs-which-page"[^>]*>([^<]*)</g)].map((m) => m[1]);
  const { html } = await page(carousel({ facts: [wiki("Umngot_River", "Ask in time"), wiki("Caf%C3%A9", "Apply 14 days before."), wiki("Visa", "Print it."), wiki("Visa", "A visa again"), { url: A, backs: ["Print it."], checked: "2026-12-30" }] }));
  assert.deepEqual(names(html.split('data-rs-part="sources"')[1].split("</section>")[0]), ["Umngot River", "Café", "“Print it.”", "“A visa again”"], "the same page twice: by its words");
  const said = (n: number) => [...lineOf(html, n).split("data-rs-beside")[1].matchAll(/<\/svg><span>([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual([said(2), said(1)], [["Umngot River", "Café", "Visa", "example.org"], ["Visa"]], "each line has its own");
  assert.match(CSS_RESEARCH, /\.rs-which-page\{[^}]*text-overflow:ellipsis/);
});
test("an open line with nothing beside it says so in the panel, and without an open line the panel names nothing", async () => {
  const { html } = await page(story(LONG));
  assert.match(lineOf(html, 2).split("data-rs-beside")[1], /<p class="soft">No source yet *<\/p>/);
  assert.match(html, /<h2 data-rs-side-name hidden><\/h2>/);
  assert.doesNotMatch(html + RESEARCH, /About the text/);
});
test("words only the voice says are asked about as such, are changed there, and no page is looked for", () => {
  const w: Words = { kind: "story", it: story([{ caption: "The king was old.", say: "The king was old. Then the king was murdered." }]) }, text = "the king was murdered", [p, ...more] = pointsOf(w, 1, [told(text, { why: HEARD, heard: true })], []);
  assert.equal(more.length, 0);
  assert.deepEqual([p.ask, p.notes, p.marks], [`“${text}” has no source. A fact needs one. Your own words don’t.`, [`The voice says: Then <b class="rs-lit">${text}</b>.`], []]);
  assert.deepEqual(p.items.map((i) => i.heard), [true]);
  const all = [told(text, { why: HEARD, heard: true })], [e] = entriesOf(w, [], all, [], new Map()), html = entryHtml({ w, off: FREE, sources: () => "", told: all, swept: [], beside: () => "" }, e);
  assert.match(html, /data-rs-view="p0" data-rs-voiced/, "the line opens with what the voice says beside its text");
  assert.match(RESEARCH, /"rsVoiced" in \(asks_\?\.dataset \?\? \{\}\) \? \{ heard: true \}/);
  assert.doesNotMatch(html, /data-rs-do="change"/, "so no button has to lead there");
  // Where two lines say the same in their voice, the longer text only tells them apart: the short words are shown, and the longer text is sent.
  const long = "The king was old. Then the king was murdered.", two = [told(long, { why: HEARD, heard: true, shows: text })], [g] = entriesOf(w, [], two, [], new Map()), open = entryHtml({ w, off: FREE, sources: () => "", told: two, swept: [], beside: () => "" }, g), agreed = [{ ...two[0], agreed: true }], [h] = entriesOf(w, [], agreed, [], new Map()), after = entryHtml({ w, off: FREE, sources: () => "", told: agreed, swept: [], beside: () => "" }, h);
  assert.match(open, new RegExp(`“${text}” has no source\\. A fact needs one\\.`));
  assert.deepEqual(JSON.parse(plainOf(/data-rs-do="yes" data-rs-with="([^"]*)"/.exec(open)![1])), [{ text: long, why: HEARD }]);
  assert.match(after, /data-rs-view="calm"/);
  assert.doesNotMatch(after, /You said/);
});
test("what only the voice says is asked with the sentence it stands in, and only that one", () => {
  const heard = (text: string) => told(text, { why: HEARD, heard: true }), lit = (x: string) => `<b class="rs-lit">${x}</b>`;
  const asked = (caption: string, say: string, texts: Told[], more: Partial<Story> = {}) => { const [p, ...rest] = pointsOf({ kind: "story", it: story([{ caption, say }], more) }, 1, texts, []); assert.equal(rest.length, 0); return [p.ask, p.notes]; };
  assert.deepEqual(asked("The trees were checked, against older ones. It fitted.", "[softly] The trees were checked, [pause] by dead kings. It fitted.", [heard("by dead kings")]), ["“by dead kings” has no source. A fact needs one. Your own words don’t.", [`The voice says: The trees were checked, ${lit("by dead kings")}.`]], "without its tones and without the next sentence");
  // Several of them: in one sentence it is said once, and what is left out between two sentences shows.
  const own = "The king was old and rich. He slept. His brother <i>fled</i> & hid.", all = ["rich", "old", "fled"].map(heard);
  assert.deepEqual(asked("The king was. He slept. His brother.", own, all.slice(0, 2)), ["The marked words have no source. A fact needs one. Your own words don’t.", [`The voice says: The king was ${lit("old")} and ${lit("rich")}.`]]);
  assert.deepEqual(asked("The king was. He slept. His brother.", own, all), ["The marked words have no source. A fact needs one. Your own words don’t.", [`The voice says: The king was ${lit("old")} and ${lit("rich")}. … His brother &lt;i&gt;${lit("fled")}&lt;/i&gt; &amp; hid.`]]);
  // Beside words on the screen those are marked there, and these here.
  assert.deepEqual(asked("The sea came. It rained.", "The sea came. It rained. The king was murdered.", [told("It rained."), heard("The king was murdered")]), ["The marked words have no source. A fact needs one. Your own words don’t.", [`The voice says: ${lit("The king was murdered")}.`]]);
  // Said twice, the one that the screen has too is not what is asked about.
  assert.deepEqual(asked("The king was old.", "The king was old. Then the queen was old.", [heard("was old")])[1], [`The voice says: Then the queen ${lit("was old")}.`]);
  for (const [language, caption, say, text, says] of [
    ["hi", "लहर रात में आई।", "[softly] लहर रात में आई। फिर राजा मारा गया। सब सो गए।", "राजा मारा गया", ["फिर ", "।"]],
    ["mr", "लाट रात्री आली.", "लाट रात्री आली. मग राजाचा खून झाला.", "राजाचा खून झाला", ["मग ", "."]],
  ] as const) {
    const of = (x: string) => `<span lang="${language}">${x}</span>`;
    assert.deepEqual(asked(caption, say, [heard(text)], { language })[1], [`The voice says: ${of(says[0])}${lit(of(text))}${of(says[1])}`], language);
  }
});
// ---- the panel ----
test("the panel has every viewer question, also those without an answer, and each source with its lines; both lead to a line", async () => {
  const { html } = await pairs(), part = (name: string) => html.split(`data-rs-part="${name}"`)[1].split("</section>")[0], questions = part("questions"), sources = part("sources");
  assert.match(questions, /^ data-v="[^"]*" data-n="2"/);
  assert.match(questions, /<button[^>]*data-rs-do="show" data-rs-with="1"[^>]*><span>Who felt it\?<\/span><span class="rs-no chk">1/);
  assert.match(questions, /When is the next one\?[^]*Not answered: nobody can say/);
  assert.match(sources, /^ data-v="[^"]*" data-n="1"/);
  assert.doesNotMatch(sources, /Read on|Not known when|We don’t know when/, "that is said once, before the text is approved");
  assert.doesNotMatch(html.split('data-rs-part="done"')[1].split("</dialog>")[0], /may have changed/, "and not while something has to be put right first");
  for (const n of [1, 2]) assert.match(sources, new RegExp(`data-rs-do="show" data-rs-with="${n}" aria-label="Line ${n}`));
  for (const name of ["questions", "sources"]) assert.equal(html.split(`data-rs-part="${name}"`).length, 2, `${name}: written once, for the panel and the pop-up`);
  const slides = (await page(carousel({ facts: [{ url: A, backs: ["Apply 14 days before"], checked: "2026-12-30" }] }))).html;
  assert.doesNotMatch(slides, /data-rs-part="questions"|data-rs-part="voices"/);
  assert.match(slides.split('data-rs-part="sources"')[1], /example\.org[^]*data-rs-with="2" aria-label="Slide 2/);
});
test("both lists of the panel are folded at first, also where there are only sources, and stay as somebody left them", async () => {
  for (const { html } of [await pairs(), await page(carousel())]) {
    const heads = [...html.matchAll(/<button[^>]*data-rs-do="sec"[^>]*aria-expanded="(\w+)"/g)].map((m) => m[1]), lists = [...html.matchAll(/<div class="rs-sec-in"[^>]*?( hidden)?>/g)].map((m) => !!m[1]);
    assert.ok(heads.length && heads.every((x) => x === "false"), heads.join());
    assert.ok(lists.length === heads.length && lists.every(Boolean), lists.join());
  }
  assert.match(RESEARCH, /outNow = \(\) => \(has\(\) \? ofLine : side\.out \?\? null\)/);
});
test("the panel scrolls as one, and nothing in it is pulled out over its edge", () => {
  const rule = (name: string) => [...CSS_RESEARCH.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(",").some((x) => x.trim().endsWith(name))).map((m) => m[2]).join(";");
  assert.match(rule(".rs-side-in"), /overflow-y:auto/);
  for (const name of [".rs-line", ".rs-sec-in", ".rs-sec", ".rs-qs", ".rs-ss", ".rs-about"]) assert.doesNotMatch(rule(name), /overflow(?:-[xy])?:(?:auto|scroll)/, `${name} has no scroll of its own`);
  // A negative margin on the right is what made the bar: it reached past the edge of what scrolls.
  for (const name of [".rs-side-top", ".rs-line", ".rs-sec-in", ".rs-sec-h", ".rs-qs button"]) assert.doesNotMatch(rule(name), /margin-right:-|margin:[^;]*-\d/, name);
});
test("changing the whole text is not on the page", async () => {
  for (const { html } of [await pairs(), await page(carousel())]) assert.doesNotMatch(html, /rs-tail|id="rs-whole"|Change the whole text|Rewrite the text|&quot;how&quot;:&quot;own&quot;/);
});
// ---- hearing a line ----
const voicesOf = (html: string) => JSON.parse(plainOf(/ data-rs-voices="([^"]*)"/.exec(html)![1])) as { lines: LineVoice[]; by: string; ask?: { says: string }; off?: { says: string; to: string } };
test("the page knows of each line what it costs to hear, and a line that is being recorded has its job on the page", async () => {
  const { html, kit } = await pairs(), it = story(PAIR), is = voicesOf(html), key = join(kit.root, ".env");
  assert.deepEqual(is.lines, lineVoices(kit.ctx, S, it).lines);
  assert.equal(is.lines[0].cost, PAIR[0].say!.length);
  assert.deepEqual([is.off?.to, /key/.test(is.off?.says ?? "")], ["/settings?part=elevenlabs", true], key);
  assert.match(is.ask!.says, /Sarah/);
  assert.equal(is.by, "Sarah", "who reads it, which the question before a recording says");
  assert.doesNotMatch(html, /lines are recorded|line is recorded/, "nothing can be played, so nothing is said");
  const id = kit.memory.addJob({ kind: "run", what: "Recording line 2", input: { steps: [[LINE_VOICE, S, `as=${lineToRecord(PAIR[1], it)}`]] } }, kit.ctx.now), after = (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body;
  assert.deepEqual([voicesOf(after).lines[1].state, voicesOf(after).lines[1].job], ["recording", id]);
  assert.match(after, new RegExp(`data-job="${id}" data-from="voice"`));
  const print = (h: string, n: number) => / data-v="([^"]*)"/.exec(lineOf(h, n))![1];
  assert.equal(print(after, 2), print(html, 2), "the line itself did not change, so the browser leaves it alone");
});

// A take of a line as the voice service gives it: a tone, with a time for every letter. ffmpeg makes the sound, nobody is asked for one.
const recordedLine = (root: string, it: Story, n: number) => {
  const line = it.lines[n - 1], c = [...line.caption], x = new Float32Array(Math.round((0.5 + c.length * 0.05) * VOICE_RATE)).map((_, i) => (i > 0.2 * VOICE_RATE && i < (0.2 + c.length * 0.05) * VOICE_RATE ? 0.2 * Math.sin(i / 20) : 0)), file = join(root, `line-${n}.mp3`), print = lineToRecord(line, it);
  writeVoiceSound(x, file);
  const answer = JSON.stringify({ audio_base64: readFileSync(file).toString("base64"), alignment: { characters: c, character_start_times_seconds: c.map((_, i) => 0.2 + i * 0.05), character_end_times_seconds: c.map((_, i) => 0.25 + i * 0.05) } });
  putWhole(lineFile(root, S, print), JSON.stringify({ print, slug: S, model: MODEL, recorded: "2026-12-30T10:00:00.000Z", line: true, answer }));
};
test("a new text for a recorded line costs only that line, and that is said with it", async () => {
  const caption = "The sea came in that night.", it = story(LONG), { kit } = await page(it, { jobs: [{ input: { n: 1, how: "shorter" }, state: "done", result: made(1, caption) }, { input: { n: 2, how: "shorter" }, state: "done", result: made(2, "It went out.") }] });
  recordedLine(kit.root, it, 1);
  const html = (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body, is = voicesOf(html).lines;
  assert.deepEqual(is.map((l) => [l.state, !!l.playOnly]), [["ready", false], ["none", false], ["none", false]]);
  assert.match(lineOf(html, 1), new RegExp(`class="rs-cost">This line is recorded\\. The new text has to be recorded again, for about ${caption.length} ElevenLabs credits\\.`));
  assert.doesNotMatch(lineOf(html, 2), /class="[^"]*rs-cost/, "it was never recorded, so nothing is recorded again");
  assert.match(html, /1 of 3 lines is recorded/);
});
test("how many lines another voice would leave without a recording is said before it is chosen", async () => {
  const it = story(LONG, { voice: { id: ENDED, name: "Sarah" } }), { kit } = await page(it), says = async () => (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body.split('data-rs-part="whose"')[1].split("</div>")[0];
  assert.doesNotMatch(await says(), /need recording again/);
  recordedLine(kit.root, it, 1);
  assert.match(await says(), /<p class="soft">1 line recorded by Sarah will need recording again\.<\/p>/);
  recordedLine(kit.root, it, 3);
  assert.match(await says(), /<p class="soft">2 lines recorded by Sarah will need recording again\.<\/p>/);
  assert.doesNotMatch(await says(), /rs-warn/);
});
test("where the voice was ended, that is said as it is, and the new one is the main answer", async () => {
  const { html } = await page(story(LONG, { voice: { id: ENDED, name: "Sarah" } })), view = html.split('data-rs-part="whose"')[1];
  assert.match(view, /^[^>]*><p>ElevenLabs has ended Sarah’s voice, so it may fail\.<\/p><div/);
  assert.match(view, /<button type="button" class="b"[^>]*data-rs-do="usevoice"[^>]*><span>Use /);
  assert.match(view, /<button type="button" class="b q"[^>]*data-rs-do="keepvoice"[^>]*><span>Keep Sarah/);
  assert.doesNotMatch(html, /stopped working/);
});

// ---- the whole page ----
test("words from outside are words, also in what the browser reads", async () => {
  const evil = `"><script>alert(1)</script>' onload=x`, { html } = await page(story([{ caption: evil }, ...LONG]), { jobs: [{ input: { n: 1, how: "own", wish: evil }, state: "done", result: { cannot: evil } }] });
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html.replace(/="[^"]*"/g, ""), /<[^>]*\sonload/, "no attribute of its own: it stays inside the value it stands in");
  assert.equal(isOf(html, 1).fields[0].text, evil);
});
test("without the assistant what needs it can’t be pressed, and why is said once", async () => {
  const { html } = await page(story(LONG), { assistant: "missing" });
  assert.equal(html.split('id="rs-off"').length, 2);
  const off = [...html.matchAll(/<button[^>]*data-rs-do="(number|how)" ?(?:data-rs-with="([^"]*)")?[^>]*>/g)].map((m) => [`${m[1]} ${m[1] === "how" ? plainOf(m[2]) : ""}`, / disabled/.test(m[0])] as const);
  assert.deepEqual([...new Set(off.filter(([, x]) => !x).map(([n]) => n))], ['how "voice"'], "only what the voice says is typed by hand, so the wand’s menu opens for that");
  assert.deepEqual([...new Set(off.filter(([, x]) => x).map(([n]) => n))], ["narrow", "shorter", "simpler", "correct", "own"].map((x) => `how "${x}"`));
  const slides = (await page(carousel(), { assistant: "missing" })).html;
  assert.match(slides, /<button[^>]*data-rs-do="wand"[^>]* disabled/, "slides have no voice, so there is nothing in it to press");
  for (const b of html.matchAll(/<button[^>]*>/g)) assert.ok((b[0].match(/ disabled/g) ?? []).length < 2, b[0]);
  assert.match(html, /<button[^>]*data-rs-do="yes"(?![^>]* disabled)/, "answering needs nobody");
  assert.match(html, /<template id="rs-box">[^]*data-rs-do="save"(?![^>]* disabled)/, "nor does typing");
});
test("every button the page is written with is known to the browser, and every sign has its look", async () => {
  const both = [await page(story(LONG), { jobs: [{ input: { n: 1, how: "own" }, state: "going" }, { input: { n: 2, how: "own" }, state: "done", result: { cannot: "x" } }] }), await page(carousel()), await page(story([{ caption: "It cost 5000 rupees." }, ...LONG]))].map((x) => x.html).join("");
  const names = [...new Set([...both.matchAll(/data-rs-do="(\w+)"/g)].map((m) => m[1]))], does = RESEARCH.split("const does = {")[1].split("\n    };")[0];
  assert.ok(names.length > 15, names.join());
  for (const n of names) assert.match(does, new RegExp(`^      ${n}: `, "m"), n);
  assert.doesNotMatch(both, /\son[a-z]+="/);
  assert.ok(CSS_RESEARCH.includes(".rs-under") && !/text-decoration:\s*underline/.test(CSS_RESEARCH));
});

test("what the page sets by itself has names of its own, so no colour of the app is lost to it", () => {
  const sets = [...new Set([...RESEARCH.matchAll(/setProperty\("(--[a-z-]+)"/g)].map((m) => m[1]))];
  assert.ok(sets.includes("--room") && sets.includes("--outer"), sets.join());
  for (const name of sets) assert.ok(!new RegExp(`${name}\\s*:`).test(CSS_BASE), name);
});
// ---- what is typed, in the browser ----
type Line = { n: number; print: string; unit: string; fields: { at: string; name: string; text: string }[]; voice?: { says: string; tone?: string; inner?: string[]; pairs?: [string, string][] }; offer?: { job: number; text: Record<string, string> } };
type Typed = { n: number; print: string; f: Record<string, string>; say: string | null; tone?: string; wish: string | null; offer?: number; base?: Record<string, string>; was?: Record<string, string>; began?: string; moved?: boolean };
type Plays = { is: string; title: string; says: string; end?: { title: string; says: string; wrong: boolean } };
type Asks = { is: string; head: string; why?: string; says: string; also: string[]; yes?: string; see?: object };
const T = new Function(`${RESEARCH_TEXT}; return { rsPlay, rsRecord, rsNeeds, rsReads, rsMarks, rsDirty, rsEmpty, rsUses, rsCanSave, rsSave, rsAsk, rsMoved, rsWhere, rsTooSoon, rsTones, rsBack, rsRefused, rsShort, rsSpoken, rsAsText, rsOwn, rsFollows };`)() as {
  rsNeeds: (v: Partial<LineVoice>) => string; rsSpoken: (d: Line, m: Typed) => string; rsAsText: (d: Line, m: Typed) => string; rsOwn: (d: Line, m: Typed) => boolean; rsFollows: (d: Line, m: Typed) => ((d: Line, m: Typed) => string) | undefined;
  rsPlay: (v: Partial<LineVoice>, o?: { can?: boolean; playing?: boolean; heard?: boolean; stopping?: boolean; why?: string }) => Plays; rsRecord: (v: Partial<LineVoice>, o?: { by?: string; off?: object; left?: boolean; ask?: boolean; plan?: string; again?: boolean; why?: string }) => Asks; rsReads: (d: Line, m: Typed) => string;
  rsRefused: (d: Line, m: Typed, says: string) => string | undefined; rsShort: (d: Line, m: Typed, says: string) => string;
  rsTones: (says: string, words: string) => string; rsBack: (d: Line & { asked: string; draft: Record<string, string> }, lines: (Line & { is?: string })[], known: string[]) => { left: string[]; to?: number };
  rsWhere: (a: string[], b: string[]) => number[]; rsTooSoon: (detail: number, shown: number) => boolean;
  rsMarks: (was: string, now: string, marks: [number, number][]) => [number, number][]; rsDirty: (d: Line, m: Typed) => boolean; rsEmpty: (d: Line, m: Typed) => boolean; rsUses: (d: Line, m: Typed) => boolean; rsCanSave: (d: Line, m: Typed) => boolean;
  rsSave: (d: Line, m: Typed) => Record<string, unknown>; rsAsk: (d: Line, m: Typed, how: string, wish?: string) => Record<string, unknown>; rsMoved: (d: Line, m: Typed) => { lost: string[]; m: Typed };
};
const TEXT = "The first note and the second note.";
const LINE: Line = { n: 3, print: "p1", unit: "line", fields: [{ at: "caption", name: "The text", text: TEXT }], voice: { says: TEXT } };
const SLIDE: Line = { n: 2, print: "p2", unit: "slide", fields: [{ at: "title", name: "Title", text: "Ask in time" }, { at: "apply", name: "Text 1", text: "14 days before." }] };
const typed = (d: Line, more: Partial<Typed> = {}): Typed => ({ n: d.n, print: d.print, f: Object.fromEntries(d.fields.map((f) => [f.at, f.text])), say: null, wish: null, ...more });
test("the words that are asked about stay marked while the line is typed in, and lose the mark once they are changed", () => {
  const was = "In every village the sea came in.", every: [number, number] = [3, 8], now = (t: string, marks = [every]) => T.rsMarks(was, t, marks).map(([a, b]) => [a, t.slice(a, b)]);
  assert.deepEqual(now(was), [[3, "every"]]);
  assert.deepEqual(now("And in every village the sea came in."), [[7, "every"]], "typed before them");
  assert.deepEqual(now("In every village the sea came in at night."), [[3, "every"]], "typed after them");
  assert.deepEqual([now("In most villages the sea came in."), now("In ever village the sea came in."), now("")], [[], [], []]);
  const two: [number, number][] = [every, [30, 33]];
  assert.deepEqual(now("In one village the sea came in.", two), [[28, "in."]], "the other one stays");
  assert.deepEqual(now("every every", [[0, 5]]).length, 0, "nothing of the line is left where it stood");
});
test("an empty text and a text that is as it was can’t be saved", () => {
  const can = (more: Partial<Typed>, d = LINE) => T.rsCanSave(d, typed(d, more));
  assert.equal(can({}), false);
  assert.equal(can({ f: { caption: ` ${TEXT} ` } }), false);
  assert.equal(can({ f: { caption: "New." } }), true);
  assert.equal(can({ f: { caption: " " } }), false);
  assert.equal(can({ f: { title: "New", apply: "" } }, SLIDE), false);
  assert.deepEqual([can({ say: TEXT }), can({ say: "Other words." }), can({ say: " " })], [false, true, false]);
});
test("a new text is used as it was made, and once it is typed into it is saved as typed, with its job", () => {
  const d = { ...LINE, offer: { job: 7, text: { caption: "Newly written." } } }, m = typed(d, { offer: 7, f: { caption: "Newly written." } });
  assert.deepEqual([T.rsUses(d, m), T.rsDirty(d, m), T.rsCanSave(d, m)], [true, false, true]);
  const mine = { ...m, f: { caption: "Newly written, by me." } };
  assert.deepEqual([T.rsUses(d, mine), T.rsDirty(d, mine), T.rsSave(d, mine).job], [false, true, 7]);
  assert.equal(T.rsUses(d, { ...m, say: "Said otherwise." }), false);
});
test("what is sent: a slide by its texts, a line with its voice, and no answer to a question", () => {
  assert.deepEqual(T.rsSave(LINE, typed(LINE, { f: { caption: " New. " } })), { n: 3, print: "p1", from: "list", caption: "New.", "voice-3": "same" });
  assert.deepEqual(T.rsSave(LINE, typed(LINE, { say: " Said. " })), { n: 3, print: "p1", from: "list", caption: TEXT, "voice-3": "own", say: "Said." });
  assert.deepEqual(T.rsSave(SLIDE, typed(SLIDE)), { n: 2, print: "p2", from: "list", "w-title": "Ask in time", "w-apply": "14 days before." });
});
test("a rewrite is asked for the whole line, with what was typed, and only with that", () => {
  assert.deepEqual(T.rsAsk(LINE, typed(LINE), "shorter"), { n: 3, print: "p1", how: "shorter" });
  assert.deepEqual(T.rsAsk(LINE, typed(LINE), "narrow"), { n: 3, print: "p1", how: "narrow" });
  assert.deepEqual(T.rsAsk(LINE, typed(LINE), "own", "Warmer"), { n: 3, print: "p1", how: "own", wish: "Warmer" });
  assert.deepEqual(T.rsAsk(SLIDE, typed(SLIDE, { f: { title: "Ask in time", apply: "20 days before." } }), "correct"), { n: 2, print: "p2", how: "correct", draft: { apply: "20 days before." } });
});
test("a line that changed meanwhile keeps what was typed for it, and a text that has no place any more is given back", () => {
  const now: Line = { ...SLIDE, print: "p9", fields: [{ at: "title", name: "Title", text: "Ask early" }] }, { lost, m } = T.rsMoved(now, typed(SLIDE, { f: { title: "My title", apply: "My text" }, offer: 7 }));
  assert.deepEqual([lost, m.f, m.print, m.offer, m.moved], [["My text"], { title: "My title" }, "p9", undefined, true]);
  assert.equal(T.rsMoved({ ...LINE, print: "p9", fields: [{ ...LINE.fields[0], text: "The same." }] }, typed(LINE, { f: { caption: "The same." } })).m.moved, false);
});
test("where a text was typed into, it is said when the stored one changed, and a text nobody typed into is taken as it is now", () => {
  const was = { title: "Ask in time", apply: "14 days before." }, now = (title: string, apply: string): Line => ({ ...SLIDE, print: "p9", fields: [{ at: "title", name: "Title", text: title }, { at: "apply", name: "Apply", text: apply }] });
  const mine = typed(SLIDE, { was, f: { ...was, title: "My title" } });
  const other = T.rsMoved(now("Ask in time", "20 days before."), mine).m;
  assert.deepEqual([other.f, other.moved], [{ title: "My title", apply: "20 days before." }, false], "the other text changed: it is taken over, and the box has nothing to warn of");
  const same = T.rsMoved(now("Ask early", "14 days before."), mine).m;
  assert.deepEqual([same.f, same.moved], [{ title: "My title", apply: "14 days before." }, true]);
  // Only something beside the texts changed, such as a source.
  const beside = T.rsMoved(now("Ask in time", "14 days before."), mine).m;
  assert.deepEqual([beside.f, beside.moved], [mine.f, false]);
});
test("typed text finds its line again under another number, and goes into no other line", () => {
  const a = ["The sea came in.", "Nobody knew why.", "A wave had crossed the ocean."];
  assert.deepEqual(T.rsWhere(a, a), [0, 1, 2]);
  assert.deepEqual(T.rsWhere(a, ["A new beginning.", ...a]), [1, 2, 3], "a line came before them");
  assert.deepEqual(T.rsWhere(a, a.slice(1)), [-1, 0, 1], "the first is gone, and the second is not taken for it");
  assert.deepEqual(T.rsWhere(a, [a[0], "Nobody there knew why.", a[2]]), [0, 1, 2], "a line that was changed is still that line");
  assert.deepEqual(T.rsWhere(a, [a[0], "Trees kept the date.", a[2]]), [0, -1, 2], "one that says something else is not");
  assert.deepEqual(T.rsWhere(["लाट रात्री आली.", "कोणालाच कळले नाही."], ["नवी ओळ.", "लाट रात्री आली.", "कोणालाच काही कळले नाही."]), [1, 2]);
  assert.deepEqual(T.rsWhere(a, []), [-1, -1, -1]);
});
test("a press answers only what could be read before it, and never twice", () => {
  assert.deepEqual([T.rsTooSoon(1, 499), T.rsTooSoon(1, 500), T.rsTooSoon(2, 5000), T.rsTooSoon(0, 0)], [true, false, true, false], "0: by key");
});
test("a job that goes on from a new text is told which, and one for a source gets no wish", () => {
  const d = { ...LINE, offer: { job: 7, text: { caption: "Newly written." } } }, m = typed(d, { offer: 7, f: { caption: "Newly written, by me." } });
  assert.deepEqual(T.rsAsk(d, m, "source", "x"), { n: 3, print: "p1", how: "source", draft: { caption: "Newly written, by me." }, job: 7 });
  // What was typed into a new text is measured by that text, also when it is no longer there.
  assert.equal(T.rsDirty(LINE, typed(LINE, { offer: 7, base: { caption: "Newly written." }, f: { caption: "Newly written." } })), false);
  assert.equal(T.rsDirty(LINE, typed(LINE, { offer: 7, base: { caption: "Newly written." }, f: { caption: "Mine." } })), true);
  assert.deepEqual([T.rsDirty(LINE, typed(LINE, { wish: "Change it: ", began: "Change it: " })), T.rsDirty(LINE, typed(LINE, { wish: "Change it: a fort", began: "Change it: " }))], [false, true], "what the page wrote itself is not typed");
});

// ---- the one rule for a press that costs ----
type Press = { by: "mouse" | "finger" | "key"; at: number; x?: number; y?: number; held?: boolean };
type Before = { x: number; y: number; at: number; away: number };
// Read by itself, so that a missing rule fails here and not in every test of this file.
const meant = (press: Press, last?: Before, since?: { shown?: number }): boolean => (new Function(`${RESEARCH_TEXT}; return rsMeant;`)() as (p: Press, l?: Before, s?: object) => boolean)(press, last, since);
const AT = 100_000, pressed = (away = 0, ago = 3000): Before => ({ x: 150, y: 644, at: AT - ago, away });
test("a mouse press that costs counts only once the pointer went 8 pixels away from the last press, however long ago that was", () => {
  const mouse = (x: number, y: number, last?: Before) => meant({ by: "mouse", at: AT, x, y }, last);
  for (const ago of [300, 1000, 3000, 600_000]) assert.equal(mouse(150, 644, pressed(0, ago)), false, `${ago} ms later at the same point`);
  assert.deepEqual([mouse(157, 644, pressed(7)), mouse(158, 644, pressed(8)), mouse(156, 650, pressed(8.4))], [false, true, true]);
  assert.equal(mouse(150, 644, pressed(8)), true, "it went away and came back");
  assert.equal(mouse(150, 644), false, "on a page that has only just come the pointer has to move first");
});
test("a tap that costs counts near the last one only 2 seconds after it, and elsewhere at once", () => {
  const tap = (x: number, ago: number) => meant({ by: "finger", at: AT, x, y: 644 }, pressed(0, ago));
  assert.deepEqual([tap(150, 300), tap(150, 1999), tap(174, 1000), tap(150, 2000), tap(175, 300)], [false, false, false, true, true]);
  assert.equal(meant({ by: "finger", at: AT, x: 1, y: 1 }), true, "the first tap of all");
});
test("a key that costs counts unless it is held down", () => {
  const key = (more: Partial<Press> = {}, since = {}) => meant({ by: "key", at: AT, ...more }, pressed(0, 10), since);
  assert.deepEqual([key(), key({ held: true })], [true, false]);
  assert.equal(key({}, { shown: AT - 10 }), true, "whoever goes to a button by key has come to it");
});
test("a press that was on its way before the button said what it costs does not count, wherever it lands", () => {
  for (const by of ["mouse", "finger"] as const) assert.deepEqual([499, 500].map((ago) => meant({ by, at: AT, x: 600, y: 100 }, pressed(900), { shown: AT - ago })), [false, true], by);
});
// What the page remembers of the presses, with the rule asked as the page asks it.
type Presses = { down: (p: object, opens?: boolean) => void; up: (p: object) => void; move: (p: object) => void; cancel: () => void; before: () => (Before & { opens?: boolean }) | null; meant: (since?: { shown?: number }) => boolean };
const presses = (): Presses => (new Function(`${RESEARCH_TEXT}; return rsPresses();`)() as Presses);
const press = (p: Presses, by: "mouse" | "finger", x: number, at: number, { to = x, opens = false, shown = 0 } = {}): boolean => { p.down({ by, x, y: 644, at }, opens); if (by === "mouse" && to !== x) { p.move({ x: to, y: 644, at }); } p.up({ x: to, y: 644, at: at + 60 }); return p.meant({ shown }); };
test("a mouse that slips while the button is held down has not gone anywhere before the press", () => {
  for (const to of [159, 162, 175, 210]) { const p = presses(); p.move({ x: 20, y: 20, at: 0 }); press(p, "mouse", 150, 1000, { opens: true }); assert.equal(press(p, "mouse", 150, 2500, { to }), false, `slipped to ${to}`); }
  const p = presses(); press(p, "mouse", 150, 1000); p.down({ by: "mouse", x: 150, y: 644, at: 2500 }); p.move({ x: 170, y: 644, at: 2550 }); p.move({ x: 150, y: 644, at: 2600 }); p.up({ x: 150, y: 644, at: 2650 });
  assert.equal(p.meant(), false, "out and back with the button held");
  p.move({ x: 170, y: 644, at: 2700 }); p.move({ x: 150, y: 644, at: 2750 });
  assert.equal(press(p, "mouse", 150, 3000), true, "out and back with the button up is a move");
});
test("a press elsewhere that came too early does not make the next one there wait again", () => {
  for (const by of ["mouse", "finger"] as const) {
    const p = presses(); press(p, by, 150, 1000, { opens: true });
    assert.equal(press(p, by, 400, 1200, { shown: 1000 }), false, by + ": on its way before");
    assert.equal(press(p, by, 400, 1900, { shown: 1000 }), true, by + ": pressed again at the same place");
    assert.equal(press(p, by, 400, 2600, { shown: 1000 }), false, by + ": and only once");
  }
});
test("a press that came too early at the very place of the one before it stays the second press there", () => {
  for (const by of ["mouse", "finger"] as const) {
    const p = presses(); press(p, by, 150, 1000, { opens: true });
    for (const at of [1200, 1900, 2600, 3300]) assert.equal(press(p, by, by === "mouse" ? 152 : 165, at, { shown: 1000 }), false, `${by} at ${at}`);
  }
});
test("a finger that moved the page pressed nothing", () => {
  const p = presses(); press(p, "finger", 150, 1000); p.down({ by: "finger", x: 400, y: 644, at: 1100 }); p.cancel();
  assert.equal(press(p, "finger", 400, 1300), true);
});
test("an answer is held to that rule where the press before it opened the line", () => {
  const p = presses(); press(p, "finger", 150, 1000, { opens: true }); press(p, "finger", 150, 2000);
  assert.equal(p.before()?.opens, true, "it is known that the line was opened there");
  press(p, "finger", 150, 5000); assert.ok(!p.before()?.opens, "an answer opens nothing by itself");
  const code = RESEARCH.replace(RESEARCH_TEXT, "");
  assert.match(code, /e\.detail && ANSWERS\.includes\(b\.dataset\.rsDo\) && presses\.before\(\)\?\.opens/);
});
test("every button that spends credits or changes the voice of the post goes through that one rule", async () => {
  const whose = (await page(story(LONG, { voice: { id: ENDED, name: "Sarah" } }))).html.split('data-rs-part="whose"')[1], its = [...whose.matchAll(/<button[^>]*data-rs-do="(usevoice|keepvoice)"[^>]*>/g)];
  assert.deepEqual(its.map((m) => [m[1], / data-rs-costs(?=[ >])/.test(m[0])]), [["usevoice", true], ["keepvoice", true]]);
  const code = RESEARCH.replace(RESEARCH_TEXT, "");
  assert.deepEqual([RESEARCH.split("rsMeant(").length, code.split("presses.meant(").length], [2, 2], "asked in one place");
  assert.doesNotMatch(code, /ANSWERS = \[[^\]]*"(?:usevoice|keepvoice)"/, "and no other rule beside it");
});
// ---- hearing a line, in the browser ----
test("the button of a row says what a press does, and never what it costs: that is said by the pop-up", () => {
  const none = { n: 4, state: "none" as const, cost: 74 }, ready = { ...none, state: "ready" as const, src: "/voice/tide/x.mp3", seconds: 5.34 }, of = (v: Partial<LineVoice>, o?: Parameters<typeof T.rsPlay>[1]) => { const p = T.rsPlay(v, { can: true, ...o }); return [p.is, p.title, p.says]; };
  assert.deepEqual(of(none), ["none", "Record line 4", "Record line 4"]);
  assert.deepEqual(of(none, { can: false }), ["none", "Record line 4", "Record line 4"], "why it can’t be is said by the pop-up too");
  assert.deepEqual(of(ready), ["ready", "Play line 4", "Play line 4"]);
  assert.deepEqual(of(ready, { playing: true }), ["playing", "Pause", "Pause line 4"]);
  assert.deepEqual(of({ ...none, state: "recording", job: 3 }), ["recording", "Stop", "Stop recording line 4"]);
  assert.deepEqual(of({ ...ready, state: "recording", job: 3 }), ["recording", "Stop", "Stop recording line 4"], "also while it is recorded again");
  assert.deepEqual(of({ ...none, state: "recording", job: 3 }, { stopping: true }), ["recording", "Stopping", "Stopping"]);
  assert.deepEqual(of({ ...none, state: "failed", why: "It broke" }), ["failed", "Line 4 was not recorded", "Line 4 was not recorded"]);
  assert.deepEqual(of(none, { why: "It broke" }), ["failed", "Line 4 was not recorded", "Line 4 was not recorded"], "what was refused just now");
  assert.doesNotMatch(JSON.stringify([none, ready, { ...none, state: "failed" as const }].map((v) => T.rsPlay(v, { can: true, heard: true }))), /credit/);
});
test("recording again stands at the end of a row once it was heard, or where the last try did not work", () => {
  const ready = { n: 4, state: "ready" as const, cost: 74, src: "x", seconds: 5 }, end = (o = {}, v = {}) => T.rsPlay({ ...ready, ...v }, { can: true, ...o }).end;
  assert.equal(end(), undefined);
  assert.deepEqual(end({ heard: true }), { title: "Record again", says: "Record line 4 again", wrong: false });
  assert.equal(end({ heard: true, can: false }), undefined, "nothing can be recorded");
  assert.deepEqual([end({}, { why: "It broke" })?.wrong, end({ can: false }, { why: "It broke" })?.wrong], [true, true], "that something was paid for and can’t be used is always there to read");
  assert.equal(end({ heard: true }, { state: "none", src: undefined }), undefined);
  assert.equal(end({ heard: true }, { state: "recording" }), undefined);
});
test("the pop-up before a recording says the cost, who reads it, what else it needs and what is not known, in one place", () => {
  const v = { n: 4, state: "none" as const, cost: 1083 }, needs = { lines: [2], cost: 33 }, plan = "ElevenLabs does not tell Jauntcut your plan.", of = (o = {}, x = {}) => T.rsRecord({ ...v, ...x }, { by: "Talia", ...o });
  assert.deepEqual(of(), { is: "record", head: "Record line 4?", says: "1,083 credits, read by Talia. It is kept for the final video.", also: [], yes: "Record" });
  assert.match(of({}, { cost: 1 }).says, /^1 credit, /);
  assert.deepEqual(of({ again: true }, { state: "ready", src: "x" }), { is: "record", head: "Record line 4 again?", says: "1,083 credits, read by Talia. The video then uses the new one.", also: [], yes: "Record" });
  assert.deepEqual(of({ plan }, { needs }), { is: "record", head: "Record line 4?", says: "1,083 credits, read by Talia.", also: [T.rsNeeds({ needs }), plan], yes: "Record" }, "it is not promised to the video where that needs more");
  assert.deepEqual(of({}, { state: "failed", why: "It broke" }), { is: "record", head: "Line 4 was not recorded", why: "It broke.", says: "1,083 credits, read by Talia. It is kept for the final video.", also: [], yes: "Try again" });
  assert.equal(of({ again: true }, { state: "ready", src: "x", why: "It broke." }).why, "It broke.");
});
test("where the voice has to be settled the pop-up asks that, with the cost; where nothing can be recorded it says why", () => {
  const v = { n: 4, state: "none" as const, cost: 83 };
  assert.deepEqual(T.rsRecord(v, { by: "Sarah", ask: true, plan: "Not known." }), { is: "ask", head: "Whose voice?", says: "Record line 4 for 83 credits?", also: ["Not known."] });
  assert.equal(T.rsRecord({ ...v, src: "x", state: "ready" }, { by: "Sarah", ask: true, again: true }).says, "Record line 4 again for 83 credits?");
  assert.deepEqual(T.rsRecord({ ...v, needs: { lines: [2], cost: 33 } }, { by: "Sarah", ask: true }).also, ["If you keep Sarah, the video can use a new recording of this line only if you also record line 2, for about 33 credits more."]);
  const off = { says: "Your ElevenLabs key is missing", to: "/settings?part=elevenlabs", label: "Open Settings" };
  assert.deepEqual(T.rsRecord(v, { by: "Sarah", off, ask: true }), { is: "off", head: "Line 4 can’t be recorded yet", says: "Your ElevenLabs key is missing.", also: [], see: { go: off.to, label: off.label } });
});
test("a line with a change that is not saved is not recorded: the pop-up leads to it, also where the voice is not settled", () => {
  const v = { n: 7, state: "none" as const, cost: 83 }, left = { is: "left", head: "Line 7 has a change that is not saved", says: "Save it or cancel it first. What is saved is what gets recorded.", also: [], yes: "Open line 7" };
  for (const o of [{}, { ask: true }, { again: true }]) assert.deepEqual(T.rsRecord(v, { by: "Talia", left: true, ...o }), left);
  assert.equal(T.rsRecord(v, { by: "Talia", left: true, off: { says: "No key" } }).is, "off", "where nothing can be recorded, that is said");
});
test("only the pop-up records, by buttons that are held to the rule, and a row only opens it", () => {
  const code = RESEARCH.replace(RESEARCH_TEXT, ""), does = code.split("const does = {")[1].split("\n    };")[0], of = (name: string) => new RegExp(`^      ${name}: .*$`, "m").exec(does)?.[0] ?? "";
  assert.deepEqual([...does.matchAll(/^      (\w+): .*\brecord\(/gm)].map((m) => m[1]), ["record", "usevoice", "keepvoice"]);
  assert.doesNotMatch(of("hear") + of("again"), /record\(|send\("voice/);
  assert.match(of("again"), /askRecord\(n, true\)/);
  assert.match(code, /const yes = button\(r\.yes, "record", v\.n, "b"\);\s+costs_\(yes\)/);
  assert.deepEqual([code.split("send(what, ").length, /send\("voice/.test(code)], [2, false], "it is sent for in one place");
});
test("what a new recording also needs is said before it is made", () => {
  assert.equal(T.rsNeeds({}), "");
  assert.equal(T.rsNeeds({ needs: { lines: [2], cost: 33 } }), "The video can use a new recording of this line only if you also record line 2, for about 33 credits more.");
  assert.equal(T.rsNeeds({ needs: { lines: [2, 4, 5], cost: 1033 } }), "The video can use a new recording of this line only if you also record lines 2, 4 and 5, for about 1,033 credits more.");
});
test("what the voice is shown to say of a typed text is what the server makes of it", () => {
  const all: [string, string, string][] = [
    ["In 1700 the sea came.", "[softly] In seventeen hundred the sea came.", "In 1700 the sea went out."], ["In 1700 the sea came.", "In seventeen hundred the sea came.", "It was 17001 and $1700, and 1700."],
    ["The Huu-ay-aht told of it.", "The Hoo-ay-aht told of it.", "Huu-ay-aht told of the Huu-ay-aht."], ["The sea [pause] came.", "The sea [pause] came.", "The sea went."], ["The sea came.", "[softly] The sea [pause] came.", "The sea went."],
  ];
  const plain = (s: string) => s.replace(/^\s*\[[^\]]*\]\s*/, "");
  for (const [caption, say, now] of all) {
    const d: Line = { ...LINE, fields: [{ ...LINE.fields[0], text: caption }], voice: voiceOf({ caption, say }) };
    assert.equal(plain(T.rsReads(d, typed(d, { f: { caption: now } }))), plain(sayAgain({ caption, say }, now) ?? now), now);
    assert.equal(T.rsReads(d, typed(d)), d.voice!.says, "as it is, it is said as it was");
  }
});
const RINGS = "The trees were checked, against older ones. Their last ring was 1699.", RINGS_SAID = "The trees were checked, against older ones. Their last ring was sixteen ninety-nine.";
const saidOf = (caption: string, say: string): Line => ({ ...LINE, fields: [{ ...LINE.fields[0], text: caption }], voice: voiceOf({ caption, say }) });
test("“Use the text” takes own words out of the voice, and keeps how the numbers and names of the text are spoken", async () => {
  const own = saidOf(RINGS, RINGS_SAID.replace("against older ones", "by dead kings")), said = T.rsAsText(own, typed(own));
  assert.equal(said, RINGS_SAID);
  assert.deepEqual([T.rsOwn(own, typed(own)), T.rsOwn(own, typed(own, { say: said }))], [true, false], "once used it goes");
  assert.equal(T.rsSave(own, typed(own, { say: said })).say, RINGS_SAID);
  // It is the rule the server has for a text that is typed, also where the text is as it was.
  for (const [caption, say] of [[RINGS, `[softly] ${own.voice!.says}`], ["The Huu-ay-aht told of 1700.", "The Hoo-ay-aht sang of seventeen hundred."], ["The sea came.", "The sea went."]]) { const d = saidOf(caption, say); for (const now of [`${caption} `, `${caption} It was 1699.`, "Nothing."]) assert.equal(T.rsSpoken(d, typed(d, { f: { caption: now } })).trim(), (sayAgain({ caption, say }, now) ?? now).replace(/^\[[^\]]*\]\s*/, "").trim(), now); }
  // Where that is the only difference there is nothing to take out.
  for (const [caption, say] of [[RINGS, RINGS_SAID], ["So they counted back: 26 January 1700, around nine at night.", "So they counted back: the twenty-sixth of January, seventeen hundred, around nine at night."], ["The Huu-ay-aht tell of it.", "[somber] The Hoo-ay-aht tell of it."], ["The sea came.", "The sea came."]]) { const d = saidOf(caption, say); assert.equal(T.rsOwn(d, typed(d)), false, caption); }
  // Other words typed there and taken out again leave it as it was, with the comma that is only spoken: nothing is recorded anew for that.
  const day = saidOf("They counted back: 26 January 1700.", "They counted back: the twenty-sixth of January, seventeen hundred."), other = typed(day, { say: "They guessed." });
  assert.deepEqual([T.rsOwn(day, other), T.rsAsText(day, other)], [true, day.voice!.says]);
  assert.deepEqual([["The sea came.", "The sea [pause] came."], ["The sea came.", "The sea came in."]].map(([c, s]) => { const d = saidOf(c, s); return [T.rsOwn(d, typed(d)), T.rsAsText(d, typed(d))]; }), [[true, "The sea came."], [true, "The sea came."]], "a tone in the middle is its own");
  { const d = saidOf("It rose by 5.", "It rose by 5%."); assert.equal(T.rsOwn(d, typed(d)), true, "a sign is a word, not a pause"); }
  // The voice goes on following the text that is typed after it.
  const m = typed(own, { say: said }), now = { caption: RINGS.replace("Their last", "The last") };
  assert.equal(T.rsFollows(own, m)?.(own, { ...m, f: now }), RINGS_SAID.replace("Their last", "The last"));
  assert.equal(T.rsFollows(own, typed(own, { say: "Other words." })), undefined);
  // And in the file.
  const own_ = `[softly] ${own.voice!.says}`, { html, kit } = await page(story([...LONG, { caption: RINGS, say: own_ }])), d = isOf(html, 4) as Line, { version } = JSON.parse(plainOf(/ data-rs="([^"]*)"/.exec(html)![1]));
  await wordsStep.actions.type(kit.ctx, { slug: S, version, ...T.rsSave(d, typed(d, { say: T.rsAsText(d, typed(d)) })) });
  assert.ok(readFileSync(join(kit.root, "topics", S, "story.ts"), "utf8").includes(`[softly] ${RINGS_SAID}`));
});
test("the tone is a field: another one is sent with the words, and the same one is no change", () => {
  const d: Line = { ...LINE, voice: { says: TEXT, tone: "softly", inner: [], pairs: [] } };
  assert.deepEqual([T.rsDirty(d, typed(d, { tone: "softly" })), T.rsCanSave(d, typed(d, { tone: "softly" }))], [false, false]);
  assert.deepEqual([T.rsDirty(d, typed(d, { tone: "warmly" })), T.rsCanSave(d, typed(d, { tone: "warmly" }))], [true, true]);
  const sent = T.rsSave(d, typed(d, { tone: " warmly " }));
  assert.deepEqual([sent["voice-3"], sent.say], ["own", `[warmly] ${TEXT}`]);
  assert.equal(T.rsSave(d, typed(d, { tone: "warmly", say: "Said." })).say, "[warmly] Said.");
  assert.equal(T.rsSave(d, typed(d, { tone: "softly", f: { caption: "New." } }))["voice-3"], "same");
  assert.equal(T.rsUses({ ...d, offer: { job: 7, text: { caption: "New." } } }, typed(d, { offer: 7, f: { caption: "New." }, tone: "warmly" })), false, "a new text with another tone is saved as typed");
});
test("how a line sounds is picked from a list, and a tone that is not in it can be read back as it was", async () => {
  const { html } = await pairs(), list = [.../<select id="rs-tone">([^]*?)<\/select>/.exec(html)![1].matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map((m) => [m[2], m[1]]);
  assert.deepEqual(list, TONES);
  assert.deepEqual(list[0], ["Natural", ""], "the first one is no tone");
  assert.equal(new Set(TONES.map(([, tone]) => tone)).size, TONES.length);
  for (const [, tone] of TONES.slice(1)) {
    assert.equal(voiceOf({ caption: "The sea came in.", say: `[${tone}] The sea came in.` }).tone, tone);
    assert.equal(T.rsSave(LINE, typed(LINE, { tone })).say, `[${tone}] ${TEXT}`);
  }
  assert.match(RESEARCH, /for \(const x of new Set\(\[had, now\]\)\) if \(!\[\.\.\.t\.options\]\.some/, "what the line has is added to the list");
});
test("a tone that is taken out of its field is a change, and is sent as gone", () => {
  const d: Line = { ...LINE, voice: { says: `[softly] ${TEXT}`, tone: "softly", inner: [], pairs: [] } }, none = typed(d, { tone: " " }), sent = T.rsSave(d, none);
  assert.deepEqual([T.rsDirty(d, none), T.rsCanSave(d, none)], [true, true]);
  assert.deepEqual([sent["voice-3"], sent.say, sent.toneless], ["own", TEXT, true]);
  assert.deepEqual([T.rsSave(d, typed(d, { tone: "", say: "Said." })).say, T.rsSave(d, typed(d, { tone: "warmly" })).toneless], ["Said.", undefined]);
  const rings = saidOf(RINGS, `[softly] ${RINGS_SAID}`);
  assert.equal(T.rsSave(rings, typed(rings, { tone: "" })).say, RINGS_SAID, "and nothing else goes with it");
  assert.deepEqual([T.rsDirty(LINE, typed(LINE, { tone: "" })), T.rsCanSave(LINE, typed(LINE, { tone: "" }))], [false, false], "one that had none has nothing to lose");
  assert.equal(T.rsUses({ ...d, offer: { job: 7, text: { caption: "New." } } }, typed(d, { offer: 7, f: { caption: "New." }, tone: "" })), false);
});

// ---- what stands in a line, said once and where it is ----
test("a problem inside its line is said without the number of the line and without its text", () => {
  const w = ofStory("It cost 5000 rupees.");
  assert.equal(problemHere('line 1 gives a number without a source: "It cost 5000 rupees."', w, 1), "A number in this line has no source.");
  // Where a slide has several texts, the one it is about is said.
  assert.match(problemHere('slide 2: "Apply 14 days before." has no source for every number in it', { kind: "carousel", it: carousel() }, 2), /^A number in “Apply 14 days before\.” has no source\.$/);
});
test("a tone at the start stays with the voice, and one further on is shown where it stands", () => {
  const of = (say: string) => { const { says, tone, inner } = voiceOf({ caption: "The sea came in.", say }); return { says, tone, inner }; };
  assert.deepEqual(of("[softly] The sea came in."), { says: "The sea came in.", tone: "softly", inner: [] });
  assert.deepEqual(of("[softly] The sea [pause] came in."), { says: "[softly] The sea [pause] came in.", tone: "softly", inner: ["pause"] });
});
test("a tone inside the voice’s words is there again in a new text, before the same word or before what changed", () => {
  const says = "[warmly] America had the trees. [whispers] Japan had the date.";
  assert.equal(T.rsTones(says, "America had the drowned trees. Japan had the date."), "[warmly] America had the drowned trees. [whispers] Japan had the date.");
  assert.equal(T.rsTones(says, "America had the trees. Japan kept the date."), "[warmly] America had the trees. [whispers] Japan kept the date.");
  assert.equal(T.rsTones(says, "America had the trees. China had the date."), "[warmly] America had the trees. [whispers] China had the date.");
  assert.equal(T.rsTones(says, "Something else."), "[warmly] [whispers] Something else.");
  assert.equal(T.rsTones("The sea [pause] [softly] came in.", "The cold sea came in."), "The cold sea [pause] [softly] came in.");
  assert.equal(T.rsTones("The sea came in.", "It came."), "It came.");
});
test("what a job began from goes back only to the line it was asked for, and nowhere where it stands already", () => {
  const of = (n: number, text: string, print: string, is?: string) => ({ n, print, unit: "line", fields: [{ at: "caption", name: "The text", text }], ...(is ? { is } : {}) }), job = (d: Line) => ({ ...d, is: "closed", asked: "tree", draft: { caption: "One ring after another." } });
  const tree = of(14, "Ring by ring.", "tree"), other = of(14, "It took ten hours.", "ten");
  assert.deepEqual(T.rsBack(job(tree), [job(tree)], []), { left: ["One ring after another."], to: 14 });
  // A line came before it: number 14 is another line now.
  const lines = [job(other), { ...tree, n: 15 }];
  assert.deepEqual(T.rsBack(job(other), lines, []), { left: ["One ring after another."], to: 15 });
  assert.deepEqual(T.rsBack(job(other), lines, ["One ring  after another. "]), { left: [], to: undefined }, "it stands in another box");
  assert.deepEqual(T.rsBack(job(other), [job(other), of(15, "One ring after another.", "new")], []), { left: [], to: undefined }, "it was saved");
  assert.deepEqual(T.rsBack(job(other), [job(other), of(15, "Trees kept count.", "new")], []), { left: ["One ring after another."], to: undefined }, "its line is gone: it goes into the note");
});
// ---- one question at a time, about the words it is about ----
test("the buttons of a pop-up stand at the bottom right, and on a phone side by side all across", () => {
  const phone = CSS_RESEARCH.split("@media(max-width:600px)")[1];
  assert.match(CSS_RESEARCH, /#rs-done \.rs-two\{justify-content:flex-end\}/);
  assert.match(phone, /#rs-done \.rs-two>\*\{flex:1 1 auto\}/);
  assert.match(phone, /\[data-rs-asks\] \.rs-two>\.b\{min-width:fit-content\}/, "and no button of the one before a recording gets narrower than its words");
});
test("a refusal is said short, and by the text it is about", () => {
  const m = typed(SLIDE, { f: { title: "Ask in good time", apply: "20 days before." } });
  assert.equal(T.rsRefused(SLIDE, m, "Not saved. “20” has no source."), "apply");
  assert.equal(T.rsRefused(SLIDE, m, "Not saved. Something else"), undefined);
  assert.equal(T.rsRefused(SLIDE, typed(SLIDE, { f: { title: "Now", apply: "14 days before." } }), "Not saved. Something else"), "title", "the only one that changed");
  assert.equal(T.rsShort(SLIDE, m, "Not saved. Slide 2: “20 days before.” has a number without a source"), "Not saved. A number in this slide has no source.");
  const line = "He said “go”. Then 9,000 left.";
  assert.equal(T.rsShort(LINE, typed(LINE, { f: { caption: ` ${line}` } }), `Not saved. Line 3 has a number without a source: “${line}”`), "Not saved. A number in this line has no source.");
  assert.equal(T.rsShort(LINE, typed(LINE, { f: { caption: line } }), `Not saved. Line 3 has a number without a source: “${line}”. The text is too long`), "Not saved. A number in this line has no source. The text is too long.");
  assert.equal(T.rsShort(LINE, typed(LINE), "Not saved. “9,000” has no source."), "Not saved. “9,000” has no source.", "and any other stays as it is");
});
test("an open caption shows the paragraph that is asked about, and all of it is there to open", async () => {
  const caption = "The road is free.\n\nNobody ever pays there.\n\n#malaysia", w: Words = { kind: "carousel", it: carousel({ caption }), photos: false }, html = textHtml(w, 0, [{ at: "caption", from: 19, to: 25 }]);
  const [part, whole] = html.split("<details");
  assert.match(part, /<div class="rs-part"><p class="rs-q">.*Nobody.*ever pays there\..*<\/p><\/div>$/);
  assert.ok(!part.includes("The road") && !part.includes("#malaysia"));
  assert.match(whole, /<summary>Show the whole caption<\/summary>(?:<p class="rs-more">.*?<\/p>){3}<\/details>$/);
  assert.doesNotMatch(textHtml(w, 0), /<details/, "with nothing asked all of it stands there");
  assert.doesNotMatch(textHtml({ kind: "carousel", it: carousel({ caption: "Nobody pays." }), photos: false }, 0, [{ at: "caption", from: 0, to: 6 }]), /<details/, "nor is one paragraph folded");
});
test("a problem with the caption or a slide is listed by its number, and two texts of one slide once", () => {
  const w: Words = { kind: "carousel", it: carousel(), photos: false }, no = (where: string, text: string) => `${where}: "${text}" has no source for every number in it`;
  const html = fixHtml(w, [no("slide 2", "Apply 14 days before."), no("slide 2", "14 more"), no("the caption", "In 1900"), "slide 1: no description of the picture"], "");
  assert.deepEqual([...html.split('class="rs-bad"')[1].matchAll(/<li><span[^>]*data-rs-with="(\d)"[^>]*>(.*?)<\/span>/g)].map((m) => [m[1], m[2]]), [["2", "Slide 2: 2 texts have a number without a source."], ["0", "The caption: a number has no source."], ["1", "Slide 1: the picture description is missing."]]);
});
test("a new picture description is known to be only that, and is not said twice", async () => {
  const it = carousel(), C: Words = { kind: "carousel", it, photos: false }, job = (slide: object) => ({ input: { n: 2, how: "own", wish: "Change the picture description: a wall calendar" }, state: "done" as const, result: { part: "one", n: 2, print: printOf(C, 2), how: "own", given: { slide, sources: [] } } });
  const { kind: _, ...two } = it.slides[1], only = (await page(it, { jobs: [job({ ...two, alt: "A calendar on a wall" })] })).html;
  assert.equal(isOf(only, 2).alt, "A calendar");
  assert.equal(isOf(only, 2).offer.alt, "A calendar on a wall");
  assert.doesNotMatch(lineOf(only, 2).split("data-rs-more")[1], /A calendar/);
  const both = (await page(it, { jobs: [job({ ...two, words: { ...two.words, title: "Ask early" }, alt: "A calendar on a wall" })] })).html;
  assert.equal(isOf(both, 2).offer.alt, undefined);
  assert.match(lineOf(both, 2).split("data-rs-more")[1], /Picture: A calendar on a wall/);
});
test("a new version shows what differs, old beside new, and leaves nothing out", () => {
  assert.deepEqual(pairsIn(["One.", "Two.", "Three.", "Four."], ["One.", "Two, changed.", "Three.", "New.", "Four."]), [{ old: 0, now: 0 }, { old: 1, now: 1 }, { old: 2, now: 2 }, { now: 3 }, { old: 3, now: 4 }]);
  assert.deepEqual(pairsIn(["One.", "Gone.", "Last."], ["One.", "Last."]), [{ old: 0, now: 0 }, { old: 1 }, { old: 2, now: 1 }]);
  assert.deepEqual(pairsIn(["A.", "B."], []), [{ old: 0 }, { old: 1 }]);
});

test("a long reason shows its first sentence, and all the rest is there to open", () => {
  const long = `The page says just that: “no one in Japan had felt an earthquake”. It was read on 3.5 pages of <b>notes</b>. ${"And there is more to say. ".repeat(12)}`.trim(), html = inShort(long);
  assert.match(html, /^The page says just that: “no one in Japan had felt an earthquake”\. <details class="more"><summary>Read the rest<\/summary><p>It was read on 3\.5 pages of &lt;b&gt;notes/);
  assert.equal(plainOf(html.replace(/<[^>]+>/g, "").replace("Read the rest", "")), long, "nothing is left out");
  assert.equal(inShort("No page says it. Try another one."), "No page says it. Try another one.");
  const one = "x".repeat(400);
  assert.equal(inShort(one), one, "with no end of a sentence it is all shown");
});
test("what else changes is folded only where every page and answer stays", () => {
  const src = (url: string, back: string) => ({ claim: "c", url, backs: [back], checked: "2026-12-30" }), it = (words: string, sources = [src(A, words)], more: Partial<Story> = {}): Words => ({ kind: "story", it: story([{ caption: words }], { sources, questions: [{ ask: "Who?", answer: words }], ...more }) });
  assert.equal(onlyMoved(it("nobody felt it at nihgt"), it("nobody felt it at night"), 1), "same", "only the spelling");
  assert.equal(onlyMoved(it("nobody felt it"), it("hardly anybody felt it"), 1), "moved", "the source and the answer now stand behind other words");
  assert.equal(onlyMoved(it("nobody felt it"), it("nobody", []), 1), "changed", "a page is gone");
  assert.equal(onlyMoved(it("nobody felt it"), it("nobody", [src(A, "nobody"), src("https://b.example.org", "nobody")]), 1), "changed", "a page is new");
  assert.equal(onlyMoved(it("nobody felt it"), it("nobody", undefined, { questions: [{ ask: "Who?", leftOpen: "not known" }] }), 1), "changed", "a question is open");
});
