// What the pages that learn a style do in the browser: the real script on the real pages, in a page and with a clock that are
// stood in for. So minutes of watching pass at once, and no browser, network or assistant is needed. What a real browser and
// the sites themselves do is not tested here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { LEARN } from "./learn-client";
import { learnActions, videoPage, watchPage } from "./wizard/learn";
import { setUp } from "./wizard/testing";
import type { At } from "./wizard/types";

// ---- a small page ----
type Heard = (e: Record<string, unknown>) => void;
class El {
  kids: El[] = []; up?: El; hidden: boolean; own = ""; onclick?: () => void; dataset: Record<string, string> = {}; heard = new Map<string, { f: Heard; once: boolean }[]>(); classes: Set<string>;
  [more: string]: unknown;
  constructor(readonly tag: string, readonly attrs: Record<string, string> = {}) {
    this.hidden = "hidden" in attrs;
    this.classes = new Set((attrs.class ?? "").split(" "));
    for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = v;
  }
  get parentElement() { return this.up; }
  get textContent(): string { return this.own + this.kids.map((k) => k.textContent).join(""); }
  set textContent(v: string) { this.own = v; this.kids = []; }
  set className(v: string) { this.classes = new Set(v.split(" ")); }
  get classList() { const c = this.classes; return { toggle: (n: string, on: boolean) => void (on ? c.add(n) : c.delete(n)), add: (n: string) => void c.add(n), remove: (n: string) => void c.delete(n) }; }
  append(...all: El[]) { for (const k of all) { k.up = this; this.kids.push(k); } }
  after(k: El) { k.up = this.up; this.up!.kids.splice(this.up!.kids.indexOf(this) + 1, 0, k); }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this); this.up = undefined; }
  removeAttribute() {}
  addEventListener(name: string, f: Heard, o?: { once?: boolean }) { this.heard.set(name, [...(this.heard.get(name) ?? []), { f, once: !!o?.once }]); }
  fire(name: string, e: Record<string, unknown> = {}) { const all = this.heard.get(name) ?? []; this.heard.set(name, all.filter((h) => !h.once)); for (const h of all) h.f(e); }
  *walk(): Generator<El> { for (const k of this.kids) { yield k; yield* k.walk(); } }
}
const fits = (e: El, q: string) => (q.startsWith("[") ? q.slice(1, -1) in e.attrs : q.startsWith(".") ? e.classes.has(q.slice(1)) : e.tag === q);
const pageFrom = (html: string) => {
  const root = new El("main");
  let at = root;
  for (const [, end, tag, attrs, text] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/g)) {
    if (text) at.own += text;
    else if (end) at = at.up ?? root;
    else {
      const e = new El(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], (m[2] ?? "").replaceAll("&quot;", '"').replaceAll("&amp;", "&")])));
      at.append(e);
      if (!["img", "input", "br"].includes(tag)) at = e;
    }
  }
  return root;
};
const SIZE = 32 * 48, NOISE = Array.from({ length: SIZE }, (_, i) => (i * 7919) % 200);
type Given = Record<string, unknown>;
// `seen` is what stands in the picture at a time, as greys. `server` answers what is sent, or throws.
const open = (html: string, seen: (ms: number) => number[], server: (does: string, given: Given) => unknown = () => ({}), able = true) => {
  const root = pageFrom(html), get = (q: string, at = root) => [...at.walk()].filter((e) => fits(e, q)), body = new El("body");
  const later: { at: number; f: () => void }[] = [], sent: { at: number; does: string; given: Given }[] = [], went: unknown[] = [], heard = new Map<string, Heard[]>(), tracks: { readyState: string; end?: () => void }[] = [];
  let now = 0;
  for (const f of get("iframe")) f.contentWindow = { postMessage: () => {} };
  const made = (tag: string, more: object = {}) => {
    const e = new El(tag);
    if (tag === "canvas") Object.assign(e, { getContext: () => ({ drawImage: () => {}, getImageData: () => { const g = seen(now); return { data: Uint8ClampedArray.from({ length: SIZE * 4 }, (_, i) => g[(i >> 2) % g.length]) }; } }), toDataURL: () => "data:image/jpeg;base64,AAAA" });
    if (tag === "video") Object.assign(e, { videoWidth: 400, videoHeight: 700, play: async () => {} });
    return Object.assign(e, more);
  };
  const CropTarget = { fromElement: async () => ({}) };
  runInContext(LEARN, createContext({
    document: { hidden: false, body }, window: able ? { CropTarget } : {}, CropTarget, performance: { now: () => now }, URL: { createObjectURL: () => "blob:x", revokeObjectURL: () => {} },
    navigator: { mediaDevices: { getDisplayMedia: async () => { const t = { readyState: "live", end: undefined as (() => void) | undefined, stop() { t.readyState = "ended"; }, cropTo: async () => {}, addEventListener: (_: string, f: () => void) => { t.end = f; } }; tracks.push(t); return { getVideoTracks: () => [t], getTracks: () => [t] }; } } },
    setTimeout: (f: () => void, ms: number) => void later.push({ at: now + ms, f }), addEventListener: (n: string, f: Heard) => void heard.set(n, [...(heard.get(n) ?? []), f]),
    all: (q: string, at?: El) => get(q, at), one: (q: string, at?: El) => get(q, at)[0] ?? null, made, follow: (r: unknown) => void went.push(r),
    send: async (does: string, given: Given) => { sent.push({ at: now, does, given }); return server(does, given); },
  }));
  const settle = async () => { for (let i = 0; i < 80; i++) await Promise.resolve(); };
  const run = async (ms: number, each?: (now: number) => void) => {
    for (const end = now + ms; ; ) {
      await settle();
      const next = later.sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > end) { now = end; return; }
      later.shift();
      now = Math.max(now, next.at);
      each?.(now);
      next.f();
    }
  };
  const part = () => get("[data-when]").filter((e) => !e.hidden).map((e) => e.attrs["data-when"]).join();
  const press = async (does: string, i = 0) => { const b = get("[data-watch-do]").filter((e) => e.attrs["data-watch-do"] === does)[i]; assert.ok(b, `no button ${does} ${i}`); assert.ok(b.onclick, `${does} ${i}, “${b.textContent}”, does nothing`); b.onclick(); await run(0); };
  // What YouTube's player says of itself.
  const tells = (info: object) => { for (const f of heard.get("message") ?? []) f({ source: get("iframe")[0].contentWindow, origin: "https://www.youtube-nocookie.com", data: JSON.stringify({ info }) }); };
  const plays = async (seconds: number, long: number) => { const from = now; let last = 0; tells({ playerState: 1, currentTime: 0, duration: long }); await run(seconds * 1000, (t) => { const at = (t - from) / 1000; if (at - last > 0.2 && at < long) tells({ currentTime: (last = at) }); }); };
  return { get, sent, went, tracks, body, part, press, run, tells, plays, of: (does: string) => sent.filter((s) => s.does === does), why: () => get("[data-bad]")[0].textContent, text: (name: string) => get(`[data-${name}]`)[0].textContent };
};
const at = (query: string) => ({ query: new URLSearchParams(query) }) as unknown as At;
const postPage = async (link: string, as = "video") => { const { ctx } = setUp(), { go } = await learnActions.link(ctx, { link, as }) as { go: string }; return (watchPage(ctx, at(go.split("?")[1])) as { body: string }).body; };
const TUBE = "https://youtu.be/71Iau3a2L6w", REEL = "https://www.instagram.com/reel/DedtKM8PO8W/", CAROUSEL = "https://www.instagram.com/p/DW-OClhDnGm/";
const filePage = () => (videoPage(setUp().ctx, at("draft=abcd0123abcd0123")) as { body: string }).body;
const moving = (ms: number) => NOISE.map((v, i) => (i % 4 ? v : (v + ms / 5 + i) % 255));
const refuse = (why: string) => { throw new Error(why); };

