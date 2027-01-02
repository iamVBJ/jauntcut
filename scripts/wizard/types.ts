// What the parts of the wizard agree on. Each step is a file of its own in this folder: a page made on
// this Mac's side, what its buttons do, and the jobs it gives the assistant.
import type { z } from "zod";
import type { Language } from "../../src/language";
import type { Idea } from "../idea-rules";
import type { Choice } from "../country-rules";
import type { Memory } from "../memory";
import type { Span, VoicePlan } from "../voice-plan";

export const STEPS = ["idea", "directions", "words", "look", "voice", "preview", "finish"] as const;
export type StepName = (typeof STEPS)[number];
// What each step is called on the screen. Its code name and its address stay as they are.
export const STEP: Record<StepName, string> = { idea: "Idea", directions: "Outline", words: "Research", look: "Design", voice: "Voice", preview: "Preview", finish: "Final files" };
export type Approvable = "words" | "photos" | "look" | "voice"; // photos: only for a post with real ones
export type Look = "drawn" | "photos" | "both"; // both: only a video, and only in a style that asks for it
export const withPhotos = (l: Look | undefined) => l === "photos" || l === "both";

export type IdeaState = "suggested" | "later" | "no" | "made";
export type IdeaFrom = "list" | "explore" | "angle";
export type KeptIdea = { id: number; idea: Idea; list: string; from: IdeaFrom; state: IdeaState; posts: string[] }; // list: the day it was found
export type Post = { slug: string; idea?: number; look?: Look; started: string };
export type Posted = { post: string; where: string; day: string };
export type PageRead = { url: string; day: string; claim: string };
export type Narrator = { id: string; name: string };
export type Choices = {
  ideas: Choice; // who for, about where, which kinds, which languages to look in
  language: Language | "en"; // the one a new post starts in
  look: Look;
  style?: string; // the one the next directions are to be told in, from "Use it" on the Styles page
  styleNames?: Record<string, { name: string; says: string }>; // what the person calls built-in styles, by their id
  postNames?: Record<string, { name: string; says: string }>; // what the person calls posts, by their folder. Their files keep the title they have
  narrators: Record<Language | "en", Narrator>; // each has one from the start: ../first-voices.ts
  paidVoiceSince?: string; // the first day the voice plan is known to be paid. Never guessed. This and the next two: ../voice-plan.ts
  voicePlan?: VoicePlan;
  voicePaid?: Span[];
};
// A line that states no fact, why the assistant says so, and whether the person agreed.
export type NoSource = { text: string; why: string; agreed: boolean };

