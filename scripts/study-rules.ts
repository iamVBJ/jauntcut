// What is counted over the carousels a person studied, and when that is enough to be called a rule. Plain counting: no
// network and no assistant, which only ever answers for one post at a time. More in docs/director-plan.md.
import { type IdeaKind, TRAVEL } from "./kinds";
import { Refused } from "./wizard/types";

export const SHELVES = { go: "Places to visit", history: "History and places", how: "Facts and how things work", news: "News" } as const;
export type Shelf = keyof typeof SHELVES;
export const isShelf = (s: unknown): s is Shelf => typeof s === "string" && Object.hasOwn(SHELVES, s);
export const shelfOf = (kind: IdeaKind): Shelf => (kind === "story" ? "history" : kind === "news" ? "news" : (TRAVEL as readonly string[]).includes(kind) ? "go" : "how");

export const SAID = ["yes", "no", "unsure"] as const;
export type Said = (typeof SAID)[number];
// first: of the nine, of which only the totals were kept. whole: it speaks of the last slide or the length, so it can be
// told only where all slides are there.
export type Pattern = { id: string; shelf: Shelf; says: string; off: boolean; whole?: boolean; first?: { seen: number; of: number; day: string } };
export type Notes = { promise: string; second: string; rule: string; gives: string[]; ask: string }; // the five answers. gives: one a slide
export type Studied = { id: number; link: string; account: string; shelf: Shelf; day: string; slides: number; whole: boolean; times?: number; notes: Notes }; // times: its account's usual
export type Answer = { said: Said; slide?: number };
export type Counted = { seen: number; of: number; better: number; liked: number; accounts: number; day: string; rule: boolean };

export const POSTS = 5, ACCOUNTS = 3, BETTER = 2; // what a rule needs, and from how many times the usual a post did better
export const didBetter = (p: Pick<Studied, "times">) => p.times !== undefined && p.times >= BETTER;
export const countPattern = ({ first }: Pattern, all: { post: Studied; said: Said }[]): Counted => {
  const yes = all.filter((a) => a.said === "yes").map((a) => a.post), seen = (first?.seen ?? 0) + yes.length, of = (first?.of ?? 0) + all.filter((a) => a.said !== "unsure").length;
  // Of the nine posts two are of one account, and a new one may be of those eight: this many there are at least.
  const accounts = Math.max(first ? first.seen - 1 : 0, new Set(yes.map((p) => p.account)).size), better = (first?.seen ?? 0) + yes.filter(didBetter).length;
  return { seen, of, better, liked: seen - better, accounts, day: [first?.day ?? "", ...yes.map((p) => p.day)].sort().at(-1)!, rule: seen >= POSTS && accounts >= ACCOUNTS && seen * 2 > of };
};
export const NINE = 9; // the posts the first ones rest on
const FOUND: [id: string, says: string, seen: number, of: number, whole?: true][] = [
  ["first", "The first slide promises something or stops mid-sentence", 7, 9],
  ["rule", "One simple rule runs through all slides", 9, 9],
  ["new", "Every slide shows a new place or moment", 9, 9],
  ["bright", "The photos are bright and natural, without filters", 8, 9],
  ["words", "The words are small and plain, and sound like a person", 6, 9],
  ["people", "There are people in the photos", 6, 9],
  ["useful", "Slides show a name, a price, a number of days or a travel time", 6, 9],
  ["ask", "The last slide asks for one easy thing", 5, 8, true],
  ["length", "It has 8 to 20 slides, usually about 11", 9, 9, true],
];
export const FIRST_NINE: Pattern[] = FOUND.map(([id, says, seen, of, whole]) => ({ id, shelf: "go", says, off: false, ...(whole ? { whole } : {}), first: { seen, of, day: "2026-12-30" } }));

// What a memory from before says of three of them. A text that was changed since is another one, and stays.
export const REWORDED: [id: string, was: string][] = [
  ["bright", "The photos are bright and natural, not toned"], ["useful", "A name, a price, a day count or a travel time stands on the slide"], ["length", "It has 8 to 20 slides, the middle one 11"],
];

// ---- what is typed ----
// How many times the account's usual this post had. Its usual is the middle of four others.
export const timesUsual = (likes: number, others: number[]): number => {
  const all = [...others].sort((a, b) => a - b), mid = all.length / 2, usual = all.length % 2 ? all[Math.floor(mid)] : (all[mid - 1] + all[mid]) / 2;
  if (!(usual > 0)) throw new Refused("The other four posts have no likes, so there is nothing to compare with. Leave the likes empty");
  return likes / usual;
};
// As an app shows it: 1234, 1,234, 12.4K or 1.2M.
export const numberIn = (typed: string): number | undefined => {
  const [, n, by] = /^(\d+|\d{1,3}(?:,\d{3})+|\d+\.\d+(?=\s*[km]))\s*([km]?)$/i.exec(typed.trim()) ?? [];
  return n === undefined ? undefined : Math.round(Number(n.replaceAll(",", "")) * ({ k: 1e3, m: 1e6 }[by.toLowerCase()] ?? 1));
};
export const accountOf = (typed: string): string => {
  const a = typed.normalize("NFC").replace(/\s+/g, " ").trim().replace(/^@\s*/, "").toLowerCase();
  if (!/^[\p{L}\p{M}\p{N}._-]{1,60}$/u.test(a)) throw new Refused("Enter the account name, like @name");
  return a;
};
const TELLS = ["fbid", "story_fbid", "v"]; // what tells one post from another at the few sites that have it behind the ?
export const linkOf = (typed: string): string => {
  const s = typed.trim(), url = /^[a-z][a-z\d+.-]*:/i.test(s) && !/^[^/]+\.[a-z]+:\d/i.test(s) ? s : `https://${s}`, no = new Refused("Paste the link to one post, like https://www.instagram.com/p/…");
  if (!s || /\s/.test(s) || s.length > 500 || !URL.canParse(url)) throw no;
  const u = new URL(url), host = u.host.replace(/^(www|m)\./, ""), path = u.pathname.replace(/\/+$/, ""), kept = new URLSearchParams([...u.searchParams].filter(([k]) => TELLS.includes(k)));
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !host.includes(".") || !path) throw no;
  // What the Share button may give names no post: only Instagram knows where it leads.
  if (host === "instagram.com" && /^\/share(\/|$)/.test(path)) throw new Refused("This is a share link. Open the post in your browser and copy the address from there");
  const [, post] = (host === "instagram.com" && /^(?:\/[^/]+)?(\/(?:p|reel)\/[^/]+)/.exec(path)) || [];
  return `https://${host}${post ?? path}${kept.size ? `?${kept}` : ""}`;
};
