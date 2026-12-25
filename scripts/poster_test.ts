// Checks the Instagram service against a stand-in Instagram, with a clock the test moves. Nothing leaves this machine.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { type Job, PART, Poster, type Shelf } from "../poster/poster";
import { Service } from "./instagram";
import type { Ready } from "./post-rules";

const MIN = 60_000, DAY = 86_400_000, start = Date.parse("2026-12-25T12:00:00Z"), at = Date.parse("2026-12-26T12:00:00Z");
const dir = mkdtempSync(join(tmpdir(), "poster-"));
const mediaOf = (name: string, size: number, type: "image/jpeg" | "video/mp4", alt?: string) => {
  const data = randomBytes(size), path = join(dir, name);
  writeFileSync(path, data);
  return { data, m: { path, type, bytes: size, sha256: createHash("sha256").update(data).digest("hex"), ...(alt ? { alt } : {}) } };
};
const film = mediaOf("a.mp4", PART * 2 + 12345, "video/mp4"), pics = [1, 2, 3].map((n) => mediaOf(`${n}.jpg`, 5000 + n, "image/jpeg", `Slide ${n}`));
const reel: Ready = { slug: "tide", kind: "story", at: "2026-12-26T17:30:00+05:30", to: ["places"], caption: "A wave. #japan", generated: { instagram: true, youtube: false }, media: [film.m] };
const slides: Ready = { slug: "coast", kind: "carousel", at: "2026-12-26T17:30:00+05:30", to: ["places"], caption: "Three days", generated: { instagram: false, youtube: false }, media: pics.map((p) => p.m) };

type Box = { id: string; account: string; body: Record<string, unknown>; status: string; asked: number };
const setup = () => {
  const kept = new Map<string, unknown>();
  const s = { now: start, alarm: undefined as number | undefined, boxes: [] as Box[], posts: [] as { id: string; account: string; caption: string; box: string }[], fetched: [] as Buffer[], trouble: {} as Record<string, string[]>, slow: 1, refreshed: 0, tokens: { "token-1": ["17", "places.daily"], "token-2": ["18", "history.daily"] } as Record<string, string[]>, calls: [] as string[] };
  const shelf: Shelf = {
    get: async <T>(k: string) => structuredClone(kept.get(k)) as T | undefined, put: async (k, v) => void kept.set(k, structuredClone(v)),
    delete: async (k) => kept.delete(k), list: async <T>({ prefix }: { prefix: string }) => new Map([...kept].filter(([k]) => k.startsWith(prefix)).sort().map(([k, v]) => [k, structuredClone(v) as T])),
    setAlarm: async (t) => void (s.alarm = t), deleteAlarm: async () => void (s.alarm = undefined),
  };
  const json = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code });
  const refuse = (code: number, message: string, more = {}) => json(code, { error: { message, code: 100, ...more } });
  const instagram = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input), path = url.pathname.replace("/v27.0", ""), key = `${init.method ?? "GET"} ${path.replace(/\d+/g, "N")}`;
    s.calls.push(key);
    if (path === "/refresh_access_token") {
      const old = url.searchParams.get("access_token")!;
      if (s.trouble.refresh?.shift()) return refuse(400, "cannot refresh");
      s.tokens[`${old}+`] = s.tokens[old]; delete s.tokens[old]; s.refreshed++;
      return json(200, { access_token: `${old}+`, expires_in: 60 * 86400 });
    }
    const me = s.tokens[String(new Headers(init.headers).get("authorization")).replace("Bearer ", "")];
    if (!me) return refuse(400, "Session has expired", { code: 190 });
    const t = s.trouble[key]?.shift();
    if (t === "silent") throw new TypeError("fetch failed");
    if (t === "500") return json(500, "oops");
    if (t === "refuse") return refuse(400, "The caption is not allowed");
    if (t === "not ready") return refuse(400, "Media ID is not available", { code: 9007 });
    if (path === "/me") return json(200, { user_id: me[0], username: me[1] });
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (path === `/${me[0]}/media` && init.method === "POST") {
      for (const link of [body.video_url, body.image_url].filter(Boolean) as string[]) {
        const res = await poster.handle(new Request(link));
        if (!res.ok) return refuse(400, `could not fetch the media: ${res.status}`);
        s.fetched.push(Buffer.from(await res.arrayBuffer()));
      }
      const box = { id: String(900 + s.boxes.length), account: me[0], body, status: "IN_PROGRESS", asked: 0 };
      s.boxes.push(box);
      return json(200, { id: box.id });
    }
    if (path === `/${me[0]}/media`) return json(200, { data: s.posts.filter((p) => p.account === me[0]).map((p) => ({ id: p.id, caption: p.caption, permalink: `https://www.instagram.com/p/${p.id}/`, timestamp: new Date(s.now).toISOString().replace(".000Z", "+0000") })) });
    if (path === `/${me[0]}/media_publish`) {
      const box = s.boxes.find((b) => b.id === body.creation_id)!;
      const p = { id: `5${box.id}`, account: me[0], caption: String(box.body.caption), box: box.id };
      s.posts.push(p); box.status = "PUBLISHED";
      return t === "posted, no answer" ? json(502, "bad gateway") : json(200, { id: p.id });
    }
    const box = s.boxes.find((b) => `/${b.id}` === path);
    if (box) {
      if (box.status === "IN_PROGRESS" && ++box.asked >= s.slow) box.status = "FINISHED";
      return json(200, { status_code: t === "broken" ? (box.status = "ERROR") : box.status });
    }
    const p = s.posts.find((x) => `/${x.id}` === path);
    return p ? json(200, { permalink: `https://www.instagram.com/reel/${p.id}/` }) : refuse(404, "no such thing");
  };
  const poster = new Poster({ shelf, fetch: instagram, now: () => s.now, key: "k".repeat(43), host: "https://ig.test" });
  const service = new Service("https://poster.test", "k".repeat(43), async (input, init) => poster.handle(new Request(input, init)));
  // Moves the clock from alarm to alarm.
  const until = async (end: number) => { while (s.alarm !== undefined && s.alarm <= end) { s.now = Math.max(s.now, s.alarm); s.alarm = undefined; await poster.wake(); } s.now = end; };
  const job = async () => (await service.list()).posts[0];
  return { s, kept, poster, service, until, job };
};
const ready = async (r = reel) => { const x = setup(); await x.service.addAccount("token-1"); await x.service.send(r, "17", "c0de"); return x; };

