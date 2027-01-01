// Words that make a claim of their own: every, only, never, the oldest. A page may say how a thing looks and
// still not say that all of them do. Which words count is a short list, and so is where they are harmless: a
// use that is on neither is asked about once. Not on it: best and worst, which are a taste, and "most people".
import type { Language } from "../../src/language";
import { numbersIn } from "../number-rules";

type Use = { before: string; after: string; word: string; number: boolean; every: boolean }; // after: up to the end of the sentence. number: one comes next. every: and then minutes or metres
type Rule = { find: RegExp; harmless?: (u: Use) => boolean };
const either = (...tests: RegExp[]) => (s: string) => tests.some((t) => t.test(s));

// ---- English ----
const APART = /^ ?(?:seconds?|minutes?|hours?|days?|weeks?|months?|years?|met(?:re|er)s?|kilomet(?:re|er)s?|km|miles?|feet|steps?|सेकंड|मिनट|घंट|दिन|हफ़?्त|महीन|साल|मीटर|किलोमीटर|किमी)/iu;
const HEDGED = /\b(?:one of|among|some of|part of) (?:[\p{L}\p{M}’'-]+ ){1,3}$/iu; // "one of the world's oldest" claims little
const ITS_OWN = /\b(?:its|their|his|her|my|our|your) $/i; // "its deepest level": of itself, not of all
const THE = /(?:\bthe|[’']s) $/i;
const PLAIN_FIRST = /^ (?:World War|floor|stor(?:e?y|ies)|levels?|steps?|stops?|day|night|morning|week|month|half|century|millennium|thing|name|clues?|signs?|hints?|questions?|reasons?|parts?|lines?|look|sight|class|aid|light|slides?|of (?:January|February|March|April|May|June|July|August|September|October|November|December))\b/i;
const english: Rule[] = [
  { find: /\bevery(?:one|body|thing|where)?\b/gi, harmless: ({ after, every }) => every || /^ (?:other|few|so often|now and then)\b/i.test(after) },
  { find: /\ball\b/gi, harmless: ({ before, after }) => (/\b(?:at|after|above|in|first of) $/i.test(before) && /^(?:[,.;:!?]|$)/.test(after)) || /\bnot $/i.test(before) || /^ (?:the way|right|along|around|at once|of a sudden)\b/i.test(after) },
  { find: /\bonly\b/gi, harmless: ({ before, after, number }) => (!THE.test(before) && (number || /^(?::| an? | that\b)/i.test(after))) || /\bnot $/i.test(before) || HEDGED.test(before) },
  { find: /\balways\b/gi, harmless: ({ before }) => /\bas $/i.test(before) },
  { find: /\bnever\b/gi, harmless: ({ after }) => /^ mind\b/i.test(after) },
  { find: /\b(?:nobody|no[ -]one|none|no other|nowhere else)\b/gi, harmless: ({ after }) => /^ other than\b/i.test(after) },
  {
    find: /\bfirst\b/gi,
    harmless: ({ before, after, word, number }) => number || PLAIN_FIRST.test(after) || HEDGED.test(before) || ITS_OWN.test(before)
      || (word === "First" && /\p{Lu}[\p{L}\p{M}’'-]* the $/u.test(before)) // Bhimdev the First
      || (before.trim() ? !THE.test(before) && !/^ ever\b/i.test(after) : /^(?:[,:]| (?:they|he|she|it|we|you|I|the|an?)\b)/i.test(after)), // at first, first built. "First, soak it"
  },
  { find: /\b(?:old|larg|bigg|small|tall|high|long|deep|great|earli|fast|rich|cheap)est\b/gi, harmless: ({ before }) => HEDGED.test(before) || ITS_OWN.test(before) },
  { find: /\bmost\b/gi, harmless: ({ before, after }) => !THE.test(before) || HEDGED.test(before) || /^ of the\b/i.test(after) || /\bat the $/i.test(before) }, // most of the, most people, at most
];

// ---- Hindi and Marathi ----
const whole = (words: string) => new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, "gu");
const starts = (u: Use) => !u.before.trim();
const hindi: Rule[] = [
  { find: whole("हर"), harmless: ({ before, after, every }) => every || /हर[ -]$/u.test(before) || either(/^[ -]हर(?![\p{L}\p{M}])/u, /^ (?:तरफ़?|ओर|बार|कदम|क़दम)(?![\p{L}\p{M}])/u)(after) },
  { find: whole("प्रत्येक|सभी|सब|हमेशा|एकमात्र|इकलौत[ाीे]|सर्वाधिक") },
  { find: whole("सार[ाीे]"), harmless: ({ before }) => /(?:बहुत|ढेर|इतन[ाीे]|कई) $/u.test(before) }, // lots of
  { find: whole("सिर्फ़?|केवल"), harmless: ({ before, after, number }) => number || /(?:^| )(?:न|ना|नहीं) $/u.test(before) || /बल्कि/u.test(after) },
  { find: whole("कभी(?: भी)?(?: [\\p{L}\\p{M}]+){0,2} नहीं"), harmless: ({ before }) => /कभी[ -]$/u.test(before) },
  { find: whole("कोई(?: भी)? नहीं|किसी(?: भी)?(?: ने| को)(?: भी)? नहीं") },
  { find: whole("पहल[ाी]"), harmless: ({ after, number }) => number || /^ (?:मंज़?िल|दिन|रात|सदी|शताब्दी|नज़?र|हफ़?्त|महीन|क़?दम|सीढ़?ी|पड़?ाव|झलक|विश्व ?युद्ध)/u.test(after) },
  { find: whole("(?:भारत|देश|दुनिया|विश्व|एशिया) के पहले") }, // पहले alone is mostly "before"
  { find: whole("सबसे"), harmless: (u) => /में से (?:एक|कुछ)/u.test(u.after) || (starts(u) && /^ पहले(?![\p{L}\p{M}])/u.test(u.after)) },
];
const marathi: Rule[] = [
  { find: whole("प्रत्येक(?!ी)[\\p{L}\\p{M}]*|नेहमीच?|कधीच|एकमेव") }, // प्रत्येकी is "each", of a price
  { find: whole("सर्व(?:च|ां(?!त)[\\p{L}\\p{M}]*)?|सगळ(?!्यात(?![\\p{L}\\p{M}]))[\\p{L}\\p{M}]+") },
  { find: whole("फक्त|केवळ"), harmless: ({ after, number }) => number || /(?:नाही|नव्हे),? तर|नसून/u.test(after) },
  { find: whole("कधीही(?: [\\p{L}\\p{M}]+){0,3} (?:नाही|नव्ह[\\p{L}\\p{M}]+)") },
  { find: whole("(?:को|कु)णीच|(?:को|कु)णालाच|(?:को|कु)णी(?:ही)?(?: [\\p{L}\\p{M}]+){0,2} (?:नाही|नव्ह[\\p{L}\\p{M}]+)|(?:को|कु)णालाही(?: [\\p{L}\\p{M}]+){0,2} (?:नाही|नव्ह[\\p{L}\\p{M}]+)") },
  {
    find: whole("पहिल(?:ा|ी|े|्या|्यांदा)च?"),
    harmless: ({ before, after, number }) => number || /^ (?:मजल|दिवस|दिवश|रात्र|शतक|आठवड|महिन|पायरी|पाऊल|टप्प|महायुद्ध|नजर|दृष्ट)/u.test(after)
      || (!!before.trim() && /^ (?:या|ह्या|यान|याच|यां)[\p{L}\p{M}]*/u.test(after)), // भीमदेव पहिला याच्या: the First
  },
  { find: whole("सर्वा(?:ं)?त|सगळ्यात"), harmless: (u) => /पैकी (?:एक|काही)/u.test(u.after) || (starts(u) && /^ (?:आधी|प्रथम|पहिल)/u.test(u.after)) },
];
const RULES: Record<Language | "en", Rule[]> = { en: english, hi: hindi, mr: marathi };
const ABOUT = /^ ?(?:(?:about|around|some|just|roughly|लगभग|क़?रीब|सुमारे|जवळपास|अंदाजे) )?/iu;

// Where a place in the NFC form of a text is in the text itself, whose letters may be stored in pieces.
const placeIn = (text: string, all: string) => {
  if (text === all) return { from: (i: number) => i, to: (i: number) => i };
  const chunks: { at: number; end: number; raw: number; stop: number }[] = [];
  let at = 0;
  for (const m of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const end = at + m[0].normalize("NFC").length;
    chunks.push({ at, end, raw: m.index, stop: m.index + m[0].length });
    at = end;
  }
  return { from: (i: number) => chunks.find((c) => i < c.end)?.raw ?? text.length, to: (i: number) => chunks.find((c) => i <= c.end)?.stop ?? text.length };
};
// Every place a sweeping word stands in a text, counted in that text as it is given.
export type SweepAt = { from: number; to: number; word: string };
export const sweepsAt = (text: string, language?: Language): SweepAt[] => {
  const all = text.normalize("NFC"), numbers = numbersIn(all, language).filter((n) => n.amount), found: { at: number; word: string }[] = [];
  for (const { find, harmless } of RULES[language ?? "en"])
    for (const m of all.matchAll(find)) {
      const end = m.index + m[0].length, rest = all.slice(end), next = end + ABOUT.exec(rest)![0].length;
      const before = all.slice(0, m.index).split(/[.!?।…:\n]\s/).at(-1)!, stop = rest.search(/[.!?।\n](?:\s|$)/);
      const count = numbers.find((n) => n.from === next), then = count ? all.slice(count.to) : ""; // "every hundred-rupee note" counts nothing
      const use: Use = { before, after: stop < 0 ? rest : rest.slice(0, stop + 1), word: m[0], number: !!count && !/^-\p{L}/u.test(then), every: APART.test(then) };
      if (!harmless?.(use)) found.push({ at: m.index, word: m[0] });
    }
  const place = placeIn(text, all);
  return found.sort((a, b) => a.at - b.at).map((f) => ({ from: place.from(f.at), to: place.to(f.at + f.word.length), word: f.word }));
};
// The sweeping words of a text as they stand in it, each once.
export const sweepingIn = (text: string, language?: Language): string[] => {
  const seen = new Set<string>();
  return sweepsAt(text, language).filter((f) => !seen.has(f.word.toLowerCase()) && seen.add(f.word.toLowerCase())).map((f) => f.word);
};
