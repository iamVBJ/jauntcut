// The assistant behind the wizard. Only this file knows which one it is, so another could take its place.
// It starts the program the person installed, unchanged and on their own plan, for one job at a time. The
// program gets that job's tools and nothing else: none of the person's settings, notes, hooks or
// connections, no key, and an empty folder to work in. Who is signed in is never looked at.
import { type ChildProcess, execFile, spawn } from "node:child_process";
import { accessSync, constants, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { homedir, networkInterfaces, tmpdir } from "node:os";
import { delimiter, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { versionOf } from "./mcp-files";
import { endFamily, plainEnv } from "./mcp-jobs";
import { type Connected, type JobKind, Refused } from "./wizard/types";

export const ASSISTANT = { name: "Claude", program: "Claude Code", installPage: "https://code.claude.com/docs/en/setup" };
// Stands in why a job ended between what a person can use and what a program said. The page keeps the second behind "Show details".
export const DETAILS = "\nDetails: ";
const SERVER = "jauntcut"; // the name our tools go by
const WEB = ["WebSearch", "WebFetch"];
// Not offered anyway. Named so that a version that offers them unasked is refused them too.
const NEVER = ["Bash", "BashOutput", "KillShell", "Read", "Write", "Edit", "NotebookEdit", "Glob", "Grep", "Task", "Agent", "Skill", "SlashCommand", "ExitPlanMode"];
// ---- the program ----
// An app started from the Dock doesn't have the folders a Terminal has.
export const findProgram = (path = process.env.PATH ?? "", home = homedir(), usual = ["/opt/homebrew/bin", "/usr/local/bin"]): string | undefined =>
  [...path.split(delimiter), ...usual, join(home, ".local/bin"), join(home, ".claude/local")]
    .filter((d) => isAbsolute(d))
    .map((d) => join(d, "claude"))
    .find((f) => {
      try {
        accessSync(f, constants.X_OK);
        return statSync(f).isFile();
      } catch {
        return false;
      }
    });
export const ITS_FOLDER = "CLAUDE_CONFIG_DIR"; // names another folder for its settings and conversations, if there is one
// Only what a program needs to run at all. So a key, another address to send to, another provider or a
// switch from the session this was started in never comes along, whatever it is called.
export const cleanEnv = (from: NodeJS.ProcessEnv = process.env): Record<string, string> => ({ ...plainEnv(from), ...(from[ITS_FOLDER] ? { [ITS_FOLDER]: from[ITS_FOLDER] } : {}) });

type Asking = { program?: string; patience?: number; env?: Record<string, string> }; // for the tests
let last: { program: string; at: number; said: Connected } | undefined, asking: { program: string; said: Promise<Connected> } | undefined;
const FRESH = 5000;
// Whether it can be given jobs. A program that is slow, or answers something else, is not ready.
export const connected = async ({ program = findProgram(), patience = 8000, env = {} }: Asking = {}): Promise<Connected> => {
  if (!program) return "missing";
  if (last?.program === program && Date.now() - last.at < FRESH) return last.said;
  if (asking?.program === program) return asking.said;
  const said = new Promise<Connected>((ok) => {
    try {
      const child = execFile(program, ["auth", "status"], { env: { ...cleanEnv(), ...env }, cwd: tmpdir(), timeout: patience, killSignal: "SIGKILL", encoding: "utf8" }, (_, out) => {
        let yes = false;
        try {
          yes = (JSON.parse(out) as { loggedIn?: unknown } | null)?.loggedIn === true; // nothing else in it is looked at
        } catch {
          // said something else, or nothing
        }
        ok(yes ? "ready" : "signedout");
      });
      child.stdin?.on("error", () => undefined).end();
    } catch {
      ok("signedout");
    }
  });
  asking = { program, said };
  const answer = await said;
  last = { program, said: answer, at: Date.now() };
  asking = undefined;
  return answer;
};
const quoted = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`;
const inTerminal = (file: string) => new Promise<void>((ok, no) => execFile("open", ["-a", "Terminal", file], (e) => (e ? no(e) : ok())));
// Opens a Terminal window with the program's own sign-in. What happens in it is between them.
export const openSignIn = async ({ program = findProgram(), open = inTerminal }: { program?: string; open?: (file: string) => Promise<void> } = {}): Promise<void> => {
  if (!program) throw new Refused(SAYS.missing);
  const file = join(mkdtempSync(join(tmpdir(), "sign-in-")), "Sign in.command");
  writeFileSync(file, `#!/bin/sh\nexec ${quoted(program)} auth login\n`, { mode: 0o700 });
  last = undefined;
  await open(file);
};

// ---- a job ----
export type Given = {
  id: number; root: string;
  system: string; ask: string; // ask: what it is told now. For one that goes on, a new line
  tools: string[]; server: { command: string; args: string[] }; // our own tools by name, and what serves them
  web: boolean; turns: number; effort?: JobKind["effort"];
  session?: string; // the conversation to go on with
  home?: number; // the job whose folder the conversation belongs to. None: this one
  used?(u: Used): void; // what an answer took
  summed?(): void; // the program put a summary in the place of what was said before
  kept?: false; // the program is not to save the conversation, so there is none to go on with
  say(line: string): void; // a plain line for the page
  began(session: string): void;
  started?(pid: number): void; // the program's number, the moment there is one
  opened(url: string): void; // it asked for this page and got it
  pulse?(p: Pulse): void; // every second or so, what it is at. Never what it thinks
  program?: string; env?: Record<string, string>; silence?: Partial<typeof SILENCE>; // for the tests
};
// size: the tokens it read and wrote, all of the conversation among them. hour: whether the service keeps them for an hour, or for minutes. None: it kept nothing new.
export type Used = { size: number; model?: string; hour?: boolean };
// tool: one of its tools is at work. again: the program is asking the service once more by itself.
// Times are in ms while the Mac was awake. told: whether this version says when data arrives.
export type Pulse = { at: number; phase: "thinking" | "writing" | "tool" | "again"; since: number; heard: number; told: boolean };
// How long nothing at all may come before it is ended. The program itself gives up on a connection after 5
// minutes without a word and on an answer that never begins after 10, and asks again, so this lies between.
// A version that doesn't say when data arrives is quiet while it thinks, and a tool may take its 30 minutes.
const SILENCE = { told: 9 * 60_000, untold: 30 * 60_000, tool: 35 * 60_000 };
export type Ended = {
  // gone: the conversation to go on with isn't there. tools: it was not given exactly what it should have.
  // lost: the connection or the service failed. cut: an answer was longer than one may be
  how: "done" | "lost" | "cut" | "stopped" | "missing" | "signedout" | "limit" | "turns" | "gone" | "tools" | "malformed" | "crashed" | "failed";
  why?: string; until?: string; // until: when the limit ends, if it was given
  words?: string; // the last thing it said
};
export type Going = { ended: Promise<Ended>; stop(): Promise<void> };
const SAYS = {
  missing: `${ASSISTANT.program} isn’t installed on this Mac`, signedout: `You are not signed in to ${ASSISTANT.program}`, limit: `You have reached the limit of your ${ASSISTANT.name} plan`,
  turns: `${ASSISTANT.name} needed too many steps and stopped`, gone: "This can’t be continued. Start it again",
  cut: `${ASSISTANT.name}’s answer was too long and was cut off`,
  old: `Your ${ASSISTANT.program} is too old. Update it, then press Continue`,
};

const TSX = resolve(__dirname, "../node_modules/tsx/dist/cli.mjs"), TSCONFIG = resolve(__dirname, "../tsconfig.json");
// Named one by one as well as looked up by the guard, which would let a page through if it could not run.
const NOT_HERE = ["localhost", "*.localhost", "*.local", "127.0.0.1", "0.0.0.0", "[::1]", "[::]"].map((d) => `WebFetch(domain:${d})`);
const toolName = (t: string) => `mcp__${SERVER}__${t}`;
// What an older version doesn't have. It says so and ends before it does anything, and then goes without.
const NEWER = ["--effort", "--include-partial-messages"];
const UNSAVED = "--no-session-persistence"; // never gone without: what is in such a conversation is not to stay on the Mac
const lacks = new Map<string, string[]>(); // by program and when it was put there
const says = (err: string, o: string) => new RegExp(`(unknown|invalid|unrecognized).*${o}\\b`, "i").test(err); // that it doesn't know this one
const madeAt = (program: string) => {
  try {
    return `${realpathSync(program)} ${statSync(program).mtimeMs}`;
  } catch {
    return program;
  }
};
export const options = (g: Given, files: { system: string; server: string; settings: string }, without: string[] = []): string[] => {
  const ours = g.tools.map(toolName), web = g.web ? WEB : [], newer = [["--include-partial-messages"], g.effort ? ["--effort", g.effort] : []].filter(([o]) => o && !without.includes(o)).flat();
  return ["-p", "--output-format", "stream-json", "--verbose", ...newer, "--max-turns", String(g.turns),
    "--tools", web.join(","), "--strict-mcp-config", "--mcp-config", files.server, "--setting-sources", "", ...(g.web ? ["--settings", files.settings] : []),
    "--allowedTools", [...ours, ...web].join(","), "--disallowedTools", [...NEVER, ...(g.web ? NOT_HERE : WEB)].join(","),
    "--permission-mode", "dontAsk", "--disable-slash-commands", "--no-chrome", "--system-prompt-file", files.system, ...(g.kept === false ? [UNSAVED] : g.session ? ["--resume", g.session] : [])];
};
const SWITCHES = {
  ENABLE_CLAUDEAI_MCP_SERVERS: "false", // the connections of the person's account
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1", DISABLE_AUTOUPDATER: "1", CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1", ENABLE_TOOL_SEARCH: "false",
  MCP_TIMEOUT: "60000", MCP_TOOL_TIMEOUT: "1800000", MAX_MCP_OUTPUT_TOKENS: "100000",
};

type Block = { type?: string; text?: string; id?: string; name?: string; input?: { url?: unknown; query?: unknown }; tool_use_id?: string; is_error?: boolean };
type Usage = { input_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number; output_tokens?: number; cache_creation?: { ephemeral_1h_input_tokens?: number; ephemeral_5m_input_tokens?: number } };
type Line = {
  type?: string; subtype?: string; session_id?: string; tools?: string[]; mcp_servers?: { name: string; status: string }[];
  message?: { content?: Block[] | string; model?: string; usage?: Usage }; error?: string;
  event?: { type?: string; content_block?: { type?: string }; delta?: { stop_reason?: string | null } }; // a piece of an answer. The words in it are left alone
  rate_limit_info?: { status?: string; resetsAt?: number }; // status: allowed, allowed_warning or rejected. resetsAt: in seconds
  tool_use_result?: unknown; // of a page: { code, bytes, result, ... }
  is_error?: boolean; api_error_status?: number | null; terminal_reason?: string; result?: unknown; errors?: string[];
};
const oneLine = (s: string, most = 300) => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > most ? `${t.slice(0, most - 1)}…` : t;
};
export const plain = (b: Block): string | undefined => {
  if (b.type !== "tool_use") return undefined;
  if (b.name === "WebSearch") return `Searching: ${oneLine(String(b.input?.query ?? ""), 120)}`;
  if (b.name !== "WebFetch") return undefined; // our own tools say for themselves what they do
  const url = String(b.input?.url ?? "");
  return `Reading ${(URL.canParse(url) && new URL(url).hostname.replace(/^www\./, "")) || "a page"}`;
};
// Whether a page was really read. A page that isn't there, or that sends on to another site, comes back
// without an error, told in words. Only the answer's own code tells them apart. No code: not read.
const gotPage = (b: Block, l: Line): boolean => {
  const { code, bytes, result } = (l.tool_use_result ?? {}) as { code?: unknown; bytes?: unknown; result?: unknown };
  return !b.is_error && typeof code === "number" && code >= 200 && code < 300 && typeof bytes === "number" && bytes > 0 && typeof result === "string" && !!result.trim() && result !== "No response from model";
};
// The first line lists what it was given. Anything more, or less, and it doesn't go on.
const wrongTools = (l: Line, g: Given): string | undefined => {
  const want = [...g.tools.map(toolName), ...(g.web ? WEB : [])], got = l.tools ?? [], servers = l.mcp_servers ?? [];
  const more = [...got.filter((t) => !want.includes(t)), ...servers.filter((s) => s.name !== SERVER).map((s) => s.name)], less = want.filter((t) => !got.includes(t));
  if (more.length) return `${ASSISTANT.name} was given more than this job allows (${more.join(", ")}), so it was stopped before it began`;
  return less.length || servers.length !== 1 || servers[0].status !== "connected" ? `${ASSISTANT.name} did not get this job’s tools (${less.join(", ") || SERVER}), so it was stopped before it began` : undefined;
};
// Of one answer alone. The sum at the end counts what was read again and again.
const usedBy = ({ model, usage: u }: NonNullable<Line["message"]>): Used | undefined => {
  const size = (u?.input_tokens ?? 0) + (u?.cache_creation_input_tokens ?? 0) + (u?.cache_read_input_tokens ?? 0) + (u?.output_tokens ?? 0), long = u?.cache_creation?.ephemeral_1h_input_tokens, short = u?.cache_creation?.ephemeral_5m_input_tokens;
  return size > 0 ? { size, model, hour: long ? true : short ? false : undefined } : undefined;
};
const never = (e: Ended): Going => ({ ended: Promise.resolve(e), stop: async () => undefined });

