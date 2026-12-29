// Checks the topic finder's rules against hand-worked cases. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { anniversary, checkShortlist, eventsWithPlace, type Idea, lookupJump, postingDays, rankJumps, type StoryIdea, trendTitles } from "./idea-rules";

test("posting days run from two to six weeks ahead, across the new year", () => {
  const days = postingDays("2026-12-25");
  assert.equal(days.length, 29);
  assert.equal(days[0], "2027-01-08");
  assert.equal(days[28], "2027-02-05");
});

test("an anniversary counts whole years, and knows the round ones", () => {
  assert.deepEqual(anniversary(1777, "2027-01-15"), { years: 250, round: true });
  assert.deepEqual(anniversary(1964, "2027-01-12"), { years: 63, round: false });
  assert.deepEqual(anniversary(2002, "2027-01-12"), { years: 25, round: true });
});

test("there was no year 0, so BC dates are one year closer", () => {
  assert.equal(anniversary(-49, "2027-01-10").years, 2075); // 49 BC to AD 1 is 49 years, then 2,026
});

test("only events with a page on the map are kept, and the rest are counted", () => {
  const page = (title: string, coordinates?: { lat: number; lon: number }) => ({
    titles: { normalized: title }, coordinates, content_urls: { desktop: { page: `https://en.wikipedia.org/wiki/${title}` } },
  });
  const { kept, noPlace } = eventsWithPlace("2027-01-15", [
    { year: 1777, text: "Vermont declares independence.", pages: [page("Someone"), page("Vermont", { lat: 44, lon: -72.7 })] },
    { year: 1900, text: "A play opens.", pages: [page("A play")] },
  ]);
  assert.equal(noPlace, 1);
  assert.deepEqual(kept, [{
    date: "2027-01-15", year: 1777, years: 250, round: true, text: "Vermont declares independence.",
    places: [{ name: "Vermont", lat: 44, lon: -72.7, url: "https://en.wikipedia.org/wiki/Vermont" }],
  }]);
});

test("a jump compares the best recent day with a normal day", () => {
  const usual = Array(50).fill(100);
  assert.deepEqual(lookupJump([...usual, 100, 100, 100, 900, 200, 100, 100]), { peak: 900, usual: 100, times: 9 });
});

test("too little history, or none, is reported as unknown and never as a jump", () => {
  assert.equal(lookupJump([5000, 5000, 5000]), null);
  assert.equal(lookupJump(Array(60).fill(null)), null);
  assert.equal(lookupJump([...Array(50).fill(0), 9, 9, 9, 9, 9, 9, 9]), null); // nothing to compare with
});

test("days with no count are left out of a normal day, not read as zero", () => {
  const views = [...Array(25).fill(100), ...Array(25).fill(null), 300, 100, 100, 100, 100, 100, 100];
  assert.deepEqual(lookupJump(views), { peak: 300, usual: 100, times: 3 });
});

test("a place almost nobody looked up before does not top the list for it, and is not lost", () => {
  const row = (place: string, peak: number, usual: number) => ({ place, peak, usual, times: Math.round((peak / usual) * 10) / 10 });
  const island = row("Khvostof Island", 10185, 1), tower = row("Danube Flats", 14638, 5), town = row("Carmel", 152361, 574), battle = row("Kadesh", 19179, 384), jail = row("Polar bear jail", 8425, 130);
  const { known, few } = rankJumps([island, battle, tower, town, jail]);
  assert.deepEqual(known.map((j) => j.place), ["Carmel", "Polar bear jail", "Kadesh"]); // by how many times the usual
  assert.deepEqual(few.map((j) => j.place), ["Danube Flats", "Khvostof Island"]); // by how many looked, as times says little
});
test("a hundred lookups a day is enough to compare with, and anything fewer is not", () => {
  const at = (usual: number) => ({ place: "x", peak: 9000, usual, times: 90 });
  assert.equal(rankJumps([at(100)]).known.length, 1);
  assert.equal(rankJumps([at(99.5)]).few.length, 1);
});

