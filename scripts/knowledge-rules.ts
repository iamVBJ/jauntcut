// Reading the sources for ideas that need no place: what if, space, how it works, facts, farming, defence, news.
// No network here; see knowledge.ts.
import { plain } from "./idea-rules";

// What people type into Google after these words. Leads only: a question is not yet a fact.
export const STARTS = {
  whatif: ["what if the", "what if earth", "what if the moon", "what if the sun", "what if humans", "what if there was no", "what would happen if"],
  how: ["how does", "how do", "how is", "why do", "why does", "why is the", "what happens when"],
  fact: ["is it true that", "how big is", "how old is", "who invented", "what is the largest", "what is the oldest"],
  farming: ["why do farmers", "how do farmers", "what if farmers", "which crop", "how is rice", "how is coffee", "how is saffron", "how does organic farming"],
  defence: ["how does a submarine", "how does an aircraft carrier", "how does a fighter jet", "how do missiles", "how do tanks", "how does radar", "how does a drone", "why do soldiers", "what is the fastest missile"],
} as const;

// "what if the" also finds "what if there": cut there it would read "re was no moon".
export const endingOf = (start: string, question: string) => (question.startsWith(`${start} `) ? question.slice(start.length + 1) : question);

// What to look for in two weeks of news.
export const NEWS_ON = { farming: 'agriculture OR farmers OR crops OR harvest', defence: 'army OR navy OR "air force" OR missile OR "ministry of defence"' } as const;

const DAY = /^\d{4}-\d\d-\d\d/;
export type Launch = { day: string; name: string; sure: boolean };
type LaunchRow = { name: string; net: string; net_precision: { name: string } | null; status: { abbrev: string } | null };
// A launch known only to its month is listed at the month's last day, which is not a date to plan for.
export const launchesIn = (rows: LaunchRow[], days: string[]) => {
  const dated = rows.filter((r) => DAY.test(r.net) && /^(second|minute|hour|day)$/i.test(r.net_precision?.name ?? ""));
  const launches: Launch[] = dated.map((r) => ({ day: r.net.slice(0, 10), name: r.name, sure: r.status?.abbrev === "Go" })).filter((l) => days.includes(l.day)).sort((a, b) => a.day.localeCompare(b.day));
  return { launches, noDay: rows.length - dated.length, outside: dated.length - launches.length };
};

const MOON = 384_400 / 149_597_870.7; // the Moon's distance, in distances to the Sun
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
export const flybysIn = ({ fields, data }: { count: number | string; fields?: string[]; data?: string[][] }) => {
  if (!data?.length) return [];
  const [des, cd, dist] = ["des", "cd", "dist"].map((f) => {
    const at = fields?.indexOf(f) ?? -1;
    if (at < 0) throw new Error(`the list of asteroids has no "${f}" any more`);
    return at;
  });
  return data.map((row) => {
    const [year, month, d] = row[cd].slice(0, 11).split("-");
    return { name: row[des], day: `${year}-${String(MONTHS.indexOf(month) + 1).padStart(2, "0")}-${d}`, moons: Math.round((Number(row[dist]) / MOON) * 10) / 10 };
  });
};

const words = (html: string) => plain(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&nbsp;/g, " ")).replace(/\s+/g, " ");
type Link = { content_urls: { desktop: { page: string } } };
// Wikipedia's page of the day: what its editors chose from the news, and "did you know".
export const todaysPage = ({ news = [], dyk = [] }: { news?: { story: string; links: Link[] }[]; dyk?: { text: string }[] }) => ({
  news: news.map((n) => ({ text: words(n.story), pages: n.links.map((l) => l.content_urls.desktop.page) })),
  facts: dyk.map((d) => words(d.text).replace(/^(…|\.\.\.)\s*/, "")),
});

export const feedItems = (xml: string) =>
  [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = (name: string) => (item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "").replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1"), at = Date.parse(tag("pubDate"));
    return { title: words(tag("title")), day: Number.isNaN(at) ? "" : new Date(at).toISOString().slice(0, 10), url: tag("link").trim() };
  });

const SCIENCE = /\b(space(craft|flight|walk| shuttle| station| probe| telescope)|(?<!via )satellites?|astronauts?|cosmonauts?|orbits?|orbiting|(on|to|around) the moon|lunar|mars|venus|jupiter|saturn|uranus|neptune|pluto|comets?|asteroids?|meteor(ite)?s?|eclipse|telescope|nasa|rockets?(?! (attack|fire|artillery|strike))|invent(s|ed|ion|or)|(?<!letters )patent(s|ed)?|discover(s|ed|y)|vaccines?|scientists?|physicists?|chemists?|astronomers?|computers?|internet|telephone|television is|first (flight|powered)|dna|cloned)\b/i;
export const aboutScience = (event: string) => SCIENCE.test(event);
const FARMING = /\b(agricultur\w*|farm(s|ers?|ing|land)?|crops?|harvests?|famines?|droughts?|wheat|rice|maize|potato(es)?|cotton|sugar ?cane|tractors?|livestock|cattle|irrigation|locusts?|plantations?|fertili[sz]ers?|pesticides?)\b/i;
export const aboutFarming = (event: string) => FARMING.test(event);
const DEFENCE = /\b(submarines?|aircraft carriers?|warships?|battleships?|frigates?|destroyers?|(fighter|stealth) (jets?|aircraft|planes?)|bombers?|(first|battle|enemy|armou?red) tanks?|missiles?|radar|torpedo(es)?|navy|naval|air force|(?<!salvation )army|battle of|siege of|(atomic|nuclear|hydrogen) (bombs?|weapons?|tests?))\b/i;
export const aboutDefence = (event: string) => DEFENCE.test(event);

// What Wikidata calls a Hindi or Marathi page in English, by the page's own title. One it doesn't have is not in here.
type Entity = { labels?: { en?: { value: string } }; descriptions?: { en?: { value: string } }; sitelinks?: Record<string, { title: string }> };
export const calledInEnglish = ({ entities = {} }: { entities?: Record<string, Entity> }, site: string) =>
  new Map(Object.values(entities).flatMap((e) => (e.sitelinks?.[site] ? [[e.sitelinks[site].title, { called: e.labels?.en?.value ?? "", about: e.descriptions?.en?.value ?? "" }] as const] : [])));

// Read off a page's own short description. One that has none stays in: that is not known to be a person or a show.
const NOT = /\((born|died|\d{3,4}\s*[–-])|\b(actor|actress|singer|rapper|musician|politician|cricketer|footballer|wrestler|boxer|player|racing driver|businessman|businesswoman|entrepreneur|comedian|youtuber|influencer|director|producer|author|fashion model|sportsperson|criminal|murderer|president of|prime minister of|film|movie|television|tv|(?<!mathematical )series|sitcom|(?<!(rainy|dry|wet|monsoon|growing|hurricane|cyclone) )season|episode|album|song|single(?!-)|(?<!(frequency|energy|spectral) )band|soundtrack|video game|anime|manga|novel|comics|franchise|streaming|tournament|championship|league|(?<!menstrual )cup|football|cricket|basketball|wrestling|olympics|sports|draft|(topics|page) (referred|that)|wikimedia|list of|lists? of|websites?|social media)\b/i;
const NOT_TITLE = /^(lists? of|personal life of)\b|^\d{4} in\b/i;
export const notASubject = (description?: string, title = "") => NOT_TITLE.test(title) || (!!description && NOT.test(description));