// ---- a video ----
test("a video that plays to its end gives two pictures a second, and then it is learned from", async () => {
  const p = open(await postPage(TUBE), moving, (does) => (does === "learn/done" ? { go: "/there" } : {}));
  p.tells({ playerState: 5, currentTime: 0, duration: 12 });
  await p.press("video");
  await p.run(500);
  assert.equal(p.part(), "going");
  await p.plays(13, 12);
  assert.deepEqual([...new Set(p.of("learn/still").map((s) => s.given.n))], Array.from({ length: 24 }, (_, n) => n));
  assert.deepEqual([p.of("learn/done")[0].given.seconds, p.went, p.tracks[0].readyState], [12, [{ go: "/there" }], "ended"]);
});
test("every Stop stops, throws the pictures away and lets go of the tab", async () => {
  for (const [name, html] of [["youtube", await postPage(TUBE)], ["instagram", await postPage(REEL)]] as const) {
    const a = open(html, moving);
    await a.press("stop", 0);
    assert.deepEqual([a.sent.map((s) => s.does), a.went.length], [["learn/throw"], 1], `${name}, before it began`);
    const b = open(html, moving);
    b.tells({ playerState: 5, currentTime: 0, duration: 60 });
    await b.press("video");
    await b.run(500);
    await b.plays(3, 60);
    assert.ok(b.of("learn/still").length > 2, name);
    await b.press("stop", 1);
    const n = b.sent.length;
    await b.run(5000);
    assert.deepEqual([b.sent.at(-1)!.does, b.sent.length, b.went.length, b.tracks[0].readyState], ["learn/throw", n, 1, "ended"], `${name}, while it learns`);
  }
});
test("if the pictures can't be thrown away it says so, and does not look as if it still learned", async () => {
  const p = open(await postPage(REEL), moving, (does) => (does === "learn/throw" ? refuse("The app isn’t running") : {}));
  await p.press("video");
  await p.run(3000);
  await p.press("stop", 1);
  assert.deepEqual([p.part(), p.why(), p.body.dataset.learning], ["before", "The app isn’t running.", undefined]);
});
test("a video that is too long is stopped as soon as its length is known", async () => {
  const p = open(await postPage(TUBE), moving);
  p.tells({ playerState: 5, currentTime: 0, duration: 0 });
  await p.press("video");
  await p.run(1000);
  await p.plays(5, 600);
  assert.equal(p.part(), "before");
  assert.match(p.why(), /10 minutes long\. The maximum is 3 minutes\./);
  assert.ok(p.of("learn/still").length <= 2, `${p.of("learn/still").length} pictures were taken`);
});
test("one that is too short is told so, and not that nothing is missing", async () => {
  const p = open(await postPage(TUBE), moving);
  p.tells({ playerState: 5, currentTime: 0, duration: 4 });
  await p.press("video");
  await p.run(500);
  await p.plays(6, 4);
  assert.deepEqual([p.part(), p.of("learn/done").length], ["before", 0]);
  assert.equal(p.why(), "Only 4 seconds were seen. You need at least 5.");
});
test("while pictures are missing the page is not loaded again, and played once more it fills the holes alone", async () => {
  const p = open(await postPage(TUBE), moving);
  p.tells({ playerState: 5, currentTime: 0, duration: 20 });
  await p.press("video");
  await p.run(500);
  await p.plays(8, 20);
  p.tells({ playerState: 2, currentTime: 8 });
  await p.run(11000);
  await p.press("done");
  assert.deepEqual([p.part(), p.body.dataset.learning], ["holes", "1"]);
  assert.match(p.text("holes"), /^\d+ of 40 pictures are missing because the tab was hidden or the video paused\. Play it again to fill the gaps\.$/);
  const had = new Set(p.of("learn/still").map((s) => s.given.n));
  await p.press("again");
  assert.equal(p.of("learn/afresh").length, 1, "what is there stays");
  await p.run(300);
  p.tells({ playerState: 1, currentTime: 10 });
  await p.run(1500);
  assert.ok(p.of("learn/still").slice(had.size).every((s) => !had.has(s.given.n)));
  await p.press("stop", 1);
  assert.equal(p.body.dataset.learning, undefined);
});
test("begun again, what an earlier try left is thrown out before the first new picture", async () => {
  const p = open(await postPage(REEL), moving);
  await p.press("video");
  await p.run(3000);
  assert.deepEqual(p.sent.slice(0, 2).map((s) => s.does), ["learn/afresh", "learn/still"]);
  const no = open(await postPage(REEL), moving, (does) => (does === "learn/afresh" ? refuse("Not now") : {}));
  await no.press("video");
  await no.run(3000);
  assert.deepEqual([no.part(), no.why(), no.sent.length], ["before", "Not now.", 1], "never mixed with the old ones");
});
test("after a pause the clock of an Instagram post waits until it moves again", async () => {
  let still: number | undefined;
  const p = open(await postPage(REEL), (ms) => moving(still ?? ms));
  await p.press("video");
  await p.run(5000);
  assert.deepEqual([p.text("sign"), p.text("todo")], ["Taking pictures", "When it ends, press “The video has ended”."]);
  await p.press("pause");
  assert.deepEqual([p.get("[data-watch-do]").find((b) => b.attrs["data-watch-do"] === "pause")!.textContent, p.text("todo")], ["Continue", "Pause the post too. Play it again when you continue."]);
  still = 5000;
  await p.run(3000);
  const n = p.of("learn/still").length;
  await p.press("pause");
  await p.run(6000);
  assert.equal(p.of("learn/still").length, n, "nothing is taken of a post that stands still");
  still = undefined;
  await p.run(2000);
  assert.ok(p.of("learn/still").length > n);
  assert.ok(Number(p.of("learn/still").at(-1)!.given.n) <= 15, "and the wait is not counted");
});

