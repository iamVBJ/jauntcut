// What Jauntcut remembers: the database itself, the old files moving into it, lists that come as files, and
// the backup. All in folders of their own.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { backUp, backupSize } from "./backup";
import type { Idea } from "./idea-rules";
import { DB, FIRST_CHOICES, Memory, nodeIsEnough, openFile, resultsIn } from "./memory";
import { asListed, listDays, listOf, moveIn, openMemory, takeIn } from "./move-in";
import type { Reading } from "./result-rules";
import { startTopic } from "./start-topic";
import { setUp } from "./wizard/testing";

const NOW = new Date("2026-12-30T12:00:00Z"), TSX = resolve("node_modules/.bin/tsx"), roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const folder = (files: Record<string, unknown> = {}) => {
  const root = mkdtempSync(join(tmpdir(), "memory-"));
  roots.push(root);
  const put = (all: Record<string, unknown>) => Object.entries(all).forEach(([f, body]) => {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), typeof body === "string" ? body : JSON.stringify(body));
  });
  put(files);
  // Every file but the database, and what is in it.
  const all = () => Object.fromEntries(readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => !f.startsWith(DB) && statSync(join(root, f)).isFile()).sort().map((f) => [f, readFileSync(join(root, f), "utf8")]));
  return { root, put, all, has: (f: string) => existsSync(join(root, f)) };
};
const idea = (title: string, more: object = {}) => ({ title, place: "x", hook: "h", turn: "t", questions: ["Why?"], now: { why: "w" }, sources: [{ claim: "c", url: "https://a.example/1" }], scores: { surprise: 1, map: 1, now: 1, fresh: 1 }, ...more }) as unknown as Idea;
const reading = (post: string, more: Partial<Reading> = {}): Reading => ({ post, where: "insta", kind: "story", format: "story", posted: "2026-12-01", read: "2026-12-10", views: 5, ...more });
const using = <T>(root: string, what: (m: Memory) => T): T => {
  const m = openMemory(root, NOW);
  try {
    return what(m);
  } finally {
    m.close();
  }
};
const ONE = "ideas/2026-12-18/shortlist.json", TWO = "ideas/2026-12-25/shortlist.json";
const OLD = {
  [ONE]: [idea("Wave", { decision: "picked", topic: "wave" }), idea("Bears", { decision: "no" })],
  [TWO]: [idea("Monk", { decision: "picked" }), idea("Oranges", { decision: "later" }), idea("चाँद"), idea("चाँद")],
  "ideas/2026-12-25/found.json": { made: "2026-12-25" }, "ideas/choice.json": { for: ["AU"], about: ["OM"], kinds: ["whatif"] }, "results.json": [reading("wave"), reading("wave", { views: 7 }), reading("old")],
};

