// Which session a step goes on with. Nothing real runs here: the assistant's program is played, and each test says what it does and when.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { z } from "zod";
import type { Ended, Given } from "./assistant";
import { Memory } from "./memory";
import { makeRunner } from "./runner";
import { ENDS, HOUR, LARGE, SHORT, toolsText } from "./sessions";
import { JOBS } from "./wizard/jobs";
import type { JobKind, JobState, Seen } from "./wizard/types";

type Started = { g: Given; end(e?: Partial<Ended>): void };
const START = Date.parse("2027-01-01T10:00:00.000Z");
const setUp = (o: { root?: string } = {}) => {
  const root = o.root ?? mkdtempSync(join(tmpdir(), "sessions-")), memory = new Memory(root), at = { now: START }, started: Started[] = [], rules = { text: "RULES", lines: { a: "one", b: "two" } as Record<string, string> };
  // Two kinds that share a session, as the text of a post has them, and one with its own. Each tells what is new to its session.
  const tools = [{ name: "save", description: "Saves", input: z.object({ it: z.string() }), run: async () => "ok" }] as unknown as JobKind["tools"];
  const kind = (name: string, more: Partial<JobKind> = {}): JobKind => ({
    name, web: true, code: false, draws: false, turns: 5, tools, beside: (_, other) => other.kind === "change",
    prompt: async ({ job }, seen?: Seen) => ({ system: rules.text, ask: `${seen ? "NEXT" : "FIRST"} ${Object.entries(rules.lines).filter(([k, v]) => seen?.[k] !== v).map(([k, v]) => `${k}=${v}`).join(" ")} do ${job.what}`, seen: { ...rules.lines }, shown: "v1" }), ...more,
  });
  const kinds = [kind("write", { shared: "text" }), kind("change", { shared: "text" }), kind("check")];
  const runner = makeRunner(memory, root, () => new Date(at.now), {
    waits: [1, 1], every: 20, kindOf: (n) => kinds.find((k) => k.name === n) ?? assert.fail(n), server: () => ({ command: "true", args: [] }),
    start: (g) => {
      let end!: (e: Ended) => void;
      const ended = new Promise<Ended>((ok) => (end = ok));
      started.push({ g, end: (e) => end({ how: "done", ...e }) });
      return { ended, stop: async () => end({ how: "stopped" }) };
    },
  });
  after(async () => { await runner.close(); memory.close(); if (!o.root) rmSync(root, { recursive: true, force: true }); });
  const until = async (what: () => boolean, said: string) => { for (const t = Date.now(); Date.now() - t < 5000; await new Promise((ok) => setTimeout(ok, 5))) if (what()) return; assert.fail(said); };
  const is = (id: number, state: JobState) => until(() => memory.job(id)?.state === state, `${id} never was ${state}: ${JSON.stringify(memory.job(id))}`);
  // Begins a step and waits for the program to be started for it.
  const begin = async (name: string, what: string, slug = "tide") => { const n = started.length, id = runner.think(name, { what, slug }); await until(() => started.length > n, `${what} never started`); return { id, ...started.at(-1)! }; };
  // The program says its session, answers once, and ends.
  const answer = (s: Started, session: string, { size = 1000, hour = true as boolean | undefined, model = "m-1" } = {}) => { s.g.began(session); s.g.used?.({ size, model, hour }); };
  const step = async (name: string, what: string, session: string, how: Partial<Ended> = {}, o: Parameters<typeof answer>[2] = {}) => { const s = await begin(name, what); answer(s, session, o); s.end(how); await until(() => !["going", "waiting"].includes(memory.job(s.id)!.state), `${what} never ended`); return s; };
  return { root, memory, runner, started, at, rules, kinds, begin, answer, step, is, until, why: () => memory.sessions("tide", "text").map((s) => [s.id, s.why]) };
};

