// Learn styles, through the real server: what a link may lead to, the stills of a video, what the assistant sees and is told,
// and what is saved or thrown away. The assistant is stood in for, and nothing is opened on the internet.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { appServer } from "./app";
import { LEARN } from "./learn-client";
import type { Style } from "./styles";
import { chosen, frameOf, keepPost, MOST_SEEN, postIn, putStill, type Still, STILL_BYTES, stillsOf } from "./wizard/learn-files";
import { learnJobs, type Taught } from "./wizard/learn-jobs";
import { dropDraft, DRAFTS, putSlide } from "./wizard/study-files";
import { keepStyle } from "./wizard/style-keep";
import { THUMBS } from "./wizard/style-thumb";
import { jpegOf, setUp } from "./wizard/testing";
import { type JobRecord, Refused } from "./wizard/types";

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
const DRAFT = "abcd0123abcd0123", TUBE = "https://www.youtube.com/shorts/71Iau3a2L6w", POST = "https://www.instagram.com/p/DW-OClhDnGm/";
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
  const press = async (name: string, given: object = {}, headers: Record<string, string> = {}, part = "learn") => {
    const { status, body } = await send("POST", `/do/${part}/${name}`, { origin: `http://${at}`, "content-type": "application/json", "x-jauntcut": secret, ...headers }, JSON.stringify(given));
    return { status, ...(JSON.parse(body) as { go?: string; say?: string; why?: string; job?: number; see?: { go: string; label: string } }) };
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
  for (const l of [TUBE, `${TUBE}?feature=share`, "youtu.be/71Iau3a2L6w?si=abc", "https://m.youtube.com/watch?v=71Iau3a2L6w&t=5", "https://www.youtube.com/watch?list=x&v=71Iau3a2L6w", "https://youtube.com/embed/71Iau3a2L6w"]) assert.deepEqual(postIn(l, "video"), { site: "youtube", id: "71Iau3a2L6w", url: "https://www.youtube.com/watch?v=71Iau3a2L6w", as: "video" }, l);
  // Which of the two an Instagram /p/ link is can’t be seen in it: it is what the person said.
  for (const as of ["video", "carousel"] as const) for (const l of ["https://www.instagram.com/p/DW-OClhDnGm/?img_index=2", "instagram.com/natgeo/p/DW-OClhDnGm/"]) assert.deepEqual(postIn(l, as), { site: "instagram", id: "DW-OClhDnGm", url: "https://instagram.com/p/DW-OClhDnGm", as }, l);
  for (const l of ["https://www.instagram.com/reel/DedtKM8PO8W/?igsh=x", "https://www.instagram.com/reels/DedtKM8PO8W/", "https://instagram.com/someone/reel/DedtKM8PO8W"]) assert.deepEqual([postIn(l, "video").as, postIn(l, "video").id], ["video", "DedtKM8PO8W"], l);
});
test("a link that is certainly a video is refused for a carousel, with the way to the other page", () => {
  for (const l of [TUBE, "youtu.be/71Iau3a2L6w", "https://www.instagram.com/reel/DedtKM8PO8W/", "https://www.instagram.com/reels/DedtKM8PO8W/", "https://instagram.com/tv/DedtKM8PO8W"]) assert.throws(() => postIn(l, "carousel"), (e) => e instanceof Refused && /leads to a video, not to a carousel$/.test(e.message) && e.see?.go === "/styles/learn/from-video" && e.see.label === "Learn from a video", l);
});
const ELSEWHERE = /^Error: Jauntcut can open (videos on YouTube and Instagram\. For other videos, add a screen recording|carousels on Instagram\. For other carousels, add screenshots)$/;
test("any other link is refused with what to do, and no other address can get into a frame", () => {
  for (const [l, why] of [["https://www.youtube.com/@somebody", /not a link to one YouTube video/], ["https://www.youtube.com/playlist?list=abc", /not a link to one YouTube video/], ["https://www.instagram.com/natgeo/", /not a link to one Instagram post/], ["https://www.instagram.com/stories/natgeo/123456", /not a link to one Instagram post/], ["https://www.tiktok.com/@a/video/1", ELSEWHERE], ["https://youtube.com.evil.org/watch?v=71Iau3a2L6w", ELSEWHERE], ["https://evil.org/instagram.com/p/abcdef", ELSEWHERE], ["https://www.instagram.com/share/p/BAxyz12345", /open the post[^]*address/i], ["https://www.instagram.com/share/reel/BAxyz12345", /open the post[^]*address/i], ["https://www.instagram.com/share/BAxyz12345", /open the post[^]*address/i], ["javascript:alert(1)", /link/], ["", /link/], ["https://youtu.be/71Iau3a2L6w\"onload=x", /not a link to one|link/]] as const) for (const as of ["video", "carousel"] as const) assert.throws(() => postIn(l, as), why, `${as}: ${l}`);
  assert.equal(frameOf(postIn(TUBE, "video")), "https://www.youtube-nocookie.com/embed/71Iau3a2L6w?enablejsapi=1&playsinline=1&rel=0");
  assert.equal(frameOf(postIn("https://www.instagram.com/reel/DedtKM8PO8W/", "video")), "https://www.instagram.com/p/DedtKM8PO8W/embed/");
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
  for (const n of [-1, 1.5, NaN, 362, 9999]) assert.throws(() => put(n), /up to 3 minutes long/, String(n));
  put(361);
  assert.throws(() => put(5, false, Buffer.from("<svg onload=alert(1)>".repeat(20))), /not a usable picture/);
  assert.throws(() => put(5, false, jpeg(STILL_BYTES + 1)), /too large/);
  for (const d of ["../x", "", "ABCD0123ABCD0123"]) assert.throws(() => put(1, false, jpeg(), d), /no longer here/, d);
  assert.equal(statSync(join(root, DRAFTS, DRAFT)).mode & 0o777, 0o700, "for this person alone");
  dropDraft(root, DRAFT);
  assert.throws(() => put(6), /isn’t there/, "one still on its way doesn't bring it back");
  assert.ok(!existsSync(join(root, DRAFTS, DRAFT)));
});
test("two pictures are told apart by how much of them is another", () => {
  const { far, grey } = runInContext(`${LEARN.slice(0, LEARN.indexOf("const CUT"))};({ far, grey })`, createContext({ Uint8Array, Math })) as { far: (a: Uint8Array, b: Uint8Array, by: number) => number; grey: (d: number[]) => Uint8Array };
  const a = new Uint8Array(100).fill(50), b = a.slice().fill(90, 0, 30);
  assert.deepEqual([far(a, a, 12), far(a, b, 12), far(a, b, 60), [...grey([255, 255, 255, 255, 0, 0, 0, 255, 200, 0, 0, 255])]], [0, 0.3, 0, [255, 0, 60]]);
});

