// What Styles learns from carousels, through the real server: what was learned and what it rests on, and adding a post from its
// screenshots until it is kept or thrown away. The assistant is stood in for.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import { appServer } from "./app";
import { FIRST_NINE, type Said, type Studied } from "./study-rules";
import type { Deck } from "./styles";
import { dropDraft, DRAFTS, MOST_BYTES, newDraft, putSlide, slidesOf, sweepDrafts } from "./wizard/study-files";
import { THUMBS } from "./wizard/style-thumb";
import { jpegOf, setUp } from "./wizard/testing";

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
type Heard = { status: number; body: string; type?: string; to?: string; stored?: string; data: Buffer };
const world = async ({ before, ...o }: Parameters<typeof setUp>[0] & { before?: (root: string) => void } = {}) => {
  const w = setUp(o);
  before?.(w.root);
  const server = appServer(w.root, () => w.ctx.now, { memory: w.memory, runner: w.ctx.runner, connected: async () => w.ctx.assistant });
  mkdirSync(join(w.root, "topics"), { recursive: true });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo, at = `127.0.0.1:${port}`;
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string) => new Promise<Heard>((ok, no) => {
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: at, ...headers } }, (res) => {
      const all: Buffer[] = [];
      res.on("data", (d: Buffer) => all.push(d)).on("end", () => ok({ status: res.statusCode!, body: Buffer.concat(all).toString("utf8"), data: Buffer.concat(all), type: res.headers["content-type"], stored: res.headers["cache-control"], to: res.headers.location }));
    });
    r.on("error", no).end(body);
  });
  const get = (path: string) => send("GET", path), page = async (query = "") => (await get(query.startsWith("/add") ? `/styles/learn/carousel${query.slice(4)}` : `/styles/learned${query}`)).body, shelf = async () => (await get("/styles?for=carousels")).body;
  const secret = /name="jauntcut" content="([^"]+)"/.exec(await page())![1];
  const press = async (name: string, given: object = {}, headers: Record<string, string> = {}) => {
    const { status, body } = await send("POST", `/do/study/${name}`, { origin: `http://${at}`, "content-type": "application/json", "x-jauntcut": secret, ...headers }, JSON.stringify(given));
    return { status, ...(JSON.parse(body) as { go?: string; say?: string; why?: string; job?: number }) };
  };
  return { ...w, send, get, page, shelf, press };
};
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));
const post = (n: number, more: Partial<Studied> = {}): Omit<Studied, "id"> => ({ link: `https://instagram.com/p/a${n}`, account: `account${n}`, shelf: "go", day: "2026-12-30", slides: 3, whole: true, notes: { promise: `Promise ${n}`, second: "s", rule: "r", gives: ["a", "b", "c"], ask: "k" }, ...more });
const yes = (slide = 1) => ({ said: "yes" as Said, slide });

