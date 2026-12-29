// Finds topics worth making in the next weeks: stories, places in season, offbeat places, trips, tips.
//   npm run ideas            gathers candidates into ideas/<today>/found.json
//   npm run ideas -- check   checks and ranks ideas/<latest>/shortlist.json
//   npm run ideas -- start 3 <name>        starts a post from idea 3 of that check, with what the idea says
//   npm run ideas -- for India, Japan      who they are for: the questions, news and searches read
//   npm run ideas -- about Oman, Japan     the countries they are about, or: about anywhere
//   npm run ideas -- choice                says what is chosen
// Looks at three places: dates coming up 2 to 6 weeks from now (Wikipedia, "on this day"),
// places looked up far more than usual this week (Wikipedia page views), and today's
// trending searches that are a place (Google Trends); and, for travel, at what travel.ts gathers.
// No account or key needed.
// Asks slowly: Wikipedia answers about 10 page questions a minute, so the first run of a day takes about
// ten minutes. Anything it could not read is listed and the script
// exits 1; run it again and it asks only for what is missing.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { get, today, unread } from "./ask";
import { keepChoice, onPages, readChoice } from "./countries";
import { anywhere, type Choice, codesIn, inChosen, nameOf, OFFBEAT, pageUrl, sayChoice, searchedIn } from "./country-rules";
import { checkShortlist, type DatedEvent, eventsWithPlace, type FeedEvent, FEW, type Idea, lookupJump, missingKinds, postingDays, rankIdeas, rankJumps, trendTitles } from "./idea-rules";
import { learn, standings } from "./result-rules";
import { readResults, tell } from "./results";
import { startTopic } from "./start-topic";
import { writeJson } from "./topic-files";
import { type Found, gatherTravel, readAdvice } from "./travel";
import { MONTHS } from "./travel-rules";

const DIR = "ideas";
const TOP_DAYS = 7;
const STEADY_DAYS = [21, 35]; // most-read on both of these days: always popular, so not a jump
const JUMP = 2; // times the usual, to be printed; every one is in found.json
const SHOWN = 25; // of each list, to be printed; every one is in found.json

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

const wikipedia = (title: string) => pageUrl("en.wikipedia.org", title);

const comingDates = async (about: string[]) => {
  const events: DatedEvent[] = [];
  let noPlace = 0;
  for (const date of postingDays(today)) {
    const body = await get(`events on ${date}`, `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${date.slice(5).replace("-", "/")}`);
    if (!body) continue;
    const day = eventsWithPlace(date, (JSON.parse(body) as { events: FeedEvent[] }).events);
    events.push(...day.kept);
    noPlace += day.noPlace;
  }
  const at = about.length ? await onPages("places of events", events.flatMap((e) => e.places.map((p) => wikipedia(p.name)))) : undefined;
  const { kept, elsewhere, unknown } = inChosen(events, about, (e) => e.places.flatMap((p) => at?.get(wikipedia(p.name))?.countries ?? []));
  return { events: kept, noPlace, elsewhere: elsewhere.length, noCountry: unknown };
};

const mostRead = async (daysBack: number) => {
  const date = daysAgo(daysBack);
  const body = await get(`most-read pages on ${date}`, `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${date.replaceAll("-", "/")}`);
  if (!body) return [];
  const { articles } = (JSON.parse(body) as { items: { articles: { article: string }[] }[] }).items[0];
  return articles.filter((a) => !a.article.includes(":")).map((a) => a.article.replaceAll("_", " "));
};

