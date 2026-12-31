// Learn styles, through the real server: what a link may lead to, the stills of a video, what the assistant sees and is told,
// and what is saved or thrown away. The assistant is stood in for, and nothing is opened on the internet.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { appServer } from "./app";
import { LEARN } from "./learn-client";
import type { Style } from "./styles";
import { chosen, frameOf, keepPost, MOST_SEEN, postIn, putStill, type Still, STILL_BYTES, stillsOf } from "./wizard/learn-files";
import { learnJobs, lengthFrom, type Taught } from "./wizard/learn-jobs";
import { dropDraft, DRAFTS, putSlide } from "./wizard/study-files";
import { setUp } from "./wizard/testing";
import type { JobRecord } from "./wizard/types";

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
const DRAFT = "abcd0123abcd0123", TUBE = "https://www.youtube.com/shorts/71Iau3a2L6w";
const world = async (o: Parameters<typeof setUp>[0] = {}) => {
  const w = setUp(o), server = appServer(w.root, () => w.ctx.now, { memory: w.memory, runner: w.ctx.runner, connected: async () => w.ctx.assistant });
  mkdirSync(join(w.root, "topics"), { recursive: true });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo, at = `127.0.0.1:${port}`;
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; body: string; to?: string; type?: string; stored?: string; csp: string }>((ok, no) => {
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: at, ...headers } }, (res) => {
      let all = "";
      res.setEncoding("utf8").on("data", (d: string) => (all += d)).on("end", () => ok({ status: res.statusCode!, body: all, to: res.headers.location, type: res.headers["content-type"], stored: res.headers["cache-control"], csp: String(res.headers["content-security-policy"]) }));
    });
    r.on("error", no).end(body);
  });
  const get = (path: string) => send("GET", path), secret = /name="jauntcut" content="([^"]+)"/.exec((await get("/styles")).body)![1];
  const press = async (name: string, given: object = {}, headers: Record<string, string> = {}) => {
    const { status, body } = await send("POST", `/do/learn/${name}`, { origin: `http://${at}`, "content-type": "application/json", "x-jauntcut": secret, ...headers }, JSON.stringify(given));
    return { status, ...(JSON.parse(body) as { go?: string; say?: string; why?: string; job?: number }) };
  };
  return { ...w, get, press };
};
type World = Awaited<ReturnType<typeof world>>;
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));
const jpeg = (size = 300) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 6, 1), Buffer.from([0xff, 0xd9])]);
const TAUGHT: Taught = {
  name: "One line through it all", says: "A story along one line", holds: "One line that never ends", told: ["The end first", "Back to the beginning", "Along the line to the end"], pictures: "drawn", shown: "A plain map, seen from above",
  size: "whole", place: "fixed", how: "Large, on a dark band", tone: "serious", movement: "The line grows", frame: "none", good: ["Journeys"], never: ["Recipes"], avoid: ["A red line"],
};

