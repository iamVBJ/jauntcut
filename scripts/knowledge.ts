// Asks public sources for ideas that need no place: what if, space and technology, how it works,
// facts, farming, defence, news explained. All of it is leads: read the pages behind one before it goes in a shortlist.
import { get, today, wikiToday } from "./ask";
import { type Choice, kindsOf, nameOf } from "./country-rules";
import { editionsFor, headlinesUrl, inLanguage, languagesOf, NEWS_IN, type Spoken, STARTS_IN } from "./idea-languages";
import { type DatedEvent, postingDays } from "./idea-rules";
import { endingOf, feedItems, flybysIn, launchesIn, NEWS_ON, STARTS, todaysPage } from "./knowledge-rules";
import { askedAfter, newsOn } from "./travel";
import { newsItems } from "./travel-rules";

const NEAR = "5LD"; // how close an asteroid passes: five times as far as the Moon
const FEEDS: [topic: string, kind: "space" | "news"][] = [["SCIENCE", "space"], ["TECHNOLOGY", "space"], ["WORLD", "news"], ["NATION", "news"]];

const json = async <T,>(what: string, url: string) => {
  const body = await get(what, url);
  return body ? (JSON.parse(body) as T) : undefined;
};

const suggested = (kind: keyof typeof STARTS, choice: Choice) =>
  askedAfter(languagesOf(choice).flatMap((language) => choice.for.flatMap((country) => (language === "en" ? STARTS : STARTS_IN[language])[kind].map((start) => ({ start, country, language })))));

// Farming and defence: what people ask, two weeks of news, and dates coming up.
const subject = async (kind: keyof typeof NEWS_ON, choice: Choice) => {
  const [questions, news] = await Promise.all([suggested(kind, choice), newsOn(languagesOf(choice).flatMap((language) => editionsFor(choice.for, language).map((country) => ({ about: (language === "en" ? NEWS_ON : NEWS_IN[language])[kind], country, language }))))]);
  return { questions, news };
};

const headlines = async (kind: "space" | "news", choice: Choice) => {
  const all = new Map<string, ReturnType<typeof newsItems>[number] & { topic: string; language: Spoken }>();
  for (const [topic, of] of FEEDS) {
    if (of !== kind) continue;
    for (const language of languagesOf(choice)) for (const country of editionsFor(choice.for, language)) {
      const body = await get(`${topic.toLowerCase()} headlines in ${nameOf(country)}${inLanguage(language)}`, headlinesUrl(topic, country, language));
      if (body) for (const n of newsItems(body)) all.set(n.title, { ...n, topic: topic.toLowerCase(), language });
    }
  }
  return [...all.values()];
};

const inSpace = async (choice: Choice) => {
  const days = postingDays(today), [from, to] = [days[0], days.at(-1)!];
  const [flights, rocks, nasa, news] = await Promise.all([
    json<{ count: number; results: Parameters<typeof launchesIn>[0] }>("rocket launches", `https://ll.thespacedevs.com/2.3.0/launches/upcoming/?${new URLSearchParams({ limit: "100", mode: "list", net__gte: `${from}T00:00:00Z`, net__lte: `${to}T23:59:59Z` })}`),
    json<Parameters<typeof flybysIn>[0]>("asteroids passing by", `https://ssd-api.jpl.nasa.gov/cad.api?${new URLSearchParams({ "date-min": from, "date-max": to, "dist-max": NEAR, sort: "dist" })}`),
    get("news from NASA", "https://www.nasa.gov/feed/"),
    headlines("space", choice),
  ]);
  return { ...launchesIn(flights?.results ?? [], days), more: (flights?.count ?? 0) - (flights?.results.length ?? 0), flybys: rocks ? flybysIn(rocks) : [], nasa: nasa ? feedItems(nasa) : [], news };
};

export type LookedUp = { page: string; about: string; peak: number; usual: number; times: number };
export type Given = { dates: Record<"space" | "farming" | "defence", DatedEvent[]>; looked: LookedUp[]; trending: { country: string; search: string; size: string; news: string }[] };

