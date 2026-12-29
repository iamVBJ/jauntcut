// Notes how a post did, from the numbers the app shows you, and says what they teach. No account is
// connected: you type them. `npm run ideas -- check` ranks the next ideas with it.
//   npm run results <post> <where> views=12.4K [likes= comments= saves= shares=] [posted=2027-01-10]
//   npm run results                every post, and what was learned
// <where> is the account, by any name you keep to. Read the numbers 7 to 30 days after posting.
// Kept in results.json, private.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Idea, KINDS } from "./idea-rules";
import { type Kind as Format, MAIN } from "./mcp-files";
import { dayOf } from "./next-step";
import { count, COUNTS, learn, type Learned, postCount, type Reading, standings, wrongWith } from "./result-rules";
import { readJson } from "./topic-files";

const FILE = "results.json";
const USAGE = "usage: npm run results <post> <where> views=12.4K [likes= comments= saves= shares=] [posted=2027-01-10], or npm run results";
const GIVEN = [...COUNTS, "posted", "read", "kind", "format"];

// `now`: the screen can stay open for days, so today is worked out each time.
export const readResults = (root = ".", now = new Date()): Reading[] => {
  if (!existsSync(join(root, FILE))) return [];
  const all = readJson<Reading[]>(join(root, FILE));
  if (!Array.isArray(all)) throw new Error(`${FILE} is not a list`);
  const wrong = all.flatMap((r) => {
    const why = wrongWith(r, dayOf(now));
    return why ? [`  ${r.post} on ${r.where}: ${why}`] : [];
  });
  if (wrong.length) throw new Error(`${FILE} can't be read as it is:\n${wrong.join("\n")}`);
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

const note = (post: string, where: string, rest: string[]) => {
  const today = dayOf(new Date());
  const given: Record<string, string> = {};
  for (const r of rest) {
    const [, name, value] = /^([a-z]+)=(.*)$/.exec(r) ?? [];
    if (!name || !GIVEN.includes(name)) throw new Error(`"${name ?? r}" is not one of ${GIVEN.map((g) => `${g}=`).join(" ")}`);
    given[name] = value;
  }
  if (given.views === undefined) throw new Error("say how many views it had: views=12.4K");
  if (given.kind !== undefined && !KINDS.includes(given.kind as Reading["kind"])) throw new Error(`"${given.kind}" is not a kind of idea: ${KINDS.join(", ")}`);
  if (given.format !== undefined && !Object.hasOwn(MAIN, given.format)) throw new Error(`"${given.format}" is not a format: ${Object.keys(MAIN).join(", ")}`);
  const before = readResults(), earlier = before.filter((r) => r.post === post);

  const dir = [join("topics", post), join("posted", post, "topic")].find((d) => existsSync(d));
  if (!dir && !earlier.length) throw new Error(`no post called ${post} in topics/ or posted/`);
  const formats = dir ? (Object.keys(MAIN) as Format[]).filter((k) => existsSync(join(dir, MAIN[k]))) : [];
  const ideas = (existsSync("ideas") ? readdirSync("ideas") : []).map((d) => join("ideas", d, "shortlist.json")).filter((f) => existsSync(f)).flatMap((f) => readJson<Idea[]>(f)).filter((i) => i.topic === post);
  const sent = existsSync(`posts/${post}.json`) ? readJson<Record<string, { at: string; done: boolean; cancelled?: true }>>(`posts/${post}.json`)[where] : undefined;
  const posted = given.posted ?? earlier.find((r) => r.where === where)?.posted ?? (sent?.done && !sent.cancelled ? sent.at.slice(0, 10) : undefined);
  if (!posted) throw new Error(`say when it went out on ${where}: posted=2027-01-10`);

  const made: Reading = {
    post, where,
    kind: only([...ideas.map((i) => i.kind ?? "story"), ...(ideas.length ? [] : earlier.map((r) => r.kind))], given.kind as Reading["kind"], ideas.length ? "its idea" : "", `say what kind of idea it was: kind=${KINDS.slice(0, -1).join(", ")} or ${KINDS.at(-1)}. Or put "topic": "${post}" on its idea in ideas/<date>/shortlist.json`),
    format: only(formats.length ? formats : earlier.map((r) => r.format), given.format as Format, formats.length ? dir! : "", `say which it was: format=${formats.join(" or format=") || "reel, story or carousel"}`),
    posted, read: given.read ?? today,
    views: count(given.views),
    ...Object.fromEntries(COUNTS.filter((c) => c !== "views" && given[c] !== undefined).map((c) => [c, count(given[c])])),
  };
  const wrong = wrongWith(made, today);
  if (wrong) throw new Error(wrong);
  const old = before.find((r) => r.post === post && r.where === where && r.read === made.read);
  writeFileSync(FILE, `${JSON.stringify([...before.filter((r) => r !== old), made], null, 1)}\n`);
  console.log(`${post} on ${where}: ${made.views} views on ${made.read}${old ? `, instead of ${old.views} views` : ""}. A ${made.kind} idea, as a ${made.format}\nWhat your posts teach so far: npm run results`);
};

export const tell = (all: Learned[], points = true) => all.map((l) => `  ${l.name}: ${postCount(l.posts)}, ${l.why}${points && l.points ? `. Ideas like it get ${l.points > 0 ? "+1" : "-1"}` : ""}`);
const each = (n: number, r: Reading[]) => {
  const views = r.reduce((sum, x) => sum + x.views, 0);
  return views ? ((n / views) * 1000).toFixed(1) : "0.0";
};

const show = () => {
  const all = readResults();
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
    if (post === undefined) show();
    else if (!where || where.includes("=") || post.includes("=")) throw new Error(USAGE);
    else note(post, where, rest);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
