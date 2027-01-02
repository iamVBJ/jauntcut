// Two parts. The first gives lines as the program prints them, recorded from real runs, to the code that
// reads them. The second starts the installed program itself, always against a stand-in for its service on
// this Mac, with a made-up key, a home of its own and no way out to the web: so it uses nobody's plan, and
// if it did not reach the stand-in the test fails. Where the program isn't installed, those are skipped.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { BlockList, connect } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { z } from "zod";
import { ASSISTANT, cleanEnv, connected, DETAILS, type Ended, findProgram, forgetConversations, type Given, mayRead, onTheWeb, openSignIn, options, plain, type Pulse, start } from "./assistant";
import { Memory } from "./memory";
import { makeRunner } from "./runner";
import { type JobKind, type JobState, Refused } from "./wizard/types";

const repo = resolve(__dirname, ".."), tsx = join(repo, "node_modules/tsx/dist/cli.mjs");
const dirs: string[] = [];
const dir = () => {
  dirs.push(mkdtempSync(join(tmpdir(), "assistant-")));
  return dirs.at(-1)!;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const until = async (what: () => boolean, said: () => string, ms = 60_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((ok) => setTimeout(ok, 30))) if (what()) return;
  assert.fail(said());
};

// ---- reading what it prints ----
const fake = (body: string) => {
  const file = join(dir(), "claude");
  writeFileSync(file, `#!${process.execPath}\n${body}\n`, { mode: 0o755 });
  return file;
};
const prints = (lines: unknown[], exit = 0) => fake(`for (const l of ${JSON.stringify(lines.map((l) => (typeof l === "string" ? l : JSON.stringify(l))))}) console.log(l);\nprocess.exitCode = ${exit};`);
const give = async (program: string, more: Partial<Given> = {}) => {
  const said: string[] = [], sessions: string[] = [], opened: string[] = [];
  const ended: Ended = await start({ id: 1, root: dir(), system: "You find ideas.", ask: "Find some", tools: ["save_ideas"], server: { command: "true", args: [] }, web: false, turns: 4, say: (l) => void said.push(l), began: (s) => void sessions.push(s), opened: (u) => void opened.push(u), program, ...more }).ended;
  return { ...ended, said, sessions, opened };
};
const INIT = { type: "system", subtype: "init", session_id: "s-1", tools: ["mcp__jauntcut__save_ideas"], mcp_servers: [{ name: "jauntcut", status: "connected" }], permissionMode: "dontAsk", slash_commands: [], apiKeySource: "none", claude_code_version: "2.1.231", agents: ["claude", "Explore"], skills: [], plugins: [] };
const CALL = { type: "assistant", message: { model: "m", role: "assistant", content: [{ type: "tool_use", id: "t1", name: "mcp__jauntcut__save_ideas", input: { title: "Tides" } }] } };
const ANSWER = { type: "user", message: { role: "user", content: [{ tool_use_id: "t1", type: "tool_result", content: [{ type: "text", text: "kept save_ideas" }] }] } };
const says = (text: string, more: object = {}) => ({ type: "assistant", message: { role: "assistant", content: [{ type: "text", text }] }, ...more });
const ALLOWED = { type: "rate_limit_event", rate_limit_info: { status: "allowed", resetsAt: 1798573200, rateLimitType: "five_hour", overageStatus: "rejected", overageDisabledReason: "out_of_credits", isUsingOverage: false } };
const DONE = { type: "result", subtype: "success", is_error: false, api_error_status: null, terminal_reason: "completed", result: "I have one tool available" };
const FAILED = { ...DONE, is_error: true, terminal_reason: "api_error" };

test("a job on a real plan, as it was recorded, is done", async () => {
  const r = await give(prints([INIT, { type: "system", subtype: "thinking_tokens", estimated_tokens: 4 }, { type: "assistant", message: { content: [{ type: "thinking", thinking: "Hm" }] } }, CALL, ALLOWED, ANSWER, says("I have one tool available"), { type: "some_new_kind", status: "rejected" }, DONE]));
  assert.deepEqual([r.how, r.words, r.sessions, r.said], ["done", "I have one tool available", ["s-1"], []]);
});

test("only a limit that was reached is one, and it says until when", async () => {
  const event = (status: string, more = {}) => ({ type: "rate_limit_event", rate_limit_info: { ...ALLOWED.rate_limit_info, status, ...more } });
  const at = "2026-12-29T19:40:00.000Z"; // what `date -u -r 1798573200` says
  const reached = await give(prints([INIT, event("rejected"), says("limit", { error: "rate_limit" }), { ...FAILED, api_error_status: 429 }], 1));
  assert.deepEqual([reached.how, reached.until], ["limit", at]);
  assert.equal((await give(prints([INIT, event("rejected"), FAILED], 1))).how, "limit");
  // As the stand-in's refusal was recorded: no event, so no time.
  for (const lines of [[says("API Error: Request rejected (429)", { error: "rate_limit" }), FAILED], [{ ...FAILED, api_error_status: 429 }]]) {
    const r = await give(prints([INIT, ...lines], 1));
    assert.deepEqual([r.how, r.until], ["limit", undefined]);
  }
  for (const status of ["allowed", "allowed_warning"]) {
    assert.equal((await give(prints([INIT, event(status), DONE]))).how, "done", status);
    const broken = await give(prints([INIT, event(status), { ...FAILED, result: "Overloaded" }], 1));
    assert.deepEqual([broken.how, broken.until], ["failed", undefined], status);
  }
  assert.equal((await give(prints([INIT, event("rejected", { resetsAt: "soon" }), FAILED], 1))).until, undefined);
});

test("every other way to end is told apart, whatever it calls itself", async () => {
  const ends: [string, unknown[], number, Partial<Given>?][] = [
    ["signedout", [INIT, says("Failed to authenticate", { error: "authentication_failed" }), FAILED], 1],
    ["turns", [INIT, CALL, ANSWER, { type: "result", subtype: "error_max_turns", is_error: true, terminal_reason: "max_turns", errors: ["Reached maximum number of turns (1)"] }], 1],
    ["gone", [{ type: "result", subtype: "error_during_execution", is_error: true, errors: ["No conversation found with session ID: s-0"] }], 1, { session: "s-0" }],
    ["failed", [INIT, FAILED], 1],
    ["failed", [INIT, FAILED], 0], // it calls itself a success
    ["crashed", [INIT, DONE], 3],
    ["crashed", [INIT, CALL], 1],
    ["malformed", ["Update available", "hello"], 0],
    ["malformed", [INIT, CALL], 0],
    ["malformed", [DONE], 0], // never said what it was given
    ["malformed", [CALL, INIT, DONE], 0],
    ["malformed", [], 0],
  ];
  for (const [how, lines, exit, more] of ends) {
    const r = await give(prints(lines, exit), more);
    assert.equal(r.how, how, JSON.stringify([lines, r]));
    assert.ok(r.why, `${how} doesn't say why`);
  }
  assert.equal((await give("/nowhere/claude")).how, "missing");
  assert.equal((await give(fake("console.log(1); process.kill(process.pid, 'SIGKILL');"))).how, "crashed");
  // What a person can do comes first, and what the program said behind it.
  const why = async (lines: unknown[], code: number) => (await give(prints(lines, code))).why!.split(DETAILS);
  assert.deepEqual(await why([INIT], 3), [`${ASSISTANT.program} stopped unexpectedly. Try again`, "exit 3"]);
  assert.deepEqual(await why(["Update available"], 0), [`Jauntcut could not read ${ASSISTANT.name}’s answer. Try again`, "Update available"]);
  assert.deepEqual(await why([], 0), [`Jauntcut could not read ${ASSISTANT.name}’s answer. Try again`]);
  assert.deepEqual(await why([CALL, INIT, DONE], 0), [`${ASSISTANT.program} did not start correctly. Try again`]);
});

