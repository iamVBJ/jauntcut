// Checks how results are noted and what is learned from them, against hand-worked cases, with the
// real command in a folder of its own. No accounts, no network.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { checkShortlist, type Idea } from "./idea-rules";
import { Memory } from "./memory";
import { count, learn, type Reading, standings } from "./result-rules";
import { tell } from "./results";

const r = (post: string, views: number, more: Partial<Reading> = {}): Reading => ({ post, where: "insta", kind: "story", format: "story", posted: "2026-10-01", read: "2026-10-10", views, ...more });

test("numbers are read as the apps write them", () => {
  assert.deepEqual(["840", "12,400", "12.4K", "1.05m", "0"].map(count), [840, 12400, 12400, 1050000, 0]);
  for (const bad of ["", "12.5", "about 300", "-4", "1,2", "k", "3kk"]) assert.throws(() => count(bad), /not a number/, bad);
});

test("a post is held against the usual one on its own account", () => {
  const { posts, left } = standings([
    r("a", 100), r("b", 200), r("c", 300), r("d", 400), // the middle is 250
    ...["a", "b", "c", "e"].map((p, i) => r(p, [10, 10, 40, 5][i], { where: "tube" })), // the middle is 10
  ]);
  assert.deepEqual(left, []);
  // On two accounts: the average of the two. c is 1.2 on one and 4 on the other.
  assert.deepEqual(Object.fromEntries(posts.map((p) => [p.post, Math.round(p.times * 100) / 100])), { c: 2.6, d: 1.6, b: 0.9, a: 0.7, e: 0.5 });
});

test("numbers read too early or too late are left out and named, and the one nearest a week counts", () => {
  const four = [r("a", 100), r("b", 100), r("c", 100), r("d", 100)];
  const { posts, left } = standings([
    ...four, r("a", 900, { read: "2026-10-31" }), r("a", 5, { read: "2026-10-02" }), // day 9 counts, not day 30 or day 1
    r("early", 5, { read: "2026-10-07" }), r("late", 5, { read: "2026-11-01" }),
  ]);
  assert.equal(posts.find((p) => p.post === "a")!.times, 1);
  assert.equal(posts.length, 4);
  assert.equal(left.length, 2);
  assert.match(left.find((l) => l.startsWith("early"))!, /views added 6 days after posting\. Add them 7 to 30 days after/);
  assert.match(left.find((l) => l.startsWith("late"))!, /31 days after posting/);
});

test("an account with fewer than four posts has no usual post yet", () => {
  const { posts, left } = standings([r("a", 1), r("b", 2), r("c", 3)]);
  assert.deepEqual(posts, []);
  assert.equal(left.length, 3);
  assert.match(left[0], /3 posts on insta so far\. 4 are needed/);
});

const all = (story: number[], tip: number[]) => standings([...story.map((v, i) => r(`s${i}`, v)), ...tip.map((v, i) => r(`t${i}`, v, { kind: "tip", format: "carousel" }))]).posts;
const points = (story: number[], tip: number[]) => learn(all(story, tip), "kind").map((l) => [l.name, l.points]);
test("a kind gains or loses a point only when chance would seldom do the same", () => {
  assert.deepEqual(points([500, 600, 700], [100, 200, 300]), [["story", 1], ["tip", -1]]); // 2 of the 20 ways to deal them out: 1 in 10
  assert.deepEqual(points([500, 600, 250], [100, 200, 300]), [["story", 0], ["tip", 0]]); // 4 of 20
  assert.deepEqual(points([9000, 8000], [100, 200, 300]), [["story", 0], ["tip", 0]]); // however far apart, 2 of 10
  assert.deepEqual(points([100, 100, 100], [100, 100, 100]), [["story", 0], ["tip", 0]]);
});
test("it says when there are too few posts to tell, and when it could be chance", () => {
  assert.match(learn(all([9000, 8000], [100, 200, 300]), "kind")[0].why, /Too few posts to be sure/);
  assert.match(learn(all([500, 600, 250], [100, 200, 300]), "kind")[0].why, /This could be chance/);
  assert.match(learn(all([500, 600, 700], [100, 200, 300]), "kind")[0].why, /3\.0 times/); // 600 against 200
  assert.match(learn(all([1, 2, 3, 4], []), "kind")[0].why, /nothing to compare/);
});
test("one post on two accounts counts once", () => {
  const twice = standings(["a", "b", "c", "d"].flatMap((p, i) => [r(p, i + 1), r(p, i + 1, { where: "tube" })])).posts;
  assert.equal(learn(twice, "kind")[0].posts, 4);
});

