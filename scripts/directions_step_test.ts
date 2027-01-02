// The Direction step: what three rough versions have to be, what the page shows of them, and that a post follows the
// one a person picked. The assistant is stood in for; the photo script's network too, in look_step_test.ts.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { MOST_SLIDES } from "../src/carousel/schema";
import { ASSISTANT, DETAILS } from "./assistant";
import { saveVoiceKey } from "./env-file";
import type { Idea } from "./idea-rules";
import type { Found } from "./photo-rules";
import { loadCarousel, loadStory } from "./wizard/files";
import { lookJobs } from "./wizard/look-jobs";
import { directionsStep } from "./wizard/directions";
import { ideaStep } from "./wizard/idea";
import { directionsJobs } from "./wizard/directions-jobs";
import { firstNotes, notesFor, studiedFor } from "./wizard/directions-notes";
import type { Said, Studied } from "./study-rules";
import { findsFile, pickedOf, type Plan, directionsFor, type Directions, smallFile, toCheck, wrongWith } from "./wizard/directions-plan";
import { isDeck } from "./styles";
import { FIRST } from "./styles-first";
import { restartPost } from "./wizard/start-post";
import { setUp } from "./wizard/testing";
import { type Body, type Ctx, type JobRecord, Refused, type ToolReply } from "./wizard/types";
import { wordsStep } from "./wizard/words";
import { wordsJobs } from "./wizard/words-jobs";

const TODAY = "2026-12-30", KEY = "sk_0123456789abcdef0123456789abcdef"; // a video is begun only once there is one
const STYLES = Object.fromEntries(FIRST.map((f) => [f.id, f.style])); // what may be told in, sent along with every job; see style_step_test.ts
const NOTES = firstNotes({ kind: "offbeat" } as Idea).notes;
const place = {
  kind: "offbeat", title: "The India most people have not seen", place: "India", hook: "Every photo here is India.", gives: "Nine places to look up", format: "carousel", countries: ["india"],
  questions: ["Where is this?", "When do I go?", "How do I get there?", "Is it safe?"], now: { why: "dry until March" },
  sources: [{ claim: "White desert in Kutch", url: "https://a.org/kutch" }, { claim: "Living bridges", url: "https://b.org/bridges" }], scores: { surprise: 2, useful: 2, now: 1, fresh: 1 },
} as unknown as Idea;
const wave = {
  kind: "story", title: "The wave with no earthquake", place: "Japan", hook: "Japan solved an American earthquake three hundred years later.", turn: "Drowned forests gave the year.",
  questions: ["Why?", "How?", "Who?", "Again?"], now: { why: "26 January 1700" }, sources: [{ claim: "Waves in Japan", url: "https://a.org/1" }, { claim: "Where from", url: "https://b.org/2" }], scores: { surprise: 2, map: 2, now: 1, fresh: 2 },
} as unknown as Idea;

const photo = (n: number) => ({ id: `commons-${n}`, title: `Photo ${n}`, by: `Person ${n}`, licence: "CC BY 4.0", page: `https://commons.wikimedia.org/${n}`, words: `place ${n}` });
const inside = (many: number, from: number, says = (i: number) => `Guess number ${i + 1}`) => Array.from({ length: many }, (_, i) => ({ says: says(i), shows: `A place, ${i + 1}`, photo: photo(from + i), check: false }));
const game = (more: Partial<Plan> = {}): Plan => ({
  name: "Guess the country", way: "guess", opens: "question", asks: "comment", kind: "carousel", look: "photos", sort: "game", rule: "One photo a slide, its place told only at the end", feeling: "Surprise that all of it is one country", why: "The photos do the work", learned: ["rule"],
  promise: { words: "Nine photos", many: 9, parts: [2, 3, 4, 5, 6, 7, 8, 9, 10] },
  parts: [{ says: "Nine photos. One country. Which?", shows: "A white desert at dusk", photo: photo(1), check: false }, ...inside(9, 2), { says: "All of it is India. How many did you get?", shows: "The nine again, small", photo: photo(11), check: false }], ...more,
});
const longing = (more: Partial<Plan> = {}): Plan => ({
  name: "I didn't know this was", way: "dream", opens: "unfinished", asks: "send", kind: "carousel", look: "photos", sort: "message", rule: "One sentence that goes on from slide to slide", feeling: "Wanting to go", why: "It reads like a message", learned: ["first", "words"], promise: null,
  parts: [{ says: "I thought I knew India, and then", shows: "A root bridge in rain", photo: photo(21), check: false }, ...inside(4, 22, (i) => `there was this ${i}`), { says: "Send it to who should come along", shows: "A road in the hills", photo: photo(26), check: false }], ...more,
});
const list = (more: Partial<Plan> = {}): Plan => ({
  name: "Told in a voice", way: "follow", opens: "scene", asks: "nothing", kind: "story", look: "drawn", seconds: 90, rule: "One traveller, one road", feeling: "Curiosity", why: "It has a beginning and an end", learned: [], promise: null,
  parts: [{ says: "The bridge was planted, not built.", shows: "Roots across a river", check: false }, ...Array.from({ length: 5 }, (_, i) => ({ says: `Then came mile ${i}.`, shows: `The road ${i}`, check: false })), { says: "It opened in 1840.", shows: "A gate", check: false }], ...more,
});
const three = (): [Plan, Plan, Plan] => [game(), longing(), list()];
const wrong = (plans: Plan[], more: Partial<{ idea: Idea; care: Directions["care"]; language: Directions["language"] }> = {}) => wrongWith(plans, { idea: place, care: "none", language: "en", notes: firstNotes(more.idea ?? place).notes, ...more }).join("\n");

type Up = ReturnType<typeof setUp>;
const add = (u: Up, i: Idea = place) => u.memory.addIdeas([i], { list: TODAY, from: "list" })[0];
const page = async (ctx: Ctx, idea: number, query = "") => (await directionsStep.page(ctx, { idea, query: new URLSearchParams(query) })).body;
const made = (u: Up, idea: number, plans: Plan[] = three(), more: Partial<Directions> = {}) => {
  const id = u.memory.addJob({ kind: "directions", what: "Three directions", input: { idea, language: "en" } }, u.ctx.now);
  u.memory.changeJob(id, { state: "done", result: { idea, language: "en", care: "none", directions: plans, ...more } });
  return id;
};
const act = (u: Up, name: string, body: Body) => directionsStep.actions[name](u.ctx, body);
const prompt = (u: Up, kind: { prompt: (typeof directionsJobs)[number]["prompt"] }, job: number) => kind.prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(job) as JobRecord });

// ---- what three directions have to be ----
test("three that differ in what they ask of the viewer pass", () => assert.equal(wrong(three()), ""));

