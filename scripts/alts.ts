// What each picture of a carousel shows, for people who can't see it. In a drawn post that stands with the slide, in
// carousel.ts, and is written with its words. In one with real photos nobody can say it before the photos are chosen,
// so it is written from the finished slides, in topics/<post>/alts.json: by slide, with a print of the very picture it
// was written from. A post made before there was such a file still goes by what stands in carousel.ts.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Carousel } from "../src/carousel/schema";
import { languageProblems } from "../src/language";
import { checkCarousel } from "./carousel-rules";

export const ALTS = "alts.json";
const KEPT = z.record(z.string().regex(/^[1-9]\d*$/), z.object({ text: z.string(), of: z.string() }));
export type Alts = z.infer<typeof KEPT>;
// `look`: what the memory says of the post, which knows it before the first photo is there.
export const hasPhotos = (root: string, slug: string, look?: "drawn" | "photos" | "both") => (look ? look !== "drawn" : existsSync(join(root, "topics", slug, "photos.json")));
export const altsOf = (root: string, slug: string): Alts | undefined => {
  const file = join(root, "topics", slug, ALTS);
  if (!existsSync(file)) return undefined;
  const read = KEPT.safeParse(JSON.parse(readFileSync(file, "utf8")));
  if (!read.success) throw new Error(`topics/${slug}/${ALTS} can't be read: it was changed by hand`);
  return read.data;
};
// The post with the descriptions that go out with it. One that is missing is empty, and is refused like any other.
export const described = (root: string, slug: string, c: Carousel): Carousel => {
  const alts = hasPhotos(root, slug) ? altsOf(root, slug) : undefined;
  return alts ? { ...c, slides: c.slides.map((s, i) => ({ ...s, alt: alts[i + 1]?.text ?? s.alt ?? "" })) } : c;
};
// What is missing or was written from another picture. `print` gives the one of a slide as it is now, if it is known.
const NONE = "no description of its picture yet", OTHER = "its description was written from another picture";
export const altsMissing = (root: string, slug: string, c: Carousel, print?: (n: number) => string | undefined): string[] => {
  const alts = altsOf(root, slug);
  return described(root, slug, c).slides.flatMap((s, i) => {
    const now = print?.(i + 1);
    return !s.alt?.trim() ? [`slide ${i + 1}: ${NONE}`] : alts && now !== undefined && alts[i + 1]?.of !== now ? [`slide ${i + 1}: ${OTHER}`] : [];
  });
};
// What is wrong with a description by itself, by the rules every description goes by. No number that has no source.
export const LONGEST_ALT = 300; // letters: one plain sentence
export const altProblems = (c: Carousel, n: number, text: string, today: string): string[] => {
  const wrong = (alt: string) => checkCarousel({ ...c, slides: c.slides.map((s, i) => ({ ...s, alt: i === n - 1 ? alt : "a picture" })) }, today).problems.filter((p) => p.startsWith(`slide ${n}: `)), before = wrong("a picture");
  return [...wrong(text).filter((p) => !before.includes(p)), ...languageProblems([text], c.language).map((p) => `slide ${n}: ${p}`), ...(text.length > LONGEST_ALT ? [`slide ${n}: the description is ${text.length} letters, ${LONGEST_ALT} at most`] : [])];
};

// ---- faults that no drawing can put right ----
export const tooLong = (letters: number, most: number) => `the caption is ${letters} letters with its photo credits, ${most} at most`;
// They are told in the same list as the rest, and whoever draws again for them draws for nothing.
export const notOfTheDrawing = (fault: string) => /^the caption is \d+ letters with its photo credits, /.test(fault) || [NONE, OTHER].some((f) => fault.replace(/^slide \d+: /, "") === f);
