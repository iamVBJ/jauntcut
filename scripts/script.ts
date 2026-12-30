// Checks a story's script and lays it out for approval, before any voice is paid for.
//   npm run script <slug>
// Prints the script by scene, each viewer question beside the line that answers it, and the
// lines that have no source. Exits 1 if anything is wrong; `npm run voice` refuses it too.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Story } from "../src/story/schema";
import { sceneLines, spokenText } from "../src/story/timing";
import { sayNext } from "./next-step";
import { checkScript, undatedSays } from "./script-rules";

(async () => {
  const slug = process.argv[2];
  if (!slug) throw new Error("usage: npm run script <slug>");
  const { story } = (await import(pathToFileURL(resolve("topics", slug, "story.ts")).href)) as { story: Story };
  const { problems, words, seconds, answered, open, unsourced, undated } = checkScript(story);
  const scenes = sceneLines(story.lines);
  console.log(`${story.title}\n${words} spoken words, about ${seconds} s, ${scenes.length} scenes, about ${spokenText(story.lines).length} voice credits`);
  scenes.forEach((held, n) => console.log(`\nScene ${n + 1}\n${held.map((i) => `  ${String(i + 1).padStart(2)}. ${story.lines[i].caption}`).join("\n")}`));
  console.log("\nWhat a viewer will ask");
  for (const a of answered) console.log(`  ${a.ask}\n     line ${a.line}: "${a.answer}"`);
  for (const q of open) console.log(`  ${q.ask}\n     left open: ${q.leftOpen}`);
  if (unsourced.length) console.log(`\nNo source (fine for a line that states no fact): ${unsourced.length} of ${story.lines.length}\n${unsourced.map((n) => `  ${String(n).padStart(2)}. ${story.lines[n - 1].caption}`).join("\n")}`);
  if (undated.length) console.log(`\nNOT CHECKED  ${undatedSays(undated.length)}:\n${undated.map((s) => `  ${s.url}`).join("\n")}`);
  console.log("");
  for (const p of problems) console.error(`FAIL  ${p}`);
  console.log(`script: ${answered.length} questions answered, ${open.length} left open, ${problems.length} problems`);
  if (problems.length) process.exitCode = 1;
  else await sayNext(slug);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
