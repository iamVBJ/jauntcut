// Gathers travel ideas: places and routes in season one to three months ahead, yearly events,
// and what people ask and read about visas, fares and booking. The rules are in travel-rules.ts.
import { get, today, unread } from "./ask";
import { type Advice, adviceLevel, comingMonths, cutShort, germanAdvice, type GermanPage, goodMonths, MONTH_IDS, monthPicks, newsItems, type Pick, routeSpot, samePlace, worst, yearlyEvents } from "./travel-rules";

// Whose questions and news to read. Tips are written for this passport first.
const READER = { country: "IN", language: "en" };
const QUESTIONS = ["visa free countries for indian", "do indians need visa for", "cheapest way to get to", "when to book flights to", "is it worth visiting", "things to know before travelling to", "best time to visit", "how many days are enough for"];
const NEWS = ["visa rules Indians travellers", "visa free Indians", "new direct flight from India", "e-visa launch tourists"];
const NEWS_DAYS = 14;
const FEATURED = { offbeat: "Previously Off the beaten path", known: "Previous Destinations of the month" };
const ROUTES = ["Star", "Guide", "Usable"];
const LONG = 800; // km between the furthest stops: more than one season, so not judged
const SEASONAL = 7; // good months at most, for a place to have a season worth naming
const KNOWN = 3; // languages Wikipedia covers an event in, at least

const UK = "https://www.gov.uk/api/content/foreign-travel-advice", GERMANY = "https://www.auswaertiges-amt.de/opendata/travelwarning";
// The UK's names for the countries that English names on their own do not match.
const OTHER_NAMES: Record<string, string> = {
  TR: "turkey", GM: "the-gambia", BS: "the-bahamas", CI: "cote-d-ivoire", CD: "democratic-republic-of-the-congo", CG: "congo", HK: "hong-kong", MO: "macao", PS: "palestine",
  VC: "st-vincent-and-the-grenadines", KN: "st-kitts-and-nevis", LC: "st-lucia", ST: "sao-tome-and-principe", FM: "federated-states-of-micronesia", GB: "united-kingdom",
};

// Countries by the UK's name for them, as in gov.uk/foreign-travel-advice/<country>.
const countryList = async () => {
  const names = new Map<string, string>([["United Kingdom", "united-kingdom"], ["People's Republic of China", "china"], ["Republic of Ireland", "ireland"], ["United States", "usa"], ["Kingdom of the Netherlands", "netherlands"]]);
  const german = new Map<string, string>(); // the UK's name -> Germany's page number
  const [uk, de] = await Promise.all([get("the UK's list of travel advice", UK), get("Germany's list of travel advice", GERMANY)]);
  if (uk) {
    const { links } = JSON.parse(uk) as { links: { children: { details: { country: { name: string; slug: string; synonyms: string[] } } }[] } };
    for (const { details: { country: c } } of links.children) for (const n of [c.name, ...c.synonyms]) names.set(n, c.slug);
  }
  if (de) {
    const english = new Intl.DisplayNames(["en"], { type: "region" });
    for (const [id, c] of Object.entries((JSON.parse(de) as { response: Record<string, { countryCode?: string }> }).response)) {
      if (!c?.countryCode) continue;
      const name = english.of(c.countryCode) ?? "", slug = OTHER_NAMES[c.countryCode] ?? names.get(name) ?? names.get(name.replace(" & ", " and "));
      if (slug) german.set(slug, id);
    }
  }
  return { names, german };
};

// Each government's advice leaves its own country out, so there the other one decides.
export const readAdvice = async (countries: string[]) => {
  const { german } = await countryList(), advice: Record<string, Advice> = {}, says: Record<string, string[]> = {};
  const all = [...new Set(countries)].filter((c) => /^[a-z-]+$/.test(c));
  const [uk, de] = await Promise.all([
    Promise.all(all.map((c) => (c === "united-kingdom" ? null : get(`UK travel advice for ${c}`, `${UK}/${c}`)))),
    Promise.all(all.map((c) => (german.has(c) ? get(`German travel advice for ${c}`, `${GERMANY}/${german.get(c)}`) : null))),
  ]);
  all.forEach((c, i) => {
    const british = adviceLevel(uk[i] ? (JSON.parse(uk[i]) as { details?: { alert_status?: string[] } }).details?.alert_status : undefined);
    const page = de[i] ? (JSON.parse(de[i]) as { response: Record<string, GermanPage> }).response[german.get(c)!] : undefined, there = germanAdvice(page);
    advice[c] = worst([...(c === "united-kingdom" ? [] : [british]), ...(c === "germany" ? [] : [there.level])]);
    says[c] = there.says;
  });
  return { advice, says };
};

