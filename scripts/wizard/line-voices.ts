// Hearing the lines of a video one by one: for its page how each line stands, and what the buttons beside them do. Pressing one that
// says what it costs is the yes. The recording itself is ../line-voice.ts, which looks at all of it again before any charge.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { hasVoiceKey } from "../env-file";
import { ENDED } from "../first-voices";
import { dayOf } from "../next-step";
import { tooOld } from "../post-rules";
import type { Plan } from "../voice-plan";
import { lineToRecord } from "../voice-print";
import { loadPost, loadStory, saveStory, versionIn, wizardKind } from "./files";
import { alsoNeeded, cantSay, costOf, isDone, linesIn, type LineStand } from "./line-takes";
import { askPlan, saysPaid } from "./plan-ask";
import { freeBeside, inPlain, losesNotes, plain, planClosed, voiceStands, type Why } from "./stands";
import { putWhole, recordingNow, takesDir, waiting } from "./takes";
import { type Action, type Ctx, type JobRecord, LINE_VOICE, linesRecorded, type Narrator, number, Refused, type Reply, text } from "./types";

export type LineVoice = {
  n: number; print: string;
  state: "none" | "recording" | "ready" | "failed";
  why?: string; job?: number;
  src?: string; from?: number; to?: number; seconds?: number; // from, to: only where src holds a whole recording
  take?: string; // the newest recording of it, sent back with "Record again"
  playOnly?: true; // it can be played, but no pause was heard beside it, so it can't be joined: the video needs it recorded again
  needs?: { lines: number[]; cost: number }; // only with a recording of all of this text: once this line is recorded again, the video can use that only if these are recorded too
  cost: number; days: string[];
};
export type VoiceQuestion = { now: Narrator; wanted: Narrator; ended?: true; says: string; loses?: string };
export type LineVoices = { voice: Narrator; key: boolean; plan: Why[]; sayPaid?: string; voiceQuestion?: VoiceQuestion; lines: LineVoice[] };

// ---- jobs ----
const didOf = (j: JobRecord) => (j.result as { did?: number } | undefined)?.did ?? 0;
// The jobs that record lines of this post, the newest first: asked for one by one, or all that were missing.
const recordings = (ctx: Ctx, slug: string) => ctx.memory.jobs({ kind: "run" }).flatMap((job) => {
  const l = linesRecorded(job.input.steps);
  return l?.slug === slug ? [{ job, prints: l.prints, over: didOf(job) > l.at }] : [];
});
const LATE = ["waiting", "going"];
const goingOf = (all: ReturnType<typeof recordings>, print: string) => all.find((r) => LATE.includes(r.job.state) && !r.over && r.prints.includes(print))?.job;
export const linesGoing = (ctx: Ctx, slug: string) => recordings(ctx, slug).some((r) => LATE.includes(r.job.state) && !r.over);
// Why the last recording of a line did not work, if nothing was recorded since.
const wrongOf = (all: ReturnType<typeof recordings>, print: string, recorded = ""): string | undefined => {
  const last = all.find((r) => r.prints.includes(print))?.job;
  if (!last || (last.state !== "failed" && last.state !== "stopped") || recorded >= last.began) return undefined;
  if (last.why) return plain(last.why.split("\n")[0]);
  return last.said.length ? "The recording was stopped. ElevenLabs may still have charged you" : undefined; // stopped before it began
};

// ---- whose voice ----
const answered = (root: string, slug: string) => join(takesDir(root, slug), "voice-kept.json"); // { voice, wanted }: this voice was kept, though that one is chosen in Settings
export const voiceQuestion = (ctx: Ctx, slug: string, s: Story): VoiceQuestion | undefined => {
  const now = s.voice, wanted = ctx.memory.choices().narrators[s.language ?? "en"];
  if (now.id === wanted.id) return undefined;
  try {
    const kept = JSON.parse(readFileSync(answered(ctx.root, slug), "utf8")) as { voice?: string; wanted?: string };
    if (now.id && kept.voice === now.id && kept.wanted === wanted.id) return undefined;
  } catch {
    // nobody was asked yet
  }
  const whole = voiceStands(ctx.root, slug, s).recorded, some = whole ? 0 : linesIn(ctx.root, slug, s).filter((l) => l.piece).length;
  const loses = [whole ? `The recording by ${now.name} can no longer be used, and a new one costs about ${spokenText(s.lines).length.toLocaleString("en-US")} ElevenLabs credits.` : some ? `${some} ${some === 1 ? "line" : "lines"} recorded by ${now.name} will need recording again.` : "", losesNotes(ctx.root, slug, "story.ts") ? "Notes in the file of this post may be lost. Jauntcut keeps a copy of the old file." : ""].filter(Boolean).join(" ");
  return { now: { id: now.id, name: now.name }, wanted: { id: wanted.id, name: wanted.name }, ...(now.id === ENDED ? { ended: true } : {}), says: now.id ? `This post still uses ${now.name}. Your voice is ${wanted.name} now.` : `This post has no voice yet. Your voice is ${wanted.name}.`, ...(loses ? { loses } : {}) };
};

