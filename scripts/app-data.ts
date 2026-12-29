// What the screen shows, worked out from the files each time, like `npm run status`. It reads, and
// changes nothing. How it looks is in app-pages.ts.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { isFresh } from "../src/story/sound";
import { checkCarousel } from "./carousel-rules";
import { type Idea, rankIdeas } from "./idea-rules";
import { type Kind, SLUG } from "./mcp-files";
import { dayOf, DRAWN_FROM, kindIn, newest, type Step, stepOf, voiceOn } from "./next-step";
import { readyToPack } from "./pack";
import { changedSince, hasPassed } from "./post-files";
import type { HandPost } from "./post-rules";
import { learn, standings } from "./result-rules";
import { readResults } from "./results";
import { checkScript } from "./script-rules";
import { list, readJson } from "./topic-files";

export type Picture = { n: number; file: string; made: number }; // n: its line or slide. made: when, so that one drawn again is told apart
export type Card = Omit<Step, "phase"> & { slug: string; phase: Step["phase"] | "unread"; title: string; words?: string; pictures: Picture[]; video?: number };
export type Fix = { about: "Words" | "Pictures" | "Slides"; at?: number; text: string }; // at: which line or slide
export type Stage = { name: string; state: "done" | "fix" | "open"; says: string };
export type Hand = { caption: string; alts: string[]; packed: boolean; freshUntil?: string; title?: string };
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
  return list(join(root, dir)).filter((f) => /^\d+\.(png|jpg)$/.test(f)).map((f) => ({ n: parseInt(f), file: join(dir, f), made: statSync(join(root, dir, f)).mtimeMs })).sort((a, b) => a.n - b.n);
};
export const videoOf = (slug: string) => join("out", "instagram", `${slug}.mp4`);

const cardOf = async (slug: string, root: string, now: Date): Promise<Card> => {
  const kind = kindIn(join(root, "topics", slug)), pictures = picturesOf(root, slug, kind), video = statSync(join(root, videoOf(slug)), { throwIfNoEntry: false })?.mtimeMs;
  let said: Story | Carousel | undefined;
  try {
    said = kind === "story" ? (await load<{ story: Story }>(root, slug, "story.ts")).story : kind === "carousel" ? (await load<{ carousel: Carousel }>(root, slug, "carousel.ts")).carousel : undefined;
    const step = await stepOf(slug, root, now);
    const words = said && ("lines" in said ? said.lines[0]?.caption : Object.values(said.slides[0]?.words ?? {}).join(" "));
    const count = said && ("lines" in said ? said.lines : said.slides).length;
    // A line that was cut leaves its still behind.
    return { slug, ...step, title: said?.title?.trim() || slug, words, pictures: pictures.filter((p) => count === undefined || p.n <= count), video };
  } catch (e) {
    return { slug, kind, phase: "unread", title: said?.title?.trim() || slug, stage: `can't be read: ${(e as Error).message.split("\n").find((l) => l.trim()) ?? "no reason given"}`, next: "", notes: [], pictures, video };
  }
};

export const slugsIn = (root: string) => (existsSync(join(root, "topics")) ? readdirSync(join(root, "topics"), { withFileTypes: true }) : []).filter((d) => d.isDirectory() && SLUG.test(d.name)).map((d) => d.name).sort();
export const cards = (root: string, now: Date) => Promise.all(slugsIn(root).map((s) => cardOf(s, root, now)));
export const filedIn = (root: string) => list(join(root, "posted")).filter((s) => SLUG.test(s)).sort();

const seconds = (to: number) => `${Math.round(to)} seconds`;