// ---- what was learned ----
test("what carousels have in common has its four topics and the first nine as what most of them do, and one quiet link leads to it", async () => {
  const w = await world(), html = await w.page();
  assert.match(html, /<a href="\/styles" aria-current="page"><svg [^>]*>[^]*?<\/svg><span>Styles<\/span><\/a><a href="\/settings"/);
  for (const t of ["Places to visit", "History and places", "Facts and how things work", "News"]) assert.ok(html.includes(t), t);
  for (const p of FIRST_NINE) assert.ok(html.includes(p.says) && html.includes(`${p.first!.seen} of ${p.first!.of}`), p.says);
  assert.equal(html.match(/<input type="checkbox" role="switch" class="sw" checked data-switch="study\/use" data-name="on"/g)?.length, 9);
  assert.match(html, /<h1>What good carousels have in common<\/h1>[^]*<h2>What most of them do<\/h2>/);
  const shelf = await w.shelf();
  assert.equal(shelf.split('href="/styles/learned"').length - 1, 1);
  for (const t of ["study/use", "study/forget", FIRST_NINE[0].says, "What most of them do"]) assert.ok(!shelf.includes(t), `the shelf shows styles alone, not ${t}`);
  assert.ok(!(await w.get("/styles")).body.includes("/styles/learned"));
  assert.deepEqual([(await w.get("/styles?for=carousels&shelf=news")).to, (await w.get("/styles?shelf=nobody")).to], ["/styles/learned?shelf=news", "/styles/learned?shelf=nobody"], "where a topic was before");
  assert.match(html, /checked on 30 December 2026\. Only the totals were saved\./);
  assert.match(html, /href="\/styles\/learn\/from-carousel\?shelf=go"/);
  assert.equal((await w.get("/styles/learn/nobody")).status, 404);
  assert.equal((await w.get("/styles/learned?shelf=nobody")).status, 200, "a shelf that isn't there is the first one");
  assert.equal(html.match(/<h1/g)?.length, 1);
});
test("an empty shelf says so and has the button", async () => {
  const w = await world(), html = await w.page("?shelf=news");
  assert.match(html, /Nothing learned for this topic yet/);
  assert.match(html, /href="\/styles\/learn\/from-carousel\?shelf=news"/);
  assert.doesNotMatch(html, /study\/use/);
});
test("hunches and rules stand apart, and each says what it rests on", async () => {
  const w = await world(), a = w.memory.keepStudy(post(1, { times: 3.24 }), { first: yes(1), people: { said: "no" }, words: { said: "unsure" } }, [{ says: "A price on the second slide", said: "yes", slide: 2, before: {} }]);
  w.memory.keepStudy(post(2, { times: 1.2 }), { first: yes(2) }, []);
  const html = await w.page(), of = (says: string) => new RegExp(`<li>(?:(?!<li>)[^])*${says}(?:(?!<li>)[^])*`).exec(html)![0];
  const first = of(FIRST_NINE.find((p) => p.id === "first")!.says), own = of("A price on the second slide");
  assert.match(first, /9 of 11/);
  assert.match(first, /8 got far more likes than their accounts usually get/);
  assert.match(first, /1 is there because you like it/);
  assert.match(first, /Yes[^]*account1[^]*slide 1[^]*account2[^]*slide 2/);
  assert.match(of(FIRST_NINE.find((p) => p.id === "people")!.says), /No[^]*account1/);
  assert.match(of(FIRST_NINE.find((p) => p.id === "words")!.says), /Can’t tell[^]*account1[^]*account2/);
  assert.match(own, /1 of 1/);
  assert.match(own, /Can’t tell[^]*account2/);
  assert.ok(html.indexOf("What some of them do") < html.indexOf("A price on the second slide") && html.indexOf("What some of them do") > html.indexOf(FIRST_NINE[0].says));
  assert.match(html, /3\.2 times the likes its account usually gets/);
  assert.match(html, /Promise 1/);
  assert.ok(html.includes(`href="https://instagram.com/p/a1"`) && a);
});
test("a pattern can be turned off and on, and a post taken away, which asks first", async () => {
  const w = await world(), id = w.memory.keepStudy(post(1), { first: yes() }, []);
  assert.equal((await w.press("use", { id: "bright", on: false })).status, 200);
  assert.ok(w.memory.patterns("go").find((p) => p.id === "bright")!.off);
  const html = await w.page();
  const off = html.split("<li>").filter((r) => /role="switch" class="sw" data-switch/.test(r));
  assert.deepEqual([off.length, off[0].includes(FIRST_NINE.find((p) => p.id === "bright")!.says)], [1, true], "its switch is off, and only its own");
  for (const on of [undefined, "false", 0, null]) refused(await w.press("use", { id: "bright", on }), /^Something is missing\. Reload the page and try again$/);
  await w.press("use", { id: "bright", on: true });
  assert.ok(!w.memory.patterns("go").some((p) => p.off));
  assert.match(html, /data-do="study\/forget"[^>]*data-ask="Remove the post by @account1\? [^"]*" data-bad/);
  await w.press("forget", { id });
  assert.deepEqual(w.memory.studied(), []);
  refused(await w.press("forget", { id }), /isn’t there/);
  refused(await w.press("use", { id: "nobody", on: false }), /isn’t there/);
});
test("nobody without the page's secret can press anything", async () => {
  const w = await world(), id = w.memory.keepStudy(post(1), {}, []);
  for (const [name, b] of [["use", { id: "first", on: false }], ["forget", { id }], ["start", {}], ["slide", {}], ["keep", {}], ["throw", {}]] as [string, object][]) {
    assert.equal((await w.press(name, b, { "x-jauntcut": "wrong" })).status, 403, name);
    assert.equal((await w.press(name, b, { origin: "https://evil.example" })).status, 403, name);
  }
  assert.ok(w.memory.studied().length === 1 && !w.memory.patterns().some((p) => p.off));
});
test("what a stranger wrote is text, and only an https address is a link", async () => {
  const w = await world(), bad = "<script>alert(1)</script>";
  w.memory.keepStudy(post(1, { account: bad, notes: { promise: bad, second: bad, rule: bad, gives: [bad, bad, bad], ask: bad } }), {}, [{ says: `${bad} on it`, said: "yes", slide: 1, before: {} }]);
  w.memory.keepStudy(post(2, { link: "javascript:alert(2)" }), {}, []);
  w.memory.keepStudy(post(3, { link: "http://a.org/plain" }), {}, []);
  const html = await w.page();
  assert.ok(!html.includes(bad) && html.includes("&lt;script&gt;alert(1)"));
  assert.doesNotMatch(html, /href="(javascript|http:)/);
});

// ---- the pictures ----
const jpeg = (mark: string, size = 300) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 6 - mark.length, 1), Buffer.from(mark), Buffer.from([0xff, 0xd9])]);
const marks = (root: string, draft: string) => slidesOf(root, draft).map((f) => /(\w+)..$/s.exec(readFileSync(f, "latin1").replace(/\x01/g, " "))![1]);
const DRAFT = "abcd0123abcd0123";
test("only a real picture is taken, by what is in it, and only into a draft's own folder", () => {
  const { root } = setUp(), take = (n: number, b: Buffer, draft = DRAFT) => putSlide(root, draft, n, b);
  take(1, jpeg("one"));
  for (const bad of [Buffer.from("<svg onload=alert(1)>".repeat(20)), Buffer.from("\x89PNG".padEnd(300), "latin1"), Buffer.alloc(0), jpeg("cut").subarray(0, 250)]) assert.throws(() => take(2, bad), /not a usable picture/);
  assert.throws(() => take(2, jpeg("x", MOST_BYTES + 1)), /too large/);
  take(2, jpeg("two", MOST_BYTES));
  for (const n of [21, 0, 1.5, -1]) assert.throws(() => take(n, jpeg("x")), /20 slides at most/);
  for (const bad of ["../x", "", "ABCD0123ABCD0123", "abcd0123abcd012", `${DRAFT}/..`]) assert.throws(() => take(1, jpeg("x"), bad), /no longer here\. Add the post again/, bad);
  assert.deepEqual([marks(root, DRAFT), readdirSync(join(root, ".cache"))], [["one", "two"], ["study"]]);
  assert.notEqual(newDraft(), newDraft());
  assert.match(newDraft(), /^[a-z0-9]{16}$/);
});
test("a day after its last picture a draft is swept when the app starts, and nothing else is", async () => {
  const other = "ffff0000ffff0000", linked = "eeee0000eeee0000", now = new Date("2026-12-30T12:00:00Z"), at = (root: string, d: string, hours: number) => { for (const f of [...slidesOf(root, d), join(root, DRAFTS, d)]) utimesSync(f, now, new Date(now.getTime() - hours * 3_600_000)); };
  const w = await world({ now, before: (root) => {
    for (const d of [DRAFT, other]) putSlide(root, d, 1, jpeg("x"));
    mkdirSync(join(root, DRAFTS, "keep-me")); mkdirSync(join(root, "elsewhere"));
    writeFileSync(join(root, "elsewhere", "1.jpg"), "mine");
    symlinkSync(join(root, "elsewhere"), join(root, DRAFTS, linked));
    at(root, DRAFT, 24); at(root, other, 23);
    utimesSync(join(root, DRAFTS, "keep-me"), 0, 0);
  } });
  assert.deepEqual(readdirSync(join(w.root, DRAFTS)).sort(), [linked, other, "keep-me"].sort());
  assert.equal(readFileSync(join(w.root, "elsewhere", "1.jpg"), "utf8"), "mine");
  // The whole folder led elsewhere: left alone.
  const v = setUp();
  mkdirSync(join(v.root, "mine", DRAFT), { recursive: true }); mkdirSync(join(v.root, ".cache"));
  symlinkSync(join(v.root, "mine"), join(v.root, DRAFTS));
  utimesSync(join(v.root, "mine", DRAFT), 0, 0);
  sweepDrafts(v.root, now);
  assert.ok(existsSync(join(v.root, "mine", DRAFT)));
  dropDraft(v.root, "1111000011110000");
});
test("a draft is swept too while the app stays open, by looking at Styles and by itself", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const start = new Date("2026-12-30T12:00:00Z"), later = (hours: number) => new Date(start.getTime() + hours * 3_600_000), old = (w: World) => { putSlide(w.root, DRAFT, 1, jpeg("x")); for (const f of [...slidesOf(w.root, DRAFT), join(w.root, DRAFTS, DRAFT)]) utimesSync(f, start, start); }, there = (w: World) => existsSync(join(w.root, DRAFTS, DRAFT));
  for (const look of ["", "/add"]) {
    const w = await world({ now: start });
    old(w);
    w.ctx.now = later(23);
    await w.page(look);
    assert.ok(there(w), "after 23 hours");
    w.ctx.now = later(24);
    await w.page(look);
    assert.ok(!there(w), look || "the page");
  }
  const w = await world({ now: start });
  old(w);
  w.ctx.now = later(25);
  t.mock.timers.tick(3_600_000);
  assert.ok(!there(w), "with nobody looking");
});
test("the browser keeps no copy of a slide, or of a page with what was seen in it", async () => {
  const w = await world();
  await slides(w, 1);
  for (const path of [`/styles/slide/${DRAFT}/1`, `/styles/learn/carousel?draft=${DRAFT}`, "/styles", "/styles?for=carousels"]) assert.equal((await w.get(path)).stored, "no-store", path);
  assert.equal((await w.get("/")).stored, "no-cache", "the others are as they were");
});
test("a slide that leads elsewhere is not shown", async () => {
  const w = await world();
  await slides(w, 1);
  writeFileSync(join(w.root, "mine.jpg"), jpeg("mine"));
  symlinkSync(join(w.root, "mine.jpg"), join(w.root, DRAFTS, DRAFT, "2.jpg"));
  assert.deepEqual([(await w.get(`/styles/slide/${DRAFT}/1`)).status, (await w.get(`/styles/slide/${DRAFT}/2`)).status], [200, 404]);
});
test("pictures come in one by one, can be moved and taken out, and are shown from their own draft alone", async () => {
  const w = await world(), put = (mark: string) => w.press("slide", { draft: DRAFT, jpeg: jpeg(mark).toString("base64") });
  for (const m of ["a", "b", "c", "d"]) assert.equal((await put(m)).status, 200);
  await w.press("move", { draft: DRAFT, n: 3, to: 1 });
  assert.deepEqual(marks(w.root, DRAFT), ["c", "a", "b", "d"]);
  await w.press("out", { draft: DRAFT, n: 2 });
  assert.deepEqual(marks(w.root, DRAFT), ["c", "b", "d"]);
  refused(await w.press("move", { draft: DRAFT, n: 3, to: 4 }), /This slide was already removed\. Reload the page/);
  refused(await w.press("out", { draft: DRAFT, n: 9 }), /This slide was already removed/);
  refused(await w.press("slide", { draft: "../x", jpeg: jpeg("a").toString("base64") }), /no longer here/);
  refused(await w.press("slide", { draft: DRAFT, jpeg: "not a picture" }), /not a usable picture/);
  const one = await w.get(`/styles/slide/${DRAFT}/1`);
  assert.deepEqual([one.status, one.type, one.data.includes("c")], [200, "image/jpeg", true]);
  for (const bad of [`${DRAFT}/4`, `${DRAFT}/0`, `${DRAFT}/1.jpg`, "ffff0000ffff0000/1", "..%2f..%2f/1", `${DRAFT}/1/2`]) assert.equal((await w.get(`/styles/slide/${bad}`)).status, 404, bad);
  for (let i = 3; i < 20; i++) await put("z");
  refused(await put("z"), /20 slides at most/);
});

