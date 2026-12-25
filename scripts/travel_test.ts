// Checks how travel ideas are found and what they need, against hand-worked cases. No network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkShortlist, type Idea, missingKinds, postingDays, type TravelIdea } from "./idea-rules";
import { adviceLevel, comingMonths, cutShort, germanAdvice, goodMonths, monthPicks, newsItems, routeSpot, samePlace, worst, yearlyEvents } from "./travel-rules";

test("places are suggested one to three months ahead, across the new year and from a 31st", () => {
  assert.deepEqual(comingMonths("2026-12-25"), [1, 2, 3]);
  assert.deepEqual(comingMonths("2027-01-31"), [2, 3, 4]);
  assert.deepEqual(comingMonths("2027-10-01"), [11, 12, 1]);
});

test("a month's featured place is read with its year, whichever way round the page writes it", () => {
  const page = `Intro
===2026===
| '''February'''</div>[[File:a.jpg|link=Ko Kret|{{Marker|type=city|name=[[Ko Kret]]|wikidata=Q4921050}}, [[Thailand]]]]
| '''January'''</div>[[File:b.jpg|{{Marker|type=city|wikidata=Q239143|name=[[Hong Kong/Kowloon|Kowloon]]}}, [[China]]]]
=== 2025 ===
| '''March'''</div>[[File:c.jpg|a place with no marker]]`;
  assert.deepEqual(monthPicks(page), {
    picks: [{ year: 2026, month: 2, name: "Ko Kret", id: "Q4921050" }, { year: 2026, month: 1, name: "Hong Kong/Kowloon", id: "Q239143" }],
    unread: ["March 2025"],
  });
});

const M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const year = (n: number[]) => ({ ...Object.fromEntries(M.map((m, i) => [m, n[i]])), ANN: 0 });
const flat = (n: number) => Array<number>(12).fill(n);

