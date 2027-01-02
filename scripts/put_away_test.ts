// Archiving, restoring and deleting a post through the real server: all of that post goes, nothing of another, and whatever stops it leaves
// everything as it was.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Story } from "../src/story/schema";
import { appServer } from "./app";
import { ITS_FOLDER } from "./assistant";
import { deletePost } from "./filing";
import type { Idea } from "./idea-rules";
import { Files, versionOf } from "./mcp-files";
import type { Reading } from "./result-rules";
import { setUp } from "./wizard/testing";

const servers: ReturnType<typeof appServer>[] = [];
after(() => servers.forEach((s) => s.close()));
const storyOf = (slug: string, more: Partial<Story> = {}) => `import type { Story } from "../../src/story/schema";\nexport const story: Story = ${JSON.stringify({ slug, title: `The ${slug}`, voice: { id: "abc", name: "Talia" }, lines: [{ caption: "One night the sea came in." }, { caption: "It stood high by morning." }], sources: [], ...more }, null, 1)};\n`;
// A post with everything that can be made for one.
const made = (slug: string, more: Partial<Story> = {}) => ({
  [`topics/${slug}/story.ts`]: storyOf(slug, more), [`topics/${slug}/voice.json`]: "{}", [`topics/${slug}/takes/paid-1.json`]: "{}", [`public/${slug}/voice.mp3`]: slug, [`review/${slug}/report.json`]: "{}",
  [`out/${slug}.mp4`]: slug, [`out/instagram/${slug}.mp4`]: slug, [`out/stories/${slug}/1.png`]: slug, [`out/packs/${slug}/steps.html`]: slug, [`out/archive/${slug}-1.mp4`]: slug, [`out/qa/${slug}-cuts.jpg`]: slug,
  [`.cache/qa-${slug}.json`]: "{}", [`.cache/wizard/${slug}/found.json`]: "{}", [`.cache/designs/${slug}/1.json`]: "{}", [`.cache/photos/${slug}.json`]: "{}", [`.cache/mcp/${slug}/was.ts`]: "x",
});
const LISTS = ["src/topics.generated.ts", "src/designs.generated.ts"].map((f) => (existsSync(f) ? readFileSync(f, "utf8") : undefined));
const world = async () => {
  const w = setUp(), server = appServer(w.root, () => w.ctx.now, { memory: w.memory, runner: w.ctx.runner, connected: async () => "ready" });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, page = async (path = "/") => (await fetch(at + path)).text();
  const secret = /name="jauntcut" content="([^"]+)"/.exec(await page())![1];
  const press = async (name: string, given: object, headers: Record<string, string> = {}) => {
    const r = await fetch(`${at}/do/post/${name}`, { method: "POST", headers: { origin: at, "content-type": "application/json", "x-jauntcut": secret, ...headers }, body: JSON.stringify(given) });
    return { status: r.status, ...((await r.json()) as { go?: string; say?: string; why?: string }) };
  };
  const files = () => Object.fromEntries(readdirSync(w.root, { recursive: true, withFileTypes: true }).filter((d) => d.isFile() && !d.name.startsWith("jauntcut.db")).map((d) => { const f = join(d.parentPath, d.name); return [f.slice(w.root.length + 1), readFileSync(f, "utf8")]; }).sort());
  const idea = (title: string) => w.memory.addIdeas([{ title, kind: "story", hook: title, turn: "t", questions: [], sources: [], now: { why: "w" } } as unknown as Idea], { list: "2026-12-30", from: "list" })[0];
  return { ...w, page, press, files, idea };
};
type World = Awaited<ReturnType<typeof world>>;
const all = (w: World) => JSON.stringify(["ideas", "posts", "posted", "approvals", "nosource", "jobs", "results", "series"].map((t) => w.memory.db.prepare(`select * from ${t}`).all()));
// Two posts whose names begin alike, and everything remembered of both.
const two = async () => {
  const w = await world(), day = new Date("2026-12-30T12:00:00Z"), ideas = { tide: w.idea("The tide"), "tide-pools": w.idea("The pools") };
  w.put({ ...made("tide"), ...made("tide-pools"), ".cache/regress/baseline.json": JSON.stringify({ "tide@1": "a", "tide-pools@1": "b" }) });
  for (const slug of ["tide", "tide-pools"] as const) {
    w.memory.keepPost({ slug, idea: ideas[slug], look: "drawn", started: "2026-12-30" });
    w.memory.approve(slug, "words", "x", day);
    w.memory.keepNoSource(slug, [{ text: "One night.", why: "a feeling" }]);
    w.memory.changeJob(w.memory.addJob({ kind: "words", what: `Write ${slug}`, slug, input: { secret: slug } }, day), { state: "done", settled: true });
  }
  return { ...w, ideas };
};
const mineOf = (files: Record<string, string>) => Object.keys(files).filter((f) => /(^|\/|qa-)tide([./-](?!pools)|$)/.test(f));
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));

