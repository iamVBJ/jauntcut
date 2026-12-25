// Checks the YouTube side against a stand-in server that follows Google's documentation. Nothing leaves this machine.
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { cancelVideo, type Upload, uploadVideo, videoState, YouTube, signIn } from "./youtube";

const file = join(mkdtempSync(join(tmpdir(), "yt-")), "a.mp4"), bytes = randomBytes(700_000);
writeFileSync(file, bytes);
const ready = { at: "2027-01-26T18:30:00+05:30", caption: "x", generated: { instagram: true, youtube: false }, media: [{ path: file, type: "video/mp4" as const, bytes: bytes.length, sha256: "" }], youtube: { title: "The wave", description: "A wave", category: "education" as const } };

type Video = { id: string; snippet: Record<string, unknown>; status: Record<string, unknown> };
// `trouble` breaks one request in a chosen way, then is used up.
const google = async () => {
  const videos: Video[] = [], seen: string[] = [];
  const s = { videos, seen, trouble: [] as string[], got: Buffer.alloc(0), meta: undefined as undefined | Omit<Video, "id">, refresh: "good", url: "", started: 0, close: () => {} };
  const reply = (res: ServerResponse, code: number, body?: unknown, headers = {}) => { res.writeHead(code, { "Content-Type": "application/json", ...headers }); res.end(body === undefined ? undefined : JSON.stringify(body)); };
  const read = async (req: IncomingMessage) => { const parts: Buffer[] = []; for await (const p of req) parts.push(p as Buffer); return Buffer.concat(parts); };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, s.url), body = await read(req).catch(() => Buffer.alloc(0));
    seen.push(`${req.method} ${url.pathname}`);
    if (url.pathname === "/token") {
      const f = new URLSearchParams(body.toString());
      if (f.get("grant_type") === "authorization_code") {
        const challenge = createHash("sha256").update(f.get("code_verifier")!).digest("base64url");
        return f.get("code") === `code-for-${challenge}` ? reply(res, 200, { access_token: "now", refresh_token: "good", expires_in: 3600 }) : reply(res, 400, { error: "invalid_grant" });
      }
      return f.get("refresh_token") === s.refresh ? reply(res, 200, { access_token: "now", expires_in: 3600 }) : reply(res, 400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    }
    if (req.headers.authorization !== "Bearer now") return reply(res, 401, { error: { message: "no" } });
    const finish = () => { const v = { id: `v${videos.length + 1}`, snippet: s.meta!.snippet, status: { ...s.meta!.status, uploadStatus: "uploaded" } }; videos.push(v); return v; };
    if (url.pathname === "/channels") return reply(res, 200, { items: [{ id: "UC1", snippet: { title: "Places" } }] });
    if (url.pathname === "/upload/videos") {
      s.started++;
      s.meta = JSON.parse(body.toString()); s.got = Buffer.alloc(0);
      assert.equal(req.headers["x-upload-content-length"], String(bytes.length));
      return reply(res, 200, undefined, { Location: `${s.url}/session` });
    }
    if (url.pathname === "/session") {
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(String(req.headers["content-range"]));
      // Each trouble waits for the request it is about: "gone" for a question, the last for the final bytes, the rest for any bytes.
      const next = s.trouble[0], fits = next === "gone" ? !m : next === "drop at the end" ? m && Number(m[2]) + 1 === bytes.length : m;
      const t = fits ? s.trouble.shift() : undefined;
      if (t === "gone") return reply(res, 404, { error: { message: "expired" } });
      const have = () => reply(res, 308, undefined, s.got.length ? { Range: `bytes=0-${s.got.length - 1}` } : {});
      if (!m) return s.got.length === bytes.length ? reply(res, 200, videos.at(-1) ?? finish()) : have();
      if (t === "503") return reply(res, 503, { error: { message: "busy" } });
      if (t === "refuse") return reply(res, 403, { error: { message: "uploads are off", errors: [{ reason: "forbidden" }] } });
      assert.equal(Number(m[1]), s.got.length, "bytes sent out of order");
      s.got = Buffer.concat([s.got, t === "half" ? body.subarray(0, 100_000) : body]);
      if (t === "half") return have();
      if (s.got.length < bytes.length) return have();
      const v = finish();
      return t === "drop at the end" ? void res.destroy() : reply(res, 201, v);
    }
    if (url.pathname === "/videos" && req.method === "GET") return reply(res, 200, { items: videos.filter((v) => v.id === url.searchParams.get("id")) });
    if (url.pathname === "/videos" && req.method === "PUT") {
      const change = JSON.parse(body.toString()), v = videos.find((x) => x.id === change.id)!;
      v.status = { uploadStatus: v.status.uploadStatus, ...change.status }; // what is left out of the part is erased
      return reply(res, 200, v);
    }
    reply(res, 404, {});
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  s.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  s.close = () => { server.closeAllConnections(); server.close(); };
  after(s.close);
  const at = { token: `${s.url}/token`, api: s.url, upload: `${s.url}/upload/videos`, auth: `${s.url}/auth` };
  return Object.assign(s, { at, tube: new YouTube({ id: "app", secret: "s" }, "good", at) });
};
const send = async (g: Awaited<ReturnType<typeof google>>, from: Upload = {}) => {
  const saved: Upload[] = [];
  const done = uploadVideo(g.tube, ready, from, (u) => saved.push(structuredClone(u)), { chunk: 256 * 1024, wait: 1 });
  return { saved, done };
};