test("what was learned moves an idea in the ranking, and its own score stays out of ten", () => {
  const idea = (title: string, kind: "story" | "tip", surprise: 1 | 2) => ({ title, kind, format: "carousel", place: "", hook: "a", questions: ["", "", "", ""], now: { why: "" }, sources: [{ claim: "", url: "https://a.example" }, { claim: "", url: "https://b.org" }], gives: "x", turn: "x", scores: { surprise, map: 1, useful: 1, now: 1, fresh: 1 } }) as unknown as Idea;
  const rank = (learned?: Record<string, number>) => checkShortlist([idea("A", "tip", 2), idea("B", "story", 1)], [], [], { today: "2026-12-01", advice: {} }, learned).ranked.map((i) => [i.title, i.total, i.learned]);
  assert.deepEqual(rank(), [["A", 6, 0], ["B", 5, 0]]);
  assert.deepEqual(rank({ story: 1, tip: -1 }), [["B", 5, 1], ["A", 6, -1]]);
});

// ---- the command ----
test("one post is not called 1 posts", () => {
  assert.match(standings([r("a", 1)]).left[0], /1 post on insta/);
  assert.match(tell(learn(all([1, 2, 3], [4]), "kind")).join("\n"), /tip: 1 post,/);
});
const roots: string[] = [];
after(() => roots.forEach((d) => rmSync(d, { recursive: true, force: true })));
const folder = (files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), "results-"));
  roots.push(root);
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
  }
  const run = (...args: string[]) => {
    const p = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/results.ts"), ...args], { cwd: root, encoding: "utf8" });
    return { exit: p.status, said: p.stdout + p.stderr };
  };
  return { run, kept: () => { const m = new Memory(root); try { return m.results(); } finally { m.close(); } } };
};
const IDEAS = { "ideas/2026-09-01/shortlist.json": JSON.stringify([{ title: "The wave", topic: "tide" }, { title: "Fares", kind: "tip", topic: "fares" }].map((i) => ({ ...i, hook: "h", questions: [], now: { why: "w" }, sources: [], scores: {} }))) };