// ---- adding a post ----
const LINK = "https://www.instagram.com/p/Xyz9/?img_index=2";
const filled = (more: object = {}) => ({ draft: DRAFT, link: LINK, account: "@Lost.Places", shelf: "go", whole: ["yes"], likes: "", other1: "", other2: "", other3: "", other4: "", ...more });
const STYLE = { name: "One place a slide", says: "A list with one place on each slide", holds: "The same line of words under each photo", told: ["A promise", "One place a slide", "What to do now"], shown: "Wide photos, one to a slide", good: ["Places to go"], never: ["News"], avoid: ["A map on the cover"], pictures: "photos", place: "fixed", how: "Large and white, low on the photo", tone: "serious" };
const SEEN = { style: STYLE, account: null as string | null, notes: { promise: "Four places", second: "The first of them", rule: "One a slide", gives: ["a promise", "a place", "a place"], ask: "To save it" }, answers: FIRST_NINE.map((p) => ({ pattern: p.id, said: p.id === "first" ? "yes" : "unsure", slide: p.id === "first" ? 1 : null })), fresh: [{ says: "The third slide is a surprise", whole: false, said: "yes", slide: 3, before: [] as { post: number; said: Said }[] }] };
type World = Awaited<ReturnType<typeof world>>;
const slides = async (w: World, n = 3, of: (i: number) => Buffer = (i) => jpeg(`s${i}`)) => { for (let i = 1; i <= n; i++) await w.press("slide", { draft: DRAFT, jpeg: of(i).toString("base64") }); };
const studied = async (w: World, more: object = {}, seen: object = {}, of?: (i: number) => Buffer) => {
  await slides(w, 3, of);
  const { job, why } = await w.press("start", filled(more));
  assert.ok(job, why ?? "it gave no reason");
  w.memory.sayInJob(job!, "Looks at slides 1 to 3");
  w.memory.changeJob(job!, { state: "done", result: { ...SEEN, ...seen } });
  return job!;
};
// What the page of a finished study sends, as it stands there.
const { place: PLACE, how: HOW, ...REST } = STYLE;
const form = (job: number, more: object = {}) => ({ job, ...REST, place: PLACE, how: HOW, told: STYLE.told.join("\n"), good: "Places to go", never: "News", avoid: "A map on the cover", least: "5", most: "7", promise: SEEN.notes.promise, second: SEEN.notes.second, rule: SEEN.notes.rule, gives: SEEN.notes.gives.join("\n"), ask: SEEN.notes.ask, ...Object.fromEntries(SEEN.answers.flatMap((a) => [[`say-${a.pattern}`, a.said], [`at-${a.pattern}`, a.slide ? String(a.slide) : ""]])), "keep-0": "yes", "says-0": SEEN.fresh[0].says, "slide-0": "3", ...more });
const nothingLeft = (w: World, job: number) => {
  assert.ok(!existsSync(join(w.root, DRAFTS, DRAFT)), "the pictures are still there");
  assert.doesNotMatch(JSON.stringify([w.memory.job(job), w.memory.jobs()]), /xyz9|lost\.places|Four places/i);
  assert.ok(w.memory.job(job)!.settled);
};

