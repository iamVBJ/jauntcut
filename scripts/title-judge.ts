// Judges a title's pictures on a thread of its own, so that titles.ts can draw the next ones meanwhile.
import { parentPort, Worker } from "node:worker_threads";
import { HEIGHT, WIDTH } from "../src/lib";
import { hardIn, type Moment, overTime, partsOf } from "./legible";

export type Asked = { moments: Moment[]; all: string[]; ground: string[]; letters: string[] }; // a picture of each, per moment
type Said = ReturnType<typeof overTime>;
type Answer = { said: Said } | { wrong: string };

// One at a time, in the order they are asked. If the thread stops, everything still waiting fails.
export const startJudge = () => {
  const worker = new Worker(__filename), waiting: { ok: (said: Said) => void; no: (e: Error) => void }[] = [];
  let gone: Error | undefined;
  const stop = (e: Error) => {
    gone ??= e;
    for (const w of waiting.splice(0)) w.no(gone);
  };
  worker.on("message", (a: Answer) => {
    const { ok, no } = waiting.shift()!;
    if ("said" in a) ok(a.said);
    else no(new Error(a.wrong));
  });
  worker.on("error", stop).on("exit", () => stop(new Error("the thread that judges the titles stopped")));
  return (asked: Asked) => new Promise<Said>((ok, no) => {
    if (gone) return no(gone);
    waiting.push({ ok, no });
    worker.postMessage(asked);
  });
};

parentPort?.on("message", ({ moments, all, ground, letters }: Asked) => {
  let answer: Answer;
  try {
    answer = { said: overTime(moments, (texts, i) => hardIn(texts, partsOf(all[i], ground[i], letters[i], WIDTH, HEIGHT))) };
  } catch (e) {
    answer = { wrong: (e as Error).message };
  }
  parentPort!.postMessage(answer);
});
