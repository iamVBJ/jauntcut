// Scans topics/ and writes the two lists of posts (see topic-list.ts): src/topics.generated.ts, which the
// commands go by and which holds no design, and src/designs.generated.ts, for the studio in the browser.
// Creates a default music.json where missing.
// Runs automatically from `npm run media`, `npm run new` and `npm run post-topic`.
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NO_MUSIC, postsIn, writeLists } from "./topic-list";

const dir = "topics";
const posts = postsIn(), { reels, stories, carousels } = posts;
for (const l of posts.left) console.log(l);

for (const s of reels) {
  const m = join(dir, s, "music.json");
  if (!existsSync(m)) {
    writeFileSync(m, JSON.stringify(NO_MUSIC, null, 2) + "\n");
  }
}
writeLists(posts);

// Footage that was sorted in, with nothing written for it yet.
for (const d of readdirSync(dir, { withFileTypes: true }))
  if (d.isDirectory() && !d.name.startsWith("_") && existsSync(join(dir, d.name, "raw")) && !["reel.ts", "story.ts", "carousel.ts"].some((f) => existsSync(join(dir, d.name, f))))
    console.log(`${d.name} left out: it has footage and no reel.ts yet: npm run new ${d.name}`);
console.log(`topics: ${reels.join(", ") || "(none)"}`);
if (stories.length) console.log(`stories: ${stories.join(", ")}`);
if (carousels.length) console.log(`carousels: ${carousels.join(", ")}`);