test("a post that is deleted is gone with all that was made for it, and another with a longer name keeps everything", async () => {
  const w = await two(), before = w.files();
  assert.equal(mineOf(before).length, 16, "the test sees every file of it");
  assert.deepEqual(await w.press("delete", { slug: "tide" }), { status: 200, go: "/" });
  const now = w.files(), { ".cache/regress/baseline.json": frames, ...rest } = now;
  assert.deepEqual(mineOf(now), []);
  assert.deepEqual(rest, Object.fromEntries(Object.entries(before).filter(([f]) => !mineOf(before).includes(f) && f !== ".cache/regress/baseline.json")));
  assert.deepEqual(JSON.parse(frames), { "tide-pools@1": "b" });
  assert.deepEqual([w.memory.knows("tide"), w.memory.knows("tide-pools")], [false, true]);
  assert.deepEqual([w.memory.idea(w.ideas.tide)!.state, w.memory.idea(w.ideas["tide-pools"])!.state], ["suggested", "made"], "its idea is free again");
  assert.doesNotMatch(all(w), /Write tide"|"secret\\*":\\*"tide\\*"/);
  assert.match(all(w), /Write tide-pools/);
  assert.equal(w.memory.jobs().length, 2, "no later job gets its number");
  assert.doesNotMatch(await w.page(), /href="\/post\/tide"/);
});
test("archived, a post is listed by its title, and restored every file and all that is remembered is as it was", async () => {
  const w = await two(), before = w.files(), known = all(w);
  assert.deepEqual(await w.press("archive", { slug: "tide" }), { status: 200, go: "/", say: "Archived. You find it at the end of this page" });
  assert.deepEqual(mineOf(w.files()).filter((f) => !f.startsWith("posted/tide/")), [".cache/mcp/tide/was.ts", ".cache/photos/tide.json"]);
  const html = await w.page();
  assert.match(html, /<summary>Archived posts \(1\)<\/summary><ul class="rows ask"><li><b>The tide<\/b>/);
  assert.match(html, /Delete “The tide”\? This deletes its text, pictures, paid recordings and video\./);
  assert.doesNotMatch(html, /href="\/post\/tide"/);
  assert.equal((await w.press("restore", { slug: "tide" })).status, 200);
  const { ".cache/regress/baseline.json": a, ...now } = w.files(), { ".cache/regress/baseline.json": b, ...then } = before;
  assert.deepEqual([now, JSON.parse(a), all(w)], [then, { ...JSON.parse(b) }, known]);
});
test("an archived post is deleted from there, and only that one", async () => {
  const w = await two();
  await w.press("archive", { slug: "tide" });
  const pools = Object.entries(w.files()).filter(([f]) => !mineOf({ [f]: "" }).length);
  refused(await w.press("delete", { slug: "tide" }), /archived or deleted/); // the page was older than that
  refused(await w.press("delete", { slug: "tide-pools", filed: true }), /restored or deleted/);
  assert.equal((await w.press("delete", { slug: "tide", filed: true })).status, 200);
  assert.deepEqual([Object.entries(w.files()), w.memory.knows("tide")], [pools, false]);
});
test("nothing is put away while something works on it, or while another post needs its files", async () => {
  for (const why of ["job", "elsewhere", "used"] as const) {
    const w = await two();
    if (why === "job") w.memory.addJob({ kind: "words", what: "Write", slug: "tide", input: {} }, new Date());
    if (why === "elsewhere") w.memory.usedBy = (slug) => (slug === "tide" ? { what: "npm run voice tide" } : undefined);
    if (why === "used") w.put({ "topics/tide-pools/scenes.tsx": 'import map from "../tide/map.json";' });
    const before = w.files(), known = all(w), says = { job: /still working on this post/, elsewhere: /Another app/, used: /Another post uses files of this one and would break: tide-pools/ }[why];
    for (const does of ["archive", "delete"]) refused(await w.press(does, { slug: "tide" }), says);
    assert.deepEqual([w.files(), all(w)], [before, known], why);
  }
});
test("whatever fails on the way, every file is back where it was", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await two(), before = w.files(), known = all(w);
  w.memory.forgetPost = () => { throw new Error("the disk is full"); };
  refused(await w.press("delete", { slug: "tide" }), /^The post could not be deleted: the disk is full$/);
  assert.deepEqual([w.files(), all(w)], [before, known]);
  w.put({ "posted/tide/notes.txt": "mine" }); // one is archived under that name already
  refused(await w.press("archive", { slug: "tide" }), /could not be archived: posted\/tide is already there/);
  assert.equal(readFileSync(join(w.root, "posted/tide/notes.txt"), "utf8"), "mine");
  refused(await w.press("restore", { slug: "tide" }), /newer post with the same folder name/);
});
test("only a post by its exact name, and only from a page of the app", async () => {
  const w = await two(), before = w.files();
  for (const slug of ["../tide", "..", ".", "", "tide/takes", "Tide", "nobody"]) for (const does of ["archive", "restore", "delete"]) for (const filed of [true, undefined]) assert.equal((await w.press(does, { slug, filed })).status, 400, `${does} ${slug}`);
  for (const slug of ["../topics", "", "a/b"]) assert.throws(() => deletePost(w.root, slug, false, (move) => move()), /can't be a name/);
  for (const does of ["archive", "restore", "delete"]) assert.deepEqual([(await w.press(does, { slug: "tide" }, { "x-jauntcut": "wrong" })).status, (await w.press(does, { slug: "tide" }, { origin: "https://evil.example" })).status], [403, 403], does);
  assert.deepEqual(w.files(), before);
});
test("what was posted is not suggested again, and its number in a series stays taken. That of one that was never out is free", async () => {
  for (const out of [true, false]) {
    const w = await two(), id = w.memory.addSeries({ name: "Lost at sea", style: "sea-chart" }), number = w.memory.takeNumber(id);
    writeFileSync(join(w.root, "topics/tide/story.ts"), storyOf("tide", { series: { name: "Lost at sea", number } }));
    if (out) w.memory.addPosted({ post: "tide", where: "instagram", day: "2026-12-30" });
    assert.equal((await w.press("delete", { slug: "tide" })).status, 200);
    assert.deepEqual([w.memory.idea(w.ideas.tide)!.state, w.memory.series()[0].next, w.memory.posted()], [out ? "made" : "suggested", out ? 2 : 1, []]);
  }
});
test("an idea another post was made from stays used", async () => {
  const w = await two();
  w.memory.keepPost({ slug: "tide-pools", idea: w.ideas.tide, look: "drawn", started: "2026-12-30" });
  await w.press("delete", { slug: "tide" });
  assert.equal(w.memory.idea(w.ideas.tide)!.state, "made");
});
test("a file that can't be moved stops it half way, and every other one is back", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await two(), before = w.files(), known = all(w), locked = join(w.root, "out/archive");
  chmodSync(locked, 0o555); // nothing can be taken out of it, and several moves come before it
  try {
    for (const does of ["archive", "delete"]) refused(await w.press(does, { slug: "tide" }), /nothing was moved/);
    assert.deepEqual([w.files(), all(w), existsSync(join(w.root, "posted/tide"))], [before, known, false]);
  } finally { chmodSync(locked, 0o755); }
});
test("a failure at the very end, when all is moved, brings every file back. Where it can't, it says where they are", async () => {
  const w = await two(), before = w.files();
  assert.throws(() => deletePost(w.root, "tide", false, (move) => { move(); assert.deepEqual(mineOf(w.files()).filter((f) => !f.startsWith(".cache/deleted/")), []); throw new Error("the disk is full"); }), /^Error: the disk is full$/);
  assert.deepEqual([w.files(), readdirSync(join(w.root, ".cache/deleted"))], [before, []]);
  // Another program made the folder anew meanwhile.
  assert.throws(() => deletePost(w.root, "tide", false, (move) => { move(); w.put({ "topics/tide/new.txt": "new" }); throw new Error("the disk is full"); }), /Its files are safe in \.cache\/deleted\/tide-\w+\/, but could not be put back/);
  const now = w.files(), at = Object.keys(now).find((f) => /^\.cache\/deleted\/tide-\w+\/topics\/tide\/story\.ts$/.test(f));
  assert.deepEqual([now[at!], now["topics/tide/new.txt"]], [before["topics/tide/story.ts"], "new"]);
});
test("a post is never restored over a file that is there", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await two();
  await w.press("archive", { slug: "tide" });
  w.put({ "out/tide.mp4": "another film" });
  const before = w.files();
  refused(await w.press("restore", { slug: "tide" }), /out\/tide\.mp4 is already there/);
  assert.deepEqual(w.files(), before);
});
test("a recording that another program is still making stops it", async () => {
  const w = await two(), began = execFileSync("ps", ["-o", "lstart=", "-p", "1"], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).trim();
  w.put({ "topics/tide/takes/recording-1.json": JSON.stringify({ began }) }); // the first program of this Mac, which is always there
  const before = w.files();
  for (const does of ["archive", "delete"]) refused(await w.press(does, { slug: "tide" }), /recording for this post is still running/);
  assert.deepEqual(w.files(), before);
});
test("of two posts with one folder name neither can be deleted, as what is remembered is of both", async () => {
  const w = await two();
  await w.press("archive", { slug: "tide" });
  w.put(made("tide"));
  const before = w.files(), known = all(w);
  for (const filed of [true, undefined]) refused(await w.press("delete", { slug: "tide", filed }), /same folder name/);
  refused(await w.press("restore", { slug: "tide" }), /newer post with the same folder name/);
  assert.throws(() => deletePost(w.root, "tide", false, (move) => move()), /two posts with the folder name tide/);
  assert.deepEqual([w.files(), all(w)], [before, known]);
});
test("a post whose files an archived one needs can't be deleted, and neither can an archived one", async () => {
  const w = await two();
  w.put({ "topics/tide-pools/scenes.tsx": 'import map from "../tide/map.json";' });
  await w.press("archive", { slug: "tide-pools" });
  refused(await w.press("delete", { slug: "tide" }), /would break: tide-pools/);
  assert.equal((await w.press("archive", { slug: "tide" })).status, 200, "archiving loses nothing");
  refused(await w.press("delete", { slug: "tide", filed: true }), /would break: tide-pools/);
  assert.equal((await w.press("delete", { slug: "tide-pools", filed: true })).status, 200);
  assert.equal((await w.press("delete", { slug: "tide", filed: true })).status, 200);
});
test("a link goes, and what it leads to stays. It comes back with the post, also when it leads nowhere just then", async () => {
  const w = await two(), link = join(w.root, "topics/tide/raw"), isLink = () => lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink();
  w.put({ "footage/wave.mov": "my film" });
  rmSync(join(w.root, "public/tide"), { recursive: true });
  symlinkSync("../footage", join(w.root, "public/tide"));
  mkdirSync(join(w.root, "topics/tide"), { recursive: true });
  symlinkSync(join(w.root, "no-such-disk"), link);
  await w.press("archive", { slug: "tide" });
  assert.deepEqual(await w.press("restore", { slug: "tide" }), { status: 200, go: "/", say: "Restored" });
  assert.deepEqual([isLink(), readFileSync(join(w.root, "public/tide/wave.mov"), "utf8")], [true, "my film"]);
  assert.equal((await w.press("delete", { slug: "tide" })).status, 200);
  assert.deepEqual([isLink(), lstatSync(join(w.root, "public/tide"), { throwIfNoEntry: false }), readFileSync(join(w.root, "footage/wave.mov"), "utf8")], [undefined, undefined, "my film"]);
});
test("what was added to an archived post is not lost when it is restored, and damaged notes about its pictures keep nothing back", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await two();
  await w.press("archive", { slug: "tide" });
  w.put({ "posted/tide/mine.txt": "a note" });
  refused(await w.press("restore", { slug: "tide" }), /added since[^]*mine\.txt/);
  rmSync(join(w.root, "posted/tide/mine.txt"));
  w.put({ "posted/tide/qa/regress-baseline.json": "{" });
  assert.equal((await w.press("restore", { slug: "tide" })).status, 200);
  assert.deepEqual([existsSync(join(w.root, "topics/tide/story.ts")), existsSync(join(w.root, "posted/tide"))], [true, false]);
});
test("files that are locked are said, and the post is gone all the same", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await two(), file = join(w.root, "public/tide/voice.mp3");
  execFileSync("chflags", ["uchg", file]);
  try {
    const { status, say } = await w.press("delete", { slug: "tide" });
    assert.equal(status, 200);
    assert.match(say ?? "", /^Deleted, but some of its files are locked\. They are in \.cache\/deleted\/tide-/);
    assert.deepEqual([w.memory.knows("tide"), existsSync(join(w.root, "topics/tide"))], [false, false]);
  } finally { spawnSync("chflags", ["-R", "nouchg", w.root]); }
});
test("posting days, views, its name and your own photo go with it, and an archived name can't be used for a new post", async () => {
  const w = await two();
  w.memory.addPosted({ post: "tide", where: "instagram", day: "2026-12-30" });
  for (const post of ["tide", "tide-pools"]) w.memory.addResult({ post, where: "instagram", kind: "story", format: "story", posted: "2026-12-20", read: "2026-12-30", views: 100 } satisfies Reading);
  w.put({ ".cache/own/tide/me.jpg": "me", ".cache/photos/tide/a.jpg": "a", ".cache/peek/tide/a.jpg": "a", ".cache/qa/tide/a.jpg": "a" });
  await w.press("rename", { slug: "tide", name: "Night tide", says: "" });
  await w.press("archive", { slug: "tide" });
  assert.match(await w.page(), /Delete “Night tide”\? This deletes [^"]*what was noted about posting it\. [^"]*stays online/);
  assert.throws(() => new Files(w.root).write("tide", "story.ts", "x"), /name of an archived post/);
  await w.press("delete", { slug: "tide", filed: true });
  assert.deepEqual([w.memory.posted(), w.memory.db.prepare("select reading from results").all().length, w.memory.named("tide"), mineOf(w.files())], [[], 1, undefined, []]);
});
test("a post gets another name and a description, and its files stay as they are", async () => {
  const w = await two(), before = w.files();
  assert.match(await w.page(), /data-do="post\/rename"[^>]* data-words="\[{&quot;name&quot;:&quot;name&quot;,&quot;label&quot;:&quot;Name&quot;,&quot;value&quot;:&quot;The tide&quot;[^"]*&quot;value&quot;:&quot;One night the sea came in\.&quot;/, "what it is called and its first words are filled in");
  assert.deepEqual(await w.press("rename", { slug: "tide", name: " Night tide ", says: "Why the sea came in." }), { status: 200 });
  assert.deepEqual(w.files(), before);
  assert.match(await w.page(), /<h3>Night tide<\/h3>/);
  const own = await w.page("/post/tide");
  assert.match(own, /<h1>Night tide<\/h1>[^]*<p class="lead">Why the sea came in<\/p>/);
  assert.match(await w.page("/create/tide/words"), /<span>Night tide<\/span>/);
  for (const [more, why] of [[{ name: " " }, /Name is empty/], [{ name: "x".repeat(101) }, /over 100/], [{ says: "x".repeat(161) }, /over 160/], [{ slug: "nobody" }, /archived or deleted/]] as const) refused(await w.press("rename", { slug: "tide", name: "A", says: "", ...more }), why);
  assert.deepEqual(w.memory.named("tide"), { name: "Night tide", says: "Why the sea came in" });
  w.memory.renamePost("tide", "ebb");
  assert.deepEqual([w.memory.named("tide"), w.memory.named("ebb")?.name], [undefined, "Night tide"], "it goes along when the folder gets another name");
});
test("the lists of the project itself are not touched by a test", () => {
  assert.deepEqual(["src/topics.generated.ts", "src/designs.generated.ts"].map((f) => (existsSync(f) ? readFileSync(f, "utf8") : undefined)), LISTS);
});