test("a reel goes out at its time, not before, with its words and label", async () => {
  const { s, until, job, kept } = await ready();
  assert.equal((await job()).state, "waiting");
  await until(at - 1);
  assert.equal(s.posts.length, 0);
  assert.equal(s.boxes.length, 1, "it is prepared ahead of time");
  assert.ok(s.fetched[0].equals(film.data), "Instagram got the exact file");
  await until(at + 1000);
  assert.equal(s.posts.length, 1);
  const { video_url, ...body } = s.boxes[0].body;
  assert.deepEqual(body, { media_type: "REELS", caption: "A wave. #japan", share_to_feed: true, is_ai_generated: true });
  assert.match(String(video_url), /^https:\/\/poster\.test\/m\/[0-9a-f]{64}\/0\.mp4$/);
  const j = await job();
  assert.deepEqual([j.state, j.link], ["posted", "https://www.instagram.com/reel/5900/"]);
  assert.equal([...kept.keys()].filter((k) => k.startsWith("file:")).length, 0, "its files are deleted");
  await until(at + 3 * DAY);
  assert.equal(s.posts.length, 1);
});

test("a carousel keeps its order and descriptions", async () => {
  const { s, until, job } = await ready(slides);
  await until(at + MIN);
  assert.equal(s.posts.length, 1);
  assert.deepEqual(s.boxes.slice(0, 3).map((b) => [b.body.is_carousel_item, b.body.alt_text, b.body.is_ai_generated]), [[true, "Slide 1", undefined], [true, "Slide 2", undefined], [true, "Slide 3", undefined]]);
  assert.deepEqual(s.boxes[3].body, { media_type: "CAROUSEL", children: "900,901,902", caption: "Three days" });
  assert.ok(pics.every((p, i) => s.fetched[i].equals(p.data)));
  assert.equal((await job()).state, "posted");
});

test("no answer to the publishing itself: it looks before it tries again", async () => {
  const went = await ready();
  went.s.trouble["POST /N/media_publish"] = ["posted, no answer"];
  await went.until(at + 30 * MIN);
  assert.equal(went.s.posts.length, 1);
  assert.deepEqual([(await went.job()).state, (await went.job()).link], ["posted", "https://www.instagram.com/p/5900/"]);

  const lost = await ready();
  lost.s.trouble["POST /N/media_publish"] = ["silent"];
  await lost.until(at + 2 * MIN);
  assert.equal(lost.s.posts.length, 0, "not sent again at once");
  await lost.until(at + 30 * MIN);
  assert.equal(lost.s.posts.length, 1);
  assert.equal((await lost.job()).state, "posted");
});

