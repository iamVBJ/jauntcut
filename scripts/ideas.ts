// Finds story topics worth making in the next weeks.
//   npm run ideas            gathers candidates into ideas/<today>/found.json
//   npm run ideas -- check   checks and ranks ideas/<latest>/shortlist.json
// Looks at three places: dates coming up 2 to 6 weeks from now (Wikipedia, "on this day"),
// places looked up far more than usual this week (Wikipedia page views), and today's
// trending searches that are a place (Google Trends). No account or key needed.
// Asks slowly: Wikipedia answers about 10 page questions a minute, so a first run takes a few
// minutes. Anything it could not read is listed and the script
// exits 1; run it again and it asks only for what is missing.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkShortlist, type DatedEvent, eventsWithPlace, type FeedEvent, type Idea, lookupJump, postingDays, trendTitles } from "./idea-rules";

const DIR = "ideas";
const COUNTRIES = ["IN", "US", "GB"];
const TOP_DAYS = 7;
const STEADY_DAYS = [21, 35]; // most-read on both of these days: always popular, so not a jump
const JUMP = 2; // times the usual, to be printed; every one is in found.json
const PAUSE = 1000;
const LONGEST_WAIT = 60;

const today = new Date().toISOString().slice(0, 10);
const daysAgo = (n: number) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10);
const unread: string[] = [];

const get = async (what: string, url: string): Promise<string | null> => {
  const cache = join(".cache", "ideas", today);
  const file = join(cache, createHash("sha1").update(url).digest("hex"));
  if (existsSync(file)) return readFileSync(file, "utf8");
  let said = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    await new Promise((r) => setTimeout(r, PAUSE));
    let wait = 5;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "topic-research/0.1" }, signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      // Wikipedia's query API reports some failures inside a normal answer.
      if (res.ok && !body.startsWith('{"error"')) {
        mkdirSync(cache, { recursive: true });
        writeFileSync(file, body);
        return body;
      }
      said = res.ok ? body.slice(0, 120) : `HTTP ${res.status}`;
      wait = Number(res.headers.get("retry-after")) || 5;
      if (res.status === 404 || wait > LONGEST_WAIT) break;
    } catch (e) {
      said = (e as Error).message;
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, wait * 1000));
  }
  unread.push(`${what} (${said})`);
  return null;
};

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

const gather = async () => {
  // Dates come from another part of Wikipedia with its own limit, so they can be read meanwhile.
  const [{ events, noPlace }, { looked, steady, places, jumps, unknown }] = await Promise.all([comingDates(), placesLookedUp()]);
  const trending = await trendingSearches();

  mkdirSync(join(DIR, today), { recursive: true });
  writeFileSync(join(DIR, today, "found.json"), JSON.stringify({ made: today, events, jumps, unknown, trending, unread }, null, 1) + "\n");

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
  console.log(`\nideas: wrote ${join(DIR, today, "found.json")}`);
  if (unread.length) {
    console.error(`ideas: ${unread.length} not read, run again to fill in:\n${unread.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
};

const check = () => {
  const dates = existsSync(DIR) ? readdirSync(DIR).filter((d) => existsSync(join(DIR, d, "shortlist.json"))).sort() : [];
  const latest = dates.at(-1);
  if (!latest) throw new Error("no shortlist yet: write ideas/<date>/shortlist.json");
  const read = (d: string) => JSON.parse(readFileSync(join(DIR, d, "shortlist.json"), "utf8")) as Idea[];
  const { problems, ranked } = checkShortlist(read(latest), postingDays(latest), dates.slice(0, -1).flatMap(read));
  ranked.forEach((i, n) => {
    const { surprise, map, now, fresh } = i.scores;
    console.log(`${n + 1}. ${i.total}/10  ${i.title}: "${i.hook}"\n   ${i.now.date ?? "any time"}, ${i.now.why}\n   surprise ${surprise}, map ${map}, now ${now}, fresh ${fresh}, sources ${i.total - surprise - map - now - fresh}${i.decision ? `; ${i.decision}` : ""}`);
  });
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