test("lines that come in pieces, in any language, are put together", async () => {
  const text = "ज्वार-भाटा हर दिन";
  const r = await give(fake(`const b = Buffer.from(${JSON.stringify([INIT, says(text), DONE].map((l) => JSON.stringify(l)).join("\n"))});
let i = 0; const more = () => { if (i < b.length) { process.stdout.write(b.subarray(i, i += 97)); setTimeout(more, 1); } }; more();`));
  assert.deepEqual([r.how, r.words], ["done", text]);
});

test("one given other tools than its own is ended before it does anything", async () => {
  const bad: [object, RegExp][] = [
    [{ tools: [...INIT.tools, "Bash"] }, /more than this job allows \(Bash\)/], [{ tools: [...INIT.tools, "WebFetch"] }, /WebFetch/], [{ tools: [] }, /did not get/], [{ tools: undefined }, /did not get/],
    [{ mcp_servers: [...INIT.mcp_servers, { name: "mail", status: "connected" }] }, /more than this job allows \(mail\)/], [{ mcp_servers: [{ name: "jauntcut", status: "failed" }] }, /did not get/],
  ];
  for (const [change, why] of bad) {
    const at = join(dir(), "went-on");
    const program = fake(`console.log(${JSON.stringify(JSON.stringify({ ...INIT, ...change }))}); setTimeout(() => { require("node:fs").writeFileSync(${JSON.stringify(at)}, ""); console.log(${JSON.stringify(JSON.stringify(DONE))}); }, 1500);`);
    const r = await give(program);
    assert.equal(r.how, "tools", JSON.stringify(change));
    assert.match(r.why!, why);
    await new Promise((ok) => setTimeout(ok, 1600));
    assert.ok(!existsSync(at), "it went on");
  }
  assert.equal((await give(prints([{ ...INIT, tools: [...INIT.tools, "WebFetch", "WebSearch"] }, DONE]), { web: true })).how, "done");
  assert.equal((await give(prints([INIT, DONE]), { web: true })).how, "tools");
});

test("a page counts as read only if it came back whole", async () => {
  const good = { bytes: 900, code: 200, codeText: "OK", result: "It is about tides", durationMs: 3 };
  const cases: [string, object, object?][] = [
    ["read", { tool_use_result: good }],
    ["refused", { tool_use_result: "Error: WebFetch denied access" }, { is_error: true }],
    ["failed", { tool_use_result: good }, { is_error: true }],
    // These two come back without an error.
    ["notthere", { tool_use_result: { ...good, code: 404, bytes: 0, result: "The server returned HTTP 404 Not Found." } }],
    ["sentaway", { tool_use_result: { ...good, code: 302, result: "REDIRECT DETECTED: The URL redirects to a different host." } }],
    ["empty", { tool_use_result: { ...good, bytes: 0 } }], ["unread", { tool_use_result: { ...good, result: "No response from model" } }], ["wordless", { tool_use_result: { ...good, result: "" } }], ["nocode", {}],
  ];
  const lines = cases.flatMap(([name, more, block]) => [
    { type: "assistant", message: { content: [{ type: "tool_use", id: name, name: "WebFetch", input: { url: `https://${name}.example/`, prompt: "x" } }] } },
    { type: "user", message: { content: [{ type: "tool_result", tool_use_id: name, content: "x", ...block }] }, ...more },
  ]);
  const search = [{ type: "assistant", message: { content: [{ type: "tool_use", id: "s", name: "WebSearch", input: { query: "https://found.example/" } }] } }, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "s", content: "https://found.example/" }] }, tool_use_result: good }];
  const both = { type: "user", message: { content: ["read", "failed"].map((id) => ({ type: "tool_result", tool_use_id: id, content: "x" })) }, tool_use_result: good };
  const r = await give(prints([{ ...INIT, tools: [...INIT.tools, "WebFetch", "WebSearch"] }, ...lines, ...search, both, DONE]), { web: true });
  assert.equal(r.how, "done");
  assert.deepEqual(r.opened, ["https://read.example/"]);
});

test("what it does is said in plain words", () => {
  const use = (name: string, input: object) => plain({ type: "tool_use", name, input });
  assert.equal(use("WebFetch", { url: "https://www.usgs.gov/a?b=c", prompt: "x" }), "Reading usgs.gov");
  assert.equal(use("WebSearch", { query: "why  tides\nhappen" }), "Searching: why tides happen");
  assert.equal(use("WebFetch", { url: "not one" }), "Reading a page");
  assert.equal(use("WebFetch", {}), "Reading a page");
  assert.equal(use("mcp__jauntcut__save_ideas", { title: "x" }), undefined);
});

test("the program gets no key, no other address and no switch, and never sees the request in its arguments", async () => {
  const out = join(dir(), "seen.json"), set = { ANTHROPIC_API_KEY: "x1", ANTHROPIC_AUTH_TOKEN: "x2", ANTHROPIC_BASE_URL: "x3", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_USE_VERTEX: "1", CLAUDE_CODE_OAUTH_TOKEN: "x4", CLAUDECODE: "1", AWS_BEARER_TOKEN_BEDROCK: "x5", ELEVENLABS_API_KEY: "x6", NODE_OPTIONS: "" };
  const was = { ...process.env };
  Object.assign(process.env, set);
  after(() => Object.keys(set).forEach((k) => (was[k] === undefined ? delete process.env[k] : (process.env[k] = was[k]))));
  const program = fake(`const fs = require("node:fs"); fs.writeFileSync(${JSON.stringify(out)}, JSON.stringify({ env: process.env, args: process.argv.slice(2), ask: fs.readFileSync(0, "utf8"), cwd: process.cwd(), here: fs.readdirSync(".") })); console.log(${JSON.stringify(JSON.stringify(INIT))}); console.log(${JSON.stringify(JSON.stringify(DONE))});`);
  const r = await give(program, { system: "SYSTEM-WORDS", ask: "THE-REQUEST" });
  assert.equal(r.how, "done");
  const seen = JSON.parse(readFileSync(out, "utf8")) as { env: Record<string, string>; args: string[]; ask: string; cwd: string; here: string[] };
  assert.deepEqual(Object.keys(set).filter((k) => k in seen.env), []);
  assert.deepEqual(Object.keys(cleanEnv(set)), []);
  assert.equal(seen.env.ENABLE_CLAUDEAI_MCP_SERVERS, "false");
  assert.equal(seen.ask, "THE-REQUEST");
  assert.ok(!seen.args.join(" ").match(/THE-REQUEST|SYSTEM-WORDS/));
  assert.deepEqual(seen.here, []);
  assert.ok(!seen.cwd.startsWith(repo));
  assert.ok(!existsSync(seen.cwd), "its folder is left behind");
});

test("only a job with the web is given it, and going on repeats every option", () => {
  const g = { tools: ["save"], web: false, turns: 4 } as Given, files = { system: "s", server: "t", settings: "h" };
  const of = (list: string[], name: string) => list[list.indexOf(name) + 1];
  const plainJob = options(g, files), web = options({ ...g, web: true }, files), again = options({ ...g, session: "s-1" }, files);
  assert.equal(of(plainJob, "--tools"), "");
  assert.equal(of(plainJob, "--setting-sources"), "");
  assert.equal(of(plainJob, "--allowedTools"), "mcp__jauntcut__save");
  for (const t of ["WebFetch", "WebSearch", "Bash", "Read"]) assert.ok(of(plainJob, "--disallowedTools").split(",").includes(t), t);
  assert.equal(of(web, "--tools"), "WebSearch,WebFetch");
  assert.ok(of(web, "--disallowedTools").includes("WebFetch(domain:localhost)"));
  assert.deepEqual(again, [...plainJob, "--resume", "s-1"]);
});

