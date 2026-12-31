// Checks the carousel rules against small hand-made cases. No browser, no drawing.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Carousel, Slide, Stop } from "../src/carousel/schema";
import { goesStale, checkedLine, type Drawn, type DrawnText } from "../src/carousel/words";
import { checkCarousel, slideProblems } from "./carousel-rules";
import { jpegProblems } from "./jpeg";

const TODAY = "2026-12-25";
const stop = (name: string, lon: number, from: string, to: string, more: Partial<Stop> = {}): Stop => ({ name, at: [lon, 6], from, to, ...more });
const make = (change: (c: Carousel) => void = () => undefined): Carousel => {
  const c: Carousel = {
    slug: "x", title: "X", type: "itinerary",
    slides: [
      { kind: "cover", alt: "a coast", words: { title: "A slow coast" } },
      { kind: "route", alt: "a map", words: { title: "The way" }, pins: [{ name: "Galle", at: [80, 6], known: "a sea fort" }] },
      // 0.1 degree here is 11 km
      { kind: "day", alt: "a day", words: { title: "Day 1" }, stops: [stop("Galle", 80, "09:00", "11:00"), stop("Koggala", 80.1, "11:30", "13:00", { way: { by: "road", minutes: 30 } })] },
      { kind: "visa", alt: "a visa", words: { title: "Before you fly", rule: "The visa is free for 30 days" }, passport: "For Indian passports" },
      { kind: "summary", alt: "all of it", words: { title: "Save this" } },
    ],
    caption: "A slow coast. #galle",
    facts: [{ backs: ["visa is free for 30 days"], url: "https://a.example", checked: "2026-12-20" }],
  };
  change(c);
  return c;
};
const problems = (change?: (c: Carousel) => void) => checkCarousel(make(change), TODAY).problems;
const only = (list: string[], says: RegExp) => {
  assert.equal(list.length, 1, `one problem, not ${JSON.stringify(list)}`);
  assert.match(list[0], says);
};
const day = (c: Carousel) => c.slides[2];

test("a carousel with every fact backed and every day possible has no problems", () => assert.deepEqual(problems(), []));

