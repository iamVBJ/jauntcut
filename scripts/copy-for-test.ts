// For tests only: a small project of its own in a temporary folder, with this one's code and none of its posts.
import { cpSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

export const projectOf = (files: Record<string, string>): string => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "walls-")));
  for (const f of ["src", "scripts", "package.json", "tsconfig.json", "remotion.config.ts", "public/fonts"]) cpSync(f, join(root, f), { recursive: true });
  symlinkSync(resolve("node_modules"), join(root, "node_modules"));
  mkdirSync(join(root, "topics"));
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
  }
  return root;
};
export const STORY = `export const story = ${JSON.stringify({ slug: "tide", title: "Tide", voice: { id: "v", name: "V" }, map: [0, 0, 1, 1], lines: [{ caption: "The sea went out, and nobody knew why." }, { caption: "Then it came back." }], questions: [], sources: [] })} as any;\n`;
export const CAROUSEL = `export const carousel = ${JSON.stringify({ slug: "coast", title: "Coast", type: "tips", slides: [{ kind: "cover", alt: "The coast", words: { a: "Coast" } }, ...["a map", "water", "a hat"].map((a) => ({ kind: "tip", alt: `Tip ${a}`, words: { a: `Bring ${a}` } })), { kind: "summary", alt: "The end", words: { a: "Go" } }], caption: "Coast", facts: [] })} as any;\n`;
export const REEL = `export const reel = { slug: "market", hook: "Night market", place: "Penang", hookBeats: 2, clips: [{ src: "a.mov", beats: 4, startAt: 0 }] } as any;\n`;