const voyage = (q: Record<string, string>) => `https://en.wikivoyage.org/w/api.php?${new URLSearchParams({ format: "json", ...q })}`;

type Entity = { claims?: Record<string, { rank: string; mainsnak: { datavalue?: { value: unknown } }; qualifiers?: Record<string, unknown> }[]>; labels?: { en?: { value: string } }; sitelinks?: { enwikivoyage?: { title: string } } };
const entities = async (what: string, ids: string[], props: string) => {
  const all: Record<string, Entity> = {}, wanted = [...new Set(ids)];
  for (let i = 0; i < wanted.length; i += 25) {
    const part = wanted.slice(i, i + 25);
    const q = new URLSearchParams({ action: "wbgetentities", format: "json", props, sitefilter: "enwikivoyage", languages: "en", ids: part.join("|") });
    const body = await get(`${what} ${i + 1}-${i + part.length}`, `https://www.wikidata.org/w/api.php?${q}`, { seconds: 40 });
    if (!body) continue;
    const answer = JSON.parse(body) as { entities?: Record<string, Entity> }, missing = cutShort(part, answer);
    if (missing.length) unread.push(`${what}: no answer for ${missing.join(", ")}`);
    Object.assign(all, answer.entities);
  }
  return all;
};
// Countries that no longer hold the place carry an end date.
const claim = (e: Entity | undefined, p: string) => {
  const live = (e?.claims?.[p] ?? []).filter((c) => c.rank !== "deprecated" && !c.qualifiers?.P582);
  return (live.find((c) => c.rank === "preferred") ?? live[0])?.mainsnak.datavalue?.value;
};

const climate = async (name: string, lat: number, lon: number) => {
  // To a tenth of a degree: the record's own squares are about half a degree wide.
  const q = new URLSearchParams({ parameters: "T2M,PRECTOTCORR", community: "AG", latitude: lat.toFixed(1), longitude: lon.toFixed(1), format: "JSON" });
  const body = await get(`climate of ${name}`, `https://power.larc.nasa.gov/api/temporal/climatology/point?${q}`, { keep: true, seconds: 40 });
  if (!body) return null;
  const p = (JSON.parse(body) as { properties: { parameter: Record<string, Record<string, number>> } }).properties.parameter;
  return goodMonths(p.T2M ?? {}, p.PRECTOTCORR ?? {});
};

