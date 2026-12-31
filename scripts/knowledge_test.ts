// Kinds of idea that need no place: what if, space, how it works, facts, news explained. No network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { checkShortlist, type KnowledgeIdea, missingKinds, postingDays } from "./idea-rules";
import { aboutDefence, aboutFarming, aboutScience, endingOf, feedItems, flybysIn, launchesIn, notASubject, todaysPage } from "./knowledge-rules";
import { KIND_GROUPS, KINDS, kindsIn, nameOfKind } from "./kinds";
import { Memory } from "./memory";

const TODAY = "2026-12-29", days = postingDays(TODAY), known = { today: TODAY, advice: {} };
const base = {
  title: "No Moon", hook: "What if the Moon disappeared tonight?", turn: "The tides would not stop", format: "reel" as const,
  questions: ["Would the tides stop?", "Would the Earth wobble?", "What about animals?", "How fast?"], now: { why: "people ask it every week" },
  sources: [{ claim: "tides", url: "https://science.nasa.gov/moon/tides" }, { claim: "tilt", url: "https://www.britannica.com/x" }],
  scores: { surprise: 2, show: 2, now: 1, fresh: 1 } as const,
};
const whatif: KnowledgeIdea = { ...base, kind: "whatif", known: ["The Moon makes two thirds of the tide"], guess: "How far the Earth would tilt, and when" };
const space: KnowledgeIdea = { ...base, kind: "space", title: "Starliner flies", hook: "This capsule gets one more chance.", now: { why: "the launch", date: "2027-01-19" }, official: { url: "https://www.nasa.gov/starliner", checked: "2026-12-28" } };
const news: KnowledgeIdea = { ...base, kind: "news", title: "The caretaker", hook: "The UN has no secretary-general.", now: { why: "the vote is stuck", date: "2027-01-05" }, happened: "2026-12-27", read: "2026-12-28",
  sources: [{ claim: "vote", url: "https://apnews.com/x" }, { claim: "vote", url: "https://www.bbc.co.uk/news/x" }] };
const problems = (idea: KnowledgeIdea) => checkShortlist([idea], days, [], known).problems;

