// What to look for when a post uses real photos: a few searches for each line or slide, handed in with the
// words and used by the Look step. Kept in .cache/wizard/<post>/searches.json, by line or slide number.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { SLUG } from "../mcp-files";
import { Refused } from "./types";

export type Searches = Record<number, string[]>; // from 1, as they are shown. 0 is for the whole post
export const MOST_WHOLE = 2;
const MOST = 4, LONGEST = 80;
const fileOf = (root: string, slug: string) => {
  if (!SLUG.test(slug)) throw new Refused("This is not the name of a post");
  return join(root, ".cache", "wizard", slug, "searches.json");
};
// They become a word of a command, so they are plain words and never look like an option.
const tidy = (what: unknown): Searches => {
  if (typeof what !== "object" || what === null || Array.isArray(what)) return {};
  return Object.fromEntries(Object.entries(what).flatMap(([n, words]) => {
    if (!/^(0|[1-9]\d{0,2})$/.test(n) || !Array.isArray(words)) return [];
    const plain = words.filter((w) => typeof w === "string").map((w: string) => w.normalize("NFC").replace(/[\s\p{Cc}]+/gu, " ").replace(/^[\s-]+/, "").trim().slice(0, LONGEST)).filter(Boolean);
    return plain.length ? [[n, [...new Set(plain)].slice(0, n === "0" ? MOST_WHOLE : MOST)]] : [];
  }));
};
export const searchesOf = (root: string, slug: string): Searches => {
  const file = fileOf(root, slug);
  if (!existsSync(file)) return {};
  try {
    return tidy(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    return {}; // half written or not ours: as if there were none, and the words job gives them again
  }
};
// The whole set for a post: what was there before is replaced.
export const keepSearches = (root: string, slug: string, s: Searches) => {
  const file = fileOf(root, slug);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.new`, `${JSON.stringify(tidy(s), null, 1)}\n`);
  renameSync(`${file}.new`, file);
};
