// Archiving, restoring and deleting a post, from the page with all posts and from its own. The files: ../filing.ts.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { slugsIn } from "../app-data";
import { forgetConversations } from "../assistant";
import { Afterwards, bringBack, deletePost, fileAway, listAnew } from "../filing";
import { usedBy, usedByFiled } from "../topic-files";
import { loadStory } from "./files";
import { refuseIfUsed } from "./start-post";
import { namedIn, POST } from "./style-form";
import { recordingNow } from "./takes";
import { type Action, type Body, type Ctx, Refused, type StepModule, text } from "./types";

// Only a folder that is there, by its exact name: so what is sent here never leads anywhere else.
const there = ({ root }: Ctx, b: Body): string => {
  const slug = text(b, "slug");
  if (!slugsIn(root).includes(slug)) throw new Refused("This post was archived or deleted. Reload the page");
  return slug;
};
const filed = ({ root }: Ctx, b: Body): string => {
  const slug = text(b, "slug");
  if (!slugsIn(root, "posted").includes(slug)) throw new Refused("This post was restored or deleted. Reload the page");
  return slug;
};
// `forGood`: archived ones that use its files count as well.
const free = ({ root, memory }: Ctx, slug: string, forGood = false) => {
  refuseIfUsed(memory, slug);
  if (recordingNow(root, slug)) throw new Refused("A recording for this post is still running. Wait until it is done, because it is paid for");
  const users = [...new Set([...usedBy(slug, root), ...(forGood ? usedByFiled(slug, root) : [])].map((f) => f.split("/")[1]))];
  if (users.length) throw new Refused(`${users.length === 1 ? "Another post uses" : "Other posts use"} files of this one and would break: ${users.join(", ")}`);
};
// What went wrong is said as it is. The lists of posts follow what the folders hold, however it went.
const or = <T>({ root }: Ctx, what: string, does: () => T): T | undefined => {
  try { return does(); } catch (e) {
    console.error(e);
    if (e instanceof Afterwards) return undefined; // it is done, and the person misses nothing
    throw new Refused(`The post could not be ${what}: ${(e as Error).message}`);
  } finally { listAnew(root); }
};
const remove: Action = async (ctx, b) => {
  const { root, memory } = ctx, away = b.filed === true, slug = away ? filed(ctx, b) : there(ctx, b), out = memory.posted().some((p) => p.post === slug);
  const series = away || out || !existsSync(join(root, "topics", slug, "story.ts")) ? undefined : await loadStory(root, slug).then((s) => s.series, () => undefined);
  free(ctx, slug, true);
  if (slugsIn(root, away ? "topics" : "posted").includes(slug)) throw new Refused("Two posts have the same folder name, one of them archived. Deleting one would lose what is remembered of the other, so neither can be deleted here");
  const jobs = memory.jobs({ slug }).map((j) => j.id);
  const left = or(ctx, "deleted", () => deletePost(root, slug, away, (move) => memory.together(() => {
    memory.forgetPost(slug);
    if (series) memory.giveBack(series); // the last number of a series is free again, unless the post is out with it
    move();
  })));
  // What the assistant was told and answered for it. Only once the post is gone: if that failed, its steps can still go on.
  const said = existsSync(join(root, away ? "posted" : "topics", slug)) ? [] : forgetConversations(root, jobs);
  const says = [...(left ? [`some of its files are locked. They are in ${left}`] : []), ...(said.length ? [`what was said to the assistant about it could not be. It is in ${said.join(" and ")}`] : [])];
  return { go: "/", ...(says.length ? { say: `Deleted, but ${says.join(", and ")}` } : {}) };
};
export const putAway: { actions: StepModule["actions"] } = {
  actions: {
    async archive(ctx, b) {
      const slug = there(ctx, b);
      free(ctx, slug);
      or(ctx, "archived", () => fileAway(ctx.root, slug));
      return { go: "/", say: "Archived. You find it at the end of this page" };
    },
    async restore(ctx, b) {
      const slug = filed(ctx, b);
      if (slugsIn(ctx.root).includes(slug)) throw new Refused("There is a newer post with the same folder name, so this one can’t be restored");
      const gone = or(ctx, "restored", () => bringBack(ctx.root, slug))?.gone ?? [];
      return { go: "/", say: gone.length ? `Restored, without what was no longer in its folder: ${gone.map((m) => m.from).join(", ")}` : "Restored" };
    },
    delete: remove,
    // Only what it is called here. Its files stay as they are, so a video that is made doesn't become out of date.
    async rename(ctx, b) {
      const slug = there(ctx, b), { name, says } = namedIn(b);
      if (!name) throw new Refused("Name is empty");
      for (const [what, v, most] of [["Name", name, POST.name], ["Short description", says, POST.says]] as const) if (v.length > most) throw new Refused(`${what} is over ${most} characters`);
      ctx.memory.namePost(slug, { name, says });
      return {};
    },
  },
};
