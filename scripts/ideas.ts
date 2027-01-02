// Finds topics worth making in the next weeks: stories, places in season, offbeat places, trips, tips,
// and subjects that need no place: what if, space and technology, how it works, facts, farming, defence, news explained.
//   npm run ideas            gathers candidates into ideas/<today>/found.json
//   npm run ideas -- check   takes in ideas/<day>/shortlist.json where one was written, and checks and ranks the newest list
//   npm run ideas -- start 3 <name>        starts a post from idea 3 of that check, with what the idea says
//   npm run ideas -- made 3 <name>         says that a post that is there already was made from idea 3
//   npm run ideas -- for India, Japan      who they are for: the questions, news and searches read
//   npm run ideas -- about Oman, Japan     the countries they are about, or: about anywhere
//   npm run ideas -- kinds what if, space  the kinds to look for, or: kinds all
//   npm run ideas -- in Hindi, Marathi     the languages of the questions, news and lookups read; English if not chosen
//   npm run ideas -- choice                says what is chosen
// For stories it looks at three places: dates coming up 2 to 6 weeks from now (Wikipedia, "on this day"),
// places looked up far more than usual this week (Wikipedia page views), and today's
// trending searches that are a place (Google Trends); and, for travel, at what travel.ts gathers.
// No account or key needed.
// Asks slowly: Wikipedia answers about 10 page questions a minute, so the first run of a day takes about
// ten minutes, or fifteen with Hindi and Marathi. Anything it could not read is listed and the script
// exits 1; run it again and it asks only for what is missing.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Language, NAMES } from "../src/language";
import { forgetOld, get, putWhole, tellHowFar, today, unread, wikiToday } from "./ask";
import { onPages } from "./countries";
import { anywhere, type Choice, codesIn, inChosen, kindsOf, nameOf, OFFBEAT, pageUrl, sayChoice, searchedIn } from "./country-rules";
import { inLanguage, isSpoken, languagesIn, languagesOf, type Spoken } from "./idea-languages";
import { anniversary, checkShortlist, type DatedEvent, eventsWithPlace, type FeedEvent, FEW, type Idea, lookupJump, missingKinds, missingLanguages, postingDays, rankIdeas, rankJumps, trendTitles } from "./idea-rules";
import { FIRST_KINDS, type IdeaKind, isKind, kindsIn, KNOWLEDGE, nameOfKind, TRAVEL } from "./kinds";
import { gatherKnowledge, sayKnowledge } from "./knowledge";
import { SLUG } from "./mcp-files";
import type { Memory } from "./memory";
import { asListed, cameFrom, listDays, listOf, openMemory, type Refused, takeIn } from "./move-in";
import { aboutDefence, aboutFarming, aboutScience, calledInEnglish, endingOf, notASubject } from "./knowledge-rules";
import { learn, standings } from "./result-rules";
import { readResults, tell } from "./results";
import { startTopic } from "./start-topic";
import { type Found, gatherTravel, readAdvice } from "./travel";
import { MONTHS } from "./travel-rules";
import type { KeptIdea } from "./wizard/types";

const DIR = "ideas";
const TOP_DAYS = 7;
const STEADY_DAYS = [21, 35]; // most-read on both of these days: always popular, so not a jump
const JUMP = 2; // times the usual, to be printed; every one is in found.json
const SHOWN = 25; // of each list, to be printed; every one is in found.json

// Hindi and Marathi Wikipedia are read by far fewer people, so they are measured on their own scale.
const MOST_READ = 100; // pages of a day: further down, a Marathi one has a few dozen readers
const FEW_READERS = 20; // lookups on a usual day; below that, twice as many can be chance

const daysAgo = (n: number) => new Date(Date.parse(wikiToday) - n * 86_400_000).toISOString().slice(0, 10);

type WikiPage = { title: string; description?: string; coordinates?: { lat: number; lon: number }[]; pageviews?: Record<string, number | null> };
type Renamed = { from: string; to: string }[];

