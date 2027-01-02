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
import { titleOfFiled } from "./filing";
import { type Idea, rankIdeas } from "./idea-rules";
import { type Kind, SLUG } from "./mcp-files";
import { type Memory, postedIn, resultsIn } from "./memory";
import { asListed, listDays, listOf, withMemory } from "./move-in";
import { dayOf, DRAWN_FROM, kindIn, newest, type Step, stepOf, voiceOn } from "./next-step";
import { readyToPack } from "./pack";
import { changedSince, hasPassed } from "./post-files";
import type { HandPost } from "./post-rules";
import { learn, standings } from "./result-rules";
import { readResults } from "./results";
import { checkScript, readingOf, undatedSays } from "./script-rules";
import { list, readJson } from "./topic-files";
import { isWhole } from "./wizard/idea-check";
import { stateOf } from "./wizard/state";
import type { Approvable, Look } from "./wizard/types";

export type Picture = { n: number; file: string; made: number }; // n: its line or slide. made: when, so that one drawn again is told apart
// video: when it was made. older: what of the post changed since then, so none if it is of the post as it is.
// outside: it was not started in Create post. unchecked: its pictures have not passed as they are. silent: no voice is recorded. paid: it has recordings. footage: clips of your own are in its folder. first: the title in its files, when the person gave it another name, and about: what they say about it. failed: they were checked as they are, and something is wrong. changed: when one of its own files was last changed. out: where it was posted, and on which day. look: only where the files or the wizard tell. count: its lines or slides. todo: what the wizard needs approved next, or "files" once all is.
export type Card = Omit<Step, "phase"> & { slug: string; phase: Step["phase"] | "unread"; title: string; first?: string; about?: string; footage?: boolean; words?: string; pictures: Picture[]; video?: number; older: string[]; look?: Look; count?: number; todo?: Approvable | "files"; outside?: boolean; unchecked?: boolean; silent?: boolean; paid?: boolean; failed?: boolean; changed?: number; out?: { where: string; day: string }[] };
export type Fix = { about: "Text" | "Pictures" | "Slides"; at?: number; text: string }; // at: which line or slide
export type Stage = { name: string; state: "done" | "fix" | "open"; says: string };
export type Hand = { caption: string; alts: string[]; packed: boolean; freshUntil?: string; undated?: number; title?: string };
// says: the text of each line or slide. packed: there is a folder for posting, whatever it is of. posted: it is noted where it was posted.
export type Detail = { card: Card; steps: Stage[]; fixes: Fix[]; hand?: Hand; video: boolean; says: string[]; packed: boolean; posted: boolean };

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

// What a line or a slide says, as one text.
const saidIn = (s: Story | Carousel | undefined): string[] => (!s ? [] : "lines" in s ? s.lines.map((l) => l.caption) : s.slides.map((x) => Object.values(x.words ?? {}).join(" ")));

// What its pictures were drawn from: a check that is older says nothing about them any more.
const checkedIn = (root: string, slug: string, note: "checked.txt" | "failed.txt") => newest(root, `out/stories/${slug}/${note}`, [...DRAWN_FROM, "voice.json"].map((f) => join("topics", slug, f)));

// When somebody or a job last changed a file of its own.
const changedIn = (root: string, slug: string) => {
  const times = list(join(root, "topics", slug)).filter((f) => !f.startsWith(".")).flatMap((f) => statSync(join(root, "topics", slug, f), { throwIfNoEntry: false })?.mtimeMs ?? []);
  return times.length ? Math.max(...times) : undefined;
};
// One whose views were noted by the command may never have been noted as posted: its day stands with those.
const outAt = (root: string, slug: string, memory?: Memory) => {
  const noted = postedIn(root, memory).filter((p) => p.post === slug).map(({ where, day }) => ({ where, day })), alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  for (const r of resultsIn(root, memory)) if (r.post === slug && !noted.some((p) => alike(p.where, r.where))) noted.push({ where: r.where, day: r.posted });
  return noted.sort((a, b) => a.day.localeCompare(b.day));
};

