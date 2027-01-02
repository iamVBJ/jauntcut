// How ideas, choices and results get from files into the database.
// Once: the files from before there was one. They are read and checked first, go in together or not at all,
// and are then kept in ideas/before-database/.
// Any time: a list of ideas somebody wrote as ideas/<day>/shortlist.json. `npm run ideas -- check` takes it in.
// Such a file stays where it is, so that it can be put right and read again. It is only the way in: what was
// decided about an idea is in the database, and a file read again doesn't undo it.
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { isChoice } from "./country-rules";
import type { Idea } from "./idea-rules";
import { SLUG, versionOf } from "./mcp-files";
import { DB, Memory, OLD_FILES, RESULTS, resultsIn } from "./memory";
import { dayOf } from "./next-step";
import { wrongWith } from "./result-rules";
import { isThere, list, readJson } from "./topic-files";
import type { IdeaState, KeptIdea } from "./wizard/types";
import { recordingNow } from "./wizard/takes";

const BEFORE = join("ideas", "before-database"), CHOICE = join("ideas", "choice.json"), DAY = /^\d{4}-\d\d-\d\d$/;
const listFile = (folder: string) => join("ideas", folder, "shortlist.json");
const listsIn = (root: string) => list(join(root, "ideas")).filter((d) => join("ideas", d) !== BEFORE && existsSync(join(root, listFile(d)))).sort();
const daysIn = (root: string) => listsIn(root).filter((d) => DAY.test(d));
const one = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

// ---- a file of ideas ----
const NEEDS = ["title", "hook", "now", "questions", "sources", "scores"] as const;
const DECISIONS = ["picked", "later", "no"];
const wrongIdea = (i: Partial<Idea> | null): string | undefined => {
  const missing = NEEDS.filter((k) => i?.[k] === undefined || i[k] === null);
  if (!i || missing.length) return `has no ${missing.join(", ")}`;
  const words = (all: unknown) => Array.isArray(all) && all.every((s) => typeof s === "string");
  if (typeof i.title !== "string" || !i.title.trim() || typeof i.hook !== "string") return "has a title or hook that is not words";
  if (typeof i.now?.why !== "string" || !words(i.questions) || typeof i.scores !== "object" || !Array.isArray(i.sources)) return "has a now, questions, sources or scores not written as the others are";
  const bad = i.sources.find((s) => typeof s?.url !== "string" || !URL.canParse(s.url));
  if (bad !== undefined) return `has a source whose address can't be one: ${JSON.stringify(bad?.url ?? null)}`;
  if (i.decision !== undefined && !DECISIONS.includes(i.decision)) return `has the decision ${JSON.stringify(i.decision)}, and it can be ${DECISIONS.join(", ")}`;
  if (i.topic !== undefined && !(typeof i.topic === "string" && SLUG.test(i.topic))) return `has the topic ${JSON.stringify(i.topic)}, which can't be the name of a post`;
};
const readList = (root: string, day: string): Idea[] => {
  const file = listFile(day), all = readJson<Partial<Idea>[]>(join(root, file)), wrong = (why: string) => new Error(`${file} can't be read as it is: ${why}`);
  if (!Array.isArray(all)) throw wrong("it is not a list");
  all.forEach((idea, i) => {
    const why = wrongIdea(idea);
    if (why) throw wrong(`idea ${i + 1} in it ${why}`);
  });
  return all as Idea[];
};
const stateOf = ({ decision, topic }: Idea): IdeaState => (topic || decision === "picked" ? "made" : (decision ?? "suggested"));
// An idea the way lists and their check have it. Picked, with no post: nobody said yet which one was made from it.
export const asListed = ({ idea, state, posts }: KeptIdea): Idea => {
  const { decision: _, topic, ...rest } = idea, post = posts[0] ?? topic;
  return { ...rest, ...(state === "suggested" || state === "new" ? {} : { decision: state === "made" ? "picked" : state === "passed" ? "archived" : state }), ...(state === "made" && post ? { topic: post } : {}) } as Idea;
};
// The post was made from this idea.
export const cameFrom = (memory: Memory, post: string, idea: number, started: string) => memory.keepPost({ ...(memory.post(post) ?? { slug: post, started }), idea });

