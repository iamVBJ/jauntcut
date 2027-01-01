// How the voice reads a line, kept when the words of the line change: the tone at its start, and how a name or a
// number in it is spoken. Everything else the voice said differently goes with the old words.
import type { Language } from "../../src/language";
import { numbersIn } from "../number-rules";

type Token = { word: string; from: number; to: number };

export const TAG = /^(?:\s*\[[^\]]*\])+\s*/; // how to speak it, like [softly]
// The ways of telling a story that can be picked for a line: what the page calls each, and what the voice is told.
export const TONES: [string, string][] = [["Natural", ""], ["Warm", "warmly"], ["Soft", "softly"], ["Whispered", "whispers"], ["Calm", "calm"], ["Curious", "intrigued"], ["Mysterious", "mysterious"], ["Serious", "serious"], ["Somber", "somber"], ["Tense", "tense"], ["Amazed", "in awe"], ["Excited", "excited"], ["Playful", "playful"]];
const BEFORE = /^(?:(?![-−+]?\p{Sc}?\p{Nd})[^\p{L}\p{M}\p{N}\p{Sc}])*/u, AFTER = /[^\p{L}\p{M}\p{N}\p{Sc}%°]*$/u;
// The words of a text without the marks around them. "Dr." is one word, and its dot goes when it is spoken.
const wordsOf = (s: string): Token[] => [...s.matchAll(/\S+/gu)].flatMap((m) => {
  const from = m.index + BEFORE.exec(m[0])![0].length, to = m.index + m[0].length - AFTER.exec(m[0])![0].length;
  return to > from ? [{ word: s.slice(from, to), from, to }] : [];
});
const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'");
// Which words of one text are which of the other, in order: the longest row that both have.
export const pairsOf = (a: string[], b: string[]): [number, number][] => {
  const long = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)), found: [number, number][] = [];
  for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) long[i][k] = a[i] === b[k] ? long[i + 1][k + 1] + 1 : Math.max(long[i + 1][k], long[i][k + 1]);
  for (let i = 0, k = 0; i < a.length && k < b.length; ) {
    if (a[i] === b[k]) found.push([i++, k++]);
    else if (long[i + 1][k] >= long[i][k + 1]) i++;
    else k++;
  }
  return found;
};
// How much of their letters two texts share, in order: 1 is all of them.
export const likeness = (one: string, other: string) => {
  const letters = (s: string) => Array.from(s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ""));
  let a = letters(one), b = letters(other), same = 0;
  const most = Math.max(a.length, b.length);
  while (same < Math.min(a.length, b.length) && a[same] === b[same]) same++;
  [a, b] = [a.slice(same), b.slice(same)];
  while (a.length && b.length && a.at(-1) === b.at(-1)) (a.pop(), b.pop(), same++);
  let row = new Uint16Array(b.length + 1);
  for (const x of a) {
    const next = new Uint16Array(b.length + 1);
    b.forEach((y, k) => (next[k + 1] = x === y ? row[k] + 1 : Math.max(row[k + 1], next[k])));
    row = next;
  }
  return most ? (same + row[b.length]) / most : 1;
};
// The words that stand in a changed text where `was` stood in the old one, by the words around it that stayed.
export const placeOf = (old: string, was: string, now: string): string | undefined => {
  const at = old.indexOf(was);
  if (at < 0 || !was.trim()) return undefined;
  const a = wordsOf(old), b = wordsOf(now), same = pairsOf(a.map((t) => plain(t.word)), b.map((t) => plain(t.word)));
  const first = a.findIndex((t) => t.to > at), last = a.filter((t) => t.from < at + was.length).length - 1;
  if (first < 0 || last < first) return undefined;
  const before = same.filter(([i]) => i <= first).at(-1), after = same.find(([i]) => i >= last);
  const from = b[!before ? 0 : before[0] === first ? before[1] : before[1] + 1], to = b[!after ? b.length - 1 : after[0] === last ? after[1] : after[1] - 1];
  return from && to && from.from < to.to ? now.slice(from.from, to.to) : undefined;
};

