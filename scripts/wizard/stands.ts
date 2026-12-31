// What the Voice and Finish steps both go by: how a video's voice, sounds and stills stand, worked out from
// the files each time, and what keeps a step closed.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../../src/story/schema";
import { isFresh } from "../../src/story/sound";
import { ASSISTANT, DETAILS } from "../assistant";
import type { Memory } from "../memory";
import { dayOf, DRAWN_FROM, newest, voiceOn } from "../next-step";
import { plainProblem } from "../plain-words";
import { readJson } from "../topic-files";
import { NOT_FREE, paidOn, planWhy } from "../voice-plan";
import { madeSince } from "./drawn-from";
import { byHand } from "./files";
import type { State } from "./state";
import { isHalfWay, recordingNow, waiting } from "./takes";
import { type Approvable, BUSY, type Ctx, ELSEWHERE, type JobRecord, Refused, STEP, type StepName } from "./types";
import { more, note, safe } from "./ui";

export type Why = { says: string; to?: string; label?: string }; // to: the page where it is put right
export const inDays = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
export const whole = (says: string) => (/[.!?…]$/.test(says) ? says : `${says}.`); // the full stop comes where it is shown
const whyHtml = (w: Why) => `${safe(whole(w.says))}${w.to ? ` <a href="${safe(w.to)}">${safe(w.label ?? "Open it")}</a>` : ""}`;
// One box for all of them, however many there are.
export const whys = (all: Why[]) => all.length < 2 ? all.map((w) => note(whyHtml(w), "warn")).join("") : `<div class="note warn"><p><b>Do this first</b></p><ul>${all.map((w) => `<li>${whyHtml(w)}</li>`).join("")}</ul></div>`;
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

const SETTINGS = { to: "/settings?part=elevenlabs", label: "Open Settings" };
// Why nothing can be recorded now, as far as the plan goes. It is read again when somebody asks for a recording (voice.ts).
export const planClosed = (memory: Memory): Why[] => [planWhy(memory.choices())].filter((w) => !!w).map((says) => ({ says: says!, ...SETTINGS }));
const before = (recorded: string) => `This was recorded on ${inDays(recorded)}, before Jauntcut saw a paid ElevenLabs plan. ${NOT_FREE}`;
// Why the plan keeps a recording out of a post: on its own day none was seen that is paid, and nobody said there was one.
export const unpaid = (memory: Memory, recordedOn: string): Why[] => {
  const c = memory.choices(), since = c.paidVoiceSince;
  return paidOn(c, recordedOn) ? [] : [{ says: since && since < recordedOn ? `This was recorded on ${inDays(recordedOn)}. Jauntcut saw no paid ElevenLabs plan on that day. ${NOT_FREE}` : before(recordedOn) }];
};
// Why the voice that is there can't be approved or made into a video.
export const unfit = (memory: Memory, _now: Date, v: Stands): Why[] => {
  if (!v.recorded) return [{ says: v.other ? "The recording is of an older text or another voice. Make a new one" : "Make the recording first" }];
  return [
    ...unpaid(memory, v.recordedOn!),
    ...(v.missing.includes("sound") ? [{ says: "Add the background sounds first" }] : []),
    ...(v.missing.includes("frames") ? [{ says: "Check the pictures first" }] : []),
  ];
};

// Whether writing it here loses notes of a person. The file every post starts with has only ours.
export const losesNotes = (root: string, slug: string, file: "story.ts" | "post.ts") => {
  const starter = join(root, "topics", "_template", file), read = (f: string) => readFileSync(f, "utf8");
  return byHand(root, slug, file) && !(existsSync(starter) && read(starter).replace("__SLUG__", slug) === read(join(root, "topics", slug, file)));
};

// Beside a button that needs the assistant, and why it can't be pressed.
export const notConnected = (ctx: Ctx) => (ctx.assistant === "ready" ? undefined : `Connect ${ASSISTANT.name} in Settings first`);

// ---- steps and jobs ----
const NAMED: Record<Approvable, [what: string, page: StepName]> = { words: ["text", "words"], photos: ["photos", "look"], look: ["design", "look"], voice: ["voice", "voice"] };
export const notApproved = (st: State, ...needs: Approvable[]): Why[] => {
  if (!st.next || (needs.length && !needs.some((n) => !st.approved.includes(n)))) return [];
  const [what, page] = NAMED[st.next];
  return [{ says: `Approve the ${what} first`, to: `/create/${st.slug}/${page}`, label: `Open ${STEP[page]}` }];
};
export const working = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["going", "waiting"] })[0] as JobRecord | undefined;
// Asked again right before anything is started or written, with nothing waited for in between, so two presses are one.
export const free = (ctx: Ctx, slug: string) => {
  if (working(ctx, slug)) throw new Refused(BUSY);
  if (ctx.memory.usedBy(slug)) throw new Refused(ELSEWHERE);
};
// The last run of these, if it did not end well and what it worked from is still the same.
export const wentWrong = (ctx: Ctx, slug: string, whats: string[]) => {
  const last = ctx.memory.jobs({ slug, kind: "run" }).find((j) => whats.includes(j.what));
  if (!last || (last.state !== "failed" && last.state !== "stopped")) return undefined;
  const files = ["carousel.ts", "slides.tsx", ...DRAWN_FROM].map((f) => join(ctx.root, "topics", slug, f)).filter((f) => existsSync(f));
  return files.some((f) => statSync(f).mtimeMs > Date.parse(last.ended ?? last.began)) ? undefined : last;
};
// A recording goes on by itself when Jauntcut is closed under it. While a job is known, that says it already.
export const stillRecording = (ctx: Ctx, slug: string): Why[] => (!working(ctx, slug) && recordingNow(ctx.root, slug) ? [{ says: "The recording is still running. Reload the page in a minute" }] : []);
export const said = (j: JobRecord) => {
  const [why, raw] = (j.why ?? "").split(DETAILS), lines = [...j.said.slice(-20), ...(raw ? [raw] : [])];
  return `${why.split("\n").filter(Boolean).map((l) => `<p>${safe(plain(l))}</p>`).join("")}${lines.length ? more("Show details", `<ul class="rows">${lines.map((l) => `<li>${safe(l)}</li>`).join("")}</ul>`) : ""}`;
};
export const stillsWrong = (slug: string, failed: string[]) =>
  failed.length ? `${note(`Some pictures have problems. <a href="/create/${safe(slug)}/look">Fix them in ${STEP.look}</a>.`, "wrong")}<ul class="rows">${failed.map((f) => `<li>${safe(plain(f))}</li>`).join("")}</ul>` : "";

