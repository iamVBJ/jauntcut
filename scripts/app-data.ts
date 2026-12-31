// What the screen shows, worked out each time from the files and what is remembered, like `npm run status`.
// How it looks is in app-pages.ts. `memory`, at the end of each: the one that is open already, if one is.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { isFresh } from "../src/story/sound";
import { ALTS, hasPhotos } from "./alts";
import { checkCarousel } from "./carousel-rules";
import { type Idea, rankIdeas } from "./idea-rules";
import { type Kind, SLUG } from "./mcp-files";
import type { Memory } from "./memory";
import { asListed, listDays, listOf, withMemory } from "./move-in";
import { dayOf, DRAWN_FROM, kindIn, newest, type Step, stepOf, voiceOn } from "./next-step";
import { readyToPack } from "./pack";
import { changedSince, hasPassed } from "./post-files";
import type { HandPost } from "./post-rules";
import { learn, standings } from "./result-rules";
import { readResults } from "./results";
import { checkScript, readingOf, undatedSays } from "./script-rules";
import { list, readJson } from "./topic-files";
import { stateOf } from "./wizard/state";
import type { Approvable, Look } from "./wizard/types";

export type Picture = { n: number; file: string; made: number }; // n: its line or slide. made: when, so that one drawn again is told apart
// video: when it was made. older: what of the post changed since then, so none if it is of the post as it is.
// look: only where the files or the wizard tell. count: its lines or slides. todo: what the wizard needs approved next, or "files" once all is.
export type Card = Omit<Step, "phase"> & { slug: string; phase: Step["phase"] | "unread"; title: string; words?: string; pictures: Picture[]; video?: number; older: string[]; look?: Look; count?: number; todo?: Approvable | "files" };
export type Fix = { about: "Words" | "Pictures" | "Slides"; at?: number; text: string }; // at: which line or slide
export type Stage = { name: string; state: "done" | "fix" | "open"; says: string };
export type Hand = { caption: string; alts: string[]; packed: boolean; freshUntil?: string; undated?: number; title?: string };
export type Detail = { card: Card; steps: Stage[]; fixes: Fix[]; hand?: Hand; video: boolean };

const things = (n: number) => `${n} thing${n === 1 ? "" : "s"} to fix`;
// The time in the address makes a changed file be read again.
const load = async <T,>(root: string, slug: string, file: string): Promise<T> => {
  const path = resolve(root, "topics", slug, file);
  return (await import(`${pathToFileURL(path).href}?${statSync(path).mtimeMs}`)) as T;
};

// The stills of a story or the slides of a carousel, in order, as they were last drawn.
export const picturesOf = (root: string, slug: string, kind: Kind | undefined): Picture[] => {
  const dir = kind === "carousel" ? `out/carousels/${slug}` : `out/stories/${slug}`;
  if (kind !== "carousel" && kind !== "story") return [];
  return list(join(root, dir)).filter((f) => /^\d+\.(png|jpg)$/.test(f)).flatMap((f) => {
    const made = statSync(join(root, dir, f), { throwIfNoEntry: false })?.mtimeMs; // none: a link to what is gone
    return made === undefined ? [] : [{ n: parseInt(f), file: join(dir, f), made }];
  }).sort((a, b) => a.n - b.n);
};
export const videoOf = (slug: string) => join("out", "instagram", `${slug}.mp4`);

