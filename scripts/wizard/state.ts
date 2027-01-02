// How far a post is in the wizard. An approval holds a print of what was approved: once that changes, by
// any route, the approval no longer counts, and neither do those after it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ALTS } from "../alts";
import type { Memory } from "../memory";
import { versionOf } from "../mcp-files";
import { drawnFrom, isFile, nameless, unsureOf } from "./drawn-from";
import { loadCarousel, loadStory, topicDir, wizardKind } from "./files";
import { styleOf } from "./style-keep";
import { type Approvable, type Look, Refused, type StepName, withPhotos } from "./types";

export type State = {
  slug: string; kind: "story" | "carousel"; look: Look;
  order: Approvable[]; // what this post needs approved, in order
  approved: Approvable[]; // those that still count
  next: Approvable | undefined; // the first that is missing. None: only Finish is left
  prints: Record<Approvable, string>; // of each as it is now
  steps: StepName[]; // the pages of this post, without those before it had a folder
  at: StepName; // the one it is at: of the first approval that is missing, or Finish
  open: StepName[]; // those that can be opened
};
const NAMED: Record<Approvable, string> = { words: "text", photos: "photos", look: "design", voice: "voice" }; // as they are shown
const STEP_OF: Record<Approvable, StepName> = { words: "words", photos: "look", look: "look", voice: "voice" };
export const lookOf = (memory: Memory, root: string, slug: string): Look => memory.post(slug)?.look ?? (existsSync(join(root, "topics", slug, "photos.json")) ? (styleOf(root, slug)?.style.pictures === "both" ? "both" : "photos") : "drawn");

// The idea a post was started from. Of a post from before that was noted, it is the one that was used and has the same title.
export const ideaOf = async (memory: Memory, root: string, slug: string): Promise<number | undefined> => {
  const noted = memory.post(slug)?.idea;
  if (noted !== undefined) return noted;
  const { title } = wizardKind(root, slug) === "story" ? await loadStory(root, slug) : await loadCarousel(root, slug), name = title?.trim();
  const same = name ? memory.ideas().filter((k) => k.state === "made" && typeof k.idea?.title === "string" && k.idea.title.trim() === name) : [];
  return same.length === 1 ? same[0].id : undefined;
};

const prints = async (root: string, slug: string, kind: "story" | "carousel"): Promise<Record<Approvable, string>> => {
  const dir = topicDir(root, slug), read = (...f: string[]) => (isFile(join(...f)) ? readFileSync(join(...f), "utf8") : "");
  const print = (...parts: unknown[]) => versionOf(JSON.stringify(parts, (_, v) => (typeof v === "string" ? nameless(slug, `"${v}"`).slice(1, -1) : v)));
  const onFile = read(dir, "photos.json"), { photos: pictures, rest, heard } = drawnFrom(root, slug, listedIn(onFile));
  if (kind === "carousel") {
    const { map, slug: _, ...said } = await loadCarousel(root, slug);
    const words = print(said), photos = print(words, onFile, pictures), alts = onFile ? read(dir, ALTS) : ""; // what the pictures show, where that was written from them
    const look = print(photos, map ?? null, read(dir, "slides.tsx"), rest, ...(alts ? [alts] : []));
    return { words, photos, look, voice: look };
  }
  // Countries on a map belong to the design, as the map does.
  // The number in its series is drawn in the frame and is no word of the script: another one asks for the look again.
  const { map, borders, voice, sound, series, slug: _, ...said } = await loadStory(root, slug);
  const words = print(said), photos = print(words, onFile, pictures), look = print(photos, map ?? null, read(dir, "scenes.tsx"), rest, ...(series ? [series] : []), ...(borders ? [borders] : []));
  return { words, photos, look, voice: print(look, voice, sound ?? null, read(dir, "voice.json"), read(dir, "sound.json"), heard) };
};
const listedIn = (photos: string): string[] => {
  try {
    return Object.keys((JSON.parse(photos) as object | null) ?? {});
  } catch {
    return []; // the text itself is in the print
  }
};
// Of all of a post at once: what the last approval stands for.
export const printOf = async (root: string, slug: string) => (await prints(root, slug, wizardKind(root, slug))).voice;
export const stateOf = async (memory: Memory, root: string, slug: string): Promise<State> => {
  const kind = wizardKind(root, slug), look = lookOf(memory, root, slug), now = await prints(root, slug, kind);
  const order: Approvable[] = ["words", ...(withPhotos(look) ? ["photos" as const] : []), "look", ...(kind === "story" ? ["voice" as const] : [])];
  const missing = order.findIndex((a) => memory.approval(slug, a)?.print !== now[a]);
  const approved = missing < 0 ? order : order.slice(0, missing), next = missing < 0 ? undefined : order[missing];
  const steps: StepName[] = ["words", "look", ...(kind === "story" ? ["voice" as const, "preview" as const] : []), "finish"], at = next ? STEP_OF[next] : "finish";
  // Where a post plays nothing is approved by looking. So that page is open as soon as there is a design, whatever is approved.
  const plays = isFile(join(topicDir(root, slug), kind === "story" ? "scenes.tsx" : "slides.tsx"));
  return { slug, kind, look, order, approved, next, prints: now, steps, at, open: steps.filter((s, i) => i <= steps.indexOf(at) && s !== "preview" || (plays && s === (kind === "story" ? "preview" : "look"))) };
};
// Approves the step as it was shown. `print` comes from the page, so a change made since is not approved unseen.
export const approve = async (memory: Memory, root: string, slug: string, step: Approvable, print: string, now: Date) => {
  const unsure = step === "words" ? [] : unsureOf(root, slug);
  if (unsure.length) throw new Refused(unsure.join(". "));
  const s = await stateOf(memory, root, slug), at = s.order.indexOf(step);
  if (at < 0) throw new Error(`${step} is not a step of this post`);
  if (at > s.approved.length) throw new Refused(`Approve the ${NAMED[s.next!]} first`);
  if (s.prints[step] !== print) throw new Refused("This changed after you opened the page. Reload it, check it and approve again");
  memory.approve(slug, step, print, now);
};
