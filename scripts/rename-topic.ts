// Gives a reel, story or carousel another name, with everything made for it.
//   npm run rename-topic <old> <new>
// Changes the name where it is the post's name, and leaves it where it is a word. All of it, or nothing.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { SLUG, versionOf } from "./mcp-files";
import type { Memory } from "./memory";
import { keptFor, refuseWhileBusy, refuseWhileRecording, withMemory } from "./move-in";
import { listedAfter } from "./topic-list";
import { allTopics, BASELINE, codeOf, folderIn, type Frames, list, madeFor, moveAll, ownerOf, readJson, SHARED, usedBy } from "./topic-files";

const PLACES = "places.json", DESIGNS = join(".cache", "designs");
// The code of a kept design names its post too. Its note has a print of the design, by which the one in use is
// known, so that follows: what a print is made of is in wizard/look-keep.ts.
type Design = { dir: string; code: string };
const designsOf = (slug: string): Design[] => list(join(DESIGNS, slug)).filter((d) => /^[1-9]\d*$/.test(d)).map((d) => join(DESIGNS, slug, d))
  .flatMap((dir) => ["scenes.tsx", "slides.tsx"].map((f) => join(dir, f)).filter((code) => existsSync(code)).map((code) => ({ dir, code })));
const printOf = ({ dir }: Design, code: string) => {
  const settings = join(dir, "settings.json"), photos = join(dir, "photos.json");
  return versionOf(JSON.stringify([code, existsSync(settings) ? readJson(settings) : null, existsSync(photos) ? readFileSync(photos, "utf8") : null]));
};

// Each keeps its date: only a name changes in it, and a finished post that is older than its own files counts as out
// of date. In one step, so that a stop never leaves half a file.
const put = (file: string, text: string) => {
  const { atime, mtime, mode } = statSync(file), part = `${file}.part`;
  writeFileSync(part, text, { mode });
  utimesSync(part, atime, mtime);
  renameSync(part, file);
};

// What a rename is about to do, written down first. If it is killed half way, the next one puts it right.
const NOTE = join(".cache", "renaming.json");
type Noted = { old: string; name: string; moves: [from: string, to: string][]; edits: [file: string, before: string, after: string][] };
const mendCutOff = (memory: Memory | undefined): string[] => {
  if (!existsSync(NOTE)) return [];
  const { old, name, moves, edits } = readJson<Noted>(NOTE), stands = moves.map(([from, to]) => [existsSync(from), existsSync(to)] as const);
  const both = moves.filter((_, i) => stands[i][0] === stands[i][1]);
  if (both.length) throw new Error(`renaming ${old} to ${name} was cut off, and can't be put right by itself, as these are there twice or not at all:\n${both.map(([a, b]) => `  ${a} and ${b}`).join("\n")}\nPut them right by hand, then delete ${NOTE}`);
  const whole = stands.every(([from]) => !from);
  if (whole) {
    if (memory?.knows(old)) memory.renamePost(old, name); // else it had followed already, and doing it twice would forget it
  } else {
    for (const [from, to] of moves.filter((_, i) => stands[i][1]).reverse()) renameSync(to, from);
    for (const [f, before, after] of edits) if (existsSync(f) && readFileSync(f, "utf8") === after) put(f, before); // one changed by hand since stays
  }
  rmSync(NOTE);
  return [whole ? `An earlier rename of ${old} to ${name} was cut off at its end, and is done now.` : `An earlier rename of ${old} to ${name} was cut off half way. Everything is back under ${old}.`];
};