// ---- for the page ----
export const lineVoices = (ctx: Ctx, slug: string, s: Story): LineVoices => {
  const all = recordings(ctx, slug), says = saysPaid(ctx.memory.choices()), question = voiceQuestion(ctx, slug, s);
  const inVideo = voiceStands(ctx.root, slug, s).recorded; // a recording of this very text is in place, and all of it is used
  const stands = linesIn(ctx.root, slug, s), lines = stands.map((l): LineVoice => {
    const { n, line, print, piece, take, wrong } = l, needs = inVideo ? alsoNeeded(stands, n) : [];
    const going = goingOf(all, print), at = `/voice/${slug}`;
    const why = going ? undefined : wrong ? `The ${piece ? "newest " : ""}recording of this line was paid for and can’t be used: ${inPlain(wrong)}${piece ? ". This is an older recording" : ""}` : wrongOf(all, print, piece?.recorded);
    return {
      n, print, state: going ? "recording" : piece ? "ready" : why ? "failed" : "none", ...(why ? { why } : {}), ...(going ? { job: going.id } : {}),
      ...(piece?.whole ? { src: `${at}/take-${piece.take}.mp3`, from: piece.whole.from, to: piece.whole.to } : piece ? { src: `${at}/line-${print}${piece.older ? `-${piece.take}` : ""}.mp3?made=${piece.take}` } : {}),
      ...(piece ? { seconds: piece.seconds } : {}), ...(take ? { take } : {}), ...(piece && !isDone(l) && !inVideo ? { playOnly: true } : {}), ...(needs.length ? { needs: { lines: needs.map((o) => o.n), cost: costOf(needs) } } : {}), cost: spokenText([line]).length, days: piece ? [dayOf(new Date(piece.recorded))] : [],
    };
  });
  return { voice: { id: s.voice.id, name: s.voice.name }, key: hasVoiceKey(ctx.root), plan: planClosed(ctx.memory), ...(says ? { sayPaid: says } : {}), ...(question ? { voiceQuestion: question } : {}), lines };
};

// ---- the buttons ----
const storyOf = async (ctx: Ctx, slug: string) => {
  if (wizardKind(ctx.root, slug) !== "story") throw new Refused("Carousels have no voice");
  const was = versionIn(ctx.root, slug, "story.ts"), s = await loadStory(ctx.root, slug);
  return { s, was };
};
const NONE = "Nothing was recorded or charged";
const OLD = `This line or the voice changed after you opened this page. ${NONE}. Reload the page`;
type Wanted = { n: number; print: string; again: boolean; take?: string }; // take: the one the page has, which a new one is asked for in place of
// The line as it stands now, if it may be recorded: `job` if it is being recorded already. The same is asked twice, before and after the plan is read.
const mayRecord = async (ctx: Ctx, slug: string, s: Story, { n, print, again, take }: Wanted): Promise<{ line: LineStand; job?: number }> => {
  const line = linesIn(ctx.root, slug, s)[n - 1];
  if (line?.print !== print) throw new Refused(OLD);
  const job = goingOf(recordings(ctx, slug), print)?.id;
  if (job !== undefined) return { line, job };
  const whole = ctx.memory.jobs({ slug, kind: "run", states: ["going", "waiting"] }).some((j) => ((j.input.steps ?? []) as string[][]).slice(didOf(j)).some(([script]) => script === "voice" || script === LINE_VOICE));
  if (whole || (recordingNow(ctx.root, slug) && !linesGoing(ctx, slug))) throw new Refused("This post is being recorded. Wait until it is done, then reload the page");
  if (again && take !== undefined && take !== line.take) throw new Refused(`The recording changed after you opened this page. ${NONE}. Reload the page`);
  if (!again && line.piece) throw new Refused("This line is already recorded, so nothing was charged. Reload the page to hear it");
  const why = cantSay(line.line, s.language) ?? tooOld(await loadPost(ctx.root, slug), dayOf(ctx.now)).map(plain)[0];
  if (why) throw new Refused(`${why}. ${NONE}`);
  if (!/^[A-Za-z0-9]+$/.test(s.voice.id)) throw new Refused(`This post has no voice chosen yet. ${NONE}`);
  const paid = !again && waiting(ctx.root, slug, s);
  if (paid && !paid.wrong) throw new Refused("You paid for a recording of this whole text already. Use it in Voice, it costs nothing", { go: `/create/${slug}/voice`, label: "Open Voice" });
  return { line };
};
const start = (ctx: Ctx, slug: string, { n, print, again }: Wanted, line: LineStand) => ctx.runner.run([[LINE_VOICE, slug, `as=${print}`, ...(again && line.take ? ["again", `over=${line.take}`] : [])]], { what: `Recording line ${n}`, heavy: false });
const recordOne = async (ctx: Ctx, slug: string, b: Record<string, unknown>, wanted: Wanted, ask: (key: string) => Promise<Plan>): Promise<Reply> => {
  const before = await mayRecord(ctx, slug, (await storyOf(ctx, slug)).s, wanted);
  if (before.job !== undefined) return { job: before.job };
  await askPlan(ctx, b, ask);
  const { s, was } = await storyOf(ctx, slug), { line, job } = await mayRecord(ctx, slug, s, wanted);
  if (versionIn(ctx.root, slug, "story.ts") !== was) throw new Refused(OLD);
  return { job: job ?? start(ctx, slug, wanted, line) };
};