export const start = (g: Given): Going => {
  const program = g.program ?? findProgram();
  if (!program) return never({ how: "missing", why: SAYS.missing });
  const key = madeAt(program);
  let now: Going & { refused?(): string | undefined }, stopped = false;
  const ended = (async () => {
    for (;;) {
      now = begin(g, program, lacks.get(key) ?? []);
      const e = await now.ended, refused = now.refused?.();
      if (!refused) return e;
      lacks.set(key, [...(lacks.get(key) ?? []), refused]);
      if (stopped) return { how: "stopped" } satisfies Ended;
    }
  })();
  return {
    ended,
    stop: async () => {
      stopped = true;
      await now.stop();
      await ended;
    },
  };
};
const begin = (g: Given, program: string, without: string[]): Going & { refused?(): string | undefined } => {
  // Outside the project, and the same for a job each time: a conversation belongs to its folder.
  const dir = join(realpathSync(tmpdir()), "jauntcut-jobs", `${versionOf(realpathSync(g.root))}-${g.home ?? g.id}`), work = join(dir, "work");
  let child: ChildProcess;
  try {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(work, { recursive: true, mode: 0o700 });
    const file = (name: string, body: string) => {
      writeFileSync(join(dir, name), body, { mode: 0o600 });
      return join(dir, name);
    };
    const guard = [process.execPath, TSX, "--tsconfig", TSCONFIG, fileURLToPath(import.meta.url), "guard"].map(quoted).join(" ");
    const files = {
      system: file("system.txt", g.system), server: file("tools.json", JSON.stringify({ mcpServers: { [SERVER]: { type: "stdio", ...g.server } } })),
      settings: file("settings.json", JSON.stringify({ hooks: { PreToolUse: [{ matcher: "WebFetch", hooks: [{ type: "command", command: guard, timeout: 30 }] }] } })),
    };
    child = spawn(program, options(g, files, without), { cwd: work, env: { ...cleanEnv(), ...SWITCHES, ...g.env }, stdio: ["pipe", "pipe", "pipe"], detached: true });
  } catch (e) {
    return never({ how: "crashed", why: `${ASSISTANT.program} could not be started: ${(e as Error).message}` });
  }
  const told = !without.includes("--include-partial-messages"), silence = { ...SILENCE, ...g.silence }, busy = new Set<string>(); // the tools at work
  let at = 0, heard = 0, since = 0, phase: Pulse["phase"] = "thinking";
  const enter = (p: Pulse["phase"]) => {
    if (p !== phase) (phase = p), (since = at);
  };
  const asked = new Map<string, string>(); // the pages it asked for, by the number of the question
  let sure: Ended | undefined; // decided before it ended
  let ready = false, result: Line | undefined, error: string | undefined, limit: Line["rate_limit_info"], words: string | undefined, junk: string | undefined, err = "", rest = "", ending: Promise<boolean> | undefined;
  const kill = (as: Ended, grace?: number) => {
    sure ??= as;
    return (ending ??= endFamily(child.pid, grace));
  };
  // Counted in steps, as a Mac that slept through the night wasn't waiting all that time.
  const step = Math.min(1000, ...Object.values(silence).map((ms) => ms / 5));
  let before = performance.now();
  const ticks = setInterval(() => {
    const t = performance.now();
    at += Math.min(t - before, step * 3);
    before = t;
    if (sure) return;
    const most = phase === "tool" ? silence.tool : told ? silence.told : silence.untold;
    if (at - heard >= most) return void kill({ how: "stopped", why: `${ASSISTANT.name} did not answer for ${Math.max(1, Math.round(most / 60_000))} minutes, so Jauntcut stopped it` });
    try {
      g.pulse?.({ at, phase, since, heard, told });
    } catch {
      // only a sign of life: the next one may do better
    }
  }, step);
  try {
    if (child.pid) g.started?.(child.pid);
  } catch (e) { // it could not be written down, so it doesn't go on unseen
    void kill({ how: "failed", why: (e as Error).message }, 0);
  }
  const read = (text: string) => {
    if (sure || !text.trim()) return;
    let l: Line;
    try {
      l = JSON.parse(text) as Line;
      if (!l || typeof l !== "object" || Array.isArray(l)) throw new Error("not a message");
    } catch {
      if (!text.trimStart().startsWith("{")) junk ??= oneLine(text, 120); // half a message may hold what it thought
      return;
    }
    if (l.type === "system" && l.subtype === "init") {
      const wrong = wrongTools(l, g);
      if (wrong) return void kill({ how: "tools", why: wrong }, 0);
      ready = true;
      if (typeof l.session_id === "string") g.began(l.session_id);
    } else if (l.type === "assistant" || l.type === "user") {
      if (!ready) return void kill({ how: "malformed", why: `${ASSISTANT.program} did not start correctly. Try again` }, 0);
      const blocks = Array.isArray(l.message?.content) ? l.message.content : [];
      if (l.type === "user") {
        // One answer to a line, else it can't be told which one the code belongs to.
        for (const b of blocks) if (b.tool_use_id) busy.delete(b.tool_use_id);
        if (!busy.size) enter("thinking");
        const answers = blocks.filter((b) => b.type === "tool_result"), url = asked.get(answers[0]?.tool_use_id ?? "");
        if (url && answers.length === 1 && gotPage(answers[0], l)) g.opened(url);
        return;
      }
      error = l.error;
      const took = l.message && usedBy(l.message);
      if (took) g.used?.(took);
      for (const b of blocks) {
        if (b.type === "tool_use" && b.id) (busy.add(b.id), enter("tool"));
        if (b.type === "tool_use" && b.name === "WebFetch" && b.id && typeof b.input?.url === "string") asked.set(b.id, b.input.url);
        const said = plain(b);
        if (said) g.say(said);
        if (b.type === "text" && b.text?.trim()) words = oneLine(b.text);
      }
    } else if (l.type === "stream_event") {
      const { type, content_block: block, delta } = l.event ?? {};
      // The program would go on by itself, up to three more answers as long. It is told how to do better instead.
      if (type === "message_delta" && delta?.stop_reason === "max_tokens") return void kill({ how: "cut", why: SAYS.cut });
      if (type === "message_start") enter("thinking");
      else if (type === "content_block_start") enter(/thinking/.test(block?.type ?? "") ? "thinking" : "writing");
    } else if (l.type === "system" && l.subtype === "api_retry") enter("again");
    else if (l.type === "system" && l.subtype === "compact_boundary") g.summed?.();
    else if (l.type === "rate_limit_event") limit = l.rate_limit_info; // it comes when all is well, too
    else if (l.type === "result") result = l; // other kinds of line are none of ours
  };
  // What a line sets off, such as writing it down, can fail. That ends the job, not the app.
  const take = (text: string) => {
    try {
      read(text);
    } catch (e) {
      void kill({ how: "failed", why: (e as Error).message });
    }
  };
  child.stdout!.setEncoding("utf8").on("data", (d: string) => {
    heard = at;
    const lines = (rest + d).split("\n");
    rest = lines.pop()!;
    lines.forEach(take);
  });
  child.stderr!.setEncoding("utf8").on("data", (d: string) => (err = (err + d).slice(-4000)));
  child.stdin!.on("error", () => undefined).end(g.ask); // it may be gone before it has read it all
  const verdict = (code: number | null, signal: NodeJS.Signals | null): Ended => {
    if (sure) return { ...sure, words };
    if (result?.is_error === false && code === 0 && ready) return { how: "done", words };
    if (g.kept === false && !ready && says(err, UNSAVED)) return { how: "failed", why: SAYS.old };
    const said = oneLine((typeof result?.result === "string" && result.result) || result?.errors?.join("; ") || "");
    const as = (how: Exclude<keyof typeof SAYS, "old">, until?: string): Ended => ({ how, why: SAYS[how], words, until });
    if (g.session && /No conversation found/i.test(`${said} ${err}`)) return as("gone");
    if (limit?.status === "rejected" || error === "rate_limit" || result?.api_error_status === 429) {
      const ends = limit?.status === "rejected" && typeof limit.resetsAt === "number" ? new Date(limit.resetsAt * 1000) : undefined;
      return as("limit", ends && !Number.isNaN(ends.getTime()) ? ends.toISOString() : undefined);
    }
    if (error === "authentication_failed" || result?.api_error_status === 401) return as("signedout");
    if (result?.subtype === "error_max_turns" || result?.terminal_reason === "max_turns") return as("turns");
    if (result?.is_error && error === "max_output_tokens" && !/context window/i.test(said)) return as("cut");
    const status = result?.api_error_status ?? undefined;
    if (result?.is_error && (status === undefined ? error === "server_error" || error === "overloaded" : status >= 500 || status === 408)) return { how: "lost", why: status === undefined && error !== "overloaded" ? `The connection to ${ASSISTANT.name} was lost` : status === 529 || error === "overloaded" ? `${ASSISTANT.name} is overloaded just now` : `The service of ${ASSISTANT.name} had a fault (${status})`, words };
    if (result?.is_error) return { how: "failed", why: `${ASSISTANT.name} could not continue: ${said || error || "it did not say why"}`, words };
    if (code !== 0) return { how: "crashed", why: `${ASSISTANT.program} stopped unexpectedly. Try again${DETAILS}${signal ?? `exit ${code}`}${err.trim() ? `: ${oneLine(err)}` : ""}`, words };
    return { how: "malformed", why: `Jauntcut could not read ${ASSISTANT.name}’s answer. Try again${junk ? `${DETAILS}${junk}` : ""}`, words };
  };
  const ended = new Promise<Ended>((ok) => {
    child.on("error", (e: NodeJS.ErrnoException) => (clearInterval(ticks), ok(e.code === "ENOENT" ? { how: "missing", why: SAYS.missing } : { how: "crashed", why: `${ASSISTANT.program} could not be started: ${e.message}` })));
    child.on("exit", () => (ending ??= endFamily(child.pid))); // what it left behind would go on, and keep "close" from coming
    child.on("close", (code, signal) => {
      clearInterval(ticks);
      if (rest) take(rest);
      ok(verdict(code, signal));
    });
  }).then(async (e) => {
    await ending;
    rmSync(dir, { recursive: true, force: true });
    if (e.how === "signedout") last = undefined; // so the next page asks again
    return e;
  });
  return {
    ended,
    refused: () => (ready || sure ? undefined : NEWER.find((o) => !without.includes(o) && says(err, o))),
    stop: async () => {
      await kill({ how: "stopped" });
      await ended;
    },
  };
};

