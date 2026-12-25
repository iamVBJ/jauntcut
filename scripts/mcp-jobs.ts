// Runs Jauntcut's own commands for scripts/mcp.ts, one at a time. An app gives up on an answer after
// about a minute, so a command that takes longer goes on by itself and is asked about again.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { delimiter, dirname } from "node:path";

const LONGEST = 24_000; // letters of a command's output handed over
// An app started from the Dock doesn't have the folders a Terminal has.
const PATH = [dirname(process.execPath), process.env.PATH ?? "", "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"].join(delimiter);

export type Job = { id: number; slug?: string; what: string; began: number; said: string; exit?: number; stopped?: true; done: Promise<void> };

// The start and the end, and how much is missing between them.
export const shorten = (text: string, most = LONGEST) => {
  if (text.length <= most) return text;
  const half = Math.floor(most / 2);
  return `${text.slice(0, half)}\n[... ${text.length - 2 * half} letters left out here ...]\n${text.slice(-half)}`;
};

// A process and all it started. render.sh puts the renderer in a process group of its own, so
// ending the group alone would leave it running.
const family = (pid: number) => {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid="], { encoding: "utf8" }).trim().split("\n").map((r) => r.trim().split(/\s+/).map(Number));
  const all = [pid];
  for (let i = 0; i < all.length; i++) all.push(...rows.filter(([, parent]) => parent === all[i]).map(([child]) => child));
  return all;
};
const end = (pids: number[], signal: NodeJS.Signals) => pids.forEach((p) => {
  try {
    process.kill(p, signal);
  } catch {
    // already gone
  }
});

export class Jobs {
  private jobs: Job[] = [];
  private child?: ChildProcess;
  constructor(private readonly root: string, private readonly patience = 45_000) {}

  get running() {
    const last = this.jobs.at(-1);
    return last?.exit === undefined ? last : undefined;
  }
  free() {
    const r = this.running;
    if (r) throw new Error(`still busy with job ${r.id} (${r.what}): wait for it with \`job\`, or stop it`);
  }

  // Each step is an npm script and its words, handed over as they are and never through a shell line.
  // The next step only starts if the one before it went well.
  start(steps: string[][], slug?: string): Job {
    this.free();
    const what = steps.map((s) => `npm run ${s.join(" ")}`).join(", then ");
    const job: Job = { id: this.jobs.length + 1, slug, what, began: Date.now(), said: "", done: Promise.resolve() };
    const one = ([script, ...words]: string[]) => new Promise<number>((ok) => {
      const child = spawn("npm", ["run", "-s", script, "--", ...words], { cwd: this.root, env: { ...process.env, PATH }, stdio: ["ignore", "pipe", "pipe"] });
      this.child = child;
      for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d: string) => (job.said += d));
      child.on("error", (e) => { job.said += `${e.message}\n`; ok(1); });
      child.on("close", (code) => ok(code ?? 1));
    });
    job.done = (async () => {
      let code = 0;
      for (const step of steps) {
        if (steps.length > 1) job.said += `\n== npm run ${step.join(" ")}\n`;
        code = await one(step);
        if (code || job.stopped) break;
      }
      job.exit = job.stopped ? 130 : code;
    })();
    this.jobs.push(job);
    return job;
  }

  // Waits a while; the job may still be going afterwards.
  async wait(job: Job) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([job.done, new Promise((ok) => (timer = setTimeout(ok, this.patience)))]);
    clearTimeout(timer);
    return job;
  }
  find(id: number) {
    const job = this.jobs[id - 1];
    if (!job) throw new Error(`no job ${id}`);
    return job;
  }
  async stop() {
    const job = this.running;
    if (!job) return;
    job.stopped = true;
    const pids = this.child?.pid ? family(this.child.pid) : [];
    end(pids, "SIGTERM");
    const hard = setTimeout(() => end(pids, "SIGKILL"), 3000);
    await job.done;
    clearTimeout(hard);
    end(pids, "SIGKILL"); // whatever outlived the command that started it
    return job;
  }
}
