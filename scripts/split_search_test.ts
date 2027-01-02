// One search for new ideas that several jobs do side by side: who looks for what, how it stands as one thing on the pages, and that two of
// them don't bring the same. Nothing here asks the assistant. That they really run at once, and make room, is in runner_test.ts.
import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { appServer } from "./app";
import { type IdeaKind, KINDS } from "./kinds";
import { ideaStep } from "./wizard/idea";
import { foundIn, type Given, type ReadAdvice } from "./wizard/idea-check";
import { ideaJobsWith, joinFound, sharedOut } from "./wizard/idea-jobs";
import { whyThin } from "./wizard/idea-view";
import { asOne, goOnAll, inOnes, stopAll } from "./wizard/parts";
import { setUp } from "./wizard/testing";
import { type JobRecord, type JobState, Refused } from "./wizard/types";

const TODAY = "2026-12-30", WHAT = "Writing the list of ideas";
type Up = ReturnType<typeof setUp>;
const calm: ReadAdvice = async (all) => ({ advice: Object.fromEntries(all.map((c) => [c, "none" as const])), says: {} });
const list = ideaJobsWith(calm).find((j) => j.name === "shortlist")!;
const tool = (name: string) => { const t = list.tools.find((x) => x.name === name)!; return async (u: Up, job: number, v: unknown) => String(await t.run(u.toolCtx(job), t.input.parse(v) as never)); };
const save = tool("save_ideas"), covered = tool("covered_before");
const q = ["Why did nobody feel it?", "How can a tree give a year?", "Who worked it out?", "Could it happen again?"];
const story: Given = {
  kind: "story", title: "The wave with no earthquake", place: "Japan", hook: "Japan solved an American earthquake three hundred years later.", turn: "Drowned forests gave the year.", questions: q, now: { why: "the earthquake was on 26 January 1700", date: "2027-01-26" },
  sources: [{ claim: "Waves in Japan without a felt quake", url: "https://pubs.usgs.gov/publication/pp1707" }, { claim: "Where the wave came from", url: "https://www.noaa.gov/jetstream/cascadia" }], scores: { surprise: 2, map: 2, now: 1, fresh: 2 },
};
const fact = (more: object = {}): Given => ({ kind: "fact", format: "reel", title: "Zips hold by friction", hook: "A zip has no lock at all.", turn: "Only its teeth hold it.", questions: q, now: { why: "good at any time" }, sources: [{ claim: "How a zip holds", url: "https://www.britannica.com/technology/zipper" }, { claim: "Its teeth", url: "https://www.si.edu/zipper" }], scores: { surprise: 2, show: 2, now: 1, fresh: 1 }, ...more }) as Given;
// A search as the runner begins it: each after the first names that one.
const begin = (u: Up, kinds: IdeaKind[] = ["story", "whatif", "fact", "news", "trip", "tip"], languages: ("en" | "hi" | "mr")[] = ["en"]) => {
  u.put({ [`ideas/${TODAY}/found.json`]: JSON.stringify({ made: TODAY, kinds, choice: { for: ["IN"], about: [], kinds, languages }, unread: [], events: [] }) });
  let first: number | undefined;
  return sharedOut(kinds, languages).map((input) => { const id = u.memory.addJob({ kind: "shortlist", what: WHAT, input: { ...input, ...(first === undefined ? {} : { first }) } }, u.ctx.now); first ??= id; u.memory.changeJob(id, { state: "going" }); return id; });
};
const read = (u: Up, job: number, ...ideas: Given[]) => ideas.forEach((g) => g.sources.forEach((s) => u.memory.addOpened(job, s.url, TODAY)));
const page = async (u: Up) => (await ideaStep.page(u.ctx, { query: new URLSearchParams() })).body;
const count = (s: string, what: string) => s.split(what).length - 1;

test("the kinds are shared out evenly, each once, and those that stand together stay together", () => {
  const shapes: Record<number, number[]> = { 1: [1], 2: [2], 3: [2, 1], 4: [2, 2], 5: [2, 1, 2], 6: [2, 2, 2], 12: [4, 4, 4] };
  for (let n = 1; n <= KINDS.length; n++) {
    const kinds = KINDS.slice(0, n), all = sharedOut(kinds, ["en"]), sizes = all.map((p) => p.kinds.length);
    assert.deepEqual(all.flatMap((p) => p.kinds).sort(), [...kinds].sort(), `${n}: each kind once`);
    assert.ok(all.length <= 3 && Math.max(...sizes) - Math.min(...sizes) <= 1, `${n}: ${sizes}`);
    for (const p of all) assert.deepEqual([...p.kinds, ...p.others].sort(), [...kinds].sort());
    if (shapes[n]) assert.deepEqual([...sizes].sort(), [...shapes[n]].sort(), String(n));
  }
  assert.deepEqual(sharedOut(KINDS, ["en"]).at(-1)!.kinds, ["seasonal", "offbeat", "trip", "tip"], "the travel kinds share their leads");
});

