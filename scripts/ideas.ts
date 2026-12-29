// Finds topics worth making in the next weeks: stories, places in season, offbeat places, trips, tips.
//   npm run ideas            gathers candidates into ideas/<today>/found.json
//   npm run ideas -- check   checks and ranks ideas/<latest>/shortlist.json
// Looks at three places: dates coming up 2 to 6 weeks from now (Wikipedia, "on this day"),
// places looked up far more than usual this week (Wikipedia page views), and today's
// trending searches that are a place (Google Trends); and, for travel, at what travel.ts gathers.
// No account or key needed.
// Asks slowly: Wikipedia answers about 10 page questions a minute, so a first run takes a few
// minutes. Anything it could not read is listed and the script
// exits 1; run it again and it asks only for what is missing.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { get, today, unread } from "./ask";
import { checkShortlist, type DatedEvent, eventsWithPlace, type FeedEvent, type Idea, lookupJump, missingKinds, postingDays, trendTitles } from "./idea-rules";
import { learn, standings } from "./result-rules";
import { readResults, tell } from "./results";
import { type Found, gatherTravel, readAdvice } from "./travel";
import { MONTHS } from "./travel-rules";

const DIR = "ideas";
const COUNTRIES = ["IN", "US", "GB"];
const TOP_DAYS = 7;
const STEADY_DAYS = [21, 35]; // most-read on both of these days: always popular, so not a jump
const JUMP = 2; // times the usual, to be printed; every one is in found.json
const SHOWN = 25; // of each travel list, to be printed; every one is in found.json

const daysAgo = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);

type WikiPage = { title: string; description?: string; coordinates?: { lat: number; lon: number }[]; pageviews?: Record<string, number | null> };
type Renamed = { from: string; to: string }[];

// Long answers come in parts; each part adds to the pages already read.
const wiki = async (what: string, titles: string[], prop: string) => {
  const pages = new Map<string, WikiPage>();
  const renamed = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 50) {
    let more: Record<string, string> | undefined = {};
    while (more) {
      const q = new URLSearchParams({ action: "query", format: "json", redirects: "1", colimit: "max", prop, titles: titles.slice(i, i + 50).join("|"), ...more });
      if (!prop.includes("coordinates")) q.delete("colimit");
      const body = await get(`${what} ${i + 1}-${Math.min(i + 50, titles.length)}`, `https://en.wikipedia.org/w/api.php?${q}`);
      if (!body) break;
      const j = JSON.parse(body) as { continue?: Record<string, string>; query?: { pages?: Record<string, WikiPage>; normalized?: Renamed; redirects?: Renamed } };
      for (const r of [...(j.query?.normalized ?? []), ...(j.query?.redirects ?? [])]) renamed.set(r.from, r.to);
      for (const p of Object.values(j.query?.pages ?? {})) pages.set(p.title, { ...pages.get(p.title), ...p });
      more = j.continue;
    }
  }
  const find = (title: string) => {
    let t = title;
    for (let i = 0; i < 3 && renamed.has(t); i++) t = renamed.get(t)!;
    return pages.get(t);
  };
  return { pages: [...pages.values()], find };
};

const comingDates = async () => {
  const events: DatedEvent[] = [];
  let noPlace = 0;
  for (const date of postingDays(today)) {
    const body = await get(`events on ${date}`, `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${date.slice(5).replace("-", "/")}`);
    if (!body) continue;
    const day = eventsWithPlace(date, (JSON.parse(body) as { events: FeedEvent[] }).events);
    events.push(...day.kept);
    noPlace += day.noPlace;
  }
  return { events, noPlace };
};

const mostRead = async (daysBack: number) => {
  const date = daysAgo(daysBack);
  const body = await get(`most-read pages on ${date}`, `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${date.replaceAll("-", "/")}`);
  if (!body) return [];
  const { articles } = (JSON.parse(body) as { items: { articles: { article: string }[] }[] }).items[0];
  return articles.filter((a) => !a.article.includes(":")).map((a) => a.article.replaceAll("_", " "));
};

