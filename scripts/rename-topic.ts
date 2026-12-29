// Gives a reel, story or carousel another name, with everything made for it.
//   npm run rename-topic <old> <new>
// Changes the name where it is the post's name, and leaves it where it is a word. All of it, or nothing.
import { existsSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { SLUG } from "./mcp-files";
import { allTopics, BASELINE, codeOf, folderIn, type Frames, list, madeFor, moveAll, ownerOf, readJson, SHARED, usedBy, waiting } from "./topic-files";

const PLACES = "places.json";

const rename = (old: string, name: string) => {
  for (const s of [old, name]) if (existsSync(join("posted", s))) throw new Error(`${s} was filed away${s === old ? `. Bring it back first: npm run post-topic ${s} back` : ", so its name is taken"}`);
  if (!existsSync(join("topics", old))) throw new Error(`no topics/${old}`);
  waiting(old);
  const made = madeFor(old, name), record = { from: `posts/${old}.json`, to: `posts/${name}.json` }; // what was sent where goes along, so it is not posted twice
  const moves = existsSync(record.from) ? [...made, record] : made;

  // Nothing is written over, and no file is left that would pass for another topic's.
  const topics = [...allTopics().filter((t) => t !== old), name], shared = Object.keys(SHARED);
  const taken = [...new Set([...["topics", "public", "review", "out/stories", "out/carousels", "out/posts", "out/packs"].map((d) => join(d, name)), `out/${name}.mp4`, `.cache/qa-${name}.json`, record.to, ...moves.map((m) => m.to)])].filter((f) => existsSync(f));
  const confused = shared.flatMap((d) => list(d).map((f) => join(d, f))).filter((f) => !taken.includes(f) && !moves.some((m) => m.from === f) && ownerOf(basename(f), topics) === name);
  const lost = moves.filter((m) => shared.some((d) => m.to.startsWith(`${d}/`)) && ownerOf(basename(m.to), topics) !== name);
  const noted = existsSync("results.json") && readJson<{ post: string }[]>("results.json").some((r) => r.post === name); // two posts under one name could not be told apart again
  const wrong = [...(noted ? [`results.json already has results of a post called ${name}`] : []), ...taken.map((f) => `${f} is already there`), ...confused.map((f) => `${f} would pass for a file of ${name}`), ...lost.map((m) => `${m.to} would pass for a file of ${ownerOf(basename(m.to), topics)}`)];
  if (wrong.length) throw new Error(wrong.join("\n"));

  // Every file whose text changes, where it is now. Each keeps its date: only a name changes in it, and a
  // finished post that is older than its own files counts as out of date.
  const put = (file: string, text: string) => {
    const { atime, mtime } = statSync(file);
    writeFileSync(file, text);
    utimesSync(file, atime, mtime);
  };
  const edits = new Map<string, [before: string, after: string]>();
  const edit = (file: string, change: (text: string) => string) => {
    const before = readFileSync(file, "utf8"), after = change(before);
    if (after !== before) edits.set(file, [before, after]);
  };
  const folders = (text: string) => text.replace(folderIn(old), `$1${name}/`);
  const users = usedBy(old);
  for (const f of users) edit(f, folders);
  for (const f of codeOf(old)) edit(f, (text) => folders(text).replace(new RegExp(`(\\bslug\\s*[:=]\\s*\\{?\\s*)(["'\`])${old}\\2`, "gi"), `$1$2${name}$2`));
  if (existsSync(PLACES)) {
    const places = readJson<{ slug: string }[]>(PLACES);
    if (places.some((p) => p.slug === old)) edit(PLACES, () => `${JSON.stringify(places.map((p) => (p.slug === old ? { ...p, slug: name } : p)), null, 2)}\n`);
  }
  const says = (key: string) => (text: string) => text.replace(new RegExp(`("${key}":\\s*)"${old}"`, "g"), `$1"${name}"`);
  if (existsSync("results.json")) edit("results.json", says("post"));
  for (const f of list("ideas").map((d) => join("ideas", d, "shortlist.json")).filter((f) => existsSync(f))) edit(f, says("topic"));
  if (existsSync(BASELINE)) {
    const frames = Object.entries(readJson<Frames>(BASELINE));
    if (frames.some(([k]) => k.split("@")[0] === old)) edit(BASELINE, () => `${JSON.stringify(Object.fromEntries(frames.map(([k, v]) => [k.split("@")[0] === old ? name + k.slice(old.length) : k, v])), null, 1)}\n`);
  }

  // Written before anything moves, so what fails is put back where it is.
  try {
    for (const [f, [, after]] of edits) put(f, after);
    moveAll(moves.map((m) => [m.from, m.to]));
  } catch (e) {
    for (const [f, [before]] of edits) if (readFileSync(f, "utf8") !== before) put(f, before);
    throw e;
  }

  // Pages and lists made earlier say the old name in their commands, titles and paths.
  const still = new RegExp(`(^|[^\\w-])${old}/|npm run [\\w-]+ ${old}(?![\\w-])|<title>${old}(?![\\w-])|"slug":\\s*"${old}"`);
  const files = moves.flatMap(({ to }) => (statSync(to).isDirectory() ? readdirSync(to, { recursive: true, encoding: "utf8" }).map((f) => join(to, f)) : [to]));
  const stale = files.filter((f) => /\.(html|txt|json|tsx?)$/.test(f) && statSync(f).isFile() && still.test(readFileSync(f, "utf8")));
  return [
    ...moves.map((m) => `  ${m.from} -> ${m.to}`),
    ...(users.length ? [`These use its files, and were changed to find them:`, ...users.map((f) => `  ${f}`)] : []),
    ...(stale.length ? [`These still say ${old}. Made pages are right again once made again; anything else, look at it:`, ...stale.map((f) => `  ${f}`)] : []),
    `${old} is now ${name}`,
  ];
};

(async () => {
  const [old, name, ...more] = process.argv.slice(2);
  if (!old || !name || more.length) throw new Error("usage: npm run rename-topic <old> <new>");
  for (const s of [old, name]) if (!SLUG.test(s)) throw new Error(`"${s}" can't be a name: small letters, numbers and dashes`);
  const said = rename(old, name);
  await import("./topics");
  console.log(`\n${said.join("\n")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
