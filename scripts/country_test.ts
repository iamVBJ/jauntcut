// Choosing who the ideas are for and which countries they are about. No network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { anywhere, byPage, codeOf, codesIn, guideName, inChosen, listFor, namedIn, nameOf, newsAbout, pageUrl, questionsFor, sayChoice, searchedIn } from "./country-rules";
import { Memory } from "./memory";

const roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

test("a country is found under the names people write", () => {
  for (const [said, code] of [["India", "IN"], ["japan", "JP"], [" Oman ", "OM"], ["USA", "US"], ["United States of America", "US"], ["uk", "GB"], ["Great Britain", "GB"], ["Turkey", "TR"], ["Türkiye", "TR"], ["UAE", "AE"], ["Czech Republic", "CZ"], ["Czechia", "CZ"], ["Cote d'Ivoire", "CI"], ["Ivory Coast", "CI"], ["Burma", "MM"], ["Trinidad and Tobago", "TT"], ["the Netherlands", "NL"], ["Holland", "NL"], ["Hong Kong", "HK"], ["Bosnia & Herzegovina", "BA"], ["LK", "LK"]])
    assert.equal(codeOf(said), code, said);
});
test("a country is found under the names Wikidata gives it", () => {
  for (const [label, code] of [["People's Republic of China", "CN"], ["Republic of Ireland", "IE"], ["Kingdom of the Netherlands", "NL"], ["Kingdom of Denmark", "DK"], ["The Gambia", "GM"], ["Democratic Republic of the Congo", "CD"], ["Republic of the Congo", "CG"], ["Federated States of Micronesia", "FM"], ["East Timor", "TL"], ["State of Palestine", "PS"], ["São Tomé and Príncipe", "ST"], ["Myanmar", "MM"], ["Macau", "MO"], ["Cape Verde", "CV"]])
    assert.equal(codeOf(label), code, label);
});
test("what is not a country is not taken for one", () => {
  for (const said of ["", "Atlantis", "Europe", "European Union", "United Nations", "East Germany", "Unknown Region", "ZZ", "EU", "Goa", "Soviet Union"]) assert.equal(codeOf(said), undefined, said);
});
test("Georgia is the country, and the two Congos and two Koreas are kept apart", () => {
  assert.equal(codeOf("Georgia"), "GE");
  assert.deepEqual(["South Korea", "North Korea"].map(codeOf), ["KR", "KP"]);
  assert.equal(codeOf("Korea"), undefined);
  assert.equal(codeOf("Congo"), undefined);
});
test("names are short, as people type them", () => {
  assert.deepEqual(["TR", "HK", "MM", "CD", "CI", "GB", "US", "AE", "IN"].map(nameOf), ["Turkey", "Hong Kong", "Myanmar", "DR Congo", "Ivory Coast", "UK", "USA", "UAE", "India"]);
  for (const code of ["TR", "HK", "MM", "CD", "CI", "GB", "US", "AE", "PS", "MO", "KR"]) assert.equal(codeOf(nameOf(code)), code);
});
test("a list is split at its commas, said once each, and one wrong name refuses it all", () => {
  assert.deepEqual(codesIn("India, Sri Lanka,Trinidad and Tobago"), ["IN", "LK", "TT"]);
  assert.deepEqual(codesIn("UK, Great Britain, India,"), ["GB", "IN"]);
  assert.throws(() => codesIn("India, Atlantis, Narnia"), /^Error: Unknown country: “Atlantis”, “Narnia”\. Use English names separated by commas, for example: Japan, Sri Lanka$/);
  assert.throws(() => codesIn(" , "), /^Error: Enter at least one country$/);
});

const india = { for: ["IN"], about: [] as string[] };
test("what it asks fits who the ideas are for and what they are about", () => {
  const world = questionsFor(india);
  assert.ok(world.some((q) => /visa.*india/i.test(q.start)) && world.some((q) => q.start === "best time to visit"));
  assert.ok(world.every((q) => q.country === "IN"));
  const both = questionsFor({ for: ["JP", "AU"], about: ["OM"] });
  assert.ok(both.every((q) => /oman/i.test(q.start)), JSON.stringify(both));
  assert.deepEqual([...new Set(both.map((q) => q.country))], ["JP", "AU"]);
  assert.ok(both.some((q) => q.country === "JP" && /japan.*visa/i.test(q.start)));
  assert.ok(!JSON.stringify([both, newsAbout({ for: ["JP"], about: ["OM"] })]).match(/india/i));
  assert.ok(newsAbout({ for: ["JP"], about: ["OM"] }).some((n) => /oman/i.test(n.about)));
  assert.ok(newsAbout(india).some((n) => /from india/i.test(n.about) && n.country === "IN"));
});
test("nobody's own country is asked about as a trip abroad", () => {
  const home = questionsFor({ for: ["IN"], about: ["IN"] });
  assert.ok(home.length > 0 && home.every((q) => !/visa/.test(q.start)), JSON.stringify(home));
});
test("trending searches are read where the ideas are for, and in the two largest English ones", () => {
  assert.deepEqual(searchedIn(india), ["IN", "US", "GB"]);
  assert.deepEqual(searchedIn({ for: ["GB"], about: [] }), ["GB", "US"]);
});

