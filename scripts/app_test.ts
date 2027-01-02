// What the screen in the browser shows, worked out from real files in a folder of its own. That looking at it
// changes nothing, that only its own pages can ask it to do something, and that the wizard's steps keep their order.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { Script } from "node:vm";
import { CLIENT } from "./app-client";
import { type Card, cards, detail, ideaList, picturesOf, videoOf } from "./app-data";
import { type AppOptions, appServer } from "./app";
import { detailPage, plainly, postsPage } from "./app-pages";
import { ASSISTANT, DETAILS } from "./assistant";
import { Memory } from "./memory";
import { pack } from "./pack";
import { passed } from "./post-files";
import { ideaStep } from "./wizard/idea";
import { finder } from "./wizard/finish";
import { approve, stateOf } from "./wizard/state";
import { settings } from "./wizard/settings";
import { setUp } from "./wizard/testing";
import { type Body, type Ctx, Refused, type StepModule, type StepName, STEPS } from "./wizard/types";
import { act, group, jobBox, safe } from "./wizard/ui";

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

// One that every check of a text lets pass.
const sound = (slug: string) => {
  const parts = ["Nobody", "Trees", "Old books", "A priest", "Then"].map((w) => ({ caption: `${w} ${"the sea kept rising over the quiet land ".repeat(5)}` })), answers = ["The sea rose", "Nobody", "Trees", "Old books", "A priest"];
  return story(slug, { title: "The wave", lines: [{ caption: "The sea rose at midnight." }, ...parts], questions: answers.map((answer, i) => ({ ask: `Question ${"abcde"[i]}?`, answer })) });
};

// Asks as a browser would, with any address in the Host line.
const ask = (server: Server, path: string, { method = "GET", host, headers = {}, body }: { method?: string; host?: string; headers?: Record<string, string>; body?: string } = {}) =>
  new Promise<{ status: number; headers: Record<string, unknown>; body: Buffer }>((ok, no) => {
    const { port } = server.address() as AddressInfo;
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: host ?? `localhost:${port}`, ...headers } }, (res) => {
      const parts: Buffer[] = [];
      res.on("data", (d) => parts.push(d)).on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
    });
    r.on("error", no).end(body);
  });
const serve = async (root: string, clock = () => NOW, options: AppOptions = {}) => {
  const s = appServer(root, clock, { connected: async () => "missing", ...options });
  servers.push(s);
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok));
  return s;
};
const everyFile = (root: string) => readdirSync(root, { recursive: true, encoding: "utf8" }).sort().map((f) => `${f} ${statSync(join(root, f)).mtimeMs}`);

test("the logo is brand/mark.svg everywhere, never drawn again by hand", async () => {
  const project = resolve(__dirname, ".."), read = (f: string) => readFileSync(join(project, f), "utf8"), mark = read("brand/mark.svg"), inside = /<svg[^>]*>(.*)<\/svg>/s.exec(mark)![1];
  assert.equal(read("site/favicon.svg"), mark, "site/favicon.svg is not a copy of brand/mark.svg");
  for (const f of ["brand/logo.svg", "brand/logo-on-dark.svg"]) assert.ok(read(f).includes(inside), f);
  const body = (await ask(await serve(folder().root), "/")).body.toString();
  assert.ok(/<a class="brand"[^>]*>(<svg.*?<\/svg>)/s.exec(body)?.[1].includes(inside), "the app's header");
  assert.ok(decodeURIComponent(/<link rel="icon" href="data:image\/svg\+xml,([^"]+)"/.exec(body)?.[1] ?? "").includes(inside), "the app's tab");
  for (const f of ["site/index.html", "site/start.html", "site/404.html"]) {
    const brands = read(f).match(/<a class="brand".*?<\/a>/gs) ?? [];
    assert.ok(brands.length > 0, f);
    for (const b of brands) assert.equal(/<svg[^>]*viewBox="0 0 32 32"[^>]*>(.*)<\/svg>/s.exec(b)?.[1], inside, f); // in the page itself, so that its line can move
  }
});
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
  assert.ok(d.fixes.some((f) => f.about === "Text" && f.at === 2 && /number without a source/.test(f.text)));
  assert.deepEqual(d.steps.find((s) => s.name === "Pictures"), { name: "Pictures", state: "fix", says: "2 things to fix" });
  put({ "topics/tide/scenes.tsx": "export { }" });
  const later = await detail("tide", root, NOW);
  assert.ok(!later.fixes.some((f) => f.about === "Pictures"));
  assert.match(later.steps.find((s) => s.name === "Pictures")!.says, /^Changed since the automatic check$/);
  rmSync(join(root, "out/stories/tide/failed.txt")); // as if only some of them were ever drawn
  assert.equal((await detail("tide", root, NOW)).steps.find((s) => s.name === "Pictures")!.says, "Automatic check not done yet");
});

test("a video that was not checked to the end is not said to have a problem, only that it has not passed", async () => {
  const { root, put } = folder(), said = async () => { const d = await detail("tide", root, NOW); return [d.steps.find((s) => s.name === "Video")!.says, plainly(d.card.stage)]; };
  put({ "topics/tide/story.ts": story("tide"), "topics/tide/scenes.tsx": "export {}" });
  put({ [videoOf("tide")]: "film" });
  assert.deepEqual(await said(), ["Made, but it has not passed the automatic check", "The finished video has not passed the automatic check"]);
  passed(root, "tide");
  assert.equal((await said())[0], "Ready");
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
  const s = await serve(root, undefined, { views: true });
  for (const path of ["/", "/post/tide", "/ideas", "/results", "/series"]) {
    const { status, body, headers } = await ask(s, path), page = body.toString();
    assert.equal(status, 200, path);
    assert.ok(!/<b>tide|<script>x|href="javascript/.test(page), path);
    assert.match(String(headers["content-security-policy"]), /default-src 'none'/);
  }
  assert.match((await ask(s, "/")).body.toString(), /The &lt;b&gt;tide&lt;\/b&gt; that waits/);
});

test("looking changes nothing: no form, every way of sending to a page is refused, and no file changes", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "out/stories/tide/1.png": "p" });
  const s = await serve(root), before = everyFile(root);
  for (const path of ["/", "/post/tide", "/ideas", "/results", "/picture/tide/1", "/create", "/create/tide", "/create/tide/words", "/settings"]) {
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
  assert.equal(plainly("topics/a-b/scenes.tsx and topics/a-b/map.json changed after the video was made"), "Out of date: its design and its map changed after the video was made");
  assert.equal(plainly("topics/a-b/carousel.ts changed after the slides were exported"), "Out of date: its text changed after the slides were made");
  assert.equal(plainly("topics/a-b/raw.zip changed"), "Topics/a-b/raw.zip changed");
});

test("two posts with one title are told apart, and an idea that is a post already is not a date to come", async () => {
  const { root, put } = folder(), idea = (title: string) => ({ title, place: "x", hook: title === "Tide" ? "Tide comes" : "h", turn: "t", questions: [], now: { why: "w", date: "2027-01-08" }, sources: [], scores: {} });
  put({ "topics/tide/story.ts": story("tide", { title: "Tide" }), "topics/tide-two/story.ts": story("tide-two", { title: "Tide" }), "ideas/2026-12-25/shortlist.json": [idea("Tide"), idea("Monk")] });
  const page = (await ask(await serve(root), "/")).body.toString();
  assert.deepEqual([...page.matchAll(/<span>(Folder: [^<]+)<\/span>/g)].map((m) => m[1]).sort(), ["Folder: tide", "Folder: tide-two"]);
  assert.deepEqual([...page.matchAll(/<li><div><a href="\/ideas\?idea=\d+">(\w+)<\/a><small>.*?Good to post around 8 January<\/small>/g)].map((m) => m[1]), ["h"]);
  assert.match(page, /aria-label="Use this idea: h"/);
  assert.doesNotMatch(/<section class="soon".*?<\/section>/s.exec(page)![0], /Tide/);
});

const plain = (html: string) => html.replace(/<br>/g, ", ").replace(/<[^>]+>/g, "|").replace(/\|[|\s]*/g, "|");
const cardsOn = (html: string) => Object.fromEntries([...html.matchAll(/<article class="m">.*?<\/article>/gs)].map(([c]) => [/href="\/post\/([^"]+)"/.exec(c)![1], c]));
// The one next step of a card, or of the page of a post: where it leads, and what its button says.
const nextIn = (html = "") => { const m = /<p class="does"><a class="b(?: q)?" href="([^"]+)"[^>]*>(?:<svg.*?<\/svg>)?<span>([^<]+)/s.exec(html); return m ? [m[1], m[2]] : undefined; };

test("posts with one title are told apart in words where the files tell, and by their folder only where they don't", async () => {
  const { root, put } = folder(), one = (slug: string, more: object = {}) => ({ [`topics/${slug}/story.ts`]: story(slug, { title: "Tide", ...more }) }), long = { lines: [1, 2, 3].map((n) => ({ caption: `Line ${"abc"[n - 1]} is here.` })) };
  put({ ...one("drawn"), "topics/drawn/scenes.tsx": "export {}", ...one("photos"), "topics/photos/scenes.tsx": "export {}", "topics/photos/photos.json": {}, ...one("longer", long), "topics/longer/photos.json": {}, ...one("bare") });
  const on = cardsOn((await ask(await serve(root), "/")).body.toString()), says = (slug: string) => plain(/<ul class="facts">.*?<\/ul>/s.exec(on[slug])![0]);
  assert.deepEqual(["drawn", "photos", "longer", "bare"].map(says), ["|Video|Drawings|", "|Video|Real photos|2 lines|", "|Video|Real photos|3 lines|", "|Video|"]); // bare: nothing says yet how it will look
});

test("each post says what is next, where the wizard opens or where it is posted, and work comes before dates", async () => {
  const w = await wizard(), { put, page } = w, clean = { lines: [{ caption: "This tide comes in once a day." }, { caption: "It has done so for a very long time." }] };
  put({ "topics/empty/story.ts": story("empty", { lines: [] }), "topics/calm/story.ts": story("calm", clean), "topics/broken/story.ts": "export const story = {", "topics/coast/reel.ts": 'export const reel = { slug: "coast", clips: [] };' });
  w.memory.addIdeas([{ title: "Monk", hook: "h", turn: "t", questions: [], now: { why: "w", date: "2027-01-08" }, sources: [], scores: { surprise: 1, map: 1, now: 1, fresh: 1 } } as never], { list: "2026-12-29", from: "list" });
  await approved(w, "calm", "words");
  const { html } = await page("/"), on = cardsOn(html), next = (slug: string) => nextIn(on[slug]);
  assert.deepEqual(next("tide"), ["/create/tide/words", "Fix text"]);
  assert.deepEqual(next("empty"), ["/create/empty/words", "Write text"]);
  assert.deepEqual(next("visa"), ["/create/visa/words", "Write text"]);
  assert.deepEqual(next("calm"), ["/create/calm/words", "Fix text"]); // approved, and too short all the same
  put({ "topics/calm/story.ts": sound("calm") });
  await approved(w, "calm", "words");
  assert.deepEqual(nextIn(cardsOn((await page("/")).html).calm), ["/create/calm", "Make design"]);
  assert.equal((await page("/create/calm")).headers.location, "/create/calm/look"); // the same step
  assert.deepEqual(next("coast"), ["/post/coast", "Open post"]); // a reel has no wizard
  assert.match(html, /<section class="lost".*?<a class="card" href="\/post\/broken">.*?<p class="fix">This post can’t be read/s);
  assert.match((await page("/post/tide")).html, /href="\/create\/tide\/words">(<svg.*?<\/svg>)<span>Fix text/);
  assert.ok(html.lastIndexOf('<article class="m">') < html.indexOf('<section class="soon"'));
});

