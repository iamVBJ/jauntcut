// Looking at a post, sending the approved one, following it and cancelling it. What was sent where is
// kept in posts/<slug>.json, so a stop never leads to the same post twice.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Saved, writePrivate } from "./account-file";
import type { Held, IgAccount } from "./instagram";
import { gather } from "./post-files";
import { postPage } from "./post-page";
import { checkPost, codeOf, type Ready, timeOf } from "./post-rules";
import type { State, Upload } from "./youtube";

// The services, handed in so the tests can stand in for them.
export type Links = {
  instagram(): { list(): Promise<{ accounts: IgAccount[]; posts: Held[] }>; send(r: Ready, account: string, code: string): Promise<string>; cancel(id: string): Promise<unknown> };
  youtube(a: Saved[string]): { works(): Promise<unknown>; upload(r: Ready, from: Upload, save: (u: Upload) => void): Promise<string>; state(id: string, at: number): Promise<State>; cancel(id: string): Promise<void> };
};
export type Around = { root: string; now: Date; accounts: Saved; links: Links };
type Sent = { service: "instagram" | "youtube"; account: string; name: string; code: string; at: string; done: boolean; cancelled?: true; id?: string; upload?: Upload };
type Kept = Record<string, Sent>; // by nickname
export type Row = { slug: string; nick: string; name: string; service: string; at: string; state: string; why?: string; link?: string };

const GRACE = 90 * 60_000; // Instagram may be up to an hour late
const fileOf = (o: Around, slug: string) => join(o.root, "posts", `${slug}.json`);
const read = (o: Around, slug: string): Kept => (existsSync(fileOf(o, slug)) ? (JSON.parse(readFileSync(fileOf(o, slug), "utf8")) as Kept) : {});
const keep = (o: Around, slug: string, kept: Kept) => {
  mkdirSync(join(o.root, "posts"), { recursive: true });
  writePrivate(fileOf(o, slug), `${JSON.stringify(kept, null, 2)}\n`);
};

const examine = async (slug: string, o: Around) => {
  const { ready, problems: found } = await gather(slug, o.root, o.now);
  const problems = [...new Set([...found, ...checkPost(ready, o.accounts, o.now)])];
  return { ready, problems, code: problems.length ? undefined : codeOf(ready, o.accounts) };
};

export const look = async (slug: string, o: Around) => {
  const seen = await examine(slug, o), dir = join(o.root, "out", "posts", slug), page = join(dir, "look.html");
  mkdirSync(dir, { recursive: true });
  writePrivate(page, postPage({ ...seen, accounts: o.accounts, from: dir, now: o.now }));
  return { ...seen, page };
};

// What the service says about it now.
const stateOf = async (s: Sent, o: Around): Promise<{ state: string; why?: string; link?: string }> => {
  if (s.cancelled) return { state: "cancelled" };
  if (!s.done) return { state: "unfinished", why: "sending it stopped halfway: send it again" };
  const a = Object.values(o.accounts).find((x) => x.service === s.service && x.id === s.account);
  if (!a) return { state: "unknown", why: "this account was removed here, so it can't be asked" };
  try {
    if (s.service === "youtube") return await o.links.youtube(a).state(s.id!, timeOf(s.at)!.getTime());
    const held = (await o.links.instagram().list()).posts.find((p) => p.id === s.id);
    return held ? { state: held.state, why: held.why, link: held.link } : { state: "gone", why: "the posting service does not know it" };
  } catch (e) {
    return { state: "unknown", why: (e as Error).message };
  }
};

