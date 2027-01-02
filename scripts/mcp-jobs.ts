// Runs Jauntcut's own commands for scripts/mcp.ts, one at a time. An app gives up on an answer after
// about a minute, so a command that takes longer goes on by itself and is asked about again. What works
// the computer hard also takes the one heavy place in the database, which the screen (npm run app) shares.
import { type ChildProcess, type ChildProcessByStdio, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, readSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { Readable } from "node:stream";
import { DB, Memory } from "./memory";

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
// ending the group alone would leave it running. A group led by one of them counts too, as its
// members lose their parent when that ends first.
const family = (known: number[]) => {
  const rows = execFileSync("ps", ["-axo", "pid=,ppid=,pgid="], { encoding: "utf8" }).trim().split("\n").map((r) => r.trim().split(/\s+/).map(Number));
  const all = [...known];
  for (let i = 0; i < all.length; i++) for (const [pid, parent, group] of rows) if ((parent === all[i] || group === all[i]) && !all.includes(pid)) all.push(pid);
  const there = new Set(rows.map(([pid]) => pid));
  return { all, left: all.filter((p) => there.has(p)) };
};
const end = (pids: number[], signal: NodeJS.Signals) => pids.forEach((p) => {
  try {
    process.kill(p, signal);
  } catch {
    // already gone
  }
});
const ends = new Map<number, Promise<boolean>>(); // asked once, however many want it ended
// Asks all of them to end, and makes them if they haven't after a while. True once none is left.
export const endFamily = (pid: number | undefined, grace = 3000): Promise<boolean> => {
  if (!pid) return Promise.resolve(true);
  const going = ends.get(pid) ?? endAll(pid, grace).finally(() => ends.delete(pid));
  ends.set(pid, going);
  return going;
};
const endAll = async (pid: number, grace: number): Promise<boolean> => {
  let { all, left } = family([pid]);
  end(left, "SIGTERM");
  for (const began = Date.now(); left.length && Date.now() - began < grace + 3000; ) {
    await new Promise((ok) => setTimeout(ok, 100));
    ({ all, left } = family(all));
    if (Date.now() - began >= grace) end(left, "SIGKILL");
  }
  return !left.length;
};

// What our commands, and whatever they start, get of the environment. They run a post's own files, which are
// code, so nothing else that happens to be set where this was started reaches them.
const KEEP = ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "TMPDIR", "LANG", "LC_ALL", "LC_CTYPE", "TZ", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE", "SSL_CERT_DIR"];
// The keys are in .env, which these three read for themselves. One set in a Terminal goes to its own command only.
const KEYS: Record<string, string> = { voice: "ELEVENLABS_API_KEY", "line-voice": "ELEVENLABS_API_KEY", photos: "PEXELS_API_KEY" };
export const plainEnv = (from: NodeJS.ProcessEnv = process.env, script = ""): Record<string, string> =>
  Object.fromEntries([...KEEP, ...(Object.hasOwn(KEYS, script) ? [KEYS[script]] : [])].flatMap((k) => (from[k] ? [[k, from[k]]] : [])));

// What is charged for. It is never ended for nothing: if its app is gone, it is waited for.
// Joining lines that are recorded already (`line-voice <slug> join`) asks for nothing.
export const isPaid = ([script, , what]: string[]) => script === "voice" || (script === "line-voice" && what !== "join");
// Asked to end, it first waits for what is being paid for and keeps it, and gives that up by itself after 120 s.
const PAID_GRACE = 130_000;
export const graceOf = (paid: boolean) => (paid ? PAID_GRACE : undefined);
export const GOES_ON = "A recording that is paid for goes on by itself and is kept. Jauntcut finds it the next time it starts";
// What such a one says goes into a file and is read from there. Through a pipe it would break off, with the
// recording charged and not kept, at the first word it says after this program was killed. It has ended when
// all it started has: npm goes at the first signal, and the recording itself only when it is kept.
export type Run = { pid?: number; stdout: Readable; stderr: Readable; on(event: "close", heard: (code: number | null) => void): unknown; on(event: "error", heard: (e: Error) => void): unknown; leave?(): void };
export const outputOf = (pid: number) => join(tmpdir(), `jauntcut-said-${pid}`);
const throughFile = (start: (out: number) => ChildProcess): Run => {
  const file = join(tmpdir(), `jauntcut-said-${randomUUID()}`), out = openSync(file, "ax+", 0o600);
  const child = start(out), stdout = new Readable({ read: () => undefined }), stderr = new Readable({ read: () => undefined }), part = Buffer.alloc(65_536);
  const kept = child.pid ? outputOf(child.pid) : file, run = new EventEmitter();
  if (child.pid) renameSync(file, kept);
  let at = 0;
  const more = () => {
    for (let n; (n = readSync(out, part, 0, part.length, at)); at += n) stdout.push(Buffer.from(part.subarray(0, n)));
  };
  let timer: NodeJS.Timeout | undefined = setInterval(more, 100), left = false;
  const over = (code: number | null) => {
    if (left) return;
    clearInterval(timer);
    more();
    closeSync(out);
    for (const s of [stdout, stderr]) s.push(null);
    rmSync(kept, { force: true });
    let open = 2; // so all of it is heard before it is said to have ended
    for (const s of [stdout, stderr]) s.once("end", () => !--open && run.emit("close", code));
  };
  child.once("error", (e) => (run.emit("error", e), child.pid ?? over(null)));
  child.once("exit", (code) => {
    const from = Date.now(), look = () => void (!left && (family([child.pid!]).left.length && Date.now() - from < PAID_GRACE ? setTimeout(look, 200) : over(code)));
    look();
  });
  // This program goes away, and it goes on. What it says stays in the file, for whoever waits for it.
  const leave = () => {
    if (left) return;
    left = true;
    clearInterval(timer);
    closeSync(out);
    child.unref();
  };
  return Object.assign(run, { pid: child.pid, stdout, stderr, leave });
};

// One of our npm scripts and its words, handed over as they are and never through a shell line. In a
// group of its own, so that Ctrl+C in a Terminal reaches only who started it, who then ends it properly.
export const npmRun = (root: string, [script, ...words]: string[]): Run => {
  const go = (out: "pipe" | number) => spawn("npm", ["run", "-s", script, "--", ...words], { cwd: root, env: { ...plainEnv(process.env, script), PATH }, stdio: ["ignore", out, out], detached: true });
  return isPaid([script, ...words]) ? throughFile(go) : (go("pipe") as ChildProcessByStdio<null, Readable, Readable>);
};

// What works the computer hard: only one of these at a time on the whole Mac.
const HEAVY = ["render", "frames", "voice", "sound", "pack", "media", "peek"];
export const isHeavy = ([script, ...words]: string[]) => HEAVY.includes(script) || (script === "carousel" && words[1] !== "check");

// What leaves a post as it is, so it may run while something else works on that post.
const onlyLooks = (step: string[]) => ["status", "check", "script", "typecheck", "ideas"].includes(step[0]) || (step[0] === "photos" && step[2] !== "take") || (step[0] === "carousel" && !isHeavy(step));

// ---- programs that were started, written down so that none goes on unseen if this one is killed ----
export const hold = (memory: Memory, pid: number | undefined, about: { job?: number; what: string; heavy: boolean; paid: boolean }) => {
  if (!pid) return; // it could not be started
  try {
    memory.addChild({ pid, ...about });
  } catch (e) {
    if (!about.paid) {
      void endFamily(pid);
      throw e;
    }
    // It is charged already, so it goes on, and is written down as soon as that works.
    console.error(e);
    later.set(pid, setTimeout(() => later.delete(pid) && hold(memory, pid, about), 1000));
  }
};
const later = new Map<number, NodeJS.Timeout>();
// Once it has ended: what it left behind ends too, and only then is it forgotten.
export const letGo = async (memory: Memory, pid: number | undefined, paid = false) => {
  if (!pid || !(await endFamily(pid, graceOf(paid)))) return;
  clearTimeout(later.get(pid));
  later.delete(pid);
  memory.dropChild(pid);
};
const ending = new Set<number>();
// Ends what an app that is gone has left running, but for what is paid for.
export const endLeft = (memory: Memory) => {
  const of = memory.closeLeft(new Date()).flatMap((l) => l.children), going = new Set(memory.jobs({ states: ["waiting", "going"] }).map((j) => j.id));
  const alone = memory.children().filter((c) => c.left && !(c.job && going.has(c.job)));
  for (const { pid } of [...of, ...alone].filter((c) => !c.paid && !ending.has(c.pid))) {
    ending.add(pid);
    letGo(memory, pid).catch((e) => console.error(e)).finally(() => ending.delete(pid));
  }
};

// A picture made smaller, for an assistant to look at.
export const shrunk = (file: string, widest: number) => {
  const dir = mkdtempSync(join(tmpdir(), "look-"));
  try {
    const small = join(dir, "small.jpg");
    execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "72", "-Z", String(widest), file, "--out", small], { stdio: "ignore" });
    return { type: "image" as const, data: readFileSync(small).toString("base64"), mimeType: "image/jpeg" };
  } finally {
    rmSync(dir, { recursive: true });
  }
};

