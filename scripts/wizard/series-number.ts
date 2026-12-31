// The number a post has in its series. It is drawn in the frame of every scene, and said nowhere else.
import type { Story } from "../../src/story/schema";
import { slugsIn } from "../app-data";
import { loadStory, saveStory, versionIn, wizardKind } from "./files";
import { losesNotes } from "./stands";
import { Refused } from "./types";

const MOST = 9999;
// The other posts with the same number in the same series. That may be meant, so it is only said.
export const sameNumber = async (root: string, slug: string, series: NonNullable<Story["series"]>): Promise<string[]> => {
  const all = await Promise.all(slugsIn(root).filter((s) => s !== slug).map(async (s) => {
    try {
      const has = wizardKind(root, s) === "story" ? (await loadStory(root, s)).series : undefined;
      return has?.name === series.name && has.number === series.number ? [s] : [];
    } catch {
      return []; // its own page says what is wrong with it
    }
  }));
  return all.flat();
};
export const LOST = "The file of the script was changed by hand. It is written afresh, so notes in it are lost; the old one is kept in .cache/mcp.";
export const loses = (root: string, slug: string) => losesNotes(root, slug, "story.ts");
export const changeNumber = async (root: string, slug: string, given: unknown): Promise<boolean> => {
  const was = versionIn(root, slug, "story.ts"), story = wizardKind(root, slug) === "story" ? await loadStory(root, slug) : undefined, said = typeof given === "string" ? given.trim() : "", number = /^\d+$/.test(said) ? Number(said) : 0;
  if (!story?.series) throw new Refused("This post is in no series");
  if (number < 1 || number > MOST) throw new Refused("A number is 1, 2, 3 and so on");
  if (number === story.series.number) return false;
  saveStory(root, slug, { ...story, series: { ...story.series, number } }, was);
  return true;
};
