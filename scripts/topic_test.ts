// Starting a post and filing it away, with the real commands in a folder of its own.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { pathToFileURL } from "node:url";
import { checkCarousel } from "./carousel-rules";
import { versionOf } from "./mcp-files";
import { DB, Memory } from "./memory";
import { asListed, listOf } from "./move-in";
import { checkScript } from "./script-rules";
import { writeChanged } from "./topic-files";

const LISTS = ["src/topics.generated.ts", "src/designs.generated.ts"];
const repo = resolve(__dirname, ".."), roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));

const folder = (files: Record<string, string> = {}) => {
  const root = mkdtempSync(join(tmpdir(), "topic-"));
  roots.push(root);
  mkdirSync(join(root, "src"));
  cpSync(join(repo, "topics/_template"), join(root, "topics/_template"), { recursive: true });
  for (const [f, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
  }
  // The two lists the commands write themselves are never wrong, also when a command failed: they name every
  // post that is there, and nothing that is not. Before the first command that writes them there are none.
  const listsRight = (after: string) => {
    if (!LISTS.some((f) => existsSync(join(root, f)))) return;
    const there = readdirSync(join(root, "topics")).filter((t) => !t.startsWith("_") && ((has: (f: string) => boolean) => has("reel.ts") || (has("story.ts") && has("scenes.tsx")) || (has("carousel.ts") && has("slides.tsx")))((f) => existsSync(join(root, "topics", t, f)))).sort();
    for (const f of LISTS) {
      const named = [...readFileSync(join(root, f), "utf8").matchAll(/from "\.\.\/(topics\/([^/"]+)\/[^"]+)"/g)];
      assert.deepEqual([...new Set(named.map((m) => m[2]))].sort(), there, `${f} after ${after}`);
      for (const [, path] of named) assert.ok(["", ".ts", ".tsx"].some((x) => existsSync(join(root, path + x))), `${f} names ${path} after ${after}`);
    }
  };
  const run = (script: string, ...args: string[]) => {
    const r = spawnSync(join(repo, "node_modules/.bin/tsx"), [join(repo, "scripts", script), ...args], { cwd: root, encoding: "utf8" });
    listsRight(`${script} ${args.join(" ")}`);
    return { exit: r.status, said: r.stdout + r.stderr };
  };
  const remembered = <T>(what: (m: Memory) => T) => {
    const m = new Memory(root);
    try {
      return what(m);
    } finally {
      m.close();
    }
  };
  // Every file there is and what is in it, but for the lists the commands write themselves, which run() checks. Of the database, every row it holds.
  const rows = () => remembered((m) => JSON.stringify(m.db.prepare("select name from sqlite_master where type = 'table' order by name").all().map(({ name }) => [name, m.db.prepare(`select * from ${name}`).all()]), null, 1));
  const all = () => Object.fromEntries(readdirSync(root, { recursive: true, encoding: "utf8" }).sort()
    .filter((f) => statSync(join(root, f)).isFile() && !LISTS.includes(f) && !f.startsWith(`${DB}-`)).map((f) => [f, f === DB ? rows() : readFileSync(join(root, f), "utf8")]));
  // Files of ideas and results from before are moved in by the first command that needs them, also one that is then refused.
  const movedIn = () => {
    const r = run("ideas.ts", "choice");
    assert.equal(r.exit, 0, r.said);
    return all();
  };
  return { root, run, all, remembered, movedIn, has: (f: string) => existsSync(join(root, f)), read: (f: string) => readFileSync(join(root, f), "utf8") };
};

const STORY = 'export const story = { slug: "tide", lines: [] };\n';
const topic = (slug: string) => ({ [`topics/${slug}/story.ts`]: STORY, [`topics/${slug}/scenes.tsx`]: "export const Scene = () => null;\n" });

// ---- starting ----
test("a new topic is a reel unless a kind is given, with its two folders", () => {
  const s = folder();
  const r = s.run("new-topic.ts", "night-market");
  assert.equal(r.exit, 0, r.said);
  assert.match(s.read("topics/night-market/reel.ts"), /slug: "night-market"/);
  assert.ok(s.has("topics/night-market/raw") && s.has("topics/night-market/music"));
  assert.match(s.read("src/topics.generated.ts"), /night-market\/reel/);
  assert.match(r.said, /npm run media night-market/);
});

for (const [kind, file, next, files] of [["story", "story.ts", /npm run script tide/, ["post.ts", "story.ts"]], ["carousel", "carousel.ts", /npm run carousel tide check/, ["carousel.ts"]]] as const)
  test(`a new ${kind} has its own file and nothing of a reel's, and says what comes next`, () => {
    const s = folder();
    const r = s.run("new-topic.ts", "tide", kind);
    assert.equal(r.exit, 0, r.said);
    assert.deepEqual(readdirSync(join(s.root, "topics/tide")).sort(), files);
    assert.match(s.read(`topics/tide/${file}`), /slug: "tide"/);
    assert.doesNotMatch(s.read(`topics/tide/${file}`), /__SLUG__/);
    assert.match(r.said, next);
  });

test("a reel and a story are started with an empty caption to write, which is not taken for one", async () => {
  for (const kind of ["reel", "story"]) {
    const s = folder();
    s.run("new-topic.ts", "tide", kind);
    const { post } = await import(pathToFileURL(join(s.root, "topics/tide/post.ts")).href);
    assert.deepEqual(post, { caption: "" }, "nothing is filled in for you");
  }
  const s = folder({ "topics/tide/raw/a.mov": "film", "topics/tide/post.ts": "mine" });
  s.run("new-topic.ts", "tide");
  assert.equal(s.read("topics/tide/post.ts"), "mine");
});

test("a story just started is checked, and is not ready", async () => {
  const s = folder();
  s.run("new-topic.ts", "tide", "story");
  const { story } = await import(pathToFileURL(join(s.root, "topics/tide/story.ts")).href);
  const { problems } = checkScript(story);
  assert.ok(problems.some((p) => /^0 spoken words/.test(p)) && problems.some((p) => /^0 viewer questions/.test(p)), problems.join("\n"));
  const r = s.run("script.ts", "tide");
  assert.equal(r.exit, 1);
  assert.match(r.said, /FAIL  0 spoken words/);
});