test("a post that was only begun has its opening line, and is not said to have things to fix in a text nobody wrote", async () => {
  const w = await wizard(), { put, page } = w, opening = "The sea took a town in one night.";
  put({ "topics/calm/story.ts": story("calm", { lines: [{ caption: opening }] }), "topics/town/carousel.ts": `export const carousel = ${JSON.stringify({ slug: "town", title: "The town", type: "tips", slides: [{ kind: "cover", alt: "", words: { title: opening } }], caption: "", facts: [{ backs: [], url: "https://a.org/1", checked: "" }], own: [] })};` });
  const on = cardsOn((await page("/")).html);
  for (const slug of ["calm", "town"]) {
    const { html } = await page(`/post/${slug}`);
    assert.deepEqual([nextIn(on[slug]), /No text yet/.test(on[slug]), /to fix/.test(on[slug])], [[`/create/${slug}/words`, "Write text"], true, false], slug);
    assert.match(html, /<b>Text<\/b><span>Not written yet<\/span>/, slug);
    assert.doesNotMatch(html, /class="todo"|to fix/, slug);
  }
});

test("a finished video can be played where there are stills too, and the stills are still there", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "topics/tide/scenes.tsx": "export {}", "topics/none/story.ts": story("none") });
  put({ "out/stories/tide/1.png": "p", "out/stories/tide/2.png": "p", "out/stories/none/1.png": "p", "out/instagram/tide.mp4": "0123456789" });
  const s = await serve(root), page = async (path: string) => (await ask(s, path)).body.toString(), html = await page("/post/tide");
  const [, src] = /<video src="(\/video\/tide\?\d+)" controls playsinline preload="metadata" aria-label="The video: The &lt;b&gt;tide&lt;\/b&gt; that waits"><\/video>/.exec(html)!;
  const film = await ask(s, src);
  assert.deepEqual([film.status, film.headers["content-type"], film.headers["accept-ranges"], film.body.toString()], [200, "video/mp4", "bytes", "0123456789"]);
  assert.match(html, /<img src="\/picture\/tide\/2\?\d+" alt="It has done so for 300 years\." hidden>/); // the first with something to fix, shown once it is asked for
  assert.deepEqual([...html.matchAll(/<button type="button" data-n="(\w+)" aria-pressed="(\w+)"/g)].map((m) => `${m[1]} ${m[2]}`), ["video true", "1 false", "2 false"]);
  assert.doesNotMatch(html, /is out of date/);
  assert.doesNotMatch(await page("/post/none"), /<video|data-n="video"/);
  const on = cardsOn(await page("/"));
  assert.deepEqual([on.tide, on.none].map((c) => c.includes('<span class="mark"><span class="hid">The video is made</span></span>')), [true, false]);
});

test("a video that is older than the post says so, and what changed", async () => {
  const { root, put } = folder(), files = { "topics/tide/story.ts": story("tide"), "topics/tide/scenes.tsx": "export {}" };
  put(files);
  put({ "out/instagram/tide.mp4": "v", "out/stories/tide/1.png": "p" });
  const s = await serve(root), note = async () => plain(/<p class="note warn">.*?<\/p>/s.exec((await ask(s, "/post/tide")).body.toString())?.[0] ?? "");
  assert.equal(await note(), "");
  put({ "topics/tide/scenes.tsx": "export { }", "public/tide/voice.mp3": "voice" });
  assert.equal(await note(), "|This video is out of date.|Its design and its recording changed after it was made.|");
  assert.equal((await detail("tide", root, NOW)).steps.find((x) => x.name === "Video")!.says, "Out of date");
  put({ "out/instagram/tide.mp4": "new" });
  assert.equal(await note(), "");
});

test("a video is handed over in any part a player asks for", async () => {
  const { root, put } = folder();
  put({ "topics/tide/story.ts": story("tide"), "out/instagram/tide.mp4": "0123456789" });
  const s = await serve(root), get = async (range: string, method = "GET") => { const { status, headers, body } = await ask(s, "/video/tide?1", { method, headers: { range } }); return [status, headers["content-range"], headers["content-length"], body.toString()]; };
  assert.deepEqual(await get("bytes=0-1"), [206, "bytes 0-1/10", "2", "01"]); // what Safari asks first
  assert.deepEqual(await get("bytes=0-"), [206, "bytes 0-9/10", "10", "0123456789"]);
  assert.deepEqual(await get("bytes=7-"), [206, "bytes 7-9/10", "3", "789"]);
  assert.deepEqual(await get("bytes=-3"), [206, "bytes 7-9/10", "3", "789"]);
  assert.deepEqual(await get("bytes=8-99"), [206, "bytes 8-9/10", "2", "89"]);
  assert.deepEqual(await get("bytes=0-1", "HEAD"), [206, "bytes 0-1/10", "2", ""]);
  assert.deepEqual((await get("bytes=10-")).slice(0, 2), [416, "bytes */10"]);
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
  assert.match(page, /src="\/picture\/one\/2[?"][^>]*alt="It has done so for 300 years\."/);
  assert.doesNotMatch(page, /Picture 1|alt="Line 1 is here|picture\/one\/1/);
  assert.equal((await ask(s, "/picture/one/2")).body.toString(), "second");
  assert.equal((await ask(s, "/picture/one/1")).status, 404);
  assert.doesNotMatch((await ask(s, "/post/cut")).body.toString(), /picture\/cut\/3/);
});

test("a picture that is only a link to a missing file is left out, and the others stay", () => {
  const { root } = folder(), dir = join(root, "out", "stories", "gone-picture");
  mkdirSync(dir, { recursive: true });
  for (const n of ["01", "03"]) writeFileSync(join(dir, `${n}.png`), "png");
  symlinkSync(join(root, "nowhere.png"), join(dir, "02.png"));
  assert.deepEqual(picturesOf(root, "gone-picture", "story").map((p) => p.file), ["01", "03"].map((n) => join("out", "stories", "gone-picture", `${n}.png`)));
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
    assert.match(page, /that waits<\/h3>/);
    assert.match(/<section class="soon".*?<\/section>/s.exec(page)?.[0] ?? "", why);
  }
});

test("an idea of a kind that is misspelt is named with the kind as it is written, so that it can be put right", async () => {
  const { root, put } = folder();
  put({ "ideas/2026-12-25/shortlist.json": [{ title: "Tejas", kind: "defense", hook: "h", turn: "t", questions: [], now: { why: "w" }, sources: [], scores: {} }] });
  const { status, body } = await ask(await serve(root), "/ideas");
  assert.equal(status, 200);
  assert.match(bodyOf(body.toString()), /1 idea could not be opened and is not shown: “Tejas” \(its topic “defense” is not known\)\./);
});

test("an idea with a part missing does not take the other ideas off the page with the posts", async () => {
  const w = await wizard(), idea = (title: string, more: object = {}) => ({ title, hook: `${title} hook`, turn: "t", questions: [], now: { why: "w", date: "2027-01-08" }, sources: [], scores: {}, ...more }) as never;
  w.memory.addIdeas([idea("Monk"), { title: "Half" } as never], { list: "2026-12-29", from: "list" });
  const { html } = await w.page("/"), soon = /<section[^>]*class="soon".*?<\/section>/s.exec(html)![0];
  assert.match(soon, /Monk hook/);
  assert.doesNotMatch(soon, /Half|undefined|Cannot read/);
});

test("when the ideas can't be read at all, the page with the posts says so in plain words", async () => {
  const w = await wizard();
  w.memory.ideas = () => { throw new TypeError("Cannot read properties of undefined (reading 'map')"); };
  const { html } = await w.page("/"), soon = /<section[^>]*class="soon".*?<\/section>/s.exec(html)![0];
  assert.match(soon, /<p class="fix">Your ideas could not be opened\.<\/p>/);
  assert.doesNotMatch(soon, /Cannot read/);
});

test("a screen left open overnight takes a result noted the next day", async () => {
  const { root, put } = folder();
  let now = new Date(2099, 0, 1, 12);
  put({ "topics/tide/story.ts": story("tide"), "ideas/2026-12-25/shortlist.json": [], "results.json": [{ post: "tide", where: "insta", kind: "story", format: "story", posted: "2098-12-25", read: "2099-01-02", views: 100 }] });
  const s = await serve(root, () => now, { views: true }), get = async (path: string) => (await ask(s, path)).status;
  assert.equal(await get("/results"), 500); // a day too early
  now = new Date(2099, 0, 2, 12);
  assert.deepEqual([await get("/"), await get("/ideas"), await get("/results")], [200, 200, 200]);
  assert.doesNotMatch((await ask(s, "/")).body.toString(), /has not come yet/);
});

