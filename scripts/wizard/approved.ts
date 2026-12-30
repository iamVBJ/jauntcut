// Whether a post is still what the person said yes to. Making its files can stand in line, and takes long: what
// changes meanwhile was never looked at, and must not be in a film, not even if it was put back before the end. The screen gives render, carousel and pack as=<print>, of the whole post.
// Without it, as when they are typed in a Terminal, nothing is asked here.
//   tsx scripts/wizard/approved.ts <slug> as=<print> [seen]    exits 1 if something changed (for render.sh). Says how
//                                                              the files lie, which is given back as `seen` at the end
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { asTheyLie, unsureOf } from "./drawn-from";
import { printOf } from "./state";

const AS = "as=";
export const isAs = (word: string) => word.startsWith(AS);
export const asOf = (print: string) => AS + print;
export const stillApproved = async (root: string, slug: string, word: string | undefined, seen?: string): Promise<string | undefined> => {
  if (word === undefined) return undefined;
  const [unsure] = unsureOf(root, slug);
  if (unsure) throw new Error(`${unsure}. Its files were not made`);
  if ((await printOf(root, slug)) !== word.slice(AS.length)) throw new Error("something in this post changed after you said yes, so its files were not made. Look at it again and approve it");
  const lie = asTheyLie(root, slug);
  if (seen !== undefined && seen !== lie) throw new Error("something in this post was changed while its files were made, so they were not kept. Make them again");
  return lie;
};

const main = async () => {
  const [slug, word, seen, ...more] = process.argv.slice(2);
  if (!slug || !word || !isAs(word) || more.length) throw new Error("usage: approved.ts <slug> as=<print> [seen]");
  console.log(await stillApproved(".", slug, word, seen));
};
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => {
    console.error(`FAIL  ${e.message}`);
    process.exit(1);
  });