const cardOf = async (slug: string, root: string, now: Date, memory?: Memory): Promise<Card> => {
  const kind = kindIn(join(root, "topics", slug)), pictures = picturesOf(root, slug, kind), video = kind === "carousel" ? undefined : statSync(join(root, videoOf(slug)), { throwIfNoEntry: false })?.mtimeMs;
  const older = kind && video !== undefined ? changedSince(root, slug, kind, videoOf(slug)) : [], has = (f: string) => existsSync(join(root, "topics", slug, f)), made = kind === "story" || kind === "carousel";
  const called = memory?.named(slug), held = heldIn(join(root, "topics", slug)), names = (title?: string) => ({ title: called?.name ?? (title?.trim() || slug), ...(called ? { first: title?.trim() || slug, about: called.says } : {}) });
  const look = made ? (memory?.post(slug)?.look ?? (has("photos.json") ? "photos" : has(kind === "story" ? "scenes.tsx" : "slides.tsx") ? "drawn" : undefined)) : undefined;
  let said: Story | Carousel | undefined;
  try {
    said = kind === "story" ? (await load<{ story: Story }>(root, slug, "story.ts")).story : kind === "carousel" ? (await load<{ carousel: Carousel }>(root, slug, "carousel.ts")).carousel : undefined;
    const step = await stepOf(slug, root, now, memory);
    const words = saidIn(said)[0], count = said && saidIn(said).length;
    // A line that was cut leaves its still behind.
    const todo = made && memory ? await stateOf(memory, root, slug).then((s) => s.next ?? "files", () => undefined) : undefined;
    return { slug, ...step, ...names(said?.title), ...held, words, pictures: pictures.filter((p) => count === undefined || p.n <= count), video, older, look, count, todo, outside: made && !!memory && !memory.post(slug), unchecked: kind === "story" && has("scenes.tsx") && !checkedIn(root, slug, "checked.txt"), silent: kind === "story" && !has("voice.json"), failed: kind === "story" && checkedIn(root, slug, "failed.txt"), changed: changedIn(root, slug), ...(step.phase === "out" ? { out: outAt(root, slug, memory) } : {}) };
  } catch (e) {
    return { slug, kind, ...held, phase: "unread", ...names(said?.title), stage: `can't be read: ${(e as Error).message.split("\n").find((l) => l.trim()) ?? "no reason given"}`, next: "", notes: [], pictures, video, older, look, changed: changedIn(root, slug) };
  }
};

// `folder`: posted/ for those that are archived.
export const slugsIn = (root: string, folder: "topics" | "posted" = "topics") => (existsSync(join(root, folder)) ? readdirSync(join(root, folder), { withFileTypes: true }) : []).filter((d) => d.isDirectory() && SLUG.test(d.name)).map((d) => d.name).sort();
export const cards = (root: string, now: Date, memory?: Memory) => Promise.all(slugsIn(root).map((s) => cardOf(s, root, now, memory)));
// An archived post, read and not run. `paid`: it has recordings.
// `footage`: clips or photos of your own that were put there, which may be nowhere else. `isOut`: it was noted as posted.
export type FiledPost = { slug: string; title: string; kind?: Kind; paid: boolean; footage?: boolean; video?: number; isOut?: boolean };
const heldIn = (dir: string) => ({
  paid: existsSync(join(dir, "voice.json")) || list(join(dir, "takes")).some((f) => /^(paid|line|unused)-/.test(f)),
  footage: list(join(dir, "raw")).some((f) => !f.startsWith(".")),
});
export const filedPosts = (root: string, memory?: Memory): FiledPost[] => slugsIn(root, "posted").map((slug) => {
  const dir = join(root, "posted", slug, "topic"), video = [`out/${slug}.mp4`, `out/instagram/${slug}.mp4`].map((f) => statSync(join(root, "posted", slug, f), { throwIfNoEntry: false })?.mtimeMs).find((t) => t !== undefined);
  return { slug, title: memory?.named(slug)?.name ?? titleOfFiled(root, slug) ?? slug, kind: kindIn(dir), ...heldIn(dir), video, isOut: outAt(root, slug, memory).length > 0 };
});
export const filedIn = (root: string) => list(join(root, "posted")).filter((s) => SLUG.test(s)).sort();

const seconds = (to: number) => `${Math.round(to)} seconds`;