// ---- once ----
export type MovedIn = { ideas: number; results: number; choice: boolean; files: string[]; left: string[] }; // left: not read, as its folder is no day
// Undefined if there was nothing left to do.
export const moveIn = (memory: Memory, root: string, now: Date): MovedIn | undefined => {
  if (memory.movedIn(OLD_FILES)) return void putAway(memory, root);
  const got = memory.together((): MovedIn | undefined => {
    if (memory.movedIn(OLD_FILES)) return undefined; // by another program, a moment ago
    const days = daysIn(root), lists = days.map((day) => ({ day, ideas: readList(root, day) }));
    let choice: unknown;
    if (existsSync(join(root, CHOICE))) {
      try {
        choice = JSON.parse(readFileSync(join(root, CHOICE), "utf8"));
      } catch {}
      if (!isChoice(choice)) throw new Error(`${CHOICE} is not a choice of countries: delete it, then choose again with npm run ideas -- for <countries>`);
    }
    const results = resultsIn(root, memory), wrong = results.flatMap((r) => {
      const why = r && typeof r === "object" ? wrongWith(r, dayOf(now)) : "not a result";
      return why ? [`  ${r?.post} on ${r?.where}: ${why}`] : [];
    });
    if (wrong.length) throw new Error(`${RESULTS} can't be read as it is:\n${wrong.join("\n")}`);

    for (const { day, ideas } of lists)
      for (const { decision, topic, ...idea } of ideas) {
        const [id] = memory.addIdeas([idea as Idea], { list: day, from: "list", state: stateOf({ decision, topic } as Idea) });
        if (!topic) continue;
        // Two ideas that name one post: the newer list has it, and the other keeps the name in its own words.
        const had = memory.idea(memory.post(topic)?.idea ?? -1);
        if (had) memory.changeIdea(had.id, { ...had.idea, topic }, had.list);
        cameFrom(memory, topic, id, day);
      }
    if (choice) memory.choose({ ideas: choice as Parameters<Memory["choose"]>[0]["ideas"] });
    results.forEach(memory.addResult);
    const files = [...days.map(listFile), CHOICE, RESULTS].filter((f) => existsSync(join(root, f)));
    for (const f of files) memory.markMoved(`${versionOf(readFileSync(join(root, f), "utf8"))} ${f}`, now);
    memory.markMoved(OLD_FILES, now);
    return { ideas: lists.reduce((n, l) => n + l.ideas.length, 0), results: results.length, choice: !!choice, files, left: listsIn(root).filter((d) => !days.includes(d)).map(listFile) };
  });
  putAway(memory, root);
  return got;
};
// Moves the files that were read in. If it is cut short, or a file can't be moved, the next opening goes on
// with it: nothing is read in twice, as it goes by what was marked, and a file changed since stays.
const putAway = (memory: Memory, root: string) => {
  const there = () => memory.moved().flatMap((m) => {
    const [, print, file] = /^([0-9a-f]{12}) (.+)$/.exec(m) ?? [];
    return file && existsSync(join(root, file)) && versionOf(readFileSync(join(root, file), "utf8")) === print ? [file] : [];
  });
  if (memory.db.isTransaction || !there().length) return;
  memory.together(() => {
    for (const file of there()) {
      const name = file.replace(/^ideas\//, ""), free = (n: number): string => {
        const to = join(root, BEFORE, n > 1 ? name.replace(/\.json$/, `-${n}.json`) : name);
        return existsSync(to) ? free(n + 1) : to;
      };
      try {
        const to = free(1);
        mkdirSync(dirname(to), { recursive: true });
        renameSync(join(root, file), to);
      } catch {} // what is in it is in the database, so it is in nobody's way
    }
  });
};
export const sayMoved = ({ ideas, results, choice, left }: MovedIn) =>
  [`Now kept in ${DB}: ${one(ideas, "idea")}, ${one(results, "result")}${choice ? " and what you chose to look for" : ""}. The files they were in are in ${BEFORE}/.`,
    ...left.map((f) => `Not read, because its folder is not named after a day: ${f}`)].join("\n");

