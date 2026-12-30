// Which countries ideas are for and about: reading their names, and what to ask for them.
// No network here; see ideas.ts and travel.ts.
import { NAMES } from "../src/language";
import { countryIn, editionsFor, isSpoken, languagesOf, type Spoken, TRIPS_IN } from "./idea-languages";
import { type IdeaKind, isKind, KINDS, nameOfKind } from "./kinds";

export type Choice = { for: string[]; about: string[]; kinds?: IdeaKind[]; languages?: Spoken[] }; // two-letter codes; no `about`: anywhere; no `kinds`: all; no `languages`: English
export const kindsOf = (c: Choice): IdeaKind[] => c.kinds ?? [...KINDS];
export const USUAL: Choice = { for: ["IN"], about: [] };

// Where people write another name than the standard list does. The first is the one shown.
const OTHERWISE: Record<string, string[]> = {
  US: ["USA", "United States of America", "America"], GB: ["UK", "Great Britain", "Britain"], AE: ["UAE"], TR: ["Turkey"], CI: ["Ivory Coast"], CD: ["DR Congo", "Democratic Republic of the Congo"], CG: ["Republic of the Congo"],
  MM: ["Myanmar", "Burma"], HK: ["Hong Kong"], MO: ["Macau", "Macao"], PS: ["Palestine", "State of Palestine"], CZ: ["Czechia", "Czech Republic"], NL: ["Netherlands", "Holland", "Kingdom of the Netherlands"], DK: ["Denmark", "Kingdom of Denmark"],
  CN: ["China", "People's Republic of China"], IE: ["Ireland", "Republic of Ireland"], TL: ["Timor-Leste", "East Timor"], FM: ["Micronesia", "Federated States of Micronesia"], CV: ["Cape Verde", "Cabo Verde"], SZ: ["Eswatini", "Swaziland"], MK: ["North Macedonia", "Macedonia"], VA: ["Vatican City", "Vatican"], VC: ["Saint Vincent and the Grenadines"], VI: ["US Virgin Islands", "United States Virgin Islands"], AX: ["Åland"],
};
const NOT_COUNTRIES = ["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ"];
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("&", " and ").replace(/['’.]/g, "").replace(/[^a-z]+/g, " ").trim().replace(/^the /, "").replace(/\bst\b/g, "saint");

const names = new Map<string, string>(), codes = new Map<string, string>(); // code -> name shown, name -> code
const english = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }), LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
for (const code of LETTERS.flatMap((a) => LETTERS.map((b) => a + b))) {
  const standard = english.of(code);
  // Codes of countries that are gone stand for the one that followed.
  if (!standard || NOT_COUNTRIES.includes(code) || new Intl.Locale(`und-${code}`).region !== code) continue;
  const all = [...(OTHERWISE[code] ?? []), standard];
  names.set(code, all[0]);
  for (const n of all) codes.set(plain(n), code);
}

export const nameOf = (code: string) => names.get(code) ?? code;
export const codeOf = (said: string): string | undefined => codes.get(plain(said)) ?? (names.has(said.trim()) ? said.trim() : undefined);

export const codesIn = (list: string): string[] => {
  const said = list.split(",").map((s) => s.trim()).filter(Boolean), wrong = said.filter((s) => !codeOf(s));
  if (wrong.length) throw new Error(`not a country I know: ${wrong.map((w) => `"${w}"`).join(", ")}. Write English names with commas between them, like: Japan, Sri Lanka`);
  if (!said.length) throw new Error("name at least one country");
  return [...new Set(said.map((s) => codeOf(s)!))];
};
export const anywhere = (said: string) => /^anywhere$/i.test(said.trim());

export const isChoice = (c: unknown): c is Choice => {
  const known = (l: unknown): l is string[] => Array.isArray(l) && l.every((x) => typeof x === "string" && names.has(x));
  const { for: whom, about, kinds, languages } = (c ?? {}) as Partial<Choice>;
  return known(whom) && whom.length > 0 && known(about) && (kinds === undefined || (Array.isArray(kinds) && kinds.length > 0 && kinds.every(isKind))) && (languages === undefined || (Array.isArray(languages) && languages.length > 0 && languages.every(isSpoken)));
};
const listed = (all: string[]) => all.map(nameOf).join(", ");
export const sayChoice = (c: Choice) =>
  `Ideas for ${listed(c.for)}, about ${c.about.length ? listed(c.about) : "anywhere"}\n  change it: npm run ideas -- for <countries>, npm run ideas -- about <countries, or anywhere>\nKinds: ${kindsOf(c).map(nameOfKind).join(", ")}\n  change it: npm run ideas -- kinds <kinds, or all>\nLanguages: ${languagesOf(c).map((l) => NAMES[l]).join(", ")}\n  change it: npm run ideas -- in <languages>`;