test("the next step of a text goes on in its session, and is told only what is new", async () => {
  const k = setUp(), one = await k.step("write", "W", "s-1");
  assert.deepEqual([one.g.session, one.g.ask], [undefined, "FIRST a=one b=two do W"]);
  const s = k.memory.session("s-1")!;
  assert.deepEqual({ ...s, rules: s.rules.slice(0, 5), tools: s.tools === toolsText(k.kinds[0]) }, { id: "s-1", slug: "tide", sort: "text", rules: "RULES", tools: true, home: one.id, model: "m-1", size: 1000, warm: new Date(START + HOUR).toISOString(), job: one.id, seen: { a: "one", b: "two" }, shown: "v1", failed: 0, began: new Date(START).toISOString(), effort: undefined, ended: undefined, why: undefined });
  k.rules.lines.b = "three";
  const two = await k.step("change", "C", "s-1");
  assert.deepEqual([two.g.session, two.g.home, two.g.ask, two.g.system], ["s-1", one.id, "NEXT b=three do C", one.g.system]);
  assert.deepEqual([k.memory.session("s-1")!.job, k.memory.session("s-1")!.seen], [two.id, { a: "one", b: "three" }]);
  assert.equal((await k.step("change", "D", "s-1")).g.ask, "NEXT  do D", "nothing is told twice");
});
test("a kind of its own never goes on in the session of another step, nor in its own last one", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  assert.equal((await k.step("check", "K", "s-2")).g.session, undefined);
  assert.equal((await k.step("check", "K2", "s-3")).g.session, undefined);
  assert.deepEqual(k.memory.sessions("tide").map((s) => [s.id, s.sort]), [["s-3", "check"], ["s-2", "check"], ["s-1", "text"]]);
  assert.equal((await k.step("change", "C", "s-1")).g.session, "s-1");
});
test("another post has its own", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  assert.equal((await k.begin("write", "W", "coast")).g.session, undefined);
});
test("while a step works in it the next one waits in line, and then goes on in it", async () => {
  const k = setUp(), one = await k.begin("change", "1");
  k.answer(one, "s-1");
  const two = k.runner.think("change", { what: "2", slug: "tide" });
  await new Promise((ok) => setTimeout(ok, 60));
  assert.deepEqual([k.started.length, k.memory.job(two)!.state], [1, "waiting"]);
  one.end();
  await k.until(() => k.started.length === 2, "the second never started");
  assert.equal(k.started[1].g.session, "s-1");
});
test("a step in another window holds it too: nothing starts in it, and it is not taken for ended", async () => {
  const k = setUp(), other = spawn("sleep", ["30"]);
  after(() => other.kill());
  await k.step("write", "W", "s-1");
  const theirs = k.memory.addJob({ kind: "change", what: "Theirs", slug: "tide", pid: other.pid }, new Date(Date.now() + 2000));
  k.memory.db.prepare("update jobs set state = 'going', session = 's-1', held = ? where id = ?").run(new Date(Date.now() + 2000).toISOString(), theirs);
  const mine = k.runner.think("change", { what: "Mine", slug: "tide" });
  await new Promise((ok) => setTimeout(ok, 80));
  assert.deepEqual([k.started.length, k.memory.job(mine)!.why], [1, "It starts after “Theirs” in another window."]);
  k.memory.changeJob(theirs, { state: "done" });
  await k.until(() => k.started.length === 2, "it never started");
  assert.equal(k.started[1].g.session, "s-1");
});

