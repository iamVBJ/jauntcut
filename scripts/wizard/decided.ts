// What a person decided about a post before, as the next request is told it: which wordings they did not take, which lines they wrote themself,
// and what they asked of its design. All of it is looked up each time, so nothing can stand here that the post does not show.
// The design hands in code, so it is told only what the person typed for the design, and nothing of what the text jobs said or read.
import type { Memory } from "../memory";
import { material } from "./idea-prompts";
import type { JobRecord } from "./types";
import { isUnasked, unitsOf } from "./words-check";
import { resultOf } from "./words-keep";
import { fieldsOf, type How, lineOf, nameOf, ONE, type OneResult, printOf, type Result, stepsOf, type Words } from "./words-shape";

type Of = { memory: Memory; job: JobRecord };
const MOST = 8000, LONG = 600; // letters: of all of it together, and of one wording
const cut = (s: string) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > LONG ? `${t.slice(0, LONG).replace(/\s+\S*$/, "")} …` : t; };
// As many as there is room for, from the first on. What is left out is said.
const fitting = (all: string[]): string => {
  let room = MOST;
  const over = all.findIndex((l) => (room -= l.length + 1) < 0), out = over < 0 ? 0 : all.length - over;
  return [...all.slice(0, all.length - out), ...(out ? [`(${out} older ${out === 1 ? "one is" : "ones are"} left out)`] : [])].join("\n");
};
const ASKED: Record<Exclude<How, "own">, string> = { shorter: "asked to be shorter", simpler: "asked to be simpler", correct: "a correction of the writing", source: "a source that was looked for", narrow: "asked to claim less" };
const wishOf = (j: JobRecord) => (typeof j.input.wish === "string" ? j.input.wish.trim() : "");

