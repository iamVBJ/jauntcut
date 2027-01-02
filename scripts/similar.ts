// What was covered before that an idea is close to: ideas made, archived or turned down, and the posts in topics/ and
// posted/, also those with no idea. It goes by titles, opening lines, places and shared source pages. Common
// words count for nothing, and one subject in two places, or two subjects in one, is not the same.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEVANAGARI } from "../src/language";
import { codeOf, nameOf } from "./country-rules";
import { countryIn } from "./idea-languages";
import type { Idea } from "./idea-rules";
import { type Kind, MAIN, SLUG } from "./mcp-files";
import type { Memory } from "./memory";

export type Near = { title: string; post?: string; idea?: number; day?: string; why: string; same: boolean; away?: "archived" | "no"; page?: true }; // same: near enough to say "You covered this". page: nearAmong only, they share a source page. away: as near to an idea that was archived or deleted

// ---- words ----
// Besides the small words: those that fit any subject, such as "the oldest town in the world".
const COMMON = new Set(`a an the this that these those it its is are was were be been being am do does did done has have had having will would can could should may might must not no nor never
and or but if so than then as at by for from in into of off on onto out over under up down to with without about after before again against between through during while until near behind across around along
i you your we our they their them he his him she her who whom whose what which when where why how all any both each few more most less least many much some such only own same other another every everything nothing nobody someone
just also too very really still even ever yet almost once here there now today tonight tomorrow yesterday one two three four five six seven eight nine ten first second third last next hundred hundreds thousand thousands million billion
s t re ve ll d m don doesn didn isn wasn aren weren won wouldn couldn can't let lets
get gets got go goes going went come comes came make makes made making take takes took taken give gives gave keep keeps kept see seen say says said tell tells told know knows known need needs want wants use uses used find finds found look looks put turn turns become becomes became begin began start starts stop stops happen happens happened call called work works live lives lived
big bigger biggest small smaller smallest large larger largest great old older oldest new newer newest long longest short high highest tall tallest deep deepest fast fastest slow best worst better good bad real really true whole full only easy
thing things way ways people person man men woman women world country countries place places town city village island land state part side kind story stories history fact facts year years day days week weeks month months time times century name names reason question answer guide tip tips trip visit travel tourist
है हैं था थे थी थीं हो होता होती होते हुआ हुई हुए होगा होगी होंगे जाए जाये जाता जाती जाते जाएगा जाएगी गया गई गए गये जा कर करता करती करते करें करना किया की का के को से में पर तक ने और या यह ये वह वे इस उस इन उन इसका उसका इसकी अपना अपनी अपने एक दो तीन चार पांच दस सौ हजार लाख
क्या क्यों कैसे कैसा कैसी कब कहां कौन किस किसने कितना कितनी कितने कोई कुछ सब सभी हर ही भी तो न ना नहीं मत अगर यदि अब आज रात कल फिर जब तब जहां लिए साथ बाद पहले बिना बीच दुनिया देश शहर गांव जगह दिन साल सबसे बड़ा बड़ी बड़े छोटा छोटी पुराना पुरानी पुराने नया नई नए तेज अच्छा लोग लोगों चीज बात कहानी काम सच वाला वाली वाले रहा रही रहे सकता सकते सकती
आहे आहेत होते होता होती होतो झाला झाली झाले असते असती असता असेल नसता नसती नसते नसतं असतं होईल काय का कसा कशी कसे कसं केव्हा कधी कुठे कोण कोणी किती आणि व किंवा पण हा ही हे ते तो ती त्या या याचा त्याचा आपला आपले एका दोन पाच दहा शंभर हजारो जर तर नाही नाहीत नको मध्ये वर खाली साठी पासून पर्यंत सर्व सर्वात सगळे मोठा मोठी मोठे लहान जुना जुनी जुने नवीन नवा जग जगातील देशातील शहरातील गाव गावात जागा वर्ष वर्षे वर्षांनी दिवस आज रात्री लोक गोष्ट केला केली केले म्हणजे म्हणून येतो येते जातो जाते करतो करते`.split(/\s+/));
// One letter can be stored or written in two ways: चाँद and चांद, फ़ and फ, é and e.
const even = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f\u093c\u200c\u200d]/g, "").replaceAll("ँ", "ं").normalize("NFC").toLowerCase().replaceAll("’", "'");
const SMALL = new Set([...COMMON].map(even));
// The word without what grammar puts at its end. Devanagari ones are matched by how they begin, further down.
const stem = (w: string) => (DEVANAGARI.test(w) ? w.replace(/[\u0901-\u0903\u093e-\u094d]+$/u, "") : w.length > 4 ? w.replace(/(?<=[^s])s$|(?<=(?:s|x|ch|sh))es$/, "").replace(/ies$/, "y").replace(/(?<=\w{4})(ing|ed)$/, "").replace(/(?<=\w{3})e$/, "") : w);
const wordsOf = (s: string) => [...new Set((even(s).replace(/'s\b/g, "").match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((w) => !SMALL.has(w) && (/^\d+$/.test(w) ? w.length === 4 : w.length > 1)).map(stem).filter((w) => w.length > 1))];
// Hindi and Marathi put endings on a word, Marathi whole ones: चंद्र is in चंद्रावर, समुद्र in समुद्राचे.
const LONGEST_ENDING = 7;
const alike = (a: string, b: string) => {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return DEVANAGARI.test(short) && short.length >= 3 && long.length - short.length <= LONGEST_ENDING && long.startsWith(short) && /^[\u093e-\u094d]/u.test(long.slice(short.length));
};
const shared = (a: string[], b: string[]) => a.filter((w) => b.some((x) => alike(w, x)));
const without = (a: string[], b: string[]) => a.filter((w) => !b.some((x) => alike(w, x)));
const within = (a: string[], b: string[]) => a.length > 0 && !without(a, b).length;

// ---- places and pages ----
// Countries by the names Hindi and Marathi have for them.
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"], theirs = new Map(LETTERS.flatMap((a) => LETTERS.map((b) => a + b)).filter((c) => nameOf(c) !== c).flatMap((c) => (["hi", "mr"] as const).map((l) => [even(countryIn(c, l)), c] as const)));
const countriesIn = (text: string) => {
  const all = even(text).replace(/'s\b/g, "").match(/[\p{L}\p{M}]+/gu) ?? [], codes = new Set<string>(), words = new Set<string>();
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= all.length; i++) {
    const said = all.slice(i, i + n), code = codeOf(said.join(" ")) ?? theirs.get(said.join(" "));
    if (code) {
      codes.add(code);
      wordsOf(said.join(" ")).forEach((w) => words.add(w));
    }
  }
  return { codes: [...codes], words: [...words] };
};
// "Churchill, Manitoba, Canada" is Churchill. A country alone is not a place two posts can share.
const placesOf = (place: string | undefined) => {
  const all = (place ?? "").split(/,?\s+(?:to|and)\s+|\s*[&/·]\s*/).map((p) => p.split(",")[0].trim()).filter(Boolean);
  return all.filter((p) => !codeOf(p)).map(wordsOf).filter((w) => w.length);
};
const pageOf = (url: string): string | undefined => {
  if (!URL.canParse(url)) return undefined;
  const u = new URL(url), path = u.pathname.replace(/\/+$/, "");
  if (!/^https?:$/.test(u.protocol) || (!path && !u.search)) return undefined; // the front page of a site says nothing
  for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|ref)$/.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  return `${u.hostname.replace(/^www\./, "").replace(/(^|\.)m\./, "$1")}${path}?${u.searchParams}`;
};
const pagesOf = (urls: string[]) => [...new Set(urls.map(pageOf).filter((p) => p !== undefined))];

// ---- a post's own file ----
// Read as text and never run: one with a mistake in it, or half written, still says what it is about.
const TOKEN = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const plainOf = (s: string) => {
  if (s.startsWith('"')) try {
    return JSON.parse(s) as string;
  } catch {}
  return s.slice(1, -1).replace(/\\(.)/g, "$1");
};
type Said = { title: string; hook: string; place?: string; urls: string[]; more: string; deep: string };
const saidIn = (dir: string): Said | undefined => {
  const file = (["carousel", "story", "reel"] as Kind[]).map((k) => join(dir, MAIN[k])).find((f) => existsSync(f));
  if (!file) return undefined;
  const strings: string[] = [], bare = readFileSync(file, "utf8").replace(TOKEN, (t) => (t.startsWith("/") ? " " : `\u0001${strings.push(plainOf(t)) - 1}\u0001`));
  const after = (name: string) => [...bare.matchAll(new RegExp(`(?:\\b${name}|\u0001(\\d+)\u0001)\\s*:\\s*\u0001(\\d+)\u0001`, "g"))].filter((m) => m[1] === undefined || strings[Number(m[1])] === name).map((m) => strings[Number(m[2])]);
  const titles = after("title"); // the post's own is the first, then the cover's
  return { title: titles[0] ?? "", hook: after("hook")[0] ?? after("caption").find(() => file.endsWith("story.ts")) ?? titles[1] ?? "", place: after("place")[0], urls: strings.filter((s) => /^https?:\/\//.test(s)), more: after("name").join(" "), deep: strings.join(" ") };
};

// ---- holding two against each other ----
type Side = { title: string; words: string[]; all: string[]; more: string[]; deep: string[]; spots: string[][]; countries: ReturnType<typeof countriesIn>; pages: string[]; theirs: boolean }; // deep: all it says; theirs: in Hindi or Marathi letters
const sideOf = ({ title, hook = "", place, urls, more = "", deep = "" }: { title: string; hook?: string; place?: string; urls: string[]; more?: string; deep?: string }): Side => {
  const words = wordsOf(title), all = [...new Set([...words, ...wordsOf(hook)])];
  return { title: even(title).replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim(), words, all, more: [...all, ...wordsOf(more)], deep: wordsOf(deep), spots: placesOf(place), countries: countriesIn(`${place ?? ""} . ${title} . ${hook}`), pages: pagesOf(urls), theirs: DEVANAGARI.test(title + hook) };
};
const NUMBERS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const listed = (all: string[]) => (all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0]);
type Match = { why: string; same: boolean; points: number };
const match = (a: Side, b: Side): Match | undefined => {
  const sameTitle = a.title.length > 0 && a.title === b.title;
  const spot = a.spots.find((x) => b.spots.some((y) => within(x, y) && within(y, x))) ?? a.spots.find((x) => !b.spots.length && within(x, b.more)) ?? b.spots.find((x) => !a.spots.length && within(x, a.more));
  const lands = [a.countries.codes, b.countries.codes], elsewhere = !spot && ((a.spots.length > 0 && b.spots.length > 0) || (lands.every((l) => l.length) && !lands[0].some((c) => lands[1].includes(c))));
  const pages = a.pages.filter((p) => b.pages.includes(p)).length, where = [...(spot ?? []), ...a.countries.words, ...b.countries.words];
  const both = without(shared(a.all, b.all), where), [small, large] = a.words.length <= b.words.length ? [a, b] : [b, a];
  // All that one title says is in the other, and it says more than where.
  const inTitle = small.words.length > 1 && within(small.words, large.words) && without(small.words, where).length > 0;
  const most = both.length >= 3 && both.length >= 0.75 * Math.min(...[a, b].map((x) => without(x.all, where).length));
  const same = (sameTitle && a.words.length > 0)
    || (pages > 1 && (!!spot || both.length > 0 || pages > 2 || a.theirs !== b.theirs) && !(elsewhere && !both.length))
    || (pages === 1 && (spot ? both.length > 0 : !elsewhere && both.length > 1))
    || (!elsewhere && (inTitle || most))
    || (!!spot && both.length > 1);
  const inIt = a.words.length > 1 && within(a.words, b.deep); // only told of, so never enough to be the same
  if (!same && !pages && !spot && both.length < 2 && !within(small.words, large.words) && !inIt) return undefined;
  const why = [
    ...(sameTitle ? ["the same title"] : inTitle ? ["nearly the same title"] : []), ...(spot ? ["the same place"] : []),
    ...(pages ? [pages > 1 ? `${NUMBERS[pages] ?? pages} of the same sources` : "one of the same sources"] : []),
    ...(!sameTitle && !inTitle && !pages && both.length ? ["some of the same words"] : []), // not which: they are cut to what they begin with
    ...(!sameTitle && !inTitle && !pages && !both.length && !spot && inIt ? ["it tells of this too"] : []),
  ];
  return { why: listed(why.length ? why : ["the same subject"]), same, points: (same ? 100 : 0) + (sameTitle ? 8 : inTitle ? 5 : 0) + Math.min(pages, 4) * 3 + (spot ? 3 : 0) + Math.min(both.length, 5) };
};

const MOST = 5;
// The folder of each post, also of those that were put away.
const postsIn = (root: string) => {
  const isDir = (d: string) => (existsSync(join(root, d)) ? readdirSync(join(root, d), { withFileTypes: true }) : []).filter((f) => f.isDirectory() && SLUG.test(f.name)).map((f) => f.name);
  return new Map([...isDir("posted").map((s) => [s, join(root, "posted", s, "topic")]), ...isDir("topics").map((s) => [s, join(root, "topics", s)])] as [string, string][]);
};
// The titles of all that was made, newest first: the ideas a post was made from, and the posts that had none.
export const madeBefore = (memory: Memory, root: string): string[] => {
  const ideas = memory.ideas().filter((k) => k.state === "made"), told = new Set(ideas.flatMap((k) => k.posts)), day = (post: string) => memory.post(post)?.started.slice(0, 10) ?? "";
  const alone = [...postsIn(root)].filter(([s]) => !told.has(s)).map(([s, dir]) => ({ title: saidIn(dir)?.title || s.replaceAll("-", " "), day: day(s) }));
  return [...new Set([...ideas.map((k) => ({ title: k.idea.title, day: k.posts.map(day).sort().at(-1) ?? k.list })), ...alone].sort((a, b) => b.day.localeCompare(a.day)).map((x) => x.title))];
};
// The titles of the ideas that were archived or deleted, newest first.
export const putAway = (memory: Memory): string[] => [...new Set(memory.ideas().filter((k) => (k.state === "archived" || k.state === "passed" || k.state === "no") && !k.posts.length && typeof k.idea?.title === "string").reverse().map((k) => k.idea.title))];
const deepOf = (i: Idea) => [i.title, i.hook, i.place, "turn" in i ? i.turn : undefined, "gives" in i ? i.gives : undefined, ...(i.questions ?? []), ...(i.sources ?? []).map((s) => s.claim)].filter(Boolean).join(" ");
const big = (s: string) => s[0].toUpperCase() + s.slice(1);
const ADVICE = /^gov\.uk\/foreign-travel-advice\//; // read for every trip to a country, so it says nothing about the subject
// Held against a few ideas only, whatever became of them: those that other parts of the same search have just found.
export const nearAmong = (memory: Memory, ids: number[], to: To): Near[] => {
  const mine = ids.length ? sideOf({ title: to.title, hook: to.hook, place: to.place, urls: (to.sources ?? []).map((s) => s.url), more: to.place }) : undefined;
  return ids.flatMap((id) => {
    const k = memory.idea(id), i = k?.idea, its = i && mine && sideOf({ title: i.title, hook: i.hook, place: i.place, urls: (i.sources ?? []).map((s) => s.url), more: i.place, deep: deepOf(i) }), m = its && match(mine, its);
    return m ? [{ title: i!.title, idea: id, day: k!.list, why: big(m.why), same: m.same, ...(mine.pages.some((p) => its.pages.includes(p) && !ADVICE.test(p)) ? { page: true as const } : {}), points: m.points }] : [];
  }).sort((a, b) => b.points - a.points).slice(0, MOST).map(({ points: _, ...near }) => near);
};
// Best first. `leaveOut`: an idea that is not held against itself, nor against what was made from it.
type To = Pick<Idea, "title"> & Partial<Pick<Idea, "hook" | "place" | "sources">>;
export const nearest = (memory: Memory, root: string, to: To, leaveOut?: number): Near[] => nearestIn(memory, root)(to, leaveOut);
// The same for many, one after another: what is there already is read once for all of them.
export const nearestIn = (memory: Memory, root: string): ((to: To, leaveOut?: number) => Near[]) => {
  const ideas = memory.ideas(), posted = memory.posted(), posts = postsIn(root);
  const dayOf = (post: string) => posted.find((p) => p.post === post)?.day ?? memory.post(post)?.started.slice(0, 10);
  const once = <K, V>(work: (k: K) => V) => { const had = new Map<K, V>(); return (k: K): V => { if (!had.has(k)) had.set(k, work(k)); return had.get(k)!; }; };
  const saidBy = once((post: string) => (posts.has(post) ? saidIn(posts.get(post)!) : undefined)), aloneOf = once((post: string) => { const s = saidBy(post)!; return sideOf({ ...s, title: s.title || post.replaceAll("-", " ") }); });
  // A post may have gone another way than its idea, so each is held against it, and the nearest counts.
  const sidesOf = once(({ idea, posts: made }: (typeof ideas)[number]) => [
    { post: made[0] as string | undefined, side: sideOf({ title: idea.title, hook: idea.hook, place: idea.place, urls: (idea.sources ?? []).map((s) => s.url), more: idea.place, deep: deepOf(idea) }) },
    ...made.flatMap((post) => { const s = saidBy(post); return s ? [{ post, side: sideOf({ ...s, title: s.title || post.replaceAll("-", " "), place: s.place ?? idea.place }) }] : []; }),
  ]);
  return (to, leaveOut) => {
    const mine = sideOf({ title: to.title, hook: to.hook, place: to.place, urls: (to.sources ?? []).map((s) => s.url), more: to.place }), found: (Near & { points: number })[] = [];
    const add = (m: Match | undefined, near: Omit<Near, "why" | "same" | "away">, away?: Near["away"]) => void (m && found.push({ ...near, why: away ? `${away === "no" ? "You turned it down" : "It is in the archive"}: ${m.why}` : big(m.why), same: m.same && !away, ...(away && m.same ? { away } : {}), points: m.points - (away ? 50 : 0) }));
    const told = new Set<string>(); // posts that are said along with their idea
    for (const k of ideas) {
      const { id, idea, state, list, posts: made } = k;
      if (id !== leaveOut && (state === "new" || state === "suggested" || state === "later")) continue;
      made.forEach((p) => told.add(p));
      if (id === leaveOut) continue;
      const best = sidesOf(k).map(({ post, side }) => ({ post, m: match(mine, side) })).filter((x) => x.m).sort((x, y) => y.m!.points - x.m!.points)[0];
      add(best?.m, { title: idea.title, ...(best?.post ? { post: best.post } : {}), idea: id, day: (best?.post && dayOf(best.post)) ?? list }, made.length ? undefined : state === "no" ? "no" : state === "archived" || state === "passed" ? "archived" : undefined);
    }
    for (const post of posts.keys()) {
      const s = told.has(post) ? undefined : saidBy(post);
      if (!s) continue;
      const day = dayOf(post);
      add(match(mine, aloneOf(post)), { title: s.title || post.replaceAll("-", " "), post, ...(day ? { day } : {}) });
    }
    return found.sort((a, b) => b.points - a.points).slice(0, MOST).map(({ points: _, ...near }) => near);
  };
};