// ---- the pages ----
test("a video and a carousel each have a page to begin, with its own field, example and way without a link", async () => {
  const w = await world(), video = await w.get("/styles/learn/from-video"), slides = await w.get("/styles/learn/from-carousel");
  for (const t of ["<h1>Learn from a video</h1>", "Link to the video", 'placeholder="https://www.youtube.com/shorts/…"', "up to 3 minutes", '&quot;as&quot;:&quot;video&quot;', 'href="/styles/learn/video"><svg', "</svg><span>Add a screen recording</span></a>", '<p class="crumb"><a href="/styles"><svg']) assert.ok(video.body.includes(t), t);
  for (const t of ["<h1>Learn from a carousel</h1>", "Link to the carousel", 'placeholder="https://www.instagram.com/p/…"', '&quot;as&quot;:&quot;carousel&quot;', 'href="/styles/learn/carousel"><svg', "</svg><span>Add screenshots</span></a>", '<p class="crumb"><a href="/styles?for=carousels"><svg']) assert.ok(slides.body.includes(t), t);
  const words = (html: string) => /<main[^]*<\/main>/.exec(html)![0];
  assert.doesNotMatch(words(video.body), /screenshots|slides/i);
  assert.doesNotMatch(words(slides.body), /YouTube|reel|recording/i);
  for (const p of [video, slides]) {
    assert.deepEqual([p.status, p.body.match(/name="link"/g)?.length, p.body.match(/data-do="learn\/link"/g)?.length, p.body.match(/<h1/g)?.length], [200, 1, 1, 1]);
    assert.doesNotMatch(p.csp, /youtube|instagram/);
  }
});
test("a topic goes along from the page that led there to the slides", async () => {
  const w = await world(), { body } = await w.get("/styles/learn/from-carousel?shelf=news");
  for (const t of ["&quot;shelf&quot;:&quot;news&quot;", 'href="/styles/learn/carousel?shelf=news"><svg']) assert.ok(body.includes(t), t);
  const draft = draftOf((await w.press("link", { link: POST, as: "carousel", shelf: "news" })).go);
  assert.match((await w.get(`/styles/learn/carousel?draft=${draft}`)).body, /name="shelf" value="news" checked/);
  const none = draftOf((await w.press("link", { link: "https://www.instagram.com/p/another1/", as: "carousel", shelf: "nowhere" })).go);
  assert.doesNotMatch((await w.get(`/styles/learn/carousel?draft=${none}`)).body, /name="shelf"[^>]* checked/);
});
test("the address from before leads to the right one of the two, or shows both", async () => {
  const w = await world(), { status, body } = await w.get("/styles/learn");
  assert.equal(status, 200);
  for (const t of ['href="/styles/learn/from-video"><svg', "</svg><span>Learn from a video</span></a>", 'href="/styles/learn/from-carousel"><svg', "</svg><span>Learn from a carousel</span></a>"]) assert.ok(body.includes(t), t);
  assert.doesNotMatch(body, /name="link"/);
  assert.deepEqual([(await w.get("/styles/learn?for=videos")).to, (await w.get("/styles/learn?for=carousels")).to, (await w.get("/styles/learn?shelf=news")).to], ["/styles/learn/from-video", "/styles/learn/from-carousel", "/styles/learn/from-carousel?shelf=news"]);
  for (const p of ["/styles/learn/nobody", "/styles/learn/watch/x", "/styles/learn/video/1"]) assert.equal((await w.get(p)).status, 404, p);
});
test("a link opens the post in a sealed frame, and only that page may show its site", async () => {
  const w = await world();
  for (const [link, site, src, as] of [[TUBE, "https://www.youtube-nocookie.com", "https://www.youtube-nocookie.com/embed/71Iau3a2L6w?enablejsapi=1&amp;playsinline=1&amp;rel=0", "video"], [POST, "https://www.instagram.com", "https://www.instagram.com/p/DW-OClhDnGm/embed/", "carousel"], ["https://www.instagram.com/p/another1/", "https://www.instagram.com", "https://www.instagram.com/p/another1/embed/", "video"]] as const) {
    const { go } = await w.press("link", { link, as }), { body, csp, stored } = await w.get(go!);
    assert.ok(body.includes(`src="${src}"`), src);
    assert.match(body, /sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"/);
    assert.match(csp, new RegExp(`frame-src ${site.replaceAll(".", "\\.")}/; `));
    assert.match(csp, /script-src 'nonce-[^']+';/, "none of its script runs in this page");
    assert.equal(stored, "no-store");
    assert.match(body, site.includes("youtube") ? /The link is not sent\. Names that can be seen in the pictures are\./ : /The link is not sent[^]*shows the name of the account and its likes around a post, so those are in the pictures/);
    assert.deepEqual([...body.matchAll(/data-watch-do="(video|carousel)"[^>]*>([^<]*)/g)].map((m) => [m[1], m[2]]), [[as, `Take pictures of the ${as}`]], "one button to begin, for what the person said it is");
    assert.doesNotMatch(/<main[^]*<\/main>/.exec(body)![0], /Is it a video or a carousel|It’s a (video|carousel)/);
    assert.ok(body.includes(`<h1>Learn from a ${as}</h1>`));
    assert.match(body, /When you save, one of them stays as the picture of the style\. All others are deleted when you save the style or not, and at the latest after one day\./);
    if (site.includes("instagram")) assert.ok(body.includes(`href="/styles/learn/${as}?draft=${draftOf(go)}">Add ${as === "video" ? "a screen recording" : "screenshots"}</a>`));
  }
  assert.doesNotMatch((await w.get("/styles")).csp, /youtube|instagram|blob/);
  const own = await w.get(`/styles/learn/video?draft=${DRAFT}`);
  assert.match(own.csp, /media-src 'self' blob:/);
  assert.doesNotMatch(own.csp, /youtube|instagram/);
  assert.equal((await w.get(`/styles/learn/watch?draft=${DRAFT}`)).to, "/styles/learn", "nothing is known of that one");
  for (const as of ["video", "carousel"]) for (const link of ["", undefined, 5]) refused(await w.press("link", { link, as }), new RegExp(`^Paste the link to a ${as} first$`));
  for (const as of [undefined, "either", "toString"]) assert.equal((await w.press("link", { link: TUBE, as })).status, 400, String(as));
  assert.equal((await w.press("link", { link: TUBE, as: "video" }, { "x-jauntcut": "no" })).status, 403);
  const off = await world({ assistant: "signedout" }), { go } = await off.press("link", { link: TUBE, as: "video" });
  assert.match((await off.get(go!)).body, /data-watch-do="video" disabled/, "nothing is watched for nothing");
});
test("a video under a carousel is refused before anything loads, with a link to the other page", async () => {
  const w = await world(), before = JSON.stringify(readdirSync(w.root)), r = await w.press("link", { link: TUBE, as: "carousel" });
  refused(r, /^This link leads to a video, not to a carousel$/);
  assert.deepEqual(r.see, { go: "/styles/learn/from-video", label: "Learn from a video" });
  assert.deepEqual([JSON.stringify(readdirSync(w.root)), existsSync(join(w.root, DRAFTS))], [before, false], "nothing is begun");
});
test("what a post is stays with it: the page for the other kind leads back to its own", async () => {
  const w = await world(), video = draftOf((await w.press("link", { link: "https://www.instagram.com/p/another1/", as: "video" })).go), slides = draftOf((await w.press("link", { link: POST, as: "carousel" })).go);
  assert.deepEqual([video, slides].map((d) => (JSON.parse(readFileSync(join(w.root, DRAFTS, d, "post.json"), "utf8")) as { as: string }).as), ["video", "carousel"]);
  assert.equal((await w.get(`/styles/learn/carousel?draft=${video}`)).to, `/styles/learn/video?draft=${video}`);
  assert.equal((await w.get(`/styles/learn/video?draft=${slides}`)).to, `/styles/learn/carousel?draft=${slides}`);
});
test("a post begun before there were two pages is what was taken of it, and keeps its link", async () => {
  const w = await world(), old = (draft: string) => { keepPost(w.root, draft, { ...postIn(POST, "video"), as: "either" } as unknown as Parameters<typeof keepPost>[2]); return draft; };
  const slides = old("abcd0123abcd0001"), video = old("abcd0123abcd0002"), none = old("abcd0123abcd0003");
  for (const n of [1, 2, 3]) putSlide(w.root, slides, n, jpeg());
  putStill(w.root, video, 0, true, jpeg());
  assert.match((await w.get(`/styles/learn/carousel?draft=${slides}`)).body, /name="link" type="text" value="https:\/\/instagram\.com\/p\/DW-OClhDnGm"/);
  assert.equal((await w.get(`/styles/learn/video?draft=${slides}`)).to, `/styles/learn/carousel?draft=${slides}`);
  assert.equal((await w.get(`/styles/learn/carousel?draft=${video}`)).to, `/styles/learn/video?draft=${video}`);
  assert.equal((await w.get(`/styles/learn/watch?draft=${none}`)).to, "/styles/learn", "nothing tells which it is, so both are shown");
});
const draftOf = (go?: string) => new URLSearchParams(go!.split("?")[1]).get("draft")!;
const stills = async (w: World, draft: string, n = 20, of: (i: number) => Buffer = () => jpeg()) => { for (let i = 0; i < n; i++) assert.equal((await w.press("still", { draft, n: i, cut: i % 5 === 0, jpeg: of(i).toString("base64") })).status, 200); };
const learned = async (w: World, more: Partial<Taught> = {}, of?: (i: number) => Buffer) => {
  const draft = draftOf((await w.press("link", { link: TUBE, as: "video" })).go);
  await stills(w, draft, 20, of);
  const { job, why } = await w.press("done", { draft, seconds: 10, by: "Some  Maker" });
  assert.ok(job, why ?? "it gave no reason");
  w.memory.changeJob(job!, { state: "done", result: { ...TAUGHT, ...more } });
  return { draft, job: job! };
};
test("what was seen goes to the assistant without the link or who made it", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: TUBE, as: "video" })).go);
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
  refused(await w.press("still", { draft, n: 19, jpeg: jpeg().toString("base64") }), /already learning from this video/);
  refused(await w.press("done", { draft, seconds: 10 }), /already learning from this video/);
  assert.equal((await w.get(`/styles/learn/watch?draft=${draft}`)).to, go, "going back leads to it");
  assert.equal((await w.press("link", { link: TUBE, as: "video" })).go, go, "and so does the same link");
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
  assert.match(bad, /Always the same place/); assert.match(bad, /A style can’t change how/);
  assert.match(String(await use("save_style", { ...TAUGHT, size: null, place: null, how: null, tone: null, movement: null, holds: null, told: null })), /^Taken/);
});
const form = (job: number, more: object = {}) => ({ job, ...TAUGHT, told: TAUGHT.told!.join("\n"), good: "Journeys", never: "Recipes", avoid: "A red line", ...more });
const nothingLeft = (w: World, draft: string, job: number) => {
  assert.ok(!existsSync(join(w.root, DRAFTS, draft)), "its pictures are still there");
  assert.doesNotMatch(JSON.stringify([w.memory.job(job), w.memory.jobs()]), /71Iau3a2L6w|Some Maker|One line/);
  assert.ok(w.memory.job(job)!.settled);
};
test("saved, it stands with the video styles under the name you gave it, and nothing else is left", async () => {
  const w = await world(), { draft, job } = await learned(w), { body } = await w.get(`/styles/learn/video?job=${job}`);
  for (const t of ["Check the new style", 'data-words="[{&quot;name&quot;:&quot;name&quot;,&quot;label&quot;:&quot;Name&quot;,&quot;value&quot;:&quot;One line through it all&quot;', "Save the style", "Don’t save", "it may not work every time", `/styles/still/${draft}/0`, "2"]) assert.ok(body.includes(t), t);
  assert.match((await w.get("/styles")).body, /A new style is ready\. Check it, then save it or not\. <a class="next" href="[^"]+">Check the style</);
  for (const [more, why] of [[{ name: "" }, /Name is empty/], [{ told: "one" }, /at least/]] as const) refused(await w.press("save", form(job, more)), why);
  assert.deepEqual([w.memory.styles().filter((s) => s.own), stillsOf(w.root, draft).length], [[], 20], "what is refused changes nothing");
  const { go } = await w.press("save", form(job, { name: "My line" })), own = w.memory.styles().filter((s) => s.own);
  assert.equal(go, `/styles?style=${own[0].id}#style-${own[0].id}`, "to the style itself, chosen on the shelf");
  assert.deepEqual([own.length, own[0].style.name, "seconds" in own[0].style, own[0].from], [1, "My line", false, { url: "https://www.youtube.com/watch?v=71Iau3a2L6w", by: "Some Maker", day: "2026-12-30" }]);
  nothingLeft(w, draft, job);
  assert.match((await w.get("/styles")).body, /<h2 class="s" id="name-[^"]+">My line<\/h2>[^]*Learned from <a href="https:\/\/www\.youtube\.com\/watch\?v=71Iau3a2L6w"[^>]*>a post by Some Maker</);
  refused(await w.press("save", form(job)), /already saved or deleted/);
  const again = await w.press("link", { link: "youtu.be/71Iau3a2L6w", as: "video" });
  assert.deepEqual([again.go, /already have a style from this post: “My line”/.test(again.say!)], [go, true]);
});
test("what the pictures did not tell has to be filled in before it can be saved", async () => {
  const w = await world(), { job } = await learned(w, { movement: null, tone: null, told: null }), { body } = await w.get(`/styles/learn/video?job=${job}`);
  assert.equal(body.match(/\(please fill in\)/g)?.length, 3);
  assert.match(body, /<details class="more"[^>]* open/, "the folded part stands open");
  refused(await w.press("save", form(job, { movement: "", tone: undefined })), /movement|move/i);
  assert.equal((await w.press("save", form(job))).go, `/styles?style=${w.memory.styles().find((s) => s.own)!.id}#style-${w.memory.styles().find((s) => s.own)!.id}`);
});
test("thrown away, nothing is left, wherever it was", async () => {
  for (const state of ["done", "stopped", "failed", "going"] as const) {
    const w = await world(), { draft, job } = await learned(w);
    w.memory.changeJob(job, { state });
    assert.match((await w.get(`/styles/learn/video?job=${job}`)).body, /data-do="learn\/throw"[^>]*data-ask=/, state);
    if (state !== "done") refused(await w.press("save", form(job)), /not finished yet/);
    assert.equal((await w.press("throw", { job })).go, "/styles/learn/from-video");
    nothingLeft(w, draft, job);
    assert.deepEqual(w.memory.styles().filter((s) => s.own), []);
  }
  const w = await world(), draft = draftOf((await w.press("link", { link: TUBE, as: "video" })).go);
  await stills(w, draft, 3);
  assert.equal((await w.press("throw", { draft })).go, "/styles/learn/from-video");
  assert.equal((await w.press("throw", { draft: draftOf((await w.press("link", { link: POST, as: "carousel", shelf: "how" })).go) })).go, "/styles/learn/from-carousel?shelf=how");
  assert.ok(!existsSync(join(w.root, THUMBS)));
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
  const { go } = await w.press("link", { link: "https://www.instagram.com/reel/DedtKM8PO8W/", as: "video" }), { body } = await w.get(go!);
  assert.ok(body.includes(`href="/styles/learn/video?draft=${draftOf(go)}"`), "the way to a recording keeps the link");
});
test("begun again, the pictures of an earlier try are gone and the link stays, unless it is learned from already", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: POST, as: "carousel" })).go), files = () => readdirSync(join(w.root, DRAFTS, draft)).sort();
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
  refused(await w.press("afresh", { draft }), /already learning from this/);
  refused(await w.press("throw", { draft }), /already learning from this/);
  assert.equal(files().length, 4);
  assert.equal((await w.get(`/styles/learn/watch?draft=${draft}`)).to, `/styles/learn/carousel?job=${job}`, "going back leads to it");
  assert.equal((await w.press("link", { link: POST, as: "carousel" })).go, `/styles/learn/carousel?job=${job}`, "and so does the same link");
  const v = await world(), mine = await learned(v);
  refused(await v.press("afresh", { draft: mine.draft }), /already learning from this/);
  assert.equal(stillsOf(v.root, mine.draft).length, 20);
});
test("a carousel's link goes along to its slides", async () => {
  const w = await world(), draft = draftOf((await w.press("link", { link: POST, as: "carousel" })).go);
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
  keepPost(w.root, DRAFT, postIn(TUBE, "video"));
  const file = join(w.root, DRAFTS, DRAFT, "post.json");
  assert.deepEqual([statSync(file).mode & 0o777, readdirSync(join(w.root, DRAFTS, DRAFT))], [0o600, ["post.json"]]);
  writeFileSync(file, readFileSync(file, "utf8").replace("71Iau3a2L6w", "../../evil?x="));
  assert.equal((await w.get(`/styles/learn/watch?draft=${DRAFT}`)).to, "/styles/learn");
});

