// The topic finder's rules: which days we can post on, what counts as an anniversary or a jump
// in interest, and what an idea needs before it is shown. No network here; see ideas.ts.
import { day, VISA } from "../src/carousel/words";
import { type Language, languageProblems } from "../src/language";
import { asksIf, ifWords, isSpoken, type Spoken } from "./idea-languages";
import { FIRST_KINDS, KINDS, KNOWLEDGE, type IdeaKind, kindCalled, nameOfKind, TRAVEL } from "./kinds";
import { type Advice, comingMonths, MONTHS } from "./travel-rules";

export type Place = { name: string; lat: number; lon: number; url: string };
export type DatedEvent = { date: string; year: number; years: number; round: boolean; text: string; places: Place[] };
export type Score = 0 | 1 | 2;
type AnyIdea = {
  title: string;
  language?: Language; // its hook and questions are in, and so will the post be; English if not given
  place?: string; // a story and the travel kinds have one
  hook: string; // the first spoken line, or the words on the cover
  questions: string[]; // what a viewer will ask, and the post will answer
  now: { why: string; date?: string }; // no date: good at any time
  sources: { claim: string; url: string }[];
  // An official page, and the day it was read. A tip needs one, and so does any visa rule.
  official?: { url: string; checked: string };
  passport?: string; // whose passport a visa rule is for
  decision?: "picked" | "later" | "no" | "archived";
  topic?: string; // the post made from it, as in topics/<name>, so its results teach what works
};
export type StoryIdea = AnyIdea & {
  kind?: "story";
  place: string;
  turn: string; // what the viewer didn't expect, at the end
  scores: { surprise: Score; map: Score; now: Score; fresh: Score };
};
export type TravelIdea = AnyIdea & {
  kind: (typeof TRAVEL)[number];
  place: string;
  format: "carousel" | "reel";
  gives: string; // what the viewer can do afterwards
  scores: { surprise: Score; useful: Score; now: Score; fresh: Score };
  months?: number[]; // when to go, 1 is January
  countries?: string[]; // as in gov.uk/foreign-travel-advice/<country>; every one a trip crosses
  safe?: string; // where part of a country has a warning: why this place is outside it
};
// A subject that needs no place on a map.
export type KnowledgeIdea = AnyIdea & {
  kind: (typeof KNOWLEDGE)[number];
  format: "carousel" | "reel";
  turn: string;
  scores: { surprise: Score; show: Score; now: Score; fresh: Score }; // show: it can be shown in drawings, maps or free pictures
  known?: string[]; // what if: what science does know, which the answer is built on
  guess?: string; // what if: what nobody can know, so that the post can say so
  happened?: string; // news: the day it happened
  read?: string; // news: the day its sources were last read
};
export type Idea = StoryIdea | TravelIdea | KnowledgeIdea;
export { KINDS };

const DAY = 86_400_000;
export const HOOK_WORDS = 12;
export const QUESTIONS = 4;
export const STALE = 14; // days since an official page was read
export const NEWS_FROM = 14; // days since it happened
export const NEWS_READ = 3; // days since its sources were read

export const postingDays = (today: string, from = 14, to = 42) =>
  Array.from({ length: to - from + 1 }, (_, i) => new Date(Date.parse(today) + (from + i) * DAY).toISOString().slice(0, 10));

export const anniversary = (year: number, date: string) => {
  const years = Number(date.slice(0, 4)) - year - (year < 0 ? 1 : 0);
  return { years, round: years > 0 && years % 25 === 0 };
};

type FeedPage = { titles: { normalized: string }; coordinates?: { lat: number; lon: number }; content_urls: { desktop: { page: string } } };
export type FeedEvent = { year: number; text: string; pages: FeedPage[] };