export const detail = async (slug: string, root: string, now: Date, memory?: Memory): Promise<Detail> => {
  const card = await cardOf(slug, root, now, memory), { kind, pictures } = card;
  const has = (f: string) => existsSync(join(root, f)), mine = (f: string) => join("topics", slug, f);
  const video = card.video !== undefined, more = { video, packed: has(join("out", "packs", slug, "steps.html")), posted: !!memory?.posted().some((p) => p.post === slug) };
  if (card.phase === "unread" || !kind) return { card, steps: [], fixes: [], says: [], ...more };

  const post: HandPost = has(mine("post.ts")) ? ((await load<{ post?: HandPost }>(root, slug, "post.ts")).post ?? {}) : {};
  const steps: Stage[] = [], fixes: Fix[] = [];
  let says: string[] = [];
  const step = (name: string, state: Stage["state"], says: string) => void steps.push({ name, state, says });
  const film = () => {
    if (!video) return step("Video", "open", "Not made yet");
    if (card.older.length) return step("Video", "open", "Out of date");
    return hasPassed(root, slug) ? step("Video", "done", "Ready") : step("Video", "open", "Made, but it has not passed the automatic check");
  };
  const caption = () => (post.caption?.trim() ? step("Caption", "done", "Written") : step("Caption", "open", "Not written yet"));

  if (kind === "story") {
    const { story: s } = await load<{ story: Story }>(root, slug, "story.ts");
    says = saidIn(s);
    const { voice, recorded } = voiceOn(root, slug, s), dir = `out/stories/${slug}`, { undated } = readingOf(s, dayOf(now));
    const written = s.lines.length > 1, words = written ? checkScript(s, dayOf(now)).problems : [];
    fixes.push(...words.map((text): Fix => ({ about: "Text", at: Number(/^line (\d+)/.exec(text)?.[1]) || undefined, text })));
    if (!written) step("Text", "open", "Not written yet");
    else if (words.length) step("Text", "fix", `${things(words.length)}${recorded ? " (voice already recorded)" : ""}`);
    else step("Text", "done", [`${s.lines.length} lines`, ...(undated.length ? [undatedSays(undated.length)] : [])].join(". "));

    const failed = card.failed ? readFileSync(join(root, dir, "failed.txt"), "utf8").split("\n").filter(Boolean) : [];
    fixes.push(...failed.map((line): Fix => {
      const [, n, text] = /^(\d+)\. (.*)$/.exec(line) ?? [];
      return { about: "Pictures", at: n ? Number(n) : undefined, text: text ?? line };
    }));
    if (!has(mine("scenes.tsx"))) step("Pictures", "open", "No design yet");
    else if (failed.length) step("Pictures", "fix", things(failed.length));
    else if (checkedIn(root, slug, "checked.txt")) step("Pictures", "done", "Ready");
    else step("Pictures", "open", !pictures.length ? "Not made yet" : has(`${dir}/checked.txt`) || has(`${dir}/failed.txt`) ? "Changed since the automatic check" : "Automatic check not done yet");

    if (recorded) step("Voice", "done", `Recorded, ${seconds(voice!.lines.at(-1)?.to ?? 0)}`);
    else step("Voice", voice ? "fix" : "open", voice ? "Out of date, make a new recording" : "Not recorded yet");
    if (!s.sound) step("Background sounds", "done", "None");
    else if (recorded && has(mine("sound.json")) && isFresh(readJson(join(root, mine("sound.json"))), s.sound, voice!.lines)) step("Background sounds", "done", "Added");
    else step("Background sounds", "open", "Not added yet");
    film();
    caption();
  } else if (kind === "carousel") {
    const { carousel: c } = await load<{ carousel: Carousel }>(root, slug, "carousel.ts");
    says = saidIn(c);
    const written = c.slides.length > 1, words = written ? checkCarousel(c, dayOf(now), hasPhotos(root, slug, memory?.post(slug)?.look) ? "apart" : "asked").problems : [];
    fixes.push(...words.map((text): Fix => ({ about: "Text", at: Number(/^slide (\d+)/.exec(text)?.[1]) || undefined, text })));
    if (!written) step("Text", "open", "Not written yet");
    else if (words.length) step("Text", "fix", things(words.length));
    else step("Text", "done", `${c.slides.length} slides and a caption`);
    const first = `out/carousels/${slug}/1.jpg`;
    if (!has(mine("slides.tsx"))) step("Slides", "open", "No design yet");
    else if (!has(first)) step("Slides", "open", "Not made yet");
    else if (changedSince(root, slug, kind, first).length) step("Slides", "open", "Out of date");
    else step("Slides", "done", "Ready");
  } else {
    const { reel } = await load<{ reel: { clips: unknown[] } }>(root, slug, "reel.ts"), raw = list(join(root, mine("raw"))).filter((f) => !f.startsWith(".")).length;
    step("Clips", raw ? "done" : "open", raw ? `${raw} file${raw === 1 ? "" : "s"}` : "None yet");
    step("Chosen clips", reel.clips.length ? "done" : "open", reel.clips.length ? `${reel.clips.length} chosen` : "None chosen yet");
    film();
    caption();
  }
  step("Posting", card.phase === "out" ? "done" : "open", card.phase === "out" ? card.stage[0].toUpperCase() + card.stage.slice(1) : card.phase === "ready" ? "Ready to post" : "Not ready yet");

  if (card.phase !== "ready") return { card, steps, fixes, says, ...more };
  const { r, freshUntil, undated } = await readyToPack(slug, root, now);
  return { card, steps, fixes, says, ...more, hand: { caption: r.caption, alts: r.media.flatMap((m) => m.alt ?? []), packed: newest(root, `out/packs/${slug}/steps.html`, [kind === "carousel" ? `out/carousels/${slug}/1.jpg` : videoOf(slug), mine("post.ts"), mine(ALTS)]), freshUntil, undated, title: r.youtube?.title } };
};