export type Found = { name: string; url: string; list: string; country: string | null; advice: Advice; good: number[] | null; now: number[]; season: boolean; featured?: string; km?: number };
const page = (title: string) => `https://en.wikivoyage.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;

const judge = async (coming: number[], place: Omit<Found, "advice" | "good" | "now" | "season">, at: { lat: number; lon: number }): Promise<Found> => {
  const good = await climate(place.name, at.lat, at.lon), now = (good ?? []).filter((m) => coming.includes(m));
  return { ...place, advice: "unknown", good, now, season: now.length > 0 && good!.length <= SEASONAL };
};

const places = async (coming: number[]) => {
  const picks: (Pick & { list: string })[] = [], left: string[] = [];
  let listed = 0;
  for (const [list, title] of Object.entries(FEATURED)) {
    const body = await get(`Wikivoyage: ${title}`, voyage({ action: "parse", prop: "wikitext", page: title }), { seconds: 40 });
    if (!body) continue;
    const found = monthPicks((JSON.parse(body) as { parse: { wikitext: { "*": string } } }).parse.wikitext["*"]);
    listed += found.picks.length;
    picks.push(...found.picks.filter((p) => coming.includes(p.month)).map((p) => ({ ...p, list })));
    left.push(...found.unread.map((u) => `${title}, ${u}: no place found in its box`));
  }
  const known = await entities("places on Wikidata", picks.map((p) => p.id), "claims|sitelinks");
  const lands = await entities("countries on Wikidata", picks.flatMap((p) => (claim(known[p.id], "P17") as { id: string } | undefined)?.id ?? []), "labels");
  const found: Found[] = [];
  for (const p of picks) {
    const at = claim(known[p.id], "P625") as { latitude: number; longitude: number } | undefined, land = claim(known[p.id], "P17") as { id: string } | undefined;
    if (known[p.id] && !samePlace(p.name, known[p.id].sitelinks)) left.push(`${p.name}: linked to the entry for ${known[p.id].sitelinks?.enwikivoyage?.title ?? "something with no page there"}`);
    else if (!at) left.push(`${p.name}: no position on Wikidata`);
    else found.push(await judge(coming, { name: p.name, url: page(p.name), list: p.list, country: (land && lands[land.id]?.labels?.en?.value) ?? null, featured: `${p.year}-${String(p.month).padStart(2, "0")}` }, { lat: at.latitude, lon: at.longitude }));
  }
  return { found, left, listed };
};

const routes = async (coming: number[]) => {
  const found: Found[] = [], left: string[] = [], long: string[] = [];
  const pages: { title: string; text: string; list: string }[] = [];
  for (const level of ROUTES) {
    let more: Record<string, string> | undefined = {};
    for (let part = 1; more; part++) {
      const body: string | null = await get(`${level} routes on Wikivoyage, part ${part}`, voyage({ action: "query", generator: "categorymembers", gcmtype: "page", gcmlimit: "50", gcmtitle: `Category:${level} itineraries`, prop: "revisions", rvprop: "content", rvslots: "main", ...more }), { seconds: 40 });
      if (!body) break;
      const j = JSON.parse(body) as { continue?: Record<string, string>; query?: { pages: Record<string, { title: string; revisions?: { slots: { main: { "*": string } } }[] }> } };
      for (const p of Object.values(j.query?.pages ?? {})) {
        const text = p.revisions?.[0]?.slots.main["*"];
        if (text) pages.push({ title: p.title, text, list: level });
      }
      more = j.continue;
    }
  }
  for (const { title, text, list } of pages) {
    const spot = routeSpot(text);
    if (!spot) left.push(title);
    else if (spot.km > LONG) long.push(title);
    else found.push(await judge(coming, { name: title, url: page(title), list, country: null, km: spot.km }, spot));
  }
  return { found, left, long, pages: pages.length };
};

const events = async (coming: number[]) => {
  const query = `SELECT ?e ?eLabel ?month ?countryLabel ?links ?film WHERE {
 VALUES ?month { ${coming.map((m) => `wd:${MONTH_IDS[m - 1]}`).join(" ")} }
 ?e wdt:P2922 ?month ; wikibase:sitelinks ?links . FILTER(?links >= ${KNOWN})
 ?e wdt:P31/wdt:P279* wd:Q132241 .
 BIND(EXISTS { ?e wdt:P31/wdt:P279* wd:Q220505 } AS ?film)
 OPTIONAL { ?e wdt:P17 ?country }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  const body = await get("yearly festivals on Wikidata", `https://query.wikidata.org/sparql?${new URLSearchParams({ format: "json", query })}`, { seconds: 60 });
  return yearlyEvents(body ? (JSON.parse(body) as { results: { bindings: Parameters<typeof yearlyEvents>[0] } }).results.bindings : []);
};

const asked = async () => {
  const all: { start: string; questions: string[] }[] = [];
  for (const start of QUESTIONS) {
    const q = new URLSearchParams({ client: "firefox", hl: READER.language, gl: READER.country.toLowerCase(), q: start });
    const body = await get(`searches starting "${start}"`, `https://suggestqueries.google.com/complete/search?${q}`);
    if (body) all.push({ start, questions: (JSON.parse(body) as [string, string[]])[1].filter((s) => s !== start) });
  }
  return all;
};

const news = async () => {
  const all = new Map<string, ReturnType<typeof newsItems>[number]>();
  for (const about of NEWS) {
    const q = new URLSearchParams({ q: `${about} when:${NEWS_DAYS}d`, hl: `${READER.language}-${READER.country}`, gl: READER.country, ceid: `${READER.country}:${READER.language}` });
    const body = await get(`news about "${about}"`, `https://news.google.com/rss/search?${q}`);
    if (body) for (const n of newsItems(body)) all.set(n.title, n);
  }
  return [...all.values()].sort((a, b) => b.day.localeCompare(a.day));
};

export const gatherTravel = async () => {
  const coming = comingMonths(today);
  const known = countryList();
  const [spots, trips, yearly, questions, headlines] = await Promise.all([places(coming), routes(coming), events(coming), asked(), news()]);
  const slug = (await known).names, slugOf = (c: string | null) => (c ? slug.get(c) : undefined);
  const { advice, says } = await readAdvice([...spots.found, ...yearly.events].flatMap((x) => slugOf(x.country) ?? []));
  for (const f of spots.found) f.advice = advice[slugOf(f.country) ?? ""] ?? "unknown";
  const happening = yearly.events.map((e) => ({ ...e, advice: advice[slugOf(e.country) ?? ""] ?? ("unknown" as Advice) }));
  return { coming, warnings: says, spots, trips, yearly: { ...yearly, events: happening }, questions, news: headlines };
};
