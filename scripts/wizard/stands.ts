// What the Voice and Finish steps both go by: how a video's voice, sounds and stills stand, worked out from
// the files each time, and what keeps a step closed.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { day } from "../../src/carousel/words";
import type { Story } from "../../src/story/schema";
import { isFresh } from "../../src/story/sound";
import type { Memory } from "../memory";
import { dayOf, DRAWN_FROM, newest, voiceOn } from "../next-step";
import { readJson } from "../topic-files";
import { madeSince } from "./drawn-from";
import { byHand } from "./files";
import type { State } from "./state";
import { isHalfWay, recordingNow, waiting } from "./takes";
import { type Approvable, type Ctx, type JobRecord, Refused } from "./types";
import { more, note, safe } from "./ui";

export type Why = { says: string; to?: string; label?: string }; // to: the page where it is put right
export const inDays = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const whys = (all: Why[]) => all.map((w) => note(`${safe(w.says)}${w.to ? `. <a href="${safe(w.to)}">${safe(w.label ?? "Go there")}</a>` : ""}`, "warn")).join("");
export const refuseFor = (all: Why[]) => {
  if (all.length) throw new Refused(all.map((w) => w.says).join(". "));
};

// ---- voice ----
export type Part = "sound" | "frames"; // what comes after the recording, by its command
export const voiceStands = (root: string, slug: string, s: Story) => {
  const { voice, recorded: there } = voiceOn(root, slug, s), half = isHalfWay(root, slug), recorded = there && !half, topic = join("topics", slug), dir = join("out", "stories", slug);
  const drawn = [...DRAWN_FROM, "voice.json"].map((f) => join(topic, f)), made = (f: string) => newest(root, join(dir, f), drawn) && madeSince(root, slug, join(dir, f));
  const mixed = !!s.sound && recorded && existsSync(join(root, topic, "sound.json")) && isFresh(readJson(join(root, topic, "sound.json")), s.sound, voice!.lines);
  const passed = recorded && made("checked.txt"), at = voice && statSync(join(root, "public", slug, "voice.mp3"));
  return {
    paid: waiting(root, slug, s), // recorded and paid for, but not in place yet
    recorded, other: !!voice && !there && !half, mixed, passed, seconds: voice?.lines?.at(-1)?.to ?? 0,
    placed: voice && statSync(join(root, topic, "voice.json")).mtimeMs, // when its times were last written
    recordedOn: at && dayOf(at.mtime), take: at && `${at.mtimeMs}-${at.size}`, // another take is another one
    failed: made("failed.txt") ? readFileSync(join(root, dir, "failed.txt"), "utf8").split("\n").filter(Boolean) : [],
    missing: (recorded ? [...(s.sound && !mixed ? ["sound"] : []), ...(passed ? [] : ["frames"])] : []) as Part[],
  };
};
export type Stands = ReturnType<typeof voiceStands>;

const SETTINGS = { to: "/settings", label: "Open Settings" };
// Packing refuses a voice made on the free plan, so nothing is recorded or made for it either.
export const paidWhy = (memory: Memory, now: Date): Why[] => {
  const since = memory.choices().paidVoiceSince;
  if (since === undefined || typeof since !== "string" || day(since) === undefined) return [{ says: "Settings doesn’t have the day your paid voice plan started. The free plan allows no commercial use", ...SETTINGS }];
  return since > dayOf(now) ? [{ says: `Settings says your paid voice plan starts on ${inDays(since)}, which has not come yet`, ...SETTINGS }] : [];
};
// Why the voice that is there can't be approved or made into a video.
export const unfit = (memory: Memory, now: Date, v: Stands): Why[] => {
  if (!v.recorded) return [{ says: v.other ? "The recording is of other words, or by another narrator" : "Nothing is recorded yet" }];
  const paid = paidWhy(memory, now), since = memory.choices().paidVoiceSince;
  if (paid.length) return paid;
  return [
    ...(v.recordedOn! < since! ? [{ says: `It was recorded on ${inDays(v.recordedOn!)}, before your paid plan started on ${inDays(since!)}, so it can’t be used. Record it again` }] : []),
    ...(v.missing.includes("sound") ? [{ says: "The sounds are not mixed with this voice yet" }] : []),
    ...(v.missing.includes("frames") ? [{ says: "The pictures have not passed their check with this voice yet" }] : []),
  ];
};

