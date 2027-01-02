// Archiving a post and bringing it back, and deleting one: its folder, and everything made from it. For `npm run post-topic` and for the
// pages. What is remembered of it is the business of whoever asks. `root`: the folder of the project. All paths are seen from there.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { MAIN, SLUG } from "./mcp-files";
import { keptFor } from "./move-in";
import { BASELINE, type Frames, isThere, madeFor, moveAll, readJson, usedBy, usedByFiled, writeJson } from "./topic-files";
import { LISTS, writeLists } from "./topic-list";

type Move = { from: string; to: string }; // `to` is inside posted/<name>/
const RECORD = "filed.json", FRAMES = "qa/regress-baseline.json", ASIDE = ".cache/deleted";
const movesOf = (root: string, slug: string): Move[] => [...madeFor(slug, slug, root), ...keptFor(slug, slug, root)].map(({ from, filed }) => ({ from, to: filed }));
const framesOf = (root: string, slug: string) => {
  const file = join(root, BASELINE), frames = Object.entries(existsSync(file) ? readJson<Frames>(file) : {}), is = ([k]: [string, string]) => k.split("@")[0] === slug;
  return { mine: frames.filter(is), others: frames.filter((f) => !is(f)) };
};
const notUsed = (root: string, slug: string) => {
  const users = usedBy(slug, root);
  if (users.length) throw new Error(`other topics use files of ${slug}, and would break:\n${users.map((u) => `  ${u}`).join("\n")}`);
};
// Every file is in its place, and something that comes after that went wrong.
export class Afterwards extends Error {}
const afterwards = (e: unknown) => new Afterwards(`every file was moved, but the pictures to compare with were not noted: ${(e as Error).message}`);
// What comes after the files are in their place: that it fails undoes nothing, and is said in the Terminal.
const lightly = (what: string, does: () => void) => { try { does(); } catch (e) { console.error(`${what}: ${(e as Error).message}`); } };
const filesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()) : []);
// The lists that code is made from name every post, so they follow. They are those of the project this runs in. What was done stays done
// when they can't be written: then there are none, and the next command makes them.
export const listAnew = (root: string) => {
  if (resolve(root) !== resolve(".") || !Object.values(LISTS).some((f) => existsSync(f))) return;
  try { writeLists(); } catch (e) { console.error(`The lists of posts could not be written: ${(e as Error).message}`); }
};

export const fileAway = (root: string, slug: string): Move[] => {
  const dir = join("posted", slug), at = (...f: string[]) => join(root, ...f);
  if (!existsSync(at("topics", slug))) throw new Error(`no topics/${slug}`);
  if (!Object.values(MAIN).some((f) => existsSync(at("topics", slug, f)))) throw new Error(`topics/${slug} has no reel.ts, story.ts or carousel.ts`);
  if (existsSync(at(dir))) throw new Error(`${dir} is already there`);
  notUsed(root, slug);
  const { mine, others } = framesOf(root, slug), moves = movesOf(root, slug);
  mkdirSync(at(dir), { recursive: true });
  try {
    writeJson(at(dir, RECORD), { filed: new Date().toISOString(), moves });
    moveAll(moves.map((m) => [at(m.from), at(dir, m.to)]));
  } catch (e) {
    // Only what this run made: if something could not be put back, it stays here with its record.
    if (!moves.some((m) => isThere(at(dir, m.to)))) rmSync(at(dir), { recursive: true });
    throw e;
  }
  if (mine.length) try {
    mkdirSync(at(dir, "qa"), { recursive: true });
    writeJson(at(dir, FRAMES), Object.fromEntries(mine));
    writeJson(at(BASELINE), Object.fromEntries(others));
  } catch (e) { throw afterwards(e); }
  return moves;
};