export const eventsWithPlace = (date: string, events: FeedEvent[]) => {
  const kept: DatedEvent[] = [];
  for (const { year, text, pages } of events) {
    const places = pages.flatMap((p) =>
      p.coordinates ? [{ name: p.titles.normalized, lat: p.coordinates.lat, lon: p.coordinates.lon, url: p.content_urls.desktop.page }] : [],
    );
    if (places.length) kept.push({ date, year, ...anniversary(year, date), text, places });
  }
  return { kept, noPlace: events.length - kept.length };
};

// `views` is one number per day, oldest first. Null when there is too little to compare with.
export const lookupJump = (views: (number | null)[], recent = 7, needed = 20) => {
  const counted = (v: (number | null)[]) => v.filter((x): x is number => x !== null);
  const before = counted(views.slice(0, -recent)).sort((a, b) => a - b);
  const last = counted(views.slice(-recent));
  if (before.length < needed || !last.length) return null;
  const mid = before.length >> 1;
  const usual = before.length % 2 ? before[mid] : (before[mid - 1] + before[mid]) / 2;
  if (!usual) return null;
  const peak = Math.max(...last);
  return { peak, usual, times: Math.round((peak / usual) * 10) / 10 };
};

// Only the thousand most-read pages of a day are seen, so a place with a handful of lookups a day always
// shows as hundreds of times its usual. That says how unknown it was, not how much interest there is.
export const FEW = 100; // lookups a day
export const rankJumps = <T extends { peak: number; usual: number; times: number }>(jumps: T[], least = FEW) => ({
  known: jumps.filter((j) => j.usual >= least).sort((a, b) => b.times - a.times),
  few: jumps.filter((j) => j.usual < least).sort((a, b) => b.peak - a.peak),
});

export const plain = (s: string) =>
  s.replace(/&(lt|gt|quot|apos|#39);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" })[e]!).replace(/&amp;/g, "&").trim();

export const trendTitles = (xml: string) =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = (name: string) => plain(item.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? "");
    return { search: tag("title"), size: tag("ht:approx_traffic"), news: tag("ht:news_item_title") };
  });