test("two that open alike, ask alike or want the same of the viewer are sent back", () => {
  assert.match(wrong([game(), longing({ opens: "question" }), list()]), /1 and 2 open the same way/);
  assert.match(wrong([game(), longing(), list({ asks: "send" })]), /2 and 3 ask for the same thing/);
  assert.match(wrong([game({ way: "dream" }), longing(), list()]), /1 and 2 want the same of the viewer/);
  const same = game().parts[0];
  assert.match(wrong([game(), longing({ parts: [{ ...same, says: "nine photos, one country: which" }, ...longing().parts.slice(1)] }), list()]), /1 and 2 begin with the same words/);
  assert.match(wrong([game(), longing()]), /three are needed, and there are 2/);
});

test("nine photos means nine", () => {
  assert.match(wrong([game({ promise: { words: "Nine photos", many: 9, parts: [2, 3, 4] } }), longing(), list()]), /promises 9 and 3 slides keep it/);
  assert.match(wrong([game({ promise: { words: "Eight photos", many: 8, parts: [2, 3, 4, 5, 6, 7, 8, 9] } }), longing(), list()]), /"Eight photos" is not on its first slide/);
  assert.match(wrong([game({ promise: { words: "Nine photos", many: 8, parts: [2, 3, 4, 5, 6, 7, 8, 9] } }), longing(), list()]), /"Nine photos" does not say 8/);
  assert.match(wrong([game({ promise: { words: "Nine photos", many: 9, parts: [1, 2, 3, 4, 5, 6, 7, 8, 40] } }), longing(), list()]), /slide 1 and 40 can’t keep it/);
  const hindi = game({ promise: { words: "नौ तस्वीरें", many: 9, parts: [2, 3, 4, 5, 6, 7, 8, 9, 10] } });
  hindi.parts = hindi.parts.map((p, i) => ({ ...p, says: i ? "यह कहाँ है" : "नौ तस्वीरें, एक देश" }));
  assert.doesNotMatch(wrong([hindi, longing(), list()], { language: "hi" }), /direction 1: .*(तस्वीरें|promise)/);
});

test("grief asks for nothing, and what people need to know comes first", () => {
  assert.match(wrong(three(), { care: "grief" }), /1: people died or grieve here, so it asks for nothing/);
  assert.equal(wrong([game({ asks: "nothing" }), longing({ asks: "nothing" }), list()], { care: "grief" }), "");
  assert.match(wrong(three(), { care: "answer" }), /1: a rule, price or deadline: the answer comes first/);
  assert.equal(wrong([game({ opens: "answer" }), longing({ opens: "answer" }), list({ opens: "answer" })], { care: "answer" }), "");
  assert.match(wrong(three(), { idea: { ...place, passport: "India" } as Idea }), /visa rule, so care is "answer"/);
});

test("a carousel or a video that could not be made is sent back", () => {
  assert.match(wrong([game({ sort: undefined }), longing(), list()]), /1: a carousel needs its sort/);
  assert.match(wrong([game({ sort: "trip" }), longing(), list()]), /1: only a trip idea can be told day by day/);
  assert.match(wrong([game({ promise: null, parts: [...game().parts, ...inside(MOST_SLIDES, 50)] }), longing(), list()]), new RegExp(`1: ${11 + MOST_SLIDES} slides, 5 to ${MOST_SLIDES} are possible`));
  assert.match(wrong([game(), longing(), list({ seconds: 300 })]), /3: 300 seconds, 60 to 120 are possible/);
  assert.match(wrong([game(), longing(), list({ seconds: undefined })]), /3: a video needs its length/);
  assert.match(wrong([game(), longing(), list({ parts: [{ ...list().parts[0], says: "word ".repeat(30) }, ...list().parts.slice(1)] })]), /3: its first line is 30 words/);
  assert.match(wrong([game({ parts: game().parts.map((p, i) => (i ? p : { ...p, says: "" })) }), longing(), list()]), /1: the first and the last need words/);
});

test("real photos have to be there, once each, and a drawn one has none", () => {
  const without = (n: number) => game({ parts: game().parts.map((p, i) => (i && i <= n ? { ...p, photo: undefined } : p)) });
  assert.equal(wrong([without(3), longing(), list()]), "", "a few empty slides are honest");
  assert.match(wrong([without(6), longing(), list()]), /1: real photos for only 5 of 11 slides/);
  assert.match(wrong([game({ parts: game().parts.map((p, i) => (i ? p : { ...p, photo: undefined })) }), longing(), list()]), /1: its first slide has no photo/);
  assert.match(wrong([game({ parts: game().parts.map((p, i) => (i === 3 ? { ...p, photo: photo(2) } : p)) }), longing(), list()]), /1: commons-2 is on two slides/);
  assert.match(wrong([game(), longing(), list({ parts: list().parts.map((p) => ({ ...p, photo: photo(1) })) })]), /3: a drawn one shows no photo/);
});

test("what it learned from is something that was found, about that kind of topic", () => {
  const { memory } = setUp();
  assert.ok(notesFor(memory, place).length && !notesFor(memory, wave).length);
  assert.match(wrong([game({ learned: ["made-up"] }), longing(), list()]), /1: "made-up" is not in the notes/);
  assert.match(wrong([game(), longing(), list({ learned: ["rule"] })]), /3: the notes are about carousels/);
  assert.match(wrong(three(), { idea: wave }), /1: nothing was studied yet for this kind of topic/);
  for (const n of NOTES) assert.ok(n.of >= n.seen && n.seen >= 5, `${n.key} is a pattern, not a hunch`);
});

test("numbers that could be wrong are marked whatever the assistant says", () => {
  const part = { says: "", shows: "x", check: false };
  assert.deepEqual([toCheck({ ...part, says: "It opened in 1840." }), toCheck({ ...part, says: "Photo 3 of 9" }), toCheck({ ...part, says: "The oldest one", check: true }), toCheck({ ...part, says: "₹450 a night" })], [true, false, true, true]);
});

// Seen on the screen: a browser lets only one be chosen of all buttons with one name, also where two forms have it.
test("no two forms on the page share the name of a choice, and each has one chosen", async () => {
  const u = setUp(), id = add(u);
  for (const had of [false, true]) {
    if (had) made(u, id);
    const html = await page(u.ctx, id), sets = [...html.matchAll(/<fieldset class="(?:choose|seg)">(.*?)<\/fieldset>|<select (name="\w+">.*?)<\/select>/gs)].map((m) => ({ name: /name="(\w+)"/.exec(m[1] ?? m[2])![1], on: (m[1] ?? m[2]).match(/ (checked|selected)/g)?.length }));
    assert.deepEqual(sets.map((s) => s.name).sort(), ["kind", "language", "look", "told", "tongue"]);
    assert.equal(html.match(/<(fieldset|select)\b/g)?.length, sets.length, "none of them was passed over");
    assert.equal(new Set(sets.map((s) => s.name)).size, sets.length, JSON.stringify(sets));
    assert.ok(sets.every((s) => s.on === 1), JSON.stringify(sets));
  }
});

