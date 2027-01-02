// How many ideas wait in a topic, what goes to the archive by itself, and what comes back from there. The assistant is stood in for.
import assert from "node:assert/strict";
import { test } from "node:test";
import { appServer } from "./app";
import type { Idea } from "./idea-rules";
import { nearest } from "./similar";
import { directionsStep } from "./wizard/directions";
import { ideaStep } from "./wizard/idea";
import { foundIn, type Given } from "./wizard/idea-check";
import { ideaJobs, ideaJobsWith } from "./wizard/idea-jobs";
import { OPEN, tidyIdeas } from "./wizard/idea-limits";
import { setUp } from "./wizard/testing";
import type { Ctx, IdeaState } from "./wizard/types";

const TODAY = "2026-12-30";
type Up = ReturnType<typeof setUp>;
const story = (title: string, more: Partial<Given> = {}): Given => ({
  kind: "story", title, place: `Town ${title}`, hook: `How ${title} began.`, turn: "Nobody saw it coming.", questions: ["Why there?", "Who knew?", "What was lost?", "Is it over?"], now: { why: "good at any time" },
  sources: [{ claim: "What happened", url: `https://one.example/${encodeURIComponent(title)}` }, { claim: "When it was", url: `https://two.example/${encodeURIComponent(title)}` }], scores: { surprise: 2, map: 1, now: 1, fresh: 1 }, ...more,
}) as Given;
const news = (title: string, by: string) => story(title, { kind: "news", happened: "2026-12-20", read: "2026-12-21", now: { why: "the vote", date: by }, scores: { surprise: 2, show: 2, now: 2, fresh: 2 } } as Partial<Given>);
const add = (u: Up, g: Given, list = TODAY, state: IdeaState = "suggested") => u.memory.addIdeas([g as unknown as Idea], { list, from: "list", state })[0];
const many = (u: Up, n: number, list = TODAY, state: IdeaState = "suggested", name = "Old") => Array.from({ length: n }, (_, i) => add(u, story(`${name} ${i}`), list, state));
const states = (u: Up, ids: number[]) => ids.map((id) => u.memory.idea(id)!.state);
const open = (u: Up) => u.memory.ideas().filter((k) => k.state === "suggested" || k.state === "later").length;
const page = async (ctx: Ctx, query = "") => (await ideaStep.page(ctx, { query: new URLSearchParams(query) })).body;
const rows = (html: string) => [...html.matchAll(/<li data-row="(\d+)"[^>]*><button type="button" id="idea-(\d+)"/g)].sort((a, b) => Number(a[1]) - Number(b[1])).map((m) => Number(m[2]));
const archive = (html: string) => { const x = html.split("<summary>Archived ideas (")[1]; return x ? { count: Number(x.split(")")[0]), ids: [...x.matchAll(/data-do="idea\/restore" data-with="\{&quot;idea&quot;:(\d+)\}"/g)].map((m) => Number(m[1])) } : undefined; };
const search = (u: Up, ...given: Given[]) => {
  const job = u.memory.addJob({ kind: "explore", what: "Explore", input: { topic: "towns" } }, u.ctx.now), t = ideaJobsWith(async () => ({ advice: {}, says: {} })).find((j) => j.name === "explore")!.tools.find((x) => x.name === "save_ideas")!;
  for (const g of given) for (const s of g.sources) u.memory.addOpened(job, s.url, TODAY);
  return { job, hand: async (...some: Given[]) => String(await t.run(u.toolCtx(job), t.input.parse({ ideas: some }) as never)) };
};

test("the newest ideas stand first, and of one day the best", async () => {
  const u = setUp(), old = add(u, story("Old and good", { scores: { surprise: 2, map: 2, now: 2, fresh: 2 } }), "2026-12-01"), weak = add(u, story("New and weak"), TODAY), good = add(u, story("New and good", { scores: { surprise: 2, map: 2, now: 1, fresh: 2 } }), TODAY);
  assert.deepEqual(rows(await page(u.ctx)), [good, weak, old]);
});

