// The step Slides of a carousel: the slides on one page, in which order they stand, and what goes along when two change places.
// Nothing is drawn or asked of the assistant: the runner only notes what it was asked, and the address of the player is made up.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { artsOf, type Carousel } from "../src/carousel/schema";
import { altsOf } from "./alts";
import { checkCarousel } from "./carousel-rules";
import { checkDesign } from "./wizard/design-check";
import { loadCarousel, versionIn } from "./wizard/files";
import { lookStep } from "./wizard/look";
import { assemble } from "./wizard/look-draft";
import { lookJobs } from "./wizard/look-jobs";
import { postOf } from "./wizard/look-keep";
import { isOrder, ordered, putInOrder } from "./wizard/look-order";
import { nameFor, searchesFor, takenOf } from "./wizard/look-photos";
import { allPrint, keepOriginal } from "./wizard/look-original";
import { approve, stateOf } from "./wizard/state";
import { setUp } from "./wizard/testing";
import { type Approvable, type Connected, Refused, type ToolCtx } from "./wizard/types";
import { CHECK, keyOf } from "./wizard/words-check";
import { wordsStep } from "./wizard/words";
import { loadWords, openOf, SAID_NO, sweptOf, toldOf } from "./wizard/words-keep";
import { judge, printOf } from "./wizard/words-shape";

const TODAY = "2026-12-30", DESIGN = "// a design\n";
const SLIDES: Carousel = {
  slug: "tide", title: "The coast", type: "tips", caption: "Slow days by the sea.\n\n#coast", facts: [],
  slides: [["cover", "The south coast"], ["tip", "Take the train"], ["tip", "Bring a hat"], ["tip", "Go early"], ["summary", "Eat by the sea"]].map(([kind, title]) => ({ kind, alt: `for ${title}`, words: kind === "cover" ? { title } : { title, how: `${title}, and the day goes well` } })) as Carousel["slides"],
};
const PHOTO = { title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false };
const world = ({ look = "drawn" as "drawn" | "photos", assistant = "ready" as Connected, carousel = SLIDES, design = DESIGN, ...rest }: { look?: "drawn" | "photos"; assistant?: Connected; carousel?: Carousel; design?: string; kind?: "carousel" } = {}) => {
  void rest;
  const w = setUp({ assistant, now: new Date(Date.now() + 60_000) }), { root, memory } = w, ctx = { ...w.ctx, live: { at: async (slug: string, v: string) => `http://127.0.0.1:65000/TOKEN/${slug}/?v=${v}` } };
  const put = (f: string, body: string | Buffer, late = 30) => {
    const at = new Date(Date.now() + late * 1000);
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
    utimesSync(join(root, f), at, at);
  };
  put("topics/tide/carousel.ts", `export const carousel = ${JSON.stringify(carousel)};\n`, -60); // a while ago, and its pictures after it
  put("topics/tide/slides.tsx", design, -60);
  memory.keepPost({ slug: "tide", look, started: TODAY });
  const state = () => stateOf(memory, root, "tide"), ok = async (...steps: Approvable[]) => { for (const s of steps) await approve(memory, root, "tide", s, (await state()).prints[s], ctx.now); };
  const page = async (query = "") => (await lookStep.page(ctx, { slug: "tide", query: new URLSearchParams(query) })).body, version = () => versionIn(root, "tide", "carousel.ts")!;
  const read = (f: string) => readFileSync(join(root, f), "utf8"), does = (name: string, given: object = {}) => lookStep.actions[name](ctx, { slug: "tide", ...given });
  const type = async (n: number, given: object, from = "slides") => wordsStep.actions.type(ctx, { slug: "tide", n, version: version(), print: printOf((await loadWords(ctx, "tide")).w, n), from, ...given }), keep = () => keepOriginal(ctx, "tide"), reset = () => does("reset", { print: allPrint(root, "tide") });
  const photos = (...ns: number[]) => { put("topics/tide/photos.json", JSON.stringify(Object.fromEntries(ns.map((n) => [`slide-${n}`, { ...PHOTO, id: `commons-${n}` }])))); for (const n of ns) put(`public/tide/photos/slide-${n}.jpg`, `photo ${n}`); };
  const move = async (order: number[], more: object = {}) => does("order", { order, version: version(), ...more }), titles = async () => (await loadCarousel(root, "tide")).slides.map((s) => s.words.title);
  // Every yes that Research asks for, as if pressed there.
  const agreeAll = async () => {
    const j = judge((await loadWords(ctx, "tide")).w, TODAY), lines = [...toldOf(memory, "tide", j.alone).map(({ text, why }) => ({ text, why })), ...sweptOf(memory, "tide", j.sweeping).map(({ key: text, why }) => ({ text, why }))];
    if (lines.length) await wordsStep.actions.agree(ctx, { slug: "tide", lines });
  };
  return { ...w, ctx, agreeAll, put, state, ok, page, version, read, does, photos, move, titles, type, keep, reset };
};
const barOf = (html: string) => { const all = html.replace(/<svg.*?<\/svg>/gs, "").replace(/<\/?span>/g, "").split('<div class="bar">'); assert.equal(all.length, 2, "one bar"); return all[1].replace(/<\/p>/, " | ").replace(/<[^>]+>/g, "").trim(); };
// All that belongs to one slide: its two buttons beside it, and what stands below it.
const paneOf = (html: string, n: number) => html.split(`<div class="tools" data-beside="spot-${n}"`)[1].split(/<div class="tools"|<div data-panels/)[0] + html.split(`<div id="spot-${n}" data-panel`)[1].split(/<div id="spot-\d+" data-panel|<div id="spot-list"/)[0];
const resetOf = (html: string) => /<button[^>]*data-do="look\/reset"[^>]*>/.exec(html)![0];

