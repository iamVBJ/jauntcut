// A direction: a rough plan of a whole post, as data. What three of them have to be, where the picked one is kept, and
// how it is told to the steps after it. Whether one makes anybody want to swipe is for a person to judge.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { type Language, languageProblems } from "../../src/language";
import { ASSISTANT } from "../assistant";
import { HOOK_WORDS, type Idea } from "../idea-rules";
import type { Memory } from "../memory";
import { numbersIn } from "../number-rules";
import { SECONDS } from "../script-rules";
import { type AnyStyle, DECK, isDeck, SERIES, STYLE } from "../styles";
import { topicDir } from "./files";
import { firstNotes, NOTED, type Note } from "./directions-notes";
import { type Ctx, type JobRecord, Refused } from "./types";

// What the viewer does with it, how it begins, and the one thing it asks for at the end.
export const WAYS = { guess: "guess along", dream: "wish they were there", use: "do something better", learn: "understand something", smile: "see themselves in it and smile", follow: "want to know how it ends" } as const;
export const OPENS = { promise: "with a promise", unfinished: "with a sentence that stops halfway", question: "with a question", answer: "with the answer", scene: "in the middle of a scene", message: "like a message from a friend" } as const;
export const ASKS = { save: "to save it", send: "to send it to somebody", comment: "for a comment", follow: "to follow", nothing: "for nothing" } as const;
export const SORTS = { trip: "a trip, day by day", tips: "tips", list: "a list to keep", game: "a game", message: "a message to a friend", story: "a story in pictures" } as const;
export const CARES = ["none", "grief", "answer"] as const;
const keys = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];

export const LEAST = 5;
const MOST_SCENES = 14, ENOUGH = 2 / 3; // how many of its slides need a real photo, for a post of real photos
export const said = (most: number) => z.string().trim().min(1).max(most);
export const PHOTO_ID = /^(commons|pexels)-\d+$/;
const PHOTO = z.object({ id: z.string().regex(PHOTO_ID), title: z.string(), by: z.string(), licence: z.string(), page: z.string(), words: z.string() }); // words: the search that found it
const PART = z.object({ says: z.string().max(220), shows: said(160), photo: PHOTO.optional(), made: z.enum(["photo", "drawing"]).optional(), check: z.boolean() }); // made: which of the two a scene is, where a video has both
// All of a plan but its slides, which come in with the id of a photo and are kept with the photo itself.
export const ABOUT = {
  name: said(60), way: z.enum(keys(WAYS)), opens: z.enum(keys(OPENS)), asks: z.enum(keys(ASKS)), kind: z.enum(["story", "carousel"]), look: z.enum(["drawn", "photos", "both"]),
  rule: said(200), feeling: said(160), why: said(240), learned: z.array(z.string()).max(12),
  promise: z.object({ words: said(80), many: z.number().int().min(1).max(MOST_SLIDES), parts: z.array(z.number().int()) }).nullable(),
};
export const SORT = z.enum(keys(SORTS));
export const PLAN = z.object({ ...ABOUT, sort: SORT.optional(), seconds: z.number().optional(), style: z.string().optional(), busy: z.string().optional(), parts: z.array(PART) }); // style: the id of the one it is told in. busy: why photos could not be searched for, where it has places without one
export type Plan = z.infer<typeof PLAN>;
export type Part = z.infer<typeof PART>;
const LANGUAGE = z.enum(["en", "hi", "mr"]), CARE = z.enum(CARES);
// The styles they are told in come along whole, as they were on that day. `style`: the one the person chose for all three,
// and `series`: the one the post is to go into.
const TOLD = { style: z.string().optional(), series: z.number().int().optional(), styles: z.record(z.string(), z.union([STYLE, DECK])).optional() };
export const DIRECTIONS = z.object({ idea: z.number().int(), language: LANGUAGE, care: CARE, ...TOLD, studied: NOTED.optional(), directions: z.array(PLAN).length(3) });
// In place of three: the chosen style does not suit this subject.
export const UNFIT = z.strictObject({ idea: z.number().int(), language: LANGUAGE, unfit: z.object({ name: z.string(), why: said(400), instead: z.string().optional() }) });
export type Told = { style?: string; styles?: Record<string, AnyStyle> };
export const LEAST_PHOTOS = 3; // in a video with both
export type Directions = z.infer<typeof DIRECTIONS>;

const inIts = (l: Language | "en") => (l === "en" ? undefined : l);
const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
export const unitOf = (p: Pick<Plan, "kind">) => (p.kind === "carousel" ? "slide" : "scene");
const isSaid = (words: string, n: number, l: Language | "en") => numbersIn(words, inIts(l)).some((x) => Number(x.value) === n);

