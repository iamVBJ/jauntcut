// Ideas in Hindi and Marathi: choosing the languages, what is asked in each, and an idea that is in one. No network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { DEVANAGARI, languageProblems } from "../src/language";
import { type Choice, newsAbout, questionsFor, sayChoice } from "./country-rules";
import { asksIf, countryIn, editionsFor, headlinesUrl, languagesIn, languagesOf, NEWS_IN, newsUrl, STARTS_IN, suggestUrl } from "./idea-languages";
import { checkShortlist, type KnowledgeIdea, missingLanguages, postingDays, rankJumps } from "./idea-rules";
import { sayKnowledge } from "./knowledge";
import { NEWS_ON, STARTS } from "./knowledge-rules";
import { Memory } from "./memory";
import { ideaStep } from "./wizard/idea";
import { setUp } from "./wizard/testing";

const roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const india: Choice = { for: ["IN"], about: [] }, both: Choice = { ...india, languages: ["hi", "mr"] };

// ---- choosing ----
test("languages are chosen by name, once each, and one wrong name refuses them all", () => {
  assert.deepEqual(languagesIn("Hindi, marathi"), ["hi", "mr"]);
  assert.deepEqual(languagesIn("English, Hindi, english"), ["en", "hi"]);
  assert.deepEqual(languagesIn("हिन्दी, हिंदी, मराठी"), ["hi", "mr"]);
  assert.throws(() => languagesIn("Hindi, Tamil"), /"Tamil".*English, Hindi, Marathi/);
  assert.throws(() => languagesIn(" , "), /^Error: Choose at least one language$/);
});
test("until languages are chosen it is English, and the choice is said", () => {
  assert.deepEqual(languagesOf(india), ["en"]);
  assert.match(sayChoice(india), /Languages: English\n.*ideas -- in </);
  assert.match(sayChoice(both), /Languages: Hindi, Marathi/);
});

