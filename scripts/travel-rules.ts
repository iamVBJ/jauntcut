// How travel ideas are read and judged: which months count as good, where a route is, which
// yearly events come up, and what a travel warning means. No network here; see travel.ts.
import { plain } from "./idea-rules";

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

// Far enough ahead to book, near enough to matter now.
export const comingMonths = (today: string, from = 1, to = 3) =>
  Array.from({ length: to - from + 1 }, (_, i) => ((Number(today.slice(5, 7)) - 1 + from + i) % 12) + 1);

// Wikivoyage's lists of featured places: a heading for each year, a box for each month.
export type Pick = { year: number; month: number; name: string; id: string };
export const monthPicks = (page: string) => {
  const picks: Pick[] = [], unread: string[] = [];
  let year = 0;
  const parts = page.split(new RegExp(`(={2,4}\\s*\\d{4}\\s*={2,4}|'''(?:${MONTHS.join("|")})''')`));
  parts.forEach((part, i) => {
    if (part.startsWith("=") && i % 2) year = Number(part.match(/\d{4}/)![0]);
    if (!part.startsWith("'''") || !(i % 2)) return;
    const month = part.replaceAll("'", ""), box = parts[i + 1];
    const name = box.match(/name\s*=\s*\[\[([^\]|]+)/)?.[1], id = box.match(/wikidata\s*=\s*(Q\d+)/)?.[1];
    if (name && id) picks.push({ year, month: MONTHS.indexOf(month) + 1, name, id });
    else unread.push(`${month} ${year}`);
  });
  return { picks, unread };
};

// Wikivoyage's lists sometimes link a place to another place's Wikidata entry.
export const samePlace = (name: string, sitelinks: { enwikivoyage?: { title: string } } | undefined) => sitelinks?.enwikivoyage?.title === name;

// Wikidata shortens an answer that is too large, and still calls it a success.
export const cutShort = (asked: string[], answer: { entities?: Record<string, object> }) =>
  asked.filter((id) => !answer.entities?.[id] || "missing" in answer.entities[id]);

// Average temperature and rain a day, by month, from NASA's 25-year record. The daily highs in
// that record are the highest of the period, not a usual day, so they are not used.
const [COOLEST, WARMEST, WETTEST] = [15, 28, 90]; // degrees, degrees, mm of rain in the month
export const goodMonths = (temperature: Record<string, number>, rain: Record<string, number>) => {
  const good: number[] = [];
  for (const [i, name] of MONTHS.entries()) {
    const key = name.slice(0, 3).toUpperCase(), t = temperature[key], r = rain[key];
    if (t === undefined || r === undefined || t <= -999 || r < 0) return null; // -999 is NASA's "no reading"
    if (t >= COOLEST && t <= WARMEST && r * DAYS[i] < WETTEST) good.push(i + 1);
  }
  return good;
};

const RAD = Math.PI / 180;
type Spot = { lat: number; lon: number };
const apart = (a: Spot, b: Spot) => {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
};

// The middle of a route's stops, found on the globe so that a route over the date line works.
export const routeSpot = (page: string) => {
  const stops = [...page.matchAll(/\|\s*lat\s*=\s*(-?\d+(?:\.\d+)?)\s*\|\s*long\s*=\s*(-?\d+(?:\.\d+)?)/g)].map((m) => ({ lat: Number(m[1]), lon: Number(m[2]) }));
  let [x, y, z, km] = [0, 0, 0, 0];
  for (const s of stops) {
    x += Math.cos(s.lat * RAD) * Math.cos(s.lon * RAD);
    y += Math.cos(s.lat * RAD) * Math.sin(s.lon * RAD);
    z += Math.sin(s.lat * RAD);
    for (const t of stops) km = Math.max(km, apart(s, t));
  }
  if (km < 0.5) return null; // no stops, or one: that does not say where a route runs
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD, km: Math.round(km), stops: stops.length };
};

// Wikidata's own numbers for the months.
export const MONTH_IDS = ["Q108", "Q109", "Q110", "Q118", "Q119", "Q120", "Q121", "Q122", "Q123", "Q124", "Q125", "Q126"];
export type YearlyEvent = { id: string; name: string; months: number[]; country: string; known: number };
export const yearlyEvents = (rows: Record<string, { value: string } | undefined>[]) => {
  const all = new Map<string, YearlyEvent & { film: boolean }>();
  for (const r of rows) {
    const id = r.e!.value.split("/").pop()!, month = MONTH_IDS.indexOf(r.month!.value.split("/").pop()!) + 1;
    const e = all.get(id) ?? { id, name: r.eLabel?.value ?? id, months: [], country: r.countryLabel?.value ?? "", known: Number(r.links!.value), film: r.film?.value === "true" };
    if (!e.months.includes(month)) e.months.push(month);
    all.set(id, e);
  }
  const found = [...all.values()], travel = found.filter((e) => !e.film);
  return {
    events: travel.filter((e) => e.country).sort((a, b) => b.known - a.known).map(({ film: _, ...e }) => e),
    film: found.length - travel.length,
    noCountry: travel.filter((e) => !e.country).length,
  };
};

export const newsItems = (xml: string) =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => {
    const tag = (name: string) => plain(item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))?.[1] ?? "");
    const from = tag("source"), title = tag("title"), at = Date.parse(tag("pubDate"));
    return { title: title.endsWith(` - ${from}`) ? title.slice(0, -from.length - 3) : title, from, day: Number.isNaN(at) ? "" : new Date(at).toISOString().slice(0, 10), url: tag("link") };
  });

// Travel advice of two governments, as one of them can miss a danger the other names.
export type Advice = "none" | "part" | "whole" | "unknown";
// The UK's says it in fixed terms.
export const adviceLevel = (alerts: string[] | undefined): Advice => {
  if (!alerts || alerts.some((a) => !/^avoid_all_(but_essential_)?travel_to_(parts|whole_country)$/.test(a))) return "unknown";
  if (alerts.some((a) => a.endsWith("whole_country"))) return "whole";
  return alerts.length ? "part" : "none";
};

// Germany's flags mark only its formal warnings. Regions it advises against are in the text.
export type GermanPage = { warning: boolean; partialWarning: boolean; situationWarning: boolean; situationPartWarning: boolean; content: string };
export const germanAdvice = (page: GermanPage | undefined): { level: Advice; says: string[] } => {
  const text = plain((page?.content ?? "").replace(/<\/(p|li|h\d|div)>|<br[^>]*>/g, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " "));
  if (!page || !text) return { level: "unknown", says: [] };
  const lines = text.split(/\n|(?<=[.!])\s/).map((s) => s.replace(/\s+/g, " ").trim());
  const says = [...new Set(lines.filter((s) => /\b(Reisen?|Aufenthalten?)\b/.test(s) && /\b(abgeraten|gewarnt)\b/.test(s)))];
  const level = page.warning || page.situationWarning ? "whole" : page.partialWarning || page.situationPartWarning || says.length ? "part" : "none";
  return { level, says };
};

export const worst = (levels: Advice[]): Advice => (["whole", "unknown", "part", "none"] as const).find((l) => levels.includes(l)) ?? "unknown";