// ---- its picture ----
const COLOURS = ["red", "green", "blue", "yellow"], colour = (i: number) => jpegOf(COLOURS[Math.floor(i / 5)]);
const cardOf = (html: string, name: string) => html.split("<article ").find((a) => a.includes(`>${name}</h2>`))!.split('class="st-tell"')[0]; // its picture on the Styles page
test("a saved style keeps one small picture of its video, and nothing else of the pictures", async () => {
  const w = await world(), { draft, job } = await learned(w, {}, colour), r = await w.press("save", form(job, { name: "My line" }));
  const { id } = w.memory.styles().find((s) => s.own)!;
  assert.deepEqual([r.go, r.say], [`/styles?style=${id}#style-${id}`, "“My line” is saved. To use it, choose “Create video” in its menu"]);
  nothingLeft(w, draft, job);
  assert.deepEqual(readdirSync(join(w.root, THUMBS)), [`${id}.jpg`]);
  assert.deepEqual([statSync(join(w.root, THUMBS)).mode & 0o777, statSync(join(w.root, THUMBS, `${id}.jpg`)).mode & 0o777], [0o700, 0o600], "for this person alone");
  const shown = await w.get(`/styles/thumb/${id}`);
  assert.deepEqual([shown.status, shown.type, shown.stored], [200, "image/jpeg", "no-store"]);
  assert.ok(cardOf((await w.get("/styles")).body, "My line").includes(`<img src="/styles/thumb/${id}"`));
  writeFileSync(join(w.root, "mine.jpg"), jpeg());
  symlinkSync(join(w.root, "mine.jpg"), join(w.root, THUMBS, "own-0123456789.jpg"));
  for (const p of ["own-0123456789", "sea-chart", `${id}.jpg`, `${id}/1`, `${id}/mine`, `${id}/drawn`, `${id}/mine/mine`, "..%2f..%2fmine", ""]) assert.equal((await w.get(`/styles/thumb/${p}`)).status, 404, p);
});
test("a post made in the style stands on its card first, then the picture it was learned with, then a cover", async () => {
  const w = await world(), { job } = await learned(w, {}, colour);
  await w.press("save", form(job, { name: "My line" }));
  const { id, style } = w.memory.styles().find((s) => s.own)!, card = async () => cardOf((await w.get("/styles")).body, "My line");
  w.put({ "topics/tide/story.ts": `export const story = ${JSON.stringify({ slug: "tide", title: "The wave", lines: [], sources: [] })};\n` });
  keepStyle(w.root, "tide", { id, style });
  assert.match(await card(), /src="\/styles\/thumb\//, "one that has no pictures yet takes nothing away");
  assert.match((await w.get("/styles")).body, /<h3>Your posts in this style<\/h3><p><a href="\/post\/tide">The wave<\/a>/);
  w.put({ "out/stories/tide/1.png": "x" });
  assert.match(await card(), /src="\/picture\/tide\/1\?/);
  assert.doesNotMatch(await card(), /styles\/thumb/);
  rmSync(join(w.root, "out"), { recursive: true });
  rmSync(join(w.root, THUMBS), { recursive: true });
  assert.match(await card(), /<span class="face cover [^"]*"[^]*My line/, "as a style from before today");
});
test("a copy has a picture of its own, and each goes with its style", async () => {
  const w = await world(), { job } = await learned(w, {}, colour), files = () => readdirSync(join(w.root, THUMBS)).sort();
  await w.press("save", form(job));
  const first = w.memory.styles().find((s) => s.own)!.id, { go } = await w.press("copy", { id: first, name: "Its copy", says: "The same" }, {}, "styles"), copy = go!.split("#style-")[1] ?? go!.split("=")[1];
  assert.deepEqual(files(), [first, copy].map((i) => `${i}.jpg`).sort());
  assert.deepEqual(readFileSync(join(w.root, THUMBS, `${copy}.jpg`)), readFileSync(join(w.root, THUMBS, `${first}.jpg`)));
  assert.equal((await w.press("delete", { id: first }, {}, "styles")).status, 200);
  assert.deepEqual([files(), (await w.get(`/styles/thumb/${first}`)).status, (await w.get(`/styles/thumb/${copy}`)).status], [[`${copy}.jpg`], 404, 200]);
  const { go: to } = await w.press("copy", { id: "sea-chart", name: "A chart", says: "The same" }, {}, "styles"), chart = to!.split("#style-")[1] ?? to!.split("=")[1];
  assert.deepEqual(files(), [`${chart}-as.txt`, `${copy}.jpg`].sort(), "of one without a picture none is made up: it only knows whose example it shows");
  assert.ok((await w.get("/styles")).body.includes('<img src="/styles/example/sea-chart"'));
  assert.equal((await w.press("delete", { id: chart }, {}, "styles")).status, 200);
  assert.deepEqual(files(), [`${copy}.jpg`]);
});
test("a style whose picture can't be deleted stays, so no picture is left behind without its style", async (t) => {
  t.mock.method(console, "error", () => undefined);
  const w = await world(), { job } = await learned(w, {}, colour);
  await w.press("save", form(job));
  const { id } = w.memory.styles().find((s) => s.own)!, file = join(w.root, THUMBS, `${id}.jpg`);
  w.memory.choose({ style: id });
  rmSync(file);
  mkdirSync(file); // stands in for one that the Mac doesn't let go
  assert.equal((await w.press("delete", { id }, {}, "styles")).status, 500);
  assert.deepEqual([!!w.memory.style(id), w.memory.choices().style], [true, id]);
  rmSync(file, { recursive: true });
  assert.equal((await w.press("delete", { id }, {}, "styles")).status, 200);
  assert.deepEqual([w.memory.style(id), w.memory.choices().style], [undefined, undefined]);
});
test("without a picture the style is saved all the same, and the page says so", async (t) => {
  const log = t.mock.method(console, "error", () => undefined);
  for (const how of ["no pictures that open", "swept", "no room"] as const) {
    const w = await world(), { draft, job } = await learned(w, {}, how === "no room" ? colour : undefined);
    if (how === "swept") dropDraft(w.root, draft);
    if (how === "no room") writeFileSync(join(w.root, THUMBS), "a file where the folder should be");
    if (how === "swept") assert.match((await w.get(`/styles/learn/video?job=${job}`)).body, /The pictures were deleted after one day\. You can still save the style\. Its thumbnail is then a cover made from its name\./);
    const r = await w.press("save", form(job, { name: "My line" }));
    assert.deepEqual([r.status, r.say], [200, "“My line” is saved. Its picture is a cover made from its name. To use it, choose “Create video” in its menu"], how);
    nothingLeft(w, draft, job);
    assert.match(cardOf((await w.get("/styles")).body, "My line"), /<span class="face cover /);
  }
  assert.equal(log.mock.callCount(), 2, "why is said in the Terminal, but not of pictures that were deleted in time");
});
test("what is refused keeps no picture", async () => {
  const w = await world(), { job } = await learned(w, {}, colour);
  for (const more of [{ name: "" }, { name: "Sea chart" }]) assert.equal((await w.press("save", form(job, more))).status, 400);
  assert.ok(!existsSync(join(w.root, THUMBS)));
});
test("of two buttons pressed at once the first decides: saved once, with one picture, or not at all", async () => {
  for (const other of ["save", "throw"] as const) {
    const w = await world(), { draft, job } = await learned(w, {}, colour), both = await Promise.all([w.press("save", form(job, { name: "My line" })), w.press(other, form(job, { name: "My other line" }))]);
    const own = w.memory.styles().filter((s) => s.own).map((s) => `${s.id}.jpg`), kept = existsSync(join(w.root, THUMBS)) ? readdirSync(join(w.root, THUMBS)) : [];
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400], other);
    refused(both.find((r) => r.status === 400)!, /already saved or deleted/);
    assert.deepEqual([own.length, kept], [other === "save" || both[0].status === 200 ? 1 : 0, own], other);
    nothingLeft(w, draft, job);
  }
});