export class Jobs {
  private jobs: Job[] = [];
  private child?: Run & { paid: boolean };
  private memory?: Memory; // made only once something heavy is asked for
  constructor(private readonly root: string, private readonly patience = 45_000) {}

  get running() {
    const last = this.jobs.at(-1);
    return last?.exit === undefined ? last : undefined;
  }
  private known = (make = false) => (this.memory ??= make || existsSync(join(this.root, DB)) ? new Memory(this.root) : undefined);
  private taken = (what = "another job") => new Error(`not started: the computer is busy with "${what}", started from another window or app. Only one heavy job runs at a time. Try again when it has ended`);
  // What an app that was killed has left running.
  endLeft() {
    const memory = this.known();
    if (memory) endLeft(memory);
  }
  free(heavy = false) {
    const r = this.running;
    if (r) throw new Error(`still busy with job ${r.id} (${r.what}): wait for it with \`job\`, or stop it`);
    const other = heavy && this.known(true)!.heavy();
    if (!other) return;
    this.endLeft();
    throw this.taken(other.what);
  }
  // Refuses if a command of this app, or a job of the screen, works on that post or stands in line for it.
  notBusyWith(slug: string) {
    if (this.running?.slug === slug) throw new Error(`job ${this.running.id} is using ${slug} (${this.running.what}): wait for it, or stop it`);
    const memory = this.known();
    if (!memory) return;
    endLeft(memory);
    this.ask(memory, slug);
  }
  private ask(memory: Memory, slug: string) {
    const [job] = memory.jobs({ slug, states: ["going"] }).concat(memory.jobs({ slug, states: ["waiting"] }));
    if (job) throw new Error(`Jauntcut's own screen ${job.state === "going" ? `is using ${slug} for "${job.what}"` : `has "${job.what}" standing in line for ${slug}`}. Try again when that has ended, or ask the person to stop it there`);
    const used = memory.usedBy(slug);
    if (used) throw new Error(`another connected app is using ${slug} (${used.what}). Try again when that has ended`);
  }
  // Does it with nobody else starting on that post in between.
  whileFree<T>(slug: string, what: () => T): T {
    this.notBusyWith(slug);
    const memory = this.known();
    return memory ? memory.together(() => (this.ask(memory, slug), what())) : what();
  }