const placesLookedUp = async (about: string[]) => {
  const looked = new Set<string>();
  for (let n = 2; n < 2 + TOP_DAYS; n++) for (const title of await mostRead(n)) looked.add(title);
  const [a, b] = [new Set(await mostRead(STEADY_DAYS[0])), new Set(await mostRead(STEADY_DAYS[1]))];
  const asked = [...looked].filter((t) => !(a.has(t) && b.has(t)));
  const all = (await wiki("most-read pages, which are places", asked, "coordinates|description")).pages.filter((p) => p.coordinates);
  const at = about.length ? await onPages("places looked up", all.map((p) => wikipedia(p.title))) : undefined;
  const { kept: places, elsewhere, unknown: noCountry } = inChosen(all, about, (p) => at?.get(wikipedia(p.title))?.countries ?? []);
  const views = await wiki("daily views of places", places.map((p) => p.title), "pageviews");
  const unknown: string[] = [];
  const { known, few } = rankJumps(places.flatMap((p) => {
    const jump = lookupJump(Object.values(views.find(p.title)?.pageviews ?? {}));
    if (!jump) unknown.push(p.title);
    return jump ? [{ place: p.title, about: p.description ?? "", ...jump }] : [];
  }));
  return { looked: looked.size, steady: looked.size - asked.length, places: places.length, elsewhere: elsewhere.length, noCountry: noCountry.map((p) => p.title), jumps: known, unknownBefore: few, unknown };
};

const trendingSearches = async (choice: Choice) => {
  const searches: { country: string; search: string; size: string; news: string }[] = [];
  for (const country of searchedIn(choice)) {
    const body = await get(`trending searches in ${country}`, `https://trends.google.com/trending/rss?geo=${country}`);
    if (body) searches.push(...trendTitles(body).map((t) => ({ country, ...t })));
  }
  const known = await wiki("trending searches, which are places", [...new Set(searches.map((s) => s.search))], "coordinates|description");
  const all = searches.map((s) => {
    const page = known.find(s.search);
    return { ...s, place: page?.coordinates ? page.title : null };
  });
  const spots = all.filter((s) => s.place), at = choice.about.length ? await onPages("trending places", spots.map((s) => wikipedia(s.place!))) : undefined;
  const { kept, elsewhere, unknown } = inChosen(spots, choice.about, (s) => at?.get(wikipedia(s.place!))?.countries ?? []);
  return { all, spots: kept, elsewhere: elsewhere.length, noCountry: unknown.map((s) => s.place!) };
};

const short = (months: number[]) => months.map((m) => MONTHS[m - 1].slice(0, 3)).join(" ");
const list = (rows: string[]) => {
  for (const r of rows.slice(0, SHOWN)) console.log(`  ${r}`);
  if (rows.length > SHOWN) console.log(`  and ${rows.length - SHOWN} more in found.json`);
};
const warned = { none: "", part: "; part of the country has a warning", whole: "", unknown: "; travel advice not known" };

// What a choice of countries leaves out, so that nothing goes unsaid.
const others = (about: string[], elsewhere: number, unknown: string[] | number) => {
  if (!about.length) return "";
  const n = typeof unknown === "number" ? unknown : unknown.length, said = typeof unknown === "number" ? [] : unknown;
  return `; ${elsewhere} are in other countries, ${n} have no country on Wikidata${said.length ? ` (${said.slice(0, 5).join(", ")}${n > 5 ? " and others, in found.json" : ""})` : ""}`;
};