// ---- what is asked ----
test("nothing asked changes for someone who chose no language", () => {
  assert.deepEqual(questionsFor(india), questionsFor({ ...india, languages: ["en"] }));
  assert.ok([...questionsFor(india), ...newsAbout(india)].every((q) => q.language === "en"));
  assert.equal(suggestUrl("what if the", "IN", "en"), "https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=in&q=what+if+the");
  assert.equal(newsUrl("visa", "GB", "en", 14), "https://news.google.com/rss/search?q=visa+when%3A14d&hl=en-GB&gl=GB&ceid=GB%3Aen");
  assert.equal(headlinesUrl("WORLD", "GB", "en"), "https://news.google.com/rss/headlines/section/topic/WORLD?hl=en-GB&gl=GB&ceid=GB%3Aen");
});
test("every kind that is asked about in English is asked about in Hindi and in Marathi, in its own letters", () => {
  for (const l of ["hi", "mr"] as const) {
    assert.deepEqual(Object.keys(STARTS_IN[l]).sort(), Object.keys(STARTS).sort());
    assert.deepEqual(Object.keys(NEWS_IN[l]).sort(), Object.keys(NEWS_ON).sort());
    const all = [...Object.values(STARTS_IN[l]).flat(), ...Object.values(NEWS_IN[l]), ...questionsFor({ ...india, languages: [l] }).map((q) => q.start), ...newsAbout({ ...india, languages: [l] }).map((n) => n.about)];
    for (const s of all) {
      assert.ok(DEVANAGARI.test(s) && !/[a-z]/.test(s), s);
      assert.equal(s, s.normalize("NFC"), "a letter stored the old way would find nothing");
    }
    for (const [kind, starts] of Object.entries(STARTS_IN[l])) assert.ok(starts.length >= 4, `${l} ${kind}`);
  }
});
test("with only Hindi chosen, nothing is asked in English", () => {
  const all = [...questionsFor({ ...india, languages: ["hi"] }), ...newsAbout({ ...india, languages: ["hi"] })];
  assert.ok(all.length > 0 && all.every((q) => q.language === "hi"), JSON.stringify(all));
});
test("a chosen country is asked about by its name in that language", () => {
  assert.deepEqual([countryIn("TH", "hi"), countryIn("TH", "mr")], ["थाईलैंड", "थायलंड"]);
  assert.deepEqual([countryIn("GB", "hi"), countryIn("US", "mr")], ["ब्रिटेन", "अमेरिका"]);
  const abroad = questionsFor({ for: ["IN"], about: ["TH"], languages: ["hi", "mr"] });
  assert.ok(abroad.every((q) => q.start.includes(countryIn("TH", q.language as "hi" | "mr"))), JSON.stringify(abroad));
  assert.ok(abroad.some((q) => /वीजा/.test(q.start)) && abroad.some((q) => /व्हिसा/.test(q.start)));
  // Nobody asks for a visa to their own country.
  const home = [...questionsFor({ for: ["IN"], about: ["IN"], languages: ["hi", "mr"] }).map((q) => q.start), ...newsAbout({ for: ["IN"], about: ["IN"], languages: ["hi", "mr"] }).map((n) => n.about)];
  assert.ok(home.length > 0 && home.every((s) => !/वीजा|व्हिसा/.test(s)), home.join("; "));
});
test("the news in Hindi and Marathi is read once, from its Indian edition, wherever the ideas are for", () => {
  assert.deepEqual(editionsFor(["GB", "AU"], "en"), ["GB", "AU"]);
  assert.deepEqual(editionsFor(["GB", "AU"], "hi"), ["IN"]);
  assert.equal(headlinesUrl("WORLD", "IN", "mr"), "https://news.google.com/rss/headlines/section/topic/WORLD?hl=mr&gl=IN&ceid=IN%3Amr");
  assert.match(newsUrl("सेना", "IN", "hi", 14), /hl=hi&gl=IN&ceid=IN%3Ahi$/);
  const news = newsAbout({ for: ["GB", "AU"], about: [], languages: ["hi"] });
  assert.equal(new Set(news.map((n) => n.about)).size, news.length, "nothing is asked twice");
  assert.ok(news.every((n) => n.country === "IN"));
  assert.deepEqual([...new Set(questionsFor({ for: ["GB", "AU"], about: [], languages: ["hi"] }).map((q) => q.country))], ["GB", "AU"]);
});
test("a smaller Wikipedia is measured on its own scale", () => {
  const jump = { peak: 90, usual: 30, times: 3 };
  assert.equal(rankJumps([jump]).few.length, 1);
  assert.equal(rankJumps([jump], 20).known.length, 1);
});
test("headlines are shown language by language, so that one doesn't push another off the list", () => {
  const n = (title: string, language: "en" | "hi" | "mr") => ({ title, from: "x", day: "2026-12-29", url: "https://x.example", topic: "world", language });
  const said = sayKnowledge({ news: { chosen: [], headlines: [n("Storm", "en"), n("तूफ़ान", "hi")], searches: [] } }, ["en", "hi", "mr"]).filter((s) => /HEADLINES/.test(s.title));
  assert.deepEqual(said.map((s) => [s.title, s.rows.length]), [["HEADLINES, leads only: 1", 1], ["HEADLINES in Hindi, leads only: 1", 1], ["HEADLINES in Marathi, leads only: 0", 0]]);
});

