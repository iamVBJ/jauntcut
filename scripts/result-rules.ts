// What the results of earlier posts say about the next ones. A post is held against the usual one on
// its own account, and a kind of idea counts as better only when chance would seldom do the same.
import { day } from "../src/carousel/words";
import { KINDS } from "./idea-rules";
import { type Kind as Format, MAIN } from "./mcp-files";

export const COUNTS = ["views", "likes", "comments", "saves", "shares"] as const;
export type Reading = {
  post: string; where: string; // the account, by any name that stays the same
  kind: (typeof KINDS)[number]; format: Format;
  posted: string; read: string; // 2027-01-10
  views: number; likes?: number; comments?: number; saves?: number; shares?: number;
};

export const [SOONEST, LATEST, NEAREST] = [7, 30, 7]; // days after posting: views gather for about a week
// An account may have been noted as "instagram", by a command. The app and its name are written as they write it.
export const PLACES = ["Instagram", "YouTube"];
export const shownPlace = (where: string) => PLACES.find((p) => p.toLowerCase() === where.toLowerCase()) ?? where;
const FEWEST = 4; // posts on an account, before one of them can be called usual
const LUCK = 10; // points only for what chance does at most once in this many times

// 12,400 or 12.4K, as the apps write them.
export const count = (s: string): number => {
  const m = /^(\d+|\d{1,3}(?:,\d{3})+|\d+\.\d+(?=[km]$))([km]?)$/i.exec(s);
  if (!m) throw new Error(`"${s}" is not a number, such as 840, 12,400 or 12.4K`);
  return Math.round(Number(m[1].replaceAll(",", "")) * { "": 1, k: 1e3, m: 1e6 }[m[2].toLowerCase()]!);
};

// What is wrong with a reading, for one just typed and for a file changed by hand.
export const wrongWith = (r: Reading, today: string): string | undefined => {
  if (!KINDS.includes(r.kind)) return `"${r.kind}" is not a kind of idea: ${KINDS.join(", ")}`;
  if (!Object.hasOwn(MAIN, r.format)) return `"${r.format}" is not a format: ${Object.keys(MAIN).join(", ")}`;
  for (const d of [r.posted, r.read]) if (day(d) === undefined) return `"${d}" is not a day, such as 2027-01-10`;
  if (r.read < r.posted) return `read on ${r.read}, before it was posted on ${r.posted}`;
  if (r.read > today) return `${r.read} has not come yet`;
  for (const c of COUNTS) if ((c === "views" || r[c] !== undefined) && !(Number.isInteger(r[c]) && r[c]! >= 0)) return `${c} is ${JSON.stringify(r[c])}, not a whole number`;
  if ((r.likes ?? 0) > r.views) return `more likes than views: ${r.likes} and ${r.views}`;
  return undefined;
};

const middle = (all: number[]) => {
  const s = [...all].sort((a, b) => a - b), mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
export const postCount = (n: number) => `${n} post${n === 1 ? "" : "s"}`;
const groupBy = <T,>(all: T[], name: (t: T) => string) => {
  const groups = new Map<string, T[]>();
  for (const t of all) groups.set(name(t), [...(groups.get(name(t)) ?? []), t]);
  return groups;
};
const age = (r: Reading) => day(r.read)! - day(r.posted)!;
const off = (r: Reading) => Math.abs(age(r) - NEAREST);

// How each post did, as times the usual views on its account, best first; and what was left out, and why.
export type Standing = { post: string; kind: string; format: string; times: number; readings: Reading[] };
export const standings = (readings: Reading[]): { posts: Standing[]; left: string[] } => {
  const left: string[] = [], counted: { r: Reading; times: number }[] = [];
  const usable = [...groupBy(readings, (r) => `${r.post} on ${r.where}`)].flatMap(([name, all]) => {
    const inTime = all.filter((r) => age(r) >= SOONEST && age(r) <= LATEST).sort((a, b) => off(a) - off(b));
    if (!inTime.length) left.push(`${name}: views added ${all.map(age).join(" and ")} days after posting. Add them ${SOONEST} to ${LATEST} days after`);
    return inTime.slice(0, 1);
  });
  for (const [where, all] of groupBy(usable, (r) => r.where)) {
    const usual = middle(all.map((r) => r.views));
    const why = all.length < FEWEST ? `${postCount(all.length)} on ${where} so far. ${FEWEST} are needed` : usual ? "" : `the usual post on ${where} has no views`;
    for (const r of all) if (why) left.push(`${r.post} on ${where}: ${why}`); else counted.push({ r, times: r.views / usual });
  }
  const posts = [...groupBy(counted, ({ r }) => r.post)].map(([post, all]) => ({
    post, kind: all[0].r.kind, format: all[0].r.format, times: all.reduce((sum, c) => sum + c.times, 0) / all.length, readings: all.map((c) => c.r),
  }));
  return { posts: posts.sort((a, b) => b.times - a.times), left };
};

// Of all the ways to deal these posts out to two groups of this size, how many set them as far apart
// as they are, either way. (The exact rank test of Wilcoxon, Mann and Whitney, ties sharing a place.)
const waysAsFar = (mine: number[], others: number[]) => {
  const all = [...mine, ...others];
  const place = (v: number) => all.filter((x) => x < v).length * 2 + all.filter((x) => x === v).length + 1; // doubled, so it stays whole
  const ways: Map<number, number>[] = Array.from({ length: mine.length + 1 }, () => new Map());
  ways[0].set(0, 1);
  for (const p of all.map(place)) for (let n = mine.length; n > 0; n--) for (const [sum, w] of ways[n - 1]) ways[n].set(sum + p, (ways[n].get(sum + p) ?? 0) + w);
  const even = mine.length * (all.length + 1), far = Math.abs(mine.reduce((sum, v) => sum + place(v), 0) - even);
  let total = 0, asFar = 0;
  for (const [sum, w] of ways[mine.length]) {
    total += w;
    if (Math.abs(sum - even) >= far) asFar += w;
  }
  return { total, asFar };
};

export type Learned = { name: string; posts: number; points: -1 | 0 | 1; why: string };
export const learn = (posts: Standing[], by: "kind" | "format"): Learned[] =>
  [...groupBy(posts, (p) => p[by])].map(([name, mine]) => {
    const others = posts.filter((p) => p[by] !== name), say = (points: -1 | 0 | 1, why: string) => ({ name, posts: mine.length, points, why });
    if (!others.length) return say(0, "nothing to compare with yet");
    const a = middle(mine.map((p) => p.times)), b = middle(others.map((p) => p.times));
    const { total, asFar } = waysAsFar(mine.map((p) => p.times), others.map((p) => p.times));
    const best = b ? `${(a / b).toFixed(1)} times the views of your other posts` : "against others with no views";
    if (total < 2 * LUCK) return say(0, `${best}. Too few posts to be sure`);
    if (asFar * LUCK > total) return say(0, `${best}. This could be chance`);
    return say(a > b ? 1 : a < b ? -1 : 0, best);
  });
