// Where every post stands and what to do next. Makes and sends nothing.
//   npm run status           every post in topics/, ideas picked and not started, and what is filed away
//   npm run status <name>    only that one
// It is worked out from the files each time, so it can't fall behind. Exits 1 if a post can't be read.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Idea } from "./idea-rules";
import { SLUG } from "./mcp-files";
import { kindIn, stepOf } from "./next-step";
import { list, readJson } from "./topic-files";

const show = (slug: string, kind: string | undefined, stage: string, next?: string, notes: string[] = []) =>
  console.log([`${slug}${kind ? ` (${kind})` : ""}: ${stage}`, ...(next ? [`   next  ${next}`] : []), ...notes.map((n) => `   note  ${n}`)].join("\n"));

const everything = async () => {
  const slugs = existsSync("topics") ? readdirSync("topics", { withFileTypes: true }).filter((d) => d.isDirectory() && SLUG.test(d.name)).map((d) => d.name).sort() : [];
  let unread = 0;
  for (const slug of slugs)
    try {
      const { kind, stage, next, notes } = await stepOf(slug, ".", new Date());
      show(slug, kind, stage, next, notes);
    } catch (e) {
      unread++;
      show(slug, kindIn(join("topics", slug)), `can't be read: ${(e as Error).message.split("\n").find((l) => l.trim())}`);
    }
  if (!slugs.length) console.log("nothing in topics/ yet: npm run new <name> [reel|story|carousel], or npm run ideas for something to make");

  const lists = list("ideas").sort().map((d) => join("ideas", d, "shortlist.json")).filter((f) => existsSync(f));
  const picked = lists.flatMap((f) => readJson<Idea[]>(f)).filter((i) => i.decision === "picked" && !i.topic);
  if (picked.length) console.log(`\nIdeas picked, with no post named for them: ${picked.length}\n${picked.map((i) => `  ${i.title}`).join("\n")}\n   next  npm run ideas -- check, for its number. Then: npm run ideas -- start <number> <name>\n         If its post is there already, put "topic": "<name>" on the idea in ideas/<date>/shortlist.json`);
  const filed = list("posted").filter((s) => SLUG.test(s)).sort();
  const noted = new Set((existsSync("results.json") ? readJson<{ post: string }[]>("results.json") : []).map((r) => r.post));
  const without = filed.filter((s) => !noted.has(s));
  if (filed.length) console.log(`\nFiled away: ${filed.length}${without.length ? `, no results noted: ${without.join(", ")}` : ""}`);
  console.log(`\nstatus: ${slugs.length} post${slugs.length === 1 ? "" : "s"}${unread ? `, ${unread} can't be read` : ""}`);
  if (unread) process.exitCode = 1;
};

(async () => {
  const [slug, ...more] = process.argv.slice(2);
  if (more.length) throw new Error("usage: npm run status [name]");
  if (!slug) return everything();
  const { kind, stage, next, notes } = await stepOf(slug, ".", new Date());
  show(slug, kind, stage, next, notes);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