// Whether writing it here loses notes of a person. The file every post starts with has only ours.
export const losesNotes = (root: string, slug: string, file: "story.ts" | "post.ts") => {
  const starter = join(root, "topics", "_template", file), read = (f: string) => readFileSync(f, "utf8");
  return byHand(root, slug, file) && !(existsSync(starter) && read(starter).replace("__SLUG__", slug) === read(join(root, "topics", slug, file)));
};

// ---- steps and jobs ----
const NAMED: Record<Approvable, [what: string, page: string]> = { words: ["words", "words"], photos: ["photos", "look"], look: ["look", "look"], voice: ["voice", "voice"] };
export const notApproved = (st: State, ...needs: Approvable[]): Why[] => {
  if (!st.next || (needs.length && !needs.some((n) => !st.approved.includes(n)))) return [];
  const [what, page] = NAMED[st.next];
  return [{ says: `The ${what} ${what === "words" || what === "photos" ? "have" : "has"} to be approved first`, to: `/create/${st.slug}/${page}`, label: `Open ${page[0].toUpperCase()}${page.slice(1)}` }];
};
export const working = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["going", "waiting"] })[0] as JobRecord | undefined;
// Asked again right before anything is started or written, with nothing waited for in between, so two presses are one.
export const free = (ctx: Ctx, slug: string) => {
  if (working(ctx, slug)) throw new Refused("Something is already being done for this post. Wait for it, or stop it first");
  if (ctx.memory.usedBy(slug)) throw new Refused("A connected app is working on this post. Wait for it, or stop it there first");
};
// The last run of these, if it did not end well and what it worked from is still the same.
export const wentWrong = (ctx: Ctx, slug: string, whats: string[]) => {
  const last = ctx.memory.jobs({ slug, kind: "run" }).find((j) => whats.includes(j.what));
  if (!last || (last.state !== "failed" && last.state !== "stopped")) return undefined;
  const files = ["carousel.ts", "slides.tsx", ...DRAWN_FROM].map((f) => join(ctx.root, "topics", slug, f)).filter((f) => existsSync(f));
  return files.some((f) => statSync(f).mtimeMs > Date.parse(last.ended ?? last.began)) ? undefined : last;
};
// A recording goes on by itself when Jauntcut is closed under it. While a job is known, that says it already.
export const stillRecording = (ctx: Ctx, slug: string): Why[] => (!working(ctx, slug) && recordingNow(ctx.root, slug) ? [{ says: "A recording of this post is still running. Load the page again in a minute" }] : []);
export const said = (j: JobRecord) => `${(j.why ?? "").split("\n").filter(Boolean).map((l) => `<p>${safe(plain(l))}</p>`).join("")}${j.said.length ? more("What it said", `<ul class="rows">${j.said.slice(-20).map((l) => `<li>${safe(l)}</li>`).join("")}</ul>`) : ""}`;
export const stillsWrong = (slug: string, failed: string[]) =>
  failed.length ? `${note(`Some pictures did not pass. <a href="/create/${safe(slug)}/look">Put them right in Look</a>`, "wrong")}<ul class="rows">${failed.map((f) => `<li>${safe(f)}</li>`).join("")}</ul>` : "";

// What a check says, without commands and file names.
const FILES: Record<string, string> = { "story.ts": "The script", "carousel.ts": "The words", "scenes.tsx": "The design", "slides.tsx": "The design", "voice.json": "The voice", "voice.mp3": "The voice", "sound.json": "The sounds", "map.json": "The map", "photos.json": "The photos" };
const WORDS: [RegExp, string | ((...m: string[]) => string)][] = [
  [/^(?:topics|public)\/[a-z0-9-]+\/([a-z.0-9]+) changed after .* was made: make it again$/, (all, f) => `${FILES[f] ?? all} changed after it was made: make it again`],
  [/^the video has not passed its last check\..*$/s, "The video has not passed its last check: make it again"],
  [/^the free voice plan allows no commercial use: .*$/, "The free voice plan allows no commercial use: put the day the paid plan started in Settings, then save the caption again"],
  [/: npm run voice \S+ again$/, ": record it again in Voice"],
  [/: npm run (render|carousel) \S+$/, ": make it again"],
  [/^(it was only good until )(\S+): .*$/, (_, a, d) => `${a}${inDays(d)}. Read its sources again. Only if it still holds, give a later day as goodUntil in its file post.ts`],
];
export const plain = (problem: string) => {
  const s = WORDS.reduce((p, [from, to]) => p.replace(from, to as string), problem);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
