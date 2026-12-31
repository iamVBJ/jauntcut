// A post's short name, from its title: small Latin letters, numbers and dashes, also for a title in Hindi or Marathi.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { SLUG } from "../mcp-files";
import type { Memory } from "../memory";

const LONGEST = 40; // letters
const RESERVED = ["directions"]; // /create/directions/… is a page of its own
const CONSONANTS: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h", ळ: "l",
};
const DOTTED: Record<string, string> = { क: "q", ज: "z", ड: "r", ढ: "rh", फ: "f" }; // with a dot under it
const SIGNS: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const VOWELS: Record<string, string> = { अ: "a", आ: "a", इ: "i", ई: "i", उ: "u", ऊ: "u", ऋ: "ri", ए: "e", ऐ: "ai", ओ: "o", औ: "au", ऑ: "o", ऍ: "e", "ॲ": "e", ॐ: "om" };
const NASAL = "ंँ", DOT = "़", STOP = "्";

// Letter by letter, as people type it. The "a" after a last consonant is not spoken, so it is not written,
// unless it is the only vowel, as in न.
const latin = (word: string): string => {
  const at = [...word.normalize("NFD").replace(/[\u200b-\u200d]/g, "")];
  let out = "";
  for (let i = 0; i < at.length; i++) {
    const c = at[i];
    if (CONSONANTS[c]) {
      const dotted = at[i + 1] === DOT;
      if (dotted) i++;
      out += (dotted && DOTTED[c]) || CONSONANTS[c];
      const next = at[i + 1];
      if (next === STOP) i++;
      else if (next && SIGNS[next]) out += SIGNS[at[++i]];
      else if (next && (CONSONANTS[next] || VOWELS[next] || NASAL.includes(next))) out += "a";
    } else if (NASAL.includes(c)) out += "n";
    else out += VOWELS[c] ?? SIGNS[c] ?? (/[०-९]/.test(c) ? String(c.codePointAt(0)! - 0x966) : c);
  }
  return /[bcdfghjklmnpqrstvyz]$/.test(out) && !/[aeiou]/.test(out) ? `${out}a` : out;
};
const OTHER: Record<string, string> = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };
const plain = (s: string) =>
  s.split(/(\p{Script=Devanagari}[\p{Script=Devanagari}\p{M}\u200b-\u200d]*)/u).map((w) => (/\p{Script=Devanagari}/u.test(w) ? latin(w) : w)).join("").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[ßøæœłđðþı]/g, (c) => OTHER[c]).replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// `from`: the first that has any letters to use, so the title goes first.
export const shortName = (...from: (string | undefined)[]): string => {
  const all = from.map((s) => plain(s ?? "").replace(/^(the|a|an)-(?=.)/, "")).find((s) => /[a-z0-9]/.test(s)) ?? "post";
  if (all.length <= LONGEST) return all;
  const cut = all.slice(0, LONGEST + 1).replace(/-[^-]*$/, "");
  return (cut.length <= LONGEST ? cut : all.slice(0, LONGEST)).replace(/-+$/, "");
};
// A name something still belongs to is taken: a post in the works, one filed away, or one the memory knows things about.
export const freeName = (memory: Memory, root: string, name: string): string => {
  const taken = (s: string) => RESERVED.includes(s) || ["topics", "posted", "public"].some((d) => existsSync(join(root, d, s))) || !!memory.post(s);
  for (let n = 1; ; n++) {
    const s = n === 1 ? name : `${name}-${n}`;
    if (!SLUG.test(s)) throw new Error(`"${s}" can't be a name`);
    if (!taken(s)) return s;
  }
};