test("when a search brings more than ten into a topic, the last ones go to the archive and the new ones stay", async () => {
  const u = setUp(), older = many(u, 2, "2026-12-01", "suggested", "Older"), old = many(u, 8, "2026-12-20"), trip = add(u, { ...story("A trip"), kind: "fact" } as Given, "2026-11-01"), fresh = [story("New A", { scores: { surprise: 1, map: 1, now: 1, fresh: 1 } }), story("New B")];
  const { job, hand } = search(u, ...fresh);
  assert.match(await hand(fresh[0]), /^KEPT/);
  assert.deepEqual([states(u, older), open(u)], [["suggested", "archived"], OPEN + 1], "one came, so one goes: the last in the list");
  assert.match(await hand(fresh[1]), /^KEPT/);
  const found = foundIn(u.memory.job(job))!.saved.map((s) => s.id);
  assert.deepEqual([states(u, older), states(u, found), new Set(states(u, old)), states(u, [trip])], [["archived", "archived"], ["suggested", "suggested"], new Set(["suggested"]), ["suggested"]], "another topic is left alone");
  const html = await page(u.ctx);
  assert.deepEqual([archive(html), rows(html).length], [{ count: 2, ids: [older[1], older[0]] }, OPEN + 1]);
});

test("what was saved or has outlines never goes by itself, and a search always has room for what it found", async () => {
  const u = setUp(), saved = many(u, 9, "2026-01-01", "later", "Saved"), [lined, plain] = many(u, 2, "2026-02-01", "suggested", "Plain"), fresh = [story("New A"), story("New B"), story("New C")];
  u.memory.changeJob(u.memory.addJob({ kind: "directions", what: "Outlines", input: { idea: lined } }, u.ctx.now), { state: "done" });
  const { job, hand } = search(u, ...fresh);
  await hand(...fresh);
  const found = foundIn(u.memory.job(job))!.saved.map((s) => s.id);
  assert.deepEqual([new Set(states(u, saved)), states(u, [lined, plain]), states(u, found)], [new Set(["later"]), ["suggested", "archived"], ["suggested", "suggested", "suggested"]]);
  u.memory.changeJob(job, { state: "done" });
  tidyIdeas(u.ctx);
  assert.deepEqual([states(u, found), states(u, [lined])], [["suggested", "suggested", "suggested"], ["suggested"]], "nor do they go an hour later");
});

test("however many one search brings, ten of a topic are the most", () => {
  const u = setUp(), ids = many(u, 14);
  tidyIdeas(u.ctx, ids);
  assert.deepEqual([open(u), states(u, ids.slice(0, OPEN))], [OPEN, Array(OPEN).fill("suggested")]);
  assert.deepEqual(tidyIdeas(u.ctx), [], "a second time there is nothing to do");
});

test("an idea that is too late to post is archived by itself, unless it was saved", () => {
  const u = setUp(), late = add(u, news("Late", "2026-12-29")), today = add(u, news("Today", TODAY)), kept = add(u, news("Kept", "2026-12-29"), TODAY, "later");
  assert.deepEqual(tidyIdeas(u.ctx).map((k) => k.id), [late]);
  assert.deepEqual(states(u, [late, today, kept]), ["archived", "suggested", "later"]);
});

test("the app tidies when it opens, and opening a page changes nothing", async () => {
  const u = setUp(), ids = many(u, 13);
  await page(u.ctx);
  assert.equal(open(u), 13);
  const server = appServer(u.root, () => u.ctx.now, { memory: u.memory, runner: { ...u.ctx.runner, close: async () => undefined } as never, connected: async () => "missing" });
  assert.deepEqual([open(u), states(u, ids.slice(10))], [OPEN, ["archived", "archived", "archived"]]);
  server.emit("close");
});