// ---- the order ----
test("an order has every slide once, with the cover first and the last one last", () => {
  for (const o of [[1, 2, 3, 4, 5], [1, 4, 2, 3, 5]]) assert.ok(isOrder(o, 5), String(o));
  for (const o of [[2, 1, 3, 4, 5], [1, 2, 3, 5, 4], [1, 2, 2, 4, 5], [1, 2, 3, 4], [1, 2, 3, 4, 6], [1, 2.5, 3, 4, 5], "12345", undefined, [1, "2", 3, 4, 5]]) assert.ok(!isOrder(o, 5), String(o));
});
test("a slide keeps the number of its picture, moved again it is still right, and back in its place the file is as it was", async () => {
  const w = world(), before = await loadCarousel(w.root, "tide");
  await w.move([1, 4, 2, 3, 5]);
  assert.deepEqual(await w.titles(), ["The south coast", "Go early", "Take the train", "Bring a hat", "Eat by the sea"]);
  assert.deepEqual(artsOf((await loadCarousel(w.root, "tide")).slides), [1, 4, 2, 3, 5]);
  await w.move([1, 3, 2, 4, 5]);
  assert.deepEqual(artsOf((await loadCarousel(w.root, "tide")).slides), [1, 2, 4, 3, 5]);
  await w.move([1, 2, 4, 3, 5]);
  assert.deepEqual(await loadCarousel(w.root, "tide"), before);
  assert.doesNotMatch(w.read("topics/tide/carousel.ts"), /\bart\b/);
  assert.equal(w.read("topics/tide/slides.tsx"), DESIGN); // never touched
});
test("numbers of pictures that are not each there once count as none, and are told", () => {
  const broken = { ...SLIDES, slides: SLIDES.slides.map((s, i) => (i === 1 || i === 2 ? { ...s, art: 2 } : s)) };
  assert.deepEqual(artsOf(broken.slides), [1, 2, 3, 4, 5]);
  assert.match(checkCarousel(broken, TODAY).problems.join("\n"), /do not each have a picture of their own/);
  assert.deepEqual(checkCarousel(ordered(SLIDES, [1, 2, 3, 4, 5], [1, 4, 2, 3, 5]), TODAY).problems, checkCarousel(SLIDES, TODAY).problems);
});
test("all that is kept by place goes along: pictures, descriptions, searches, photos, and what was said of the words", async () => {
  const w = world({ look: "photos" }), { root, memory } = w;
  w.photos(1, 2, 3, 4, 5);
  w.put("topics/tide/alts.json", JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, { text: `Shows ${n}`, of: `print ${n}` }]))));
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, `slide ${n}`, n), w.put(`out/carousels/tide/look/slide-${n}.jpg`, `looked ${n}`, n);
  await w.does("search", { n: 2, words: "old train" }).catch(() => undefined);
  const had = [1, 2, 3, 4, 5].map((n) => searchesFor(root, "tide", n)), dates = [2, 3, 4].map((n) => statSync(join(root, `out/carousels/tide/${n}.jpg`)).mtimeMs);
  for (const n of [2, 4]) memory.addEdit("tide", { n, print: `p${n}`, how: "typed" }, w.ctx.now);
  const edits = memory.edits("tide").map((e) => e.n);
  await w.move([1, 3, 4, 2, 5]);
  const now = [1, 3, 4, 2, 5];
  for (const [i, was] of now.entries()) {
    assert.equal(w.read(`out/carousels/tide/${i + 1}.jpg`), `slide ${was}`);
    assert.equal(w.read(`out/carousels/tide/look/slide-${i + 1}.jpg`), `looked ${was}`);
    assert.deepEqual(altsOf(root, "tide")![i + 1], { text: `Shows ${was}`, of: `print ${was}` });
    assert.deepEqual(searchesFor(root, "tide", i + 1), had[was - 1]);
  }
  assert.deepEqual([4, 2, 3].map((n) => statSync(join(root, `out/carousels/tide/${n}.jpg`)).mtimeMs), dates); // as old as they were
  assert.ok(!existsSync(join(root, "out/carousels/tide/.moving")));
  assert.equal(edits.length, 2);
  assert.deepEqual(memory.edits("tide").map((e) => [e.n, e.print]), edits.map((n) => [now.indexOf(n) + 1, `p${n}`]));
  const p = await postOf(root, "tide"), taken = takenOf(root, "tide", p);
  for (const [i, was] of now.entries()) assert.deepEqual(taken.find((t) => t.at.includes(i + 1))!.photo.id, `commons-${was}`);
  assert.match(nameFor(root, "tide", p, [2]), /^slide-3[a-z]$/); // a new one for the slide goes by the number of its picture
});
test("what was said of words without a source stays with its slide", async () => {
  const w = world();
  await wordsStep.actions.type(w.ctx, { slug: "tide", n: 3, version: w.version(), print: printOf({ kind: "carousel", it: SLIDES }, 3), from: "preview", still: [], "w-title": "Bring a hat", "w-how": "The king was murdered here" });
  const at = () => openOf(w.memory, "tide").flatMap((r) => [...r.at.keys()]), before = at();
  await w.move([1, 3, 2, 4, 5]);
  assert.deepEqual(at(), before.map((n) => (n === 3 ? 2 : n === 2 ? 3 : n)));
});
test("the text and the photos stay approved, and the slides themselves have to be looked at again", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.ok("words", "photos", "look");
  assert.equal((await w.state()).next, undefined);
  await w.move([1, 3, 2, 4, 5]);
  assert.deepEqual([(await w.state()).approved, (await w.state()).next], [["words", "photos"], "look"]);
  // What was not approved is not by this either.
  const early = world();
  await early.move([1, 3, 2, 4, 5]);
  assert.deepEqual((await early.state()).approved, []);
});
test("an order of a page from before a change, or past the cover or the end, or while something works, moves nothing", async () => {
  const w = world(), file = w.read("topics/tide/carousel.ts");
  await assert.rejects(w.move([1, 3, 2, 4, 5], { version: "older" }), /changed after you opened the page/);
  await assert.rejects(w.move([2, 1, 3, 4, 5]), /The cover stays first and the last slide stays last/);
  await assert.rejects(w.move([1, 2, 3, 5, 4]), /The cover stays first and the last slide stays last/);
  await assert.rejects(w.move([1, 2, 3]), Refused);
  await assert.rejects(putInOrder(w.ctx, "tide", undefined, w.version()), Refused);
  w.memory.changeJob(w.memory.addJob({ kind: "run", what: "Drawing", slug: "tide", input: {} }, w.ctx.now), { state: "going" });
  await assert.rejects(w.move([1, 3, 2, 4, 5]), Refused);
  assert.equal(w.read("topics/tide/carousel.ts"), file);
});
test("a photo that ran over two slides and is now apart is told", async () => {
  const w = world({ look: "photos" });
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-2-3": { ...PHOTO, id: "commons-1" } }));
  w.put("public/tide/photos/slide-2-3.jpg", "x");
  if (!takenOf(w.root, "tide", await postOf(w.root, "tide"))[0].at.includes(3)) assert.fail("the name of a photo over two slides is another one now");
  assert.match((await w.move([1, 2, 4, 3, 5])).say!, /One photo ran over slides that are now apart: 2 and 4/);
  assert.equal((await w.move([1, 2, 4, 3, 5])).say, undefined); // together again
});
test("a design that is made for slides in another order finds them by the number of the picture, and passes its reading", async () => {
  const codes = Object.fromEntries([1, 2, 3].map((n) => [n, `const Slide${n}: Slide = () => null;`])), arts = [1, 3, 2], { text } = assemble("carousel", 3, codes, arts);
  const list = JSON.parse(/const n = (\[[^\]]*\])/.exec(text)![1]) as number[];
  assert.deepEqual(arts.map((art) => list[art - 1]), [1, 2, 3]); // drawn for the place it is at
  assert.deepEqual(await checkDesign(text, "slides.tsx"), []);
  assert.doesNotMatch(assemble("carousel", 3, codes, [1, 2, 3]).text, /const n =/);
});