test("the page to add one has a draft of its own, and says where the slides go before anything is sent", async () => {
  const w = await world(), to = (await w.get("/styles/learn/carousel?shelf=news")).to!;
  assert.match(to, /^\/styles\/learn\/carousel\?shelf=news&draft=[a-z0-9]{16}$/);
  assert.notEqual((await w.get("/styles/learn/carousel")).to, (await w.get("/styles/learn/carousel")).to);
  assert.ok(!existsSync(join(w.root, DRAFTS)), "looking makes nothing");
  const html = await w.page(`/add?shelf=news&draft=${DRAFT}`);
  assert.match(html, /name="shelf" value="news" checked/);
  assert.match(html, /Cut off comments and names/);
  assert.match(html, /name="whole" value="yes" checked><span><b>These are all the slides<\/b><small>Take the tick away if some are missing</);
  assert.match(html, /through your own account/);
  assert.match(html, /When you save, one of them stays as the picture of the style\. All others are deleted when you save the style or not, and at the latest after one day\./);
  assert.match(html, /data-do="study\/start"[^>]* disabled aria-describedby="([^"]+)">Create the style<\/button><small id="\1">[^<]*at least 3 slides/);
  await slides(w);
  const ready = await w.page(`/add?draft=${DRAFT}`);
  assert.equal(ready.match(new RegExp(`<img src="/styles/slide/${DRAFT}/`, "g"))?.length, 3);
  assert.doesNotMatch(ready, /data-do="study\/start"[^>]* disabled/);
  // A button forgets what was typed in its group, so those of the slides stand outside the one with the link.
  const [slidesPart, rest] = ready.split('data-group="add"');
  assert.deepEqual([/study\/(move|out)|data-drop/.test(rest), slidesPart.match(/data-do="study\/out"/g)?.length, /name="link"/.test(rest)], [false, 3, true]);
});
test("no topic is chosen beforehand unless the address says it, and the way back is one page", async () => {
  const w = await world(), to = (await w.get("/styles/learn/carousel")).to!;
  assert.match(to, /^\/styles\/learn\/carousel\?draft=[a-z0-9]{16}$/);
  const plain = await w.page(`/add?draft=${DRAFT}`), said = await w.page(`/add?shelf=how&draft=${DRAFT}`);
  assert.equal(plain.match(/name="shelf"/g)?.length, 4);
  assert.doesNotMatch(plain, /name="shelf"[^>]* checked/);
  assert.match(plain, /<p class="crumb"><a href="\/styles\/learn\/from-carousel"><svg/);
  assert.match(said, /name="shelf" value="how" checked/);
  assert.match(said, /<p class="crumb"><a href="\/styles\/learn\/from-carousel\?shelf=how"><svg/);
  assert.match(plain, /<label>(?:(?!<\/label>)[^])*<span class="b q">Add screenshots<\/span>(?:(?!<\/label>)[^])*<input type="file"[^>]*><\/label>/);
});
test("two slides, three of four likes, and what is no link, account or shelf are refused, and nothing is started", async () => {
  const w = await world();
  await slides(w, 2);
  refused(await w.press("start", filled()), /at least 3 slides/);
  await slides(w, 1);
  refused(await w.press("start", filled({ likes: "900", other1: "1", other2: "2", other3: "3" })), /Enter all five numbers or leave all five empty/);
  refused(await w.press("start", filled({ other1: "1" })), /Enter all five numbers or leave all five empty/);
  refused(await w.press("start", filled({ likes: "lots", other1: "1", other2: "2", other3: "3", other4: "4" })), /“lots” is not a number\. Write 1234 or 12\.4K/);
  refused(await w.press("start", filled({ likes: "9", other1: "0", other2: "0", other3: "0", other4: "0" })), /have no likes, so there is nothing to compare with/);
  refused(await w.press("start", filled({ link: "somewhere" })), /Paste the link to one post/);
  for (const link of ["https://www.instagram.com/reel/Xyz9abc/", "https://youtu.be/71Iau3a2L6w"]) refused(await w.press("start", filled({ link })), /^This link leads to a video, not to a carousel$/);
  refused(await w.press("start", filled({ link: "https://www.instagram.com/share/p/BAxyz12345" })), /This is a share link/);
  refused(await w.press("start", filled({ account: "not an account!" })), /Enter the account name, like @name/);
  for (const shelf of ["toString", undefined, ""]) refused(await w.press("start", filled({ shelf })), /^Choose a topic$/);
  refused(await w.press("start", filled({ draft: "../x" })), /no longer here/);
  assert.deepEqual(w.asked, []);
  const v = await world({ assistant: "signedout" });
  await slides(v);
  refused(await v.press("start", filled()), /in Settings first/);
});
test("a study is given only what it needs, with the likes worked out", async () => {
  const w = await world();
  await slides(w);
  const { go, job } = await w.press("start", filled({ likes: "12.4K", other1: "1,000", other2: "900", other3: "1100", other4: "50000" }));
  assert.equal(go, `/styles/learn/carousel?job=${job}`);
  assert.deepEqual([w.asked[0].think, w.asked[0].about.input], ["study", { draft: DRAFT, shelf: "go", slides: 3, whole: true, link: "https://instagram.com/p/Xyz9", account: "lost.places", times: 12400 / 1050 }]);
  assert.doesNotMatch(String(w.asked[0].about.what), /lost|xyz/i);
  assert.match(await w.page(`/add?job=${job}`), new RegExp(`data-job="${job}"`));
  assert.equal((await w.get(`/styles/learn/carousel?draft=${DRAFT}`)).to, `/styles/learn/carousel?job=${job}`, "going back leads to it");
  for (const html of [await w.page(), await w.shelf()]) assert.match(html, /is learning from a carousel/);
  assert.match((await w.get("/")).body, new RegExp(`href="/styles/learn/carousel\\?job=${job}"`), "and every page leads to it");
});
test("once it is studied its slides stay as they are, and a late one doesn't bring a thrown away post back", async () => {
  const w = await world(), late = { draft: DRAFT, jpeg: jpeg("late").toString("base64") };
  await slides(w);
  const { job } = await w.press("start", filled());
  for (const state of ["going", "stopped", "done"] as const) {
    w.memory.changeJob(job!, { state });
    for (const [name, b] of [["slide", late], ["move", { draft: DRAFT, n: 1, to: 2 }], ["out", { draft: DRAFT, n: 1 }], ["throw", { draft: DRAFT }]] as [string, object][]) refused(await w.press(name, b), /already learning from this post/);
  }
  assert.deepEqual(marks(w.root, DRAFT), ["s1", "s2", "s3"]);
  await w.press("throw", { job });
  refused(await w.press("slide", late), /no longer here/);
  assert.ok(!existsSync(join(w.root, DRAFTS, DRAFT)));
  assert.match((await w.get(`/styles/learn/carousel?draft=${DRAFT}`)).to!, new RegExp(`draft=(?!${DRAFT})`), "going back leads to a new one");
  const v = await world();
  await slides(v);
  await v.press("throw", { draft: DRAFT });
  refused(await v.press("slide", late), /no longer here/);
  assert.ok(!existsSync(join(v.root, DRAFTS, DRAFT)));
});
test("the same link with other slides, or the same slides with another link, leads to the study that has begun", async () => {
  const w = await world(), other = "ffff0000ffff0000";
  await slides(w);
  const { job } = await w.press("start", filled());
  for (let i = 1; i <= 3; i++) putSlide(w.root, other, i, jpeg("o"));
  for (const more of [{ draft: other }, { link: "https://instagram.com/p/another" }]) assert.equal((await w.press("start", filled(more))).go, `/styles/learn/carousel?job=${job}`, JSON.stringify(more));
  assert.equal(w.asked.length, 1);
});
test("a link that is there already leads to it before anything is studied", async () => {
  const w = await world(), id = w.memory.keepStudy(post(1, { link: "https://instagram.com/p/Xyz9", shelf: "how" }), {}, []);
  w.memory.addStyle({ for: "carousel", ...REST, words: { place: PLACE, how: HOW }, slides: [5, 7] } as Deck, { url: "https://instagram.com/p/Xyz9", day: "2026-12-30" });
  await slides(w);
  const r = await w.press("start", filled());
  assert.deepEqual([r.go, w.asked], [`/styles/learned?shelf=how#post-${id}`, []]);
  assert.match(r.say!, /30 December 2026/);
  assert.match(await w.page("?shelf=how"), new RegExp(`id="post-${id}"`));
});
test("a style that was deleted can be learned again, and its post is not counted twice", async () => {
  const w = await world(), first = await studied(w);
  assert.equal((await w.press("keep", form(first))).status, 200);
  const before = [w.memory.studied(), w.memory.patterns("go")];
  w.memory.deleteStyle(w.memory.styles().find((s) => s.own)!.id);
  const other = "ffff0000ffff0000";
  for (let i = 1; i <= 3; i++) putSlide(w.root, other, i, jpeg("o"));
  const { job, why } = await w.press("start", filled({ draft: other }));
  assert.ok(job, why ?? "it gave no reason");
  w.memory.changeJob(job!, { state: "done", result: { ...SEEN, fresh: [] } });
  const html = await w.page(`/add?job=${job}`);
  assert.match(html, /already counted, so only the style is saved/);
  assert.doesNotMatch(html, /Saving also adds|name="promise"|name="account"/);
  assert.equal((await w.press("keep", { ...form(job!), promise: "", gives: "", name: "Again" })).status, 200);
  assert.deepEqual([w.memory.studied(), w.memory.patterns("go")], before);
  assert.deepEqual(w.memory.styles().filter((s) => s.own).map((s) => [s.style.name, s.from]), [["Again", { url: "https://instagram.com/p/Xyz9", by: "@lost.places", day: "2026-12-30" }]]);
});
test("without a link only the style is saved, and nothing is counted", async () => {
  const w = await world(), add = await w.page(`/add?draft=${DRAFT}`);
  assert.match(add, /Without a link you still get the style, but the post is not counted in what Jauntcut has learned from carousels/);
  for (const link of ["", undefined]) {
    await slides(w);
    const draft = link === "" ? DRAFT : "ffff0000ffff0000";
    if (link === undefined) for (let i = 1; i <= 3; i++) putSlide(w.root, draft, i, jpeg("o"));
    const { job, why } = await w.press("start", filled({ link, draft, account: "" }));
    assert.ok(job, why ?? "it gave no reason");
    assert.equal(w.asked.length, link === "" ? 1 : 2, "two without a link are not the same post");
    w.memory.changeJob(job!, { state: "done", result: SEEN });
    const html = await w.page(`/add?job=${job}`);
    assert.match(html, /Without a link the post is not counted/);
    assert.doesNotMatch(html, /Saving also adds|name="promise"|name="account"/);
    if (link === undefined) assert.equal((await w.press("keep", form(job!, { account: "", name: "Two" }))).status, 200);
  }
  assert.deepEqual([w.memory.studied(), w.memory.patterns("go").length], [[], 9]);
  assert.deepEqual(w.memory.styles().filter((s) => s.own).map((s) => s.from), [{ day: "2026-12-30" }]);
});
test("what it saw stands beside the slides and can be changed, and what you changed is what is kept", async () => {
  const w = await world(), earlier = w.memory.keepStudy(post(1), {}, []), job = await studied(w, {}, { fresh: [{ ...SEEN.fresh[0], before: [{ post: earlier, said: "unsure" }] }] }), html = await w.page(`/add?job=${job}`);
  assert.equal(w.memory.studied().length, 1, "nothing counts yet");
  assert.equal(html.match(new RegExp(`/styles/slide/${DRAFT}/`, "g"))?.length, 6);
  for (const t of ["Four places", "To save it", "The third slide is a surprise", 'name="say-first" value="yes" checked', 'name="say-people" value="unsure" checked', `name="was-0-${earlier}" value="unsure" checked`]) assert.ok(html.includes(t), t);
  const r = await w.press("keep", form(job, { promise: "A game", "say-first": "no", "say-people": "yes", "at-people": "2", "says-0": "The third slide turns it round", [`was-0-${earlier}`]: "yes" }));
  assert.deepEqual([r.status, r.go], [200, `/styles?for=carousels&style=${w.memory.styles().at(-1)!.id}#style-${w.memory.styles().at(-1)!.id}`]);
  const [mine] = w.memory.studied(), said = w.memory.answersOf(mine.id), own = w.memory.patterns("go").find((p) => p.says === "The third slide turns it round")!;
  assert.deepEqual([mine.link, mine.account, mine.slides, mine.whole, mine.times, mine.notes.promise], ["https://instagram.com/p/Xyz9", "lost.places", 3, true, undefined, "A game"]);
  assert.deepEqual([said.first, said.people, own.seen, own.of], [{ said: "no" }, { said: "yes", slide: 2 }, 2, 2]);
  const style = w.memory.styles().at(-1)!;
  assert.deepEqual([style.style, style.from], [{ for: "carousel", ...REST, words: { place: PLACE, how: HOW }, slides: [5, 7] }, { url: "https://instagram.com/p/Xyz9", by: "@lost.places", day: "2026-12-30" }]);
  assert.match(await w.shelf(), /<h2 class="s" id="name-[^"]+">One place a slide<\/h2>/, "and it stands with the carousel styles");
  nothingLeft(w, job);
  assert.equal((await w.press("keep", form(job))).status, 400);
  assert.equal(w.memory.studied().length, 2, "pressed twice keeps one");
  assert.equal((await w.get(`/styles/learn/carousel?job=${job}`)).to, "/styles?for=carousels");
});
test("what can't be kept says why and leaves all as it was", async () => {
  const w = await world(), job = await studied(w);
  for (const [more, why] of [[{ promise: " " }, /^Fill in “What the first slide promises, or leaves unfinished”$/], [{ gives: "one\ntwo" }, /^Write 3 lines, one per slide\. You have 2$/], [{ "at-first": "4" }, /slide.*1 to 3/], [{ "at-first": "x" }, /slide.*1 to 3/], [{ "say-first": "maybe" }, /answer/], [{ "says-0": "" }, /^Fill in “In words that fit any carousel”/], [{ "says-0": FIRST_NINE[0].says }, /already/], [{ promise: "x".repeat(301) }, /^Use 300 characters or fewer for “What the first/], [{ name: "" }, /name is empty/i], [{ least: "2" }, /Use 5 to 20/], [{ pictures: "both" }, /pictures/i]] as [object, RegExp][]) refused(await w.press("keep", form(job, more)), why);
  assert.deepEqual([w.memory.studied(), w.memory.patterns("go").length, w.memory.job(job)!.settled, slidesOf(w.root, DRAFT).length, w.memory.styles().filter((s) => s.own)], [[], 9, false, 3, []], "neither half is kept without the other");
  await w.press("keep", form(job, { "keep-0": "no" }));
  assert.equal(w.memory.patterns("go").length, 9, "a new pattern can be left out");
});
test("no two of its fields have one name, so that what is refused can be found", async () => {
  const w = await world(), job = await studied(w), html = await w.page(`/add?job=${job}`), named = (name: string) => new RegExp(`<span>([^<]*)</span><(?:input|textarea) name="${name}"`).exec(html)?.[1];
  const names = [...html.matchAll(/<span>([^<]*)<\/span><(?:input|textarea) name="([\w-]+)"/g)].filter(([, , name]) => !/^(at|slide)-/.test(name)).map(([, label]) => label); // the slide of an answer stands beside what it is of
  assert.ok(names.length > 12, String(names.length));
  assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
  assert.notEqual(named("holds"), named("rule"));
  for (const name of ["promise", "second", "rule", "ask"]) {
    const { status, why } = await w.press("keep", form(job, { [name]: "" }));
    assert.deepEqual([status, why], [400, `Fill in “${named(name)}”`]);
  }
});
test("without an account typed, the one Instagram shows is proposed, and one is needed to save", async () => {
  const w = await world(), job = await studied(w, { account: "" }, { account: "lost.places" });
  assert.match(await w.page(`/add?job=${job}`), /name="account"[^>]*value="lost\.places"/);
  refused(await w.press("keep", form(job, { account: "" })), /account/);
  assert.equal((await w.press("keep", form(job, { account: "@Other.One" }))).status, 200);
  assert.equal(w.memory.studied()[0].account, "other.one");
});
test("only a study that is done can be kept, and a new pattern keeps that it speaks of the last slide", async () => {
  const w = await world(), job = await studied(w, {}, { fresh: [{ ...SEEN.fresh[0], whole: true }] });
  for (const state of ["stopped", "paused", "failed", "going"] as const) {
    w.memory.changeJob(job, { state });
    refused(await w.press("keep", form(job)), /not finished yet/);
  }
  assert.deepEqual(w.memory.studied(), []);
  w.memory.changeJob(job, { state: "done" });
  assert.equal((await w.press("keep", form(job))).status, 200);
  assert.equal(w.memory.patterns("go").find((p) => p.says === SEEN.fresh[0].says)!.whole, true);
});
test("for an earlier post that was not whole, a new pattern about the last slide has no choice", async () => {
  const w = await world(), part = w.memory.keepStudy(post(1, { whole: false }), {}, []), full = w.memory.keepStudy(post(2), {}, []), before = [part, full].map((id) => ({ post: id, said: "unsure" as Said }));
  const job = await studied(w, {}, { fresh: [{ ...SEEN.fresh[0], whole: true, before }] }), html = await w.page(`/add?job=${job}`);
  assert.deepEqual([html.includes(`name="was-0-${part}"`), html.includes(`name="was-0-${full}"`)], [false, true]);
  await w.press("keep", form(job, { [`was-0-${part}`]: "yes", [`was-0-${full}`]: "yes" }));
  const own = w.memory.patterns("go").find((p) => p.says === SEEN.fresh[0].says)!;
  assert.deepEqual([own.seen, own.of], [2, 2]);
});
test("a line break in what a slide gives doesn't make two lines of it, and 1.96 times is not called 2", async () => {
  const w = await world(), job = await studied(w, {}, { notes: { ...SEEN.notes, gives: ["a\npromise", "a place", "a place"] } });
  assert.match(await w.page(`/add?job=${job}`), /a promise\na place\na place<\/textarea>/);
  w.memory.keepStudy(post(1, { times: 1.96 }), {}, []);
  assert.match(await w.page(), /1\.9 times the likes its account usually gets, so it is listed as one you like/);
});
test("without all slides the last one and the length can't be told, whatever is sent", async () => {
  const w = await world(), job = await studied(w, { whole: [] }), html = await w.page(`/add?job=${job}`);
  assert.doesNotMatch(html, /name="(say-ask|say-length|ask)"/);
  await w.press("keep", form(job, { "say-ask": "yes", "at-ask": "3", "say-length": "no" }));
  const [mine] = w.memory.studied(), said = w.memory.answersOf(mine.id);
  assert.deepEqual([mine.whole, mine.notes.ask, said.ask, said.length], [false, "", { said: "unsure" }, { said: "unsure" }]);
});
test("thrown away, nothing of it is left, whether it is done, stopped, paused or still going", async () => {
  for (const state of ["done", "stopped", "paused", "failed", "going"] as const) {
    const w = await world(), job = await studied(w);
    w.memory.changeJob(job, { state });
    const html = await w.page(`/add?job=${job}`);
    assert.match(html, /data-do="study\/throw"[^>]*data-ask=/, state);
    if (state !== "done") assert.match(html, new RegExp(`data-job="${job}"`), "so that it can go on");
    assert.equal((await w.press("throw", { job })).go, "/styles?for=carousels");
    nothingLeft(w, job);
    assert.deepEqual(w.memory.studied(), []);
  }
  const w = await world();
  await slides(w);
  assert.equal((await w.press("throw", { draft: DRAFT })).go, "/styles/learn/from-carousel");
  assert.ok(!existsSync(join(w.root, DRAFTS, DRAFT)) && !existsSync(join(w.root, THUMBS)));
});
test("a finished study waits on the Study page also once its pictures were swept, and another job is none", async () => {
  const w = await world(), job = await studied(w);
  dropDraft(w.root, DRAFT);
  assert.match(await w.page(), /A new style is ready\. Check it, then save it or not\. <a class="next" href="[^"]+">Check the style<\/a>/);
  const html = await w.page(`/add?job=${job}`);
  assert.match(html, /screenshots were deleted after one day/);
  assert.equal((await w.press("keep", form(job))).status, 200);
  const other = w.memory.addJob({ kind: "ideas", what: "x" }, w.ctx.now);
  assert.equal((await w.get(`/styles/learn/carousel?job=${other}`)).status, 404);
  refused(await w.press("throw", { job: other }), /already saved or deleted/);
  assert.equal(w.memory.job(other)!.state, "waiting");
});
test("what the assistant or a stranger wrote is text on the page to read it", async () => {
  const bad = "</textarea><script>alert(1)</script>", w = await world(), job = await studied(w, {}, { notes: { promise: bad, second: bad, rule: bad, gives: [bad, bad, bad], ask: bad }, fresh: [{ ...SEEN.fresh[0], says: bad }] });
  assert.doesNotMatch(await w.page(`/add?job=${job}`), /<script>alert/);
});

