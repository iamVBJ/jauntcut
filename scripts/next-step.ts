// Where a post stands and what to do next, worked out from its files each time, so there is no list to
// keep up. It says only what the files show: a check whose result is not kept is never called passed.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { isFresh } from "../src/story/sound";
import { spokenText } from "../src/story/timing";
import { checkCarousel } from "./carousel-rules";
import { type Kind, MAIN, SLUG } from "./mcp-files";
import { readyToPack } from "./pack";
import { changedSince, hasPassed } from "./post-files";
import { type HandPost, tooOld } from "./post-rules";
import { checkScript } from "./script-rules";
import { list, readJson } from "./topic-files";

// `phase`: still being made, ready for you to post, or sent, on its way out or posted.
export type Step = { kind?: Kind; phase: "making" | "ready" | "out"; stage: string; next: string; notes: string[] };
type Sent = Record<string, { at: string; done: boolean; cancelled?: true }>;

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
export const dayOf = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

// Whether a file was made after all it was made from.
export const newest = (root: string, made: string, from: string[]) => {
  const when = (f: string) => statSync(join(root, f)).mtimeMs, has = (f: string) => existsSync(join(root, f));
  return has(made) && from.filter(has).every((f) => when(f) <= when(made));
};
// A story's voice, if one is recorded, and whether it is of these words by this speaker.
export const voiceOn = (root: string, slug: string, s: Story) => {
  const json = join(root, "topics", slug, "voice.json");
  const voice = existsSync(json) && existsSync(join(root, "public", slug, "voice.mp3")) ? readJson<{ text: string; voice: string; lines: { from: number; to: number }[] }>(json) : undefined;
  return { voice, recorded: voice?.text === spokenText(s.lines) && voice.voice === s.voice.id };
};
// What a story's stills are drawn from, besides the times of its voice.
export const DRAWN_FROM = ["story.ts", "scenes.tsx", "map.json", "photos.json"];

// The kind that is packed and sent, where a topic has files of more than one.
export const kindIn = (dir: string): Kind | undefined => (["carousel", "story", "reel"] as const).find((k) => existsSync(join(dir, MAIN[k])));

