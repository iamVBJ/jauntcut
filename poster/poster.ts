// Holds approved posts for Instagram and publishes each at its time. Runs in Cloudflare as one Durable
// Object (index.ts); everything it needs from there is passed in, so scripts/poster_test.ts can run it too.
//
//   uploading -> waiting -> preparing -> publishing -> posted
//                                            |-> unsure: Instagram never said whether it went out
// A post never goes out twice: before the publishing call is made it is marked as made, and without an
// answer Instagram is asked what it has before anything is tried again.

export const PART = 1024 * 1024; // files arrive and are kept in pieces of this size
const VERSION = "v27.0"; // of Instagram's service
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const EARLY = 10 * MINUTE; // Instagram fetches and prepares the files this long before
const LATE = HOUR; // after this a post is given up, not posted at a time nobody chose
const SETTLE = 5 * MINUTE; // how long a publishing call may take to show

export type Shelf = {
  get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void>; delete(key: string): Promise<unknown>;
  list<T>(options: { prefix: string }): Promise<Map<string, T>>; setAlarm(at: number): Promise<void>; deleteAlarm(): Promise<void>;
};
export type FilePlan = { type: "image/jpeg" | "video/mp4"; bytes: number; parts: string[]; alt?: string }; // parts: the SHA-256 of each piece
export type Order = { slug: string; code: string; account: string; at: number; caption: string; label: boolean; files: FilePlan[] };
export type JobState = "uploading" | "waiting" | "preparing" | "publishing" | "posted" | "failed" | "unsure" | "cancelled";
export type Job = Order & {
  id: string; origin: string; secret: string; state: JobState; next?: number; why?: string; link?: string;
  items?: string[]; box?: string; tries: number; sends: number; sentAt?: number; firstSent?: number;
};
type Account = { id: string; name: string; token: string; next: number; until?: number; trouble?: string };
type Outside = (url: string, init?: RequestInit) => Promise<Response>;

const DUE: JobState[] = ["waiting", "preparing", "publishing"];
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((n) => n.toString(16).padStart(2, "0")).join("");
const sha = async (data: string | Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? new TextEncoder().encode(data) : data));
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const no = (status: number, error: string) => say(status, { error });

class Stopped extends Error {} // the post was cancelled while a call was on its way
class Trouble extends Error {
  // again: worth another try. known: Instagram answered, so what was asked certainly did not happen.
  constructor(message: string, readonly again: boolean, readonly known: boolean) { super(message); }
}

export class Poster {
  constructor(private o: { shelf: Shelf; fetch: Outside; now: () => number; key: string; host: string }) {}

