// What is collected by itself for new ideas, when, and how a search that somebody presses for takes over. Nothing here reads the web.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { appServer } from "./app";
import { nowHtml } from "./app-pages";
import { Memory } from "./memory";
import { makeRunner } from "./runner";
import { GATHER, ideaStep } from "./wizard/idea";
import { COLLECT, collectAhead } from "./wizard/leads-ahead";
import { setUp } from "./wizard/testing";

const TODAY = "2026-12-30", USUAL = { for: ["IN"], about: [] };
type Up = ReturnType<typeof setUp>;
const found = (u: Up, day = TODAY, more: object = {}) => u.put({ [`ideas/${day}/found.json`]: JSON.stringify({ made: day, choice: USUAL, unread: [], ...more }) });
const asked = (u: Up) => u.asked.length;
const collect = (u: Up, now = u.ctx.now) => (collectAhead({ ...u.ctx, now }), asked(u));
const end = (u: Up, state: "done" | "failed" | "stopped", why?: string) => u.memory.changeJob(u.memory.jobs({ kind: "run" })[0].id, { state, why });
const hours = (u: Up, n: number) => new Date(u.ctx.now.getTime() + n * 3600_000);

test("what the day brings is collected once, without the assistant", () => {
  const u = setUp();
  assert.equal(collect(u), 1);
  assert.deepEqual(u.asked, [{ run: [["ideas"]], about: { what: COLLECT, heavy: false } }], "only our own command, and nothing after it");
  assert.equal(collect(u), 1, "not a second one beside it");
  found(u);
  end(u, "done");
  assert.equal(collect(u), 1, "all of it is there");
  assert.equal(collect(u, hours(u, 24)), 2, "a new day");
});

test("yesterday’s, one for another choice, or one with gaps is not enough", () => {
  for (const [day, more, n] of [["2026-12-29", {}, 1], [TODAY, { choice: { for: ["AU"], about: [] } }, 1], [TODAY, { choice: { ...USUAL, kinds: ["story"] } }, 1], [TODAY, { choice: { ...USUAL, languages: ["hi"] } }, 1], [TODAY, { unread: ["news"] }, 1], [TODAY, { choice: undefined }, 1], [TODAY, {}, 0]] as const) {
    const u = setUp();
    found(u, day, more);
    assert.equal(collect(u), n, JSON.stringify([day, more]));
  }
  const u = setUp();
  u.put({ [`ideas/${TODAY}/found.json`]: "{ half" });
  assert.equal(collect(u), 1, "one that can’t be opened");
});

test("gaps are filled three times a day at most, and after Stop it is left alone until the next day", () => {
  const u = setUp();
  for (const n of [1, 2, 3, 3]) {
    assert.equal(collect(u), n);
    if (u.memory.jobs({ kind: "run" })[0].state !== "failed") end(u, "failed", "ideas: 1 not read");
  }
  assert.equal(collect(u, hours(u, 24)), 4);
  const s = setUp();
  collect(s);
  end(s, "stopped");
  assert.equal(collect(s), 1, "somebody pressed Stop");
  assert.equal(collect(s, hours(s, 24)), 2);
  const c = setUp();
  for (const n of [1, 2, 3, 4, 5]) {
    assert.equal(collect(c), n, "closing the app is no Stop, however often");
    end(c, "stopped", "Jauntcut was closed before this was done");
  }
});

test("it keeps out of the way of a search, and a search takes over from it", async () => {
  for (const [kind, what] of [["run", GATHER], ["shortlist", "Writing the list of ideas"]]) {
    const u = setUp();
    u.memory.addJob({ kind, what }, u.ctx.now);
    assert.equal(collect(u), 0, what);
  }
  const u = setUp();
  collect(u);
  const [mine] = u.memory.jobs({ kind: "run" });
  assert.doesNotMatch((await ideaStep.page(u.ctx, { query: new URLSearchParams() })).body, new RegExp(COLLECT), "nobody pressed for it, so Ideas doesn’t show it");
  await ideaStep.actions.suggest(u.ctx, { topic: "" });
  assert.deepEqual([u.memory.job(mine.id)!.state, u.asked.at(-1)!.about.what, asked(u)], ["stopped", GATHER, 2]);
  await assert.rejects(ideaStep.actions.suggest(u.ctx, { topic: "" }), /already running/);
});

test("the list of what runs has it, and says nothing when it ends", () => {
  const u = setUp();
  collect(u);
  const html = nowHtml(u.memory.jobs({ kind: "run" }), (s) => s);
  assert.match(html, new RegExp(`<li data-quiet>[^]*${COLLECT}`));
});