test("if it still can't tell, it says so and never posts again", async () => {
  const { s, until, job, service } = await ready();
  s.trouble["POST /N/media_publish"] = Array(9).fill("silent");
  await until(at + 5 * 60 * MIN);
  assert.equal(s.calls.filter((c) => c === "POST /N/media_publish").length, 2);
  const j = await job();
  assert.equal(j.state, "unsure");
  assert.match(j.why!, /Look on Instagram/);
  await assert.rejects(service.send(reel, "17", "c0de"), /unsure/);
});

test("trouble on the way is tried again, for an hour at most", async () => {
  const x = await ready();
  x.s.trouble["POST /N/media"] = ["500", "silent"];
  x.s.trouble["POST /N/media_publish"] = ["not ready"];
  await x.until(at + 10 * MIN);
  assert.equal(x.s.posts.length, 1);

  const y = await ready();
  y.s.trouble["POST /N/media"] = Array(500).fill("500");
  await y.until(at + 2 * 60 * MIN);
  assert.equal(y.s.posts.length, 0);
  assert.equal((await y.job()).state, "failed");
  y.s.trouble = {};
  await y.until(at + DAY);
  assert.equal(y.s.posts.length, 0, "a post that failed does not turn up a day late");
});

test("a refusal is final and says why; a file Instagram broke on is prepared again", async () => {
  const x = await ready();
  x.s.trouble["POST /N/media"] = ["refuse"];
  await x.until(at + MIN);
  assert.deepEqual([(await x.job()).state, (await x.job()).why], ["failed", "Instagram said 400: The caption is not allowed"]);
  const y = await ready();
  y.s.trouble["GET /N"] = ["broken"];
  await y.until(at + 5 * MIN);
  assert.equal(y.s.posts.length, 1);
  assert.equal(y.s.boxes.length, 2);
});

test("cancelling stops it, also while it is being prepared, and deletes its files", async () => {
  for (const when of [start + MIN, at - 5 * MIN]) {
    const { s, service, until, job, kept } = await ready();
    await until(when);
    await service.cancel((await job()).id);
    await until(at + DAY);
    assert.equal(s.posts.length, 0);
    assert.equal((await job()).state, "cancelled");
    assert.equal([...kept.keys()].filter((k) => k.startsWith("file:")).length, 0);
    await assert.rejects(service.cancel((await job()).id), /already cancelled/);
  }
  const { service, until, job } = await ready();
  await until(at + MIN);
  await assert.rejects(service.cancel((await job()).id), /already posted/);
});

test("cancelling during a call to Instagram wins over the answer to it", async () => {
  const x = await ready();
  await x.until(start + MIN);
  x.s.now = x.s.alarm!;
  const id = (await x.job()).id, real = x.poster.wake();
  await x.service.cancel(id);
  await real;
  await x.until(at + DAY);
  assert.equal((await x.job()).state, "cancelled");
  assert.equal(x.s.posts.length, 0);
});

test("several accounts: each post goes to its own, with its own token", async () => {
  const x = setup();
  assert.deepEqual(await x.service.addAccount("token-1"), { id: "17", name: "places.daily" });
  assert.deepEqual(await x.service.addAccount("token-2"), { id: "18", name: "history.daily" });
  await x.service.send(reel, "17", "c0de");
  await x.service.send(reel, "18", "c0de");
  await assert.rejects(x.service.send(reel, "99", "c0de"), /no Instagram account 99/);
  await x.until(at + MIN);
  assert.deepEqual(x.s.posts.map((p) => p.account).sort(), ["17", "18"]);
  const { accounts } = await x.service.list();
  assert.deepEqual(accounts.map((a) => a.name).sort(), ["history.daily", "places.daily"]);
  assert.ok(!JSON.stringify(await x.service.list()).includes("token-"), "tokens are never given back");
});

test("an account with a post waiting is not removed; a wrong token is not taken", async () => {
  const x = await ready();
  await assert.rejects(x.service.removeAccount("17"), /1 post is waiting/);
  await x.service.cancel((await x.job()).id);
  await x.service.removeAccount("17");
  assert.deepEqual((await x.service.list()).accounts, []);
  await assert.rejects(x.service.addAccount("nonsense"), /Session has expired/);
});

test("tokens are renewed by themselves, and trouble with it is shown", async () => {
  const x = setup();
  await x.service.addAccount("token-1");
  await x.until(start + 20 * 60 * MIN);
  assert.equal(x.s.refreshed, 0, "not in its first day: Instagram refuses that");
  await x.until(start + 70 * DAY);
  assert.ok(x.s.refreshed >= 9 && x.s.refreshed <= 11, String(x.s.refreshed));
  assert.ok((await x.service.list()).accounts[0].until! > x.s.now + 50 * DAY);
  x.s.trouble.refresh = Array(3).fill("no");
  await x.until(start + 72 * DAY);
  assert.match((await x.service.list()).accounts[0].trouble!, /cannot refresh/);
  await x.until(start + 90 * DAY);
  assert.equal((await x.service.list()).accounts[0].trouble, undefined);
});