// Suggestions and headlines are asked for by the country's name, in the language they are read in. Georgia is a state too.
const asked = (code: string) => (code === "GE" ? "Georgia country" : nameOf(code));
const inEnglish = (c: Choice) =>
  c.for.flatMap((country) => {
    const from = asked(country).toLowerCase();
    const starts = c.about.length
      ? c.about.flatMap((a) => {
          const to = asked(a).toLowerCase();
          return [...(a === country ? [] : [`${from} to ${to} visa`]), `best time to visit ${to}`, `is ${to} worth visiting`, `things to know before visiting ${to}`, `how many days in ${to}`, `${to} itinerary`];
        })
      : [`visa free countries for ${from} passport`, `visa requirements for ${from} passport holders`, "cheapest way to get to", "when to book flights to", "is it worth visiting", "things to know before travelling to", "best time to visit", "how many days are enough for"];
    return starts.map((start) => ({ start, country }));
  });
export type Question = { start: string; country: string; language: Spoken };
export const questionsFor = (c: Choice): Question[] =>
  languagesOf(c).flatMap<Question>((language) =>
    language === "en" ? inEnglish(c).map((q) => ({ ...q, language })) : c.for.flatMap((country) => {
      const { anywhere: open, about } = TRIPS_IN[language];
      return (c.about.length ? c.about.flatMap((a) => about(countryIn(a, language), a === country)) : open).map((start) => ({ start, country, language }));
    }));
const newsInEnglish = (c: Choice) =>
  c.for.flatMap((country) => {
    const from = asked(country);
    const all = c.about.length
      ? c.about.flatMap((a) => [...(a === country ? [] : [`${asked(a)} visa rules ${from}`, `new direct flight ${from} ${asked(a)}`]), `${asked(a)} tourism travellers`])
      : [`visa rules ${from} travellers`, `visa free ${from} passport`, `new direct flight from ${from}`, "e-visa launch tourists"];
    return all.map((about) => ({ about, country }));
  });
export type Subject = { about: string; country: string; language: Spoken };
export const newsAbout = (c: Choice): Subject[] =>
  languagesOf(c).flatMap<Subject>((language) =>
    language === "en" ? newsInEnglish(c).map((n) => ({ ...n, language })) : editionsFor(c.for, language).flatMap((country) => {
      const { news, newsAbout: on } = TRIPS_IN[language];
      return (c.about.length ? c.about.flatMap((a) => on(countryIn(a, language), c.for.every((f) => f === a))) : news).map((about) => ({ about, country, language }));
    }));
export const searchedIn = (c: Choice) => [...new Set([...c.for, "US", "GB"])];

// What is in the chosen countries. The rest is told apart, so that nothing goes unsaid.
export const inChosen = <T>(rows: T[], about: string[], countries: (row: T) => string[]) => {
  const kept: T[] = [], elsewhere: T[] = [], unknown: T[] = [];
  for (const r of rows) {
    const at = countries(r);
    (!about.length || at.some((x) => about.includes(x)) ? kept : at.length ? elsewhere : unknown).push(r);
  }
  return { kept, elsewhere, unknown };
};

// Wikidata keeps a page's address with these letters written out.
export const pageUrl = (host: string, title: string) => `https://${host}/wiki/${encodeURIComponent(title.replaceAll(" ", "_")).replaceAll("'", "%27").replace(/%(2F|3A|2C|40|24|3B)/g, (s) => decodeURIComponent(s))}`;

// Wikivoyage's own names for the countries it does not call as we do.
const GUIDES: Record<string, string> = { US: "United States", GB: "United Kingdom", AE: "United Arab Emirates", CD: "Democratic Republic of the Congo", CI: "Côte d'Ivoire", CZ: "Czech Republic", GE: "Georgia (country)", PS: "Palestinian territories" };
export const guideName = (code: string) => GUIDES[code] ?? nameOf(code).replace(" & ", " and ").replace(/^St\. /, "Saint ");

// How many languages Wikipedia has a page on it in. Oman's Taqah has 12, Muscat 160.
export const OFFBEAT = 30;
export const listFor = (languages: number | undefined) => ((languages ?? 0) > OFFBEAT ? "known" : "offbeat");

// The countries, of those given, that a guide's opening names.
const OPENING = 1500; // letters
export const namedIn = (text: string, about: string[]) => {
  const opening = text.slice(0, OPENING);
  return about.filter((c) => [nameOf(c), guideName(c)].some((n) => new RegExp(`(?<![\\p{L}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "u").test(opening)));
};

type Row = Record<string, { value: string } | undefined>;
export type OnPage = { countries: string[]; links: number };
export const byPage = (rows: Row[]) => {
  const all = new Map<string, OnPage>();
  for (const r of rows) {
    const page = all.get(r.u!.value) ?? { countries: [], links: Number(r.links?.value ?? 0) }, code = codeOf(r.name?.value ?? "");
    if (code && !page.countries.includes(code)) page.countries.push(code);
    all.set(r.u!.value, page);
  }
  return all;
};
