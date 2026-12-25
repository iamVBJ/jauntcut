// Talks to YouTube: signs in, sends a video with its publishing time, and reads what became of it.
import { createHash, randomBytes } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { type Ready, timeOf } from "./post-rules";

export type App = { id: string; secret: string };
const GOOGLE = {
  auth: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token",
  api: "https://www.googleapis.com/youtube/v3", upload: "https://www.googleapis.com/upload/youtube/v3/videos",
};
// Sending alone needs less, but reading the state and cancelling need this one.
const SCOPE = "https://www.googleapis.com/auth/youtube";
const CATEGORY = { travel: "19", education: "27" };
const CHUNK = 8 * 1024 * 1024; // a multiple of 256 KB
const TRIES = 6;
const pause = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

type Status = { privacyStatus?: string; publishAt?: string; uploadStatus?: string; rejectionReason?: string; failureReason?: string } & Record<string, unknown>;
const why = async (res: Response) => {
  const text = await res.text();
  try {
    const e = JSON.parse(text);
    return `YouTube said ${res.status}: ${e.error?.message ?? e.error_description ?? e.error}`;
  } catch {
    return `YouTube said ${res.status}`;
  }
};

const askToken = async (app: App, fields: Record<string, string>, at = GOOGLE) => {
  const res = await fetch(at.token, { method: "POST", body: new URLSearchParams({ client_id: app.id, client_secret: app.secret, ...fields }) });
  if (res.status === 400 && fields.grant_type === "refresh_token") throw new Error(`${await why(res)}. This channel has to sign in again: npm run accounts add youtube <nickname>. It runs out after 7 days while the Google app is still in "Testing"`);
  if (!res.ok) throw new Error(await why(res));
  return (await res.json()) as { access_token: string; refresh_token?: string };
};

