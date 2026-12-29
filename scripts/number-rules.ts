// Finds the numbers in a text and what they are worth, in digits or in words, in English, Hindi and Marathi.
import type { Language } from "../src/language";

// "One" and "two" are left out: they are mostly not amounts ("one night", "the two").
const NUMBER = /\p{Nd}|\b(three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|billions?|dozens?|half|twice)\b/iu;
export type Found = { said: string; value: string; from: number; to: number; amount: boolean };

// ---- English ----
// "Three hundred" is 300, "forty-five" is 45, and "nineteen eighty" is 1980.
const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const TIMES: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const ENGLISH = `(?:${[...UNITS, ...TENS, ...Object.keys(TIMES)].join("|")})`;
const IN_WORDS = new RegExp(`\\b${ENGLISH}(?:(?:[ -]|(?<=hundred|thousand|million|billion) and )${ENGLISH})*\\b`, "gi");
const valueOf = (words: string) => {
  let whole = 0, part = 0, ten = false; // ten: the word before was twenty, thirty and so on
  for (const w of words.toLowerCase().split(/[ -]/)) {
    if (w === "and") continue;
    if (w === "hundred") part = (part || 1) * 100;
    else if (TIMES[w]) { whole += (part || 1) * TIMES[w]; part = 0; }
    else {
      const n = TENS.includes(w) ? (TENS.indexOf(w) + 2) * 10 : UNITS.indexOf(w);
      // Added to a hundred, or a unit to a ten. Any others are said side by side, as in a year.
      part = part % 100 === 0 || (ten && n > 0 && n < 10) ? part + n : part * (n < 10 ? 10 : 100) + n;
    }
    ten = TENS.includes(w);
  }
  return whole + part;
};

