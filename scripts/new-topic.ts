// Starts a post: topics/<name>/ with the file its words or clips go in.
//   npm run new <name>             a reel, from your own clips
//   npm run new <name> story       a narrated video
//   npm run new <name> carousel    still slides
// A topic that is there with only footage, from `npm run sort`, is started where it is.
// How a story or carousel looks is not started here: that is designed for its place.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Kind, MAIN, SLUG } from "./mcp-files";

const NEXT: Record<Kind, (s: string) => string> = {
  reel: (s) => `Put photos and videos in topics/${s}/raw and one song in topics/${s}/music, then: npm run media ${s}`,
  story: (s) => `Write the script in topics/${s}/story.ts, then: npm run script ${s}\nEvery step after that: docs/blueprint.md`,
  carousel: (s) => `Write the words in topics/${s}/carousel.ts, then: npm run carousel ${s} check\nEvery step after that: docs/carousels.md`,
};

(async () => {
  const [slug, kind = "reel", ...more] = process.argv.slice(2);
  // A kind alone is a forgotten name, not a post called "story".
  if (!slug || more.length || Object.hasOwn(MAIN, slug)) throw new Error("usage: npm run new <name> [reel|story|carousel]");
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name: small letters, numbers and dashes`);
  if (!Object.hasOwn(MAIN, kind)) throw new Error(`"${kind}" is not a kind: reel, story or carousel`);
  const dir = join("topics", slug), file = MAIN[kind as Kind];
  if (existsSync(join("posted", slug))) throw new Error(`${slug} was filed away. Pick another name, or bring it back: npm run post-topic ${slug} back`);
  const main = Object.values(MAIN).find((f) => existsSync(join(dir, f)));
  if (main) throw new Error(`${dir} is already there, with a ${main}`);
  const body = readFileSync(join("topics", "_template", file), "utf8").replace("__SLUG__", slug);
  mkdirSync(dir, { recursive: true });
  if (kind === "reel") for (const d of ["raw", "music"]) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, file), body);
  await import("./topics");
  const footage = kind === "reel" ? readdirSync(join(dir, "raw")).filter((f) => !f.startsWith(".")).length : 0;
  if (footage) console.log(`\nStarted a reel: ${dir}/${file}, for the ${footage} file${footage > 1 ? "s" : ""} in ${dir}/raw\nPut one song in ${dir}/music, then: npm run media ${slug}`);
  else console.log(`\nStarted a ${kind}: ${dir}/${file}\n${NEXT[kind as Kind](slug)}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