// ---- jobs ----
export const BUSY = "Jauntcut is still working on this post. Wait until it is done, or press Stop";
export const BUSY_SHORT = "Wait until the current job is done"; // beside buttons that come again and again
export const ELSEWHERE = "Another app is working on this post. Wait until it is done, or stop it there";
export type JobState = "waiting" | "going" | "done" | "failed" | "paused" | "stopped"; // paused: the plan's limit was reached
export type JobRecord = {
  id: number; kind: string; // a JobKind's name, or "run" for our own commands
  what: string; slug?: string; state: JobState;
  said: string[]; // plain lines, the newest last
  why?: string; // why it failed, waits or was paused
  until?: string; // when the plan's limit ends, if it was given
  input: Record<string, unknown>; result?: unknown; settled: boolean; // settled: its result was used or turned down
  session?: string; pid?: number; began: string; ended?: string;
};
// The recording of single lines: which lines of which post, by the print each has (../voice-print.ts). One that joins them is none.
export const LINE_VOICE = "line-voice";
export const linesRecorded = (steps: unknown): { at: number; slug: string; prints: string[]; again: boolean } | undefined => {
  const all = Array.isArray(steps) ? (steps as string[][]) : [], at = all.findIndex((s) => s[0] === LINE_VOICE && s[2] !== "join");
  return at < 0 ? undefined : { at, slug: all[at][1], prints: (all[at].find((w) => w.startsWith("as="))?.slice(3) ?? "").split(",").filter(Boolean), again: all[at].includes("again") };
};
// One that was asked for from the text of a post, or `slug`'s only. Its job has no post of its own: it touches nothing of it but takes/, so all else goes on beside it.
export const isLineVoice = (j: JobRecord, slug?: string) => {
  const l = j.kind === "run" && !j.slug ? linesRecorded(j.input.steps) : undefined;
  return !!l && (slug === undefined || l.slug === slug);
};
export type Runner = {
  // Gives the assistant a job. It may have to stand in line. Refused while another job works on the same post, unless its kind says they can be there together.
  think(kind: string, about: { slug?: string; what: string; input?: Record<string, unknown> }): number;
  // Runs our own commands one after the other, each [npm script, ...words]. Heavy ones go one at a time on the whole Mac.
  run(steps: string[][], about: { slug?: string; what: string; heavy: boolean; then?: { kind: string; what: string; input?: Record<string, unknown> }; evenIfFailed?: boolean }): number;
  stop(id: number): Promise<void>;
  goOn(id: number): number; // continues a paused, stopped or failed one, or starts it again
};
// What a job's tool may use. It runs in a process of its own, started for that one job.
export type ToolCtx = {
  root: string; memory: Memory; job: JobRecord; now: Date;
  handIn(result: unknown): void; // becomes the job's result. Once more replaces it
  say(line: string): void; // a line for the page
  opened(url: string): string | undefined; // the day this job really read that page. A source it didn't read doesn't count
  command(script: string, ...words: string[]): Promise<{ code: number; said: string }>; // one of our npm scripts
};
export type ToolReply = string | ({ text: string } | { picture: string })[]; // picture: a file, shown smaller
export type JobTool<S extends z.ZodRawShape = z.ZodRawShape> = { name: string; description: string; input: z.ZodObject<S>; run(ctx: ToolCtx, given: z.infer<z.ZodObject<S>>): Promise<ToolReply> };
export type JobKind = {
  name: string;
  web: boolean; // never together with `code`
  code: boolean; // whether it hands in a design, which is code that runs here
  draws: boolean; // it draws stills, so it needs the heavy place too
  turns: number;
  effort?: "low" | "medium" | "high"; // how long it may think before each step. None: as the program has it
  beside?(input: Record<string, unknown>, other: JobRecord): boolean; // whether one with this input may stand in line while that other job of the same post waits or runs. None: never
  kept?: false; // its conversation is never saved on the Mac, so after a break it starts from the beginning
  tools: JobTool[];
  prompt(ctx: Omit<ToolCtx, "handIn" | "say" | "opened" | "command">): Promise<{ system: string; ask: string }>;
  done?(result: unknown): string | undefined; // why it is not finished, though the assistant stopped
};
// So that a tool's own input type is kept while it goes in a list with others.
export const tool = <S extends z.ZodRawShape>(t: JobTool<S>): JobTool => t as unknown as JobTool;

// ---- pages ----
export type Connected = "missing" | "signedout" | "ready"; // whether the assistant can be given jobs
// Where a post plays without being made: the address of its frame. `version` changes when the post does.
export type Live = { at(slug: string, version: string): Promise<string> };
export type Ctx = { root: string; now: Date; memory: Memory; runner: Runner; assistant: Connected; live?: Live };
export type Body = Record<string, unknown>;
// What a person is asked before a line is recorded: the post still uses the voice `was`, and `about` is the one chosen in Settings.
export type Ask = { sort: "voice"; was: string; about: string };
export type Reply = { go?: string; job?: number; say?: string; ask?: Ask[]; changed?: boolean }; // go: the page to open next. With none, the page loads again. ask: nothing was recorded yet. changed: whether a page that asked by itself now shows something else
export type Action = (ctx: Ctx, body: Body) => Promise<Reply>;
export type At = { slug?: string; idea?: number; query: URLSearchParams; name?: string }; // name: what the page is called where it stands outside the steps
export type StepPage = { title: string; body: string };
export type StepModule = {
  page(ctx: Ctx, at: At): Promise<StepPage>; // body: HTML, everything from a file or the web through safe()
  actions: Record<string, Action>;
  file?(ctx: Ctx, slug: string, name: string): Promise<{ file: string; type: string } | undefined>; // GET /create/<slug>/<step>/file/<name>
};
// For what a person can put right. Its words are shown as they are. `see`: the page of ours where it can be done, shown as a link behind them.
export class Refused extends Error { constructor(why?: string, readonly see?: { go: string; label: string }) { super(why); } }
// What the page itself should have sent. Its name in the code helps only whoever reads the Terminal.
const left = (name: string, why: string) => {
  console.error(`${name} ${why}`);
  return new Refused("Something is missing. Reload the page and try again");
};
export const text = (b: Body, name: string): string => {
  const v = b[name];
  if (typeof v !== "string") throw left(name, "is missing");
  if (!v.trim()) throw new Refused("Fill in the empty field first"); // it was sent, with nothing typed in it
  return v.trim();
};
export const number = (b: Body, name: string): number => {
  const v = Number(b[name]);
  if (b[name] === undefined || b[name] === "" || !Number.isInteger(v)) throw left(name, "is not a number");
  return v;
};