test("with no country chosen everything stays, and otherwise what is elsewhere or not known is told apart", () => {
  const rows = [{ n: "a", c: ["OM"] }, { n: "b", c: ["YE", "OM"] }, { n: "c", c: ["JP"] }, { n: "d", c: [] as string[] }], of = (r: { c: string[] }) => r.c;
  assert.equal(inChosen(rows, [], of).kept.length, 4);
  const { kept, elsewhere, unknown } = inChosen(rows, ["OM"], of);
  assert.deepEqual([kept.map((r) => r.n), elsewhere.map((r) => r.n), unknown.map((r) => r.n)], [["a", "b"], ["c"], ["d"]]);
});
test("a page's address is written as Wikidata keeps it", () => {
  assert.equal(pageUrl("en.wikipedia.org", "Hawke's Bay (1931) earthquake"), "https://en.wikipedia.org/wiki/Hawke%27s_Bay_(1931)_earthquake");
  assert.equal(pageUrl("en.wikipedia.org", "1939 Chillán earthquake"), "https://en.wikipedia.org/wiki/1939_Chill%C3%A1n_earthquake");
});
test("the choice is said in names", () => {
  assert.match(sayChoice(india), /for India.*anywhere/s);
  assert.match(sayChoice({ for: ["IN", "GB"], about: ["OM"] }), /for India, UK.*about Oman/s);
  assert.ok(anywhere("Anywhere") && !anywhere("Oman"));
});

const run = (root: string, ...args: string[]) => {
  const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/ideas.ts"), ...args], { cwd: root, encoding: "utf8" });
  return { exit: r.status, said: r.stdout + r.stderr };
};
const folder = () => { const r = mkdtempSync(join(tmpdir(), "choice-")); roots.push(r); return r; };
const kept = (root: string) => { const m = new Memory(root); try { return m.choices().ideas; } finally { m.close(); } };

test("the choice is kept, one half at a time, and can be taken back", () => {
  const root = folder();
  let r = run(root, "about", "Sri", "Lanka,", "Oman");
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /for India.*about Sri Lanka, Oman/s);
  assert.deepEqual(kept(root), { for: ["IN"], about: ["LK", "OM"] });
  r = run(root, "for", "Australia");
  assert.deepEqual(kept(root), { for: ["AU"], about: ["LK", "OM"] });
  r = run(root, "about", "anywhere");
  assert.deepEqual(kept(root), { for: ["AU"], about: [] });
  assert.match(run(root, "choice").said, /for Australia.*anywhere/s);
});
test("a wrong choice changes nothing", () => {
  const root = folder();
  run(root, "about", "Oman");
  for (const args of [["about", "Atlantis"], ["about"], ["for"], ["for", "anywhere"], ["abuot", "Oman"], ["check", "x"]]) {
    const r = run(root, ...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.deepEqual(kept(root), { for: ["IN"], about: ["OM"] });
  }
});
test("a choice file that can't be read is refused, and not taken for the usual one", () => {
  for (const body of ["{", '{"for":["XX"],"about":[]}', '{"for":[],"about":[]}', '{"about":["OM"]}', '{"for":["IN"],"about":"OM"}']) {
    const root = folder();
    mkdirSync(join(root, "ideas"));
    writeFileSync(join(root, "ideas/choice.json"), body);
    const r = run(root, "choice");
    assert.equal(r.exit, 1, body);
    assert.match(r.said, /choice\.json/);
  }
  assert.ok(!existsSync(join(folder(), "ideas")));
});

test("a country's places are looked for under the name its guide has, and told apart by how widely known they are", () => {
  assert.deepEqual(["US", "GB", "GE", "CZ", "BA", "LC", "OM"].map(guideName), ["United States", "United Kingdom", "Georgia (country)", "Czech Republic", "Bosnia and Herzegovina", "Saint Lucia", "Oman"]);
  assert.equal(listFor(230), "known");
  assert.equal(listFor(31), "known");
  assert.equal(listFor(30), "offbeat");
  assert.equal(listFor(undefined), "offbeat"); // no Wikipedia page at all
});
test("what a page says of its countries is gathered by page, and a state that is gone is no country", () => {
  const row = (u: string, name?: string, links = "12") => ({ u: { value: u }, links: { value: links }, ...(name ? { name: { value: name } } : {}) });
  const about = byPage([row("x", "Oman"), row("x", "Yemen"), row("x", "Oman"), row("y", "Ottoman Empire"), row("z")]);
  assert.deepEqual(about.get("x"), { countries: ["OM", "YE"], links: 12 });
  assert.deepEqual(about.get("y"), { countries: [], links: 12 });
  assert.deepEqual(about.get("z"), { countries: [], links: 12 });
  assert.equal(about.get("w"), undefined);
});

test("Georgia is asked about as the country, not the American state", () => {
  const choice = { for: ["IN"], about: ["GE"] };
  const all = [...questionsFor(choice).map((q) => q.start), ...newsAbout(choice).map((n) => n.about)];
  assert.ok(all.length > 0 && all.every((q) => /georgia country/i.test(q)), all.join("; "));
});
test("a route with no country on Wikidata is placed by the countries its opening names", () => {
  const opening = "{{pagebanner|a.jpg}} '''The Loop''' runs through [[Oman]]'s mountains, near the [[United Arab Emirates]].";
  assert.deepEqual(namedIn(opening, ["OM", "AE", "JP"]), ["OM", "AE"]);
  assert.deepEqual(namedIn("A walk past the Romania hotel, and an Omani one", ["OM"]), []); // not part of another word
  assert.deepEqual(namedIn(`${"x ".repeat(2000)} Oman`, ["OM"]), []); // only the opening says where it is
});
