// What Wikidata says of a page's country.
import { get } from "./ask";
import { byPage, type OnPage } from "./country-rules";

const AT_ONCE = 60; // page addresses in one question, so that it is not too long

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