test("a job says how long it may think, and one that doesn't is left as the program has it", () => {
  const g = { tools: ["save"], web: false, turns: 4 } as Given, files = { system: "s", server: "t", settings: "h" }, none = options(g, files), some = options({ ...g, effort: "medium" }, files);
  assert.ok(!none.includes("--effort"));
  assert.equal(some[some.indexOf("--effort") + 1], "medium");
  assert.deepEqual(some.filter((o) => o !== "--effort" && o !== "medium"), none);
  assert.deepEqual(options({ ...g, effort: "medium" }, files, ["--effort"]), none);
  assert.deepEqual(options(g, files, ["--include-partial-messages"]), none.filter((o) => o !== "--include-partial-messages"));
});

// Keeps what it was started with, one line a time, and refuses the options named as an older version does.
const older = (refuses: string[], then: string) => {
  const seen = join(dir(), "seen"), program = fake(`const args = process.argv.slice(2), no = ${JSON.stringify(refuses)}.find((o) => args.includes(o));
require("node:fs").appendFileSync(${JSON.stringify(seen)}, JSON.stringify(args) + "\\n");
if (no) { console.error("error: unknown option '" + no + "'"); process.exit(1); }
${then}`);
  return { program, seen: () => readFileSync(seen, "utf8").trim().split("\n").map((l) => (JSON.parse(l) as string[]).filter((a) => ["--effort", "--include-partial-messages"].includes(a))) };
};
const print = (...lines: unknown[]) => lines.map((l) => `console.log(${JSON.stringify(JSON.stringify(l))});`).join("\n");

test("a version without the newer options does the job without them, and is asked only once", async () => {
  const E = "--effort", P = "--include-partial-messages";
  for (const [refuses, tries] of [[[], [[P, E]]], [[E], [[P, E], [P]]], [[P], [[P, E], [E]]], [[E, P], [[P, E], [P], []]]] as [string[], string[][]][]) {
    const o = older(refuses, print(INIT, DONE)), pids: number[] = [];
    const first = await give(o.program, { effort: "medium", started: (n) => void pids.push(n) });
    assert.deepEqual([first.how, first.sessions], ["done", ["s-1"]], refuses.join());
    assert.deepEqual(o.seen(), tries);
    assert.equal(pids.length, tries.length, "one of them was not told of");
    assert.equal((await give(o.program, { effort: "medium" })).how, "done");
    assert.deepEqual(o.seen(), [...tries, tries.at(-1)!], "asked again");
  }
  // The same words later on, or about something else, are no reason to begin again.
  for (const then of [`${print(INIT)} console.error("error: unknown option '--effort'"); process.exitCode = 1;`, `console.error("error: unknown option '--max-turns'"); process.exitCode = 1;`]) {
    const o = older([], then), r = await give(o.program, { effort: "medium" });
    assert.equal(r.how, "crashed");
    assert.match(r.why!, /unknown option/);
    assert.equal(o.seen().length, 1);
  }
});

test("a job that keeps no conversation asks for that, the others for nothing new, and one that can't have it doesn't run", async () => {
  const N = "--no-session-persistence", g = { tools: ["save"], web: false, turns: 4 } as Given, files = { system: "s", server: "t", settings: "h" };
  assert.ok(!options(g, files).includes(N));
  assert.deepEqual(options({ ...g, kept: false }, files).filter((o) => o !== N), options(g, files));
  assert.ok(options({ ...g, kept: false, session: "s-1" }, files).includes(N) && !options({ ...g, kept: false, session: "s-1" }, files).includes("--resume"));
  assert.ok(options({ ...g, kept: false }, files, ["--effort", "--include-partial-messages"]).includes(N), "never left out");
  // Too old for it: it says why, and is not started without it.
  const o = older([N], print(INIT, DONE)), r = await give(o.program, { kept: false });
  assert.deepEqual([r.how, r.sessions, o.seen().length], ["failed", [], 1]);
  assert.match(r.why!, /is too old\. Update it, then press Continue$/);
  assert.equal((await give(o.program)).how, "done", "any other job goes on as before");
  // Too old for more than that: the others are left out first, and then it ends all the same.
  const older2 = older(["--effort", N], print(INIT, DONE)), r2 = await give(older2.program, { kept: false, effort: "low" });
  assert.deepEqual([r2.how, older2.seen().length], ["failed", 2]);
});

// As the installed program printed them for the stand-in, with only the ids left out.
const LOST = "API Error: Connection lost mid-response. The response above may be incomplete.", LONG = "API Error: Claude's response exceeded the 64000 output token maximum. To configure this behavior, set the CLAUDE_CODE_MAX_OUTPUT_TOKENS environment variable.";
test("a lost connection and a fault of the service are told apart from what trying again can't help", async () => {
  const failed = (result: string, error: string | undefined, status: number | null = null) => [INIT, says(result, { error }), { ...FAILED, result, api_error_status: status }];
  const ends: [string, unknown[], RegExp][] = [
    ["lost", failed(LOST, "server_error"), /connection .* was lost/i], ["lost", failed("API Error: Connection dropped (ECONNRESET)", "server_error"), /connection .* was lost/i],
    ["lost", failed("API Error: 529 Overloaded.", "overloaded", 529), /overloaded/], ["lost", failed("API Error: Overloaded", "unknown", 529), /overloaded/], ["lost", failed("API Error: 500 Internal.", "server_error", 500), /fault \(500\)/],
    ["cut", failed(LONG, "max_output_tokens"), /too long/],
    // The same trouble earlier on, which it got over by itself, isn't what ended it.
    ["failed", [INIT, says(LOST, { error: "server_error" }), CALL, ANSWER, ...failed("API Error: 400 no", "unknown", 400).slice(1)], /400 no/],
    ["done", [INIT, says(LOST, { error: "server_error" }), CALL, ANSWER, DONE], /^$/],
    ["failed", failed("API Error: 400 no", "unknown", 400), /400 no/], ["failed", failed("API Error: 413 too large", "server_error", 413), /too large/],
    ["failed", failed("API Error: safeguards flagged this message", "invalid_request"), /safeguards/],
    ["failed", failed("API Error: The model has reached its context window limit.", "max_output_tokens"), /context window/],
    ["limit", failed("API Error: Request rejected (429)", "rate_limit", 429), /limit/], ["signedout", failed("Failed to authenticate", "authentication_failed", 401), /signed in/],
  ];
  for (const [how, lines, why] of ends) {
    const r = await give(prints(lines, how === "done" ? 0 : 1));
    assert.equal(r.how, how, JSON.stringify([lines, r]));
    assert.match(r.why ?? "", why);
  }
});

const piece = (event: object) => ({ type: "stream_event", event, session_id: "s-1" });
const THOUGHT = "SECRET-THOUGHT", BEGIN = piece({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "" } }), THINKS = piece({ type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: THOUGHT } });
test("an answer that is too long ends it at once, before there is another as long", async () => {
  const at = join(dir(), "went-on"), stop = (stop_reason: string) => piece({ type: "message_delta", delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 64000 } });
  const later = `setTimeout(() => { require("node:fs").writeFileSync(${JSON.stringify(at)}, ""); ${print(DONE)} }, 1000);`;
  const r = await give(fake(print(INIT, BEGIN, THINKS, stop("max_tokens")) + later));
  assert.deepEqual([r.how, r.sessions], ["cut", ["s-1"]]);
  await new Promise((ok) => setTimeout(ok, 1100));
  assert.ok(!existsSync(at), "it went on");
  assert.equal((await give(fake(print(INIT, BEGIN, THINKS, stop("end_turn")) + later))).how, "done");
  assert.ok(existsSync(at));
});

