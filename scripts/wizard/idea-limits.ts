// How many ideas wait at a time, and in which order. Each topic has at most ten: when more come, the last in the list goes to the
// archive, and so does one that is too late to post. What was saved, or outlines were asked for, stays. Nothing is lost: all of them can be restored.
import { learnedFrom } from "../app-data";
import { rankIdeas } from "../idea-rules";
import { timing } from "../idea-timing";
import type { IdeaKind } from "../kinds";
import { dayOf } from "../next-step";
import { foundIn, IDEA_JOBS, isWhole } from "./idea-check";
import type { Ctx, IdeaState, KeptIdea } from "./types";

export const OPEN = 10; // ideas in one topic
export const PASSED_DAYS = 30; // how long one that nobody added is remembered. After that its subject may come again
const ROOM = 3; // as many as one search brings: for them there is room also where ten are saved
type From = Pick<Ctx, "root" | "now" | "memory">;
export const isOpen = (k: { state: IdeaState }) => k.state === "suggested" || k.state === "later";
export const isAway = (k: { state: IdeaState }) => k.state === "archived" || k.state === "passed";
export const isLate = (k: KeptIdea, today: string) => !!timing(k.idea, today).expires?.late;
const topicOf = (k: KeptIdea): IdeaKind => k.idea.kind ?? "story";

// The newest first, and of one day the best, as `npm run ideas -- check` ranks them. What is too late to post stands below all
// others. If the results can't be read, the scores stand alone and the page says so.
export const ranked = ({ root, now, memory }: From, all: KeptIdea[]): { ideas: KeptIdea[]; why?: string } => {
  let points: Record<string, number> = {}, why: string | undefined;
  try {
    points = Object.fromEntries(learnedFrom(root, now, memory).map((k) => [k.name, k.points]));
  } catch (e) {
    why = (e as Error).message;
  }
  const at = new Map(rankIdeas(all.map((k) => k.idea), points).map((i, n) => [i, n])), today = dayOf(now), place = new Map(all.map((k) => [k, isLate(k, today) ? 1 : 0]));
  return { ideas: [...all].sort((a, b) => place.get(a)! - place.get(b)! || b.list.localeCompare(a.list) || at.get(a.idea)! - at.get(b.idea)!), why };
};

// Puts away what is too much, and says what that was. `keep`: what has just come. There is always room for that, as for what a
// search that is still going brought, so that nobody looks for ideas and finds them gone.
export const tidyIdeas = (from: From, keep: number[] = []): KeptIdea[] => from.memory.together(() => {
  const { memory } = from, today = dayOf(from.now), open = memory.ideas().filter((k) => isOpen(k) && isWhole(k));
  const going = Object.keys(IDEA_JOBS).flatMap((kind) => memory.jobs({ kind })).filter((j) => ["waiting", "going", "paused"].includes(j.state)), fresh = new Set([...keep, ...going.flatMap((j) => foundIn(j)?.saved.map((s) => s.id) ?? [])]);
  const chosen = new Set(memory.jobs({ kind: "directions" }).map((j) => j.input.idea)), stays = (k: KeptIdea) => k.state === "later" || k.posts.length > 0 || chosen.has(k.id);
  const late = open.filter((k) => isLate(k, today) && !stays(k)), { ideas } = ranked(from, open.filter((k) => !late.includes(k)));
  const over = [...new Set(ideas.map(topicOf))].flatMap((topic) => {
    const all = ideas.filter((k) => topicOf(k) === topic), rest = all.filter((k) => !stays(k)).reverse(), room = Math.max(ROOM, Math.min(OPEN, rest.filter((k) => fresh.has(k.id)).length), OPEN - (all.length - rest.length));
    return [...rest.filter((k) => !fresh.has(k.id)), ...rest.filter((k) => fresh.has(k.id))].slice(0, Math.max(0, rest.length - room));
  });
  const away = [...late, ...over];
  for (const k of away) memory.setIdea(k.id, "archived");
  return away;
});

// The next ideas take the place of those that nobody added. Only once there is something new (`now`), so that a search that finds nothing
// takes nothing away. What its other parts found stays, and so does what a newer search brought, if this one was stopped and goes on after it.
export const passOver = (memory: From["memory"], job: number, now: number[]) => {
  const first = memory.partsOf(job)[0]?.id ?? job, stay = new Set([...now, ...memory.jobs({ kind: "shortlist" }).filter((j) => j.id >= first).flatMap((j) => foundIn(j)?.saved.map((s) => s.id) ?? [])]);
  for (const k of memory.ideas()) if (k.state === "new" && !stay.has(k.id)) memory.setIdea(k.id, "passed");
};
// What came with these from the same search. Added one after the other, they make room as they do when all are added at once.
export const cameWith = (memory: From["memory"], ids: number[]) => memory.jobs({ kind: "shortlist" }).filter((j) => foundIn(j)?.saved.some((s) => ids.includes(s.id))).flatMap((j) => memory.partsOf(j.id)).flatMap((j) => foundIn(j)?.saved.map((s) => s.id) ?? []);
// What nobody added a while ago is forgotten, before the next search looks at what there was. What a person archived or deleted stays.
export const forgetPassed = ({ memory, now }: Pick<From, "memory" | "now">) => memory.together(() => {
  const since = dayOf(new Date(now.getTime() - PASSED_DAYS * 86_400_000));
  for (const k of memory.ideas()) if (k.state === "passed" && k.list < since && !k.posts.length) memory.dropIdea(k.id);
});
