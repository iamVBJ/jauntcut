// What a post's pictures are drawn from besides its words: every file that its page can load (bundle.ts, walls.ts),
// by what is in it. Another picture under the same name, of the same size, is another picture. Only looks: a page
// that is opened asks this too, and must change no file.
import { createHash, randomUUID } from "node:crypto";
import { closeSync, lstatSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, realpathSync, type Stats, statSync } from "node:fs";
import { join, sep } from "node:path";
import { versionOf } from "../mcp-files";
import { folderIn } from "../topic-files";

// A post keeps its approvals under another name, so its own name counts for nothing where rename-topic.ts changes it.
export const nameless = (slug: string, text: string) => text.replace(folderIn(slug), "$1\0/").replace(new RegExp(`(\\bslug\\s*[:=]\\s*\\{?\\s*)(["'\`])${slug}\\2`, "gi"), "$1$2\0$2");
const CODE = /\.([cm]?[jt]sx?|json|css|svg)$/i;
const LOADED = /\.([cm]?[jt]sx?|json|css|svg|png|jpe?g|webp|gif|avif|bmp|woff2?|[ot]tf|mp3|wav|m4a|aac|ogg|mp4|mov|webm)$/i;
// In the approvals by themselves (state.ts), or of no picture.
const APART = ["story.ts", "carousel.ts", "reel.ts", "post.ts", "scenes.tsx", "slides.tsx", "photos.json", "alts.json", "voice.json", "sound.json", "layout.json", "music.json"];
const HEARD = ["voice.mp3", "bed.wav"]; // the voice's, and the only ones made after the look is approved
// link: where it says it leads. st: of the file itself, behind the link. unsure: why what it draws can't be told.
type File = { name: string; path: string; st?: Stats; link?: string; unsure?: string };
export const isFile = (path: string) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false; // nothing there, or a link that leads round in a circle
  }
};
// A link counts for the file it leads to, in the same folder. One that leads elsewhere is never followed.
const under = (dir: string, as: string): File[] => {
  const top = lstatSync(dir, { throwIfNoEntry: false });
  if (!top) return [];
  if (!top.isDirectory()) return [{ name: as, path: dir, unsure: "is not a folder of its own" }];
  const home = realpathSync(dir) + sep, all: File[] = [];
  const walk = (at: string, name: string) => {
    for (const d of readdirSync(at, { withFileTypes: true })) {
      if (d.name.startsWith(".")) continue;
      const path = join(at, d.name), f: File = { name: `${name}/${d.name}`, path };
      if (d.isDirectory()) walk(path, f.name);
      else if (d.isSymbolicLink()) {
        const link = readlinkSync(path);
        let to: string | undefined;
        try {
          to = realpathSync(path);
        } catch { /* it leads nowhere */ }
        const st = to === undefined ? undefined : statSync(to, { throwIfNoEntry: false });
        if (to !== undefined && (!to.startsWith(home) || !st?.isFile())) all.push({ ...f, link, unsure: "is a link that leads out of this post or to a folder" });
        else if (LOADED.test(d.name)) all.push({ ...f, link, st });
      } else if (LOADED.test(d.name)) {
        const st = statSync(path, { throwIfNoEntry: false });
        if (st) all.push(st.isFile() ? { ...f, st } : { ...f, unsure: "is not a file" });
      }
    }
  };
  walk(dir, as);
  return all.sort((a, b) => (a.name < b.name ? -1 : 1));
};
const topicFiles = (root: string, slug: string) => under(join(root, "topics", slug), "topic").filter((f) => !f.name.startsWith("topic/takes/"));
const publicFiles = (root: string, slug: string) => under(join(root, "public", slug), "public");
const drawn = (root: string, slug: string) => [...topicFiles(root, slug).filter((f) => f.unsure || !APART.includes(f.name.slice("topic/".length))), ...publicFiles(root, slug).filter((f) => !HEARD.includes(f.name.slice("public/".length)))];

// Read again only if the file is not the one it was. ctime changes with every way of putting another in its place.
const known = new Map<string, { of: string; hash: string }>();
const read = (path: string, st: Stats, slug: string): string => {
  const of = [slug, st.ino, st.size, st.mtimeMs, st.ctimeMs].join(), had = known.get(path);
  if (had?.of === of) return had.hash;
  let hash: string;
  if (CODE.test(path)) hash = versionOf(nameless(slug, readFileSync(path, "utf8")));
  else {
    const sum = createHash("sha256"), part = Buffer.allocUnsafe(1 << 20), from = openSync(path, "r");
    try {
      for (let n; (n = readSync(from, part)); ) sum.update(part.subarray(0, n));
    } finally {
      closeSync(from);
    }
    hash = sum.digest("hex").slice(0, 12);
  }
  known.set(path, { of, hash });
  return hash;
};
// What can't be told is another one each time, so it never passes for unchanged.
const hashOf = (f: File, slug: string): string => {
  const link = f.link === undefined ? "" : `${f.link} > `;
  if (f.unsure) return randomUUID();
  if (!f.st) return `${link}nothing`;
  try {
    return link + read(f.path, f.st, slug);
  } catch {
    return randomUUID();
  }
};

// By name: the photos on the list, all the rest, and the voice with its mix. A photo that is listed and gone counts as null.
export const drawnFrom = (root: string, slug: string, listed: string[]) => {
  const all = Object.fromEntries(drawn(root, slug).map((f) => [f.name, hashOf(f, slug)])), pictures = listed.map((n) => `public/photos/${n}.jpg`);
  const heard = publicFiles(root, slug).filter((f) => HEARD.includes(f.name.slice("public/".length)));
  return {
    photos: Object.fromEntries(pictures.map((p) => [p, all[p] ?? null])), rest: Object.fromEntries(Object.entries(all).filter(([name]) => !pictures.includes(name))),
    heard: Object.fromEntries(heard.map((f) => [f.name, hashOf(f, slug)])),
  };
};
// The files of which it can't be told what they draw, in words. Such a post can't be approved.
export const unsureOf = (root: string, slug: string): string[] =>
  [...topicFiles(root, slug), ...publicFiles(root, slug)].flatMap((f) => (f.unsure ? [`${f.name.replace(/^(topic|public)/, (at) => `${at === "topic" ? "topics" : at}/${slug}`)} ${f.unsure}. Put the file itself there`] : []));
// When one of them was last put there or changed, for whether what was drawn is of it. A picture that is put in by
// hand can bring an old date, so it goes by the day this disk had it from.
export const drawnChange = (root: string, slug: string) => Math.max(0, ...drawn(root, slug).filter((f) => f.st).map((f) => Math.max(f.st!.mtimeMs, f.st!.ctimeMs, lstatSync(f.path, { throwIfNoEntry: false })?.ctimeMs ?? 0)));
export const madeSince = (root: string, slug: string, made: string) => (statSync(join(root, made), { throwIfNoEntry: false })?.mtimeMs ?? -1) >= drawnChange(root, slug);
// Which files they are, not what is in them: tells whether one was changed and put back while a film was drawn from it.
// The date of a file can be put back with it, its ctime can't.
export const asTheyLie = (root: string, slug: string) => versionOf([...topicFiles(root, slug).filter((f) => f.name !== "topic/post.ts"), ...publicFiles(root, slug)].map((f) =>
  (f.unsure ? randomUUID() : [f.name, f.link, f.st?.ino, f.st?.size, f.st?.mtimeMs, f.st?.ctimeMs].join())).join("\n"));
