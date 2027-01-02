// Ideas as the assistant hands them in: put in shape, held to the rules of `npm run ideas -- check`, and kept
// only when nothing is wrong. What it says is data, so every part of it is measured before it is stored.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { isSpoken, type Spoken } from "../idea-languages";
import { checkShortlist, type Idea, postingDays } from "../idea-rules";
import { KINDS, KNOWLEDGE, nameOfKind, TRAVEL } from "../kinds";
import { SLUG } from "../mcp-files";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { type Near, nearest } from "../similar";
import type { Advice } from "../travel-rules";
import type { IdeaFrom, JobRecord, KeptIdea } from "./types";

export type ReadAdvice = (countries: string[]) => Promise<{ advice: Record<string, Advice>; says: Record<string, string[]> }>;

// A field that is too long sends back the whole hand-in, so each says how long it may be.
const said = (most: number, what: string) => z.string().trim().min(1).max(most).describe(`${what}. ${most} letters at most, spaces counted`);
export const CLAIM = 600; // letters
const score = z.number().int().min(0).max(2);
const DAY = z.string().regex(/^\d{4}-\d\d-\d\d$/);
export const LIKE = z.object({
  what: said(200, "Its title or short name, as covered_before gave it"),
  same: z.boolean().describe("true if a viewer who saw that one would learn nothing new from this"),
  why: said(300, "One plain sentence, for the person"),
});
export const GIVEN = z.object({
  kind: z.enum(KINDS).describe(`What it is about: ${KINDS.map((k) => `${k} = ${nameOfKind(k)}`).join("; ")}`),
  title: said(120, "A short name for the list, 2 to 8 words. Different from every other one"),
  language: z.enum(["en", "hi", "mr"]).optional().describe("The language of hook and questions, and so of the post. Leave out for English"),
  place: said(200, "Needed for story, seasonal, offbeat, trip and tip").optional(),
  hook: said(300, "The first spoken line, or the words on the cover. 12 words at most"),
  questions: z.array(said(300, "One question")).min(1).max(12).describe("What a viewer will ask after the hook, and the post will answer. At least 4"),
  now: z.object({ why: said(400, "Why this is worth posting in the coming weeks"), date: DAY.optional().describe("The day to post it on or by. Leave out when any time is good") }),
  sources: z.array(z.object({ claim: said(CLAIM, "What that page says, in your own words: only what this idea uses of it, in one to three short sentences"), url: said(2000, "The page you read, starting with https://") })).min(1).max(20),
  scores: z.object({ surprise: score, now: score, fresh: score, map: score.optional().describe("story only"), useful: score.optional().describe("seasonal, offbeat, trip and tip"), show: score.optional().describe("the kinds without a place") }),
  official: z.object({ url: said(2000, "The official page itself"), checked: DAY.describe("The day you read it") }).optional(),
  passport: said(100, "Whose passport a visa rule is for").optional(),
  turn: said(800, "What the viewer did not expect, told at the end. For story and the kinds without a place").optional(),
  gives: said(800, "What the viewer can do afterwards. For seasonal, offbeat, trip and tip").optional(),
  format: z.enum(["carousel", "reel"]).optional().describe("reel means a narrated video. Every kind but story needs it"),
  months: z.array(z.number().int().min(1).max(12)).max(12).optional().describe("When to go, 1 is January. For seasonal and trip"),
  countries: z.array(z.string().regex(/^[a-z-]+$/)).max(20).optional().describe("Every country it is in or crosses, as in gov.uk/foreign-travel-advice/<country>: sri-lanka"),
  safe: said(600, "Needed when any part of a country in `countries` has a travel warning, however far away: which part that is, and why this place is outside it").optional(),
  known: z.array(said(400, "One thing")).max(12).optional().describe("whatif only: what science does know"),
  guess: said(600, "whatif only: what nobody can know").optional(),
  happened: DAY.optional().describe("news only: the day it happened"),
  read: DAY.optional().describe("news only: the day you read its sources"),
  like: z.array(LIKE).max(5).optional().describe("What covered_before found near it, and whether each is really the same. Leave out when it found nothing"),
  replaces: said(120, "The title of the refused idea this one stands for, if you gave it another title").optional(),
});
export type Given = z.infer<typeof GIVEN>;

// One letter can be stored in two ways that look the same, and a line break could end a comment early.
const tidy = <T>(v: T): T =>
  (typeof v === "string" ? v.normalize("NFC").replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]+/gu, " ").replace(/ {2,}/g, " ").trim()
    : Array.isArray(v) ? v.map(tidy) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v) as T;