// A year, a price or a distance is marked whatever the assistant says of it. Up to 20 it may only count the slides.
export const toCheck = (p: Part, l: Language | "en" = "en") => p.check || numbersIn(p.says, inIts(l)).some((n) => !(Number(n.value) <= MOST_SLIDES));

type About = Told & { idea: Idea; care: Directions["care"]; language: Language | "en"; notes: Note[] }; // notes: those they were made with
// The places that are to have a real photo and have none yet.
export const emptyIn = (p: Plan): number[] => p.parts.flatMap((x, i) => (!x.photo && (p.look === "photos" || (p.look === "both" && x.made === "photo")) ? [i + 1] : []));
const wrongWithStyle = (p: Plan, { care, style: chosen, styles = {} }: About): string[] => {
  const s = p.style !== undefined && Object.hasOwn(styles, p.style) ? styles[p.style] : undefined, wrong: string[] = [];
  if (chosen !== undefined && p.style !== chosen) wrong.push(`the person chose the style ${JSON.stringify(chosen)}: all three are told in it`);
  else if (p.style !== undefined && !s) wrong.push(`there is no style ${JSON.stringify(p.style)}`);
  if (s && isDeck(s) !== (p.kind === "carousel")) wrong.push(isDeck(s) ? `${s.name} is a style for a carousel, not for a video` : `${s.name} is a style for a video, not for a carousel`);
  if (s && p.look !== s.pictures) wrong.push(`the pictures of ${s.name} are ${JSON.stringify(s.pictures)}`);
  if (s?.tone === "playful" && care === "grief") wrong.push(`${s.name} is playful, which is wrong where people died or grieve${chosen === undefined ? "" : ": end with not_this_style"}`);
  if (p.look === "both" && !s) wrong.push("photos and drawings come together only in a style that asks for both");
  if (p.look !== "both") return p.parts.some((x) => x.made) ? [...wrong, "made is only for a video with both photos and drawings"] : wrong;
  const list = (f: (x: Part) => boolean) => p.parts.flatMap((x, i) => (f(x) ? [i + 1] : [])).join(", "), unsaid = list((x) => !x.made), empty = p.busy ? "" : emptyIn(p).join(", "), odd = list((x) => x.made === "drawing" && !!x.photo);
  if (unsaid) wrong.push(`scene ${unsaid}: say in made whether it is a photo or a drawing`);
  if (empty) wrong.push(`scene ${empty} is a photo and has none: find one, or make it a drawing`);
  if (odd) wrong.push(`scene ${odd} is a drawing and has a photo: it is one or the other`);
  if (p.parts[0]?.made !== "photo") wrong.push("the first scene is a photo");
  if (p.parts.filter((x) => x.made === "photo").length < LEAST_PHOTOS) wrong.push(`at least ${LEAST_PHOTOS} scenes are photos`);
  return wrong;
};
const wrongWithOne = (p: Plan, about: About): string[] => {
  const { idea, care, language, notes } = about, told = p.style === undefined ? undefined : about.styles?.[p.style], length = told && !isDeck(told) ? told.seconds : SECONDS;
  const wrong: string[] = [], say = (s: string) => wrong.push(s), unit = unitOf(p), n = p.parts.length, most = p.kind === "carousel" ? MOST_SLIDES : MOST_SCENES, first = p.parts[0], firstWords = first?.says.trim().split(/\s+/).filter(Boolean).length ?? 0;
  if (n < LEAST || n > most) say(`${n} ${unit}s, ${LEAST} to ${most} are possible`);
  if (!first?.says.trim() || !p.parts.at(-1)?.says.trim()) say("the first and the last need words");
  if (firstWords > HOOK_WORDS) say(`its first ${p.kind === "carousel" ? "slide" : "line"} is ${firstWords} words, ${HOOK_WORDS} at most`);
  if (p.kind === "carousel") {
    if (told && isDeck(told) && (n < told.slides[0] || n > told.slides[1])) say(`${n} slides, and ${told.name} has ${told.slides.join(" to ")}`);
    if (!p.sort) say("a carousel needs its sort");
    if (p.sort === "trip" && idea.kind !== "trip") say("only a trip idea can be told day by day");
  } else {
    if (p.seconds === undefined) say("a video needs its length in seconds");
    else if (p.seconds < length[0] || p.seconds > length[1]) say(`${p.seconds} seconds, ${length.join(" to ")} are possible`);
    if (p.sort) say("only a carousel has a sort");
  }
  const photos = p.parts.flatMap((x, i) => (x.photo ? [{ id: x.photo.id, at: i + 1 }] : []));
  if (p.look === "drawn" && photos.length) say("a drawn one shows no photo");
  for (const id of new Set(photos.filter((x, i) => photos.findIndex((o) => o.id === x.id) !== i).map((x) => x.id))) say(`${id} is on two ${unit}s`);
  if (p.look === "photos" && !p.busy) {
    if (!first?.photo) say(`its first ${unit} has no photo`);
    if (photos.length < n * ENOUGH) say(`real photos for only ${photos.length} of ${n} ${unit}s: find more, choose ${unit}s that there are photos of, or have it drawn`);
  }
  if (p.promise) {
    const { words, many, parts } = p.promise, cannot = [...new Set(parts)].filter((x) => x < 2 || x > n);
    if (!plain(first?.says ?? "").includes(plain(words))) say(`"${words}" is not on its first ${unit}`);
    if (!isSaid(words, many, language)) say(`"${words}" does not say ${many}`);
    if (cannot.length) say(`${unit} ${cannot.join(" and ")} can’t keep it: a promise is kept after the first ${unit}`);
    if (new Set(parts).size !== many) say(`it promises ${many} and ${new Set(parts).size} ${unit}s keep it`);
  }
  if (care === "grief" && p.asks !== "nothing") say("people died or grieve here, so it asks for nothing");
  if (care === "answer" && p.opens !== "answer") say("a rule, price or deadline: the answer comes first");
  if (p.learned.length && !notes.length) say("nothing was studied yet for this kind of topic, so learned stays empty");
  else if (p.learned.length && p.kind !== "carousel") say("the notes are about carousels, so learned stays empty for a video");
  else for (const k of p.learned) if (!notes.some((x) => x.key === k)) say(`"${k}" is not in the notes`);
  return [...wrongWithStyle(p, about), ...wrong, ...languageProblems(p.parts.map((x) => x.says).filter(Boolean), inIts(language))];
};
// All of it at once, so that nothing is handed in again for one thing a round.
export const wrongWith = (all: Plan[], about: About): string[] => {
  const wrong = all.flatMap((p, i) => wrongWithOne(p, about).map((w) => `direction ${i + 1}: ${w}`));
  if (all.length !== 3) wrong.push(`three are needed, and there are ${all.length}`);
  if ("passport" in about.idea && about.idea.passport && about.care !== "answer") wrong.push('this idea has a visa rule, so care is "answer"');
  const alike = (of: (p: Plan) => string, says: string) => all.forEach((a, i) => all.forEach((b, j) => { if (i < j && of(a) === of(b)) wrong.push(`${i + 1} and ${j + 1} ${says}`); }));
  alike((p) => p.way, "want the same of the viewer");
  // One chosen style begins as it begins, and the three differ in the rest.
  if (about.care !== "answer" && about.style === undefined) alike((p) => p.opens, "open the same way");
  if (about.care !== "grief") alike((p) => p.asks, "ask for the same thing");
  alike((p) => plain(p.parts[0]?.says ?? ""), "begin with the same words");
  return wrong;
};