test("Archive puts an idea away, Restore brings it back, and Delete is for good", async () => {
  const u = setUp(), a = add(u, story("A")), b = add(u, story("B"), TODAY, "later"), { archive: put, restore, no, later, back } = ideaStep.actions;
  assert.equal(archive(await page(u.ctx)), undefined, "nothing is said where nothing was archived");
  assert.deepEqual(await put(u.ctx, { idea: a }), { say: "Archived. You find it below all topics" });
  await put(u.ctx, { idea: b }); // also one that was saved
  const html = await page(u.ctx);
  assert.deepEqual([rows(html), archive(html)], [[], { count: 2, ids: [b, a] }]);
  for (const act of [put, later, back]) await assert.rejects(act(u.ctx, { idea: a }), /was archived\. Reload/, "pressed on a page from before");
  assert.deepEqual([await restore(u.ctx, { idea: a }), states(u, [a])], [{ say: "Restored. You find it under Saved" }, ["later"]]);
  await assert.rejects(restore(u.ctx, { idea: a }), /already restored/);
  await no(u.ctx, { idea: b });
  for (const act of [restore, put, later, back, no, ideaStep.actions.pick]) await assert.rejects(act(u.ctx, { idea: b }), /was deleted\. Reload/);
  assert.equal(archive(await page(u.ctx)), undefined);
  assert.deepEqual(rows(await page(u.ctx)), [a]);
});

test("what was restored is a saved one, so neither a full topic nor its last day puts it away again", async () => {
  const u = setUp(), ten = many(u, 10, "2026-12-20"), old = add(u, story("Long ago"), "2026-01-01", "archived"), late = add(u, news("Late", "2026-12-01"), TODAY, "archived"), fresh = story("New A");
  for (const id of [old, late]) await ideaStep.actions.restore(u.ctx, { idea: id });
  await search(u, fresh).hand(fresh);
  assert.deepEqual([states(u, [old, late]), states(u, ten).filter((s) => s === "archived").length], [["later", "later"], 2], "the last of the others make room");
});

test("a chosen idea stays, also where its outlines failed, and one that was put away meanwhile comes back with them", async () => {
  for (const state of ["failed", "stopped"] as const) {
    const u = setUp(), chosen = add(u, story("Chosen"), "2026-01-01"), fresh = story("New A");
    many(u, 10);
    u.memory.changeJob(u.memory.addJob({ kind: "directions", what: "Outlines", input: { idea: chosen } }, u.ctx.now), { state });
    await search(u, fresh).hand(fresh);
    assert.deepEqual(states(u, [chosen]), ["suggested"], state);
  }
  const u = setUp(), away = add(u, story("Away"), TODAY, "archived");
  await directionsStep.actions.make(u.ctx, { idea: away, tongue: "en" });
  assert.deepEqual(states(u, [away]), ["suggested"]);
});

test("two searches at once both keep what they find, also where many are saved", async () => {
  const u = setUp();
  many(u, 8, TODAY, "later", "Saved");
  const a = ["A1", "A2", "A3"].map((t) => story(t)), b = ["B1", "B2", "B3"].map((t) => story(t, { scores: { surprise: 1, map: 1, now: 1, fresh: 1 } })), one = search(u, ...a), two = search(u, ...b);
  await one.hand(...a); await two.hand(...b);
  for (const job of [one.job, two.job]) assert.deepEqual(states(u, foundIn(u.memory.job(job))!.saved.map((s) => s.id)), ["suggested", "suggested", "suggested"]);
});

test("a search whose ideas are all gone says so", async () => {
  const u = setUp(), fresh = [story("New A"), story("New B")], { job, hand } = search(u, ...fresh);
  await hand(...fresh);
  u.memory.changeJob(job, { state: "done" });
  assert.ok(!(await page(u.ctx)).includes("used, archived or deleted"));
  for (const s of foundIn(u.memory.job(job))!.saved) u.memory.setIdea(s.id, "archived");
  assert.ok((await page(u.ctx)).includes("They were used, archived or deleted."));
});