export const detail = async (slug: string, root: string, now: Date): Promise<Detail> => {
  const card = await cardOf(slug, root, now), { kind, pictures } = card;
  const has = (f: string) => existsSync(join(root, f)), mine = (f: string) => join("topics", slug, f);
  const video = card.video !== undefined;
  if (card.phase === "unread" || !kind) return { card, steps: [], fixes: [], video };

  const post: HandPost = has(mine("post.ts")) ? ((await load<{ post?: HandPost }>(root, slug, "post.ts")).post ?? {}) : {};
  const steps: Stage[] = [], fixes: Fix[] = [];
  const step = (name: string, state: Stage["state"], says: string) => void steps.push({ name, state, says });
  const film = () => {
    if (!video) return step("Video", "open", "Not made yet");
    if (changedSince(root, slug, kind, videoOf(slug)).length) return step("Video", "open", "Made before the last changes");
    return hasPassed(root, slug) ? step("Video", "done", "Made, and passed its last check") : step("Video", "open", "Made, but it has not passed its last check");
  };
  const caption = () => (post.caption?.trim() ? step("Caption", "done", "Written") : step("Caption", "open", "Not written yet"));

  if (kind === "story") {
    const { story: s } = await load<{ story: Story }>(root, slug, "story.ts");
    const { voice, recorded } = voiceOn(root, slug, s), dir = `out/stories/${slug}`;
    const words = s.lines.length ? checkScript(s).problems : [];
    fixes.push(...words.map((text): Fix => ({ about: "Words", at: Number(/^line (\d+)/.exec(text)?.[1]) || undefined, text })));
    if (!s.lines.length) step("Words", "open", "Not written yet");
    else if (words.length) step("Words", "fix", `${things(words.length)}${recorded ? ", though the voice is recorded" : ""}`);
    else step("Words", "done", `${s.lines.length} lines`);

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
    const words = c.slides.length ? checkCarousel(c, dayOf(now)).problems : [];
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
  const { r, freshUntil } = await readyToPack(slug, root, now);
  return { card, steps, fixes, video, hand: { caption: r.caption, alts: r.media.flatMap((m) => m.alt ?? []), packed: newest(root, `out/packs/${slug}/steps.html`, [kind === "carousel" ? `out/carousels/${slug}/1.jpg` : videoOf(slug), mine("post.ts")]), freshUntil, title: r.youtube?.title } };
};

// ---- ideas ----
export type IdeaList = { date: string; dates: string[]; newest: boolean; ideas: { number: number; idea: Idea }[] };
export const learnedFrom = (root: string, now?: Date) => learn(standings(readResults(root, now)).posts, "kind");
const NEEDS = ["title", "hook", "now", "questions", "sources", "scores"] as const;
const readIdeas = (root: string, date: string): Idea[] => {
  const file = join(root, "ideas", date, "shortlist.json"), all = readJson<Partial<Idea>[]>(file), wrong = (why: string) => new Error(`${file} can't be read as it is: ${why}`);
  if (!Array.isArray(all)) throw wrong("it is not a list");
  all.forEach((idea, i) => {
    const missing = NEEDS.filter((k) => idea?.[k] === undefined || idea[k] === null);
    if (missing.length) throw wrong(`idea ${i + 1} in it has no ${missing.join(", ")}`);
  });
  return all as Idea[];
};
// A list of ideas, best first and numbered the way `npm run ideas -- start` takes them. The newest, or the one of a day.
export const ideaList = (root: string, date?: string, now?: Date): IdeaList | undefined => {
  const dates = list(join(root, "ideas")).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d) && existsSync(join(root, "ideas", d, "shortlist.json"))).sort(), latest = dates.at(-1);
  const day = date ?? latest;
  if (!day || !dates.includes(day)) return undefined;
  const points = Object.fromEntries(learnedFrom(root, now).map((k) => [k.name, k.points]));
  return { date: day, dates: dates.reverse(), newest: day === latest, ideas: rankIdeas(readIdeas(root, day), points).map((idea, i) => ({ number: i + 1, idea })) };
};
// For the page with the posts: it is shown whatever is wrong with the ideas, and says what that is.
export const ideasOrWhy = (root: string, now: Date): IdeaList | { why: string } | undefined => {
  try {
    return ideaList(root, undefined, now);
  } catch (e) {
    return { why: (e as Error).message };
  }
};