const showTravel = ({ about }: Choice, { coming, spots, trips, yearly, questions, news }: Awaited<ReturnType<typeof gatherTravel>>) => {
  const line = (f: Found) => `${f.name}${f.country ? `, ${f.country}` : ""}: good in ${short(f.good!)}${f.km === undefined ? warned[f.advice] : `; ${f.km} km across, check the travel advice`}`;
  const show = (what: string, all: Found[], rest: string) => {
    const safe = all.filter((f) => f.advice !== "whole"), now = safe.filter((f) => f.season);
    console.log(`\n${what}: ${all.length} judged, ${now.length} in season in ${short(coming)}; ${safe.filter((f) => f.now.length && !f.season).length} good now and most of the year, ${all.length - safe.length} where a government advises against all travel, ${all.filter((f) => !f.good).length} with no climate record${rest}`);
    list(now.map(line));
  };
  show("OFFBEAT", spots.found.filter((f) => f.list === "offbeat"), "");
  show("WELL KNOWN", spots.found.filter((f) => f.list === "known"), "");
  if (about.length) console.log(`  offbeat: Wikipedia has it in ${OFFBEAT} languages at most; ${spots.more} more places have a guide and were not judged; ${spots.elsewhere} featured ones are in other countries`);
  if (spots.left.length) console.log(`  not judged: ${spots.left.join("; ")}`);
  show("TRIPS", trips.found, `; of ${trips.pages} routes, ${trips.long.length} are too long for one season and ${trips.left.length} give fewer than two positions${others(about, trips.elsewhere, trips.noCountry)}`);
  const open = yearly.events.filter((e) => e.advice !== "whole");
  console.log(`\nFESTIVALS: ${open.length} in ${short(coming)}; left out ${yearly.film} film festivals, ${yearly.noCountry} with no country, ${yearly.events.length - open.length} where a government advises against all travel${about.length ? `, ${yearly.elsewhere} in other countries` : ""}`);
  list(open.map((e) => `${short(e.months)}  ${e.name}, ${e.country}${warned[e.advice]}`));
  console.log(`\nQUESTIONS people type into Google`);
  for (const q of questions) console.log(`  ${q.country}  ${q.start}: ${q.questions.map((s) => s.replace(q.start, "").trim()).join(", ") || "none"}`);
  console.log(`\nNEWS, leads only: ${news.length} in two weeks`);
  list(news.map((n) => `${n.day}  ${n.title} (${n.from})`));
};

