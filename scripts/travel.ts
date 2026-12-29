// Gathers travel ideas: places and routes in season one to three months ahead, yearly events,
// and what people ask and read about visas, fares and booking. The rules are in travel-rules.ts.
import { get, today, unread } from "./ask";
import { onPages } from "./countries";
import { type Choice, codeOf, guideName, inChosen, listFor, namedIn, nameOf, newsAbout, pageUrl, questionsFor } from "./country-rules";
import { type Advice, adviceLevel, comingMonths, cutShort, germanAdvice, type GermanPage, goodMonths, MONTH_IDS, monthPicks, newsItems, type Pick, routeSpot, samePlace, worst, yearlyEvents } from "./travel-rules";

export const LANGUAGE = "en"; // of the questions and the news
const NEWS_DAYS = 14;
const FEATURED = { offbeat: "Previously Off the beaten path", known: "Previous Destinations of the month" };
const ROUTES = ["Star", "Guide", "Usable"];
const LONG = 800; // km between the furthest stops: more than one season, so not judged
const SEASONAL = 7; // good months at most, for a place to have a season worth naming
const KNOWN = 3; // languages Wikipedia covers an event in, at least
const ALL_KNOWN = 1; // the same, once the countries are chosen
const PER_COUNTRY = 40; // towns to judge, and as many parks and rural areas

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
const page = (title: string) => pageUrl("en.wikivoyage.org", title);

const judge = async (coming: number[], place: Omit<Found, "advice" | "good" | "now" | "season">, at: { lat: number; lon: number }): Promise<Found> => {
  const good = await climate(place.name, at.lat, at.lon), now = (good ?? []).filter((m) => coming.includes(m));
  return { ...place, advice: "unknown", good, now, season: now.length > 0 && good!.length <= SEASONAL };
};

// The towns, parks and rural areas of a country with at least a usable guide, those most linked to first.
const guides = async (coming: number[], country: string) => {
  const found: Found[] = [], left: string[] = [], from = guideName(country);
  let more = 0;
  for (const kind of ["City articles", "Park articles|Rural area articles"]) {
    const what = `${kind.startsWith("City") ? "towns" : "parks and rural areas"} of ${nameOf(country)}`;
    const search = `deepcat:"${from}" incategory:"Star articles|Guide articles|Usable articles" incategory:"${kind}"`;
    const body = await get(what, voyage({ action: "query", generator: "search", gsrsearch: search, gsrlimit: String(PER_COUNTRY), gsrinfo: "totalhits", prop: "coordinates", colimit: "max" }), { seconds: 40 });
    if (!body) continue;
    const j = JSON.parse(body) as { warnings?: { search?: { "*": string } }; query?: { searchinfo?: { totalhits: number }; pages?: Record<string, { title: string; index: number; coordinates?: { lat: number; lon: number }[] }> } };
    if (j.warnings?.search) unread.push(`${what}: ${j.warnings.search["*"]}`);
    const pages = Object.values(j.query?.pages ?? {}).sort((a, b) => a.index - b.index);
    more += Math.max(0, (j.query?.searchinfo?.totalhits ?? 0) - pages.length);
    const about = await onPages(what, pages.map((p) => page(p.title)));
    for (const p of pages) {
      const at = p.coordinates?.[0];
      if (!at) left.push(`${p.title}: no position on its guide`);
      else found.push(await judge(coming, { name: p.title, url: page(p.title), list: listFor(about.get(page(p.title))?.links), country: nameOf(country) }, at));
    }
  }
  return { found, left, more };
};

const places = async (coming: number[], about: string[]) => {
  const picks: (Pick & { list: string })[] = [], left: string[] = [];
  let listed = 0, elsewhere = 0;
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
    const at = claim(known[p.id], "P625") as { latitude: number; longitude: number } | undefined, land = claim(known[p.id], "P17") as { id: string } | undefined, country = (land && lands[land.id]?.labels?.en?.value) ?? null;
    if (known[p.id] && !samePlace(p.name, known[p.id].sitelinks)) left.push(`${p.name}: linked to the entry for ${known[p.id].sitelinks?.enwikivoyage?.title ?? "something with no page there"}`);
    else if (!at) left.push(`${p.name}: no position on Wikidata`);
    else if (about.length && country && !about.includes(codeOf(country) ?? "")) elsewhere++;
    else if (about.length && !country) left.push(`${p.name}: no country on Wikidata`);
    else found.push(await judge(coming, { name: p.name, url: page(p.name), list: p.list, country, featured: `${p.year}-${String(p.month).padStart(2, "0")}` }, { lat: at.latitude, lon: at.longitude }));
  }
  const all = await Promise.all(about.map((c) => guides(coming, c))), featured = new Set(found.map((f) => f.name));
  for (const g of all) found.push(...g.found.filter((f) => !featured.has(f.name)));
  return { found, left: [...left, ...all.flatMap((g) => g.left)], listed, elsewhere, more: all.reduce((sum, g) => sum + g.more, 0) };
};

