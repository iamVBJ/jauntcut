// Whether a change of some words only puts their spelling right, or makes other words of them. What stands behind the old
// words goes on by itself only where the old word was no word at all: else a person says whether it still holds.
import { readFileSync } from "node:fs";
import type { Language } from "../../src/language";
import { numbersIn } from "../number-rules";
import { sweepingIn } from "./sweeping";
import { counted, NUMBER_WORDS, pairsOf, placeOf, saysAny } from "./words-voice";

// The words of a text, each without the marks around it. A sign of money or a minus is part of its number.
const cut = (s: string) => [...s.normalize("NFC").replace(/[’‘]/g, "'").matchAll(/(?:(?<![\p{L}\p{M}\p{N}])[-−]?\p{Sc}?(?=\p{Nd}))?[\p{L}\p{M}\p{N}\u200c\u200d%°](?:[\p{L}\p{M}\p{N}\u200c\u200d%°\p{Sc}]|'(?=\p{L}))*/gu)].map((m) => m[0].replace(/'/g, ""));
export const wordsIn = (s: string) => cut(s).map((x) => x.toLowerCase());

// ---- which words there are ----
// The list that comes with macOS. Without it nobody can say that a word is none, so then every change is asked about.
let list: Set<string> | undefined;
const words = () => {
  if (!list) try { list = new Set(readFileSync("/usr/share/dict/words", "utf8").split("\n").filter(Boolean)); } catch { list = new Set(); }
  return list;
};
// It is an old list, so these are added: common words that it lacks, newer ones, and two words drawn into one.
const NOT_LISTED = new Set("has women photo motorbike ebike scuba gov became began blew forgave held paid undergone withdrew woken feet knives selves metro blog cafe café app laptop smartphone airline wifi podcast selfie vlog online offline webpage website internet email download database google youtube instagram wikipedia dna megathrust biodiversity backpack sightseeing checklist timeline worldwide lifestyle okay tv sushi biryani masala euro ringgit tuk youre theyve ive youll itll im hed hes wouldve couldve shouldve wholl airbus airspace babysitter campsite ceasefire chimp coastline cosmonaut desalination emoji exoplanet fjord hashtag hominin krill lakh landmine latte lockdown machinegun naan neutrino overthrew overthrown overtook paise pasta pulsar quasar ricefield rna samosa scarves seabed seafloor seawater shoreline skyline spacecraft startup teenager thali tonne storey storeys kerb programme licence practise jewellery cheque tyre draught centre theatre litre metre kilometre centimetre millimetre fibre calibre sombre spectre sabre lustre meagre reconnoitre kilometer centimeter millimeter kilo".split(" "));
// British and American spellings of one word are the same: colour, centre, organise.
export const sameSpelt = (x: string) => x.replace(/(?<=\p{L}{2})our(?=$|s$|ed$|ing$|er|ful|less|able|ite|hood|ly$)/u, "or").replace(/(?<=t|b)re(?=s?$)/, "er").replace(/(?<=\p{L}{3})is(?=(?:e|ed|er|ers|es|ing|ation|ations)$)/u, "iz");
// Mostly without its endings: villages, dropped, coming, larger, countries.
const stems = (x: string): string[] => [x, ...(["s", "es", "ed", "d", "ing", "er", "est", "r", "st"].flatMap((e) => {
  const stem = x.endsWith(e) ? x.slice(0, -e.length) : "";
  return stem.length < 3 ? [] : [stem, ...(e === "ing" ? [`${stem}e`] : []), ...(/^(?:ed|ing|er|est)$/.test(e) && /([^aeiou])\1$/.test(stem) ? [stem.slice(0, -1)] : []), ...(/^(?:es|ed|er|est)$/.test(e) && stem.endsWith("i") ? [`${stem.slice(0, -1)}y`] : [])];
}))];
// Whether two words are one but for their endings: murder, murdered. Only English endings are known.
export const sameStem = (a: string, b: string, l?: Language) => a === b || (!l && stems(sameSpelt(a)).some((x) => stems(sameSpelt(b)).includes(x)));
const isWord = (x: string) => [x, sameSpelt(x)].flatMap(stems).some((s) => NOT_LISTED.has(s) || words().has(s) || words().has(s[0].toUpperCase() + s.slice(1)));

// ---- words that turn what is said ----
// Those of the post's own language only: मे is May in Marathi, and in Hindi a misspelt "in".
type In = Language | "en";
const split = (all: string) => all.normalize("NFC").split(" ");
const NOT: Record<In, Set<string>> = {
  en: new Set(split("no not never none nobody noone nowhere nothing neither nor without cannot cant wont dont doesnt didnt isnt arent wasnt werent hasnt havent hadnt wouldnt couldnt shouldnt mustnt aint")),
  hi: new Set(split("न ना नहीं नही मत बिना")), mr: new Set(split("न ना मत नाही नाहीत नको नये नव्हे नव्हता नव्हती नव्हते विना")),
};
export const isNot = (x: string, l?: Language) => NOT[l ?? "en"].has(x);
// Words that only hold others together. In English beside those that saysAny() knows.
const JOINS: Record<In, Set<string>> = { // those that join one statement to another, and say nothing of it themselves
  en: new Set(split("and but so then because while when as though although yet however still meanwhile even also too just sadly luckily finally eventually suddenly fortunately unfortunately")),
  hi: new Set(split("और तो भी ही फिर लेकिन मगर परंतु परन्तु किंतु किन्तु हालाँकि हालांकि जबकि इसलिए आखिर आख़िर अंततः अचानक")),
  mr: new Set(split("आणि व तर पण मग परंतु परन्तु किंतु मात्र तरी तरीही जरी म्हणून अखेर अचानक")),
};
export const isJoin = (x: string, l?: Language) => JOINS[l ?? "en"].has(x);
const LITTLE: Record<In, Set<string>> = {
  en: new Set(split("had has have having do does did whose which than into onto")),
  hi: new Set(split("और या कि का की के को से में मे पर ने है हैं था थी थे हो हुआ हुई हुए गया गई गए यह वह ये वे इस उस इन उन जो तो भी ही फिर यहाँ यहां वहाँ वहां")),
  mr: new Set(split("आणि व किंवा की चा ची चे च्या ला ने मध्ये आहे आहेत होता होती होते होत्या हा ही हे तो ती ते त्या या जो जी जे तर पण मग येथे तेथे")),
};
// Whether some words say anything: more than "and then". "They were not" does, for it turns what was said.
export const says = (s: string, l?: Language) => wordsIn(s.replace(/(?<=\p{L})['’‘](?:s|re|ve|ll|d|m)(?![\p{L}\p{M}])/giu, "")).some((x) => isNot(x, l) || !(LITTLE[l ?? "en"].has(x) || isJoin(x, l) || (!l && !saysAny(x))));
// Little words that make another statement of the same words: who did it to whom, and whether it was. In Hindi and Marathi nearly each of
// them may, so there it is all but those that only join.
const LEADS = new Set(split("by to for from with against without of")), WHO = new Set(split("he she they we you i him her them us me or if"));
const BE = new Set(split("is are was were be been being am")), NOT_BE = new Set(split("isnt arent wasnt werent aint"));
const AFTER_BE = new Set(split("the a an his her their its our my your this that these those in on at of from by with there here")); // then it is no form of a verb
export const leads = (x: string, l?: Language) => (l ? LITTLE[l].has(x) : LEADS.has(x));
// Words of doubt: what "may have been" so is not said to be so. "next": those that are about the words behind them, and go with them.
const DOUBT: Record<In, Set<string>> = {
  en: new Set(split("say says said story tale legend legends myth rumour rumours rumor rumors according claim claims claimed think thinks thought believe believes believed if")),
  hi: new Set(split("शायद लगभग संभवतः सम्भवतः संभवत कथित कहते कहा सकता सकती सकते किंवदंती अगर यदि")),
  mr: new Set(split("कदाचित बहुधा जवळजवळ जवळपास कथित म्हणतात म्हणे आख्यायिका दंतकथा जर")),
};
const DOUBT_NEXT = new Set(split("may might could would perhaps maybe probably possibly nearly almost apparently seemingly allegedly reportedly supposedly likely"));
export const doubtOf = (x: string, l?: Language): "next" | "all" | undefined => (DOUBT[l ?? "en"].has(x) ? "all" : !l && DOUBT_NEXT.has(x) ? "next" : undefined);
// Who says so, in a sentence that is about nothing but the doubt: "Some people say so."
const SAYERS: Record<In, Set<string>> = { en: new Set(split("some many most few people others")), hi: new Set(split("ऐसा यही कुछ कई लोग")), mr: new Set(split("असे असं काही अनेक लोक")) };
// How the word at `i` turns the others, if it does. "Had been" and "is being" are one form, and so are "is" and "was".
export const turnsIn = (words: string[], i: number, l?: Language): string[] => {
  const x = words[i];
  if (l) return isNot(x, l) || (LITTLE[l].has(x) && !isJoin(x, l)) ? [x] : [];
  const next = words.slice(i + 1).find((y) => !isNot(y) && !isJoin(y)), be = next !== undefined && !BE.has(next) && !AFTER_BE.has(next) ? ["be"] : [];
  return NOT_BE.has(x) ? [...be, "not"] : isNot(x) ? ["not"] : BE.has(x) ? be : LEADS.has(x) || WHO.has(x) ? [x] : [];
};
// ---- how a statement is said ----
// A word of a text as it is compared: where it stands, and whether it says nothing by itself.
export type Read = { from: number; to: number; key: string; little: boolean };
export type Sentence = { text: string; words: Read[] };
export const ENDS = /[.!?।…]["”’)]*\s|\n/;
export const breaks = (text: string, a: Read, b: Read) => ENDS.test(text.slice(a.to, b.from));
// The words of the sentence, or the sentences, that some of a text stand in.
export const sentenceOf = <T extends Read>(text: string, words: T[], first: T, last = first): T[] => {
  let i = words.indexOf(first), k = words.indexOf(last) + 1;
  while (i && !breaks(text, words[i - 1], words[i])) i--;
  while (k < words.length && !breaks(text, words[k - 1], words[k])) k++;
  return words.slice(i, k);
};
// The sentence that a statement ends in, and a "Some say so." behind it, which is about it.
export const statedIn = (text: string, words: Read[], last: Read, l?: Language): Sentence => {
  const own = sentenceOf(text, words, last), behind = words[words.indexOf(own.at(-1)!) + 1], more = behind ? sentenceOf(text, words, behind) : [];
  return { text, words: more.some((w) => doubtOf(w.key, l)) && more.every((w) => w.little || doubtOf(w.key, l) || SAYERS[l ?? "en"].has(w.key)) ? [...own, ...more] : own };
};
// Whether a "may have" or a "some say" went, so that what was doubted is now said for sure. One that went with its words is no matter.
export const lostDoubt = (old: Sentence, now: Sentence, l?: Language): boolean => {
  const doubts = ({ text, words }: Sentence) => words.flatMap((w, i) => { const sort = text.slice(w.from, w.to) === "May" ? undefined : doubtOf(w.key, l); return sort ? [{ i, sort }] : []; });
  const left = doubts(old).filter(({ i, sort }) => { const of = sort === "next" && old.words.slice(i + 1).find((w) => !w.little && !doubtOf(w.key, l)); return !of || now.words.some((w) => sameStem(w.key, of.key, l)); });
  return left.length > doubts(now).length;
};
// The words between two of a text, with the little ones beside them that belong to the same clause.
export const clauseOf = <T extends Read>(text: string, words: T[], first: T, last: T, l?: Language): T[] => {
  const reach = (i: number, by: 1 | -1) => {
    let k = i;
    for (;;) {
      const x = words[k + by];
      if (!x || /[^\s'’‘"“”-]/.test(text.slice(...(by > 0 ? [words[k].to, x.from] : [x.to, words[k].from]) as [number, number])) || isJoin(x.key, l)) return k;
      if (!x.little) return i;
      k += by;
    }
  };
  return words.slice(reach(words.indexOf(first), -1), reach(words.indexOf(last), 1) + 1);
};
// Whether one of the words that turn a statement came or went. One that only went with what it led to ("by rebels") does not.
export const isTurned = <T extends Read>(old: T[], now: T[], stays: (w: T) => boolean, l?: Language): boolean => {
  const read = (all: T[]) => all.flatMap((w, i) => turnsIn(all.map((x) => x.key), i, l).map((key) => ({ key, i }))), a = read(old), b = read(now), pairs = pairsOf(a.map((x) => x.key), b.map((x) => x.key)), kept = new Set(pairs.map(([x]) => x));
  const led = (i: number) => (l ? old.slice(0, i).reverse() : old.slice(i + 1)).find((x) => !x.little); // in Hindi and Marathi it stands behind its word
  return pairs.length < b.length || a.some((x, j) => !kept.has(j) && !(leads(old[x.i].key, l) && led(x.i) && !stays(led(x.i)!)));
};
// Whether a sentence states something with a verb: "He was killed", "They fled". Not "Just imagine", which says nothing of anybody.
const SUBJECT: Record<In, Set<string>> = { en: new Set(split("he she they it")), hi: new Set(split("वह वो यह वे ये")), mr: new Set(split("तो ती ते त्या हा ही हे")) };
const WAS: Record<In, Set<string>> = { en: BE, hi: new Set(split("है हैं था थी थे हो हुआ हुई हुए गया गई गए")), mr: new Set(split("आहे आहेत होता होती होते होत्या")) };
export const isStated = (words: Read[], l?: Language): boolean => {
  const loud = words.findIndex((w) => !w.little), of = l ?? "en", has = (all: Read[], what: Set<string>) => all.some((w) => what.has(w.key));
  // In Hindi and Marathi the "was" stands behind its word.
  return loud >= 0 && (has(words.slice(0, loud), SUBJECT[of]) || has(l ? words.slice(loud + 1) : words.slice(0, loud), WAS[of]) || (!l && /\p{L}{2}[^e]ed$/u.test(words[loud].key)));
};

// ---- words that no spelling makes of another ----
const OTHERS: Record<In, string[]> = {
  en: split("somebody everybody one before after until till since most less more first second third half twice both"),
  hi: split("सितम्बर नवम्बर दिसम्बर फरवरी अक्तूबर इतवार बृहस्पतिवार कोई किसी सब पहले बाद पूर्व तक एक पहला पहली दूसरा दूसरी दूसरे तीसरा तीसरी तीसरे"),
  mr: split("सब कोणी कुणी कोणीही आधी नंतर पूर्वी पर्यंत एक पहिला पहिली पहिले दुसरा दुसरी दुसरे तिसरा तिसरी तिसरे"),
};
const daysIn = (l: In) => new Set(([{ month: "long" }, { month: "short" }, { weekday: "long" }, { weekday: "short" }] as Intl.DateTimeFormatOptions[]).flatMap((o) => Array.from({ length: 12 }, (_, i) => wordsIn(new Intl.DateTimeFormat(l, { ...o, timeZone: "UTC" }).format(new Date(Date.UTC(2024, i, i + 1)))).at(-1)!)));
const DAYS: Record<In, Set<string>> = { en: daysIn("en"), hi: daysIn("hi"), mr: daysIn("mr") }; // months and weekdays
const TURNS: Record<In, Set<string>> = { en: new Set([...NOT.en, ...DAYS.en, ...OTHERS.en]), hi: new Set([...NOT.hi, ...DAYS.hi, ...OTHERS.hi]), mr: new Set([...NOT.mr, ...DAYS.mr, ...OTHERS.mr]) };
const SAME_NOT = [split("नहीं नही नहि नहिं"), split("नाही नाहि"), split("नाहीत नाहित")]; // one word, and how it is mostly misspelt
const SAME = [["a", "an"]], GRAMMAR = [["was", "were"], ["is", "are"], ["has", "have"], ["do", "does"], ["this", "these"]];
// How many letters have to change, come, go or trade places to make one word the other.
const apart = (one: string, other: string): number => {
  const a = Array.from(one), b = Array.from(other), rows = [Array.from({ length: b.length + 1 }, (_, k) => k)];
  a.forEach((x, i) => {
    const row = [i + 1];
    b.forEach((y, k) => row.push(Math.min(rows[i][k + 1] + 1, row[k] + 1, rows[i][k] + (x === y ? 0 : 1), i && k && x === b[k - 1] && y === a[i - 1] ? rows[i - 1][k - 1] + 1 : Infinity)));
    rows.push(row);
  });
  return rows[a.length][b.length];
};

// ---- a change of words ----
// 0: a mistake put right, for the old word was none. 1: maybe, or another word: a person says so. 2: something else is said.
type Grade = 0 | 1 | 2;
type About = { others: Set<string>; names: Map<string, boolean>; l?: Language }; // others: words the rest of the post has. names: see namesIn()
const gradeOf = (old: string, now: string, { others, names, l }: About): Grade => {
  if (old === now) return 0;
  const pair = (all: string[][]) => all.some((p) => p.includes(old) && p.includes(now));
  if (!l && (pair(SAME) || sameSpelt(old) === sameSpelt(now))) return 0;
  if (l && pair(SAME_NOT)) return 1;
  if (!l && pair(GRAMMAR)) return 1;
  const turns = TURNS[l ?? "en"], loud = (x: string) => /\p{N}|[%°\p{Sc}]/u.test(x) || turns.has(x) || counted(x) !== x || (["hi", "mr", undefined] as const).some((o) => numbersIn(x, o).length) || sweepingIn(x, l).length > 0;
  const far = apart(old, now), none = !l && words().size > 0 && !isWord(old) && !others.has(old);
  // A misspelt word mostly has its first letter right, or has it in the second place: Hte.
  if (loud(old) || far > (Math.min(old.length, now.length) < 4 ? 1 : 2) || (old[0] !== now[0] && !(old[0] === now[1] && old[1] === now[0] && old.slice(2) === now.slice(2)))) return 2;
  if ((/er$/.test(old) && /est$/.test(now)) || (/est$/.test(old) && /er$/.test(now))) return 2;
  // In Hindi and Marathi nobody can say that a word is none, so a month that is only misspelt is asked about.
  if (l && DAYS[l].has(now)) return [...DAYS[l]].some((x) => x !== now && apart(old, x) <= far) ? 2 : 1;
  // January may only come of a word that is none. "Juny" may be June or July, so that is asked.
  if (loud(now)) return !none || /\p{N}/u.test(now) ? 2 : [...turns, ...NUMBER_WORDS].some((x) => x !== now && apart(old, x) <= far) ? 1 : 0;
  // A name that is not on the list may well be one: Kenya. Only at the start of a sentence can an ordinary word show that it was none.
  return none && (!names.has(old) || (names.get(old) && [now, now.replace(/s$/, ""), now.replace(/es$/, "")].some((x) => words().has(x)))) ? 0 : 1;
};
// The words of a text that have a capital, and whether they have it only where a sentence begins.
const namesIn = (s: string) => {
  const all = new Map<string, boolean>();
  for (const part of s.split(/(?<=[.!?।:\n]["”’)]*)\s+/)) cut(part).forEach((x, i) => { if (/^\p{Lu}/u.test(x)) all.set(x.toLowerCase(), !i && (all.get(x.toLowerCase()) ?? true)); });
  return all;
};
// What a number is counted in. After a number it never changes unseen, not even when it is misspelt: only metre and meter are the same.
const UNIT = /^(?:(?:kilo|centi|milli)?(?:met(?:re|er)|gram|lit(?:re|er))|kilo|km|cm|mm|kg|feet|foot|inch(?:e)?|mile|yard|tonne|ton|gallon|pint|barrel|acre|hectare|degree|percent|pound|ounce|knot|second|minute|hour|day|night|week|month|year|decade|century|centurie|rupee|dollar|euro|cent|yen|hundred|thousand|million|billion|lakh|crore|dozen)s?$/;
const isNumber = (x: string, l?: Language) => /\p{N}/u.test(x) || numbersIn(x, l).length > 0 || (!l && counted(x) !== x);
// A word typed twice in a row, without the second one where that is gone in `now`. In "no no", "ten ten" and "I saw it. It fell" nothing
// is typed twice, and "कभी कभी", "had had" and "Bora Bora" may be right, so those are asked about.
const once = (old: string, now: string, l?: Language): { old: string; gone: Change[] } => {
  const gone: Change[] = [], twice = (s: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}'’-])(${s})((?:\\s+\\1)+)(?![\\p{L}\\p{M}\\p{N}'’-])`, "giu");
  const text = old.replace(twice("[\\p{L}\\p{M}\\u200c\\u200d]+"), (all: string, word: string, more: string) => {
    const x = wordsIn(word)[0];
    if (!x || NOT[l ?? "en"].has(x) || isNumber(x, l) || twice(word).test(now)) return all;
    const name = more.trim().split(/\s+/).every((y) => /^\p{Lu}/u.test(y));
    gone.push({ was: wordsIn(all).join(" "), now: x, grade: l || name || /^(?:had|that)$/.test(x) ? 1 : 0 });
    return word;
  });
  return { old: text, gone };
};
export type Change = { was: string; now: string; grade: Grade };
// Every place where two texts have other words, and what kind of change it is. A word written in two that was one, or in one that
// was two, is spelling, and so are marks and capitals. `whole`: the text that the old words are a part of.
export const changesIn = (old: string, now: string, others: Set<string>, l?: Language, whole = old): Change[] => {
  const { old: single, gone } = once(old, now, l), a = wordsIn(single), b = wordsIn(now), about: About = { others, l, names: namesIn(whole) }, none = (x: string[]) => x.some((y) => NOT[l ?? "en"].has(y));
  const graded = (was: string, is: string, before = ""): Change => {
    const grade = gradeOf(was, is, about);
    return { was, now: is, grade: !grade && (UNIT.test(was) || UNIT.test(is)) && sameSpelt(was) !== sameSpelt(is) && isNumber(before, l) ? 1 : grade };
  };
  const best = (x: string[], y: string[], before?: string): Change[] => {
    if (!x.length || !y.length) return x.length === y.length ? [] : [{ was: x.join(" "), now: y.join(" "), grade: 2 }];
    const ways = [[...(x[0] === y[0] ? [] : [graded(x[0], y[0], before)]), ...best(x.slice(1), y.slice(1), x[0])],
      ...([[1, 2], [2, 1]] as const).filter(([i, k]) => x.length >= i && y.length >= k && x.slice(0, i).join("") === y.slice(0, k).join("") && none(x.slice(0, i)) === none(y.slice(0, k))).map(([i, k]) => best(x.slice(i), y.slice(k), x[i - 1]))];
    const worst = (all: Change[]) => Math.max(0, ...all.map((c) => c.grade));
    return ways.sort((p, q) => worst(p) - worst(q))[0];
  };
  let i = 0, k = 0;
  return [...gone, ...[...pairsOf(a, b), [a.length, b.length]].flatMap(([x, y]) => {
    const was = a.slice(i, x), is = b.slice(k, y), all = best(was, is, a[i - 1]);
    [i, k] = [x + 1, y + 1];
    return all.some((c) => c.grade === 2) ? [{ was: was.join(" "), now: is.join(" "), grade: 2 as const }] : all;
  })];
};
export const worstOf = (all: Change[]): Grade => Math.max(0, ...all.map((c) => c.grade)) as Grade;
// The words that took the place of some words of a text by nothing but a correction, and whether a person has to say that what
// stood behind the old ones still holds.
export const corrected = (old: string, was: string, now: string, others: Set<string>, l?: Language): { now: string; sure: boolean } | undefined => {
  const is = placeOf(old, was, now), grade = is === undefined ? 2 : worstOf(changesIn(was, is, others, l, old));
  return grade === 2 ? undefined : { now: is!, sure: grade === 0 };
};
// The numbers of a text have to be the same, but for one whose word was misspelt.
export const spellIn = (s: string, all: Change[]) => all.filter((c) => c.grade < 2 && !/\s/.test(`${c.was}${c.now}`)).reduce((t, c) => t.replace(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${c.was.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{M}\\p{N}])`, "giu"), c.now), s);