const rename = (memory: Memory | undefined, old: string, name: string) => {
  for (const s of [old, name]) if (existsSync(join("posted", s))) throw new Error(`${s} was filed away${s === old ? `. Bring it back first: npm run post-topic ${s} back` : ", so its name is taken"}`);
  if (!existsSync(join("topics", old))) throw new Error(`no topics/${old}`);
  if (memory) refuseWhileBusy(memory, old, new Date());
  refuseWhileRecording(old);
  const moves = [...madeFor(old, name), ...keptFor(old, name)];

  // Nothing is written over, and no file is left that would pass for another topic's.
  const topics = [...allTopics().filter((t) => t !== old), name], shared = Object.keys(SHARED);
  const taken = [...new Set([...["topics", "public", "review", "out/stories", "out/carousels", "out/posts", "out/packs", ".cache/wizard", ".cache/designs"].map((d) => join(d, name)), `out/${name}.mp4`, `.cache/qa-${name}.json`, ...moves.map((m) => m.to)])].filter((f) => existsSync(f));
  const confused = shared.flatMap((d) => list(d).map((f) => join(d, f))).filter((f) => !taken.includes(f) && !moves.some((m) => m.from === f) && ownerOf(basename(f), topics) === name);
  const lost = moves.filter((m) => shared.some((d) => m.to.startsWith(`${d}/`)) && ownerOf(basename(m.to), topics) !== name);
  const noted = !!memory && [...memory.results(), ...memory.posted()].some((r) => r.post === name); // two posts under one name could not be told apart again
  const wrong = [...(noted ? [`there are already results or posting days of a post called ${name}`] : []), ...taken.map((f) => `${f} is already there`), ...confused.map((f) => `${f} would pass for a file of ${name}`), ...lost.map((m) => `${m.to} would pass for a file of ${ownerOf(basename(m.to), topics)}`)];
  if (wrong.length) throw new Error(wrong.join("\n"));

  // Every file whose text changes, where it is now.
  const edits = new Map<string, [before: string, after: string]>();
  const edit = (file: string, change: (text: string) => string) => {
    const before = readFileSync(file, "utf8"), after = change(before);
    if (after !== before) edits.set(file, [before, after]);
  };
  const folders = (text: string) => text.replace(folderIn(old), `$1${name}/`);
  const users = usedBy(old);
  for (const f of users) edit(f, folders);
  const itself = (text: string) => folders(text).replace(new RegExp(`(\\bslug\\s*[:=]\\s*\\{?\\s*)(["'\`])${old}\\2`, "gi"), `$1$2${name}$2`);
  for (const f of codeOf(old)) edit(f, itself);
  for (const design of designsOf(old)) {
    edit(design.code, itself);
    const about = join(design.dir, "about.json"), changed = edits.get(design.code);
    if (changed && existsSync(about)) edit(about, (text) => text.replace(printOf(design, changed[0]), printOf(design, changed[1])));
  }
  for (const f of ["carousel.ts", "slides.tsx"].map((x) => join(DESIGNS, old, "original", x))) if (existsSync(f)) edit(f, itself); // what Reset goes back to: wizard/look-original.ts
  if (existsSync(PLACES)) {
    const places = readJson<{ slug: string }[]>(PLACES);
    if (places.some((p) => p.slug === old)) edit(PLACES, () => `${JSON.stringify(places.map((p) => (p.slug === old ? { ...p, slug: name } : p)), null, 2)}\n`);
  }
  if (existsSync(BASELINE)) {
    const frames = Object.entries(readJson<Frames>(BASELINE));
    if (frames.some(([k]) => k.split("@")[0] === old)) edit(BASELINE, () => `${JSON.stringify(Object.fromEntries(frames.map(([k, v]) => [k.split("@")[0] === old ? name + k.slice(old.length) : k, v])), null, 1)}\n`);
  }

  // Written before anything moves, so what fails is put back where it is. What is remembered of the post
  // follows only if all of it did.
  let moved = false;
  mkdirSync(".cache", { recursive: true });
  writeFileSync(`${NOTE}.part`, JSON.stringify({ old, name, moves: moves.map((m) => [m.from, m.to]), edits: [...edits].map(([f, [before, after]]) => [f, before, after]) } satisfies Noted));
  renameSync(`${NOTE}.part`, NOTE);
  const all = () => {
    memory?.renamePost(old, name);
    for (const [f, [, after]] of edits) put(f, after);
    moveAll(moves.map((m) => [m.from, m.to]));
    moved = true;
  };
  try {
    if (memory) memory.together(all);
    else all();
  } catch (e) {
    if (moved) moveAll(moves.map((m) => [m.to, m.from]));
    for (const [f, [before]] of edits) if (readFileSync(f, "utf8") !== before) put(f, before);
    rmSync(NOTE);
    throw e;
  }
  rmSync(NOTE);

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
  const said = listedAfter(() => withMemory(".", new Date(), undefined, (memory) => {
    const mended = mendCutOff(memory);
    for (const m of mended) console.log(m);
    return !existsSync(join("topics", old)) && mended.length && existsSync(join("topics", name)) ? [`${old} is now ${name}`] : rename(memory, old, name);
  }));
  await import("./topics");
  console.log(`\n${said.join("\n")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