export class YouTube {
  private access?: Promise<string>;
  constructor(private app: App, private refresh: string, readonly at = GOOGLE) {}
  async ask(url: string, init: RequestInit = {}): Promise<Response> {
    this.access ??= askToken(this.app, { grant_type: "refresh_token", refresh_token: this.refresh }, this.at).then((t) => t.access_token);
    return fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await this.access}` } });
  }
  async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.ask(`${this.at.api}${path}`, init);
    if (!res.ok) throw new Error(await why(res));
    return (await res.json()) as T;
  }
}

// Opens Google's own page for the sign-in. The password is typed there; this only gets a key to the channel.
export const signIn = async (app: App, open: (url: string) => void, at = GOOGLE): Promise<{ refresh: string; id: string; name: string }> => {
  const verifier = randomBytes(48).toString("base64url"), state = randomBytes(16).toString("base64url");
  const server = createServer();
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const back = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const code = await new Promise<string>((ok, no) => {
      const timer = setTimeout(() => no(new Error("nobody signed in within 10 minutes")), 600_000);
      server.on("request", (req, res) => {
        const q = new URL(req.url!, back).searchParams, mine = q.get("state") === state;
        res.writeHead(mine ? 200 : 400, { "Content-Type": "text/plain", Connection: "close" });
        res.end(mine ? "Done. You can close this page." : "Not the sign-in that was asked for.");
        if (!mine) return;
        clearTimeout(timer);
        if (q.get("code")) ok(q.get("code")!);
        else no(new Error(`the sign-in was not finished: ${q.get("error")}`));
      });
      open(`${at.auth}?${new URLSearchParams({
        client_id: app.id, redirect_uri: back, response_type: "code", scope: SCOPE, state, access_type: "offline", prompt: "consent select_account",
        code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
      })}`);
    });
    const t = await askToken(app, { grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: back }, at);
    if (!t.refresh_token) throw new Error("Google gave no lasting key: remove the app at myaccount.google.com/permissions and sign in again");
    const { items } = await new YouTube(app, t.refresh_token, at).json<{ items?: { id: string; snippet: { title: string } }[] }>("/channels?part=snippet&mine=true");
    if (!items?.length) throw new Error("this Google account has no YouTube channel");
    return { refresh: t.refresh_token, id: items[0].id, name: items[0].snippet.title };
  } finally {
    server.close();
  }
};

// Where an upload stands, kept on disk so a stop never leads to a second video.
export type Upload = { session?: string; last?: boolean; id?: string }; // last: its final bytes were sent

export const uploadVideo = async (
  tube: YouTube, r: Pick<Ready, "at" | "generated" | "media" | "youtube">, from: Upload, save: (u: Upload) => void, { chunk = CHUNK, wait = 1000 } = {},
): Promise<string> => {
  if (from.id) return from.id;
  const { path, bytes, type } = r.media[0], y = r.youtube!;
  let up: Upload = { ...from };
  const keep = (change: Upload) => save((up = { ...up, ...change }));
  const start = async () => {
    const res = await tube.ask(`${tube.at.upload}?uploadType=resumable&part=snippet,status`, {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Length": String(bytes), "X-Upload-Content-Type": type },
      body: JSON.stringify({
        snippet: { title: y.title, description: y.description, categoryId: CATEGORY[y.category] },
        status: { privacyStatus: "private", publishAt: timeOf(r.at)!.toISOString(), selfDeclaredMadeForKids: false, containsSyntheticMedia: r.generated.youtube },
      }),
    });
    const session = res.headers.get("location");
    if (!res.ok || !session) throw new Error(await why(res));
    keep({ session, last: false });
  };
  if (!up.session) await start();

  const fd = openSync(path, "r");
  try {
    let at: number | undefined, error = ""; // at: the next byte it needs, unknown until asked
    for (let tries = 0; tries < TRIES; ) {
      let body: Buffer<ArrayBuffer> | undefined, range = `bytes */${bytes}`;
      if (at !== undefined) {
        body = Buffer.alloc(Math.min(chunk, bytes - at));
        if (readSync(fd, body, 0, body.length, at) !== body.length) throw new Error(`${path} changed while it was being sent`);
        range = `bytes ${at}-${at + body.length - 1}/${bytes}`;
        if (at + body.length === bytes) keep({ last: true });
      }
      let res: Response;
      try {
        res = await tube.ask(up.session!, { method: "PUT", headers: { "Content-Range": range, ...(body ? { "Content-Type": type } : {}) }, body: body ?? "" });
      } catch (e) {
        if (!(e instanceof TypeError)) throw e; // not the connection: the sign-in failed
        res = Response.error();
      }
      if (res.ok) {
        const { id } = (await res.json()) as { id: string };
        keep({ id });
        return id;
      }
      if (res.status === 308) {
        const next = Number(/-(\d+)$/.exec(res.headers.get("range") ?? "")?.[1] ?? -1) + 1;
        if (body && next > at!) tries = 0; // it moved on
        else if (body) tries++;
        at = next;
        continue;
      }
      if (res.status === 404 && !body) {
        if (up.last) throw new Error("YouTube no longer knows this upload, though all of it was sent. Look in YouTube Studio whether the video is there before sending it again");
        await start();
        at = undefined;
        tries++;
        continue;
      }
      error = res.status ? await why(res) : "the connection to YouTube broke";
      if (res.status && ![404, 500, 502, 503, 504].includes(res.status)) throw new Error(error);
      at = undefined; // ask what it has before sending more
      await pause(wait * 2 ** tries++);
    }
    throw new Error(`${error || "YouTube takes no more of the video"}. Run it again to carry on where it stopped`);
  } finally {
    closeSync(fd);
  }
};

export type State = { state: "waiting" | "posted" | "failed" | "stopped" | "gone"; why?: string; link?: string };
const statusOf = async (tube: YouTube, id: string) => (await tube.json<{ items?: { status: Status }[] }>(`/videos?part=status&id=${encodeURIComponent(id)}`)).items?.[0]?.status;

export const videoState = async (tube: YouTube, id: string, at: number): Promise<State> => {
  const s = await statusOf(tube, id);
  if (!s) return { state: "gone", why: "the video is not on YouTube any more" };
  if (s.uploadStatus === "rejected" || s.uploadStatus === "failed") return { state: "failed", why: `YouTube ${s.uploadStatus} it: ${s.rejectionReason ?? s.failureReason ?? "no reason given"}`.replace("failed it", "could not process it") };
  if (s.privacyStatus !== "private") return { state: "posted", link: `https://www.youtube.com/shorts/${id}` };
  if (!s.publishAt) return { state: "stopped", why: "private, with no publishing time" };
  return Date.parse(s.publishAt) === at ? { state: "waiting" } : { state: "waiting", why: `YouTube has another time for it: ${s.publishAt}` };
};

// Takes its publishing time away. The video stays, private, in YouTube Studio.
export const cancelVideo = async (tube: YouTube, id: string): Promise<void> => {
  const s = await statusOf(tube, id);
  if (!s) return;
  if (s.privacyStatus !== "private") throw new Error("it is already public on YouTube: take it down in YouTube Studio");
  // What is left out of `status` is erased, so everything but the time goes back as it was.
  const kept = Object.fromEntries(["privacyStatus", "embeddable", "license", "publicStatsViewable", "selfDeclaredMadeForKids", "containsSyntheticMedia"].flatMap((k) => (s[k] === undefined ? [] : [[k, s[k]]])));
  await tube.json("/videos?part=status", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status: kept }) });
  const left = await statusOf(tube, id);
  if (left?.privacyStatus !== "private" || left.publishAt) throw new Error("YouTube did not take the publishing time away: check it in YouTube Studio");
};