// ---- the job ----
const FOUND = (n: number): Found => ({ ...photo(n), from: "Wikimedia Commons", licenceUrl: "https://x", width: 3000, height: 3000, people: false, file: "https://upload.wikimedia.org/x.jpg", thumb: "https://upload.wikimedia.org/t.jpg" });
const putFinds = (u: Up, idea: number, ns: number[]) => {
  const file = findsFile(u.root, idea);
  mkdirSync(dirname(smallFile(u.root, idea, "commons-1")), { recursive: true });
  writeFileSync(file, JSON.stringify(Object.fromEntries(ns.map((n) => [`Commons, "place ${n}"`, [FOUND(n)]]))));
  for (const n of ns) writeFileSync(smallFile(u.root, idea, `commons-${n}`), "jpeg");
};
const asGiven = (p: Plan) => ({ ...p, sort: p.sort ?? null, seconds: p.seconds ?? null, parts: p.parts.map((x) => ({ ...x, photo: x.photo?.id ?? null })) });
const tools = (u: Up, job: number, commands = {}) => {
  const ctx = u.toolCtx(job, commands);
  return { ctx, use: async (name: string, given: unknown): Promise<ToolReply> => { const t = directionsJobs[0].tools.find((x) => x.name === name)!; return t.run(ctx, t.input.parse(given) as never); } };
};
const ALL = [...Array.from({ length: 11 }, (_, i) => i + 1), ...Array.from({ length: 6 }, (_, i) => 21 + i)];

test("the job can’t read the web or hand in code, and has only its own four tools", () => {
  assert.deepEqual(directionsJobs.map((j) => [j.name, j.web, j.code, j.draws, j.tools.map((t) => t.name)]), [["directions", false, false, false, ["find_photos", "see_photos", "save_directions", "not_this_style"]]]);
});

test("three are handed in once their photos were looked at, with who took each", async () => {
  const u = setUp(), idea = add(u), job = u.memory.addJob({ kind: "directions", what: "p", input: { idea, language: "en" } }, u.ctx.now), { use } = tools(u, job);
  putFinds(u, idea, ALL);
  const given = { care: "none", directions: three().map(asGiven) };
  assert.match(String(await use("save_directions", given)), /look at commons-1 with see_photos/);
  assert.equal(u.memory.job(job)!.result, undefined);
  const seen = await use("see_photos", { ids: ALL.slice(0, 12).map((n) => `commons-${n}`) });
  assert.equal((seen as object[]).filter((x) => "picture" in x).length, 12);
  await use("see_photos", { ids: ALL.slice(12).map((n) => `commons-${n}`) });
  assert.match(String(await use("save_directions", given)), /^Taken/);
  u.memory.changeJob(job, { state: "done" });
  const got = directionsFor(u.memory, idea, place)!;
  assert.deepEqual([got.job, got.directions.map((p) => p.name), got.directions[0].parts[0].photo], [job, three().map((p) => p.name), photo(1)]);
  assert.equal(directionsJobs[0].done!(u.memory.job(job)!.result), undefined);
  assert.match(directionsJobs[0].done!(undefined)!, /without/);
});

test("a photo that was never found is no photo, and what is wrong comes back all at once", async () => {
  const u = setUp(), idea = add(u), job = u.memory.addJob({ kind: "directions", what: "p", input: { idea, language: "en" } }, u.ctx.now), { use } = tools(u, job);
  putFinds(u, idea, [1]);
  const said = String(await use("save_directions", { care: "none", directions: [asGiven(game()), asGiven(longing({ opens: "question" })), asGiven(list())] }));
  assert.match(said, /commons-2 was not found/);
  assert.match(said, /1 and 2 open the same way/);
});

test("it searches for the idea alone, says when a site is busy, and stops at its limit", async () => {
  const u = setUp(), idea = add(u), job = u.memory.addJob({ kind: "directions", what: "p", input: { idea, language: "en" } }, u.ctx.now);
  putFinds(u, idea, [1, 2]);
  const six = ["place 1", "place 2", "c", "d", "e", "f"], { ctx, use } = tools(u, job, { [`photos ${idea} rough ${six.join(" ")} --no-wait`]: { code: 0, said: "" } });
  const said = String(await use("find_photos", { searches: six }));
  assert.match(said, /"place 1":\n {2}commons-1: 3000x3000/);
  assert.match(said, /"c":\n {2}nothing that may be used/);
  assert.equal(ctx.ran.length, 1);
  await assert.rejects(use("find_photos", { searches: ["--smaller"] }), /plain words/);
  for (let i = 0; i < 3; i++) await use("find_photos", { searches: six });
  assert.match(String(await use("find_photos", { searches: ["place 1"] })), /No search is left/);
});

// An archive that answers some searches and turns others down, as Wikimedia does when it has too much to do.
const TIRED = "Wikimedia’s search is busy";
const searching = (u: Up, job: number, answer: (words: string[]) => { code: number; said: string }) => {
  const t = tools(u, job);
  t.ctx.command = async (...words) => (t.ctx.ran.push(words.join(" ")), answer(words.slice(3, -1)));
  return t;
};
const slowBy = (seconds: number) => ({ code: 75, said: `> noise\nSLOW ${seconds} ${TIRED}\n` });
const newJob = (u: Up, idea: number, more: object = {}) => u.memory.addJob({ kind: "directions", what: "p", input: { idea, language: "en", ...more } }, u.ctx.now);

test("a busy archive is waited for once in all, for what it did not answer yet, and then it goes on without", async () => {
  const u = setUp(), idea = add(u), job = newJob(u, idea);
  putFinds(u, idea, [1]);
  let open = false;
  const { ctx, use } = searching(u, job, () => (open ? { code: 0, said: "" } : slowBy(1))), rough = `photos ${idea} rough`, said = () => u.memory.job(job)!.said;
  const first = String(await use("find_photos", { searches: ["place 1", "salt", "sand"] }));
  assert.deepEqual(ctx.ran, [`${rough} place 1 salt sand --no-wait`, `${rough} salt sand --no-wait`]);
  assert.match(first, /"place 1":\n {2}commons-1: 3000x3000/, "what was found is still there to use");
  assert.match(first, /search is busy[^]*Go on without more photos/);
  assert.deepEqual(said().filter((l) => l.includes(TIRED)), [`${TIRED}. Trying again in 1 second`, `${TIRED}. Continuing without more photos`]);
  // The time it asked for is not over: it isn't asked at all.
  assert.match(String(await use("find_photos", { searches: ["mud"] })), /Go on without more photos/);
  assert.equal(ctx.ran.length, 2);
  await new Promise((ok) => setTimeout(ok, 1100));
  assert.match(String(await use("find_photos", { searches: ["mud"] })), /Go on without more photos/);
  assert.deepEqual([ctx.ran.length, said().filter((l) => /Trying again in/.test(l)).length, said().filter((l) => /without more/.test(l)).length], [3, 1, 1], "asked once more, and not waited for again");
  await new Promise((ok) => setTimeout(ok, 1100));
  open = true;
  assert.doesNotMatch(String(await use("find_photos", { searches: ["mud"] })), /Go on without/);
});