const cardOf = async (slug: string, root: string, now: Date, memory?: Memory): Promise<Card> => {
  const kind = kindIn(join(root, "topics", slug)), pictures = picturesOf(root, slug, kind), video = kind === "carousel" ? undefined : statSync(join(root, videoOf(slug)), { throwIfNoEntry: false })?.mtimeMs;
  const older = kind && video !== undefined ? changedSince(root, slug, kind, videoOf(slug)) : [], has = (f: string) => existsSync(join(root, "topics", slug, f)), made = kind === "story" || kind === "carousel";
  const look = made ? (memory?.post(slug)?.look ?? (has("photos.json") ? "photos" : has(kind === "story" ? "scenes.tsx" : "slides.tsx") ? "drawn" : undefined)) : undefined;
  let said: Story | Carousel | undefined;
  try {
    said = kind === "story" ? (await load<{ story: Story }>(root, slug, "story.ts")).story : kind === "carousel" ? (await load<{ carousel: Carousel }>(root, slug, "carousel.ts")).carousel : undefined;
    const step = await stepOf(slug, root, now, memory);
    const words = said && ("lines" in said ? said.lines[0]?.caption : Object.values(said.slides[0]?.words ?? {}).join(" "));
    const count = said && ("lines" in said ? said.lines : said.slides).length;
    // A line that was cut leaves its still behind.
    const todo = made && memory ? await stateOf(memory, root, slug).then((s) => s.next ?? "files", () => undefined) : undefined;
    return { slug, ...step, title: said?.title?.trim() || slug, words, pictures: pictures.filter((p) => count === undefined || p.n <= count), video, older, look, count, todo };
  } catch (e) {
    return { slug, kind, phase: "unread", title: said?.title?.trim() || slug, stage: `can't be read: ${(e as Error).message.split("\n").find((l) => l.trim()) ?? "no reason given"}`, next: "", notes: [], pictures, video, older, look };
  }
};

export const slugsIn = (root: string) => (existsSync(join(root, "topics")) ? readdirSync(join(root, "topics"), { withFileTypes: true }) : []).filter((d) => d.isDirectory() && SLUG.test(d.name)).map((d) => d.name).sort();
export const cards = (root: string, now: Date, memory?: Memory) => Promise.all(slugsIn(root).map((s) => cardOf(s, root, now, memory)));
export const filedIn = (root: string) => list(join(root, "posted")).filter((s) => SLUG.test(s)).sort();

const seconds = (to: number) => `${Math.round(to)} seconds`;