test("the address it gives is its own, also when another program has the same number on localhost", async () => {
  // A number that is free at 127.0.0.1 too: only then is it this screen's to take.
  const free = (port: number) => new Promise<boolean>((ok) => {
    const s = createServer().on("error", () => ok(false)).listen(port, "127.0.0.1", () => s.close(() => ok(true)));
  });
  let port = 0;
  do {
    const other = createServer((_, res) => res.end("another program"));
    servers.push(other);
    await new Promise<void>((ok) => other.listen(0, "::1", ok));
    port = (other.address() as AddressInfo).port;
  } while (!(await free(port)));
  const { root } = folder();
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

// ---- the wizard ----
const wizard = async (changes: Partial<Record<StepName, Partial<StepModule>>> = {}, given: AppOptions = {}) => {
  const w = setUp(), done: { step: string; body: Body }[] = [];
  const modules = Object.fromEntries(STEPS.map((step) => [step, {
    page: async (_: Ctx, at: object) => ({ title: `The ${step} page`, body: `${group(act("Do it", `${step}/note`))}<i>${safe(JSON.stringify(at))}</i>` }),
    actions: { note: async (_: Ctx, body: Body) => (done.push({ step, body }), {}) }, ...changes[step],
  }])) as Record<StepName, StepModule>;
  w.put({ "topics/tide/story.ts": story("tide"), "topics/coast/reel.ts": "export {}", "topics/visa/carousel.ts": `export const carousel = ${JSON.stringify({ slug: "visa", title: "Visa", slides: [], sources: [] })};` });
  const s = await serve(w.root, () => NOW, { memory: w.memory, runner: w.ctx.runner, connected: async () => "ready", modules, ...given }), { port } = s.address() as AddressInfo;
  const page = async (path: string) => { const r = await ask(s, path); return { ...r, html: r.body.toString() }; };
  const secret = /<meta name="jauntcut" content="([^"]+)">/.exec((await page("/")).html)![1];
  const good = { origin: `http://localhost:${port}`, "content-type": "application/json", "x-jauntcut": secret };
  const send = async (does: string, body: unknown, headers: Record<string, string | undefined> = {}, host?: string) => {
    const all = Object.fromEntries(Object.entries({ ...good, ...headers }).filter(([, v]) => v !== undefined)) as Record<string, string>;
    const r = await ask(s, `/do/${does}`, { method: "POST", host, headers: all, body: typeof body === "string" ? body : JSON.stringify(body) });
    return { status: r.status, said: JSON.parse(r.body.toString()) as { why?: string; go?: string; job?: number; say?: string } };
  };
  return { ...w, s, port, page, send, secret, done };
};
const approved = async (w: { memory: Ctx["memory"]; root: string }, slug: string, ...steps: ("words" | "look" | "voice")[]) => {
  for (const step of steps) await approve(w.memory, w.root, slug, step, (await stateOf(w.memory, w.root, slug)).prints[step], NOW);
};

test("the plan that Settings asks for by itself holds up no press, and has nobody look for the assistant anew", async () => {
  let answer = () => {}, looked = 0;
  const does: string[] = [], waits = new Promise<void>((ok) => { answer = ok; });
  const its = { ...settings, actions: { plan: async () => { does.push("plan"); await waits; return { say: "Read", changed: true, more: "no" } as never; }, paid: async () => (does.push("paid"), {}) } };
  const { send } = await wizard({}, { settings: its, connected: async () => (looked++, "ready") }), plan = send("settings/plan", {});
  while (!does.length) await new Promise((ok) => setTimeout(ok, 5));
  const before = looked;
  assert.equal((await send("settings/paid", {})).status, 200);
  assert.deepEqual(does, ["plan", "paid"], "the press was answered while the plan was still being read");
  assert.ok(looked > before, "a press in Settings does look anew");
  const then = looked;
  answer();
  assert.deepEqual((await plan).said, { say: "Read", changed: true });
  await send("settings/plan", {});
  assert.equal(looked, then + 1, "once after the press before it, and the plan asks for no more");
  await send("settings/plan", {});
  assert.equal(looked, then + 1);
});

test("only the screen's own pages can ask for something: anything else is refused with nothing done", async () => {
  const { send, done, port, s, secret } = await wizard(), slug = { slug: "tide" };
  const other = await serve(folder().root), wrong = /content="([^"]+)"><script/.exec((await ask(other, "/")).body.toString())![1];
  assert.notEqual(wrong, secret); // made at each start
  for (const [what, headers, host] of [
    ["another website", { origin: "https://evil.example" }], ["another program on this Mac", { origin: `http://localhost:${port + 1}` }], ["https", { origin: `https://localhost:${port}` }],
    ["no origin", { origin: undefined }], ["a hidden origin", { origin: "null" }], ["the other name of this Mac", { origin: `http://127.0.0.1:${port}` }],
    ["no secret", { "x-jauntcut": undefined }], ["an empty secret", { "x-jauntcut": "" }], ["another start's secret", { "x-jauntcut": wrong }], ["a longer secret", { "x-jauntcut": `${secret}a` }], ["part of the secret", { "x-jauntcut": secret.slice(0, -1) }],
    ["what a form sends", { "content-type": "text/plain" }], ["no type", { "content-type": undefined }], ["a type with ours in it", { "content-type": "text/plain; application/json" }],
    ["another host", {}, `evil.example:${port}`], ["another host that says it is its own", { origin: `http://evil.example:${port}` }, `evil.example:${port}`], ["another number", { origin: `http://localhost:${port + 1}` }, `localhost:${port + 1}`],
  ] as [string, Record<string, string | undefined>, string?][]) {
    const r = await send("words/note", slug, headers, host).catch(() => ({ status: 403 })); // another host is answered without JSON, as for a page
    assert.equal(r.status, 403, what);
  }
  for (const method of ["GET", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS"]) assert.equal((await ask(s, "/do/words/note", { method, headers: { origin: `http://localhost:${port}`, "x-jauntcut": secret } })).status, 405, method);
  assert.equal(done.length, 0);
  assert.equal((await send("words/note", slug)).status, 200);
  assert.equal((await send("words/note", slug, { origin: `http://127.0.0.1:${port}` }, `127.0.0.1:${port}`)).status, 200);
  assert.equal(done.length, 2);
});

test("what is sent has to be readable, small, and for a button, a post and a step that are there", async () => {
  const w = await wizard(), { send, done } = w, big = JSON.stringify({ slug: "tide", text: "x".repeat(1024 * 1024) });
  for (const [does, body, status] of [
    ["words/note", big, 413], ["words/note", "{", 400], ["words/note", "[]", 400], ["words/note", "null", 400], ["words/note", "", 400],
    ["words/none", {}, 404], ["words/constructor", { slug: "tide" }, 404], ["words/__proto__", { slug: "tide" }, 404], ["none/note", {}, 404], ["words", {}, 404], ["words/note/more", {}, 404], ["job/none", {}, 404],
    ["words/note", {}, 404], ["words/note", { slug: "none" }, 404], ["words/note", { slug: "../topics/tide" }, 404], ["words/note", { slug: "tide." }, 404], ["words/note", { slug: ["tide"] }, 404],
    ["look/note", { slug: "tide" }, 409], ["voice/note", { slug: "tide" }, 409], ["finish/note", { slug: "tide" }, 409], ["words/note", { slug: "coast" }, 400],
  ] as [string, unknown, number][]) assert.equal((await send(does, body)).status, status, `${does} ${JSON.stringify(body).slice(0, 60)}`);
  // Without saying beforehand how long it is.
  const much = await new Promise<number>((ok, no) => {
    const r = request({ port: w.port, host: "127.0.0.1", path: "/do/words/note", method: "POST", headers: { host: `localhost:${w.port}`, origin: `http://localhost:${w.port}`, "content-type": "application/json", "x-jauntcut": w.secret, "transfer-encoding": "chunked" } }, (res) => { ok(res.statusCode!); res.resume(); });
    r.on("error", no);
    r.write(big);
    r.end();
  });
  assert.equal(much, 413);
  // Who never ends what they send is told all the same, after a while.
  const t = Date.now(), slow = await new Promise<number>((ok, no) => {
    const r = request({ port: w.port, host: "127.0.0.1", path: "/do/words/note", method: "POST", headers: { host: `localhost:${w.port}`, origin: `http://localhost:${w.port}`, "content-type": "application/json", "x-jauntcut": w.secret, "transfer-encoding": "chunked" } }, (res) => (res.resume(), ok(res.statusCode!), r.destroy()));
    r.on("error", no);
    r.write(big);
  });
  assert.equal(slow, 413);
  assert.ok(Date.now() - t < 5000);
  assert.equal(done.length, 0);
  await approved(w, "tide", "words");
  assert.equal((await send("look/note", { slug: "tide" })).status, 200);
  assert.equal((await send("voice/note", { slug: "tide" })).status, 409);
  w.put({ "topics/tide/story.ts": story("tide", { title: "Changed by hand" }) });
  assert.equal((await send("look/note", { slug: "tide" })).status, 409); // the approval no longer counts
  assert.deepEqual(done.map((d) => d.step), ["look"]);
});

test("what goes wrong comes back in words, never with where in the code it was", async (t) => {
  const log = t.mock.method(console, "error", () => undefined);
  const { send, page } = await wizard({ words: {
    page: async () => { throw new Error("The page broke"); },
    actions: { refuse: async () => { throw new Refused("Approve the words first"); }, lead: async () => { throw new Refused("Not here", { go: "/there", label: "Go there" }); }, break: async () => { throw new Error("The disk is full"); }, away: async () => ({ go: "//evil.example" }), back: async () => ({ go: "/\\\\evil.example" }), more: async () => ({ say: "Yes", stack: "secret" }) as object },
  } });
  assert.deepEqual(await send("words/refuse", { slug: "tide" }), { status: 400, said: { why: "Approve the words first" } });
  assert.deepEqual(await send("words/lead", { slug: "tide" }), { status: 400, said: { why: "Not here", see: { go: "/there", label: "Go there" } } });
  assert.equal(log.mock.callCount(), 0);
  assert.deepEqual(await send("words/break", { slug: "tide" }), { status: 500, said: { why: "The disk is full" } });
  assert.equal(log.mock.callCount(), 1);
  for (const does of ["words/away", "words/back"]) assert.equal((await send(does, { slug: "tide" })).status, 500, does);
  assert.deepEqual((await send("words/more", { slug: "tide" })).said, { say: "Yes" });
  const { status, html } = await page("/create/tide/words");
  assert.equal(status, 500);
  assert.match(html, /The page broke/);
  assert.doesNotMatch(html, /app_test|\.ts:\d/);
});

test("what is asked of one post is done one after the other, and another post does not wait", async () => {
  const began: string[] = [], over: string[] = [], gates: (() => void)[] = [];
  const { send, put } = await wizard({ words: { actions: { slow: async (_, b) => {
    began.push(`${b.slug} ${b.n}`);
    await new Promise<void>((ok) => gates.push(ok));
    over.push(`${b.slug} ${b.n}`);
    if (b.n === 1) throw new Refused("no");
    return {};
  } } } });
  put({ "topics/monk/story.ts": story("monk") });
  const until = async (n: number) => { while (began.length < n) await new Promise((ok) => setTimeout(ok, 5)); };
  const one = send("words/slow", { slug: "tide", n: 1 });
  await until(1);
  const two = send("words/slow", { slug: "tide", n: 2 }), other = send("words/slow", { slug: "monk", n: 3 });
  await until(2);
  await new Promise((ok) => setTimeout(ok, 50));
  assert.deepEqual(began, ["tide 1", "monk 3"]);
  gates[0]();
  assert.equal((await one).status, 400);
  await until(3); // also after one that was refused
  assert.deepEqual([began[2], over], ["tide 2", ["tide 1"]]);
  gates[1]();
  gates[2]();
  assert.deepEqual([(await two).status, (await other).status], [200, 200]);
});