export const bringBack = (root: string, slug: string): { there: Move[]; gone: Move[] } => {
  const dir = join("posted", slug), at = (...f: string[]) => join(root, ...f), record = at(dir, RECORD);
  if (!existsSync(at(dir))) throw new Error(`no ${dir}`);
  if (!existsSync(record)) throw new Error(`${dir} has no record of where its files were (${RECORD}), so move them back by hand`);
  const { moves } = readJson<{ moves: Move[] }>(record);
  const there = moves.filter((m) => isThere(at(dir, m.to))), gone = moves.filter((m) => !there.includes(m));
  const taken = there.filter((m) => isThere(at(m.from)));
  if (taken.length) throw new Error(taken.map((m) => `${m.from} is already there`).join("\n"));
  // The folder goes at the end, so it may hold nothing that has no place to go back to.
  const known = (f: string) => [RECORD, FRAMES].includes(f) || f.split("/").at(-1) === ".DS_Store" || moves.some((m) => f === m.to || f.startsWith(`${m.to}/`));
  const added = readdirSync(at(dir), { recursive: true, withFileTypes: true }).filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(at(dir).length + 1)).filter((f) => !known(f));
  if (added.length) throw new Error(`these were added since, and have no place to go back to. Move them first:\n${added.map((f) => `  ${join(dir, f)}`).join("\n")}`);

  moveAll(there.map((m) => [at(dir, m.to), at(m.from)]));
  let wrong: unknown;
  if (existsSync(at(dir, FRAMES))) try {
    const frames = readJson<Frames>(at(dir, FRAMES)), others = existsSync(at(BASELINE)) ? readJson<Frames>(at(BASELINE)) : {};
    mkdirSync(dirname(at(BASELINE)), { recursive: true });
    writeJson(at(BASELINE), { ...others, ...frames });
  } catch (e) { wrong = e; } // they can be made again, so they keep no post in the archive
  rmSync(at(dir), { recursive: true });
  if (wrong) throw afterwards(wrong);
  return { there, gone };
};

// For good. All of it is put aside first, and deleted only when everything else has gone well: if anything fails before that, every file is
// back where it was. One that is cut off in between leaves them in .cache/deleted/, where nothing touches them.
// `filed`: it is an archived one, which is its one folder in posted/. `with_`: does what it is given together with forgetting the post, so
// that both are done or neither (Memory.together). The answer: where files are that could not be deleted, such as locked ones.
export const deletePost = (root: string, slug: string, filed: boolean, with_: (move: () => void) => void): string | undefined => {
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name`);
  const at = (...f: string[]) => join(root, ...f), homes = [join("topics", slug), join("posted", slug)], home = homes[Number(filed)];
  if (!existsSync(at(home))) throw new Error(`no ${home}`);
  // What is remembered goes by the name alone, and would be lost to the other one.
  if (homes.every((h) => existsSync(at(h)))) throw new Error(`there are two posts with the folder name ${slug}, in topics/ and in posted/. Rename one of them first: npm run rename-topic ${slug} <new name>`);
  const users = [...usedBy(slug, root), ...usedByFiled(slug, root)];
  if (users.length) throw new Error(`other posts use files of ${slug}, and would break:\n${users.map((u) => `  ${u}`).join("\n")}`);
  // Its searches for photos, your own photo, and copies that were kept of it are of no use to another post.
  const more = [join(".cache", "photos", `${slug}.json`), ...["photos", "own", "peek", "qa", "mcp"].map((d) => join(".cache", d, slug))].filter((f) => isThere(at(f)));
  const all = [...(filed ? [home] : movesOf(root, slug).map((m) => m.from)), ...more], put = join(ASIDE, `${slug}-${randomBytes(4).toString("hex")}`), aside = at(put);
  const { mine, others } = framesOf(root, slug), before = !filed && mine.length ? readFileSync(at(BASELINE), "utf8") : undefined;
  const pairs = all.map((f): [string, string] => [at(f), join(aside, f)]);
  let moved = false;
  try {
    with_(() => {
      moveAll(pairs);
      moved = true;
      if (before !== undefined) writeJson(at(BASELINE), Object.fromEntries(others));
    });
  } catch (e) {
    if (moved) {
      if (before !== undefined) lightly("The pictures to compare with", () => writeFileSync(at(BASELINE), before));
      try { moveAll(pairs.map(([from, to]) => [to, from])); } catch (why) { throw new Error(`${(e as Error).message}. Its files are safe in ${put}/, but could not be put back: ${(why as Error).message}`); }
    }
    if (!filesIn(aside).length) rmSync(aside, { recursive: true, force: true }); // only its empty folders
    throw e;
  }
  lightly("What was deleted", () => rmSync(aside, { recursive: true, force: true }));
  return isThere(aside) ? put : undefined;
};

// The title of a post in this folder, read and not run.
export const titleIn = (dir: string): string | undefined => {
  for (const f of Object.values(MAIN)) {
    const file = join(dir, f), said = existsSync(file) ? /^[\s{]*"?title"?:\s*("(?:[^"\\\n]|\\.)*")/m.exec(readFileSync(file, "utf8"))?.[1] : undefined;
    try {
      const title = said && (JSON.parse(said) as string).trim();
      if (title) return title;
    } catch { /* written in another way: its name has to do */ }
  }
};
export const titleOfFiled = (root: string, slug: string) => titleIn(join(root, "posted", slug, "topic"));
