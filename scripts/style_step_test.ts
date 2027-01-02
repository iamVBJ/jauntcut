// A style in the wizard: choosing one before the directions, what the three then have to be, what a post takes from it,
// and that words and look follow it without any check getting weaker. The assistant is stood in for.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { Idea } from "./idea-rules";
import type { Found } from "./photo-rules";
import { checkScript } from "./script-rules";
import type { AnyStyle, Deck, Style } from "./styles";
import { FIRST } from "./styles-first";
import { directionsStep } from "./wizard/directions";
import { ideaStep } from "./wizard/idea";
import { directionsJobs } from "./wizard/directions-jobs";
import { type Directions, directionsFor, findsFile, type Plan, sayPlan, smallFile, wrongWith } from "./wizard/directions-plan";
import { loadStory, saveStory } from "./wizard/files";
import { approve, stateOf } from "./wizard/state";
import { wordsStep } from "./wizard/words";
import { keepStyle, styleOf } from "./wizard/style-keep";
import { mannerOf, mannerText } from "./wizard/style-look";
import { postOf } from "./wizard/look-keep";
import { startPost } from "./wizard/start-post";
import { saveVoiceKey } from "./env-file";
import { setUp as keyless } from "./wizard/testing";
import type { Body, JobRecord } from "./wizard/types";
import { wordsJobs } from "./wizard/words-jobs";

// With a key for the voice service, as a video is begun only once there is one (directions_step_test.ts).
const setUp = (given?: Parameters<typeof keyless>[0]) => { const u = keyless(given); saveVoiceKey(u.root, "sk_0123456789abcdef0123456789abcdef"); return u; };

const TODAY = "2026-12-30", STYLES: Record<string, Style> = Object.fromEntries(FIRST.map((f) => [f.id, f.style]));
const shrimp = {
  kind: "story", title: "The punch that boils water", place: "Reef", hook: "This shrimp boils water with a punch.", turn: "The bubble hits too.",
  questions: ["How?", "Why?", "How fast?", "Does it hurt?"], now: { why: "always" }, sources: [{ claim: "It strikes fast", url: "https://a.org/1" }, { claim: "Bubbles", url: "https://b.org/2" }], scores: { surprise: 2, map: 0, now: 1, fresh: 2 },
} as unknown as Idea;
const photo = (n: number) => ({ id: `commons-${n}`, title: `Photo ${n}`, by: `Person ${n}`, licence: "CC BY 4.0", page: `https://commons.wikimedia.org/${n}`, words: `reef ${n}` });
const WAYS = ["learn", "guess", "dream"] as const, ASKS = ["save", "comment", "send"] as const, FIRSTS = ["A shrimp boils water.", "This animal punches glass.", "Meet the fastest arm."];
// A video told in dark photos and diagrams: photo, photo, drawing, photo, drawing, drawing.
const both = (i: number, more: Partial<Plan> = {}): Plan => ({
  name: `Way ${i + 1}`, way: WAYS[i], opens: "answer", asks: ASKS[i], kind: "story", look: "both", seconds: 70, style: "dark-diagrams", rule: "One frame", feeling: "Awe", why: "It has to be seen", learned: [], promise: null,
  parts: [1, 2, 0, 3, 0, 0].map((p, k) => ({ says: k ? `Part ${"abcdef"[k]}.` : FIRSTS[i], shows: `Scene ${k}`, made: p ? ("photo" as const) : ("drawing" as const), ...(p ? { photo: photo(i * 10 + p) } : {}), check: false })), ...more,
});
const drawn = (i: number, more: Partial<Plan> = {}): Plan => ({ ...both(i), look: "drawn", style: "paper-map", parts: both(i).parts.map(({ photo: _, made: __, ...p }) => p), ...more });
const three = (f: (i: number) => Plan) => [f(0), f(1), f(2)];
const wrong = (plans: Plan[], more: Partial<Parameters<typeof wrongWith>[1]> = {}) => wrongWith(plans, { idea: shrimp, care: "none", language: "en", notes: [], style: plans[0].style, styles: STYLES, ...more }).join("\n");
const change = (p: Plan, at: number, more: Partial<Plan["parts"][number]>) => ({ ...p, parts: p.parts.map((x, i) => (i === at ? { ...x, ...more } : x)) });