// ---- where they are ----
export const notedOf = (p: Pick<Directions, "studied">, idea: Idea) => p.studied ?? firstNotes(idea);
export const directionsIn = (j: JobRecord | undefined, id: number, idea: Idea): Directions | undefined => {
  if (j?.kind !== "directions" || j.state !== "done") return undefined;
  const p = DIRECTIONS.safeParse(j.result).data;
  return p && p.idea === id && !wrongWith(p.directions, { ...p, idea, notes: notedOf(p, idea).notes }).length ? p : undefined;
};
export const directionsJobsFor = (memory: Memory, id: number) => memory.jobs({ kind: "directions" }).filter((j) => j.input.idea === id);
// The newest for this idea, read as if it were new: what it comes from can be written by others.
export const directionsFor = (memory: Memory, id: number, idea: Idea): (Directions & { job: number }) | undefined => {
  for (const j of directionsJobsFor(memory, id)) {
    const p = directionsIn(j, id, idea);
    if (p) return { ...p, job: j.id };
  }
  return undefined;
};
// The small pictures found for an idea, before there is a post they could belong to.
const ROUGH = join(".cache", "directions");
export const findsFile = (root: string, idea: number) => join(root, ROUGH, `${idea}.json`);
export const smallFile = (root: string, idea: number, id: string) => join(root, ROUGH, String(idea), `${id}.jpg`);

export const unfitIn = (j: JobRecord | undefined) => (j?.kind === "directions" && j.state === "done" ? ((u) => u && { ...u.unfit, language: u.language })(UNFIT.safeParse(j.result).data) : undefined);

