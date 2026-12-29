// What the screen in the browser shows, worked out from real files in a folder of its own, and that it
// can only be looked at: nothing it is asked for changes a file, and only this Mac can ask.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { cards, detail, ideaList } from "./app-data";
import { appServer } from "./app";
import { plainly } from "./app-pages";

const roots: string[] = [], servers: Server[] = [];
after(() => {
  servers.forEach((s) => s.close());
  roots.forEach((r) => rmSync(r, { recursive: true, force: true }));
});
const NOW = new Date("2026-12-29T12:00:00Z");

const folder = () => {
  const root = mkdtempSync(join(tmpdir(), "app-"));
  roots.push(root);
  mkdirSync(join(root, "topics"));
  let clock = new Date("2026-12-20T10:00:00Z").getTime();
  // Each call is a minute after the one before, so what was made from what is never in doubt.
  const put = (files: Record<string, string | Buffer | object>) => {
    clock += 60_000;
    for (const [f, body] of Object.entries(files)) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
      utimesSync(join(root, f), new Date(clock), new Date(clock));
    }
  };
  return { root, put };
};
const story = (slug: string, more: object = {}) =>
  `export const story = ${JSON.stringify({ slug, title: "The <b>tide</b> that waits", voice: { id: "v", name: "V" }, lines: [{ caption: "This tide comes in once a day." }, { caption: "It has done so for 300 years." }], sources: [], ...more })};`;

// Asks as a browser would, with any address in the Host line.
const ask = (server: Server, path: string, { method = "GET", host, headers = {} }: { method?: string; host?: string; headers?: Record<string, string> } = {}) =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((ok, no) => {
    const { port } = server.address() as AddressInfo;
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: host ?? `localhost:${port}`, ...headers } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d)).on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    });
    r.on("error", no).end();
  });
const serve = async (root: string, clock = () => NOW) => {
  const s = appServer(root, clock);
  servers.push(s);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  return s;
};
const everyFile = (root: string) => readdirSync(root, { recursive: true, encoding: "utf8" }).sort().map((f) => `${f} ${statSync(join(root, f)).mtimeMs}`);

test("each post is a card with its own words, and one that can't be read says so instead of vanishing", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "topics/broken/story.ts": "export const story = {", "topics/notes/raw/a.jpg": "x" });
  const all = await cards(root, NOW);
  assert.deepEqual(all.map((c) => [c.slug, c.phase]), [["broken", "unread"], ["notes", "making"], ["tide", "making"]]);
  assert.equal(all[2].title, "The <b>tide</b> that waits");
  assert.equal(all[2].words, "This tide comes in once a day.");
  assert.match(all[0].stage, /can't be read/);
});

test("what to fix names the line, and stills that failed count only until something changes", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "topics/tide/scenes.tsx": "export {}" });
  put({ "out/stories/tide/1.png": "p", "out/stories/tide/2.png": "p", "out/stories/tide/10.png": "p", "out/stories/tide/failed.txt": '2. "300 years" can\'t be read\na source shows "9", which no line draws\n' });
  const d = await detail("tide", root, NOW);
  assert.deepEqual(d.card.pictures.map((p) => p.file.split("/").at(-1)), ["1.png", "2.png"]);
  assert.deepEqual(d.fixes.filter((f) => f.about === "Pictures"), [{ about: "Pictures", at: 2, text: '"300 years" can\'t be read' }, { about: "Pictures", at: undefined, text: 'a source shows "9", which no line draws' }]);
  assert.ok(d.fixes.some((f) => f.about === "Words" && f.at === 2 && /number without a source/.test(f.text)));
  assert.deepEqual(d.steps.find((s) => s.name === "Pictures"), { name: "Pictures", state: "fix", says: "2 things to fix" });
  put({ "topics/tide/scenes.tsx": "export { }" });
  const later = await detail("tide", root, NOW);
  assert.ok(!later.fixes.some((f) => f.about === "Pictures"));
  assert.match(later.steps.find((s) => s.name === "Pictures")!.says, /not passed since/i);
});