const get = (port: number, path: string) => new Promise<number>((ok, no) => request({ port, host: "127.0.0.1", path, headers: { host: `localhost:${port}` } }, (r) => r.resume().on("end", () => ok(r.statusCode!))).on("error", no).end());
test("the app begins it as it opens, only where it is told to, and no page does", async () => {
  for (const collects of [true, undefined]) {
    const u = setUp(), server = appServer(u.root, () => u.ctx.now, { memory: u.memory, runner: { ...u.ctx.runner, close: async () => undefined }, connected: async () => "missing", collects });
    assert.equal(asked(u), collects ? 1 : 0);
    if (collects) end(u, "failed", "x");
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    for (const path of ["/", "/ideas", "/create", "/settings?part=ideas"]) assert.equal(await get((server.address() as AddressInfo).port, path), 200);
    assert.equal(asked(u), collects ? 1 : 0);
    server.close();
    await server.finish();
  }
});

const until = async (what: () => boolean, ms = 20_000) => { for (const t = Date.now(); !what(); ) { assert.ok(Date.now() - t < ms, "it took too long"); await new Promise((ok) => setTimeout(ok, 50)); } };
test("closed half way it goes on at the next start, and Get ideas ends it and begins its own, with real programs", async () => {
  const root = mkdtempSync(join(tmpdir(), "collect-"));
  try {
    // Stands in for `npm run ideas`: it notes that it began, and then takes long.
    writeFileSync(join(root, "slow.cjs"), `require("fs").appendFileSync("began", process.pid + "\\n"); setTimeout(() => {}, 60000);`);
    writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { ideas: "node slow.cjs" } }));
    const began = () => (existsSync(join(root, "began")) ? readFileSync(join(root, "began"), "utf8").trim().split("\n").map(Number) : []);
    const on = (pid: number) => { try { return process.kill(pid, 0); } catch { return false; } };
    const memory = new Memory(root), states = () => memory.jobs({ kind: "run" }).map((j) => [j.what, j.state]);
    const first = makeRunner(memory, root);
    collectAhead({ root, memory, runner: first, now: new Date() });
    await until(() => began().length === 1);
    await first.close();
    assert.deepEqual([states(), on(began()[0])], [[[COLLECT, "stopped"]], false]);
    const second = makeRunner(memory, root), ctx = { root, memory, runner: second, now: new Date(), assistant: "ready" as const };
    collectAhead(ctx);
    await until(() => began().length === 2);
    await ideaStep.actions.suggest(ctx as never, { topic: "" });
    assert.equal(on(began()[1]), false, "never two that read the same sites");
    await until(() => began().length === 3);
    assert.deepEqual(states(), [[GATHER, "going"], [COLLECT, "stopped"], [COLLECT, "stopped"]]);
    collectAhead(ctx);
    assert.equal(memory.jobs({ kind: "run" }).length, 3);
    await second.close();
    memory.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a long round says how far it is", () => {
  const root = mkdtempSync(join(tmpdir(), "far-"));
  try {
    writeFileSync(join(root, "go.cts"), `const { get, tellHowFar } = require(${JSON.stringify(join(__dirname, "ask.ts"))});
globalThis.fetch = async (url: string) => new Response(url.includes("bad") ? "" : "a", { status: url.includes("bad") ? 404 : 200 });
tellHowFar();
Promise.all([...Array.from({ length: 52 }, (_, n) => "https://site" + n + ".example/"), "https://bad.example/"].map((u) => get("a page", u))).then(() => get("again", "https://site1.example/"));`);
    const ran = spawnSync(process.execPath, ["--import", join(__dirname, "../node_modules/tsx/dist/loader.mjs"), "go.cts"], { cwd: root, encoding: "utf8" });
    assert.deepEqual([ran.status, ran.stdout.trim().split("\n")], [0, ["25 pages read", "50 pages read"]], ran.stderr);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an answer is kept whole or not at all, and the answers of old days go", () => {
  const root = mkdtempSync(join(tmpdir(), "kept-"));
  try {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10), days = [0, 13, 15, 400].map(day);
    for (const d of [...days, "kept", "2026-notes"]) (mkdirSync(join(root, ".cache", "ideas", d), { recursive: true }), writeFileSync(join(root, ".cache", "ideas", d, "a"), "x"));
    const url = "https://one.example/page", hash = createHash("sha1").update(url).digest("hex");
    writeFileSync(join(root, "go.cts"), `const { get, forgetOld, today } = require(${JSON.stringify(join(__dirname, "ask.ts"))});
globalThis.fetch = async () => new Response("all of it");
forgetOld(); get("a page", ${JSON.stringify(url)}).then((said: string) => console.log(today, said));`);
    const ran = spawnSync(process.execPath, ["--import", join(__dirname, "../node_modules/tsx/dist/loader.mjs"), "go.cts"], { cwd: root, encoding: "utf8" });
    assert.equal(ran.status, 0, ran.stderr);
    const [today, ...said] = ran.stdout.trim().split(" "), at = join(root, ".cache", "ideas");
    assert.equal(said.join(" "), "all of it");
    assert.deepEqual(readdirSync(at).sort(), [...new Set([...days.slice(0, 2), today, "kept", "2026-notes"])].sort());
    assert.deepEqual(readdirSync(join(at, today)).filter((f) => f !== "a"), [hash], "no part of a file is left beside it");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