test("a different idea on a topic may be near the one it was asked for, also after that one was put away", async () => {
  const u = setUp(), id = add(u, story("The drowned market")), g = { ...story("A market under water"), place: story("The drowned market").place, hook: "How the drowned market began.", sources: story("The drowned market").sources };
  const job = u.memory.addJob({ kind: "angle", what: "Angle", input: { idea: id } }, u.ctx.now), t = ideaJobsWith(async () => ({ advice: {}, says: {} })).find((j) => j.name === "angle")!.tools.find((x) => x.name === "save_ideas")!;
  for (const s of g.sources) u.memory.addOpened(job, s.url, TODAY);
  u.memory.setIdea(id, "archived");
  assert.match(String(await t.run(u.toolCtx(job), t.input.parse({ ideas: [g] }) as never)), /^KEPT/);
});

test("something new about an archived idea is understood whatever the spaces in its title", async () => {
  const u = setUp(); add(u, story("The  drowned market"), TODAY, "archived");
  const g = { ...story("A market under water"), place: "Town The  drowned market", hook: "How the drowned market began.", sources: story("The  drowned market").sources }, { hand } = search(u, g);
  assert.match(await hand(g), /NOT KEPT/);
  assert.match(await hand({ ...g, like: [{ what: "The  drowned market", same: false, why: "Divers found its gate in 2026." }] }), /^KEPT/);
});

test("an idea that a post was made from can't be archived, restored or deleted", async () => {
  const u = setUp(), a = add(u, story("A"));
  u.memory.keepPost({ slug: "a-post", idea: a, started: "2026-12-30T10:00:00Z" });
  for (const does of ["archive", "restore", "no"]) await assert.rejects(ideaStep.actions[does](u.ctx, { idea: a }), /already made a post/, does);
  assert.deepEqual(states(u, [a]), ["made"]);
});

test("using an idea on a page from before it was archived opens it again", async () => {
  const u = setUp(), a = add(u, story("A"), TODAY, "archived");
  assert.equal((await ideaStep.actions.pick(u.ctx, { idea: a })).go, `/create/directions/${a}`);
  assert.deepEqual(states(u, [a]), ["suggested"]);
});

test("a search doesn’t bring back what was archived or deleted, under any title, unless there is something new to tell", async () => {
  for (const [state, own] of [["archived", "archived"], ["no", "no"]] as const) {
    const u = setUp(), id = add(u, story("The drowned market"), "2026-12-01", state), same = story("The drowned market"), again = { ...story("A market under water"), place: same.place, hook: "How the drowned market began.", sources: same.sources }, { job, hand } = search(u, same);
    const { system } = await ideaJobs[1].prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(job)! });
    assert.match(system, /WHAT THE PERSON PUT AWAY\n<material[^>]*>\n- The drowned market\n<\/material>/);
    assert.match(await hand(same), new RegExp(`already decided: ${own}`));
    assert.match(await hand(again), /NOT KEPT "A market under water":\n  - an idea like this was archived or deleted, as "The drowned market"/);
    assert.match(await hand({ ...again, like: [{ what: "The drowned market", same: true, why: "Both tell of the market." }] }), /NOT KEPT.*\n  - an idea like this was archived or deleted, as/);
    u.memory.changeJob(job, { state: "done" });
    const html = await page(u.ctx);
    assert.ok(html.includes("An idea like this is in the archive or was deleted: “The drowned market”") && html.includes("Some were left out, because they are in the archive or were deleted."));
    u.memory.changeJob(job, { state: "going" });
    assert.match(await hand({ ...again, like: [{ what: "The drowned market", same: false, why: "Divers found its gate in 2026." }] }), /^KEPT/);
    assert.equal(u.memory.idea(id)!.state, state);
    const [near] = nearest(u.memory, u.root, again as never);
    assert.deepEqual([near.same, near.away], [false, state], "near, but never called covered");
  }
});

test("a long archive shows the newest first and folds the rest, and keeps what is typed out of it", async () => {
  const u = setUp(), ids = many(u, 30, TODAY, "archived"), html = await page(u.ctx);
  assert.deepEqual(archive(html), { count: 30, ids: [...ids].reverse() });
  assert.ok(html.includes("<summary>Show all 30</summary>") && html.includes("No ideas yet"));
  assert.match(await page(u.ctx, "kind=later"), /<div data-parts hidden>.*Archived ideas \(30\)/s, "hidden while the saved ones are shown");
});