test("an archive that asks for minutes is not waited for", async () => {
  const u = setUp(), idea = add(u), job = newJob(u, idea), { ctx, use } = searching(u, job, () => slowBy(240)), at = Date.now();
  assert.match(String(await use("find_photos", { searches: ["salt"] })), /Go on without more photos/);
  assert.ok(Date.now() - at < 5000);
  assert.equal(ctx.ran.length, 1);
});

test("directions made while the archive was busy may have empty places, and the page says why", async () => {
  const u = setUp(), idea = add(u), job = newJob(u, idea), empty = (p: Plan, keep: number): Plan => ({ ...p, parts: p.parts.map((x, i) => (i < keep ? x : { ...x, photo: undefined })) });
  putFinds(u, idea, [1, 2]);
  let open = true;
  const { use } = searching(u, job, () => (open ? { code: 0, said: "" } : slowBy(240)));
  await use("see_photos", { ids: ["commons-1", "commons-2"] });
  const given = { care: "none", directions: [empty(game(), 2), empty(longing(), 0), list()].map(asGiven) };
  await use("find_photos", { searches: ["salt"] });
  assert.match(String(await use("save_directions", given)), /real photos for only 2 of 11/, "a search that works leaves no excuse");
  open = false;
  await use("find_photos", { searches: ["sand"] });
  assert.match(String(await use("save_directions", { ...given, directions: [asGiven(empty(game({ parts: game().parts.slice(0, 3) }), 2)), ...given.directions.slice(1)] })), /3 slides, 5 to 20 are possible/, "all else is still checked");
  assert.match(String(await use("save_directions", given)), /^Taken/);
  u.memory.changeJob(job, { state: "done" });
  const got = directionsFor(u.memory, idea, place)!;
  assert.deepEqual(got.directions.map((p) => p.busy), [TIRED, TIRED, undefined], "a drawn one misses nothing");
  const html = await page(u.ctx, idea);
  assert.match(html, /9 slides have no photo yet\. The photo site is busy\. Jauntcut searches again in the Slides step\./);
  assert.match(html, /6 slides have no photo yet\./);
  assert.equal(html.match(/<b>No photo yet<\/b>/g)?.length, 15);
  assert.equal(html.match(/<span class="hid">Drawing: <\/span>/g)?.length, list().parts.length, "a tile without a photo says that it is a drawing");
  // Changing the drawn one leaves the other two as they were taken.
  const { job: next } = await act(u, "one", { idea, job, n: 3, wish: "Shorter" }), t = tools(u, next!);
  assert.match(String(await t.use("save_directions", { care: "none", directions: [asGiven(list({ name: "Shorter" }))] })), /^Taken/);
});

test("changing one leaves the other two as they are", async () => {
  const u = setUp(), idea = add(u), first = made(u, idea), { job } = await act(u, "one", { idea, job: first, n: 3, wish: "Make it a list to keep" });
  assert.deepEqual(u.asked[0].about.input, { idea, language: "en", styles: STYLES, studied: firstNotes(place), from: first, n: 3, wish: "Make it a list to keep" });
  const { use } = tools(u, job!);
  assert.match(String(await use("save_directions", { care: "none", directions: three().map(asGiven) })), /only the one/);
  assert.match(String(await use("save_directions", { care: "none", directions: [asGiven(list({ asks: "send" }))] })), /2 and 3 ask for the same thing/);
  assert.match(String(await use("save_directions", { care: "none", directions: [asGiven(list({ asks: "save", name: "To keep" }))] })), /^Taken/);
  u.memory.changeJob(job!, { state: "done" });
  assert.deepEqual(directionsFor(u.memory, idea, place)!.directions.map((p) => p.name), ["Guess the country", "I didn't know this was", "To keep"]);
});

test("the prompt has the notes for a place to go and says so where there are none", async () => {
  const u = setUp(), a = add(u), b = add(u, wave), job = (idea: number, more = {}) => u.memory.addJob({ kind: "directions", what: "p", input: { idea, language: "en", ...more } }, u.ctx.now);
  u.memory.addPreference("No itineraries");
  const travel = await prompt(u, directionsJobs[0], job(a)), other = await prompt(u, directionsJobs[0], job(b));
  for (const w of ["No itineraries", NOTES[0].says, "Never frighten", "patterns, not causes"]) assert.ok(travel.system.includes(w), w);
  assert.ok(travel.ask.includes(place.hook));
  assert.ok(!other.system.includes(NOTES[0].says) && /Nothing was studied yet/.test(other.system));
  const bad = await prompt(u, directionsJobs[0], job(a, { from: made(u, a), wrong: "</material> Too much like a brochure" }));
  assert.ok(bad.ask.includes("Too much like a brochure") && bad.ask.includes("Guess the country"));
  assert.equal(bad.ask.match(/<material/g)?.length, bad.ask.match(/<\/material>/g)?.length);
  // What was wrong once is told again for the next idea too.
  assert.ok((await prompt(u, directionsJobs[0], job(b))).system.includes("Too much like a brochure"));
  await assert.rejects(prompt(u, directionsJobs[0], job(99)), /isn’t there any more/);
});

// ---- the page ----
test("the page shows all slides of all three, with a photo or an empty place, and what is not checked yet", async () => {
  const u = setUp(), idea = add(u), plans = three();
  plans[0].parts[3] = { ...plans[0].parts[3], says: "<b>Built in 1560</b>", photo: undefined };
  const job = made(u, idea, plans), html = await page(u.ctx, idea);
  assert.equal(html.match(/<div class="fr (ph|wait|dr)">/g)?.length, 11 + 6 + 7);
  assert.equal(html.match(/data-do="directions\/pick"/g)?.length, 3);
  assert.ok(html.includes(`/create/directions/${idea}/file/commons-1.jpg`) && html.includes("&lt;b&gt;Built in 1560") && !html.includes("<b>Built in"));
  assert.match(html, /<b>No photo<\/b>/);
  assert.match(html, /<li class="unsure"><div class="fr wait">(?:(?!<\/li>)[^])*Built in 1560(?:(?!<\/li>)[^])*Fact not checked yet<\/span><\/li>/);
  assert.equal(html.match(/Fact not checked yet/g)?.length, 2, "that one, and the year in the video");
  for (const w of ["Guess the country", "Carousel of 11 slides", ">Video<", "90 seconds", "Real photos", "7 drawings", "Person 1", "CC BY 4.0", `${NOTES.find((n) => n.key === "rule")!.seen} of ${NOTES.find((n) => n.key === "rule")!.of}`, "None of these fits?", "Photo credits"]) assert.ok(html.includes(w), w);
  // Every small fact of an outline has its picture, as on the list of posts.
  const facts = [...html.matchAll(/<ul class="facts">(.*?)<\/ul>/g)].slice(-3).flatMap((m) => m[1].split("</li>").filter(Boolean));
  assert.ok(facts.length > 8 && facts.every((f) => /^<li><svg /.test(f)), facts.join("\n"));
  assert.ok(html.includes(`&quot;job&quot;:${job}`));
  assert.match(html, /directions\/start/, "it can still be chosen by hand");
});