test("trending searches are read from the feed with their size", () => {
  const xml = "<channel><title>Daily</title><item><title>greenland &amp; denmark</title><ht:approx_traffic>2000+</ht:approx_traffic><ht:news_item><ht:news_item_title>News</ht:news_item_title></ht:news_item></item><item><title>tonga</title><ht:approx_traffic>500+</ht:approx_traffic></item></channel>";
  assert.deepEqual(trendTitles(xml), [{ search: "greenland & denmark", size: "2000+", news: "News" }, { search: "tonga", size: "500+", news: "" }]);
});

const good: StoryIdea = {
  title: "Vermont", place: "Vermont, USA", hook: "Vermont was once its own country.", turn: "It gave up independence to join.",
  questions: ["Why did it leave New York?", "Who ran it?", "Did anyone recognise it?", "Why did it join?"],
  now: { why: "250 years", date: "2027-01-15" },
  scores: { surprise: 2, map: 1, now: 2, fresh: 2 },
  sources: [{ claim: "declared 1777", url: "https://en.wikipedia.org/wiki/Vermont_Republic" }, { claim: "joined 1791", url: "https://www.britannica.com/place/Vermont" }],
};
const days = postingDays("2026-12-25");
const problems = (change: Partial<StoryIdea>, earlier: Idea[] = []) => checkShortlist([{ ...good, ...change }], days, earlier).problems;

test("a sound idea passes; two different sites score 1 and three score 2", () => {
  const { problems, ranked } = checkShortlist([good], days, []);
  assert.deepEqual(problems, []);
  assert.equal(ranked[0].total, 8);
  const three = { ...good, sources: [...good.sources, { claim: "x", url: "https://vermonthistory.org/a" }] };
  assert.equal(checkShortlist([three], days, []).ranked[0].total, 9);
});

test("two pages of one site are one source, also across its languages", () => {
  const url = (u: string) => ({ claim: "x", url: u });
  assert.match(problems({ sources: [url("https://en.wikipedia.org/a"), url("https://de.wikipedia.org/b")] })[0], /sources/);
  assert.match(problems({ sources: [url("https://www.britannica.com/a"), url("https://britannica.com/b")] })[0], /sources/);
  assert.deepEqual(problems({ sources: [url("https://www.bbc.co.uk/a"), url("https://history.ac.uk/b")] }), []);
});

test("a zero on any test keeps an idea off the list, and so does a score that isn't 0, 1 or 2", () => {
  for (const k of ["surprise", "map", "now", "fresh"] as const) {
    assert.match(problems({ scores: { ...good.scores, [k]: 0 } })[0], new RegExp(k));
    assert.match(problems({ scores: { ...good.scores, [k]: 5 } })[0], new RegExp(k));
  }
});

test("an idea says what viewers will ask, so the story can answer it", () => {
  assert.match(problems({ questions: good.questions.slice(1) })[0], /3 viewer questions, needs 4/);
  assert.match(problems({ questions: undefined })[0], /0 viewer questions/); // shortlists are plain files
});

test("a date outside the posting days is refused; no date means good at any time, scoring 1 at most", () => {
  assert.match(problems({ now: { why: "old", date: "2027-03-01" } })[0], /2027-03-01/);
  assert.match(problems({ now: { why: "any time" } })[0], /any time/);
  assert.deepEqual(problems({ now: { why: "any time" }, scores: { ...good.scores, now: 1 } }), []);
});

test("a hook too long to say in about four seconds is refused", () => {
  assert.match(problems({ hook: "one two three four five six seven eight nine ten eleven twelve thirteen" })[0], /13 words/);
});

test("an idea already picked or turned down is refused; one saved for later may return", () => {
  assert.match(problems({}, [{ ...good, decision: "no" }])[0], /already/);
  assert.match(problems({}, [{ ...good, decision: "picked" }])[0], /already/);
  assert.deepEqual(problems({}, [{ ...good, decision: "later" }]), []);
});

test("the best ideas come first", () => {
  const weak: Idea = { ...good, title: "Weak", scores: { surprise: 1, map: 1, now: 1, fresh: 1 } };
  assert.deepEqual(checkShortlist([weak, good], days, []).ranked.map((i) => i.title), ["Vermont", "Weak"]);
});
