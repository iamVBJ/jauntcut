// What the parts of the wizard agree on. Each step is a file of its own in this folder: a page made on
// this Mac's side, what its buttons do, and the jobs it gives the assistant.
import type { z } from "zod";
import type { Language } from "../../src/language";
import type { Idea } from "../idea-rules";
import type { Choice } from "../country-rules";
import type { Memory } from "../memory";

export const STEPS = ["idea", "directions", "words", "look", "voice", "preview", "finish"] as const;
export type StepName = (typeof STEPS)[number];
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
  narrators: Partial<Record<Language | "en", Narrator>>;
  paidVoiceSince?: string; // the day the paid voice plan began. Never guessed
};
// A line that states no fact, why the assistant says so, and whether the person agreed.
export type NoSource = { text: string; why: string; agreed: boolean };

// ---- jobs ----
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
export type Runner = {
  // Gives the assistant a job. It may have to stand in line. Refused while another job works on the same post.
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
export type Reply = { go?: string; job?: number; say?: string }; // go: the page to open next. With none, the page loads again
export type Action = (ctx: Ctx, body: Body) => Promise<Reply>;
export type At = { slug?: string; idea?: number; query: URLSearchParams };
export type StepPage = { title: string; body: string };
export type StepModule = {
  page(ctx: Ctx, at: At): Promise<StepPage>; // body: HTML, everything from a file or the web through safe()
  actions: Record<string, Action>;
  file?(ctx: Ctx, slug: string, name: string): Promise<{ file: string; type: string } | undefined>; // GET /create/<slug>/<step>/file/<name>
};
// For what a person can put right. Its words are shown as they are.
export class Refused extends Error {}
export const text = (b: Body, name: string): string => {
  const v = b[name];
  if (typeof v !== "string" || !v.trim()) throw new Refused(`${name} is missing`);
  return v.trim();
};
export const number = (b: Body, name: string): number => {
  const v = Number(b[name]);
  if (b[name] === undefined || b[name] === "" || !Number.isInteger(v)) throw new Refused(`${name} is not a number`);
  return v;
};