// ---- the page ----
test("one page holds the slides large, all of them below to choose and to move, and one button for what comes next", async () => {
  const w = world();
  await w.ok("words");
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, `slide ${n}`, -30);
  const html = await w.page("slide=3");
  assert.match(html, /<h1>Slides<\/h1>/);
  assert.match(/<iframe[^>]*>/.exec(html)![0], /class="slide-frame"/);
  assert.ok(html.indexOf("<iframe") < html.indexOf('id="spot-list"'), "the small ones stand below");
  assert.match(html, /data-mover="spot"/);
  // Nothing beside it but two signs, no panel, and no button that orders the slides: they are dragged.
  assert.doesNotMatch(html, /<aside|look\/arrange|Order for me|Move left|Move right/);
  for (const n of [1, 2, 3, 4, 5]) {
    const tools = html.split(`<div class="tools" data-beside="spot-${n}"`)[1].split(/<div class="tools"|<div data-panels/)[0];
    assert.deepEqual([...tools.matchAll(/<summary aria-label="([^"]*)"/g)].map((m) => m[1]), [`Picture of slide ${n}`, `Change of slide ${n}`]);
    assert.equal(/^ hidden/.test(tools), n !== 3, `only those of the slide shown, ${n}`);
  }
  const [mover] = [...html.matchAll(/data-do="look\/order" data-with="([^"]*)"/g)].map((m) => JSON.parse(m[1].replaceAll("&quot;", '"')));
  assert.deepEqual(await w.does("order", { ...mover, n: 3, order: [1, 3, 2, 4, 5] }), { go: "/create/tide/look?slide=2", stay: true });
  assert.equal(barOf(await w.page()), "The slides changed. Make their pictures again when you are done | Make the pictures again");
});
test("approved slides go on to the final files, and there is no preview of its own", async () => {
  const w = world();
  assert.match(barOf(await w.page()), /^Approve the text first \| Open Research$/);
  assert.doesNotMatch(await w.page(), /look\/(change|design|approve)/); // only the words and the order until then
  await w.ok("words");
  await assert.rejects(w.does("approve", { print: (await w.state()).prints.look }), /./); // never drawn
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, `slide ${n}`, -30);
  assert.equal(barOf(await w.page()), "Ready to approve | Next");
  await assert.rejects(w.does("approve", { print: "older" }), Refused);
  assert.deepEqual(await w.does("approve", { print: (await w.state()).prints.look }), { go: "/create/tide/finish" });
  assert.equal(barOf(await w.page()), "You approved these slides | Next");
  assert.deepEqual((await w.state()).steps, ["words", "look", "finish"]);
});
test("words typed on a slide are saved there, and the text and the photos stay approved", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.agreeAll(); // as with Next in Research
  await w.ok("words", "photos", "look");
  const was = (await loadWords(w.ctx, "tide")).w, late = (n: number, given: object) => wordsStep.actions.type(w.ctx, { slug: "tide", n, version: w.version(), print: printOf(was, n), from: "slides", ...given });
  assert.equal((await late(3, { "w-title": "Bring a hat", "w-how": "Bring one, and the day goes well" })).go, undefined);
  assert.equal((await loadCarousel(w.root, "tide")).slides[2].words.how, "Bring one, and the day goes well");
  assert.deepEqual((await w.state()).approved, ["words", "photos"]);
  await assert.rejects(late(3, { "w-title": "Older", "w-how": "Older" }), /out of date|changed/i);
});