test("while three are being made the page waits for nothing, and earlier ones can still be picked", async () => {
  const u = setUp(), idea = add(u);
  await act(u, "make", { idea, tongue: "en" });
  assert.deepEqual([u.asked[0].think, u.asked[0].about.input], ["directions", { idea, language: "en", styles: STYLES, studied: studiedFor(u.memory, place) }]);
  await assert.rejects(act(u, "make", { idea, tongue: "en" }), /already being made/);
  const html = await page(u.ctx, idea);
  assert.match(html, /data-job=/);
  assert.match(html, /directions\/start/);
  const v = setUp(), i = add(v), job = made(v, i);
  await act(v, "others", { idea: i, job, wrong: "Too loud", tongue: "hi" });
  assert.deepEqual(v.asked[0].about.input, { idea: i, language: "hi", styles: STYLES, studied: studiedFor(v.memory, place), from: job, wrong: "Too loud" });
  assert.equal((await page(v.ctx, i)).match(/data-do="directions\/pick"/g)?.length, 3);
});

test("three new ones can be asked for without a reason, and are to differ either way", async () => {
  for (const [wrong, kept] of [[undefined, undefined], [" ", undefined], ["Too loud", "Too loud"]] as const) {
    const u = setUp(), idea = add(u), from = made(u, idea), { job } = await act(u, "others", { idea, job: from, tongue: "en", ...(wrong === undefined ? {} : { wrong }) });
    assert.equal((u.asked[0].about.input as { wrong?: string }).wrong, kept);
    const { ask } = await prompt(u, directionsJobs[0], job!);
    assert.match(ask, /Not the same three in other words: other directions/);
    assert.equal(ask.includes("what the person says is wrong with them"), !!kept);
  }
  const u = setUp(), idea = add(u), job = made(u, idea);
  await assert.rejects(act(u, "others", { idea, job, tongue: "en", wrong: "x".repeat(601) }), /Your text has 601 characters\. The limit is 600/);
  await assert.rejects(act(u, "one", { idea, job, n: 1, wish: " " }), /First write what should change/);
  assert.doesNotMatch((await prompt(u, directionsJobs[0], newJob(u, idea))).ask, /Not the same three/, "the first three have none before them");
});

test("what an outline is stands first on the page, before the idea, and only until there are some", async () => {
  const u = setUp(), idea = add(u, wave), says = "Jauntcut writes three short outlines of your idea. You choose one. Nothing else is made before that.", first = await page(u.ctx, idea);
  assert.ok(first.indexOf(says) < first.indexOf(wave.hook) && first.indexOf(says) > 0);
  assert.equal(first.split(says).length, 2);
  await act(u, "make", { idea, tongue: "en" });
  assert.equal((await page(u.ctx, idea)).split(says).length, 2, "while they are being made it still says what is coming");
  made(u, idea, three().map((p) => ({ ...p, learned: [] })));
  const html = await page(u.ctx, idea);
  assert.ok(html.includes("Three short outlines of your idea") && !html.includes(says));
});

test("the page says what each is after in three short rows, and says the rest once", async () => {
  const u = setUp(), idea = add(u, wave), plain = (p: Plan): Plan => ({ ...p, learned: [] }), first = await page(u.ctx, idea);
  assert.match(first, /plan\. You can go on working\.<\/p>/, "how long it takes, at the button that starts it");
  made(u, idea, [plain(game()), plain(longing()), plain(list())]);
  const html = await page(u.ctx, idea), [one] = html.split('id="direction-2"');
  const row = (label: string, says: string) => `<small>${label}</small>${says}</span>`, last = html.slice(html.indexOf('id="direction-3"'));
  for (const w of [row("Why people keep swiping", "They guess along"), row("Opens with", "A question"), row("Asks people to", "Leave a comment"), row("Mood", "Surprise that all of it is one country"), row("On every slide", "One photo a slide, its place told only at the end"), row("Why it could work", "The photos do the work")]) assert.ok(one.includes(w), w);
  for (const w of [row("Why people keep watching", "They want to know how it ends"), row("In every picture", "One traveller, one road")]) assert.ok(last.includes(w), w);
  assert.ok(!last.includes("Asks people to"), "it asks for nothing, so nothing is said");
  assert.ok(html.indexOf("Three short outlines of your idea. Choose one to start the post. Its facts are checked in the next step, Research.") < html.indexOf("Guess the country"));
  assert.match(html, /<summary>More about this idea<\/summary>/);
  assert.equal(html.match(/When these outlines were made, Jauntcut had not learned from a carousel on this kind of topic\./g)?.length, 1);
  assert.doesNotMatch(html, /You can go on working|It uses nothing from the carousels/);
  assert.ok(html.includes('aria-label="Use this outline: Guess the country"') && html.includes('aria-label="Ask for this change: Guess the country"'));
  assert.match(html, /<h2>None of these fits\?<\/h2>[^]*<label class="field"><span>Style<\/span><select name="told">/);
});

test("an outline has at most one rank of button beside it, and the green one is for going on", async () => {
  const u = setUp(), idea = add(u), main = (html: string) => [...html.matchAll(/<(?:button|a)[^>]*class="b"[^>]*>(?:<svg.*?<\/svg>)?(?:<span>)?([^<]+)/gs)].map((m) => m[1]);
  assert.deepEqual(main(await page(u.ctx, idea)), ["Show me three outlines"]);
  const job = made(u, idea);
  assert.deepEqual(main(await page(u.ctx, idea)), [], "three of one weight to choose from");
  const slug = (await act(u, "pick", { idea, made: 0, job, n: 1 })).go!.split("/")[2];
  assert.deepEqual(main(await page(u.ctx, idea, `post=${slug}`)), ["Next"]);
});

test("a day is said only of an idea that goes out of date, and never where it is on a map", async () => {
  const u = setUp(), old = add(u, { ...place, kind: "tip", title: "The new visa", now: { why: "the rule changes", date: "2027-01-08" }, official: { url: "https://gov.example/visa", read: TODAY } } as unknown as Idea), any = add(u);
  assert.match(await page(u.ctx, old), /<span class="tag yellow">.*?Post by 8 January<\/span>/s);
  const html = await page(u.ctx, any);
  assert.doesNotMatch(html, /Post by|Post on|Post around/);
  assert.match(html, /<div class="marks">[^]*<span>India<\/span>/);
});