// ---- facts ----
test("a number needs a source, wherever it is said", () => {
  only(problems((c) => (c.slides[0].words.sub = "Over 14 km")), /slide 1.*"Over 14 km".*no source/);
  only(problems((c) => (c.slides[1].pins![0].known = "built in 1663")), /slide 2.*1663.*no source/);
  only(problems((c) => (day(c).stops![1].way!.says = "30 min by bus")), /slide 3.*30 min.*no source/);
  only(problems((c) => (c.slides[4].alt = "ten boats")), /slide 5.*ten boats.*no source/);
  only(problems((c) => (c.caption = "Only 3 days")), /caption.*Only 3 days.*no source/);
});
test("each number in a sentence needs its own source, not only the first", () => {
  const add = (backs: string[]) => (c: Carousel) => {
    c.slides[0].words.sub = "Open 9 to 5";
    c.facts.push({ backs, url: "https://b.example", checked: TODAY });
  };
  only(problems(add(["Open 9"])), /no source/);
  assert.deepEqual(problems(add(["Open 9 to 5"])), []);
});
test("a source for 250 does not back 1,250 or 2505 or 250.5", () => {
  for (const said of ["about 1,250 steps", "about 2505 steps", "about 250.5 steps"]) {
    const found = problems((c) => {
      c.slides[0].words.sub = said;
      c.slides[1].words.sub = "250 steps";
      c.facts.push({ backs: ["250 steps"], url: "https://b.example", checked: TODAY });
    });
    only(found, new RegExp(`${said}.*no source`));
  }
});
test("a visa rule needs a source even without a number", () => {
  only(problems((c) => (c.slides[3].words.more = "Get your visa before the flight")), /slide 4.*before the flight.*no source/);
});
test("a source has to back a statement: one word or number alone would vouch for every text it is in", () => {
  for (const [said, alone] of [["Visa on arrival for all", "Visa"], ["7 working days", "7"], ["It opens 09:00", "09:00"]]) {
    only(problems((c) => { c.slides[1].words.sub = said; c.facts.push({ backs: [said, alone], url: "https://b.example", checked: TODAY }); }), new RegExp(`"${alone}".*alone`));
  }
  const add = (said: string) => (c: Carousel) => { c.slides[1].words.sub = said; c.facts.push({ backs: [said], url: "https://b.example", checked: TODAY }); };
  for (const said of ["7 days", "Rs 240", "eta.gov.lk"]) assert.deepEqual(problems(add(said)), [], said);
});
test("each sentence with a visa rule needs a source, not only one of them", () => {
  const caption = "The visa is free for 30 days. Airlines never ask for your visa. Go slowly.\n\n#visa #galle";
  const { problems: p, unsourced } = checkCarousel(make((c) => (c.caption = caption)), TODAY);
  only(p, /the caption: "Airlines never ask for your visa\." has no source for its visa rule/);
  assert.ok(unsourced.includes("Go slowly."), "the other sentences are listed one by one");
});
test("a source may back words that run over two sentences", () => {
  assert.deepEqual(problems((c) => { c.caption = "Get the visa. Then get the eVisa printed."; c.facts.push({ backs: ["Get the visa. Then get the eVisa"], url: "https://b.example", checked: TODAY }); }), []);
});
test("a picture of a visa is not a rule about visas, but it is listed, and its numbers count", () => {
  const { problems: p, unsourced } = checkCarousel(make((c) => (c.slides[3].alt = "a stamped visa")), TODAY);
  assert.deepEqual(p, []);
  assert.ok(unsourced.includes("a stamped visa"));
  only(problems((c) => (c.slides[3].alt = "a 90 day visa")), /90 day.*no source/);
});
test("day titles are not claims, and our own counts are allowed but listed", () => {
  const { problems: p, own } = checkCarousel(make((c) => { c.slides[0].words.sub = "3 slow days"; c.own = ["3 slow days"]; }), TODAY);
  assert.deepEqual(p, []);
  assert.deepEqual(own, ["3 slow days"]);
});
test("a price or visa rule cannot be passed off as our own, or as lasting", () => {
  only(problems((c) => { c.slides[1].words.sub = "Rs 240 by train"; c.own = ["Rs 240 by train"]; }), /own.*Rs 240/);
  only(problems((c) => (c.facts[0].lasting = true)), /lasting/);
  // however the money is written
  for (const price of ["LKR 240", "$5", "₹900", "240 rupees", "a 240 fare", "€5"]) assert.notDeepEqual(problems((c) => { c.slides[1].words.sub = price; c.own = [price]; }), [], price);
});
test("a fact checked over 30 days ago is stale, one checked 30 days ago is not", () => {
  assert.deepEqual(problems((c) => (c.facts[0].checked = "2026-11-25")), []);
  only(problems((c) => (c.facts[0].checked = "2026-11-24")), /31 days ago/);
});
test("an amount is a price in any currency it knows, with a space before the number or without", () => {
  for (const said of ["RM 105", "RM105", "Rs500", "500 INR", "50 ringgit"]) assert.equal(goesStale(said), true, said);
  for (const said of ["a farm of 40 rooms", "warm, 30 degrees", "Room 12", "24 hours 5 minutes"]) assert.equal(goesStale(said), false, said);
});
test("a lasting fact does not go stale", () => {
  assert.deepEqual(problems((c) => { c.slides[1].words.sub = "built in 1663"; c.facts.push({ backs: ["built in 1663"], url: "https://b.example", checked: "2020-01-01", lasting: true }); }), []);
});
test("a day that is not real, or not yet here, does not count as checked", () => {
  for (const checked of ["", "yesterday", "2026-02-30", "2026-12-26"]) only(problems((c) => (c.facts[0].checked = checked)), /not a day/);
});
test("a source has to be a link, and back words that are really said", () => {
  only(problems((c) => (c.facts[0].url = "a friend")), /link/);
  only(problems((c) => c.facts[0].backs.push("open on Mondays")), /open on Mondays.*nowhere/);
  only(problems((c) => (c.own = ["4 beaches"])), /4 beaches.*nowhere/);
});
test("a visa slide says whose passport it is for", () => only(problems((c) => delete c.slides[3].passport), /slide 4.*passport/));
test("prices and visa rules carry the oldest day they were checked, other slides none", () => {
  const c = make((c) => { c.slides[3].words.cost = "It costs $0"; c.facts.push({ backs: ["costs $0"], url: "https://b.example", checked: "2026-12-02" }); });
  assert.equal(checkedLine(c, c.slides[3]), "Checked 2 Dec 2026");
  assert.equal(checkedLine(c, c.slides[0]), undefined);
});
test("what has no source and no number is listed, not hidden", () => {
  assert.ok(checkCarousel(make(), TODAY).unsourced.includes("a sea fort"));
});

