// The Cloudflare side of poster.ts: one Durable Object keeps everything, and its alarm is the clock.
import { DurableObject } from "cloudflare:workers";
import { Poster, type Shelf } from "./poster";

type Env = { POSTER_KEY?: string; IG_HOST?: string; HOLDER: { getByName(name: string): { fetch(req: Request): Promise<Response> } } };

export class Holder extends DurableObject<Env> {
  private poster = new Poster({
    shelf: this.ctx.storage as unknown as Shelf, fetch: (url, init) => fetch(url, init), now: () => Date.now(),
    key: this.env.POSTER_KEY ?? "", host: this.env.IG_HOST ?? "https://graph.instagram.com",
  });
  fetch(req: Request) { return this.poster.handle(req); }
  alarm() { return this.poster.wake(); }
}

export default { fetch: (req: Request, env: Env) => env.HOLDER.getByName("main").fetch(req) };