// Each reason for a new one, with the session it ends.
const ENDINGS: [keyof typeof ENDS, string, (k: ReturnType<typeof setUp>) => unknown][] = [
  ["cold", "after the hour", (k) => (k.at.now = START + HOUR)],
  ["cold", "after 4 minutes, where the service kept it for 5", async (k) => { await k.step("change", "x", "s-1", {}, { hour: false }); k.at.now = START + SHORT; }],
  ["large", "once it is large", (k) => k.step("change", "x", "s-1", {}, { size: LARGE + 1 })],
  ["rules", "with other rules", (k) => (k.rules.text = "OTHER")],
  ["rules", "with other tools", (k) => (k.kinds[1] = { ...k.kinds[1], tools: [{ ...k.kinds[1].tools[0], description: "Another" }] })],
  ["rules", "with another effort", (k) => (k.kinds[1] = { ...k.kinds[1], effort: "low" })],
  ["model", "with another model", async (k) => { k.at.now += 1000; await k.step("check", "x", "s-c", {}, { model: "m-2" }); }],
  ["failed", "after two that failed", async (k) => { await k.step("change", "x", "s-1", { how: "crashed" }); await k.step("change", "y", "s-1", { how: "turns" }); }],
  ["over", "after the post was started over", (k) => k.memory.endSessions("tide", ENDS.over, new Date(START))],
];
for (const [why, when, does] of ENDINGS) test(`a new session: ${when}`, async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  await does(k);
  const next = await k.step("change", "C", "s-9");
  assert.deepEqual([next.g.session, next.g.ask, k.memory.session("s-9")!.home], [undefined, "FIRST a=one b=two do C", next.id]);
  assert.deepEqual(k.why(), [["s-9", undefined], ["s-1", ENDS[why]]]);
});
test("just before any of that it still goes on", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1", {}, { size: LARGE });
  k.at.now = START + HOUR - 1;
  assert.equal((await k.step("change", "C", "s-1", { how: "crashed" }, { hour: false })).g.session, "s-1");
  k.at.now += SHORT - 1;
  assert.equal((await k.step("change", "D", "s-1", {}, { hour: undefined })).g.session, "s-1", "one that failed is not two");
  k.at.now += SHORT + 1;
  assert.equal((await k.step("change", "E", "s-1")).g.session, "s-1", "where nothing new was kept, an hour is taken");
});
test("a Stop, a limit and a lost connection are no failures, and one that goes well wipes those before it", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  for (const how of ["limit", "stopped", "signedout"] as const) {
    await k.step("change", how, "s-1", { how });
    if (how === "limit") k.at.now += 30 * 60_000; // it came without a time, so nothing starts before
  }
  const lost = await k.begin("change", "lost");
  for (let i = 0; i < 3; i++) { k.answer(k.started.at(-1)!, "s-1"); const n = k.started.length; k.started.at(-1)!.end({ how: "lost", why: "x" }); if (i < 2) await k.until(() => k.started.length > n, "not tried again"); }
  await k.is(lost.id, "failed");
  assert.equal(k.memory.session("s-1")!.failed, 0);
  await k.step("change", "a", "s-1", { how: "malformed" });
  await k.step("change", "b", "s-1");
  await k.step("change", "c", "s-1", { how: "failed" });
  assert.equal((await k.step("change", "d", "s-1")).g.session, "s-1");
});