test("a good month averages 15 to 28 degrees with under 90 mm of rain", () => {
  const warm = [14.9, 15, 28, 28.1, ...Array<number>(8).fill(20)];
  assert.deepEqual(goodMonths(year(warm), year(flat(0))), [2, 3, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("rain is counted for the month's own days", () => {
  // 3 mm a day is 93 mm in a 31-day month, 90 in a 30-day one (not under 90) and 84.75 in February
  assert.deepEqual(goodMonths(year(flat(20)), year(flat(3))), [2]);
  assert.deepEqual(goodMonths(year(flat(20)), year(flat(2.95))), [2, 4, 6, 9, 11]); // 91.45 and 88.5
});

test("a missing month of weather is unknown, not dry", () => {
  assert.equal(goodMonths(year(flat(20)), year([...flat(1).slice(1), -999])), null);
  assert.equal(goodMonths(year(flat(20)), {}), null);
});

test("a route sits in the middle of its stops, and says how far apart they are", () => {
  const spot = routeSpot("{{see|name=A|lat=0|long=10}} {{sleep|name=B| lat = 0 | long = 12 }} {{do|name=C|lat=|long=}}")!;
  assert.equal(spot.stops, 2);
  assert.ok(Math.abs(spot.lat) < 1e-9 && Math.abs(spot.lon - 11) < 1e-9);
  assert.equal(spot.km, 222); // two degrees along the equator
  const pacific = routeSpot("{{x|lat=0|long=179}}{{x|lat=0|long=-179}}")!;
  assert.equal(Math.round(Math.abs(pacific.lon)), 180); // not the other side of the world
  assert.equal(pacific.km, 222);
  assert.equal(routeSpot("no stops with a position"), null);
  assert.equal(routeSpot("{{x|lat=10|long=106}}"), null); // one stop does not say where a route runs
  assert.equal(routeSpot("{{x|lat=10|long=106}}{{y|lat=10|long=106}}"), null); // nor does one stop given twice
});

test("a place linked to another place's entry is caught, so it isn't judged on the wrong climate", () => {
  const entry = (title?: string) => (title ? { enwikivoyage: { title } } : {});
  assert.equal(samePlace("Ko Kret", entry("Ko Kret")), true);
  assert.equal(samePlace("Banteay Chhmar", entry("Tezpur")), false); // Wikivoyage's own page has this mistake
  assert.equal(samePlace("Nowhere", entry()), false);
});

test("an answer that was cut short is noticed, with what is missing from it", () => {
  const entity = { type: "item" };
  assert.deepEqual(cutShort(["Q1", "Q2"], { entities: { Q1: entity, Q2: entity } }), []);
  assert.deepEqual(cutShort(["Q1", "Q2"], { entities: { Q1: entity } }), ["Q2"]);
  assert.deepEqual(cutShort(["Q1", "Q2"], { entities: { Q1: entity, Q2: { missing: "" } } }), ["Q2"]);
  assert.deepEqual(cutShort(["Q1"], {}), ["Q1"]);
});

const row = (id: string, month: string, more: Record<string, string> = {}) =>
  Object.fromEntries(Object.entries({ e: `http://www.wikidata.org/entity/${id}`, eLabel: id, month: `http://www.wikidata.org/entity/${month}`, links: "9", film: "false", countryLabel: "Japan", ...more }).map(([k, value]) => [k, { value }]));

test("a yearly event is listed once with all its months; film festivals and events with no country are counted apart", () => {
  const { events, film, noCountry } = yearlyEvents([
    row("Q1", "Q109"), row("Q1", "Q110"), row("Q1", "Q109"),
    row("Q2", "Q108", { film: "true" }),
    row("Q3", "Q108", { countryLabel: "" }),
    row("Q4", "Q108", { links: "30" }),
  ]);
  assert.deepEqual(events, [
    { id: "Q4", name: "Q4", months: [1], country: "Japan", known: 30 },
    { id: "Q1", name: "Q1", months: [2, 3], country: "Japan", known: 9 },
  ]);
  assert.deepEqual([film, noCountry], [1, 1]);
});

test("news is read with its publisher, day and link", () => {
  const xml = `<rss><channel><title>x</title><item><title>Visa &amp; fees change - The Paper</title><link>https://news.google.com/a?oc=5</link><pubDate>Wed, 23 Dec 2026 08:00:00 GMT</pubDate><source url="https://thepaper.example">The Paper</source></item></channel></rss>`;
  assert.deepEqual(newsItems(xml), [{ title: "Visa & fees change", from: "The Paper", day: "2026-12-23", url: "https://news.google.com/a?oc=5" }]);
});

test("travel advice is none, part or whole; words it doesn't know are never read as safe", () => {
  assert.equal(adviceLevel([]), "none");
  assert.equal(adviceLevel(["avoid_all_travel_to_parts", "avoid_all_but_essential_travel_to_parts"]), "part");
  assert.equal(adviceLevel(["avoid_all_travel_to_parts", "avoid_all_but_essential_travel_to_whole_country"]), "whole");
  assert.equal(adviceLevel(["something_new"]), "unknown");
  assert.equal(adviceLevel(undefined), "unknown");
});

test("German advice is read in its words too: its flags say nothing about Musandam, its text does", () => {
  const page = (content: string, flags = {}) => ({ warning: false, partialWarning: false, situationWarning: false, situationPartWarning: false, content, ...flags });
  const oman = page("<h2>Aktuelles</h2><p>Von Reisen in die Exklave Musandam an der Straße von&nbsp;Hormuz wird abgeraten.</p><p>Die Lage ist ruhig.</p>");
  assert.deepEqual(germanAdvice(oman), { level: "part", says: ["Von Reisen in die Exklave Musandam an der Straße von Hormuz wird abgeraten."] });
  assert.deepEqual(germanAdvice(page("<p>Von Nachtfahrten wird abgeraten.</p><p>Reisen sind möglich.</p>")), { level: "none", says: [] });
  assert.equal(germanAdvice(page("<p>Ruhig.</p>", { partialWarning: true })).level, "part");
  assert.equal(germanAdvice(page("<p>Vor Reisen nach Jemen wird gewarnt.</p>", { warning: true })).level, "whole");
  assert.equal(germanAdvice(undefined).level, "unknown");
  assert.equal(germanAdvice(page("")).level, "unknown"); // a page with no words has not been read
});

test("two governments are asked, and the stricter one counts", () => {
  assert.equal(worst(["none", "none"]), "none");
  assert.equal(worst(["none", "part"]), "part");
  assert.equal(worst(["whole", "unknown"]), "whole");
  assert.equal(worst(["none", "unknown"]), "unknown");
  assert.equal(worst(["part", "unknown"]), "unknown");
  assert.equal(worst([]), "unknown");
});

// ---- what a travel idea needs ----
const today = "2026-12-25";
const place: TravelIdea = {
  kind: "seasonal", format: "carousel", title: "Khasab", place: "Khasab, Oman", hook: "Oman has fjords, and winter is their season.",
  gives: "A three-day plan by boat", questions: ["When?", "How do I get there?", "What does it cost?", "Do I need a visa?"],
  now: { why: "February is dry and 21 degrees" }, months: [2], countries: ["oman"],
  scores: { surprise: 2, useful: 2, now: 2, fresh: 2 },
  sources: [{ claim: "climate", url: "https://power.larc.nasa.gov/a" }, { claim: "boats", url: "https://en.wikivoyage.org/wiki/Khasab" }],
};
const tip: TravelIdea = {
  ...place, kind: "tip", title: "Visa", hook: "Sri Lanka is free for you.", months: undefined, countries: undefined,
  now: { why: "asked now", date: "2027-01-10" }, passport: "Indian", official: { url: "https://eta.gov.lk/", checked: "2026-12-20" },
};
const advice = { oman: "none", india: "part", yemen: "whole", mars: "unknown"} as const;
const problems = (idea: Idea, earlier: Idea[] = []) => checkShortlist([idea], postingDays(today), earlier, { today, advice }).problems;

test("sound travel ideas pass, and score out of the same ten as a story", () => {
  assert.deepEqual(problems(place), []);
  assert.deepEqual(problems(tip), []);
  assert.equal(checkShortlist([place], postingDays(today), [], { today, advice }).ranked[0].total, 9);
});

test("a score left out is a problem, not a zero nobody sees", () => {
  const { useful: _, ...rest } = place.scores;
  assert.match(problems({ ...place, scores: rest as TravelIdea["scores"] })[0], /useful/);
});

test("seasonal ideas and trips say when to go, within the next three months; offbeat places may be good any time", () => {
  assert.match(problems({ ...place, months: undefined })[0], /when to go/);
  assert.match(problems({ ...place, kind: "trip", months: [6, 7] })[0], /none of its months/);
  assert.deepEqual(problems({ ...place, kind: "offbeat", months: undefined, scores: { ...place.scores, now: 1 } }), []);
  assert.match(problems({ ...place, kind: "offbeat", months: undefined })[0], /any time/);
});

test("a place in a country to avoid is refused, and advice that was not read is never taken as safe", () => {
  assert.match(problems({ ...place, countries: ["yemen"] })[0], /advised against travel to yemen/);
  assert.match(problems({ ...place, countries: ["mars"] })[0], /mars.*could not be read/);
  assert.match(problems({ ...place, countries: ["narnia"] })[0], /narnia.*could not be read/);
  assert.match(problems({ ...place, countries: [] })[0], /which country/);
  assert.match(problems({ ...place, countries: ["oman", "yemen"] })[0], /yemen/); // every country on a trip
});

test("where part of a country has a warning, the idea says why its place is fine", () => {
  assert.match(problems({ ...place, countries: ["india"] })[0], /safe/);
  assert.deepEqual(problems({ ...place, countries: ["india"], safe: "The warning is for the border with Pakistan, 1,500 km away" }), []);
});

test("a tip rests on an official page read in the last two weeks", () => {
  assert.match(problems({ ...tip, official: undefined })[0], /official page/);
  assert.match(problems({ ...tip, official: { url: "https://news.google.com/x", checked: "2026-12-20" } })[0], /not an official page/);
  assert.match(problems({ ...tip, official: { url: "https://en.wikipedia.org/x", checked: "2026-12-20" } })[0], /not an official page/);
  assert.match(problems({ ...tip, official: { ...tip.official!, checked: "2026-12-10" } })[0], /15 days ago/);
  assert.deepEqual(problems({ ...tip, official: { ...tip.official!, checked: "2026-12-11" } }), []);
  assert.match(problems({ ...tip, official: { ...tip.official!, checked: "2026-12-26" } })[0], /not a day/);
});

test("a visa rule says whose passport it is for, and needs an official page in any kind of idea", () => {
  assert.match(problems({ ...tip, hook: "This visa is free.", passport: undefined })[0], /passport/);
  assert.match(problems({ ...place, hook: "No visa needed for Khasab." }).join(), /official page.*passport|passport.*official page/);
  assert.deepEqual(problems(place), []); // a viewer asking about visas claims nothing
});

test("a travel idea says what it gives and whether it is a carousel or a reel", () => {
  assert.match(problems({ ...place, gives: " " })[0], /gives/);
  assert.match(problems({ ...place, format: "poster" as "reel" })[0], /poster/);
});

test("a kind nobody knows is refused", () => {
  assert.match(problems({ ...place, kind: "advert" as "trip" })[0], /advert/);
});

test("a week's list says which kinds it has none of; an idea with no kind is a story", () => {
  const { kind: _, ...story } = place;
  assert.deepEqual(missingKinds([place, tip]), ["story", "offbeat", "trip"]);
  assert.deepEqual(missingKinds([story as unknown as Idea, place, tip]), ["offbeat", "trip"]);
});