const routes = async (coming: number[], about: string[]) => {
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
  const where = about.length ? await onPages("routes", pages.map((p) => page(p.title))) : undefined;
  const countries = (p: { title: string; text: string }) => {
    const known = where?.get(page(p.title))?.countries ?? [];
    return known.length ? known : namedIn(p.text, about);
  };
  const { kept, elsewhere, unknown } = inChosen(pages, about, countries);
  for (const { title, text, list } of kept) {
    const spot = routeSpot(text);
    if (!spot) left.push(title);
    else if (spot.km > LONG) long.push(title);
    else found.push(await judge(coming, { name: title, url: page(title), list, country: countries({ title, text }).map(nameOf).join(", ") || null, km: spot.km }, spot));
  }
  return { found, left, long, pages: pages.length, elsewhere: elsewhere.length, noCountry: unknown.map((p) => p.title) };
};

const events = async (coming: number[], about: string[]) => {
  const query = `SELECT ?e ?eLabel ?month ?countryLabel ?links ?film WHERE {
 VALUES ?month { ${coming.map((m) => `wd:${MONTH_IDS[m - 1]}`).join(" ")} }
 ?e wdt:P2922 ?month ; wikibase:sitelinks ?links . FILTER(?links >= ${about.length ? ALL_KNOWN : KNOWN})
 ?e wdt:P31/wdt:P279* wd:Q132241 .
 BIND(EXISTS { ?e wdt:P31/wdt:P279* wd:Q220505 } AS ?film)
 OPTIONAL { ?e wdt:P17 ?country }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  const body = await get("yearly festivals on Wikidata", `https://query.wikidata.org/sparql?${new URLSearchParams({ format: "json", query })}`, { seconds: 60 });
  const all = yearlyEvents(body ? (JSON.parse(body) as { results: { bindings: Parameters<typeof yearlyEvents>[0] } }).results.bindings : []);
  const { kept, elsewhere, unknown } = inChosen(all.events, about, (e) => [codeOf(e.country) ?? []].flat());
  return { ...all, events: kept, elsewhere: elsewhere.length, noCountry: all.noCountry + unknown.length };
};

// What Google suggests after each start.
export const askedAfter = async (starts: { start: string; country: string }[]) => {
  const all: { start: string; country: string; questions: string[] }[] = [];
  for (const { start, country } of starts) {
    const q = new URLSearchParams({ client: "firefox", hl: LANGUAGE, gl: country.toLowerCase(), q: start });
    const body = await get(`searches in ${nameOf(country)} starting "${start}"`, `https://suggestqueries.google.com/complete/search?${q}`);
    if (body) all.push({ start, country, questions: (JSON.parse(body) as [string, string[]])[1].filter((s) => s !== start) });
  }
  return all;
};

export const newsOn = async (subjects: { about: string; country: string }[]) => {
  const all = new Map<string, ReturnType<typeof newsItems>[number]>();
  for (const { about, country } of subjects) {
    // Where there is no edition in English, Google answers with the American one.
    const q = new URLSearchParams({ q: `${about} when:${NEWS_DAYS}d`, hl: `${LANGUAGE}-${country}`, gl: country, ceid: `${country}:${LANGUAGE}` });
    const body = await get(`news about "${about}"`, `https://news.google.com/rss/search?${q}`);
    if (body) for (const n of newsItems(body)) all.set(n.title, n);
  }
  return [...all.values()].sort((a, b) => b.day.localeCompare(a.day));
};

export const gatherTravel = async (choice: Choice) => {
  const coming = comingMonths(today);
  const known = countryList();
  const [spots, trips, yearly, questions, headlines] = await Promise.all([places(coming, choice.about), routes(coming, choice.about), events(coming, choice.about), askedAfter(questionsFor(choice)), newsOn(newsAbout(choice))]);
  const slug = (await known).names, slugOf = (c: string | null) => (c ? (slug.get(c) ?? slug.get(nameOf(codeOf(c) ?? "")) ?? OTHER_NAMES[codeOf(c) ?? ""]) : undefined);
  const { advice, says } = await readAdvice([...spots.found, ...yearly.events].flatMap((x) => slugOf(x.country) ?? []));
  for (const f of spots.found) f.advice = advice[slugOf(f.country) ?? ""] ?? "unknown";
  const happening = yearly.events.map((e) => ({ ...e, advice: advice[slugOf(e.country) ?? ""] ?? ("unknown" as Advice) }));
  return { coming, warnings: says, spots, trips, yearly: { ...yearly, events: happening }, questions, news: headlines };
};