export const stepOf = async (slug: string, root: string, now: Date): Promise<Step> => {
  if (!SLUG.test(slug)) throw new Error(`"${slug}" can't be a name: small letters, numbers and dashes`);
  const topic = join("topics", slug), at = (f: string) => join(root, f), has = (f: string) => existsSync(at(f)), mine = (f: string) => join(topic, f);
  if (!has(topic)) throw new Error(has(join("posted", slug)) ? `${slug} was filed away. To bring it back: npm run post-topic ${slug} back` : `no topics/${slug}`);
  // The time in the address makes a changed file be read again.
  const load = async (f: string) => await import(`${pathToFileURL(resolve(root, mine(f))).href}?${statSync(at(mine(f))).mtimeMs}`);
  const own = <T extends { slug: string }>(it: T, file: string): T => {
    if (it.slug !== slug) throw new Error(`${mine(file)} says its slug is ${it.slug}`);
    return it;
  };
  const newer = (made: string, from: string[]) => newest(root, made, from);
  const footage = list(at(mine("raw"))).filter((f) => !f.startsWith(".")).length;
  const kind = kindIn(at(topic)), notes: string[] = [];
  const say = (stage: string, next: string, phase: Step["phase"] = "making"): Step => ({ kind, phase, stage, next, notes });
  const out = (stage: string, next: string) => say(stage, next, "out");
  if (!kind) return footage ? say(`only footage, ${count(footage, "file")}`, `npm run new ${slug}`) : say("an empty folder", `npm run new ${slug}, or add story or carousel after the name`);

  // ---- once it is out, how its files stand no longer matters ----
  const sent = Object.entries(has(`posts/${slug}.json`) ? readJson<Sent>(at(`posts/${slug}.json`)) : {}).filter(([, s]) => !s.cancelled);
  const halfway = sent.filter(([, s]) => !s.done).map(([nick]) => nick), waiting = sent.filter(([, s]) => s.done && new Date(s.at) > now);
  if (halfway.length) return out(`sending it to ${halfway.join(", ")} stopped halfway`, "npm run posts says how it stands");
  if (waiting.length) return out(waiting.map(([nick, s]) => `goes out to ${nick} at ${s.at}`).join(", "), "nothing until then. How it stands: npm run posts");
  const noted = (has("results.json") ? readJson<{ post: string; where: string }[]>(at("results.json")) : []).filter((r) => r.post === slug).map((r) => r.where);
  const unnoted = sent.map(([nick]) => nick).filter((nick) => !noted.includes(nick));
  const results = (where: string) => `a week after it went out: npm run results ${slug} ${where} views=...`;
  if (unnoted.length) return out(`sent to ${sent.map(([nick, s]) => `${nick}, for ${s.at.slice(0, 10)}`).join("; ")}`, `see that it went out: npm run posts. Then, ${results(unnoted[0])}`);
  if (noted.length) return out(`posted, results noted for ${[...new Set(noted)].join(", ")}`, `once you are done with it: npm run post-topic ${slug}`);

  // ---- making it ----
  const post: HandPost = has(mine("post.ts")) ? ((await load("post.ts")).post ?? {}) : {};
  notes.push(...tooOld(post, [dayOf(now)]));
  const captioned = kind === "carousel" || !!post.caption?.trim();
  // The map a drawing asks for, or its words do.
  const mapped = (file: string, asked: boolean) => has(mine("map.json")) || !(asked || (has(mine(file)) && readFileSync(at(mine(file)), "utf8").includes("./map.json")));
  const cutMap = () => say("it needs its map", `npm run map ${slug}`);

  const making: Record<Kind, () => Promise<Step | undefined>> = {
    carousel: async () => {
      const c = own(((await load("carousel.ts")) as { carousel: Carousel }).carousel, "carousel.ts");
      const check = `npm run carousel ${slug} check`, look = `out/carousels/${slug}/look.jpg`;
      if (!c.slides.length) return say("started, no slides written yet", `write the words in ${mine("carousel.ts")}, then: ${check}`);
      const { problems } = checkCarousel(c, dayOf(now));
      if (problems.length) return say(`${count(problems.length, "problem")} in the words`, `${check} lists them; they are put right in ${mine("carousel.ts")}`);
      if (!mapped("slides.tsx", c.map !== undefined)) return cutMap();
      if (!has(mine("slides.tsx"))) return say("the words are ready", `design the slides in ${mine("slides.tsx")} (real photos: npm run photos ${slug} near), then: npm run carousel ${slug} look`);
      const from = ["carousel.ts", "slides.tsx", "photos.json", "map.json"].map(mine);
      if (!newer(look, from)) return say("designed, not looked at yet", `npm run carousel ${slug} look`);
      return say("drawn, not exported yet", `look at ${look}. If it is right: npm run carousel ${slug}`);
    },
    story: async () => {
      const s = own(((await load("story.ts")) as { story: Story }).story, "story.ts");
      const check = `npm run script ${slug}`, frames = `npm run frames ${slug}`, dir = `out/stories/${slug}`;
      if (!s.lines.length) return say("started, no lines written yet", `write the script in ${mine("story.ts")}, then: ${check}`);
      const { voice, recorded } = voiceOn(root, slug, s);
      const { problems } = checkScript(s), wrong = `${count(problems.length, "problem")} in the script`;
      if (problems.length && !recorded) return say(wrong, `${check} lists them; they are put right in ${mine("story.ts")}`);
      if (problems.length) notes.push(`${wrong}, though its voice is recorded: ${check}`);
      if (!captioned) notes.push(`no caption yet: it goes in ${mine("post.ts")}`);
      if (!has(mine("scenes.tsx"))) return say("the script is ready", `design the scenes in ${mine("scenes.tsx")} (a map: npm run map ${slug}; real photos: npm run photos ${slug} find "words"), then: ${frames}`);
      if (!mapped("scenes.tsx", false)) return cutMap();
      const checked = `${dir}/checked.txt`, sources = DRAWN_FROM.map(mine);
      if (!newer(checked, sources)) return has(`${dir}/1.png`) ? say("its stills have not passed since it last changed", frames) : say("designed, no stills yet", frames);
      if (!recorded) return say(voice ? "its stills passed, and its voice is for other words or another speaker" : "its stills passed, with estimated times", `look at them in ${dir}. If they are right: npm run voice ${slug} (uses ElevenLabs credits)`);
      if (!newer(checked, [mine("voice.json")])) return say("its voice is recorded, so the times have changed", frames);
      if (s.sound && !(has(mine("sound.json")) && isFresh(readJson(at(mine("sound.json"))), s.sound, voice!.lines))) return say("the sounds it asks for are not mixed for it as it is", `npm run sound ${slug}`);
      return say("ready for its video", `npm run render ${slug} (takes a while)`);
    },
    reel: async () => {
      const r = own(((await load("reel.ts")) as { reel: { slug: string; clips: unknown[] } }).reel, "reel.ts");
      if (r.clips.length) {
        if (!captioned) notes.push(`no caption yet: it goes in ${mine("post.ts")}`);
        return say("its clips are chosen", `npm run check ${slug}. If nothing fails: npm run render ${slug} (takes a while)`);
      }
      if (!footage) return say("started, no footage yet", `put photos and videos in ${mine("raw")} and one song in ${mine("music")}, then: npm run media ${slug}`);
      if (!has(mine("media.json"))) return say(`its footage is there, ${count(footage, "file")}`, `npm run media ${slug}`);
      if (!has(`review/${slug}/report.json`)) return say("its footage is prepared", `npm run review ${slug}`);
      return say("no clips chosen yet", `look at review/${slug}/overview.jpg, choose clips in ${mine("reel.ts")}, then: npm run check ${slug}`);
    },
  };

  // ---- the finished file, and packing it ----
  const step = await making[kind]();
  const file = kind === "carousel" ? `out/carousels/${slug}/1.jpg` : `out/instagram/${slug}.mp4`;
  if (!has(file) || (kind === "carousel" && !has(`out/carousels/${slug}/caption.txt`))) return step!;
  const changed = changedSince(root, slug, kind, file);
  if (changed.length) return { ...step!, stage: `${changed.join(" and ")} changed after the ${kind === "carousel" ? "slides were exported" : "video was made"}` };
  notes.splice(0);
  if (kind !== "carousel" && !hasPassed(root, slug)) return say("its video has not passed its last check", kind === "story" ? `npx tsx scripts/story-qa.ts ${slug}` : `npm run qa ${slug}`);
  if (!captioned) return say("its video is made, and it has no caption yet", `write the caption in ${mine("post.ts")}, then: npm run pack ${slug}`);
  const { problems } = await readyToPack(slug, root, now).catch((e: Error) => ({ problems: [e.message.replace(`${resolve(root)}/`, "")] }));
  if (problems.length) return say(`can't be packed: ${problems[0]}${problems.length > 1 ? `, and ${count(problems.length - 1, "more problem")}` : ""}`, `put it right, then: npm run pack ${slug}`);
  const steps = `out/packs/${slug}/steps.html`;
  if (!newer(steps, [file, mine("post.ts")])) return say("ready to pack for posting by hand", `npm run pack ${slug}`, "ready");
  return say("packed. Whether you posted it by hand is not known here", `open ${steps} and post it. Then, ${results("<account>")}`, "ready");
};

// For the end of a command that went well.
// `checked`: it was `npm run check`, so what comes next is what follows it.
export const sayNext = async (slug: string, checked = false) => {
  if (process.env.PART_OF_RUN) return; // render.sh and `media all` say it once, at their end
  try {
    const { next, notes } = await stepOf(slug, ".", new Date());
    console.log(`next  ${checked ? next.replace(/^npm run check \S+\. If nothing fails: /, "") : next}${notes.map((n) => `\nnote  ${n}`).join("")}`);
  } catch (e) {
    console.log(`next  can't tell: ${(e as Error).message.split("\n")[0]}`);
  }
};
