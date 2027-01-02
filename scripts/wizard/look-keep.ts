// The design of a post: how its pictures stand, worked out from the files each time, and every design it ever had,
// in .cache/designs/<post>/<number>/ with its map, sounds and list of photos as they were.
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { artsOf, type Carousel } from "../../src/carousel/schema";
import type { Box } from "../../src/story/geo";
import type { Story } from "../../src/story/schema";
import { isFresh, lasts, type StorySound } from "../../src/story/sound";
import { cueTime, estimateVoice } from "../../src/story/timing";
import { type Picture, picturesOf } from "../app-data";
import { ALTS, altsOf, described } from "../alts";
import { checkCarousel } from "../carousel-rules";
import { lookedFailed, lookedSlides, notedFile } from "../looked-at";
import { Files, versionOf } from "../mcp-files";
import type { Memory } from "../memory";
import { dayOf, DRAWN_FROM, newest, voiceOn } from "../next-step";
import { LONGEST_CAPTION, withCredits } from "../photo-rules";
import { plainProblem } from "../plain-words";
import { readingOf } from "../script-rules";
import { readJson } from "../topic-files";
import { loadCarousel, loadStory, saveCarousel, saveStory, topicDir, versionIn, wizardKind } from "./files";
import { borderLines, creditsOf } from "./caption";
import { photoFile, photosOf, type Unit } from "./look-photos";
import { inTurn, writeWhole } from "./photo-list";
import { madeSince } from "./drawn-from";
import { lookOf } from "./state";
import { printOfStill } from "./still-words";
import { type JobRecord, Refused, STEP, withPhotos } from "./types";

