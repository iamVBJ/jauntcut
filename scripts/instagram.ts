// Talks to the posting service in poster/, which holds posts for Instagram until their time.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { type JobState, type Order, PART } from "../poster/poster";
import { type Ready, timeOf } from "./post-rules";

export type Held = { id: string; slug: string; code: string; account: string; at: number; state: JobState; why?: string; link?: string };
export type IgAccount = { id: string; name: string; until?: number; trouble?: string };

export class Service {
  constructor(private url: string, private key: string, private go: (url: string, init: RequestInit) => Promise<Response> = fetch) {}
  private async ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    const raw = body instanceof Uint8Array;
    const res = await this.go(`${this.url}${path}`, {
      method, headers: { Authorization: `Bearer ${this.key}`, ...(body && !raw ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: raw ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    let json: { error?: string };
    try { json = JSON.parse(text); } catch { throw new Error(`the posting service said ${res.status}, and nothing readable`); }
    if (!res.ok) throw new Error(json.error ?? `the posting service said ${res.status}`);
    return json as T;
  }
  list = () => this.ask<{ accounts: IgAccount[]; posts: Held[] }>("GET", "/posts");
  addAccount = (token: string) => this.ask<{ id: string; name: string }>("PUT", "/accounts", { token });
  removeAccount = (id: string) => this.ask("DELETE", `/accounts/${encodeURIComponent(id)}`);
  cancel = (id: string) => this.ask("DELETE", `/posts/${encodeURIComponent(id)}`);

  // Hands over a post. Running it again after a stop sends only what has not arrived.
  async send(r: Ready, account: string, code: string): Promise<string> {
    const files = r.media.map((m) => {
      const data = readFileSync(m.path);
      if (createHash("sha256").update(data).digest("hex") !== m.sha256) throw new Error(`${m.path} changed since it was checked`);
      return { data, pieces: Array.from({ length: Math.ceil(data.length / PART) }, (_, i) => new Uint8Array(data.subarray(i * PART, (i + 1) * PART))) };
    });
    const order: Order = {
      slug: r.slug, code, account, at: timeOf(r.at)!.getTime(), caption: r.caption, label: r.generated.instagram,
      files: r.media.map((m, i) => ({ type: m.type, bytes: files[i].data.length, parts: files[i].pieces.map((p) => createHash("sha256").update(p).digest("hex")), ...(m.alt ? { alt: m.alt } : {}) })),
    };
    const { id, state, missing } = await this.ask<{ id: string; state: JobState; missing: [number, number][] }>("POST", "/posts", order);
    if (state === "waiting") return id; // all of it is there
    for (const [n, p] of missing) await this.ask("PUT", `/posts/${id}/files/${n}/${p}`, files[n].pieces[p]);
    await this.ask("POST", `/posts/${id}/ready`);
    return id;
  }
}