test("a step that was stopped goes on in its own session whatever its age and size, with the whole request again", async () => {
  const k = setUp(), one = await k.begin("write", "W");
  k.answer(one, "s-1", { size: LARGE * 2 });
  await k.runner.stop(one.id);
  k.at.now += HOUR * 30;
  k.runner.goOn(one.id);
  await k.until(() => k.started.length === 2, "never went on");
  assert.equal(k.started[1].g.session, "s-1");
  assert.equal(k.started[1].g.ask, "You had begun with this and were interrupted. This is the request again, as things stand now.\n\nNEXT a=one b=two do W", "nothing counts as read that it may not have read");
});
test("stopped before the program had said anything: the next step takes nothing for granted", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  k.rules.lines.a = "new";
  const two = await k.begin("change", "C");
  await k.runner.stop(two.id);
  assert.equal((await k.step("change", "D", "s-1")).g.ask, "NEXT a=new do D");
});
test("stopped while it answered: what it was shown is told again, also if it is as it was at first", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  k.rules.lines.a = "new";
  const two = await k.begin("change", "C");
  k.answer(two, "s-1");
  await k.runner.stop(two.id);
  k.rules.lines.a = "one"; // back again. The session has read "new" last
  assert.equal((await k.step("change", "D", "s-1")).g.ask, "NEXT a=one do D");
});
test("an older step that goes on after another one did is asked in full, in the same session", async () => {
  const k = setUp(), one = await k.begin("change", "1");
  k.answer(one, "s-1");
  await k.runner.stop(one.id);
  await k.step("change", "2", "s-1");
  k.runner.goOn(one.id);
  await k.until(() => k.started.length === 3, "never went on");
  assert.deepEqual([k.started[2].g.session, /interrupted[^]*do 1$/.test(k.started[2].g.ask)], ["s-1", true]);
});
test("a window that was killed: its step is stopped, and the session goes on", async () => {
  const k = setUp(), gone = spawn("true");
  await new Promise((ok) => gone.on("close", ok));
  await k.step("write", "W", "s-1");
  const theirs = k.memory.addJob({ kind: "change", what: "Theirs", slug: "tide", pid: gone.pid }, new Date(START));
  k.memory.changeJob(theirs, { state: "going", session: "s-1" });
  const next = await k.step("change", "C", "s-1");
  assert.deepEqual([k.memory.job(theirs)!.state, next.g.session], ["stopped", "s-1"]);
});
test("after a lost connection the request is given again with what was kept, never only to go on", async () => {
  const k = setUp(), one = await k.begin("write", "W");
  k.answer(one, "s-1");
  k.memory.changeJob(one.id, { result: { it: "x" } });
  one.end({ how: "lost", why: "x" });
  await k.until(() => k.started.length === 2, "not tried again");
  assert.match(k.started[1].g.ask, /^The connection was lost while you were answering\. What you handed in is kept\. What you handed in for it has passed and is kept\. If that is all, end here\. This is the request again[^]*NEXT a=one b=two do W$/);
});
test("a conversation that is gone: the step begins in a new one at once, and only one that had begun itself says so", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  const two = await k.begin("change", "C");
  two.end({ how: "gone", why: "x" });
  await k.until(() => k.started.length === 3, "no new one");
  assert.deepEqual([k.started[2].g.session, k.started[2].g.ask], [undefined, "FIRST a=one b=two do C"]);
  k.answer(k.started[2], "s-2");
  k.started[2].end();
  await k.is(two.id, "done");
  assert.deepEqual([k.memory.job(two.id)!.said, k.why()], [[], [["s-2", undefined], ["s-1", ENDS.gone]]]);
});
test("what was handed in and is lost with its conversation is said, also where the step began only now", async () => {
  for (const name of ["check", "write"]) {
    const k = setUp(), one = await k.begin(name, "K");
    k.answer(one, "s-1");
    k.memory.changeJob(one.id, { result: { it: "x" } });
    one.end({ how: "lost", why: "x" });
    await k.until(() => k.started.length === 2, "not tried again");
    k.started[1].end({ how: "gone", why: "x" });
    await k.until(() => k.started.length === 3, "no new one");
    assert.match(k.memory.job(one.id)!.said.join("\n"), /The conversation isn’t there any more, so it starts again from the beginning/, name);
    assert.deepEqual([k.memory.job(one.id)!.result, k.started[2].g.session, k.started[2].g.ask], [undefined, undefined, "FIRST a=one b=two do K"]);
  }
});
test("what was handed in for a post that was started over is no answer for the new one", async () => {
  const k = setUp(), one = await k.begin("write", "W");
  k.answer(one, "s-1");
  k.memory.changeJob(one.id, { result: { it: "old" } });
  await k.runner.stop(one.id);
  k.memory.endSessions("tide", ENDS.over, new Date(START));
  k.runner.goOn(one.id);
  await k.until(() => k.started.length === 2, "never went on");
  assert.deepEqual([k.started[1].g.session, k.started[1].g.ask, k.memory.job(one.id)!.result], [undefined, "FIRST a=one b=two do W", undefined]);
});
test("once the program has summed a conversation up, the next step is told everything again", async () => {
  const k = setUp(), one = await k.begin("write", "W");
  k.answer(one, "s-1");
  one.g.summed!();
  one.end();
  await k.is(one.id, "done");
  assert.equal((await k.step("change", "C", "s-1")).g.ask, "NEXT a=one b=two do C");
});
test("nor does it count as known what a step made itself, where its conversation was summed up on the way", async () => {
  const k = designs(), one = await k.begin("design", "D1");
  k.answer(one, "d-1");
  one.g.summed!();
  one.end();
  await k.is(one.id, "done");
  assert.equal(k.memory.session("d-1")!.seen.b, undefined);
});
test("the model is the one that answered last, however long the service keeps what it read", async () => {
  const k = setUp();
  await k.step("check", "K", "s-k", {}, { model: "old" });
  await k.step("change", "1", "s-1", {}, { model: "new", hour: false });
  assert.equal((await k.step("change", "2", "s-1", {}, { model: "new", hour: false })).g.session, "s-1");
});
test("where the program gives a session another number, that one is gone on with", async () => {
  const k = setUp(), one = await k.step("write", "W", "s-1");
  await k.step("change", "C", "s-1b");
  assert.deepEqual(k.why(), [["s-1b", undefined], ["s-1", ENDS.moved]]);
  const next = await k.step("change", "D", "s-1b");
  assert.deepEqual([next.g.session, next.g.home, next.g.ask], ["s-1b", one.id, "NEXT  do D"]);
});
test("a post that gets another name keeps its session, and one that is deleted leaves no block", async () => {
  const k = setUp();
  await k.step("write", "W", "s-1");
  k.memory.renamePost("tide", "sea");
  assert.equal((await k.begin("change", "C", "sea")).g.session, "s-1");
  await k.runner.stop(k.memory.jobs()[0].id);
  k.memory.forgetPost("sea");
  assert.equal(k.memory.db.prepare("select count(*) as n from sessions").get()!.n, 0);
});