test("an idea without a place is sound, whichever of the new kinds it is", () => {
  for (const idea of [whatif, space, news, { ...base, kind: "how" }, { ...base, kind: "fact", format: "carousel" }] as KnowledgeIdea[]) assert.deepEqual(problems(idea), [], idea.kind);
});
test("it is scored on whether it can be shown, not on a map", () => {
  assert.match(problems({ ...whatif, scores: { surprise: 2, map: 2, now: 1, fresh: 1 } as never })[0], /show scores nothing/);
  assert.equal(checkShortlist([whatif], days, [], known).ranked[0].total, 7); // 2 + 2 + 1 + 1, and 1 for two sites
});
test("a what if says it is one, and keeps what is known apart from the guess", () => {
  assert.match(problems({ ...whatif, hook: "The Moon disappears tonight." })[0], /"if"/);
  assert.match(problems({ ...whatif, known: [] })[0], /what is known/);
  assert.match(problems({ ...whatif, known: [" "] })[0], /what is known/);
  assert.match(problems({ ...whatif, guess: " " })[0], /guess/);
});
test("a page anyone can write is not enough to stand on", () => {
  const url = (...u: string[]) => u.map((x) => ({ claim: "x", url: x }));
  assert.match(problems({ ...whatif, sources: url("https://en.wikipedia.org/wiki/Moon", "https://www.reddit.com/r/space") })[0], /a source of its own/);
  assert.deepEqual(problems({ ...whatif, sources: url("https://en.wikipedia.org/wiki/Moon", "https://science.nasa.gov/moon") }), []);
  // News needs two that did the reporting: a list of headlines is not one.
  assert.match(problems({ ...news, sources: url("https://news.google.com/x", "https://apnews.com/x") })[0], /two news or official sites/);
});
test("defence needs two of its own sources, since each side speaks well of itself; farming needs one", () => {
  const one = [{ claim: "x", url: "https://www.pib.gov.in/x" }, { claim: "x", url: "https://en.wikipedia.org/wiki/Radar" }];
  const defence: KnowledgeIdea = { ...base, kind: "defence", hook: "A submarine makes its own air." };
  assert.deepEqual(problems(defence), []);
  assert.match(problems({ ...defence, sources: one })[0], /two sites.*one side/);
  assert.deepEqual(problems({ ...base, kind: "farming", hook: "This spice is picked before sunrise.", sources: one }), []);
});
test("a day in space can move, so it needs its official page, read lately", () => {
  assert.match(problems({ ...space, official: undefined })[0], /official page/);
  assert.match(problems({ ...space, official: { url: "https://www.nasa.gov/x", checked: "2026-12-01" } })[0], /28 days ago/);
  assert.deepEqual(problems({ ...space, now: { why: "any time" }, official: undefined }), []);
});
test("news is recent, read lately, and has a day it must go out by", () => {
  assert.match(problems({ ...news, now: { why: "x" } })[0], /the day to post it by/);
  assert.match(problems({ ...news, now: { why: "x", date: "2027-01-20" } })[0], /2027-01-20 is outside 2026-12-29 to 2027-01-12/);
  assert.deepEqual(problems({ ...news, now: { why: "x", date: TODAY } }), [], "it may go out the day it is found");
  assert.match(problems({ ...news, happened: "2026-12-01" })[0], /happened 28 days ago/);
  assert.match(problems({ ...news, happened: "2027-01-01" })[0], /happened/);
  assert.match(problems({ ...news, happened: undefined })[0], /happened/);
  assert.match(problems({ ...news, read: "2026-12-25" })[0], /read 4 days ago/);
  assert.match(problems({ ...news, read: "yesterday" })[0], /read/);
});
test("a kind that is not one is said, with what to write", () => {
  const wrong = (kind: string) => problems({ ...whatif, kind } as never).join();
  assert.match(wrong("what if"), /"what if" is not a kind of idea: write whatif/);
  assert.match(wrong("poem"), /"poem" is not a kind of idea: story, seasonal/);
});
test("a visa rule in the news still says whose passport it is for", () => {
  assert.ok(problems({ ...news, title: "Visa rule ends" }).some((p) => /whose passport/.test(p)));
});

test("kinds are named in plain words", () => {
  assert.deepEqual(kindsIn("what if, Space and technology, how it works, general knowledge, news"), ["whatif", "space", "how", "fact", "news"]);
  assert.deepEqual(kindsIn("history, trips, trips"), ["story", "trip"]);
  assert.deepEqual(kindsIn("agriculture, defense"), ["farming", "defence"]);
  assert.deepEqual(kindsIn("all"), [...KINDS]);
  assert.deepEqual(KIND_GROUPS.flatMap((g) => g.kinds).sort(), [...KINDS].sort(), "each kind stands in one group");
  assert.throws(() => kindsIn("space, poems"), /"poems"/);
  assert.throws(() => kindsIn(" , "), /at least one/);
  for (const k of KINDS) assert.deepEqual(kindsIn(nameOfKind(k)), [k], "what is shown can be typed back");
});
test("a list needs one of each kind it was gathered for, and no other", () => {
  assert.deepEqual(missingKinds([whatif], ["whatif", "news"]), ["news"]);
  assert.equal(missingKinds([whatif], KINDS).length, KINDS.length - 1);
  assert.deepEqual(missingKinds([whatif]), ["story", "seasonal", "offbeat", "trip", "tip"], "a list that does not say");
});