const isTravel = (k: string) => (TRAVEL as readonly string[]).includes(k), isKnowledge = (k: string) => (KNOWLEDGE as readonly string[]).includes(k);
// Only what belongs to its kind, so that nothing in it goes unchecked.
export const ideaOf = (given: Given): Idea => {
  const g = tidy(given), { surprise, now, fresh } = g.scores, some = <K extends keyof Given>(...keys: K[]) => Object.fromEntries(keys.filter((k) => g[k] !== undefined).map((k) => [k, g[k]]));
  const base = { kind: g.kind, title: g.title, ...(g.language && g.language !== "en" ? { language: g.language } : {}), ...some("place"), hook: g.hook, questions: g.questions, now: g.now, sources: g.sources, ...some("official", "passport") };
  if (isTravel(g.kind)) return { ...base, ...some("format", "gives", "months", "countries", "safe"), scores: { surprise, useful: g.scores.useful, now, fresh } } as Idea;
  if (isKnowledge(g.kind)) return { ...base, ...some("format", "turn", ...(g.kind === "whatif" ? (["known", "guess"] as const) : []), ...(g.kind === "news" ? (["happened", "read"] as const) : [])), scores: { surprise, show: g.scores.show, now, fresh } } as Idea;
  return { ...base, ...some("turn"), scores: { surprise, map: g.scores.map, now, fresh } } as Idea;
};

export const isPage = (url: string) => {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, username, port } = new URL(url);
  return /^https?:$/.test(protocol) && !username && !port && /^[^.]+(\.[^.]+)*\.[a-z][a-z0-9-]+$/i.test(hostname) && !/\.(local|localhost|internal|test|lan|home)$/i.test(hostname);
};
// What `check` leaves to whoever reads the list, and the steps after this one lean on.
const alsoWrong = (idea: Idea): string[] => {
  const problems: string[] = [], kind = idea.kind ?? "story", asked = idea.questions.map((q) => q.toLowerCase().replace(/[\s?？।.!]+/g, " ").trim());
  if (!isKnowledge(kind) && !idea.place) problems.push("does not say its place");
  if (kind === "story" && !("turn" in idea && idea.turn)) problems.push("has no turn: what the viewer didn't expect");
  if (new Set(asked).size < asked.length) problems.push("asks the same question twice");
  return problems;
};

const sameTitle = (a: string, b: string) => tidy(a).toLowerCase() === tidy(b).toLowerCase();
export type Checked = { idea: Idea; problems: string[] };
export const NOT_READ = "this page was named, but not opened and read in this search";
const addressesIn = (i: Idea) => [...new Set([...i.sources.map((s) => s.url), ...(i.official ? [i.official.url] : [])])];
// The days in an idea are those its pages were really read on, not what the assistant wrote: for news, the oldest.
const dated = (i: Idea, opened: (url: string) => string | undefined): Idea => {
  const official = i.official && { ...i.official, checked: opened(i.official.url) ?? i.official.checked }, days = i.sources.map((s) => opened(s.url));
  return { ...i, ...(official ? { official } : {}), ...(i.kind === "news" && days.every((d) => d) ? { read: days.sort()[0] } : {}) } as Idea;
};
// `opened` says on which day this job read a page. An address the assistant only knows, or saw in a list of results, backs nothing.
export const checkIdeas = async (memory: Memory, ideas: Idea[], now: Date, readAdvice: ReadAdvice, opened: (url: string) => string | undefined): Promise<{ checked: Checked[]; says: Record<string, string[]> }> => {
  const today = dayOf(now), days = postingDays(today), countries = [...new Set(ideas.flatMap((i) => ("countries" in i && i.countries) || []))];
  const { advice, says } = countries.length ? await readAdvice(countries) : { advice: {}, says: {} };
  const kept = memory.ideas();
  const earlier = kept.flatMap((k): Idea[] => (k.state === "made" || k.state === "archived" || k.state === "no" ? [{ ...k.idea, decision: k.state === "made" ? "picked" : k.state }] : []));
  const checked = ideas.map((given, n) => {
    const all = addressesIn(given), bad = all.filter((u) => !isPage(u));
    if (bad.length) return { idea: given, problems: bad.map((u) => `"${u}" is not the address of a web page`) }; // the rest can't be worked out
    const idea = dated(given, opened);
    const { problems } = checkShortlist([idea], days, earlier, { today, advice });
    if (kept.some((k) => (k.state === "new" || k.state === "suggested" || k.state === "later") && sameTitle(k.idea.title, idea.title)) || ideas.slice(0, n).some((i) => sameTitle(i.title, idea.title))) problems.push(`${idea.title}: another idea has this title: give it one of its own`);
    return { idea, problems: [...problems.map((p) => (p.startsWith(`${idea.title}: `) ? p.slice(idea.title.length + 2) : p)), ...alsoWrong(idea), ...all.filter((u) => !opened(u)).map((u) => `${NOT_READ}: ${u}`)] };
  });
  return { checked, says };
};