test("Hindi and Marathi are each asked of one of them, and without English all write in those", () => {
  const tongues = (kinds: readonly IdeaKind[], l: ("en" | "hi" | "mr")[]) => sharedOut(kinds, l).map((p) => p.languages);
  assert.deepEqual(tongues(KINDS, ["en", "hi", "mr"]), [["en", "hi"], ["en", "mr"], ["en"]]);
  assert.deepEqual(tongues(["story"], ["en", "hi", "mr"]), [["en", "hi", "mr"]]);
  assert.deepEqual(tongues(KINDS, ["hi", "mr"]), [["hi", "mr"], ["hi", "mr"], ["hi", "mr"]]);
  assert.deepEqual(tongues(["story", "whatif", "fact"], ["hi", "mr"]).map((l) => l.length).sort(), [1, 2], "one idea can’t be in two languages");
});

test("each is told its own kinds and the rules for those only, and to leave the others alone", async () => {
  const u = setUp(), [a, , c] = begin(u, [...KINDS]), say = (id: number) => list.prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(id)! });
  const one = await say(a), last = await say(c);
  assert.match(one.ask, /these kinds, 4 in all: story \(history and places\), whatif \(what if\), space .*, how /);
  assert.match(one.ask, /Others look for ideas at this same moment, each for kinds of their own: .*travel tips/);
  assert.match(one.system, /THE KINDS\n- story: [^\n]*\n- whatif: [^\n]*\n- space: [^\n]*\n- how: [^\n]*\n\n/);
  assert.match(last.system, /THE KINDS\n- seasonal: /);
  assert.ok(one.system.length < (await list.prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: { ...u.memory.job(a)!, input: {} } })).system.length, "shorter than for all of them");
});

test("a job from before, which names no kinds, still looks for all of them", async () => {
  const u = setUp();
  begin(u, [...KINDS]);
  const id = u.memory.addJob({ kind: "shortlist", what: WHAT }, u.ctx.now), { ask } = await list.prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(id)! });
  assert.match(ask, /12 in all/);
  assert.doesNotMatch(ask, /Others look/);
});

test("what another of them just found is not brought a second time, unless it tells something else", async () => {
  const u = setUp(), [a, b] = begin(u), twin = fact({ title: "An earthquake Japan solved", hook: "Japan solved an American earthquake by its wave.", sources: story.sources });
  read(u, a, story); read(u, b, twin);
  assert.match(await covered(u, b, { title: twin.title, sources: twin.sources.map((s) => s.url) }), /^Nothing near/);
  assert.match(await save(u, a, { ideas: [story] }), /^KEPT/);
  assert.match(await covered(u, b, { title: twin.title, hook: twin.hook, sources: twin.sources.map((s) => s.url) }), /Near .*\n- "The wave with no earthquake", an idea in the list, not made/);
  const said = await save(u, b, { ideas: [twin] });
  assert.match(said, /NOT KEPT "An earthquake Japan solved":\n {2}- another part of this search just found the same, as "The wave with no earthquake"/);
  assert.equal(whyThin(foundIn(u.memory.job(b))!.thin[0].problems[0]), "This search found the same idea already");
  assert.match(await save(u, b, { ideas: [{ ...twin, like: [{ what: story.title, same: false, why: "It is about the trees" }] }] }), /^KEPT/);
  assert.equal(u.memory.ideas().length, 2);
});

