// Whether something was covered before: pairs that are the same, and pairs that only sound like it. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Idea } from "./idea-rules";
import { nearest } from "./similar";
import type { IdeaState } from "./wizard/types";
import { setUp } from "./wizard/testing";

type Short = { title: string; hook?: string; place?: string; urls?: string[]; language?: "hi" | "mr" };
const idea = ({ title, hook = "", place, urls = [], language }: Short) => ({ title, hook, place, language, questions: [], now: { why: "w" }, scores: {}, turn: "", sources: urls.map((url) => ({ claim: "", url })) }) as unknown as Idea;
const against = (before: Short, now: Short, state: IdeaState = "made") => {
  const { memory, root } = setUp();
  memory.addIdeas([idea(before)], { list: "2026-12-01", from: "list", state });
  return nearest(memory, root, idea(now))[0];
};
const NASA = "https://science.nasa.gov/moon/tides/", BRIT = "https://www.britannica.com/science/tide", CZ = "https://en.wikipedia.org/wiki/1700_Cascadia_earthquake", USGS = "https://pubs.usgs.gov/publication/pp1707";

const SAME: [Short, Short, RegExp][] = [
  [{ title: "The wave with no earthquake", place: "Pacific coast of North America and Japan", urls: [CZ, USGS] }, { title: "The orphan tsunami of 1700", hook: "A wave hit Japan and nobody felt an earthquake.", place: "Japan", urls: [`${CZ}#History`, `${USGS}/`] }, /^Two of the same sources$/],
  [{ title: "The jail for polar bears", place: "Churchill, Manitoba, Canada" }, { title: "Polar bear jail" }, /^Nearly the same title/],
  [{ title: "The jail for polar bears", hook: "This town has a jail for polar bears.", place: "Churchill, Manitoba, Canada", urls: ["https://a.example/1"] }, { title: "Where bears go to prison", hook: "Bears that walk into town are put in a jail.", place: "Churchill, Canada", urls: ["https://b.example/1"] }, /^The same place and some of the same words$/],
  [{ title: "The bridge war", place: "Milwaukee, USA" }, { title: "Milwaukee's bridge war" }, /nearly the same title/i],
  [{ title: "No Moon", hook: "अगर आज रात चाँद गायब हो जाए तो क्या होगा?", urls: [NASA, BRIT], language: "hi" }, { title: "If the Moon vanished", hook: "What if the Moon vanished tonight?", urls: [NASA, BRIT] }, /^Two of the same sources$/],
  [{ title: "चाँद गायब हो जाए तो" }, { title: "अगर चांद गायब हो गया" }, /same title/i],
  [{ title: "समुद्राचे पाणी खारट का" }, { title: "समुद्राचं पाणी खारट का असतं?" }, /same title/i],
  [{ title: "भूकंपाने बुडालेले जंगल" }, { title: "भूकंप आणि बुडालेले जंगल" }, /same title/i],
];
for (const [before, now, why] of SAME)
  test(`the same: "${before.title}" and "${now.title}"`, () => {
    for (const [x, y] of [[before, now], [now, before]]) {
      const n = against(x, y);
      assert.equal(n?.same, true, JSON.stringify(n));
      assert.match(n.why, why);
    }
  });

const OTHER: [Short, Short][] = [
  [{ title: "The town the sea took", place: "Rungholt, Germany" }, { title: "The town that fights with oranges", place: "Ivrea, Italy" }],
  [{ title: "The island with no power grid", place: "Great Barrier Island, New Zealand" }, { title: "The island with no cars", place: "Hydra, Greece" }],
  [{ title: "The largest temple in the world" }, { title: "The largest volcano in the world" }],
  [{ title: "Visa rules for Indians in Thailand", hook: "Indians need a visa for Thailand again." }, { title: "Visa rules for Indians in Japan", hook: "Indians need a visa for Japan again." }],
  [{ title: "What if the Sun vanished" }, { title: "What if the Moon vanished" }],
  [{ title: "No Moon", hook: "What if the Moon vanished?", urls: [NASA] }, { title: "Why the Moon looks bigger", hook: "The Moon is the same size at the horizon.", urls: [NASA] }],
  [{ title: "Sri Lanka by sea", place: "Nagapattinam, India, to Kankesanthurai, Sri Lanka", urls: ["https://en.wikivoyage.org/wiki/Sri_Lanka"] }, { title: "Sri Lanka's south coast", place: "Galle, Sri Lanka", urls: ["https://en.wikivoyage.org/wiki/Sri_Lanka"] }],
  [{ title: "The jail for polar bears", place: "Churchill, Manitoba, Canada" }, { title: "Northern lights by train", place: "Churchill, Manitoba, Canada" }],
  [{ title: "The slow river", place: "Winnipeg, Manitoba, Canada" }, { title: "The jail for polar bears", place: "Churchill, Manitoba, Canada" }],
  [{ title: "How a submarine dives" }, { title: "How a submarine hears" }],
  [{ title: "Rice in Kerala", urls: ["https://www.fao.org/"] }, { title: "Bananas in Uganda", urls: ["https://fao.org"] }],
  [{ title: "दुनिया का सबसे बड़ा मंदिर" }, { title: "दुनिया का सबसे बड़ा ज्वालामुखी" }],
  [{ title: "अगर सूरज न हो तो क्या होगा" }, { title: "अगर चाँद न हो तो क्या होगा" }],
  [{ title: "थाईलैंड का वीजा नियम" }, { title: "जापान का वीजा नियम" }],
  [{ title: "जगातील सर्वात मोठा किल्ला" }, { title: "जगातील सर्वात मोठा धबधबा" }],
];
for (const [before, now] of OTHER)
  test(`not the same: "${before.title}" and "${now.title}"`, () => {
    for (const [x, y] of [[before, now], [now, before]]) assert.notEqual(against(x, y)?.same, true, JSON.stringify(against(x, y)));
  });
