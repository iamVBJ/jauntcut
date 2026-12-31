// For the tests of the steps: a folder of its own, a memory in it, and a runner that only notes what it was asked.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { Memory } from "../memory";
import { openedBy } from "./opened";
import type { Connected, Ctx, JobRecord, Runner, ToolCtx } from "./types";

// A small real picture: all of one colour, or what else ffmpeg draws by itself, such as "testsrc=s=90x160".
const drawn = new Map<string, Buffer>();
export const jpegOf = (what: string): Buffer => {
  const is = drawn.get(what) ?? execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", /^\w+$/.test(what) ? `color=${what}:s=90x160` : what, "-frames:v", "1", "-c:v", "mjpeg", "-q:v", "2", "-f", "image2pipe", "-"]);
  drawn.set(what, is);
  return is;
};
export type Asked = { think?: string; run?: string[][]; about: Record<string, unknown> };
export const setUp = ({ now = new Date("2026-12-30T12:00:00Z"), assistant = "ready" as Connected } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "wizard-")), memory = new Memory(root), asked: Asked[] = [];
  after(() => {
    memory.close();
    rmSync(root, { recursive: true, force: true });
  });
  const runner: Runner = {
    think(kind, about) {
      asked.push({ think: kind, about });
      return memory.addJob({ kind, ...about }, now);
    },
    run(steps, about) {
      asked.push({ run: steps, about });
      return memory.addJob({ kind: "run", what: about.what, slug: about.slug, input: { steps } }, now);
    },
    stop: async (id) => memory.changeJob(id, { state: "stopped" }),
    goOn: (id) => id,
  };
  const ctx: Ctx = { root, now, memory, runner, assistant };
  const put = (files: Record<string, string>) => Object.entries(files).forEach(([f, body]) => {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
  });
  // What a job's tool is run with. `commands`: what our own commands answer, by "script word word".
  const toolCtx = (job: number, commands: Record<string, { code: number; said: string }> = {}): ToolCtx & { ran: string[] } => {
    const ran: string[] = [];
    return {
      root, memory, now, ran, job: memory.job(job) as JobRecord,
      handIn: (result) => memory.changeJob(job, { result }),
      say: (line) => memory.sayInJob(job, line),
      opened: openedBy(memory, job), // a test says what was read with memory.addOpened
      command: async (...words) => {
        ran.push(words.join(" "));
        const said = commands[words.join(" ")];
        if (!said) throw new Error(`the test has no answer for: ${words.join(" ")}`);
        return said;
      },
    };
  };
  return { root, memory, ctx, asked, put, toolCtx };
};