type Up = ReturnType<typeof setUp>;
const add = (u: Up, i: Idea = shrimp) => u.memory.addIdeas([i], { list: TODAY, from: "list" })[0];
const page = async (u: Up, idea: number, query = "") => (await directionsStep.page(u.ctx, { idea, query: new URLSearchParams(query) })).body;
const act = (u: Up, name: string, body: Body) => directionsStep.actions[name](u.ctx, body);
const made = (u: Up, idea: number, plans: Plan[], more: Partial<Directions> = {}) => {
  const id = u.memory.addJob({ kind: "directions", what: "Three directions", input: { idea, language: "en" } }, u.ctx.now);
  u.memory.changeJob(id, { state: "done", result: { idea, language: "en", care: "none", styles: STYLES, directions: plans, ...more } });
  return id;
};
const prompt = (u: Up, job: number) => directionsJobs[0].prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(job) as JobRecord });
const use = (u: Up, job: number, name: string, given: unknown) => { const t = directionsJobs[0].tools.find((x) => x.name === name)!; return t.run(u.toolCtx(job), t.input.parse(given)); };
const asGiven = (p: Plan) => ({ sort: null, seconds: null, ...p, parts: p.parts.map((x) => ({ ...x, photo: x.photo?.id ?? null })) });
const putFinds = (u: Up, idea: number, all: number[]) => {
  const found = all.map((n) => { const { words: _, ...p } = photo(n); return { ...p, from: "Wikimedia Commons", licenceUrl: "https://c.org", file: "https://c.org/f.jpg", thumb: "https://c.org/t.jpg", width: 3000, height: 3000, people: false } as unknown as Found; });
  mkdirSync(dirname(findsFile(u.root, idea)), { recursive: true });
  writeFileSync(findsFile(u.root, idea), JSON.stringify(Object.fromEntries(found.map((f) => [`Wikimedia Commons: "${f.id}"`, [f]]))));
  for (const f of found) { mkdirSync(dirname(smallFile(u.root, idea, f.id)), { recursive: true }); writeFileSync(smallFile(u.root, idea, f.id), "jpg"); }
};
const slugOf = (go?: string) => go!.split("/")[2];

// ---- what three directions in a style have to be ----
test("three in the chosen style pass, though all open alike", () => {
  assert.equal(wrong(three(both)), "");
  assert.equal(wrong(three(drawn)), "");
  assert.match(wrong([both(0), both(1, { asks: "save" }), both(2)]), /1 and 2 ask for the same thing/);
  assert.match(wrong([both(0), both(1, { way: "learn" }), both(2)]), /1 and 2 want the same/);
});
test("with a style chosen, all three are videos told in it, with its pictures, and as long as any video may be", () => {
  assert.match(wrong([both(0), both(1), both(2, { style: undefined })]), /direction 3: the person chose the style "dark-diagrams"/);
  assert.match(wrong([both(0), both(1), both(2, { kind: "carousel" })]), /for a video, not for a carousel/);
  assert.match(wrong([drawn(0), drawn(1), drawn(2, { look: "photos" })]), /pictures of Paper map are "drawn"/);
  assert.equal(wrong([both(0, { seconds: 60 }), both(1, { seconds: 100 }), both(2, { seconds: 120 })]), "", "the style sets no length");
  for (const seconds of [59, 121]) assert.match(wrong([both(0), both(1), both(2, { seconds })]), new RegExp(`${seconds} seconds, 60 to 120 are possible`));
});
test("without a chosen one each may take its own or none, and photos with drawings need one that asks", () => {
  const none = drawn(0, { style: undefined, seconds: 80, opens: "question" });
  assert.equal(wrong([none, drawn(1, { opens: "scene" }), both(2)], { style: undefined }), "");
  assert.match(wrong([none, drawn(1), both(2)], { style: undefined }), /2 and 3 open the same way/);
  assert.match(wrong([both(0, { style: undefined, seconds: 80 }), drawn(1, { opens: "scene" }), none], { style: undefined }), /together only in a style that asks/);
  assert.match(wrong([drawn(0, { style: "nowhere", seconds: 80 }), both(1), both(2)], { style: undefined }), /there is no style "nowhere"/);
  assert.match(wrong([none, drawn(1), drawn(2, { style: undefined, seconds: 55 })], { style: undefined }), /55 seconds, 60 to 120/);
});
test("photos and drawings: each scene says which, the first is a photo and at least three are", () => {
  const with_ = (p: Plan) => wrong([p, both(1), both(2)]);
  assert.match(with_(change(both(0), 2, { made: undefined })), /scene 3: say in made/);
  assert.match(with_(change(both(0), 1, { photo: undefined })), /scene 2 is a photo and has none/);
  assert.match(with_(change(both(0), 2, { photo: photo(9) })), /scene 3 is a drawing and has a photo/);
  assert.match(with_(change(both(0), 0, { made: "drawing", photo: undefined })), /first scene is a photo[^]*at least 3/);
  assert.match(with_(change(both(0), 3, { photo: photo(1) })), /commons-1 is on two scenes/);
  assert.match(wrong([change(drawn(0), 1, { made: "drawing" }), drawn(1), drawn(2)]), /made is only for/);
});
test("a playful style is refused for grief, a serious one is not", () => {
  const sad = (f: typeof both) => three((i) => f(i, { asks: "nothing" }));
  assert.match(wrong(sad(drawn), { care: "grief" }), /Paper map is playful[^]*not_this_style/);
  assert.equal(wrong(sad(both), { care: "grief" }), "");
});