// The words a version of one line brought, each as it would have stood there.
const wordsIn = (r: OneResult): string[] => stepsOf(r).slice(-1).flatMap(({ given: g }) => [...(g.caption ? [g.caption] : []), ...Object.values(g.slide?.words ?? {}), ...(g.slide?.alt ? [`(picture) ${g.slide.alt}`] : [])]);
// Those of a whole version that do not stand in the post now.
const newIn = (r: Extract<Result, { part: "all" }>, w: Words): string[] => {
  const there = new Set(unitsOf(w).flatMap((n) => Object.values(fieldsOf(w, n))));
  return [...(r.given.lines ?? []).map((l) => l.caption), ...(r.given.slides ?? []).flatMap((s) => Object.values(s.words)), ...(r.given.caption ? [r.given.caption] : [])].filter((t) => !there.has(t));
};
// One that was not taken, in a line of its own. Nothing of one whose words stand in the post after all: the person came back to it.
const refusedText = (j: JobRecord, w: Words): string | undefined => {
  const r = resultOf(j);
  if (!r || "cannot" in r) return undefined;
  if (r.part === "all") {
    const all = newIn(r, w), wish = wishOf(j);
    return all.length ? `- A new version of all of it${wish ? `, asked for with ${JSON.stringify(wish)}` : ""}. What was new in it: ${JSON.stringify(cut(all.join(" / ")))}` : undefined;
  }
  const at = unitsOf(w).find((n) => printOf(w, n) === r.print), now = at === undefined ? [] : Object.values(fieldsOf(w, at)), there = new Set(unitsOf(w).flatMap((n) => Object.values(fieldsOf(w, n))));
  const shown = wordsIn(r).filter((t) => !now.includes(t)), say = stepsOf(r).at(-1)?.given.say, fresh = shown.length || !say ? shown : [`(only for the voice) ${say}`], pages = stepsOf(r).flatMap((s) => s.given.sources.map((x) => x.url));
  const which = at === undefined ? "A line that was changed since" : nameOf(w, at), how = r.how === "own" ? `asked for with ${JSON.stringify(cut(wishOf(j)))}` : ASKED[r.how];
  if (!fresh.length) return r.how === "source" && pages.length ? `- ${which}, ${how}: ${[...new Set(pages)].join(", ")}` : undefined;
  return fresh.every((t) => there.has(t)) ? undefined : `- ${which}, ${how}: ${JSON.stringify(cut(fresh.join(" / ")))}`;
};
// For a change of the text. `n`: the line it is about, whose own come first. Also those of this line that nobody answered yet, as the person asked again beside them.
export const decidedText = ({ memory, job }: Of, slug: string, w: Words, n?: number): string[] => {
  const jobs = memory.jobs({ slug }).filter((j) => j.id !== job.id && j.state === "done" && !isUnasked(j) && (j.kind === "change-line" || j.kind === "change-words"));
  const print = n === undefined ? undefined : printOf(w, n), mine = (j: JobRecord) => print !== undefined && lineOf(j) !== undefined && ONE.safeParse(j.input).data?.print === print;
  // The version this request goes on from, and those that one began from: they are being built on, so none of them is turned down.
  const under = new Set<number>();
  for (let id = job.input.job; typeof id === "number" && !under.has(id); id = memory.job(id)?.input.job) under.add(id);
  const no = jobs.filter((j) => !under.has(j.id) && (j.outcome === "refused" || (mine(j) && !j.settled)));
  const lines = [...new Set([...no.filter(mine), ...no.filter((j) => !mine(j))].flatMap((j) => refusedText(j, w) ?? []))];
  const edits = new Map(memory.edits(slug).map((e) => [e.print, e.how])), own = unitsOf(w).filter((x) => edits.has(printOf(w, x)));
  const named = (how: "typed" | "restored") => own.filter((x) => edits.get(printOf(w, x)) === how).map((x) => nameOf(w, x).toLowerCase()).join(", ");
  const wishes = jobs.filter((j) => j.kind === "change-words" && j.outcome === "used").flatMap((j) => (wishOf(j) ? [`- ${JSON.stringify(cut(wishOf(j)))}`] : []));
  return [
    ...(lines.length ? [`These wordings were offered for this post before, and the person did not take them. That is about the wording: it does not mean that a fact in them is wrong. Hand in none of them again, and nothing that is nearly the same.\n${material("wordings that were not taken", fitting(lines))}`] : []),
    ...(named("typed") ? [`The person wrote these themself: ${named("typed")}. Leave them letter for letter, unless this request or a problem named here is about them.`] : []),
    ...(named("restored") ? [`The person put the earlier words back here: ${named("restored")}. Leave them, unless this request or a problem named here is about them.`] : []),
    ...(wishes.length ? [`For all of it the person asked this before, and took what came. It still holds, unless this request says otherwise.\n${material("earlier wishes for the text", fitting(wishes))}`] : []),
  ];
};

// For a design: the person's own words for it, and nothing else that is stored anywhere. Never more here, as what a design job reads can end up in code.
const CAME: Record<NonNullable<JobRecord["outcome"]>, string> = { used: "they kept what came of it", refused: "they went back to a design from before it", overtaken: "the design it was for was replaced later" };
const LEFT = "it is the design they leave now, for a new one";
export const decidedDesign = ({ memory, job }: Of, slug: string, unit: string): string[] => {
  const all = memory.jobs({ slug }).filter((j) => j.id !== job.id && j.state === "done" && j.outcome && (j.kind === "design" || j.kind === "change-look") && wishOf(j));
  const lines = all.map((j) => `- ${typeof j.input.n === "number" && j.input.n > 0 ? `About ${unit} ${j.input.n}` : "About all of it"}: ${JSON.stringify(cut(wishOf(j)))} (${job.kind === "design" && j.outcome === "used" ? LEFT : CAME[j.outcome!]})`);
  return lines.length ? [`What the person asked of this post's design before, the newest first. What they kept still holds, unless this request says otherwise. Where they went back, don't do the same again.\n${material("earlier wishes for the design", fitting(lines))}`] : [];
};
