// What a search brings goes straight into its topic, and is marked New until the next search brings something. What was passed over, as it was
// until January 2027, is forgotten after some weeks, so that its subject may come again. Nothing here asks the assistant.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ideasOrWhy } from "./app-data";
import { takeIn } from "./move-in";
import { KINDS } from "./kinds";
import { nearest } from "./similar";
import { ideaStep } from "./wizard/idea";
import { foundIn, type Given, type ReadAdvice } from "./wizard/idea-check";
import { ideaJobsWith } from "./wizard/idea-jobs";
import { forgetPassed, PASSED_DAYS } from "./wizard/idea-limits";
import { setUp } from "./wizard/testing";
import { Refused } from "./wizard/types";

const TODAY = "2026-12-30", calm: ReadAdvice = async () => ({ advice: {}, says: {} });
type Up = ReturnType<typeof setUp>;
const jobs = ideaJobsWith(calm), kind = (name: string) => jobs.find((j) => j.name === name)!;
const save = async (u: Up, job: number, ideas: Given[], more: object = {}, name = "shortlist") => { const t = kind(name).tools.find((x) => x.name === "save_ideas")!; return String(await t.run(u.toolCtx(job), t.input.parse({ ideas, ...more }) as never)); };
// Subjects that have nothing in common, so that none is taken for another.
const SUBJECTS = ["Zips hold by friction", "Honey outlives pharaohs", "Octopus hearts", "Glass flows nowhere", "Bamboo sprints upward", "Velcro copied burrs", "Lightning makes tubes", "Penguins propose pebbles", "Saffron needs fingers", "Concrete drinks carbon", "Magnets sleep hot", "Typewriters slowed nobody"];
const fact = (n: number, more: object = {}): Given => ({ kind: "fact", format: "reel", title: SUBJECTS[n], hook: `${SUBJECTS[n]}, and here is how.`, turn: "Only that holds it.", questions: ["Who found it?", "How long ago?", "Does it always work?", "Where can you see it?"], now: { why: "good at any time" }, sources: [{ claim: "How", url: `https://www.britannica.com/s${n}` }, { claim: "Why", url: `https://www.si.edu/s${n}` }], scores: { surprise: 2, show: 2, now: 1, fresh: 2 }, ...more });
const search = (u: Up, name = "shortlist", input: object = { kinds: [...KINDS], languages: ["en"] }) => {
  u.put({ [`ideas/${TODAY}/found.json`]: JSON.stringify({ made: TODAY, kinds: KINDS, choice: { for: ["IN"], about: [], kinds: KINDS, languages: ["en"] }, unread: [], events: [] }) });
  const id = u.memory.addJob({ kind: name, what: "x", input: { ...input } }, u.ctx.now);
  u.memory.changeJob(id, { state: "going" });
  return id;
};
const brings = async (u: Up, job: number, ns: number[], name = "shortlist") => {
  for (const g of ns.map((n) => fact(n))) { g.sources.forEach((s) => u.memory.addOpened(job, s.url, TODAY)); assert.match(await save(u, job, [g], {}, name), /^KEPT/); }
  u.memory.changeJob(job, { state: "done", ended: u.ctx.now.toISOString() });
};
const states = (u: Up) => Object.fromEntries(u.memory.ideas().map((k) => [SUBJECTS.indexOf(k.idea.title), k.state]));
const idOf = (u: Up, n: number) => u.memory.ideas().find((k) => k.idea.title === SUBJECTS[n])!.id;
const page = async (u: Up) => (await ideaStep.page(u.ctx, { query: new URLSearchParams() })).body;
const marked = (html: string) => [...html.matchAll(/id="idea-(\d+)"(?:(?!<\/button>).)*<em>New<\/em>/gs)].map((m) => Number(m[1]));

test("new ideas stand in the list at once, marked New", async () => {
  const u = setUp();
  u.memory.addIdeas([fact(5) as never], { list: TODAY, from: "list" });
  await brings(u, search(u), [0, 1, 2]);
  assert.deepEqual(states(u), { 0: "new", 1: "new", 2: "new", 5: "suggested" });
  const html = await page(u);
  assert.deepEqual([marked(html).sort(), html.match(/<li data-row="\d+" data-kind="fact"/g)?.length], [[0, 1, 2].map((n) => idOf(u, n)).sort(), 4]);
  assert.doesNotMatch(html, /idea\/(add|seen)|Add to|Add all/, "there is nothing to add");
  assert.equal(ideaStep.actions.add, undefined);
});

