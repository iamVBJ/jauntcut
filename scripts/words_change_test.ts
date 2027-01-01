// Changing one text of the Research step: only a part of it, from what is typed and not saved, saving it with a question
// about what stood behind the old words, and all that while other lines are being rewritten.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Carousel, Slide } from "../src/carousel/schema";
import type { Language } from "../src/language";
import type { Story } from "../src/story/schema";
import { appServer } from "./app";
import { checkCarousel } from "./carousel-rules";
import { Memory } from "./memory";
import { makeRunner } from "./runner";
import { checkScript } from "./script-rules";
import { loadCarousel, loadStory, saveCarousel, saveStory } from "./wizard/files";
import { stateOf } from "./wizard/state";
import { sweepingIn, sweepsAt } from "./wizard/sweeping";
import { setUp } from "./wizard/testing";
import type { JobRecord, JobTool, Refused, Reply } from "./wizard/types";
import { wordsStep } from "./wizard/words";
import { wordsJobs } from "./wizard/words-jobs";
import { HEARD, loadWords, openAfter, openOf, putIn, resultOf, SAID_NO, sweptOf, toldOf } from "./wizard/words-keep";
import { behindIn, fits, flat, inPart, judge, kept, lacking, lineOf, NO_MISTAKES, ONE, onlyMoved, type Part, printOf, putOne, respace, type Words } from "./wizard/words-shape";
import { leansOn, sayAgain, spokenPairs, typed } from "./wizard/words-type";
import { stillWrong } from "./wizard/words-view";
import { placeOf } from "./wizard/words-voice";

const S = "the-lost-wave", TODAY = "2026-12-30", A = "https://www.example.org/wave", B = "https://museum.example.com/trees", C = "https://sea.example.net/speed";
const LINES: Story["lines"] = [
  { caption: "Japan solved an American earthquake nearly three hundred years later.", say: "[intrigued] Japan solved an American earthquake, nearly three hundred years later." },
  { caption: "In January 1700, near midnight, the sea ran into villages on the coast of Japan.", say: "[softly] In January seventeen hundred, near midnight, the sea ran into villages on the coast of Japan." },
  { caption: "A headman wrote that nobody was hurt, and that nobody had felt an earthquake.", stay: true },
  { caption: "A great wave needs a cause, and here there was none that anybody could name." },
  { caption: "The first clue stood across the Pacific: whole forests of dead cedars, upright in salt marsh." },
  { caption: "They had been healthy to the end, and then the ground dropped and the sea came in.", stay: true },
  { caption: "Under that coast one plate of the Earth slides beneath another, and they stick for centuries." },
  { caption: "When they slip, the shore drops, the sea floor buckles, and a wave sets off across the ocean.", stay: true },
  { caption: "But which night was it? The dead wood said only that it was around the year 1700." },
  { caption: "In 1996, researchers in Japan went back to the old records of that strange wave." },
  { caption: "They counted back the ten hours it takes a wave to cross the whole ocean.", stay: true },
  { caption: "So the earthquake struck on the evening of 26 January, and at last it had a date." },
  { caption: "Will it happen again? Yes, though nobody can say in which year it will come." },
  { caption: "America had the drowned trees, and Japan had the date.", say: "[warmly] America had the drowned trees, and Japan had the date." },
];
const QUESTIONS: NonNullable<Story["questions"]> = [
  { ask: "What happened in Japan?", answer: "the sea ran into villages" }, { ask: "Why was it strange?", answer: "nobody had felt an earthquake" },
  { ask: "What was found in America?", answer: "whole forests of dead cedars" }, { ask: "What causes such a wave?", answer: "the sea floor buckles" },
  { ask: "How did they find the day?", answer: "They counted back the ten hours" }, { ask: "When is the next one?", leftOpen: "nobody can know the year" },
];
const SOURCES: Story["sources"] = [
  { claim: "What the page says", url: A, backs: ["nearly three hundred years later", "In January 1700, near midnight", "nobody was hurt", "nobody had felt an earthquake", "In 1996, researchers in Japan", "the ten hours it takes a wave", "the evening of 26 January", "Yes, though nobody can say in which year"] },
  { claim: "The trees died in 1700, 40 kilometres of them", url: B, backs: ["whole forests of dead cedars", "the ground dropped and the sea came in", "one plate of the Earth slides beneath another", "When they slip, the shore drops", "around the year 1700"] },
];
const story = (more: Partial<Story> = {}): Story => ({ slug: S, title: "The wave with no earthquake", voice: { id: "v", name: "Sarah" }, map: [20, -60, 379, 84], lines: LINES, questions: QUESTIONS, sources: SOURCES, ...more });
const withLine = (n: number, line: Story["lines"][number]) => LINES.map((l, i) => (i === n - 1 ? line : l));
const carousel = (more: Partial<Carousel> = {}): Carousel => ({
  slug: S, title: "Malaysia needs a visa again", type: "tips",
  slides: [
    { kind: "cover", alt: "A closed door in an old street", words: { title: "Malaysia needs a visa again" } },
    { kind: "tip", alt: "A calendar on a wall", words: { title: "Ask in time", apply: "Apply 14 days before you fly." }, pins: [{ name: "Kuala Lumpur", at: [101.7, 3.1] }], passport: "For Indian passports" },
    { kind: "tip", alt: "Papers on a table", words: { title: "Have your papers ready", photo: "A photo from a studio" } },
    { kind: "tip", alt: "A price board", words: { title: "Know the price", fee: "The visa costs RM 50 for each person." } },
    { kind: "summary", alt: "An open door", words: { title: "Save this for your trip" } },
  ],
  caption: "Going with somone? Send them this.\n\nEvery office is shut on Sunday.\n\n#malaysia #travel",
  facts: [{ url: A, backs: ["Malaysia needs a visa again", "Apply 14 days before you fly", "For Indian passports", "Every office is shut on Sunday"], checked: TODAY }, { url: B, backs: ["The visa costs RM 50 for each person"], checked: TODAY }],
  ...more,
});

type Kit = ReturnType<typeof setUp>;
const begin = (it: Story | Carousel = story(), o: Parameters<typeof setUp>[0] = {}) => {
  const kit = setUp(o);
  mkdirSync(join(kit.root, "topics", S), { recursive: true });
  if ("lines" in it) saveStory(kit.root, S, it);
  else saveCarousel(kit.root, S, it);
  return kit;
};
const press = (kit: Kit, name: string, body: Record<string, unknown> = {}): Promise<Reply> => wordsStep.actions[name](kit.ctx, { slug: S, ...body });
const now = (kit: Kit) => loadWords(kit.ctx, S);
const lines = async (kit: Kit) => (await loadStory(kit.root, S)).lines;
const partOf = (text: string, was: string, which = 1, at = "caption"): Part => {
  let from = -1;
  for (let i = 0; i < which; i++) from = text.indexOf(was, from + 1);
  assert.ok(from >= 0, was);
  return { at, from, to: from + was.length, was };
};
const ask = async (kit: Kit, n: number, how: string, more: Record<string, unknown> = {}) => (await press(kit, "line", { n, how, print: printOf((await now(kit)).w, n), ...more })).job!;
const hand = async (kit: Kit, job: number, given: unknown, name = "propose_line", opened: string[] = [A, B]) => {
  opened.forEach((url) => kit.memory.addOpened(job, url, TODAY));
  return (await (wordsJobs[2].tools.find((x) => x.name === name) as JobTool).run(kit.toolCtx(job), given as never)) as string;
};
const done = (kit: Kit, job: number) => {
  assert.equal(wordsJobs[2].done!(kit.memory.job(job)!.result), undefined);
  kit.memory.changeJob(job, { state: "done" });
};
const told = async (kit: Kit, job: number) => (await wordsJobs[2].prompt(kit.toolCtx(job))).ask;
const save = async (kit: Kit, n: number, body: Record<string, unknown>) => {
  const { w, version } = await now(kit);
  return press(kit, "type", { n, print: printOf(w, n), version, from: "list", still: [], gone: [], ...body });
};
const refused = (what: Promise<unknown>, says: RegExp | string) => assert.rejects(what, (e: Error) => {
  assert.equal(e.constructor.name, "Refused", String(e.stack));
  if (typeof says === "string") assert.equal(e.message, says);
  else assert.match(e.message, says);
  return true;
});

test("what stands in for a good script and good slides really passes the checks", () => {
  assert.deepEqual(checkScript(story()).problems, []);
  assert.deepEqual(checkCarousel(carousel(), TODAY).problems, []);
});

// ---- the voice ----
test("how a name or a number is spoken is read from the line, and other words for the same thing are not", () => {
  assert.deepEqual(spokenPairs("In January 1700, near midnight.", "[softly] In January seventeen hundred, near midnight."), [["1700", "seventeen hundred"]]);
  assert.deepEqual(spokenPairs("The Huu-ay-aht remember it.", "The [slowly] Hoo-ay-aht remember it."), [["Huu-ay-aht", "Hoo-ay-aht"]]);
  assert.deepEqual(spokenPairs("Huu-ay-aht people remember 1700 and 1964.", "Hoo-ay-aht people remember seventeen hundred and nineteen sixty-four."), [["Huu-ay-aht", "Hoo-ay-aht"], ["1700", "seventeen hundred"], ["1964", "nineteen sixty-four"]]);
  assert.deepEqual(spokenPairs("In 1840, Said moved.", "In eighteen forty, Saeed moved."), [["1840", "eighteen forty"], ["Said", "Saeed"]]);
  assert.deepEqual(spokenPairs("On the evening of 26 January it came.", "On the evening of the twenty-sixth of January it came."), [["26 January", "the twenty-sixth of January"]]);
  assert.deepEqual(spokenPairs("They asked Dr. Atwater about it.", "They asked Doctor Atwater about it."), [["Dr.", "Doctor"]]);
  assert.deepEqual(spokenPairs("The list of UNESCO has it.", "The list of the United Nations has it."), [["UNESCO", "the United Nations"]]);
  assert.deepEqual(spokenPairs("यह 1700 में हुआ।", "यह सत्रह सौ में हुआ।"), [["1700", "सत्रह सौ"]]);
  assert.deepEqual(spokenPairs("They gave it a date.", "Together they gave the wave its date."), []);
  assert.deepEqual(spokenPairs("Healthy trees died.", "Strong trees died."), []);
  assert.deepEqual(spokenPairs("The same.", "[warmly] The same."), []);
});

test("the voice keeps its tone and its readings where those words are still there, and nothing else", () => {
  const old = { caption: "In January 1700, near midnight, the Huu-ay-aht slept.", say: "[softly] In January seventeen hundred, near midnight, the Hoo-ay-aht slept." };
  assert.equal(sayAgain(old, old.caption), old.say);
  assert.equal(sayAgain(old, "The Huu-ay-aht slept that night in 1700."), "[softly] The Hoo-ay-aht slept that night in seventeen hundred.");
  assert.equal(sayAgain(old, "They slept."), "[softly] They slept.");
  assert.equal(sayAgain(old, "The Huu-ay-aht’s houses, the Huu-ay-ahts"), "[softly] The Hoo-ay-aht’s houses, the Huu-ay-ahts"); // another word is not that name
  for (const other of ["It cost 1,700 yen.", "It cost $1700 then.", "It was 17001 of them.", "It was 1700.5 of them.", "About 1700% more."]) assert.equal(sayAgain(old, other), `[softly] ${other}`);
  assert.equal(sayAgain({ caption: "It has no tone." }, "Nor has this."), undefined);
  assert.equal(sayAgain({ caption: "It says 1700.", say: "It says seventeen hundred." }, "It says nothing."), undefined); // just the caption
  assert.equal(sayAgain({ caption: "On 26 January it came.", say: "On the twenty-sixth of January it came." }, "It killed 26 people."), undefined);
  assert.equal(sayAgain({ caption: "One. Two in 1700.", say: "[softly] One. [pause] Two in seventeen hundred." }, "Two in 1700. One."), "[softly] Two in seventeen hundred. One.");
  assert.equal(sayAgain({ caption: "1700 and 1700", say: "seventeen hundred and seventeen hundred" }, "Not 1700, nor 1700."), "Not seventeen hundred, nor seventeen hundred.");
  assert.equal(sayAgain({ caption: "यह 1700 में हुआ।", say: "[धीरे] यह सत्रह सौ में हुआ।" }, "1700 में यह हुआ।"), "[धीरे] सत्रह सौ में यह हुआ।");
  assert.equal(sayAgain({ caption: "Cafe\u0301 Rene\u0301 in 1700.", say: "Cafe\u0301 Ruh-nay in seventeen hundred." }, "The Café René."), "The Café Ruh-nay."); // however the letters are stored
});

// ---- parts of a text ----
test("only what stands in the place of the part may change, also when the same word is there twice", () => {
  const text = LINES[2].caption, first = partOf(text, "nobody"), second = partOf(text, "nobody", 2);
  assert.notEqual(first.from, second.from);
  const now2 = "A headman wrote that nobody was hurt, and that few had felt an earthquake.", now1 = "A headman wrote that few were hurt, and that nobody had felt an earthquake.";
  assert.deepEqual(inPart(text, second, now2), { mid: "few", text: now2 });
  assert.equal(inPart(text, first, now2), undefined); // it is the other one that changed
  assert.equal(inPart(text, first, now1), undefined); // "was" became "were", which is outside
  assert.equal(inPart(text, second, now2.replace("hurt,", "hurt")), undefined);
  assert.equal(inPart(text, second, now2.replace("A headman", "a headman")), undefined);
  assert.deepEqual(inPart(text, second, text), { mid: "nobody", text });
  assert.equal(inPart("no no no", { from: 3, to: 5 }, "no maybe no")?.mid, "maybe");
  assert.equal(inPart("no no no", { from: 3, to: 5 }, "maybe no no"), undefined);
});

test("a part that is taken out takes one space with it, and glues no two words", () => {
  const text = "It was really old.", p = partOf(text, "really");
  assert.deepEqual(inPart(text, p, "It was old."), { mid: "", text: "It was old." });
  assert.equal(inPart(text, p, "It wasold."), undefined);
  assert.equal(inPart(text, p, "It wasvery old."), undefined);
  assert.equal(inPart(text, partOf(text, "old"), "It was really.")?.text, "It was really.");
  assert.equal(inPart(text, partOf(text, "It"), "was really old.")?.text, "was really old.");
  assert.equal(inPart("One.\n\nTwo two.\n\n#a", partOf("One.\n\nTwo two.\n\n#a", "Two two."), "One.\n\nThree.\r\n\r\n#a", kept)?.text, "One.\n\nThree.\n\n#a");
  assert.equal(inPart("One.\n\nTwo.\n\n#a", partOf("One.\n\nTwo.\n\n#a", "Two."), "One. Three. #a", kept), undefined); // the empty lines of a caption are not ours to take
});

test("in Hindi and Marathi a part never cuts a letter from its sign, and changes no letter beside it", () => {
  const text = "किसी को भी भूकंप महसूस नहीं हुआ, किसी को भी नहीं।", part = partOf(text, "किसी को भी नहीं");
  assert.ok(fits(part, text));
  assert.deepEqual(inPart(text, part, "किसी को भी भूकंप महसूस नहीं हुआ, शायद कुछ को।"), { mid: "शायद कुछ को", text: "किसी को भी भूकंप महसूस नहीं हुआ, शायद कुछ को।" });
  assert.equal(inPart(text, part, "किसीं को भी भूकंप महसूस नहीं हुआ, शायद कुछ को।"), undefined);
  assert.equal(fits({ at: "caption", from: 0, to: 1, was: "क" }, text), false); // क of कि
  assert.equal(fits({ at: "caption", from: 1, to: 4, was: text.slice(1, 4) }, text), false); // begins with a sign
  assert.equal(inPart("कमल", { from: 1, to: 3 }, "किमल"), undefined); // a sign put on the letter before it
  assert.equal(fits({ at: "caption", from: 0, to: 1, was: "e" }, "e\u0301t"), false);
  assert.equal(fits({ at: "caption", from: 1, to: 3, was: "😀".slice(1) + "a" }, "😀ab"), false);
});

test("text that is stored with its letters in pieces keeps them, and a sweeping word in it is found where it stands", () => {
  const old = "Cafe\u0301 owners say nobody  came to the cafe\u0301.", part = partOf(old, "nobody"), typedText = "Café owners say few came to the café.";
  assert.deepEqual(inPart(old, part, typedText), { mid: "few", text: old.replace("nobody", "few") });
  for (const t of [old, old.normalize("NFC"), LINES[2].caption]) for (const s of sweepsAt(t)) assert.equal(t.slice(s.from, s.to).toLowerCase(), "nobody");
  assert.deepEqual(sweepsAt(LINES[2].caption).map((s) => s.from), [partOf(LINES[2].caption, "nobody").from, partOf(LINES[2].caption, "nobody", 2).from]);
  assert.deepEqual(sweepingIn(LINES[2].caption), ["nobody"]); // named once, as before
  const hindi = "यह सड\u093cक सबसे पुरानी है।", [s] = sweepsAt(hindi, "hi");
  assert.equal(hindi.slice(s.from, s.to), "सबसे");
  assert.deepEqual([typedText, old].map((t) => sweepsAt(t).length), [0, 1]);
});

test("the words that took the place of others are found by what stayed around them", () => {
  assert.equal(placeOf("They counted back the ten hours it takes.", "the ten hours", "They counted back the 10 long hours it takes."), "the 10 long hours");
  assert.equal(placeOf("One two three.", "two", "One three."), undefined);
  assert.equal(placeOf("One two three.", "four", "One three."), undefined);
  assert.equal(placeOf("whole forests of dead cedars", "whole forests of dead cedars", "Dead trees."), "Dead trees");
});