test("ideas are numbered as `npm run ideas -- start` takes them, and only the newest list can be started from", () => {
  const { root, put } = folder();
  const idea = (title: string, surprise: number, more: object = {}) => ({ title, place: "x", hook: `${title} hook`, turn: "t", questions: ["Why?"], now: { why: "w" }, sources: [{ claim: "c", url: "https://a.org/1" }], scores: { surprise, map: 1, now: 1, fresh: 1 }, ...more });
  put({ "ideas/2026-12-01/shortlist.json": [idea("Old", 2)], "ideas/2026-12-25/shortlist.json": [idea("Weak", 1), idea("Strong", 2, { now: { why: "w", date: "2027-01-08" } })], "ideas/2026-12-28/found.json": {} });
  const l = ideaList(root)!;
  assert.deepEqual([l.date, l.newest, l.ideas.map((i) => [i.number, i.idea.title])], ["2026-12-25", true, [[1, "Strong"], [2, "Weak"]]]);
  assert.equal(ideaList(root, "2026-12-01")!.newest, false);
  assert.equal(ideaList(root, "../topics"), undefined);
});

test("the pages write out what is in the files, never run it", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "ideas/2026-12-25/shortlist.json": [{ title: "<script>x</script>", place: "x", hook: "h", turn: "t", questions: [], now: { why: "w" }, sources: [{ claim: "c", url: "javascript:alert(1)" }], scores: {} }] });
  const s = await serve(root);
  for (const path of ["/", "/post/tide", "/ideas", "/results"]) {
    const { status, body, headers } = await ask(s, path), page = body.toString();
    assert.equal(status, 200, path);
    assert.ok(!/<b>tide|<script>x|href="javascript/.test(page), path);
    assert.match(String(headers["content-security-policy"]), /default-src 'none'/);
  }
  assert.match((await ask(s, "/")).body.toString(), /The &lt;b&gt;tide&lt;\/b&gt; that waits/);
});

test("it can only be looked at: no form, every way of sending is refused, and no file changes", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "out/stories/tide/1.png": "p" });
  const s = await serve(root), before = everyFile(root);
  for (const path of ["/", "/post/tide", "/ideas", "/results", "/picture/tide/1"]) {
    assert.ok(!/<form/i.test((await ask(s, path)).body.toString()), path);
    for (const method of ["POST", "PUT", "DELETE", "PATCH"]) assert.equal((await ask(s, path, { method })).status, 405, `${method} ${path}`);
  }
  assert.deepEqual(everyFile(root), before);
});

test("only this Mac's own address is answered, so another website can't read the posts through the browser", async () => {
  const { root } = folder(), s = await serve(root), { port } = s.address() as AddressInfo;
  for (const host of ["evil.example", `evil.example:${port}`, "localhost.evil.example"]) assert.equal((await ask(s, "/", { host })).status, 403, host);
  assert.equal((await ask(s, "/", { host: `127.0.0.1:${port}` })).status, 200);
});

test("only a post's own pictures and video are handed over", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "out/stories/tide/1.png": "picture", "out/instagram/tide.mp4": "0123456789", ".env": "SECRET" });
  const s = await serve(root);
  const p = await ask(s, "/picture/tide/1");
  assert.deepEqual([p.status, p.headers["content-type"], p.body.toString()], [200, "image/png", "picture"]);
  const part = await ask(s, "/video/tide", { headers: { range: "bytes=2-4" } });
  assert.deepEqual([part.status, part.headers["content-range"], part.body.toString()], [206, "bytes 2-4/10", "234"]);
  assert.equal((await ask(s, "/video/tide", { headers: { range: "bytes=20-" } })).status, 416);
  for (const path of ["/picture/tide/2", "/picture/tide/../../../.env", "/picture/..%2f..%2f.env/1", "/.env", "/video/none", "/post/none", "/post/%E0%A4%A", "/steps/tide"]) assert.equal((await ask(s, path)).status, 404, path);
});