export const lineActions = (ask: (key: string) => Promise<Plan>): Record<"line" | "use-voice" | "keep-voice", Action> => ({
  async line(ctx, b) {
    const slug = text(b, "slug"), { s } = await storyOf(ctx, slug), wanted: Wanted = { n: number(b, "n"), print: text(b, "print"), again: b.again === true, ...(b.take === undefined ? {} : { take: text(b, "take") }) };
    if (!s.lines[wanted.n - 1] || lineToRecord(s.lines[wanted.n - 1], s) !== wanted.print) throw new Refused(OLD);
    const q = voiceQuestion(ctx, slug, s);
    if (q) return { ask: [{ sort: "voice", was: q.now.name, about: q.wanted.name }] };
    return recordOne(ctx, slug, b, wanted, ask);
  },
  // The whole post gets the voice from Settings. With a line, that is recorded by it at once: all that could refuse it is asked before the text is changed.
  async "use-voice"(ctx, b) {
    const slug = text(b, "slug"), id = text(b, "narrator"), { s, was } = await storyOf(ctx, slug), voice = ctx.memory.choices().narrators[s.language ?? "en"];
    if (voice.id !== id) throw new Refused("The voice in Settings changed after you opened this page. Reload the page");
    const next: Story = { ...s, voice: { id: voice.id, name: voice.name } }, n = b.n === undefined ? undefined : number(b, "n"), line = n === undefined ? undefined : s.lines[n - 1];
    if (n !== undefined && (!line || ![lineToRecord(line, s), lineToRecord(line, next)].includes(text(b, "print")))) throw new Refused(OLD);
    const wanted = line && { n: n!, print: lineToRecord(line, next), again: false }, known = !!line && !!linesIn(ctx.root, slug, next)[n! - 1].piece; // known: it was recorded by that voice before
    if (wanted && !known) {
      await mayRecord(ctx, slug, next, wanted);
      await askPlan(ctx, b, ask);
    }
    if (s.voice.id !== id) {
      if (versionIn(ctx.root, slug, "story.ts") !== was) throw new Refused(OLD);
      freeBeside(ctx, slug);
      saveStory(ctx.root, slug, next, was);
    }
    if (!wanted || known) return {};
    const { line: stands, job } = await mayRecord(ctx, slug, (await storyOf(ctx, slug)).s, wanted);
    return { job: job ?? start(ctx, slug, wanted, stands) };
  },
  async "keep-voice"(ctx, b) {
    const slug = text(b, "slug"), { s } = await storyOf(ctx, slug), wanted = ctx.memory.choices().narrators[s.language ?? "en"];
    if (s.voice.id !== text(b, "narrator") || wanted.id !== text(b, "wanted")) throw new Refused("The voice changed after you opened this page. Reload the page");
    const line: Wanted | undefined = b.n === undefined ? undefined : { n: number(b, "n"), print: text(b, "print"), again: false };
    putWhole(answered(ctx.root, slug), JSON.stringify({ voice: s.voice.id, wanted: wanted.id }));
    return line && !linesIn(ctx.root, slug, s)[line.n - 1]?.piece ? recordOne(ctx, slug, b, line, ask) : {};
  },
});

// ---- for the Voice step ----
// How many lines have a recording that can be joined, and which have none. newer: those with a newer one than what is in place was made
// of, and `whole` those of them that are out of a whole recording. back: those that would come from an older one than that, as they can't be cut out of it.
export const gathered = (ctx: Ctx, slug: string, s: Story, placed: { recorded?: string; joined: { recorded: string }[] }) => {
  const all = linesIn(ctx.root, slug, s), missing = all.filter((l) => !isDone(l));
  const newer = all.filter((l, i) => !!l.piece && l.piece.recorded > (placed.joined[i]?.recorded ?? placed.recorded ?? "")), back = all.filter((l) => l.joins && l.joins !== l.piece);
  return { all: all.length, done: all.length - missing.length, missing, cost: costOf(missing), newer: newer.map((l) => l.n), whole: newer.filter((l) => l.piece!.whole).map((l) => l.n), back: back.map((l) => l.n) };
};