test("an Instagram post that was said to be a video has one button to begin, and gives stills", async () => {
  const p = open(await postPage(CAROUSEL), moving);
  assert.deepEqual(p.get("[data-watch-do]").map((b) => b.attrs["data-watch-do"]).filter((d) => ["video", "carousel"].includes(d)), ["video"]);
  await p.press("video");
  await p.run(3000);
  assert.ok(p.of("learn/still").length > 2 && !p.of("study/slide").length);
});

test("a browser that can't see the tab says what to upload for this kind of post", async () => {
  for (const [as, what] of [["video", "a screen recording"], ["carousel", "screenshots"]] as const) {
    const p = open(await postPage(CAROUSEL, as), moving, undefined, false);
    await p.press(as);
    assert.equal(p.why(), `This browser can’t do this. Use Chrome or Edge, or add ${what}.`);
  }
});

// ---- a carousel ----
const slide = (n: number) => NOISE.map((v) => (v + n * 60) % 255);
test("each slide is taken once, in order", async () => {
  let n = 0;
  const p = open(await postPage(CAROUSEL, "carousel"), () => slide(n));
  await p.press("carousel");
  for (n = 0; n < 4; n++) await p.run(2000);
  await p.press("done");
  assert.deepEqual([p.of("study/slide").length, p.sent[0].does, /carousel\?draft=/.test((p.went[0] as { go: string }).go)], [4, "learn/afresh", true]);
});
test("a slide that slowly changes is one slide", async () => {
  const p = open(await postPage(CAROUSEL, "carousel"), (ms) => NOISE.map((v) => v * 0.2 + ((ms / 50) % 200)));
  await p.press("carousel");
  await p.run(9000);
  assert.equal(p.of("study/slide").length, 1);
});
test("a picture that is no slide can be taken out while it learns, and is not taken again", async () => {
  let n = 0;
  const p = open(await postPage(CAROUSEL, "carousel"), () => slide(n));
  await p.press("carousel");
  for (n = 0; n < 3; n++) await p.run(2000);
  n = 2;
  const out = p.get(".taken")[0].kids[1];
  assert.match(String(out.ariaLabel), /2/);
  assert.deepEqual([out.ariaLabel, out.title, p.text("count")], ["Remove picture 2", "Remove", "3 slides. Click a wrong one to remove it."]);
  out.onclick!();
  await p.run(300);
  assert.deepEqual([p.of("study/out").map((s) => s.given.n), p.get(".taken")[0].kids.map((k) => String(k.ariaLabel).replace(/\D/g, "")), p.text("count").split(".")[0]], [[2], ["1", "2"], "2 slides"]);
  n = 1;
  await p.run(3000);
  assert.equal(p.of("study/slide").length, 3);
  await p.press("done");
  assert.match(p.why(), /^Only 2 slides were found\. You need at least 3\./, "it counts those that are there");
});

