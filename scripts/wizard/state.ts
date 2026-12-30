// How far a post is in the wizard. An approval holds a print of what was approved: once that changes, by
// any route, the approval no longer counts, and neither do those after it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ALTS } from "../alts";
import type { Memory } from "../memory";
import { versionOf } from "../mcp-files";
import { drawnFrom, isFile, nameless, unsureOf } from "./drawn-from";
import { loadCarousel, loadStory, topicDir, wizardKind } from "./files";
import type { Approvable, Look, StepName } from "./types";

export type State = {
  slug: string; kind: "story" | "carousel"; look: Look;
  order: Approvable[]; // what this post needs approved, in order
  approved: Approvable[]; // those that still count
  next: Approvable | undefined; // the first that is missing. None: only Finish is left
  prints: Record<Approvable, string>; // of each as it is now
  steps: StepName[]; // the pages of this post, without idea and format
  open: StepName[]; // those that can be opened
};
const STEP_OF: Record<Approvable, StepName> = { words: "words", photos: "look", look: "look", voice: "voice" };
export const lookOf = (memory: Memory, root: string, slug: string): Look => memory.post(slug)?.look ?? (existsSync(join(root, "topics", slug, "photos.json")) ? "photos" : "drawn");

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
  const { map, voice, sound, slug: _, ...said } = await loadStory(root, slug);
  const words = print(said), photos = print(words, onFile, pictures), look = print(photos, map ?? null, read(dir, "scenes.tsx"), rest);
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
  const order: Approvable[] = ["words", ...(look === "photos" ? ["photos" as const] : []), "look", ...(kind === "story" ? ["voice" as const] : [])];
  const missing = order.findIndex((a) => memory.approval(slug, a)?.print !== now[a]);
  const approved = missing < 0 ? order : order.slice(0, missing), next = missing < 0 ? undefined : order[missing];
  const steps: StepName[] = ["words", "look", ...(kind === "story" ? ["voice" as const] : []), "finish"];
  return { slug, kind, look, order, approved, next, prints: now, steps, open: steps.slice(0, steps.indexOf(next ? STEP_OF[next] : "finish") + 1) };
};
// Approves the step as it was shown. `print` comes from the page, so a change made since is not approved unseen.
export const approve = async (memory: Memory, root: string, slug: string, step: Approvable, print: string, now: Date) => {
  const unsure = step === "words" ? [] : unsureOf(root, slug);
  if (unsure.length) throw new Error(unsure.join(". "));
  const s = await stateOf(memory, root, slug), at = s.order.indexOf(step);
  if (at < 0) throw new Error(`${step} is not a step of this post`);
  if (at > s.approved.length) throw new Error(`${s.next} has to be approved first`);
  if (s.prints[step] !== print) throw new Error("It has changed since this page was loaded: look at it again, then approve");
  memory.approve(slug, step, print, now);
};