// The one that was picked goes with the post, in its own folder.
const PICKED = z.object({ job: z.number().int(), n: z.number().int(), language: LANGUAGE, care: CARE, plan: PLAN });
export type Picked = z.infer<typeof PICKED>;
const FILE = "direction.json";
export const keepPicked = (root: string, slug: string, p: Picked) => writeFileSync(join(topicDir(root, slug), FILE), `${JSON.stringify(p, null, 1)}\n`);
export const pickedOf = (root: string, slug: string): Picked | undefined => {
  const file = join(topicDir(root, slug), FILE);
  if (!existsSync(file)) return undefined; // made by hand, or before there were directions
  try {
    return PICKED.parse(JSON.parse(readFileSync(file, "utf8")));
  } catch {
    throw new Refused(`The outline of this post can’t be read, because its file was edited outside Jauntcut. Ask ${ASSISTANT.name} to remove it. The post then continues without it`);
  }
};

// ---- the style they are told in ----
export const offered = (ctx: Pick<Ctx, "memory">) => ctx.memory.styles().filter((s) => !s.hidden);
// What may tell a subject that a playful one is wrong for.
export const seriousOnes = (ctx: Pick<Ctx, "memory">) => ({ serious: Object.fromEntries(offered(ctx).filter((s) => s.style.tone === "serious").map((s) => [s.id, s.style.says])) });
// What the job gets: the chosen one, or all there are to choose from, whole. So what happens to a style meanwhile changes nothing.
export const styleIn = (ctx: Pick<Ctx, "memory">, given: unknown) => {
  const chosen = typeof given === "string" ? given : "", all = ctx.memory.styles(), row = chosen.startsWith(SERIES) ? ctx.memory.series().find((r) => `${SERIES}${r.id}` === chosen) : undefined, one = all.find((s) => s.id === (row?.style ?? chosen) && (row || !s.hidden));
  if (chosen && !one) throw new Refused("This style was removed. Choose another one");
  const some = one ? [one] : offered(ctx);
  return {
    ...(one ? { style: one.id } : {}), ...(row ? { series: row.id } : {}), styles: Object.fromEntries(some.map((s) => [s.id, s.style])),
    ...(one?.style.tone === "playful" ? seriousOnes(ctx) : {}),
  };
};

// ---- told to the steps after it ----
export const sayPlan = (p: Plan): string => [
  `Name: ${p.name}`, `${p.kind === "carousel" ? `A carousel of ${p.parts.length} slides, ${SORTS[p.sort ?? "tips"]}` : `A narrated video of about ${p.seconds} seconds`}, ${{ photos: "with real photos", drawn: "drawn", both: "with real photos and drawings" }[p.look]}`,
  `It wants the viewer to ${WAYS[p.way]}, opens ${OPENS[p.opens]}, and asks ${ASKS[p.asks]}`, `The rule that runs through it: ${p.rule}`, `The feeling it is after: ${p.feeling}`,
  ...(p.promise ? [`It promises ${p.promise.many} ("${p.promise.words}"), kept by ${unitOf(p)}s ${p.promise.parts.join(", ")}`] : []),
  ...p.parts.map((x, i) => `${unitOf(p)} ${i + 1}: ${x.says ? JSON.stringify(x.says) : "no words"}. Seen${x.made ? `, a ${x.made}` : ""}: ${x.shows}${x.photo ? `. Photo ${x.photo.id}, titled ${JSON.stringify(x.photo.title)}, found with "${x.photo.words}"` : emptyIn(p).includes(i + 1) ? ". No photo yet" : ""}`),
].join("\n");
// Whether one layout runs through all of it on purpose, so that the eye knows where to look.
export const repeats = (p: Plan | undefined) => p?.kind === "carousel" && ["tips", "list", "game", "message"].includes(p.sort ?? "");
// What the words have to have the way the picked one had it. The count may shrink when a fact falls, and then the cover says so.
export const brokenPromise = ({ plan, language }: Picked, c: { type: string; slides: { kind: string; words: Record<string, string> }[] }): string[] => {
  if (plan.kind !== "carousel" || !plan.sort) return [];
  const type = plan.sort === "trip" ? "itinerary" : "tips", kind = plan.sort === "trip" ? "day" : "tip", many = c.slides.filter((s) => s.kind === kind).length, cover = Object.values(c.slides[0]?.words ?? {});
  return [
    ...(c.type === type ? [] : [`${SORTS[plan.sort]} is type "${type}"`]),
    ...(plan.promise && !cover.some((w) => isSaid(w, many, language)) ? [`the picked direction promises ${plan.promise.many} (“${plan.promise.words}”). Yours has ${many} slides of the kind ${kind}, and its first slide does not say ${many}: make them match`] : []),
  ];
};
