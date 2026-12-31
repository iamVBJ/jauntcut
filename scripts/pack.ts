// Puts all you need to post something by hand into one folder: the files, the words to paste, and the
// steps in the app. Needs no account, and sends nothing. The guide is docs/posting.md.
//   npm run pack <slug>     makes out/packs/<slug>/, afresh each time; open steps.html there
// Where something is wrong there is no folder, so one that is there can be posted.
import { copyFileSync, existsSync, mkdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gather } from "./post-files";
import { checkPost } from "./post-rules";
import { type Filed, stepsPage } from "./pack-page";
import { LATER } from "./later";
import { withMemory } from "./move-in";
import { dayOf } from "./next-step";
import { undatedSays } from "./script-rules";
import { NOT_FREE, paidOn } from "./voice-plan";
import { isAs, stillApproved } from "./wizard/approved";

// The post as it would be packed, and all that is wrong with it. Makes nothing.
export const readyToPack = async (slug: string, root: string, now: Date) => {
  const { ready: r, problems, song, freshUntil, undated, title } = await gather(slug, root, now);
  problems.push(...checkPost(r));
  // post.ts can say anything, and an app can write it. What was seen of the plan, or said by its owner in Jauntcut, counts.
  const voice = join(root, "public", slug, "voice.mp3");
  if (r.kind === "story" && existsSync(voice)) {
    const plan = withMemory(root, now, undefined, (m) => m?.choices());
    if (plan?.voicePaid !== undefined && !paidOn(plan, dayOf(statSync(voice).mtime))) problems.push(`Jauntcut saw no paid ElevenLabs plan on the day the voice was recorded, ${dayOf(statSync(voice).mtime)}. ${NOT_FREE}. Open Voice in Jauntcut`);
  }
  return { r, problems, song, freshUntil, undated, title };
};

export const pack = async (slug: string, root: string, now: Date, views = LATER.views): Promise<{ problems: string[]; dir?: string; undated?: number }> => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error(`no topics/${slug}`);
  const dir = join(root, "out", "packs", slug);
  rmSync(dir, { recursive: true, force: true });
  const { r, problems, song, freshUntil, undated, title } = await readyToPack(slug, root, now);
  if (problems.length) return { problems };

  const files: Filed[] = r.media.map((m, i) => ({ ...m, name: r.kind === "carousel" ? `slide-${String(i + 1).padStart(2, "0")}.jpg` : `${slug}.mp4` }));
  const page = stepsPage({ ready: r, files, song, freshUntil, undated, title }, views);
  const words: Record<string, string> = {
    "caption.txt": r.caption, "steps.html": page,
    ...(r.kind === "carousel" ? { "descriptions.txt": files.map((f, i) => `${i + 1}. ${f.alt}\n`).join("\n") } : {}),
    ...(r.youtube ? { "youtube-title.txt": r.youtube.title, "youtube-description.txt": r.youtube.description } : {}),
    ...(song ? { "add-the-song.txt": song } : {}),
  };
  mkdirSync(dir, { recursive: true });
  for (const f of files) copyFileSync(f.path, join(dir, f.name));
  for (const [name, text] of Object.entries(words)) writeFileSync(join(dir, name), text);
  return { problems, dir, undated };
};

const main = async () => {
  const words = process.argv.slice(2), as = words.find(isAs), [slug, ...more] = words.filter((w) => w !== as); // as=<print>: from the screen
  if (!slug || more.length) throw new Error("usage: npm run pack <slug>");
  await stillApproved(".", slug, as);
  const { problems, dir, undated } = await pack(slug, ".", new Date());
  for (const p of problems) console.error(`FAIL  ${p}`);
  if (!dir) {
    console.log(`${problems.length} ${problems.length === 1 ? "problem" : "problems"}, so no folder was made`);
    process.exit(1);
  }
  if (undated) console.log(`NOT CHECKED  ${undatedSays(undated)}: read them again before posting`);
  console.log(`${dir}\nopen ${join(dir, "steps.html")}: it goes through it step by step. Nothing was sent.`);
};
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