test("a page may show one other address, where a post plays, and only once something plays", async () => {
  let origin: string | undefined, closed = 0;
  const live = { origin: () => origin, at: async (slug: string) => `${(origin = "http://127.0.0.1:65000")}/token/${slug}/`, close: async () => void closed++ };
  const w = await wizard({ look: { page: async (ctx) => ({ title: "Look", body: `<i>${await ctx.live!.at("tide", "v")}</i>` }) } }, { live }), csp = async (path: string) => String((await w.page(path)).headers["content-security-policy"]);
  await approved(w, "tide", "words");
  assert.doesNotMatch(await csp("/"), /frame-src/); // then default-src 'none' holds
  assert.match(await csp("/create/tide/look"), /; frame-src http:\/\/127\.0\.0\.1:65000\/; /);
  await new Promise((ok) => w.s.close(ok));
  for (let i = 0; i < 100 && !closed; i++) await new Promise((ok) => setTimeout(ok, 10));
  assert.equal(closed, 1);
});

test("the wizard opens at the first step that is not approved, and never past it", async () => {
  const w = await wizard(), { page, memory } = w, to = async (path: string) => { const { status, headers } = await page(path); return [status, headers.location]; };
  const [id] = memory.addIdeas([{ title: "x" } as never], { list: "2026-12-29", from: "list" });
  assert.match((await page("/create")).html, /The idea page/);
  assert.match((await page(`/create/directions/${id}`)).html, /The directions page.*&quot;idea&quot;:1/s);
  for (const path of ["/create/directions/99", "/create/directions/0", "/create/directions/x", "/create/none", "/create/none/words", "/create/tide/idea/file/a.jpg", "/create/none/idea", "/create/coast/directions", "/create/tide/none", "/create/tide/words/more", "/create/tide./words", "/create/..%2ftide", "/create/coast/words", "/settings/none", "/job/1", "/job/x", "/job"]) assert.equal((await page(path)).status, 404, path);
  assert.deepEqual(await to("/create/tide"), [302, "/create/tide/words"]);
  for (const step of ["look", "voice", "finish"]) assert.deepEqual(await to(`/create/tide/${step}`), [302, "/create/tide/words"], step);
  assert.deepEqual(await to("/create/coast"), [302, "/post/coast"]); // a reel keeps today's page
  await approved(w, "tide", "words", "look");
  assert.deepEqual(await to("/create/tide"), [302, "/create/tide/voice"]);
  assert.equal((await page("/create/tide/words")).status, 200);
  assert.deepEqual(await to("/create/tide/finish"), [302, "/create/tide/voice"]);
  await approved(w, "visa", "words");
  assert.deepEqual(await to("/create/visa/finish"), [302, "/create/visa/look"]);
});

test("the pictures of a direction come from that idea's own folder, and only as pictures", async () => {
  const at = { root: "" }, file = async (_: Ctx, idea: string, name: string) => ({ "a.jpg": { file: join(at.root, ".cache/directions", idea, "a.jpg"), type: "image/jpeg" }, "up.jpg": { file: join(at.root, ".cache/directions/2/b.jpg"), type: "image/jpeg" }, "a.html": { file: join(at.root, ".cache/directions/1/a.jpg"), type: "text/html" } })[name];
  const w = await wizard({ directions: { file } });
  at.root = w.root;
  w.put({ ".cache/directions/1/a.jpg": "one", ".cache/directions/2/b.jpg": "two" });
  const got = await w.page("/create/directions/1/file/a.jpg");
  assert.deepEqual([got.status, got.headers["content-type"], got.html], [200, "image/jpeg", "one"]);
  for (const path of ["up.jpg", "a.html", "none.jpg", "..%2f2%2fb.jpg"]) assert.equal((await w.page(`/create/directions/1/file/${path}`)).status, 404, path);
  for (const path of ["/create/directions/..%2f1/file/a.jpg", "/create/directions/file/a.jpg", "/create/directions/1/file"]) assert.equal((await w.page(path)).status, 404, path);
});

test("the idea and the outline of a post can always be opened from the steps on top", async () => {
  const w = await wizard(), { page, memory } = w, to = async (path: string) => { const { status, headers } = await page(path); return [status, headers.location]; };
  w.put({ "topics/bare/story.ts": `export const story = ${JSON.stringify({ slug: "bare", title: "Bare", lines: [{ caption: "" }], sources: [] })};` });
  // No text yet: they can be chosen anew. Of a post nobody noted an idea for, the outline has to wait for one.
  assert.deepEqual([await to("/create/bare/idea"), await to("/create/bare/directions")], [[302, "/create?post=bare"], [302, "/create?post=bare"]]);
  const [id] = memory.addIdeas([{ title: "Bare" }] as never[], { list: "2026-12-29", from: "list" });
  assert.equal((await to("/create/bare/directions"))[1], "/create?post=bare", "an idea that was never used is not its own");
  memory.setIdea(id, "made");
  assert.equal((await to("/create/bare/directions"))[1], `/create/directions/${id}?post=bare`, "from before it was noted: the used one with its title");
  // With its text written they open as a page of the post.
  for (const step of ["idea", "directions"]) {
    const { status, html } = await page(`/create/tide/${step}`);
    assert.deepEqual([status, html.includes(`The ${step} page`), html.includes("&quot;slug&quot;:&quot;tide&quot;")], [200, true, true], step);
  }
});

test("the steps say which are done, which one this is and which are not open yet", async () => {
  const w = await wizard(), { page } = w;
  await approved(w, "tide", "words");
  // Its icon and the line at the step that is open are drawings, and stand beside its name.
  const way = async (path: string) => [...(await page(path)).html.replace(/<svg.*?<\/svg>/gs, "").matchAll(/<li class="(done)?"( aria-current="step")?>(?:<a href="([^"]+)">|<span class="at">)<span>([\w ]+)<\/span><\/(?:a|span)><span class="hid">([^<]*)/g)].map((m) => `${m[4]}${m[2] ? "*" : ""}${m[5]}${m[3] ? ` ${m[3]}` : ""}`);
  const back = (slug: string) => [`Idea, done /create/${slug}/idea`, `Outline, done /create/${slug}/directions`]; // those two can always be opened again
  assert.deepEqual(await way("/create"), ["Idea*", "Outline, not open yet", "Research, not open yet", "Design, not open yet", "Voice, not open yet", "Preview, not open yet", "Final files, not open yet"]);
  assert.deepEqual(await way("/create/tide/words"), [...back("tide"), "Research*", "Design /create/tide/look", "Voice, not open yet", "Preview, not open yet", "Final files, not open yet"]);
  assert.deepEqual(await way("/create/tide/look"), [...back("tide"), "Research, done /create/tide/words", "Design*", "Voice, not open yet", "Preview, not open yet", "Final files, not open yet"]);
  assert.deepEqual(await way("/create/visa/words"), [...back("visa"), "Research*", "Design, not open yet", "Preview, not open yet", "Final files, not open yet"]); // a carousel has no voice
  // Known which idea it came from: that one and its directions can be gone back to, with the post's own steps on top.
  const [id, other] = w.memory.addIdeas([{ title: "x" }, { title: "y" }] as never[], { list: "2026-12-29", from: "list" });
  w.memory.keepPost({ slug: "tide", idea: id, started: NOW.toISOString() });
  const [idea, direction] = back("tide"), rest = ["Research, done /create/tide/words", "Design /create/tide/look", "Voice, not open yet", "Preview, not open yet", "Final files, not open yet"];
  assert.deepEqual((await way("/create/tide/words")).slice(0, 2), [idea, direction]);
  assert.deepEqual(await way("/create?post=tide"), ["Idea*", direction, ...rest]);
  assert.deepEqual(await way(`/create/directions/${id}?post=tide`), [idea, "Outline*", ...rest]);
  for (const path of ["/create?post=visa", "/create?post=none", "/create?post=../tide", "/create?post=coast"]) assert.equal((await way(path))[1], "Outline, not open yet", path); // as for a new one
  assert.equal((await way(`/create/directions/${other}?post=tide`))[2], "Research, not open yet"); // not the idea of that post
  // With a design, Preview can be opened though the steps before it wait to be approved. It is not one of those that are done.
  w.put({ "topics/tide/scenes.tsx": "// a design" });
  assert.deepEqual((await way("/create/tide/look")).slice(2), ["Research, done /create/tide/words", "Design*", "Voice, not open yet", "Preview /create/tide/preview", "Final files, not open yet"]);
  assert.match((await page("/")).html, /<a class="b create" href="\/create"><svg [^>]*>[^]*?<\/svg><span>Create post<\/span>/);
  assert.match((await page("/post/tide")).html, /class="b" href="\/create\/tide\/words">/);
  assert.match((await page("/post/visa")).html, /class="b" href="\/create\/visa\/words">/);
  assert.doesNotMatch((await page("/post/coast")).html, /href="\/create\/coast/);
});

test("a title can't run as code, or take the place of what the server puts in the page", async () => {
  const { page, put, secret } = await wizard();
  put({ "topics/tide/story.ts": story("tide", { title: "@SECRET@ @NONCE@ @TAG@ </header><script>x</script>" }) });
  for (const path of ["/", "/post/tide", "/create/tide/words"]) {
    const { html, headers } = await page(path), nonce = /'nonce-([^']+)'/.exec(String(headers["content-security-policy"]))![1];
    assert.equal(html.split(secret).length, 2, path); // once
    assert.equal(html.split(nonce).length, 2, path);
    assert.match(html, /@SECRET@ @NONCE@ @TAG@ &lt;\/header&gt;/);
    assert.equal(html.match(/<script/g)!.length, 1);
    assert.doesNotMatch(html.replace(/<script.*?<\/script>/s, ""), /\son[a-z]+=/);
  }
});

test("the script of the pages can be read by a browser", () => {
  assert.doesNotThrow(() => new Script(`{${CLIENT}}`));
});
test("all of the script on a page can be read by a browser, and it finds the line that is read out", async () => {
  const html = (await ask(await serve(folder().root), "/")).body.toString();
  assert.doesNotThrow(() => new Script(/<script[^>]*>(.*?)<\/script>/s.exec(html)![1]));
  assert.equal(html.match(/<p class="hid" role="status" id="spoken">/g)?.length, 1);
});