const placesLookedUp = async () => {
  const looked = new Set<string>();
  for (let n = 2; n < 2 + TOP_DAYS; n++) for (const title of await mostRead(n)) looked.add(title);
  const [a, b] = [new Set(await mostRead(STEADY_DAYS[0])), new Set(await mostRead(STEADY_DAYS[1]))];
  const asked = [...looked].filter((t) => !(a.has(t) && b.has(t)));
  const places = (await wiki("most-read pages, which are places", asked, "coordinates|description")).pages.filter((p) => p.coordinates);
  const views = await wiki("daily views of places", places.map((p) => p.title), "pageviews");
  const unknown: string[] = [];
  const jumps = places
    .flatMap((p) => {
      const jump = lookupJump(Object.values(views.find(p.title)?.pageviews ?? {}));
      if (!jump) unknown.push(p.title);
      return jump ? [{ place: p.title, about: p.description ?? "", ...jump }] : [];
    })
    .sort((a, b) => b.times - a.times);
  return { looked: looked.size, steady: looked.size - asked.length, places: places.length, jumps, unknown };
};

const trendingSearches = async () => {
  const searches: { country: string; search: string; size: string; news: string }[] = [];
  for (const country of COUNTRIES) {
    const body = await get(`trending searches in ${country}`, `https://trends.google.com/trending/rss?geo=${country}`);
    if (body) searches.push(...trendTitles(body).map((t) => ({ country, ...t })));
  }
  const known = await wiki("trending searches, which are places", [...new Set(searches.map((s) => s.search))], "coordinates|description");
  return searches.map((s) => {
    const page = known.find(s.search);
    return { ...s, place: page?.coordinates ? page.title : null };
  });
};

const short = (months: number[]) => months.map((m) => MONTHS[m - 1].slice(0, 3)).join(" ");
const list = (rows: string[]) => {
  for (const r of rows.slice(0, SHOWN)) console.log(`  ${r}`);
  if (rows.length > SHOWN) console.log(`  and ${rows.length - SHOWN} more in found.json`);
};
const warned = { none: "", part: "; part of the country has a warning", whole: "", unknown: "; travel advice not known" };

const showTravel = ({ coming, spots, trips, yearly, questions, news }: Awaited<ReturnType<typeof gatherTravel>>) => {
  const line = (f: Found) => `${f.name}${f.country ? `, ${f.country}` : ""}: good in ${short(f.good!)}${f.km === undefined ? warned[f.advice] : `; ${f.km} km across, check the travel advice`}`;
  const show = (what: string, all: Found[], others: string) => {
    const safe = all.filter((f) => f.advice !== "whole"), now = safe.filter((f) => f.season);
    console.log(`\n${what}: ${all.length} judged, ${now.length} in season in ${short(coming)}; ${safe.filter((f) => f.now.length && !f.season).length} good now and most of the year, ${all.length - safe.length} where a government advises against all travel, ${all.filter((f) => !f.good).length} with no climate record${others}`);
    list(now.map(line));
  };
  show("OFFBEAT", spots.found.filter((f) => f.list === "offbeat"), "");
  show("WELL KNOWN", spots.found.filter((f) => f.list === "known"), "");
  if (spots.left.length) console.log(`  not judged: ${spots.left.join("; ")}`);
  show("TRIPS", trips.found, `; of ${trips.pages} routes, ${trips.long.length} are too long for one season and ${trips.left.length} give fewer than two positions`);
  const open = yearly.events.filter((e) => e.advice !== "whole");
  console.log(`\nFESTIVALS: ${open.length} in ${short(coming)}; left out ${yearly.film} film festivals, ${yearly.noCountry} with no country, ${yearly.events.length - open.length} where a government advises against all travel`);
  list(open.map((e) => `${short(e.months)}  ${e.name}, ${e.country}${warned[e.advice]}`));
  console.log(`\nQUESTIONS people type into Google`);
  for (const q of questions) console.log(`  ${q.start}: ${q.questions.map((s) => s.replace(q.start, "").trim()).join(", ") || "none"}`);
  console.log(`\nNEWS, leads only: ${news.length} in two weeks`);
  list(news.map((n) => `${n.day}  ${n.title} (${n.from})`));
};