// Long answers come in parts; each part adds to the pages already read.
const wiki = async (what: string, titles: string[], prop: string, language: Spoken = "en") => {
  const pages = new Map<string, WikiPage>();
  const renamed = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 50) {
    let more: Record<string, string> | undefined = {};
    while (more) {
      const q = new URLSearchParams({ action: "query", format: "json", redirects: "1", colimit: "max", prop, titles: titles.slice(i, i + 50).join("|"), ...more });
      if (!prop.includes("coordinates")) q.delete("colimit");
      const body = await get(`${what} ${i + 1}-${Math.min(i + 50, titles.length)}`, `https://${language}.wikipedia.org/w/api.php?${q}`);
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

const onTheDays = async () => {
  const all: { date: string; events: FeedEvent[] }[] = [];
  for (const date of postingDays(today)) {
    const body = await get(`events on ${date}`, `https://en.wikipedia.org/api/rest_v1/feed/onthisday/events/${date.slice(5).replace("-", "/")}`);
    if (body) all.push({ date, events: (JSON.parse(body) as { events: FeedEvent[] }).events });
  }
  return all;
};
type Days = Awaited<ReturnType<typeof onTheDays>>;

// With or without a place: most of what happened in space has none on Earth.
const datesAbout = (days: Days, about: (event: string) => boolean): DatedEvent[] =>
  days.flatMap(({ date, events }) => events.filter((e) => about(e.text)).map((e) => ({ date, year: e.year, ...anniversary(e.year, date), text: e.text, places: eventsWithPlace(date, [e]).kept[0]?.places ?? [] })));

const comingDates = async (about: string[], days: Days) => {
  const read = days.map(({ date, events }) => eventsWithPlace(date, events));
  const events = read.flatMap((d) => d.kept), noPlace = read.reduce((n, d) => n + d.noPlace, 0);
  const at = about.length ? await onPages("places of events", events.flatMap((e) => e.places.map((p) => wikipedia(p.name)))) : undefined;
  const { kept, elsewhere, unknown } = inChosen(events, about, (e) => e.places.flatMap((p) => at?.get(wikipedia(p.name))?.countries ?? []));
  return { events: kept, noPlace, elsewhere: elsewhere.length, noCountry: unknown };
};

const mostRead = async (daysBack: number, language: Spoken = "en") => {
  const date = daysAgo(daysBack);
  const body = await get(`most-read pages on ${date}${inLanguage(language)}`, `https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${language}.wikipedia/all-access/${date.replaceAll("-", "/")}`);
  if (!body) return [];
  const { articles } = (JSON.parse(body) as { items: { articles: { article: string }[] }[] }).items[0];
  return articles.filter((a) => !a.article.includes(":")).map((a) => a.article.replaceAll("_", " "));
};

const mostReadPages = async () => {
  const looked = new Set<string>();
  for (let n = 2; n < 2 + TOP_DAYS; n++) for (const title of await mostRead(n)) looked.add(title);
  const [a, b] = [new Set(await mostRead(STEADY_DAYS[0])), new Set(await mostRead(STEADY_DAYS[1]))];
  const asked = [...looked].filter((t) => !(a.has(t) && b.has(t)));
  return { looked: looked.size, steady: looked.size - asked.length, pages: (await wiki("most-read pages, which are places", asked, "coordinates|description")).pages };
};
type MostRead = Awaited<ReturnType<typeof mostReadPages>>;

const jumpsOf = async (what: string, pages: WikiPage[], language: Spoken = "en") => {
  const views = await wiki(what, pages.map((p) => p.title), "pageviews", language), unknown: string[] = [];
  const rows = pages.flatMap((p) => {
    const jump = lookupJump(Object.values(views.find(p.title)?.pageviews ?? {}));
    if (!jump) unknown.push(p.title);
    return jump ? [{ page: p.title, about: p.description ?? "", ...jump }] : [];
  });
  return { ...rankJumps(rows, language === "en" ? FEW : FEW_READERS), unknown };
};

const subjectsLookedUp = async ({ pages }: MostRead) => {
  const noPlace = pages.filter((p) => !p.coordinates && !p.title.includes(":") && p.title !== "Main Page"), asked = noPlace.filter((p) => !notASubject(p.description, p.title));
  const { known, few, unknown } = await jumpsOf("daily views of subjects", asked);
  return { asked: asked.length, leftOut: noPlace.length - asked.length, jumps: known.filter((j) => j.times >= JUMP), sudden: few.filter((j) => j.times >= JUMP), unknown };
};

// What Hindi or Marathi readers looked up more than usual, places and subjects alike. Wikidata says in English what each page is.
const lookedUpIn = async (language: Language) => {
  const top = async (n: number) => (await mostRead(n, language)).slice(0, MOST_READ), looked = new Set<string>(), said = new Map<string, { called: string; about: string }>();
  for (let n = 2; n < 2 + TOP_DAYS; n++) for (const title of await top(n)) looked.add(title);
  const [a, b] = [new Set(await top(STEADY_DAYS[0])), new Set(await top(STEADY_DAYS[1]))], asked = [...looked].filter((t) => !(a.has(t) && b.has(t))), site = `${language}wiki`;
  for (let i = 0; i < asked.length; i += 50) {
    const q = new URLSearchParams({ action: "wbgetentities", format: "json", sites: site, titles: asked.slice(i, i + 50).join("|"), props: "labels|descriptions|sitelinks", languages: "en", sitefilter: site });
    const body = await get(`what pages${inLanguage(language)} are about ${i + 1}-${Math.min(i + 50, asked.length)}`, `https://www.wikidata.org/w/api.php?${q}`);
    if (body) for (const [title, is] of calledInEnglish(JSON.parse(body), site)) said.set(title, is);
  }
  const pages = asked.filter((t) => !notASubject(said.get(t)?.about, said.get(t)?.called)).map((title) => ({ title, description: said.get(title)?.about }));
  const { known, few, unknown } = await jumpsOf(`daily views of pages${inLanguage(language)}`, pages, language);
  const big = (all: typeof known) => all.filter((j) => j.times >= JUMP).map((j) => ({ ...j, called: said.get(j.page)?.called ?? "" }));
  return { language, looked: looked.size, steady: looked.size - asked.length, leftOut: asked.length - pages.length, compared: pages.length - unknown.length, jumps: big(known), unknownBefore: big(few), unknown };
};

const placesLookedUp = async (about: string[], { looked, steady, pages }: MostRead) => {
  const all = pages.filter((p) => p.coordinates);
  const at = about.length ? await onPages("places looked up", all.map((p) => wikipedia(p.title))) : undefined;
  const { kept: places, elsewhere, unknown: noCountry } = inChosen(all, about, (p) => at?.get(wikipedia(p.title))?.countries ?? []);
  const { known, few, unknown } = await jumpsOf("daily views of places", places), named = (all: typeof known) => all.map(({ page, ...j }) => ({ place: page, ...j }));
  return { looked, steady, places: places.length, elsewhere: elsewhere.length, noCountry: noCountry.map((p) => p.title), jumps: named(known), unknownBefore: named(few), unknown };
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
  for (const r of rows.slice(0, SHOWN)) console.log(`  ${r.replace(/\s*\n\s*/g, " ")}`); // some headlines have lines of their own
  if (rows.length > SHOWN) console.log(`  and ${rows.length - SHOWN} more in found.json`);
};
const warned = { none: "", part: "; part of the country has a warning", whole: "", unknown: "; travel advice not known" };

// What a choice of countries leaves out, so that nothing goes unsaid.
const others = (about: string[], elsewhere: number, unknown: string[] | number) => {
  if (!about.length) return "";
  const n = typeof unknown === "number" ? unknown : unknown.length, said = typeof unknown === "number" ? [] : unknown;
  return `; ${elsewhere} are in other countries, ${n} have no country on Wikidata${said.length ? ` (${said.slice(0, 5).join(", ")}${n > 5 ? " and others, in found.json" : ""})` : ""}`;
};

const showTravel = ({ about, ...choice }: Choice, { coming, spots, trips, yearly, questions, news }: Awaited<ReturnType<typeof gatherTravel>>) => {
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
  for (const q of questions) console.log(`  ${q.country}  ${q.start}: ${q.questions.map((s) => endingOf(q.start, s)).join(", ") || "none"}`);
  for (const l of languagesOf(choice)) {
    const of = news.filter((n) => n.language === l);
    console.log(`\nNEWS${inLanguage(l)}, leads only: ${of.length} in two weeks`);
    list(of.map((n) => `${n.day}  ${n.title} (${n.from})`));
  }
};

const showLookups = ({ language, looked, steady, leftOut, compared, jumps, unknownBefore, unknown }: Awaited<ReturnType<typeof lookedUpIn>>) => {
  const row = (j: (typeof jumps)[number]) => `${j.page}${j.called && j.called !== j.page ? ` = ${j.called}` : ""}${j.about ? ` (${j.about})` : ""}: ${j.peak} against ${j.usual}`;
  console.log(`\nLOOKUPS${inLanguage(language)}: ${looked} pages were among a day's ${MOST_READ} most read; ${steady} always are, ${leftOut} are people, shows, matches or lists; of the ${compared} compared, ${jumps.length + unknownBefore.length} at ${JUMP}x usual or more; ${unknown.length} could not be compared`);
  list(jumps.map((j) => `${`${j.times}x`.padStart(7)}  ${row(j)}`));
  console.log(`  ALMOST UNKNOWN BEFORE: ${unknownBefore.length} with fewer than ${FEW_READERS} lookups on a usual day; by lookups on their best day`);
  list(unknownBefore.map((j) => `${String(j.peak).padStart(7)}  ${row(j)}`));
  if (unknown.length) console.log(`  not compared: ${unknown.join(", ")}`);
};

const showStories = (choice: Choice, dates: Awaited<ReturnType<typeof comingDates>>, lookups: Awaited<ReturnType<typeof placesLookedUp>>, trending: Awaited<ReturnType<typeof trendingSearches>>) => {
  const { events, noPlace, elsewhere, noCountry } = dates, { looked, steady, places, jumps, unknownBefore, unknown } = lookups;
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
};

const gather = async (choice: Choice) => {
  const kinds = kindsOf(choice), wants = (...some: IdeaKind[]) => some.some((k) => kinds.includes(k));
  console.log(`${sayChoice(choice)}\n`);
  forgetOld();
  tellHowFar();
  console.log("Reading what people search for, ask and read today");
  // Dates come from another part of Wikipedia with its own limit, so they can be read meanwhile.
  // So do the travel sources. What two kinds need is read once.
  const read = async () => {
    const [days, pages] = await Promise.all([wants("story", "space", "farming", "defence") ? onTheDays() : [], wants("story", "fact") ? mostReadPages() : undefined]);
    const dates = wants("story") ? await comingDates(choice.about, days) : undefined, lookups = wants("story") ? await placesLookedUp(choice.about, pages!) : undefined;
    const subjects = wants("fact") ? await subjectsLookedUp(pages!) : undefined, trending = wants("story", "news") ? await trendingSearches(choice) : undefined;
    return { days, dates, lookups, subjects, trending };
  };
  const reading = read(), others = languagesOf(choice).filter((l) => l !== "en");
  const spoken = Promise.all(wants("story", "fact") ? others.map(lookedUpIn) : []);
  const shared = reading.then(({ days, subjects, trending }) => ({ dates: { space: datesAbout(days, aboutScience), farming: datesAbout(days, aboutFarming), defence: datesAbout(days, aboutDefence) }, looked: [...(subjects?.jumps ?? []), ...(subjects?.sudden ?? [])], trending: trending?.all ?? [] }));
  const [{ dates, lookups, subjects, trending }, travel, knowledge] = await Promise.all([reading, wants(...TRAVEL) ? gatherTravel(choice) : undefined, gatherKnowledge(choice, shared)]), lookedUp = await spoken;

  mkdirSync(join(DIR, today), { recursive: true });
  putWhole(join(DIR, today, "found.json"), JSON.stringify({
    made: today, choice, kinds, events: dates?.events, jumps: lookups?.jumps, unknownBefore: lookups?.unknownBefore, unknown: lookups?.unknown, trending: trending?.all, travel, knowledge, lookedUp, subjectsNotCompared: subjects?.unknown,
    noCountry: { events: dates?.noCountry, lookups: lookups?.noCountry, trending: trending?.noCountry }, unread,
  }, null, 1) + "\n");

  if (dates) showStories(choice, dates, lookups!, trending!);
  lookedUp.forEach(showLookups);
  if (travel) showTravel(choice, travel);
  if (choice.about.length && wants(...KNOWLEDGE)) console.log(`\n${KNOWLEDGE.filter((k) => wants(k)).map(nameOfKind).join(", ")}: these need no place, so they are not narrowed to ${choice.about.map(nameOf).join(", ")}`);
  for (const { title, rows } of sayKnowledge(knowledge, languagesOf(choice))) {
    console.log(`\n${title}`);
    list(rows);
  }
  if (subjects) console.log(`\nOf the pages looked up more and not places, ${subjects.asked} were compared, ${subjects.unknown.length} of them without enough history; ${subjects.leftOut} are people, shows, matches or lists and were left out`);
  console.log(`\nideas: wrote ${join(DIR, today, "found.json")}`);
  if (unread.length) {
    console.error(`ideas: ${unread.length} not read, run again to fill in:\n${unread.map((u) => `  ${u}`).join("\n")}`);
    process.exitCode = 1;
  }
};

// The newest list, after taking in what was written as a file. Its order is that of the numbers.
const newest = (memory: Memory): { latest: string; kept: KeptIdea[]; refused: Refused[] } => {
  const refused = takeIn(memory, "."), latest = listDays(memory)[0];
  if (!latest) throw new Error(["no shortlist yet: write ideas/<date>/shortlist.json", ...refused.map((r) => `${r.title}: ${r.why}`)].join("\n"));
  return { latest, kept: listOf(memory, latest), refused: refused.filter((r) => r.list >= latest) };
};
const learnedKinds = (memory: Memory) => learn(standings(readResults(".", new Date(), memory)).posts, "kind");
const pointsIn = (kinds: ReturnType<typeof learnedKinds>) => Object.fromEntries(kinds.map((k) => [k.name, k.points]));
// An idea by its number in the check.
const numbered = (memory: Memory, number: string) => {
  const { latest, kept } = newest(memory), ideas = new Map(kept.map((k) => [asListed(k), k.id]));
  const idea = /^[1-9]\d*$/.test(number) ? rankIdeas([...ideas.keys()], pointsIn(learnedKinds(memory)))[Number(number) - 1] : undefined;
  if (!idea) throw new Error(`no idea ${number}: there are ${kept.length} in the list of ${latest}. To see their numbers: npm run ideas -- check`);
  if (idea.topic) throw new Error(`"${idea.title}" is already made into topics/${idea.topic}`);
  return { idea, id: ideas.get(idea)!, latest };
};

// Starts a post from an idea by its number in the check, and marks the idea as made into it.
const start = async (memory: Memory, number: string, name: string, kind?: string) => {
  const { idea, id, latest } = numbered(memory, number);
  // A "reel" from the list needs no footage of your own: it is narrated, unless you say otherwise.
  const said = await startTopic(name, kind ?? ("format" in idea && idea.format === "carousel" ? "carousel" : "story"), { idea, list: latest });
  memory.keepPost({ slug: name, idea: id, started: new Date().toISOString() });
  console.log(`\n"${idea.title}" is picked. Its hook, questions and sources are in the file; read each source again before you lean on it.\n${said.trimStart()}`);
};
const made = (memory: Memory, number: string, name: string) => {
  const { idea, id } = numbered(memory, number);
  if (!SLUG.test(name) || ![join("topics", name), join("posted", name)].some((d) => existsSync(d))) throw new Error(`no post called ${name} in topics/ or posted/`);
  const other = memory.idea(memory.post(name)?.idea ?? -1);
  if (other) throw new Error(`${name} was made from "${other.idea.title}"`);
  cameFrom(memory, name, id, new Date().toISOString());
  console.log(`"${idea.title}" was made into ${name}`);
};

// The kinds the list was gathered for. One from before they could be chosen was for the first five.
const kindsFor = (list: string, chosen: Choice): IdeaKind[] => {
  const file = join(DIR, list, "found.json");
  if (!existsSync(file)) return kindsOf(chosen);
  const { kinds } = JSON.parse(readFileSync(file, "utf8")) as { kinds?: unknown };
  if (kinds === undefined) return [...FIRST_KINDS];
  if (!Array.isArray(kinds) || !kinds.length || !kinds.every(isKind)) throw new Error(`${file} does not say which kinds it is for: npm run ideas again`);
  return kinds;
};

const languagesFor = (list: string, chosen: Choice): Spoken[] => {
  const file = join(DIR, list, "found.json");
  if (!existsSync(file)) return languagesOf(chosen);
  const { choice } = JSON.parse(readFileSync(file, "utf8")) as { choice?: { languages?: unknown } }, languages = choice?.languages;
  if (languages === undefined) return ["en"];
  if (!Array.isArray(languages) || !languages.length || !languages.every(isSpoken)) throw new Error(`${file} does not say which languages it is in: npm run ideas again`);
  return languages;
};

const check = async (memory: Memory) => {
  const { latest, kept, refused } = newest(memory), chosen = memory.choices().ideas;
  const ideas = kept.map(asListed), before = memory.ideas().filter((k) => !kept.some((i) => i.id === k.id)).map(asListed);
  const { advice, says } = await readAdvice(ideas.flatMap((i) => ("countries" in i && i.countries) || []));
  const kinds = learnedKinds(memory);
  const { problems, ranked } = checkShortlist(ideas, postingDays(latest), before, { today, advice }, pointsIn(kinds));
  problems.push(...refused.map((r) => `${r.title}: ${r.why}`), ...missingKinds(ideas, kindsFor(latest, chosen)).map((k) => `no ${nameOfKind(k)} idea in this list`), ...missingLanguages(ideas, languagesFor(latest, chosen)).map((l) => `no ${NAMES[l]} idea in this list`), ...unread.map((u) => `not read: ${u}`));
  ranked.forEach((i, n) => {
    const scores = Object.entries(i.scores), kind = i.kind ?? "story";
    const when = i.now.date ?? ("months" in i && i.months?.length ? `go in ${short(i.months)}` : "any time");
    console.log(`${n + 1}. ${i.total}/10${i.learned ? ` ${i.learned > 0 ? "+1" : "-1"} from your results` : ""}  ${nameOfKind(kind)}, ${"format" in i ? i.format : "reel"}${i.language ? `,${inLanguage(i.language)}` : ""}  ${i.title}: "${i.hook}"\n   ${when}, ${i.now.why}\n   ${scores.map(([k, v]) => `${k} ${v}`).join(", ")}, sources ${i.total - scores.reduce((sum, [, v]) => sum + v, 0)}${i.official ? `; official page ${i.official.url}, read ${i.official.checked}` : ""}${i.decision ? `; ${i.decision}` : ""}`);
  });
  console.log(kinds.length ? `YOUR RESULTS  what earlier posts say about each kind:\n${tell(kinds).join("\n")}` : "YOUR RESULTS  none that count yet, so the scores stand alone: npm run results");
  for (const [country, warnings] of Object.entries(says)) if (warnings.length) console.log(`READ  Germany on ${country}:\n${warnings.map((w) => `        ${w}`).join("\n")}`);
  for (const p of problems) console.error(`FAIL  ${p}`);
  console.log(`ideas: ${ranked.length + refused.length} checked, ${problems.length} problems`);
  if (problems.length) process.exitCode = 1;
  else console.log("next  pick one: npm run ideas -- start <number> <name>");
};

const USAGE = "usage: npm run ideas [-- check | start <number> <name> | made <number> <name> | choice | for <countries> | about <countries, or anywhere> | kinds <kinds, or all> | in <languages>], with commas between them";
const choose: Record<string, (said: string) => Partial<Choice>> = {
  for: (said) => ({ for: codesIn(said) }), about: (said) => ({ about: anywhere(said) ? [] : codesIn(said) }), kinds: (said) => ({ kinds: kindsIn(said) }), in: (said) => ({ languages: languagesIn(said) }),
};
(async () => {
  const [mode, ...rest] = process.argv.slice(2), said = rest.join(" ");
  if (mode === "start" && (rest.length < 2 || rest.length > 3)) throw new Error("usage: npm run ideas -- start <number> <name> [story|carousel|reel]");
  if (mode === "made" && rest.length !== 2) throw new Error("usage: npm run ideas -- made <number> <name>");
  const change = mode && said && Object.hasOwn(choose, mode) ? choose[mode](said) : undefined;
  if (mode && !change && !["start", "made"].includes(mode) && (said || !["check", "choice"].includes(mode))) throw new Error(USAGE);
  const memory = openMemory(".", new Date(), console.log);
  try {
    if (change) memory.together(() => memory.choose({ ideas: { ...memory.choices().ideas, ...change } }));
    if (change || mode === "choice") console.log(sayChoice(memory.choices().ideas));
    else if (mode === "start") await start(memory, rest[0], rest[1], rest[2]);
    else if (mode === "made") made(memory, rest[0], rest[1]);
    else if (mode === "check") await check(memory);
    else await gather(memory.choices().ideas);
  } finally {
    memory.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
