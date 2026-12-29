// Which footage reels a command is to work on, by name or all of them. A reel that is only just started
// has no clips yet: asked for by name it says so, and it does not stop the work on the others.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { type Reel, reelSchema } from "../src/schema";
import { topics } from "../src/topics.generated";

type Topic = (typeof topics)[number];
export const NO_CLIPS = "no clips yet: add them to `clips` in its reel.ts";
export const started = (t: Topic) => t.clips.length > 0;

// Why there is no reel under this name, and what to run instead.
export const notReel = (slug: string) => {
  const has = (f: string) => existsSync(join("topics", slug, f));
  if (!has("")) return `there is no topics/${slug}`;
  if (has("story.ts")) return `${slug} is a story: npm run frames ${slug}`;
  if (has("carousel.ts")) return `${slug} is a carousel: npm run carousel ${slug}`;
  return `topics/${slug} has no reel.ts yet: npm run new ${slug}`;
};

// Every reel asked for (none: all of them). `wrong`: what can't be used, when all were asked for, with its reason.
export const reelsOf = (asked: string[]): { reels: Reel[]; empty: string[]; wrong: string[] } => {
  const named = asked.length > 0, empty: string[] = [], wrong: string[] = [];
  const chosen = named ? asked.map((s) => topics.find((t) => t.slug === s) ?? s) : topics;
  const reels = chosen.flatMap((t) => {
    if (typeof t === "string") throw new Error(notReel(t));
    if (!started(t)) {
      if (named) throw new Error(`${t.slug}: ${NO_CLIPS}`);
      empty.push(t.slug);
      return [];
    }
    const { success, data, error } = reelSchema.safeParse(t);
    if (success) return [data];
    const why = `${t.slug}: ${z.prettifyError(error)}`;
    if (named) throw new Error(why);
    wrong.push(why);
    return [];
  });
  return { reels, empty, wrong };
};
// Says what was left out, for a command that then goes on with the rest. A reel that is wrong is a failure in the end.
export const goOnWith = (asked: string[]): Reel[] => {
  const { reels, empty, wrong } = reelsOf(asked);
  for (const s of empty) console.log(`left out ${s}: ${NO_CLIPS}`);
  for (const w of wrong) console.log(`FAIL ${w}`);
  if (wrong.length) process.exitCode = 1;
  return reels;
};
// Ends a command with what went wrong in words, not in code.
export const stop = (e: unknown): never => {
  console.error((e as Error).message);
  process.exit(1);
};