export const detail = async (slug: string, root: string, now: Date, memory?: Memory): Promise<Detail> => {
  const card = await cardOf(slug, root, now, memory), { kind, pictures } = card;
  const has = (f: string) => existsSync(join(root, f)), mine = (f: string) => join("topics", slug, f);
  const video = card.video !== undefined;
  if (card.phase === "unread" || !kind) return { card, steps: [], fixes: [], video };

  const post: HandPost = has(mine("post.ts")) ? ((await load<{ post?: HandPost }>(root, slug, "post.ts")).post ?? {}) : {};
  const steps: Stage[] = [], fixes: Fix[] = [];
  const step = (name: string, state: Stage["state"], says: string) => void steps.push({ name, state, says });
  const film = () => {
    if (!video) return step("Video", "open", "Not made yet");
    if (card.older.length) return step("Video", "open", "Made before the last changes");
    return hasPassed(root, slug) ? step("Video", "done", "Made, and passed its last check") : step("Video", "open", "Made, but it has not passed its last check");
  };
  const caption = () => (post.caption?.trim() ? step("Caption", "done", "Written") : step("Caption", "open", "Not written yet"));

  if (kind === "story") {
    const { story: s } = await load<{ story: Story }>(root, slug, "story.ts");
    const { voice, recorded } = voiceOn(root, slug, s), dir = `out/stories/${slug}`, { undated } = readingOf(s, dayOf(now));
    const words = s.lines.length ? checkScript(s, dayOf(now)).problems : [];
    fixes.push(...words.map((text): Fix => ({ about: "Words", at: Number(/^line (\d+)/.exec(text)?.[1]) || undefined, text })));
    if (!s.lines.length) step("Words", "open", "Not written yet");
    else if (words.length) step("Words", "fix", `${things(words.length)}${recorded ? ", though the voice is recorded" : ""}`);
    else step("Words", "done", [`${s.lines.length} lines`, ...(undated.length ? [undatedSays(undated.length)] : [])].join(". "));

    const from = [...DRAWN_FROM, "voice.json"].map(mine);
    const failed = newest(root, `${dir}/failed.txt`, from) ? readFileSync(join(root, dir, "failed.txt"), "utf8").split("\n").filter(Boolean) : [];
    fixes.push(...failed.map((line): Fix => {
      const [, n, text] = /^(\d+)\. (.*)$/.exec(line) ?? [];
      return { about: "Pictures", at: n ? Number(n) : undefined, text: text ?? line };
    }));
    if (!has(mine("scenes.tsx"))) step("Pictures", "open", "Not designed yet");
    else if (failed.length) step("Pictures", "fix", things(failed.length));
    else if (newest(root, `${dir}/checked.txt`, from)) step("Pictures", "done", "Drawn and passed");
    else step("Pictures", "open", pictures.length ? "Not passed since the last change" : "Not drawn yet");

    if (recorded) step("Voice", "done", `Recorded, ${seconds(voice!.lines.at(-1)?.to ?? 0)}`);
    else step("Voice", voice ? "fix" : "open", voice ? "Recorded for other words, or by another speaker" : "Not recorded yet");
    if (!s.sound) step("Sound", "open", "None asked for");
    else if (recorded && has(mine("sound.json")) && isFresh(readJson(join(root, mine("sound.json"))), s.sound, voice!.lines)) step("Sound", "done", "Mixed");
    else step("Sound", "open", "Not mixed yet");
    film();
    caption();
  } else if (kind === "carousel") {
    const { carousel: c } = await load<{ carousel: Carousel }>(root, slug, "carousel.ts");
    const words = c.slides.length ? checkCarousel(c, dayOf(now), hasPhotos(root, slug, memory?.post(slug)?.look) ? "apart" : "asked").problems : [];
    fixes.push(...words.map((text): Fix => ({ about: "Words", at: Number(/^slide (\d+)/.exec(text)?.[1]) || undefined, text })));
    if (!c.slides.length) step("Words", "open", "Not written yet");
    else if (words.length) step("Words", "fix", things(words.length));
    else step("Words", "done", `${c.slides.length} slides and a caption`);
    const first = `out/carousels/${slug}/1.jpg`;
    if (!has(mine("slides.tsx"))) step("Slides", "open", "Not designed yet");
    else if (!has(first)) step("Slides", "open", "Not exported yet");
    else if (changedSince(root, slug, kind, first).length) step("Slides", "open", "Exported before the last changes");
    else step("Slides", "done", "Exported");
  } else {
    const { reel } = await load<{ reel: { clips: unknown[] } }>(root, slug, "reel.ts"), raw = list(join(root, mine("raw"))).filter((f) => !f.startsWith(".")).length;
    step("Footage", raw ? "done" : "open", raw ? `${raw} file${raw === 1 ? "" : "s"}` : "None yet");
    step("Clips", reel.clips.length ? "done" : "open", reel.clips.length ? `${reel.clips.length} chosen` : "None chosen yet");
    film();
    caption();
  }
  step("Post it", card.phase === "out" ? "done" : "open", card.phase === "out" ? card.stage[0].toUpperCase() + card.stage.slice(1) : card.phase === "ready" ? "Ready for you" : "Not ready yet");

  if (card.phase !== "ready") return { card, steps, fixes, video };
  const { r, freshUntil, undated } = await readyToPack(slug, root, now);
  return { card, steps, fixes, video, hand: { caption: r.caption, alts: r.media.flatMap((m) => m.alt ?? []), packed: newest(root, `out/packs/${slug}/steps.html`, [kind === "carousel" ? `out/carousels/${slug}/1.jpg` : videoOf(slug), mine("post.ts"), mine(ALTS)]), freshUntil, undated, title: r.youtube?.title } };
};

// ---- ideas ----
export type IdeaList = { date: string; dates: string[]; newest: boolean; ideas: { number: number; idea: Idea }[] };
export const learnedFrom = (root: string, now?: Date, memory?: Memory) => learn(standings(readResults(root, now, memory)).posts, "kind");
// A list of ideas, best first and numbered the way `npm run ideas -- start` takes them. The newest, or the one of a day.
export const ideaList = (root: string, date?: string, now = new Date(), memory?: Memory): IdeaList | undefined => withMemory(root, now, memory, (m) => {
  const dates = m ? listDays(m) : [], day = date ?? dates[0];
  if (!m || !day || !dates.includes(day)) return undefined;
  const points = Object.fromEntries(learnedFrom(root, now, m).map((k) => [k.name, k.points]));
  return { date: day, dates, newest: day === dates[0], ideas: rankIdeas(listOf(m, day).map(asListed), points).map((idea, i) => ({ number: i + 1, idea })) };
});
// For the page with the posts: it is shown whatever is wrong with the ideas, and says what that is.
export const ideasOrWhy = (root: string, now: Date, memory?: Memory): IdeaList | { why: string } | undefined => {
  try {
    return ideaList(root, undefined, now, memory);
  } catch (e) {
    return { why: (e as Error).message };
  }
};