// ---- photos ----
test("another photo is asked for one slide, without those it had, and only with a connected assistant", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.ok("words", "photos");
  await w.move([1, 3, 2, 4, 5]);
  assert.match(paneOf(await w.page(), 2), /data-do="look\/another"[^>]*&quot;old&quot;:&quot;slide-3&quot;/);
  const { job } = await w.does("another", { n: 2, old: "slide-3" }), input = (id: number) => w.memory.job(id)!.input;
  assert.deepEqual([w.memory.job(job!)!.kind, input(job!)], ["pick-photos", { ns: [2], art: 3, not: ["commons-3"] }]);
  // The next time neither of both, also when the slide went elsewhere meanwhile.
  w.memory.changeJob(job!, { state: "done", result: { picked: [{ name: "slide-3a", id: "commons-9", at: [2], why: "x" }], left: [] } });
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-3a": { ...PHOTO, id: "commons-9" } }));
  w.put("public/tide/photos/slide-3a.jpg", "y");
  assert.deepEqual(input((await w.does("another", { n: 2, old: "slide-3a" })).job!).not, ["commons-3", "commons-9"]);
  const off = world({ look: "photos", assistant: "missing" as Connected });
  off.photos(1, 2);
  await off.ok("words");
  await assert.rejects(off.does("another", { n: 2, old: "slide-2" }), /./);
  assert.deepEqual(off.asked, []);
});
test("the job may not hand in a photo the slide had", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  const id = w.memory.addJob({ kind: "pick-photos", what: "Choosing another photo", slug: "tide", input: { ns: [2], art: 2, not: ["commons-2"] } }, w.ctx.now), pick = lookJobs.find((k) => k.name === "pick-photos")!.tools.find((t) => t.name === "pick_photos")!;
  const said = String(await pick.run(w.toolCtx(id) as ToolCtx, pick.input.parse({ picks: [{ at: [2], id: "commons-2", why: "the same" }] })));
  assert.match(said, /commons-2 was there before, and the person wants another/);
});

// ---- typing on the slide ----
test("each slide has hidden fields with its own words and a button that saves them, which look/client-type.ts fills and presses", async () => {
  const w = world(), html = await w.page();
  for (const [i, x] of SLIDES.slides.entries()) {
    const g = html.split(`<div data-types="${i + 1}"`)[1].split("</textarea><div")[0], fields = Object.fromEntries([...`${g}</textarea>`.matchAll(/<textarea name="w-([^"]*)" hidden>([^<]*)<\/textarea>/g)].map((m) => [m[1], m[2]]));
    assert.deepEqual(fields, x.words);
  }
  const sent = JSON.parse(/data-do="words\/type" data-with="([^"]*)"/.exec(html.split('<div data-types="3"')[1])![1].replaceAll("&quot;", '"'));
  assert.deepEqual([sent.n, sent.from, sent.version], [3, "slides", w.version()]);
  await wordsStep.actions.type(w.ctx, { ...sent, "w-title": "Bring a hat", "w-how": "Take one along, and the day goes well" });
  assert.equal((await loadCarousel(w.root, "tide")).slides[2].words.how, "Take one along, and the day goes well");
});
test("a number without a source that is typed on a slide is refused, and the slide stays as it was", async () => {
  const w = world(), file = w.read("topics/tide/carousel.ts");
  await assert.rejects(w.type(3, { "w-title": "Bring a hat", "w-how": "Bring 4,731 hats, and the day goes well" }), /4,731.*has no source/s);
  assert.equal(w.read("topics/tide/carousel.ts"), file);
});
test("a page whose text is being worked on takes nothing that is typed", async () => {
  const w = world();
  w.memory.changeJob(w.memory.addJob({ kind: "run", what: "Drawing", slug: "tide", input: {} }, w.ctx.now), { state: "going" });
  const html = await w.page();
  assert.equal([...html.matchAll(/<button[^>]*data-do="words\/type"[^>]*>/g)].filter((m) => / disabled/.test(m[0])).length, 5);
  assert.match(resetOf(html), / disabled/);
  await assert.rejects(w.type(3, { "w-title": "Bring a hat", "w-how": "Other words, and the day goes well" }), Refused);
});

