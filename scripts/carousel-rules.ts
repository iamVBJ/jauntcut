// What a carousel needs before it is exported: a source for every number, days that can really be
// done, and slides that show what was checked where it can be read. Whether a source is right, or
// a day worth having, is for a person to judge; see carousel.ts, which prints what to read.
import { artsOf, type Carousel, HEIGHT, MOST_SLIDES, type Slide, type Stop, type Way, WIDTH } from "../src/carousel/schema";
import { checkedLine, day, type Drawn, goesStale, mayShow, mustShow, pinsOf, spans, VISA } from "../src/carousel/words";
import { kmBetween } from "../src/story/geo";
import { collide } from "../src/story/safe";
import { type Language, languageProblems } from "../src/language";
import { ageProblem, freshUntilOf, lastingProblem } from "./fresh-rules";
import { amountsIn } from "./number-rules";

const TIPS = 3;
const DAY_HOURS = 14;
const NEARBY = 0.5; // km: closer than this needs no way there
// The fastest each can go between two places, km/h along a straight line.
const FASTEST: Record<Way["by"], number> = { walk: 6, bike: 20, road: 80, boat: 60, train: 300, flight: 900 };

const EDGE = 60; // px. The profile grid cuts 34 px off each side of a 4:5 post
const COUNTER = { left: WIDTH - 170, top: 0, right: WIDTH, bottom: 120 }; // where the app writes "1/20"
const SMALLEST = 30; // px: 11 points on a phone

const covers = (whole: string, parts: string[], l?: Language) => {
  const said = parts.flatMap((p) => spans(whole, p));
  return amountsIn(whole, l).every(([a, b]) => said.some(([from, to]) => from <= a && b <= to));
};