// The program keeps each conversation on this Mac, in a folder named after the one it worked in. Those of these jobs are deleted. Gives back
// the folders that could not be.
export const forgetConversations = (root: string, jobs: number[], at = cleanEnv()[ITS_FOLDER] ?? join(homedir(), ".claude")): string[] => {
  const all = join(at, "projects"), ours = `-jauntcut-jobs-${versionOf(realpathSync(root))}-`, names = new Set(jobs.map((id) => `${ours}${id}-work`));
  let there: string[] = [];
  try {
    there = readdirSync(all);
  } catch { // it has kept nothing here
  }
  return there.filter((n) => names.has(n.slice(n.lastIndexOf("-jauntcut-jobs-")))).map((n) => join(all, n)).filter((dir) => {
    try {
      rmSync(dir, { recursive: true });
      return false;
    } catch (e) {
      console.error(e);
      return true;
    }
  });
};

// ---- the guard ----
// Run by the program before each page it wants to read. Only an address out on the web will do.
// After IANA's lists of addresses set aside for something: https://www.iana.org/assignments/iana-ipv4-special-registry
// and iana-ipv6-special-registry, and what is for many at once (224.0.0.0 on, ff00::).
const listOf = (nets: [string, number][], family: "ipv4" | "ipv6") => {
  const list = new BlockList();
  for (const [net, bits] of nets) list.addSubnet(net, bits, family);
  return list;
};
const NOT_WEB4 = listOf([["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.31.196.0", 24], ["192.52.193.0", 24], ["192.88.99.0", 24],
  ["192.168.0.0", 16], ["192.175.48.0", 24], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]], "ipv4");