test("where a post stands is said without file names", () => {
  assert.equal(plainly("topics/a-b/scenes.tsx and topics/a-b/map.json changed after the video was made"), "Its scenes and its map changed after the video was made");
  assert.equal(plainly("topics/a-b/raw.zip changed"), "Topics/a-b/raw.zip changed");
});

test("two posts with one title are told apart, and an idea that is a post already is not a date to come", async () => {
  const { root, put } = folder(), idea = (title: string) => ({ title, place: "x", hook: "h", turn: "t", questions: [], now: { why: "w", date: "2027-01-08" }, sources: [], scores: {} });
  put({ "topics/tide/story.ts": story("tide", { title: "Tide" }), "topics/tide-two/story.ts": story("tide-two", { title: "Tide" }), "ideas/2026-12-25/shortlist.json": [idea("Tide"), idea("Monk")] });
  const page = (await ask(await serve(root), "/")).body.toString();
  assert.match(page, /<br>tide<\/p>/);
  assert.match(page, /<br>tide-two<\/p>/);
  assert.deepEqual([...page.matchAll(/<li><b>8 Jan<\/b><span>(\w+)/g)].map((m) => m[1]), ["Monk"]);
});

test("a page can tell that something changed", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide") });
  const s = await serve(root), tag = async () => (await ask(s, "/", { method: "HEAD" })).headers.etag;
  const first = await tag();
  assert.ok(first);
  assert.equal(await tag(), first);
  put({ "topics/tide/story.ts": story("tide", { title: "Another" }) });
  assert.notEqual(await tag(), first);
  assert.ok((await ask(s, "/")).body.toString().includes("Another"));
  assert.ok(readFileSync(join(root, "topics/tide/story.ts"), "utf8").includes("Another"));
});

test("a picture keeps the number of its line, and one of a line that is gone is not shown", async () => {
  const { root, put } = folder(), lines = (n: number) => Array.from({ length: n }, (_, i) => ({ caption: `Line ${i + 1} is here.` }));
  put({ "topics/long/story.ts": story("long", { lines: lines(11) }), "topics/cut/story.ts": story("cut"), "topics/one/story.ts": story("one", { lines: [...lines(1), { caption: "It has done so for 300 years." }] }) });
  put({ ...Object.fromEntries([1, 2, 10, 11].map((n) => [`out/stories/long/${n}.png`, "p"])), ...Object.fromEntries([1, 2, 3].map((n) => [`out/stories/cut/${n}.png`, "p"])), "out/stories/one/2.png": "second" });
  const numbers = async (slug: string) => (await detail(slug, root, NOW)).card.pictures.map((p) => p.n);
  assert.deepEqual([await numbers("long"), await numbers("cut"), await numbers("one")], [[1, 2, 10, 11], [1, 2], [2]]);
  const s = await serve(root), page = (await ask(s, "/post/one")).body.toString();
  assert.match(page, /src="\/picture\/one\/2[?"][^>]*alt="Picture 2"/);
  assert.doesNotMatch(page, /Picture 1|picture\/one\/1/);
  assert.equal((await ask(s, "/picture/one/2")).body.toString(), "second");
  assert.equal((await ask(s, "/picture/one/1")).status, 404);
  assert.doesNotMatch((await ask(s, "/post/cut")).body.toString(), /picture\/cut\/3/);
});

test("a picture or video that is made again changes the page, and its address in it", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "topics/coast/reel.ts": "export {}" });
  put({ "out/stories/tide/1.png": "old", "out/stories/tide/2.png": "p", "out/instagram/coast.mp4": "old" });
  const s = await serve(root), seen = async (path: string) => { const { headers, body } = await ask(s, path); return { tag: headers.etag, at: [...body.toString().matchAll(/src="(\/(?:picture|video)\/[^"]+)"/g)].map((m) => m[1]) }; };
  const before = [await seen("/post/tide"), await seen("/post/coast"), await seen("/")];
  assert.deepEqual([await seen("/post/tide"), await seen("/post/coast"), await seen("/")], before);
  put({ "out/stories/tide/1.png": "new", "out/instagram/coast.mp4": "new" });
  const now = [await seen("/post/tide"), await seen("/post/coast"), await seen("/")];
  now.forEach((p, i) => { assert.notEqual(p.tag, before[i].tag, String(i)); assert.notDeepEqual(p.at, before[i].at, String(i)); });
  for (const at of now.flatMap((p) => p.at)) assert.equal((await ask(s, at)).status, 200, at);
});