// ---- Reset ----
test("looking at the page keeps nothing, and Reset is there but can't be pressed until something differs", async () => {
  const w = world();
  assert.match(resetOf(await w.page()), / disabled/);
  assert.ok(!existsSync(join(w.root, ".cache/designs/tide/original")));
  await assert.rejects(w.reset(), /no original of these slides/);
  await w.keep();
  assert.match(resetOf(await w.page()), / disabled/);
  await assert.rejects(w.reset(), /original slides already/);
  await w.move([1, 3, 2, 4, 5]);
  assert.doesNotMatch(resetOf(await w.page()), / disabled/);
});
test("Reset brings back the text, the order, the photos and the design, and what was approved of them", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  const had = ["carousel.ts", "slides.tsx", "photos.json"].map((f) => w.read(`topics/tide/${f}`)), open = w.memory.noSource("tide");
  await w.keep();
  await w.type(3, { "w-title": "Bring a hat", "w-how": "The king was murdered here" });
  await w.move([1, 4, 2, 3, 5]);
  w.put("topics/tide/slides.tsx", "// another design\n");
  w.put("topics/tide/photos.json", JSON.stringify({ ...JSON.parse(had[2]), "slide-2": { ...PHOTO, id: "commons-99" } }));
  w.put("topics/tide/borders.json", "{}"); // there was none
  await w.keep(); // as before every action: what is kept already stays
  assert.deepEqual(await w.reset(), { go: "/create/tide/look" });
  assert.deepEqual(["carousel.ts", "slides.tsx", "photos.json"].map((f) => w.read(`topics/tide/${f}`)), had);
  assert.ok(!existsSync(join(w.root, "topics/tide/borders.json")));
  assert.deepEqual(w.memory.noSource("tide"), open);
  assert.deepEqual((await w.state()).approved, ["words", "photos"]);
  assert.match(resetOf(await w.page()), / disabled/);
});
test("what is kept by place comes back with the order: pictures, descriptions and edits", async () => {
  const w = world({ look: "photos" }), five = [1, 2, 3, 4, 5];
  w.photos(...five);
  w.put("topics/tide/alts.json", JSON.stringify(Object.fromEntries(five.map((n) => [n, { text: `Shows ${n}`, of: `print ${n}` }]))));
  for (const n of five) w.put(`out/carousels/tide/${n}.jpg`, `slide ${n}`, n);
  await w.keep();
  await w.move([1, 3, 4, 2, 5]);
  assert.equal(w.read("out/carousels/tide/2.jpg"), "slide 3");
  await w.reset();
  for (const n of five) assert.deepEqual([w.read(`out/carousels/tide/${n}.jpg`), altsOf(w.root, "tide")![n].text], [`slide ${n}`, `Shows ${n}`]);
});
test("text that was never approved is not approved by Reset", async () => {
  const w = world();
  await w.keep();
  await w.agreeAll();
  await w.move([1, 3, 2, 4, 5]);
  await w.ok("words");
  await w.reset();
  assert.deepEqual((await w.state()).approved.filter((s) => s === "photos"), []);
  assert.deepEqual(await w.titles(), SLIDES.slides.map((s) => s.words.title));
});
test("Reset changes nothing from an older page, while something works or is paused, or when a photo is gone", async () => {
  const w = world({ look: "photos" }), file = () => w.read("topics/tide/carousel.ts");
  w.photos(1, 2, 3, 4, 5);
  await w.keep();
  await w.move([1, 3, 2, 4, 5]);
  const now = file(), job = w.memory.addJob({ kind: "pick-photos", what: "Choosing photos", slug: "tide", input: { ns: [2] } }, w.ctx.now);
  await assert.rejects(w.does("reset", { print: "older" }), /changed after you opened the page/);
  for (const state of ["going", "paused"] as const) {
    w.memory.changeJob(job, { state });
    await assert.rejects(w.reset(), Refused, state);
  }
  w.memory.changeJob(job, { state: "stopped", settled: true });
  rmSync(join(w.root, "public/tide/photos/slide-4.jpg"));
  await assert.rejects(w.reset(), /a photo that is no longer on this Mac: slide-4\. Nothing was changed/);
  assert.equal(file(), now);
});
test("Reset says so when the design goes too, and a page from before such a change can't undo it", async () => {
  const w = world(), ask = (html: string) => /data-ask="([^"]*)"/.exec(resetOf(html))![1];
  await w.keep();
  await w.move([1, 3, 2, 4, 5]);
  const old = JSON.parse(/data-with="([^"]*)"/.exec(resetOf(await w.page()))![1].replaceAll("&quot;", '"'));
  assert.match(ask(await w.page()), /^Your changes to the text, the order and the photos are undone/);
  w.put("topics/tide/slides.tsx", "// darker\n");
  assert.match(ask(await w.page()), /^Your changes to the design, the text, the order and the photos are undone/);
  await assert.rejects(w.does("reset", old), /changed after you opened the page/);
  assert.equal(w.read("topics/tide/slides.tsx"), "// darker\n");
});
test("Reset never puts a credit beside another picture, and a No that was given since still holds", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  await w.keep();
  await w.move([1, 3, 2, 4, 5]);
  w.put("public/tide/photos/slide-2.jpg", "another picture");
  await assert.rejects(w.reset(), /a photo that was replaced since: slide-2\. Nothing was changed/);
  w.put("public/tide/photos/slide-2.jpg", "photo 2");
  w.memory.keepNoSource("tide", [{ text: "Take the train, and the day goes well", why: SAID_NO }, { text: "Gone by now", why: SAID_NO }]);
  await w.reset();
  assert.deepEqual(w.memory.noSource("tide").filter((l) => l.why === SAID_NO).map((l) => [l.text, l.agreed]), [["Take the train, and the day goes well", false]]);
  assert.ok(!(await w.state()).approved.includes("words"));
});
test("a wholly new design is a new original, and the one before it is not gone back to", async () => {
  const w = world();
  await w.keep();
  await w.move([1, 3, 2, 4, 5]);
  const id = w.memory.addJob({ kind: "design", what: "Designing", slug: "tide", input: {} }, w.ctx.now);
  w.memory.changeJob(id, { state: "going" });
  w.put("topics/tide/slides.tsx", "// half");
  await w.keep(); // half of it is never kept
  w.put("topics/tide/slides.tsx", "// new design\n");
  w.memory.changeJob(id, { state: "done", result: {}, settled: true });
  assert.match(resetOf(await w.page()), / disabled/);
  await w.keep();
  await w.move([1, 2, 4, 3, 5]);
  await w.reset();
  assert.deepEqual([w.read("topics/tide/slides.tsx"), await w.titles()], ["// new design\n", ["The south coast", "Bring a hat", "Take the train", "Go early", "Eat by the sea"]]);
});