// What was made before is not brought back. Either the assistant says itself that it is the same, or it is near something made and
// the assistant has not said what is new about this one.
// So is one that was archived or deleted: it comes again only with something new to tell.
export const REPEATS = "this was made before", PUT_AWAY = "an idea like this was archived or deleted";
export const repeats = (near: Near[], like: z.infer<typeof LIKE>[], notes: LikeNote[]): string[] => {
  const again = like.find((l) => l.same), left = near.filter((n) => (n.same || n.away) && !notes.some((l) => (l.post && l.post === n.post) || sameTitle(l.title, n.title)));
  const is = (title: string) => (near.some((n) => n.away && sameTitle(n.title, title)) ? PUT_AWAY : REPEATS), first = left.find((n) => n.same) ?? left[0];
  return again ? [`${is(tidy(again.what))}, as "${tidy(again.what)}". Take another subject, or an angle that tells somebody who saw that one something new`]
    : left.length ? [`${first.away ? PUT_AWAY : REPEATS}, as ${left.filter((n) => !!n.away === !!first.away).map((n) => `"${n.title}"`).join(", ")}. Take another subject. If this one tells something new, such as what happened since, say so in like: same is false, and why says what is new`] : [];
};

// Nor is one that waits in the list, whether an earlier search brought it or another part of this same one a moment ago. `open`: their
// titles; `near`: those of them that come near, where one page that both rest on is enough to ask what is new. What the assistant itself calls the same counts too, also when the words don't show it.
export const FOUND_NOW = "another part of this search just found the same", WAITS = "an idea like this waits in the list already";
export const names = (open: string[], l: LikeNote) => !l.post && open.some((t) => sameTitle(t, l.title));
export const stillOpen = (start: typeof FOUND_NOW | typeof WAITS, open: string[], near: Near[], notes: LikeNote[]): string[] => {
  const left = [...new Set([...near.filter((n) => (n.same || n.page) && !notes.some((l) => !l.same && sameTitle(l.title, n.title))).map((n) => n.title), ...notes.filter((l) => l.same && names(open, l)).map((l) => l.title)])];
  return left.length ? [`${start}, as ${left.map((t) => `"${t}"`).join(", ")}. Take another subject. If this one tells something else, say so in like: same is false, and why says what is different`] : [];
};

// ---- what a job hands in ----
const NEAR = z.object({ title: z.string(), post: z.string().regex(SLUG).optional(), same: z.boolean(), why: z.string() });
const THIN = z.object({ kind: z.enum(KINDS), title: z.string(), hook: z.string(), language: z.enum(["hi", "mr"]).optional(), sources: z.array(z.object({ claim: z.string(), url: z.string() })), problems: z.array(z.string()).min(1) });
const FOUND = z.object({
  saved: z.array(z.object({ id: z.number().int(), like: z.array(NEAR) })),
  thin: z.array(THIN), // what did not pass, and why. Never in the list
  fewer: z.string().optional(), // why there are fewer than asked for
  leads: z.string().optional(), // shortlist: the day its leads were gathered
  missing: z.array(z.string()).optional(), // shortlist: kinds and languages with no idea
});
export type Found = z.infer<typeof FOUND>;
export type LikeNote = z.infer<typeof NEAR>;
// It comes from a file others can write too, so it is read as if it were new.
export const foundIn = (j: Pick<JobRecord, "result"> | undefined): Found | undefined => FOUND.safeParse(j?.result).data;

export const IDEA_JOBS = { shortlist: "list", explore: "explore", angle: "angle" } as const satisfies Record<string, IdeaFrom>;
export type IdeaJob = keyof typeof IDEA_JOBS;
// What the assistant said an idea is like, for as long as the idea is there.
export const likeNotes = (memory: Memory): Map<number, LikeNote[]> =>
  new Map((Object.keys(IDEA_JOBS) as IdeaJob[]).flatMap((kind) => memory.jobs({ kind })).flatMap((j) => foundIn(j)?.saved ?? []).map((s) => [s.id, s.like]));

// Which post is meant by the title or short name the assistant gave back.
export const noteOf = (memory: Memory, root: string, idea: Idea, l: z.infer<typeof LIKE>): LikeNote => {
  const what = tidy(l.what), near = nearest(memory, root, idea).find((n) => sameTitle(n.title, what) || n.post === what);
  const own = memory.ideas().find((k) => k.posts.length && sameTitle(k.idea.title, what));
  const post = near?.post ?? own?.posts[0] ?? (SLUG.test(what) && ["topics", "posted"].some((d) => existsSync(join(root, d, what))) ? what : undefined);
  return { title: near?.title ?? own?.idea.title ?? what, ...(post ? { post } : {}), same: l.same, why: tidy(l.why) };
};

// ---- ideas that are there already ----
// An old one, or one changed by hand, may miss a part. It is told apart, so that one can't close the whole list.
export const isWhole = ({ idea: i }: Pick<KeptIdea, "idea">): boolean =>
  [i?.title, i?.hook, i?.now?.why].every((s) => typeof s === "string" && !!s.trim()) && Array.isArray(i.questions) && i.questions.every((q) => typeof q === "string")
  && Array.isArray(i.sources) && i.sources.every((s) => typeof s?.claim === "string" && typeof s.url === "string" && URL.canParse(s.url)) && !!i.scores && typeof i.scores === "object"
  && (i.kind === undefined || KINDS.includes(i.kind)) && (i.language === undefined || (isSpoken(i.language) && (i.language as Spoken) !== "en"));