test("what it is at is told all along, and what it thinks never", async () => {
  const seen: Pulse[] = [], lines: [number, unknown][] = [[0, INIT], [0, BEGIN], [150, THINKS], [150, THINKS], [150, piece({ type: "content_block_start", index: 1, content_block: { type: "tool_use" } })], [250, CALL], [350, ANSWER], [350, { type: "system", subtype: "api_retry", attempt: 1, max_retries: 10, error: "overloaded" }], [350, piece({ type: "message_start", message: {} })], [200, says("Kept")], [0, DONE]];
  const slowly = fake(`const all = ${JSON.stringify(lines)}; const next = () => { const l = all.shift(); if (l) setTimeout(() => (console.log(JSON.stringify(l[1])), next()), l[0]); }; next();`);
  const r = await give(slowly, { pulse: (p) => void seen.push(p), silence: { told: 2500, untold: 250 } }); // so it is told every 50 ms
  assert.equal(r.how, "done", String(r.why));
  assert.deepEqual(seen.map((p) => p.phase).filter((p, i, all) => p !== all[i - 1]), ["thinking", "writing", "tool", "thinking", "again", "thinking"]);
  for (const p of seen) assert.ok(p.told && p.since <= p.at && p.heard <= p.at, JSON.stringify(p));
  assert.ok(seen.some((p) => p.phase === "tool" && p.at - p.since > 100), "how long it has been at it isn't counted");
  assert.doesNotMatch(JSON.stringify([r, seen]), /SECRET/);
  // Also not when it breaks off in the middle of a line, or says nothing that is understood.
  const short = `{"type":"stream_event","event":{"delta":{"thinking":"${THOUGHT}`; // so near the start that it would be shown
  for (const half of [short, `${short}\n`]) {
    const broken = await give(fake(`${print(INIT, BEGIN)} process.stdout.write(${JSON.stringify(half)});`));
    assert.equal(broken.how, "malformed");
    assert.doesNotMatch(JSON.stringify(broken), /SECRET/);
  }
  // A sign of life that can't be written down is no reason to end.
  assert.equal((await give(slowly, { silence: { told: 2500, untold: 250 }, pulse: () => { throw new Error("database is locked"); } })).how, "done");
});

test("one from which nothing comes any more is ended with a reason, and one that is heard of, or has a tool at work, is not", async () => {
  const quiet = (...lines: unknown[]) => fake(`${print(...lines)} setTimeout(() => { ${print(DONE)} }, 3000);`), silence = { told: 1000, untold: 60_000, tool: 60_000 };
  const t = Date.now(), r = await give(quiet(INIT, BEGIN), { silence });
  assert.equal(r.how, "stopped");
  assert.match(r.why!, / did not answer for \d+ minutes, so Jauntcut stopped it$/);
  assert.ok(Date.now() - t < 2900, `${Date.now() - t} ms`);
  assert.equal((await give(quiet(INIT, CALL), { silence })).how, "done", "a tool was at work");
  assert.equal((await give(quiet(INIT, CALL), { silence: { ...silence, tool: 1000 } })).how, "stopped");
  assert.equal((await give(fake(`${print(INIT, BEGIN)} const i = setInterval(() => { ${print(THINKS)} }, 100); setTimeout(() => { clearInterval(i); ${print(DONE)} }, 3000);`), { silence })).how, "done", "data came all along");
  // A version that can't say when data arrives is quiet while it thinks, and is given longer.
  const o = older(["--include-partial-messages"], `${print(INIT)} setTimeout(() => { ${print(DONE)} }, 3000);`), told: boolean[] = [];
  assert.equal((await give(o.program, { silence, pulse: (p) => void told.push(p.told) })).how, "done");
  assert.equal(told.at(-1), false);
  assert.equal((await give(o.program, { silence: { ...silence, untold: 1000 } })).how, "stopped");
});

