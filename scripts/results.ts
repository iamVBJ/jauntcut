// Notes how a post did, from the numbers the app shows you, and says what they teach. No account is
// connected: you type them. `npm run ideas -- check` ranks the next ideas with it.
//   npm run results <post> <where> views=12.4K [likes= comments= saves= shares=] [posted=2027-01-10]
//   npm run results                every post, and what was learned
// <where> is the account, by any name you keep to. Read the numbers 7 to 30 days after posting.
// Kept in jauntcut.db, private.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { KINDS } from "./idea-rules";
import { type Kind as Format, MAIN } from "./mcp-files";
import { type Memory, resultsIn } from "./memory";
import { openMemory } from "./move-in";
import { dayOf } from "./next-step";
import { count, COUNTS, learn, type Learned, postCount, type Reading, standings, wrongWith } from "./result-rules";

const USAGE = "usage: npm run results <post> <where> views=12.4K [likes= comments= saves= shares=] [posted=2027-01-10], or npm run results";
const GIVEN = [...COUNTS, "posted", "read", "kind", "format"];

// `now`: the screen can stay open for days, so today is worked out each time.
export const readResults = (root = ".", now = new Date(), memory?: Memory): Reading[] => {
  const all = resultsIn(root, memory);
  const wrong = all.flatMap((r) => {
    const why = wrongWith(r, dayOf(now));
    return why ? [`  ${r.post} on ${r.where}: ${why}`] : [];
  });
  if (wrong.length) throw new Error(`the results can't be used as they are:\n${wrong.join("\n")}`);
  return all;
};

// The one thing it can be, or a line on how to say which.
const only = <T extends string>(found: T[], given: T | undefined, whose: string, how: string): T => {
  const all = [...new Set(found)];
  if (given && all.length === 1 && all[0] !== given && whose) throw new Error(`${given} was given, but ${whose} says ${all[0]}`);
  if (given) return given;
  if (all.length !== 1) throw new Error(how);
  return all[0];
};

// Which kinds of idea a post can be of: that of its idea, or else what its results said before. None or several: it has to be asked.
const ideasOf = (memory: Memory, post: string) => memory.ideas().filter((i) => i.posts.includes(post) || i.idea.topic === post).map((i) => i.idea.kind ?? "story");
export const kindsOf = (memory: Memory, post: string): Reading["kind"][] => {
  const ideas = ideasOf(memory, post);
  return [...new Set(ideas.length ? ideas : memory.results().filter((r) => r.post === post).map((r) => r.kind))];
};
// An account goes by the name it had with the first result on it, or its posts would be counted as of two.
export const nameOf = (all: Reading[], where: string) => all.some((r) => r.where === where) ? where : (all.find((r) => r.where.toLowerCase() === where.toLowerCase())?.where ?? where);