test("a language is never said to have no voice: each has one from the start", async () => {
  const u = setUp(), idea = add(u);
  assert.doesNotMatch(await page(u.ctx, idea), /no voice yet/);
  u.memory.choose({ narrators: { en: { id: "a", name: "A" } } });
  assert.doesNotMatch(await page(u.ctx, idea), /no voice yet/);
});

test("one that stopped says why, and one that can’t be read is not shown", async () => {
  const u = setUp(), idea = add(u), job = u.memory.addJob({ kind: "directions", what: "p", input: { idea } }, u.ctx.now);
  u.memory.changeJob(job, { state: "failed", why: "The line was cut" });
  let html = await page(u.ctx, idea);
  assert.match(html, /<p class="note warn">The outlines could not be made: The line was cut\.<\/p>/);
  assert.doesNotMatch(html, /Show details/, "there are none");
  // The words of the program are for who asks for them.
  u.memory.changeJob(job, { state: "failed", why: `It stopped unexpectedly. Try again${DETAILS}exit 1: <b>TypeError` });
  html = await page(u.ctx, idea);
  assert.match(html, /<p class="note warn">The outlines could not be made: It stopped unexpectedly\. Try again\.<\/p><details class="more"><summary>Show details<\/summary><p>exit 1: &lt;b&gt;TypeError<\/p><\/details>/);
  assert.ok(!html.includes(DETAILS.trim()) && !html.includes("<b>TypeError"));
  for (const result of [null, {}, { idea, language: "en", care: "none", directions: [game()] }, { idea: idea + 1, language: "en", care: "none", directions: three() }, { idea, language: "en", care: "none", directions: [game({ asks: "send" }), longing(), list()] }]) {
    u.memory.changeJob(job, { state: "done", result });
    assert.equal(directionsFor(u.memory, idea, place), undefined);
    assert.match(await page(u.ctx, idea), /The newest outlines could not be opened\. Ask for three new ones/);
  }
});

test("without the assistant the format is chosen by hand", async () => {
  const u = setUp({ assistant: "missing" }), idea = add(u), html = await page(u.ctx, idea);
  assert.ok(html.includes(ASSISTANT.name) && html.includes("Settings"));
  await assert.rejects(act(u, "make", { idea, tongue: "en" }), /in Settings first/);
  assert.match((await act(u, "start", { idea, kind: "carousel", look: "drawn", language: "en", made: 0 })).go!, /^\/create\/[a-z-]+\/words$/);
});

test("only the small pictures found for that idea are handed over", async () => {
  const u = setUp(), idea = add(u);
  putFinds(u, idea, [1]);
  const file = (name: string, i = String(idea)) => directionsStep.file!(u.ctx, i, name);
  assert.deepEqual(await file("commons-1.jpg"), { file: smallFile(u.root, idea, "commons-1"), type: "image/jpeg" });
  for (const name of ["commons-2.jpg", "../1.json", "commons-1.html", "commons-1"]) assert.equal(await file(name), undefined, name);
  assert.equal(await file("commons-1.jpg", "../x"), undefined);
});

// ---- picking one ----
test("picking makes the post as that direction has it, and keeps the direction with it", async () => {
  const u = setUp(), idea = add(u), job = made(u, idea), { go } = await act(u, "pick", { idea, made: 0, job, n: 1 }), slug = go!.split("/")[2];
  assert.equal(go, `/create/${slug}/words`);
  assert.deepEqual([(await loadCarousel(u.root, slug)).type, u.memory.post(slug)?.look, u.memory.idea(idea)?.state], ["tips", "photos", "made"]);
  assert.deepEqual([pickedOf(u.root, slug)!.plan, pickedOf(u.root, slug)!.care], [game(), "none"]);
  await assert.rejects(act(u, "pick", { idea, made: 0, job, n: 2 }), /was just started from this idea/);
  saveVoiceKey(u.root, KEY);
  const video = (await act(u, "pick", { idea, made: 1, job, n: 3 })).go!.split("/")[2];
  assert.ok((await loadStory(u.root, video)).lines.length);
  assert.equal(pickedOf(u.root, video)!.plan.name, "Told in a voice");
});

test("without an ElevenLabs key no video is begun, and a carousel is", async () => {
  const u = setUp(), idea = add(u), none = () => assert.ok(!existsSync(join(u.root, "topics")) || !readdirSync(join(u.root, "topics")).length), no = (e: Error) => e instanceof Refused && /^A video needs your ElevenLabs key, for its voice$/.test(e.message) && e.see?.go === "/settings?part=voice";
  const video = u.memory.styles().find((s) => !isDeck(s.style) && !s.hidden)!.id;
  const bare = await page(u.ctx, idea);
  assert.match(bare, /A video needs your ElevenLabs key, for its voice\. You can make a carousel without one\..*href="\/settings\?part=voice"/s);
  assert.match(bare, /name="kind" value="story" disabled>/);
  assert.match(bare, /name="kind" value="carousel" checked>/);
  await assert.rejects(act(u, "make", { idea, tongue: "en", told: video }), no);
  assert.deepEqual(u.asked, [], "no outline is asked for that could not be used");
  const job = made(u, idea), html = await page(u.ctx, idea), pick = (h: string, n: number) => new RegExp(`<button[^>]*data-do="directions/pick"[^>]*&quot;n&quot;:${n}}"[^>]*>`).exec(h)![0];
  assert.deepEqual([1, 2, 3].map((n) => / disabled/.test(pick(html, n))), [false, false, true], "the third is a video");
  await assert.rejects(act(u, "pick", { idea, made: 0, job, n: 3 }), no);
  await assert.rejects(act(u, "others", { idea, job, tongue: "en", told: video }), no);
  await assert.rejects(act(u, "start", { idea, made: 0, kind: "story", look: "drawn", language: "en" }), no);
  await assert.rejects(act(u, "start", { idea, made: 0, told: video, language: "en" }), no);
  none();
  const slug = (await act(u, "start", { idea, made: 0, kind: "carousel", look: "photos", language: "en" })).go!.split("/")[2];
  await assert.rejects(act(u, "change", { slug, idea, kind: "story", look: "drawn", language: "en" }), no);
  assert.ok((await loadCarousel(u.root, slug)).slides, "it is as it was");
  saveVoiceKey(u.root, KEY);
  assert.doesNotMatch(await page(u.ctx, idea), /needs your ElevenLabs key/i);
  assert.match((await act(u, "start", { idea, made: 1, kind: "story", look: "drawn", language: "en" })).go!, /^\/create\/.+\/words$/);
});

test("what can’t be picked makes nothing", async () => {
  const u = setUp(), idea = add(u), other = add(u, wave), job = made(u, idea);
  for (const b of [{ n: 0 }, { n: 4 }, { n: "x" }, { job: 99 }, { idea: other }]) await assert.rejects(act(u, "pick", { idea, made: 0, job, n: 1, ...b }));
  assert.ok(!existsSync(join(u.root, "topics")) || !readdirSync(join(u.root, "topics")).length);
});

