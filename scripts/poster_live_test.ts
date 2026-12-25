// Runs the Instagram service in Cloudflare's own runtime on this Mac, with a stand-in Instagram that
// fetches the files over a real connection. Needs no account; nothing leaves this machine.
//   npm run poster-live-test      takes about half a minute, more if npx has to fetch wrangler first
// WRANGLER=<path> uses a copy of wrangler that is already here.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { Service } from "./instagram";
import type { Ready } from "./post-rules";

const dir = mkdtempSync(join(tmpdir(), "live-")), key = randomBytes(32).toString("base64url"), PORT = 8797;
const got: { path: string; length: string | null; same: boolean; part: number }[] = [], posted: { body: Record<string, unknown>; when: number }[] = [], boxes: Record<string, unknown>[] = [];
const film = randomBytes(12_345_678), path = join(dir, "a.mp4");
writeFileSync(path, film);

const instagram = createServer(async (req, res) => {
  const url = new URL(req.url!, "http://x"), p = url.pathname.replace("/v27.0", ""), parts: Buffer[] = [];
  for await (const b of req) parts.push(b as Buffer);
  const body = parts.length ? JSON.parse(Buffer.concat(parts).toString()) : {}, say = (o: unknown) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
  if (p === "/me") return say({ user_id: "17", username: "places.daily" });
  if (p === "/17/media" && req.method === "POST") {
    const file = await fetch(body.video_url), data = Buffer.from(await file.arrayBuffer()), piece = await fetch(body.video_url, { headers: { Range: "bytes=1048570-1048590" } });
    got.push({ path: new URL(body.video_url).pathname, length: file.headers.get("content-length"), same: data.equals(film), part: Buffer.from(await piece.arrayBuffer()).equals(film.subarray(1048570, 1048591)) ? piece.status : -1 });
    boxes.push(body);
    return say({ id: "900" });
  }
  if (p === "/900") return say({ status_code: posted.length ? "PUBLISHED" : "FINISHED" });
  if (p === "/17/media_publish") { posted.push({ body, when: Date.now() }); return say({ id: "5900" }); }
  say({ permalink: "https://www.instagram.com/reel/abc/" });
});

test("in Cloudflare's own runtime: held, fetched whole, posted on time, files gone", { timeout: 110_000 }, async () => {
  await new Promise<void>((ok) => instagram.listen(0, "127.0.0.1", ok));
  const host = `http://127.0.0.1:${(instagram.address() as AddressInfo).port}`;
  writeFileSync(join(dir, "vars"), `POSTER_KEY=${key}\nIG_HOST=${host}\n`);
  const run = spawn(process.env.WRANGLER ?? "npx", [...(process.env.WRANGLER ? [] : ["wrangler@4"]), "dev", "--config", "poster/wrangler.jsonc", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", join(dir, "state"), "--env-file", join(dir, "vars"), "--show-interactive-dev-session=false"], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  let log = "";
  run.stdout.on("data", (d) => (log += d));
  run.stderr.on("data", (d) => (log += d));
  after(() => { try { process.kill(-run.pid!); } catch { /* it had stopped */ } instagram.closeAllConnections(); instagram.close(); });
  const service = new Service(`http://127.0.0.1:${PORT}`, key);
  for (let n = 0; ; n++) {
    try { await service.list(); break; } catch (e) { if (n === 60 || run.exitCode !== null) throw new Error(`${(e as Error).message}\n${log}`); await new Promise((ok) => setTimeout(ok, 500)); }
  }
  await assert.rejects(new Service(`http://127.0.0.1:${PORT}`, "wrong").list(), /wrong key/);
  assert.deepEqual(await service.addAccount("token-1"), { id: "17", name: "places.daily" });
  const at = Math.ceil(Date.now() / 1000) * 1000 + 12_000;
  const r: Ready = { slug: "tide", kind: "story", at: new Date(at).toISOString().replace(".000Z", "Z"), to: ["ig"], caption: "A wave é 🌊", generated: { instagram: true, youtube: false }, media: [{ path, type: "video/mp4", bytes: film.length, sha256: createHash("sha256").update(film).digest("hex") }] };
  await service.send(r, "17", "0123456789");
  assert.equal(posted.length, 0);
  let state = "";
  while (!["posted", "failed", "unsure"].includes(state) && Date.now() < at + 40_000) { await new Promise((ok) => setTimeout(ok, 500)); state = (await service.list()).posts[0].state; }
  const [post] = (await service.list()).posts;
  assert.deepEqual([post.state, post.link], ["posted", "https://www.instagram.com/reel/abc/"], `${post.why}\n${log}`);
  assert.deepEqual(got.map(({ length, same, part }) => ({ length, same, part })), [{ length: String(film.length), same: true, part: 206 }]);
  assert.equal(boxes[0].caption, "A wave é 🌊");
  assert.equal(posted.length, 1);
  const late = posted[0].when - at;
  assert.ok(late >= 0 && late < 5000, `${late} ms after its time`);
  console.log(`posted ${late} ms after its time`);
  assert.equal((await fetch(`http://127.0.0.1:${PORT}${got[0].path}`)).status, 404, "its file is no longer there");
});