  // Each step is an npm script and its words. The next step only starts if the one before it went well.
  start(steps: string[][], slug?: string): Job {
    const heavy = steps.some(isHeavy), makes = steps.every(onlyLooks) ? undefined : slug;
    this.free(heavy);
    if (makes) this.notBusyWith(makes);
    const what = steps.map((s) => `npm run ${s.join(" ")}`).join(", then "), memory = this.known(heavy || steps.some(isPaid));
    const job: Job = { id: this.jobs.length + 1, slug, what, began: Date.now(), said: "", done: Promise.resolve() };
    memory?.together(() => { // looked at and taken in one go
      if (makes) this.ask(memory, makes);
      const speaks = steps.some(isPaid) && (memory.children().find((c) => c.paid) ?? memory.jobs({ states: ["going"] }).find((j) => j.kind === "run" && Array.isArray(j.input.steps) && (j.input.steps as string[][]).some(isPaid)));
      if (speaks) throw new Error(`not started: "${speaks.what}" is being recorded in another window or app. Only one recording is made at a time. Try again when it has ended`);
      if (heavy && !memory.takeHeavy(what, new Date())) throw this.taken(memory.heavy()?.what);
      if (makes) memory.useFor(makes, what);
    });
    const one = async (step: string[]) => {
      const paid = isPaid(step), child = (this.child = Object.assign(npmRun(this.root, step), { paid }));
      const ended = new Promise<number>((ok) => {
        for (const s of [child.stdout, child.stderr]) s.setEncoding("utf8").on("data", (d: string) => (job.said += d));
        child.on("error", (e) => { job.said += `${e.message}\n`; ok(1); });
        child.on("close", (code) => ok(code ?? 1));
      });
      if (memory) hold(memory, child.pid, { what: `npm run ${step.join(" ")}`, heavy, paid });
      const code = await ended;
      if (memory) await letGo(memory, child.pid, paid);
      return code;
    };
    job.done = (async () => {
      let code = 1;
      try {
        for (const step of steps) {
          if (steps.length > 1) job.said += `\n== npm run ${step.join(" ")}\n`;
          code = await one(step);
          if (code || job.stopped) break;
        }
      } catch (e) {
        code = 1;
        job.said += `${(e as Error).message}\n`;
      } finally {
        if (heavy) memory!.freeHeavy();
        if (makes) memory?.doneWith();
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
  // What is being paid for is kept first, which can take longer than an app waits for an answer.
  async stop() {
    const job = this.running;
    if (!job) return;
    job.stopped = true;
    void endFamily(this.child?.pid, graceOf(!!this.child?.paid));
    return this.wait(job);
  }
  // The app has gone. Nothing goes on, but for what is paid for. True if there is such a one.
  async leave(): Promise<boolean> {
    const job = this.running;
    if (!job) return false;
    if (this.child?.paid) {
      this.child.leave!();
      return true;
    }
    job.stopped = true;
    await endFamily(this.child?.pid);
    await job.done;
    return false;
  }
}