// ---- a recording ----
const recorded = (server?: (does: string, given: Given) => unknown) => {
  const p = open(filePage(), moving, server), film = p.get("[data-film]")[0], input = p.get("input")[0];
  let time = 0;
  Object.assign(film, { duration: 8, videoWidth: 400, videoHeight: 700 });
  Object.defineProperty(film, "currentTime", { get: () => time, set: (v: number) => { time = v; void Promise.resolve().then(() => film.fire("seeked")); } });
  Object.defineProperty(film, "src", { set: () => void Promise.resolve().then(() => film.fire("loadeddata")) });
  const drop = async (ms = 5000) => { input.files = [{}]; input.fire("change"); await p.run(ms); };
  return { ...p, film, drop, hole: p.get("[data-film-drop]")[0] };
};
test("of a recording every picture is taken, after what was there is thrown out", async () => {
  const p = recorded();
  await p.drop();
  assert.deepEqual([p.sent[0].does, p.of("learn/still").length, p.sent.at(-1)!.does, p.went.length], ["learn/afresh", 16, "learn/done", 1]);
});
test("if a recording can't be learned from, the place to drop one is there again", async () => {
  for (const does of ["learn/done", "learn/afresh", "learn/still"]) {
    const p = recorded((d) => (d === does ? refuse("Sign in first") : {}));
    await p.drop();
    assert.deepEqual([p.part(), p.film.hidden, p.hole.hidden, /Sign in first/.test(p.why())], ["before", true, false, true], does);
  }
});