test("ideas or results that can't be read leave the posts on the screen, and say what is wrong", async () => {
  const good = { title: "Tide", place: "x", hook: "h", turn: "t", questions: [], now: { why: "w", date: "2027-01-08" }, sources: [], scores: {} }, { now, ...noNow } = good;
  for (const [files, why] of [
    [{ "ideas/2026-12-25/shortlist.json": '[{"title": "Ti' }, /ideas\/2026-12-25\/shortlist\.json/],
    [{ "ideas/2026-12-25/shortlist.json": { title: "x" } }, /shortlist\.json[^<]*not a list/],
    [{ "ideas/2026-12-25/shortlist.json": [good, noNow] }, /shortlist\.json[^<]*idea 2[^<]*now/],
    [{ "ideas/2026-12-25/shortlist.json": [good], "results.json": "[{" }, /results\.json/],
  ] as [Record<string, string | object>, RegExp][]) {
    const { root, put } = folder();
    put({ "topics/tide/story.ts": story("tide"), ...files });
    const { status, body } = await ask(await serve(root), "/"), page = body.toString();
    assert.equal(status, 200, String(why));
    assert.match(page, /that waits<\/h2>/);
    assert.match(/<aside class="dates">.*?<\/aside>/s.exec(page)?.[0] ?? "", why);
  }
});

test("an idea of a kind that is misspelt is shown with the kind as it is written", async () => {
  const { root, put } = folder();
  put({ "ideas/2026-12-25/shortlist.json": [{ title: "Tejas", kind: "defense", hook: "h", turn: "t", questions: [], now: { why: "w" }, sources: [], scores: {} }] });
  const { status, body } = await ask(await serve(root), "/ideas");
  assert.equal(status, 200);
  assert.match(body.toString(), /Defense: Tejas/);
});

test("a screen left open overnight takes a result noted the next day", async () => {
  const { root, put } = folder();
  let now = new Date(2099, 0, 1, 12);
  put({ "topics/tide/story.ts": story("tide"), "ideas/2026-12-25/shortlist.json": [], "results.json": [{ post: "tide", where: "insta", kind: "story", format: "story", posted: "2098-12-25", read: "2099-01-02", views: 100 }] });
  const s = await serve(root, () => now), get = async (path: string) => (await ask(s, path)).status;
  assert.equal(await get("/results"), 500); // a day too early
  now = new Date(2099, 0, 2, 12);
  assert.deepEqual([await get("/"), await get("/ideas"), await get("/results")], [200, 200, 200]);
  assert.doesNotMatch((await ask(s, "/")).body.toString(), /has not come yet/);
});

test("the address it gives is its own, also when another program has the same number on localhost", async () => {
  const other = createServer((_, res) => res.end("another program"));
  servers.push(other);
  await new Promise<void>((ok) => other.listen(0, "::1", ok));
  const { port } = other.address() as AddressInfo, { root } = folder();
  const run = spawn(resolve("node_modules/.bin/tsx"), [resolve("scripts/app.ts"), String(port)], { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  try {
    let said = "";
    await new Promise<void>((ok, no) => {
      run.stdout.on("data", (d) => /stops it/.test((said += d)) && ok());
      run.stderr.on("data", (d) => (said += d));
      run.on("exit", () => no(new Error(said)));
    });
    const at = /^http:\S+/.exec(said)![0];
    assert.equal(at, `http://127.0.0.1:${port}`);
    assert.match(await (await fetch(at)).text(), /Jauntcut/);
  } finally {
    run.kill();
  }
});