// ---- opening it ----
const hasMemory = (root: string) => [DB, RESULTS, CHOICE].some((f) => existsSync(join(root, f))) || daysIn(root).length > 0;
export const openMemory = (root: string, now: Date, say?: (line: string) => void): Memory => {
  const memory = new Memory(root);
  try {
    const got = moveIn(memory, root, now);
    if (got && (got.files.length || got.left.length)) say?.(sayMoved(got));
    return memory;
  } catch (e) {
    memory.close();
    throw e;
  }
};
// For who asks one thing: with the one that is open already, or one opened for it. None, if nothing was ever kept.
export const withMemory = <T>(root: string, now: Date, given: Memory | undefined, what: (memory: Memory | undefined) => T): T => {
  if (given) {
    moveIn(given, root, now);
    return what(given);
  }
  if (!hasMemory(root)) return what(undefined);
  const memory = openMemory(root, now);
  try {
    return what(memory);
  } finally {
    memory.close();
  }
};
// Before a post's folder is moved: whether something is still being made for it.
export const refuseWhileBusy = (memory: Memory, post: string, now: Date) => {
  memory.closeLeft(now);
  const [job] = memory.jobs({ slug: post, states: ["waiting", "going"] });
  if (job) throw new Error(`${post} is being worked on: ${job.what}. Wait for it to end, or stop it first`);
  const used = memory.usedBy(post);
  if (used) throw new Error(`a connected app is working on ${post}: ${used.what}. Wait for it to end, or stop it there first`);
};
// The same for a recording started in a Terminal, which no list knows of: what it paid for would land in a folder
// of the old name.
export const refuseWhileRecording = (post: string) => {
  if (recordingNow(".", post)) throw new Error(`a recording of ${post} is still running. Wait for it to end: it is paid for`);
};
// What the pages keep of a post besides its files: the photo searches handed in with its words, and every
// design it had. Where it is, where it would be under the name `as`, and where it is filed.
export const keptFor = (slug: string, as = slug, root = ".") => ["wizard", "designs"].map((d) => ({ from: join(".cache", d, slug), to: join(".cache", d, as), filed: join("cache", d) })).filter((m) => isThere(join(root, m.from)));

// ---- any time ----
const sameTitle = (a: string, b: string) => a.normalize("NFC").trim().toLowerCase() === b.normalize("NFC").trim().toLowerCase();
export type Refused = { list: string; title: string; why: string }; // an idea of a file that is not taken in
// Takes in the lists written as files since. An idea that is there already is the same one, by its title, and
// keeps what was decided about it. Said each time, though the file was read before: what is refused.
export const takeIn = (memory: Memory, root: string): Refused[] => memory.together(() => daysIn(root).flatMap((day) => {
  const print = versionOf(readFileSync(join(root, listFile(day)), "utf8")), ideas = readList(root, day), had = memory.handed(day), isNew = had?.print !== print;
  const all = memory.ideas(), used: number[] = [], brought: number[] = [], refused: Refused[] = [];
  ideas.forEach((given, n) => {
    const { decision: _, topic, ...idea } = given, state = stateOf(given), refuse = (why: string) => void refused.push({ list: day, title: given.title, why });
    if (ideas.slice(0, n).some((i) => sameTitle(i.title, given.title))) return refuse("is in the list twice");
    const like = all.filter((k) => sameTitle(k.idea.title, given.title)), mine = like.find((k) => k.list === day && k.from === "list");
    const decided = like.find((k) => k.state === "no" || k.state === "made" || k.state === "archived");
    if (!mine && decided) return refuse(`already decided: ${asListed(decided).decision}`);
    const there = mine ?? like.sort((a, b) => b.list.localeCompare(a.list))[0];
    if (there) used.push(there.id);
    if (!isNew || (there?.from === "list" && there.list > day)) return;
    const id = there?.id ?? memory.addIdeas([idea as Idea], { list: day, from: "list", state })[0];
    if (there) memory.changeIdea(id, (there.idea.topic ? { ...idea, topic: there.idea.topic } : idea) as Idea, day);
    const undecided = !there || ["new", "suggested", "passed"].includes(there.state); // found by a search and not added, or not decided on: what the file says counts
    if (there && undecided) memory.setIdea(id, state);
    if (topic && undecided) cameFrom(memory, topic, id, day);
    if (!there || had?.ideas.includes(id)) brought.push(id);
  });
  if (!isNew) return refused;
  // One the file brought and no longer has was taken out or given another title. Once decided on, it stays.
  for (const id of had?.ideas ?? []) {
    const k = memory.idea(id);
    if (k && !used.includes(id) && k.state === "suggested" && !k.posts.length) memory.dropIdea(id);
  }
  memory.keepHanded(day, print, brought);
  return refused;
}));

// The lists that were found, newest first, and the ideas of one as lists have them. What was explored is in no
// list. One that came as a file is a list with nothing in it too: its check says what is missing.
const fileDays = (memory: Memory) => memory.moved().flatMap((m) => /^[0-9a-f]{12} ideas\/(\d{4}-\d\d-\d\d)\/shortlist\.json$/.exec(m)?.[1] ?? []);
export const listDays = (memory: Memory) => [...new Set([...memory.ideas().filter((k) => k.from === "list").map((k) => k.list), ...fileDays(memory), ...memory.handedLists()])].sort().reverse();
export const listOf = (memory: Memory, day: string) => memory.ideas().filter((k) => k.from === "list" && k.list === day);