// ---- days ----
test("a stop cannot start before the last one ends and the way is travelled", () => {
  only(problems((c) => (day(c).stops![1].from = "11:29")), /Koggala.*11:30/);
});
test("a journey faster than its transport is refused, in a straight line", () => {
  only(problems((c) => Object.assign(day(c).stops![1].way!, { by: "walk" })), /Koggala.*11 km.*walk/);
  only(problems((c) => (day(c).stops![1].way!.minutes = 5)), /Koggala.*11 km in 5 min/);
});
test("a place somewhere else needs a way there, from the day before too", () => {
  only(problems((c) => delete day(c).stops![1].way), /Koggala.*how/);
  const next = (more: Partial<Stop>) => (c: Carousel) => void c.slides.splice(3, 0, { kind: "day", alt: "a day", words: { title: "Day 2" }, stops: [stop("Matara", 80.5, "09:00", "10:00", more)] });
  only(problems(next({})), /Matara.*how/);
  assert.deepEqual(problems(next({ way: { by: "road", minutes: 60 } })), []);
});
test("a day is 14 hours at most, and its times are real", () => {
  only(problems((c) => (day(c).stops![1].to = "23:01")), /14 hours/);
  only(problems((c) => (day(c).stops![1].to = "24:30")), /24:30/);
  only(problems((c) => (day(c).stops![1].to = "11:30")), /Koggala.*ends/);
});
test("travel times we worked out ourselves are listed", () => assert.deepEqual(checkCarousel(make(), TODAY).estimates, ["Galle to Koggala: 30 min by road"]));

// ---- the post ----
test("a carousel starts with a cover, ends with a summary, and has 20 slides at most", () => {
  only(problems((c) => c.slides.shift()), /cover/);
  only(problems((c) => c.slides.pop()), /summary/);
  const tip: Slide = { kind: "tip", alt: "a tip", words: { t: "Go early" } };
  assert.deepEqual(problems((c) => c.slides.splice(4, 0, ...Array(15).fill(tip))), []);
  only(problems((c) => c.slides.splice(4, 0, ...Array(16).fill(tip))), /21 slides, 20 at most/);
});
test("an itinerary has a route and a day, tips have three tips", () => {
  only(problems((c) => c.slides.splice(1, 1)), /route/);
  only(problems((c) => c.slides.splice(2, 1)), /day/);
  only(problems((c) => (c.type = "tips")), /0 tips/);
});
test("a day has stops", () => only(problems((c) => (day(c).stops = [])), /slide 3.*no stops/));
test("every slide describes its picture, within what the app takes", () => {
  only(problems((c) => (c.slides[1].alt = " ")), /slide 2.*description/);
  only(problems((c) => (c.slides[1].alt = "a".repeat(1001))), /slide 2.*1001/);
});
test("the caption fits: 2,200 letters and 30 hashtags", () => {
  only(problems((c) => (c.caption = "")), /caption/);
  only(problems((c) => (c.caption = "a".repeat(2201))), /2201/);
  only(problems((c) => (c.caption = "#a ".repeat(31))), /31 hashtags/);
});