const gather = async () => {
  const choice = readChoice();
  console.log(`${sayChoice(choice)}\n`);
  // Dates come from another part of Wikipedia with its own limit, so they can be read meanwhile.
  // So do the travel sources.
  const [{ events, noPlace, elsewhere, noCountry }, lookups, travel] = await Promise.all([comingDates(choice.about), placesLookedUp(choice.about), gatherTravel(choice)]);
  const { looked, steady, places, jumps, unknownBefore, unknown } = lookups, trending = await trendingSearches(choice);

  mkdirSync(join(DIR, today), { recursive: true });
  writeFileSync(join(DIR, today, "found.json"), JSON.stringify({ made: today, choice, events, jumps, unknownBefore, unknown, trending: trending.all, travel, noCountry: { events: noCountry, lookups: lookups.noCountry, trending: trending.noCountry }, unread }, null, 1) + "\n");

  const round = events.filter((e) => e.round);
  console.log(`DATES: ${events.length} events with a place, ${round.length} of them round anniversaries; ${noPlace} have no place and were left out${others(choice.about, elsewhere, noCountry.length)}`);
  const shown = choice.about.length ? events : round; // few enough to show, once the countries are chosen
  for (const e of shown.slice(0, choice.about.length ? SHOWN : undefined)) console.log(`  ${e.date}  ${String(e.years).padStart(4)} years  ${e.text}  [${e.places.map((p) => p.name).join(", ")}]`);
  if (choice.about.length && events.length > SHOWN) console.log(`  and ${events.length - SHOWN} more in found.json`);
  const big = jumps.filter((j) => j.times >= JUMP), sudden = unknownBefore.filter((j) => j.times >= JUMP);
  console.log(`\nLOOKUPS: ${looked} most-read pages, ${steady} always popular and not asked about; ${places} of the rest are places, ${big.length + sudden.length} at ${JUMP}x usual or more; ${unknown.length} could not be compared (too little history, or views not read)${others(choice.about, lookups.elsewhere, lookups.noCountry)}`);
  list(big.map((j) => `${`${j.times}x`.padStart(7)}  ${j.place} (${j.about}): ${j.peak} against ${j.usual}`));
  console.log(`  ALMOST UNKNOWN BEFORE: ${sudden.length} with fewer than ${FEW} lookups on a usual day, so how many times says little; by lookups on their best day`);
  list(sudden.map((j) => `${String(j.peak).padStart(7)}  ${j.place} (${j.about})`));
  if (unknown.length) console.log(`  not compared: ${unknown.join(", ")}`);
  console.log(`\nSEARCHES: ${trending.all.length} trending in ${searchedIn(choice).map(nameOf).join(", ")}, ${trending.spots.length} are places${choice.about.length ? " in the chosen countries" : ""}; the rest are in found.json${others(choice.about, trending.elsewhere, trending.noCountry)}`);
  for (const t of trending.spots) console.log(`  ${t.country}  ${t.search} -> ${t.place} (${t.size}): ${t.news}`);
  showTravel(choice, travel);
  console.log(`\nideas: wrote ${join(DIR, today, "found.json")}`);
  if (unread.length) {
    console.error(`ideas: ${unread.length} not read, run again to fill in:\n${unread.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
};

const read = (d: string) => JSON.parse(readFileSync(join(DIR, d, "shortlist.json"), "utf8")) as Idea[];
const lists = () => {
  const dates = existsSync(DIR) ? readdirSync(DIR).filter((d) => existsSync(join(DIR, d, "shortlist.json"))).sort() : [], latest = dates.at(-1);
  if (!latest) throw new Error("no shortlist yet: write ideas/<date>/shortlist.json");
  return { dates, latest };
};
const learnedKinds = () => learn(standings(readResults()).posts, "kind");
const pointsIn = (kinds: ReturnType<typeof learnedKinds>) => Object.fromEntries(kinds.map((k) => [k.name, k.points]));

// Starts a post from an idea by its number in the check, and marks the idea as picked and made into it.
const start = async (number: string, name: string, kind?: string) => {
  const { latest } = lists(), ideas = read(latest);
  const idea = /^[1-9]\d*$/.test(number) ? rankIdeas(ideas, pointsIn(learnedKinds()))[Number(number) - 1] : undefined;
  if (!idea) throw new Error(`no idea ${number}: there are ${ideas.length} in ${DIR}/${latest}/shortlist.json. To see their numbers: npm run ideas -- check`);
  if (idea.topic) throw new Error(`"${idea.title}" is already made into topics/${idea.topic}`);
  // A "reel" from the list needs no footage of your own: it is narrated, unless you say otherwise.
  const said = await startTopic(name, kind ?? ("format" in idea && idea.format === "carousel" ? "carousel" : "story"), { idea, list: latest });
  Object.assign(idea, { decision: "picked", topic: name });
  writeJson(join(DIR, latest, "shortlist.json"), ideas);
  console.log(`\n"${idea.title}" is picked. Its hook, questions and sources are in the file; read each source again before you lean on it.\n${said.trimStart()}`);
};

const check = async () => {
  const { dates, latest } = lists();
  const ideas = read(latest);
  const { advice, says } = await readAdvice(ideas.flatMap((i) => ("countries" in i && i.countries) || []));
  const kinds = learnedKinds();
  const { problems, ranked } = checkShortlist(ideas, postingDays(latest), dates.slice(0, -1).flatMap(read), { today, advice }, pointsIn(kinds));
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
  else console.log("next  pick one: npm run ideas -- start <number> <name>");
};

(async () => {
  const [mode, ...rest] = process.argv.slice(2), said = rest.join(" ");
  if ((mode === "for" || mode === "about") && said) {
    const choice = readChoice(), countries = mode === "about" && anywhere(said) ? [] : codesIn(said);
    keepChoice({ ...choice, [mode]: countries });
    return console.log(sayChoice(readChoice()));
  }
  if (mode === "start") {
    if (rest.length < 2 || rest.length > 3) throw new Error("usage: npm run ideas -- start <number> <name> [story|carousel|reel]");
    return start(rest[0], rest[1], rest[2]);
  }
  if (mode === "choice" && !said) return console.log(sayChoice(readChoice()));
  if (mode && (mode !== "check" || said)) throw new Error("usage: npm run ideas [-- check | start <number> <name> | choice | for <countries> | about <countries, or anywhere>], with commas between countries");
  await (mode ? check() : gather());
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