test("a result is kept with its kind from the idea, its format from its files, and the day it was read", () => {
  const f = folder({ "topics/tide/story.ts": "", "posted/fares/topic/carousel.ts": "", ...IDEAS });
  const one = f.run("tide", "insta", "views=12.4K", "saves=300", "shares=120", "posted=2026-10-01", "read=2026-10-10");
  assert.equal(one.exit, 0, one.said);
  assert.equal(f.run("fares", "insta", "views=900", "posted=2026-10-02", "read=2026-10-10").exit, 0); // filed away, and still known
  assert.deepEqual(f.kept(), [
    { post: "tide", where: "insta", kind: "story", format: "story", posted: "2026-10-01", read: "2026-10-10", views: 12400, saves: 300, shares: 120 },
    { post: "fares", where: "insta", kind: "tip", format: "carousel", posted: "2026-10-02", read: "2026-10-10", views: 900 },
  ]);
});
test("a second reading is added, one of the same day takes its place and says so", () => {
  const f = folder({ "topics/tide/story.ts": "", ...IDEAS }), note = (views: number, read: string, ...more: string[]) => f.run("tide", "insta", `views=${views}`, `read=${read}`, ...more);
  note(100, "2026-10-08", "posted=2026-10-01");
  assert.equal(note(150, "2026-10-12").exit, 0, "the day it was posted is known by now");
  assert.match(note(160, "2026-10-12").said, /instead of 150 views/);
  assert.deepEqual(f.kept().map((k: Reading) => k.views), [100, 160]);
});
test("an account stays the same one however its name is written, and what is typed in the page and here is one thing", () => {
  const f = folder({ "topics/tide/story.ts": "", "topics/coast/story.ts": "", ...IDEAS }), day = ["posted=2026-10-01", "read=2026-10-10", "kind=story"];
  assert.equal(f.run("tide", "Instagram", "views=5", ...day).exit, 0);
  assert.match(f.run("coast", "instagram", "views=6", ...day).said, /coast on Instagram: 6 views/);
  assert.deepEqual(f.kept().map((k: Reading) => k.where), ["Instagram", "Instagram"]);
});
test("the day a post went out has to be given the first time", () => {
  const f = folder({ "topics/tide/story.ts": "", ...IDEAS, "posts/tide.json": JSON.stringify({ insta: { at: "2026-10-01T18:30:00+05:30", done: true } }) }); // from when posts were sent from here
  const r = f.run("tide", "insta", "views=5", "read=2026-10-10");
  assert.equal(r.exit, 1, r.said);
  assert.match(r.said, /posted=/);
});
test("what is missing or can't be right is refused, and nothing is kept", () => {
  const f = folder({ "topics/tide/story.ts": "", "topics/both/story.ts": "", "topics/both/carousel.ts": "", "topics/loose/reel.ts": "", ...IDEAS });
  const day = ["posted=2026-10-01", "read=2026-10-10"];
  for (const [args, why] of [
    [["tide", "insta", ...day], /views=/], [["tide"], /usage/], [["tide", "views=5", ...day], /usage/], [["nowhere", "insta", "views=5", ...day], /no post called nowhere/],
    [["loose", "insta", "views=5", ...day], /kind=/], [["both", "insta", "views=5", "kind=tip", ...day], /format=/], [["tide", "insta", "views=5", "kind=poem", ...day], /"poem" is not a kind/],
    [["tide", "insta", "views=5", "likes=6", ...day], /more likes than views/], [["tide", "insta", "views=lots", ...day], /not a number/], [["tide", "insta", "views=5", "veiws=6", ...day], /"veiws"/],
    [["tide", "insta", "views=5", "posted=2026-10-11", "read=2026-10-10"], /before it was posted/], [["tide", "insta", "views=5", "posted=2026-10-01", "read=2999-01-01"], /not come yet/], [["tide", "insta", "views=5", "posted=1 October"], /not a day/],
    [["tide", "insta", "views=5", "kind=tip", ...day], /its idea says story/],
  ] as [string[], RegExp][]) {
    const { exit, said } = f.run(...args);
    assert.equal(exit, 1, `${args}: ${said}`);
    assert.match(said, why);
  }
  assert.deepEqual(f.kept(), []);
});
test("the list shows every post, what was learned, and what was not counted", () => {
  const kept = [...[500, 600, 700].map((v, i) => r(`s${i}`, v)), ...[100, 200, 300].map((v, i) => r(`t${i}`, v, { kind: "tip", format: "carousel" })), r("new", 5, { read: "2026-10-03" })];
  const { exit, said } = folder({ "results.json": JSON.stringify(kept) }).run();
  assert.equal(exit, 0, said);
  assert.match(said, /story: 3 posts, .*\+1/);
  assert.match(said, /tip: 3 posts, .*-1/);
  assert.match(said, /Not counted: 1\n.*new on insta/);
  assert.match(folder({}).run().said, /no results noted yet/);
});
test("a results file that was changed by hand and no longer fits is refused", () => {
  const { exit, said } = folder({ "results.json": JSON.stringify([r("a", 5), { ...r("b", 5), views: "many" }]) }).run();
  assert.equal(exit, 1);
  assert.match(said, /results\.json.*b on insta/s);
});