test("the mark goes from the ideas before once the next search brings some, and they stay", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2]);
  await ideaStep.actions.later(u.ctx, { idea: idOf(u, 0) });
  const second = search(u);
  await save(u, second, [], { fewer: "Nothing good today." });
  u.memory.changeJob(second, { state: "done", ended: u.ctx.now.toISOString() });
  assert.deepEqual(states(u), { 0: "later", 1: "new", 2: "new" }, "a search that finds nothing takes no mark away");
  await brings(u, search(u), [3, 4]);
  assert.deepEqual(states(u), { 0: "later", 1: "suggested", 2: "suggested", 3: "new", 4: "new" });
  const html = await page(u);
  assert.deepEqual(marked(html).sort(), [3, 4].map((n) => idOf(u, n)).sort());
  assert.doesNotMatch(html, /Archived ideas/, "nothing is put away");
});

test("several that search side by side leave what the others brought new", async () => {
  const u = setUp(), old = search(u);
  await brings(u, old, [0]);
  const a = search(u), b = search(u, "shortlist", { kinds: ["fact"], languages: ["en"], first: a });
  await brings(u, a, [1]); await brings(u, b, [2]);
  assert.deepEqual(states(u), { 0: "suggested", 1: "new", 2: "new" });
});

test("an older search that goes on again leaves what a newer one brought new", async () => {
  const u = setUp();
  await brings(u, search(u), [0]);
  const stopped = search(u);
  u.memory.changeJob(stopped, { state: "stopped" });
  await brings(u, search(u), [1]);
  assert.deepEqual(states(u), { 0: "suggested", 1: "new" });
  u.memory.changeJob(stopped, { state: "going" });
  await brings(u, stopped, [2]);
  assert.deepEqual(states(u), { 0: "suggested", 1: "new", 2: "new" });
});

test("using, saving, archiving or deleting one takes its mark away", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3]);
  await ideaStep.actions.pick(u.ctx, { idea: idOf(u, 0) });
  await ideaStep.actions.later(u.ctx, { idea: idOf(u, 1) });
  await ideaStep.actions.archive(u.ctx, { idea: idOf(u, 2) });
  await ideaStep.actions.no(u.ctx, { idea: idOf(u, 3) });
  assert.deepEqual(states(u), { 0: "suggested", 1: "later", 2: "archived", 3: "no" });
});

test("what was passed over is not brought again for 30 days, unless there is something new, and then it is free", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3]);
  u.memory.setIdea(idOf(u, 2), "archived"); u.memory.setIdea(idOf(u, 3), "no"); for (const n of [0, 1]) u.memory.setIdea(idOf(u, n), "passed");
  const next = search(u), given = [0, 2, 3].map((n) => fact(n, { title: `${SUBJECTS[n]} again` }));
  await brings(u, search(u), [4]);
  for (const g of given) g.sources.forEach((s) => u.memory.addOpened(next, s.url, TODAY));
  for (const g of given) assert.match(await save(u, next, [g]), /an idea like this was archived or deleted/, g.title);
  assert.match((await kind("shortlist").prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(next)! })).system, /WHAT THE PERSON PUT AWAY[^]*- Zips hold by friction/);
  // An update is always welcome.
  assert.match(await save(u, next, [{ ...given[0], like: [{ what: SUBJECTS[0], same: false, why: "A new kind of zip came out this week" }] }]), /^KEPT/);
  const later = (days: number) => new Date(u.ctx.now.getTime() + days * 86_400_000);
  forgetPassed({ memory: u.memory, now: later(PASSED_DAYS) });
  assert.deepEqual([states(u)[0], states(u)[1]], ["passed", "passed"], "on the last day it is still there");
  forgetPassed({ memory: u.memory, now: later(PASSED_DAYS + 1) });
  assert.deepEqual([states(u)[0], states(u)[1], states(u)[2], states(u)[3]], [undefined, undefined, "archived", "no"], "what a person put away stays");
  const near = (n: number) => nearest(u.memory, u.root, { title: SUBJECTS[n] }).map((x) => x.away);
  assert.deepEqual([near(1), near(2), near(3)], [[], ["archived"], ["no"]]);
});