// `later`: what ideas.ts reads for the other kinds too. It is slow, so the rest is read meanwhile.
export const gatherKnowledge = async (choice: Choice, later: Promise<Given>) => {
  const kinds = kindsOf(choice), wants = (k: (typeof kinds)[number]) => kinds.includes(k);
  const [given, whatif, how, fact, space, farming, defence, page, news, hindi] = await Promise.all([
    later,
    wants("whatif") ? suggested("whatif", choice) : undefined,
    wants("how") ? suggested("how", choice) : undefined,
    wants("fact") ? suggested("fact", choice) : undefined,
    wants("space") ? inSpace(choice) : undefined,
    wants("farming") ? subject("farming", choice) : undefined,
    wants("defence") ? subject("defence", choice) : undefined,
    wants("news") || wants("fact") ? json<Parameters<typeof todaysPage>[0]>("Wikipedia's page of the day", `https://en.wikipedia.org/api/rest_v1/feed/featured/${wikiToday.replaceAll("-", "/")}`) : undefined,
    wants("news") ? headlines("news", choice) : undefined,
    // Marathi Wikipedia has no such list.
    wants("fact") && languagesOf(choice).includes("hi") ? json<Parameters<typeof todaysPage>[0]>("Hindi Wikipedia's page of the day", `https://hi.wikipedia.org/api/rest_v1/feed/featured/${wikiToday.replaceAll("-", "/")}`) : undefined,
  ]);
  const day = page && todaysPage(page);
  return {
    ...(whatif && { whatif }), ...(how && { how }),
    ...(fact && { fact: { questions: fact, lookedUp: given.looked, didYouKnow: day?.facts ?? [], ...(hindi && { didYouKnowInHindi: todaysPage(hindi).facts }) } }),
    ...(space && { space: { ...space, dates: given.dates.space } }),
    ...(farming && { farming: { ...farming, dates: given.dates.farming } }),
    ...(defence && { defence: { ...defence, dates: given.dates.defence } }),
    ...(news && { news: { chosen: day?.news ?? [], headlines: news, searches: given.trending } }),
  };
};

// ---- what is printed; the rest is in found.json ----
type Sections = { title: string; rows: string[] }[];
// Each language has headlines of its own: only the first of a list are printed, and one would push the other out.
export const sayKnowledge = (k: Awaited<ReturnType<typeof gatherKnowledge>>, languages: Spoken[]): Sections => {
  const asked = (all: Awaited<ReturnType<typeof suggested>>) => all.map((q) => `${q.country}  ${q.start}: ${q.questions.map((s) => endingOf(q.start, s)).join(", ") || "none"}`);
  const { space, fact, news } = k, titles = (all: { title: string; from?: string; day: string }[]) => all.map((n) => `${n.day}  ${n.title}${n.from ? ` (${n.from})` : ""}`);
  const heads = (what: string, all: { title: string; from: string; day: string; language: Spoken }[]) => languages.map((l) => {
    const of = all.filter((n) => n.language === l);
    return { title: `${what}HEADLINES${inLanguage(l)}, leads only: ${of.length}`, rows: titles(of) };
  });
  const dated = (what: string, all: DatedEvent[]) => ({ title: `${what} DATES: ${all.length}, ${all.filter((e) => e.round).length} of them round anniversaries, shown first`, rows: [...all].sort((a, b) => Number(b.round) - Number(a.round)).map((e) => `${e.date}  ${String(e.years).padStart(4)} years  ${e.text}`) });
  return [
    ...(k.whatif ? [{ title: "WHAT IF, as people type it into Google", rows: asked(k.whatif) }] : []),
    ...(k.how ? [{ title: "HOW IT WORKS, as people type it into Google", rows: asked(k.how) }] : []),
    ...(fact ? [
      { title: "FACTS people ask Google about", rows: asked(fact.questions) },
      { title: `SUBJECTS looked up far more than usual: ${fact.lookedUp.length}`, rows: fact.lookedUp.map((j) => `${`${j.times}x`.padStart(7)}  ${j.page}${j.about ? ` (${j.about})` : ""}: ${j.peak} against ${j.usual}`) },
      { title: `DID YOU KNOW, on Wikipedia today: ${fact.didYouKnow.length}`, rows: fact.didYouKnow },
      ...(fact.didYouKnowInHindi ? [{ title: `DID YOU KNOW in Hindi, on Wikipedia today: ${fact.didYouKnowInHindi.length}`, rows: fact.didYouKnowInHindi }] : []),
    ] : []),
    ...(space ? [
      { title: `LAUNCHES: ${space.launches.length} on a known day; ${space.noDay} known only to the month or later${space.outside ? `, ${space.outside} on other days` : ""}${space.more ? `, ${space.more} more not read` : ""}`, rows: space.launches.map((l) => `${l.day}  ${l.name}${l.sure ? "" : " (not sure yet)"}`) },
      { title: `ASTEROIDS passing within five times the Moon's distance: ${space.flybys.length}`, rows: space.flybys.map((f) => `${f.day}  ${f.name}, ${f.moons} times as far as the Moon`) },
      dated("SCIENCE", space.dates),
      { title: `NASA: ${space.nasa.length} news items`, rows: titles(space.nasa) },
      ...heads("SCIENCE AND TECHNOLOGY ", space.news),
    ] : []),
    ...([["FARMING", k.farming], ["DEFENCE", k.defence]] as const).flatMap(([what, found]) => (found ? [
      { title: `${what}, as people type it into Google`, rows: asked(found.questions) },
      dated(what, found.dates),
      ...heads(`${what} `, found.news),
    ] : [])),
    ...(news ? [
      { title: `IN THE NEWS, as Wikipedia's editors chose it: ${news.chosen.length}`, rows: news.chosen.map((n) => n.text) },
      { title: `SEARCHES trending now: ${news.searches.length}`, rows: news.searches.map((t) => `${t.country}  ${t.search} (${t.size}): ${t.news}`) },
      ...heads("", news.headlines),
    ] : []),
  ];
};