  // ---- Instagram ----
  private async ask<T>(token: string, path: string, body?: Record<string, unknown>): Promise<T> {
    let res: Response, json: { error?: { message?: string; code?: number; is_transient?: boolean } } | null;
    try {
      res = await this.o.fetch(`${this.o.host}/${VERSION}${path}`, {
        method: body ? "POST" : "GET", headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60 * SECOND),
      });
      json = await res.json().catch(() => null) as typeof json;
    } catch {
      throw new Trouble("Instagram did not answer", true, false);
    }
    if (res.ok && json) return json as T;
    const e = json?.error, code = e?.code ?? 0;
    const vague = !e || res.status >= 500 || !!e.is_transient || [1, 2].includes(code);
    throw new Trouble(`Instagram said ${res.status}: ${e?.message ?? "no reason given"}`, vague || res.status === 429 || [4, 17, 32, 613, 9007].includes(code), !vague);
  }
  private async recent(a: Account, job: Job): Promise<string | undefined> {
    const { data } = await this.ask<{ data?: { caption?: string; permalink?: string; timestamp: string }[] }>(a.token, `/${a.id}/media?fields=caption,permalink,timestamp&limit=10`);
    return data?.find((m) => (m.caption ?? "").trim() === job.caption.trim() && Date.parse(m.timestamp) >= job.firstSent! - MINUTE)?.permalink;
  }

  // ---- posts ----
  private jobs = async () => [...(await this.o.shelf.list<Job>({ prefix: "job:" })).values()];
  private async save(job: Job, change: Partial<Job>): Promise<Job> {
    const kept = await this.o.shelf.get<Job>(`job:${job.id}`);
    if (kept?.state !== job.state || kept.secret !== job.secret) throw new Stopped();
    const next = { ...kept, ...change };
    await this.o.shelf.put(`job:${job.id}`, next);
    return next;
  }
  private async clear(job: Job) {
    for (const [n, f] of job.files.entries()) for (const p of f.parts.keys()) for (const kind of ["file", "have"]) await this.o.shelf.delete(`${kind}:${job.id}:${n}:${p}`);
  }
  private async end(job: Job, change: Partial<Job> & { state: JobState }) {
    await this.save(job, { next: undefined, why: undefined, ...change });
    await this.clear(job);
  }

  private async step(job: Job): Promise<void> {
    const now = this.o.now(), a = await this.o.shelf.get<Account>(`account:${job.account}`);
    if (!a) return this.end(job, { state: "failed", why: `Instagram account ${job.account} was removed` });
    if (job.state === "publishing") return this.settle(job, a);
    if (now > job.at + LATE) return this.end(job, { state: "failed", why: `an hour late, so not posted${job.why ? `. ${job.why}` : ""}` });

    if (job.state === "waiting") {
      const me = await this.ask<{ user_id: string; username: string }>(a.token, "/me?fields=user_id,username");
      if (String(me.user_id) !== job.account) return this.end(job, { state: "failed", why: `the key for ${a.name} now opens ${me.username}: not posted there` });
      job = await this.save(job, { state: "preparing", items: [], box: undefined, next: now });
    }
    const link = (n: number) => `${job.origin}/m/${job.secret}/${n}.${job.files[n].type === "video/mp4" ? "mp4" : "jpg"}`;
    const label = job.label ? { is_ai_generated: true } : {};
    const make = async (body: Record<string, unknown>) => (await this.ask<{ id: string }>(a.token, `/${a.id}/media`, body)).id;
    const film = job.files[0].type === "video/mp4";
    if (!film) {
      for (let n = job.items!.length; n < job.files.length; n++) {
        const id = await make({ image_url: link(n), is_carousel_item: true, alt_text: job.files[n].alt });
        job = await this.save(job, { items: [...job.items!, id] });
      }
      if (!job.box) for (const id of job.items!) if (!(await this.done(job, a, id))) return;
    }
    if (!job.box) {
      const box = await make(film ? { media_type: "REELS", video_url: link(0), caption: job.caption, share_to_feed: true, ...label } : { media_type: "CAROUSEL", children: job.items!.join(","), caption: job.caption, ...label });
      job = await this.save(job, { box });
    }
    if (!(await this.done(job, a, job.box!))) return;
    if (this.o.now() < job.at) return void (await this.save(job, { next: job.at, why: undefined }));
    await this.publish(job, a);
  }
  // Whether Instagram has finished with a file. If it broke on it, everything is prepared again.
  private async done(job: Job, a: Account, id: string): Promise<boolean> {
    const { status_code: s } = await this.ask<{ status_code: string }>(a.token, `/${id}?fields=status_code`), now = this.o.now();
    if (s === "FINISHED") return true;
    if (s === "IN_PROGRESS") await this.save(job, { next: now + 30 * SECOND });
    else if (job.tries < 2) await this.save(job, { state: "waiting", tries: job.tries + 1, next: now + 30 * SECOND, why: `Instagram could not prepare it: ${s}` });
    else await this.end(job, { state: "failed", why: `Instagram could not prepare it, three times: ${s}` });
    return false;
  }
  private async publish(job: Job, a: Account): Promise<void> {
    const now = this.o.now();
    job = await this.save(job, { state: "publishing", sends: job.sends + 1, sentAt: now, firstSent: job.firstSent ?? now, next: now + MINUTE });
    try {
      const { id } = await this.ask<{ id: string }>(a.token, `/${a.id}/media_publish`, { creation_id: job.box });
      const link = await this.ask<{ permalink: string }>(a.token, `/${id}?fields=permalink`).then((r) => r.permalink, () => undefined);
      return await this.end(job, { state: "posted", link });
    } catch (e) {
      if (!(e instanceof Trouble) || !e.known) throw e; // it may have gone out: settle() finds out
      if (e.again && now < job.at + LATE) await this.save(job, { state: "preparing", next: now + MINUTE, why: e.message });
      else await this.end(job, { state: "failed", why: e.message });
    }
  }
  // The publishing call was made and nobody said how it ended.
  private async settle(job: Job, a: Account): Promise<void> {
    const now = this.o.now(), { status_code: s } = await this.ask<{ status_code: string }>(a.token, `/${job.box}?fields=status_code`);
    const link = await this.recent(a, job);
    if (link || s === "PUBLISHED") return this.end(job, { state: "posted", link });
    if (now < job.sentAt! + SETTLE) return void (await this.save(job, { next: now + MINUTE }));
    if (s === "FINISHED" && job.sends < 2 && now < job.at + LATE) return this.publish(job, a);
    await this.end(job, { state: "unsure", why: `Instagram never said whether it was posted (${s}). Look on Instagram: if it is not there, cancel it here and send it again` });
  }

  // ---- the clock ----
  async wake(): Promise<void> {
    for (const job of await this.jobs()) {
      if (!DUE.includes(job.state) || job.next === undefined || job.next > this.o.now()) continue;
      try {
        await this.step(job);
      } catch (e) {
        if (!(e instanceof Stopped)) await this.recover(job.id, e as Error);
      }
    }
    for (const a of (await this.o.shelf.list<Account>({ prefix: "account:" })).values()) if (a.next <= this.o.now()) await this.renew(a);
    await this.arm();
  }
  private async recover(id: string, e: Error) {
    const job = await this.o.shelf.get<Job>(`job:${id}`), now = this.o.now();
    if (!job || !DUE.includes(job.state)) return;
    const again = !(e instanceof Trouble) || e.again, tooLate = now > (job.state === "publishing" ? job.sentAt! : job.at) + LATE;
    if (again && !tooLate) await this.save(job, { next: now + MINUTE, why: e.message });
    else if (job.state === "publishing") await this.end(job, { state: "unsure", why: `${e.message}. Look on Instagram: if it is not there, cancel it here and send it again` });
    else await this.end(job, { state: "failed", why: e.message });
  }
  // A key lasts 60 days and can be renewed from its second day on.
  private async renew(a: Account) {
    const now = this.o.now();
    let change: Partial<Account>;
    try {
      const res = await this.o.fetch(`${this.o.host}/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: a.token })}`, { signal: AbortSignal.timeout(60 * SECOND) });
      const json = (await res.json()) as { access_token?: string; expires_in?: number; error?: { message?: string } };
      if (!res.ok || !json.access_token || !json.expires_in) throw new Error(json.error?.message ?? `Instagram said ${res.status}`);
      change = { token: json.access_token, until: now + json.expires_in * SECOND, next: now + 7 * DAY, trouble: undefined };
    } catch (e) {
      change = { next: now + DAY, trouble: `its key was not renewed: ${e instanceof TypeError ? "Instagram did not answer" : (e as Error).message}` };
    }
    // It may have been removed, or given a new key, while Instagram was asked.
    if ((await this.o.shelf.get<Account>(`account:${a.id}`))?.token === a.token) await this.o.shelf.put(`account:${a.id}`, { ...a, ...change });
  }
  private async arm() {
    const times = [...(await this.jobs()).filter((j) => DUE.includes(j.state)).map((j) => j.next), ...[...(await this.o.shelf.list<Account>({ prefix: "account:" })).values()].map((a) => a.next)].filter((t) => t !== undefined);
    if (times.length) await this.o.shelf.setAlarm(Math.max(Math.min(...times), this.o.now()));
    else await this.o.shelf.deleteAlarm();
  }

  // ---- requests ----
  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url), [, first, id, ...rest] = url.pathname.split("/").map(decodeURIComponent);
    if (first === "m") return this.file(req, id, rest[0] ?? "");
    if (!this.o.key) return no(503, "the service has no key yet");
    if ((await sha(req.headers.get("authorization") ?? "")) !== (await sha(`Bearer ${this.o.key}`))) return no(401, "wrong key");
    const res = await this.answer(req, url, first, id, rest);
    await this.arm();
    return res;
  }
  private async answer(req: Request, url: URL, first: string, id: string | undefined, rest: string[]): Promise<Response> {
    const { shelf } = this.o, what = `${req.method} ${first}`;
    if (what === "GET posts") {
      const accounts = [...(await shelf.list<Account>({ prefix: "account:" })).values()].map(({ id, name, until, trouble }) => ({ id, name, until, trouble }));
      return say(200, { accounts, posts: (await this.jobs()).sort((a, b) => a.at - b.at).map(({ id, slug, code, account, at, state, why, link }) => ({ id, slug, code, account, at, state, why, link })) });
    }
    if (what === "PUT accounts") {
      const { token } = (await req.json()) as { token: string };
      try {
        const me = await this.ask<{ user_id: string; username: string }>(token, "/me?fields=user_id,username"), a: Account = { id: String(me.user_id), name: me.username, token, next: this.o.now() + DAY + HOUR };
        await shelf.put(`account:${a.id}`, a);
        return say(200, { id: a.id, name: a.name });
      } catch (e) {
        return no(400, (e as Error).message);
      }
    }
    if (what === "DELETE accounts") {
      const n = (await this.jobs()).filter((j) => j.account === id && DUE.includes(j.state)).length;
      if (n) return no(409, `${n} post${n === 1 ? " is" : "s are"} waiting for this account: cancel first`);
      return (await shelf.delete(`account:${id}`)) ? say(200, {}) : no(404, `no Instagram account ${id}`);
    }
    if (what === "POST posts" && !id) return this.order((await req.json()) as Order, url.origin);

    const job = id ? await shelf.get<Job>(`job:${id}`) : undefined;
    if (first !== "posts" || !job) return no(404, "no such post");
    if (req.method === "DELETE") {
      if (job.state === "posted" || job.state === "cancelled") return no(409, `already ${job.state}`);
      if (job.state === "publishing") return no(409, "it is being posted right now");
      await this.end(job, { state: "cancelled" });
      return say(200, {});
    }
    if (job.state !== "uploading") return no(409, `already ${job.state}`);
    if (req.method === "PUT" && rest[0] === "files") {
      const [n, p] = [Number(rest[1]), Number(rest[2])], due = job.files[n]?.parts[p], data = new Uint8Array(await req.arrayBuffer());
      if (!due) return no(404, "no such piece");
      if ((await sha(data)) !== due) return no(422, `piece ${p + 1} of file ${n + 1} arrived damaged: send it again`);
      await shelf.put(`file:${id}:${n}:${p}`, data);
      await shelf.put(`have:${id}:${n}:${p}`, true);
      return say(200, {});
    }
    if (req.method === "POST" && rest[0] === "ready") {
      const missing = await this.missing(job);
      if (missing.length) return no(409, `${missing.length} pieces have not arrived`);
      if (job.at <= this.o.now()) return no(409, "its time has passed");
      await this.save(job, { state: "waiting", next: Math.max(job.at - EARLY, this.o.now()) });
      return say(200, {});
    }
    return no(404, "no such thing");
  }
  private async missing(job: Job): Promise<[number, number][]> {
    const have = await this.o.shelf.list({ prefix: `have:${job.id}:` });
    return job.files.flatMap((f, n) => f.parts.flatMap((_, p) => (have.has(`have:${job.id}:${n}:${p}`) ? [] : [[n, p] as [number, number]])));
  }
  private async order(o: Order, origin: string): Promise<Response> {
    if (!(await this.o.shelf.get(`account:${o.account}`))) return no(404, `no Instagram account ${o.account} here`);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(o.slug) || !/^[0-9a-z]+$/.test(o.code) || !o.files?.length || !Number.isFinite(o.at)) return no(400, "not a post that can be held");
    if (o.files.some((f) => f.parts.length !== Math.ceil(f.bytes / PART))) return no(400, "the pieces don't add up to the file");
    const id = `${o.slug}-${o.account}-${o.code}`;
    for (const j of (await this.jobs()).filter((j) => j.slug === o.slug && j.account === o.account)) {
      if (j.id === id && j.state === "waiting") return say(200, { id, state: j.state, missing: [] });
      if (j.id === id && j.state === "uploading") return say(200, { id, state: j.state, missing: await this.missing(j) });
      if (["posted", "unsure", ...DUE].includes(j.state)) return no(409, `${o.slug} is already ${j.state} for this account${j.why ? `: ${j.why}` : ""}`);
      if (j.state === "uploading") await this.end(j, { state: "cancelled" });
    }
    if (o.at <= this.o.now()) return no(400, "its time has passed");
    const { slug, code, account, at, caption, label, files } = o;
    const job: Job = { slug, code, account, at, caption, label, files, id, origin, secret: hex(crypto.getRandomValues(new Uint8Array(32)).buffer), state: "uploading", tries: 0, sends: 0 };
    await this.o.shelf.put(`job:${id}`, job);
    return say(200, { id, state: job.state, missing: await this.missing(job) });
  }

  // A file for Instagram to fetch. Its address holds 256 random bits and works only while it is needed.
  private async file(req: Request, secret: string | undefined, name: string): Promise<Response> {
    const job = (await this.jobs()).find((j) => j.secret === secret && (j.state === "preparing" || j.state === "publishing"));
    const m = /^(\d+)\.(jpg|mp4)$/.exec(name), n = Number(m?.[1]), f = job?.files[n];
    if (!job || !f || (req.method !== "GET" && req.method !== "HEAD")) return new Response("not here", { status: 404 });
    let from = 0, to = f.bytes; // the bytes to give, `to` not included
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
    if (range && (range[1] || range[2])) {
      if (range[1]) [from, to] = [Number(range[1]), range[2] ? Math.min(Number(range[2]) + 1, f.bytes) : f.bytes];
      else from = Math.max(0, f.bytes - Number(range[2]));
      if (from >= to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${f.bytes}` } });
    }
    const part = !!range && (from > 0 || to < f.bytes);
    const headers = { "Content-Type": f.type, "Content-Length": String(to - from), "Accept-Ranges": "bytes", "Cache-Control": "no-store", ...(part ? { "Content-Range": `bytes ${from}-${to - 1}/${f.bytes}` } : {}) };
    if (req.method === "HEAD") return new Response(null, { status: part ? 206 : 200, headers });
    let at = from;
    const body = new ReadableStream<Uint8Array>({
      pull: async (out) => {
        const p = Math.floor(at / PART), data = await this.o.shelf.get<Uint8Array>(`file:${job.id}:${n}:${p}`);
        if (!data) return out.error(new Error("deleted meanwhile"));
        const piece = data.subarray(at - p * PART, Math.min(data.length, to - p * PART));
        out.enqueue(piece);
        at += piece.length;
        if (at >= to) out.close();
      },
    });
    // Cloudflare only states the length of a stream made this way, and Instagram wants to know it.
    const Fixed = (globalThis as { FixedLengthStream?: new (n: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream;
    return new Response(Fixed ? body.pipeThrough(new Fixed(to - from)) : body, { status: part ? 206 : 200, headers });
  }
}