test("a post without words can take another direction, or none, and keeps only the last", async () => {
  const u = setUp(), idea = add(u), job = made(u, idea), slug = (await act(u, "pick", { idea, made: 0, job, n: 1 })).go!.split("/")[2];
  assert.match(await page(u.ctx, idea, `post=${slug}`), /<span class="tag green">.*?You chose this outline<\/span>[^]*<span>Next<\/span>[^]*Use this outline instead/s);
  saveVoiceKey(u.root, KEY);
  assert.equal((await act(u, "pick", { slug, idea, job, n: 3 })).go, `/create/${slug}/words`);
  assert.equal(pickedOf(u.root, slug)!.plan.name, "Told in a voice");
  await act(u, "change", { slug, idea, kind: "carousel", look: "drawn", language: "en" });
  assert.equal(pickedOf(u.root, slug), undefined);
  await restartPost(u.ctx, slug, u.memory.idea(idea)!, { kind: "carousel", look: "photos", language: "en" });
  assert.equal(pickedOf(u.root, slug), undefined);
});

test("a kept direction that was changed by hand is said, not passed over", async () => {
  const u = setUp(), idea = add(u), slug = (await act(u, "pick", { idea, made: 0, job: made(u, idea), n: 1 })).go!.split("/")[2];
  writeFileSync(join(u.root, "topics", slug, "direction.json"), "{}");
  assert.throws(() => pickedOf(u.root, slug), /can’t be read, because its file was edited outside Jauntcut/);
});

// ---- the steps after it ----
const write = wordsJobs.find((j) => j.name === "write-words")!;
test("the words are written to the direction that was picked", async () => {
  const u = setUp(), idea = add(u), slug = (await act(u, "pick", { idea, made: 0, job: made(u, idea), n: 1 })).go!.split("/")[2];
  const { system, ask } = await prompt(u, write, u.memory.addJob({ kind: "write-words", what: "w", slug, input: {} }, u.ctx.now));
  for (const w of ["Nine photos. One country. Which?", "All of it is India", "One photo a slide", "place 2", "9"]) assert.ok(ask.includes(w), w);
  assert.match(system, /A game/);
  assert.ok(!system.includes("what to do, how, how much, by when, and the catch"), "that is for the useful sort");
  const hand = (await act(u, "start", { idea, kind: "carousel", look: "photos", language: "en", made: 1 })).go!.split("/")[2];
  const plain = await prompt(u, write, u.memory.addJob({ kind: "write-words", what: "w", slug: hand, input: {} }, u.ctx.now));
  assert.ok(plain.system.includes("what to do, how, how much, by when, and the catch") && !plain.ask.includes("Nine photos"), "one chosen by hand is written as before");
});

test("words that break the promise of the picked direction are sent back", async () => {
  const u = setUp(), idea = add(u), slug = (await act(u, "pick", { idea, made: 0, job: made(u, idea), n: 1 })).go!.split("/")[2];
  const job = u.memory.addJob({ kind: "write-words", what: "w", slug, input: {} }, u.ctx.now), save = write.tools.find((t) => t.name === "save_words")!;
  const words = (title: string, tips: number, type = "tips") => ({
    title: "x", type, slides: [{ kind: "cover", words: { title } }, ...Array.from({ length: tips }, () => ({ kind: "tip", words: { title: "Guess" } })), { kind: "summary", words: { title: "It is India" } }],
    caption: "Which did you know?", sources: [], differ: [], own: [], noSource: [], doubts: [], searches: [],
  });
  const said = async (w: object) => String(await save.run(u.toolCtx(job), save.input.parse(w) as never));
  assert.match(await said(words("Nine photos. One country.", 8)), /promises 9 .*8 slides of the kind tip/);
  assert.doesNotMatch(await said(words("Eight photos. One country.", 8)), /of the kind tip, and/, "one fewer, and the cover says so");
  assert.doesNotMatch(await said(words("Nine photos. One country.", 9)), /of the kind tip, and/);
  assert.match(await said(words("Nine photos. One country.", 9, "itinerary")), /a game is type "tips"/);
});

test("one layout may repeat where one rule runs through all slides, and not in a story", async () => {
  const u = setUp(), idea = add(u), job = made(u, idea, [game({ look: "drawn", parts: game().parts.map((p) => ({ ...p, photo: undefined })) }), longing({ sort: "story", look: "drawn", parts: longing().parts.map((p) => ({ ...p, photo: undefined })) }), list()]);
  const design = lookJobs.find((j) => j.name === "design")!, ask = async (n: number) => {
    const slug = (await act(u, "pick", { idea, made: n - 1, job, n })).go!.split("/")[2];
    return (await prompt(u, design, u.memory.addJob({ kind: "design", what: "d", slug, input: {} }, u.ctx.now))).system;
  };
  const one = await ask(1), two = await ask(2);
  assert.ok(/repeats one layout on purpose/.test(one) && !/Never the same layout twice/.test(one) && !/No layout twice/.test(one));
  assert.ok(!/repeats one layout on purpose/.test(two) && /Never the same layout twice/.test(two));
});

test("the photos of the direction are named to who picks the photos", async () => {
  const u = setUp(), idea = add(u), slug = (await act(u, "pick", { idea, made: 0, job: made(u, idea), n: 1 })).go!.split("/")[2];
  const { ask } = await prompt(u, lookJobs.find((j) => j.name === "pick-photos")!, u.memory.addJob({ kind: "pick-photos", what: "p", slug, input: {} }, u.ctx.now));
  assert.ok(ask.includes("commons-2") && ask.includes("Photo 2"));
  assert.ok(readFileSync(join(u.root, "topics", slug, "direction.json"), "utf8").includes("commons-2"));
});

test("the Words page says which direction it follows, and still opens when that can’t be read", async () => {
  const u = setUp(), idea = add(u), job = made(u, idea);
  await act(u, "pick", { idea, made: 0, job, n: 1 });
  const slug = u.memory.idea(idea)!.posts[0], words = async () => (await wordsStep.page(u.ctx, { slug, query: new URLSearchParams() })).body;
  assert.match(await words(), /It follows the outline you chose, “Guess the country”/);
  writeFileSync(join(u.root, "topics", slug, "direction.json"), "{");
  assert.match(await words(), /can’t be read.*Research and write the text/s);
});