// ---- an idea in one of them ----
const TODAY = "2026-12-29", days = postingDays(TODAY), known = { today: TODAY, advice: {} };
const hindi: KnowledgeIdea = {
  kind: "whatif", language: "hi", format: "reel", title: "No Moon", hook: "अगर आज रात चाँद गायब हो जाए तो क्या होगा?", turn: "The tides would not stop",
  questions: ["क्या ज्वार रुक जाएगा?", "क्या धरती डगमगाएगी?", "जानवरों का क्या होगा?", "यह कितनी जल्दी होगा?"], now: { why: "people ask it every week" },
  sources: [{ claim: "tides", url: "https://science.nasa.gov/moon/tides" }, { claim: "tilt", url: "https://www.britannica.com/x" }],
  scores: { surprise: 2, show: 2, now: 1, fresh: 1 }, known: ["The Moon makes two thirds of the tide"], guess: "How far the Earth would tilt",
};
const marathi: KnowledgeIdea = { ...hindi, language: "mr", title: "No Sun", hook: "सूर्य नसता तर काय झाले असते?", questions: ["पृथ्वी गोठली असती का?", "झाडे जगली असती का?", "समुद्राचे काय झाले असते?", "हे किती लवकर झाले असते?"] };
const problems = (idea: object) => checkShortlist([idea as KnowledgeIdea], days, [], known).problems;
test("a what if in Hindi or Marathi says if in its own words", () => {
  assert.deepEqual([problems(hindi), problems(marathi)], [[], []]);
  assert.match(problems({ ...hindi, hook: "आज रात चाँद गायब हो जाएगा।" })[0], /"if".*अगर/);
  assert.match(problems({ ...marathi, hook: "आज रात्री सूर्य नाहीसा होणार आहे." })[0], /"if".*जर/);
  assert.ok(asksIf("यदि पृथ्वी रुक जाए", "hi") && asksIf("जर पृथ्वी थांबली तर", "mr") && asksIf("What if it stops", undefined));
  assert.ok(!asksIf("जर्मनी में क्या हुआ", "hi") && !asksIf("जर्मनीत काय झाले", "mr"), "Germany only begins with the word for if");
});
test("an idea's words are in the language it says", () => {
  assert.match(problems({ ...hindi, language: undefined })[0], /say which/);
  assert.match(problems({ ...hindi, hook: "What if the Moon disappeared tonight?", questions: ["a", "b", "c", "d"] }).join(), /Latin letters/);
  assert.match(problems({ ...marathi, language: "hi" }).join(), /reads as Marathi/);
  assert.match(problems({ ...hindi, language: "Hindi" })[0], /"Hindi" is not a language it knows: write "hi"/);
  assert.deepEqual(languageProblems([hindi.hook, ...hindi.questions], "hi"), []);
});
test("a list gathered in Hindi and Marathi needs an idea in each", () => {
  assert.deepEqual(missingLanguages([hindi], ["en", "hi", "mr"]), ["mr"]);
  assert.deepEqual(missingLanguages([hindi, marathi], ["hi", "mr"]), []);
  assert.deepEqual(missingLanguages([], ["en"]), []);
});
test("the screen says which language an idea is in", async () => {
  const u = setUp(), other = { ...hindi, language: undefined, hook: "What if?", questions: ["Why?"] } as unknown as KnowledgeIdea, [id, plain] = u.memory.addIdeas([hindi, other], { list: TODAY, from: "list" });
  const html = (await ideaStep.page(u.ctx, { query: new URLSearchParams() })).body, pane = (n: number) => html.split(`<div id="the-idea-${n}" data-panel`)[1].split('<div id="the-idea-')[0];
  assert.match(pane(id), /<span class="tag grey">In Hindi<\/span>[^]*<h2 class="s" lang="hi">अगर/);
  assert.ok(!pane(plain).includes("In Hindi") && !pane(plain).includes("lang="));
  assert.equal(html.match(/<span class="say" lang="hi">अगर/g)?.length, 1, "read out in its own language in the list too");
});