const WEB6 = listOf([["2000::", 3]], "ipv6"); // all there is of the web in IPv6, less these
const NOT_WEB6 = listOf([["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["2620:4f:8000::", 48], ["3fff::", 20]], "ipv6");
const WITH_V4 = listOf([["::ffff:0:0", 96], ["64:ff9b::", 96]], "ipv6"); // an IPv4 address written as, or reached through, an IPv6 one
const lastFour = (v6: string) => {
  const [high = 0, low = 0] = new URL(`http://[${v6}]/`).hostname.slice(1, -1).split(":").slice(-2).map((g) => parseInt(g || "0", 16));
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
};
// In IPv6 the machines at home have addresses like those of the web, so what this Mac is connected to counts as well.
const nearby = (): BlockList => {
  const list = new BlockList();
  for (const i of Object.values(networkInterfaces()).flatMap((all) => all ?? [])) {
    const six = i.family === "IPv6", bits = Number(i.cidr?.split("/")[1] ?? (six ? 128 : 32));
    list.addSubnet(i.address, Math.max(bits, six ? 32 : 8), six ? "ipv6" : "ipv4"); // some tunnels claim the whole web as theirs
  }
  return list;
};
export const onTheWeb = (address: string, near = nearby()): boolean => {
  const a = address.split("%")[0], v = isIP(a);
  if (v === 6 && WITH_V4.check(a, "ipv6")) return onTheWeb(lastFour(a), near);
  if (v === 6) return WEB6.check(a, "ipv6") && !NOT_WEB6.check(a, "ipv6") && !near.check(a, "ipv6");
  return v === 4 && !NOT_WEB4.check(a, "ipv4") && !near.check(a, "ipv4");
};
// Says why not, or nothing. A name is looked up twice with a pause between, and every answer has to be out on
// the web. What remains: the program looks the name up once more itself, and gets no say in it from here, so a
// name that changes only after the second look still leads where it likes. So does a network that reaches IPv4
// through IPv6 numbers of its own choosing, and the outside address of the router at home, which nothing here knows.
export const mayRead = async (url: string, find = async (host: string) => (await lookup(host, { all: true })).map((a) => a.address), pause = 500): Promise<string | undefined> => {
  if (!URL.canParse(url)) return "That is not an address";
  const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Only web pages can be read";
  if (u.username || u.password) return "An address with a name or password in it can’t be read";
  for (let look = 0; look < (isIP(host) ? 1 : 2); look++) {
    if (look) await new Promise((ok) => setTimeout(ok, pause));
    const at = isIP(host) ? [host] : await find(host).catch(() => []);
    if (!at.length) return "That site can’t be found";
    if (!at.every((a) => onTheWeb(a))) return "That address is on this Mac or the network around it, or not on the web at all. Only pages on the web can be read";
  }
  return undefined;
};
if (process.argv[2] === "guard" && process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Ending with 2 also keeps the page from being read, so everything that goes wrong ends like that. A plain
  // no is said the other way: with 2 the assistant would be told the names of folders on this Mac as well.
  const no = (e: Error) => {
    console.error(e.message);
    process.exit(2);
  };
  process.on("uncaughtException", no);
  (async () => {
    const { tool_input } = JSON.parse(readFileSync(0, "utf8")) as { tool_input?: { url?: unknown } };
    const why = await mayRead(String(tool_input?.url ?? ""));
    if (why) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: why } }));
  })().catch(no);
}
