// Makes topics/<name>/ with the files a post starts from, for `npm run new` and `npm run ideas -- start`.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { day as dayNumber } from "../src/carousel/words";
import { NAMES } from "../src/language";
import { isSpoken, KNOWN_OR_GUESS } from "./idea-languages";
import type { Idea } from "./idea-rules";
import { type Kind, MAIN, SLUG } from "./mcp-files";

const NEXT: Record<Kind, (s: string) => string> = {
  reel: (s) => `Put photos and videos in topics/${s}/raw and one song in topics/${s}/music, then: npm run media ${s}`,
  story: (s) => `Write the script in topics/${s}/story.ts, then: npm run script ${s}`,
  carousel: (s) => `Write the words in topics/${s}/carousel.ts, then: npm run carousel ${s} check`,
};

const text = (s: string) => JSON.stringify(s);
const note = (s: string) => `// ${s.replace(/\s+/g, " ").trim()}`; // one line, whatever is in it
// Puts words from an idea in their place in a starter file. A place that is gone is a mistake here, not a gap to pass over.
const put = (body: string, places: [at: string, becomes: string][]) => places.reduce((b, [at, becomes]) => {
  if (b.split(at).length !== 2) throw new Error(`the starter file has no single "${at.trim()}"`);
  return b.replace(at, () => becomes);
}, body);

// What an idea already says, in the starter file. What it does not say stays empty, for the check to ask for.
const filled = (kind: Kind, body: string, idea: Idea, list: string) => {
  const { official, language } = idea, day = idea.now.date;
  if (language !== undefined && (!isSpoken(language) || (language as string) === "en")) throw new Error(`${text(String(language))} is not a language it knows: write "hi" or "mr" in the list, and nothing for English`);
  if (language && kind === "reel") throw new Error(`a reel's titles are drawn letter by letter, which breaks ${NAMES[language]}: start it as a story or carousel`);
  if (official && dayNumber(official.checked) === undefined) throw new Error(`${text(official.checked)}, when its official page was read, is not a day like 2027-01-10`);
  const isNews = idea.kind === "news", whatIf = idea.kind === "whatif", known = whatIf && "known" in idea ? (idea.known ?? []) : [], guess = whatIf && "guess" in idea ? idea.guess : undefined;
  if (isNews && (!day || dayNumber(day) === undefined)) throw new Error("a news idea needs the day to post it by, now.date in the list, like 2027-01-10");
  const about = [
    `From the idea list of ${list}. Why now: ${idea.now.why}${day ? `, ${day}` : ""}`, ...(idea.place ? [`Place: ${idea.place}`] : []),
    "gives" in idea ? `What it gives the viewer: ${idea.gives}` : `The turn at the end: ${idea.turn}`,
    ...known.map((k) => `Known: ${k}`), ...(guess ? [`Only a guess, and the words have to say so: ${guess}`] : []),
    ...(isNews && "happened" in idea ? [`It happened on ${idea.happened}, and its sources were read on ${idea.read}. Read them again on the day it goes out.`] : []),
    ...(idea.passport ? [`Its visa rule is for this passport: ${idea.passport}`] : []),
    ...(kind === "story" ? [] : idea.questions.map((q) => `A viewer will ask: ${q}`)),
    ...(kind === "reel" ? idea.sources.map((s) => `Source: ${s.claim} ${s.url}`) : []),
  ];
  const head: [string, string] = ["export const ", `${about.map(note).join("\n")}\nexport const `];
  if (kind === "reel") return put(body, [head, ['hook: "Your opening line"', `hook: ${text(idea.hook)}`], ['place: "Place · City"', idea.place ? `place: ${text(idea.place)}` : 'place: "",\n  placeTag: false']]);
  const title: [string, string] = ['title: "",', `title: ${text(idea.title)},`];
  const inIts = language ? [[body.split("\n").find((l) => l.startsWith("  // language: "))!, `  language: ${text(language)},`] as [string, string]] : [];
  const rows = (all: string[]) => all.map((l) => `    ${l}\n`).join("");
  if (kind === "story") {
    const pages = [...idea.sources, ...(official && !idea.sources.some((s) => s.url === official.url) ? [{ claim: `the official page, read ${official.checked}`, url: official.url }] : [])];
    const asked = [...idea.questions, ...(whatIf ? [KNOWN_OR_GUESS[language ?? "en"]] : [])];
    return put(body, [head, title, ...inIts,
      ...(idea.place ? [] : [[body.split("\n").find((l) => l.startsWith("  map: ")) + "\n", ""] as [string, string]]),
      ["  lines: [\n", `  lines: [\n${rows([`{ caption: ${text(idea.hook)} },`])}`],
      ["  questions: [\n", `  questions: [\n${rows(asked.map((q) => `{ ask: ${text(q)}, answer: "" },`))}`],
      ["  sources: [\n", `  sources: [\n${rows(pages.map((s) => `{ claim: ${text(s.claim)}, url: ${text(s.url)}, backs: [] },`))}`]]);
  }
  // The day a page was read is only known for the official one, so the check asks for the others.
  const facts = [...idea.sources, ...(official && !idea.sources.some((s) => s.url === official.url) ? [{ claim: "the official page", url: official.url }] : [])]
    .flatMap((s) => [note(s.claim), `{ backs: [], url: ${text(s.url)}, checked: ${text(s.url === official?.url ? official.checked : "")} },`]);
  return put(body, [head, title, ...inIts,
    ['type: "itinerary", // or "tips", which needs at least 3 tip slides', idea.kind === "trip" ? 'type: "itinerary", // or "tips", which needs at least 3 tip slides' : 'type: "tips", // at least 3 tip slides; or "itinerary"'],
    ["  slides: [\n", `  slides: [\n${rows([`{ kind: "cover", alt: "", words: { title: ${text(idea.hook)} } },`])}`],
    ["  facts: [\n", `  facts: [\n${rows(facts)}`]]);
};