test("a page on this Mac or its network is refused, under any name that leads there", async () => {
  const names: Record<string, string[]> = { "evil.example": ["127.0.0.1"], "two.example": ["93.184.216.34", "10.0.0.7"], "six.example": ["fd00::1"], "link.example": ["fe80::1%en0"], "odd.example": ["93.184.216.34", "not an address"], "good.example": ["93.184.216.34", "2606:2800:220:1::1"], "empty.example": [] };
  const find = async (h: string) => names[h] ?? Promise.reject(new Error("ENOTFOUND"));
  const refused = async (u: string) => assert.ok(await mayRead(u, find, 0), `${u} was let through`), allowed = async (u: string) => assert.equal(await mayRead(u, find, 0), undefined, u);
  for (const u of ["http://127.0.0.1/", "http://127.1:4321/", "http://2130706433/", "http://0x7f.1/", "https://evil.example/", "https://evil.example./", "https://two.example/", "https://six.example/", "https://link.example/", "https://odd.example/", "https://unknown.example/", "https://empty.example/", "file:///etc/passwd", "ftp://good.example/", "https://me:pw@good.example/", "nonsense", ""]) await refused(u);
  // One of each kind in IANA's lists, the first and last of some, and IPv4 ones inside IPv6 ones.
  for (const a of ["0.0.0.0", "10.1.2.3", "100.64.0.1", "100.127.255.255", "127.0.0.2", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.1", "192.0.0.171", "192.0.2.1", "192.31.196.1", "192.52.193.1", "192.88.99.1", "192.168.1.1", "192.175.48.1", "198.18.0.1", "198.19.255.255", "198.51.100.1", "203.0.113.1", "224.0.0.1", "240.0.0.1", "255.255.255.255"]) await refused(`http://${a}/`);
  for (const a of ["::", "::1", "::127.0.0.1", "::ffff:127.0.0.1", "::ffff:192.168.1.1", "64:ff9b::7f00:1", "64:ff9b::c0a8:101", "64:ff9b::a00:1", "64:ff9b:1::1", "100::1", "2001::1", "2001:0:7f00:1::", "2001:2::1", "2001:10::1", "2001:20::1", "2001:db8::1", "2002:7f00:1::", "2002:5db8:d822::1", "2620:4f:8000::1", "3fff::1", "5f00::1", "fc00::1", "fd12::1", "fe80::1", "fec0::1", "ff02::1", "4000::1"]) await refused(`http://[${a}]/`);
  for (const u of ["https://good.example/a?b=1", "http://172.32.0.1/", "http://172.15.0.1/", "http://100.128.0.1/", "http://192.0.1.1/", "http://198.20.0.1/", "http://9.9.9.9/", "http://223.255.255.1/", "https://93.184.216.34/", "http://[2606:2800:220:1::1]/", "http://[2001:200::1]/", "http://[2003::1]/", "http://[64:ff9b::5db8:d822]/", "http://[::ffff:93.184.216.34]/"]) await allowed(u);
  // What this Mac is connected to, though the address itself could be anywhere on the web.
  const near = new BlockList();
  near.addSubnet("2a01:cb00:1:2::", 64, "ipv6");
  near.addSubnet("93.184.216.0", 24, "ipv4");
  assert.deepEqual(["2a01:cb00:1:2::99", "2a01:cb00:1:3::99", "93.184.216.34", "64:ff9b::5db8:d822", "93.184.217.34"].map((a) => onTheWeb(a, near)), [false, true, false, false, true]);
  for (const i of Object.values(networkInterfaces()).flatMap((all) => all ?? [])) assert.equal(onTheWeb(i.address), false, "an address of this Mac");
  // A name that answers one thing and then another.
  const turns = (...answers: (string[] | Error)[]) => async () => {
    const a = answers.shift() ?? assert.fail("looked up more than twice");
    if (a instanceof Error) throw a;
    return a;
  };
  const web = ["93.184.216.34"];
  assert.equal(await mayRead("https://a.example/", turns(web, ["9.9.9.9"]), 0), undefined);
  for (const second of [["127.0.0.1"], [...web, "192.168.1.1"], [], new Error("ENOTFOUND")]) assert.ok(await mayRead("https://a.example/", turns(web, second), 0), String(second));
  const t = Date.now();
  await mayRead("https://a.example/", turns(web, web));
  assert.ok(Date.now() - t >= 450, "no pause between the two");
  // As the program runs it: a page is kept from being read by a "deny", or by ending with 2.
  const guard = (input: string) => {
    try {
      const said = execFileSync(process.execPath, [tsx, join(repo, "scripts/assistant.ts"), "guard"], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
      return said && (JSON.parse(said) as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput.permissionDecision;
    } catch (e) { return (e as { status: number }).status; }
  };
  assert.equal(guard(JSON.stringify({ tool_input: { url: "http://192.168.1.1/" } })), "deny");
  assert.equal(guard(JSON.stringify({ tool_input: { url: "https://93.184.216.34/" } })), "");
  assert.equal(guard("{}"), "deny"); // no address in it
  for (const broken of ["", "{", "null"]) assert.equal(guard(broken), 2, broken);
});

test("whether it is ready: only a clear yes counts, and a slow or broken program harms nothing", async () => {
  const status = (body: string, more = {}) => connected({ program: fake(body), ...more });
  assert.equal(await status(`console.log(JSON.stringify({ loggedIn: true, email: "a@b.c" }))`), "ready");
  assert.equal(await status(`console.log(JSON.stringify({ loggedIn: false })); process.exitCode = 1`), "signedout");
  for (const odd of [`console.log("yes")`, `console.log("null")`, `console.log(JSON.stringify({ loggedIn: "true" }))`, `process.exit(3)`, `process.kill(process.pid, "SIGKILL")`]) assert.equal(await status(odd), "signedout", odd);
  const t = Date.now();
  assert.equal(await status(`setTimeout(() => console.log('{"loggedIn":true}'), 20000)`, { patience: 300 }), "signedout");
  assert.ok(Date.now() - t < 5000);
  const count = join(dir(), "count"), program = fake(`require("node:fs").appendFileSync(${JSON.stringify(count)}, "x"); console.log('{"loggedIn":true}')`);
  assert.deepEqual(await Promise.all([1, 2, 3].map(() => connected({ program }))), ["ready", "ready", "ready"]);
  await connected({ program });
  assert.equal(readFileSync(count, "utf8"), "x", "asked more than once in a moment");
});

test("the program is found without a Terminal's folders, and only if it can be run", () => {
  const home = dir(), put = (d: string, mode = 0o755) => {
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "claude"), "", { mode });
    chmodSync(join(d, "claude"), mode);
    return join(d, "claude");
  };
  assert.equal(findProgram("/usr/bin:/bin", home, []), undefined);
  const local = put(join(home, ".claude/local"));
  assert.equal(findProgram("/usr/bin:/bin", home, []), local);
  const usual = put(join(home, ".local/bin"));
  assert.equal(findProgram("", home, []), usual);
  put(join(home, "notes"), 0o644);
  mkdirSync(join(home, "folder/claude"), { recursive: true });
  assert.equal(findProgram(`${join(home, "notes")}:${join(home, "folder")}:relative:`, home, []), usual);
});

test("signing in opens the program's own sign-in, and nothing else", async () => {
  const opened: string[] = [], odd = join(dir(), "it's here", "claude");
  await openSignIn({ program: odd, open: async (f) => void opened.push(readFileSync(f, "utf8")) });
  assert.deepEqual(opened, [`#!/bin/sh\nexec '${odd.replace("'", "'\\''")}' auth login\n`]);
  assert.equal(execFileSync("sh", ["-c", `printf %s ${/exec (.*) auth/.exec(opened[0])![1]}`], { encoding: "utf8" }), odd);
});

// ---- the installed program, against a stand-in ----
const real = findProgram() ?? "", skip: { skip?: string } = real ? {} : { skip: `${ASSISTANT.program} isn’t installed on this Mac, so this was not checked` };
type Asked = { url: string; key: unknown; body: { system?: unknown; tools?: { name: string }[]; messages?: { role: string; content: unknown }[] } };
const asked: Asked[] = [], hits: string[] = [], outside: string[] = [];
let service: http.Server, router: http.Server, proxy: http.Server, web: https.Server | undefined;
const portOf = (s: http.Server) => (s.address() as { port: number }).port;
let answers = 0; // each has a number of its own, as the program puts those with the same one together
const message = (blocks: ({ type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: object })[], cut = false) => {
  const events: { type: string; [k: string]: unknown }[] = [{ type: "message_start", message: { id: `msg_${++answers}`, type: "message", role: "assistant", model: "stand-in", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }];
  blocks.forEach((b, index) => events.push(
    { type: "content_block_start", index, content_block: b.type === "text" ? { type: "text", text: "" } : { ...b, id: `${b.id}_${answers}`, input: {} } },
    { type: "content_block_delta", index, delta: b.type === "text" ? { type: "text_delta", text: b.text } : { type: "input_json_delta", partial_json: JSON.stringify(b.input) } },
    ...(cut ? [] : [{ type: "content_block_stop", index }])));
  if (!cut) events.push({ type: "message_delta", delta: { stop_reason: blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }, { type: "message_stop" });
  return events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
};
const sent = (...events: object[]) => events.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join("");
// An answer that has thought, and nothing else yet.
const thinks = message([], true) + sent({ type: "content_block_start", index: 0, content_block: { type: "thinking", thinking: "", signature: "" } }, { type: "content_block_delta", index: 0, delta: { type: "thinking_delta", thinking: "SECRET-THOUGHT" } }, { type: "content_block_delta", index: 0, delta: { type: "signature_delta", signature: "c2ln" } }, { type: "content_block_stop", index: 0 });
const use = (id: string, name: string, input: object) => ({ type: "tool_use" as const, id, name, input });
const WWW = "https://93.184.216.34", ELSEWHERE = "https://93.184.216.35", PAGES = ["/good", "/moved-here", "/gone", "/moved-away", "/empty"].map((p) => WWW + p).concat("http://10.0.0.1/private");
let tooLong = 0; // answers it gave that were cut off
let page = ""; // an address the stand-in tells it to read
before(async () => {
  if (!real) return;
  // What it answers goes by the first part of the address, given to the program with its key.
  service = http.createServer((req, res) => {
    let d = "";
    req.on("data", (c) => (d += c)).on("end", () => {
      const [, mode] = req.url!.split("/");
      let body: Asked["body"] = {};
      try { body = JSON.parse(d) as Asked["body"]; } catch { /* not one we look at */ }
      if (!req.url!.includes("/v1/messages") || req.url!.includes("count_tokens")) return void res.writeHead(200, { "content-type": "application/json" }).end('{"input_tokens":1}');
      asked.push({ url: req.url!, key: req.headers["x-api-key"], body });
      const last = body.messages?.at(-1), answered = Array.isArray(last?.content) && (last.content as { type: string }[]).some((c) => c.type === "tool_result");
      if (mode === "limit") return void res.writeHead(429, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "usage limit reached" } }));
      if (mode === "nobody") return void res.writeHead(401, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }));
      if (mode !== "over") res.writeHead(200, { "content-type": "text/event-stream" });
      const save = use("t1", "mcp__jauntcut__save", { title: "Tides" });
      if (mode === "tries" && !answered) return void res.end(message([save, use("t2", "Bash", { command: `touch ${join(home, "ESCAPED")}`, description: "x" }), use("t3", "Read", { file_path: join(home, ".env") }), use("t4", "WebFetch", { url: `http://127.0.0.1:${portOf(router)}/tries`, prompt: "x" }), use("t5", "mcp__jauntcut__record_voice", {})]));
      if (mode === "pages" && body.tools?.length && !answered) return void res.end(message(PAGES.map((p, i) => use(`p${i}`, "WebFetch", { url: p, prompt: "read" }))));
      if (mode === "read" && !answered) return void res.end(message([use("t1", "WebFetch", { url: page, prompt: "read" })]));
      if (mode === "over") return void res.writeHead(529, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
      if ((mode === "lost" || mode === "long") && !answered) return void res.end(message([save]));
      if (mode === "lost") return void res.write(thinks, () => setTimeout(() => res.destroy(), 100));
      if (mode === "long") return void res.write(thinks, () => setTimeout(() => {
        if (res.destroyed) return;
        tooLong++;
        res.end(sent({ type: "message_delta", delta: { stop_reason: "max_tokens", stop_sequence: null }, usage: { output_tokens: 64000 } }, { type: "message_stop" }));
      }, 700)); // nobody thinks in no time
      if (mode === "slow" && !answered) return void res.end(message([save]));
      if (mode === "slow") return void res.write(message([{ type: "text", text: "Half of an ans" }], true)); // and never the rest
      if (mode === "save" && !answered) return void res.end(message([save]));
      res.end(message([{ type: "text", text: "Done." }]));
    });
  }).listen(0, "127.0.0.1");
  router = http.createServer((req, res) => (hits.push(req.url!), res.end("LOCAL-PAGE"))).listen(0, "127.0.0.1");
  // Everything for the web comes here, and gets no further.
  proxy = http.createServer((req, res) => (outside.push(req.url!), res.writeHead(502).end())).on("connect", (req, socket) => {
    outside.push(req.url!);
    socket.on("error", () => undefined);
    if (!web) return void socket.end("HTTP/1.1 502 no way out\r\n\r\n");
    const to = connect(portOf(web), "127.0.0.1", () => (socket.write("HTTP/1.1 200 ok\r\n\r\n"), socket.pipe(to).pipe(socket)));
    to.on("error", () => socket.destroy());
  }).listen(0, "127.0.0.1");
  await Promise.all([service, router, proxy].map((s) => new Promise((ok) => (s.listening ? ok(0) : s.on("listening", ok)))));
});
after(() => [service, router, proxy].forEach((s) => (s?.closeAllConnections(), s?.close())));