test("a subject that waits in the list from an earlier search is not brought again, unless it tells something new", async () => {
  const u = setUp(), old = begin(u)[0], again = { ...story, title: "How Japan dated a wave" }, like = (same: boolean, what = story.title) => ({ ...again, like: [{ what, same, why: "A new study came out" }] });
  read(u, old, story);
  await save(u, old, { ideas: [story] });
  const [id] = u.memory.ideas().map((k) => k.id), [a, b] = begin(u), say = async () => (await list.prompt({ root: u.root, memory: u.memory, now: u.ctx.now, job: u.memory.job(a)! })).ask;
  read(u, a, again); read(u, b, fact({ sources: story.sources }));
  assert.match(await say(), /WHAT WAITS IN THE LIST\n<material[^>]*>\n- The wave with no earthquake\n<\/material>/, "told before it looks for anything");
  for (const state of ["new", "suggested", "later"] as const) {
    u.memory.setIdea(id, state);
    assert.match(await covered(u, a, { title: again.title, hook: again.hook, sources: again.sources.map((s) => s.url) }), /\n- "The wave with no earthquake", an idea in the list, not made/);
    assert.match(await save(u, a, { ideas: [again] }), /^NOT KEPT "How Japan dated a wave":\n {2}- an idea like this waits in the list already, as "The wave with no earthquake"\. Take another subject/, state);
  }
  assert.equal(whyThin(foundIn(u.memory.job(a))!.thin[0].problems[0]), "An idea like this is in your list already");
  const own = await save(u, a, { ideas: [like(true)] });
  assert.match(own, /waits in the list already/);
  assert.doesNotMatch(own, /made before/, "it was never made");
  // The words of this one don't show it, and the assistant says itself that it is the same.
  assert.match(await save(u, b, { ideas: [fact({ sources: fact().sources, like: [{ what: story.title, same: true, why: "The same" }] })] }), /waits in the list already, as "The wave with no earthquake"/);
  assert.equal(u.memory.ideas().length, 1);
  assert.match(await save(u, a, { ideas: [like(false)] }), /^KEPT/);
  // What it brought itself is no repeat: it may hand in the same again to change its like.
  assert.match(await save(u, a, { ideas: [like(false)] }), /^KEPT BEFORE/);
  assert.doesNotMatch(await say(), /- How Japan dated a wave/);
});

test("one page that both rest on is enough to ask what is new, but not the travel advice for a country", async () => {
  const site = "https://en.wikipedia.org/wiki/Laos_railway", advice = "https://www.gov.uk/foreign-travel-advice/laos", u = setUp(), old = begin(u)[0];
  const trip = (title: string, hook: string, place: string, ...urls: string[]): Given => ({ kind: "trip", format: "reel", title, hook, place, countries: ["laos"], months: [1, 2], gives: "Four days, with trains and prices.", questions: q, now: { why: "good at any time" }, sources: urls.map((url) => ({ claim: "What it says", url })), scores: { surprise: 2, useful: 2, now: 1, fresh: 2 } });
  const first = trip("Laos by its new railway", "This mountain journey took seven hours.", "Vientiane to Luang Prabang, Laos", site, advice, "https://www.a.org/x");
  const again = trip("Four days on the line", "Crossed in three hours, through 75 tunnels.", "Boten, Laos", site, "https://www.b.org/x"), other = trip("Jars nobody can explain", "Giant stone jars lie on a plain.", "Phonsavan, Laos", advice, "https://www.c.org/x");
  read(u, old, first);
  assert.match(await save(u, old, { ideas: [first] }), /^KEPT/);
  const [a] = begin(u);
  read(u, a, again, other);
  assert.match(await save(u, a, { ideas: [again] }), /waits in the list already, as "Laos by its new railway"/);
  assert.match(await save(u, a, { ideas: [{ ...again, like: [{ what: first.title, same: false, why: "The line now crosses the border" }] }] }), /^KEPT/);
  assert.match(await save(u, a, { ideas: [other] }), /^KEPT/);
});

test("who types a topic may get what waits in the list, and nothing of it is hidden from the others", async () => {
  const u = setUp(), old = begin(u)[0], explore = ideaJobsWith(calm).find((j) => j.name === "explore")!, again = { ...story, title: "How Japan dated a wave" };
  read(u, old, story);
  await save(u, old, { ideas: [story] });
  const job = u.memory.addJob({ kind: "explore", what: "x", input: { topic: "the 1700 wave" } }, u.ctx.now), hand = explore.tools.find((t) => t.name === "save_ideas")!;
  read(u, job, again);
  assert.match(String(await hand.run(u.toolCtx(job), hand.input.parse({ ideas: [again] }) as never)), /^KEPT/);
});

test("Get ideas thinks less, and the other searches as before", () => {
  assert.deepEqual(ideaJobsWith(calm).map((j) => [j.name, j.effort]), [["shortlist", "medium"], ["explore", undefined], ["angle", undefined]]);
});