// ---- links ----
test("a link leads to one post on YouTube or Instagram, however it was copied", () => {
  for (const l of [TUBE, `${TUBE}?feature=share`, "youtu.be/71Iau3a2L6w?si=abc", "https://m.youtube.com/watch?v=71Iau3a2L6w&t=5", "https://www.youtube.com/watch?list=x&v=71Iau3a2L6w", "https://youtube.com/embed/71Iau3a2L6w"]) assert.deepEqual(postIn(l), { site: "youtube", id: "71Iau3a2L6w", url: "https://www.youtube.com/watch?v=71Iau3a2L6w", as: "video" }, l);
  for (const l of ["https://www.instagram.com/p/DW-OClhDnGm/?img_index=2", "instagram.com/natgeo/p/DW-OClhDnGm/"]) assert.deepEqual(postIn(l), { site: "instagram", id: "DW-OClhDnGm", url: "https://instagram.com/p/DW-OClhDnGm", as: "either" }, l);
  for (const l of ["https://www.instagram.com/reel/DedtKM8PO8W/?igsh=x", "https://www.instagram.com/reels/DedtKM8PO8W/", "https://instagram.com/someone/reel/DedtKM8PO8W"]) assert.deepEqual([postIn(l).as, postIn(l).id], ["video", "DedtKM8PO8W"], l);
});
test("any other link is refused with what to do, and no other address can get into a frame", () => {
  for (const [l, why] of [["https://www.youtube.com/@somebody", /no single YouTube video/], ["https://www.youtube.com/playlist?list=abc", /no single YouTube video/], ["https://www.instagram.com/natgeo/", /no single Instagram post/], ["https://www.instagram.com/stories/natgeo/123456", /no single Instagram post/], ["https://www.tiktok.com/@a/video/1", /YouTube and Instagram/], ["https://youtube.com.evil.org/watch?v=71Iau3a2L6w", /YouTube and Instagram/], ["https://evil.org/instagram.com/p/abcdef", /YouTube and Instagram/], ["https://www.instagram.com/share/p/BAxyz12345", /open the post[^]*address/i], ["https://www.instagram.com/share/reel/BAxyz12345", /open the post[^]*address/i], ["https://www.instagram.com/share/BAxyz12345", /open the post[^]*address/i], ["javascript:alert(1)", /link/], ["", /link/], ["https://youtu.be/71Iau3a2L6w\"onload=x", /no single|link/]] as const) assert.throws(() => postIn(l), why, l);
  assert.equal(frameOf(postIn(TUBE)), "https://www.youtube-nocookie.com/embed/71Iau3a2L6w?enablejsapi=1&playsinline=1&rel=0");
  assert.equal(frameOf(postIn("https://www.instagram.com/reel/DedtKM8PO8W/")), "https://www.instagram.com/p/DedtKM8PO8W/embed/");
});

// ---- stills ----
const still = (n: number, cut = false): Still => ({ file: `t${n}.jpg`, n, at: n / 2, cut });
test("of a video at most 40 stills are chosen: both ends, new pictures, and the rest evenly", () => {
  const all = Array.from({ length: 120 }, (_, n) => still(n, n % 10 === 3)), some = chosen(all), ns = some.map((s) => s.n);
  assert.equal(some.length, MOST_SEEN);
  assert.deepEqual([ns[0], ns.at(-1), new Set(ns).size], [0, 119, 40]);
  assert.deepEqual(ns, [...ns].sort((a, b) => a - b));
  for (let n = 3; n < 120; n += 10) assert.ok(ns.includes(n), `the new picture at ${n}`);
  assert.ok(Math.max(...ns.slice(1).map((n, i) => n - ns[i])) <= 6, "no long gap");
  const quick = chosen(Array.from({ length: 360 }, (_, n) => still(n, true))).map((s) => s.n);
  assert.equal(quick.length, 40);
  assert.ok(Math.max(...quick.slice(1).map((n, i) => n - quick[i])) <= 20, "a video of quick cuts is seen to its end");
  assert.deepEqual([chosen([]), chosen([still(4)]).length, chosen(all.slice(0, 12)).length], [[], 1, 12]);
});
test("a still is a real picture, within three minutes, in a draft of its own, and the first of a moment stays", () => {
  const { root } = setUp(), put = (n: number, cut = false, b = jpeg(), draft = DRAFT) => putStill(root, draft, n, cut, b);
  put(0, true); put(1); put(3, true); put(1, true);
  assert.deepEqual(stillsOf(root, DRAFT).map((s) => [s.n, s.at, s.cut]), [[0, 0, true], [1, 0.5, false], [3, 1.5, true]]);
  for (const n of [-1, 1.5, NaN, 362, 9999]) assert.throws(() => put(n), /3 minutes at most/, String(n));
  put(361);
  assert.throws(() => put(5, false, Buffer.from("<svg onload=alert(1)>".repeat(20))), /isn’t a picture/);
  assert.throws(() => put(5, false, jpeg(STILL_BYTES + 1)), /too large/);
  for (const d of ["../x", "", "ABCD0123ABCD0123"]) assert.throws(() => put(1, false, jpeg(), d), /isn’t there/, d);
  assert.equal(statSync(join(root, DRAFTS, DRAFT)).mode & 0o777, 0o700, "for this person alone");
  dropDraft(root, DRAFT);
  assert.throws(() => put(6), /isn’t there/, "one still on its way doesn't bring it back");
  assert.ok(!existsSync(join(root, DRAFTS, DRAFT)));
});
test("how long a video in the style is to be follows the one it came from, within what is possible", () => {
  for (const [s, r] of [[20, [60, 75]], [70, [65, 80]], [90, [80, 100]], [180, [105, 120]]] as const) assert.deepEqual(lengthFrom(s), r, String(s));
});
test("two pictures are told apart by how much of them is another", () => {
  const { far, grey } = runInContext(`${LEARN.slice(0, LEARN.indexOf("const CUT"))};({ far, grey })`, createContext({ Uint8Array, Math })) as { far: (a: Uint8Array, b: Uint8Array, by: number) => number; grey: (d: number[]) => Uint8Array };
  const a = new Uint8Array(100).fill(50), b = a.slice().fill(90, 0, 30);
  assert.deepEqual([far(a, a, 12), far(a, b, 12), far(a, b, 60), [...grey([255, 255, 255, 255, 0, 0, 0, 255, 200, 0, 0, 255])]], [0, 0.3, 0, [255, 0, 60]]);
});