test("common words alone bring up nothing at all", () => {
  for (const [x, y] of [["The town the sea took", "The town that fights with oranges"], ["The oldest city in the world", "The first day in the new country"], ["दुनिया का सबसे बड़ा मंदिर", "दुनिया का सबसे बड़ा ज्वालामुखी"], ["जगातील सर्वात मोठा किल्ला", "जगातील सर्वात मोठा धबधबा"]])
    assert.equal(against({ title: x }, { title: y }), undefined, `${x} / ${y}`);
});

const post = (title: string, line: string, urls: string[] = []) => `import x from "y";\nconst A = ${JSON.stringify(urls[0] ?? "")};\n// { caption: "Something else entirely", title: "Wrong title" }\nexport const story = {\n  slug: "s", title: ${JSON.stringify(title)}, voice: { name: "Sarah" },\n  lines: [{ caption: ${JSON.stringify(line)} }], sources: [{ claim: "c", url: A }] };`;
test("a post is found without any idea, in topics/ and filed away, also with a mistake in its file", () => {
  const { memory, root, put } = setUp();
  put({ "topics/lost-wave/story.ts": post("The wave with no earthquake", "Japan solved an American earthquake.", [CZ]), "posted/bears/topic/carousel.ts": 'export const carousel = { "title": "The jail for polar bears", slides: [{', "topics/notes/raw/a.txt": "" });
  memory.addPosted({ post: "bears", where: "insta", day: "2026-11-02" });
  assert.deepEqual(nearest(memory, root, { title: "The wave with no earthquake", sources: [{ claim: "", url: CZ }] }), [{ title: "The wave with no earthquake", post: "lost-wave", why: "The same title and one of the same sources", same: true }]);
  assert.deepEqual(nearest(memory, root, { title: "Polar bear jail" }), [{ title: "The jail for polar bears", post: "bears", day: "2026-11-02", why: "Nearly the same title", same: true }]);
  assert.deepEqual(nearest(memory, root, { title: "Something else entirely" }), [], "a comment in the file is not what it says");
});
test("an idea and its post are one, and neither is held against the idea they are", () => {
  const { memory, root, put } = setUp(), [id] = memory.addIdeas([idea({ title: "The bridge war", place: "Milwaukee, USA" })], { list: "2026-12-01", from: "list" });
  put({ "topics/bridges/story.ts": post("Two towns, one river", "The bridge war of Milwaukee.") });
  memory.keepPost({ slug: "bridges", idea: id, started: "2026-12-05T10:00:00Z" });
  assert.deepEqual(nearest(memory, root, { title: "The bridge war" }).map((n) => [n.idea, n.post, n.day, n.same]), [[id, "bridges", "2026-12-05", true]]);
  assert.deepEqual(nearest(memory, root, { title: "Two towns, one river: towns and a river" }).map((n) => n.post), ["bridges"], "also under the title the post got");
  assert.deepEqual(nearest(memory, root, { title: "The bridge war" }, id), []);
});
test("one turned down is said, and never called covered; one still open is not said", () => {
  const no = against({ title: "The fake monk" }, { title: "The fake monk" }, "no");
  assert.deepEqual([no.same, no.why], [false, "You turned it down: the same title"]);
  for (const open of ["suggested", "later"] as const) assert.equal(against({ title: "The fake monk" }, { title: "The fake monk" }, open), undefined);
});
test("the best comes first, and there are five at most", () => {
  const { memory, root } = setUp();
  memory.addIdeas([...Array.from({ length: 7 }, (_, i) => idea({ title: `Lighthouse keeper ${"abcdefg"[i]}x` })), idea({ title: "Lighthouse keeper" })], { list: "2026-12-01", from: "list", state: "made" });
  const all = nearest(memory, root, { title: "Lighthouse keeper" });
  assert.equal(all.length, 5);
  assert.equal(all[0].title, "Lighthouse keeper");
});