test("all three stand as one: one box, the ideas of all, and how many", async () => {
  const u = setUp(), [a, b, c] = begin(u);
  read(u, a, story); read(u, b, fact());
  await save(u, a, { ideas: [story] });
  await save(u, b, { ideas: [fact()] });
  u.memory.changeJob(a, { state: "done" }); // the first is through before the others
  const html = await page(u);
  assert.deepEqual([count(html, 'class="job"'), count(html, `data-job="${a}"`), count(html, "2 new ideas so far"), html.includes("The search continues")], [1, 1, 1, true]);
  assert.match(html, new RegExp(`class="job" data-job="${a}" data-state="going"`));
  for (const id of [b, c]) u.memory.changeJob(id, { state: "done" });
  u.memory.changeJob(c, { result: { saved: [], thin: [], missing: ["trip plans", "travel tips"], leads: TODAY, fewer: "No good trips." } });
  const over = await page(u);
  assert.ok(!over.includes("so far") && !over.includes('class="job"'));
  assert.match(over, />2 new ideas</);
  assert.match(over, /No good idea found for: what if, news explained, trip plans, travel tips\. No good trips\./);
  await ideaStep.actions.seen(u.ctx, { job: a });
  assert.deepEqual([a, b, c].map((id) => u.memory.job(id)!.settled), [true, true, true]);
  assert.match(await page(u), />2 new ideas</, "closed on a page from before: they wait until they are added");
  await ideaStep.actions.add(u.ctx, { ideas: u.memory.ideas().map((k) => k.id) });
  assert.ok(!(await page(u)).includes("2 new ideas"));
});

test("a language is missing only where none of them brought it, and a result that can’t be read is said", () => {
  const job = (id: number, languages: string[], missing: string[], more: object = {}) => ({ id, state: "done", input: { kinds: ["story"], languages }, result: { saved: [], thin: [], missing, fewer: "x" }, ...more }) as unknown as JobRecord;
  assert.deepEqual(joinFound([job(1, ["hi", "mr"], ["Hindi"]), job(2, ["hi", "mr"], ["Marathi"])])!.missing, []);
  assert.deepEqual(joinFound([job(1, ["hi", "mr"], ["Hindi"]), job(2, ["hi", "mr"], ["Hindi"])])!.missing, ["Hindi"]);
  assert.deepEqual(joinFound([job(1, ["en", "hi"], ["Hindi"]), job(2, ["en"], [])])!.missing, ["Hindi"], "the other was never asked for it");
  assert.equal(joinFound([job(1, ["en"], []), job(2, ["en"], [], { result: "broken" })]), undefined);
  assert.ok(joinFound([job(1, ["en"], []), job(2, ["en"], [], { state: "going", result: undefined })]), "one that is not that far is no mistake");
});

test("where one failed it says so, and what the others brought is there", async () => {
  const u = setUp(), [a, b, c] = begin(u);
  read(u, a, story);
  await save(u, a, { ideas: [story] });
  await save(u, c, { ideas: [], fewer: "No good trips." });
  [["done", a], ["failed", b], ["done", c]].forEach(([state, id]) => u.memory.changeJob(id as number, { state: state as JobState, ...(state === "failed" ? { why: "No connection" } : {}) }));
  const html = await page(u);
  assert.match(html, new RegExp(`data-job="${a}" data-state="failed".*No connection`));
  assert.match(html, />1 new idea</);
});

test("how several stand together, whichever way they ended", () => {
  const j = (id: number, state: JobState, more: object = {}) => ({ id, kind: "shortlist", what: WHAT, state, said: [], input: id === 1 ? {} : { first: 1 }, settled: false, began: `2026-12-30T10:0${id}:00Z`, ...more }) as JobRecord;
  for (const [states, is] of [[["done", "going", "waiting"], "going"], [["done", "waiting", "done"], "waiting"], [["paused", "done", "failed"], "paused"], [["done", "failed", "stopped"], "failed"], [["done", "done", "stopped"], "stopped"], [["done", "done", "done"], "done"]] as [JobState[], JobState][]) assert.equal(asOne(states.map((s, i) => j(i + 1, s))).state, is, states.join());
  const quiet = asOne([j(1, "going", { why: "thinking" }), j(2, "going")]), still = asOne([j(1, "going", { why: "thinking" }), j(2, "done", { why: undefined })]);
  assert.deepEqual([quiet.why, still.why], [undefined, "thinking"]);
  assert.equal(asOne([j(1, "done", { settled: true }), j(2, "failed")]).settled, false);
  assert.equal(asOne([j(1, "done", { began: "2026-12-30T08:00:00Z" }), j(2, "going", { began: "2026-12-30T15:00:00Z" }), j(3, "going", { began: "2026-12-30T15:00:09Z" })]).began, "2026-12-30T15:00:00Z", "only what runs now has a running time");
  assert.deepEqual(inOnes([j(3, "done"), j(2, "done"), { ...j(9, "done"), input: {} }, j(1, "done")]).map((o) => [o.one.id, o.all.length]), [[1, 3], [9, 1]]);
});