const SCRIPTS = resolve(fileURLToPath(import.meta.url), "..");
// Returns what to say once it is there. `root`: the folder that topics/ is in.
export const startTopic = async (slug: string, kind: string, from?: { idea: Idea; list: string }, root = "."): Promise<string> => {
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name: small letters, numbers and dashes`);
  if (!Object.hasOwn(MAIN, kind)) throw new Error(`"${kind}" is not a kind: reel, story or carousel`);
  const k = kind as Kind, dir = join("topics", slug), at = (...f: string[]) => join(root, dir, ...f), file = MAIN[k], post = at("post.ts");
  if (existsSync(join(root, "posted", slug))) throw new Error(`${slug} was filed away. Pick another name, or bring it back: npm run post-topic ${slug} back`);
  const main = Object.values(MAIN).find((f) => existsSync(at(f)));
  if (main) throw new Error(`${dir} is already there, with a ${main}`);
  const starter = (f: string) => readFileSync(join(SCRIPTS, "..", "topics", "_template", f), "utf8").replace("__SLUG__", slug);
  const body = from ? filled(k, starter(file), from.idea, from.list) : starter(file);
  const day = from?.idea.now.date;
  // News carries its last day with it, whatever kind of post it becomes.
  const isNews = from?.idea.kind === "news", empty = starter("post.ts"), until = `  goodUntil: ${text(day ?? "")}, // the last day it may go out, before it is old\n`;
  const why = day ? note(`${isNews ? "Post it by" : "Planned for"} ${day}: ${from.idea.now.why}`) : "";
  const example = `${empty.split("\n").find((l) => l.startsWith("  // goodUntil: "))}\n`;
  const words = !day ? empty
    : k === "carousel" ? `import type { HandPost } from "../../scripts/post-rules";\n\n// When it may go out. Its words are all in carousel.ts. The guide is docs/posting.md.\n${why}\nexport const post: HandPost = {\n${until}};\n`
    : put(empty, [["export const ", `${why}\nexport const `], ...(isNews ? [[example, until] as [string, string]] : [])]);
  mkdirSync(at(), { recursive: true });
  if (k === "reel") for (const d of ["raw", "music"]) mkdirSync(at(d), { recursive: true });
  writeFileSync(at(file), body);
  const mine = existsSync(post); // left as it is
  if ((k !== "carousel" || isNews) && !mine) writeFileSync(post, words);
  // It makes the list of the project it is run in. An address of its own each time: the screen starts more than one.
  if (resolve(root) === resolve(".")) await import(`${pathToFileURL(join(SCRIPTS, "topics.ts")).href}?${Date.now()}`);
  const footage = k === "reel" ? readdirSync(at("raw")).filter((f) => !f.startsWith(".")).length : 0;
  const next = footage ? `Put one song in ${dir}/music, then: npm run media ${slug}` : NEXT[k](slug);
  return `\nStarted a ${kind}: ${dir}/${file}${footage ? `, for the ${footage} file${footage > 1 ? "s" : ""} in ${dir}/raw` : ""}${k !== "carousel" ? ", and post.ts for its caption" : isNews ? ", and post.ts for the day it has to be out by" : ""}\n${isNews && mine ? `Your own post.ts is kept: add goodUntil: ${text(day!)} to it, the last day this news may go out\n` : ""}${next}\nWhat comes next at any time: npm run status ${slug}`;
};