const ALONE = /^([\p{L}\p{M}]+|[\p{Nd}.,:]+)$/u; // one word or number: says nothing by itself, and is in texts it was not meant for
// A text sentence by sentence, each with where it is. Hashtags state nothing.
const sentencesIn = (text: string) =>
  [...text.matchAll(/[^\s][\s\S]*?(?:[.!?।](?=\s)|(?=\n)|$)/g)].map((m) => ({ said: m[0], from: m.index, to: m.index + m[0].length })).filter((s) => s.said.replace(/#[\p{L}\p{M}\p{N}_]+/gu, "").trim());

const minutes = (s: string) => {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
};
const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;

const checkDays = (c: Carousel) => {
  const problems: string[] = [], estimates: string[] = [];
  let last: Stop | undefined; // carries on from one day to the next
  c.slides.forEach((s, i) => {
    if (s.kind !== "day") return;
    const say = (p: string) => problems.push(`slide ${i + 1}: ${p}`);
    if (!s.stops?.length) return say("a day with no stops");
    let end: number | undefined;
    for (const p of s.stops) {
      const from = minutes(p.from), to = minutes(p.to);
      if (from === undefined || to === undefined) say(`${p.name}: ${p.from} to ${p.to} is not a time of day, like 09:00`);
      else if (to <= from) say(`${p.name} ends at ${p.to}, not after it starts at ${p.from}`);
      const km = last ? kmBetween(last.at, p.at) : 0;
      if (p.way && last) {
        const needs = (km / FASTEST[p.way.by]) * 60;
        if (!(p.way.minutes >= needs) || p.way.minutes <= 0) say(`${last.name} to ${p.name} is ${Math.round(km)} km in ${p.way.minutes} min by ${p.way.by}: it takes ${Math.ceil(needs)} at the very least`);
        if (!p.way.says) estimates.push(`${last.name} to ${p.name}: ${p.way.minutes} min by ${p.way.by}`);
      } else if (last && km > NEARBY) say(`${p.name} is ${Math.round(km)} km from ${last.name}: say how to get there`);
      if (end !== undefined && from !== undefined && from < end + (p.way?.minutes ?? 0)) say(`${p.name} can't start at ${p.from}: the stop before and the way there take until ${clock(end + (p.way?.minutes ?? 0))}`);
      if (to !== undefined) end = to;
      last = p;
    }
    const first = minutes(s.stops[0].from);
    if (first !== undefined && end !== undefined && end - first > DAY_HOURS * 60) say(`the day runs from ${clock(first)} to ${clock(end)}, over ${DAY_HOURS} hours`);
  });
  return { problems, estimates };
};

// The last day its facts are fresh enough to post, if any of them can get old.
export const freshUntil = (c: Carousel): string | undefined => freshUntilOf(c.facts);

// `alts`: whether each picture has to have its description. With real photos those come last (alts.ts): "later" reads the
// ones there are and asks for none, and "apart" is for whoever judges the words alone.
export const checkCarousel = (c: Carousel, today: string, alts: "asked" | "later" | "apart" = "asked") => {
  const problems = languageProblems([...c.slides.flatMap((s) => Object.values(s.words)), c.caption], c.language), unsourced: string[] = [];
  const now = day(today);
  if (now === undefined) throw new Error(`${today} is not a day`);
  const own = c.own ?? [], backs = c.facts.flatMap((f) => f.backs);

  // the post
  const count = (kind: Slide["kind"]) => c.slides.filter((s) => s.kind === kind).length;
  if (c.slides[0]?.kind !== "cover") problems.push("the first slide is not the cover");
  if (c.slides.at(-1)?.kind !== "summary") problems.push("the last slide is not the summary");
  if (c.slides.some((s, i) => s.art !== undefined && artsOf(c.slides)[i] !== s.art)) problems.push("the slides do not each have a picture of their own: art gives a number twice, or one that can’t be");
  if (c.slides.length > MOST_SLIDES) problems.push(`${c.slides.length} slides, ${MOST_SLIDES} at most`);
  if (c.type === "itinerary" && !count("route")) problems.push("an itinerary needs a route slide");
  if (c.type === "itinerary" && !count("day")) problems.push("an itinerary needs a day slide");
  if (c.type === "tips" && count("tip") < TIPS) problems.push(`${count("tip")} tips, needs ${TIPS}`);
  c.slides.forEach((s, i) => {
    const alt = alts === "apart" ? undefined : s.alt;
    if (alts === "asked" && !alt?.trim()) problems.push(`slide ${i + 1}: no description of the picture`);
    if (alt && alt.length > 1000) problems.push(`slide ${i + 1}: the description is ${alt.length} letters, 1000 at most`);
    if (s.kind === "visa" && !s.passport?.trim()) problems.push(`slide ${i + 1}: does not say whose passport the visa rules are for`);
  });
  const tags = c.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length ?? 0;
  if (!c.caption.trim()) problems.push("no caption");
  if (c.caption.length > 2200) problems.push(`the caption is ${c.caption.length} letters, 2200 at most`);
  if (tags > 30) problems.push(`the caption has ${tags} hashtags, 30 at most`);

  const names = new Set(c.slides.flatMap(pinsOf).map((p) => p.name)); // a place's name states nothing
  // facts: a plan's own times are checked as a plan, below, so they are not claims here
  const said = [...c.slides.flatMap((s, i) => [
    ...mustShow(s).filter((t) => t !== s.passport).map((text) => ({ where: `slide ${i + 1}`, text, picture: false })),
    ...(alts !== "apart" && s.alt ? [{ where: `slide ${i + 1}`, text: s.alt, picture: true }] : []), // may name a visa without stating a rule; without a source it is listed
  ]), { where: "the caption", text: c.caption, picture: false }];
  for (const { where, text, picture } of said) {
    const claim = text.replace(/^(?:Day|दिन|दिवस) \p{Nd}+(?![\p{L}\p{M}\p{N}_])/iu, "");
    const backed = backs.flatMap((b) => spans(text, b));
    const bare = sentencesIn(text).filter((s) => !backed.some(([from, to]) => from < s.to && to > s.from)).map((s) => s.said);
    const rules = picture ? [] : bare.filter((s) => VISA.test(s.replace(/#[\p{L}\p{M}\p{N}_]+/gu, "")));
    for (const rule of rules) problems.push(`${where}: "${rule}" has no source for its visa rule`);
    if (!rules.length && !covers(claim, [...backs, ...own], c.language)) problems.push(`${where}: "${text}" has no source for every number in it`);
    else for (const s of bare) if (claim.trim() && !names.has(text) && !rules.includes(s) && !unsourced.includes(s)) unsourced.push(s);
  }
  const anywhere = (words: string) => [...said.map((s) => s.text), ...c.slides.flatMap((s) => [s.passport ?? [], s.alt ?? []].flat())].some((t) => spans(t, words).length);
  for (const f of c.facts) {
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/.test(f.url)) problems.push(`"${f.url}" is not a link to a source`);
    const old = ageProblem(f, now);
    if (old) problems.push(old);
    for (const b of f.backs) {
      if (ALONE.test(b.trim())) problems.push(`a source backs "${b}" alone: give the words around it, as the slide says them`);
      if (!anywhere(b)) problems.push(`a source backs "${b}", which is said nowhere`);
      const quick = f.lasting && lastingProblem(b);
      if (quick) problems.push(quick);
    }
  }
  for (const o of own) {
    if (!anywhere(o)) problems.push(`own words "${o}" are said nowhere`);
    if (goesStale(o)) problems.push(`own words "${o}" are a price or visa rule: they need a source`);
  }

  const days = checkDays(c);
  return { problems: [...problems, ...days.problems], unsourced, own, estimates: days.estimates };
};

// ---- what was drawn ----
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
export const slideProblems = (c: Carousel, n: number, drawn: Drawn | undefined): string[] => {
  if (!drawn) return ["the slide was not measured"];
  const slide = c.slides[n - 1], checked = checkedLine(c, slide);
  const problems: string[] = c.language ? [...(drawn.letters ?? ["its letters were not looked at"])] : [];
  const seen = drawn.texts.filter((t) => !t.hidden).map((t) => ({ ...t, text: tidy(t.text) }));
  const must = [...mustShow(slide), ...(checked ? [checked] : [])].map(tidy);
  for (const m of must) if (!seen.some((t) => spans(t.text, m).length)) problems.push(`"${m}" is not on the slide`);
  const known = [...must, ...mayShow(slide)];
  for (const t of seen) if (!covers(t.text, known, c.language)) problems.push(`"${t.text}" shows a number that is not in carousel.ts`);
  const placed = seen.filter((t) => !t.loose);
  placed.forEach((t, i) => {
    if (t.size < SMALLEST) problems.push(`"${t.text}" is ${Math.floor(t.size)} px, ${SMALLEST} at least`);
    if (t.boxes.some((b) => b.left < EDGE || b.top < EDGE || b.right > WIDTH - EDGE || b.bottom > HEIGHT - EDGE)) problems.push(`"${t.text}" is less than ${EDGE} px from the edge`);
    if (t.boxes.some((b) => collide(b, COUNTER))) problems.push(`"${t.text}" is under the app's slide counter`);
    for (const o of placed.slice(i + 1)) if (t.boxes.some((a) => o.boxes.some((b) => collide(a, b)))) problems.push(`"${t.text}" sits on "${o.text}"`);
  });
  return problems;
};