// The assistant's program keeps what was said to it in a folder of its own, outside Jauntcut. It is given one to try here.
test("deleting a post also deletes what was said to the assistant about it, archiving keeps it, and what can't be deleted is said", async () => {
  const w = await world(), kept = mkdtempSync(join(realpathSync(tmpdir()), "said-")), was = process.env[ITS_FOLDER];
  process.env[ITS_FOLDER] = kept;
  try {
    for (const slug of ["tide", "coast", "reef"]) { w.put(made(slug)); w.memory.keepPost({ slug, started: "2026-12-30" }); }
    const print = versionOf(realpathSync(w.root)), step = (slug: string) => { const id = w.memory.addJob({ kind: "change-line", what: "x", slug }, w.ctx.now); w.memory.changeJob(id, { state: "done" }); return id; };
    const folder = (id: number, of = print) => join(kept, "projects", `-private-T-jauntcut-jobs-${of}-${id}-work`), say = (dir: string) => { mkdirSync(join(dir, "s-1", "tool-results"), { recursive: true }); writeFileSync(join(dir, "s-1.jsonl"), "what was said"); return dir; };
    const tide = [step("tide"), step("tide")].map((id) => say(folder(id))), coast = say(folder(step("coast"))), reefs = step("reef"), reef = say(folder(reefs));
    const others = [say(folder(1, "another-copy")), say(join(kept, "projects", "-Users-someone-Projects-tide"))];
    assert.equal((await w.press("archive", { slug: "coast" })).status, 200);
    assert.ok(existsSync(coast));
    assert.deepEqual(await w.press("delete", { slug: "tide" }), { status: 200, go: "/" });
    assert.deepEqual([...tide, coast, reef, ...others].map((d) => existsSync(d)), [false, false, true, true, true, true]);
    assert.equal((await w.press("delete", { slug: "coast", filed: true })).status, 200);
    assert.equal(existsSync(coast), false);
    chmodSync(reef, 0o500);
    const r = await w.press("delete", { slug: "reef" });
    assert.deepEqual([r.status, existsSync(join(w.root, "topics/reef")), r.say], [200, false, `Deleted, but what was said to the assistant about it could not be. It is in ${reef}`]);
    chmodSync(reef, 0o700);
  } finally {
    if (was === undefined) delete process.env[ITS_FOLDER]; else process.env[ITS_FOLDER] = was;
    rmSync(kept, { recursive: true, force: true });
  }
});
