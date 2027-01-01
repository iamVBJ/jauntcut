// Files away a reel, story or carousel you have finished with, and everything made from it.
//   npm run post-topic <name>         moves it all to posted/<name>/
//   npm run post-topic <name> back    puts every file back where it was
// It then no longer shows in the studio or renders. Nothing is deleted, and what is remembered of it, such
// as its idea and its results, stays under its name.
import { existsSync } from "node:fs";
import { bringBack, fileAway } from "./filing";
import { SLUG } from "./mcp-files";
import { DB, Memory } from "./memory";
import { refuseWhileBusy, refuseWhileRecording } from "./move-in";
import { listedAfter } from "./topic-list";

const away = (slug: string) => [...fileAway(".", slug).map((m) => `  ${m.from}`), `Filed away in posted/${slug}/. To bring it back: npm run post-topic ${slug} back`];
const back = (slug: string) => {
  const { there, gone } = bringBack(".", slug);
  return [...there.map((m) => `  ${m.from}`), ...gone.map((m) => `not in posted/${slug} any more: ${m.to}`), `${slug} is back in topics/`];
};

(async () => {
  const [slug, what, ...more] = process.argv.slice(2);
  if (!slug || more.length || (what !== undefined && what !== "back")) throw new Error("usage: npm run post-topic <name> [back]");
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name: small letters, numbers and dashes`);
  if (!what) refuseWhileRecording(slug);
  if (!what && existsSync(DB)) {
    const memory = new Memory(".");
    try {
      refuseWhileBusy(memory, slug, new Date());
    } finally {
      memory.close();
    }
  }
  const said = listedAfter(() => (what ? back(slug) : away(slug)));
  await import("./topics");
  console.log(`\n${said.join("\n")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