// ---- its picture ----
const colour = (i: number) => jpegOf(["red", "green", "blue"][i - 1]);
test("a saved carousel style keeps one small picture of its slides, with a link and without one", async () => {
  for (const link of [LINK, ""]) {
    const w = await world(), job = await studied(w, { link }, {}, colour), r = await w.press("keep", form(job));
    assert.equal(r.say, "“One place a slide” is saved. To use it, choose “Create carousel” in its menu");
    const { id } = w.memory.styles().find((s) => s.own)!, shown = await w.get(`/styles/thumb/${id}`);
    assert.deepEqual([readdirSync(join(w.root, THUMBS)), existsSync(join(w.root, DRAFTS, DRAFT)), shown.status, shown.type], [[`${id}.jpg`], false, 200, "image/jpeg"]);
    const page = await w.shelf();
    assert.ok(page.includes(`<img src="/styles/thumb/${id}"`));
    assert.match(page, /Picture from the post this style was learned from\./);
    assert.doesNotMatch(page, /never copies text or pictures/, "a small copy stands on this very page");
  }
});
test("a carousel whose pictures don’t open is saved without a picture of it, and says so", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await world(), job = await studied(w), r = await w.press("keep", form(job));
  assert.deepEqual([r.status, r.say], [200, "“One place a slide” is saved. Its picture is a cover made from its name. To use it, choose “Create carousel” in its menu"]);
  assert.equal(w.memory.studied().length, 1);
  assert.match(await w.shelf(), /<span class="face cover deck [^"]*"[^]*One place a slide/);
});
test("pressed twice, a carousel is saved and counted once", async () => {
  for (const link of [LINK, ""]) {
    const w = await world(), job = await studied(w, { link }, {}, colour), both = await Promise.all([w.press("keep", form(job)), w.press("keep", form(job, { name: "Another name" }))]);
    assert.deepEqual([both.map((r) => r.status).sort(), w.memory.styles().filter((s) => s.own).length, w.memory.studied().length, readdirSync(join(w.root, THUMBS)).length], [[200, 400], 1, link ? 1 : 0, 1], link);
  }
});