// ---- the commands ----
const DAYS = [-1, 0, 1].map((d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10));
const advice = Object.fromEntries(DAYS.flatMap((d) => [["https://www.gov.uk/api/content/foreign-travel-advice", '{"links":{"children":[]}}'], ["https://www.auswaertiges-amt.de/opendata/travelwarning", '{"response":{}}']].map(([url, body]) => [`.cache/ideas/${d}/${createHash("sha1").update(url).digest("hex")}`, body])));
const folder = (files: Record<string, string> = {}) => {
  const root = mkdtempSync(join(tmpdir(), "spoken-"));
  roots.push(root);
  for (const d of ["topics", "src"]) mkdirSync(join(root, d));
  symlinkSync(resolve("topics/_template"), join(root, "topics/_template"));
  for (const [f, body] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), body); }
  const run = (...args: string[]) => { const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/ideas.ts"), ...args], { cwd: root, encoding: "utf8" }); return { exit: r.status, said: r.stdout + r.stderr }; };
  return { root, run, read: (f: string) => readFileSync(join(root, f), "utf8") };
};
const remembered = <T>(root: string, what: (m: Memory) => T) => { const m = new Memory(root); try { return what(m); } finally { m.close(); } };
test("the languages are kept beside the countries and kinds, and a wrong one changes nothing", () => {
  const f = folder({ "ideas/choice.json": JSON.stringify({ for: ["IN"], about: ["OM"], kinds: ["whatif"] }) }), kept = () => remembered(f.root, (m) => m.choices().ideas);
  const r = f.run("in", "Hindi,", "Marathi");
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /Languages: Hindi, Marathi/);
  assert.deepEqual(kept(), { for: ["IN"], about: ["OM"], kinds: ["whatif"], languages: ["hi", "mr"] });
  assert.equal(f.run("in", "Tamil").exit, 1);
  assert.equal(f.run("in").exit, 1);
  assert.deepEqual(kept().languages, ["hi", "mr"]);
});
test("a choice file with a language it doesn't know is refused", () => {
  const r = folder({ "ideas/choice.json": JSON.stringify({ for: ["IN"], about: [], languages: ["ta"] }) }).run("choice");
  assert.equal(r.exit, 1);
  assert.match(r.said, /choice\.json/);
});
test("the check asks for the languages the list was gathered in, and says each idea's", () => {
  const f = folder({ ...advice, "ideas/2026-12-25/shortlist.json": JSON.stringify([hindi]), "ideas/2026-12-25/found.json": JSON.stringify({ kinds: ["whatif"], choice: both }) }), r = f.run("check");
  assert.match(r.said, /what if, reel, in Hindi {2}No Moon/);
  assert.deepEqual([...r.said.matchAll(/FAIL {2}(.*)/g)].map((m) => m[1]), ["no Marathi idea in this list"]);
  assert.equal(r.exit, 1);
});
test("a post started from a Hindi idea is in Hindi", () => {
  for (const [kind, file] of [["story", "story.ts"], ["carousel", "carousel.ts"]]) {
    const f = folder({ ...advice, "ideas/2026-12-25/shortlist.json": JSON.stringify([hindi]) }), r = f.run("start", "1", "no-moon", kind);
    assert.equal(r.exit, 0, r.said);
    const body = f.read(`topics/no-moon/${file}`);
    assert.match(body, /^  language: "hi",/m);
    assert.ok(body.includes(hindi.hook));
    if (kind === "story") assert.ok(body.includes("क्या पता है") && !body.includes("only a guess?"), "the question added for a what if is in Hindi too");
  }
});
test("a reel of your own clips can't be in Hindi, and says so before anything is made", () => {
  const f = folder({ ...advice, "ideas/2026-12-25/shortlist.json": JSON.stringify([hindi]) }), r = f.run("start", "1", "no-moon", "reel");
  assert.equal(r.exit, 1);
  assert.match(r.said, /Hindi.*story or carousel/);
  assert.ok(!existsSync(join(f.root, "topics/no-moon")));
  assert.deepEqual(remembered(f.root, (m) => m.ideas().map((i) => [i.state, i.posts, i.idea])), [["suggested", [], JSON.parse(JSON.stringify(hindi))]]);
});
test("a page is called what Wikidata calls it in English, and one it doesn't have is left without a name", async () => {
  const { calledInEnglish } = await import("./knowledge-rules");
  const said = calledInEnglish({ entities: { Q1: { labels: { en: { value: "Battle of Koregaon" } }, descriptions: { en: { value: "1818 battle" } }, sitelinks: { mrwiki: { title: "कोरेगावची लढाई" } } }, Q2: { labels: {}, descriptions: {}, sitelinks: { mrwiki: { title: "ईठा" } } }, "-1": {} } }, "mrwiki");
  assert.deepEqual([...said], [["कोरेगावची लढाई", { called: "Battle of Koregaon", about: "1818 battle" }], ["ईठा", { called: "", about: "" }]]);
});
test("a post is not started from an idea in a language it doesn't know", () => {
  for (const language of ["Hindi", "en", "ta"]) {
    const f = folder({ "ideas/2026-12-25/shortlist.json": JSON.stringify([{ ...hindi, language }]) }), r = f.run("start", "1", "no-moon");
    assert.equal(r.exit, 1);
    assert.match(r.said, new RegExp(`"${language}" is not a language it knows`));
    assert.ok(!existsSync(join(f.root, "topics/no-moon")));
  }
});