const and = (l: number[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
export const FILE = { story: "scenes.tsx", carousel: "slides.tsx" } as const;
// arts: by place, the number a line or slide has in the design and in the names of its photos
export type Post = { kind: "story"; unit: Unit; it: Story; count: number; arts: number[] } | { kind: "carousel"; unit: Unit; it: Carousel; count: number; arts: number[] };
export const postOf = async (root: string, slug: string): Promise<Post> => {
  if (wizardKind(root, slug) === "story") {
    const it = await loadStory(root, slug);
    return { kind: "story", unit: "line", it, count: it.lines.length, arts: it.lines.map((_, i) => i + 1) };
  }
  const it = await loadCarousel(root, slug);
  return { kind: "carousel", unit: "slide", it, count: it.slides.length, arts: artsOf(it.slides) };
};
const read = (...at: string[]) => (existsSync(join(...at)) ? readFileSync(join(...at), "utf8") : undefined);

// ---- how the pictures stand ----
const sourcesOf = (slug: string, kind: Post["kind"]) => (kind === "story" ? [...DRAWN_FROM, "voice.json"] : ["carousel.ts", "slides.tsx", "photos.json", "map.json"]).map((f) => join("topics", slug, f));
export const sheetFile = (slug: string) => join("out", "carousels", slug, "look.jpg");
export const failsIn = (said: string[]) => said.flatMap((l) => /^FAIL:?\s+(.*)$/.exec(l.trim())?.[1] ?? []);
export type Shown = Picture & { fresh: boolean };
export type Standing = {
  design: boolean; pictures: Shown[]; // those of lines or slides there still are
  passed: boolean; // every one drawn after the last change, and nothing wrong
  failed: Map<number, string[]>; general: string[]; // general: not about one of them
  notes: Map<number, string[]>; // seen in the drawing, and perhaps meant: no fault
  sheet?: { made: number; fresh: boolean }; // all slides side by side, of a drawing that left no more than that
};
export const standing = (root: string, slug: string, { kind, count }: Pick<Post, "kind" | "count">): Standing => {
  const from = sourcesOf(slug, kind), design = existsSync(join(topicDir(root, slug), FILE[kind]));
  const isNew = (f: string) => newest(root, f, from) && madeSince(root, slug, f); // also of every photo, whatever date it brought
  const shown = (all: Picture[]) => all.filter((p) => p.n <= count).map((p) => ({ ...p, fresh: isNew(p.file) })), whole = (all: Shown[]) => design && count > 0 && all.length === count && all.every((p) => p.fresh);
  const done = shown(picturesOf(root, slug, kind)), failed = new Map<number, string[]>(), general: string[] = [], notes = new Map<number, string[]>(), noted = notedFile(join("out", kind === "story" ? "stories" : "carousels", slug));
  if (isNew(noted)) for (const line of readFileSync(join(root, noted), "utf8").split("\n")) {
    const [, n, says] = /^(?:slide )?(\d+)[.:] (.*)$/.exec(line) ?? [];
    if (n && Number(n) <= count) notes.set(Number(n), [...(notes.get(Number(n)) ?? []), says]);
  }
  const read = (file: string, about: RegExp) => {
    for (const line of readFileSync(join(root, file), "utf8").split("\n").filter((l) => l.trim())) {
      const m = about.exec(line), n = Number(m?.[1]);
      if (m && n >= 1 && n <= count) failed.set(n, [...(failed.get(n) ?? []), m[2]]);
      else general.push(line);
    }
    return !failed.size && !general.length;
  };
  if (kind === "story") {
    const dir = join("out", "stories", slug), wrong = join(dir, "failed.txt"), clean = !isNew(wrong) || read(wrong, /^(\d+)\. (.*)$/);
    return { design, pictures: done, failed, general, notes, passed: whole(done) && clean && isNew(join(dir, "checked.txt")) };
  }
  if (whole(done)) return { design, pictures: done, failed, general, notes, passed: true };
  // Not exported, and perhaps only for what no drawing puts right: what it was drawn from decides, and what was wrong with it.
  const looked = shown(lookedSlides(root, slug)), fails = lookedFailed(slug);
  if (looked.length && (looked[0].fresh || !done.length || looked[0].made > done[0].made)) {
    const clean = isNew(fails) && read(fails, /^slide (\d+): (.*)$/);
    return { design, pictures: looked, failed, general, notes, passed: whole(looked) && clean };
  }
  const st = done.length ? undefined : statSync(join(root, sheetFile(slug)), { throwIfNoEntry: false }), fresh = !!st && isNew(sheetFile(slug));
  if (fresh) general.push("The last pictures had a problem, but the details were lost. Make the pictures again to see it");
  return { design, pictures: done, failed, general, notes, passed: false, ...(st ? { sheet: { made: st.mtimeMs, fresh } } : {}) };
};

// ---- what no drawing can put right ----
export type Apart = { says: string; to: string; label: string };
const ROOM = 500; // letters of a video's caption that should be left beside the credits
const many = (n: number) => n.toLocaleString("en-GB");
// The credits go under the caption, and an app takes only so many letters. A carousel's caption is written before the
// photos are chosen, a video's after, so there it is asked how much they leave.
export const captionRoom = (root: string, slug: string, p: Post): { fault?: Apart; warn?: string } => {
  const photos = Object.values(photosOf(root, slug)), taken = withCredits("", photos).length, most = LONGEST_CAPTION;
  if (p.kind === "carousel") {
    const over = taken ? p.it.caption.length + taken - most : 0;
    return over > 0 ? { fault: { says: `The caption and the photo credits have ${many(p.it.caption.length + taken)} characters together. The limit is ${many(most)}. Shorten the caption by ${many(over)} ${over === 1 ? "character" : "characters"}, or remove a photo`, to: `/create/${slug}/words`, label: `Shorten the caption in ${STEP.words}` } } : {};
  }
  const sounds = (p.it.sound ? creditsOf(root, slug, p.it) : []).filter((c) => c.parts.length > 1).reduce((n, c) => n + c.line.length + 1, 0) + borderLines(root, slug).reduce((n, l) => n + l.length + 1, 0), left = most - taken - sounds;
  if (!photos.length || left >= ROOM) return {};
  const says = `The credits use ${many(taken + sounds)} of the ${many(most)} characters allowed under a video`;
  return left <= 0 ? { fault: { says: `${says}. No room is left for a caption. Remove a photo`, to: `/create/${slug}/look?show=photos`, label: "Open the photos" } } : { warn: `${says}. Only ${many(left)} are left for the caption. Remove a photo to get more room` };
};
// What each slide with real photos shows, as it was written, and whether that is of the picture as it is now.
export type Told = { n: number; text: string; of?: string; stands: boolean };
export const toldOf = (root: string, slug: string, p: Post, s: Standing): Told[] => {
  if (p.kind !== "carousel") return [];
  const alts = altsOf(root, slug);
  return p.it.slides.map((slide, i) => {
    const pic = s.pictures.find((x) => x.n === i + 1 && x.fresh), of = pic && printOfStill(join(root, pic.file)), had = alts?.[i + 1];
    return { n: i + 1, text: had?.text ?? slide.alt ?? "", of, stands: of !== undefined && had?.of === of && !!had.text.trim() };
  });
};
// Those that are given, beside those that still stand for a slide there is.
export const keepTold = (root: string, slug: string, p: Post, given: { n: number; text: string; of: string }[]) => {
  if (p.kind !== "carousel") return;
  const file = join(topicDir(root, slug), ALTS), out = join(root, "out", "carousels", slug, "descriptions.txt");
  inTurn(root, () => writeWhole(file, `${JSON.stringify({ ...Object.fromEntries(Object.entries(altsOf(root, slug) ?? {}).filter(([n]) => Number(n) <= p.count)), ...Object.fromEntries(given.map(({ n, ...x }) => [n, x])) }, null, 1)}\n`));
  if (existsSync(out)) writeWhole(out, described(root, slug, p.it).slides.map((x, i) => `${i + 1}. ${x.alt}\n`).join("")); // beside slides that are exported already
};
// Why the look can't be approved, worked out again each time it is asked.
export const lookFaults = (root: string, memory: Memory, slug: string, p: Post, now: Date, s = standing(root, slug, p)): string[] => {
  if (!s.design) return ["There is no design yet"];
  const real = withPhotos(lookOf(memory, root, slug)), words = p.kind === "carousel" ? checkCarousel(p.it, dayOf(now), real ? "apart" : "asked").problems : readingOf(p.it, dayOf(now)).problems;
  if (words.length) return [`The text has problems: ${words.map(plainProblem).join("; ")}`];
  const { fault } = real ? captionRoom(root, slug, p) : {}, wrong = [...failedCount(s), ...(fault ? [fault.says] : [])];
  if (wrong.length) return wrong;
  if (s.passed) {
    const open = real ? toldOf(root, slug, p, s).filter((t) => !t.stands).map((t) => t.n) : [];
    return open.length ? [`${open.length > 1 ? "Slides" : "Slide"} ${and(open)} ${open.length > 1 ? "have" : "has"} no up-to-date picture description yet`] : [];
  }
  if (!s.pictures.length && !s.sheet) return ["Make the pictures first"];
  return s.pictures.some((x) => !x.fresh) || (s.sheet && !s.sheet.fresh) ? ["The pictures are out of date. Make them again first"] : ["Some pictures are missing or not checked. Make the pictures again first"];
};
const failedCount = (s: Standing) => {
  const n = s.failed.size, all = [...(n ? [`Fix ${n} ${n === 1 ? "picture" : "pictures"} first`] : []), ...s.general.map(plainProblem)];
  return all;
};

// ---- every design it had ----
export const APPROVED = "You approved this design"; // why it was kept
export const BORDERS = z.strictObject({ countries: z.array(z.string().min(1)).min(1).max(40), about: z.array(z.string().min(1)).max(12).optional() });
export type Settings = { map: Box | null; sound: StorySound | null; borders?: Story["borders"] }; // borders: only where there are some, so that older prints still hold
export type Present = { design: string; settings: Settings; photos: string | null };
const ABOUT = z.object({ made: z.string(), why: z.string(), print: z.string(), job: z.number().optional(), run: z.string().optional(), approved: z.string().optional() });
export type Version = z.infer<typeof ABOUT> & { n: number; cover: boolean };
const dirOf = (root: string, slug: string, n?: number) => join(root, ".cache", "designs", slug, ...(n === undefined ? [] : [String(n)]));
const settingsOf = (p: Post): Settings => ({ map: p.it.map ?? null, sound: (p.kind === "story" && p.it.sound) || null, ...(p.kind === "story" && p.it.borders ? { borders: p.it.borders } : {}) });
export const present = async (root: string, slug: string): Promise<Present | undefined> => {
  const p = await postOf(root, slug), design = read(topicDir(root, slug), FILE[p.kind]);
  return design === undefined ? undefined : { design, settings: settingsOf(p), photos: read(topicDir(root, slug), "photos.json") ?? null };
};
const printOf = (p: Present) => versionOf(JSON.stringify([p.design, p.settings, p.photos]));
// Newest first. One whose note can't be read is not shown, and its number is not used again.
const numbers = (root: string, slug: string) => (existsSync(dirOf(root, slug)) ? readdirSync(dirOf(root, slug)) : []).filter((d) => /^[1-9]\d*$/.test(d)).map(Number).sort((a, b) => b - a);
export const versionsOf = (root: string, slug: string): Version[] => numbers(root, slug).flatMap((n) => {
  try {
    const p = ABOUT.safeParse(readJson(join(dirOf(root, slug, n), "about.json")));
    return p.success ? [{ ...p.data, n, cover: existsSync(join(dirOf(root, slug, n), "cover.jpg")) }] : [];
  } catch {
    return [];
  }
});
// The jobs that design n was made with: its own, the one that made the design it went on from, and so on to the first of them. And those whose design came after it,
// and those of an earlier one that it does not stand on.
export const jobsBehind = (root: string, slug: string, n: number, jobOf: (id: number) => JobRecord | undefined): { kept: Set<number>; later: Set<number>; aside: Set<number> } => {
  const kind = wizardKind(root, slug), all = versionsOf(root, slug).map((v) => ({ ...v, file: versionOf(read(dirOf(root, slug, v.n), FILE[kind]) ?? "") })), kept = new Set<number>();
  const made = (file: unknown) => all.filter((v) => v.file === file && v.job !== undefined && !kept.has(v.job)).at(-1);
  for (let v = all.find((x) => x.n === n && x.job !== undefined) ?? made(all.find((x) => x.n === n)?.file); v; ) {
    kept.add(v.job!);
    const j = jobOf(v.job!);
    v = j?.kind === "change-look" ? made(j.input.version) : undefined;
  }
  const others = (of: (v: number) => boolean) => new Set(all.flatMap((v) => (of(v.n) && v.job !== undefined && !kept.has(v.job) ? [v.job] : []))), later = others((v) => v > n);
  return { kept, later, aside: new Set([...others((v) => v < n)].filter((j) => !later.has(j))) };
};
export const currentVersion = async (root: string, slug: string, all = versionsOf(root, slug)) => {
  const now = await present(root, slug), print = now && printOf(now);
  return all.find((v) => v.print === print);
};
// The designs a person has seen as the one in use, by their print. Those are never written over. Lines are only added.
const seenFile = (root: string, slug: string) => join(dirOf(root, slug), "seen.txt");
const seenOf = (root: string, slug: string) => new Set((read(dirOf(root, slug), "seen.txt") ?? "").split("\n"));
const markSeen = (root: string, slug: string, prints: string[]) => {
  const had = seenOf(root, slug), more = [...new Set(prints)].filter((x) => !had.has(x));
  if (!more.length) return;
  mkdirSync(dirOf(root, slug), { recursive: true });
  appendFileSync(seenFile(root, slug), more.map((x) => `${x}\n`).join(""));
};
// For the page, before it is shown. While a job draws, the pictures can still be those of its last round, so that one counts too.
export const lookedAt = async (root: string, slug: string) => {
  const p = await present(root, slug);
  if (p) markSeen(root, slug, [printOf(p), ...versionsOf(root, slug).filter((v) => v.job !== undefined).map((v) => v.print)]);
};
export const wasSeen = async (root: string, slug: string) => {
  const p = await present(root, slug);
  return !!p && seenOf(root, slug).has(printOf(p));
};
// Keeps the design as it is now, and the same design once. The rounds of one job are one version, until the job was
// broken off and continued, or a person has seen it or approved it: then the next round is a version of its own.
export const keepDesign = async (root: string, slug: string, { why, now, job, picture, approved = false }: { why: string; now: Date; job?: Pick<JobRecord, "id" | "began">; picture?: string; approved?: boolean }): Promise<number | undefined> => {
  const p = await present(root, slug);
  if (!p) return undefined;
  const print = printOf(p), all = versionsOf(root, slug), seen = seenOf(root, slug), same = all.find((v) => v.print === print);
  const mine = same ?? (job && all.find((v) => v.job === job.id && v.run === job.began && !v.approved && !seen.has(v.print)));
  if (!job) markSeen(root, slug, [print]);
  const n = mine?.n ?? (numbers(root, slug)[0] ?? 0) + 1, dir = dirOf(root, slug, n), kind = wizardKind(root, slug);
  mkdirSync(dir, { recursive: true });
  if (!same) {
    writeFileSync(join(dir, FILE[kind]), p.design);
    writeFileSync(join(dir, "settings.json"), JSON.stringify(p.settings, null, 1));
    if (p.photos === null) rmSync(join(dir, "photos.json"), { force: true });
    else writeFileSync(join(dir, "photos.json"), p.photos);
    rmSync(join(dir, "cover.jpg"), { force: true });
    writeFileSync(join(dir, "about.json"), JSON.stringify({ made: now.toISOString(), why, print, job: job?.id, run: job?.began }, null, 1)); // last, so that a version is whole once it counts
  }
  if (approved) writeWhole(join(dir, "about.json"), JSON.stringify({ ...ABOUT.parse(readJson(join(dir, "about.json"))), approved: now.toISOString() }, null, 1));
  if (picture && existsSync(picture)) {
    try {
      execFileSync("sips", ["-s", "format", "jpeg", "-Z", "480", picture, "--out", join(dir, "cover.jpg")], { stdio: "ignore" });
    } catch { /* a version without its small picture is still a version */ }
  }
  return n;
};
export const coverFor = (root: string, slug: string, s: Standing) => {
  const first = s.pictures.find((p) => p.n === 1 && p.fresh);
  return first ? join(root, first.file) : s.sheet?.fresh ? join(root, sheetFile(slug)) : undefined;
};

// A sound that lands on words the script doesn't say, or says twice, by the time an estimated voice would say them.
export const soundFaults = (s: Story, sound: StorySound): { sound: StorySound; faults: string[] } => {
  const voice = estimateVoice(s.lines, s.language), all = s.lines.map((_, i) => i), faults: string[] = [];
  const fits = (what: () => unknown) => {
    try {
      what();
      return true;
    } catch (e) {
      faults.push((e as Error).message);
      return false;
    }
  };
  const places = (sound.places ?? []).filter((p) => fits(() => lasts(p, s.lines, voice))), effects = (sound.effects ?? []).filter((e) => fits(() => cueTime(s.lines, voice.alignment, all, e.on)));
  return { faults, sound: { ...(sound.music ? { music: sound.music } : {}), ...(effects.length ? { effects } : {}), ...(places.length ? { places } : {}) } };
};
const needsMix = (root: string, slug: string, s: Story) => {
  const { voice, recorded } = voiceOn(root, slug, s), made = join(topicDir(root, slug), "sound.json");
  return recorded && !(existsSync(made) && isFresh(readJson(made), s.sound!, voice!.lines));
};

// Writes only the map with its borders, and the sounds: every word of the post is put back as it was read.
export const putSettings = async (root: string, slug: string, want: Partial<Settings>) => {
  const p = await postOf(root, slug), had = settingsOf(p), next = { ...had, ...want }, differs = (k: keyof Settings) => JSON.stringify(had[k]) !== JSON.stringify(next[k]);
  const changed = { map: differs("map") || differs("borders"), sound: p.kind === "story" && differs("sound") };
  if (!changed.map && !changed.sound) return changed;
  if (p.kind === "story") {
    const { map: _m, sound: _s, borders: _b, ...it } = p.it;
    saveStory(root, slug, { ...it, ...(next.map ? { map: next.map } : {}), ...(next.borders ? { borders: next.borders } : {}), ...(next.sound ? { sound: next.sound } : {}) });
    if (!next.borders) rmSync(join(topicDir(root, slug), "borders.json"), { force: true }); // cut for the design before, and credited as long as it is there
  } else {
    const { map: _m, ...it } = p.it;
    saveCarousel(root, slug, { ...it, ...(next.map ? { map: next.map } : {}) });
  }
  return changed;
};
const SAVED = z.object({ map: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(), sound: z.custom<StorySound>((s) => typeof s === "object" && s !== null && !Array.isArray(s)).nullable(), borders: BORDERS.optional() });
export const bringBack = async (root: string, slug: string, n: number, now: Date) => {
  const kind = wizardKind(root, slug), dir = dirOf(root, slug, n), v = versionsOf(root, slug).find((x) => x.n === n), design = read(dir, FILE[kind]);
  if (!v || design === undefined) throw new Refused("This design is no longer saved");
  let settings: Settings, photos: Record<string, unknown> | undefined;
  const listed = read(dir, "photos.json");
  try {
    settings = SAVED.parse(readJson(join(dir, "settings.json")));
    photos = listed === undefined ? undefined : z.record(z.string(), z.unknown()).parse(JSON.parse(listed));
  } catch {
    throw new Refused("This design could not be opened. Nothing was changed");
  }
  // Changed by hand where it is kept, it is no longer the design that was looked at and checked.
  if (printOf({ design, settings, photos: listed ?? null }) !== v.print) throw new Refused("The saved copy of this design was edited, so it can’t be used. Nothing was changed");
  const gone = Object.keys(photos ?? {}).filter((name) => !existsSync(photoFile(root, slug, name)));
  if (gone.length) throw new Refused(`This design needs ${gone.length === 1 ? "a photo that is" : "photos that are"} no longer on this Mac: ${gone.join(", ")}. Nothing was changed`);
  await keepDesign(root, slug, { why: "Before you went back to an older design", now });
  // The words may have changed since: a sound that has none left to land on would stop every drawing.
  const p = await postOf(root, slug), kept = p.kind === "story" && settings.sound ? soundFaults(p.it, settings.sound) : undefined;
  if (kept) settings = { ...settings, sound: Object.keys(kept.sound).length ? kept.sound : null };
  const files = new Files(root), topic = topicDir(root, slug);
  files.write(slug, FILE[kind], design, versionIn(root, slug, FILE[kind]));
  const changed = await putSettings(root, slug, { ...settings, borders: settings.borders });
  inTurn(root, () => {
    if ((listed ?? null) === (read(topic, "photos.json") ?? null)) return;
    if (listed !== undefined) files.write(slug, "photos.json", listed, versionIn(root, slug, "photos.json"));
    else {
      files.keep(slug, join(topic, "photos.json"), "photos.json");
      rmSync(join(topic, "photos.json"));
    }
  });
  return { ...changed, lost: kept?.faults.length ?? 0 };
};
export const versionPicture = (root: string, slug: string, n: number) => join(dirOf(root, slug, n), "cover.jpg");

// What a design draws of the world, and whether it was cut out for it.
const CUT = ["map.json", "borders.json"];
export const needsMap = (design: string) => CUT.some((f) => design.includes(`./${f}`));
export const mapIsCut = (root: string, slug: string, design: string) => CUT.every((f) => !design.includes(`./${f}`) || existsSync(join(topicDir(root, slug), f)));
// What has to run so that the pictures show the design as it is now. All of it is refused by the runner while another job is at this post.
export const drawSteps = async (root: string, slug: string, { map = false } = {}): Promise<string[][]> => {
  const p = await postOf(root, slug), design = read(topicDir(root, slug), FILE[p.kind]) ?? "";
  const cut = needsMap(design) && p.it.map && (map || !mapIsCut(root, slug, design));
  return [...(cut ? [["map", slug]] : []), ...(p.kind === "story" && p.it.sound && needsMix(root, slug, p.it) ? [["sound", slug]] : []), [p.kind === "story" ? "frames" : "carousel", slug]];
};
