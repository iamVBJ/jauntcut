// Puts all you need to post something by hand into one folder: the files, the words to paste, and the
// steps in the app. Needs no account, and sends nothing. The guide is docs/posting.md.
//   npm run pack <slug>     makes out/packs/<slug>/, afresh each time; open steps.html there
// The checks are those of a post that is sent, except its time and accounts. Where something is wrong
// there is no folder, so one that is there can be posted.
import { copyFileSync, existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gather } from "./post-files";
import { type Accounts, checkPost, timeOf } from "./post-rules";
import { type Filed, stepsPage } from "./pack-page";
import { readJson } from "./topic-files";

const TAGS = 5; // in the app, since December 2025. The publishing service that `npm run post` uses is older: 30
const HERE: Accounts = { instagram: { service: "instagram", id: "1", name: "" }, youtube: { service: "youtube", id: "2", name: "" } };

// Where it already went, or is about to go, by itself.
const sentNotes = (root: string, slug: string, now: Date) => {
  const file = join(root, "posts", `${slug}.json`);
  if (!existsSync(file)) return [];
  return Object.entries(readJson<Record<string, { at: string; done: boolean; cancelled?: true }>>(file)).filter(([, s]) => !s.cancelled).map(([nick, s]) =>
    !s.done ? `sending it to ${nick} stopped halfway: npm run posts says how it stands`
      : new Date(s.at) > now ? `already sent to ${nick}, and goes out there by itself at ${s.at}. To post it by hand there, take it back first: npm run post ${slug} cancel`
      : `already sent to ${nick}, for ${s.at}`);
};

// The post as it would be packed, and all that is wrong with it. Makes nothing.
export const readyToPack = async (slug: string, root: string, now: Date) => {
  const { ready: r, problems, song, freshUntil } = await gather(slug, root, now, true);

  const at = r.at ? timeOf(r.at) : undefined;
  if (r.at && !at) problems.push(`"${r.at}" is not a time with its time zone, like 2027-01-26T18:30:00+05:30`);
  // Its own time and accounts don't matter here, so it is checked as if for tomorrow, on both services.
  problems.push(...checkPost({ ...r, at: new Date(now.getTime() + 86_400_000).toISOString().replace(/\.\d+/, ""), to: r.youtube ? ["instagram", "youtube"] : ["instagram"] }, HERE, now));
  const tags = r.caption.match(/#[\p{L}\p{M}\p{N}_]+/gu)?.length ?? 0;
  if (tags > TAGS) problems.push(`Instagram: ${tags} hashtags, the app takes ${TAGS}`);
  return { r, at, problems, song, freshUntil };
};

export const pack = async (slug: string, root: string, now: Date): Promise<{ problems: string[]; notes: string[]; dir?: string }> => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`no topics/${slug}`);
  const dir = join(root, "out", "packs", slug);
  rmSync(dir, { recursive: true, force: true });
  const { r, at, problems, song, freshUntil } = await readyToPack(slug, root, now);
  const notes = sentNotes(root, slug, now);
  if (problems.length) return { problems, notes };

  const files: Filed[] = r.media.map((m, i) => ({ ...m, name: r.kind === "carousel" ? `slide-${String(i + 1).padStart(2, "0")}.jpg` : `${slug}.mp4` }));
  const page = stepsPage({ ready: r, files, notes, song, freshUntil, planned: at && at > now ? r.at : undefined });
  const words: Record<string, string> = {
    "caption.txt": r.caption, "steps.html": page,
    ...(r.kind === "carousel" ? { "descriptions.txt": files.map((f, i) => `${i + 1}. ${f.alt}\n`).join("\n") } : {}),
    ...(r.youtube ? { "youtube-title.txt": r.youtube.title, "youtube-description.txt": r.youtube.description } : {}),
    ...(song ? { "add-the-song.txt": song } : {}),
  };
  mkdirSync(dir, { recursive: true });
  for (const f of files) copyFileSync(f.path, join(dir, f.name));
  for (const [name, text] of Object.entries(words)) writeFileSync(join(dir, name), text);
  return { problems, notes, dir };
};

const main = async () => {
  const [slug, ...more] = process.argv.slice(2);
  if (!slug || more.length) throw new Error("usage: npm run pack <slug>");
  const { problems, notes, dir } = await pack(slug, ".", new Date());
  for (const n of notes) console.log(`note  ${n}`);
  for (const p of problems) console.error(`FAIL  ${p}`);
  if (!dir) {
    console.log(`${problems.length} ${problems.length === 1 ? "problem" : "problems"}, so no folder was made`);
    process.exit(1);
  }
  console.log(`${dir}\nopen ${join(dir, "steps.html")}: it goes through it step by step. Nothing was sent.`);
};
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