// ---- what came from Preview ----
test("a photo that was swapped is put in with one press, which agrees to that photo and has it drawn", async () => {
  const w = world({ kind: "carousel", look: "photos", carousel: SLIDES }), photo = { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false };
  const design = `const NAME = "slide-1";\n`;
  for (const [f, body] of [["topics/tide/slides.tsx", design], ["topics/tide/photos.json", JSON.stringify({ "slide-1": photo })], ["public/tide/photos/slide-1.jpg", "x"]]) w.put(f, body);
  await w.ok("words", "photos");
  assert.doesNotMatch(await w.page(), /Update the slides/);
  // As photos.ts leaves it: the new one under a name of its own, and the old one off the list.
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-1a": { ...photo, id: "commons-2" } }));
  w.put("public/tide/photos/slide-1a.jpg", "y");
  assert.match(await w.page(), /Your new photo is not on the slides yet.*data-do="look\/put"/s);
  await assert.rejects(async () => lookStep.actions.put(w.ctx, { slug: "tide", print: "older" }), Refused);
  const r = await lookStep.actions.put(w.ctx, { slug: "tide", print: (await w.state()).prints.photos });
  assert.deepEqual([typeof r.job, r.go, (await w.state()).approved], ["number", undefined, ["words", "photos"]]);
  assert.match(readFileSync(join(w.root, "topics/tide/slides.tsx"), "utf8"), /"slide-1a"/);
});

test("what each slide of photos shows is asked for beside it, once it is drawn", async () => {
  const w = world({ kind: "carousel", look: "photos", carousel: SLIDES });
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-1": { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false } }));
  w.put("public/tide/photos/slide-1.jpg", "x");
  await w.ok("words", "photos");
  assert.doesNotMatch(await w.page(), /look\/describe|look\/tell/);
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, n]));
  const html = await w.page();
  assert.equal(html.match(/data-do="look\/describe"/g)?.length, 5);
  assert.match(html, /data-do="look\/tell"/);
  assert.doesNotMatch(html, /data-do="look\/approve"/);
});

test("photos named by hand can't be tied to a slide, so swapping them is not offered", async () => {
  const photo = { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false };
  const by = async (name: string) => {
    const w = world({ kind: "carousel", look: "photos" });
    w.put("topics/tide/photos.json", JSON.stringify({ [name]: photo }));
    w.put(`public/tide/photos/${name}.jpg`, "x");
    await w.ok("words");
    return w.page();
  };
  const hand = await by("norway"), ours = await by("slide-1");
  assert.match(hand, /can’t tell which photo is on this slide/);
  assert.doesNotMatch(hand, /look\/own|look\/swap/);
  assert.match(ours, /look\/own/);
  assert.doesNotMatch(ours, /can’t tell which photo/);
});