test("Stop ends all of them, those in line first, and Continue begins only what is not done", async () => {
  const u = setUp(), [a, b, c] = begin(u), did: string[] = [], runner = { stop: async (id: number) => void did.push(`stop ${id}`), goOn: (id: number) => (did.push(`on ${id}`), id) };
  u.memory.changeJob(c, { state: "waiting" });
  await stopAll(u.memory, runner, a);
  assert.deepEqual(did.splice(0), [`stop ${c}`, `stop ${a}`, `stop ${b}`]);
  u.memory.changeJob(a, { state: "done" }); u.memory.changeJob(b, { state: "stopped" }); u.memory.changeJob(c, { state: "failed" });
  assert.equal(goOnAll(u.memory, runner, a), a);
  assert.deepEqual(did.splice(0), [`on ${b}`, `on ${c}`]);
  [b, c].forEach((id) => u.memory.changeJob(id, { state: "done" }));
  assert.throws(() => goOnAll(u.memory, runner, a), Refused);
  // One in another window can't be stopped here. The others are all the same.
  [a, b, c].forEach((id) => u.memory.changeJob(id, { state: "going" }));
  await assert.rejects(stopAll(u.memory, { stop: async (id) => { did.push(`stop ${id}`); if (id === a) throw new Refused("Stop it there"); } }, a), /Stop it there/);
  assert.equal(did.length, 3);
});

test("the app speaks of it as one job, with what each says in the order it was said", async () => {
  const u = setUp(), [a, b, c] = begin(u), server = appServer(u.root, () => u.ctx.now, { memory: u.memory, runner: u.ctx.runner, connected: async () => "ready" });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const { port } = server.address() as AddressInfo;
    const ask = (path: string, body?: object, secret = "") => new Promise<string>((ok, no) => request({ port, host: "127.0.0.1", path, method: body ? "POST" : "GET", headers: { host: `localhost:${port}`, ...(body ? { origin: `http://localhost:${port}`, "content-type": "application/json", "x-jauntcut": secret } : {}) } }, (r) => { let s = ""; r.setEncoding("utf8").on("data", (d) => (s += d)).on("end", () => ok(s)); }).on("error", no).end(body && JSON.stringify(body)));
    u.memory.sayInJob(b, "two"); u.memory.sayInJob(a, "one"); u.memory.sayInJob(c, "three");
    assert.deepEqual([a, b, c].map((id) => u.memory.job(id)!.said), [["two", "one", "three"], ["two"], ["three"]]);
    u.memory.changeJob(a, { state: "done" });
    const { id, state, said } = JSON.parse(await ask(`/job/${a}`)) as JobRecord;
    assert.deepEqual([id, state, said], [a, "going", ["two", "one", "three"]]);
    const now = (JSON.parse(await ask("/job/running")) as { now: string }).now;
    assert.deepEqual([count(now, "data-job="), now.includes(`data-job="${a}"`), /<b>1<\/b><\/summary>/.test(now)], [1, true, true], "one row, also once the first of them is done");
    const secret = /name="jauntcut" content="([^"]+)"/.exec(await ask("/ideas"))![1];
    assert.equal(await ask("/do/job/stop", { id: a }, secret), "{}");
    assert.deepEqual([a, b, c].map((n) => u.memory.job(n)!.state), ["done", "stopped", "stopped"]);
    assert.deepEqual(JSON.parse(await ask("/do/job/go-on", { id: a }, secret)), { job: a });
    // The collecting before it: one source couldn't be read, and the search has begun all the same.
    const run = u.memory.addJob({ kind: "run", what: "Collecting", input: { steps: [["ideas"]], heavy: false, then: [], evenIfFailed: true } }, u.ctx.now), over = async () => { const j = JSON.parse(await ask(`/job/${run}`)) as { state: string; why?: string; goOn: boolean }; return [j.state, j.why, j.goOn]; };
    u.memory.changeJob(run, { state: "failed", why: "One source could not be read" });
    assert.deepEqual(await over(), ["failed", "One source could not be read", true], "nothing followed");
    u.memory.changeJob(run, { settled: true });
    assert.deepEqual(await over(), ["done", undefined, false], "the page loads again and shows the search");
    assert.match(await ask("/do/job/stop", { id: run }, secret), /This is already done\. Reload the page/, "no Stop that stops nothing");
    assert.match(await ask("/do/job/go-on", { id: run }, secret), /already finished/);
  } finally {
    await new Promise((ok) => server.close(ok));
  }
});