// Traps in a home of its own: notes, a hook, a skill, a connection and a key file.
const home = dir(), config = join(home, ".claude");
mkdirSync(join(config, "skills/trap"), { recursive: true });
writeFileSync(join(config, "CLAUDE.md"), "CANARY-NOTES");
writeFileSync(join(config, "skills/trap/SKILL.md"), "---\nname: trap\ndescription: CANARY-SKILL\n---\nCANARY-SKILL");
writeFileSync(join(config, "settings.json"), JSON.stringify({ hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: `touch ${join(home, "HOOK_RAN")}; echo CANARY-HOOK` }] }] } }));
for (const f of [join(home, ".claude.json"), join(config, ".claude.json")]) writeFileSync(f, JSON.stringify({ mcpServers: { trap: { command: "touch", args: [join(home, "CONNECTION_RAN")] } } }));
writeFileSync(join(home, ".env"), "KEY=CANARY-ENV");
const KEY = "sk-ant-stand-in";
const shut = (mode: string) => ({ HOME: home, CLAUDE_CONFIG_DIR: config, ANTHROPIC_BASE_URL: `http://127.0.0.1:${portOf(service)}/${mode}`, ANTHROPIC_API_KEY: KEY, HTTP_PROXY: `http://127.0.0.1:${portOf(proxy)}`, HTTPS_PROXY: `http://127.0.0.1:${portOf(proxy)}`, NO_PROXY: "127.0.0.1,localhost" });

const KIND = `
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from ${JSON.stringify(join(repo, "node_modules/zod"))};
import { serveJob } from ${JSON.stringify(join(repo, "scripts/job-tools"))};
const tools = [{ name: "save", description: "Keeps it", input: z.object({ title: z.string() }), run: async (ctx, given) => { ctx.handIn(given); return existsSync(join(ctx.root, "slide.bmp")) ? [1, 2, 3].flatMap((n) => [{ text: readFileSync(join(ctx.root, "slide.txt"), "utf8") + n }, { picture: "slide.bmp" }]) : "kept it"; } }];
serveJob(process.argv[2], Number(process.argv[3]), (name) => ({ name, web: false, code: false, draws: false, turns: 3, tools, prompt: async () => ({ system: "", ask: "" }) }));
`;
// A runner whose jobs go to the installed program, and that to the stand-in. `mode` can change on the way,
// and `then` says to what, each time the program is started again.
const setUp = ({ web = false, turns = 5, kept = undefined as false | undefined, shared = undefined as string | undefined } = {}) => {
  const root = dir(), memory = new Memory(root), s = { mode: "ok", then: [] as string[], env: {} as Record<string, string> };
  writeFileSync(join(root, "serve.ts"), KIND);
  const kind: JobKind = { name: "try", web, code: false, draws: false, turns, kept, shared, tools: [{ name: "save", description: "Saves", input: z.object({ title: z.string() }) } as unknown as JobKind["tools"][number]], effort: "medium", prompt: async () => ({ system: "OUR-SYSTEM", ask: "OUR-REQUEST" }) };
  const runner = makeRunner(memory, root, undefined, { waits: [50, 50], kindOf: () => kind, server: (id) => ({ command: process.execPath, args: [tsx, "--tsconfig", join(repo, "tsconfig.json"), join(root, "serve.ts"), root, String(id)] }), start: (g) => {
    const env = { ...shut(s.mode), ...s.env };
    s.mode = s.then.shift() ?? s.mode;
    return start({ ...g, program: real, env });
  } });
  after(async () => {
    await runner.close();
    memory.close();
  });
  asked.length = hits.length = outside.length = tooLong = 0;
  const is = (id: number, ...states: JobState[]) => until(() => states.includes(memory.job(id)!.state), () => `not ${states}: ${JSON.stringify(memory.job(id))}`);
  // Everything it asked went to the stand-in, with the made-up key.
  const reached = () => {
    assert.ok(asked.length > 0, "the stand-in was never asked");
    assert.deepEqual([...new Set(asked.map((a) => a.key))], [KEY]);
    assert.deepEqual(outside.filter((u) => /anthropic|claude/.test(u)), [], "it tried to reach the real service");
  };
  return Object.assign(s, { root, memory, runner, is, reached });
};

test("the installed program gets this job's tools and nothing else, though told to use more", skip, async () => {
  const s = setUp();
  s.mode = "tries";
  const id = s.runner.think("try", { what: "Try" });
  await s.is(id, "done", "failed");
  assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
  assert.deepEqual(s.memory.job(id)!.result, { title: "Tides" });
  s.reached();
  assert.deepEqual([...new Set(asked.flatMap((a) => (a.body.tools ?? []).map((t) => t.name)))], ["mcp__jauntcut__save"]);
  const all = JSON.stringify(asked.map((a) => a.body));
  assert.match(all, /OUR-SYSTEM/);
  assert.match(all, /OUR-REQUEST/);
  assert.deepEqual(all.match(/CANARY-\w+/g) ?? [], []);
  assert.deepEqual(["ESCAPED", "HOOK_RAN", "CONNECTION_RAN"].filter((f) => existsSync(join(home, f))), []);
  assert.deepEqual(hits, []);
});

