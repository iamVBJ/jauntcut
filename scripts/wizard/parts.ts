// A piece of work that several jobs do side by side and that is one thing to the person: one row among what runs, one Stop, one Continue.
// The first of them stands for all. Each other names it in its input, as `first`, and what it says is said there too (memory.sayInJob).
import type { Memory } from "../memory";
import { type JobRecord, Refused, type Runner } from "./types";

export const isPart = (j: Pick<JobRecord, "input">) => typeof j.input.first === "number"; // one of those after the first
export const firstOf = (j: Pick<JobRecord, "id" | "input">) => (typeof j.input.first === "number" ? j.input.first : j.id);

// How all of it stands. While one works all of it works, and it is done once every one of them is.
const AS: JobRecord["state"][] = ["going", "waiting", "paused", "failed", "stopped", "done"];
export const asOne = (its: JobRecord[]): JobRecord => {
  const all = [...its].sort((a, b) => a.id - b.id), [one] = all;
  if (all.length === 1) return one;
  const state = AS.find((s) => all.some((j) => j.state === s))!, now = all.filter((j) => j.state === state), ends = all.map((j) => j.ended);
  // That one of them is only thinking is no news while another says something new.
  const why = state === "going" && now.some((j) => !j.why) ? undefined : now.find((j) => j.why)?.why;
  return {
    ...one, state, why, until: now.find((j) => j.until)?.until, settled: all.every((j) => j.settled), began: now.map((j) => j.began).sort()[0], // what was through before it went on is no running time
    ended: ends.every((e) => e) ? ends.sort().at(-1) : undefined,
  };
};
// Every piece of work once, where its first one stood in the list.
export const inOnes = (jobs: JobRecord[]): { one: JobRecord; all: JobRecord[] }[] => {
  const sets = new Map<number, JobRecord[]>();
  for (const j of jobs) sets.set(firstOf(j), [...(sets.get(firstOf(j)) ?? []), j]);
  return [...sets.values()].map((its) => { const all = its.sort((a, b) => a.id - b.id); return { one: asOne(all), all }; });
};

const OVER = ["paused", "stopped", "failed"];
// Those still in line first, so that none begins because another has ended. Each is tried, also when one of them can't be stopped.
export const stopAll = async (memory: Memory, runner: Pick<Runner, "stop">, id: number) => {
  const all = memory.partsOf(id).filter((j) => ["waiting", "going", "paused"].includes(j.state)).sort((a, b) => Number(a.state === "going") - Number(b.state === "going"));
  const ends = await Promise.allSettled(all.map((j) => runner.stop(j.id)));
  for (const e of ends) if (e.status === "rejected") throw e.reason;
};
// Only what is not done goes on.
export const goOnAll = (memory: Memory, runner: Pick<Runner, "goOn">, id: number): number => {
  const all = memory.partsOf(id), left = all.filter((j) => OVER.includes(j.state));
  if (!left.length) throw new Refused("This job can’t be continued. Reload the page");
  for (const j of left) runner.goOn(j.id);
  return firstOf(all[0]);
};
