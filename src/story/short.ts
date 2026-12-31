// Captions of a few words at a time, each on the screen while the voice says it.
import type { Language } from "../language";
import { FPS } from "../lib";
import { numbersIn } from "../numbers";
import type { Alignment, StoryLine } from "./timing";

export type Short = { words: string; from: number; frames: number }; // from: counted from the scene's start
export const MOST_WORDS = 4; // more only where a number written in words is longer
export const LEAST = FPS / 2; // frames. `npm run frames` looks at the words every half second, so none may slip by unseen

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
// The words of a line. A dash that stands alone belongs to the word before it.
const wordsOf = (s: string) => (s.match(/\S+/g) ?? []).reduce<string[]>((all, w) => (plain(w) || !all.length ? [...all, w] : [...all.slice(0, -1), `${all.at(-1)} ${w}`]), []);

// How many words go together: cut at the pauses first, then in even parts. One word alone joins what follows. A number
// stays whole, or "2 million" would show a 2 that nobody says, and where there is room with the word after it. "Not" stays with what it
// denies, and a small word with what it leads to.
const SMALL = new Set("a an the of to in on at by for from with and or is was its".split(" "));
const LONGEST = 9;
const groupsOf = (words: string[], language?: Language): number[] => {
  const begins = words.map((_, i) => words.slice(0, i).join(" ").length + (i ? 1 : 0)), numbers = numbersIn(words.join(" "), language).filter((n) => n.amount);
  // What it costs to cut after a word, beside half a point for each cut.
  const cutting = (i: number) => {
    const end = begins[i] + words[i].length;
    if (/^(not|no|never|cannot|.*n[’']t)$/i.test(words[i]) || numbers.some((n) => n.from < end && n.to > end)) return 100;
    return /\p{Nd}/u.test(words[i]) || numbers.some((n) => n.from < end && n.to > begins[i]) ? 8 : SMALL.has(plain(words[i])) ? 1.5 : 0;
  };
  const phrases: number[] = [];
  let n = 0;
  words.forEach((w, i) => {
    n++;
    if ((/[,.;:!?।…—–]["'”’)]*$/.test(w) && n > 1) || i === words.length - 1) (phrases.push(n), (n = 0));
  });
  if (phrases.length > 1 && phrases.at(-1) === 1) phrases.splice(-2, 2, phrases.at(-2)! + 1);
  let from = 0;
  return phrases.flatMap((many) => {
    const start = from, even = many / Math.ceil(many / MOST_WORDS);
    from += many;
    if (many <= MOST_WORDS) return [many];
    // The cheapest way to cut what is left of the phrase, from its end to its start.
    const best: { cost: number; sizes: number[] }[] = [];
    best[many] = { cost: 0, sizes: [] };
    for (let at = many - 2; at >= 0; at--) for (let size = LONGEST; size >= 2; size--) {
      const rest = best[at + size], last = start + at + size - 1;
      if (!rest) continue;
      const cost = rest.cost + (size - even) ** 2 + 0.5 + Math.max(0, size - MOST_WORDS) * 10 + (at + size === many ? 0 : cutting(last));
      if (!best[at] || cost < best[at].cost) best[at] = { cost, sizes: [size, ...rest.sizes] };
    }
    return best[0].sizes;
  });
};

// The word of the voice each written word comes with. What is written another way than it is said, like 1700 and
// "seventeen hundred", is shared out evenly between the words around it that are the same.
const matchWords = (written: string[], spoken: string[]): number[] => {
  const a = written.map(plain), b = spoken.map(plain);
  const same = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) if (a[i] === b[j]) pairs.push([i++, j++]); else if (same[i + 1][j] >= same[i][j + 1]) i++; else j++;
  const out: number[] = [];
  let i = 0, j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length]]) {
    for (let k = i; k < x; k++) out.push(Math.min(b.length - 1, j + Math.floor(((k - i) * (y - j)) / (x - i))));
    if (x < a.length) out.push(y);
    [i, j] = [x + 1, y + 1];
  }
  return out;
};

// `held`: the lines of the scene. `starts`: the frame each line of the story starts at, and the end of the last.
export const shortCaptions = (lines: StoryLine[], a: Alignment, held: number[], starts: number[], language?: Language): Short[] =>
  held.flatMap((n) => {
    const line = lines[n], before = lines.slice(0, n).reduce((all, l) => all + (l.say ?? l.caption).length + 1, 0);
    const spoken = [...(line.say ?? line.caption).replace(/\[[^\]]*\]/g, (tag) => " ".repeat(tag.length)).matchAll(/\S+/g)].filter((m) => plain(m[0]));
    const written = wordsOf(line.caption), comes = matchWords(written, spoken.map((m) => m[0]));
    const start = starts[n], end = starts[n + 1];
    if (!written.length) return [];
    let at = 0;
    const pieces = groupsOf(written, language).map((many, i) => {
      const first = at, words = written.slice(at, (at += many)), said = spoken[comes[first]];
      return { words, from: i && said ? Math.round(a.character_start_times_seconds[before + said.index] * FPS) : start };
    });
    const lasts = (i: number) => (pieces[i + 1]?.from ?? end) - pieces[i].from;
    const joins = (i: number) => i >= 0 && i + 1 < pieces.length && pieces[i].words.length + pieces[i + 1].words.length <= MOST_WORDS;
    for (let i = 0; i < pieces.length; ) {
      const first = lasts(i) >= LEAST ? -1 : joins(i) ? i : joins(i - 1) ? i - 1 : -1;
      if (first < 0) i++;
      else (pieces.splice(first, 2, { from: pieces[first].from, words: [...pieces[first].words, ...pieces[first + 1].words] }), (i = Math.max(0, first)));
    }
    // A quick "No." stays for as long as it is said. The still of its line shows it, so it is looked at all the same.
    if (written.length <= 2 && pieces.length === 1) return [{ words: written.join(" "), from: start - starts[held[0]], frames: end - start }];
    // What is still too brief takes a little from what comes after it, or before it at the end of the line.
    for (let i = 1; i < pieces.length; i++) pieces[i].from = Math.max(pieces[i].from, pieces[i - 1].from + LEAST);
    for (let i = pieces.length - 1, next = end; i >= 0; next = pieces[i--].from) pieces[i].from = Math.min(pieces[i].from, next - LEAST);
    if (pieces[0].from < start) throw new Error(`"${line.caption}" is on the screen for ${((end - start) / FPS).toFixed(1)} s, too short to read it in ${pieces.length} ${pieces.length > 1 ? "pieces" : "piece"}: use fewer words, or make it one line with the one before or after it`);
    return pieces.map((p, i) => ({ words: p.words.join(" "), from: p.from - starts[held[0]], frames: lasts(i) }));
  });

// The words of each piece, and which of them belong to a key phrase. A phrase may run on into the next piece.
export const keyed = (pieces: Short[], keys: string[]): { text: string; key: boolean }[][] => {
  const all = pieces.map((p) => p.words.split(" ").map((text) => ({ text, key: false }))), flat = all.flat().filter((w) => plain(w.text));
  for (const key of keys) {
    const want = wordsOf(key).map(plain);
    let found = false;
    for (let i = 0; want.length && i + want.length <= flat.length; i++) if (want.every((w, k) => w === plain(flat[i + k].text))) {
      found = true;
      want.forEach((_, k) => (flat[i + k].key = true));
    }
    if (!found) throw new Error(`"${key}" is to stand out in the captions of this scene, and they don't say it: "${pieces.map((p) => p.words).join(" ")}"`);
  }
  return all;
};
