// One shared Remotion bundle at .cache/bundle, rebuilt in place each time, with
// public/ symlinked rather than copied. (bundle() with defaults made a new temp
// folder holding a full copy of public/ on every call: 90 of them filled the disk.)
// It holds one post with its design, and of public/ only what that post draws with. So a design is run
// for its own pictures only, and sees nothing of the others. Without a name it holds the footage reels,
// which have no design.
// Run directly to (re)build it for the CLI render: npx tsx scripts/bundle.ts [slug]
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { bundle } from "@remotion/bundler";
import { listCode, NO_POSTS, postsIn } from "./topic-list";
import { ownFiles } from "./walls";

// Draws narrated videos and their stills on the graphics chip. render.sh asks for the same: a still
// has to show what the video will.
export const STORY_GL = "angle";
export const BUNDLE_DIR = resolve(".cache/bundle");
const ENTRY = resolve(".cache/entry.ts"), PUBLIC = resolve(".cache/public"); // where the page begins, and its share of public/

// What the page may load, written into the page itself: its own files, and pictures and fonts made in it.
// browser.sb already keeps it from reaching any other place. This says so inside the page as well, and
// also stops code made from words (eval). A reel's clips come from another port of this Mac.
const policy = (design: boolean) => {
  const from = design ? "'self'" : "'self' http://localhost:*";
  return ["default-src 'none'", `script-src 'self' 'unsafe-inline'${design ? "" : " 'unsafe-eval'"}`, "style-src 'self' 'unsafe-inline'", `img-src ${from} data: blob:`, `media-src ${from} data: blob:`, "font-src 'self' data:", `connect-src ${from}`, "base-uri 'none'", "form-action 'none'"].join("; ");
};

export const makeBundle = async (slug?: string) => {
  // Clear the previous build. Its public/ is a SYMLINK to the real public/: unlink
  // it explicitly first (never follow it), then remove the rest of the old build.
  const link = join(BUNDLE_DIR, "public");
  dropLink(link);
  rmSync(BUNDLE_DIR, { recursive: true, force: true });

  const all = postsIn(slug), posts = slug === undefined ? { ...NO_POSTS, reels: all.reels } : { ...all, reels: [] };
  mkdirSync(PUBLIC, { recursive: true });
  for (const f of readdirSync(PUBLIC)) dropLink(join(PUBLIC, f));
  if (slug !== undefined) for (const f of ["fonts", slug]) if (existsSync(join("public", f))) symlinkSync(resolve("public", f), join(PUBLIC, f));
  writeFileSync(ENTRY, `${listCode(posts, "..", true)}
import { registerRoot } from "remotion";
import { rootOf } from "../src/Root";
registerRoot(rootOf({ topics, stories, carousels }));
`);
  const dir = await bundle({
    entryPoint: ENTRY, outDir: BUNDLE_DIR, publicDir: slug === undefined ? resolve("public") : PUBLIC, symlinkPublicDir: true,
    webpackOverride: ownFiles(slug === undefined ? all.reels.map((s) => join("topics", s)) : [join("topics", slug)], ENTRY),
  });
  const page = join(dir, "index.html"), html = readFileSync(page, "utf8"), head = "<head>";
  if (html.split(head).length !== 2) throw new Error("Remotion's page looks different, so scripts/bundle.ts can't say in it what it may load");
  writeFileSync(page, html.replace(head, `${head}<meta http-equiv="Content-Security-Policy" content="${policy(slug !== undefined)}">`));
  return dir;
};
const lstatSafe = (p: string) => {
  try {
    return lstatSync(p);
  } catch {
    return null;
  }
};
// Takes away a link, never what it leads to.
const dropLink = (link: string) => {
  const there = lstatSafe(link);
  if (!there) return;
  if (!there.isSymbolicLink()) throw new Error(`${link} is not a symlink; refusing to delete`);
  unlinkSync(link);
};

if (process.argv[1]?.endsWith("bundle.ts")) {
  makeBundle(process.argv[2]).then((u) => console.log(u)).catch((e) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