const gather = async () => {
  // Dates come from another part of Wikipedia with its own limit, so they can be read meanwhile.
  // So do the travel sources.
  const [{ events, noPlace }, { looked, steady, places, jumps, unknown }, travel] = await Promise.all([comingDates(), placesLookedUp(), gatherTravel()]);
  const trending = await trendingSearches();

  mkdirSync(join(DIR, today), { recursive: true });
  writeFileSync(join(DIR, today, "found.json"), JSON.stringify({ made: today, events, jumps, unknown, trending, travel, unread }, null, 1) + "\n");

  const round = events.filter((e) => e.round);
  console.log(`DATES: ${events.length} events with a place, ${round.length} of them round anniversaries; ${noPlace} have no place and were left out`);
  for (const e of round) console.log(`  ${e.date}  ${String(e.years).padStart(4)} years  ${e.text}  [${e.places.map((p) => p.name).join(", ")}]`);
  const big = jumps.filter((j) => j.times >= JUMP);
  console.log(`\nLOOKUPS: ${looked} most-read pages, ${steady} always popular and not asked about; ${places} of the rest are places, ${big.length} at ${JUMP}x usual or more; ${unknown.length} could not be compared (too little history, or views not read)`);
  for (const j of big) console.log(`  ${`${j.times}x`.padStart(7)}  ${j.place} (${j.about}): ${j.peak} against ${j.usual}`);
  if (unknown.length) console.log(`  not compared: ${unknown.join(", ")}`);
  const spots = trending.filter((t) => t.place);
  console.log(`\nSEARCHES: ${trending.length} trending, ${spots.length} are places; the rest are in found.json`);
  for (const t of spots) console.log(`  ${t.country}  ${t.search} -> ${t.place} (${t.size}): ${t.news}`);
  showTravel(travel);
  console.log(`\nideas: wrote ${join(DIR, today, "found.json")}`);
  if (unread.length) {
    console.error(`ideas: ${unread.length} not read, run again to fill in:\n${unread.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
};

const check = async () => {
  const dates = existsSync(DIR) ? readdirSync(DIR).filter((d) => existsSync(join(DIR, d, "shortlist.json"))).sort() : [];
  const latest = dates.at(-1);
  if (!latest) throw new Error("no shortlist yet: write ideas/<date>/shortlist.json");
  const read = (d: string) => JSON.parse(readFileSync(join(DIR, d, "shortlist.json"), "utf8")) as Idea[];
  const ideas = read(latest);
  const { advice, says } = await readAdvice(ideas.flatMap((i) => ("countries" in i && i.countries) || []));
  const kinds = learn(standings(readResults()).posts, "kind");
  const { problems, ranked } = checkShortlist(ideas, postingDays(latest), dates.slice(0, -1).flatMap(read), { today, advice }, Object.fromEntries(kinds.map((k) => [k.name, k.points])));
  problems.push(...missingKinds(ideas).map((k) => `no ${k} idea in this list`), ...unread.map((u) => `not read: ${u}`));
  ranked.forEach((i, n) => {
    const scores = Object.entries(i.scores), kind = i.kind ?? "story";
    const when = i.now.date ?? ("months" in i && i.months?.length ? `go in ${short(i.months)}` : "any time");
    console.log(`${n + 1}. ${i.total}/10${i.learned ? ` ${i.learned > 0 ? "+1" : "-1"} from your results` : ""}  ${kind}, ${"format" in i ? i.format : "reel"}  ${i.title}: "${i.hook}"\n   ${when}, ${i.now.why}\n   ${scores.map(([k, v]) => `${k} ${v}`).join(", ")}, sources ${i.total - scores.reduce((sum, [, v]) => sum + v, 0)}${i.official ? `; official page ${i.official.url}, read ${i.official.checked}` : ""}${i.decision ? `; ${i.decision}` : ""}`);
  });
  console.log(kinds.length ? `YOUR RESULTS  what earlier posts say about each kind:\n${tell(kinds).join("\n")}` : "YOUR RESULTS  none that count yet, so the scores stand alone: npm run results");
  for (const [country, warnings] of Object.entries(says)) if (warnings.length) console.log(`READ  Germany on ${country}:\n${warnings.map((w) => `        ${w}`).join("\n")}`);
  for (const p of problems) console.error(`FAIL  ${p}`);
  console.log(`ideas: ${ranked.length} checked, ${problems.length} problems`);
  if (problems.length) process.exitCode = 1;
};

(async () => {
  const mode = process.argv[2];
  if (mode && mode !== "check") throw new Error("usage: npm run ideas [-- check]");
  await (mode ? check() : gather());
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
