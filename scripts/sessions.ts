// Which session the next step of a post goes on with, and when it gets a new one. What a session is, is in its control block: one row in
// the database for each (Session in wizard/types.ts). Nothing that matters is only in a session: a new one is told how things stand now.
import { z } from "zod";
import { versionOf } from "./mcp-files";
import type { Memory } from "./memory";
import type { JobKind, JobRecord, Seen, Session } from "./wizard/types";

export const LARGE = 80_000; // tokens. Every answer reads all of it again, so beyond this a new one costs less
// How long it is cheap to go on: the service keeps what it read for an hour, or for 5 minutes, and a little is left off.
export const HOUR = 55 * 60_000, SHORT = 4 * 60_000;
export const FAILS = 2; // as many steps that failed in a row end it
// Why a session isn't gone on with.
export const ENDS = { over: "the post was started over", gone: "its conversation is gone", rules: "its rules or tools have changed", model: "the model has changed", failed: "the last steps in it failed", cold: "it was left for too long", large: "it has grown too large", busy: "another step works in it", moved: "the program gave it another number", anew: "a new one was asked for" } as const;

export type Wanted = { rules: string; tools: string; effort?: string; large?: number; anew?: boolean };
// The tools of a kind, letter for letter as far as they are ours.
export const toolsText = (kind: JobKind) => JSON.stringify([kind.web && !kind.code, ...kind.tools.map((t) => [t.name, t.description, z.toJSONSchema(t.input, { io: "input", unrepresentable: "any" })])]);

// `on`: the one to go on with. `begun`: this very step was begun in it, and not finished. Else why there is none, if there was one before.
export type Choice = { on: string; begun: boolean; why?: undefined } | { on: undefined; why?: string };
// To be called in one go with writing down what was chosen, so that two windows never take the same one.
export const choose = (memory: Memory, job: JobRecord, sort: string, want: Wanted, now: Date): Choice => {
  // A step that was begun goes on where it was, whatever the age or the size. Only there is what it has read.
  const own = job.session === undefined ? undefined : memory.session(job.session), dead: string[] = [ENDS.over, ENDS.gone];
  if (job.session !== undefined && !(own?.why && dead.includes(own.why))) return { on: job.session, begun: true };
  const last = job.slug === undefined ? undefined : memory.sessions(job.slug, sort)[0];
  if (!last) return { on: undefined };
  const model = memory.lastModel();
  const why = last.ended ? last.why
    : want.anew ? ENDS.anew
    : memory.jobs({ slug: job.slug, states: ["going"] }).some((o) => o.id !== job.id && o.session === last.id) ? ENDS.busy
    : last.rules !== want.rules || last.tools !== want.tools || last.effort !== want.effort ? ENDS.rules
    : model !== undefined && last.model !== undefined && last.model !== model ? ENDS.model
    : last.failed >= FAILS ? ENDS.failed
    : last.warm === undefined || last.warm <= now.toISOString() ? ENDS.cold
    : (last.size ?? 0) > (want.large ?? LARGE) ? ENDS.large : undefined;
  return why === undefined ? { on: last.id, begun: false } : { on: undefined, why };
};

// What the session has been shown, once it is shown `now` as well: parts that are another than before are not known for sure until the step went
// well, as it may have been stopped before it read them. So the next step is told them again.
export const unsure = (had: Session["seen"], now: Session["seen"]): Session["seen"] => Object.fromEntries(Object.entries(had).filter(([k, v]) => !(k in now) || now[k] === v));

// What a request tells, part by part, each under a name. A session that was shown a part is told it again only once it is another.
export type Told = { name: string; what: string; text: string };
export const teller = (seen: Seen | undefined) => {
  const now: Seen = {};
  return { now, tell: (all: Told[]): string[] => all.flatMap(({ name, what, text }) => {
    now[name] = versionOf(text);
    if (!seen) return text ? [text] : [];
    if (seen[name] === now[name]) return [];
    return text ? [`${what}, in place of what may have been said of it before:\n${text}`] : [`${what}: nothing. What may have been said of it before no longer holds.`];
  }) };
};
// In what it was shown stands also which step got its request for certain, as it was answered in it.
export const STEP = "step";