// A design: made anew in a session of its own, changed in that one, and with a request that is too long to be sent twice.
const designs = () => {
  const k = setUp(), [write] = k.kinds, of = (name: string, more: Partial<JobKind> = {}): JobKind => ({ ...write, name, shared: "design", brief: true, large: LARGE * 2, left: ({ job }) => ({ b: `made in ${job.what}` }), beside: undefined, ...more });
  k.kinds.push(of("design", { anew: true }), of("redo"));
  return k;
};
test("a new design gets a new session, and its changes go on in that one, knowing what the session made itself", async () => {
  const k = designs();
  assert.equal((await k.step("design", "D1", "d-1")).g.session, undefined);
  assert.deepEqual(k.memory.session("d-1")!.seen, { a: "one", b: "made in D1", step: "1" });
  k.rules.lines.b = "made in D1"; // how it stands now: as it left it
  assert.deepEqual([(await k.step("redo", "R1", "d-1")).g].map((g) => [g.session, g.ask])[0], ["d-1", "NEXT  do R1"]);
  k.rules.lines.b = "typed by a person";
  assert.equal((await k.step("redo", "R2", "d-1")).g.ask, "NEXT b=typed by a person do R2");
  assert.equal((await k.step("design", "D2", "d-2")).g.session, undefined);
  assert.equal(k.memory.session("d-1")!.why, ENDS.anew);
  assert.equal((await k.step("redo", "R3", "d-2")).g.session, "d-2");
  // It is never the one of the text, and may grow larger.
  await k.step("write", "W", "s-1");
  k.memory.changeSession("d-2", { size: LARGE * 2 });
  k.memory.changeSession("s-1", { size: LARGE + 1 });
  assert.equal((await k.step("redo", "R4", "d-2")).g.session, "d-2");
  assert.equal((await k.step("change", "C", "s-2")).g.session, undefined);
});
test("after a break within a long step it is only told to go on, but only where that very step was answered in the session", async () => {
  const k = designs(), one = await k.begin("design", "D");
  k.answer(one, "d-1");
  await k.runner.stop(one.id);
  k.runner.goOn(one.id);
  await k.until(() => k.started.length === 2, "never went on");
  assert.deepEqual([k.started[1].g.session, k.started[1].g.ask], ["d-1", "Go on"]);
  k.answer(k.started[1] as never, "d-1");
  k.started[1].end();
  await k.is(one.id, "done");
  // What it was told before the break isn't known for certain, so the next one is told it again.
  const two = await k.begin("redo", "R1");
  assert.equal(two.g.ask, "NEXT a=one b=two do R1");
  // Stopped before any answer: "go on" would mean the design.
  two.g.began("d-1");
  await k.runner.stop(two.id);
  k.runner.goOn(two.id);
  await k.until(() => k.started.length === 4, "never went on");
  assert.deepEqual([k.started[3].g.session, k.started[3].g.ask], ["d-1", "You had begun with this and were interrupted. This is the request again, as things stand now.\n\nNEXT a=one b=two do R1"]);
  k.answer(k.started[3] as never, "d-1");
  await k.runner.stop(two.id);
  // Another step worked in it since, so "go on" would mean that one.
  await k.step("redo", "R2", "d-1");
  k.runner.goOn(two.id);
  await k.until(() => k.started.length === 6, "never went on");
  assert.match(k.started[5].g.ask, /^You had begun with this[^]*do R1$/);
});
test("once another step has asked in the session, a step before it is given its request again, answered or not", async () => {
  const k = designs(), one = await k.begin("redo", "R1");
  k.answer(one, "d-1");
  one.end({ how: "limit", why: "x" });
  await k.is(one.id, "paused");
  k.memory.setLimit();
  const two = await k.begin("redo", "R2");
  two.g.began("d-1");
  await k.runner.stop(two.id);
  k.runner.goOn(one.id);
  await k.until(() => k.started.length === 3, "never went on");
  assert.match(k.started[2].g.ask, /^You had begun with this[^]*do R1$/);
});
test("a lost connection within a long step: it goes on where it was, and is given the request again if nothing was answered yet", async () => {
  for (const answered of [true, false]) {
    const k = designs(), one = await k.begin("design", "D");
    if (answered) k.answer(one, "d-1"); else one.g.began("d-1");
    one.end({ how: "lost", why: "x" });
    await k.until(() => k.started.length === 2, "not tried again");
    assert.match(k.started[1].g.ask, answered ? /^The connection was lost while you were answering\. What you handed in is kept\. Go on$/ : /^The connection was lost[^]*NEXT a=one b=two do D$/);
  }
});

test("all jobs of the app: those that share a session are alike in all it is made of, and web and code are never together", () => {
  const by = new Map<string, JobKind[]>();
  for (const k of JOBS) {
    assert.ok(!(k.web && k.code), `${k.name} has both the web and code`);
    if (!k.shared) continue;
    assert.ok(k.kept !== false, k.name);
    by.set(k.shared, [...(by.get(k.shared) ?? []), k]);
  }
  assert.deepEqual([...by].map(([s, all]) => [s, all.map((k) => k.name).sort()]), [["text", ["change-line", "change-words", "write-words"]], ["photos", ["pick-photos"]], ["design", ["change-look", "design"]]]);
  for (const all of by.values()) for (const k of all) assert.deepEqual([k.web, k.code, k.draws, k.effort, k.large, toolsText(k)], [all[0].web, all[0].code, all[0].draws, all[0].effort, all[0].large, toolsText(all[0])], k.name);
});