// ---- the database ----
test("where a post was put is noted once for each place, and can be taken back", () => {
  const { memory } = setUp();
  memory.addPosted({ post: "tide", where: "insta", day: "2026-12-01" });
  memory.addPosted({ post: "tide", where: "tube", day: "2026-12-02" });
  memory.addPosted({ post: "tide", where: "insta", day: "2026-12-03" });
  memory.dropPosted("tide", "tube");
  memory.dropPosted("tide", "nowhere");
  assert.deepEqual(memory.posted(), [{ post: "tide", where: "insta", day: "2026-12-03" }]);
});
test("a post that gets another name keeps its idea, approvals, days, jobs and results", () => {
  const { memory } = setUp(), [id] = memory.addIdeas([idea("Tide")], { list: "2026-12-25", from: "list" });
  memory.keepPost({ slug: "tide", idea: id, look: "photos", started: "2026-12-26" });
  memory.approve("tide", "words", "abc", NOW);
  memory.keepNoSource("tide", [{ text: "a", why: "b" }]);
  memory.addPosted({ post: "tide", where: "insta", day: "2026-12-27" });
  const job = memory.addJob({ kind: "run", what: "x", slug: "tide" }, NOW);
  [reading("tide"), reading("tide-pools")].forEach(memory.addResult);
  memory.approve("sea", "words", "of a folder that is gone", NOW);
  memory.renamePost("tide", "sea");
  assert.deepEqual([memory.idea(id)!.posts, memory.post("tide"), memory.post("sea")!.look, memory.approval("sea", "words")!.print, memory.noSource("sea").length, memory.posted()[0].post, memory.job(job)!.slug], [["sea"], undefined, "photos", "abc", 1, "sea", "sea"]);
  assert.deepEqual(memory.results(), [reading("sea"), reading("tide-pools")]);
  assert.throws(() => memory.renamePost("sea", "tide-pools"), /already results.*tide-pools/);
  assert.deepEqual(memory.idea(id)!.posts, ["sea"], "refused, so nothing changed");
});
test("a result of the same day on the same account takes the other's place", () => {
  const { memory } = setUp();
  assert.equal(memory.noteResult(reading("a")), undefined);
  memory.noteResult(reading("a", { where: "tube" }));
  assert.equal(memory.noteResult(reading("a", { views: 9 }))!.views, 5);
  assert.deepEqual(memory.results().map((r) => [r.where, r.views]), [["tube", 5], ["insta", 9]]);
});
test("the numbers of a post on one account move to another place and day, or go, and no others do", () => {
  const { memory } = setUp(), others = [reading("tide", { where: "tube" }), reading("tide-pools")];
  [reading("tide"), reading("tide", { where: "Insta", read: "2026-12-20", views: 9, saves: 2 }), ...others].forEach(memory.addResult);
  memory.moveResults("tide", "INSTA", { where: "My blog", posted: "2026-12-05" });
  assert.deepEqual(memory.results(), [reading("tide", { where: "My blog", posted: "2026-12-05" }), reading("tide", { where: "My blog", posted: "2026-12-05", read: "2026-12-20", views: 9, saves: 2 }), ...others]);
  memory.dropResults("tide", "my blog");
  assert.deepEqual(memory.results(), others);
  memory.dropResults("tide", "nowhere");
  assert.deepEqual(memory.results(), others);
});
test("a preference changed into another one is that one, and an empty one is none", () => {
  const { memory } = setUp();
  ["Short", "Simple", "  "].forEach(memory.addPreference);
  const [a, b] = memory.preferences();
  memory.changePreference(b.id, " Short ");
  memory.changePreference(a.id, " ");
  assert.deepEqual(memory.preferences(), [a]);
});
test("a page a job opened is noted once, in the order they were read, and for that job alone", () => {
  const { memory } = setUp(), [a, b] = ["a", "b"].map((what) => memory.addJob({ kind: "ideas", what }, NOW));
  for (const url of ["https://b.example/2", "https://a.example/1", "https://b.example/2"]) memory.addOpened(a, url, "2026-12-29");
  memory.addOpened(b, "https://a.example/1", "2026-12-30");
  const on = (day: string, ...urls: string[]) => urls.map((url) => ({ url, day }));
  assert.deepEqual([memory.opened(a), memory.opened(b)], [on("2026-12-29", "https://b.example/2", "https://a.example/1"), on("2026-12-30", "https://a.example/1")]);
  memory.addOpened(a, "https://a.example/1", "2026-12-31"); // read again, two days later
  memory.addOpened(a, "https://a.example/1", "2026-12-30");
  assert.deepEqual(memory.opened(a)[1], { url: "https://a.example/1", day: "2026-12-31" }, "the last day it was read");
  assert.deepEqual(memory.opened(b + 1), []);
  assert.throws(() => memory.addOpened(b + 1, "https://a.example/1", "2026-12-30"), /FOREIGN KEY/, "of no job at all");
});
test("an idea a post is made from can't be taken out", () => {
  const { memory } = setUp(), [id] = memory.addIdeas([idea("Tide")], { list: "2026-12-25", from: "list" });
  memory.keepPost({ slug: "tide", idea: id, started: "x" });
  assert.throws(() => memory.dropIdea(id));
  assert.equal(memory.ideas().length, 1);
});
test("a database that is damaged, or of a newer Jauntcut, is said to be, and left alone", () => {
  const bad = folder({ [DB]: "this is no database, however long it goes on".repeat(100) }), was = readFileSync(join(bad.root, DB), "utf8");
  assert.throws(() => new Memory(bad.root), /jauntcut\.db can't be read, it is damaged/);
  assert.equal(readFileSync(join(bad.root, DB), "utf8"), was);
  const newer = folder(), m = new Memory(newer.root);
  m.db.exec("pragma user_version = 99");
  m.close();
  assert.throws(() => new Memory(newer.root), /newer Jauntcut/);
});
test("the Node versions that have all it needs", () => {
  assert.deepEqual(["22.15.1", "22.16.0", "22.21.0", "23.11.0", "24.0.0", "25.1.0", "20.19.0"].map(nodeIsEnough), [false, true, true, false, true, true, false]);
});
test("a command says nothing of SQLite being an experiment", () => {
  const r = spawnSync(TSX, [resolve("scripts/ideas.ts"), "choice"], { cwd: folder().root, encoding: "utf8" });
  assert.deepEqual([r.status, r.stderr], [0, ""]);
});

// ---- moving in ----
test("everything old goes in once, and the files are kept elsewhere as they were", () => {
  const f = folder(OLD), before = f.all(), m = new Memory(f.root);
  assert.deepEqual(moveIn(m, f.root, NOW), { ideas: 6, results: 3, choice: true, files: [ONE, TWO, "ideas/choice.json", "results.json"], left: [] });
  assert.deepEqual(m.ideas().map((i) => [i.list, i.idea.title, i.state, i.posts, i.from]), [
    ["2026-12-18", "Wave", "made", ["wave"], "list"], ["2026-12-18", "Bears", "no", [], "list"],
    ["2026-12-25", "Monk", "made", [], "list"], ["2026-12-25", "Oranges", "later", [], "list"], ["2026-12-25", "चाँद", "suggested", [], "list"], ["2026-12-25", "चाँद", "suggested", [], "list"],
  ]);
  assert.deepEqual([...listOf(m, "2026-12-18"), ...listOf(m, "2026-12-25")].map(asListed), [...OLD[ONE], ...OLD[TWO]], "nothing of any idea is lost");
  assert.deepEqual(m.results(), OLD["results.json"]);
  assert.deepEqual(m.choices(), { ...FIRST_CHOICES, ideas: OLD["ideas/choice.json"] });
  assert.deepEqual(m.posted(), [], "made is not posted");
  const kept = (n: string) => (n === "results.json" ? `ideas/before-database/${n}` : /found/.test(n) ? n : n.replace("ideas/", "ideas/before-database/"));
  assert.deepEqual(f.all(), Object.fromEntries(Object.entries(before).map(([n, body]) => [kept(n), body]).sort(([a], [b]) => (a < b ? -1 : 1))));
  assert.equal(moveIn(m, f.root, NOW), undefined);
  assert.equal(m.ideas().length, 6);
  m.close();
});
test("a file that can't be read stops all of it: it is named, and nothing changes", () => {
  for (const [bad, why] of [
    [{ [TWO]: '[{"title": "Ti' }, /2026-12-25\/shortlist\.json can't be read/], [{ [TWO]: { title: "x" } }, /not a list/], [{ [TWO]: [idea("A"), { ...idea("B"), now: undefined }] }, /idea 2 in it has no now/], [{ [TWO]: [null] }, /idea 1 in it/],
    [{ [TWO]: [idea("A", { decision: "maybe" })] }, /"maybe".*picked, later, no/], [{ [TWO]: [idea("A", { topic: "../x" })] }, /"\.\.\/x"/], [{ [TWO]: [idea("A", { sources: [{ claim: "", url: "nowhere" }] })] }, /"nowhere"/],
    [{ "ideas/choice.json": "{" }, /choice\.json/], [{ "results.json": "[{" }, /results\.json/], [{ "results.json": [reading("a"), reading("b", { views: "many" as never })] }, /results\.json[^]*b on insta/], [{ "results.json": [null] }, /results\.json/],
  ] as [Record<string, unknown>, RegExp][]) {
    const f = folder({ ...OLD, ...bad }), before = f.all(), m = new Memory(f.root);
    assert.throws(() => moveIn(m, f.root, NOW), why);
    assert.deepEqual([m.ideas(), m.results(), m.choices(), m.moved()], [[], [], FIRST_CHOICES, []], String(why));
    assert.deepEqual(f.all(), before);
    f.put(OLD);
    assert.equal(moveIn(m, f.root, NOW)!.ideas, 6, "once it is put right, all of it goes in");
    m.close();
  }
});
test("cut short after it went in, the next opening only moves the files", () => {
  const f = folder(OLD), m = new Memory(f.root);
  chmodSync(join(f.root, "ideas"), 0o555); // the files can't be moved
  assert.equal(moveIn(m, f.root, NOW)!.ideas, 6);
  chmodSync(join(f.root, "ideas"), 0o755);
  assert.ok(f.has(ONE) && f.has("results.json"));
  f.put({ [TWO]: [...OLD[TWO], idea("New")], "ideas/before-database/results.json": "older" }); // one changed meanwhile, and a name that is taken
  m.close();
  using(f.root, (again) => {
    assert.deepEqual([again.ideas().length, again.results().length], [6, 3]);
    assert.ok(!f.has(ONE) && !f.has("results.json") && f.has(TWO));
    assert.equal(f.all()["ideas/before-database/results.json"], "older");
    assert.deepEqual(JSON.parse(f.all()["ideas/before-database/results-2.json"]), OLD["results.json"]);
    takeIn(again, f.root);
    assert.deepEqual(again.ideas().map((i) => i.idea.title), ["Wave", "Bears", "Monk", "Oranges", "चाँद", "चाँद", "New"], "the changed file is a list like any other");
  });
});
test("many that open it at the same moment move it in once", async () => {
  const f = folder(OLD);
  const code = `const { openMemory } = require(${JSON.stringify(resolve("scripts/move-in.ts"))}); const m = openMemory(${JSON.stringify(f.root)}, new Date(${NOW.getTime()})); console.log(m.ideas().length, m.results().length); m.close();`;
  f.put({ "open.cts": code });
  const said = await Promise.all(Array.from({ length: 6 }, () => new Promise<string>((ok) => {
    const p = spawn(TSX, [join(f.root, "open.cts")]);
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", () => ok(out.trim()));
  })));
  assert.deepEqual(said, Array(6).fill("6 3"));
});
test("two ideas that name one post: the newer has it, and the other still says it", () => {
  const f = folder({ [ONE]: [idea("Old", { decision: "picked", topic: "tide" })], [TWO]: [idea("New", { decision: "picked", topic: "tide" })] });
  using(f.root, (m) => {
    assert.deepEqual(m.ideas().map((i) => i.posts), [[], ["tide"]]);
    assert.deepEqual(m.ideas().map((i) => asListed(i).topic), ["tide", "tide"]);
  });
});
test("a list in a folder that is no day is not read, and named", () => {
  const f = folder({ "ideas/old/shortlist.json": [idea("A")] }), said: string[] = [];
  openMemory(f.root, NOW, (l) => said.push(l)).close();
  assert.match(said.join(), /Not read.*ideas\/old\/shortlist\.json/);
  assert.ok(f.has("ideas/old/shortlist.json"));
});
test("looking at results doesn't move anything", () => {
  const f = folder(OLD), before = f.all();
  assert.equal(resultsIn(f.root).length, 3);
  assert.ok(!f.has(DB));
  assert.deepEqual(f.all(), before);
});

// ---- lists that come as files ----
const titles = (m: Memory) => m.ideas().map((i) => [i.list, i.idea.title, i.state]);
test("a list written as a file goes in without doubles, and what was decided stays", () => {
  const f = folder();
  using(f.root, (m) => {
    f.put({ [TWO]: [idea("Tide"), idea("Monk", { decision: "later" }), idea("Bears")] });
    assert.deepEqual(takeIn(m, f.root), []);
    m.setIdea(1, "no");
    m.setIdea(2, "suggested"); // the person took "later" back
    takeIn(m, f.root);
    assert.deepEqual(titles(m), [["2026-12-25", "Tide", "no"], ["2026-12-25", "Monk", "suggested"], ["2026-12-25", "Bears", "suggested"]]);
    // Put right in the file: another opening line, another title, and one taken out.
    f.put({ [TWO]: [idea(" tide", { hook: "better" }), idea("The fake monk")] });
    takeIn(m, f.root);
    assert.deepEqual(m.ideas().map((i) => [i.idea.title, i.idea.hook, i.state]), [[" tide", "better", "no"], ["The fake monk", "h", "suggested"]]);
    assert.ok(f.has(TWO), "it stays to be put right again");
  });
});
test("an idea decided before is refused in a new list each time, and one still open comes along", () => {
  const f = folder({ [ONE]: [idea("Wave", { decision: "no" }), idea("Monk", { decision: "later" }), idea("Fort", { decision: "picked", topic: "fort" })] });
  using(f.root, (m) => {
    f.put({ [TWO]: [idea("wave"), idea("Monk", { hook: "new" }), idea("Fort"), idea("Bears"), idea("Bears")] });
    for (let n = 0; n < 2; n++) assert.deepEqual(takeIn(m, f.root).map((r) => [r.title, r.why]), [["wave", "already decided: no"], ["Fort", "already decided: picked"], ["Bears", "is in the list twice"]]);
    assert.deepEqual(titles(m), [["2026-12-18", "Wave", "no"], ["2026-12-25", "Monk", "later"], ["2026-12-18", "Fort", "made"], ["2026-12-25", "Bears", "suggested"]]);
    f.put({ [TWO]: [idea("Bears")] });
    takeIn(m, f.root);
    assert.ok(m.ideas().some((i) => i.idea.title === "Monk"), "it was there before this file");
  });
});
test("a list with nothing in it, or nothing that is taken in, is still the newest", () => {
  const f = folder({ [ONE]: [idea("Wave", { decision: "no" })] });
  using(f.root, (m) => {
    f.put({ [TWO]: [idea("Wave")] });
    assert.equal(takeIn(m, f.root).length, 1);
    assert.deepEqual([listDays(m), listOf(m, "2026-12-25")], [["2026-12-25", "2026-12-18"], []]);
  });
  using(folder({ [ONE]: [idea("Wave")], [TWO]: [] }).root, (m) => assert.deepEqual(listDays(m), ["2026-12-25", "2026-12-18"]));
});
test("a list that can't be read takes nothing in", () => {
  const f = folder();
  using(f.root, (m) => {
    f.put({ [ONE]: [idea("Tide")], [TWO]: "[" });
    assert.throws(() => takeIn(m, f.root), /2026-12-25\/shortlist\.json/);
    assert.deepEqual(m.ideas(), []);
  });
});

// ---- starting in another folder ----
test("a post is started in the folder given, and the project's own list is left alone", async () => {
  const f = folder(), mine = "src/topics.generated.ts", before = existsSync(mine) && statSync(mine).mtimeMs;
  const said = await startTopic("tide", "story", { idea: idea("Tide"), list: "2026-12-25" }, f.root);
  assert.match(said, /topics\/tide\/story\.ts/);
  assert.deepEqual(Object.keys(f.all()), ["topics/tide/post.ts", "topics/tide/story.ts"]);
  assert.ok(!existsSync("topics/tide"));
  assert.equal(existsSync(mine) && statSync(mine).mtimeMs, before);
  await assert.rejects(startTopic("tide", "story", undefined, f.root), /already there/);
});

// ---- backing up ----
const PROJECT = { "topics/tide/story.ts": "words", "topics/tide/.env": "SECRET", "ideas/2026-12-25/found.json": "{}", "public/tide/voice.mp3": "voice", "posted/old/topic/reel.ts": "r", "out/packs/tide/caption.txt": "c", ".cache/designs/tide/1/reel.tsx": "an earlier look", ".cache/wizard/tide/searches.json": "{}", ".cache/mcp/tide/story.ts": "the words before", ".cache/styles/own-0123456789.jpg": "a collage", ".cache/study/abcd0123abcd0123/1.jpg": "a stranger’s", "places.json": "[]", "out/tide.mp4": "not kept", ".env": "SECRET", "accounts.json": "SECRET", "node_modules/x": "x" };
const everyFile = (dir: string) => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => statSync(join(dir, f)).isFile()).sort();
test("a backup has the database as it is and every file that counts, and no key", async () => {
  const f = folder(PROJECT), to = folder().root, when = new Date("2026-10-01T10:00:00Z"), other = new Memory(f.root), m = new Memory(f.root);
  utimesSync(join(f.root, "topics/tide/story.ts"), when, when);
  symlinkSync(join(f.root, ".env"), join(f.root, "topics/tide/link.txt"));
  m.addIdeas([idea("Tide")], { list: "2026-12-25", from: "list" }); // still in the -wal file
  other.db.exec("begin immediate; insert into preferences (text) values ('half done')");
  const size = await backupSize(f.root), b = await backUp(m, f.root, to, NOW);
  other.db.exec("rollback");
  other.close();
  assert.deepEqual(readdirSync(to), [b.dir.split("/").at(-1)]);
  assert.match(b.dir, /\/jauntcut-2026-12-30-\d{4}$/);
  assert.deepEqual(everyFile(b.dir), [".cache/designs/tide/1/reel.tsx", ".cache/mcp/tide/story.ts", ".cache/styles/own-0123456789.jpg", ".cache/wizard/tide/searches.json", "ideas/2026-12-25/found.json", DB, "out/packs/tide/caption.txt", "places.json", "posted/old/topic/reel.ts", "public/tide/voice.mp3", "topics/tide/story.ts"]);
  assert.deepEqual(b.copied.map((c) => [c.what, c.files]), [[DB, 1], ["topics", 1], ["ideas", 1], ["public", 1], ["posted", 1], ["out/packs", 1], [".cache/designs", 1], [".cache/mcp", 1], [".cache/wizard", 1], [".cache/styles", 1], ["places.json", 1]]);
  assert.equal(b.bytes, everyFile(b.dir).reduce((n, x) => n + statSync(join(b.dir, x)).size, 0));
  assert.ok(size > 0);
  assert.deepEqual(b.left.map((l) => l.split(":")[0]).sort(), ["topics/tide/.env", "topics/tide/link.txt"]);
  assert.equal(statSync(join(b.dir, "topics/tide/story.ts")).mtimeMs, when.getTime());
  const copy = openFile(join(b.dir, DB), true);
  assert.deepEqual([copy.prepare("select count(*) n from ideas").get()!.n, copy.prepare("select count(*) n from preferences").get()!.n], [1, 0]);
  copy.close();
  const again = await backUp(m, f.root, to, NOW);
  assert.notEqual(again.dir, b.dir);
  assert.equal(readdirSync(to).length, 2);
  m.close();
});
test("a backup is not put inside the project, nor where there is no folder", async () => {
  const f = folder(PROJECT), m = new Memory(f.root), before = f.all(), outside = folder().root;
  symlinkSync(join(f.root, "topics"), join(outside, "link"));
  for (const [to, why] of [[f.root, /outside/], [join(f.root, "topics"), /outside/], [join(outside, "link"), /outside/], [f.root.toUpperCase(), /outside|does not exist/], ["topics", /^Error: Enter the full folder path, starting with \/ or ~$/], [join(outside, "none"), /^Error: This folder does not exist\. Create it in Finder first$/]] as const) await assert.rejects(backUp(m, f.root, to, NOW), why, to);
  assert.deepEqual(f.all(), before);
  m.close();
});
test("a backup that fails half way leaves nothing", async () => {
  const f = folder(PROJECT), m = new Memory(f.root), to = folder({ "mine.txt": "mine" }).root;
  chmodSync(join(f.root, "public/tide/voice.mp3"), 0o000);
  await assert.rejects(backUp(m, f.root, to, NOW), /Nothing was backed up/);
  assert.deepEqual(readdirSync(to), ["mine.txt"]);
  m.close();
});

// ---- from version 4 to 5 ----
// As version 4 left it, with something in every part this one touches.
const version4 = () => {
  const f = folder(), m = new Memory(f.root), [id] = m.addIdeas([idea("Tide")], { list: "2026-12-25", from: "list" });
  m.keepPost({ slug: "tide", idea: id, started: "2026-12-26" });
  const job = m.addJob({ kind: "change-line", what: "Line 2", slug: "tide", input: { n: 2 } }, NOW);
  m.changeJob(job, { state: "done", settled: true, result: { cannot: "no" }, session: "s-1" });
  m.turnPattern(m.patterns()[0].id, true);
  m.db.exec("drop table edits; drop table sessions; alter table jobs drop column outcome; pragma user_version = 4;");
  const all = (db: Memory["db"]) => JSON.stringify((db.prepare("select name from sqlite_master where type = 'table' and name not in ('edits', 'sessions') and name not like 'sqlite%' order by name").all() as { name: string }[]).map(({ name }) => [name, db.prepare(`select * from ${name}`).all().map((r) => { const { outcome: _, ...rest } = r as Record<string, unknown>; return rest; })]));
  const was = all(m.db);
  m.close();
  return { ...f, job, was, all, copies: () => readdirSync(f.root).filter((n) => n.startsWith(`${DB}.version-`)).sort() };
};
const versionOf = (db: Memory["db"]) => (db.prepare("pragma user_version").get() as { user_version: number }).user_version;
test("only the app's own start brings an older file up to date: any other program says so and changes nothing", () => {
  const f = version4();
  assert.throws(() => new Memory(f.root), /from an older version. Start the app once with npm run app/);
  const db = openFile(join(f.root, DB));
  assert.deepEqual([versionOf(db), f.all(db) === f.was, f.copies()], [4, true, []]);
  db.close();
  const r = spawnSync(TSX, [resolve("scripts/ideas.ts"), "choice"], { cwd: f.root, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /from an older version/);
});
test("it is copied first, whole and as it was, loses nothing, and that happens once", () => {
  const f = version4();
  for (let i = 0; i < 2; i++) {
    const m = new Memory(f.root, { upgrade: true });
    assert.equal(f.all(m.db), f.was);
    assert.deepEqual([m.job(f.job)!.outcome, m.edits("tide"), m.job(f.job)!.session], [undefined, [], "s-1"]);
    m.close();
  }
  assert.deepEqual(f.copies(), [`${DB}.version-4`]);
  const copy = openFile(join(f.root, f.copies()[0]));
  assert.deepEqual([versionOf(copy), f.all(copy) === f.was, (copy.prepare("pragma integrity_check").get() as { integrity_check: string }).integrity_check], [4, true, "ok"]);
  copy.close();
  new Memory(f.root).close(); // from now on anybody may open it
});
test("a copy that is there already is never written over", () => {
  const f = version4();
  f.put({ [`${DB}.version-4`]: "an earlier one" });
  new Memory(f.root, { upgrade: true }).close();
  assert.deepEqual(f.copies(), [`${DB}.version-4`, `${DB}.version-4-2`]);
  assert.equal(readFileSync(join(f.root, `${DB}.version-4`), "utf8"), "an earlier one");
});
test("where there is no room for the copy nothing is changed, it is said, and no half copy is left", () => {
  const f = version4();
  for (let i = 0; i < 400; i++) { const db = openFile(join(f.root, DB)); db.prepare("insert into preferences (text) values (?)").run(`${i} ${"x".repeat(900)}`); db.close(); }
  const was = (() => { const db = openFile(join(f.root, DB)); try { return f.all(db); } finally { db.close(); } })(), code = `import { Memory } from ${JSON.stringify(resolve("scripts/memory"))}; try { new Memory(${JSON.stringify(f.root)}, { upgrade: true }); console.log("UPGRADED"); } catch (e) { console.log((e as Error).constructor.name + ": " + (e as Error).message); }`;
  // A limit on how large a file may get stands in for a full disk. In steps of 512 letters.
  const r = spawnSync("/bin/sh", ["-c", `ulimit -f 200; exec "$0" node_modules/tsx/dist/cli.mjs -e "$1"`, process.execPath, code], { encoding: "utf8", timeout: 60_000, env: { ...process.env, TSX_DISABLE_CACHE: "1" } });
  assert.match(r.stdout, /^Refused: What Jauntcut remembers could not be copied first, so nothing was changed\. Make room on this Mac and start again/, r.stderr);
  assert.deepEqual(readdirSync(f.root).filter((n) => n.includes("version-4")), []);
  const db = openFile(join(f.root, DB));
  assert.deepEqual([versionOf(db), f.all(db) === was], [4, true]);
  db.close();
  new Memory(f.root, { upgrade: true }).close();
  assert.deepEqual(f.copies(), [`${DB}.version-4`]);
});
test("while another window works it is left alone, and a job of a window that is gone holds nothing up", async () => {
  const f = version4(), other = spawn("sleep", ["30"]), db = openFile(join(f.root, DB));
  db.prepare("update jobs set state = 'going', pid = ?, held = ?").run(other.pid!, new Date(Date.now() + 2000).toISOString());
  assert.throws(() => new Memory(f.root, { upgrade: true }), /still working in another window/);
  assert.deepEqual([versionOf(db), f.copies()], [4, []]);
  const gone = new Promise((ok) => other.on("close", ok));
  other.kill();
  await gone;
  db.close();
  const m = new Memory(f.root, { upgrade: true });
  assert.equal(m.job(f.job)!.state, "going");
  m.close();
});
test("what was decided about a post goes with its new name, and is gone when it is deleted", () => {
  const { memory } = setUp();
  memory.addEdit("tide", { n: 2, print: "a", how: "typed" }, NOW);
  memory.addEdit("tide", { n: 2, print: "b", how: "restored" }, NOW);
  memory.addEdit("other", { n: 1, print: "c", how: "typed" }, NOW);
  assert.deepEqual(memory.edits("tide"), [{ n: 2, print: "b", how: "restored", at: NOW.toISOString() }], "the newest of a line counts");
  const job = memory.addJob({ kind: "change-line", what: "x", slug: "tide" }, NOW);
  memory.changeJob(job, { state: "done", outcome: "refused" });
  memory.renamePost("tide", "sea");
  assert.deepEqual([memory.edits("tide"), memory.edits("sea").length, memory.knows("tide"), memory.job(job)!.outcome], [[], 1, false, "refused"]);
  memory.forgetPost("sea");
  assert.deepEqual([memory.edits("sea"), memory.knows("sea"), memory.job(job)!.outcome, memory.edits("other").length], [[], false, undefined, 1]);
});

test("the limit of the plan is no choice: whoever saves those again doesn’t bring back one that is over", () => {
  const { memory } = setUp(), id = memory.addJob({ kind: "a", what: "x" }, NOW), had = (memory.setLimit("2030-01-02T00:00:00.000Z"), memory.choices());
  memory.changeJob(id, { state: "paused", until: "2030-01-09T00:00:00.000Z" });
  memory.setLimit("2030-01-03T00:00:00.000Z");
  assert.deepEqual([memory.limit(), memory.job(id)!.until, "limit" in memory.choices()], ["2030-01-03T00:00:00.000Z", "2030-01-03T00:00:00.000Z", false]);
  memory.setLimit();
  memory.choose(had);
  assert.deepEqual([memory.limit(), memory.job(id)!.until], [undefined, undefined]);
});
test("of two things one page says, the one that was handed in last comes first, and a day never goes back", () => {
  const memory = new Memory(folder().root), url = "https://a.example.org/1";
  memory.addPages([{ url, day: "2027-01-02", claim: "Zebras" }, { url, day: "2027-01-02", claim: "Ants" }]);
  assert.deepEqual(memory.pagesRead(url).map((p) => p.claim), ["Ants", "Zebras"]);
  memory.addPages([{ url, day: "2027-01-01", claim: "Zebras" }]);
  assert.deepEqual(memory.pagesRead(url), [{ url, day: "2027-01-02", claim: "Zebras" }, { url, day: "2027-01-02", claim: "Ants" }]);
  memory.close();
});
