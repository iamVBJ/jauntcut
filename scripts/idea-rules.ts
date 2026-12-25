// The topic finder's rules: which days we can post on, what counts as an anniversary or a jump
// in interest, and what an idea needs before it is shown. No network here; see ideas.ts.

export type Place = { name: string; lat: number; lon: number; url: string };
export type DatedEvent = { date: string; year: number; years: number; round: boolean; text: string; places: Place[] };
export type Score = 0 | 1 | 2;
export type Idea = {
  title: string;
  place: string;
  hook: string; // the first spoken line
  turn: string; // what the viewer didn't expect, at the end
  questions: string[]; // what a viewer will ask, and the story will answer
  now: { why: string; date?: string }; // no date: good at any time
  scores: { surprise: Score; map: Score; now: Score; fresh: Score };
  sources: { claim: string; url: string }[];
  decision?: "picked" | "later" | "no";
};

const DAY = 86_400_000;
export const HOOK_WORDS = 12;
const QUESTIONS = 4;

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

const plain = (s: string) =>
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

export const checkShortlist = (ideas: Idea[], days: string[], earlier: Idea[]) => {
  const problems: string[] = [];
  const ranked = ideas.map((idea) => {
    const say = (what: string) => problems.push(`${idea.title}: ${what}`);
    for (const [test, score] of Object.entries(idea.scores)) if (score !== 1 && score !== 2) say(`${test} scores ${score}, needs 1 or 2`);
    const sites = new Set(idea.sources.map((s) => site(s.url))).size;
    if (sites < 2) say(`sources come from ${sites} site, needs 2`);
    const { date } = idea.now;
    if (date && !days.includes(date)) say(`${date} is outside ${days[0]} to ${days.at(-1)}`);
    if (!date && idea.scores.now === 2) say("good at any time, so now can score 1 at most");
    const words = idea.hook.trim().split(/\s+/).length;
    if (words > HOOK_WORDS) say(`hook is ${words} words, ${HOOK_WORDS} at most`);
    const asked = idea.questions?.length ?? 0;
    if (asked < QUESTIONS) say(`${asked} viewer questions, needs ${QUESTIONS}`);
    const before = earlier.find((e) => same(e.title, idea.title) && (e.decision === "picked" || e.decision === "no"));
    if (before) say(`already decided: ${before.decision}`);
    const { surprise, map, now, fresh } = idea.scores;
    return { ...idea, total: surprise + map + now + fresh + (sites > 2 ? 2 : sites > 1 ? 1 : 0) };
  });
  return { problems, ranked: ranked.sort((a, b) => b.total - a.total) };
};
