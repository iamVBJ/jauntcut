// Reads a post's words for the Words step, and puts new ones in: the file, the reasons of its lines without a
// source, and the photo searches. Used by the page when a person says yes, and by the job that writes an empty post.
import type { Carousel } from "../../src/carousel/schema";
import type { Story } from "../../src/story/schema";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { loadCarousel, loadPost, loadStory, saveCarousel, saveStory, versionIn, wizardKind } from "./files";
import { keepSearches, searchesOf } from "./searches";
import { lookOf } from "./state";
import { type JobRecord, type NoSource, Refused } from "./types";
import { type Alone, judge, putAll, putOne, RESULT, type Result, searchesIn, type StoredAll, type StoredOne, type Sweep, type Words } from "./words-shape";

export const FILE = { story: "story.ts", carousel: "carousel.ts" } as const;
export const loadWords = async ({ root, memory }: { root: string; memory: Memory }, slug: string): Promise<{ w: Words; version: string }> => {
  const kind = wizardKind(root, slug), version = versionIn(root, slug, FILE[kind]);
  if (!version) throw new Refused("The words of this post are not there any more");
  const w: Words = kind === "story" ? { kind, it: await loadStory(root, slug) } : { kind, it: await loadCarousel(root, slug), ...(lookOf(memory, root, slug) === "photos" ? { photos: true } : {}) };
  if (versionIn(root, slug, FILE[kind]) !== version) throw new Refused("The words are being changed right now: try again");
  return { w, version };
};
// News is read again each time, and so is anything with a last day.
export const isNews = async (memory: Memory, root: string, slug: string) => {
  const id = memory.post(slug)?.idea;
  return (id !== undefined && memory.idea(id)?.idea.kind === "news") || (await loadPost(root, slug)).goodUntil !== undefined;
};
export const urlsOf = (w: Words) => new Set((w.kind === "story" ? w.it.sources : w.it.facts).map((s) => s.url));

// ---- lines that stand on no page ----
export type Told = Alone & { why: string; agreed: boolean };
export const toldOf = (memory: Memory, slug: string, alone: Alone[]): Told[] => {
  const kept = new Map(memory.noSource(slug).map((l): [string, NoSource] => [l.text, l]));
  // What is agreed to is the words with their reason, so a reason that changed is asked about again.
  return alone.map((a) => {
    const had = kept.get(a.text), why = a.why ?? had?.why ?? "";
    return { ...a, why, agreed: !!had?.agreed && had.why === why };
  });
};
// ---- lines that say more than a page may ----
export type Swept = Sweep & { key: string; why: string; agreed: boolean };
// What is confirmed is the line, its sweeping words and what its pages say. Any of them changed, it is asked again.
export const sweptOf = (memory: Memory, slug: string, sweeping: Sweep[]): Swept[] => {
  const kept = new Map(memory.noSource(slug).map((l): [string, NoSource] => [l.text, l])), seen = new Set<string>();
  return sweeping.flatMap((s) => {
    const key = `${s.says.map((x) => `“${x}”`).join(", ")} in: ${s.text}`, had = kept.get(key);
    if (seen.has(key)) return [];
    seen.add(key);
    // A carousel's file holds no claims. One that another post noted later on the same page changes nothing here.
    const from = s.from.map(({ url, claim }) => {
      const known = claim === undefined ? memory.pagesRead(url).map((p) => p.claim) : [claim];
      return { url, claim: known.find((c) => had?.why.includes(`${url}: ${c}`)) ?? known[0] };
    }), why = from.map(({ url, claim }) => `${url}: ${claim ?? ""}`).join("\n");
    return [{ ...s, from, key, why, agreed: !!had?.agreed && had.why === why }];
  });
};
// The list as it is kept. Of the sweeping ones only those that were confirmed: the rest are worked out each time.
export const keepTold = (memory: Memory, slug: string, told: Why, swept: Swept[], yes: string[] = []) =>
  memory.keepNoSource(slug, [...told.map(({ text, why }) => ({ text, why })), ...swept.filter((s) => s.agreed || yes.includes(s.key)).map((s) => ({ text: s.key, why: s.why }))]);
export type Why = { text: string; why: string }[];
// Those the assistant still has to say something about. One that was there before without a reason is not its to explain.
export const unexplained = (memory: Memory, slug: string, alone: Alone[], given: Why, before: Alone[] = []): Alone[] => {
  const has = new Set([...given.map((g) => g.text), ...before.map((b) => b.text)]);
  return toldOf(memory, slug, alone).filter((a) => !a.why && !has.has(a.text));
};

// ---- a result of a job, put into the words as they are now ----
export const resultOf = (j: JobRecord): Result | undefined => {
  const r = RESULT.safeParse(j.result);
  return r.success ? r.data : undefined;
};
export type Offer = { next: Words; errors: string[]; whys: Why; searches?: StoredAll["searches"] | StoredOne["searches"] };
export const putIn = (w: Words, version: string, r: Exclude<Result, { cannot: string }>, printNow: (n: number) => string): Offer => {
  if (r.part === "one") {
    if (printNow(r.n) !== r.print) return { next: w, errors: ["It has changed since this was written, so ask for the change again"], whys: [] };
    return { ...putOne(w, r), whys: [...(r.given.noSource ?? []), ...(r.given.own ?? [])] };
  }
  if (r.version !== version) return { next: w, errors: ["The words have changed since this was written, so ask for it again"], whys: [] };
  return { ...putAll(w, r.given), whys: [...r.given.noSource, ...(r.given.own ?? [])] };
};

// Writes them. `version` is the file they were made from: changed since, by any route, it is not written over.
export const keepWords = (memory: Memory, root: string, slug: string, next: Words, { version, r, whys, now }: { version: string; r: Exclude<Result, { cannot: string }>; whys: Why; now: Date }) => {
  const { alone, sweeping } = judge(next, dayOf(now)), told = toldOf(memory, slug, alone), swept = sweptOf(memory, slug, sweeping), given = new Map(whys.map((x) => [x.text, x.why]));
  if (next.kind === "story") saveStory(root, slug, next.it as Story, version);
  else saveCarousel(root, slug, next.it as Carousel, version);
  keepTold(memory, slug, told.map((t) => ({ text: t.text, why: t.agreed || t.sort === "worked" ? t.why : (given.get(t.text) ?? t.why) })), swept);
  if (r.part === "all") keepSearches(root, slug, searchesIn(r.given));
  else if (r.n > 0 && r.given.searches?.length) keepSearches(root, slug, { ...searchesOf(root, slug), [r.n]: r.given.searches });
};