test("a job is followed without what it handed in, and is shown on every page with Stop", async () => {
  const w = await wizard({ words: { page: async ({ memory }) => ({ title: "Words", body: memory.jobs().map(jobBox).join("") }) } }), { memory, page, send } = w;
  const id = memory.addJob({ kind: "words", what: "Writing <the words>", slug: "tide", input: { secret: "input" } }, NOW);
  memory.changeJob(id, { state: "going", result: { secret: "result" }, session: "session" });
  memory.sayInJob(id, "Reading usgs.gov");
  const { status, html, headers } = await page(`/job/${id}`);
  assert.equal(status, 200);
  assert.match(String(headers["content-type"]), /json/);
  assert.deepEqual(JSON.parse(html), { id, state: "going", what: "Writing <the words>", said: ["Reading usgs.gov"], began: NOW.toISOString(), goOn: true });
  const boxes = async (path: string) => (await page(path)).html.split(`data-job="${id}"`).length - 1;
  assert.deepEqual([await boxes("/"), await boxes("/ideas"), await boxes("/settings"), await boxes("/create"), await boxes("/create/tide/words")], [1, 1, 1, 1, 2], "on its own page it stands in the panel too");
  assert.match((await page("/")).html, /Writing &lt;the words&gt;/);
  // A new line is followed by the page: it is no reason to load it again.
  const tag = (await page("/")).headers.etag;
  memory.sayInJob(id, "Reading nasa.gov");
  assert.equal((await page("/")).headers.etag, tag);
  // Nor is one that begins elsewhere: the page asks for what runs now and puts it in its bar.
  const runs = async () => (JSON.parse((await page("/job/running")).html) as { now: string }).now, second = memory.addJob({ kind: "explore", what: "Finding <ideas>", input: { secret: "input" } }, NOW);
  assert.equal((await page("/")).headers.etag, tag);
  assert.deepEqual([...(await runs()).matchAll(/data-job="(\d+)" data-state="(\w+)"/g)].map((m) => [Number(m[1]), m[2]]), [[id, "going"], [second, "waiting"]]);
  assert.match(await runs(), /Finding &lt;ideas&gt;/);
  assert.doesNotMatch(await runs(), /secret|input/);
  memory.changeJob(second, { state: "done" });
  assert.deepEqual(await send("job/stop", { id }), { status: 200, said: {} });
  assert.equal(memory.job(id)!.state, "stopped");
  assert.equal(await boxes("/"), 0);
  assert.equal(await runs(), "");
  // What a window that was killed has left is not shown as if it went on.
  const gone = spawnSync(process.execPath, ["-e", ""]).pid, left = memory.addJob({ kind: "explore", what: "Left", pid: gone }, NOW);
  memory.changeJob(left, { state: "going" });
  assert.deepEqual([await runs(), memory.job(left)!.state], ["", "stopped"]);
  memory.changeJob(id, { settled: true, why: "Closed, as you approved the look meanwhile" });
  assert.equal(JSON.parse((await page(`/job/${id}`)).html).goOn, false);
  assert.deepEqual(await send("job/go-on", { id }), { status: 400, said: { why: "Closed, as you approved the look meanwhile. Reload the page" } });
  // One that failed says why in its box already, so neither that nor what a command said comes again beside the button.
  memory.changeJob(id, { state: "failed", why: `It stopped unexpectedly. Try again${DETAILS}exit 3: raw` });
  assert.deepEqual(await send("job/go-on", { id }), { status: 400, said: { why: "This is already finished. Reload the page" } });
  memory.changeJob(id, { settled: false, why: undefined });
  assert.deepEqual(await send("job/go-on", { id }), { status: 200, said: { job: id } });
  memory.changeJob(id, { state: "done" });
  assert.equal((await send("job/go-on", { id })).status, 400);
  for (const bad of [{}, { id: 99 }, { id: "x" }]) assert.equal((await send("job/stop", bad)).status, 400);
});

test("going on never records a voice or starts a video: that has a button which says what it costs", async () => {
  const went: number[] = [], w = setUp(), { memory } = w;
  const { page, send } = await wizard({}, { memory, runner: { ...w.ctx.runner, goOn: (id) => (went.push(id), id) } });
  const job = (steps: unknown, result?: unknown, kind = "run") => {
    const id = memory.addJob({ kind, what: "x", input: { steps } }, NOW);
    memory.changeJob(id, { state: "stopped", ...(result === undefined ? {} : { result }) });
    return id;
  };
  const of = async (id: number) => JSON.parse((await page(`/job/${id}`)).html) as { goOn: boolean; paid?: true }, says = async (id: number) => (await of(id)).goOn;
  const voice = [["voice", "tide"], ["sound", "tide"], ["frames", "tide"]], video = [["check", "tide"], ["render", "tide"], ["pack", "tide"]];
  for (const [what, id] of Object.entries({
    voice: job(voice), "voice, none done": job(voice, { did: 0 }), video: job(video), "video, checked": job(video, { did: 1 }), "a second voice": job([["voice", "a"], ["voice", "b"]], { did: 1 }),
    "a count that is none": job(voice, { did: "1" }), "a count below none": job(voice, { did: -1 }), "half a step": job(voice, { did: 0.5 }), "no result to read": job(voice, null),
  })) {
    assert.equal(await says(id), false, what);
    assert.deepEqual(await send("job/go-on", { id }), { status: 400, said: { why: "Continue this from the post. You see the cost there first" } }, what);
  }
  assert.deepEqual(went, []);
  const fine = [job(voice, { did: 1 }), job(video, { did: 2 }), job([["sound", "voice"], ["frames", "render"]]), job(undefined, undefined, "words")];
  for (const id of fine) {
    assert.equal(await says(id), true);
    assert.equal((await send("job/go-on", { id })).status, 200);
  }
  assert.deepEqual(went, fine);
  // Whether stopping it now may still be charged: only while a recording is to come, and not one that was paid for before.
  const costs = async (steps: unknown, result?: unknown) => (await of(job(steps, result))).paid;
  assert.deepEqual([await costs(voice), await costs(voice, { did: 0 }), await costs([["voice", "tide", "again"]])], [true, true, true]);
  assert.deepEqual([await costs(voice, { did: 1 }), await costs(video), await costs([["voice", "tide", "kept"]]), await costs([["sound", "voice"]])], [undefined, undefined, undefined, undefined]);
});

test("a step hands over its own pictures and sounds, in parts, and nothing else", async () => {
  const outside = folder();
  outside.put({ "a.mp3": "outside" });
  const asked: string[] = [];
  const w = await wizard({ words: { file: async ({ root }, slug, name) => {
    asked.push(`${slug} ${name}`);
    return ({ "a.mp3": { file: join(root, "public/tide/a.mp3"), type: "audio/mpeg" }, "page.html": { file: join(root, "public/tide/a.mp3"), type: "text/html" }, "drawing.svg": { file: join(root, "public/tide/a.mp3"), type: "image/svg+xml" }, "far.mp3": { file: join(outside.root, "a.mp3"), type: "audio/mpeg" }, "gone.mp3": { file: join(root, "gone"), type: "audio/mpeg" } } as Record<string, { file: string; type: string }>)[name];
  } } });
  w.put({ "public/tide/a.mp3": "0123456789" });
  const at = "/create/tide/words/file/", part = await ask(w.s, `${at}a.mp3`, { headers: { range: "bytes=2-4" } });
  assert.deepEqual([part.status, part.headers["content-type"], part.headers["content-range"], part.body.toString()], [206, "audio/mpeg", "bytes 2-4/10", "234"]);
  for (const name of ["page.html", "drawing.svg", "far.mp3", "gone.mp3", "none.mp3"]) assert.equal((await w.page(at + name)).status, 404, name);
  asked.length = 0;
  for (const name of ["..%2f..%2f.env", ".env", "%2e%2e", "a%5cb", "a%00", "%E0%A4%A", ""]) assert.equal((await w.page(at + name)).status, 404, name);
  for (const path of ["/create/tide/look/file/a.mp3", "/create/tide/words/other/a.mp3", "/create/none/words/file/a.mp3"]) assert.equal((await w.page(path)).status, 404, path);
  assert.deepEqual(asked, []);
});

test("no route follows a link out of the folder its files belong in", async () => {
  const far = folder();
  far.put({ "1.png": "SECRET far", "tide.mp4": "SECRET far", "steps.html": "SECRET far", "a.mp3": "SECRET far" });
  const routes = [["/picture/tide/1", "out/stories/tide/1.png"], ["/picture/visa/1", "out/carousels/visa/1.jpg"], ["/video/tide", "out/instagram/tide.mp4"], ["/steps/tide", "out/packs/tide/steps.html"], ["/create/tide/words/file/a.mp3", "public/tide/a.mp3"]] as const;
  for (const [path, file] of routes) {
    const w = await wizard({ words: { file: async ({ root }) => ({ file: join(root, "public/tide/a.mp3"), type: "audio/mpeg" }) } }), at = join(w.root, file), name = file.split("/").at(-1)!;
    w.put({ ".env": "SECRET key", "topics/tide/notes.txt": "SECRET notes", "public/monk/a.mp3": "SECRET other post", [file]: "fine", [`${dirname(file)}/other.bin`]: "beside it" });
    const got = async () => { const { status, body } = await ask(w.s, path); return [status, body.toString()] as const; };
    assert.deepEqual(await got(), [200, "fine"], path);
    for (const to of [".env", "jauntcut.db", "jauntcut.db-wal", "topics/tide/notes.txt", "topics/tide/story.ts", "public/monk/a.mp3"].map((f) => join(w.root, f)).concat(join(far.root, "1.png"), "/etc/hosts", join(w.root, dirname(file)))) {
      rmSync(at, { recursive: true });
      symlinkSync(to, at);
      const [status, body] = await got();
      assert.equal(status, 404, `${path} to ${to}`);
      assert.doesNotMatch(body, /SECRET|SQLite|localhost\n/);
    }
    // One in the same folder is as good as the file itself.
    rmSync(at);
    symlinkSync("other.bin", at);
    assert.deepEqual(await got(), [200, "beside it"], path);
    // The folder itself is a link, to one with a file of that name.
    rmSync(dirname(at), { recursive: true });
    far.put({ [name]: "SECRET far" });
    symlinkSync(far.root, dirname(at));
    assert.equal((await got())[0], 404, `${path}, folder`);
  }
});

test("no page can be shown inside another, and the packed steps are kept apart from this screen", async () => {
  const w = await wizard(), policy = async (path: string, how: Parameters<typeof ask>[2] = {}) => String((await ask(w.s, path, how)).headers["content-security-policy"]);
  w.put({ "out/packs/tide/steps.html": "<h1>Steps</h1>", "out/stories/tide/1.png": "p", "out/instagram/tide.mp4": "v" });
  for (const path of ["/", "/post/tide", "/ideas", "/results", "/settings", "/create", "/create/tide", "/create/tide/words", "/steps/tide", "/none", "/picture/tide/1", "/video/tide", "/job/1"]) assert.match(await policy(path), /frame-ancestors 'none'/, path);
  for (const how of [{ host: "evil.example" }, { method: "PUT" }]) assert.match(await policy("/", how), /frame-ancestors 'none'/);
  const steps = (await policy("/steps/tide")).split("; ");
  assert.ok(steps.includes("sandbox allow-scripts")); // and not allow-same-origin, which would undo it
  assert.ok(steps.includes("default-src 'none'")); // so it can ask nobody for anything
});

