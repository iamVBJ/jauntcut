// What belongs to a topic besides its own folder, for the commands that move all of it.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export type Frames = Record<string, string>; // of the regression baseline, by "<name>@<second>"
export const BASELINE = ".cache/regress/baseline.json";
// Also true of a link to what can't be reached now, such as footage on a disk that is not connected.
export const isThere = (file: string) => lstatSync(file, { throwIfNoEntry: false }) !== undefined;
export const list = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);
export const readJson = <T>(file: string) => {
  const text = readFileSync(file, "utf8");
  try {
    return JSON.parse(text) as T;
  } catch (e) {
    throw new Error(`${file} can't be read as it is: ${(e as Error).message}`); // or nobody knows which file
  }
};
export const writeJson = (file: string, what: unknown) => writeFileSync(file, `${JSON.stringify(what, null, 1)}\n`);
// Writes a file made by a command, unless it would be the same: a finished post that is older than the
// files it was made from counts as out of date.
export const writeChanged = (file: string, text: string) => {
  if (!existsSync(file) || readFileSync(file, "utf8") !== text) writeFileSync(file, text);
};

// Folders that hold the files of every topic, by name, and where those go inside posted/<name>/.
export const SHARED = { "out/instagram": "out/instagram", "out/archive": "archive", "out/qa": "qa" };
export const allTopics = (root = ".") => [...list(join(root, "topics")), ...list(join(root, "posted"))];
// tide-audio.txt is tide's, but tide-pools.mp4 belongs to tide-pools: the longest name wins.
export const ownerOf = (file: string, topics: string[]) => topics.filter((t) => file.startsWith(`${t}.`) || file.startsWith(`${t}-`)).sort((a, b) => b.length - a.length)[0];

// Everything made for a topic: where it is, where it would be under the name `as`, and where it is filed. Seen from `root`, the folder of the project.
export const madeFor = (slug: string, as = slug, root = ".") => {
  const topics = allTopics(root);
  const at = (path: (s: string) => string, filed: string) => ({ from: path(slug), to: path(as), filed });
  return [
    at((s) => `topics/${s}`, "topic"), at((s) => `public/${s}`, "public"), at((s) => `review/${s}`, "review"), at((s) => `out/${s}.mp4`, `out/${slug}.mp4`),
    at((s) => `out/stories/${s}`, "out/story"), at((s) => `out/carousels/${s}`, "out/carousel"), at((s) => `out/posts/${s}`, "out/post"), at((s) => `out/packs/${s}`, "out/pack"),
    ...Object.entries(SHARED).flatMap(([dir, filed]) => list(join(root, dir)).filter((f) => ownerOf(f, topics) === slug).map((f) => at((s) => join(dir, s + f.slice(slug.length)), join(filed, f)))),
    at((s) => `.cache/qa-${s}.json`, `qa/qa-${slug}.json`),
  ].filter((m) => isThere(join(root, m.from)));
};

// All of them, or none: one that fails puts back those before it.
export const moveAll = (pairs: [from: string, to: string][]) => {
  const done: typeof pairs = [];
  try {
    for (const [from, to] of pairs) {
      mkdirSync(dirname(to), { recursive: true });
      renameSync(from, to);
      done.push([from, to]);
    }
  } catch (e) {
    const lost = done.reverse().filter(([from, to]) => { try { renameSync(to, from); } catch { return true; } });
    throw new Error(lost.length ? `${(e as Error).message}\nand these could not be put back:\n${lost.map(([from, to]) => `  ${from} is now ${to}`).join("\n")}` : `nothing was moved: ${(e as Error).message}`);
  }
};

// The code of a topic, and where in it a text starts with the name of a topic's folder.
const codeIn = (root: string, dir: string) => (existsSync(join(root, dir)) ? readdirSync(join(root, dir), { recursive: true, encoding: "utf8" }) : []).filter((f) => /\.tsx?$/.test(f)).map((f) => join(dir, f));
export const codeOf = (slug: string, root = ".") => codeIn(root, join("topics", slug));
export const folderIn = (slug: string) => new RegExp(`(["'\`](?:(?:\\.\\.?|topics|public)/)*)${slug}/`, "g");
const naming = (slug: string, root: string, files: string[]) => files.filter((f) => folderIn(slug).test(readFileSync(join(root, f), "utf8")));
// The same in those that are archived: one that is brought back needs them again.
export const usedByFiled = (slug: string, root = ".") => naming(slug, root, list(join(root, "posted")).filter((d) => d !== slug).flatMap((d) => codeIn(root, join("posted", d, "topic"))));
// Files of other topics that name this one's folder.
export const usedBy = (slug: string, root = ".") => naming(slug, root, readdirSync(join(root, "topics"), { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== slug).flatMap((d) => codeOf(d.name, root)));

// The one thing a story or carousel still needs before it can be drawn, and what to run for it.
export const missingToDraw = (slug: string, kind: "story" | "carousel"): string | undefined => {
  const dir = join("topics", slug), has = (f: string) => existsSync(join(dir, f)), look = kind === "story" ? "scenes.tsx" : "slides.tsx";
  if (!has("")) return `there is no topics/${slug}`;
  if (!has(`${kind}.ts`)) {
    const other = kind === "story" && has("carousel.ts") ? `${slug} is a carousel: npm run carousel ${slug}` : has("reel.ts") ? `${slug} is a reel, from footage: npm run peek ${slug}` : undefined;
    return other ?? `topics/${slug} has no ${kind}.ts yet: npm run new ${slug} ${kind}`;
  }
  if (!has(look)) return `${dir}/${look} is not there: it is where the ${kind === "story" ? "scenes" : "slides"} are designed`;
  if (["map.json", "borders.json"].some((f) => !has(f) && readFileSync(join(dir, look), "utf8").includes(`./${f}`))) return `its ${look.replace(".tsx", "")} need a map: npm run map ${slug}`;
};
