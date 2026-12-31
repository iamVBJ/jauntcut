// Makes a post's folder from an idea, or none at all: whatever goes wrong, nothing half made is left.
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { day as dayNumber } from "../../src/carousel/words";
import type { Language } from "../../src/language";
import type { Series } from "../../src/story/series";
import type { Memory } from "../memory";
import { startTopic } from "../start-topic";
import { isDeck } from "../styles";
import { loadCarousel, loadPost, loadStory, saveCarousel, savePost, saveStory, topicDir, wizardKind } from "./files";
import { keepPicked, type Picked } from "./directions-plan";
import { freeName, shortName } from "./short-name";
import { keepStyle, type PostStyle } from "./style-keep";
import { type Ctx, type KeptIdea, type Look, Refused } from "./types";

// series: the one of the memory the post goes into, which gives it its number.
export type Format = { kind: "story" | "carousel"; look: Look; language: Language | "en"; style?: PostStyle; series?: number };
const DESIGN = { story: "scenes.tsx", carousel: "slides.tsx" };

// What of it is settled. The opening line and the questions an idea brings along are not its words yet.
export const settled = async (memory: Memory, root: string, slug: string) => {
  const kind = wizardKind(root, slug), dir = topicDir(root, slug), design = existsSync(join(dir, DESIGN[kind]));
  const said = kind === "story" ? await loadStory(root, slug) : await loadCarousel(root, slug);
  const words = "lines" in said ? said.lines.length > 1 || (said.questions ?? []).some((q) => "leftOpen" in q || q.answer.trim()) || existsSync(join(dir, "voice.json")) : said.slides.length > 1 || !!said.caption.trim();
  return { kind, language: said.language ?? ("en" as const), words: words || design || !!memory.approval(slug, "words"), design };
};
export const refuseIfUsed = (memory: Memory, slug: string) => {
  if (memory.jobs({ slug, states: ["waiting", "going", "paused"] })[0]) throw new Refused("A job is working on this post. Wait for it, or stop it first");
  if (memory.usedBy(slug)) throw new Refused("A connected app is working on this post. Wait for it, or stop it there first");
};

// `was`: the series it was in before it was started over. In the same one it keeps its number.
const build = async ({ root, memory, now }: Ctx, k: KeptIdea, slug: string, { kind, look, language, style, series }: Format, picked?: Picked, was?: Series) => {
  if (kind === "carousel" && series !== undefined) throw new Refused("A series is made of videos, not of carousels");
  if (style && isDeck(style.style) !== (kind === "carousel")) throw new Refused(`${style.style.name} is a style for ${isDeck(style.style) ? "carousels" : "videos"}`);
  if (look !== (style?.style.pictures ?? (look === "both" ? undefined : look))) throw new Refused("Photos and drawings come together only in a style that asks for both");
  const dir = join(root, "topics", slug), { language: _, ...idea } = k.idea;
  mkdirSync(dirname(dir), { recursive: true });
  mkdirSync(dir); // fails if it is there, so what is cleared away below is always ours
  try {
    let last = () => {}; // what takes a number, which nobody can give back: so it comes when nothing else can fail
    await startTopic(slug, kind, { idea: { ...idea, ...(language === "en" ? {} : { language }) } as KeptIdea["idea"], list: k.list }, root);
    if (kind === "story") {
      const { voice: __, language: ___, ...s } = await loadStory(root, slug);
      // With no narrator chosen it names none, so that nothing can be recorded by the wrong one.
      const story = { ...s, ...(language === "en" ? {} : { language }), voice: memory.choices().narrators[language] ?? { id: "", name: "" }, ...(style && !isDeck(style.style) ? { seconds: style.style.seconds } : {}) };
      saveStory(root, slug, story);
      if (series !== undefined) last = () => {
        const it = memory.series().find((x) => x.id === series);
        saveStory(root, slug, { ...story, series: { name: it?.name ?? "", number: it && was?.name === it.name ? was.number : memory.takeNumber(series) } });
      };
    } else {
      const c = await loadCarousel(root, slug), sort = picked?.plan.sort;
      saveCarousel(root, slug, sort ? { ...c, type: sort === "trip" ? "itinerary" : "tips" } : c);
    }
    if (style) keepStyle(root, slug, style);
    if (picked) keepPicked(root, slug, picked);
    if (existsSync(join(dir, "post.ts"))) savePost(root, slug, await loadPost(root, slug));
    memory.together(() => {
      memory.keepPost({ slug, idea: k.id, look, started: now.toISOString() });
      memory.choose({ style: undefined }); // "Use it" on the Styles page was for the next post, and this is it
      last();
    });
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
};
const nameFor = (ctx: Ctx, { idea }: KeptIdea) => freeName(ctx.memory, ctx.root, shortName(idea.title, idea.place, idea.hook));

// News carries its last day with it, whatever it becomes.
const noNewsWithoutDay = ({ idea }: KeptIdea) => {
  if (idea.kind === "news" && dayNumber(idea.now.date ?? "") === undefined) throw new Refused("This news idea has no day to post it by. Look into it again first");
};
export const startPost = async (ctx: Ctx, k: KeptIdea, f: Format, picked?: Picked): Promise<string> => {
  noNewsWithoutDay(k);
  const slug = nameFor(ctx, k);
  await build(ctx, k, slug, f, picked);
  return slug;
};

// Starts it over from another direction, in another format, or from another idea, which gives it another name. Only before it has words.
export const restartPost = async (ctx: Ctx, slug: string, k: KeptIdea, f: Format, picked?: Picked): Promise<string> => {
  const { root, memory, now } = ctx, dir = topicDir(root, slug), was = memory.post(slug);
  refuseIfUsed(memory, slug);
  if ((await settled(memory, root, slug)).words) throw new Refused("This post has words already, so its idea, kind and language stay as they are");
  noNewsWithoutDay(k);
  const before = wizardKind(root, slug) === "story" ? (await loadStory(root, slug)).series : undefined;
  const to = was?.idea === k.id ? slug : nameFor(ctx, k), kept = join(root, ".cache", "mcp", slug);
  mkdirSync(kept, { recursive: true });
  const aside = join(mkdtempSync(join(kept, `${now.toISOString().replace(/[:.]/g, "-")}-`)), "before");
  renameSync(dir, aside);
  try {
    await build(ctx, k, to, f, picked, before);
  } catch (e) {
    renameSync(aside, dir);
    throw e;
  }
  const after = before && wizardKind(root, to) === "story" ? (await loadStory(root, to)).series : undefined;
  memory.together(() => {
    if (before && after?.name !== before.name) memory.giveBack(before);
    if (to !== slug) {
      memory.renamePost(slug, to);
      memory.keepPost({ slug: to, idea: k.id, look: f.look, started: now.toISOString() });
      // Its old idea goes back to the list, unless something else was made from it.
      if (was?.idea !== undefined && !memory.idea(was.idea)?.posts.length) memory.setIdea(was.idea, "suggested");
    }
    // Words proposed for how it was before are no answer for how it is now.
    for (const j of memory.jobs({ slug: to, states: ["done", "failed", "stopped"] })) if (!j.settled) memory.changeJob(j.id, { settled: true });
  });
  return to;
};