test("closing it stops the jobs before the memory is closed", async () => {
  const order: string[] = [], { root } = folder(), w = setUp();
  const s = await serve(root, () => NOW, { memory: Object.assign(w.memory, {}), runner: { ...w.ctx.runner, close: async () => { await new Promise((ok) => setTimeout(ok, 20)); order.push(`runner, ${w.memory.jobs().length} jobs`); } } });
  await Promise.all([(s as ReturnType<typeof appServer>).finish(), (s as ReturnType<typeof appServer>).finish()]);
  assert.deepEqual(order, ["runner, 0 jobs"]);
});

// ---- noting that a post is out ----
test("a packed post is noted as posted on its own page, also one nobody approved step by step", async (t) => {
  const { root, put } = folder(), slide = (kind: string, what: string) => ({ kind, alt: `The ${what} of the fort`, words: { a: `About the ${what}` } });
  const slides = [slide("cover", "gate"), slide("tip", "tower"), slide("tip", "wall"), slide("tip", "well"), slide("summary", "lighthouse")];
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=1080x1350", "-frames:v", "1", "-update", "1", "-pix_fmt", "yuvj420p", "-bitexact", join(root, "a.jpg")]);
  const jpg = readFileSync(join(root, "a.jpg")), made = (slug: string) => ({
    [`topics/${slug}/carousel.ts`]: `export const carousel = ${JSON.stringify({ slug, title: "Galle", type: "tips", slides, caption: "Slow days in Galle. #galle", facts: [] })};`, [`topics/${slug}/slides.tsx`]: "",
  });
  for (const slug of ["fort", "wall"]) {
    put(made(slug));
    put({ [`out/carousels/${slug}/look.jpg`]: jpg });
    put({ [`out/carousels/${slug}/caption.txt`]: "Slow days in Galle. #galle\n", ...Object.fromEntries(slides.map((_, i) => [`out/carousels/${slug}/${i + 1}.jpg`, jpg])) });
  }
  assert.deepEqual((await pack("fort", root, NOW)).problems, []);
  const memory = new Memory(root), s = await serve(root, () => NOW, { memory }), { port } = s.address() as AddressInfo;
  try {
    const page = async (path: string) => (await ask(s, path)).body.toString().replace(/<(script|style)\b.*?<\/\1>/gs, "");
    const secret = /name="jauntcut" content="([^"]+)"/.exec(await page("/"))![1];
    const press = async (name: string, body: object) => {
      const r = await ask(s, `/do/finish/${name}`, { method: "POST", headers: { origin: `http://localhost:${port}`, "content-type": "application/json", "x-jauntcut": secret }, body: JSON.stringify(body) });
      return [r.status, (JSON.parse(r.body.toString()) as { why?: string }).why];
    };
    const button = (name: string) => new RegExp(`data-do="finish/${name}"`);
    assert.match(await page("/post/fort"), button("posted"));
    // Ready: first to the phone, then the caption, what it shows, noting it and its views. The folder can be shown though nothing was approved here.
    const steps = async (slug: string) => [...(await page(`/post/${slug}`)).matchAll(/<li(?: id="(\w+)")?><b>(\d)<\/b><div>.*?<h3>([^<]+)/gs)].map((m) => `${m[2]} ${m[3]}${m[1] ? ` #${m[1]}` : ""}`);
    const [phone, words, alts, noting, ...more] = await steps("fort"), THREE = ["1 Send the slides to your phone", "2 Select all slides in Instagram and paste the caption", "3 Add a picture description to each slide"];
    assert.deepEqual([phone, words, alts, more], [...THREE, []], "views are put away: later.ts");
    assert.doesNotMatch(await page("/post/fort"), /\bviews\b/i);
    const s2 = await serve(root, () => NOW, { memory, views: true }), five = [...(await ask(s2, "/post/fort")).body.toString().matchAll(/<li(?: id="\w+")?><b>(\d)<\/b><div>.*?<h3>([^<]+)/gs)].map((m) => `${m[1]} ${m[2]}`);
    assert.deepEqual([five.length, five.slice(0, 3), five[4]], [5, THREE, "5 A week later, add its views"]);
    assert.match(noting, /^4 .* #posted$/);
    assert.match(await page("/post/fort"), /data-do="finish\/show".*<a class="b q text" href="\/steps\/fort" target="_blank"><svg.*?<\/svg><span>How to post it<\/span><\/a>/s);
    const shown = t.mock.method(finder, "show", async () => undefined);
    assert.equal((await press("show", { slug: "fort" }))[0], 200, "showing a folder waits for no approval");
    assert.equal(shown.mock.callCount(), 1);
    assert.match(await page("/post/wall"), /This post was made outside Create post\. Approve its steps once, then its files can go in one folder\..*<a class="b" href="\/create\/wall"><svg.*?<\/svg><span>Review post<\/span><\/a>/s);
    assert.match(await page("/post/fort"), /<p class="nth soft" role="status">Slide 1 of 5<\/p>/);
    assert.match(await page("/post/fort"), /aria-label="Copy: description of slide 2"/);
    assert.doesNotMatch(await page("/post/wall"), button("posted"), "not packed yet");
    assert.match((await press("posted", { slug: "wall", where: "Instagram", day: "2026-12-28" })).join(" "), /Save the files first/);
    assert.equal((await press("pack", { slug: "fort" }))[0], 409, "what makes files still waits for the approvals");
    assert.deepEqual(await press("posted", { slug: "fort", where: "Instagram", day: "2026-12-28" }), [200, undefined]);
    assert.deepEqual(memory.posted(), [{ post: "fort", where: "Instagram", day: "2026-12-28" }]);
    const list = await page("/"), out = list.indexOf('<h2>Posted <span class="n">1</span></h2>');
    assert.ok(out > 0 && list.indexOf('href="/post/fort"') > out && list.indexOf('href="/post/wall"') < out, "only the one noted has moved");
    assert.match(await page("/post/fort"), /<section id="posted">.*<a class="b q text" href="\/steps\/fort" target="_blank"><svg.*?<\/svg><span>How to post it<\/span><\/a>/s);
    assert.doesNotMatch(await page("/post/fort"), /<h2>What to do next<\/h2>/); // the list says it
    // It can still be put right, noted for another place, or taken back.
    for (const name of ["posted", "put-right", "not-posted"]) assert.match(await page("/post/fort"), button(name), name);
    assert.deepEqual(await press("put-right", { slug: "fort", was: "Instagram", where: "YouTube", day: "2026-12-27" }), [200, undefined]);
    assert.deepEqual(await press("not-posted", { slug: "fort", was: "YouTube" }), [200, undefined]);
    assert.doesNotMatch(await page("/"), /<h2>Posted /);
    assert.match((await press("posted", { slug: "../fort", where: "Instagram", day: "2026-12-28" })).join(" "), /^404 /);
  } finally {
    memory.close();
  }
});