// ---- what was drawn ----
const c0 = make();
const at = (text: string, left: number, top: number, more: Partial<DrawnText> = {}): DrawnText => ({ text, size: 40, boxes: [{ left, top, right: left + 300, bottom: top + 50 }], ...more });
const route = (...more: DrawnText[]): Drawn => ({ texts: [at("The way", 100, 200), at("Galle", 100, 300), at("a sea fort", 100, 400), ...more] });
const drawn = (d: Drawn | undefined, n = 2) => slideProblems(c0, n, d);

test("a slide that shows what was checked, where it can be read, has no problems", () => assert.deepEqual(drawn(route()), []));
test("a slide that was never measured is a problem, not a pass", () => {
  only(drawn(undefined), /not measured/);
  assert.ok(drawn({ texts: [] }).length >= 3);
});
test("words that were checked but not drawn are missed, also when they can't be seen", () => {
  only(drawn({ texts: route().texts.slice(0, 2) }), /"a sea fort" is not on the slide/);
  const [a, b, k] = route().texts;
  only(drawn({ texts: [a, b, { ...k, hidden: true }] }), /"a sea fort" is not on the slide/);
});
test("a number drawn that was never checked is refused", () => only(drawn(route(at("only 5 km", 100, 600))), /"only 5 km".*carousel\.ts/));
test("times of the day's stops may be drawn or left out", () => {
  const texts = [at("Day 1", 100, 100), at("Galle", 100, 200), at("Koggala", 100, 300)];
  assert.deepEqual(drawn({ texts }, 3), []);
  assert.deepEqual(drawn({ texts: [...texts, at("09:00", 500, 200)] }, 3), []);
  only(drawn({ texts: [...texts, at("08:00", 500, 200)] }, 3), /08:00/);
});
test("a visa slide has to show the passport and the day it was checked", () => {
  const texts = [at("Before you fly", 100, 200), at("The visa is free for 30 days", 100, 300)];
  const found = drawn({ texts }, 4);
  assert.equal(found.length, 2);
  assert.match(found.join(), /For Indian passports.*Checked 20 Dec 2026/);
});
test("words too small, too near an edge, or under the counter are refused", () => {
  only(drawn(route(at("small", 100, 600, { size: 29.4 }))), /29 px/);
  only(drawn(route(at("edge", 59, 600))), /edge/);
  only(drawn(route(at("low", 100, 1245))), /edge/);
  only(drawn(route(at("under", 650, 65))), /counter/);
});
test("words on other words are refused, once", () => only(drawn(route(at("over", 200, 310))), /"over".*"Galle"|"Galle".*"over"/));
test("loose words may sit anywhere, but not bring new numbers", () => {
  assert.deepEqual(drawn(route(at("sea", 0, 0, { loose: true, size: 12 }))), []);
  only(drawn(route(at("7", 0, 0, { loose: true }))), /"7"/);
});

// ---- the files ----
const jpeg = (w: number, h: number, ...extra: number[][]) => {
  const part = (kind: number, body: number[]) => [0xff, kind, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  return Buffer.from([0xff, 0xd8, ...part(0xe0, [...Buffer.from("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...extra.flat(), ...part(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3]), ...part(0xda, [3]), 0xff, 0xd9]);
};
test("a slide's file has the right size and nothing written in it", () => {
  assert.deepEqual(jpegProblems(jpeg(1080, 1350)), []);
  only(jpegProblems(jpeg(1080, 1920)), /1080x1920/);
  only(jpegProblems(jpeg(1080, 1350, [0xff, 0xfe, 0, 4, 65, 66])), /comment/);
  only(jpegProblems(jpeg(1080, 1350, [0xff, 0xe1, 0, 8, ...Buffer.from("Exif\0\0")])), /Exif/);
  only(jpegProblems(Buffer.from("PNG")), /not a JPEG/);
  only(jpegProblems(Buffer.concat([jpeg(1080, 1350), Buffer.alloc(8_000_001)])), /8 MB/);
});
