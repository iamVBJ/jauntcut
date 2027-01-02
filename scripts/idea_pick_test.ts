// What Get ideas brings waits until somebody adds it to the list. What nobody added makes room for the next ideas, stays in the archive for
// some weeks, and is forgotten then, so that its subject may come again. Nothing here asks the assistant.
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
const box = (html: string) => /<li data-part="new">[^]*?<\/ol>/.exec(html)?.[0] ?? "";

test("new ideas wait in a part of their own, and come into the list one by one or all at once", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2]);
  assert.deepEqual(states(u), { 0: "new", 1: "new", 2: "new" });
  let html = await page(u);
  assert.match(box(html), />3 new ideas</);
  assert.equal(box(html).match(/data-do="idea\/add" data-with="{&quot;ideas&quot;:\[\d+\]}"/g)?.length, 3);
  assert.doesNotMatch(box(html), /idea\/seen/, "there is only Add all");
  assert.doesNotMatch(html, /data-home="fact"/, "not in the list yet");
  await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 1)] });
  html = await page(u);
  assert.match(box(html), />2 new ideas</);
  assert.equal(html.match(/data-home="fact"/g)?.length, 1);
  await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 0), idOf(u, 2)] });
  html = await page(u);
  assert.deepEqual([box(html), html.match(/data-home="fact"/g)?.length, html.includes("idea/add")], ["", 3, false]);
  await assert.rejects(ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 0)] }), Refused);
  for (const bad of [{}, { ideas: "1" }, { ideas: [999] }]) await assert.rejects(ideaStep.actions.add(u.ctx, bad), Refused);
});

test("the next ideas take the place of those that nobody added, and only once there are some", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2]);
  await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 0)] });
  const second = search(u);
  await save(u, second, [], { fewer: "Nothing good today." });
  u.memory.changeJob(second, { state: "done", ended: u.ctx.now.toISOString() });
  assert.deepEqual(states(u), { 0: "suggested", 1: "new", 2: "new" }, "a search that finds nothing takes nothing away");
  await brings(u, search(u), [3, 4]);
  assert.deepEqual(states(u), { 0: "suggested", 1: "passed", 2: "passed", 3: "new", 4: "new" });
  const html = await page(u);
  assert.match(box(html), />2 new ideas</);
  assert.match(html, /Archived ideas \(2\)/);
  // On a page from a moment ago the old ones are still there to press.
  await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 1)] });
  await ideaStep.actions.restore(u.ctx, { idea: idOf(u, 2) });
  assert.deepEqual(states(u), { 0: "suggested", 1: "suggested", 2: "later", 3: "new", 4: "new" });
});

test("several that search side by side don’t push out what the others brought", async () => {
  const u = setUp(), old = search(u);
  await brings(u, old, [0]);
  const a = search(u), b = search(u, "shortlist", { kinds: ["fact"], languages: ["en"], first: a });
  await brings(u, a, [1]); await brings(u, b, [2]);
  assert.deepEqual(states(u), { 0: "passed", 1: "new", 2: "new" });
});

test("an older search that goes on again doesn’t push out what a newer one brought", async () => {
  const u = setUp();
  await brings(u, search(u), [0]);
  const stopped = search(u);
  u.memory.changeJob(stopped, { state: "stopped" });
  await brings(u, search(u), [1]);
  assert.deepEqual(states(u), { 0: "passed", 1: "new" });
  u.memory.changeJob(stopped, { state: "going" });
  await brings(u, stopped, [2]);
  assert.deepEqual(states(u), { 0: "passed", 1: "new", 2: "new" });
});

test("using, saving, archiving or deleting a new one needs no adding first", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3]);
  await ideaStep.actions.pick(u.ctx, { idea: idOf(u, 0) });
  await ideaStep.actions.later(u.ctx, { idea: idOf(u, 1) });
  await ideaStep.actions.archive(u.ctx, { idea: idOf(u, 2) });
  await ideaStep.actions.no(u.ctx, { idea: idOf(u, 3) });
  assert.deepEqual(states(u), { 0: "suggested", 1: "later", 2: "archived", 3: "no" });
});

test("what nobody added is not brought again for 30 days, unless there is something new, and then it is free", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3]);
  u.memory.setIdea(idOf(u, 2), "archived"); u.memory.setIdea(idOf(u, 3), "no");
  const next = search(u), given = [0, 2, 3].map((n) => fact(n, { title: `${SUBJECTS[n]} again` }));
  await brings(u, search(u), [4]); // 0 and 1 are passed over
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

test("a topic has at most ten, also when all are added at once: the new ones stay", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  await ideaStep.actions.add(u.ctx, { ideas: u.memory.ideas().map((k) => k.id) });
  await brings(u, search(u), [9, 10, 11]);
  assert.equal(Object.values(states(u)).filter((s) => s === "suggested").length, 9, "nothing leaves the list before they are added");
  await ideaStep.actions.add(u.ctx, { ideas: [9, 10, 11].map((n) => idOf(u, n)) });
  const now = states(u);
  assert.deepEqual([[9, 10, 11].map((n) => now[n]), Object.values(now).filter((s) => s === "suggested").length, Object.values(now).filter((s) => s === "archived").length], [["suggested", "suggested", "suggested"], 10, 2]);
});

test("ideas on a topic that was typed go straight into the list, and push nothing out", async () => {
  const u = setUp();
  await brings(u, search(u), [0]);
  await brings(u, search(u, "explore", { topic: "honey" }), [1], "explore");
  assert.deepEqual(states(u), { 0: "new", 1: "suggested" });
});

test("the page with the posts proposes only what is in the list", async () => {
  const u = setUp();
  await brings(u, search(u), [0, 1]);
  await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, 1)] });
  const list = ideasOrWhy(u.root, u.ctx.now, u.memory);
  assert.ok(list && "ideas" in list);
  assert.deepEqual(list.ideas.map((i) => i.idea.title), [SUBJECTS[1]]);
  // The next day brings some, and nobody has added one yet: those of the day before are still proposed.
  const ctx = { ...u.ctx, now: new Date(u.ctx.now.getTime() + 86_400_000) };
  u.memory.addIdeas([fact(2) as never], { list: "2026-12-31", from: "list", state: "new" });
  const next = ideasOrWhy(u.root, ctx.now, u.memory);
  assert.ok(next && "ideas" in next);
  assert.deepEqual(next.ideas.map((i) => i.idea.title), [SUBJECTS[1]]);
});

test("one that got too late while it waited is saved when it is added, and not archived", async () => {
  const u = setUp(), [id] = u.memory.addIdeas([fact(0, { kind: "news", now: { why: "it was decided", date: "2026-12-29" } }) as never], { list: "2026-12-20", from: "list", state: "new" });
  await ideaStep.actions.add(u.ctx, { ideas: [id] });
  assert.equal(u.memory.idea(id)!.state, "later");
});

test("added one after the other, the new ones don’t push each other out", async () => {
  const u = setUp();
  await brings(u, search(u), [9, 10, 11]);
  u.memory.addIdeas([0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => fact(n) as never).concat(fact(0, { title: "Rust eats bridges" }) as never), { list: "2026-12-31", from: "list" });
  for (const n of [9, 10, 11]) await ideaStep.actions.add(u.ctx, { ideas: [idOf(u, n)] });
  const now = u.memory.ideas();
  assert.deepEqual([[9, 10, 11].map((n) => states(u)[n]), now.filter((k) => k.state === "suggested").length], [["suggested", "suggested", "suggested"], 10]);
});

test("what a person writes into a list as a file counts, also for one that waits or was passed over", async () => {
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