test("only this laptop's key gets in", async () => {
  const x = await ready();
  for (const headers of [{}, { Authorization: "Bearer wrong" }] as Record<string, string>[])
    for (const [method, path] of [["GET", "/posts"], ["POST", "/posts"], ["PUT", "/accounts"], ["DELETE", "/accounts/17"], ["DELETE", `/posts/${(await x.job()).id}`]])
      assert.equal((await x.poster.handle(new Request(`https://poster.test${path}`, { method, headers }))).status, 401, `${method} ${path}`);
  const open = new Poster({ shelf: {} as Shelf, fetch, now: Date.now, key: "", host: "" });
  assert.equal((await open.handle(new Request("https://poster.test/posts", { headers: { Authorization: "Bearer " } }))).status, 503);
});

test("a file can be opened only while Instagram needs it, whole or in part", async () => {
  const x = await ready(), [key, job] = [...x.kept].find(([k]) => k.startsWith("job:")) as [string, Job];
  assert.ok(key);
  const link = `https://poster.test/m/${job.secret}/0.mp4`, get = (init?: RequestInit, u = link) => x.poster.handle(new Request(u, init));
  assert.equal((await get()).status, 404, "not before its time");
  await x.until(at - 5 * MIN);
  const whole = await get();
  assert.deepEqual([whole.status, whole.headers.get("content-type"), whole.headers.get("content-length")], [200, "video/mp4", String(film.data.length)]);
  const head = await get({ method: "HEAD" });
  assert.deepEqual([head.status, head.headers.get("content-length"), (await head.arrayBuffer()).byteLength], [200, String(film.data.length), 0]);
  for (const [range, from, to] of [["bytes=0-9", 0, 10], [`bytes=${PART - 5}-${PART + 5}`, PART - 5, PART + 6], ["bytes=-7", film.data.length - 7, film.data.length], [`bytes=${PART * 2}-`, PART * 2, film.data.length]] as const) {
    const res = await get({ headers: { Range: range } });
    assert.equal(res.status, 206, range);
    assert.equal(res.headers.get("content-range"), `bytes ${from}-${to - 1}/${film.data.length}`);
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(film.data.subarray(from, to)), range);
  }
  assert.equal((await get({ headers: { Range: `bytes=${film.data.length}-` } })).status, 416);
  assert.equal((await get({}, link.replace(job.secret, "0".repeat(64)))).status, 404);
  assert.equal((await get({}, link.replace("0.mp4", "1.mp4"))).status, 404);
  await x.until(at + MIN);
  assert.equal((await get()).status, 404, "not after it went out");
});

test("a damaged or missing piece never goes out", async () => {
  const x = setup();
  await x.service.addAccount("token-1");
  const real = x.poster.handle.bind(x.poster);
  let n = 0;
  const damaging = new Service("https://poster.test", "k".repeat(43), async (input, init) => {
    if (init?.method === "PUT" && String(input).includes("/files/") && ++n === 2) return real(new Request(input, { ...init, body: new Uint8Array(PART) }));
    return real(new Request(input, init));
  });
  await assert.rejects(damaging.send(reel, "17", "c0de"), /arrived damaged/);
  assert.equal((await x.job()).state, "uploading");
  await x.until(at + DAY);
  assert.equal(x.s.posts.length, 0);
});

test("sending again after a stop sends only what is missing", async () => {
  const x = setup();
  await x.service.addAccount("token-1");
  let sent = 0;
  const breaking = new Service("https://poster.test", "k".repeat(43), async (input, init) => {
    if (init?.method === "PUT" && String(input).includes("/files/") && ++sent === 3) throw new TypeError("fetch failed");
    return x.poster.handle(new Request(input, init));
  });
  await assert.rejects(breaking.send(reel, "17", "c0de"), /fetch failed/);
  sent = 100;
  await breaking.send(reel, "17", "c0de");
  assert.equal(sent, 101);
  await breaking.send(reel, "17", "c0de"); // already there: nothing more to do
  await assert.rejects(breaking.send({ ...reel, caption: "Other" }, "17", "0ther"), /already waiting/);
  await x.until(at + MIN);
  assert.equal(x.s.posts.length, 1);
  await assert.rejects(breaking.send(reel, "17", "c0de"), /already posted/);
});

test("a token swapped for another account's never posts there", async () => {
  const x = await ready();
  x.s.tokens["token-1"] = ["18", "history.daily"];
  await x.until(at + MIN);
  assert.equal(x.s.posts.length, 0);
  assert.match((await x.job()).why!, /history\.daily/);
});