// ---- asking for it ----
test("what may be asked: a part that is still there, and typed text that changes nothing outside it", async () => {
  const kit = begin(), text = LINES[2].caption, part = partOf(text, "nobody", 2);
  await refused(ask(kit, 3, "simpler", { part: { ...part, from: part.from + 1 } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { part: { ...part, was: "somebody" } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { part: { ...part, at: "say" } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { part: { ...part, at: "constructor" } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { part: "nobody" }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { part: { at: "caption", from: 0, to: 0, was: "" } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { draft: { say: "x" } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { draft: { caption: 5 } }), /page is out of date/);
  await refused(ask(kit, 3, "simpler", { draft: { caption: "  " } }), /text is empty/);
  await refused(ask(kit, 3, "simpler", { draft: { caption: "a".repeat(5001) } }), /text is too long/);
  await refused(ask(kit, 3, "simpler", { part, draft: { caption: text.replace("headman", "farmer") } }), /You also changed other words/);
  await refused(ask(kit, 3, "simpler", { part, draft: { caption: text.replace("that nobody had", "that had") } }), /text is empty/);
  await refused(ask(kit, 3, "narrow", { part: partOf(text, "headman") }), /No word here says too much/);
  await refused(ask(kit, 3, "own", { part, wish: " " }), /First write what should change/);
  assert.deepEqual(kit.asked, []);
  const job = await ask(kit, 3, "own", { wish: "Say how many", part, draft: { caption: `  ${text.replace("that nobody had", "that  few people had")}\n` } });
  const { w } = await now(kit), input = kit.memory.job(job)!.input;
  assert.deepEqual(input, { n: 3, print: printOf(w, 3), how: "own", wish: "Say how many", part, draft: { caption: text.replace("that nobody had", "that few people had") } });
  assert.deepEqual(ONE.parse(input), input);
  // Typed and put back, or only stored another way, is not typed at all.
  const plain = begin(story({ lines: withLine(4, { caption: "The cafe\u0301 stood empty." }) }));
  assert.equal("draft" in plain.memory.job(await ask(plain, 4, "simpler", { draft: { caption: "The café stood empty. " } }))!.input, false);
  assert.equal(plain.asked.length, 1);
});

test("the assistant is told which of two same words may change, what stands around it, and what was typed", async () => {
  const kit = begin(), part = partOf(LINES[2].caption, "nobody", 2);
  const ask1 = await told(kit, await ask(kit, 3, "narrow", { part }));
  assert.match(ask1, /only these words in caption may change.*"nobody"\. These words stand in it 2 times: it is number 2, and the others stay/s);
  assert.match(ask1, /right before them: "A headman wrote that nobody was hurt, and that "\. Right after them: " had felt an earthquake\."/);
  assert.match(ask1, /It says "nobody", and its source may not say that/);
  const other = begin(), ask2 = await told(other, await ask(other, 3, "shorter", { part, draft: { caption: LINES[2].caption.replace("that nobody had", "that not a single person had") } }));
  assert.match(ask2, /has typed this in its place and has not saved it yet.*not a single person/s);
  assert.match(ask2, /may change, and what is asked below is about them alone: "not a single person"/);
  const third = begin(), ask3 = await told(third, await ask(third, 3, "correct"));
  assert.match(ask3, /No fact, number, tone or meaning changes/);
  assert.ok(ask3.includes(`no others: ${NO_MISTAKES}`));
  assert.doesNotMatch(ask3, /may change, and what is asked below|has typed this/);
  const slide = begin(carousel()), apply = "Apply 14 days before you fly.";
  assert.match(await told(slide, await ask(slide, 2, "simpler", { part: partOf(apply, "before you fly", 1, "apply") })), /only these words in apply may change.*slide, with apply in words and nothing else/s);
});

// ---- handing it in ----
test("with a part, everything else of the line stays letter for letter, and the voice follows by itself", async () => {
  const kit = begin(), text = LINES[1].caption, part = partOf(text, "near midnight");
  const job = await ask(kit, 2, "simpler", { part }), moves = [{ was: "In January 1700, near midnight", now: "In January 1700, late at night" }];
  assert.match(await hand(kit, job, { caption: "In January 1700, late at night, the sea ran into towns on the coast of Japan.", moves }), /only "near midnight" may change.*before it stands "In January 1700, ", after it ", the sea ran/s);
  assert.equal(kit.memory.job(job)!.result, undefined);
  assert.match(await hand(kit, job, { caption: text.replace("near midnight", "late at night"), moves }), /^Taken/);
  done(kit, job);
  const r = resultOf(kit.memory.job(job)!)!;
  assert.ok("part" in r && r.part === "one");
  assert.deepEqual(r.only, part);
  assert.deepEqual(await press(kit, "use", { job }), { go: `/create/${S}/words` });
  assert.deepEqual((await lines(kit))[1], { caption: "In January 1700, late at night, the sea ran into villages on the coast of Japan.", say: "[softly] In January seventeen hundred, late at night, the sea ran into villages on the coast of Japan." });
  assert.deepEqual((await lines(kit)).filter((_, i) => i !== 1), LINES.filter((_, i) => i !== 1));
});

test("a part that a stored result changes no longer fits a line that has changed, nor one that was tampered with", async () => {
  const w: Words = { kind: "story", it: story() }, only = partOf(LINES[3].caption, "great"), given = { caption: LINES[3].caption.replace("great", "big"), sources: [] };
  assert.deepEqual(putOne(w, { n: 4, how: "simpler", only, given }).errors, []);
  assert.match(putOne(w, { n: 4, how: "simpler", only: { ...only, from: 0, to: 5 }, given }).errors[0], /text has changed since then/);
  assert.match(putOne(w, { n: 4, how: "simpler", only, given: { ...given, caption: `${given.caption} Yes.` } }).errors[0], /only "great" may change/);
});

test("on a slide a part leaves the other texts, places, times, passport and picture description", async () => {
  const kit = begin(carousel()), was = carousel().slides[1] as Slide, apply = was.words.apply, job = await ask(kit, 2, "simpler", { part: partOf(apply, "before you fly", 1, "apply") });
  const now2 = "Apply 14 days before the flight.", moves = [{ was: "Apply 14 days before you fly", now: "Apply 14 days before the flight" }], slide = (more: object) => hand(kit, job, { slide: more, moves });
  assert.match(await slide({ words: { title: "In time", apply: now2 } }), /only words of apply may change, so title stays as it is/);
  assert.match(await slide({ words: { apply: now2, extra: "New" } }), /so extra stays/);
  assert.match(await slide({ words: { apply: now2 }, passport: "For all passports", alt: "A clock" }), /so alt, passport stay as they are/);
  assert.match(await slide({ words: { apply: now2 }, pins: [{ name: "Kuala Lumpur", at: [101.8, 3.1] }] }), /so pins stays/);
  assert.match(await slide({ words: { apply: "Apply 15 days before the flight." } }), /only "before you fly" may change/);
  assert.match(await slide({ words: { ...was.words, apply: now2 }, pins: was.pins, passport: was.passport, alt: was.alt }), /^Taken/); // handed in as it is, it is no change
  assert.match(await slide({ words: { apply: now2 } }), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual((await loadCarousel(kit.root, S)).slides[1], { ...was, words: { ...was.words, apply: now2 } });
});

test("shorter counts the letters of the part, or the words, against what was typed", async () => {
  const kit = begin(), part = partOf(LINES[3].caption, "that anybody could name"), noSource = (text: string) => [{ text, why: "No fact" }];
  const job = await ask(kit, 4, "shorter", { part }), four = (x: string) => LINES[3].caption.replace("that anybody could name", x);
  assert.match(await hand(kit, job, { caption: four("which anybody could ever name"), noSource: noSource(four("which anybody could ever name")) }), /it was 23 letters and is now 29/);
  assert.match(await hand(kit, job, { caption: four("that people could name"), noSource: noSource(four("that people could name")) }), /^Taken/); // as many words, fewer letters
  const other = begin(), draft = "A very great wave always comes from somewhere, and here there really was nothing that anybody could name.", second = await ask(other, 4, "shorter", { draft: { caption: draft } });
  const longer = "A great wave needs a cause, and here there was truly none that anybody could name."; // than what is stored, and shorter than what was typed
  assert.match(await hand(other, second, { caption: draft, noSource: noSource(draft) }), /it was 18 words and is now 18/);
  assert.match(await hand(other, second, { caption: longer, noSource: noSource(longer) }), /^Taken/);
});

test("a weaker word: that very one has to go, the same word beside it stays, and no new one comes", async () => {
  const kit = begin(), text = LINES[2].caption, part = partOf(text, "nobody", 2), job = await ask(kit, 3, "narrow", { part, text: "nobody" });
  const give = (x: string, more: object = {}) => hand(kit, job, { caption: text.replace("that nobody had felt an earthquake", `${x} had felt an earthquake`), moves: [{ was: "nobody had felt an earthquake", now: `${x.replace(/^that /, "")} had felt an earthquake` }], ...more });
  assert.match(await give("that almost nobody"), /it still says "nobody"/);
  assert.match(await give("that not everyone in every village"), /now it says "everyone", "every"/);
  assert.match(await give("that few people", { say: `[softly] ${text}` }), /the voice still says "nobody"/);
  assert.match(await give("that few people"), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.equal((await lines(kit))[2].caption, "A headman wrote that nobody was hurt, and that few people had felt an earthquake.");
  // Of what was typed: the word is only there, and not in what is stored.
  const other = begin(), draft = "Every great wave needs a cause, and here there was none that anybody could name.", every = await ask(other, 4, "narrow", { draft: { caption: draft } });
  assert.equal(other.memory.job(every)!.input.text, "Every, none");
  assert.match(await hand(other, every, { caption: draft.replace("needs", "has"), noSource: [{ text: draft.replace("needs", "has"), why: "No fact" }] }), /it still says "every", "none"/);
});

test("a correction changes spelling and nothing else, and what stands behind the words goes with it", async () => {
  const bad = { caption: "The first clue stod across the Pacific: whole forrests of ded cedars, upright in salt marsh." };
  const wrong = story({ lines: withLine(5, bad), questions: QUESTIONS.map((q) => (q.ask === "What was found in America?" ? { ask: q.ask, answer: "whole forrests of ded cedars" } : q)), sources: [SOURCES[0], { ...SOURCES[1], backs: ["whole forrests of ded cedars", ...SOURCES[1].backs!.slice(1)] }] });
  const kit = begin(wrong), job = await ask(kit, 5, "correct");
  assert.match(await hand(kit, job, { caption: bad.caption }), /nothing is changed in it\. If nothing is wrong in it, say with cannot_do exactly: No mistakes found\./);
  assert.match(await hand(kit, job, { caption: "Far away in America people later came upon a swamp full of old dead trees." }), /correct only the spelling/);
  assert.match(await hand(kit, job, { caption: LINES[4].caption.replace("whole", "12 whole") }), /leaves the numbers as they are: they were none and are now 12/);
  assert.match(await hand(kit, job, { caption: LINES[4].caption }, "propose_line", []), /^Taken/); // no page was opened again, and no moves given
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual(await loadStory(kit.root, S), story());
  // A slide with its places: the times and names of its texts are not spelling.
  const slides = begin(carousel()), s = carousel().slides[1] as Slide, two = await ask(slides, 2, "correct");
  assert.match(await hand(slides, two, { slide: { words: { heading: "Ask in time!", apply: s.words.apply } } }), /leaves the names of the texts/);
  assert.match(await hand(slides, two, { slide: { words: { ...s.words, title: "Ask in time!" }, pins: [{ ...s.pins![0], at: [100, 3.1] }] } }), /the places and the times as they are/);
  const cap = begin(carousel()), zero = await ask(cap, 0, "correct"), right = carousel().caption.replace("somone", "someone");
  assert.match(await hand(cap, zero, { caption: right, noSource: [{ text: "Going with someone?", why: "A question" }] }), /^Taken/);
  done(cap, zero);
  await press(cap, "use", { job: zero });
  assert.equal((await loadCarousel(cap.root, S)).caption, right); // with its empty lines
});

test("nothing to correct is said in just those words, and only there", async () => {
  const kit = begin(), job = await ask(kit, 4, "correct");
  await hand(kit, job, { why: "no mistakes found" }, "cannot_do");
  assert.deepEqual(kit.memory.job(job)!.result, { cannot: "No mistakes found." });
  assert.equal(kit.memory.job(job)!.said.at(-1), "No mistakes found");
  const other = begin(), second = await ask(other, 4, "simpler");
  await hand(other, second, { why: "no mistakes found" }, "cannot_do");
  assert.deepEqual(other.memory.job(second)!.result, { cannot: "no mistakes found" });
});

test("what was typed is where it starts, and is checked like any other text", async () => {
  const kit = begin(), draft = "A great wave needs a cause, and 9,000 people looked for it.", job = await ask(kit, 4, "own", { wish: "Find a source for this", draft: { caption: draft } });
  assert.match(await hand(kit, job, {}), /nothing is changed in it/);
  assert.match(await hand(kit, job, { noSource: [{ text: draft, why: "No fact" }] }), /line 4 gives a number without a source/);
  const sources = [{ claim: "9,000 people looked for the cause", url: C, backs: ["9,000 people looked for it"], read: "now" }];
  assert.match(await hand(kit, job, { sources }), /was not opened in this job/);
  assert.match(await hand(kit, job, { sources }, "propose_line", [C]), /^Taken/); // the words as they were typed, with a page behind them
  done(kit, job);
  assert.deepEqual((await lines(kit))[3], LINES[3]);
  await press(kit, "use", { job });
  const s = await loadStory(kit.root, S);
  assert.equal(s.lines[3].caption, draft);
  assert.deepEqual(s.sources.at(-1), { claim: sources[0].claim, url: C, backs: sources[0].backs, checked: TODAY });
  // Its voice goes on from the line that is stored.
  const spoken = begin(), two = await ask(spoken, 2, "own", { wish: "Shorter at the end", draft: { caption: "In January 1700, near midnight, the sea ran into villages all along Japan." } });
  assert.match(await hand(spoken, two, { caption: "In January 1700, near midnight, the sea ran into villages of Japan." }), /^Taken/);
  done(spoken, two);
  await press(spoken, "use", { job: two });
  assert.equal((await lines(spoken))[1].say, "[softly] In January seventeen hundred, near midnight, the sea ran into villages of Japan.");
});

test("a source may be found for words that stay as they are, but only one that something needed", async () => {
  const kit = begin(), wish = "Find a source for what has none in this text. Keep the words as they are if the source says so.", job = await ask(kit, 4, "own", { wish });
  assert.match(await hand(kit, job, {}), /nothing is changed in it/);
  const sources = [{ claim: "Nobody in Japan could name a cause", url: C, backs: ["here there was none that anybody could name"], read: "now" }];
  assert.match(await hand(kit, job, { sources }, "propose_line", [C]), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
  const s = await loadStory(kit.root, S);
  assert.deepEqual([s.lines[3], s.sources.at(-1)?.url], [LINES[3], C]);
  assert.equal(judge((await now(kit)).w, TODAY).alone.some((a) => a.n === 4), false);
  // This line already stands on a source. One more of the same is no change anybody asked for.
  const two = await ask(kit, 5, "own", { wish: "Make it shorter at the end" });
  assert.match(await hand(kit, two, { sources: [{ claim: "Dead cedars stand in the marsh", url: C, backs: ["whole forests of dead cedars"], read: "now" }] }, "propose_line", [C]), /nothing is changed in it/);
});

test("a number without a source gets one, and its words stay", async () => {
  const wide = { caption: "A great wave needs a cause, and 9,000 people looked for it." }, kit = begin(story({ lines: withLine(4, wide) })), job = await ask(kit, 4, "own", { wish: "Find a source for what has none in this text." });
  assert.ok(judge((await now(kit)).w, TODAY).problems.length, "it is a problem now");
  assert.match(await hand(kit, job, { sources: [{ claim: "9,000 people looked for the cause", url: C, backs: ["9,000 people looked for it"], read: "now" }] }, "propose_line", [C]), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual([(await lines(kit))[3], judge((await now(kit)).w, TODAY).problems], [wide, []]);
});

test("a job and a result that an older version wrote are read as they were meant", async () => {
  const kit = begin(), print = printOf((await now(kit)).w, 4), caption = "Every great wave has a cause, and here nobody could name one.";
  const old = kit.memory.addJob({ kind: "change-line", what: "Line 4: make it simpler", slug: S, input: { n: 4, print, how: "simpler" } }, kit.ctx.now);
  assert.equal(lineOf(kit.memory.job(old)!), 4);
  assert.match(await told(kit, old), /Change only this: line 4/);
  assert.match(await hand(kit, old, { caption, noSource: [{ text: caption, why: "No fact" }] }), /^Taken/);
  kit.memory.changeJob(old, { state: "done", result: { part: "one", n: 4, print, how: "simpler", given: { caption, noSource: [{ text: caption, why: "No fact" }], sources: [] } } });
  await press(kit, "use", { job: old });
  assert.equal((await lines(kit))[3].caption, caption);
  // One that can't be understood is about no line, so nothing goes on beside it.
  for (const input of [{}, { n: "4" }, { n: 4, print: "x", how: "delete" }]) assert.equal(lineOf({ kind: "change-line", input }), undefined);
  assert.equal(lineOf({ kind: "write-words", input: { n: 4, print, how: "simpler" } }), undefined);
});

// ---- saving from the list ----
test("words with nothing behind them are saved without a question or a word about it", async () => {
  const kit = begin();
  assert.deepEqual(await save(kit, 4, { caption: "A great wave needs a cause, and here nobody could name one." }), {});
  assert.deepEqual((await lines(kit))[3], { caption: "A great wave needs a cause, and here nobody could name one." });
  assert.equal(kit.memory.noSource(S).find((l) => l.text.startsWith("A great wave"))?.why, "You wrote this yourself");
  await refused(save(kit, 4, { caption: " " }), /can’t be empty/);
  await refused(save(kit, 4, { caption: "a ".repeat(4000) }), /text is too long/);
  await refused(save(kit, 4, { caption: (await lines(kit))[3].caption }), "Not saved. You have not changed anything");
  await refused(save(kit, 4, { caption: "New.", version: "older" }), /This page is out of date\. Copy your text/);
  await refused(save(kit, 4, { caption: "New.", print: "older" }), /This page is out of date\. Copy your text/);
  await refused(save(kit, 40, { caption: "New." }), /This page is out of date/);
});

test("a new number that no note behind the line gives is refused at once, as it was typed", async () => {
  const kit = begin(), before = await loadStory(kit.root, S);
  await refused(save(kit, 11, { caption: "They counted back 9,000 minutes, or six hundred." }), "Not saved. “9,000” and “six hundred” have no source.");
  await refused(save(kit, 11, { caption: "They counted back the ten hours it takes a wave to cross 9,000 kilometres." }), "Not saved. “9,000” has no source."); // the source still stands, and says nothing of it
  await refused(save(kit, 5, { caption: "Whole forests of dead cedars stood there for 41 kilometres." }), "Not saved. “41” has no source.");
  await refused(save(kit, 4, { caption: LINES[3].caption, "voice-4": "own", say: "A great wave killed five hundred here." }), "Not saved. “five hundred” has no source."); // the voice says it too
  await refused(save(kit, 12, { caption: "So the earthquake struck on 27 January, and at last it had a date.", still: [0] }), "Not saved. “27” has no source.");
  await refused(save(kit, 12, { caption: "So the earthquake struck on the twenty-seventh of January, and the third clue had a date." }), "Not saved. “twenty-seventh” has no source."); // "third" is no amount
  const slides = begin(carousel()), apply = async (x: string) => save(slides, 2, { "w-title": "Ask in time", "w-apply": x });
  await refused(apply("Apply 15 days before you fly."), "Not saved. “15” has no source.");
  assert.deepEqual(await loadStory(kit.root, S), before);
  // One the notes do give may come in, and a day may be said another way.
  assert.deepEqual(await save(kit, 5, { caption: "For 40 kilometres stood whole forests of dead cedars, upright in salt marsh." }), {});
  assert.deepEqual(await save(kit, 12, { caption: "So the earthquake struck on the twenty-sixth of January." }), {});
});

test("what stood behind words that were said another way stands behind the new ones, and nothing is asked", async () => {
  const kit = begin(), before = await loadStory(kit.root, S), caption = "The first clue stood across the Pacific: whole woods of dead trees, upright in salt marsh.";
  assert.deepEqual(leansOn({ kind: "story", it: before }, 5).map((l) => l.sort), ["source", "answer"]);
  await refused(save(kit, 5, { caption, gone: [1] }), "Not saved. Your text still has to answer the viewer question “What was found in America?”");
  assert.deepEqual(await loadStory(kit.root, S), before);
  assert.deepEqual(await save(kit, 5, { caption }), {});
  const s = await loadStory(kit.root, S);
  assert.equal(s.lines[4].caption, caption);
  assert.equal(s.sources[1].backs![0], "whole woods of dead trees"); // only what took the place of its own words
  assert.deepEqual(s.questions![2], { ask: "What was found in America?", answer: caption });
  assert.deepEqual(checkScript(s).problems, []);
});

test("only what really lost its words gets new ones", async () => {
  const kit = begin();
  // Line 3 holds two sources and an answer, and only the first of its words changes.
  const behind = async () => leansOn((await now(kit)).w, 3).map((l) => l.was), had = await behind();
  assert.deepEqual(await save(kit, 3, { caption: "A headman wrote that all were safe, and that nobody had felt an earthquake." }), {});
  const has = await behind();
  assert.deepEqual([has.length, had.filter((x) => !has.includes(x))], [had.length, ["nobody was hurt"]]);
  assert.ok(has.some((x) => x.includes("all were safe")), has.join(" | "));
  // Words whose letters were only stored in another way are not gone.
  const old = "The cafe\u0301 stood under whole forests of dead cedars.", pieces = begin(story({ lines: withLine(5, { caption: old }), sources: [SOURCES[0], { ...SOURCES[1], backs: ["The cafe\u0301 stood", ...SOURCES[1].backs!] }] }));
  await refused(save(pieces, 5, { caption: old.normalize("NFC") }), "Not saved. You have not changed anything");
  assert.deepEqual(await save(pieces, 5, { caption: `${old.normalize("NFC")} So it did.` }), {});
  assert.deepEqual((await loadStory(pieces.root, S)).sources[1].backs!.slice(0, 2), ["The cafe\u0301 stood", "whole forests of dead cedars"]); // what nobody typed over stays as it is stored
  assert.equal((await lines(pieces))[4].caption, `${old} So it did.`);
});

test("a source that is said to be gone goes, by name, and takes with it the numbers only it gave", async () => {
  const kit = begin(carousel());
  kit.memory.addPages([{ url: B, day: TODAY, claim: "The fee is RM 50" }]);
  await refused(save(kit, 4, { "w-fee": "It costs RM 50 each.", gone: [0] }), "Not saved. “50” has no source.");
  assert.deepEqual(await save(kit, 4, { "w-fee": "Ask what it costs.", gone: [0] }), { say: "Sources removed: museum.example.com." });
  assert.deepEqual((await loadCarousel(kit.root, S)).facts.map((f) => f.url), [A]);
  // In a video another page behind the same line does not stand in for it.
  const two = begin(story({ sources: [SOURCES[0], { ...SOURCES[1], backs: [...SOURCES[1].backs!, "to cross the whole ocean"] }] })), caption = "They counted ten hours, which it takes a wave to cross the whole ocean.";
  await refused(save(two, 11, { caption, gone: [0] }), "Not saved. “ten” has no source.");
  assert.deepEqual(await save(two, 11, { caption }), {});
});

test("a sound whose words are gone is named, and nothing else is said", async () => {
  const kit = begin(story({ sound: { places: [{ on: "upright in salt marsh", play: "waves" }] } }));
  assert.deepEqual(await save(kit, 5, { caption: "The first clue stood across the Pacific: whole forests of dead cedars." }), { say: "Sounds removed, because their text is gone: waves." });
});

test("a line that answers two questions goes on answering both, each with its own words", async () => {
  const questions = [...QUESTIONS.slice(0, 1), { ask: "When did it come?", answer: "In January 1700" }, ...QUESTIONS.slice(1)], kit = begin(story({ questions }));
  const caption = "One night in January 1700, the sea flooded villages on the coast of Japan.";
  assert.deepEqual(leansOn((await now(kit)).w, 2).map((l) => l.about), ["What the page says", "What happened in Japan?", "When did it come?"]);
  assert.deepEqual(await save(kit, 2, { caption }), {});
  const s = await loadStory(kit.root, S), answers = s.questions!.slice(0, 2).map((q) => ("answer" in q ? q.answer : ""));
  assert.deepEqual(checkScript(s).problems, []);
  assert.ok(answers.every((a) => a && caption.includes(a)), answers.join(" | "));
  assert.equal(s.lines[1].say, "[softly] One night in January seventeen hundred, the sea flooded villages on the coast of Japan.");
});

test("two pages behind one line each go on behind their own words, never behind a number of the other", async () => {
  const kit = begin(story({ lines: withLine(12, { caption: "It struck on the evening of 26 January, and the ground dropped by 2,000 millimetres." }), sources: [SOURCES[0], { claim: "It dropped 2,000 millimetres", url: B, backs: [...SOURCES[1].backs!, "the ground dropped by 2,000 millimetres"] }] }));
  const caption = "It struck on the night of 26 January, and the land fell by 2,000 millimetres.";
  assert.deepEqual(await save(kit, 12, { caption }), {});
  const { sources } = await loadStory(kit.root, S), of = (url: string) => sources.find((s) => s.url === url)!.backs!.filter((b) => caption.includes(b));
  assert.ok(of(A).some((b) => b.includes("26 January")) && !of(A).some((b) => b.includes("2,000")), of(A).join(" | "));
  assert.ok(of(B).some((b) => b.includes("2,000")) && !of(B).some((b) => b.includes("26")), of(B).join(" | "));
});

test("in Hindi the numbers, the signs and the voice are held to the same", async () => {
  const text = "यह लहर 1700 में जापान आई, और किसी को भूकंप महसूस नहीं हुआ।", w = (lines: Story["lines"]): Story => ({ ...story({ language: "hi" as Language }), lines, questions: [], sources: [{ claim: "The wave of 1700", url: A, backs: ["यह लहर 1700 में जापान आई"] }] });
  const kit = begin(w([{ caption: "एक लहर आई।" }, { caption: text, say: "[softly] यह लहर सत्रह सौ में जापान आई, और किसी को भूकंप महसूस नहीं हुआ।" }]));
  await refused(save(kit, 2, { caption: text.replace("1700", "1800") }), "Not saved. “1800” has no source.");
  assert.deepEqual(await save(kit, 2, { caption: "यह लहर 1700 में जापान आई, और कुछ लोगों को ही झटका लगा।" }), {});
  assert.equal((await lines(kit))[1].say, "[softly] यह लहर सत्रह सौ में जापान आई, और कुछ लोगों को ही झटका लगा।");
});

test("a new version the person went on from is saved with the sources it found, and is settled", async () => {
  const kit = begin(), offered = "A great wave needs a cause, and 9,000 people looked for it.", job = await ask(kit, 4, "own", { wish: "Say how many looked" });
  await hand(kit, job, { caption: offered, sources: [{ claim: "9,000 people looked", url: C, backs: ["9,000 people looked for it"], read: "now" }], searches: ["old japan map"] }, "propose_line", [C]);
  await refused(save(kit, 4, { caption: `${offered} Yes.`, job }), /is being rewritten|not ready yet/);
  done(kit, job);
  await refused(save(kit, 5, { caption: "Whole forests of dead cedars.", job }), /could not be found/);
  await refused(save(kit, 4, { caption: "9,000 people looked for a cause." }), "Not saved. “9,000” has no source."); // without the version nothing gives it
  await refused(save(kit, 4, { caption: LINES[3].caption, job }), "Not saved. You have not changed anything");
  assert.equal(kit.memory.job(job)!.settled, false);
  assert.deepEqual(await save(kit, 4, { caption: `So: ${offered}`, job }), {});
  assert.equal(kit.memory.job(job)!.settled, true);
  const s = await loadStory(kit.root, S);
  assert.equal(s.lines[3].caption, `So: ${offered}`);
  assert.equal(s.sources.at(-1)!.url, C);
  await refused(save(kit, 4, { caption: "Other.", job }), /already answered/);
  // Saved just as it was offered.
  const same = begin(), second = await ask(same, 4, "simpler"), caption = "Big waves have a cause, and nobody could name one here.";
  await hand(same, second, { caption, noSource: [{ text: caption, why: "It asks for a cause" }] });
  done(same, second);
  assert.deepEqual(await save(same, 4, { caption, job: second }), {});
  assert.equal(same.memory.noSource(S).find((l) => l.text === caption)?.why, "It asks for a cause");
  assert.equal(same.memory.job(second)!.settled, true);
});

// ---- what the review found ----
const helps = (what: Promise<unknown>, says: string) => assert.rejects(what, (e: Refused) => (assert.deepEqual([e.constructor.name, e.message], ["Refused", says]), true));
const withNumber = "The first clue stood across the Pacific: whole forests of dead cedars, upright in salt marsh, 9,000 of them.";

test("a number that comes into a line has to stand in a page behind it, whoever brought it, also where the line has a source already", async () => {
  const other = [{ claim: "Dead cedars stand upright in the marsh", url: C, backs: ["upright in salt marsh"], read: "now" }], says = /"9,000" is new here and no page behind these words gives it/;
  const kit = begin(), part = partOf(LINES[4].caption, "upright in salt marsh"), draft = { caption: withNumber };
  const found = await ask(kit, 5, "source", { draft });
  assert.match(await hand(kit, found, { sources: other }, "propose_line", [C]), says); // a page for other words is none for this
  const copied = [{ claim: "Dead cedars stand upright in the marsh", url: C, backs: ["whole forests of dead cedars, upright in salt marsh, 9,000 of them"], read: "now" }];
  assert.match(await hand(kit, found, { sources: copied }, "propose_line", [C]), says); // its backs are our own words, so they give nothing
  assert.match(await hand(kit, found, { sources: [{ claim: "There are 9,000 of them", url: C, backs: ["upright in salt marsh, 9,000 of them"], read: "now" }] }, "propose_line", [C]), /^Taken/);
  const easy = begin(), simpler = await ask(easy, 5, "simpler", { draft });
  assert.match(await hand(easy, simpler, { caption: withNumber.replace("The first clue", "One clue") }), says);
  const own = begin(), wished = await ask(own, 5, "own", { wish: "Say how many", part });
  assert.match(await hand(own, wished, { caption: withNumber }), says);
  assert.match(await hand(own, wished, { caption: withNumber.replace("9,000 of them", "for 40 kilometres") }), /^Taken/); // the notes of its own page say that
  // Handed in by an older version that did not look at it: it can't be used, and typing on from it brings no number in.
  const { w } = await now(own), given = { caption: withNumber, sources: [{ claim: "Dead cedars", url: C, backs: ["upright in salt marsh"], checked: TODAY }] };
  own.memory.changeJob(wished, { state: "done", result: { part: "one", n: 5, print: printOf(w, 5), how: "own", given } });
  await refused(press(own, "use", { job: wished }), /9,000/);
  await helps(save(own, 5, { caption: `${withNumber} Yes.`, job: wished }), "Not saved. “9,000” has no source.");
  assert.deepEqual((await lines(own))[4], LINES[4]);
  const two = putOne({ kind: "story", it: story() }, { n: 5, how: "own", given: { caption: withNumber.replace("whole", "300 whole"), sources: [] } });
  assert.match(two.errors.join(), /"300", "9,000" are new here/);
  const visa = begin(carousel()), price = await ask(visa, 4, "simpler"), slide = { words: { title: "Know the price", fee: "The visa costs RM 90 for each person." } }, moves = [{ was: "The visa costs RM 50 for each person", now: "" }];
  assert.match(await hand(visa, price, { slide, moves, sources: [{ claim: "The visa costs RM 50", url: B, backs: ["The visa costs RM 90 for each person"], read: "now" }] }), /"90" is new here/);
  assert.match(await hand(visa, price, { slide, moves, sources: [{ claim: "The visa costs RM 90", url: B, backs: ["The visa costs RM 90 for each person"], read: "now" }] }), /^Taken/);
  // A number that stood there without a source gets none by a page that does not give it.
  const bare = begin(story({ lines: withLine(4, { caption: "A great wave needs a cause, and 9,000 people looked for it." }) })), page = (claim: string) => ({ sources: [{ claim, url: C, backs: ["9,000 people looked for it"], read: "now" }] });
  for (const how of ["source", "simpler"]) assert.match(await hand(bare, await ask(bare, 4, how), page("Many people looked"), "propose_line", [C]).finally(() => bare.memory.jobs({ slug: S }).forEach((j) => bare.memory.changeJob(j.id, { state: "stopped" }))), /"9,000" stands in the backs of a source whose claim does not give it/, how);
});

const settledOf = (kit: Kit, ...ids: number[]) => ids.map((id) => kit.memory.job(id)!.settled);
test("a correction of a word that may have been right is saved with what stood behind it, wherever it is saved from", async () => {
  const caption = LINES[4].caption.replace("dead cedars", "deed cedars"), correct = async () => {
    const kit = begin(), job = await ask(kit, 5, "correct");
    assert.match(await hand(kit, job, { caption }, "propose_line", []), /^Taken/);
    done(kit, job);
    assert.deepEqual((resultOf(kit.memory.job(job)!) as { unsure?: string[] }).unsure, ["“dead” is now “deed”"]);
    return { kit, job };
  };
  const { kit, job } = await correct(), before = await loadStory(kit.root, S);
  await refused(press(kit, "use", { job, gone: [1] }), "Not saved. Your text still has to answer the viewer question “What was found in America?”");
  assert.deepEqual([await loadStory(kit.root, S), settledOf(kit, job)], [before, [false]]);
  assert.deepEqual(await press(kit, "use", { job }), { go: `/create/${S}/words` });
  const s = await loadStory(kit.root, S);
  assert.deepEqual([s.lines[4].caption, s.sources[1].backs![0], s.questions![2], settledOf(kit, job)], [caption, "whole forests of deed cedars", { ask: "What was found in America?", answer: "whole forests of deed cedars" }, [true]]);
  const typedOn = await correct();
  assert.deepEqual([await save(typedOn.kit, 5, { caption: `${caption} Yes.`, job: typedOn.job }), (await loadStory(typedOn.kit.root, S)).sources[1].backs![0], settledOf(typedOn.kit, typedOn.job)], [{}, "whole forests of deed cedars", [true]]);
  // A No takes the page away from these words, and with it what only it gave.
  const year = begin(), nine = await ask(year, 9, "correct"), dear = LINES[8].caption.replace("around the", "aground the");
  assert.match(await hand(year, nine, { caption: dear }, "propose_line", []), /^Taken/);
  done(year, nine);
  await helps(press(year, "use", { job: nine, gone: [0] }), "Not saved. “1700” has no source.");
  const plain = begin(story({ questions: QUESTIONS.map((q, i) => (i === 2 ? { ask: q.ask, answer: "The first clue" } : q)) })), five = await ask(plain, 5, "correct");
  await hand(plain, five, { caption }, "propose_line", []);
  done(plain, five);
  await press(plain, "use", { job: five, gone: [0] });
  assert.deepEqual([(await loadStory(plain.root, S)).sources[1].backs, plain.memory.noSource(S).find((l) => l.text === caption)?.why], [SOURCES[1].backs!.slice(1), ""]);
  // Another change that goes on from it takes its text as typed, so nothing is carried over unseen.
  const on = await correct(), next = await ask(on.kit, 5, "shorter", { job: on.job }), short = caption.replace("The first clue stood", "It stood");
  assert.deepEqual(on.kit.memory.job(next)!.input.draft, { caption });
  assert.match(await hand(on.kit, next, { caption: short }), /line 5 stood on a source and now stands on none|points to/);
  assert.match(await hand(on.kit, next, { caption: short, moves: [{ was: "whole forests of dead cedars", now: "whole forests of deed cedars" }] }), /^Taken/);
  done(on.kit, next);
  const w = (await now(on.kit)).w, r = resultOf(on.kit.memory.job(next)!)!;
  assert.ok("part" in r && r.part === "one" && !r.first);
  assert.equal(onlyMoved(w, putIn(w, "", r, (n) => printOf(w, n)).next, 5), "moved");
  await press(on.kit, "use", { job: next });
  assert.deepEqual(settledOf(on.kit, on.job, next), [true, true]);
});

test("a correction of typed text is held against what was typed, and a number in it still needs its source", async () => {
  const typo = "The first clue stood across the Pacific: whole forests of ded cedars, 9,000 of them.", right = typo.replace("ded", "dead"), kit = begin(), job = await ask(kit, 5, "correct", { draft: { caption: typo } }), before = await loadStory(kit.root, S);
  assert.match(await hand(kit, job, { caption: right.replace(", 9,000 of them", "") }, "propose_line", []), /leaves the numbers as they are/);
  assert.match(await hand(kit, job, { caption: right, sources: [{ claim: "9,000", url: C, backs: ["9,000 of them"], read: "now" }] }, "propose_line", [C]), /a correction brings no source/);
  assert.match(await hand(kit, job, { caption: right }, "propose_line", []), /^Taken/);
  done(kit, job);
  await helps(press(kit, "use", { job }), "Not saved. “9,000” has no source.");
  assert.deepEqual([await loadStory(kit.root, S), settledOf(kit, job)], [before, [false]]);
  // What stood behind the old words goes on with it, as if it was typed right at once.
  const other = begin(), woods = await ask(other, 5, "correct", { draft: { caption: "The first clue stood across the Pacific: whole woods of ded trees." } }), text = "The first clue stood across the Pacific: whole woods of dead trees.";
  assert.match(await hand(other, woods, { caption: text }, "propose_line", []), /^Taken/);
  done(other, woods);
  await press(other, "use", { job: woods });
  const s = await loadStory(other.root, S), at = begin();
  await save(at, 5, { caption: text });
  const typedRight = await loadStory(at.root, S);
  assert.deepEqual([s.lines, s.sources.map((x) => x.backs), s.questions], [typedRight.lines, typedRight.sources.map((x) => x.backs), typedRight.questions]);
  assert.deepEqual([s.lines[4].caption, checkScript(s).problems, other.memory.noSource(S).some((l) => l.text === text)], [text, [], false]);
  // A line and a slide that had nothing behind them.
  const none = begin(), four = await ask(none, 4, "correct", { draft: { caption: "A great wave needs a cause, and 9,000 loked for it." } });
  assert.match(await hand(none, four, { caption: "A great wave needs a cause, and 9,000 looked for it." }, "propose_line", []), /^Taken/);
  done(none, four);
  await helps(press(none, "use", { job: four }), "Not saved. “9,000” has no source.");
  const slides = begin(carousel()), fee = await ask(slides, 4, "correct", { draft: { fee: "The visa cost RM 90 for each persn." } });
  assert.match(await hand(slides, fee, { slide: { words: { fee: "The visa cost RM 90 for each person.", title: "Know the price" } } }, "propose_line", []), /^Taken/);
  done(slides, fee);
  await helps(press(slides, "use", { job: fee }), "Not saved. “90” has no source.");
  // What is put right may be just what stands in the post.
  const back = begin(), same = await ask(back, 5, "correct", { draft: { caption: LINES[4].caption.replace("forests", "forrests") } });
  assert.match(await hand(back, same, { caption: LINES[4].caption }, "propose_line", []), /^Taken/);
  done(back, same);
  assert.deepEqual([await press(back, "use", { job: same }), await loadStory(back.root, S), settledOf(back, same)], [{ go: `/create/${S}/words` }, before, [true]]);
});

test("a sound and a number of our own go on with a word that was put right", async () => {
  const bad = LINES[4].caption.replace("upright", "uprihgt"), kit = begin(story({ lines: withLine(5, { caption: bad }), sound: { places: [{ on: "uprihgt in salt marsh", play: "waves" }] } })), job = await ask(kit, 5, "correct");
  assert.match(await hand(kit, job, { caption: LINES[4].caption }, "propose_line", []), /the sound waves lands on/);
  assert.match(await hand(kit, job, { caption: LINES[4].caption, cues: [{ was: "uprihgt in salt marsh", now: "upright in salt marsh" }] }, "propose_line", []), /^Taken/);
  done(kit, job);
  assert.deepEqual(await press(kit, "use", { job }), { go: `/create/${S}/words` });
  assert.deepEqual((await loadStory(kit.root, S)).sound?.places, [{ on: "upright in salt marsh", play: "waves" }]);
  const it = carousel(), own = begin(carousel({ slides: it.slides.map((s, i) => (i === 2 ? { ...s, words: { ...s.words, photo: "Three easy stepps" } } : s)), own: ["Three easy stepps"] })), three = await ask(own, 3, "correct"), words = { title: "Have your papers ready", photo: "Three easy steps" };
  assert.match(await hand(own, three, { slide: { words } }, "propose_line", []), /number of our own: say in own why/);
  assert.match(await hand(own, three, { slide: { words }, own: [{ text: "Three easy steps", why: "Our own count" }] }, "propose_line", []), /^Taken/);
  done(own, three);
  await press(own, "use", { job: three });
  assert.deepEqual((await loadCarousel(own.root, S)).own, ["Three easy steps"]);
});

test("correct never changes what is said: a word that is one stays, and nothing is carried over", async () => {
  const eight: [Story | Carousel, number, string, string][] = [
    [story(), 3, "nobody was hurt", "somebody was hurt"], [story(), 3, "nobody had felt", "everybody had felt"], [story(), 12, "26 January", "26 June"], [story(), 2, "In January 1700", "In June 1700"],
    [story(), 7, "one plate", "no plate"], [story(), 6, "the ground dropped", "the ground stopped"], [carousel(), 0, "shut on Sunday", "shut on Monday"], [carousel(), 2, "days before you", "days after you"],
  ];
  for (const [it, n, was, is] of eight) {
    const kit = begin(it), job = await ask(kit, n, "correct"), text = "lines" in it ? it.lines[n - 1].caption : n ? it.slides[n - 1].words.apply : it.caption, now2 = text.replace(was, is);
    assert.notEqual(text, now2);
    assert.match(await hand(kit, job, "lines" in it || !n ? { caption: now2 } : { slide: { words: { ...it.slides[n - 1].words, apply: now2 } } }), /never what is said: "/, is);
    // Saying the move itself is no way around it.
    if ("lines" in it) assert.match(await hand(kit, job, { caption: now2, moves: it.sources.flatMap((s) => s.backs!).filter((b) => text.includes(b) && !now2.includes(b)).map((b) => ({ was: b, now: b.replace(was, is) })) }), /never what is said: "/, is);
    assert.equal(kit.memory.job(job)!.result, undefined);
  }
});

test("what is spelling, and what is another word", () => {
  const errors = (was: string, is: string, language?: Language) => made(was, is, language).errors, made = (was: string, is: string, language?: Language) => putOne({ kind: "story", it: story({ language, lines: withLine(4, { caption: was }) }) }, { n: 4, how: "correct", given: { caption: is, sources: [] } });
  const silent = (was: string, is: string, language?: Language) => assert.deepEqual([made(was, is, language).errors, made(was, is, language).unsure], [[], undefined], `${was} > ${is}`);
  for (const [was, is] of [["We saw alot of waves", "We saw a lot of waves"], ["We saw a lot of waves", "We saw alot of waves"], ["They can not come back", "They cannot come back"], ["its a wave", "It’s a wave."], ["Did they recieve it", "Did they receive it?"], ["It came tommorow", "It came tomorrow"], ["Hte waves came", "The waves came"], ["No wave, no nothing", "No wave: no nothing!"], ["The well known wave", "The well-known wave"], ["It was an wave", "It was a wave"], ["On Janaury nights", "On January nights"], ["Befor the wave", "Before the wave"], ["Nobdy came here", "Nobody came here"], ["Evry wave came", "Every wave came"], ["The vilages burned", "The villages burned"]])
    silent(was, is);
  // A word that may have been right is taken too, and named: what stood behind it is asked about.
  for (const [was, is] of [["The oil of Iran", "The oil of Iraq"], ["In Austria then", "In Australia then"], ["A usual wave", "A unusual wave"], ["A used boat", "A unused boat"], ["The employer left", "The employee left"], ["They bought boats", "They brought boats"], ["They lived there", "They lied there"], ["He was hurt", "He was hunt"], ["Waves was here", "Waves were here"], ["This waves", "These waves"], ["Waves does it", "Waves do it"], ["They has it", "They have it"], ["The shore moved", "The shone moved"], ["It is nearly there", "It is nearby there"], ["More then that", "More than that"], ["In Kenya then", "In Kenia then"], ["The road to Galle", "The road to Gable"], ["It was paid there", "It was pain there"], ["Theyve gone home", "Theyre gone home"], ["On Juny nights", "On July nights"]]) {
    assert.deepEqual(errors(was, is), [], `${was} > ${is}`);
    assert.match(made(was, is).unsure!.join(), /^“\p{L}+” is now “\p{L}+”$/u, `${was} > ${is}`);
  }
  for (const [was, is] of [["It is able to turn", "It is unable to turn"], ["They now know it", "They not know it"], ["A notable wave", "A not able wave"], ["The wave came here", "The wave never came here"], ["The big wave came", "The wave came"], ["The larger wave came", "The largest wave came"], ["It was done", "It was none"], ["Three waves came", "There waves came"], ["In twenty towns", "In twelve towns"], ["The third wave", "The first wave"], ["Up the coast", "Down the coast"], ["It cost $50 then", "It cost €50 then"], ["At -5 degrees", "At 5 degrees"], ["The marsh wind", "The march wind"], ["In Juli then", "In Augu then"], ["He saw one", "He saw none"]])
    assert.ok(errors(was, is).some((e) => /never what is said|leaves the numbers/.test(e)), `${was} > ${is}`);
  // For Hindi and Marathi there is no list of words, so there every other word is asked about.
  for (const [was, is] of [["भूकप के बाद लहर आई।", "भूकंप के बाद लहर आई।"], ["उसे मारा था।", "उसे मरा था।"], ["घर के पास था।", "घर के पार था।"]]) assert.deepEqual([errors(was, is, "hi"), made(was, is, "hi").unsure?.length], [[], 1], was);
  for (const [was, is, l] of [["लहर सोमवार को आई।", "लहर मंगलवार को आई।", "hi"], ["लहर नहीं आई।", "लहर नई आई।", "hi"], ["लहर जून में आई।", "लहर जुलाई में आई।", "hi"], ["सात लहरें आईं।", "आठ लहरें आईं।", "hi"], ["भूकंप से पहले आई।", "भूकंप के बाद आई।", "hi"], ["लाट आली नाही.", "लाट आली.", "mr"], ["दहा लाटा आल्या.", "सहा लाटा आल्या.", "mr"]] as [string, string, Language][])
    assert.ok(errors(was, is, l).some((e) => /never what is said|leaves the numbers/.test(e)), `${was} > ${is}`);
  // The voice is held to it too.
  const say = (words: string) => putOne({ kind: "story", it: story() }, { n: 1, how: "correct", given: { caption: LINES[0].caption.replace("later.", "later!"), say: words, sources: [] } }).errors;
  assert.deepEqual(say("[intrigued] Japan solved an American earthquake, nearly three hundred years later!"), []);
  assert.match(say("[intrigued] Japan caused an American earthquake, nearly three hundred years later!").join(), /never what is said/);
  // And so is how it speaks: its tags stay, all of them.
  assert.match(say("[angrily] Japan solved an American earthquake, nearly three hundred years later!").join(), /how the voice speaks as it is, which is \[intrigued\]/);
  const calm = (line: Story["lines"][number], given: object) => putOne({ kind: "story", it: story({ lines: withLine(4, line) }) }, { n: 4, how: "correct", given: { sources: [], ...given } }).errors.join(), two = { caption: "It came tommorow. It went.", say: "[warmly] It came tommorow. [whispers] It went." };
  assert.match(calm({ caption: "It came tommorow." }, { caption: "It came tomorrow.", say: "[whispers] It came tomorrow." }), /which is without a tag/);
  assert.match(calm(two, { caption: "It came tomorrow. It went." }), /which is \[warmly\] \[whispers\]: give say/); // by itself only the first would stay
  assert.equal(calm(two, { caption: "It came tomorrow. It went.", say: "[warmly] It came tomorrow. [whispers] It went." }), "");
});

test("what stands behind a line has only moved where every page, claim and answer of that very line stays", () => {
  const page = (url: string, backs: string[], claim = "c") => ({ claim, url, backs, checked: TODAY }), it = (sources: Story["sources"], line = LINES[4].caption, more: Partial<Story> = {}): Words => ({ kind: "story", it: story({ lines: withLine(5, { caption: line }), sources, ...more }) });
  const a = page(A, ["upright in salt marsh", "nobody was hurt"]), b = page(B, ["whole forests of dead cedars"]), was = it([a, b]);
  assert.equal(onlyMoved(was, was, 5), "same");
  const gone = it([page(A, ["nobody was hurt"]), b], LINES[4].caption.replace("upright in salt marsh", "a mile from the shore"));
  assert.equal(onlyMoved(was, gone, 5), "changed", "the page still stands behind another line, and no longer behind this one");
  assert.equal(onlyMoved(was, gone, 3), "same");
  assert.equal(onlyMoved(was, it([page(A, ["upright", "nobody was hurt"]), b]), 5), "moved", "fewer words");
  const other = LINES[4].caption.replace("dead cedars", "living maples");
  assert.equal(onlyMoved(was, it([a, page(B, ["whole forests of living maples"])], other), 5), "moved", "as many words, and others");
  const answers = (answer: string) => QUESTIONS.map((q, i) => (i === 2 ? { ask: q.ask, answer } : q));
  assert.equal(onlyMoved(was, it([a, page(B, ["whole forests of living maples"])], other, { questions: answers("whole forests of living maples") }), 5), "moved", "its answer moved with it");
  assert.equal(onlyMoved(was, it([a, page(B, ["whole forests of dead cedars"], "another claim")]), 5), "changed", "a claim is new");
  assert.equal(onlyMoved(was, it([a, page(B, ["whole forests of dead cedars", "nobody had felt"])]), 5), "same");
  assert.equal(onlyMoved(it([a]), it([a, page(B, ["The first clue"]), page(C, ["nobody"])]), 5), "changed", "a page is new");
  const typo = LINES[4].caption.replace("forests", "forrests");
  assert.equal(onlyMoved(it([a, page(B, ["whole forrests of dead cedars"])], typo, { questions: answers("whole forrests of dead cedars") }), was, 5), "same", "spelling");
  assert.equal(onlyMoved(was, it([a, b], undefined, { questions: answers("The first clue") }), 5), "changed", "only the answer is another");
  assert.equal(onlyMoved(was, it([a, b], undefined, { questions: QUESTIONS.map((q, i) => (i === 2 ? { ask: q.ask, leftOpen: "not known" } : q)) }), 5), "changed", "an answer is gone");
  assert.equal(onlyMoved(was, it([a, b], undefined, { title: "Another" }), 5), "changed");
});

test("the voice keeps a reading only where it gives the same number and nothing else, and what only it says needs a page too", async () => {
  const old = (say: string) => ({ caption: "In 1700 the sea came to Japan.", say }), next = "The sea came to Japan. In 1700 the sea came to its villages.";
  for (const say of ["In sixteen ninety-nine the sea came to Japan.", "In that deadliest year the sea came to Japan.", "In the deadly seventeen hundred the sea came to Japan."]) {
    assert.equal(sayAgain(old(say), next), undefined, say);
    const kit = begin(story({ lines: withLine(2, old(say)), questions: QUESTIONS.map((q, i) => (i ? q : { ask: q.ask, answer: "the sea came" })), sources: [{ ...SOURCES[0], backs: ["In 1700 the sea came", ...SOURCES[0].backs!.filter((b) => !b.includes("midnight"))] }, SOURCES[1]] }));
    assert.deepEqual(await save(kit, 2, { caption: next }), {});
    assert.deepEqual((await lines(kit))[1], { caption: next });
  }
  assert.equal(sayAgain(old("In seventeen hundred the sea came to Japan."), next), "The sea came to Japan. In seventeen hundred the sea came to its villages.");
  assert.equal(sayAgain({ caption: "It was 1905.", say: "It was nineteen oh five." }, "In 1905 it was."), "In nineteen oh five it was.");
  assert.deepEqual(spokenPairs("It is 40 km at 10:30, by 7.5%.", "It is forty kilometres at half past ten, by seven point five percent."), [["40 km", "forty kilometres"], ["10:30", "half past ten"], ["7.5%", "seven point five percent"]]);
  assert.deepEqual(spokenPairs("यह 1700 में हुआ।", "यह सोलह सौ में हुआ।"), []);
  // After a No the number has no page any more, shown or spoken.
  const kit = begin(), caption = "So at last it had a date.", before = await loadStory(kit.root, S);
  await helps(save(kit, 12, { caption, gone: [0], "voice-12": "keep" }), "Not saved. “26” has no source.");
  await helps(save(kit, 12, { caption, gone: [0], "voice-12": "own", say: "So on 26 January at last it had a date." }), "Not saved. “26” has no source.");
  assert.deepEqual(await loadStory(kit.root, S), before);
  assert.deepEqual(await save(kit, 12, { caption, still: [0], "voice-12": "keep" }), {}); // the page still stands behind it
});

test("looking for a source is a kind of its own: what it is for may be named, or it is whatever has none", async () => {
  const kit = begin(story({ lines: withLine(4, { caption: "A great wave needs a cause, and 9,000 people looked for it." }) })), job = await ask(kit, 4, "source");
  const input = kit.memory.job(job)!.input;
  assert.deepEqual(Object.keys(input).sort(), ["how", "n", "print"], "nothing that reads as a wish of the person");
  assert.match(await told(kit, job), /Find a source for this: "9,000"\. Look for/);
  assert.match(await hand(kit, job, { sources: [{ claim: "Great waves have causes", url: C, backs: ["A great wave needs a cause"], read: "now" }] }, "propose_line", [C]), /"9,000" still has no source/);
  assert.match(await hand(kit, job, { sources: [{ claim: "9,000 people looked", url: C, backs: ["9,000 people looked for it"], read: "now" }] }, "propose_line", [C]), /^Taken/);
  done(kit, job);
  assert.deepEqual(await press(kit, "use", { job }), { go: `/create/${S}/words` }, "and nothing is offered to keep for every post");
  await refused(ask(kit, 4, "source"), /already has a source/);
  // Several texts of one slide.
  const texts = ["Have your papers ready", "A photo from a studio"], slides = begin(carousel()), both = await ask(slides, 3, "source", { texts });
  assert.deepEqual(slides.memory.job(both)!.input.texts, texts);
  assert.match(await told(slides, both), /Find a source for this: "Have your papers ready", "A photo from a studio"\./);
  assert.match(await hand(slides, both, { sources: [{ claim: "The price is RM 50", url: B, backs: ["The visa costs RM 50 for each person"], read: "now" }] }), /still have no source/);
  assert.match(await hand(slides, both, { sources: [{ claim: "The photo has to be from a studio", url: C, backs: ["A photo from a studio"], read: "now" }] }, "propose_line", [C]), /^Taken/); // one of them is something
  await refused(ask(begin(carousel()), 3, "source", { texts: ["Know the price of it"] }), /already has a source/);
  await refused(ask(begin(carousel()), 3, "source", { texts: [] }), /already has a source/);
  // The words may become what the page says, and a line that only lost them has found nothing.
  const other = begin(), four = await ask(other, 4, "source", { text: LINES[3].caption }), source = (back: string) => ({ sources: [{ claim: "In Japan nobody knew the cause", url: C, backs: [back], read: "now" }] });
  assert.match(await hand(other, four, { caption: "A great wave needs a cause, and in Japan it was not known.", ...source("in Japan it was not known") }, "propose_line", [C]), /^Taken/);
  assert.deepEqual(lacking({ kind: "story", it: story() }, 5), []);
  assert.deepEqual(lacking({ kind: "story", it: story({ lines: withLine(5, { caption: withNumber }) }) }, 5), ["9,000"]);
});

test("a change that goes on from a new version keeps its text, sources and reasons, and can be used without it", async () => {
  const kit = begin(), offered = "A great wave needs a cause, and 9,000 people looked for it.", first = await ask(kit, 4, "own", { wish: "Say how many looked" });
  const page = { claim: "9,000 people looked", url: C, backs: ["9,000 people looked for it"], read: "now" };
  await hand(kit, first, { caption: offered, sources: [page], searches: ["old japan map"] }, "propose_line", [C]);
  await refused(ask(kit, 4, "shorter", { job: first }), /already being rewritten/);
  done(kit, first);
  await refused(ask(kit, 5, "shorter", { job: first }), /could not be found/);
  const second = await ask(kit, 4, "shorter", { job: first, draft: { caption: offered } });
  assert.deepEqual([kit.memory.job(second)!.input.job, kit.memory.job(second)!.input.draft], [first, { caption: offered }]);
  const said = await told(kit, second);
  assert.match(said, /not in the post yet, with the sources it brought/);
  assert.match(said, /source https:\/\/sea\.example\.net\/speed backs "9,000 people looked for it"/);
  kit.memory.changeJob(first, { settled: true }); // turned down meanwhile: what it brought is still what this one began from
  assert.match(await hand(kit, second, { caption: "Waves have causes, and 9,000 people looked for it." }, "propose_line", []), /^Taken/); // no page is opened again
  done(kit, second);
  // Not even the taking away of that page slips a number through.
  const r = resultOf(kit.memory.job(second)!)!;
  assert.ok("part" in r && r.part === "one" && r.first?.length === 1);
  const third = await ask(kit, 4, "simpler", { job: second });
  assert.match(await hand(kit, third, { caption: "A wave has a cause. 9,000 people looked.", moves: [{ was: "9,000 people looked for it", now: "" }] }), /"9,000" is new here/);
  assert.match(await hand(kit, third, { caption: "Waves have causes: 9,000 people looked for it." }), /^Taken/);
  done(kit, third);
  await press(kit, "use", { job: third });
  const s = await loadStory(kit.root, S);
  assert.deepEqual([s.lines[3], s.sources.at(-1)], [{ caption: "Waves have causes: 9,000 people looked for it." }, { claim: page.claim, url: C, backs: page.backs, checked: TODAY }]);
  assert.deepEqual([first, second, third].map((id) => kit.memory.job(id)!.settled), [true, true, true]);
  assert.deepEqual(checkScript(s).problems, []);
});

test("the same part can be changed again in a new version of it, and no other words", async () => {
  const kit = begin(), text = LINES[3].caption, part = partOf(text, "great"), first = await ask(kit, 4, "simpler", { part }), with1 = (x: string) => text.replace("great", x), why = (x: string) => [{ text: with1(x), why: "No fact" }];
  assert.match(await hand(kit, first, { caption: with1("very big"), noSource: why("very big") }), /^Taken/);
  done(kit, first);
  const second = await ask(kit, 4, "shorter", { part, job: first, draft: { caption: with1("very big") } });
  assert.match(await told(kit, second), /may change, and what is asked below is about them alone: "very big"/);
  assert.match(await hand(kit, second, { caption: with1("really big"), noSource: why("really big") }), /it was 8 letters and is now 10/);
  assert.match(await hand(kit, second, { caption: with1("big").replace("cause", "reason") }), /only "very big" may change/);
  assert.match(await hand(kit, second, { caption: with1("big"), noSource: why("big") }), /^Taken/);
  done(kit, second);
  await press(kit, "use", { job: second });
  assert.equal((await lines(kit))[3].caption, with1("big"));
  const other = begin(), whole = await ask(other, 4, "simpler"), all = "Big waves have a cause, and nobody could name one here.";
  await hand(other, whole, { caption: all, noSource: [{ text: all, why: "No fact" }] });
  done(other, whole);
  await refused(ask(other, 4, "simpler", { part, job: whole, draft: { caption: all } }), /You also changed other words/);
});

test("words that another line says too are backed in both, where they went and where they stay", async () => {
  const both = story({ lines: LINES.map((l, i) => (i === 3 ? { caption: "On average, every 500 years or so, it comes." } : i === 12 ? { caption: "Will it happen again? On average, every 500 years or so." } : l)), sources: [{ ...SOURCES[0], backs: SOURCES[0].backs!.slice(0, -1) }, SOURCES[1], { claim: "Every 500 years on average", url: C, backs: ["On average, every 500 years or so"] }] });
  assert.deepEqual(checkScript(both).problems, []);
  const kit = begin(both), caption = "Will it happen again? Yes, about every 500 years.";
  await helps(save(kit, 13, { caption, gone: [0] }), "Not saved. “500” has no source.");
  assert.deepEqual(await save(kit, 13, { caption }), {});
  assert.deepEqual((await loadStory(kit.root, S)).sources[2].backs, ["On average, every 500 years or so", "Yes, about every 500 years"]);
  const no = begin(both), plain = "Will it happen again? Yes, it will.";
  assert.deepEqual(await save(no, 13, { caption: plain, gone: [0] }), {}); // nothing went from the post
  assert.deepEqual((await loadStory(no.root, S)).sources, both.sources);
  assert.deepEqual(judge((await now(no)).w, TODAY).alone.some((a) => a.text === plain), true, "and the line is asked about, as one without a source");
});

test("typing changes only the stretch that differs, and the lines and spaces around it stay as they are stored", async () => {
  const old = "Go early.\nTake  water\u00a0with you.", kit = begin(carousel({ slides: carousel().slides.map((s, i) => (i === 2 ? { ...s, words: { ...s.words, photo: old } } : s)) }));
  assert.deepEqual(await save(kit, 3, { "w-photo": old.replace("early", "very early") }), {});
  assert.equal((await loadCarousel(kit.root, S)).slides[2].words.photo, "Go very early.\nTake  water\u00a0with you.");
  const job = await ask(kit, 3, "simpler", { draft: { photo: "Go very early.\nTake  much water\u00a0with you." } });
  assert.deepEqual(kit.memory.job(job)!.input.draft, { photo: "Go very early.\nTake  much water\u00a0with you." });
  for (const [typedNow, is] of [["Go early.\nTake  much water\u00a0with you.", "Go early.\nTake  much water\u00a0with you."], ["Go very early. Take much water with you.", "Go very early.\nTake much water\u00a0with you."], ["Go late. Take water with you.", "Go late.\nTake  water\u00a0with you."], ["Go early.\nwater with you", "Go early.\nwater\u00a0with you"], ["Something\nelse", "Something else"]])
    assert.equal(respace(old, typedNow), is);
  assert.equal(respace("One.\r\n\r\nCafe\u0301 two  three.\n#a", "One.\n\nCafé two  four.\n#a", kept), "One.\r\n\r\nCafe\u0301 two  four.\n#a");
  // Whatever is typed over whatever, the words are the typed ones.
  const bits = ["a", "b", "cafe\u0301", "।", "1,700", " ", "  ", "\n", "\n\n", "\u00a0", "\r\n", "\u200b"];
  let seed = 7;
  const some = () => Array.from({ length: 1 + ((seed = (seed * 48271) % 2147483647) % 14) }, () => bits[(seed = (seed * 48271) % 2147483647) % bits.length]).join("");
  for (let i = 0; i < 4000; i++) for (const clean of [flat, kept]) { const [a, b] = [some(), some()]; assert.equal(clean(respace(a, b, clean)), clean(b), JSON.stringify([a, b])); }
});

test("two sources of one line back its new words together, each for its own words", async () => {
  const caption = "They counted back the ten hours it takes a wave, from midnight on 26 January 1700.", lines13 = withLine(11, { caption, stay: true });
  const kit = begin(story({ lines: lines13, questions: QUESTIONS.map((q) => (q.ask.startsWith("How did") ? { ask: q.ask, answer: "They counted back" } : q)), sources: [...SOURCES, { claim: "It struck at nine at night on 26 January 1700", url: C, backs: ["from midnight on 26 January 1700"] }] }));
  const typedNow = "They counted back: so it was 26 January 1700, at nine at night, after ten hours.", leans = leansOn((await now(kit)).w, 11), [hours, date] = [A, C].map((url) => leans.findIndex((l) => l.url === url)), before = await loadStory(kit.root, S);
  await helps(save(kit, 11, { caption: typedNow, gone: [date] }), "Not saved. “26”, “1700” and “nine” have no source.");
  await helps(save(kit, 11, { caption: typedNow, gone: [hours] }), "Not saved. “ten” has no source.");
  assert.deepEqual(await loadStory(kit.root, S), before);
  assert.deepEqual(await save(kit, 11, { caption: typedNow }), {});
  const s = await loadStory(kit.root, S);
  assert.equal(s.lines[10].caption, typedNow);
  assert.deepEqual([s.sources[0].backs!.filter((b) => typedNow.includes(b)), s.sources[2].backs], [["after ten hours"], ["so it was 26 January 1700, at nine at night"]]); // neither stands behind the number of the other
});

test("in a caption a page goes on with the words that took the place of its own, and not with every sentence", async () => {
  const was = "Every office is shut on Sunday.", text = carousel().caption, kit = begin(carousel()), caption = text.replace(was, "On a Sunday no office is open.").replace("Send them this.", "It costs more in June.");
  assert.deepEqual(await save(kit, 0, { caption }), {});
  const c = await loadCarousel(kit.root, S), backs = c.facts.flatMap((f) => f.backs).filter((b) => c.caption.includes(b) && !carousel().facts.some((f) => f.backs.includes(b)));
  assert.ok(backs.length === 1 && backs[0].includes("no office is open") && !backs[0].includes("June"), JSON.stringify(backs));
  assert.ok(judge((await now(kit)).w, TODAY).alone.some((a) => a.text === "It costs more in June."), "the other new sentence has no source");
});

test("whatever keeps a text from being saved, that is said first", async () => {
  const kit = begin();
  for (const [n, body] of [[4, { caption: " " }], [4, { caption: "a ".repeat(4000) }], [4, { caption: LINES[3].caption }], [4, { caption: "New.", version: "older" }], [40, { caption: "New." }], [5, { caption: "Dead trees.", gone: [0, 1] }], [4, { caption: "In 1755.", job: 99 }]] as [number, object][]) await refused(save(kit, n, body as Record<string, unknown>), /^Not saved\. /);
  const slides = begin(carousel());
  await refused(save(slides, 3, { "w-photo": "" }), "Not saved. “Text 1” can’t be empty. To remove it, use “Describe a change”");
  await helps(save(slides, 3, { "w-photo": "A photo for a visa" }), (await save(slides, 3, { "w-photo": "A photo for a visa" }).catch((e: Error) => e.message)) as string); // a rule needs a page
  await helps(save(kit, 4, { caption: "9,000 waves came." }), "Not saved. “9,000” has no source.");
  await helps(save(kit, 4, { caption: LINES[3].caption, "voice-4": "own", say: "Five hundred waves came." }), "Not saved. “Five hundred” has no source."); // only the voice says it, and no page is looked for that
});

test("typed from anywhere else it is as it was: no question, and the page says what is saved", async () => {
  const kit = begin(), caption = "The first clue stood across the Pacific: dead trees.";
  await refused(save(kit, 5, { caption, from: undefined, still: [0] }), /This line answers a viewer question/);
  assert.deepEqual(await save(kit, 5, { caption, from: undefined, still: [0, 1] }), { say: "Line 5 is saved." });
  assert.throws(() => typed({ kind: "story", it: story() }, 5, { caption }, [0], TODAY), /tick the box/);
});

// ---- beside each other ----
test("while line 4 is rewritten the others can be saved, agreed to, used and asked about, and its result still goes in", async () => {
  const kit = begin(), four = await ask(kit, 4, "simpler"), caption = "Big waves have a cause, and nobody could name one here.";
  kit.memory.changeJob(four, { state: "going" });
  await refused(ask(kit, 4, "shorter"), "Line 4 is already being rewritten");
  await refused(save(kit, 4, { caption: "Mine." }), "Not saved. Line 4 is being rewritten. Wait until it is done, or press Stop");
  const nine = await ask(kit, 9, "shorter");
  assert.deepEqual(await save(kit, 10, { caption: "In 1996, researchers in Japan went back to the old records." }), {});
  await hand(kit, nine, { caption: "But which night was it? The wood said only around the year 1700." });
  done(kit, nine);
  await press(kit, "use", { job: nine });
  const { w } = await now(kit), j = judge(w, TODAY), all = [...toldOf(kit.memory, S, j.alone).map(({ text, why }) => ({ text, why })), ...sweptOf(kit.memory, S, j.sweeping).map((s) => ({ text: s.key, why: s.why }))];
  await press(kit, "agree", { lines: all }); // also what is agreed of line 4 itself
  assert.ok(all.some((l) => l.text === LINES[3].caption));
  await refused(press(kit, "approve", { print: (await stateOf(kit.memory, kit.root, S)).prints.words }), /still working on this post/);
  await refused(press(kit, "all", { how: "own", wish: "x" }), /still working on this post/);
  await refused(press(kit, "write"), /still working on this post/);
  // The file has changed since it began, and its own line has not.
  assert.match(await hand(kit, four, { caption, noSource: [{ text: caption, why: "No fact" }] }), /^Taken/);
  done(kit, four);
  await press(kit, "use", { job: four });
  const now4 = await lines(kit);
  assert.deepEqual([now4[3].caption, now4[8].caption, now4[9].caption], [caption, "But which night was it? The wood said only around the year 1700.", "In 1996, researchers in Japan went back to the old records."]);
  assert.deepEqual(checkScript(await loadStory(kit.root, S)).problems, []);
});

test("a line that changed on another way while it was rewritten takes no result", async () => {
  const kit = begin(), job = await ask(kit, 4, "simpler"), given = { caption: "Big waves have a cause, and nobody could name one here.", noSource: [{ text: "Big waves have a cause, and nobody could name one here.", why: "No fact" }] };
  assert.match(await hand(kit, job, given), /^Taken/);
  saveStory(kit.root, S, story({ lines: withLine(4, { caption: "Somebody changed this in the file." }) }));
  assert.match(await hand(kit, job, given), /has changed it since they asked/);
  done(kit, job);
  await refused(press(kit, "use", { job }), /text has changed since then/);
  assert.equal((await lines(kit))[3].caption, "Somebody changed this in the file.");
});

test("a whole new version, another kind of job and another app still keep everybody out", async () => {
  const kit = begin(), { version } = await now(kit), whole = kit.memory.addJob({ kind: "change-words", what: "All of it", slug: S, input: { version } }, kit.ctx.now);
  await refused(save(kit, 9, { caption: "Mine." }), /still working on this post/);
  await refused(ask(kit, 9, "shorter"), /still working on this post/);
  await refused(press(kit, "agree", { lines: [{ text: LINES[3].caption, why: "" }] }), /still working on this post/);
  const { lines: all, questions, title } = story();
  kit.memory.changeJob(whole, { state: "done", result: { part: "all", version, given: { title, lines: all.map(({ caption, say, stay }) => ({ caption, say, stay })), questions, noSource: [], sources: [] } } });
  await ask(kit, 9, "shorter");
  await refused(press(kit, "use", { job: whole }), /still working on this post/); // it is about line 9 too
  const other = begin(), print = printOf((await now(other)).w, 9);
  other.memory.useFor(S, "npm run voice tide");
  await refused(save(other, 9, { caption: "Mine." }), /Another app is working on this post/);
  await refused(press(other, "line", { n: 9, how: "shorter", print }), /Another app is working on this post/);
  other.memory.doneWith();
});

test("the runner takes one job for each line of a post, one after the other, and never two for one line or beside other work", async () => {
  const root = mkdtempSync(join(tmpdir(), "beside-")), memory = new Memory(root), ends: (() => void)[] = [];
  const runner = makeRunner(memory, root, () => new Date(), {
    every: 20, kindOf: (name) => ({ ...wordsJobs.find((k) => k.name === name)!, prompt: async () => ({ system: "", ask: "" }), done: undefined }),
    start: () => { let end = () => {}; const ended = new Promise<{ how: "done" }>((ok) => (end = () => ok({ how: "done" }))); ends.push(end); return { ended, stop: async () => end() } as never; },
  });
  after(async () => {
    ends.forEach((e) => e());
    await runner.close();
    memory.close();
    rmSync(root, { recursive: true, force: true });
  });
  const until = async (what: () => boolean) => { for (let i = 0; i < 500 && !what(); i++) await new Promise((ok) => setTimeout(ok, 10)); assert.ok(what()); };
  const line = (n: number) => runner.think("change-line", { slug: S, what: `Line ${n}`, input: { n, print: "p", how: "shorter" } }), state = (id: number) => (memory.job(id) as JobRecord).state;
  const four = line(4), nine = line(9);
  await until(() => ends.length === 1);
  assert.deepEqual([state(four), state(nine)], ["going", "waiting"]);
  assert.throws(() => line(4), /“Line 4” is still running for this post/);
  assert.throws(() => line(9), /“Line 9” is waiting to start for this post/);
  assert.throws(() => runner.think("change-words", { slug: S, what: "All" }), /for this post/);
  assert.throws(() => runner.run([["status"]], { slug: S, what: "Draw", heavy: false }), /for this post/);
  await runner.stop(nine);
  ends[0]();
  await until(() => state(four) === "done");
  const five = line(5);
  runner.goOn(nine); // it may go on beside another line, as it may begin there
  await until(() => ends.length === 2);
  assert.deepEqual([state(five), state(nine)], ["going", "waiting"]);
  ends[1]();
  await until(() => ends.length === 3);
  ends[2]();
  await until(() => state(nine) === "done");
  const all = runner.think("change-words", { slug: S, what: "All" });
  assert.throws(() => line(7), /“All” is/);
  await runner.stop(all);
});

test("the app saves a line without a question, and says why one is not saved", async () => {
  const kit = begin();
  kit.memory.keepPost({ slug: S, look: "drawn", started: TODAY });
  const server = appServer(kit.root, () => kit.ctx.now, { connected: async () => "missing", memory: kit.memory, runner: kit.ctx.runner });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  after(() => void server.close());
  const { port } = server.address() as AddressInfo, call = (path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; body: string }>((ok, no) => {
    request({ port, host: "127.0.0.1", path, method: body ? "POST" : "GET", headers: { host: `localhost:${port}`, ...headers } }, (res) => {
      let said = "";
      res.setEncoding("utf8").on("data", (d: string) => (said += d)).on("end", () => ok({ status: res.statusCode!, body: said }));
    }).on("error", no).end(body);
  });
  const secret = /name="jauntcut" content="([^"]+)"|data-secret="([^"]+)"/.exec((await call(`/create/${S}/words`)).body), { w, version } = await now(kit);
  assert.ok(secret, "the page has its secret");
  const r = await call("/do/words/type", { "content-type": "application/json", origin: `http://localhost:${port}`, "x-jauntcut": secret[1] ?? secret[2] }, JSON.stringify({ slug: S, n: 5, print: printOf(w, 5), version, from: "list", caption: "Dead trees." }));
  assert.deepEqual([r.status, (JSON.parse(r.body) as Reply).ask, (await lines(kit))[4].caption], [200, undefined, "Dead trees."], r.body);
  const no = await call("/do/words/type", { "content-type": "application/json", origin: `http://localhost:${port}`, "x-jauntcut": secret[1] ?? secret[2] }, JSON.stringify({ slug: S, n: 4, print: printOf(w, 4), version: (await now(kit)).version, from: "list", caption: "9,000 waves came." }));
  assert.deepEqual([no.status, JSON.parse(no.body)], [400, { why: "Not saved. “9,000” has no source." }]);
});

// ---- what a person said no to ----
const HEALTHY = "They had been healthy to the end.", DROPPED = "the ground dropped, and the sea came in", SANK = "the land sank, and the sea came in";
const sunk = (more: Partial<Story> = {}) => story({ lines: withLine(6, { caption: `${HEALTHY} Then ${DROPPED}.`, stay: true }), sources: [{ ...SOURCES[0], backs: [...SOURCES[0].backs!, HEALTHY] }, { ...SOURCES[1], backs: SOURCES[1].backs!.map((b) => (b.startsWith("the ground") ? DROPPED : b)) }], ...more });
const paid = (more: Partial<Carousel> = {}) => carousel({ slides: carousel().slides.map((s, i) => (i === 3 ? { ...s, words: { ...s.words, fee: "The visa costs RM 50 for each person, and you pay it in cash." } } : s)), facts: [...carousel().facts, { url: C, backs: ["you pay it in cash"], checked: TODAY }], ...more });
const toldNow = async (kit: Kit) => toldOf(kit.memory, S, judge((await now(kit)).w, TODAY).alone);
const NAMES = ["Know the price", "A price board"]; // these stand alone on that slide from the start
const toldIn = async (kit: Kit, n: number) => (await toldNow(kit)).filter((t) => t.n === n && !NAMES.includes(t.text));
const openNow = async (kit: Kit, n: number) => (await toldIn(kit, n)).filter((t) => !t.agreed).map((t) => t.text);
// Says yes to all that is asked but for these words, and then to the text.
const approved = async (kit: Kit, but?: string) => {
  const { w } = await now(kit), lines = [...(await toldNow(kit)).filter((t) => t.text !== but && !t.agreed).map(({ text, why }) => ({ text, why })), ...sweptOf(kit.memory, S, judge(w, TODAY).sweeping).filter((t) => !t.agreed).map((t) => ({ text: t.key, why: t.why }))];
  if (lines.length) await press(kit, "agree", { lines });
  return press(kit, "approve", { print: (await stateOf(kit.memory, kit.root, S)).prints.words });
};
const pageOf = async (kit: Kit) => (await wordsStep.page(kit.ctx, { slug: S, query: new URLSearchParams() })).body.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
const NEEDS = /1 line still needs your answer/;
// The same in both kinds of post: a text that two pages stand behind, and the words of one of them changed.
const REFUSALS: { name: string; begin: () => Kit; n: number; put: (words: string) => Record<string, string>; given: (words: string) => object; to: string; next: string; rest: Record<string, string> }[] = [
  { name: "a video", begin: () => begin(sunk()), n: 6, put: (x) => ({ caption: `${HEALTHY} Then ${x}.` }), given: (x) => ({ caption: `${HEALTHY} Then ${x}.` }), to: SANK, next: "the shore went under, and the sea came in", rest: { caption: HEALTHY } },
  { name: "a carousel", begin: () => begin(paid()), n: 4, put: (x) => ({ "w-fee": `The visa costs RM 50 for each person, and ${x}.` }), given: (x) => ({ slide: { words: { title: "Know the price", fee: `The visa costs RM 50 for each person, and ${x}.` } } }), to: "you pay it by card", next: "you pay it at the desk", rest: { "w-fee": "The visa costs RM 50 for each person." } },
];
for (const { name, begin: start, n, put, given, to, next, rest } of REFUSALS) test(`in ${name}, words whose page a person said no to are open until they are agreed to, found, or gone`, async () => {
  const no = async () => {
    const kit = start(), says = Object.values(put(to)).join(" "), lost = leansOn((await now(kit)).w, n).flatMap((l, i) => (says.includes(l.was) ? [] : [i]));
    assert.equal(lost.length, 1);
    await save(kit, n, { ...put(to), gone: lost });
    return kit;
  };
  // Open: asked like any text without a source, and in the way of the approval.
  const kit = await no(), { w } = await now(kit);
  assert.ok(leansOn(w, n).length > 0, "another page still stands behind this text");
  assert.deepEqual([judge(w, TODAY).problems, judge(w, TODAY).alone.filter((a) => a.n === n && !NAMES.includes(a.text))], [[], []]);
  const [open] = await openNow(kit, n);
  assert.ok(open && to.includes(open) && open.length > 10, open);
  assert.deepEqual(await toldIn(kit, n), [{ text: open, n, sort: "nofact", why: "", agreed: false }]);
  const names = (await toldNow(kit)).filter((t) => t.n === n && NAMES.includes(t.text)).map(({ text, why }) => ({ text, why }));
  if (names.length) await press(kit, "agree", { lines: names }); // several at once are marked, and one is named
  assert.ok((await pageOf(kit)).includes(`“${open}” has no source. A fact needs one.`));
  await refused(approved(kit, open), NEEDS);
  // It stays so when something else is saved, by whatever way.
  const other = n === 6 ? { n: 4, a: { caption: "Big waves have causes." }, b: { caption: "Waves have causes." } } : { n: 3, a: { "w-photo": "One from a studio" }, b: { "w-photo": "One photo" } };
  await save(kit, other.n, other.a);
  assert.deepEqual(await openNow(kit, n), [open]);
  await save(kit, other.n, { ...other.b, from: "preview", still: ["nofact"] });
  assert.deepEqual(await openNow(kit, n), [open], "a tick for another text says nothing about this one");
  // Agreed to: out of the way, also after the next change elsewhere.
  await press(kit, "agree", { lines: [{ text: open, why: "" }] });
  await save(kit, other.n, other.a);
  assert.deepEqual((await toldIn(kit, n)).map((t) => [t.text, t.agreed]), [[open, true]]);
  await approved(kit);
  // Found: only by a page for these very words.
  const found = await no(), job = await ask(found, n, "source", { text: open }), page = (backs: string) => ({ sources: [{ claim: "It says so", url: "https://other.example.org/page", backs: [backs], read: "now" }] }), url = ["https://other.example.org/page"];
  assert.match(await hand(found, job, page(n === 6 ? "healthy to the end" : "for each person"), "propose_line", url), /still has no source/);
  assert.match(await hand(found, job, page(open), "propose_line", url), /^Taken/);
  done(found, job);
  assert.deepEqual(await openNow(found, n), [open], "not before it is used");
  await press(found, "use", { job });
  assert.deepEqual(await toldIn(found, n), []);
  await approved(found);
  // Changed to other words: those have no source either. Gone from the text: nothing is left to ask.
  const changed = await no();
  await save(changed, n, put(next));
  const after = await openNow(changed, n);
  assert.ok(after.length === 1 && next.includes(after[0]), after.join());
  await refused(approved(changed, after[0]), NEEDS);
  await save(changed, n, rest);
  assert.deepEqual(await toldIn(changed, n), []);
  await approved(changed);
  // The same for a new version that somebody asked for.
  const wand = await no(), own = await ask(wand, n, "own", { wish: "say it otherwise" });
  assert.match(await hand(wand, own, given(next), "propose_line", []), /^Taken/);
  done(wand, own);
  await press(wand, "use", { job: own });
  assert.equal((await openNow(wand, n)).length, 1);
});

test("a number in words whose page a person said no to is refused, unless a page behind those very words gives it", async () => {
  const text = (x: string) => ({ caption: `${HEALTHY} Then ${x}.` }), kit = begin(sunk({ sources: sunk().sources.map((s, i) => (i ? s : { ...s, claim: "They were healthy, 50 of them" })) }));
  await helps(save(kit, 6, { ...text("the land sank by 50 feet, and the sea came in"), gone: [1] }), "Not saved. “50” has no source."); // the other page says 50, of something else
  await helps(save(kit, 6, { ...text("the land sank up to two metres, and the sea came in"), gone: [1] }), "Not saved. “two metres” has no source.");
  await helps(save(kit, 6, { ...text("the land sank 40 kilometres, and the sea came in"), gone: [1] }), "Not saved. “40” has no source.");
  assert.deepEqual([(await lines(kit))[5].caption, await openNow(kit, 6)], [`${HEALTHY} Then ${DROPPED}.`, []]);
  await save(kit, 6, { ...text("the two shores sank, and the sea came in"), gone: [1] }); // no amount of anything
  assert.deepEqual(await openNow(kit, 6), ["the two shores sank, and the sea came in"]);
  const slides = begin(paid());
  await helps(save(slides, 4, { "w-fee": "The visa costs RM 50 for each person, and you pay RM 50 in cash.", gone: [1] }), "Not saved. “50” has no source.");
  // A page that stands behind these very words too gives them their number, and then nothing is open.
  const both = begin(sunk({ sources: [...sunk().sources, { claim: "It dropped two metres, and the sea came in", url: C, backs: [`Then ${DROPPED}`] }] }));
  await save(both, 6, { ...text("the land sank two metres, and the sea came in"), gone: [leansOn((await now(both)).w, 6).findIndex((l) => l.url === B)] });
  assert.deepEqual(await openNow(both, 6), []);
});

test("a yes ties a page to the words that took the place of its own, and to all of the text only where no place is found", async () => {
  const caption = `${HEALTHY} Then ${SANK}.`, kit = begin(sunk());
  assert.deepEqual(await save(kit, 6, { caption, still: [1] }), {});
  const backs = (await loadStory(kit.root, S)).sources.map((s) => s.backs!.filter((b) => caption.includes(b)));
  assert.deepEqual(backs, [[HEALTHY], [SANK]]);
  assert.deepEqual(await openNow(kit, 6), []);
  const it = begin(paid());
  await save(it, 4, { "w-fee": "The visa costs RM 50 for each person, and you pay it by card.", still: [1] });
  assert.ok((await loadCarousel(it.root, S)).facts[2].backs.every((b) => b.includes("card") && !b.includes("RM 50")));
  // One word in their place takes those beside it along, for it may be said anywhere.
  const one = begin(), short = "The first clue stood across the Pacific: trees, upright in salt marsh.";
  await save(one, 5, { caption: short, still: [0, 1] });
  assert.equal((await loadStory(one.root, S)).sources[1].backs![0], "Pacific: trees, upright");
  // Nothing of the old words is left to tell the place by.
  const all = begin();
  await save(all, 7, { caption: "Two slabs press together.", still: [0] });
  assert.ok((await loadStory(all.root, S)).sources[1].backs!.includes("Two slabs press together"));
});

test("a word for an amount is worth the same in all three languages", async () => {
  const words: [Language, string, string][] = [
    ["hi", "सैकड़ों लोग चले गए", "Hundreds of people left"], ["hi", "हज़ारों लोग चले गए", "Thousands of people left"], ["hi", "लाखों लोग चले गए", "Hundreds of thousands of people left"], ["hi", "लाखों लोग चले गए", "Millions of people left"], ["hi", "करोड़ों लोग चले गए", "Tens of millions of people left"],
    ["hi", "आधे लोग चले गए", "Half of the people left"], ["hi", "एक तिहाई लोग चले गए", "A third of the people left"], ["hi", "दो तिहाई लोग चले गए", "Two-thirds of the people left"], ["hi", "एक चौथाई लोग चले गए", "A quarter of the people left"], ["hi", "तीन चौथाई लोग चले गए", "Three quarters of the people left"],
    ["hi", "दोगुने लोग चले गए", "Twice as many people left"], ["hi", "दोगुने लोग चले गए", "The number of people doubled"], ["hi", "तिगुने लोग चले गए", "Three times as many people left"], ["hi", "डेढ़ घंटे में लोग चले गए", "People left in one and a half hours"], ["hi", "डेढ़ घंटे में लोग चले गए", "People left in an hour and a half"], ["hi", "ढाई घंटे में लोग चले गए", "People left in two and a half hours"], ["hi", "साढ़े तीन घंटे में लोग चले गए", "People left in three and a half hours"], ["hi", "दर्जनों लोग चले गए", "Dozens of people left"],
    ["mr", "शेकडो लोक निघून गेले", "Hundreds of people left"], ["mr", "हजारो लोक निघून गेले", "Thousands of people left"], ["mr", "लाखो लोक निघून गेले", "Hundreds of thousands of people left"], ["mr", "अर्धे लोक निघून गेले", "Half of the people left"], ["mr", "एक तृतीयांश लोक निघून गेले", "One third of the people left"], ["mr", "दुप्पट लोक निघून गेले", "Double the number of people left"], ["mr", "दीड तासात लोक निघून गेले", "People left in one and a half hours"], ["mr", "अडीच तासात लोक निघून गेले", "People left in 2.5 hours"], ["mr", "डझनभर लोक निघून गेले", "A dozen people left"],
  ];
  const takes = async (language: Language, text: string, claim: string) => {
    const kit = begin(story({ language, lines: withLine(4, { caption: language === "hi" ? "लोग चले गए।" : "लोक गेले." }) })), job = await ask(kit, 4, "own", { wish: "say how many" });
    return hand(kit, job, { caption: `${text}।`, sources: [{ claim, url: C, backs: [text], read: "now" }] }, "propose_line", [C]);
  };
  const none = /no page behind these words gives it|whose claim does not give it/;
  for (const [l, text, claim] of words) assert.match(await takes(l, text, claim), /^Taken/, `${text}: ${claim}`);
  // Another amount stays another amount.
  for (const [l, text, claim] of [["hi", "हज़ारों लोग चले गए", "Hundreds of people left"], ["hi", "करोड़ों लोग चले गए", "Thousands of people left"], ["hi", "आधे लोग चले गए", "A third of the people left"], ["hi", "दो तिहाई लोग चले गए", "A third of the people left"], ["hi", "एक तिहाई लोग चले गए", "It was the third time that people left"], ["mr", "दुप्पट लोक निघून गेले", "People left"], ["mr", "दीड तासात लोक निघून गेले", "People left in one hour"]] as [Language, string, string][]) assert.match(await takes(l, text, claim), none, `${text}: ${claim}`);
  // Typed on a line whose page says it in English, handed in with the words it moves to, and an English post as before.
  const kit = begin(story({ language: "hi", lines: withLine(4, { caption: "लोग रात में ही चले गए।" }), sources: [...SOURCES, { claim: "Hundreds of people left that night", url: C, backs: ["लोग रात में ही चले गए"], checked: TODAY }] }));
  assert.deepEqual(await save(kit, 4, { caption: "सैकड़ों लोग रात में ही चले गए।" }), {});
  const job = await ask(kit, 4, "simpler");
  assert.match(await hand(kit, job, { caption: "रात में सैकड़ों लोग गए।", moves: [{ was: "लोग रात में ही चले गए", now: "रात में सैकड़ों लोग गए" }] }, "propose_line", []), /^Taken/);
  const en = begin(story({ sources: [...SOURCES, { claim: "Hundreds of thousands left", url: C, backs: ["A great wave needs a cause"], checked: TODAY }] }));
  await helps(save(en, 4, { caption: "A great wave needs a cause, and millions left." }), "Not saved. “millions” has no source.");
});

test("a carousel whose file has no numbers of our own gets no empty list of them, and has only moved without one", async () => {
  const slide = { words: { title: "Know the price", fee: "The visa costs RM 50 each." } }, moves = [{ was: "The visa costs RM 50 for each person", now: "The visa costs RM 50 each" }];
  for (const [it, own] of [[carousel(), undefined], [carousel({ own: [] }), []]] as [Carousel, string[] | undefined][]) {
    const kit = begin(it), job = await ask(kit, 4, "shorter");
    assert.match(await hand(kit, job, { slide, moves }), /^Taken/);
    const { w } = await now(kit), { next } = putIn(w, "", resultOf(kit.memory.job(job)!) as never, (n) => printOf(w, n));
    assert.deepEqual([onlyMoved(w, next, 4), (next.it as Carousel).own], ["moved", own]);
    assert.equal(onlyMoved(w, { ...next, it: { ...next.it, own: ["RM 50 each"] } } as Words, 4), "changed");
  }
  const w: Words = { kind: "carousel", it: carousel() };
  assert.equal(onlyMoved(w, { ...w, it: carousel({ own: [] }) }, 4), "same");
});

test("a correction takes one of two equal words out, but no number and no negation", () => {
  const made = (was: string, is: string, language?: Language) => putOne({ kind: "story", it: story({ language, lines: withLine(4, { caption: was }) }) }, { n: 4, how: "correct", given: { caption: is, sources: [] } });
  for (const [was, is] of [["It ran into the the villages.", "It ran into the villages."], ["It needs a a cause.", "It needs a cause."], ["The the wave came.", "The wave came."], ["It ran into the the vilages.", "It ran into the villages."], ["It came and and and went.", "It came and went."]])
    assert.deepEqual([made(was, is).errors, made(was, is).unsure], [[], undefined], was);
  for (const [was, is] of [["There was no no reason.", "There was no reason."], ["They had ten ten boats.", "They had ten boats."], ["They saw it. It burned.", "They saw it burned."], ["It was a wave, a big one.", "It was a wave, big one."], ["It ran into the villages.", "It ran into villages."]])
    assert.ok(made(was, is).errors.some((e) => /never what is said|leaves the numbers/.test(e)), was);
  // Twice the same is often right in Hindi and Marathi, and in some names, so there it is asked.
  assert.deepEqual(made("लहर कभी कभी आती है।", "लहर कभी आती है।", "hi").unsure, ["“कभी कभी” is now “कभी”"]);
  assert.deepEqual(made("They sailed to Bora Bora then.", "They sailed to Bora then.").unsure, ["“bora bora” is now “bora”"]);
  assert.equal(made("They had had a cause.", "They had a cause.").unsure?.length, 1);
});

test("months, weekdays and negations are those of the post’s own language, and a misspelt one is asked about", () => {
  const made = (was: string, is: string, language?: Language) => putOne({ kind: "story", it: story({ language, lines: withLine(4, { caption: was }) }) }, { n: 4, how: "correct", given: { caption: is, sources: [] } });
  for (const [was, is, l] of [["लोग नदी मे नहाते थे।", "लोग नदी में नहाते थे।", "hi"], ["लोग आज भी नही आते।", "लोग आज भी नहीं आते।", "hi"], ["लहर जनवरि में आई।", "लहर जनवरी में आई।", "hi"], ["लहर सोमबार को आई।", "लहर सोमवार को आई।", "hi"], ["लाट जानेवारि महिन्यात आली.", "लाट जानेवारी महिन्यात आली.", "mr"], ["लाट आली नाहि.", "लाट आली नाही.", "mr"]] as [string, string, Language][])
    assert.deepEqual([made(was, is, l).errors, made(was, is, l).unsure?.length], [[], 1], was);
  for (const [was, is, l] of [["लाट मे महिन्यात आली.", "लाट मी महिन्यात आली.", "mr"], ["लहर जून में आई।", "लहर जुलाई में आई।", "hi"], ["लहर नहीं आई।", "लहर नई आई।", "hi"], ["लहर नई आई।", "लहर नहीं आई।", "hi"], ["लाट आली नाही.", "लाट आली नारी.", "mr"]] as [string, string, Language][])
    assert.ok(made(was, is, l).errors.some((e) => /never what is said/.test(e)), was);
});

test("British and newer words are words, and what a number is counted in changes only with a question", () => {
  const made = (was: string, is: string) => putOne({ kind: "story", it: story({ lines: withLine(4, { caption: was }) }) }, { n: 4, how: "correct", given: { caption: is, sources: [] } });
  for (const [was, is] of [["It took 40 tonnes of salt.", "It took 40 tons of salt."], ["It is 3 metres deep.", "It is 3 metros deep."], ["The fjord froze.", "The fjords froze."], ["The ceasefire held.", "The ceasefires held."], ["A storey burned.", "A story burned."], ["The seabed rose.", "The seabeds rose."], ["The harbour burned.", "The harbours burned."], ["It took 3 metrs.", "It took 3 metres."], ["It took ten huors.", "It took ten hours."], ["It took two mils.", "It took two miles."]])
    assert.deepEqual([made(was, is).errors, made(was, is).unsure?.length], [[], 1], was);
  for (const [was, is] of [["It is 3 metres deep.", "It is 3 meters deep."], ["It is 3 kilometers off.", "It is 3 kilometres off."], ["The colour faded.", "The color faded."], ["They organised it.", "They organized it."], ["Forty pepole left.", "Forty people left."], ["The harbuor burned.", "The harbour burned."]])
    assert.deepEqual([made(was, is).errors, made(was, is).unsure], [[], undefined], was);
});

test("in a correction a tag of the voice stays before the same word", () => {
  const caption = "The town, near Huu-ay-aht, burned at nigt.", say = "The town, near Hoo-ay-aht, [pause] burned at nigt.";
  const errors = (now: string, old = say) => putOne({ kind: "story", it: story({ lines: withLine(4, { caption, say: old }) }) }, { n: 4, how: "correct", given: { caption: "The town, near Huu-ay-aht, burned at night.", say: now, sources: [] } }).errors.join();
  assert.equal(errors("The town, near Hoo-ay-aht, [pause] burned at night."), "");
  for (const moved of ["[pause] The town, near Hoo-ay-aht, burned at night.", "The town, near Hoo-ay-aht, burned [pause] at night.", "The town, near [pause] Hoo-ay-aht, burned at night.", "The town, near Hoo-ay-aht, burned at night. [pause]"]) assert.match(errors(moved), /in the same places/, moved);
  // Also before a word that was put right, and after two that became one.
  assert.equal(errors("The town, near Hoo-ay-aht, burned at [softly] night.", "The town, near Hoo-ay-aht, burned at [softly] nigt."), "");
  const lot = putOne({ kind: "story", it: story({ lines: withLine(4, { caption: "We saw alot of waves here.", say: "We saw alot of [softly] waves here." }) }) }, { n: 4, how: "correct", given: { caption: "We saw a lot of waves here.", say: "We saw a lot of [softly] waves here.", sources: [] } });
  assert.deepEqual(lot.errors, []);
});

test("a correction of typed text is shown also where that text lacks a source, and its own faults still count", async () => {
  const kit = begin(), job = await ask(kit, 4, "correct", { draft: { caption: "A great wave neds a cause, and 9,000 looked for it." } }), caption = "A great wave needs a cause, and 9,000 looked for it.";
  assert.match(await hand(kit, job, { caption }, "propose_line", []), /^Taken/);
  done(kit, job);
  const { w } = await now(kit), r = resultOf(kit.memory.job(job)!) as Parameters<typeof stillWrong>[3], next = putIn(w, "", r, (n) => printOf(w, n)).next;
  assert.ok(judge(next, TODAY).problems.some((p) => p.includes("without a source")));
  assert.deepEqual(stillWrong(kit.ctx, w, next, r), []);
  assert.ok(!(await pageOf(kit)).includes("This version no longer fits"));
  await helps(press(kit, "use", { job }), "Not saved. “9,000” has no source.");
  const stray = { ...next, it: { ...next.it, sources: [...(next.it as Story).sources, { claim: "c", url: C, backs: ["words that nobody says"], checked: TODAY }] } } as Words;
  assert.deepEqual(stillWrong(kit.ctx, w, stray, r), ['a source backs "words that nobody says", which the script does not say']);
  const slides = begin(carousel()), fee = await ask(slides, 4, "correct", { draft: { fee: "The visa costs RM 90 for each persn." } });
  assert.match(await hand(slides, fee, { slide: { words: { title: "Know the price", fee: "The visa costs RM 90 for each person." } } }, "propose_line", []), /^Taken/);
  done(slides, fee);
  assert.ok(!(await pageOf(slides)).includes("This version no longer fits"));
});

// ---- after a No, and while words are open: what is new, says something and has no source behind it is open too ----
const HI = { ill: "गाँव के लोग बीमार थे", sank: "ज़मीन धँस गई और समुद्र भीतर आ गया", rest: "लोग अंत तक स्वस्थ रहे।" };
const hindi = (text = `${HI.rest} ${HI.sank}।`, second = HI.sank) => begin({ ...story({ language: "hi" as Language }), lines: [{ caption: "एक लहर आई।" }, { caption: text }, { caption: "लहर समुद्र के पार गई।" }], questions: [], sources: [{ claim: "They were well", url: A, backs: ["लोग अंत तक स्वस्थ रहे"], checked: TODAY }, { claim: "The land fell", url: B, backs: [second], checked: TODAY }] });
// Saves it, with a No to what the pages of these sites say: then those no longer stand behind the line.
const answered = async (kit: Kit, n: number, body: Record<string, unknown>, no: string[] = []) => save(kit, n, { ...body, gone: leansOn((await now(kit)).w, n).flatMap((l, i) => (l.sort === "source" && no.includes(l.url!) ? [i] : [])) });
const blocked = async (kit: Kit, n: number) => { // one open point by itself keeps the text from being approved
  const [text] = await openNow(kit, n);
  if (text) await refused(approved(kit, text), NEEDS);
};
const KING = `${HEALTHY} Then the king was murdered.`;
const kingOpen = async () => { const kit = begin(sunk()); await answered(kit, 6, { caption: KING }, [B]); assert.deepEqual(await openNow(kit, 6), ["the king was murdered"]); return kit; };
const cardOpen = async () => { const kit = begin(paid()); await answered(kit, 4, { "w-fee": "The visa costs RM 50 for each person, and you pay it by card." }, [C]); assert.deepEqual(await openNow(kit, 4), ["you pay it by card"]); return kit; };

test("after a No the new words are open wherever they stand in the line or on the slide", async () => {
  const cases: [() => Kit, number, Record<string, string>, string, string[]][] = [
    [() => begin(sunk()), 6, { caption: `The king was murdered that night. ${HEALTHY}` }, B, ["The king was murdered that night"]],
    [() => begin(sunk()), 6, { caption: "After the king was murdered, they had been healthy to the end." }, B, ["After the king was murdered"]],
    [() => begin(paid()), 4, { "w-fee": "Pay only by card: The visa costs RM 50 for each person." }, C, ["Pay only by card"]],
    [() => begin(paid()), 4, { "w-title": "Tourists are robbed here", "w-fee": "The visa costs RM 50 for each person." }, C, ["Tourists are robbed here"]],
    [() => begin(carousel({ caption: "Every office is shut on Sunday. You pay it in cash.\n\n#malaysia", facts: [...carousel().facts, { url: C, backs: ["You pay it in cash"], checked: TODAY }] })), 0, { caption: "Kings pay with gold. Every office is shut on Sunday.\n\n#malaysia #gold" }, C, ["Kings pay with gold."]],
    [() => hindi(), 2, { caption: `राजा की हत्या हुई। ${HI.rest}` }, B, ["राजा की हत्या हुई"]],
  ];
  for (const [start, n, body, url, open] of cases) {
    const kit = start();
    await answered(kit, n, body, [url]);
    assert.deepEqual(await openNow(kit, n), open, Object.values(body).join(" | "));
    if (n !== 2) await blocked(kit, n); // the Hindi script is too short to be approved
  }
});

test("after a No a new number is refused wherever it stands", async () => {
  const numbered = () => begin(sunk({ sources: sunk().sources.map((s, i) => (i ? s : { ...s, claim: "They were healthy, 50 of them" })) }));
  await helps(answered(numbered(), 6, { caption: `The land sank two metres. ${HEALTHY}` }, [B]), "Not saved. “two metres” has no source.");
  await helps(answered(numbered(), 6, { caption: `The land sank 50 feet. ${HEALTHY}` }, [B]), "Not saved. “50” has no source.");
  await helps(answered(begin(paid()), 4, { "w-fee": "Bring RM 50 by card: The visa costs RM 50 for each person." }, [C]), "Not saved. “50” has no source.");
  const kit = hindi();
  await helps(answered(kit, 2, { caption: `ज़मीन दो मीटर धँसी। ${HI.rest}` }, [B]), "Not saved. “दो मीटर” has no source.");
  assert.equal((await lines(kit))[1].caption, `${HI.rest} ${HI.sank}।`);
});

test("open words that are said in another way or place stay open, and go only with nothing new in their stead", async () => {
  for (const [caption, open] of [
    [`That night the king was killed. ${HEALTHY}`, ["That night the king was killed"]],
    [`Then the king was murdered. ${HEALTHY}`, ["the king was murdered"]],
    ["The king was killed, but they stayed healthy until the end.", ["The king was killed"]], // with a Yes for the other page
    [`${HEALTHY} The queen fled.`, ["The queen fled"]],
    [`${KING} His wife fled.`, ["the king was murdered", "His wife fled"]],
    [`${HEALTHY} Then the king was not murdered.`, ["the king was not murdered"]],
    [HEALTHY, []],
  ] as [string, string[]][]) {
    const kit = await kingOpen();
    await answered(kit, 6, { caption });
    assert.deepEqual(await openNow(kit, 6), open, caption);
    await blocked(kit, 6);
  }
  for (const [fee, open] of [["Cards are taken. The visa costs RM 50 for each person.", ["Cards are taken."]], ["The visa costs RM 50 for each person.", []]] as [string, string[]][]) {
    const kit = await cardOpen();
    await answered(kit, 4, { "w-fee": fee });
    assert.deepEqual(await openNow(kit, 4), open, fee);
  }
  const kit = hindi();
  await answered(kit, 2, { caption: `${HI.rest} राजा की हत्या हुई।` }, [B]);
  await answered(kit, 2, { caption: `उस रात राजा मारा गया। ${HI.rest}` });
  assert.deepEqual(await openNow(kit, 2), ["उस रात राजा मारा गया"]);
  await answered(kit, 2, { caption: HI.rest });
  assert.deepEqual(await openNow(kit, 2), []);
});

test("in a line with open words a new number needs a page behind those very words, whoever brings it", async () => {
  const kit = begin(sunk({ sources: sunk().sources.map((s, i) => (i ? s : { ...s, claim: "They were healthy, 50 of them" })) }));
  await answered(kit, 6, { caption: KING }, [B]);
  await helps(answered(kit, 6, { caption: `${HEALTHY} Then 50 kings were murdered.` }), "Not saved. “50” has no source.");
  const yes = begin(sunk({ sources: sunk().sources.map((x, i) => (i ? x : { ...x, claim: "They were healthy, 50 of them" })) }));
  await answered(yes, 6, { caption: KING }, [B]);
  await answered(yes, 6, { caption: "The king was killed, but they stayed healthy until the end, all 50 of them." }); // the page that the Yes is about gives it
  assert.deepEqual(await openNow(yes, 6), ["The king was killed"]);
  const job = await ask(kit, 6, "own", { wish: "say how many" });
  assert.match(await hand(kit, job, { caption: `${HEALTHY} Then 50 kings were murdered.` }, "propose_line", []), /"50".*no source/s);
});

// A whole new version, handed in as the assistant does.
const anew = async (kit: Kit, change: (it: Story & Carousel) => object) => {
  const { it } = (await now(kit)).w as unknown as { it: Story & Carousel }, job = (await press(kit, "all", { how: "own", wish: "Make it livelier" })).job!, list = it.sources ?? it.facts;
  [A, B, C].forEach((u) => kit.memory.addOpened(job, u, TODAY));
  const sources = list.map((s) => ({ claim: "claim" in s ? s.claim : "What it says, RM 50 and 14 days", url: s.url, backs: s.backs ?? [], read: "now" }));
  const given = { title: it.title, ...(it.lines ? { lines: it.lines, questions: it.questions } : { type: it.type, slides: it.slides, caption: it.caption, own: [] }), sources, doubts: [], differ: [], noSource: [] as { text: string; why: string }[], ...change(it) };
  const run = () => (wordsJobs[1].tools.find((x) => x.name === "save_words") as JobTool).run(kit.toolCtx(job), given as never) as Promise<string>;
  given.noSource = [...(await run()).matchAll(/^- "(.*)" has no source: give it one/gm)].map((m) => ({ text: m[1], why: "It states no fact" }));
  assert.match(await run(), /^Taken/);
  kit.memory.changeJob(job, { state: "done" });
  await press(kit, "use", { job });
};
test("a whole new version keeps open words open, line by line, and asks nothing new of the other lines", async () => {
  const story6 = (caption: string, more: Story["lines"] = []) => (it: Story) => ({ lines: it.lines.flatMap((l, i) => (i === 5 ? [{ ...l, caption }, ...more] : i === 9 ? [{ ...l, caption: "In 1996, researchers in Japan opened the dusty records of that strange wave." }] : [l])) });
  const kit = await kingOpen();
  await anew(kit, story6(`${HEALTHY} Then the old king was killed.`));
  assert.deepEqual(await openNow(kit, 6), ["the old king was killed"]);
  await blocked(kit, 6);
  assert.deepEqual(await openNow(kit, 10), []);
  const split = await kingOpen();
  await anew(split, story6(HEALTHY, [{ caption: "The king was killed, and they slid beneath the sea.", stay: true }]));
  assert.ok((await openNow(split, 7)).some((t) => t.includes("king was killed")), (await openNow(split, 7)).join());
  const gone = await kingOpen();
  await anew(gone, story6(HEALTHY));
  assert.deepEqual([await openNow(gone, 6), await openNow(gone, 10)], [[], ["opened the dusty"]]); // nowhere to be found, it may be said in what is new elsewhere
  await approved(gone);
  const found = await kingOpen();
  await anew(found, (it) => ({ ...story6(`${HEALTHY} Then the old king was killed.`)(it), sources: [...it.sources.map((s) => ({ claim: s.claim, url: s.url, backs: s.backs ?? [], read: "now" })), { claim: "The old king was killed", url: C, backs: ["the old king was killed"], read: "now" }] }));
  assert.deepEqual(await openNow(found, 6), []);
  const slides = await cardOpen();
  await anew(slides, (it) => ({ slides: it.slides.map((s, i) => (i === 3 ? { ...s, words: { ...s.words, fee: "The visa costs RM 50 for each person, and cards are fine." } } : s)) }));
  assert.deepEqual(await openNow(slides, 4), ["cards are fine"]);
});

test("a source for a part of the open words leaves the rest of them open", async () => {
  const kit = begin(sunk()), text = "the king was murdered, and the sea came in", page = (backs: string) => ({ sources: [{ claim: "It says so", url: C, backs: [backs], read: "now" }] });
  await answered(kit, 6, { caption: `${HEALTHY} Then ${text}.` }, [B]);
  assert.deepEqual(await openNow(kit, 6), [text]);
  const job = await ask(kit, 6, "source", { text });
  assert.match(await hand(kit, job, page("the sea came in"), "propose_line", [C]), /^Taken[\s\S]*still have no source[\s\S]*the king was murdered/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual(await openNow(kit, 6), ["the king was murdered"]);
  await blocked(kit, 6);
  const more = await ask(kit, 6, "source", { text: "the king was murdered" });
  assert.match(await hand(kit, more, page("the king was murdered"), "propose_line", [C]), /^Taken/);
  done(kit, more);
  await press(kit, "use", { job: more });
  assert.deepEqual(await openNow(kit, 6), []);
  await approved(kit);
  // Agreed to as a whole, the part that is left is agreed to as well.
  const slide = await cardOpen(), card = await ask(slide, 4, "source", { text: "you pay it by card" });
  assert.match(await hand(slide, card, page("by card"), "propose_line", [C]), /^Taken/);
  done(slide, card);
  const agreed = await cardOpen(), same = await ask(agreed, 4, "source", { text: "you pay it by card" });
  assert.match(await hand(agreed, same, page("by card"), "propose_line", [C]), /^Taken/);
  done(agreed, same);
  await press(agreed, "agree", { lines: [{ text: "you pay it by card", why: "" }] });
  await press(slide, "use", { job: card });
  await press(agreed, "use", { job: same });
  assert.deepEqual([await openNow(slide, 4), await openNow(agreed, 4)], [["you pay it"], []]);
});

test("in a line of one source too, a No is remembered when a source is found for a part of it", async () => {
  const kit = begin();
  await answered(kit, 7, { caption: "Under that coast the king was murdered, and the sea came in." }, [B]);
  const [line] = await toldIn(kit, 7);
  assert.deepEqual([line.text, line.why, line.agreed], ["Under that coast the king was murdered, and the sea came in.", SAID_NO, false]);
  const job = await ask(kit, 7, "source", { text: line.text });
  assert.match(await hand(kit, job, { sources: [{ claim: "The sea came in", url: C, backs: ["the sea came in"], read: "now" }] }, "propose_line", [C]), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual(await openNow(kit, 7), ["the king was murdered"]);
  // Agreed to while it stood alone, it is not asked about again.
  const yes = begin();
  await answered(yes, 7, { caption: "Under that coast the king was murdered, and the sea came in." }, [B]);
  await press(yes, "agree", { lines: [{ text: line.text, why: SAID_NO }] });
  const later = await ask(yes, 7, "own", { wish: "Find a source for the sea" });
  assert.match(await hand(yes, later, { caption: line.text, sources: [{ claim: "The sea came in", url: C, backs: ["the sea came in"], read: "now" }] }, "propose_line", [C]), /^Taken/);
  done(yes, later);
  await press(yes, "use", { job: later });
  assert.deepEqual(await openNow(yes, 7), []);
});

test("words of a source that run over two lines are asked about in the line that changed, and stay behind the other", async () => {
  const over = `${DROPPED} Under that coast one plate of the Earth slides beneath another`, kit = () => begin(sunk({ lines: withLine(6, { caption: `${HEALTHY} Then ${DROPPED}`, stay: true }), sources: [sunk().sources[0], { ...SOURCES[1], backs: [...SOURCES[1].backs!.filter((b) => !/^(the ground|one plate)/.test(b)), over] }] }));
  const backs = async (k: Kit) => (await loadStory(k.root, S)).sources[1].backs!;
  const no = kit(), yes = kit();
  await answered(no, 6, { caption: `${HEALTHY} Then the king was murdered` }, [B]);
  assert.deepEqual([await openNow(no, 6), await openNow(no, 7)], [["the king was murdered"], []]);
  assert.ok((await backs(no)).includes("Under that coast one plate of the Earth slides beneath another"));
  await blocked(no, 6);
  await answered(yes, 6, { caption: `${HEALTHY} Then ${SANK}` });
  assert.deepEqual([await openNow(yes, 6), await openNow(yes, 7)], [[], []]);
  assert.ok((await backs(yes)).includes(SANK) && (await backs(yes)).some((b) => b.startsWith("Under that coast")));
});

test("a No to words that only turn it round leaves them open", async () => {
  const ill = begin(sunk({ lines: withLine(6, { caption: `${HEALTHY} And they were ill.`, stay: true }), sources: [sunk().sources[0], { ...SOURCES[1], backs: [...SOURCES[1].backs!.filter((b) => !b.startsWith("the ground")), "they were ill"] }] }));
  await answered(ill, 6, { caption: `${HEALTHY} And they were not.` }, [B]);
  assert.deepEqual(await openNow(ill, 6), ["they were not"]);
  await blocked(ill, 6);
  const hi = hindi(`${HI.rest} ${HI.ill}।`, HI.ill);
  await answered(hi, 2, { caption: `${HI.rest} ये नहीं थे।` }, [B]);
  assert.deepEqual(await openNow(hi, 2), ["ये नहीं थे"]);
  const slide = begin(paid());
  await answered(slide, 4, { "w-fee": "The visa costs RM 50 for each person, and it is not." }, [C]);
  assert.deepEqual(await openNow(slide, 4), ["it is not"]);
  // What says nothing at all leaves nothing to ask.
  const none = begin(sunk());
  await answered(none, 6, { caption: `${HEALTHY} And so they were.` }, [B]);
  assert.deepEqual(await openNow(none, 6), []);
});

test("shorter text, spelling, other order and a Yes ask nothing new, also beside open words", async () => {
  // Nothing was said no to: nothing is open, whatever is typed.
  for (const caption of [`${HEALTHY} Then the ground dropped.`, `To the end they had been healthy. Then ${DROPPED}.`, `${HEALTHY} Then ${SANK}.`, `Then the sea came in, and the ground dropped. ${HEALTHY}`, "They stayed well, and then the land went down."]) {
    const kit = begin(sunk());
    await answered(kit, 6, { caption });
    assert.deepEqual(await openNow(kit, 6), [], caption);
  }
  // Beside open words, that stay as they are.
  const long = `${HEALTHY} Some peeple stood there quietly. Then the king was murdered.`, wide = () => begin(sunk({ lines: withLine(6, { caption: `${HEALTHY} Some peeple stood there quietly. Then ${DROPPED}.`, stay: true }) }));
  for (const [caption, open] of [
    [`${HEALTHY} Some people stood there quietly. Then the king was murdered.`, ["the king was murdered"]],
    [`${HEALTHY} Peeple stood there. Then the king was murdered.`, ["the king was murdered"]],
    [`${HEALTHY} Quietly some peeple stood there. Then the king was murdered.`, ["the king was murdered"]],
    [`To the end they had been healthy. Some peeple stood there quietly. Then the king was murdered.`, ["the king was murdered"]],
    [`They stayed well until the end. Some peeple stood there quietly. Then the king was murdered.`, ["the king was murdered"]],
    [`${HEALTHY} Some peeple stood there quietly. Then the king was murdred.`, ["the king was murdred"]],
    [`${HEALTHY} Some peeple stood there quietly. Then the king.`, ["the king"]],
  ] as [string, string[]][]) for (const agreed of [false, true]) {
    const kit = wide();
    await answered(kit, 6, { caption: long }, [B]);
    if (agreed) await press(kit, "agree", { lines: [{ text: "the king was murdered", why: "" }] });
    await answered(kit, 6, { caption });
    if (!agreed) assert.deepEqual(await openNow(kit, 6), open, caption);
    else if (!caption.includes("murdred")) assert.deepEqual(await openNow(kit, 6), [], `agreed: ${caption}`);
  }
  // A mistake put right in words that were agreed to.
  const spelt = begin(sunk());
  await answered(spelt, 6, { caption: `${HEALTHY} Then the king was murdred.` }, [B]);
  await press(spelt, "agree", { lines: [{ text: "the king was murdred", why: "" }] });
  await answered(spelt, 6, { caption: KING });
  assert.deepEqual((await toldIn(spelt, 6)).map((t) => [t.text, t.agreed]), [["the king was murdered", true]]);
  await approved(spelt);
  // But other words, and a "not" that came or went, say something else.
  for (const caption of [`${HEALTHY} Then the queen was murdered.`, `${HEALTHY} Then the king was not murdered.`]) {
    const kit = await kingOpen();
    await press(kit, "agree", { lines: [{ text: "the king was murdered", why: "" }] });
    await answered(kit, 6, { caption });
    assert.equal((await openNow(kit, 6)).length, 1, caption);
  }
  const turned = begin(sunk());
  await answered(turned, 6, { caption: `${HEALTHY} Then the king was not murdered.` }, [B]);
  await press(turned, "agree", { lines: [{ text: "the king was not murdered", why: "" }] });
  await answered(turned, 6, { caption: KING });
  assert.deepEqual(await openNow(turned, 6), ["the king was murdered"]);
  // On a slide and in Hindi.
  const slide = await cardOpen();
  await answered(slide, 4, { "w-fee": "RM 50 is what the visa costs for each person, and you pay it by card." });
  assert.deepEqual(await openNow(slide, 4), ["you pay it by card"]);
  const hi = hindi();
  await answered(hi, 2, { caption: `अंत तक लोग स्वस्थ रहे। समुद्र भीतर आ गया।` });
  assert.deepEqual(await openNow(hi, 2), []);
});

test("after a No the reason that is kept says so, and is told apart from words that somebody only wrote", async () => {
  const kit = begin(), reason = async (n: number) => (await toldNow(kit)).filter((t) => t.n === n).map((t) => t.why);
  await answered(kit, 7, { caption: "Under that coast one plate of the Earth slides below another." }, [B]);
  await save(kit, 4, { caption: "A great wave needs a reason, and here there was none." });
  assert.deepEqual([await reason(7), await reason(4)], [[SAID_NO], ["You wrote this yourself"]]);
  const slides = begin(carousel());
  await answered(slides, 4, { "w-fee": "Ask what it costs." }, [B]);
  assert.equal((await toldNow(slides)).find((t) => t.text.startsWith("Ask what"))?.why, SAID_NO);
  await approved(slides);
});

// ---- the same claim somewhere else in the post ----
const PLATE = LINES[6].caption, CEDARS = LINES[4].caption, agreeTo = async (kit: Kit, n: number) => press(kit, "agree", { lines: (await toldIn(kit, n)).filter((t) => !t.agreed).map(({ text, why }) => ({ text, why })) });
// Line 6 with other words, said No to, and agreed to where that is asked for.
const lineSix = async (words: string, agreed = false) => { const kit = begin(sunk()); await answered(kit, 6, { caption: `${HEALTHY} ${words}` }, [B]); assert.equal((await openNow(kit, 6)).length, 1, words); if (agreed) await agreeTo(kit, 6); return kit; };

test("words that were said no to are open in any other line they are typed into, also when they were deleted first", async () => {
  for (const [n, caption, open] of [
    [7, `The king was murdered. ${PLATE}`, "The king was murdered"],
    [7, `${PLATE} Then the old king was murdered.`, "the old king was murdered"],
    [5, `${CEDARS} THE KING WAS MURDERED.`, "THE KING WAS MURDERED"],
    [7, `${PLATE} Murdered was the king.`, "Murdered was the king"],
    [7, `${PLATE} The king was killed.`, "The king was killed"],
  ] as [number, string, string][]) for (const first of ["typed", "deleted"]) {
    const kit = await kingOpen(), steps = [() => answered(kit, n, { caption }), () => answered(kit, 6, { caption: HEALTHY })];
    for (const step of first === "typed" ? steps : steps.reverse()) await step();
    assert.equal((await openNow(kit, n)).map((t) => t.replace(/^Then /, "")).join(), open, `${first}: ${caption}`);
    assert.deepEqual(await openNow(kit, 6), []);
    await blocked(kit, n);
  }
  // The assistant's new version of another line is told so, and leaves it open too.
  const kit = await kingOpen(), job = await ask(kit, 7, "own", { wish: "Say what became of the king" }), caption = `${PLATE} The king was murdered there.`;
  assert.match(await hand(kit, job, { caption }), /^Taken[\s\S]*still have no source[\s\S]*The king was murdered there/);
  done(kit, job);
  await press(kit, "use", { job });
  assert.deepEqual([await openNow(kit, 7), await openNow(kit, 6)], [["The king was murdered there"], ["the king was murdered"]]);
  // A Yes for the page behind the rest of that line does not cover it.
  const yes = await kingOpen();
  await answered(yes, 7, { caption: "The king was murdered, and under that coast one plate of the Earth slides below another." });
  assert.deepEqual(await openNow(yes, 7), ["The king was murdered"]);
  // On a slide, in the caption, and in Hindi.
  for (const [n, body, open] of [[2, { "w-apply": "Apply 14 days before you fly, and pay by card." }, ["pay by card"]], [0, { caption: `${carousel().caption.replace("Sunday.", "Sunday, and you pay it by card.")}` }, ["you pay it by card"]]] as [number, Record<string, string>, string[]][]) {
    const slides = await cardOpen();
    await answered(slides, 4, { "w-fee": "The visa costs RM 50 for each person." });
    await answered(slides, n, body);
    assert.deepEqual((await openNow(slides, n)).filter((t) => t.includes("card")).map((t) => t.replace(/^and /, "")), open);
  }
  const hi = begin({ ...story({ language: "hi" as Language }), lines: [{ caption: "एक लहर आई।" }, { caption: `${HI.rest} ${HI.sank}।` }, { caption: "लहर समुद्र के पार गई।" }], questions: [], sources: [{ claim: "They were well", url: A, backs: ["लोग अंत तक स्वस्थ रहे", "समुद्र के पार गई"], checked: TODAY }, { claim: "The land fell", url: B, backs: [HI.sank], checked: TODAY }] });
  await answered(hi, 2, { caption: `${HI.rest} राजा की हत्या हुई।` }, [B]);
  await answered(hi, 2, { caption: HI.rest });
  await answered(hi, 3, { caption: "उस रात राजा की हत्या हुई। लहर समुद्र के पार गई।" });
  assert.deepEqual(await openNow(hi, 3), ["उस रात राजा की हत्या हुई"]);
});

test("other new words in other lines are not asked about, whatever was said no to elsewhere", async () => {
  for (const agreed of [false, true]) for (const [n, caption] of [[7, `${PLATE} Nobody saw it.`], [5, `Long ago, ${CEDARS.replace("The", "the")}`], [8, `${LINES[7].caption} Eventually it lands.`]] as [number, string][]) {
    const kit = await kingOpen();
    if (agreed) await agreeTo(kit, 6);
    await answered(kit, n, { caption });
    assert.deepEqual([await openNow(kit, n), await openNow(kit, 6)], [[], agreed ? [] : ["the king was murdered"]], caption);
  }
});

test("a yes answers only for the words of its own line", async () => {
  const kit = await lineSix("Then they left."), last = `${LINES[13].caption} And they left.`;
  await answered(kit, 14, { caption: last });
  await agreeTo(kit, 14);
  assert.deepEqual([await openNow(kit, 14), await openNow(kit, 6)], [[], ["they left"]]);
  await blocked(kit, 6);
  // Also where the words are the same in two lines that both have a source.
  for (const [yes, other] of [[6, 7], [7, 6]]) {
    const two = await lineSix("Then they left.");
    await answered(two, 7, { caption: `${PLATE} And they left.` });
    assert.deepEqual([(await openNow(two, 6)).length, (await openNow(two, 7)).length], [1, 1]);
    await agreeTo(two, yes);
    assert.deepEqual([(await openNow(two, yes)).length, (await openNow(two, other)).length], [0, 1]);
    await agreeTo(two, other);
    await approved(two);
  }
  // Agreed to in one line, the same statement in another is a question of its own.
  const again = await lineSix("Then the king was murdered.", true);
  await answered(again, 7, { caption: `${PLATE} The king was murdered.` });
  assert.deepEqual([await openNow(again, 6), await openNow(again, 7)], [[], ["The king was murdered"]]);
});

test("words that stand alone on one slide do not hide the same words, said no to, on another", async () => {
  const kit = begin(paid({ slides: paid().slides.map((s, i) => (i === 2 ? { ...s, words: { ...s.words, title: "you pay it by card" } } : s)) }));
  await approved(kit);
  await answered(kit, 4, { "w-fee": "The visa costs RM 50 for each person, and you pay it by card." }, [C]);
  assert.deepEqual((await toldNow(kit)).filter((t) => !t.agreed).map((t) => [t.n, t.text.includes("you pay it by card")]), [[4, true]]);
  await refused(press(kit, "approve", { print: (await stateOf(kit.memory, kit.root, S)).prints.words }), NEEDS);
});

const at = (n: number, caption: string) => (l: Story["lines"][number], i: number) => (i === n - 1 ? { ...l, caption } : l);
const swapped = <T,>(all: T[], i: number, k: number) => all.map((x, j) => (j === i ? all[k] : j === k ? all[i] : x));
test("a whole new version keeps a claim open wherever it takes it, and in whatever words", async () => {
  const killed = `${HEALTHY} The king was killed.`;
  for (const [name, change, n, open] of [
    ["lines 5 and 6 swapped", (all) => swapped(all.map(at(6, killed)), 4, 5), 5, ["The king was killed"]],
    ["swapped, with the claim given to the other line", (all) => swapped(all.map(at(6, HEALTHY)).map(at(5, `${CEDARS} The king was killed.`)), 4, 5), 6, ["The king was killed"]],
    ["two lines further on", (all) => all.map(at(6, HEALTHY)).map(at(8, `The king was killed. ${LINES[7].caption}`)), 8, ["The king was killed"]],
    ["far away, with only a capital changed", (all) => all.map(at(6, HEALTHY)).map(at(2, `${LINES[1].caption} The king was murdered.`)), 2, ["The king was murdered"]],
    ["in a line of its own", (all) => all.map(at(6, HEALTHY)).flatMap((l, i) => (i === 8 ? [l, { caption: "But the king was killed, and they slid beneath the sea.", stay: true as const }] : [l])), 10, undefined],
    ["in quite other words", (all) => all.map(at(6, HEALTHY)).map(at(2, `${LINES[1].caption} A ruler was slain.`)), 2, ["A ruler was slain"]],
  ] as [string, (all: Story["lines"]) => Story["lines"], number, string[] | undefined][]) {
    const kit = await kingOpen();
    await anew(kit, (it) => ({ lines: change(it.lines) }));
    const here = await openNow(kit, n);
    if (open) assert.deepEqual(here, open, name);
    else assert.ok(here.some((t) => t.includes("king was killed")), `${name}: ${here.join()}`);
    await blocked(kit, n);
    const alone = judge((await now(kit)).w, TODAY).alone.map((a) => a.text), rest = (await toldNow(kit)).filter((t) => !t.agreed && t.n !== n && !alone.includes(t.text)).map((t) => t.text);
    assert.deepEqual(rest, [], `${name}: nothing else is asked`);
  }
  const slides = await cardOpen();
  await anew(slides, (it) => ({ slides: swapped(it.slides.map((s, i) => (i === 3 ? { ...s, words: { ...s.words, fee: "The visa costs RM 50 for each person, and cards are fine." } } : s)), 2, 3) }));
  assert.deepEqual([await openNow(slides, 3), (await openNow(slides, 4)).filter((t) => /card|fine|pay/.test(t))], [["cards are fine"], []]);
});

test("a whole new version that only swaps lines asks nothing new, and what was agreed to stays so", async () => {
  for (const agreed of [false, true]) {
    const kit = await kingOpen(), all = async () => (await toldNow(kit)).filter((t) => !t.agreed).map((t) => t.text).sort();
    if (agreed) await agreeTo(kit, 6);
    const before = await all();
    await anew(kit, (it) => ({ lines: swapped(swapped(it.lines, 4, 5), 8, 10) }));
    assert.deepEqual(await all(), before);
    assert.deepEqual(await openNow(kit, 5), agreed ? [] : ["the king was murdered"]);
  }
  // Agreed to, it goes with its sentence into another line.
  const kit = await lineSix("Then the king was murdered.", true);
  await anew(kit, (it) => ({ lines: it.lines.map(at(6, HEALTHY)).map(at(7, `The king was murdered. ${PLATE}`)) }));
  assert.deepEqual([await openNow(kit, 6), await openNow(kit, 7)], [[], []]);
});

test("words that were agreed to are asked about again when a small word turns them, and only then", async () => {
  for (const [was, is] of [
    ["the king murdered the queen", "the king was murdered by the queen"],
    ["the villagers killed the soldiers", "the villagers were killed by the soldiers"],
    ["the king sold the queen", "the king was sold by the queen"],
    ["the king was murdered", "the king was to be murdered"],
    ["the king was murdered", "the king murdered"],
    ["the king died for his son", "the king died by his son"],
    ["the king fought for the rebels", "the king fought with the rebels"],
    ["the king fought against rebels", "the king fought rebels"],
    ["he killed her", "she killed him"],
    ["the king was murdered", "the king wasn’t murdered"],
  ]) {
    const kit = await lineSix(`Then ${was}.`, true);
    await answered(kit, 6, { caption: `${HEALTHY} Then ${is}.` });
    assert.deepEqual(await openNow(kit, 6), [is], `${was} > ${is}`);
    await blocked(kit, 6);
  }
  const wand = await lineSix("Then the villagers killed the soldiers.", true), job = await ask(wand, 6, "simpler");
  assert.match(await hand(wand, job, { caption: `${HEALTHY} Then the villagers were killed by the soldiers.` }), /^Taken/);
  done(wand, job);
  await press(wand, "use", { job });
  assert.deepEqual(await openNow(wand, 6), ["the villagers were killed by the soldiers"]);
  for (const [was, is] of [
    ["Then the king was murdered.", "Then the king had been murdered."],
    ["Then the king was murdered.", "Then their king was murdered."],
    ["Then the king was murdered.", "Then, the King is murdered!"],
    ["Then the king was murdered by rebels.", "Then the king was murdered."],
    ["Then the old king was murdered in his bed.", "Then the king was murdered."],
    ["Then the king was murdered.", "Eventually the king was murdered."],
    ["Then the king was murdered.", "But then, one day, the king was murdered."],
  ]) {
    const kit = await lineSix(was, true);
    await answered(kit, 6, { caption: `${HEALTHY} ${is}` });
    assert.deepEqual(await openNow(kit, 6), [], `${was} > ${is}`);
  }
  // In Hindi the small word behind a name says who did it.
  const hi = hindi();
  await answered(hi, 2, { caption: `${HI.rest} राजा ने रानी को मारा।` }, [B]);
  await agreeTo(hi, 2);
  await answered(hi, 2, { caption: `${HI.rest} राजा को रानी ने मारा।` });
  assert.deepEqual(await openNow(hi, 2), ["राजा को रानी ने मारा"]);
  await agreeTo(hi, 2);
  await answered(hi, 2, { caption: `${HI.rest} और फिर, राजा को रानी ने मारा।` });
  assert.deepEqual(await openNow(hi, 2), []);
});

test("words that were agreed to stay so in another order of the sentences, and beside words that only join", async () => {
  for (const caption of [
    `The king was murdered. ${HEALTHY}`, `THE KING WAS MURDERED! ${HEALTHY}`, "The king was murdered, though they had been healthy to the end.", "The king was murdered, yet they had been healthy to the end.",
    "Although they had been healthy to the end, the king was murdered.", "They had been healthy to the end; the king, however, was murdered.", `${HEALTHY} Sadly, the king was murdered.`,
  ]) {
    const kit = await lineSix("Then the king was murdered.", true);
    await answered(kit, 6, { caption });
    assert.deepEqual(await openNow(kit, 6), [], caption);
    await approved(kit);
  }
  for (const word of ["Sadly", "However", "Meanwhile", "Even so", "Still", "Yet"]) {
    const kit = await kingOpen();
    await answered(kit, 6, { caption: `${word}, they had been healthy to the end. Then the king was murdered.` });
    assert.deepEqual(await openNow(kit, 6), ["the king was murdered"], word);
  }
  const hi = hindi();
  await answered(hi, 2, { caption: `${HI.rest} राजा की हत्या हुई।` }, [B]);
  await answered(hi, 2, { caption: `लेकिन ${HI.rest} राजा की हत्या हुई।` });
  assert.deepEqual(await openNow(hi, 2), ["राजा की हत्या हुई"]);
});

test("only a text whose own source was said no to gets that as its reason", async () => {
  const why = async (kit: Kit, text: string) => (await toldNow(kit)).find((t) => t.text.startsWith(text))?.why, OWN = "You wrote this yourself";
  const slides = begin(carousel({ slides: carousel().slides.map((s, i) => (i === 3 ? { ...s, words: { ...s.words, tip: "Bring small notes." } } : s)), caption: "Every office is shut on Sunday. Send it to a friend.\n\n#malaysia" }));
  await answered(slides, 4, { "w-fee": "Thieves work there." }, [B]);
  await answered(slides, 4, { "w-tip": "Carry some cash." });
  assert.deepEqual([await why(slides, "Thieves"), await why(slides, "Carry")], [SAID_NO, OWN]);
  await answered(slides, 0, { caption: "Every office is haunted at night. Send it to a friend.\n\n#malaysia" }, [A]);
  await answered(slides, 0, { caption: "Every office is haunted at night. Send it to somebody who travels.\n\n#malaysia" });
  assert.deepEqual([await why(slides, "Every office"), await why(slides, "Send it")], [SAID_NO, OWN]);
  // Said in other words, it is still what no source says.
  await answered(slides, 4, { "w-fee": "Some thieves work near it." });
  assert.equal(await why(slides, "Some thieves"), SAID_NO);
});

// ---- what the voice says beyond the text on the screen ----
const heardNow = async (kit: Kit, n: number) => (await toldIn(kit, n)).filter((t) => !t.agreed && t.heard).map((t) => t.text), KEPT = /Then the king was murdered\.$/;
test("a claim that was said no to is open too where only the voice says it, wherever it came from", async () => {
  const says = `${PLATE} The king was murdered.`, given = { caption: PLATE, say: says };
  const ways: [string, number, string, (kit: Kit) => Promise<unknown>][] = [
    ["Preview: what it says now", 6, "the king was murdered", async (kit) => { const { w, version } = await now(kit); await press(kit, "type", { n: 6, print: printOf(w, 6), version, from: "preview", caption: HEALTHY, "voice-6": "keep", still: ["0"] }); }],
    ["Research: only the text on the screen", 6, "the king was murdered", (kit) => answered(kit, 6, { caption: HEALTHY, "voice-6": "keep" })],
    ["an own text for the voice of that line", 6, "the king was murdered", (kit) => answered(kit, 6, { caption: HEALTHY, "voice-6": "own", say: KING })],
    ["in other words", 6, "his majesty was slain", (kit) => answered(kit, 6, { caption: HEALTHY, "voice-6": "own", say: `${HEALTHY} Then his majesty was slain.` })],
    ["the voice of another line", 7, "The king was murdered", async (kit) => { await answered(kit, 6, { caption: HEALTHY }); await answered(kit, 7, { caption: PLATE, "voice-7": "own", say: says }); }],
    ["the assistant, for another line", 7, "The king was murdered", async (kit) => {
      await answered(kit, 6, { caption: HEALTHY });
      const job = await ask(kit, 7, "own", { wish: "Make it livelier" });
      assert.match(await hand(kit, job, given), /^Taken[\s\S]*still have no source[\s\S]*The king was murdered" \(only the voice says this/);
      done(kit, job);
      await press(kit, "use", { job });
    }],
    ["a whole new version, with the same text on the screen", 7, "The king was murdered", async (kit) => { await answered(kit, 6, { caption: HEALTHY }); await anew(kit, (it) => ({ lines: it.lines.map((l, i) => (i === 6 ? { ...l, say: says } : l)) })); }],
    ["a whole new version that takes it off the screen", 6, "the king was murdered", (kit) => anew(kit, (it) => ({ lines: it.lines.map((l, i) => (i === 5 ? { ...l, caption: HEALTHY, say: KING } : l)) }))],
  ];
  for (const [name, n, text, way] of ways) {
    const kit = await kingOpen();
    await way(kit);
    assert.deepEqual([await heardNow(kit, n), await openNow(kit, n)], [[text], [text]], name);
    await blocked(kit, n);
    const [t] = (await toldIn(kit, n)).filter((x) => !x.agreed);
    assert.equal(t.why, HEARD, name);
    await refused(ask(kit, n, "source", { text }), /Only the voice says this/);
    // It is answered like any other, for this line, and a yes lasts while other lines change.
    await agreeTo(kit, n);
    assert.deepEqual(await openNow(kit, n), [], name);
    await answered(kit, 4, { caption: "A great wave needs a reason, and here there was none." });
    assert.deepEqual(await openNow(kit, n), [], name);
    await approved(kit);
  }
  // Taken out of the voice too, nothing is left to ask.
  const kit = await kingOpen();
  await answered(kit, 6, { caption: HEALTHY, "voice-6": "keep" });
  assert.match((await lines(kit))[5].say!, KEPT);
  await answered(kit, 6, { caption: HEALTHY, "voice-6": "own", say: HEALTHY });
  assert.deepEqual(await openNow(kit, 6), []);
  await approved(kit);
  // On the screen it is asked about once, and there.
  const both = await kingOpen();
  await answered(both, 7, { caption: says, "voice-7": "own", say: `[softly] ${says}` });
  assert.deepEqual([await openNow(both, 7), await heardNow(both, 7)], [["The king was murdered"], []]);
  // With a part of it on the screen, all of it is named.
  const part = await kingOpen();
  await answered(part, 6, { caption: `${HEALTHY} The king was old.`, "voice-6": "own", say: `${HEALTHY} The king was murdered.` });
  assert.deepEqual([await openNow(part, 6), await heardNow(part, 6)], [["The king was old", "The king was murdered"], ["The king was murdered"]]);
  // With the "not" of the screen left out, the voice says something else.
  const turned = await lineSix("Then the king was not murdered.", true);
  await answered(turned, 6, { caption: `${HEALTHY} Then the king was not murdered.`, "voice-6": "own", say: KING });
  assert.equal((await heardNow(turned, 6)).length, 1);
});

test("a voice that only reads a line another way, or says other things, is asked about no more than before", async () => {
  for (const [n, body] of [
    [2, { caption: LINES[1].caption, "voice-2": "own", say: "[warmly] In January, seventeen hundred, near midnight, the sea ran into villages, on the coast of Japan." }],
    [7, { caption: PLATE, "voice-7": "own", say: `${PLATE} Imagine that.` }],
    [6, { caption: KING, "voice-6": "own", say: `[softly] They had been healthy, to the end. Then, the king was murdered.` }],
  ] as [number, Record<string, string>][]) {
    const kit = await kingOpen();
    await answered(kit, n, body);
    assert.deepEqual([await openNow(kit, n), await openNow(kit, 6), await heardNow(kit, n)], [n === 6 ? ["the king was murdered"] : [], ["the king was murdered"], []], body.say);
  }
  // Said no to for the new text, its old page still says what the voice goes on saying.
  const kit = begin(sunk());
  await answered(kit, 6, { caption: KING, "voice-6": "keep" }, [B]);
  assert.deepEqual([await openNow(kit, 6), await heardNow(kit, 6)], [["the king was murdered"], []]);
});

// ---- the same claim in a longer sentence, in two saves, and without its doubt ----
test("a part of a long claim that was said no to is found inside a longer sentence of another line", async () => {
  const KINGS = "Then the king was murdered by his own brother, and the royal family fled across the mountains to China.", TEMPLE = "Then soldiers burned the temple at dawn, and monks carried the holy books into the forest.", BARN = "Then a fisherman warned the whole village, but the headman laughed and locked him in a barn.";
  for (const [claim, is] of [
    [KINGS, "Some old songs tell that a proud king was murdered here one stormy autumn."], [KINGS, "The king was murdered."],
    [TEMPLE, "The old temple was burned down by an angry army."], [TEMPLE, "The temple was burned."],
    [BARN, "One old fisherman was locked up for days because of a warning that came true."],
  ]) {
    const kit = await lineSix(claim);
    await answered(kit, 6, { caption: HEALTHY });
    await answered(kit, 7, { caption: `${PLATE} ${is}` });
    assert.deepEqual(await openNow(kit, 7), [is.slice(0, -1)], is);
    await blocked(kit, 7);
  }
  // One word of a part is no claim.
  for (const is of ["A temple stands there now.", "Many a fisherman knows it."]) {
    const kit = await lineSix(is.includes("temple") ? TEMPLE : BARN);
    await answered(kit, 6, { caption: HEALTHY });
    await answered(kit, 7, { caption: `${PLATE} ${is}` });
    assert.deepEqual(await openNow(kit, 7), [], is);
  }
  const hi = begin({ ...story({ language: "hi" as Language }), lines: [{ caption: "एक लहर आई।" }, { caption: `${HI.rest} ${HI.sank}।` }, { caption: "लहर समुद्र के पार गई।" }], questions: [], sources: [{ claim: "They were well", url: A, backs: ["लोग अंत तक स्वस्थ रहे", "समुद्र के पार गई"], checked: TODAY }, { claim: "The land fell", url: B, backs: [HI.sank], checked: TODAY }] });
  await answered(hi, 2, { caption: `${HI.rest} राजा की हत्या उसके भाई ने की, और पूरा परिवार पहाड़ पार करके चीन भाग गया।` }, [B]);
  await answered(hi, 2, { caption: HI.rest });
  await answered(hi, 3, { caption: "लहर समुद्र के पार गई। पुराने गीत कहते हैं कि एक घमंडी राजा की हत्या यहीं तूफ़ानी शरद ऋतु की रात हुई।" });
  assert.deepEqual(await openNow(hi, 3), ["पुराने गीत कहते हैं कि एक घमंडी राजा की हत्या यहीं तूफ़ानी शरद ऋतु की रात हुई"]);
});

test("a claim that is typed in two saves is open once it says the same, with the words that stood there already", async () => {
  for (const [claim, first, then, open] of [
    ["Then the king was poisoned by his jealous wife.", "The king was ill.", "The king was poisoned.", "The king was poisoned"],
    ["Then soldiers burned the temple at dawn.", "The temple was old.", "The temple was burned.", "The temple was burned"],
    ["Then soldiers burned the temple at dawn.", "The temple was old.", "The old temple burned.", "temple burned"],
  ]) for (const [n, base] of [[7, PLATE], [6, HEALTHY]] as [number, string][]) {
    const kit = await lineSix(claim);
    await answered(kit, 6, { caption: HEALTHY });
    await answered(kit, n, { caption: `${base} ${first}` });
    assert.deepEqual(await openNow(kit, n), [], first);
    await answered(kit, n, { caption: `${base} ${then}` });
    assert.deepEqual(await openNow(kit, n), [open], `${n}: ${then}`);
    await blocked(kit, n);
  }
  // What a page says beside it does not count as part of the claim.
  const kit = await lineSix("Then the plate slides beneath the palace of the king.");
  await answered(kit, 6, { caption: HEALTHY });
  await answered(kit, 7, { caption: PLATE.replace("for centuries", "for many centuries") });
  assert.deepEqual(await openNow(kit, 7), []);
});

test("words that were agreed to are asked about again when their doubt goes", async () => {
  for (const [was, is] of [
    ["the king may have been murdered", "the king was murdered"], ["some say the king was murdered", "the king was murdered"], ["the king was probably murdered", "the king was murdered"],
    ["the king was nearly murdered", "the king was murdered"], ["in a legend, the king was murdered", "the king was murdered"], ["the king was murdered, or so they say", "the king was murdered"],
    ["the king was murdered, if they are right", "the king was murdered"], ["perhaps the king was murdered", "the king was murdered"], ["the king was allegedly murdered", "the king was murdered"],
  ]) for (const way of ["typed", "wand"]) {
    const kit = await lineSix(`Then ${was}.`, true), caption = `${HEALTHY} Then ${is}.`;
    if (way === "typed") await answered(kit, 6, { caption });
    else {
      const job = await ask(kit, 6, "simpler");
      assert.match(await hand(kit, job, { caption }), /^Taken/);
      done(kit, job);
      await press(kit, "use", { job });
    }
    assert.deepEqual(await openNow(kit, 6), [is], `${way}: ${was}`);
    await blocked(kit, 6);
  }
  // The doubt stood there before, and was no part of what was asked.
  const before = begin(sunk({ lines: withLine(6, { caption: `${HEALTHY} Some say ${DROPPED}.`, stay: true }) }));
  await answered(before, 6, { caption: `${HEALTHY} Some say the king was murdered.` }, [B]);
  await agreeTo(before, 6);
  await answered(before, 6, { caption: `${HEALTHY} The king was murdered.` });
  assert.deepEqual(await openNow(before, 6), ["The king was murdered"]);
  // It stays, or goes with the words it was about.
  for (const [was, is] of [
    ["the king may have been murdered", "the old king may have been murdered"], ["some say the king was murdered", "some say that the king was murdered"],
    ["the king was murdered, and the queen may have fled", "the king was murdered"], ["one day in May the king was murdered", "one day the king was murdered"],
  ]) {
    const kit = await lineSix(`Then ${was}.`, true);
    await answered(kit, 6, { caption: `${HEALTHY} Then ${is}.` });
    assert.deepEqual(await openNow(kit, 6), is.includes("old") ? [is] : [], `${was} > ${is}`);
  }
  for (const [was, is] of [["शायद राजा की हत्या हुई", "राजा की हत्या हुई"], ["कहते हैं राजा की हत्या हुई", "राजा की हत्या हुई"]]) {
    const hi = hindi();
    await answered(hi, 2, { caption: `${HI.rest} ${was}।` }, [B]);
    await agreeTo(hi, 2);
    await answered(hi, 2, { caption: `${HI.rest} ${is}।` });
    assert.deepEqual(await openNow(hi, 2), [is], was);
  }
  const mr = begin({ ...story({ language: "mr" as Language }), lines: [{ caption: "एक लाट आली." }, { caption: "लोक निरोगी होते. जमीन खचली." }, { caption: "लाट समुद्र ओलांडून गेली." }], questions: [], sources: [{ claim: "They were well", url: A, backs: ["लोक निरोगी होते"], checked: TODAY }, { claim: "The land fell", url: B, backs: ["जमीन खचली"], checked: TODAY }] });
  await answered(mr, 2, { caption: "लोक निरोगी होते. कदाचित राजाची हत्या झाली." }, [B]);
  await agreeTo(mr, 2);
  await answered(mr, 2, { caption: "लोक निरोगी होते. राजाची हत्या झाली." });
  assert.deepEqual(await openNow(mr, 2), ["राजाची हत्या झाली"]);
});

test("a whole new version that leaves the claim out asks only about what can be a claim of its own", async () => {
  const livelier: [number, string][] = [
    [4, "A truly great wave needs a cause, and here there was none that anybody could name."], [5, CEDARS.replace("The first", "The very first").replace("across", "far across")], [7, `Deep under${PLATE.slice("Under".length)}`],
    [9, "But which night was it, exactly? The dead wood said only that it was around the year 1700."], [10, LINES[9].caption.replace("old records", "old dusty records")], [12, LINES[11].caption.replace("a date", "a perfect date")],
  ], lively = (all: Story["lines"]) => livelier.reduce((l, [n, caption]) => l.map(at(n, caption)), all);
  const kit = await kingOpen(), alone = async (k: Kit) => { const { w } = await now(k), whole = new Set(judge(w, TODAY).alone.map((a) => a.text)); return (await toldNow(k)).filter((t) => !t.agreed && !whole.has(t.text)).map((t) => [t.n, t.text]); };
  await anew(kit, (it) => ({ lines: lively(it.lines).map(at(6, HEALTHY)) }));
  assert.deepEqual(await alone(kit), []);
  await approved(kit);
  const moved = await kingOpen();
  await anew(moved, (it) => ({ lines: lively(it.lines).map(at(6, HEALTHY)).map(at(3, `${LINES[2].caption} A ruler lost his life.`)) }));
  assert.deepEqual(await alone(moved), [[3, "A ruler lost his life"]]);
  await blocked(moved, 3);
});

// ---- what the voice reads off the screen, and what it says without its doubt ----
const wandLine = async (kit: Kit, n: number, given: { caption: string; say?: string }) => {
  const job = await ask(kit, n, "own", { wish: "Make it livelier" });
  assert.match(await hand(kit, job, given), /^Taken/);
  done(kit, job);
  await press(kit, "use", { job });
};
const own = (n: number, caption: string, say: string) => ({ caption, [`voice-${n}`]: "own", say });
test("a number that the screen gives with its source has it in the voice too, whatever words stand around it", async () => {
  const shown = LINES[1].caption, year = "[softly] In January, in the year seventeen hundred, near midnight, the sea ran into villages on the coast of Japan.", claim = " Then the king was murdered.";
  const typedIn = async () => { const kit = await kingOpen(); await answered(kit, 6, { caption: HEALTHY }); await answered(kit, 2, { caption: `${shown}${claim}` }); assert.deepEqual(await openNow(kit, 2), ["the king was murdered"]); return kit; };
  for (const [name, more, way] of [
    ["by hand, the claim left", claim, (kit) => answered(kit, 2, own(2, `${shown}${claim}`, `${year}${claim}`))],
    ["by hand, the claim taken out", "", (kit) => answered(kit, 2, own(2, shown, year))],
    ["the wand, the claim left", claim, (kit) => wandLine(kit, 2, { caption: `${shown}${claim}`, say: `${year}${claim}` })],
    ["the wand, the claim taken out", "", (kit) => wandLine(kit, 2, { caption: shown, say: year })],
    ["a whole new version", "", (kit) => anew(kit, (it) => ({ lines: it.lines.map((l, i) => (i === 1 ? { ...l, caption: shown, say: year } : l)) }))],
  ] as [string, string, (kit: Kit) => Promise<unknown>][]) {
    const kit = await typedIn();
    await way(kit);
    assert.deepEqual([(await lines(kit))[1].say, (await openNow(kit, 2)).includes("the king was murdered")], [`${year}${more}`, !!more], name);
  }
  // The text loses its "no", and the voice keeps what it said, with its number.
  const none = "In 1996, researchers in Japan found no great earthquake in the records.", said = "In nineteen ninety-six, researchers in Japan found no great earthquake in the records.", now96 = "In 1996, researchers in Japan went back to the records.";
  const lost = () => begin(sunk({ lines: withLine(10, { caption: none, say: said }), sources: [SOURCES[0], { ...SOURCES[1], backs: [...SOURCES[1].backs!.filter((b) => !b.startsWith("the ground")), "found no great earthquake in the records"] }] }));
  for (const from of ["list", "preview"]) {
    const kit = lost();
    if (from === "list") await answered(kit, 10, { caption: now96, "voice-10": "keep" }, [B]);
    else { const { w, version } = await now(kit); await press(kit, "type", { n: 10, print: printOf(w, 10), version, from, caption: now96, "voice-10": "keep", still: [String(leansOn(w, 10).findIndex((l) => l.url === A))] }); }
    assert.deepEqual([(await lines(kit))[9].caption, (await lines(kit))[9].say], [now96, said], from);
  }
  // Another number still has none, and neither has one that only a page behind other words of the line gives.
  const kit = await typedIn();
  await helps(answered(kit, 2, own(2, `${shown}${claim}`, `${year.replace("seventeen", "sixteen")}${claim}`)), "Not saved. “sixteen hundred” has no source.");
  const fifty = begin(sunk({ sources: sunk().sources.map((s, i) => (i ? s : { ...s, claim: "They were healthy, 50 of them" })) }));
  await answered(fifty, 6, { caption: KING }, [B]);
  await helps(answered(fifty, 6, own(6, KING, `${HEALTHY} Then fifty kings were murdered.`)), "Not saved. “fifty” has no source.");
});

test("a voice that says without its doubt what the screen only says may be, or turns it with a small word, is asked about", async () => {
  const claim = "Then the king was murdered.", why = async (kit: Kit) => (await toldIn(kit, 6)).filter((t) => t.heard).map((t) => [t.text, t.why, t.agreed]), HEARD_KING = [["the king was murdered", HEARD, false]];
  for (const words of ["Then the king may have been murdered.", "Then the king was nearly murdered.", "Then some say the king was murdered.", "Then perhaps the king was murdered.", "Then the king was murdered. Some say so."]) {
    // In Preview only the text on the screen is changed, and that is agreed to.
    const kit = await kingOpen(), { w, version } = await now(kit);
    await press(kit, "type", { n: 6, print: printOf(w, 6), version, from: "preview", caption: `${HEALTHY} ${words}`, "voice-6": "keep", still: ["0"] });
    // Where just these words stand on the screen too, beside their doubt, it is one question.
    assert.deepEqual([(await lines(kit))[5].say, await why(kit)], [KING, words.includes("the king was murdered") ? [] : HEARD_KING], words);
    assert.ok((await openNow(kit, 6)).includes("the king was murdered"), words);
    await refused(approved(kit, "the king was murdered"), NEEDS);
    await agreeTo(kit, 6);
    assert.deepEqual(await openNow(kit, 6), []);
    await approved(kit);
    // The screen is agreed to, and then the voice says it for sure, by hand or by the wand.
    for (const way of ["typed", "wand"]) {
      const sure = begin(sunk());
      await answered(sure, 6, { caption: `${HEALTHY} ${words}` }, [B]);
      await agreeTo(sure, 6);
      if (way === "typed") await answered(sure, 6, own(6, `${HEALTHY} ${words}`, KING));
      else await wandLine(sure, 6, { caption: `${HEALTHY} ${words}`, say: KING });
      assert.deepEqual(await openNow(sure, 6), ["the king was murdered"], `${way}: ${words}`);
      assert.deepEqual(await why(sure), words.endsWith("so.") ? [] : HEARD_KING, `${way}: ${words}`); // where the screen has just these words too, it is one question
    }
  }
  for (const [shows, says] of [["the king murdered the rebels", "the king was murdered by the rebels"], ["the king fled from China", "the king fled to China"], ["the king was killed with the rebels", "the king was killed by the rebels"]]) {
    const kit = await lineSix(`Then ${shows}.`, true);
    await answered(kit, 6, own(6, `${HEALTHY} Then ${shows}.`, `${HEALTHY} Then ${says}.`));
    assert.deepEqual(await why(kit), [[says, HEARD, false]], says);
    await blocked(kit, 6);
  }
  // The other sentences of the voice, and one that has the same doubt or reads it another way, say what the screen says.
  for (const [shows, say] of [
    ["Then the king may have been murdered.", `[softly] They had been healthy, to the end. Then, the king might have been murdered.`], [claim, `${HEALTHY} Then, on that night, the king was murdered.`],
    ["Then the king was murdered on 26 January.", `${HEALTHY} Then the king was murdered on the twenty-sixth of January.`],
  ]) {
    const kit = begin(sunk({ sources: sunk().sources.map((s, i) => (i ? s : { ...s, claim: "They were healthy until 26 January" })), lines: withLine(6, { caption: `${HEALTHY} Then ${DROPPED}.`, stay: true }) }));
    if (shows.includes("26")) { await helps(answered(kit, 6, own(6, `${HEALTHY} ${shows}`, say), [B]), "Not saved. “26” has no source."); continue; }
    await answered(kit, 6, { caption: `${HEALTHY} ${shows}` }, [B]);
    await agreeTo(kit, 6);
    await answered(kit, 6, own(6, `${HEALTHY} ${shows}`, say));
    assert.equal((await openNow(kit, 6)).some((t) => t.includes("murdered")), false, say);
  }
});

test("a voice that reads the screen in its own way says no more than it, and only the sentence that says something else counts", () => {
  const beyond = (caption: string, say: string) => {
    const heard = behindIn({ kind: "story", it: story({ lines: [{ caption, say }] }) }, 1).find((t) => t.shown);
    return heard ? [...heard.text.matchAll(/[\p{L}\p{N}]+/gu)].filter((m) => !heard.shown!.some(([a, z]) => a <= m.index && m.index + m[0].length <= z)).map((m) => m[0]).join(" ") : "";
  };
  for (const [caption, say] of [
    ["It’s old, and that’s all we know.", "It is old, and that is all we know."], ["Said died in 1856.", "[warmly] Saeed died, in eighteen fifty-six."], ["Said may have died on 26 January.", "Saeed may have died, on the twenty-sixth of January."],
    ["In the 1960s it was closed by the army.", "In the nineteen sixties, it was closed, by the army."], ["Some say he fled. Others say he died.", "Some say he fled. Others say, he died."],
  ]) assert.equal(beyond(caption, say), "", say);
  for (const [caption, say, more] of [
    ["The king died in 1700. The queen may have fled.", "The king died, in seventeen hundred. The queen fled.", "The queen fled"], ["In 1700 the shore sank. A wave could reach it.", "In seventeen hundred, the shore sank. No wave could reach it.", "No wave could reach it"],
    ["The king was killed. That is not true.", "The king was killed.", "The king was killed"], ["He fled from the king.", "He fled to the king.", "He fled to the king"],
  ]) assert.equal(beyond(caption, say), more, say);
});

test("some doubts more, and a “some say so” of its own, are missed when they go", async () => {
  const sure = "the king was murdered";
  for (const [was, is] of [
    ["the king was apparently murdered", sure], ["the king was seemingly murdered", sure], ["the king was murdered, according to one writer", sure], ["people think the king was murdered", sure], ["many believed the king was murdered", sure],
    ["the king was murdered, it is claimed", sure], ["the king would have been murdered", sure], ["the king was murdered in a tale", sure], ["in a myth, the king was murdered", sure],
    ["some say the king was murdered", "some say so. The king was murdered"],
  ]) for (const way of ["typed", "wand"]) {
    const kit = await lineSix(`Then ${was}.`, true), caption = `${HEALTHY} Then ${is}.`;
    if (way === "typed") await answered(kit, 6, { caption });
    else await wandLine(kit, 6, { caption });
    assert.ok((await openNow(kit, 6)).some((t) => t.toLowerCase().includes(sure)), `${way}: ${was}`);
    await blocked(kit, 6);
  }
  // Behind the sentence that it is about it goes with that one, and stays with it in other words.
  const both = async (caption: string) => { const kit = begin(sunk()); await answered(kit, 6, { caption: `${HEALTHY} The king was murdered. Some say so.` }, [B]); await agreeTo(kit, 6); await answered(kit, 6, { caption: `${HEALTHY} ${caption}` }); return openNow(kit, 6); };
  assert.deepEqual(await both("The king was murdered."), ["The king was murdered"]);
  assert.equal((await both("The king was murdered. Some people say so.")).includes("The king was murdered"), false);
  const kit = await lineSix("Then some say the king was murdered.", true);
  await answered(kit, 6, { caption: `${HEALTHY} Then the king was murdered. Some say so.` });
  assert.equal((await openNow(kit, 6)).some((t) => t.includes("king")), false);
});

test("a whole new version that leaves the claim out may not say it again in a short sentence of its own", async () => {
  const three = LINES[2].caption;
  for (const [n, base, is] of [[3, three, "He was killed."], [3, three, "He died."], [3, three, "He was assassinated."], [7, PLATE, "Then he died."], [7, PLATE, "They had fled."]] as [number, string, string][]) for (const where of ["screen", "voice"]) {
    const kit = await kingOpen(), text = `${base} ${is}`;
    await anew(kit, (it) => ({ lines: it.lines.map(at(6, HEALTHY)).map((l, i) => (i !== n - 1 ? l : where === "screen" ? { ...l, caption: text } : { ...l, say: text })) }));
    assert.deepEqual((await openNow(kit, n)).filter((t) => t.length < 25), [is.slice(0, -1).replace("Then ", "")], `${where}: ${is}`);
    await blocked(kit, n);
  }
  // One that states nothing is no claim, and neither is one more word in a sentence that was there.
  for (const caption of [`${PLATE} Just imagine.`, `${PLATE} And then, silence.`, PLATE.replace("stick", "stubbornly stick"), PLATE.replace("and they stick", "and they stubbornly stick")]) {
    const kit = await kingOpen();
    await anew(kit, (it) => ({ lines: it.lines.map(at(6, HEALTHY)).map(at(7, caption)) }));
    assert.deepEqual((await openNow(kit, 7)).filter((t) => t !== caption), [], caption);
  }
  const hi = begin({ ...story({ language: "hi" as Language }), lines: [{ caption: "एक लहर आई।" }, { caption: `${HI.rest} ${HI.sank}।` }, { caption: "लहर समुद्र के पार गई।" }], questions: [], sources: [{ claim: "They were well", url: A, backs: ["लोग अंत तक स्वस्थ रहे", "समुद्र के पार गई"], checked: TODAY }, { claim: "The land fell", url: B, backs: [HI.sank], checked: TODAY }] });
  await answered(hi, 2, { caption: `${HI.rest} राजा की हत्या हुई।` }, [B]);
  const { w } = await now(hi), next = { ...w, it: { ...w.it, lines: [(w.it as Story).lines[0], { caption: HI.rest }, { caption: "लहर समुद्र के पार गई। वह मारा गया।" }] } } as Words;
  assert.deepEqual(openAfter(w, next, undefined, openOf(hi.memory, S)).filter((p) => !p.agreed).map((p) => [p.n, p.text]), [[3, "वह मारा गया"]]);
});

test("words that only the voice says come with the short words to show, also where two lines say the same", async () => {
  const kit = await kingOpen(), says = "The king was murdered.";
  await answered(kit, 6, { caption: HEALTHY });
  for (const n of [7, 8]) await answered(kit, n, own(n, LINES[n - 1].caption, `${LINES[n - 1].caption} ${says}`));
  const [seven, eight] = [(await toldIn(kit, 7)).find((t) => t.heard)!, (await toldIn(kit, 8)).find((t) => t.heard)!];
  assert.deepEqual([seven.text, seven.shows, eight.shows], ["The king was murdered", "The king was murdered", "The king was murdered"]);
  assert.ok(eight.text !== seven.text && eight.text.includes(eight.shows!), eight.text);
  await agreeTo(kit, 8);
  assert.deepEqual([await openNow(kit, 7), await openNow(kit, 8)], [["The king was murdered"], []]);
  assert.ok((await toldNow(await kingOpen())).every((t) => !("shows" in t)), "only what the voice says has them");
});

// ---- what only the voice says, in words typed for it ----
const openHeard = async (kit: Kit) => toldOf(kit.memory, S, judge((await now(kit)).w, TODAY).alone).filter((t) => t.heard && !t.agreed).map((t) => [t.n, t.shows ?? t.text, t.why]);
test("a claim that only the voice says is asked about once it was typed in Preview, and not in the list: a new sentence, and a word of fact put in place of another", async () => {
  const of = async (n: number, say: string, from = "preview") => { const kit = begin(); await save(kit, n, { from, caption: LINES[n - 1].caption, [`voice-${n}`]: "own", say }); return openHeard(kit); }, first = "The first clue stood across the Pacific: ";
  for (const [n, say, asked] of [
    [5, `${first}the king was murdered in his bed.`, "the king was murdered in his bed"], [5, `${first}whole forests of living cedars, upright in salt marsh.`, "living"], [5, `${first}whole forests of dead kings, upright in salt marsh.`, "kings"],
    [3, `${LINES[2].caption} The king was murdered.`, "The king was murdered"], [14, `[warmly] ${LINES[13].caption} And the king was murdered.`, "the king was murdered"],
  ] as const) assert.deepEqual([await of(n, say), await of(n, say, "list")], [[[n, asked, HEARD]], []], say);
});
test("how a name or a number is read aloud, a tone, and what the voice said before are no new claim", async () => {
  for (const [n, say] of [[2, "In January seventeen hundred, near midnight, the sea ran into villages, on the coast of Japan."], [5, `[slowly] ${LINES[4].caption}`], [5, LINES[4].caption.replace("clue stood", "clue, it stood")]] as const) {
    const kit = begin(story({ lines: LINES.map((l, i) => (i === n - 1 ? { caption: l.caption } : l)) as Story["lines"] }));
    await save(kit, n, { caption: LINES[n - 1].caption, [`voice-${n}`]: "own", say });
    assert.deepEqual(await openHeard(kit), [], say);
  }
  const had = `${LINES[4].caption} The king was murdered.`, kit = begin(story({ lines: withLine(5, { ...LINES[4], say: had }) }));
  await save(kit, 5, { caption: LINES[4].caption, "voice-5": "own", say: `[softly] ${had}` });
  assert.deepEqual(await openHeard(kit), []);
});
test("a yes to what only the voice says holds while it says just that, and another claim is asked about anew", async () => {
  const kit = begin(), says = (say: string) => save(kit, 5, { from: "preview", caption: LINES[4].caption, "voice-5": "own", say: `${LINES[4].caption} ${say}` });
  await says("The king was murdered.");
  await press(kit, "agree", { lines: [{ text: "The king was murdered", why: HEARD }] });
  assert.deepEqual(await openHeard(kit), []);
  await says("[pause] The king was murdered.");
  assert.deepEqual(await openHeard(kit), []);
  await says("The king was murdered. His palace burned.");
  assert.deepEqual(await openHeard(kit), [[5, "His palace burned", HEARD]]);
});
test("a tone that was taken out of its field goes, and one that nobody touched stays", async () => {
  const kit = begin(), { caption } = LINES[1], say = async (body: object) => { await save(kit, 2, { caption, "voice-2": "own", ...body }); return (await lines(kit))[1].say; };
  assert.equal(await say({ say: "In January seventeen hundred, close to midnight, the sea ran into villages on the coast of Japan." }), "[softly] In January seventeen hundred, close to midnight, the sea ran into villages on the coast of Japan.");
  assert.equal(await say({ say: "In January seventeen hundred, near midnight, the sea ran into villages on the coast of Japan.", toneless: true }), "In January seventeen hundred, near midnight, the sea ran into villages on the coast of Japan.");
  assert.equal(await say({ say: caption, toneless: true }), undefined, "what the voice then says is just the text");
});
