// The choice of countries, kept in ideas/choice.json, and what Wikidata says of a page's country.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { get } from "./ask";
import { byPage, type Choice, isChoice, type OnPage, USUAL } from "./country-rules";

const FILE = join("ideas", "choice.json");
const AT_ONCE = 60; // page addresses in one question, so that it is not too long

export const readChoice = (): Choice => {
  if (!existsSync(FILE)) return USUAL;
  let kept: unknown;
  try {
    kept = JSON.parse(readFileSync(FILE, "utf8"));
  } catch {}
  if (!isChoice(kept)) throw new Error(`${FILE} is not a choice of countries: delete it, then choose again with npm run ideas -- for <countries>`);
  return kept;
};
export const keepChoice = (c: Choice) => {
  mkdirSync("ideas", { recursive: true });
  writeFileSync(FILE, `${JSON.stringify(c, null, 1)}\n`);
};

// A battle or an earthquake often names only the place it was at, and that place its country.
export const onPages = async (what: string, urls: string[]): Promise<Map<string, OnPage>> => {
  const all = new Map<string, OnPage>(), wanted = [...new Set(urls)];
  for (let i = 0; i < wanted.length; i += AT_ONCE) {
    const part = wanted.slice(i, i + AT_ONCE);
    const query = `SELECT DISTINCT ?u ?links ?name WHERE { VALUES ?u { ${part.map((u) => `<${u}>`).join(" ")} } ?u schema:about ?p . ?p wikibase:sitelinks ?links . OPTIONAL { ?p (wdt:P17|wdt:P276/wdt:P17|wdt:P131/wdt:P17) ?c . ?c rdfs:label ?name . FILTER(LANG(?name) = "en") } }`;
    const body = await get(`${what}, their countries ${i + 1}-${i + part.length}`, `https://query.wikidata.org/sparql?${new URLSearchParams({ format: "json", query })}`, { seconds: 60 });
    if (body) for (const [u, p] of byPage((JSON.parse(body) as { results: { bindings: Parameters<typeof byPage>[0] } }).results.bindings)) all.set(u, p);
  }
  return all;
};