// ---- Hindi and Marathi ----
// Spelt the same for looking up: without the dot under a letter, and one way for what is written in two.
const bare = (w: string) => w.normalize("NFD").replace(/[\u093c\u200c\u200d]/g, "").replace(/ँ/g, "ं").replace(/ट्ठ/g, "ठ्ठ").replace(/ष्ठ/g, "ष्ट").replace(/न्द/g, "ंद");
// 0 to 99, each with the other ways it is spelt.
const TO_99 = {
  hi: `शून्य एक दो तीन चार पांच छह/छः/छ/छे/छै सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह/सतरह अठारह/अट्ठारह उन्नीस
    बीस इक्कीस बाईस/बाइस तेईस/तेइस चौबीस/चौबिस पच्चीस/पच्चिस/पचीस छब्बीस सत्ताईस/सत्ताइस/सताईस/सताइस अट्ठाईस/अट्ठाइस/अठाईस/अठाइस उनतीस/उन्तीस तीस इकतीस/इकत्तीस बत्तीस तैंतीस/तेंतीस/तैतीस/तेतीस चौंतीस/चौतीस पैंतीस/पैतीस छत्तीस/छतीस सैंतीस/सैतीस अड़तीस/अड़त्तीस उनतालीस/उन्तालीस/उनचालीस
    चालीस इकतालीस बयालीस/बियालीस तैंतालीस/तेंतालीस/तिरतालीस/तैतालीस/तेतालीस चौवालीस/चवालीस/चौंवालीस/चौआलीस पैंतालीस/पैतालीस छियालीस/छयालीस सैंतालीस/सैतालीस अड़तालीस उनचास/उन्चास पचास इक्यावन बावन तिरपन/तिरेपन चौवन/चौअन पचपन छप्पन सत्तावन/सतावन अट्ठावन/अठावन उनसठ
    साठ इकसठ बासठ तिरसठ/तिरेसठ चौंसठ/चौसठ पैंसठ/पैसठ छियासठ/छयासठ सड़सठ/सरसठ अड़सठ उनहत्तर/उनहतर सत्तर इकहत्तर/इकहतर बहत्तर तिहत्तर/तिहतर चौहत्तर/चौहतर पचहत्तर/पिचहत्तर/पचहतर/पिछत्तर/पिछहत्तर छिहत्तर/छिहतर/छियत्तर सतहत्तर/सतहतर/सतत्तर अठहत्तर/अठहतर/अठत्तर उनासी/उन्यासी/उन्नासी
    अस्सी इक्यासी बयासी तिरासी चौरासी पचासी/पिचासी/पच्चासी छियासी सत्तासी/सतासी अट्ठासी/अठासी नवासी नब्बे/नव्वे इक्यानवे/इक्यानबे/इक्यानवें बानवे/बानबे/बानवें तिरानवे/तिरानबे/तिरानवें चौरानवे/चौरानबे/चौरानवें पचानवे/पचानबे/पंचानवे/पंचानबे/पचानवें/पिचानवे/पिचानबे छियानवे/छियानबे/छियानवें सत्तानवे/सत्तानबे/सत्तानवें/सतानवे अट्ठानवे/अट्ठानबे/अठानवे/अठानबे/अट्ठानवें निन्यानवे/निन्यानबे/निन्यानवें/निनानवे`,
  mr: `शून्य एक दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस
    वीस एकवीस बावीस तेवीस/तेविस चोवीस/चोविस पंचवीस/पंचविस सव्वीस सत्तावीस/सत्ताविस अठ्ठावीस/अठावीस/अठ्ठाविस एकोणतीस/एकूणतीस तीस एकतीस बत्तीस तेहतीस/तेहेतीस/तेतीस चौतीस पस्तीस छत्तीस सदतीस अडतीस एकोणचाळीस/एकूणचाळीस
    चाळीस एक्केचाळीस/एकेचाळीस बेचाळीस त्रेचाळीस चव्वेचाळीस/चवेचाळीस पंचेचाळीस सेहेचाळीस/शेहेचाळीस/सेचाळीस/शेचाळीस सत्तेचाळीस अठ्ठेचाळीस एकोणपन्नास/एकूणपन्नास पन्नास एक्कावन्न/एकावन्न बावन्न त्रेपन्न चोपन्न/चौपन्न पंचावन्न छप्पन्न सत्तावन्न अठ्ठावन्न एकोणसाठ/एकूणसाठ
    साठ एकसष्ट बासष्ट त्रेसष्ट चौसष्ट पासष्ट सहासष्ट सदुसष्ट/सदूसष्ट अडुसष्ट/अडूसष्ट/अडसष्ट एकोणसत्तर/एकूणसत्तर सत्तर एक्काहत्तर/एकाहत्तर/एक्याहत्तर बाहत्तर/ब्याहत्तर त्र्याहत्तर/त्रेहत्तर चौर्याहत्तर पंच्याहत्तर/पंचाहत्तर शहात्तर/शहाहत्तर सत्त्याहत्तर/सत्याहत्तर/सत्ताहत्तर अठ्ठ्याहत्तर/अठ्याहत्तर/अठ्ठाहत्तर एकोणऐंशी/एकोणाऐंशी/एकोण्याऐंशी/एकूणऐंशी
    ऐंशी एक्क्याऐंशी/एक्याऐंशी/एक्काऐंशी ब्याऐंशी/ब्यांशी त्र्याऐंशी/त्र्यांशी चौर्याऐंशी/चौर्यांशी पंच्याऐंशी/पंचाऐंशी/पंच्यांशी शहाऐंशी सत्त्याऐंशी/सत्याऐंशी/सत्ताऐंशी अठ्ठ्याऐंशी/अठ्याऐंशी/अठ्ठाऐंशी/अठ्ठ्यांशी एकोणनव्वद/एकूणनव्वद नव्वद एक्क्याण्णव/एक्याण्णव/एक्काण्णव ब्याण्णव त्र्याण्णव चौर्याण्णव पंच्याण्णव/पंचाण्णव शहाण्णव सत्त्याण्णव/सत्याण्णव/सत्ताण्णव अठ्ठ्याण्णव/अठ्याण्णव/अठ्ठाण्णव नव्व्याण्णव/नव्याण्णव/नव्वाण्णव`,
};
// One piece of a number: a value, something it is multiplied by, a half or quarter for the next, or a word
// that is an amount but has no one value, like "thousands".
type Piece = { unit: number } | { times: number } | { add: number } | { loose: true };
const lookUp = (units: string, more: Record<string, Piece>) => {
  const all = new Map<string, Piece>();
  units.split(/\s+/).forEach((ways, n) => ways.split("/").forEach((w) => all.set(bare(w), { unit: n })));
  for (const [ways, piece] of Object.entries(more)) for (const w of ways.split("/")) all.set(bare(w), piece);
  return all;
};
const KNOWN: Record<Language, Map<string, Piece>> = {
  hi: lookUp(TO_99.hi, {
    सौ: { times: 100 }, "हज़ार": { times: 1e3 }, लाख: { times: 1e5 }, "करोड़": { times: 1e7 }, अरब: { times: 1e9 }, खरब: { times: 1e11 },
    "साढ़े": { add: 0.5 }, सवा: { add: 0.25 }, पौने: { add: -0.25 }, "आधा/आधी/आधे": { unit: 0.5 }, पौन: { unit: 0.75 }, "डेढ़": { unit: 1.5 }, "ढाई/अढ़ाई": { unit: 2.5 },
    "दर्जन/दर्जनों/सैकड़ा/सैकड़ों/हज़ारों/लाखों/करोड़ों/अरबों/दोगुना/दोगुनी/दोगुने/दुगुना/दुगुनी/दुगुने/दुगना/दुगनी/दुगने/तिगुना/तिगुनी/तिगुने/तिहाई/चौथाई": { loose: true },
  }),
  mr: lookUp(TO_99.mr, {
    "शंभर": { unit: 100 }, हजार: { times: 1e3 }, लाख: { times: 1e5 }, कोटी: { times: 1e7 }, अब्ज: { times: 1e9 },
    साडे: { add: 0.5 }, सव्वा: { add: 0.25 }, पावणे: { add: -0.25 }, "अर्धा/अर्धी/अर्धे/अर्धं/अर्ध्या/निम्मा/निम्मी/निम्मे/निम्म्या": { unit: 0.5 }, "पाऊण": { unit: 0.75 }, "दीड": { unit: 1.5 }, "अडीच": { unit: 2.5 },
    "डझन/डझनभर/शेकडो/हजारो/लाखो/कोट्यवधी/कोट्यावधी/लक्षावधी/अब्जावधी/दुप्पट/तिप्पट/चौपट/तृतीयांश/चतुर्थांश": { loose: true }, तिन्ही: { unit: 3 },
  }),
};
// Marathi writes "hundred" and what comes after a number onto it: तीनशे, सातशेहून, साडेतीन, हजारांचा.
const ENDING = /(?:ा|ां|ं)?(?:ही|च|ला|ना|नी|त|चा|ची|चे|चं|च्या|हून|पासून|पर्यंत|पेक्षा|मध्ये|मधून|साठी|वर|पैकी|जण|जणांनी|जणांना|जणांचा|जणांची|जणांचे|पट)$/;
const PEOPLE: [RegExp, number][] = [[/^तिघ(?:े|ी|ं|ांनी|ांना|ांचा|ांची|ांचे|ांच्या|ांमध्ये|ांपैकी|ेही|ेजण)$/, 3], [/^चौघ(?:े|ी|ं|ांनी|ांना|ांचा|ांची|ांचे|ांच्या|ांमध्ये|ांपैकी|ेही|ेजण)$/, 4]];
const joined = (w: string): Piece[] | undefined => {
  const mr = KNOWN.mr, one = mr.get(w);
  if (one) return [one];
  for (const start of ["साडे", "सव्वा", "पावणे"]) {
    if (!w.startsWith(start)) continue;
    const rest = w.slice(start.length), after = rest === "शे" ? [{ times: 100 }] : joined(rest);
    return after && [mr.get(start)!, ...after];
  }
  const at = w.lastIndexOf("शे"), before = at > 0 ? mr.get(w.slice(0, at)) : undefined, after = w.slice(at + 2);
  if (!before || !("unit" in before)) return undefined;
  const rest = after ? mr.get(after) : undefined;
  return after && !rest ? undefined : [before, { times: 100 }, ...(rest ? [rest] : [])];
};
const piecesOf = (word: string, l: Language): Piece[] | undefined => {
  let w = bare(word);
  if (l === "hi") {
    const all = KNOWN.hi.get(w), each = all ?? KNOWN.hi.get(w.replace(/ों$/, "")); // पाँचों: all five
    return each && (all || "unit" in each) ? [each] : undefined;
  }
  const people = PEOPLE.find(([way]) => way.test(w));
  if (people) return [{ unit: people[1] }];
  for (let i = 0; i < 3; i++) {
    const found = joined(w), end = ENDING.exec(w);
    if (found) return found;
    if (!end) return undefined;
    w = w.slice(0, end.index);
  }
  return undefined;
};