// Holds the numbers of a post against all that is known of it, and keeps them. For the command and for the page.
// `given`: as typed, by the names in GIVEN.
export const noteResult = (memory: Memory, root: string, now: Date, post: string, place: string, given: Record<string, string>): { made: Reading; old?: Reading } => {
  const today = dayOf(now);
  if (given.views === undefined) throw new Error("say how many views it had: views=12.4K");
  if (given.kind !== undefined && !KINDS.includes(given.kind as Reading["kind"])) throw new Error(`"${given.kind}" is not a kind of idea: ${KINDS.join(", ")}`);
  if (given.format !== undefined && !Object.hasOwn(MAIN, given.format)) throw new Error(`"${given.format}" is not a format: ${Object.keys(MAIN).join(", ")}`);
  const all = readResults(root, now, memory), where = nameOf(all, place), earlier = all.filter((r) => r.post === post);

  const dir = [join("topics", post), join("posted", post, "topic")].find((d) => existsSync(join(root, d)));
  if (!dir && !earlier.length) throw new Error(`no post called ${post} in topics/ or posted/`);
  const formats = dir ? (Object.keys(MAIN) as Format[]).filter((k) => existsSync(join(root, dir, MAIN[k]))) : [];
  const ideas = ideasOf(memory, post);
  const posted = given.posted ?? earlier.find((r) => r.where === where)?.posted ?? memory.posted().find((p) => p.post === post && p.where === place)?.day;
  if (!posted) throw new Error(`say when it went out on ${where}: posted=2027-01-10`);

  const made: Reading = {
    post, where,
    kind: only(kindsOf(memory, post), given.kind as Reading["kind"], ideas.length ? "its idea" : "", `say what kind of idea it was: kind=${KINDS.slice(0, -1).join(", ")} or ${KINDS.at(-1)}. Or say which idea it was made from: npm run ideas -- made <number> ${post}`),
    format: only(formats.length ? formats : earlier.map((r) => r.format), given.format as Format, formats.length ? dir! : "", `say which it was: format=${formats.join(" or format=") || "reel, story or carousel"}`),
    posted, read: given.read ?? today,
    views: count(given.views),
    ...Object.fromEntries(COUNTS.filter((c) => c !== "views" && given[c] !== undefined).map((c) => [c, count(given[c])])),
  };
  const wrong = wrongWith(made, today);
  if (wrong) throw new Error(wrong);
  return { made, old: memory.noteResult(made) };
};
const note = (memory: Memory, post: string, where: string, rest: string[]) => {
  const given: Record<string, string> = {};
  for (const r of rest) {
    const [, name, value] = /^([a-z]+)=(.*)$/.exec(r) ?? [];
    if (!name || !GIVEN.includes(name)) throw new Error(`"${name ?? r}" is not one of ${GIVEN.map((g) => `${g}=`).join(" ")}`);
    given[name] = value;
  }
  const { made, old } = noteResult(memory, ".", new Date(), post, where, given);
  console.log(`${post} on ${made.where}: ${made.views} views on ${made.read}${old ? `, instead of ${old.views} views` : ""}. A ${made.kind} idea, as a ${made.format}\nWhat your posts teach so far: npm run results`);
};

export const tell = (all: Learned[], points = true) => all.map((l) => `  ${l.name}: ${postCount(l.posts)}, ${l.why}${points && l.points ? `. Ideas like it get ${l.points > 0 ? "+1" : "-1"}` : ""}`);
const each = (n: number, r: Reading[]) => {
  const views = r.reduce((sum, x) => sum + x.views, 0);
  return views ? ((n / views) * 1000).toFixed(1) : "0.0";
};

const show = (memory: Memory) => {
  const all = readResults(".", new Date(), memory);
  if (!all.length) return console.log(`no results noted yet\n${USAGE}`);
  const { posts, left } = standings(all);
  console.log(`POSTS, against the usual views on the same account: ${posts.length}`);
  for (const p of posts) {
    const kept = p.readings.filter((r) => r.saves !== undefined || r.shares !== undefined);
    console.log(`  ${`${p.times.toFixed(1)}x`.padStart(6)}  ${p.post} (${p.kind}, ${p.format}): ${p.readings.map((r) => `${r.views.toLocaleString("en-US")} on ${r.where}`).join(", ")}${kept.length ? `; ${each(kept.reduce((sum, r) => sum + (r.saves ?? 0) + (r.shares ?? 0), 0), kept)} saves and shares per 1,000 views` : ""}`);
  }
  if (posts.length) console.log(`\nKINDS OF IDEA, used to rank the next ones\n${tell(learn(posts, "kind")).join("\n")}\n\nFORMATS, for you to weigh; not used\n${tell(learn(posts, "format"), false).join("\n")}`);
  if (left.length) console.log(`\nNot counted: ${left.length}\n${left.map((l) => `  ${l}`).join("\n")}`);
};

if (/results\.ts$/.test(process.argv[1] ?? ""))
  try {
    const [post, where, ...rest] = process.argv.slice(2);
    if (post !== undefined && (!where || where.includes("=") || post.includes("="))) throw new Error(USAGE);
    const memory = openMemory(".", new Date(), console.log);
    try {
      if (post === undefined) show(memory);
      else note(memory, post, where, rest);
    } finally {
      memory.close();
    }
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
