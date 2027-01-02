// Collects the leads of the day by itself: when the app opens, and when a new day begins while it is open. It only reads public pages, and every
// answer is kept for the day (ask.ts), so that "Get ideas" has them at once. Turning leads into ideas uses the plan: that is always asked for.
import { type Choice, kindsOf } from "../country-rules";
import { languagesOf } from "../idea-languages";
import { dayOf } from "../next-step";
import { gatheredOn } from "./leads";
import { type Ctx, type JobRecord, Refused } from "./types";

export const COLLECT = "Collecting topics for new ideas"; // what the run is called, by which it is known again
export const GATHERS = ["Finding new ideas", "Look for new ideas"]; // one that somebody pressed for, and what it was called before
const TRIES = 3; // in a day, where something could not be read

const isOn = (j: JobRecord) => ["waiting", "going"].includes(j.state);
const mine = (ctx: Pick<Ctx, "memory">) => ctx.memory.jobs({ kind: "run" }).filter((j) => j.what === COLLECT);
const print = (c: Choice) => JSON.stringify([c.for, c.about, kindsOf(c), languagesOf(c)].map((l) => [...l].sort()));
// All that is chosen now was asked for today, and all of it could be read.
const isThere = ({ root, memory, now }: Pick<Ctx, "root" | "memory" | "now">) => {
  const g = gatheredOn(root, dayOf(now));
  return !!g && !g.unread.length && print(g.choice) === print(memory.choices().ideas);
};

export const collectAhead = (ctx: Pick<Ctx, "root" | "memory" | "now" | "runner">) => {
  const { memory, now, runner } = ctx;
  if (memory.jobs({ states: ["waiting", "going"] }).some((j) => j.kind === "shortlist" || (j.kind === "run" && [COLLECT, ...GATHERS].includes(j.what)))) return;
  const before = mine(ctx).filter((j) => dayOf(new Date(j.began)) === dayOf(now));
  // Somebody pressed Stop: not again today. One that ended because the app was closed says so, and goes on where it was.
  if (before.some((j) => j.state === "stopped" && !j.why) || before.filter((j) => j.state !== "stopped").length >= TRIES || isThere(ctx)) return;
  runner.run([["ideas"]], { what: COLLECT, heavy: false });
};

// Somebody pressed for ideas while it collects. Their search takes over and asks only for what is not there yet.
export const endCollecting = async (ctx: Pick<Ctx, "memory" | "runner">) => {
  for (const j of mine(ctx)) if (isOn(j)) {
    try {
      await ctx.runner.stop(j.id);
    } catch (e) {
      if (!(e instanceof Refused)) throw e; // in another window: it goes on there
    }
  }
};