const ascii = (s: string) => s.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));
// 1,700 and 1,00,000 without their commas.
const digits = (s: string) => (/^\d{1,3}(,\d{3})+(\.\d+)?$|^\d{1,2}(,\d{2})+,\d{3}(\.\d+)?$/.test(ascii(s)) ? ascii(s).replaceAll(",", "") : ascii(s));
const TOKEN = /\p{Nd}[\p{Nd},.]*\p{Nd}|\p{Nd}|[\p{L}\p{M}\u200c\u200d]+/gu;
const inIndianWords = (text: string, l: Language): Found[] => {
  const tokens = [...text.matchAll(TOKEN)].map((m) => ({ said: m[0], from: m.index, to: m.index + m[0].length }));
  const found: Found[] = [];
  // The number being read: `whole` is what is done, `part` what the next multiplier is for.
  let whole = 0, part: number | undefined, add: number | undefined, last = 0, hundred = false, from = -1, to = 0, figures = false;
  const close = () => {
    if (from >= 0 && (whole || part !== undefined || (add !== undefined && add > 0))) {
      const value = Number((whole + (part ?? 0) + (add !== undefined && part === undefined ? 1 + add : 0)).toPrecision(12));
      found.push({ said: text.slice(from, to), value: String(value), from, to, amount: figures || ![0, 1, 2].includes(value) });
    }
    whole = 0; part = add = undefined; last = 0; hundred = figures = false; from = -1;
  };
  tokens.forEach((t, i) => {
    if (from >= 0 && !/^[ \u00a0-]+$/.test(text.slice(to, t.from))) close();
    const next = tokens[i + 1], number = /^\p{Nd}/u.test(t.said);
    const follows = next && /^[ \u00a0]$/.test(text.slice(t.to, next.from)) ? piecesOf(next.said, l)?.[0] : undefined;
    // Digits belong here only before a word like "lakh"; any others are read as digits.
    let pieces: Piece[] | undefined = number ? (follows && "times" in follows && /^\d+(\.\d+)?$/.test(digits(t.said)) ? [{ unit: Number(digits(t.said)) }] : undefined) : piecesOf(t.said, l);
    if (l === "hi" && /^अरब$/.test(t.said) && part === undefined && !whole) pieces = undefined; // the Arabian Sea, not a billion
    if (l === "hi" && t.said === "चारों" && next && /^(ओर|तरफ)$/.test(bare(next.said))) pieces = undefined; // "all around"
    if (!pieces) return close();
    for (const p of pieces) {
      const begin = () => { close(); from = t.from; };
      if ("loose" in p) {
        close();
        found.push({ ...t, value: bare(t.said), amount: true });
        continue;
      }
      if (from < 0) from = t.from;
      if ("add" in p) {
        if (part !== undefined || add !== undefined) begin();
        add = p.add;
      } else if ("unit" in p) {
        if (part !== undefined && !(hundred && p.unit < 100 && Number.isInteger(p.unit) && part % 100 === 0)) begin();
        part = (part ?? 0) + p.unit + (add ?? 0);
        add = undefined;
        hundred = false;
      } else if (p.times === 100) {
        if (hundred) begin();
        part = (part ?? 1 + (add ?? 0)) * 100;
        add = undefined;
        hundred = true;
      } else {
        if (part === undefined && add === undefined && whole && p.times > last) whole *= p.times; // 20 thousand crore
        else whole += (part ?? 1 + (add ?? 0)) * p.times;
        part = add = undefined;
        hundred = false;
        last = p.times;
      }
      to = t.to;
      figures ||= number;
    }
  });
  close();
  return found;
};