// ---- what goes by the place of a slide, when that changes ----
const WHOLE = { title: SLIDES.title, type: "tips", caption: SLIDES.caption, sources: [], noSource: [] };
const offered = async (w: ReturnType<typeof world>, slides: Carousel["slides"]) => {
  const id = w.memory.addJob({ kind: "change-words", what: "Your change to the whole text", slug: "tide", input: { version: w.version(), how: "own", wish: "another" } }, w.ctx.now);
  w.memory.changeJob(id, { state: "done", result: { part: "all", version: w.version(), given: { ...WHOLE, slides } } });
  return id;
};
const photoOf = async (w: ReturnType<typeof world>) => {
  const p = await postOf(w.root, "tide"), taken = takenOf(w.root, "tide", p);
  return Object.fromEntries((await w.titles()).map((t, i) => [t, taken.find((x) => x.at.includes(i + 1))?.photo.id]));
};
test("a whole new text with a slide more or fewer leaves every slide that stays its picture, in any order before it", async () => {
  const tip = { kind: "tip", words: { title: "Stay for dinner", how: "Stay, and the evening goes well" } } as Carousel["slides"][number], own = { "The south coast": "commons-1", "Take the train": "commons-2", "Bring a hat": "commons-3", "Go early": "commons-4", "Eat by the sea": "commons-5" };
  for (const order of [[1, 2, 3, 4, 5], [1, 4, 2, 3, 5], [1, 3, 4, 2, 5]]) {
    const w = world({ look: "photos" });
    w.photos(1, 2, 3, 4, 5);
    if (order[1] !== 2) await w.move(order);
    const now = (await loadCarousel(w.root, "tide")).slides.map(({ art: _, ...s }) => s);
    await wordsStep.actions.use(w.ctx, { slug: "tide", job: await offered(w, [...now.slice(0, 4), tip, now[4]]) });
    assert.deepEqual(await photoOf(w), { ...own, "Stay for dinner": undefined }, `one more, after ${order}`);
    const more = (await loadCarousel(w.root, "tide")).slides;
    assert.deepEqual(artsOf(more), [...order.slice(0, 4), 6, 5]);
    assert.ok(!checkCarousel({ ...SLIDES, slides: more }, TODAY).problems.some((p) => /picture of their own/.test(p)));
    // One fewer, and one of those that stay is worded anew: it keeps the picture that comes next to the one before it.
    const last = more[3].words.title, left = more.map(({ art: _, ...s }) => s).filter((_, i) => i !== 1).map((s) => (s.words.title === last ? { ...s, words: { ...s.words, how: "Said in another way, and it goes well" } } : s));
    await wordsStep.actions.use(w.ctx, { slug: "tide", job: await offered(w, left) });
    const gone = SLIDES.slides[order[1] - 1].words.title, { [gone as keyof typeof own]: _, ...rest } = own, stay = { ...rest, "Stay for dinner": undefined };
    assert.deepEqual(await photoOf(w), stay, `fewer, after ${order}`);
    // They can change places again with a number unused, and a design made now finds all of them.
    await w.move([1, 3, 2, 4, 5]);
    assert.deepEqual(await photoOf(w), stay);
    const p = await postOf(w.root, "tide");
    assert.ok(p.kind === "carousel" && artsOf(p.it.slides).join() === p.arts.join());
    const code = assemble("carousel", 5, { 0: "", 1: "const Slide1 = () => <b>1</b>;", 2: "const Slide2 = () => <b>2</b>;", 3: "const Slide3 = () => <b>3</b>;", 4: "const Slide4 = () => <b>4</b>;", 5: "const Slide5 = () => <b>5</b>;" }, p.arts).text, table = JSON.parse(/const n = (\[[^\]]*\])/.exec(code)![1]) as number[];
    assert.deepEqual(p.arts.map((a) => table[a - 1]), [1, 2, 3, 4, 5]);
  }
});
test("work that broke off and goes by the old places is closed by a move, and one that is paused stops it", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  const add = (kind: string, what: string, input: object, state: "paused" | "stopped" | "failed") => { const id = w.memory.addJob({ kind, what, slug: "tide", input: input as Record<string, unknown> }, w.ctx.now); w.memory.changeJob(id, { state }); return id; };
  const paused = add("pick-photos", "Choosing photos", { ns: [2] }, "paused"), file = w.read("topics/tide/carousel.ts");
  await assert.rejects(w.move([1, 3, 2, 4, 5]), /“Choosing photos” is paused\. Let it finish or stop it first/);
  assert.equal(w.read("topics/tide/carousel.ts"), file);
  w.memory.changeJob(paused, { state: "stopped" });
  const old = [paused, add("change-look", "Changing", { n: 2, wish: "red" }, "failed"), add("run", "Finding photos", { steps: [["photos"]], then: { kind: "pick-photos", what: "x", input: { ns: [2] } } }, "stopped"), add("design", "Designing", {}, "stopped")];
  const stays = [add("change-look", "Changing", { n: 0, wish: "darker" }, "failed"), add("run", "Drawing", { steps: [["draw"]] }, "failed")];
  assert.match((await w.move([1, 3, 2, 4, 5])).say!, /What was not finished before is closed/);
  for (const id of old) assert.deepEqual([w.memory.job(id)!.state, w.memory.job(id)!.settled, /changed places/.test(w.memory.job(id)!.why!)], ["stopped", true, true], w.memory.job(id)!.what);
  for (const id of stays) assert.ok(!w.memory.job(id)!.settled, w.memory.job(id)!.what);
});
test("words the fact check doubts are not approved by typing them on a slide, nor in a preview", async () => {
  for (const from of ["slides", "preview"]) {
    const w = world(), now = async () => (await loadWords(w.ctx, "tide")).w;
    await w.agreeAll();
    const id = w.memory.addJob({ kind: CHECK, what: "check", slug: "tide", input: {} }, w.ctx.now);
    w.memory.changeJob(id, { state: "done", result: { lines: [{ key: keyOf(await now(), 3), cleared: [], why: "The page says the opposite" }], left: [] } });
    const next = async () => wordsStep.actions.approve(w.ctx, { slug: "tide", print: (await w.state()).prints.words }), type = async (how: string, where: string) => wordsStep.actions.type(w.ctx, { slug: "tide", n: 3, version: w.version(), print: printOf(await now(), 3), from: where, still: ["nofact"], "w-title": "Bring a hat", "w-how": how });
    await assert.rejects(next(), /The page says the opposite/);
    await type("Bring one along, the day goes well", "list");
    await next();
    assert.deepEqual((await w.state()).approved, ["words"]);
    const r = await type("Bring a hat, and the day goes well", from);
    assert.deepEqual([r.go, r.say!.includes("The fact check found something that may be wrong"), (await w.state()).approved], [from === "slides" ? undefined : "/create/tide/words", true, []], `${from}: ${r.say}`);
    await assert.rejects(next(), /The page says the opposite/);
  }
});
test("a photo over two slides that is turned round is told", async () => {
  const w = world({ look: "photos" });
  await w.ok("words");
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-2-3": { ...PHOTO, id: "commons-1" } }));
  w.put("public/tide/photos/slide-2-3.jpg", "x");
  assert.match((await w.move([1, 3, 2, 4, 5])).say!, /The photo over slides 2 and 3 is now the wrong way round/);
});
test("a page from before a move can't ask something of another slide", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  const sent = (name: string, html: string) => [...html.matchAll(new RegExp(`data-do="look/${name}" data-with="([^"]*)"`, "g"))].map((m) => JSON.parse(m[1].replaceAll("&quot;", '"')) as Record<string, unknown>);
  const page = await w.page(), old = paneOf(page, 2), moved = paneOf(page, 3), all = await w.page("show=photos");
  await w.move([1, 3, 2, 4, 5]);
  const asks: [string, Record<string, unknown>][] = [["change", { ...sent("change", old)[0], wish: "red" }], ["search", { ...sent("search", all).find((x) => x.n === 2), words: "train" }], ["own", { ...sent("own", old)[0], path: "/x.jpg" }], ["another", sent("another", moved)[0]]];
  for (const [name, given] of asks) {
    assert.ok(typeof given.art === "number", name);
    await assert.rejects(w.does(name, given), /The slides changed after you opened the page/, name);
  }
  assert.ok((await w.does("change", { ...sent("change", paneOf(await w.page(), 2))[0], wish: "red" })).job);
});
test("no job can begin between the last look at what works and the move", async () => {
  const w = world(), was = w.memory.usedBy.bind(w.memory), file = w.read("topics/tide/carousel.ts");
  await w.ok("words");
  let n = 0, when = "";
  w.memory.usedBy = (s: string) => { const r = was(s); if (!n++) queueMicrotask(() => { when = w.read("topics/tide/carousel.ts"); w.memory.changeJob(w.memory.addJob({ kind: "design", what: "x", slug: "tide", input: {} }, w.ctx.now), { state: "going" }); }); return r; };
  await w.move([1, 3, 2, 4, 5]);
  // Between the question whether something works and the writing nothing can begin: whatever comes next finds the slides moved.
  assert.notEqual(when, "");
  assert.notEqual(when, file);
});
test("a list of searches that can't be read stops a move before anything has changed", async () => {
  const w = world({ look: "photos" }), file = w.read("topics/tide/carousel.ts");
  w.photos(1, 2, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  w.put(".cache/designs/tide/searches.json", '{"2":["a"');
  await assert.rejects(w.move([1, 3, 2, 4, 5]));
  assert.equal(w.read("topics/tide/carousel.ts"), file);
  assert.deepEqual((await w.state()).approved, ["words", "photos"]);
});
test("a whole new text that waits for an answer is not lost by a move", async () => {
  const w = world();
  await w.ok("words");
  const id = await offered(w, SLIDES.slides);
  await assert.rejects(w.move([1, 3, 2, 4, 5]), /A whole new text waits for your answer\. Accept or discard it in Research first/);
  w.memory.changeJob(id, { settled: true });
  await w.move([1, 3, 2, 4, 5]);
});
test("what is said of a slide goes along with it, or is over", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  await w.agreeAll();
  await w.ok("words", "photos");
  const { job } = await w.does("another", { n: 2, old: "slide-2" }), on = async (says: string) => { const html = await w.page(); return [1, 2, 3, 4, 5].filter((n) => paneOf(html, n).includes(says)); };
  w.memory.changeJob(job!, { state: "done", result: { picked: [], left: [{ n: 2, why: "Nothing better of the train" }] } });
  assert.deepEqual(await on("Nothing better of the train"), [2]);
  await w.move([1, 3, 2, 4, 5]);
  assert.deepEqual(await on("Nothing better of the train"), [3]);
  // What the last change reports goes by the places there were.
  const report = w.memory.addJob({ kind: "change-look", what: "Changing", slug: "tide", input: { n: 2, wish: "red" } }, w.ctx.now);
  w.memory.changeJob(report, { state: "done", result: { note: "Slide 2 is red now.", rounds: 1, left: [] } });
  await w.move([1, 3, 2, 4, 5]);
  assert.ok(w.memory.job(report)!.settled);
  // Another photo that failed says so, and can be gone on with.
  const failed = (await w.does("another", { n: 2, old: "slide-2" })).job!;
  w.memory.changeJob(failed, { state: "failed", why: "The connection broke" });
  assert.match(await w.page(), /The connection broke/);
});
test("a photo of the person's own is replaced by hand, and the assistant is not asked for another", async () => {
  const w = world({ look: "photos" });
  w.photos(1, 2, 3, 4, 5);
  const list = JSON.parse(w.read("topics/tide/photos.json"));
  w.put("topics/tide/photos.json", JSON.stringify({ ...list, "slide-2": { ...list["slide-2"], id: "own-1", from: "own" } }));
  await w.agreeAll();
  await w.ok("words", "photos");
  const html = await w.page();
  assert.doesNotMatch(paneOf(html, 2), /New photo/);
  assert.match(paneOf(html, 2), /Use your own/);
  assert.match(paneOf(html, 3), /New photo/);
  await assert.rejects(w.does("another", { n: 2, old: "slide-2" }), /This is your own photo/);
  assert.deepEqual(w.asked, []);
});
test("a session that knew slides by other numbers is told when they are back in their places", async () => {
  const w = world(), ask = async (seen?: object) => {
    const id = w.memory.addJob({ kind: "change-look", what: "x", slug: "tide", input: { n: 2, wish: "red" } }, w.ctx.now), { ask: said } = await lookJobs.find((k) => k.name === "change-look")!.prompt(w.toolCtx(id), seen as never);
    w.memory.changeJob(id, { state: "done", settled: true });
    return said;
  };
  await w.ok("words");
  assert.doesNotMatch(await ask(), /gets (as )?n /);
  await w.move([1, 3, 2, 4, 5]);
  assert.match(await ask({}), /slide 2 gets n 3, slide 3 gets n 2/);
  await w.move([1, 3, 2, 4, 5]);
  assert.match(await ask({}), /Every slide gets as n its place now/);
});