test("the press that begins a search is what forgets the old ones, and looking at the page is not", async () => {
  const u = setUp();
  await brings(u, search(u), [0]);
  u.memory.setIdea(idOf(u, 0), "passed");
  const ctx = { ...u.ctx, now: new Date(u.ctx.now.getTime() + 40 * 86_400_000) };
  await ideaStep.page(ctx, { query: new URLSearchParams() });
  assert.equal(u.memory.ideas().length, 1);
  await ideaStep.actions.suggest(ctx, { topic: "" });
  assert.equal(u.memory.ideas().length, 0);
});

test("a topic has at most ten, and the new ones stay", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  await brings(u, search(u), [9, 10, 11]);
  const now = states(u), of = (state: string) => Object.values(now).filter((s) => s === state).length;
  assert.deepEqual([[9, 10, 11].map((n) => now[n]), of("suggested"), of("archived")], [["new", "new", "new"], 7, 2]);
});

test("ideas on a topic that was typed are new too, and take the mark from those before", async () => {
  const u = setUp();
  await brings(u, search(u), [0]);
  await brings(u, search(u, "explore", { topic: "honey" }), [1], "explore");
  assert.deepEqual(states(u), { 0: "suggested", 1: "new" });
  // While two searches go on, neither takes it from the other.
  const a = search(u, "explore", { topic: "zips" }), b = search(u, "explore", { topic: "glass" }), hand = async (job: number, n: number) => { const g = fact(n); g.sources.forEach((s) => u.memory.addOpened(job, s.url, TODAY)); assert.match(await save(u, job, [g], {}, "explore"), /^KEPT/); };
  await hand(a, 2); await hand(b, 3);
  assert.deepEqual(states(u), { 0: "suggested", 1: "suggested", 2: "new", 3: "new" });
});

test("the page with the posts proposes what is in the list, new or not, and nothing that was passed over", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1]);
  u.memory.setIdea(idOf(u, 0), "passed");
  const proposed = (now: Date) => { const list = ideasOrWhy(u.root, now, u.memory); assert.ok(list && "ideas" in list); return list.ideas.map((i) => i.idea.title); };
  assert.deepEqual(proposed(u.ctx.now), [SUBJECTS[1]]);
  const next = new Date(u.ctx.now.getTime() + 86_400_000), [late] = u.memory.addIdeas([fact(2) as never], { list: "2026-12-31", from: "list", state: "new" });
  assert.deepEqual(proposed(next), [SUBJECTS[2]], "the newest day counts");
  u.memory.setIdea(late, "passed");
  assert.deepEqual(proposed(next), [SUBJECTS[1]], "unless all of it was passed over");
});

test("what a person writes into a list as a file counts, also for one that is new or was passed over", async () => {
  for (const state of ["new", "passed"] as const) for (const [decision, comes] of [[undefined, "suggested"], ["later", "later"], ["no", "no"]] as const) {
    const u = setUp();
    await brings(u, search(u), [0]);
    u.memory.setIdea(idOf(u, 0), state);
    u.put({ [`ideas/${TODAY}/shortlist.json`]: JSON.stringify([fact(0, decision ? { decision } : {})]) });
    assert.deepEqual(takeIn(u.memory, u.root), []);
    assert.deepEqual(states(u), { 0: comes }, `${state}, ${decision}`);
  }
});

test("the next search is told what was too thin before, and not what was only a repeat", async () => {
  const u = setUp(), first = search(u), thin = fact(5), twin = fact(0, { title: "Zips hold by friction alone" });
  twin.sources.forEach((s) => u.memory.addOpened(first, s.url, TODAY));
  await brings(u, search(u), [0]);
  assert.match(await save(u, first, [thin]), /^NOT KEPT/); // its pages were never opened
  assert.match(await save(u, first, [twin]), /waits in the list already/);
  assert.equal(foundIn(u.memory.job(first))!.thin.length, 2);
  u.memory.changeJob(first, { state: "done", ended: u.ctx.now.toISOString() });
  const ask = async (now: Date) => (await kind("shortlist").prompt({ root: u.root, memory: u.memory, now, job: u.memory.job(search(u))! })).ask;
  assert.match(await ask(u.ctx.now), /WHAT WAS TOO THIN\n<material[^>]*>\n- Velcro copied burrs\n<\/material>/);
});
