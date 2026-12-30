// Starts a post: topics/<name>/ with the file its words or clips go in.
//   npm run new <name>             a reel, from your own clips
//   npm run new <name> story       a narrated video
//   npm run new <name> carousel    still slides
// A topic that is there with only footage, from `npm run sort`, is started where it is.
// A reel and a story also get post.ts, for the caption. How a story or carousel looks is not started here:
// that is designed for its place. To start from an idea in the list: npm run ideas -- start <number> <name>
import { existsSync } from "node:fs";
import { MAIN } from "./mcp-files";
import { DB, Memory } from "./memory";
import { startTopic } from "./start-topic";

(async () => {
  const [slug, kind = "reel", ...more] = process.argv.slice(2);
  // A kind alone is a forgotten name, not a post called "story".
  if (!slug || more.length || Object.hasOwn(MAIN, slug)) throw new Error("usage: npm run new <name> [reel|story|carousel]");
  let memory = existsSync(DB) ? new Memory(".") : undefined; // before anything is made: if it can't be opened, nothing is
  try {
    const said = await startTopic(slug, kind);
    memory ??= new Memory(".");
    memory.keepPost({ slug, started: new Date().toISOString() });
    console.log(said);
  } finally {
    memory?.close();
  }
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