const SMALL = new Set("the a an of in on at to and or but it its they them their he she his her we you i this that these those there here is are was were be been by for from with as not no so then when where who what".split(" "));
export const saysAny = (s: string) => wordsOf(s).some((t) => !SMALL.has(plain(t.word))); // more than words like "and then"
const NTH = /(?:first|second|third|(?:four|fif|six|seven|eigh|nin|ten|eleven|twelf|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir)tie)th)$/i;
// "The twenty-sixth" is how 26 is said, so it counts as that number.
const ORDERS = "zeroth first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth".split(" ");
const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ");
export const NUMBER_WORDS = [...ORDERS, ...UNITS, ..."thirty forty fifty sixty seventy eighty ninety hundred thousand million billion".split(" ")];
export const counted = (s: string) => s.replace(new RegExp(`\\b(?:${ORDERS.join("|")}|thirtieth)\\b`, "gi"), (m) => UNITS[ORDERS.indexOf(m.toLowerCase())] ?? "thirty");
// "Nineteen sixties", "hundreds" and "nineteen oh five", so that their number can be read.
const asNumber = (s: string) => counted(s.replace(/\b(twen|thir|for|fif|six|seven|eigh|nine)ties\b/gi, "$1ty").replace(/\b(hundred|thousand|million|billion)s\b/gi, "$1")).replace(/(\p{Nd})(?:st|nd|rd|th|s)\b/giu, "$1");
const SIGNS: Record<string, string> = { "%": "percent", "°": "degrees", $: "dollars", "€": "euros", "£": "pounds", "₹": "rupees", "¥": "yen", "&": "and" };
// What a number in digits may be spoken as: 1700, the ten and the thirty of 10:30, the nineteen and the five of 1905.
const waysOf = (value: string): string[] => {
  const n = String(Number(value)), parts = value.split(/[.:]/).map((x) => String(Number(x))), year = /^(\d\d)0([1-9])$/.exec(value);
  return [n, ...(parts.length > 1 ? [parts.join(" "), ...(/^0+$/.test(value.split(/[.:]/)[1]) ? [parts[0]] : [])] : []),
    ...(value.includes(":") ? [String(Number(value.replace(/:/g, "")))] : []), ...(/^\d+(?:\.5|:30)$/.test(value) ? [`${parts[0]} half`, `half ${parts[0]}`] : []), ...(year ? [`${Number(year[1])} ${year[2]}`] : [])];
};
// Whether two texts give the same numbers, one of them as it is spoken, and beside them say nothing that the other does not.
const sameNumber = (shown: string, spoken: string, l?: Language): boolean => {
  const read = (s: string) => {
    const at = asNumber(s), found = numbersIn(at, l);
    const rest = found.reduceRight((t, n) => `${t.slice(0, n.from)} ${t.slice(n.to)}`, at).replace(/[%°$€£₹¥&]/g, (x) => ` ${SIGNS[x]} `);
    return { values: found.map((n) => n.value), words: plain(rest).match(/[\p{L}\p{M}\u200c\u200d]+/gu)?.filter((x) => !SMALL.has(x)) ?? [] };
  };
  const a = read(shown), b = read(spoken), point = a.values.some((v) => v.includes(".")), clock = a.values.some((v) => v.includes(":"));
  const ways = a.values.reduce<string[]>((all, v) => all.slice(0, 40).flatMap((x) => waysOf(v).map((y) => (x ? `${x} ${y}` : y))), [""]);
  if (!a.values.length || !ways.includes(b.values.map((v) => (/^[\d.]+$/.test(v) ? String(Number(v)) : v)).join(" "))) return false;
  const oh = a.values.some((v) => /^\d\d0[1-9]$/.test(v)), more = b.words.filter((x) => !a.words.includes(x) && !(point && x === "point") && !(clock && x === "past") && !(oh && /^(?:oh?|zero)$/.test(x)) && !(a.words.includes("percent") && /^(?:per|cent)$/.test(x))), less = a.words.filter((x) => !b.words.includes(x) && !(x === "percent" && b.words.includes("cent")));
  // Letters that stand for a word: km, ft, BC.
  const short = less.join(""), long = more.join("");
  return !more.length && !less.length || (!!short && short.length <= 4 && short[0] === long[0] && [...long].reduce((i, x) => (x === short[i] ? i + 1 : i), 0) === short.length);
};
const small = (t: Token) => SMALL.has(plain(t.word));
// Whether this is how a name or a number is spoken, and not other words for the same thing.
const isReading = (shown: Token[], said: Token[], text: string, first: boolean) => {
  const speech = said.map((t) => t.word).join(" "), ways: (Language | undefined)[] = /\p{Script=Devanagari}/u.test(`${text}${speech}`) ? ["hi", "mr"] : [undefined];
  if (/\p{Nd}/u.test(text)) return ways.some((l) => sameNumber(text, speech, l)); // another year is no way to say this one
  if (shown.some(small) || ways.some((l) => numbersIn(asNumber(speech), l).some((n) => n.amount) && !sameNumber(text, speech, l))) return false;
  if (text.endsWith(".")) return true; // Dr. and किमी.
  const alike = likeness(text, speech) >= 0.6;
  if (/\p{Lu}/u.test(text)) {
    if (/^[\p{Lu}\p{N}]{2,}$/u.test(text)) return true; // UNESCO, the United States for USA
    // Any word that begins a sentence has a capital, so there it has to look like a name, or like what is said.
    return !said.some(small) && (!first || alike || /\p{L}[-’']\p{L}|\p{Ll}\p{Lu}| \p{Lu}|[^\p{ASCII}’]/u.test(text) || /\p{L}-\p{L}/u.test(speech));
  }
  return !/\p{Script=Latin}/u.test(text) && alike; // Hindi and Marathi have no capitals
};
// What of a line is shown one way and spoken another, each with the words the voice says for it.
export const spokenPairs = (caption: string, say: string): [shown: string, spoken: string][] => {
  const shown = caption.normalize("NFC"), said = say.normalize("NFC").replace(/\[[^\]]*\]/g, (m) => " ".repeat(m.length));
  const a = wordsOf(shown), b = wordsOf(said), found: [string, string][] = [];
  // Two of them beside each other, "1840, Said", are told apart by the comma that both have.
  const commas = (s: string, all: Token[], from: number, to: number) => all.slice(from, Math.max(from, to - 1)).flatMap((t, j) => (/^[,;:]/.test(s.slice(t.to)) ? [from + j] : []));
  const same: [number, number][] = [];
  for (const [x, y] of [...pairsOf(a.map((t) => plain(t.word)), b.map((t) => plain(t.word))), [a.length, b.length]]) {
    const [p, q] = same.at(-1) ?? [-1, -1], ones = commas(shown, a, p + 1, x), others = commas(said, b, q + 1, y);
    if (ones.length === others.length) same.push(...ones.map((o, j): [number, number] => [o + 0.5, others[j] + 0.5]));
    same.push([x, y]);
  }
  let i = 0, k = 0;
  for (const [atX, atY] of same) {
    const [x, y] = [Math.ceil(atX), Math.ceil(atY)]; // a half is the comma behind a word
    if (x > i && y > k) {
      let from = i, to = x, start = k, end = y;
      const digits = /\p{Nd}/u.test(shown.slice(a[i].from, a[x - 1].to)), last = b[y - 1];
      // "The twenty-sixth of January": a day is spoken so only beside its month, and 26 people are not.
      if (digits && small(last) && x < a.length) (to++, end++);
      else if (digits && NTH.test(last.word)) {
        if (from > 0 && /^\p{Lu}/u.test(a[from - 1].word) && start > 0) (from--, start--);
        else if (x < a.length) (to++, end++);
      }
      const dot = to === x && shown[a[x - 1].to] === "." && said[last.to] !== "." && x < a.length && !digits && a[x - 1].word.length < 6;
      const text = shown.slice(a[from].from, a[to - 1].to + (dot ? 1 : 0)), first = !shown.slice(0, a[i].from).trim() || /[.!?:।…]["”’)]*\s+["“‘(]*$/u.test(shown.slice(0, a[i].from));
      if (isReading(a.slice(from, to), b.slice(start, end), text, first) && !found.some(([was]) => was === text)) found.push([text, said.slice(b[start].from, b[end - 1].to).replace(/\s+/g, " ")]);
    }
    [i, k] = [Math.floor(atX) + 1, Math.floor(atY) + 1];
  }
  return found;
};
// Only the same whole word, and the same whole number: 1700 is not in 1,700, $1700 or 17001.
const whole = (before: string, after: string, shown: string) =>
  !/[\p{L}\p{M}\p{N}\p{Sc}\u200d]$|\p{Nd}[.,:]$/u.test(before) && !(/^\p{Nd}/u.test(shown) && /(?:^|\s)[-−+]$/u.test(before))
  && !(shown.endsWith(".") ? /^\p{Nd}/u : /^[\p{L}\p{M}\p{N}\u200d%°]|^[.,:]\p{Nd}/u).test(after);
// What the voice says of a caption that changed. undefined: just the caption.
export const sayAgain = (old: { caption: string; say?: string }, caption: string): string | undefined => {
  if (caption === old.caption || old.say === undefined) return old.say;
  const text = caption.normalize("NFC"), places: { from: number; to: number; spoken: string }[] = [];
  for (const [shown, spoken] of spokenPairs(old.caption, old.say).sort((x, y) => y[0].length - x[0].length))
    for (let i = text.indexOf(shown); i >= 0; i = text.indexOf(shown, i + 1)) {
      const to = i + shown.length;
      if (whole(text.slice(0, i), text.slice(to), shown) && !places.some((p) => p.from < to && p.to > i)) places.push({ from: i, to, spoken });
    }
  const say = `${TAG.exec(old.say)?.[0] ?? ""}${places.sort((x, y) => y.from - x.from).reduce((t, p) => t.slice(0, p.from) + p.spoken + t.slice(p.to), text)}`;
  return say === text ? undefined : say;
};
