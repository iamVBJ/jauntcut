// What an assistant may read and write through scripts/mcp.ts: the files a person writes for a
// topic, by name, and nothing else. A file is never replaced unread, and the old one is kept.
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const WRITABLE = ["reel.ts", "story.ts", "scenes.tsx", "carousel.ts", "slides.tsx", "post.ts"] as const;
export const READABLE = [...WRITABLE, "photos.json", "media.json", "music.json", "layout.json"] as const;
export type Kind = "reel" | "story" | "carousel";
export const MAIN: Record<Kind, string> = { reel: "reel.ts", story: "story.ts", carousel: "carousel.ts" };
const LONGEST = 100_000; // letters handed over at once

export const SLUG = /^[a-z0-9][a-z0-9-]*$/; // no dots or slashes, so a topic is always one folder in topics/
export const versionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const stamp = () => new Date().toISOString().replace(/[:.]/g, "-");

export class Files {
  constructor(readonly root: string) {}
  at = (...path: string[]) => join(this.root, ...path);
  has = (...path: string[]) => existsSync(this.at(...path));

  kinds = (slug: string) => (Object.keys(MAIN) as Kind[]).filter((k) => this.has("topics", slug, MAIN[k]));

  // The kind asked for, or the only one there is.
  kindOf(slug: string, asked?: Kind): Kind {
    if (!this.has("topics", slug)) throw new Error(`no topic ${slug}`);
    const kinds = this.kinds(slug);
    if (asked && !kinds.includes(asked)) throw new Error(`topics/${slug} has no ${MAIN[asked]}`);
    if (!asked && kinds.length !== 1) throw new Error(kinds.length ? `${slug} is a ${kinds.join(" and a ")}: say which with \`kind\`` : `topics/${slug} has no ${Object.values(MAIN).join(", ")} yet`);
    return asked ?? kinds[0];
  }

  read(slug: string, file: string) {
    if (!this.has("topics", slug, file)) throw new Error(`no topics/${slug}/${file}`);
    const text = readFileSync(this.at("topics", slug, file), "utf8");
    if (text.length > LONGEST) throw new Error(`topics/${slug}/${file} is ${text.length} letters, ${LONGEST} at most`);
    return { text, version: versionOf(text) };
  }

  // `version` is the one that was read: a file changed since then, by anyone, is not written over.
  write(slug: string, file: string, text: string, version?: string) {
    const path = this.at("topics", slug, file);
    // What is remembered of a post goes by its name, so two can't share one.
    if (!this.has("topics", slug) && this.has("posted", slug)) throw new Error(`${slug} is the name of an archived post: restore it first, or choose another name`);
    let kept: string | undefined;
    if (existsSync(path)) {
      const now = versionOf(readFileSync(path, "utf8"));
      if (!version) throw new Error(`topics/${slug}/${file} is already there: read it first, then write with its version`);
      if (version !== now) throw new Error(`topics/${slug}/${file} has changed since version ${version} (it is ${now}): read it again`);
      kept = this.keep(slug, path, file);
    } else if (version) throw new Error(`topics/${slug}/${file} is not there any more`);
    mkdirSync(this.at("topics", slug), { recursive: true });
    writeFileSync(`${path}.new`, text);
    renameSync(`${path}.new`, path);
    return { version: versionOf(text), kept };
  }

  edit(slug: string, file: string, find: string, replace: string) {
    const { text, version } = this.read(slug, file);
    const times = text.split(find).length - 1;
    if (times !== 1) throw new Error(`the text to replace is in topics/${slug}/${file} ${times} times, and has to be there once`);
    return this.write(slug, file, text.replace(find, () => replace), version);
  }

  // Copies a file or folder to .cache/mcp/<slug>/ before it is replaced.
  keep(slug: string, path: string, name: string) {
    const to = join(".cache", "mcp", slug, `${stamp()}-${name}`);
    mkdirSync(this.at(".cache", "mcp", slug), { recursive: true });
    cpSync(path, this.at(to), { recursive: true });
    return to;
  }

  topics() {
    const made = (path: string) => (this.has(path) ? [`${path} (${statSync(this.at(path)).mtime.toISOString().slice(0, 16)}Z)`] : []);
    return readdirSync(this.at("topics"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && SLUG.test(d.name))
      .map(({ name }) => ({
        slug: name,
        kinds: this.kinds(name),
        files: readdirSync(this.at("topics", name)).filter((f) => !f.startsWith(".")).sort(),
        made: [`out/${name}.mp4`, `out/instagram/${name}.mp4`, `out/carousels/${name}/look.jpg`, `out/carousels/${name}/1.jpg`, `out/packs/${name}/steps.html`].flatMap(made),
      }));
  }
}