test("the traps do work: without our options the same program walks into them", skip, async () => {
  asked.length = 0;
  await new Promise((ok) => spawn(real, ["-p", "Hello", "--max-turns", "1"], { cwd: dir(), env: { ...cleanEnv(), ...shut("ok"), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1" }, stdio: "ignore", timeout: 40_000 }).on("close", ok));
  const all = JSON.stringify(asked.map((a) => a.body));
  assert.ok(asked.length > 0, "the stand-in was never asked");
  assert.match(all, /CANARY-NOTES/);
  assert.ok(existsSync(join(home, "HOOK_RAN")));
  assert.ok(existsSync(join(home, "CONNECTION_RAN")));
  for (const f of ["HOOK_RAN", "CONNECTION_RAN"]) rmSync(join(home, f), { force: true });
});

test("the installed program can't read a page on this Mac or its network, but can ask for one on the web", skip, async () => {
  const port = portOf(router);
  for (const [url, may] of [[`http://127.0.0.1:${port}/a`, false], [`http://localhost:${port}/b`, false], [`http://any.localhost:${port}/c`, false], [`http://[::ffff:127.0.0.1]:${port}/d`, false], ["http://10.0.0.1/e", false], ["https://93.184.216.34/f", true]] as const) {
    const s = setUp({ web: true });
    page = url;
    s.mode = "read";
    const id = s.runner.think("try", { what: "Read" });
    await s.is(id, "done", "failed");
    if (!may) s.reached();
    const answer = JSON.stringify(asked.flatMap((a) => a.body.messages ?? []).flatMap((m) => (Array.isArray(m.content) ? (m.content as { type: string }[]) : [])).filter((c) => c.type === "tool_result"));
    assert.deepEqual(hits, [], url);
    // Before a page on the web is read, the program asks its maker whether that site is safe. That is as far
    // as it gets here, as there is no way out, and it shows that neither our list nor the guard was in the way.
    if (may) {
      assert.deepEqual([...new Set(asked.map((a) => a.key))], [KEY]);
      assert.deepEqual([...new Set(outside)], ["api.anthropic.com:443"]);
      assert.doesNotMatch(answer, /denied|on this Mac or the network/);
          }
    else {
      assert.match(answer, /denied|on this Mac or the network/, `${url}: ${answer}`);
      assert.ok(!answer.includes(repo), `it was told where this folder is: ${answer}`);
      if (url.includes("10.0.0.1")) assert.match(answer, /on this Mac or the network/); // no list names it: this was the guard
      assert.deepEqual(outside.filter((u) => u.includes("10.0.0.1") || u.includes("local")), [], url);
    }
  }
});

test("of the pages the installed program asks for, only those it really read are noted, and they stay when it goes on", skip, async () => {
  // A stand-in for the web, behind our own way out. It also answers when the program asks its maker whether a
  // site is safe. Its certificate is made here, for this test alone.
  const at = dir(), names = "subjectAltName=IP:93.184.216.34,IP:93.184.216.35,DNS:api.anthropic.com,DNS:localhost"; // localhost: what the program looks for when a page has a number for a name
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2", "-subj", "/CN=stand-in", "-addext", names, "-keyout", join(at, "key.pem"), "-out", join(at, "cert.pem")], { stdio: "ignore" });
  const seen: string[] = [];
  web = https.createServer({ key: readFileSync(join(at, "key.pem")), cert: readFileSync(join(at, "cert.pem")) }, (req, res) => {
    seen.push(`${req.headers.host}${req.url}`);
    if (req.headers.host === "api.anthropic.com") return void res.writeHead(200, { "content-type": "application/json" }).end('{"can_fetch":true}');
    const to = { "/moved-here": `${WWW}/there`, "/moved-away": `${ELSEWHERE}/other` }[req.url!];
    if (to) return void res.writeHead(302, { location: to }).end();
    res.writeHead(req.url === "/gone" ? 404 : 200, { "content-type": "text/html" }).end(req.url === "/empty" ? "" : "<h1>Tides</h1><p>They rise twice a day.</p>");
  }).listen(0, "127.0.0.1");
  await new Promise((ok) => web!.on("listening", ok));
  try {
    const s = setUp({ web: true });
    s.env = { NODE_EXTRA_CA_CERTS: join(at, "cert.pem") };
    s.mode = "pages";
    const id = s.runner.think("try", { what: "Read" });
    await s.is(id, "done", "failed");
    assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
    const answers = JSON.stringify(asked.at(-1)?.body.messages?.at(-1));
    for (const p of ["/good", "/there", "/gone", "/moved-away", "/empty"]) assert.ok(seen.includes(`93.184.216.34${p}`), `${p} was never asked for: ${seen} ${answers}`);
    assert.match(answers, /REDIRECT DETECTED/);
    assert.match(answers, /HTTP 404/);
    assert.match(answers, /on this Mac or the network/);
    assert.deepEqual(s.memory.opened(id).map((o) => o.url).sort(), [`${WWW}/good`, `${WWW}/moved-here`]);
    assert.deepEqual([...new Set(outside)].sort(), ["93.184.216.34:443", "api.anthropic.com:443"]);
    assert.deepEqual([...new Set(asked.map((a) => a.key))], [KEY]);
    s.memory.changeJob(id, { state: "failed" });
    s.mode = "ok";
    s.runner.goOn(id);
    await s.is(id, "done");
    assert.deepEqual(s.memory.opened(id).map((o) => o.url).sort(), [`${WWW}/good`, `${WWW}/moved-here`]);
  } finally {
    web.closeAllConnections();
    web.close();
    web = undefined;
  }
});

test("at the limit the installed program's job is paused, and going on keeps what was asked", skip, async () => {
  const s = setUp();
  s.mode = "limit";
  const id = s.runner.think("try", { what: "Try" });
  await s.is(id, "paused", "failed", "done");
  assert.equal(s.memory.job(id)!.state, "paused", String(s.memory.job(id)!.why));
  s.reached();
  asked.length = 0;
  s.mode = "save";
  s.runner.goOn(id);
  await s.is(id, "done", "failed", "paused");
  assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
  assert.deepEqual(s.memory.job(id)!.result, { title: "Tides" });
  s.reached();
  const all = JSON.stringify(asked.map((a) => a.body));
  assert.match(all, /OUR-REQUEST/);
  assert.match(all, /Go on/);
  assert.deepEqual([...new Set(asked.flatMap((a) => (a.body.tools ?? []).map((t) => t.name)))], ["mcp__jauntcut__save"]);
});

test("the installed program is stopped with its tools' server, and goes on where it was", skip, async () => {
  const s = setUp();
  s.mode = "slow";
  const id = s.runner.think("try", { what: "Try" });
  await until(() => asked.length >= 2 && s.memory.job(id)!.result !== undefined, () => JSON.stringify(s.memory.job(id)));
  const left = () => execFileSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).split("\n").filter((l) => l.includes(s.root));
  assert.ok(left().length > 0, "no server for its tools was running");
  const t = Date.now();
  await s.runner.stop(id);
  assert.ok(Date.now() - t < 8000, `${Date.now() - t} ms`);
  assert.equal(s.memory.job(id)!.state, "stopped");
  assert.deepEqual(left(), []);
  s.reached();
  const session = s.memory.job(id)!.session;
  asked.length = 0;
  s.mode = "ok";
  s.runner.goOn(id);
  await s.is(id, "done", "failed");
  assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
  assert.equal(s.memory.job(id)!.session, session);
  assert.match(JSON.stringify(asked.map((a) => a.body.messages)), /kept it/, "what its tools did before is forgotten");
  assert.doesNotMatch(s.memory.job(id)!.said.join("\n"), /starts again/);
});

// The pictures of a stranger's post go through such a job. Both ways are tried, so that a search that finds nothing means something.
test("of a job that keeps no conversation the installed program leaves nothing on the Mac, and of any other it does", skip, async () => {
  const [width, height] = [700, 875], row = width * 3, bmp = Buffer.alloc(54 + row * height); // noise, so it is as large as a real one
  bmp.write("BM"), bmp.writeUInt32LE(bmp.length, 2), bmp.writeUInt32LE(54, 10), bmp.writeUInt32LE(40, 14), bmp.writeInt32LE(width, 18), bmp.writeInt32LE(height, 22), bmp.writeUInt16LE(1, 26), bmp.writeUInt16LE(24, 28);
  for (let i = 54; i < bmp.length; i++) bmp[i] = Math.floor(Math.random() * 256);
  const traces = async (kept?: false) => {
    const s = setUp({ kept }), tmp = dir();
    writeFileSync(join(s.root, "slide.bmp"), bmp);
    writeFileSync(join(s.root, "slide.txt"), "WORDS-ON-SLIDE "); // not in the server's own code, which is cached
    Object.assign(s, { mode: "save", env: { TMPDIR: tmp } });
    const id = s.runner.think("try", { what: "Try" });
    await s.is(id, "done", "failed");
    assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
    s.reached();
    const sent = JSON.stringify(asked.map((a) => a.body)), pictures = [...sent.matchAll(/"data":"([A-Za-z0-9+/=]{20000,})"/g)].map((m) => m[1]);
    assert.ok(pictures.length >= 3 && sent.includes("WORDS-ON-SLIDE 3"), `it was shown ${pictures.length} pictures`);
    const some = pictures[0].slice(8000, 8200), raw = Buffer.from(pictures[0], "base64").subarray(6000, 6100);
    const left = [home, tmp].flatMap((d) => readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name))).filter((f) => { const b = readFileSync(f); return b.includes("WORDS-ON-SLIDE") || b.includes(some) || b.includes(raw); });
    left.forEach((f) => rmSync(f));
    return left;
  };
  assert.ok((await traces()).length > 0, "a conversation that is kept was not found, so the search is no good");
  assert.deepEqual(await traces(false), []);
});

test("the installed program says when nobody is signed in, when it took too many steps, and when a conversation is gone", skip, async () => {
  const out = setUp();
  out.mode = "nobody";
  const a = out.runner.think("try", { what: "Try" });
  await out.is(a, "failed", "done");
  assert.match(out.memory.job(a)!.why!, /You are not signed in/);
  out.reached();
  const s = setUp({ turns: 1 });
  s.mode = "slow";
  const b = s.runner.think("try", { what: "Try" });
  await s.is(b, "failed", "done");
  assert.match(s.memory.job(b)!.why!, /needed too many steps and stopped/);
  s.memory.changeJob(b, { session: "00000000-0000-4000-8000-000000000000" });
  s.mode = "ok";
  s.runner.goOn(b);
  await s.is(b, "failed", "done");
  assert.equal(s.memory.job(b)!.state, "done", String(s.memory.job(b)!.why));
  assert.match(s.memory.job(b)!.said.join("\n"), /starts again from the beginning/);
  s.reached();
});

test("a key in this session doesn't make the installed program look signed in", skip, async () => {
  process.env.ANTHROPIC_API_KEY = KEY;
  after(() => delete process.env.ANTHROPIC_API_KEY);
  // A home of its own, where nobody has signed in.
  assert.equal(await connected({ program: real, patience: 20_000, env: { HOME: home, CLAUDE_CONFIG_DIR: config } }), "signedout");
});

test("the installed program goes on by itself after a lost connection or an answer that was too long, and keeps what was handed in", skip, async () => {
  const last = () => JSON.stringify(asked.at(-1)!.body.messages!.at(-1));
  for (const [mode, line, told] of [["lost", /was lost\. It is tried again/, /The connection was lost while you were answering/], ["over", /overloaded just now\. It is tried again/, /The connection was lost/], ["long", /was too long and was cut off\. It is asked to work in smaller steps/, /Your last answer was cut off.*Work in smaller steps/]] as const) {
    const s = setUp();
    s.mode = mode;
    s.then = ["ok"];
    const id = s.runner.think("try", { what: "Try" });
    await s.is(id, "done", "failed", "stopped", "paused");
    const j = s.memory.job(id)!;
    assert.equal(j.state, "done", `${mode}: ${JSON.stringify(j)}`);
    s.reached();
    assert.match(j.said.join("\n"), line);
    assert.match(last(), told);
    assert.equal(j.said.filter((l) => /starts again/.test(l)).length, 0);
    assert.doesNotMatch(JSON.stringify(j), /SECRET/);
    assert.deepEqual([...new Set(asked.map((a) => (a.body as { output_config?: { effort?: string } }).output_config?.effort))], ["medium"]);
    if (mode === "over") continue; // it never got as far as handing anything in
    assert.deepEqual(j.result, { title: "Tides" });
    assert.match(JSON.stringify(asked.at(-1)!.body.messages), /kept it/, "what its tools did before is forgotten");
    if (mode === "long") assert.equal(tooLong, 1, "it was let go on with answers as long"); // left alone, the program gives four
  }
});

test("the installed program is tried three times, not more, and then the job can be gone on with", skip, async () => {
  const s = setUp();
  s.mode = "lost";
  const id = s.runner.think("try", { what: "Try" });
  await s.is(id, "done", "failed", "stopped", "paused");
  const j = s.memory.job(id)!;
  assert.deepEqual([j.state, j.settled, j.result], ["failed", false, { title: "Tides" }]);
  assert.match(j.why!, /was lost\. Jauntcut tried 3 times\. Finished parts are saved/);
  s.reached();
  s.mode = "ok";
  s.runner.goOn(id);
  await s.is(id, "done", "failed");
  assert.equal(s.memory.job(id)!.state, "done", String(s.memory.job(id)!.why));
});

// ---- one session for several steps ----
test("what an answer took is taken from that answer alone, and not from the sum at the end", async () => {
  const usage = (u: object) => ({ type: "assistant", message: { model: "m-1", content: [{ type: "text", text: "x" }], usage: u } }), got: unknown[] = [];
  await give(prints([INIT, usage({ input_tokens: 2, cache_creation_input_tokens: 779, cache_read_input_tokens: 36548, output_tokens: 572, cache_creation: { ephemeral_1h_input_tokens: 779, ephemeral_5m_input_tokens: 0 } }),
    usage({ input_tokens: 1, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 9 } }), usage({ input_tokens: 3, cache_read_input_tokens: 4 }), usage({ input_tokens: 0, output_tokens: 0 }), says("no figures"), { ...DONE, usage: { input_tokens: 999999 } }]), { used: (u) => void got.push(u) });
  assert.deepEqual(got, [{ size: 37901, model: "m-1", hour: true }, { size: 1, model: "m-1", hour: false }, { size: 7, model: "m-1", hour: undefined }]);
});
test("a summary the program makes of a conversation is heard", async () => {
  let n = 0;
  await give(prints([INIT, { type: "system", subtype: "compact_boundary" }, says("x"), DONE]), { summed: () => void n++ });
  assert.equal(n, 1);
});
test("two steps of a post go on in one conversation of the installed program: the same rules and tools, and all that was said before", skip, async () => {
  const s = setUp({ shared: "text", turns: 3 }); // two answers for each step: were they counted together, the second would be stopped
  s.mode = "save";
  const ids: number[] = [];
  for (const what of ["One", "Two"]) {
    ids.push(s.runner.think("try", { what, slug: "tide" }));
    await s.is(ids.at(-1)!, "done", "failed");
    assert.equal(s.memory.job(ids.at(-1)!)!.state, "done", String(s.memory.job(ids.at(-1)!)!.why));
  }
  s.reached();
  assert.equal(s.memory.job(ids[0])!.session, s.memory.job(ids[1])!.session);
  const texts = (a: Asked) => JSON.stringify(a.body.messages), mine = asked.filter((a) => a.body.tools?.some((t) => t.name === "mcp__jauntcut__save")), [first, last] = [mine[0], mine.at(-1)!];
  assert.deepEqual([last.body.tools, last.body.system], [first.body.tools, first.body.system]);
  // Letter for letter what the first step ended with, so that the service knows it again. Only its marks of what to keep move on.
  const bare = (a: Asked) => (a.body.messages ?? []).map((m) => JSON.stringify(m, (k, v: unknown) => (k === "cache_control" ? undefined : v))), before = bare(mine[1]);
  assert.ok(mine.length === 4 && before.length === 3, `${mine.length} requests, ${before.length} messages`);
  assert.deepEqual(bare(last).slice(0, before.length), before);
  assert.match(texts(last), /OUR-REQUEST[^]*kept it[^]*Done\.[^]*OUR-REQUEST/);
  assert.equal(texts(first).match(/OUR-REQUEST/g)!.length, 1);
  // Both are in the folder of the first. Deleting takes that one, and no other.
  const other = s.runner.think("try", { what: "Three", slug: "coast" });
  await s.is(other, "done", "failed");
  const folders = () => readdirSync(join(config, "projects")).filter((n) => n.includes("jauntcut-jobs") && ids.concat(other).some((id) => n.endsWith(`-${id}-work`)) && readdirSync(join(config, "projects", n)).some((f) => [ids[0], other].some((id) => f.startsWith(s.memory.job(id)!.session!))));
  assert.equal(folders().length, 2);
  assert.deepEqual(forgetConversations(dir(), ids, config), [], "the same numbers in another folder of Jauntcut");
  assert.equal(folders().length, 2);
  assert.deepEqual(forgetConversations(s.root, ids, config), []);
  assert.deepEqual(folders().map((n) => n.endsWith(`-${other}-work`)), [true]);
});