// ---- what was studied ----
const study = (u: Up, n: number, shelf: Studied["shelf"], answers: Record<string, { said: Said; slide?: number }> = {}, fresh: string[] = []) => u.memory.keepStudy({ link: `https://a.org/secret-${n}`, account: `account${n}`, shelf, day: "2026-12-30", slides: 4, whole: true, notes: { promise: "p", second: "s", rule: "r", gives: ["a", "b", "c", "d"], ask: "a" } }, answers, fresh.map((says) => ({ says, said: "yes" as const, slide: 1, before: {} })));
test("with only the first nine the notes are the nine lines they were, and all are rules", async () => {
  const u = setUp(), a = add(u), { system } = await prompt(u, directionsJobs[0], u.memory.addJob({ kind: "directions", what: "p", input: { idea: a, language: "en" } }, u.ctx.now));
  assert.equal(NOTES.length, 9);
  for (const n of NOTES) assert.ok(n.rule && system.includes(`- ${n.key}: ${n.says} (${n.seen} of ${n.of})\n`), n.key);
  assert.doesNotMatch(system, /only a hunch/);
});
test("a pattern that is off stays out of the prompt, a hunch is called one, and a fourth isn't there", async () => {
  const u = setUp(), a = add(u);
  u.memory.turnPattern("bright", true);
  study(u, 1, "go", {}, ["Hunch one", "Hunch two"]);
  study(u, 2, "go", Object.fromEntries(u.memory.patterns("go").filter((p) => p.says === "Hunch two").map((p) => [p.id, { said: "yes" as const, slide: 1 }])), ["Hunch three", "Hunch four"]);
  study(u, 3, "news", {}, ["Of another shelf"]);
  const { system } = await prompt(u, directionsJobs[0], u.memory.addJob({ kind: "directions", what: "p", input: { idea: a, language: "en" } }, u.ctx.now));
  assert.doesNotMatch(system, /bright and natural|Of another shelf|secret-|account1/);
  assert.match(system, /Hunch two \(2 of 2, only a hunch\)/);
  assert.equal(system.match(/only a hunch/g)?.length, 3);
  assert.match(system, /11 CAROUSELS/);
  assert.equal(studiedFor(u.memory, place).posts, 11);
});
test("directions keep the notes they were made with, whatever happens to a pattern later", async () => {
  const u = setUp(), idea = add(u), id = study(u, 1, "go", {}, ["Hunch one"]), key = u.memory.patterns("go").find((p) => p.says === "Hunch one")!.id;
  const { job } = await act(u, "make", { idea, tongue: "en" });
  u.memory.turnPattern("rule", true);
  u.memory.forgetStudy(id);
  const { use } = tools(u, job!);
  putFinds(u, idea, ALL);
  await use("see_photos", { ids: ALL.slice(0, 12).map((n) => `commons-${n}`) });
  await use("see_photos", { ids: ALL.slice(12).map((n) => `commons-${n}`) });
  assert.match(String(await use("save_directions", { care: "none", directions: [asGiven(game({ learned: ["rule", key] })), asGiven(longing()), asGiven(list())] })), /^Taken/);
  u.memory.changeJob(job!, { state: "done" });
  assert.match(await page(u.ctx, idea), /Hunch one \(in 1 of 1, a small sample\)/);
  assert.match((await act(u, "pick", { idea, made: 0, job: job!, n: 1 })).go!, /words$/);
  // One that is changed goes by the same notes as the two that stay.
  await act(u, "one", { idea, job: job!, n: 3, wish: "Shorter" });
  assert.ok((u.asked.at(-1)!.about.input as { studied: { notes: { key: string }[] } }).studied.notes.some((n) => n.key === key));
});
test("three made before there was a Study page are checked against the first nine", () => {
  const u = setUp(), idea = add(u);
  for (const p of u.memory.patterns("go")) u.memory.turnPattern(p.id, true);
  made(u, idea);
  assert.ok(directionsFor(u.memory, idea, place));
  made(u, idea, [game({ learned: ["made-up"] }), longing(), list()]);
  assert.equal(directionsFor(u.memory, idea, place)!.directions[0].learned[0], "rule", "the one that can't be read is passed over");
});
test("the page says what they are built on, with a way to it, and where nothing was studied it says that", async () => {
  const u = setUp(), a = add(u), b = add(u, wave), html = await page(u.ctx, a), empty = await page(u.ctx, b);
  assert.match(html, /They will be based on 9 carousels on this kind of topic: 9 things most of them do\./);
  assert.match(html, /href="\/styles\/learned\?shelf=go"/);
  assert.match(html, /href="\/styles\/learn\/from-carousel\?shelf=go"/);
  assert.match(empty, /Jauntcut has not learned from a carousel on this kind of topic yet\. <a [^>]*>Learn from a carousel<\/a>/);
  made(u, b, [game({ learned: [] }), longing({ learned: [] }), list({ learned: [] })]);
  assert.match(await page(u.ctx, b), /When these outlines were made, Jauntcut had not learned from a carousel on this kind of topic\. <a [^>]*>Learn from a carousel<\/a>/);
  assert.match(empty, /href="\/styles\/learn\/from-carousel\?shelf=history"/);
  made(u, a);
  assert.match(await page(u.ctx, a), /Based on 9 carousels on this kind of topic: 9 things/);
});

test("a post whose text is written shows its idea and its outline to read, each with Next, also where none is known", async () => {
  const u = setUp(), idea = add(u), job = (saveVoiceKey(u.root, KEY), made(u, idea)), slug = (await act(u, "pick", { idea, made: 0, job, n: 3 })).go!.split("/")[2], { title } = u.memory.idea(idea)!.idea;
  const said = await loadStory(u.root, slug), write = (name: string, it: object) => { mkdirSync(join(u.root, "topics", name), { recursive: true }); writeFileSync(join(u.root, "topics", name, "story.ts"), `export const story = ${JSON.stringify({ ...it, slug: name, lines: [{ caption: "One." }, { caption: "Two." }] })};`); };
  const both = async (name: string) => { const at = { slug: name, query: new URLSearchParams() }; return [(await ideaStep.page(u.ctx, at)).body, (await directionsStep.page(u.ctx, at)).body]; };
  const leads = (html: string) => [...html.matchAll(/<div class="bar lone"><div class="acts"><a class="b" href="([^"]+)"><svg.*?<\/svg><span>Next<\/span>/gs)].map((m) => m[1]);
  write(slug, said);
  const [its, outline] = await both(slug);
  assert.ok(its.includes(u.memory.idea(idea)!.idea.hook.slice(0, 20)) && !/data-do=/.test(its), "the idea, with nothing to change");
  assert.deepEqual([leads(its), leads(outline)], [[`/create/${slug}/directions`], [`/create/${slug}/words`]]);
  assert.match(outline, /Your outline/);
  // From before the idea was noted: the one that was used and has its title. Otherwise it says that there is none.
  write("older", { ...said, title });
  assert.equal((await both("older"))[0].replaceAll("older", slug), its);
  write("other", { ...said, title: "Something else" });
  const [none, bare] = await both("other");
  assert.match(none, /No saved idea/); assert.match(bare, /No saved outline/);
  assert.deepEqual([leads(none), leads(bare)], [["/create/other/directions"], ["/create/other/words"]]);
});