test("a launch counts when its day is known, and the others are counted", () => {
  const at = (name: string, net: string, precision: string, abbrev = "Go") => ({ name, net, net_precision: { name: precision }, status: { abbrev } });
  const { launches, noDay, outside } = launchesIn([at("A | One", "2027-01-19T19:35:00Z", "Minute"), at("B | Two", "2027-01-29T00:00:00Z", "Day", "TBD"), at("C | Three", "2027-01-31T00:00:00Z", "Month"), at("D | Four", "2027-03-01T00:00:00Z", "Day"), { name: "E", net: "2027-01-20T00:00:00Z", net_precision: null, status: null }], days);
  assert.deepEqual(launches, [{ day: "2027-01-19", name: "A | One", sure: true }, { day: "2027-01-29", name: "B | Two", sure: false }]);
  assert.equal(noDay, 2);
  assert.equal(outside, 1);
});
test("an asteroid's distance is told in distances to the Moon", () => {
  assert.deepEqual(flybysIn({ count: 1, fields: ["des", "cd", "dist"], data: [["2015 DG200", "2027-Jan-22 12:01", "0.00952786"]] }), [{ name: "2015 DG200", day: "2027-01-22", moons: 3.7 }]);
  assert.deepEqual(flybysIn({ count: 0 }), []); // no `data` at all when there are none
  assert.throws(() => flybysIn({ count: 1, fields: ["des", "cd"], data: [["x", "2027-Jan-22 12:01"]] }), /dist/);
});
test("the day's page gives its news and facts as plain words, and says when it has none", () => {
  const page = { news: [{ story: "<!--Dec 28--><b><a href='x'>A caretaker</a></b> is appointed.", links: [{ titles: { normalized: "UN" }, content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/UN" } } }] }], dyk: [{ text: "... that ice&nbsp;floats?", html: "" }] };
  assert.deepEqual(todaysPage(page), { news: [{ text: "A caretaker is appointed.", pages: ["https://en.wikipedia.org/wiki/UN"] }], facts: ["that ice floats?"] });
  assert.deepEqual(todaysPage({}), { news: [], facts: [] });
});
test("a feed is read whether or not its titles are wrapped", () => {
  const xml = "<item><title><![CDATA[Webb&#8217;s view]]></title><link>https://a.example/1</link><pubDate>Tue, 29 Dec 2026 15:23:02 +0000</pubDate></item><item><title>Plain &amp; simple</title><link>https://a.example/2</link></item>";
  assert.deepEqual(feedItems(xml), [{ title: "Webb’s view", day: "2026-12-29", url: "https://a.example/1" }, { title: "Plain & simple", day: "", url: "https://a.example/2" }]);
});
test("what people typed is shown by its ending, and whole where it goes on inside a word", () => {
  assert.equal(endingOf("what if the", "what if the sun exploded"), "sun exploded");
  assert.equal(endingOf("what if the", "what if there was no moon"), "what if there was no moon");
  assert.equal(endingOf("how do", "how does it work"), "how does it work");
});
test("dates in science are told from the rest by their words", () => {
  for (const t of ["Explorer 1, the first American satellite, is launched.", "Apollo 14 lands on the Moon.", "The telephone is patented.", "Pluto is discovered."]) assert.ok(aboutScience(t), t);
  for (const t of ["A coup topples the president.", "The king marries.", "Henry VIII issues letters patent on his title.", "The concert is broadcast live via satellite.", "The orbital road opens.", "A rocket attack kills nine people."]) assert.ok(!aboutScience(t), t);
});
test("dates in farming and in defence are told by their words too", () => {
  for (const t of ["The first tractor is sold.", "A famine begins in Bengal.", "Farmers block the roads.", "The wheat harvest fails."]) assert.ok(aboutFarming(t), t);
  for (const t of ["The Boston Tea Party takes place.", "The office is stormed.", "Pharmacy opens."]) assert.ok(!aboutFarming(t), t);
  for (const t of ["USS Nautilus, the first nuclear-powered submarine, is launched.", "The Battle of Panipat is fought.", "The first tanks are used.", "Radar is shown to the ministry."]) assert.ok(aboutDefence(t), t);
  for (const t of ["The Salvation Army is founded.", "A water tank bursts.", "The court of appeal sits."]) assert.ok(!aboutDefence(t), t);
});
test("people, shows and matches are not subjects to explain", () => {
  for (const d of ["American actor (born 1970)", "Indian cricketer", "2026 film by Someone", "American television series", "Football tournament", "American football season", "1984 single by Someone", "American rock band", "Indian TV show season", "Fashion model", "Topics referred to by the same term", "List of people"]) assert.ok(notASubject(d), d);
  for (const t of ["List of awards received by Someone", "Lists of comets", "Personal life of Someone", "2027 in film"]) assert.ok(notASubject(undefined, t), t);
  assert.ok(!notASubject("Disease", "Listeria"));
  for (const d of ["Natural satellite of the Earth", "Core sample from an ice sheet", "Disease", "Theory in physics", "Single-celled organism", "Rainy season in South Asia", "Model of the atom", "Infinite mathematical series", "Radio frequency band", "Reusable menstrual cup", undefined]) assert.ok(!notASubject(d), String(d));
});

// ---- the commands ----
const folder = (files: Record<string, string> = {}, env: Record<string, string> = {}) => {
  const root = mkdtempSync(join(tmpdir(), "kinds-"));
  for (const [f, body] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), body); }
  return { root, run: (...args: string[]) => { const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/ideas.ts"), ...args], { cwd: root, encoding: "utf8", env: { ...process.env, ...env } }); return { exit: r.status, said: r.stdout + r.stderr }; } };
};
test("the choice of kinds is kept beside the countries, and a wrong one changes nothing", () => {
  const f = folder({ "ideas/choice.json": JSON.stringify({ for: ["IN"], about: ["OM"] }) }), kept = () => { const m = new Memory(f.root); try { return m.choices().ideas; } finally { m.close(); } };
  const r = f.run("kinds", "what if, space");
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /what if, space and technology/);
  assert.deepEqual(kept(), { for: ["IN"], about: ["OM"], kinds: ["whatif", "space"] });
  assert.equal(f.run("kinds", "poems").exit, 1);
  assert.equal(f.run("about", "Japan").exit, 0);
  assert.deepEqual(kept(), { for: ["IN"], about: ["JP"], kinds: ["whatif", "space"] });
  assert.equal(f.run("kinds", "all").exit, 0);
  assert.equal(kept().kinds?.length, KINDS.length);
});
test("the check asks for the kinds the list was gathered for; one from before the new kinds needs only the old", () => {
  const list = (kinds?: string[]) => folder({ "ideas/2026-12-25/shortlist.json": "[]", "ideas/2026-12-25/found.json": JSON.stringify(kinds ? { kinds } : {}) }).run("check");
  const now = list(["whatif", "news"]), before = list();
  assert.equal(now.exit, 1);
  assert.deepEqual([...now.said.matchAll(/FAIL {2}no (.*) idea/g)].map((m) => m[1]), ["what if", "news explained"]);
  assert.equal([...before.said.matchAll(/FAIL {2}no (.*) idea/g)].length, 5);
  assert.doesNotMatch(before.said, /what if/);
});
// The check reads two lists of travel advice: here they are answered already, for every day it can be.
const asked = () => Object.fromEntries([-1, 0, 1].flatMap((d) => [["https://www.gov.uk/api/content/foreign-travel-advice", '{"links":{"children":[]}}'], ["https://www.auswaertiges-amt.de/opendata/travelwarning", '{"response":{}}']].map(([url, body]) =>
  [`.cache/ideas/${new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10)}/${createHash("sha1").update(url).digest("hex")}`, body])));
test("a kind that is misspelt is named with the others, and the rest is still checked", () => {
  const { exit, said } = folder({ ...asked(), "ideas/2026-12-25/shortlist.json": JSON.stringify([{ ...whatif, kind: "defense" }, whatif]) }).run("check");
  assert.equal(exit, 1);
  assert.match(said, /FAIL {2}No Moon: "defense" is not a kind of idea: write defence/);
  assert.match(said, /\d\/10 {2}defense, reel {2}No Moon/);
  assert.match(said, /ideas: 2 checked/);
});
test("today is this Mac's own day: news read today counts, and news read tomorrow does not", () => {
  // At any hour, the day in one of these two places is not the day in London.
  for (const zone of ["Pacific/Kiritimati", "Etc/GMT+12"]) {
    const dayIn = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: zone }), here = dayIn(Date.now()), next = dayIn(Date.now() + 86_400_000);
    const f = folder({ ...asked(), "ideas/2026-12-25/shortlist.json": JSON.stringify([{ ...news, title: "Now", happened: here, read: here }, { ...news, title: "Next", happened: here, read: next }]) }, { TZ: zone });
    const r = f.run("check");
    assert.deepEqual([...r.said.matchAll(/FAIL {2}(.*?): its sources were read: "(.*?)" is not a day up to today/g)].map((m) => [m[1], m[2]]), [["Next", next]], `${zone}: ${r.said}`);
  }
});