export const send = async (slug: string, code: string, o: Around): Promise<Row[]> => {
  if (!/^[0-9a-f]{10}$/.test(code ?? "")) throw new Error(`give the code from the page you approved: npm run post ${slug}`);
  const { ready, problems, code: real } = await examine(slug, o);
  if (!real) throw new Error(`${problems.length} problems, nothing sent:\n${problems.map((p) => `  ${p}`).join("\n")}`);
  if (real !== code) throw new Error(`this is not the post that was approved: something in it changed since. Look at it again: npm run post ${slug}`);

  // Everything that can be known beforehand is asked before the first of them goes.
  const kept = read(o, slug), todo: string[] = [], blocked: string[] = [];
  const holder = ready.to.some((n) => o.accounts[n].service === "instagram") ? await o.links.instagram().list() : undefined;
  for (const nick of ready.to) {
    const a = o.accounts[nick];
    if (a.service === "youtube") await o.links.youtube(a).works();
    else if (!holder!.accounts.some((x) => x.id === a.id)) throw new Error(`the posting service has no key for ${nick}: npm run accounts add instagram ${nick}`);
    const old = Object.values(kept).find((s) => s.service === a.service && s.account === a.id);
    if (!old || old.cancelled) { todo.push(nick); continue; }
    if (old.code === code) { if (!old.done) todo.push(nick); continue; }
    const is = await stateOf(old, o);
    if (is.state === "posted") blocked.push(`${slug} is already posted to ${nick}: ${is.link ?? "no link"}`);
    else if (old.done || old.upload?.last) blocked.push(`an earlier version is already with ${nick} (${is.state}). Cancel it first: npm run post ${slug} cancel`);
    else todo.push(nick); // it never fully arrived
  }
  if (blocked.length) throw new Error(`nothing sent:\n${blocked.map((b) => `  ${b}`).join("\n")}`);
  for (const nick of todo) {
    const a = o.accounts[nick], old = kept[nick];
    const s: Sent = { service: a.service, account: a.id, name: a.name, code, at: ready.at, done: false, upload: old && !old.cancelled && old.code === code && old.account === a.id ? old.upload : undefined };
    kept[nick] = s;
    keep(o, slug, kept);
    try {
      s.id = a.service === "instagram"
        ? await o.links.instagram().send(ready, a.id, code)
        : await o.links.youtube(a).upload(ready, s.upload ?? {}, (u) => { s.upload = u; keep(o, slug, kept); });
    } catch (e) {
      throw new Error(`${nick}: ${(e as Error).message}\nWhat was sent before it stays. Send it again to finish: npm run post ${slug} send ${code}`);
    }
    s.done = true;
    keep(o, slug, kept);
  }
  return (await follow(o, slug)).rows.filter((r) => ready.to.includes(r.nick));
};

// Every topic something was sent of.
const sentTopics = (o: Around) => {
  const dir = join(o.root, "posts");
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort() : [];
};
const FINE = ["waiting", "preparing", "publishing", "posted", "cancelled"];
export const follow = async (o: Around, only?: string): Promise<{ rows: Row[]; wrong: number }> => {
  const rows: Row[] = [];
  let wrong = 0;
  for (const slug of only ? [only] : sentTopics(o))
    for (const [nick, s] of Object.entries(read(o, slug))) {
      const is = await stateOf(s, o), late = is.state !== "posted" && is.state !== "cancelled" && o.now.getTime() > timeOf(s.at)!.getTime() + GRACE;
      const why = [is.why, late ? "it should be out by now" : undefined].filter(Boolean).join(". ") || undefined;
      if (!FINE.includes(is.state) || late || (is.state === "waiting" && s.service === "youtube" && is.why)) wrong++;
      rows.push({ slug, nick, name: s.name, service: s.service, at: s.at, state: is.state, why, link: is.link });
    }
  return { rows: rows.sort((a, b) => timeOf(a.at)!.getTime() - timeOf(b.at)!.getTime()), wrong };
};

export const cancel = async (slug: string, o: Around): Promise<string[]> => {
  const kept = read(o, slug), said: string[] = [], failed: string[] = [];
  if (!Object.keys(kept).length) throw new Error(`${slug} was not sent anywhere`);
  const elsewhere = new Set(sentTopics(o).filter((x) => x !== slug).flatMap((x) => Object.values(read(o, x)).map((s) => s.code)));
  for (const [nick, s] of Object.entries(kept)) {
    if (s.cancelled) { said.push(`${nick}: already cancelled`); continue; }
    try {
      const a = Object.values(o.accounts).find((x) => x.service === s.service && x.id === s.account);
      if (!a) throw new Error(`this account was removed here, so it can't be asked. Add it again first: npm run accounts add ${s.service} ${nick}`);
      const id = s.id ?? s.upload?.id;
      if (s.service === "youtube") { if (id) await o.links.youtube(a).cancel(id); }
      else {
        // Known by its id or its code: the topic may have been renamed since. One under this name whose code
        // another topic keeps is that topic's. Without an id the sending stopped halfway, and it may not be there.
        const all = (await o.links.instagram().list()).posts;
        const own = all.filter((h) => h.id === s.id || (h.account === a.id && (h.code === s.code || (h.slug === slug && !elsewhere.has(h.code)))));
        if (s.id && !own.some((h) => h.id === s.id)) throw new Error(`the posting service does not know this post. Look on Instagram whether it is there. If it is not, and you want to send it again, delete "${nick}" from posts/${slug}.json`);
        for (const h of own) if (h.state !== "cancelled") await o.links.instagram().cancel(h.id);
      }
      s.cancelled = true;
      keep(o, slug, kept);
      said.push(`${nick}: cancelled${s.service === "youtube" ? (id ? ". The video stays, private, in YouTube Studio" : ". If all of it had been sent, look in YouTube Studio for a private copy") : ""}`);
    } catch (e) {
      failed.push(`${nick}: NOT cancelled: ${(e as Error).message}`);
    }
  }
  if (failed.length) throw new Error([...said, ...failed].join("\n"));
  return said;
};
