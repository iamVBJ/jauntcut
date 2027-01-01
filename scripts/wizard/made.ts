// What was made: every post there is, with the style and the series it was told in, for the pages of both. Newest first.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MAIN } from "../mcp-files";
import { slugsIn } from "../app-data";
import { FIRST } from "../styles-first";
import { loadCarousel, loadStory, wizardKind } from "./files";
import { styleOf } from "./style-keep";
import { type Ctx, Refused } from "./types";

// style: the id of the one it has a copy of. broken: that copy can't be read.
export type Made = { slug: string; title: string; style?: string; broken?: boolean; series?: { name: string; number: number } };
export const postsMade = async ({ root, memory }: Pick<Ctx, "root" | "memory">): Promise<Made[]> => {
  const all = await Promise.all(slugsIn(root).map(async (slug): Promise<Made & { started: string }> => {
    const one: Made & { started: string } = { slug, title: "Untitled post", started: memory.post(slug)?.started ?? "" };
    try {
      if (existsSync(join(root, "topics", slug, MAIN.story)) || existsSync(join(root, "topics", slug, MAIN.carousel))) {
        const p = wizardKind(root, slug) === "story" ? await loadStory(root, slug) : await loadCarousel(root, slug);
        if (p.title?.trim()) one.title = p.title.trim();
        if ("series" in p && p.series) one.series = p.series;
      }
      one.title = memory.named(slug)?.name ?? one.title;
    } catch { /* its own page says what is wrong with it */ }
    try {
      one.style = styleOf(root, slug)?.id;
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      one.broken = true;
    }
    return one;
  }));
  return all.sort((a, b) => b.started.localeCompare(a.started) || a.slug.localeCompare(b.slug)).map(({ started: _, ...p }) => p);
};
// The posts whose picture can stand for a style: those made in it, and last the one a built-in style was taken from.
export const shownBy = (id: string, made: Made[]): Made[] => {
  const seen = FIRST.find((f) => f.id === id)?.seen;
  return [...made.filter((p) => p.style === id), ...made.filter((p) => !!seen && p.slug === seen && p.style !== id)];
};