// ---- what a person reads and can press ----
const bodyOf = (html: string) => html.replace(/<(script|style)\b.*?<\/\1>/gs, "");
test("every line about how a post stands has its own plain words, and one that is not known stays as it is", async () => {
  const code = readFileSync(join(__dirname, "next-step.ts"), "utf8");
  for (const [line, shown] of [
    ["only footage, 3 files", "Only clips so far"], ["an empty folder", "Nothing here yet"], ["posted, results noted for insta", "Posted. Results added for insta"], ["posted on instagram, 3 May 2027", "Posted on Instagram, 3 May 2027"],
    ["it needs its map", "The map is missing"], ["started, no slides written yet", "No text yet"], ["started, no lines written yet", "No text yet"], ["1 problem in the words", "1 thing to fix in the text"], ["12 problems in the script", "12 things to fix in the text"],
    ["the words are ready", "Text ready, no design yet"], ["the script is ready", "Text ready, no design yet"], ["designed, not looked at yet", "Design ready to check"], ["drawn, not exported yet", "Design ready, slides not made yet"],
    ["its stills have not passed since it last changed", "The automatic check of the pictures is not done yet"], ["designed, no stills yet", "Design ready, no pictures yet"], ["its stills passed, with estimated times", "Pictures ready, no recording yet"],
    ["its stills passed, and its voice is for other words or another speaker", "Pictures ready, the recording is not of this text or voice"], ["its voice is recorded, so the times have changed", "Recording ready, the pictures need the automatic check"],
    ["the sounds it asks for are not mixed for it as it is", "Background sounds not added yet"], ["ready for its video", "Ready to make the video"], ["its clips are chosen", "Clips chosen"], ["no clips chosen yet", "No clips chosen yet"], ["started, no footage yet", "No clips yet"],
    ["its footage is there, 1 file", "1 clip added"], ["its footage is there, 4 files", "4 clips added"], ["its footage is prepared", "Clips ready to review"], ["its video has not passed its last check", "The finished video has not passed the automatic check"],
    ["its video is made, and it has no caption yet", "Video ready, caption missing"], ["can't be packed: the caption has 6 hashtags, 5 at most", "Not ready to post: the caption has 6 hashtags. The limit is 5"], ["ready to pack for posting by hand", "Ready to post"], ["packed, and not noted as posted", "All files are in one folder"],
    ["can't be read: Unexpected end", "This post can’t be read: Unexpected end"], ["a line from tomorrow", "A line from tomorrow"],
  ]) {
    assert.equal(plainly(line, true), shown);
    // Held against the lines as they are written there, so that one that is changed is not shown in its old words unseen.
    if (!/^(can't be read|a line from|1 problem|12 problems|posted on)/.test(line)) assert.ok(code.includes(line.replace(/, (\d+ files?)$/, ", ").replace(/ noted for insta$/, " noted for ").replace(/: the caption.*$/, ": ")), line);
  }
});

test("while views are put away, a post that has some says where it is posted, and /results leads to the posts", async () => {
  assert.equal(plainly("posted, results noted for instagram, youtube"), "Posted on Instagram, YouTube");
  const w = await wizard();
  w.memory.addPosted({ post: "tide", where: "Instagram", day: "2026-12-22" });
  const { status, headers } = await w.page("/results");
  assert.deepEqual([status, headers.location], [302, "/"]);
  assert.equal((await ask(w.s, "/results", { method: "POST" })).status, 405);
  for (const path of ["/", "/post/tide", "/ideas", "/series", "/settings", "/create"]) assert.doesNotMatch(bodyOf((await w.page(path)).html), /href="\/results"|\bviews\b/i, path);
});

test("on a card and on the page of a post, how it stands and what is next are about one thing, whatever the stage", () => {
  const code = readFileSync(join(__dirname, "next-step.ts"), "utf8"), still = [{ n: 1, file: "1.png", made: 1 }];
  const told = (more: Partial<Card>) => {
    const c = { slug: "tide", kind: "story", phase: "making", title: "Tide", stage: "ready for its video", next: "", notes: [], pictures: still, older: [], count: 6, todo: "files", ...more } as Card;
    const card = cardsOn(postsPage([c], undefined, [], "2026-12-30")).tide, side = /<h2>What to do next<\/h2>.*?<\/section>/s.exec(detailPage({ card: c, steps: [], fixes: [], video: false, says: [], packed: false, posted: false }))![0];
    const stands = (html: string) => /<p class="st[^"]*">.*?<span>([^<]*)<\/span><\/p>/s.exec(html)![1], says = stands(card), [to, next] = nextIn(card)!;
    assert.equal(stands(side), `${says}.`); // the same on its page
    assert.deepEqual(nextIn(side), [to, next]);
    assert.match(side, /<a class="b" /, "the main button there");
    return [says, next, to.replace("/create/tide", "")];
  };
  const FAULTS = "7 problems in the script, though its voice is recorded: npm run script tide", VIDEO = "topics/tide/scenes.tsx changed after the video was made", SLIDES = "topics/tide/slides.tsx changed after the slides were exported";
  const passed = "its stills have not passed since it last changed", none = "designed, no stills yet", quiet = "its stills passed, with estimated times", other = "its stills passed, and its voice is for other words or another speaker", late = "its voice is recorded, so the times have changed", sounds = "the sounds it asks for are not mixed for it as it is", ready = "ready for its video", faulty = "its video has not passed its last check";
  for (const [more, says, next, to] of [
    // the text
    [{ stage: "started, no lines written yet", count: 0, todo: "words" }, "No text yet", "Write text", "/words"], [{ stage: VIDEO, count: 0, todo: "words" }, "No text yet", "Write text", "/words"],
    [{ stage: "1 problem in the script", todo: "words" }, "1 thing to fix in the text", "Fix text", "/words"], [{ stage: passed, notes: ["no caption yet: it goes in post.ts", FAULTS] }, "7 things to fix in the text", "Fix text", "/words"],
    [{ kind: "carousel", stage: "can't be packed: 21 slides, needs 2 to 20" }, "Not ready to post: 21 slides, needs 2 to 20", "Fix slide count", "/words"],
    ...["the script is ready", none, passed, quiet, late, ready, VIDEO, faulty].map((stage) => [{ stage, todo: "words" }, "Text written, not approved yet", "Review text", ""]),
    // the photos and the design
    ...["the script is ready", passed, ready].map((stage) => [{ stage, todo: "photos" }, "Photos not approved yet", "Choose photos", ""]),
    [{ stage: "the script is ready", todo: "look" }, "Text ready, no design yet", "Make design", ""], [{ kind: "carousel", stage: "the words are ready", todo: "look" }, "Text ready, no design yet", "Make design", ""], [{ stage: "it needs its map", todo: "look" }, "The map is missing", "Review design", "/look"],
    [{ stage: none, todo: "look", pictures: [] }, "Design ready, no pictures yet", "Make pictures", "/look"], [{ stage: none, pictures: [], unchecked: true }, "Design ready, no pictures yet", "Make pictures", "/look"], [{ stage: passed, todo: "look" }, "The automatic check of the pictures is not done yet", "Check pictures", "/look"],
    ...["look", "files"].flatMap((todo) => [passed, VIDEO].map((stage) => [{ stage, todo, unchecked: true, failed: true }, "The pictures have problems", "Fix pictures", "/look"])),
    ...[[], still].map((pictures) => [{ kind: "carousel", stage: "designed, not looked at yet", todo: "look", pictures }, "Design ready to check", "Review design", "/look"]),
    ...[quiet, other, sounds, ready, VIDEO, faulty].map((stage) => [{ stage, todo: "look" }, "Design not approved yet", "Review design", ""]), [{ kind: "carousel", stage: "drawn, not exported yet", todo: "look" }, "Design not approved yet", "Review design", ""],
    ...["look", "files"].map((todo) => [{ stage: VIDEO, todo, unchecked: true }, "The pictures need the automatic check", "Check pictures", "/look"]),
    // the voice
    [{ stage: quiet, todo: "voice" }, "Pictures ready, no recording yet", "Record voice", "/voice"], [{ stage: other, todo: "voice" }, "Pictures ready, the recording is not of this text or voice", "Record again", "/voice"], [{ stage: late, todo: "voice", unchecked: true }, "Recording ready, the pictures need the automatic check", "Check pictures", "/voice"],
    ...["voice", "files"].map((todo) => [{ stage: sounds, todo }, "Background sounds not added yet", "Add sounds", "/voice"]), [{ stage: ready, todo: "voice" }, "Voice not approved yet", "Review voice", "/voice"],
    ...[passed, VIDEO, faulty].map((stage) => [{ stage, todo: "voice", unchecked: true }, "Voice not approved yet", "Review voice", "/voice"]),
    ...[none, passed, VIDEO].map((stage) => [{ stage, todo: "voice", silent: true }, "No recording yet", "Record voice", "/voice"]), // nothing is there to review
    // the finished files
    [{ stage: ready }, "Ready to make the video", "Make video", ""], [{ kind: "carousel", stage: "drawn, not exported yet" }, "Design ready, slides not made yet", "Make slides", ""],
    [{ stage: VIDEO }, "Out of date: its design changed after the video was made", "Make video again", ""], [{ kind: "carousel", stage: SLIDES }, "Out of date: its design changed after the slides were made", "Make slides again", ""], [{ stage: faulty }, "The finished video has not passed the automatic check", "Make video again", ""],
    [{ stage: "its video is made, and it has no caption yet" }, "Video ready, caption missing", "Write caption", "/finish"], [{ stage: "can't be packed: no caption" }, "Not ready to post: no caption is written yet", "See problem", "/finish"],
  ] as [Partial<Card>, string, string, string][]) {
    assert.deepEqual(told(more), [says, next, to], JSON.stringify(more));
    assert.ok(next.split(" ").length <= 3 && next.length <= 17, next); // buttons of one width stand under each other
    if (!/^(1 problem|can't be packed|topics)/.test(more.stage!)) assert.ok(code.includes(more.stage!), more.stage!);
  }
});

test("the page of a post says the number of things to fix once, and says each of them with what it is about", () => {
  const of = (stage: string, about: ("Text" | "Pictures")[]) => /<aside.*<\/aside>/s.exec(detailPage({ card: { slug: "tide", kind: "story", phase: "making", title: "Tide", stage, next: "", notes: [], pictures: [], older: [], count: 6, todo: "words" } as Card, steps: [], fixes: about.map((a, i) => ({ about: a, text: `reason ${"abc"[i]}` })), video: false, says: [], packed: false, posted: false }))![0];
  const said = (stage: string, about: ("Text" | "Pictures")[]) => { const html = of(stage, about); return [html.match(/things? to fix/g)!.length, ...[...html.matchAll(/<h[23]>([^<]+)|<span>((?:\d+ things? to fix|Reason)[^<]*)<\/span>/g)].map((m) => m[1] ?? m[2])]; };
  assert.deepEqual(said("2 problems in the script", ["Text", "Text"]), [1, "What to do next", "2 things to fix in the text.", "Text", "Reason a.", "Reason b."]);
  assert.deepEqual(said("1 problem in the script", ["Text"]), [1, "What to do next", "1 thing to fix in the text.", "Text", "Reason a."]);
  assert.deepEqual(said("1 problem in the script", ["Text", "Pictures"]), [1, "What to do next", "1 thing to fix in the text.", "Text", "Reason a.", "Pictures", "Reason b."]);
  assert.deepEqual(said("1 problem in the script", []), [1, "What to do next", "1 thing to fix in the text."]);
});

test("each step page says which step of how many it is, in the words of the steps", async () => {
  const w = await wizard(), count = async (path: string) => /<p class="of">.*?<\/p>/s.exec((await w.page(path)).html)![0].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  assert.equal(await count("/create"), "|New post|Idea| Step 1 of 7|");
  assert.match(await count("/create/tide/words"), /\|Research\| Step 3 of 7\|$/);
  assert.match(await count("/create/visa/words"), /\|Research\| Step 3 of 6\|$/); // no voice
  assert.match((await w.page("/create/tide/words")).html, /<title>Research: /);
});

test("pictures that changed since their check are checked before a video is made, and a post made elsewhere is approved first", async () => {
  const w = await wizard(), { put, page } = w;
  put({ "topics/calm/story.ts": sound("calm"), "topics/calm/scenes.tsx": "export {}", "out/stories/calm/1.png": "p" });
  const next = async (slug: string) => nextIn(cardsOn((await page("/")).html)[slug]);
  await approved(w, "calm", "words");
  assert.deepEqual(await next("calm"), ["/create/calm/look", "Check pictures"]);
  await approved(w, "calm", "look", "voice");
  assert.deepEqual(await next("calm"), ["/create/calm/look", "Check pictures"]);
  assert.match((await page("/post/calm")).html, /<a class="b" href="\/create\/calm\/look"><svg.*?<\/svg><span>Check pictures<\/span><\/a>/s);
  // They were checked as they are and something is wrong: checking them again would only say so again.
  put({ "out/stories/calm/failed.txt": "2. too dark\n" });
  assert.deepEqual(await next("calm"), ["/create/calm/look", "Fix pictures"]);
  const shown = bodyOf((await page("/post/calm")).html);
  assert.match(shown, /<span>The pictures have problems\.<\/span>.*<a class="b" href="\/create\/calm\/look"><svg.*?<\/svg><span>Fix pictures<\/span><\/a>.*<h3>Pictures<\/h3>.*Too dark/s);
  assert.doesNotMatch(shown, /Changed since|need the automatic check/);
  put({ "topics/calm/scenes.tsx": "export {}" }); // saved again since, so what that check said counts no more
  assert.deepEqual(await next("calm"), ["/create/calm/look", "Check pictures"]);
  rmSync(join(w.root, "out/stories/calm/failed.txt"));
  put({ "out/stories/calm/checked.txt": "" });
  assert.deepEqual(await next("calm"), ["/create/calm/voice", "Record voice"]); // its voice is approved here without a recording, and no video is made of that
});

test("every job in the bar leads to where it belongs", async () => {
  const w = await wizard(), { memory, page } = w, at = (kind: string, more: object = {}) => { const id = memory.addJob({ kind, what: `x ${kind}`, input: {}, ...more } as never, NOW); memory.changeJob(id, { state: "going" }); return id; };
  const [idea] = memory.addIdeas([{ title: "x" } as never], { list: "2026-12-29", from: "list" });
  const want: [number, string, string][] = [
    [at("words", { slug: "tide" }), "/create/tide", "High & dry"], [at("directions", { input: { idea } }), `/create/directions/${idea}`, "Open it"], [at("explore", { input: { topic: "x" } }), "/create", "Open it"],
    [at("angle", { input: { idea } }), "/create", "Open it"], [at("shortlist"), "/create", "Open it"], [at("run"), "/create", "Open it"],
  ];
  const study = at("study"), learn = at("learn");
  want.push([study, `/styles/learn/carousel?job=${study}`, "Open it"], [learn, `/styles/learn/video?job=${learn}`, "Open it"]);
  memory.namePost("tide", { name: "High & dry", says: "" });
  const { html } = await page("/settings"), bar = /<details class="now">.*?<\/details>/s.exec(html)![0];
  for (const [id, to, says] of want) assert.equal(new RegExp(`data-job="${id}".*?</div><span class="t"></span><a href="([^"]+)">([^<]+)`, "s").exec(bar)?.slice(1).join(" "), `${to} ${says.replace("&", "&amp;")}`, `${id} ${to}`);
  assert.match(bar, new RegExp(`<span>Running</span><b>${want.length}</b>`));
});

test("a page that is not there says so and leads back to the posts", async () => {
  const { status, html } = await (await wizard()).page("/post/none");
  assert.equal(status, 404);
  assert.match(bodyOf(html), /<h1>This page doesn’t exist<\/h1>.*Posts shows all you have\..*<a class="b" href="\/">Go to Posts<\/a>/s);
});

test("what a button leaves out is said to the person without its name in the code, which goes to the log", async (t) => {
  const log = t.mock.method(console, "error", () => undefined), { send } = await wizard();
  assert.deepEqual(await send("job/stop", {}), { status: 400, said: { why: "Something is missing. Reload the page and try again" } });
  assert.match(String(log.mock.calls[0]?.arguments[0]), /\bid\b/);
});

test("all ideas are on the page Ideas together, whichever list they are from, and another page leads to one of them", async () => {
  const w = await wizard({ idea: ideaStep }), idea = (title: string, date?: string) => ({ title, hook: `${title} hook`, turn: "t", questions: [], now: { why: "w", ...(date ? { date } : {}) }, sources: [], scores: { surprise: title === "Weak" ? 1 : 2, map: 1, now: 1, fresh: 1 } }) as never;
  const [old] = w.memory.addIdeas([idea("Old")], { list: "2026-12-01", from: "list" }), [weak, strong] = w.memory.addIdeas([idea("Weak", "2027-01-09"), idea("Strong", "2027-01-08")], { list: "2026-12-25", from: "list" });
  const used = async (path: string) => [...bodyOf((await w.page(path)).html).matchAll(/data-do="idea\/pick" data-with="([^"]+)" aria-label="Use this idea: (\w+)"/g)].map((m) => [(JSON.parse(m[1].replaceAll("&quot;", '"')) as { idea: number }).idea, m[2]]);
  assert.deepEqual((await used("/ideas")).sort(), [[old, "Old"], [strong, "Strong"], [weak, "Weak"]].sort());
  assert.deepEqual(await used("/ideas"), [[strong, "Strong"], [weak, "Weak"], [old, "Old"]], "the newest first, and of one day the best");
  const list = await w.page("/ideas?list=2026-12-01");
  assert.deepEqual([list.status, list.headers.location], [302, "/ideas"], "there are no lists by day any more");
  const chosen = async (path: string) => /aria-controls="the-idea-(\d+)" aria-pressed="true"/.exec(bodyOf((await w.page(path)).html))?.[1];
  assert.equal(await chosen(`/ideas?idea=${weak}`), String(weak));
  assert.match((await w.page("/ideas")).html, /<title>Ideas/);
  assert.deepEqual([...(await w.page("/")).html.matchAll(/<a href="(\/ideas\?idea=\d+)">(\w+) hook<\/a>/g)].map((m) => [m[1], m[2]]), [[`/ideas?idea=${strong}`, "Strong"], [`/ideas?idea=${weak}`, "Weak"]]);
});

test("a post ready to be posted says when its facts are to be checked again before what to do, apart from what kind it is", () => {
  const c = { slug: "visa", kind: "carousel", phase: "ready", title: "Visa", stage: "packed, and not noted as posted", next: "", notes: [], pictures: [{ n: 1, file: "1.jpg", made: 1 }], older: [], count: 1, todo: "files" } as Card;
  const about = (more: object) => { const html = detailPage({ card: c, steps: [], fixes: [], video: false, says: [], packed: true, posted: false, hand: { caption: "", alts: [], packed: true, ...more } }); return { kind: plain(/<ul class="facts">.*?<\/ul>/s.exec(html)![0]), told: plain(/<h2>What to do next<\/h2>(.*?)<ol class="do">/s.exec(html)![1]) }; };
  assert.deepEqual(about({}), { kind: "|Carousel of 1 slide|", told: "" });
  assert.deepEqual(about({ freshUntil: "2027-01-24" }), { kind: "|Carousel of 1 slide|", told: "|Check the facts again if you post after 24 January.|" });
  assert.match(about({ freshUntil: "2027-01-24", undated: 2 }).told, /^\|Check the facts again if you post after 24 January\. .*2 .*\.\|$/);
});

test("an idea that was used is not in the list, and only news has a day there", async () => {
  const w = await wizard({ idea: ideaStep }), idea = (title: string, more: object = {}) => ({ title, hook: `${title}.`, turn: "t", questions: [], now: { why: "w", date: "2027-01-26" }, sources: [], scores: {}, ...more }) as never;
  const [used, fresh, news] = w.memory.addIdeas([idea("Used"), idea("New"), idea("News", { kind: "news" })], { list: "2026-12-25", from: "list" });
  w.memory.setIdea(used, "made");
  const html = bodyOf((await w.page("/ideas")).html), row = (id: number) => plain(new RegExp(`<button type="button" id="idea-${id}".*?</button>`, "s").exec(html)![0]), pane = (id: number) => html.split(`<div id="the-idea-${id}" data-panel`)[1].split('<div id="the-idea-')[0];
  assert.deepEqual([row(fresh), row(news)], ["|1|New.|", "|1|News.|Post by 26 January|"]);
  assert.ok(!html.includes(`id="idea-${used}"`) && !html.includes(`id="the-idea-${used}"`), "its post is on the page Posts");
  assert.match(pane(fresh), /aria-label="Use this idea: New"/);
});

test("Results lists the posts that have none yet, and says from when they can be added", async () => {
  const w = await wizard({}, { views: true }), { memory } = w, list = async () => plain(/<ul class="rows ask">.*?<\/ul>/s.exec(bodyOf((await w.page("/results")).html))?.[0] ?? "");
  assert.equal(await list(), "");
  memory.addPosted({ post: "tide", where: "Instagram", day: "2026-12-22" });
  memory.addPosted({ post: "visa", where: "YouTube", day: "2026-12-23" });
  memory.addPosted({ post: "gone", where: "YouTube", day: "2026-12-01" }); // archived, so there is no page of it
  memory.addPosted({ post: "tide", where: "youtube", day: "2026-12-23" }); // as a command noted it
  assert.equal(await list(), "|The &lt;b&gt;tide&lt;/b&gt; that waits|Instagram, posted on 22 December|Add its views|The &lt;b&gt;tide&lt;/b&gt; that waits|YouTube, posted on 23 December|Add its views from 30 December|Visa|YouTube, posted on 23 December|Add its views from 30 December|");
  assert.match((await w.page("/post/tide")).html, /<section id="posted">.*<b>Instagram<\/b><span>22 December 2026<\/span>.*<b>YouTube<\/b><span>23 December 2026<\/span>/s);
  assert.match((await w.page("/results")).html, /<a class="next" href="\/post\/tide#posted">Add its views<\/a>/);
  memory.addResult({ post: "tide", where: "instagram", kind: "story", format: "story", posted: "2026-12-22", read: "2026-12-29", views: 10 } as never);
  assert.doesNotMatch(await list(), /tide.*Instagram/);
});

test("on Results posts with one title are told apart by their folder, and others are not", async () => {
  const w = await wizard({}, { views: true }), { memory, put } = w, page = async () => bodyOf((await w.page("/results")).html);
  put({ "topics/wave/story.ts": story("wave", { title: "The wave" }), "topics/wave-two/story.ts": story("wave-two", { title: "The wave" }) });
  for (const post of ["wave", "wave-two", "visa"]) memory.addPosted({ post, where: "Instagram", day: "2026-12-22" });
  const list = [.../<ul class="rows ask">(.*?)<\/ul>/s.exec(await page())![1].matchAll(/<li>.*?<\/li>/gs)].map(([li]) => `${/href="([^"]+)"/.exec(li)![1]} ${plain(li)}`).sort();
  assert.deepEqual(list, [
    "/post/visa#posted |Visa|Instagram, posted on 22 December|Add its views|",
    "/post/wave#posted |The wave|Instagram, posted on 22 December, Folder: wave|Add its views|",
    "/post/wave-two#posted |The wave|Instagram, posted on 22 December, Folder: wave-two|Add its views|",
  ]);
  for (const [i, post] of ["wave", "wave-two", "visa", "tide"].entries()) memory.addResult({ post, where: "Instagram", kind: "story", format: "story", posted: "2026-12-10", read: "2026-12-29", views: 100 + i } as never);
  const rows = [...(await page()).matchAll(/<tr><td>.*?<\/td><td>(.*?)<\/td><td>(\d+) on/gs)].map(([, post, views]) => `${views} ${plain(post)}`).sort();
  assert.deepEqual(rows, ["100 The wave, |History and places, story, Folder: wave|", "101 The wave, |History and places, story, Folder: wave-two|", "102 Visa, |History and places, story|", "103 The &lt;b&gt;tide&lt;/b&gt; that waits, |History and places, story|"]);
});

test("a post with no page any more is counted and named on Results, so that its views are not forgotten", async () => {
  const w = await wizard({}, { views: true }), { memory, put } = w, page = async () => bodyOf((await w.page("/results")).html), left = async () => [...(await page()).matchAll(/<p class="soft gone">(.*?)<\/p>/g)].map((m) => m[1]);
  put({ "posted/fort/topic/story.ts": "", "posted/monk/topic/story.ts": "" });
  assert.deepEqual(await left(), []);
  memory.addPosted({ post: "fort", where: "instagram", day: "2026-12-01" });
  assert.deepEqual(await left(), [`1 archived post has no views yet: fort on Instagram. Ask ${ASSISTANT.name} to add them.`]); // also where no other post waits
  assert.match(await page(), /<h2>Posts without results<\/h2>/);
  memory.addPosted({ post: "fort", where: "YouTube", day: "2026-12-01" });
  memory.addPosted({ post: "monk", where: "YouTube", day: "2026-12-02" });
  memory.addPosted({ post: "<b>lost", where: "YouTube", day: "2026-12-02" });
  assert.deepEqual(await left(), [`2 archived posts have no views yet: fort on Instagram, fort on YouTube, monk on YouTube. Ask ${ASSISTANT.name} to add them.`, "1 post is no longer in Jauntcut and has no views: &lt;b&gt;lost on YouTube."]);
  memory.addResult({ post: "monk", where: "YouTube", kind: "story", format: "story", posted: "2026-12-02", read: "2026-12-29", views: 10 } as never);
  assert.match((await left())[0], /^1 archived post has no views yet: fort on Instagram, fort on YouTube\./);
});
