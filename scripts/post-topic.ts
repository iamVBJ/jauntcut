// Files away a reel, story or carousel you have finished with, and everything made from it.
//   npm run post-topic <name>         moves it all to posted/<name>/
//   npm run post-topic <name> back    puts every file back where it was
// It then no longer shows in the studio or renders. Nothing is deleted, and what is remembered of it, such
// as its idea and its results, stays under its name.
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { MAIN, SLUG } from "./mcp-files";
import { DB, Memory } from "./memory";
import { keptFor, refuseWhileBusy, refuseWhileRecording } from "./move-in";
import { listedAfter } from "./topic-list";
import { BASELINE, type Frames, madeFor, moveAll, readJson, usedBy, writeJson } from "./topic-files";

type Move = { from: string; to: string }; // `to` is inside posted/<name>/
const RECORD = "filed.json", FRAMES = "qa/regress-baseline.json";
const movesOf = (slug: string): Move[] => [...madeFor(slug), ...keptFor(slug)].map(({ from, filed }) => ({ from, to: filed }));

const away = (slug: string) => {
  const dir = join("posted", slug);
  if (!existsSync(join("topics", slug))) throw new Error(`no topics/${slug}`);
  if (!Object.values(MAIN).some((f) => existsSync(join("topics", slug, f)))) throw new Error(`topics/${slug} has no reel.ts, story.ts or carousel.ts`);
  if (existsSync(dir)) throw new Error(`${dir} is already there`);
  const users = usedBy(slug);
  if (users.length) throw new Error(`other topics use files of ${slug}, and would break:\n${users.map((u) => `  ${u}`).join("\n")}`);

  const frames = Object.entries(existsSync(BASELINE) ? readJson<Frames>(BASELINE) : {}), mine = frames.filter(([k]) => k.split("@")[0] === slug);
  const moves = movesOf(slug);
  mkdirSync(dir, { recursive: true });
  try {
    writeJson(join(dir, RECORD), { filed: new Date().toISOString(), moves });
    moveAll(moves.map((m) => [m.from, join(dir, m.to)]));
  } catch (e) {
    // Only what this run made: if something could not be put back, it stays here with its record.
    if (!moves.some((m) => existsSync(join(dir, m.to)))) rmSync(dir, { recursive: true });
    throw e;
  }
  if (mine.length) {
    mkdirSync(join(dir, "qa"), { recursive: true });
    writeJson(join(dir, FRAMES), Object.fromEntries(mine));
    writeJson(BASELINE, Object.fromEntries(frames.filter((f) => !mine.includes(f))));
  }
  return [...moves.map((m) => `  ${m.from}`), `Filed away in ${dir}/. To bring it back: npm run post-topic ${slug} back`];
};

const back = (slug: string) => {
  const dir = join("posted", slug), record = join(dir, RECORD);
  if (!existsSync(dir)) throw new Error(`no ${dir}`);
  if (!existsSync(record)) throw new Error(`${dir} has no record of where its files were (${RECORD}), so move them back by hand`);
  const { moves } = readJson<{ moves: Move[] }>(record);
  const there = moves.filter((m) => existsSync(join(dir, m.to))), gone = moves.filter((m) => !there.includes(m));
  const taken = there.filter((m) => existsSync(m.from));
  if (taken.length) throw new Error(taken.map((m) => `${m.from} is already there`).join("\n"));
  // The folder goes at the end, so it may hold nothing that has no place to go back to.
  const known = (f: string) => [RECORD, FRAMES].includes(f) || f.split("/").at(-1) === ".DS_Store" || moves.some((m) => f === m.to || f.startsWith(`${m.to}/`));
  const added = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(dir.length + 1)).filter((f) => !known(f));
  if (added.length) throw new Error(`these were added since, and have no place to go back to. Move them first:\n${added.map((f) => `  ${join(dir, f)}`).join("\n")}`);

  const frames = existsSync(join(dir, FRAMES)) ? readJson<Frames>(join(dir, FRAMES)) : undefined, others = existsSync(BASELINE) ? readJson<Frames>(BASELINE) : {};
  moveAll(there.map((m) => [join(dir, m.to), m.from]));
  if (frames) {
    mkdirSync(dirname(BASELINE), { recursive: true });
    writeJson(BASELINE, { ...others, ...frames });
  }
  rmSync(dir, { recursive: true });
  return [...there.map((m) => `  ${m.from}`), ...gone.map((m) => `not in ${dir} any more: ${m.to}`), `${slug} is back in topics/`];
};

(async () => {
  const [slug, what, ...more] = process.argv.slice(2);
  if (!slug || more.length || (what !== undefined && what !== "back")) throw new Error("usage: npm run post-topic <name> [back]");
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name: small letters, numbers and dashes`);
  if (!what) refuseWhileRecording(slug);
  if (!what && existsSync(DB)) {
    const memory = new Memory(".");
    try {
      refuseWhileBusy(memory, slug, new Date());
    } finally {
      memory.close();
    }
  }
  const said = listedAfter(() => (what ? back(slug) : away(slug)));
  await import("./topics");
  console.log(`\n${said.join("\n")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