// ---- choosing ----
test("the page offers every style that is not hidden, and each series, and keeps what they are not good for to the Styles page", async () => {
  const u = setUp(), idea = add(u);
  u.memory.hideStyle("red-line", true);
  const row = u.memory.addSeries({ name: "Deep <b>water", style: "dark-diagrams" }), html = await page(u, idea);
  assert.match(html, /Let Jauntcut choose/);
  assert.match(html, /<option value="paper-map">Paper map<\/option>[^]*data-is="paper-map" hidden>[^<]+<\/p>/);
  assert.doesNotMatch(html, /Not good for|class="never"/);
  assert.ok(html.includes(`value="series:${row}"`) && html.includes("Deep &lt;b&gt;water, number 1"));
  assert.ok(!html.includes("Red line photos"));
  await assert.rejects(act(u, "make", { idea, tongue: "en", told: "red-line" }), /This style was removed/);
  await assert.rejects(act(u, "make", { idea, tongue: "en", told: "series:99" }), /This style was removed/);
  await act(u, "make", { idea, tongue: "en", told: "sea-chart" });
  assert.deepEqual(u.asked[0].about.input, { idea, studied: { notes: [], posts: 0 }, language: "en", style: "sea-chart", styles: { "sea-chart": STYLES["sea-chart"] } });
});
test("using an idea keeps the style that was asked for on the Styles page, and the page says what runs", async () => {
  const u = setUp(), idea = add(u), pick = (id: number) => ideaStep.actions.pick(u.ctx, { idea: id }), note = async (id: number) => /<p class="soft">(Style: [^<]*)<\/p>/.exec(await page(u, id))?.[1];
  u.memory.choose({ style: "paper-map" });
  assert.match(await page(u, idea), /value="paper-map" selected[^]*data-is="paper-map">[^<]*You chose this on the Styles page\./);
  await pick(idea);
  const { style, styles, serious, studied } = u.asked[0].about.input as { style?: string; styles: object; serious: object; studied: object };
  assert.deepEqual([style, styles, Object.keys(serious).length > 0, studied], ["paper-map", { "paper-map": STYLES["paper-map"] }, true, { notes: [], posts: 0 }]);
  assert.equal(await note(idea), "Style: Paper map. Language: English. To change them, press Stop and choose again.");
  assert.equal(u.memory.choices().style, "paper-map", "it waits until a post is started");
  // One that was hidden meanwhile is not used, and stops nothing.
  u.memory.hideStyle("paper-map", true);
  const next = u.memory.addIdeas([{ ...shrimp, title: "Another punch" }], { list: "2026-12-30", from: "list" })[0];
  await pick(next);
  const second = u.asked[1].about.input as { style?: string; styles: object };
  assert.deepEqual([second.style, "paper-map" in second.styles, "sea-chart" in second.styles], [undefined, false, true]);
  assert.equal(await note(next), "Style: Jauntcut chooses. Language: English. To change them, press Stop and choose again.");
});
test("what was asked for on the Styles page is chosen already, for one post", async () => {
  const u = setUp(), idea = add(u), chosen = (html: string) => /<select name="told">.*?<option value="([^"]*)" selected/.exec(html)?.[1];
  assert.equal(chosen(await page(u, idea)), "");
  u.memory.choose({ style: "paper-map" });
  assert.equal(chosen(await page(u, idea)), "paper-map");
  await act(u, "pick", { idea, made: 0, job: made(u, idea, three(drawn), { style: "paper-map" }), n: 1 });
  assert.equal(u.memory.choices().style, undefined);
});
test("the assistant is told the chosen style alone, and the rules on people and facts all the same", async () => {
  const u = setUp(), idea = add(u), job = async (told: string) => (await act(u, "make", { idea, tongue: "en", told })).job!;
  const free = await prompt(u, await job(""));
  u.memory.changeJob(1, { state: "failed" });
  const paper = await prompt(u, await job("paper-map"));
  assert.ok(FIRST.every((f) => free.system.includes(f.style.holds)) && /or in none \(null\)/.test(free.system));
  assert.ok(paper.system.includes(STYLES["paper-map"].told[2]) && !paper.system.includes(STYLES["sea-chart"].holds));
  for (const s of [free.system, paper.system]) for (const w of ["Never frighten, anger or shame", "care is grief", "marked with check"]) assert.ok(s.includes(w), w);
  for (const s of [free.system, paper.system]) assert.match(s, /60 to 120 seconds, as long as this story needs/);
  assert.doesNotMatch(paper.system, /60 to 75|Length:/);
  assert.match(paper.system, /sea-chart \(/, "the serious ones it may offer instead");
  assert.equal(paper.system.match(/<material about/g)?.length, paper.system.match(/<\/material>/g)?.length);
});
test("with photos and drawings, a photo that could not be searched for is an empty place and no drawing", async () => {
  const none = (i: number) => ({ ...both(i), parts: both(i).parts.map(({ photo: _, ...x }) => x) });
  assert.match(wrong(three(none)), /scene 1, 2, 4 is a photo and has none/);
  const busy = three((i) => ({ ...none(i), busy: "The archive is busy" }));
  assert.equal(wrong(busy), "");
  assert.match(wrong([change(busy[0], 0, { made: "drawing" }), busy[1], busy[2]]), /the first scene is a photo/);
  const u = setUp(), idea = add(u);
  made(u, idea, busy, { style: "dark-diagrams" });
  const html = await page(u, idea);
  assert.deepEqual([html.match(/<b>No photo yet<\/b>/g)?.length, html.match(/<span class="hid">Drawing: <\/span>/g)?.length], [9, 9]);
  assert.match(html, /3 pictures have no photo yet\. The photo site is busy\./);
  assert.match(sayPlan(busy[0]), /scene 1: [^\n]*No photo yet[^]*scene 3: [^\n]*a drawing: Scene 2$/m);
});
test("three are taken in with a whole copy of the style they are told in", async () => {
  const u = setUp(), idea = add(u), { job } = await act(u, "make", { idea, tongue: "en", told: "dark-diagrams" }), all = [1, 2, 3, 11, 12, 13, 21, 22, 23];
  putFinds(u, idea, all);
  await use(u, job!, "see_photos", { ids: all.map((n) => `commons-${n}`) });
  assert.match(String(await use(u, job!, "save_directions", { care: "none", directions: three(both).map((p) => asGiven({ ...p, look: "drawn" })) })), /pictures of Dark photos and diagrams are "both"/);
  assert.match(String(await use(u, job!, "save_directions", { care: "none", directions: three(both).map(asGiven) })), /^Taken/);
  u.memory.changeJob(job!, { state: "done" });
  const got = directionsFor(u.memory, idea, shrimp)!;
  assert.deepEqual([got.style, got.styles, got.directions[0].parts.map((p) => p.made)], ["dark-diagrams", { "dark-diagrams": STYLES["dark-diagrams"] }, ["photo", "photo", "drawing", "photo", "drawing", "drawing"]]);
  const html = await page(u, idea);
  assert.match(html, /<span>3 photos, 3 drawings<\/span><\/li><li>(?:(?!<\/li>).)*<span>Style: Dark photos and diagrams<\/span>/);
  assert.equal(html.match(/<span class="hid">Drawing: <\/span>/g)?.length, 9);
});
test("what a drawing shows begins with a capital", async () => {
  const u = setUp(), idea = add(u);
  made(u, idea, three((i) => { const p = drawn(i); return { ...p, parts: p.parts.map((x) => ({ ...x, shows: "the dike, with water" })) }; }), { style: "paper-map" });
  const html = await page(u, idea);
  assert.match(html, /<span class="hid">Drawing: <\/span>The dike, with water<\/span>/);
  assert.doesNotMatch(html, /<\/span>the dike/);
});
test("a playful style that doesn’t suit is turned down with a reason and a serious one instead", async () => {
  const u = setUp(), idea = add(u), { job } = await act(u, "make", { idea, tongue: "en", told: "paper-map" });
  assert.match(String(await use(u, job!, "not_this_style", { why: "Thousands died here", instead: "paper-map" })), /Not taken yet/);
  assert.match(String(await use(u, job!, "not_this_style", { why: "Thousands <b>died</b> here", instead: "sea-chart" })), /^Noted/);
  assert.equal(directionsJobs[0].done!(u.memory.job(job!)!.result), undefined);
  u.memory.changeJob(job!, { state: "done" });
  const html = await page(u, idea);
  assert.match(html, /Paper map doesn’t suit this subject[^]*Thousands &lt;b&gt;died&lt;\/b&gt; here[^]*Use the style Sea chart instead/);
  assert.doesNotMatch(html, /can’t be read/);
  await act(u, "make", { idea, tongue: "en", told: "sea-chart" });
  const next = u.memory.jobs({ kind: "directions" })[0].id;
  assert.match(String(await use(u, next, "not_this_style", { why: "Thousands died here", instead: null })), /is a serious style/);
});

// ---- what a post takes ----
test("the post gets its own copy, which no change to the collection touches", async () => {
  const u = setUp(), idea = add(u), mine = u.memory.addStyle({ ...structuredClone(STYLES["dark-diagrams"]), name: "Mine" }), styles = { [mine]: u.memory.style(mine)!.style };
  const job = made(u, idea, three((i) => both(i, { style: mine })), { style: mine, styles });
  u.memory.changeStyle(mine, { ...styles[mine], tone: "playful" });
  u.memory.deleteStyle(mine);
  assert.match(await page(u, idea), /<span>Style: Mine<\/span>/);
  const slug = slugOf((await act(u, "pick", { idea, made: 0, job, n: 2 })).go), s = await loadStory(u.root, slug);
  assert.deepEqual([styleOf(u.root, slug), s.seconds, u.memory.post(slug)!.look, s.series], [{ id: mine, style: styles[mine] }, undefined, "both", undefined]);
  assert.deepEqual((await stateOf(u.memory, u.root, slug)).order, ["words", "photos", "look", "voice"]);
  await assert.rejects(act(u, "look", { slug, look: "drawn" }), /The style decides the pictures of this post/);
  writeFileSync(join(u.root, "topics", slug, "style.json"), JSON.stringify({ id: mine, style: { ...styles[mine], seconds: [60, 75] } }));
  assert.deepEqual(styleOf(u.root, slug), { id: mine, style: styles[mine] }, "one from when a style set the length is read without it");
  writeFileSync(join(u.root, "topics", slug, "style.json"), JSON.stringify({ id: mine, style: { ...styles[mine], tone: "angry" } }));
  assert.throws(() => styleOf(u.root, slug), /The style of this post can’t be read, because its file was edited outside Jauntcut[^]*What is wrong: Tone is missing or can’t be read/);
});
test("a post in a series takes its number when it starts, and keeps it when it starts over", async () => {
  const u = setUp(), idea = add(u), series = u.memory.addSeries({ name: "Deep water", style: "dark-diagrams" }), job = made(u, idea, three(both), { style: "dark-diagrams", series });
  const slug = slugOf((await act(u, "pick", { idea, made: 0, job, n: 1 })).go);
  assert.deepEqual([(await loadStory(u.root, slug)).series, u.memory.series()[0].next], [{ name: "Deep water", number: 1 }, 2]);
  await act(u, "pick", { idea, slug, job, n: 2 });
  assert.deepEqual([(await loadStory(u.root, slug)).series, u.memory.series()[0].next], [{ name: "Deep water", number: 1 }, 2]);
  const second = slugOf((await act(u, "pick", { idea, made: 1, job, n: 3 })).go);
  assert.equal((await loadStory(u.root, second)).series!.number, 2);
  u.memory.deleteSeries(series);
  const third = slugOf((await act(u, "pick", { idea, made: 2, job, n: 3 })).go);
  assert.equal((await loadStory(u.root, third)).series, undefined, "the series is gone, and the post starts without one");
});
test("a start that fails takes no number and leaves nothing", async () => {
  const u = setUp(), k = u.memory.idea(add(u))!, series = u.memory.addSeries({ name: "Deep water", style: "dark-diagrams" }), style = { id: "dark-diagrams", style: STYLES["dark-diagrams"] };
  const at = { kind: "story", look: "both", language: "en", style, series } as const, keep = u.memory.keepPost;
  u.memory.keepPost = () => { throw new Error("the disk is full"); };
  await assert.rejects(startPost(u.ctx, k, at), /disk is full/);
  u.memory.keepPost = keep;
  assert.deepEqual([u.memory.series()[0].next, readdirSync(join(u.root, "topics"))], [1, []]);
  await assert.rejects(startPost(u.ctx, k, { ...at, kind: "carousel" }), /Only videos can be part of a series/);
  await assert.rejects(startPost(u.ctx, k, { ...at, style: undefined, series: undefined }), /can’t mix photos and drawings/);
  assert.deepEqual(readdirSync(join(u.root, "topics")), []);
});
test("another number in the series opens the look again and leaves the words approved", async () => {
  const u = setUp(), idea = add(u), series = u.memory.addSeries({ name: "Deep water", style: "sea-chart" });
  const plan = (i: number) => drawn(i, { style: "sea-chart", seconds: 90 }), slug = slugOf((await act(u, "pick", { idea, made: 0, job: made(u, idea, three(plan), { style: "sea-chart", series }), n: 1 })).go);
  for (const step of ["words", "look"] as const) await approve(u.memory, u.root, slug, step, (await stateOf(u.memory, u.root, slug)).prints[step], u.ctx.now);
  assert.equal((await stateOf(u.memory, u.root, slug)).next, "voice");
  saveStory(u.root, slug, { ...(await loadStory(u.root, slug)), series: { name: "Deep water", number: 7 } });
  const st = await stateOf(u.memory, u.root, slug);
  assert.deepEqual([st.approved, st.next], [["words"], "look"]);
});
test("directions from before there were styles are still read and picked", async () => {
  const u = setUp(), idea = add(u), old = three((i) => drawn(i, { style: undefined, seconds: 80, opens: (["question", "scene", "answer"] as const)[i] })), job = made(u, idea, old, { styles: undefined });
  assert.equal(directionsFor(u.memory, idea, shrimp)!.job, job);
  const slug = slugOf((await act(u, "pick", { idea, made: 0, job, n: 1 })).go);
  assert.ok(!existsSync(join(u.root, "topics", slug, "style.json")));
  assert.doesNotMatch(readFileSync(join(u.root, "topics", slug, "story.ts"), "utf8"), /seconds|series/);
});

// ---- the length ----
const long = (words: number, seconds?: [number, number]) => checkScript({ slug: "x", title: "x", voice: { id: "", name: "" }, sources: [], lines: [{ caption: Array(words).fill("word").join(" ") }], ...(seconds ? { seconds } : {}) }, TODAY).problems.filter((p) => /spoken words/.test(p));
test("any script may take 60 to 120 seconds, whatever length its style once asked for", () => {
  const { seconds } = checkScript({ slug: "x", title: "x", voice: { id: "", name: "" }, sources: [], lines: [{ caption: Array(155).fill("word").join(" ") }] }, TODAY);
  assert.ok(seconds >= 60 && seconds < 75, String(seconds));
  for (const was of [undefined, [60, 75], [90, 120]] as const) {
    assert.deepEqual([long(155, was && [...was]), long(250, was && [...was])], [[], []], String(was));
    for (const words of [60, 400]) assert.match(long(words, was && [...was]).join(), /needs 60 to 120/, `${words} words, ${was}`);
  }
});

// ---- what a review found ----
const checkedIn = (html: string, name = "told") => new RegExp(`name="${name}" value="([^"]*)" checked|<select name="${name}">.*?<option value="([^"]*)" selected`).exec(html)?.slice(1).find((x) => x !== undefined);
test("directions made for a series that is gone start in no other one, and that is said", async () => {
  const u = setUp(), idea = add(u), was = u.memory.addSeries({ name: "Odd borders", style: "paper-map" }), job = made(u, idea, three(drawn), { style: "paper-map", series: was });
  u.memory.deleteSeries(was);
  u.memory.addSeries({ name: "Deep sea animals", style: "dark-diagrams" });
  const r = await act(u, "pick", { idea, made: 0, job, n: 1 });
  assert.equal((await loadStory(u.root, slugOf(r.go))).series, undefined);
  assert.match(r.say ?? "", /series was removed/);
  assert.equal(u.memory.series()[0].next, 1);
});
test("Use it goes before the style of directions that are there, until a post is started or another one is chosen", async () => {
  const u = setUp(), idea = add(u), waits = () => u.memory.choices().style;
  made(u, idea, three(both), { style: "dark-diagrams" });
  assert.equal(checkedIn(await page(u, idea)), "dark-diagrams");
  u.memory.choose({ style: "paper-map" });
  assert.equal(checkedIn(await page(u, idea)), "paper-map");
  const j = (await act(u, "make", { idea, tongue: "en", told: "paper-map" })).job!;
  assert.equal(waits(), "paper-map", "the same one waits for its post");
  u.memory.changeJob(j, { state: "failed" });
  await act(u, "make", { idea, tongue: "en", told: "" });
  assert.equal(waits(), undefined);
  u.memory.choose({ style: "paper-map" });
  await act(u, "start", { idea, made: 0, kind: "story", look: "drawn", language: "en" });
  assert.equal(waits(), undefined, "a post started by hand is the next one too");
});
test("outlines that were there before are said to be in another style than the one that was asked for, with a way to new ones", async () => {
  const u = setUp(), idea = add(u), note = async () => /<p>(These outlines are not [^<]*)<\/p>[^]*?data-do="([^"]*)" data-with="([^"]*)"[^>]*>(?:<svg[^]*?<\/svg><span>)?([^<]*)/.exec(await page(u, idea))?.slice(1);
  made(u, idea, three(both), { style: "dark-diagrams" });
  assert.equal(await note(), undefined, "nothing was asked for");
  u.memory.choose({ style: "dark-diagrams" });
  assert.equal(await note(), undefined, "they are in it");
  u.memory.choose({ style: "paper-map" });
  assert.deepEqual(await note(), ["These outlines are not in the style “Paper map”.", "directions/make", `{&quot;idea&quot;:${idea},&quot;tongue&quot;:&quot;en&quot;,&quot;told&quot;:&quot;paper-map&quot;}`, "Make new outlines"]);
  const row = u.memory.addSeries({ name: "Down there", style: "dark-diagrams" });
  u.memory.choose({ style: `series:${row}` });
  assert.equal((await note())?.[0], "These outlines are not for the series “Down there”.", "the style alone does not number them");
  const job = (await act(u, "make", { idea, tongue: "en", told: `series:${row}` })).job!;
  assert.equal(await note(), undefined, "new ones are on their way");
  u.memory.changeJob(job, { state: "failed" });
  u.memory.choose({ style: "red-line" });
  u.memory.hideStyle("red-line", true);
  assert.equal(await note(), undefined, "one that is gone asks for nothing");
});
test("a post that is started without an outline has the style or series that was asked for, and its format", async () => {
  const u = setUp({ assistant: "missing" }), idea = add(u), form = async () => /<summary>Skip the outline<\/summary>[^]*$/.exec(await page(u, idea))![0];
  assert.match(await form(), /name="kind"[^]*name="look"[^]*name="language"/);
  const row = u.memory.addSeries({ name: "Down there", style: "dark-diagrams" });
  u.memory.choose({ style: `series:${row}` });
  const html = await form();
  assert.ok(html.includes("<b>Series: Down there, video 1</b>") && html.includes(`&quot;told&quot;:&quot;series:${row}&quot;`));
  assert.doesNotMatch(html, /name="kind"|name="look"/, "the style says both");
  const slug = slugOf((await act(u, "start", { idea, made: 0, language: "en", told: `series:${row}` })).go);
  assert.deepEqual([styleOf(u.root, slug)?.id, (await loadStory(u.root, slug)).series, u.memory.post(slug)?.look, u.memory.choices().style], ["dark-diagrams", { name: "Down there", number: 1 }, "both", undefined]);
  await act(u, "change", { slug, idea, language: "en", told: "sea-chart" });
  assert.deepEqual([styleOf(u.root, slug)?.id, u.memory.post(slug)?.look, u.memory.series()[0].next], ["sea-chart", "drawn", 1]);
  await assert.rejects(act(u, "start", { idea, made: 1, language: "en", told: "nowhere" }), /This style was removed/);
});
test("a playful style is not given to a post without an outline, as nothing has checked yet whether it suits, and that is said", async () => {
  const u = setUp(), idea = add(u);
  u.memory.choose({ style: "paper-map" });
  assert.match(await page(u, idea), /Skip the outline[^]*“Paper map” is a playful style, and only outlines are checked for whether it suits the subject\. A post you start here does not use it\.[^]*name="kind"[^]*name="look"/);
  await assert.rejects(act(u, "start", { idea, made: 0, language: "en", told: "paper-map" }), /playful style/);
});
test("the serious style that is offered instead comes in the language that was asked for", async () => {
  const u = setUp(), idea = add(u), { job } = await act(u, "make", { idea, tongue: "hi", told: "paper-map" });
  await use(u, job!, "not_this_style", { why: "People died in it.", instead: "sea-chart" });
  u.memory.changeJob(job!, { state: "done" });
  const html = await page(u, idea);
  assert.match(html, /Use the style Sea chart instead/);
  assert.ok(html.replaceAll("&quot;", '"').includes('"tongue":"hi"'), "on the button");
  assert.equal(checkedIn(html, "tongue"), "hi");
});
test("a changed direction of a playful style can be answered with a serious one", async () => {
  const u = setUp(), idea = add(u), from = made(u, idea, three(drawn), { style: "paper-map" }), { job } = await act(u, "one", { idea, job: from, n: 1, wish: "About the people who died" });
  assert.match((await prompt(u, job!)).system, /serious ones: [^:]*sea-chart \(/);
  await use(u, job!, "not_this_style", { why: "People died in it.", instead: "sea-chart" });
  u.memory.changeJob(job!, { state: "done" });
  assert.match(await page(u, idea), /Use the style Sea chart instead/);
});
test("a post that leaves its series and comes back has its number again, and the page names that one", async () => {
  const u = setUp(), idea = add(u), row = u.memory.addSeries({ name: "Odd borders", style: "paper-map" }), job = made(u, idea, three(drawn), { style: "paper-map", series: row });
  const slug = slugOf((await act(u, "pick", { idea, made: 0, job, n: 1 })).go), number = async () => (await loadStory(u.root, slug)).series?.number;
  assert.equal(await number(), 1);
  assert.match((await directionsStep.page(u.ctx, { slug, query: new URLSearchParams() })).body, /Odd borders, number 1/);
  await act(u, "change", { slug, idea, kind: "story", look: "drawn", language: "en" });
  assert.deepEqual([await number(), u.memory.series()[0].next], [undefined, 1]);
  await act(u, "pick", { slug, idea, job, n: 1 });
  assert.deepEqual([await number(), u.memory.series()[0].next], [1, 2]);
});

// ---- styles for carousels ----
const deck: Deck = { for: "carousel", name: "One a slide", says: "A list with one thing on each slide", holds: "The same frame round each photo", told: ["A promise", "One thing a slide", "What to do now"], pictures: "photos", shown: "One wide photo to a slide", words: { place: "fixed", how: "Large, low on the photo" }, tone: "serious", slides: [5, 7], good: ["Lists"], never: ["News"], avoid: ["A map on the cover"] };
const slide = (i: number, more: Partial<Plan> = {}): Plan => {
  const { seconds: _, ...rest } = both(i);
  return { ...rest, kind: "carousel", look: "photos", sort: "list", style: "deck", parts: both(i).parts.map(({ made: _m, ...p }, k) => ({ ...p, photo: photo(i * 10 + k + 1) })), ...more } as Plan;
};
test("in a carousel style all three are carousels with its pictures and as many slides as it has", () => {
  const styles: Record<string, AnyStyle> = { ...STYLES, deck };
  assert.equal(wrong(three(slide), { styles }), "");
  assert.match(wrong([slide(0), slide(1), both(2, { style: "deck" })], { styles }), /One a slide is a style for a carousel, not for a video/);
  assert.match(wrong([slide(0), slide(1), slide(2, { look: "drawn" })], { styles }), /pictures of One a slide are "photos"/);
  assert.match(wrong([slide(0), slide(1), slide(2, { parts: slide(2).parts.slice(0, 4) })], { styles }), /4 slides, and One a slide has 5 to 7/);
  assert.equal(wrong([slide(0), drawn(1), both(2)], { styles, style: undefined }).includes("a style for"), false, "each may take one of its own kind");
});
test("a saved carousel style goes all the way: into the directions, the words and the look", async () => {
  const u = setUp(), idea = add(u), id = u.memory.addStyle(deck, { url: "https://instagram.com/p/abcdef", day: TODAY });
  const shown = await page(u, idea);
  assert.match(shown, /One a slide[^]*A carousel\./);
  assert.doesNotMatch(shown, /\d+ to \d+ (seconds|slides)/, "how long it gets is up to the story");
  const { job } = await act(u, "make", { idea, tongue: "en", told: id });
  const { system, ask } = await prompt(u, job!), told = system + ask;
  assert.match(told, /All three are carousels of 5 to 7 slides, with look "photos"/);
  assert.match(told, /The same frame round each photo/);
  assert.doesNotMatch(told, /instagram\.com/, "where it is from stays in the memory");
  const from = made(u, idea, three((i) => slide(i, { style: id })), { style: id, styles: { ...STYLES, [id]: deck } }), slug = slugOf((await act(u, "pick", { idea, made: 0, job: from, n: 1 })).go);
  assert.deepEqual(styleOf(u.root, slug), { id, style: deck });
  const words = await wordsJobs[0].prompt(u.toolCtx(u.memory.addJob({ kind: "write-words", what: "Words", slug, input: { slug } }, u.ctx.now)));
  assert.match(words.system + words.ask, /The style the person chose for this carousel[^]*One thing a slide[^]*5 to 7 slides/);
  const look = mannerText(mannerOf(u.root, slug, await postOf(u.root, slug))).join("\n");
  assert.match(look, /for this carousel[^]*Large, low on the photo/);
  assert.doesNotMatch(look, /this video|they move/);
  assert.match((await wordsStep.page(u.ctx, { slug, query: new URLSearchParams() })).body, /Style: “One a slide”\./);
});
test("a style is started only for what it is for, and no series is made of carousels", async () => {
  const u = setUp(), k = u.memory.idea(add(u))!, id = u.memory.addStyle(deck);
  await assert.rejects(startPost(u.ctx, k, { kind: "story", look: "photos", language: "en", style: { id, style: deck } }), /works only for carousels/);
  await assert.rejects(startPost(u.ctx, k, { kind: "carousel", look: "drawn", language: "en", style: { id: "sea-chart", style: STYLES["sea-chart"] } }), /works only for videos/);
  assert.throws(() => u.memory.addSeries({ name: "Slides", style: id }), /made of videos/);
  assert.throws(() => u.memory.changeStyle(id, STYLES["sea-chart"]), /A video style can’t become a carousel style/);
  assert.ok(!existsSync(join(u.root, "topics")), "nothing was started");
});
