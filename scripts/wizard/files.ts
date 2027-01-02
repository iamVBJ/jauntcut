// Reads and writes a post's own files for the wizard. What comes from the assistant is data: the file is
// written here, with every word quoted, so nothing it says can become code. The file before is kept.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../../src/carousel/schema";
import type { Story } from "../../src/story/schema";
import { Files, SLUG, versionOf } from "../mcp-files";
import { kindIn } from "../next-step";
import type { HandPost } from "../post-rules";
import { Refused } from "./types";

const HEAD = "// Written by the screen (npm run app). It is written again when you change something there, without comments of yours.";
const WHAT = {
  "story.ts": { name: "story", type: "Story", from: "../../src/story/schema" },
  "carousel.ts": { name: "carousel", type: "Carousel", from: "../../src/carousel/schema" },
  "post.ts": { name: "post", type: "HandPost", from: "../../scripts/post-rules" },
} as const;
type File = keyof typeof WHAT;

export const topicDir = (root: string, slug: string) => {
  if (!SLUG.test(slug) || !existsSync(join(root, "topics", slug))) throw new Refused("This post does not exist or was archived");
  return join(root, "topics", slug);
};
export const wizardKind = (root: string, slug: string): "story" | "carousel" => {
  const kind = kindIn(topicDir(root, slug));
  if (kind !== "story" && kind !== "carousel") throw new Refused("Create post works only for narrated videos and carousels");
  return kind;
};
// As the file is now, also when it was loaded before.
const fresh = async (path: string, file: File) => ((await import(`${pathToFileURL(path).href}?${statSync(path).mtimeMs}-${versionOf(readFileSync(path, "utf8"))}`)) as Record<string, unknown>)[WHAT[file].name];
const load = async (root: string, slug: string, file: File): Promise<unknown> => {
  const path = resolve(topicDir(root, slug), file);
  if (!existsSync(path)) return undefined;
  // What is in it is in the address, so a file changed twice in one moment is still read again.
  return fresh(path, file);
};
// `was`: given by who read it. If the file changed meanwhile, by any route, it is not written over.
export const versionIn = (root: string, slug: string, file: string) => {
  const path = join(topicDir(root, slug), file);
  return existsSync(path) ? versionOf(readFileSync(path, "utf8")) : undefined;
};
const save = (root: string, slug: string, file: File, what: object, was?: string) => {
  const { name, type, from } = WHAT[file];
  new Files(root).write(slug, file, `import type { ${type} } from "${from}";\n\n${HEAD}\nexport const ${name}: ${type} = ${JSON.stringify(what, null, 2)};\n`, was ?? versionIn(root, slug, file));
};
export const loadStory = async (root: string, slug: string) => {
  const s = (await load(root, slug, "story.ts")) as Story | undefined;
  if (!s) throw new Refused("The text file of this post is missing");
  return s;
};
export const loadCarousel = async (root: string, slug: string) => {
  const c = (await load(root, slug, "carousel.ts")) as Carousel | undefined;
  if (!c) throw new Refused("The text file of this post is missing");
  return c;
};
// A copy of it that is kept elsewhere: look-original.ts.
export const carouselAt = async (path: string) => (await fresh(path, "carousel.ts")) as Carousel;
export const loadPost = async (root: string, slug: string) => ((await load(root, slug, "post.ts")) ?? {}) as HandPost;
export const saveStory = (root: string, slug: string, s: Story, was?: string) => save(root, slug, "story.ts", s, was);
export const saveCarousel = (root: string, slug: string, c: Carousel, was?: string) => save(root, slug, "carousel.ts", c, was);
export const savePost = (root: string, slug: string, p: HandPost, was?: string) => save(root, slug, "post.ts", p, was);
// Whether writing it would lose comments a person made. The page says so before the first time.
export const byHand = (root: string, slug: string, file: File) => {
  const path = join(topicDir(root, slug), file);
  return existsSync(path) && !readFileSync(path, "utf8").includes(HEAD);
};