test("a video goes up private, with its time, and arrives whole", async () => {
  const g = await google(), { done, saved } = await send(g);
  assert.equal(await done, "v1");
  assert.ok(g.got.equals(bytes));
  assert.deepEqual(g.videos[0].status, { privacyStatus: "private", publishAt: "2027-01-26T13:00:00.000Z", selfDeclaredMadeForKids: false, containsSyntheticMedia: false, uploadStatus: "uploaded" });
  assert.deepEqual(g.videos[0].snippet, { title: "The wave", description: "A wave", categoryId: "27" });
  assert.ok(saved[0].session, "the upload is noted before any of it is sent");
});

test("a broken upload carries on where it stopped, and never makes a second video", async () => {
  for (const trouble of [["503"], ["half", "503"], ["drop at the end"]]) {
    const g = await google();
    g.trouble = trouble;
    assert.equal(await (await send(g)).done, "v1", trouble.join());
    assert.ok(g.got.equals(bytes), trouble.join());
    assert.deepEqual([g.videos.length, g.started, g.trouble], [1, 1, []], trouble.join());
  }
});

test("running it again after a stop picks up the same upload", async () => {
  const g = await google();
  const first = await send(g);
  await first.done;
  const again = await send(g, { session: first.saved[0].session });
  assert.equal(await again.done, "v1");
  assert.deepEqual([g.videos.length, g.started], [1, 1]);
});

test("a lost upload starts over only if it cannot have finished", async () => {
  const g = await google();
  g.trouble = ["gone"];
  assert.equal(await (await send(g, { session: `${g.url}/session` })).done, "v1");
  const h = await google();
  h.trouble = ["gone"];
  await assert.rejects((await send(h, { session: `${h.url}/session`, last: true })).done, /Look in YouTube Studio/);
  assert.deepEqual([h.started, g.started], [0, 1]);
});

test("a refusal stops at once and says why", async () => {
  const g = await google();
  g.trouble = ["refuse"];
  await assert.rejects((await send(g)).done, /uploads are off/);
  assert.equal(g.seen.filter((x) => x === "PUT /session").length, 2); // asked where it was, sent once
});

test("a service that stays broken ends in an error, not a wait for ever", async () => {
  const g = await google();
  g.trouble = Array.from({ length: 40 }, () => "503");
  await assert.rejects((await send(g)).done, /busy|503/);
  assert.equal(g.videos.length, 0);
});

test("a sign-in that ran out says what to do", async () => {
  const g = await google();
  g.refresh = "another";
  await assert.rejects((await send(g)).done, /sign in again/);
});

test("the state is read from YouTube, not remembered", async () => {
  const g = await google();
  await (await send(g)).done;
  const at = Date.parse("2027-01-26T13:00:00Z"), v = g.videos[0];
  assert.deepEqual(await videoState(g.tube, "v1", at), { state: "waiting" });
  v.status.publishAt = "2027-01-27T13:00:00Z";
  assert.match((await videoState(g.tube, "v1", at)).why!, /2027-01-27/);
  v.status = { privacyStatus: "public", uploadStatus: "processed" };
  assert.deepEqual(await videoState(g.tube, "v1", at), { state: "posted", link: "https://www.youtube.com/shorts/v1" });
  v.status = { privacyStatus: "private", uploadStatus: "processed" };
  assert.deepEqual((await videoState(g.tube, "v1", at)).state, "stopped");
  v.status = { privacyStatus: "private", uploadStatus: "rejected", rejectionReason: "copyright" };
  assert.deepEqual(await videoState(g.tube, "v1", at), { state: "failed", why: "YouTube rejected it: copyright" });
  assert.equal((await videoState(g.tube, "nothing", at)).state, "gone");
});

test("cancelling takes the time away, keeps the video private and its labels", async () => {
  const g = await google();
  await (await send(g)).done;
  await cancelVideo(g.tube, "v1");
  assert.deepEqual(g.videos[0].status, { uploadStatus: "uploaded", privacyStatus: "private", selfDeclaredMadeForKids: false, containsSyntheticMedia: false });
  g.videos[0].status.privacyStatus = "public";
  await assert.rejects(cancelVideo(g.tube, "v1"), /already public/);
});

test("signing in answers only the request it made", async () => {
  const g = await google();
  let opened = "";
  const done = signIn({ id: "app", secret: "s" }, (url) => { opened = url; }, g.at);
  while (!opened) await new Promise((ok) => setTimeout(ok, 5));
  const asked = new URL(opened).searchParams, back = asked.get("redirect_uri")!;
  assert.match(back, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal(asked.get("code_challenge_method"), "S256");
  assert.equal((await fetch(`${back}/?code=stolen&state=wrong`)).status, 400);
  assert.equal((await fetch(`${back}/?code=code-for-${asked.get("code_challenge")}&state=${asked.get("state")}`)).status, 200);
  assert.deepEqual(await done, { refresh: "good", id: "UC1", name: "Places" });
});