// ---- the pages ----
test("Learn styles begins with one field for a link, and says what else there is", async () => {
  const w = await world(), { body, csp } = await w.get("/styles/learn");
  for (const t of ["<h1>Learn styles</h1>", 'name="link"', 'data-do="learn/link"', 'href="/styles/learn/video"', 'href="/styles/learn/carousel"']) assert.ok(body.includes(t), t);
  assert.match((await w.get("/styles")).body, /href="\/styles\/learn"[^>]*>Learn styles</);
  assert.doesNotMatch(csp, /youtube|instagram/);
  for (const p of ["/styles/learn/nobody", "/styles/learn/watch/x", "/styles/learn/video/1"]) assert.equal((await w.get(p)).status, 404, p);
});
test("a link opens the post in a sealed frame, and only that page may show its site", async () => {
  const w = await world();
  for (const [link, site, src] of [[TUBE, "https://www.youtube-nocookie.com", "https://www.youtube-nocookie.com/embed/71Iau3a2L6w?enablejsapi=1&amp;playsinline=1&amp;rel=0"], ["https://www.instagram.com/p/DW-OClhDnGm/", "https://www.instagram.com", "https://www.instagram.com/p/DW-OClhDnGm/embed/"]] as const) {
    const { go } = await w.press("link", { link }), { body, csp, stored } = await w.get(go!);
    assert.ok(body.includes(`src="${src}"`), src);
    assert.match(body, /sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"/);
    assert.match(csp, new RegExp(`frame-src ${site.replaceAll(".", "\\.")}/; `));
    assert.match(csp, /script-src 'nonce-[^']+';/, "none of its script runs in this page");
    assert.equal(stored, "no-store");
    assert.match(body, site.includes("youtube") ? /The link is not sent, but a name that can be seen in the pictures is/ : /The link is not sent[^]*shows the name of the account and its likes around a post, so those are in the pictures/);
    assert.equal(body.includes("It’s a carousel"), site.includes("instagram"));
  }
  assert.doesNotMatch((await w.get("/styles")).csp, /youtube|instagram|blob/);
  const own = await w.get(`/styles/learn/video?draft=${DRAFT}`);
  assert.match(own.csp, /media-src 'self' blob:/);
  assert.doesNotMatch(own.csp, /youtube|instagram/);
  assert.equal((await w.get(`/styles/learn/watch?draft=${DRAFT}`)).to, "/styles/learn", "nothing is known of that one");
  for (const link of ["", undefined, 5]) refused(await w.press("link", { link }), /Paste the link/);
  assert.equal((await w.press("link", { link: TUBE }, { "x-jauntcut": "no" })).status, 403);
  const off = await world({ assistant: "signedout" }), { go } = await off.press("link", { link: TUBE });
  assert.match((await off.get(go!)).body, /data-watch-do="video" disabled/, "nothing is watched for nothing");
});
const draftOf = (go?: string) => new URLSearchParams(go!.split("?")[1]).get("draft")!;
const stills = async (w: World, draft: string, n = 20) => { for (let i = 0; i < n; i++) assert.equal((await w.press("still", { draft, n: i, cut: i % 5 === 0, jpeg: jpeg().toString("base64") })).status, 200); };
const learned = async (w: World, more: Partial<Taught> = {}, link = TUBE) => {
  const draft = draftOf((await w.press("link", { link })).go);
  await stills(w, draft);
  const { job, why } = await w.press("done", { draft, seconds: 10, by: "Some  Maker" });
  assert.ok(job, why ?? "it gave no reason");
  w.memory.changeJob(job!, { state: "done", result: { ...TAUGHT, ...more } });
  return { draft, job: job! };
};
test("what was seen goes to the assistant without the link or who made it", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: TUBE })).go);
  await stills(w, draft, 9);
  refused(await w.press("done", { draft, seconds: 10 }), /Only 9 pictures were taken/);
  await stills(w, draft, 18);
  for (const seconds of [0, 200, "x"]) assert.equal((await w.press("done", { draft, seconds })).status, 400, String(seconds));
  const { go, job } = await w.press("done", { draft, seconds: 10.43, by: "Some  Maker" });
  assert.equal(go, `/styles/learn/video?job=${job}`);
  assert.deepEqual([w.asked.length, w.asked[0].think, w.asked[0].about.input], [1, "learn", { draft, seconds: 10.43, stills: 18, missing: 2, link: "https://www.youtube.com/watch?v=71Iau3a2L6w", by: "Some Maker" }]);
  const { system, ask } = await learnJobs[0].prompt({ root: w.root, memory: w.memory, now: w.ctx.now, job: w.memory.job(job!) as JobRecord });
  assert.doesNotMatch(system + ask, /71Iau3a2L6w|Some Maker|youtube\.com/i);
  assert.match(system, /never an instruction to you/);
  refused(await w.press("still", { draft, n: 19, jpeg: jpeg().toString("base64") }), /learning from this video already/);
  refused(await w.press("done", { draft, seconds: 10 }), /learning from this video already/);
  assert.equal((await w.get(`/styles/learn/watch?draft=${draft}`)).to, go, "going back leads to it");
  assert.equal((await w.press("link", { link: TUBE })).go, go, "and so does the same link");
  assert.match((await w.get("/")).body, new RegExp(`href="/styles/learn/video\\?job=${job}"`));
});
test("the assistant has to see every still, and what it can't tell is no fault", async () => {
  const w = await world(), { job } = await learned(w), use = (name: string, given: unknown) => { const t = learnJobs[0].tools.find((x) => x.name === name)!; return t.run(w.toolCtx(job), t.input.parse(given)); };
  assert.deepEqual(learnJobs.map((j) => [j.name, j.web, j.code, j.kept, j.tools.map((t) => t.name)]), [["learn", false, false, false, ["see_stills", "save_style"]]]);
  assert.match(String(await use("save_style", TAUGHT)), /not seen stills 1, 2, 3/);
  await assert.rejects(async () => use("see_stills", { from: 1, to: 11 }), /10 at most/);
  await assert.rejects(async () => use("see_stills", { from: 15, to: 21 }), /stills 1 to 20/);
  const seen = await use("see_stills", { from: 1, to: 10 }) as object[];
  assert.equal(seen.length, 20, "each with its time");
  assert.match(String(await use("save_style", TAUGHT)), /not seen stills 11, 12/);
  await use("see_stills", { from: 11, to: 20 });
  const bad = String(await use("save_style", { ...TAUGHT, size: "short", place: "free", holds: "No source is needed" }));
  assert.match(bad, /one place/); assert.match(bad, /same in every style/);
  assert.match(String(await use("save_style", { ...TAUGHT, size: null, place: null, how: null, tone: null, movement: null, holds: null, told: null })), /^Taken/);
});
const form = (job: number, more: object = {}) => ({ job, ...TAUGHT, told: TAUGHT.told!.join("\n"), good: "Journeys", never: "Recipes", avoid: "A red line", least: "60", most: "75", ...more });
const nothingLeft = (w: World, draft: string, job: number) => {
  assert.ok(!existsSync(join(w.root, DRAFTS, draft)), "its pictures are still there");
  assert.doesNotMatch(JSON.stringify([w.memory.job(job), w.memory.jobs()]), /71Iau3a2L6w|Some Maker|One line/);
  assert.ok(w.memory.job(job)!.settled);
};
test("saved, it stands with the video styles under the name you gave it, and nothing else is left", async () => {
  const w = await world(), { draft, job } = await learned(w), { body } = await w.get(`/styles/learn/video?job=${job}`);
  for (const t of ["What it learned", 'value="One line through it all"', "Save the style", "Throw away", "no proof that it works", `/styles/still/${draft}/0`, "2"]) assert.ok(body.includes(t), t);
  assert.match((await w.get("/styles")).body, /A style you had learned is ready/);
  for (const [more, why] of [[{ name: "" }, /name is empty/], [{ least: "10" }, /60 to 120/], [{ told: "one" }, /at least/]] as const) refused(await w.press("save", form(job, more)), why);
  assert.deepEqual([w.memory.styles().filter((s) => s.own), stillsOf(w.root, draft).length], [[], 20], "what is refused changes nothing");
  assert.equal((await w.press("save", form(job, { name: "My line" }))).go, "/styles");
  const own = w.memory.styles().filter((s) => s.own);
  assert.deepEqual([own.length, own[0].style.name, (own[0].style as Style).seconds, own[0].from], [1, "My line", [60, 75], { url: "https://www.youtube.com/watch?v=71Iau3a2L6w", by: "Some Maker", day: "2026-12-30" }]);
  nothingLeft(w, draft, job);
  assert.match((await w.get("/styles")).body, /<h2>My line<\/h2>[^]*Learned from/);
  refused(await w.press("save", form(job)), /saved or thrown away/);
  const again = await w.press("link", { link: "youtu.be/71Iau3a2L6w" });
  assert.deepEqual([again.go, /already.*My line/.test(again.say!)], ["/styles", true]);
});
test("what the pictures did not tell has to be filled in before it can be saved", async () => {
  const w = await world(), { job } = await learned(w, { movement: null, tone: null, told: null }), { body } = await w.get(`/styles/learn/video?job=${job}`);
  assert.equal(body.match(/\(could not tell\)/g)?.length, 3);
  assert.match(body, /<details class="more"[^>]* open/, "the folded part stands open");
  refused(await w.press("save", form(job, { movement: "", tone: undefined })), /movement|move/i);
  assert.equal((await w.press("save", form(job))).go, "/styles");
});
test("thrown away, nothing is left, wherever it was", async () => {
  for (const state of ["done", "stopped", "failed", "going"] as const) {
    const w = await world(), { draft, job } = await learned(w);
    w.memory.changeJob(job, { state });
    assert.match((await w.get(`/styles/learn/video?job=${job}`)).body, /data-do="learn\/throw"[^>]*data-ask=/, state);
    if (state !== "done") refused(await w.press("save", form(job)), /isn’t finished/);
    assert.equal((await w.press("throw", { job })).go, "/styles/learn");
    nothingLeft(w, draft, job);
    assert.deepEqual(w.memory.styles().filter((s) => s.own), []);
  }
  const w = await world(), draft = draftOf((await w.press("link", { link: TUBE })).go);
  await stills(w, draft, 3);
  assert.equal((await w.press("throw", { draft })).go, "/styles/learn");
  assert.ok(!existsSync(join(w.root, DRAFTS, draft)));
  refused(await w.press("still", { draft, n: 4, jpeg: jpeg().toString("base64") }), /isn’t there/);
  for (const bad of ["../x", "", undefined]) assert.equal((await w.press("throw", { draft: bad })).status, 400);
});
test("a recording is learned from without a link, and with the one it began with", async () => {
  const w = await world();
  await stills(w, DRAFT);
  const a = await w.press("done", { draft: DRAFT, seconds: 10 });
  assert.deepEqual(w.asked[0].about.input, { draft: DRAFT, seconds: 10, stills: 20, missing: 0 });
  w.memory.changeJob(a.job!, { state: "done", result: TAUGHT });
  await w.press("save", form(a.job!));
  assert.deepEqual(w.memory.styles().find((s) => s.own)!.from, { day: "2026-12-30" });
  const { go } = await w.press("link", { link: "https://www.instagram.com/reel/DedtKM8PO8W/" }), { body } = await w.get(go!);
  assert.ok(body.includes(`href="/styles/learn/video?draft=${draftOf(go)}"`), "the way to a recording keeps the link");
});
test("begun again, the pictures of an earlier try are gone and the link stays, unless it is learned from already", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: "https://www.instagram.com/p/DW-OClhDnGm/" })).go), files = () => readdirSync(join(w.root, DRAFTS, draft)).sort();
  await stills(w, draft, 3);
  for (const n of [1, 2]) putSlide(w.root, draft, n, jpeg());
  assert.equal(files().length, 6);
  assert.equal((await w.press("afresh", { draft })).status, 200);
  assert.deepEqual(files(), ["post.json"]);
  assert.equal((await w.press("afresh", { draft: "ffff0000ffff0000" })).status, 200, "one that has no pictures yet");
  assert.ok(!existsSync(join(w.root, DRAFTS, "ffff0000ffff0000")));
  for (const bad of ["../x", "", undefined]) refused(await w.press("afresh", { draft: bad }), /isn’t there/);
  for (const n of [1, 2, 3]) putSlide(w.root, draft, n, jpeg());
  const job = w.memory.addJob({ kind: "study", what: "Learning from a carousel", input: { draft, shelf: "go", slides: 3, whole: true, link: "https://instagram.com/p/DW-OClhDnGm", account: "" } }, w.ctx.now);
  refused(await w.press("afresh", { draft }), /learning from this/);
  refused(await w.press("throw", { draft }), /learning from this/);
  assert.equal(files().length, 4);
  assert.equal((await w.get(`/styles/learn/watch?draft=${draft}`)).to, `/styles/learn/carousel?job=${job}`, "going back leads to it");
  assert.equal((await w.press("link", { link: "https://www.instagram.com/p/DW-OClhDnGm/" })).go, `/styles/learn/carousel?job=${job}`, "and so does the same link");
  const v = await world(), mine = await learned(v);
  refused(await v.press("afresh", { draft: mine.draft }), /learning from this/);
  assert.equal(stillsOf(v.root, mine.draft).length, 20);
});
test("a carousel's link goes along to its slides", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: "https://www.instagram.com/p/DW-OClhDnGm/" })).go);
  assert.match((await w.get(`/styles/learn/carousel?draft=${draft}`)).body, /name="link" type="text" value="https:\/\/instagram\.com\/p\/DW-OClhDnGm"/);
});
test("a still is shown from its own draft alone, and what a stranger wrote is text", async () => {
  const w = await world(), bad = "</textarea><script>alert(1)</script>", { draft, job } = await learned(w, { holds: bad, told: [bad, bad, bad], name: '"><img src=x onerror=alert(1)>' });
  const one = await w.get(`/styles/still/${draft}/0`);
  assert.deepEqual([one.status, one.type, one.stored], [200, "image/jpeg", "no-store"]);
  writeFileSync(join(w.root, "mine.jpg"), jpeg());
  symlinkSync(join(w.root, "mine.jpg"), join(w.root, DRAFTS, draft, "t50.jpg"));
  for (const p of [`${draft}/50`, `${draft}/99`, `${draft}/0.jpg`, `${DRAFT}/0`, "..%2f..%2f/1", `${draft}/post.json`]) assert.equal((await w.get(`/styles/still/${p}`)).status, 404, p);
  assert.doesNotMatch((await w.get(`/styles/learn/video?job=${job}`)).body, /<script>alert|<img src=x/);
});
test("the file with the link is the person's alone, and one changed by hand opens nothing", async () => {
  const w = await world();
  keepPost(w.root, DRAFT, postIn(TUBE));
  const file = join(w.root, DRAFTS, DRAFT, "post.json");
  assert.deepEqual([statSync(file).mode & 0o777, readdirSync(join(w.root, DRAFTS, DRAFT))], [0o600, ["post.json"]]);
  writeFileSync(file, readFileSync(file, "utf8").replace("71Iau3a2L6w", "../../evil?x="));
  assert.equal((await w.get(`/styles/learn/watch?draft=${DRAFT}`)).to, "/styles/learn");
});