// ---- either ----
// Every number in the words, the same whether it is in digits or in words. "Dozens" has no value but itself.
export const numbersIn = (words: string, l?: Language): Found[] => {
  const found: Found[] = l ? inIndianWords(words, l) : [];
  let left = words;
  const clear = (from: number, to: number) => (left = left.slice(0, from) + " ".repeat(to - from) + left.slice(to));
  for (const f of found) clear(f.from, f.to);
  const take = (each: RegExp, value: (m: string) => string) => {
    for (const m of [...left.matchAll(each)]) {
      found.push({ said: m[0], value: value(m[0]), from: m.index, to: m.index + m[0].length, amount: NUMBER.test(m[0]) });
      clear(m.index, m.index + m[0].length);
    }
  };
  take(/\p{Nd}[\p{Nd},.:]*\p{Nd}|\p{Nd}/gu, digits);
  take(IN_WORDS, (m) => String(valueOf(m)));
  take(new RegExp(NUMBER.source, "giu"), (m) => m.toLowerCase());
  return found.sort((a, b) => a.from - b.from);
};
// Where the words give an amount, each part of which needs a source: every digit, and every number in words.
export const amountsIn = (words: string, l?: Language): [from: number, to: number][] => [
  ...[...words.matchAll(new RegExp(NUMBER.source, "giu"))].map((m): [number, number] => [m.index, m.index + m[0].length]),
  ...(l ? inIndianWords(words, l).filter((n) => n.amount).map((n): [number, number] => [n.from, n.to]) : []),
].sort((a, b) => a[0] - b[0]);