// What a check or a command says, for the page: without commands, file names and the words used in there. Only for
// showing: a line it doesn't know stays as it is. The lines of the checks themselves are in plain-words.ts.
const FILES: Record<string, string> = { "story.ts": "The script", "carousel.ts": "The text", "scenes.tsx": "The design", "slides.tsx": "The design", "voice.json": "The voice", "voice.mp3": "The voice", "sound.json": "The background sounds", "map.json": "The map", "photos.json": "The photos" };
const WORDS: [RegExp, string | ((...m: string[]) => string)][] = [
  [/^(?:topics|public)\/[a-z0-9-]+\/([a-z.0-9]+) changed after .* was made: make it again$/, (all, f) => `${FILES[f] ?? all} changed after this was made. Make it again`],
  [/^the video has not passed its last check\..*$/s, "The finished video has not passed its check. Make it again"],
  [/^the video is not the file that passed its last check: .*$/, "The finished video changed after it was checked. Make it again"],
  [/^the free voice plan allows no commercial use: .*$/, "This post does not say yet that its voice is from a paid ElevenLabs plan. Press Save the caption once more"],
  [/^the voice was recorded on (\S+), before the paid plan started on (\S+): npm run voice \S+ again$/, (_, on) => before(on)],
  [/^(?:nothing was recorded or charged: )?it was only good until (\S+): .*$/, (_, d) => `This news was valid until ${inDays(d)}. Check its sources again. If it is still true, ask ${ASSISTANT.name} to set a later date`],
  [/^the caption has to (?:credit|say)(?: a photo| of its map)?(?:, word for word:)? (.*)$/s, "Add this credit to the caption exactly as written: $1"],
  [/(\d+) letters, (\d+) at most/, "$1 characters, $2 at most"],
  // What a recording says (voice.ts, takes.ts).
  [/^there is not enough room on the disk to keep a recording, .* at least (\d+) MB free.*$/s, "Your Mac’s disk is almost full. Free at least $1 MB and try again. Nothing was recorded or charged"],
  [/^There is not enough room on the disk to keep it aside\..*$/, "Your Mac’s disk is full. Free some space and try again"],
  [/^a recording of this post is still running, .*$/, "This post is already being recorded. Wait until it is done. Nothing new was charged"],
  [/^the recording did not arrive in time, .*$/, "ElevenLabs did not answer in time. Nothing was saved, but you may have been charged"],
  [/^the recording did not arrive whole, .*$/, "The recording from ElevenLabs is not complete. Nothing was saved, but you may have been charged"],
  [/^ELEVENLABS_API_KEY is missing: .*$/, "Your ElevenLabs key is missing. Add it in Settings"],
  [/^voice service said \d+: .*\bvoice_not_found\b.*$/s, "ElevenLabs could not find this voice. Open it in the ElevenLabs Voice Library and add it to your voices, or choose another voice in Settings"],
  [/^voice service said (\d+)\b.*$/s, "ElevenLabs refused the request ($1)"],
  [/^the recording arrived and is kept, but could not be put in place: .*$/s, "The recording is safe but could not be used yet. Try again. You are not charged twice"],
  [/^the recording that was paid for could not be put in place: .*$/s, "The recording you paid for could not be used yet. Nothing new was charged"],
  [/^the words or the (?:narrator|voice) changed after you said yes, .*$/, "The text or the voice changed after you asked for the recording. Nothing was recorded or charged"],
  [/what the voice service sent can’t be read/, "the file from ElevenLabs can’t be read"],
  [/: npm run voice \S+ again$/, ". Make a new recording in Voice"],
  [/: npm run (render|carousel) \S+$/, ". Make it again"],
];
export const inPlain = (problem: string) => WORDS.reduce((p, [from, to]) => p.replace(from, to as string), plainProblem(problem)); // within a sentence
export const plain = (problem: string) => {
  const s = inPlain(problem);
  return s.charAt(0).toUpperCase() + s.slice(1);
};