test("a carousel just started is checked, and is not ready", async () => {
  const s = folder();
  s.run("new-topic.ts", "tide", "carousel");
  const { carousel } = await import(pathToFileURL(join(s.root, "topics/tide/carousel.ts")).href);
  const { problems } = checkCarousel(carousel, "2027-01-10");
  assert.ok(problems.includes("the first slide is not the cover") && problems.includes("no caption"), problems.join("\n"));
  assert.equal(s.run("carousel.ts", "tide", "check").exit, 1);
});

test("nothing is started over a topic, one filed away, a wrong name or an unknown kind", () => {
  const s = folder({ ...topic("tide"), "posted/coast/topic/reel.ts": "" }), before = s.all();
  for (const [args, why] of [
    [["tide", "carousel"], /topics\/tide is already there/],
    [["coast"], /coast was filed away.*npm run post-topic coast back/s],
    [["Tide Pools"], /small letters, numbers and dashes/],
    [["../out"], /small letters, numbers and dashes/],
    [["dunes", "video"], /"video" is not a kind: reel, story or carousel/],
    [["carousel"], /usage: npm run new <name> \[reel\|story\|carousel\]/],
    [[], /usage: npm run new <name> \[reel\|story\|carousel\]/],
  ] as const) {
    const r = s.run("new-topic.ts", ...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.match(r.said, why);
  }
  assert.deepEqual(s.all(), before);
});

test("footage sorted into a topic is started where it is, whatever the kind", () => {
  for (const [kind, file] of [["reel", "reel.ts"], ["story", "story.ts"]] as const) {
    const s = folder({ "topics/tide/raw/a.mov": "film" }), r = s.run("new-topic.ts", "tide", kind);
    assert.equal(r.exit, 0, r.said);
    assert.match(s.read(`topics/tide/${file}`), /slug: "tide"/);
    assert.equal(s.read("topics/tide/raw/a.mov"), "film");
    assert.equal(s.has("topics/tide/music"), kind === "reel");
    if (kind === "reel") assert.match(r.said, /1 file in topics\/tide\/raw/);
  }
});
test("a topic with footage and nothing written yet is named in the list, with what to do", () => {
  const s = folder({ "topics/coast/raw/a.mov": "film", "topics/low-water/raw/a.mov": "film", ...topic("low-water") });
  const { said } = s.run("topics.ts");
  assert.match(said, /coast.*no reel\.ts yet: npm run new coast/);
  assert.doesNotMatch(said, /low-water.*npm run new/);
});

// ---- starting from an idea ----
const IDEAS = [
  { title: "The slow fort", place: "Galle", hook: "One fort, three slow days.", gives: "A plan by the hour", kind: "trip", format: "carousel", questions: ["How do I get there?"], now: { why: "dry season" }, months: [1, 2],
    scores: { surprise: 1, useful: 1, now: 1, fresh: 1 }, sources: [{ claim: "trains run\n*/ daily", url: "https://a.example/x" }], official: { url: "https://rail.example/times", checked: "2026-12-22" }, passport: "Indian" },
  { title: 'The "lost" wave', place: "Japan", hook: "Nobody felt the quake for $& years.", turn: "Trees gave the year", questions: ["Why did nobody feel it?", "Can it happen again?"], now: { why: "it was on 26 January", date: "2027-01-26" },
    scores: { surprise: 2, map: 2, now: 2, fresh: 2 }, sources: [{ claim: "waves in Japan", url: "https://b.example/1" }, { claim: "dead trees", url: "https://c.example/2" }] },
  { title: "Night market", place: "Tainan", hook: "Eat here at midnight.", gives: "Where to eat", kind: "offbeat", format: "reel", questions: [], now: { why: "any" }, scores: { surprise: 0, useful: 0, now: 0, fresh: 0 }, sources: [] },
];
const LIST = "ideas/2026-12-25/shortlist.json";
const shortlist = (ideas: object[] = IDEAS) => folder({ [LIST]: JSON.stringify(ideas, null, 1), "ideas/2026-12-18/shortlist.json": "[]" });

test("a story started from an idea has its hook, questions and sources, and the idea names its post", async () => {
  const s = shortlist(), r = s.run("ideas.ts", "start", "1", "tide"); // the highest score is first, wherever it is in the file
  assert.equal(r.exit, 0, r.said);
  const { story } = await import(pathToFileURL(join(s.root, "topics/tide/story.ts")).href);
  assert.equal(story.slug, "tide");
  assert.equal(story.title, IDEAS[1].title);
  assert.deepEqual(story.lines, [{ caption: IDEAS[1].hook }]);
  assert.deepEqual(story.questions.map((q: { ask: string }) => q.ask), IDEAS[1].questions);
  assert.deepEqual(story.sources, IDEAS[1].sources.map((x) => ({ ...x, backs: [] })));
  for (const words of ["Trees gave the year", "2027-01-26", "it was on 26 January"]) assert.ok(s.read("topics/tide/story.ts").includes(words), words);
  assert.match(s.read("topics/tide/post.ts"), /2027-01-26/);
  const ideas = s.remembered((m) => listOf(m, "2026-12-25").map(asListed));
  assert.deepEqual(ideas, IDEAS.map((i, n) => (n === 1 ? { ...i, decision: "picked", topic: "tide" } : i)));
  assert.match(r.said, /npm run script tide/);
  // Nothing is made up to fill a gap: what is missing is a problem the check names.
  const { problems } = checkScript(story);
  assert.ok(problems.some((p) => /Why did nobody feel it\?.*does not say/.test(p)), problems.join("\n"));
});
test("a carousel started from an idea is a plan or tips, and no source counts as read", async () => {
  const s = shortlist();
  assert.equal(s.run("ideas.ts", "start", "2", "fort").exit, 0);
  const { carousel } = await import(pathToFileURL(join(s.root, "topics/fort/carousel.ts")).href), text = s.read("topics/fort/carousel.ts");
  assert.equal(carousel.title, "The slow fort");
  assert.equal(carousel.type, "itinerary");
  assert.deepEqual(carousel.slides, [{ kind: "cover", alt: "", words: { title: "One fort, three slow days." } }]);
  assert.deepEqual(carousel.facts, [{ backs: [], url: "https://a.example/x", checked: "" }, { backs: [], url: "https://rail.example/times", checked: "2026-12-22" }]);
  for (const words of ["trains run", "A plan by the hour", "How do I get there?", "Indian"]) assert.ok(text.includes(words), words);
  assert.ok(checkCarousel(carousel, "2026-12-25").problems.some((p) => /a\.example.*not a day/.test(p)));
  assert.ok(!s.has("topics/fort/post.ts"), "its caption is in carousel.ts");
});
const WHAT_IF = { title: "No Moon", hook: "What if the Moon vanished?", turn: "The tides would not stop", kind: "whatif", format: "reel", questions: ["Would the tides stop?"], now: { why: "asked every week" }, known: ["The Moon makes most of the tide"], guess: "How far the Earth would tilt",
  scores: { surprise: 2, show: 2, now: 1, fresh: 1 }, sources: [{ claim: "tides", url: "https://nasa.example/tides" }] };
const NEWS = { ...WHAT_IF, title: "The caretaker", hook: "The UN has no leader.", kind: "news", known: undefined, guess: undefined, happened: "2026-12-27", read: "2026-12-28", now: { why: "the vote is stuck", date: "2027-01-05" } };
test("an idea without a place starts a story without a map, and a what if has to say what is a guess", async () => {
  const s = shortlist([WHAT_IF]), r = s.run("ideas.ts", "start", "1", "moon");
  assert.equal(r.exit, 0, r.said);
  const { story } = await import(pathToFileURL(join(s.root, "topics/moon/story.ts")).href), said = s.read("topics/moon/story.ts");
  assert.ok(!("map" in story));
  for (const words of ["The Moon makes most of the tide", "How far the Earth would tilt"]) assert.ok(said.includes(words), words);
  assert.doesNotMatch(said, /undefined|Place:/);
  assert.equal(story.questions.length, 2);
  assert.ok(checkScript(story).problems.some((p) => /guess/.test(p)), "left empty, so the check asks for it");
  assert.deepEqual((await import(pathToFileURL(join(s.root, "topics/moon/post.ts")).href)).post, { caption: "" });
  assert.equal(shortlist([WHAT_IF]).run("ideas.ts", "start", "1", "moon", "reel").exit, 0);
});
test("news started as any kind of post carries the day it must be out by", async () => {
  for (const kind of ["story", "carousel", "reel"]) {
    const s = shortlist([NEWS]), r = s.run("ideas.ts", "start", "1", "un", kind);
    assert.equal(r.exit, 0, r.said);
    assert.equal((await import(pathToFileURL(join(s.root, "topics/un/post.ts")).href)).post.goodUntil, "2027-01-05", kind);
    assert.match(s.read(`topics/un/${kind}.ts`), /2026-12-27.*2026-12-28/s);
    if (kind === "carousel") assert.doesNotMatch(s.read("topics/un/post.ts"), /video|caption:/);
    const none = shortlist([{ ...NEWS, now: { why: "x" } }]), before = none.movedIn(), no = none.run("ideas.ts", "start", "1", "un", kind);
    assert.equal(no.exit, 1);
    assert.match(no.said, /day to post it by/);
    assert.deepEqual(none.all(), before);
  }
});
test("nothing in an idea can become code in the file it starts", async () => {
  const bad = '" + (globalThis.ran = true) + "\u2028globalThis.ran = true;\n*/ ${1} `', say = { ...IDEAS[0], title: bad, place: bad, hook: bad, gives: bad, turn: bad, passport: bad, questions: [bad], now: { why: bad, date: bad }, sources: [{ claim: bad, url: `https://a.example/${bad}` }] };
  for (const kind of ["story", "carousel", "reel"]) {
    const s = shortlist([say]), r = s.run("ideas.ts", "start", "1", "tide", kind);
    assert.equal(r.exit, 0, r.said);
    for (const f of readdirSync(join(s.root, "topics/tide")).filter((f) => f.endsWith(".ts"))) await import(pathToFileURL(join(s.root, "topics/tide", f)).href);
    assert.equal((globalThis as { ran?: boolean }).ran, undefined, kind);
    // The day an official page was read is a day, or nothing is started.
    const wrong = shortlist([{ ...say, official: { url: "https://rail.example", checked: bad } }]), before = wrong.movedIn(), no = wrong.run("ideas.ts", "start", "1", "tide", kind);
    assert.equal(no.exit, 1, no.said);
    assert.match(no.said, /is not a day/);
    assert.deepEqual(wrong.all(), before);
    for (const more of [{ kind: "whatif", known: [bad], guess: bad, place: undefined }, { kind: "news", happened: bad, read: bad, now: { why: bad, date: "2027-01-05" } }]) {
      const k = shortlist([{ ...say, ...more }]), began = k.run("ideas.ts", "start", "1", "tide", kind);
      assert.equal(began.exit, 0, began.said);
      for (const f of readdirSync(join(k.root, "topics/tide")).filter((f) => f.endsWith(".ts"))) await import(pathToFileURL(join(k.root, "topics/tide", f)).href);
      assert.equal((globalThis as { ran?: boolean }).ran, undefined, `${more.kind} as a ${kind}`);
    }
  }
});
test("an idea for a reel is a narrated video unless you say it is from your own clips", async () => {
  const s = shortlist();
  assert.equal(s.run("ideas.ts", "start", "3", "market").exit, 0);
  assert.ok(s.has("topics/market/story.ts"));
  const own = shortlist(), r = own.run("ideas.ts", "start", "3", "market", "reel");
  assert.equal(r.exit, 0, r.said);
  const { reel } = await import(pathToFileURL(join(own.root, "topics/market/reel.ts")).href);
  assert.equal(reel.hook, "Eat here at midnight.");
  assert.equal(reel.place, "Tainan");
  assert.ok(own.has("topics/market/raw"));
});
test("nothing is started from a number that is not there, an idea already started, or over a topic", () => {
  const s = folder({ [LIST]: JSON.stringify([IDEAS[0], { ...IDEAS[1], topic: "wave" }], null, 1), ...topic("coast") }), before = s.movedIn();
  for (const [args, why] of [
    [["9", "tide"], /no idea 9.*2 in/], [["0", "tide"], /no idea 0/], [["1", "tide"], /already.*topics\/wave|wave.*already/], [["2", "coast"], /topics\/coast is already there/],
    [["2", "The Fort"], /small letters/], [["2"], /usage/], [["2", "fort", "video"], /"video" is not a kind/],
  ] as const) {
    const r = s.run("ideas.ts", "start", ...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.match(r.said, why);
    assert.deepEqual(s.all(), before, String(args));
  }
  assert.match(folder().run("ideas.ts", "start", "1", "tide").said, /no shortlist yet/);
});

// ---- filing away ----
const MADE = {
  ...topic("tide"), "topics/tide/voice.json": "{}", "public/tide/voice.mp3": "voice", "review/tide/report.json": "{}",
  "out/tide.mp4": "master", "out/instagram/tide.mp4": "copy", "out/instagram/tide-audio.txt": "card",
  "out/stories/tide/1.png": "still", "out/carousels/tide/1.jpg": "slide", "out/posts/tide/look.html": "page", "out/packs/tide/caption.txt": "words",
  "out/archive/tide-1.mp4": "older", "out/qa/tide-cuts.jpg": "sheet", ".cache/qa-tide.json": "{}",
};
// A topic whose name begins the same way: none of its files are tide's.
const POOLS = {
  ...topic("tide-pools"), "public/tide-pools/voice.mp3": "pools", "out/tide-pools.mp4": "pools", "out/instagram/tide-pools.mp4": "pools",
  "out/archive/tide-pools-1.mp4": "pools", "out/qa/tide-pools-cuts.jpg": "pools",
};

test("everything made for a topic is filed away, and nothing of one with a longer name", () => {
  const s = folder({ ...MADE, ...POOLS });
  const r = s.run("post-topic.ts", "tide");
  assert.equal(r.exit, 0, r.said);
  const all = s.all();
  for (const f of Object.keys(MADE)) assert.ok(!s.has(f), `${f} is still there`);
  for (const [f, body] of Object.entries(POOLS)) assert.equal(all[f], body, f);
  const filed = Object.entries(all).filter(([f]) => f.startsWith("posted/tide/") && f !== "posted/tide/filed.json").map(([, body]) => body);
  assert.deepEqual(filed.sort(), Object.values(MADE).sort());
  assert.equal(all["posted/tide/out/tide.mp4"], "master");
  const list = s.read("src/topics.generated.ts");
  assert.match(list, /topics\/tide-pools\/story/);
  assert.doesNotMatch(list, /topics\/tide\//);
});

test("a carousel and a reel are filed away too", () => {
  for (const file of ["carousel.ts", "reel.ts"]) {
    const s = folder({ [`topics/coast/${file}`]: "x", "out/carousels/coast/1.jpg": "slide" });
    assert.equal(s.run("post-topic.ts", "coast").exit, 0);
    assert.equal(s.read(`posted/coast/topic/${file}`), "x");
    assert.ok(!s.has("out/carousels/coast"));
  }
});

test("bringing it back leaves every file as it was", () => {
  const baseline = JSON.stringify({ "tide@1": "a", "tide-pools@1": "b" }, null, 1);
  const s = folder({ ...MADE, ...POOLS, ".cache/regress/baseline.json": baseline }), before = s.all();
  s.run("post-topic.ts", "tide");
  assert.deepEqual(JSON.parse(s.read(".cache/regress/baseline.json")), { "tide-pools@1": "b" });
  writeFileSync(join(s.root, "posted/tide/.DS_Store"), "Finder's");
  const r = s.run("post-topic.ts", "tide", "back");
  assert.equal(r.exit, 0, r.said);
  assert.deepEqual(JSON.parse(s.read(".cache/regress/baseline.json")), JSON.parse(baseline));
  const { ".cache/regress/baseline.json": _, ...now } = s.all(), { ".cache/regress/baseline.json": __, ...then } = before;
  assert.deepEqual(now, then);
  assert.ok(!s.has("posted/tide"));
  assert.match(s.read("src/topics.generated.ts"), /topics\/tide\/story/);
});

test("it is not brought back over something, nor out from under files added since", () => {
  const s = folder(MADE);
  s.run("post-topic.ts", "tide");
  mkdirSync(join(s.root, "topics/tide"));
  writeFileSync(join(s.root, "topics/tide/reel.ts"), "a new one");
  const over = s.run("post-topic.ts", "tide", "back");
  assert.equal(over.exit, 1);
  assert.match(over.said, /topics\/tide is already there/);
  rmSync(join(s.root, "topics/tide"), { recursive: true });
  writeFileSync(join(s.root, "posted/tide/notes.txt"), "mine");
  const extra = s.run("post-topic.ts", "tide", "back");
  assert.equal(extra.exit, 1);
  assert.match(extra.said, /posted\/tide\/notes\.txt/);
  assert.equal(s.read("posted/tide/notes.txt"), "mine");
  assert.ok(s.has("posted/tide/topic/story.ts"));
});

test("what was deleted from posted/ is named when the rest comes back", () => {
  const s = folder(MADE);
  s.run("post-topic.ts", "tide");
  rmSync(join(s.root, "posted/tide/out/tide.mp4"));
  const r = s.run("post-topic.ts", "tide", "back");
  assert.equal(r.exit, 0, r.said);
  assert.match(r.said, /not in posted\/tide any more: out\/tide\.mp4/);
  assert.ok(s.has("topics/tide/story.ts") && !s.has("out/tide.mp4"));
});

test("a record from when posts were sent from here stops nothing, and is left alone", () => {
  const record = JSON.stringify({ yt: { at: "2999-01-01T10:00:00Z", done: false } });
  for (const [script, ...args] of [["post-topic.ts", "tide"], ["rename-topic.ts", "tide", "low-water"]]) {
    const s = folder({ ...MADE, "posts/tide.json": record }), r = s.run(script, ...args);
    assert.equal(r.exit, 0, r.said);
    assert.equal(s.read("posts/tide.json"), record);
  }
});

test("a topic another one uses files from stays, and the other is named", () => {
  for (const line of ['import land from "../tide/map.json";', "staticFile('tide/photos/pier.jpg')"]) {
    const s = folder({ ...MADE, "topics/coast/story.ts": STORY, "topics/coast/scenes.tsx": line });
    const r = s.run("post-topic.ts", "tide");
    assert.equal(r.exit, 1);
    assert.match(r.said, /topics\/coast\/scenes\.tsx/);
    assert.ok(s.has("topics/tide/story.ts"));
  }
});

test("a move that fails puts back what had already moved", () => {
  const s = folder(MADE), before = s.all();
  chmodSync(join(s.root, "out/qa"), 0o555);
  const r = s.run("post-topic.ts", "tide");
  chmodSync(join(s.root, "out/qa"), 0o755);
  assert.equal(r.exit, 1);
  assert.match(r.said, /nothing was moved/);
  assert.deepEqual(s.all(), before);
  assert.equal(s.run("post-topic.ts", "tide").exit, 0, "and it can be tried again");
});

test("what can't be filed away or brought back says why", () => {
  const s = folder({ ...topic("tide"), "posted/tide/topic/story.ts": "", "topics/empty/notes.txt": "", "posted/old/topic/reel.ts": "" }), before = s.all();
  for (const [args, why] of [
    [["nowhere"], /no topics\/nowhere/], [["empty"], /no reel\.ts, story\.ts or carousel\.ts/], [["tide"], /posted\/tide is already there/],
    [["../src"], /small letters, numbers and dashes/], [["_template"], /small letters, numbers and dashes/], [["tide", "bakc"], /usage/], [[], /usage/],
    [["nowhere", "back"], /no posted\/nowhere/], [["old", "back"], /no record of where its files were/],
  ] as const) {
    const r = s.run("post-topic.ts", ...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.match(r.said, why);
  }
  assert.deepEqual(s.all(), before);
});

// ---- renaming ----
test("renaming takes everything made for a topic along, and nothing of one with a longer name", () => {
  const s = folder({ ...MADE, ...POOLS, ".cache/regress/baseline.json": JSON.stringify({ "tide@1": "a", "tide-pools@1": "b" }) });
  const before = s.all(), r = s.run("rename-topic.ts", "tide", "low-water");
  assert.equal(r.exit, 0, r.said);
  const after = s.all(), named = (f: string) => f.replace(/(^|\/)(qa-)?tide(?=[/.]|-(audio|1|cuts))/, "$1$2low-water");
  for (const f of Object.keys(POOLS)) assert.equal(after[f], before[f], f);
  for (const f of Object.keys(MADE)) {
    assert.ok(!s.has(f), `${f} is still there`);
    assert.equal(after[named(f)], f === "topics/tide/story.ts" ? STORY.replace("tide", "low-water") : before[f], named(f));
  }
  assert.equal(Object.keys(after).length, Object.keys(before).length);
  assert.deepEqual(JSON.parse(after[".cache/regress/baseline.json"]), { "low-water@1": "a", "tide-pools@1": "b" });
  const list = s.read("src/topics.generated.ts");
  assert.match(list, /topics\/low-water\/story/);
  assert.doesNotMatch(list, /topics\/tide\//);
});

test("a reel, a story and a carousel each say their new name, and are then found by it", () => {
  for (const [kind, file] of [["reel", "reel.ts"], ["story", "story.ts"], ["carousel", "carousel.ts"]] as const) {
    const s = folder();
    s.run("new-topic.ts", "tide", kind);
    const before = s.read(`topics/tide/${file}`), r = s.run("rename-topic.ts", "tide", "low-water");
    assert.equal(r.exit, 0, r.said);
    assert.equal(s.read(`topics/low-water/${file}`), before.replace('slug: "tide"', 'slug: "low-water"'));
  }
  const s = folder();
  s.run("new-topic.ts", "tide", "carousel");
  s.run("rename-topic.ts", "tide", "low-water");
  assert.match(s.run("carousel.ts", "low-water", "check").said, /the first slide is not the cover/); // checked, not turned away for its name
});

test("the name is changed where it is the post's name, and left where it is a word", () => {
  const slides = (n: string) => `import land from "../../topics/${n}/map.json";\nconst W = 1080, SLUG = "${n}";\nexport const Slide = () => <><Photo slug="${n}" name="tide" /><Photo slug={'${n}'} name="a" /><Img src={staticFile("${n}/photos/tide.jpg")} /><p>tide/ebb "the tide/s"</p></>;\n`;
  const words = (n: string) => `export const carousel = { slug: '${n}', title: "tide", slides: [{ words: { a: "The tide", b: "tide" } }] };\n`;
  const s = folder({ "topics/tide/carousel.ts": words("tide"), "topics/tide/slides.tsx": slides("tide") });
  assert.equal(s.run("rename-topic.ts", "tide", "low-water").exit, 0);
  assert.equal(s.read("topics/low-water/carousel.ts"), words("low-water"));
  assert.equal(s.read("topics/low-water/slides.tsx"), slides("low-water"));
});

test("another topic that uses its files follows, and is named", () => {
  const line = (n: string) => `import land from "../${n}/map.json"; staticFile('${n}/photos/pier.jpg'); staticFile("tide-pools/a.jpg"); const name = "tide";`;
  const s = folder({ ...MADE, ...POOLS, "topics/coast/story.ts": STORY.replace("tide", "coast"), "topics/coast/scenes.tsx": line("tide") });
  const r = s.run("rename-topic.ts", "tide", "low-water");
  assert.equal(r.exit, 0, r.said);
  assert.equal(s.read("topics/coast/scenes.tsx"), line("low-water"));
  assert.match(r.said, /topics\/coast\/scenes\.tsx/);
});

test("the place that sorts new footage into a topic follows it", () => {
  const places = [{ slug: "tide", lat: 1, lon: 2, radiusM: 150 }, { slug: "tide-pools", lat: 3, lon: 4, radiusM: 150 }];
  const s = folder({ ...topic("tide"), "places.json": JSON.stringify(places) });
  s.run("rename-topic.ts", "tide", "low-water");
  assert.deepEqual(JSON.parse(s.read("places.json")), [{ ...places[0], slug: "low-water" }, places[1]]);
});

test("its results and the idea it came from follow it", () => {
  const reading = (post: string, views: number) => ({ post, where: "insta", kind: "story", format: "story", posted: "2026-10-01", read: "2026-10-10", views });
  const results = (n: string) => [reading(n, 1), reading("tide-pools", 2)], ideas = (n: string) => [{ ...IDEAS[0], title: "tide", decision: "picked", topic: n }];
  const s = folder({ ...topic("tide"), "results.json": JSON.stringify(results("tide")), "ideas/2026-09-01/shortlist.json": JSON.stringify(ideas("tide")) });
  assert.equal(s.run("rename-topic.ts", "tide", "low-water").exit, 0);
  assert.deepEqual(s.remembered((m) => m.results()), results("low-water"));
  assert.deepEqual(s.remembered((m) => listOf(m, "2026-09-01").map(asListed)), ideas("low-water"));
});

test("a finished post is still newer than what it was made from after a rename", () => {
  const user = { "topics/coast/story.ts": STORY.replace("tide", "coast"), "topics/coast/scenes.tsx": 'staticFile("tide/photos/pier.jpg");' };
  const s = folder({ ...MADE, ...user }), files = ["topics/tide/story.ts", "topics/coast/scenes.tsx"];
  const when = new Date("2026-10-01T10:00:00Z"), at = (f: string) => statSync(join(s.root, f)).mtimeMs;
  for (const f of files) utimesSync(join(s.root, f), when, when);
  assert.equal(s.run("rename-topic.ts", "tide", "low-water").exit, 0);
  assert.match(s.read("topics/low-water/story.ts") + s.read(files[1]), /slug: "low-water"[^]*low-water\/photos/);
  assert.deepEqual([at("topics/low-water/story.ts"), at(files[1])], [when.getTime(), when.getTime()]);
});

test("a file made again with nothing new in it keeps its date", () => {
  const file = join(folder({ "map.json": "[1]\n" }).root, "map.json"), when = new Date("2026-10-01T10:00:00Z"), at = () => statSync(file).mtimeMs;
  utimesSync(file, when, when);
  writeChanged(file, "[1]\n");
  assert.equal(at(), when.getTime());
  writeChanged(file, "[2]\n");
  assert.ok(at() > when.getTime());
});

test("made files that still say the old name are listed", () => {
  const s = folder({ ...MADE, "out/stories/tide/photos.html": "<code>npm run photos tide take 7</code>", "out/posts/tide/look.html": "<title>tide: ready to post?</title>", "out/stories/tide/credits.txt": "A tide pool. The tide" });
  const { said } = s.run("rename-topic.ts", "tide", "low-water");
  assert.match(said, /out\/stories\/low-water\/photos\.html/);
  assert.match(said, /out\/posts\/low-water\/look\.html/);
  assert.doesNotMatch(said, /credits\.txt/);
});

test("nothing is renamed onto something, or to a wrong name", () => {
  for (const [files, args, why] of [
    [{}, ["tide", "tide-pools"], /topics\/tide-pools is already there/],
    [{ "posted/coast/topic/reel.ts": "" }, ["tide", "coast"], /coast was filed away/],
    [{ "posted/coast/topic/reel.ts": "" }, ["coast", "cliffs"], /coast was filed away.*npm run post-topic coast back/s],
    [{ "out/stories/coast/1.png": "old" }, ["tide", "coast"], /out\/stories\/coast is already there/],
    [{ "out/packs/coast/caption.txt": "old" }, ["tide", "coast"], /out\/packs\/coast is already there/],
    [{ "results.json": '[{"post":"coast","where":"insta","kind":"tip","format":"reel","posted":"2026-10-01","read":"2026-10-10","views":1}]' }, ["tide", "coast"], /already results.*coast/],
    [{ ".cache/designs/coast/1/about.json": "old" }, ["tide", "coast"], /\.cache\/designs\/coast is already there/],
    [{ ".cache/wizard/coast/searches.json": "old" }, ["tide", "coast"], /\.cache\/wizard\/coast is already there/],
    [{ "out/instagram/coast.mp4": "old" }, ["tide", "coast"], /out\/instagram\/coast\.mp4/],
    [{ "out/qa/coast-text.jpg": "old" }, ["tide", "coast"], /out\/qa\/coast-text\.jpg/], // would pass for its own
    [{ ...topic("coast-1"), }, ["tide", "coast"], /out\/archive\/coast-1\.mp4/], // would pass for coast-1's
    [{}, ["nowhere", "coast"], /no topics\/nowhere/], [{}, ["tide", "Low Water"], /small letters, numbers and dashes/], [{}, ["../src", "coast"], /small letters, numbers and dashes/],
    [{}, ["_template", "coast"], /small letters, numbers and dashes/], [{}, ["tide"], /usage/], [{}, ["tide", "low", "water"], /usage/], [{}, [], /usage/],
  ] as [Record<string, string>, string[], RegExp][]) {
    const s = folder({ ...MADE, ...POOLS, ...files }), before = "results.json" in files ? s.movedIn() : s.all();
    const r = s.run("rename-topic.ts", ...args);
    assert.equal(r.exit, 1, `${args}: ${r.said}`);
    assert.match(r.said, why);
    assert.deepEqual(s.all(), before);
  }
});

test("a rename that fails halfway leaves every file as it was", () => {
  const s = folder({ ...MADE, "topics/coast/story.ts": STORY, "topics/coast/scenes.tsx": 'import land from "../tide/map.json";', "places.json": '[{"slug":"tide"}]' }), before = s.all();
  chmodSync(join(s.root, "out/qa"), 0o555);
  const r = s.run("rename-topic.ts", "tide", "low-water");
  chmodSync(join(s.root, "out/qa"), 0o755);
  assert.equal(r.exit, 1);
  assert.deepEqual(s.all(), before);
});

test("the lists of posts are right after a move that fails halfway, and one that fails at its very end", () => {
  const files = { ...MADE, ...POOLS, ".cache/regress/baseline.json": JSON.stringify({ "tide@1": "a" }) }, baseline = ".cache/regress/baseline.json";
  for (const [shut, open, script, ...args] of [["out/qa", 0o755, "rename-topic.ts", "tide", "low-water"], ["out/qa", 0o755, "post-topic.ts", "tide"], [baseline, 0o644, "post-topic.ts", "tide"]] as [string, number, string, ...string[]][]) {
    const s = folder(files);
    assert.equal(s.run("topics.ts").exit, 0);
    chmodSync(join(s.root, shut), shut === baseline ? 0o444 : 0o555);
    const r = s.run(script, ...args); // which checks the lists
    chmodSync(join(s.root, shut), open);
    assert.equal(r.exit, 1, r.said);
    assert.equal(s.read(LISTS[0]).includes("topics/tide/"), s.has("topics/tide"), `${script} with ${shut} shut`);
  }
  const s = folder(files);
  s.run("post-topic.ts", "tide");
  chmodSync(join(s.root, baseline), 0o444);
  const r = s.run("post-topic.ts", "tide", "back");
  assert.equal(r.exit, 1, r.said);
  assert.match(s.read(LISTS[1]), /topics\/tide\/scenes/);
});
test("a list that can't be written takes the other one with it", () => {
  const s = folder({ ...MADE });
  assert.equal(s.run("topics.ts").exit, 0);
  chmodSync(join(s.root, LISTS[1]), 0o444);
  const r = s.run("rename-topic.ts", "tide", "low-water");
  assert.equal(r.exit, 1, r.said);
  for (const f of LISTS) assert.ok(!s.has(f), f);
  assert.equal(s.run("topics.ts").exit, 0);
  assert.match(s.read(LISTS[0]), /topics\/low-water\//);
});

test("renaming there and back leaves every file as it was", () => {
  const s = folder({ ...MADE, ...POOLS }), before = s.all();
  s.run("rename-topic.ts", "tide", "low-water");
  assert.equal(s.run("rename-topic.ts", "low-water", "tide").exit, 0);
  assert.deepEqual(s.all(), before);
});

// ---- what the pages keep of a post ----
const settings = { map: { west: 1 }, sound: null }, photosFile = '[{"id":"tide/a"}]';
const scene = (n: string) => `import land from "../../topics/${n}/map.json";\nexport const Scene = () => <><Photo slug="${n}" name="tide" /><Img src={staticFile("${n}/photos/a.jpg")} /></>;\n`;
const about = (code: string, photos: string | null) => JSON.stringify({ made: "2026-12-29", why: "first", print: versionOf(JSON.stringify([code, settings, photos])) }, null, 1);
const KEPT = {
  ".cache/designs/tide/1/scenes.tsx": scene("tide"), ".cache/designs/tide/1/settings.json": JSON.stringify(settings, null, 1), ".cache/designs/tide/1/photos.json": photosFile, ".cache/designs/tide/1/about.json": about(scene("tide"), photosFile),
  ".cache/designs/tide/2/scenes.tsx": scene("tide"), ".cache/designs/tide/2/settings.json": JSON.stringify(settings, null, 1), ".cache/designs/tide/2/about.json": about(scene("tide"), null), ".cache/designs/tide/drawn.json": "{}",
  ".cache/wizard/tide/searches.json": '{"1":["a tide pool"]}',
};
const KEPT_POOLS = { ".cache/designs/tide-pools/1/scenes.tsx": scene("tide-pools"), ".cache/wizard/tide-pools/searches.json": "{}" };
test("every kept design and the photo searches get the new name, and a design still is the one it was", () => {
  const s = folder({ ...MADE, ...KEPT, ...KEPT_POOLS }), before = s.all(), r = s.run("rename-topic.ts", "tide", "low-water");
  assert.equal(r.exit, 0, r.said);
  const now = s.all(), at = (f: string) => now[f.replace("/tide/", "/low-water/")];
  for (const f of Object.keys(KEPT)) assert.ok(!s.has(f), `${f} is still there`);
  for (const n of [1, 2]) assert.equal(at(`.cache/designs/tide/${n}/scenes.tsx`), scene("low-water"));
  assert.equal(at(".cache/designs/tide/1/about.json"), about(scene("low-water"), photosFile));
  assert.equal(at(".cache/designs/tide/2/about.json"), about(scene("low-water"), null));
  for (const f of ["designs/tide/1/settings.json", "designs/tide/1/photos.json", "designs/tide/drawn.json", "wizard/tide/searches.json"]) assert.equal(at(`.cache/${f}`), before[`.cache/${f}`], f);
  for (const [f, body] of Object.entries(KEPT_POOLS)) assert.equal(now[f], body, f);
  assert.equal(s.run("rename-topic.ts", "low-water", "tide").exit, 0);
  assert.deepEqual(s.all(), before);
});
test("they stay where and as they were when a move fails, before theirs or at it", () => {
  for (const shut of ["out/qa", ".cache/designs", ".cache/wizard"]) for (const [script, ...args] of [["rename-topic.ts", "tide", "low-water"], ["post-topic.ts", "tide"]]) {
    const s = folder({ ...MADE, ...KEPT }), before = s.all();
    chmodSync(join(s.root, shut), 0o555);
    const r = s.run(script, ...args);
    chmodSync(join(s.root, shut), 0o755);
    assert.equal(r.exit, 1, `${script} ${shut}: ${r.said}`);
    assert.match(r.said, /nothing was moved/);
    assert.deepEqual(s.all(), before, `${script} ${shut}`);
  }
});
test("they are filed away with the post, and come back with it", () => {
  const s = folder({ ...MADE, ...KEPT, ...KEPT_POOLS }), before = s.all();
  assert.equal(s.run("post-topic.ts", "tide").exit, 0);
  for (const f of Object.keys(KEPT)) assert.ok(!s.has(f), `${f} is still there`);
  assert.equal(s.read("posted/tide/cache/designs/2/scenes.tsx"), scene("tide"));
  assert.equal(s.read("posted/tide/cache/wizard/searches.json"), KEPT[".cache/wizard/tide/searches.json"]);
  for (const [f, body] of Object.entries(KEPT_POOLS)) assert.equal(s.read(f), body, f);
  assert.equal(s.run("post-topic.ts", "tide", "back").exit, 0);
  assert.deepEqual(s.all(), before);
});

// ---- what is remembered of a post ----
const REMEMBERED = (m: Memory) => {
  const [id] = m.addIdeas([IDEAS[0] as never], { list: "2026-12-25", from: "list" });
  m.keepPost({ slug: "tide", idea: id, started: "2026-12-26" });
  m.approve("tide", "words", "abc", new Date());
  m.addPosted({ post: "tide", where: "insta", day: "2026-12-27" });
};
test("a rename that fails halfway leaves what is remembered as it was", () => {
  const s = folder(MADE);
  s.remembered(REMEMBERED);
  const before = s.movedIn();
  chmodSync(join(s.root, "out/qa"), 0o555);
  const r = s.run("rename-topic.ts", "tide", "low-water");
  chmodSync(join(s.root, "out/qa"), 0o755);
  assert.equal(r.exit, 1);
  assert.deepEqual(s.all(), before);
  assert.equal(s.run("rename-topic.ts", "tide", "low-water").exit, 0);
  assert.deepEqual(s.remembered((m) => [m.post("tide"), m.ideas()[0].posts, m.approval("low-water", "words")?.print, m.posted()[0].post]), [undefined, ["low-water"], "abc", "low-water"]);
});
test("a rename killed at any of its steps is put right by the next one, and nothing of the post is lost", () => {
  const base = folder(MADE);
  base.remembered(REMEMBERED);
  base.movedIn();
  writeFileSync(join(base.root, "kill.cjs"), `const fs = require("node:fs"), was = fs.renameSync, rm = fs.rmSync; let n = 0; const step = (f) => (...a) => { if (++n === Number(process.env.KILL_AT)) process.kill(process.pid, "SIGKILL"); return f(...a); }; fs.renameSync = step(was); fs.rmSync = step(rm); require("node:module").syncBuiltinESMExports();`);
  const start = () => { // each from the same files, dates and rows
    const s = folder();
    cpSync(base.root, s.root, { recursive: true, preserveTimestamps: true });
    return s;
  };
  const clean = start(), names = (m: Memory) => [m.post("tide"), m.ideas()[0].posts, m.approval("low-water", "words")?.print, m.posted()[0].post];
  assert.equal(clean.run("rename-topic.ts", "tide", "low-water").exit, 0);
  const good = clean.all(), then = [undefined, ["low-water"], "abc", "low-water"];
  let killed = 0, half = 0, whole = 0;
  for (let at = 1; ; at++) {
    const s = start(), r = spawnSync(process.execPath, ["--require", join(s.root, "kill.cjs"), "--import", pathToFileURL(join(repo, "node_modules/tsx/dist/loader.mjs")).href, join(repo, "scripts/rename-topic.ts"), "tide", "low-water"], { cwd: s.root, encoding: "utf8", env: { ...process.env, KILL_AT: String(at), NODE_PATH: join(repo, "node_modules") } });
    if (r.status === 0) break; // it has fewer steps than that
    assert.equal(r.signal, "SIGKILL", r.stderr);
    killed++;
    if (existsSync(join(s.root, "topics/tide")) || existsSync(join(s.root, ".cache/renaming.json"))) {
      const again = s.run("rename-topic.ts", "tide", "low-water");
      assert.equal(again.exit, 0, `killed at ${at}: ${again.said}`);
      if (/cut off half way/.test(again.said)) half++;
      if (/cut off at its end/.test(again.said)) whole++;
    }
    assert.deepEqual(s.remembered(names), then, `killed at ${at}`);
    assert.deepEqual(Object.fromEntries(Object.entries(s.all()).filter(([f]) => !f.endsWith(".part"))), good, `killed at ${at}`);
  }
  assert.ok(killed > 5 && half > 0 && whole > 0, `${killed} killed, ${half} half way, ${whole} at the end`);
});
test("what was changed by hand after a cut-off rename stays, and what can't be put right is said", () => {
  const s = folder(MADE), file = join(s.root, "topics/tide/story.ts"), note = join(s.root, ".cache/renaming.json");
  mkdirSync(dirname(note), { recursive: true });
  const cut = (more: object) => writeFileSync(note, JSON.stringify({ old: "tide", name: "low-water", moves: [["topics/tide", "topics/low-water"]], edits: [["topics/tide/story.ts", "before", "after"]], ...more }));
  cut({});
  const mine = readFileSync(file, "utf8");
  s.run("rename-topic.ts", "tide", "tide-two");
  assert.equal(readFileSync(join(s.root, "topics/tide-two/story.ts"), "utf8"), mine.replaceAll('"tide"', '"tide-two"'));
  cut({ moves: [["topics/gone", "topics/gone-too"]] });
  const r = s.run("rename-topic.ts", "tide-two", "tide");
  assert.equal(r.exit, 1);
  assert.match(r.said, /can't be put right by itself[^]*topics\/gone and topics\/gone-too/);
  assert.ok(s.has("topics/tide-two") && existsSync(note));
});
test("a post that is being recorded in a Terminal is not renamed or filed away", async () => {
  for (const [script, ...args] of [["rename-topic.ts", "tide", "low-water"], ["post-topic.ts", "tide"]]) {
    const s = folder(MADE);
    writeFileSync(join(s.root, "record.ts"), `import { recordAlone } from ${JSON.stringify(join(repo, "scripts/wizard/takes"))};\nrecordAlone(".", "tide"); console.log("records"); process.stdin.on("end", () => process.exit(0)).resume();`);
    const child = spawn(join(repo, "node_modules/.bin/tsx"), ["record.ts"], { cwd: s.root, stdio: ["pipe", "pipe", "inherit"] }), ended = new Promise((ok) => child.on("close", ok));
    await new Promise((ok) => child.stdout.once("data", ok)); // it holds the post now
    const r = s.run(script, ...args);
    assert.equal(r.exit, 1);
    assert.match(r.said, /a recording of tide is still running/);
    assert.ok(s.has("topics/tide"));
    child.stdin.end();
    await ended;
    assert.equal(s.run(script, ...args).exit, 0);
  }
});
test("a post something is being made for is not renamed or filed away; once that ended it is", () => {
  for (const [script, ...args] of [["rename-topic.ts", "tide", "low-water"], ["post-topic.ts", "tide"]]) {
    const s = folder(MADE), id = s.remembered((m) => m.addJob({ kind: "run", what: "Drawing the pictures", slug: "tide" }, new Date())), before = s.movedIn(), r = s.run(script, ...args);
    assert.equal(r.exit, 1);
    assert.match(r.said, /tide is being worked on: Drawing the pictures/);
    assert.deepEqual(s.all(), before);
    s.remembered((m) => m.changeJob(id, { state: "done" }));
    assert.equal(s.run(script, ...args).exit, 0);
  }
});
test("a post a connected app is working on is not renamed or filed away; once it is done it is", () => {
  for (const [script, ...args] of [["rename-topic.ts", "tide", "low-water"], ["post-topic.ts", "tide"]]) {
    const s = folder(MADE); // this test's own process stands for the app: it is running
    s.remembered((m) => m.useFor("tide", "npm run map tide"));
    const before = s.movedIn(), r = s.run(script, ...args);
    assert.equal(r.exit, 1);
    assert.match(r.said, /a connected app is working on tide: npm run map tide/);
    assert.deepEqual(s.all(), before);
    s.remembered((m) => m.doneWith());
    assert.equal(s.run(script, ...args).exit, 0);
  }
});
test("a post started by a command is remembered with its idea, and one that is refused leaves no database", () => {
  const s = folder(topic("coast"));
  assert.equal(s.run("new-topic.ts", "coast", "story").exit, 1);
  assert.ok(!s.has(DB));
  assert.equal(s.run("new-topic.ts", "tide", "story").exit, 0);
  assert.equal(s.remembered((m) => m.post("tide")?.idea), undefined);
  assert.ok(s.remembered((m) => m.post("tide")));
  const from = shortlist();
  assert.equal(from.run("ideas.ts", "start", "1", "wave").exit, 0);
  assert.equal(from.remembered((m) => m.idea(m.post("wave")!.idea!)!.idea.title), IDEAS[1].title);
});