// Where posts were posted, as long as nobody has added how they did there. What was read there first counts a week after.
export type NoResult = { post: string; where: string; day: string; from: string };
export const noResults = (memory: Memory): NoResult[] => {
  const read = memory.results(), alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return memory.posted().filter((p) => !read.some((r) => r.post === p.post && alike(r.where, p.where))).map((p) => ({ post: p.post, where: p.where, day: p.day, from: new Date(Date.parse(`${p.day}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10) }));
};

// ---- ideas ----
export type IdeaList = { date: string; dates: string[]; newest: boolean; ideas: { number: number; id?: number; idea: Idea }[] }; // id: in the memory, for the buttons
export const learnedFrom = (root: string, now?: Date, memory?: Memory) => learn(standings(readResults(root, now, memory)).posts, "kind");
// A list of ideas, best first and numbered the way `npm run ideas -- start` takes them. The newest, or the one of a day.
// One that misses a part is left out, and has no number: the page with the ideas names it.
export const ideaList = (root: string, date?: string, now = new Date(), memory?: Memory): IdeaList | undefined => withMemory(root, now, memory, (m) => {
  const dates = m ? listDays(m) : [], day = date ?? dates[0];
  if (!m || !day || !dates.includes(day)) return undefined;
  const points = Object.fromEntries(learnedFrom(root, now, m).map((k) => [k.name, k.points]));
  const ids = new Map(listOf(m, day).map((k) => [asListed(k), k.id]));
  return { date: day, dates, newest: day === dates[0], ideas: rankIdeas([...ids.keys()].filter((idea) => isWhole({ idea })), points).map((idea, i) => ({ number: i + 1, id: ids.get(idea), idea })) };
});
// For the page with the posts: it is shown whatever is wrong with the ideas, and says what that is.
export const ideasOrWhy = (root: string, now: Date, memory?: Memory): IdeaList | { why: string } | undefined => {
  try {
    // Of the newest search from which something was added: what nobody added is not in the list.
    return withMemory(root, now, memory, (m) => {
      const added = (id?: number) => !["new", "passed"].includes((id !== undefined && m?.idea(id)?.state) || ""), all = m && ideaList(root, listDays(m).find((d) => !listOf(m, d).length || listOf(m, d).some((k) => added(k.id))), now, m);
      return all && { ...all, ideas: all.ideas.filter((i) => added(i.id)) };
    });
  } catch (e) {
    if (!(e instanceof TypeError)) return { why: (e as Error).message }; // it names the file that is wrong
    console.error(e);
    return { why: "Your ideas could not be opened." };
  }
};
