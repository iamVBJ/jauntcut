// The tools of one job, started by the assistant for that job alone: it talks over stdin and stdout.
//   tsx scripts/job-tools.ts <Jauntcut's folder> <job>
// It offers exactly the tools of the job's kind, and only while the job is going.
import { resolve } from "node:path";
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { Memory } from "./memory";
import { endFamily, hold, isHeavy, isPaid, letGo, npmRun, type Run, shorten, shrunk } from "./mcp-jobs";
import { jobKind } from "./wizard/jobs";
import { openedBy } from "./wizard/opened";
import type { JobKind, JobRecord, ToolCtx, ToolReply } from "./wizard/types";

const WIDEST = 1600;
const PATIENCE = 2000; // ms
const LOOKS = 2000; // ms, how often it looks whether the screen is still there
const LONGEST = 1_000_000; // letters of a command's output kept

export const serveJob = (root: string, id: number, kindOf: (name: string) => JobKind = jobKind) => {
  process.chdir(root);
  console.log = console.info = console.error; // stdout is for the assistant's messages
  const memory = new Memory(root), running = new Set<Run>();
  const going = (): JobRecord => {
    const job = memory.job(id);
    if (job?.state !== "going") throw new Error("This job was stopped. Nothing more can be handed in: end here");
    return job;
  };
  const kind = kindOf(going().kind);
  // The screen notes a page when it hears that it was read, and the assistant may ask for its next tool a
  // moment before that. So a no is only said after a while, once for each call however many pages it names.
  const pages = () => {
    const was = openedBy(memory, id);
    let end: number | undefined;
    return (url: string) => {
      let day: string | undefined;
      while (!(day = was(url))) {
        if (Date.now() >= (end ??= Date.now() + PATIENCE)) return undefined;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      }
      return day;
    };
  };
  const ctx = (): ToolCtx => ({
    root, memory, job: going(), now: new Date(),
    handIn: (result) => memory.together(() => {
      if (result === undefined) throw new Error("nothing was handed in");
      going();
      memory.changeJob(id, { result });
    }),
    say: (line) => {
      const said = line.replace(/\s+/g, " ").trim().slice(0, 300);
      if (said) memory.sayInJob(id, said);
    },
    opened: pages(),
    command: (script, ...words) => new Promise((ok, no) => {
      going();
      // A job is tried again by itself after a lost connection. What costs credits has to be the person's own press.
      if (isPaid([script])) throw new Error(`${script} costs credits, so only the person can start it`);
      if (isHeavy([script, ...words]) && !kind.draws) throw new Error(`${kind.name} doesn’t have the place for heavy work, which ${script} needs`);
      const child = npmRun(root, [script, ...words]);
      let said = "";
      running.add(child);
      const gone = () => letGo(memory, child.pid).catch((e) => console.error(e)).finally(() => running.delete(child));
      for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d: string) => (said = shorten(said + d, LONGEST)));
      child.on("error", (e) => (running.delete(child), no(e)));
      child.on("close", (code) => void gone().then(() => ok({ code: code ?? 1, said })));
      hold(memory, child.pid, { job: id, what: `npm run ${[script, ...words].join(" ")}`, heavy: isHeavy([script, ...words]), paid: false });
    }),
  });
  const content = (r: ToolReply): CallToolResult["content"] => (typeof r === "string" ? [{ text: r }] : r).map((p) => ("text" in p ? { type: "text", text: p.text } : shrunk(resolve(root, p.picture), WIDEST)));

  // One after the other, though the assistant may ask for several at once: two could draw, or hand in, together.
  let before: Promise<unknown> = Promise.resolve();
  const makeServer = () => {
    const server = new McpServer({ name: "jauntcut", version: "0.1.0" });
    for (const t of kind.tools) server.registerTool(t.name, { description: t.description, inputSchema: t.input }, async (given: Record<string, unknown>): Promise<CallToolResult> => {
      const mine = before.then(async () => content(await t.run(ctx(), given)));
      before = mine.catch(() => undefined);
      try {
        return { content: await mine };
      } catch (e) {
        return { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true };
      }
    });
    return server;
  };
  // A promise a tool forgot about must not end the others.
  process.on("unhandledRejection", (e) => console.error(e));
  process.on("uncaughtException", (e: NodeJS.ErrnoException) => {
    if (e.code === "EPIPE") process.exit(1); // nobody is left to talk to
    console.error(e);
  });
  const handle = serveStdio(makeServer, { onerror: (e) => console.error(e.message) });
  let leaving = false;
  const leave = async (alone = false) => { // no command goes on once the job has ended
    if (leaving) return;
    leaving = true;
    await Promise.all([...running].map((c) => endFamily(c.pid)));
    // Nobody is left to hear the assistant, so it doesn't go on either.
    if (alone) for (const c of memory.children()) if (c.job === id) process.kill(c.pid, "SIGTERM");
    await handle.close();
    process.exit(0);
  };
  process.stdin.on("end", () => leave()).on("close", () => leave());
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => leave());
  setInterval(() => {
    try {
      if (!memory.ownerLives(id)) void leave(true);
    } catch (e) { // busy just now: it looks again
      console.error(e);
    }
  }, LOOKS).unref();
};

if (process.argv[1]?.endsWith("scripts/job-tools.ts")) {
  try {
    serveJob(resolve(process.argv[2]), Number(process.argv[3]));
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