// en.wikipedia.org and de.wikipedia.org are one site; www.bbc.co.uk is bbc.co.uk.
const site = (url: string) => {
  const parts = new URL(url).hostname.split(".");
  return parts.slice(/^(co|ac|gov|org|com|net|edu)$/.test(parts.at(-2) ?? "") && parts.at(-1)!.length === 2 ? -3 : -2).join(".");
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// Pages that report a rule rather than make it. Whether any other page is the official one is
// for a person to judge; the check prints its address.
const REPORTS = /(^|\.)(google\.com|wikipedia\.org|wikivoyage\.org|wikidata\.org|reddit\.com|youtube\.com)$/;

type Known = { today: string; advice: Record<string, Advice> };

const checkTravel = (idea: TravelIdea, { today, advice }: Known) => {
  const problems: string[] = [];
  if (!idea.gives?.trim()) problems.push("does not say what it gives the viewer");
  if (idea.format !== "carousel" && idea.format !== "reel") problems.push(`"${idea.format}" is not a carousel or a reel`);
  const coming = comingMonths(today), months = idea.months ?? [];
  if ((idea.kind === "seasonal" || idea.kind === "trip") && !months.length) problems.push("does not say when to go");
  if (months.length && !months.some((m) => coming.includes(m))) problems.push(`none of its months is ${coming.map((m) => MONTHS[m - 1]).join(", ")}`);
  if (idea.kind === "tip") return problems;
  if (!idea.countries?.length) problems.push("does not say which country it is in");
  for (const country of idea.countries ?? []) {
    const level = advice[country] ?? "unknown";
    if (level === "unknown") problems.push(`travel advice for ${country} could not be read`);
    if (level === "whole") problems.push(`the UK or German government advised against travel to ${country}`);
    if (level === "part" && !idea.safe?.trim()) problems.push(`part of ${country} has a travel warning: say in "safe" why this place is outside it`);
  }
  return problems;
};

// News is old within weeks, so it goes out sooner than the rest: from the day of the list, for two weeks.
const newsDays = (days: string[]) => postingDays(days[0], -14, 0);

// Whether its words are in the language it says. When that is not clear, there is no saying how its "if" is written either.
const checkLanguage = ({ language, hook, questions }: Idea) =>
  language !== undefined && (!isSpoken(language) || (language as string) === "en")
    ? { problems: [`"${language}" is not a language it knows: write "hi" for Hindi or "mr" for Marathi, and nothing for English`], clear: false }
    : { problems: languageProblems([hook, ...(questions ?? [])], language), clear: !!language || !languageProblems([hook, ...(questions ?? [])], language).length };

const checkKnowledge = (idea: KnowledgeIdea, today: string, clear: boolean) => {
  const problems: string[] = [], now = day(today)!;
  if (idea.format !== "carousel" && idea.format !== "reel") problems.push(`"${idea.format}" is not a carousel or a reel`);
  if (!idea.turn?.trim()) problems.push("has no turn: what the viewer didn't expect");
  const own = new Set(idea.sources.filter((s) => !REPORTS.test(new URL(s.url).hostname)).map((s) => site(s.url))).size;
  if (idea.kind === "news" && own < 2) problems.push("needs two news or official sites: lists of headlines and pages anyone can write don't count");
  else if (idea.kind === "defence" && own < 2) problems.push("needs two sites of its own: what one side says of itself is not enough, and pages anyone can write don't count");
  else if (!own) problems.push("needs a source of its own: a page anyone can write, or a list of others, is not enough");
  if (idea.kind === "whatif") {
    if (clear && !asksIf(idea.hook, idea.language)) problems.push(`its hook does not say "if"${idea.language ? ` (${ifWords(idea.language)})` : ""}, so it could be taken for something that happened`);
    if (!idea.known?.some((k) => k.trim())) problems.push("does not say what is known");
    if (!idea.guess?.trim()) problems.push("does not say what is only a guess");
  }
  if (idea.kind === "news") {
    if (!idea.now.date) problems.push("needs the day to post it by");
    for (const [what, said, most] of [["happened", idea.happened, NEWS_FROM], ["its sources were read", idea.read, NEWS_READ]] as const) {
      const at = said === undefined ? undefined : day(said);
      if (at === undefined || at > now) problems.push(`${what}: "${said ?? ""}" is not a day up to today`);
      else if (now - at > most) problems.push(`${what} ${now - at} days ago, ${most} at most`);
    }
  }
  return problems;
};

const checkOfficial = (idea: Idea, today: string) => {
  const problems: string[] = [];
  const claims = [idea.title, idea.hook, idea.now.why, "gives" in idea ? idea.gives : idea.turn, ...idea.sources.map((s) => s.claim)].join(" ");
  const visa = VISA.test(claims);
  // A launch slips, and so does a landing. Nothing else says so as early.
  if (idea.kind !== "tip" && !visa && !(idea.kind === "space" && idea.now.date)) return problems;
  const { official } = idea;
  if (!official) problems.push("needs an official page");
  else {
    const checked = day(official.checked), now = day(today)!;
    if (!URL.canParse(official.url) || REPORTS.test(new URL(official.url).hostname)) problems.push(`${official.url} is not an official page`);
    if (checked === undefined || checked > now) problems.push(`"${official.checked}" is not a day its official page can have been read`);
    else if (now - checked > STALE) problems.push(`its official page was read ${now - checked} days ago, ${STALE} at most`);
  }
  if (visa && !idea.passport?.trim()) problems.push("does not say whose passport its visa rule is for");
  return problems;
};

const isTravel = (idea: Idea): idea is TravelIdea => (TRAVEL as readonly unknown[]).includes(idea.kind);
const isKnowledge = (idea: Idea): idea is KnowledgeIdea => (KNOWLEDGE as readonly unknown[]).includes(idea.kind);

const testsOf = (idea: Idea) => ["surprise", isTravel(idea) ? "useful" : isKnowledge(idea) ? "show" : "map", "now", "fresh"];
const sitesOf = (idea: Idea) => new Set(idea.sources.map((s) => site(s.url))).size;
// Its score, and what your own results add to it.
const pointsOf = (idea: Idea, learned: Record<string, number>) => {
  const scores = idea.scores as Record<string, Score | undefined>, sites = sitesOf(idea);
  return { learned: learned[idea.kind ?? "story"] ?? 0, total: testsOf(idea).reduce((sum, t) => sum + (scores[t] ?? 0), 0) + (sites > 2 ? 2 : sites > 1 ? 1 : 0) };
};
// The best first: the order the check numbers them in, and `start` takes them by.
export const rankIdeas = <T extends Idea>(ideas: T[], learned: Record<string, number> = {}): T[] => {
  const points = new Map(ideas.map((i) => [i, pointsOf(i, learned)]));
  return [...ideas].sort((a, b) => points.get(b)!.total + points.get(b)!.learned - points.get(a)!.total - points.get(a)!.learned);
};

// `wanted`: the kinds the list is for. One that does not say was for the first five.
export const missingKinds = (ideas: Idea[], wanted: readonly IdeaKind[] = FIRST_KINDS) => wanted.filter((k) => !ideas.some((i) => (i.kind ?? "story") === k));

// English is not asked for: a list in Hindi may well have an idea in English, or have none.
export const missingLanguages = (ideas: Idea[], wanted: readonly Spoken[]) => wanted.filter((l) => l !== "en" && !ideas.some((i) => i.language === l));

export const checkShortlist = (ideas: Idea[], days: string[], earlier: Idea[], known?: Known, learned: Record<string, number> = {}) => {
  const problems: string[] = [];
  for (const idea of ideas) {
    const say = (what: string) => problems.push(`${idea.title}: ${what}`);
    const scores = idea.scores as Record<string, Score | undefined>, tests = testsOf(idea);
    if (!KINDS.includes(idea.kind ?? "story")) say(`"${idea.kind}" is not a kind of idea: ${kindCalled(String(idea.kind)) ? `write ${kindCalled(String(idea.kind))}` : KINDS.join(", ")}`);
    for (const test of tests) if (scores[test] !== 1 && scores[test] !== 2) say(`${test} scores ${scores[test] ?? "nothing"}, needs 1 or 2`);
    const language = checkLanguage(idea);
    language.problems.forEach(say);
    if (isTravel(idea)) {
      if (!known) throw new Error("travel ideas are checked against today and the travel advice: pass both");
      checkTravel(idea, known).forEach(say);
    }
    if (isKnowledge(idea)) {
      if (!known) throw new Error(`${nameOfKind(idea.kind)} ideas are checked against today: pass it`);
      checkKnowledge(idea, known.today, language.clear).forEach(say);
    }
    const sites = sitesOf(idea);
    if (sites < 2) say(`sources come from ${sites} site, needs 2`);
    const { date } = idea.now;
    const open = idea.kind === "news" ? newsDays(days) : days;
    if (date && !open.includes(date)) say(`${date} is outside ${open[0]} to ${open.at(-1)}`);
    const season = isTravel(idea) && idea.months?.length;
    if (!date && !season && idea.scores.now === 2) say("good at any time, so now can score 1 at most");
    const words = idea.hook.trim().split(/\s+/).length;
    if (words > HOOK_WORDS) say(`hook is ${words} words, ${HOOK_WORDS} at most`);
    const asked = idea.questions?.length ?? 0;
    if (asked < QUESTIONS) say(`${asked} viewer questions, needs ${QUESTIONS}`);
    const before = earlier.find((e) => same(e.title, idea.title) && e.decision && e.decision !== "later");
    if (before) say(`already decided: ${before.decision}`);
    if (known) checkOfficial(idea, known.today).forEach(say);
  }
  return { problems, ranked: rankIdeas(ideas, learned).map((idea) => ({ ...idea, ...pointsOf(idea, learned) })) };
};
