// What every page does in the browser: the real script on small pages, in a page and with a clock that are stood in for.
// No browser and no network is needed. How it looks, and what a real browser does with it, is not tested here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import { CLIENT } from "./app-client";
import { DETAILS } from "./assistant";
import { CSS } from "./look/css";
import { goes, lines, nextToCheck, panelHead, parts as partsOfPage, track } from "./wizard/step-parts";
import { nowHtml } from "./pages/frame";
import { act, field, filterBox, group, jobBox, more, moreMenu, only, panels, picks, sideMenu, tick, toggle } from "./wizard/ui";
import { ideaStep } from "./wizard/idea";
import { setUp } from "./wizard/testing";
import type { JobRecord } from "./wizard/types";
import { FIRST_VOICES } from "./first-voices";
import { Heard as Listed, voicesPage } from "./wizard/voices-part";

// ---- a small page ----
type Heard = (e: Record<string, unknown>) => void;
type Doc = { active?: El };
const TEXT = "#text", plainText = (s: string) => s.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
// As much of a selector as the script uses: parts with commas, inside one another with spaces, and :not().
const parts = (q: string, by: string) => { const all = [""]; let deep = 0; for (const c of q) { if ("([".includes(c)) deep++; if (")]".includes(c)) deep--; if (c === by && !deep) all.push(""); else all[all.length - 1] += c; } return all.map((p) => p.trim()).filter(Boolean); };
const fitsOne = (e: El, q: string): boolean => {
  const all = [...q.matchAll(/:not\(((?:[^()]|\([^)]*\))*)\)|\[([\w-]+)(?:="?([^"\]]*)"?)?\]|([.#]?)([\w-]+)|(.)/g)];
  return all.every(([, not, name, value, mark, word, odd]) => {
    if (odd) throw new Error(`this page can't look for ${q}`);
    if (not) return !e.matches(not);
    if (name) return name in e.attrs && (value === undefined || e.attrs[name] === value);
    return mark === "." ? (e.attrs.class ?? "").split(" ").includes(word) : mark === "#" ? e.attrs.id === word : e.tag === word;
  });
};
const ALIKE = ["id", "name", "type", "title", "src", "alt", "href", "role"], YES = ["hidden", "disabled", "open"], EMPTY = ["img", "input", "br"];
class El {
  kids: El[] = []; up?: El; own = ""; heard = new Map<string, { f: Heard; early: boolean }[]>(); value = ""; checked = false; scrolled = 0; tabIndex = 0; returnValue = "";
  dataset: Record<string, string>;
  [more: string]: unknown;
  constructor(readonly tag: string, readonly attrs: Record<string, string>, readonly doc: Doc) {
    const key = (k: string) => `data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    this.dataset = new Proxy({} as Record<string, string>, { get: (_, k) => attrs[key(String(k))], set: (_, k, v) => ((attrs[key(String(k))] = String(v)), true), deleteProperty: (_, k) => delete attrs[key(String(k))], has: (_, k) => key(String(k)) in attrs });
    for (const a of ALIKE) Object.defineProperty(this, a, { get: () => attrs[a] ?? "", set: (v) => { attrs[a] = String(v); } });
    for (const a of YES) Object.defineProperty(this, a, { get: () => a in attrs, set: (v) => { const was = a in attrs; if (v) attrs[a] = ""; else delete attrs[a]; if (a === "open" && was !== !!v) this.fire("toggle", {}, false); } });
    this.value = attrs.value ?? "";
    this.checked = "checked" in attrs;
  }
  get tagName() { return this.tag.toUpperCase(); }
  get className() { return this.attrs.class ?? ""; }
  set className(v: string) { this.attrs.class = v; }
  get defaultValue() { return this.tag === "textarea" ? this.textContent : this.attrs.value ?? ""; }
  set defaultValue(v: string) { if (this.tag === "textarea") this.textContent = v; else this.attrs.value = v; }
  get defaultChecked() { return "checked" in this.attrs; }
  get parentElement() { return this.up; }
  get children() { return this.kids.filter((k) => k.tag !== TEXT); }
  get childElementCount() { return this.children.length; }
  get lastChild() { return this.kids.at(-1); }
  get nextElementSibling() { const all = this.up?.children ?? []; return all[all.indexOf(this) + 1]; }
  get previousElementSibling() { const all = this.up?.children ?? []; return all[all.indexOf(this) - 1]; }
  get textContent(): string { return this.own + this.kids.map((k) => k.textContent).join(""); }
  set textContent(v: string) { if (this.tag === TEXT) this.own = v; else this.replaceChildren(v); }
  get classList() { const all = () => this.className.split(" ").filter(Boolean); return { contains: (n: string) => all().includes(n), add: (n: string) => { this.className = [...all(), n].join(" "); }, remove: (n: string) => { this.className = all().filter((x) => x !== n).join(" "); }, toggle: (n: string, on = !all().includes(n)) => { this.className = [...all().filter((x) => x !== n), ...(on ? [n] : [])].join(" "); return on; } }; }
  *walk(): Generator<El> { for (const k of this.kids) { yield k; yield* k.walk(); } }
  matches(q: string): boolean {
    return parts(q, ",").some((one) => {
      const line = parts(one, " ");
      if (!fitsOne(this, line.pop()!)) return false;
      for (let e = this.up; e && line.length; e = e.up) if (fitsOne(e, line.at(-1)!)) line.pop();
      return !line.length;
    });
  }
  closest(q: string): El | null { return this.matches(q) ? this : (this.up?.closest(q) ?? null); }
  querySelectorAll(q: string) { return [...this.walk()].filter((e) => e.tag !== TEXT && e.matches(q)); }
  querySelector(q: string) { return this.querySelectorAll(q)[0] ?? null; }
  contains(e?: El): boolean { return !!e && (e === this || this.contains(e.up)); }
  put(at: number, all: (El | string)[]) { const these = all.map((k) => { const e = typeof k === "object" ? k : Object.assign(new El(TEXT, {}, this.doc), { own: String(k) }); e.remove(); e.up = this; return e; }); this.kids.splice(at, 0, ...these); }
  append(...all: (El | string)[]) { this.put(this.kids.length, all); }
  before(...all: El[]) { for (const e of all) e.remove(); this.up!.put(this.up!.kids.indexOf(this), all); }
  style = { kept: {} as Record<string, string>, setProperty(name: string, to: string) { this.kept[name] = to; } };
  replaceWith(e: El) { this.after(e); this.remove(); }
  after(...all: El[]) { for (const e of all) e.remove(); this.up!.put(this.up!.kids.indexOf(this) + 1, all); }
  get childNodes() { return this.kids; }
  remove() { if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this); this.up = undefined; }
  replaceChildren(...all: (El | string)[]) { for (const k of [...this.kids]) k.remove(); this.append(...all.filter((k) => k !== "")); }
  setAttribute(k: string, v: unknown) { this.attrs[k] = String(v); }
  getAttribute(k: string) { return this.attrs[k] ?? null; }
  removeAttribute(k: string) { delete this.attrs[k]; }
  addEventListener(name: string, f: Heard, early: unknown = false) { this.heard.set(name, [...(this.heard.get(name) ?? []), { f, early: early === true }]); }
  // First heard by those that listen early, from the outside in, also what doesn't rise. Then here and, if it rises, by all it stands in.
  // Any of them can stop it for the rest.
  fire(name: string, more: Record<string, unknown> = {}, rises = true) {
    let stopped = false, held = false; // held: this one may still hear it, those it stands in may not
    const e = { target: this, preventDefault: () => undefined, stopImmediatePropagation: () => { stopped = true; }, stopPropagation: () => { held = true; }, ...more }, line: El[] = [];
    for (let at: El | undefined = this as El; at; at = at.up) line.push(at);
    for (const at of [...line].reverse()) { if (held) break; for (const h of at.heard.get(name) ?? []) if (h.early && !stopped) h.f(e); }
    for (const at of rises ? line : [this as El]) {
      if (held) break;
      if (!stopped) (at[`on${name}`] as Heard | undefined)?.(e);
      for (const h of at.heard.get(name) ?? []) if (!h.early && !stopped) h.f(e);
    }
  }
  click(detail = 0) { if (!("disabled" in this.attrs)) this.fire("click", { detail }); }
  focus() { this.doc.active = this; }
  select() {}
  getBoundingClientRect() { return { top: 0, bottom: 10, left: 0, width: 10, height: 10 }; }
  scrollIntoView() { this.scrolled++; }
  showModal() { this.attrs.open = ""; }
  close(v = "") { delete this.attrs.open; this.returnValue = v; this.fire("close", {}, false); }
}
type Sent = { does: string; given: Record<string, unknown> };
type Answer = { status?: number; body?: unknown; text?: string; headers?: { get(name: string): string | null } };
// `stored` is what the tab keeps, so that a page opened again with it is the same tab.
const open = async (html: string, { server = () => ({ body: {} }), stored = new Map<string, string>(), path = "/create/tide/look", slug = "tide", hash = "", phone = false, more = {}, made = () => undefined }: { server?: (url: string, given?: Record<string, unknown>) => Answer | undefined; stored?: Map<string, string>; path?: string; slug?: string; hash?: string; phone?: boolean; more?: Record<string, unknown>; made?: (e: El) => void } = {}) => {
  const doc: Doc = {}, root = new El("html", { "data-tag": '"one"' }, doc), sent: Sent[] = [], went: string[] = [], turned: string[] = [], asked: string[] = [], scrolled: number[] = [], later: { at: number; f: () => void }[] = [];
  let now = 0;
  const grow = (at: El, html: string) => { for (const [, end, tag, attrs, text] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/g)) {
    if (text) at.append(plainText(text));
    else if (end) at = at.up!;
    else {
      const e = new El(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map((m) => [m[1], plainText(m[2] ?? "")])), doc);
      at.append(e);
      if (!EMPTY.includes(tag)) at = e;
    }
  } };
  grow(root, `<head><meta name="jauntcut" content="secret"></meta></head><body data-slug="${slug}">${html}<p class="hid" role="status" id="spoken"></p></body>`);
  for (const t of root.querySelectorAll("textarea")) t.value = t.textContent;
  const body = root.querySelector("body")!, location = { pathname: path.split("?")[0], search: path.includes("?") ? `?${path.split("?")[1]}` : "", hash, href: `http://here${path}`, origin: "http://here", reload: () => void went.push("reload"), assign: (to: unknown) => void went.push(String(to)), replace: (to: unknown) => void went.push(`instead ${String(to)}`) };
  const document = Object.assign(root, { documentElement: root, body, hidden: false, importNode: (e: El) => e, createElement: (tag: string) => { const e = new El(tag, {}, doc); made(e); return e; }, getElementById: (id: string) => root.querySelector(`#${id}`) });
  Object.defineProperty(document, "activeElement", { get: () => doc.active ?? body });
  const page = new El("window", {}, {});
  // The addresses one after another, as Back goes through them. Another address loads nothing.
  const past: { href: string; state: unknown }[] = [{ href: location.href, state: null }], goTo = (to: string) => { const u = new URL(to, location.href); Object.assign(location, { href: u.href, search: u.search }); };
  const history = {
    get state() { return past.at(-1)!.state; },
    replaceState: (state: unknown, _: string, to: unknown) => { turned.push(String(to)); goTo(String(to)); past[past.length - 1] = { href: location.href, state }; },
    pushState: (state: unknown, _: string, to: unknown) => { turned.push(`new ${String(to)}`); goTo(String(to)); past.push({ href: location.href, state }); },
    back: () => { if (past.length < 2) return; past.pop(); goTo(past.at(-1)!.href); page.fire("popstate"); },
  };
  runInContext(`{${CLIENT}}`, createContext({
    DOMParser: class { parseFromString(h: string) { const e = new El("html", {}, doc); grow(e, h); return e; } },
    ...more, document, location, URL, innerHeight: 800, innerWidth: 1280, scrollBy: (to: number | { top: number }, by = 0) => { scrolled.push(typeof to === "number" ? by : to.top); }, scrollTo: () => undefined, history, matchMedia: (q: string) => Object.assign(new El("media", {}, {}), { matches: phone ? /max-width/.test(q) : /min-width/.test(q) }), ResizeObserver: class { observe() { /* nothing changes its size here */ } },
    sessionStorage: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, String(v)), removeItem: (k: string) => void stored.delete(k) },
    addEventListener: (n: string, f: Heard) => page.addEventListener(n, f), setTimeout: (f: () => void, ms = 0) => (later.push({ at: now + ms, f }), later.at(-1)), clearTimeout: (t: unknown) => { const i = later.findIndex((l) => l === t); if (i >= 0) later.splice(i, 1); },
    fetch: async (url: string, o: { method?: string; body?: string } = {}) => {
      if (o.method === "HEAD" && asked.push(url)) return { ok: true, status: 200, headers: { get: () => '"one"' } };
      const given = o.body ? (JSON.parse(o.body) as Record<string, unknown>) : undefined;
      if (given) sent.push({ does: url, given });
      const a = server(url, given);
      if (!a) throw new Error("nobody is there");
      return { ok: (a.status ?? 200) < 300, status: a.status ?? 200, json: async () => a.body, text: async () => a.text ?? "", headers: a.headers ?? { get: () => null } };
    },
  }));
  const run = async (ms = 0) => {
    for (const end = now + ms; ; ) {
      for (let i = 0; i < 60; i++) await Promise.resolve();
      const next = later.sort((a, b) => a.at - b.at)[0];
      if (!next || next.at > end) { now = end; return; }
      later.shift();
      now = next.at;
      next.f();
    }
  };
  await run(100);
  const all = (q: string) => root.querySelectorAll(q), get = (q: string) => { const e = all(q)[0]; assert.ok(e, `no ${q} on the page`); return e; };
  const button = (label: string, at = root) => { const b = at.querySelectorAll("button").find((x) => x.textContent === label); assert.ok(b, `no button “${label}”`); return b; };
  return { all, get, button, run, sent, went, turned, scrolled, asked, stored, doc, body, history, page, foot: () => get(".foot").textContent, spoken: () => get("#spoken").textContent };
};
const job = (more: Partial<JobRecord> = {}): JobRecord => ({ id: 5, kind: "design", what: "Drawing the design", state: "going", said: [], input: {}, settled: false, began: "2026-12-31T00:00:00Z", ...more });
const follows = (states: object[]) => { let n = 0; return (url: string) => ({ body: url.startsWith("/job/") ? { id: 5, what: "Drawing the design", said: [], goOn: true, ...states[Math.min(n++, states.length - 1)] } : {} }); };
const inBar = (...jobs: JobRecord[]) => `<header>${nowHtml(jobs.map((j) => ({ slug: "tide", ...j })), () => "High tide")}<a class="b create" href="/create">Create post</a></header><main></main>`;

// ---- a job ----
test("a job that ends in the bar leaves it, and one line says so with the way there, also after the page has loaded again", async () => {
  const p = await open(inBar(job()), { server: follows([{ state: "going" }, { state: "done" }]), path: "/settings", slug: "" });
  assert.equal(p.all(".now").length, 1);
  await p.run(1500);
  assert.deepEqual([p.all(".now").length, p.went], [0, ["reload"]]);
  assert.equal(p.foot(), "Drawing the design is done.Open it");
  assert.equal(p.get(".foot a").href, "/create/tide");
  const again = await open("<main></main>", { stored: p.stored, path: "/settings", slug: "" });
  assert.deepEqual([again.foot(), again.get(".foot a").href], ["Drawing the design is done.Open it", "/create/tide"]);
  const later = await open("<main></main>", { stored: again.stored, path: "/settings", slug: "" });
  assert.equal(later.foot(), "", "it is said once");
});
test("research that began by itself leaves the bar without a word, and the page stays as it is", async () => {
  const p = await open(inBar(job({ kind: "research-idea", what: "Research: High tide", input: { idea: 1 } })), { server: follows([{ state: "going" }, { state: "done", what: "Research: High tide" }]), path: "/settings", slug: "" });
  assert.equal(p.all(".now").length, 1);
  await p.run(1500);
  assert.deepEqual([p.all(".now").length, p.went, p.foot()], [0, [], ""]);
});
test("while something is typed a page is not loaded again when a job in the bar ends", async () => {
  const p = await open(inBar(job()).replace("<main>", `<main>${group(field("note", "Note"))}`), { server: follows([{ state: "going" }, { state: "done" }]) });
  p.get("input").value = "mine";
  await p.run(1500);
  assert.deepEqual([p.went, p.all(".now").length, p.foot()], [[], 0, "Drawing the design is done.Open it"]);
});
test("while pictures are taken of a post nothing appears over it and nothing moves when a job in the bar ends, and it is said afterwards", async () => {
  const p = await open(inBar(job()), { server: follows([{ state: "going" }, { state: "done" }]), path: "/styles/learn/carousel", slug: "" });
  p.body.dataset.learning = "1";
  await p.run(1500);
  assert.deepEqual([p.foot(), p.all(".now").length, p.get(".last").textContent, p.went], ["", 1, "Done.", []]);
  const next = await open("<main></main>", { stored: p.stored, path: "/styles", slug: "" });
  assert.deepEqual([next.foot(), next.get(".foot a").href], ["Drawing the design is done.Open it", "/create/tide"]);
  assert.ok(CSS.includes("body[data-learning] .foot{display:none}"), "nor does a line that was there before");
});
test("a job that ended never takes the place of what an action said: it is said once that is closed", async () => {
  const said = "b.heic can’t be opened here. Save it as JPEG or PNG first.", over = JSON.stringify({ words: "Writing the text is done.", to: "/create/tide" });
  const p = await open("<main></main>", { stored: new Map([["said", said], ["over", over]]) });
  assert.equal(p.foot(), `${said}Close`);
  // Another page opened before it was closed.
  assert.equal((await open("<main></main>", { stored: new Map(p.stored) })).foot(), "Writing the text is done.Open it");
  p.button("Close").click(1);
  assert.deepEqual([p.foot(), p.get(".foot a").href], ["Writing the text is done.Open it", "/create/tide"]);
  assert.equal((await open("<main></main>", { stored: p.stored })).foot(), "", "it is said once");
});
test("what an action said and nobody closed is still there when a job ends, or the page changes, and the page loads again", async () => {
  const said = "b.heic can’t be opened here.", ends = follows([{ state: "going" }, { state: "done" }]);
  const p = await open(inBar(job()), { server: ends, stored: new Map([["said", said]]) });
  await p.run(1500);
  assert.deepEqual([p.foot(), p.went], [`${said}Close`, ["reload"]]);
  const again = await open("<main></main>", { stored: p.stored });
  assert.equal(again.foot(), `${said}Close`);
  again.button("Close").click(1);
  assert.equal(again.foot(), "Drawing the design is done.Open it");
  const typed = await open(`<main>${jobBox(job())}${group(field("a", "A"))}</main>`, { server: follows([{ state: "going" }, { state: "done" }]), stored: new Map([["said", said]]) });
  typed.get("input").value = "mine";
  await typed.run(1500);
  typed.button("Reload").click(1);
  assert.equal((await open("<main></main>", { stored: typed.stored })).foot(), `${said}Close`);
});
test("the panel says how much runs, how long each has been going and why one waits, and one that stands on the page too is said there only", async () => {
  const at = Date.now(), its = [{ id: 5, state: "going", began: new Date(at - 65_000).toISOString(), said: ["Reading a page"] }, { id: 6, state: "waiting", why: "It starts after “One”.", began: new Date(at).toISOString() }, { id: 7, state: "paused", why: "You have reached the limit", until: "2027-01-01T10:00:00Z" }] as Partial<JobRecord>[];
  let done = false;
  const p = await open(inBar(...its.map(job)).replace("<main>", `<main>${jobBox(job(its[0]))}`), { server: (url) => { const j = its.find((x) => url === `/job/${x.id}`); return { body: j ? { what: "x", said: [], goOn: true, ...j, ...(done && j.id === 5 ? { state: "done" } : {}) } : {} }; } });
  const row = (id: number) => p.get(`.now [data-job="${id}"]`).parentElement!, last = (id: number) => row(id).querySelectorAll(".last")[0].textContent;
  assert.deepEqual([p.get(".now summary").textContent, p.get(".now").className.split(" ").includes("on"), p.get(".now").open], ["Running1", true, false]);
  assert.match(row(5).querySelectorAll(".t")[0].textContent, /^1:0[5-9]$/);
  assert.deepEqual([6, 7].map((id) => row(id).querySelectorAll(".t")[0].textContent), ["", ""]);
  assert.deepEqual([last(5), last(6)], ["Reading a page", "Waiting. It starts after “One”."]);
  assert.match(last(7), /^Paused\. You have reached the limit\. You can continue after .+\.$/);
  assert.equal(row(5).querySelectorAll("a")[0].textContent, "High tide");
  p.button("Continue", row(7));
  done = true;
  await p.run(1500);
  assert.deepEqual([p.get(".now summary").textContent, p.all('.now [data-job="5"]').length, p.went, p.foot()], ["Waiting1", 0, ["reload"], ""]);
});
test("the panel stays as it was left when the page loads again, and closes by a press beside it or Escape", async () => {
  const p = await open(inBar(job()), { server: follows([{ state: "going" }]) }), now = () => p.get(".now");
  now().open = true;
  const again = await open(inBar(job()), { server: follows([{ state: "going" }]), stored: p.stored });
  assert.equal(again.get(".now").open, true);
  again.get("main").click(1);
  assert.equal(again.get(".now").open, false);
  assert.equal((await open(inBar(job()), { server: follows([{ state: "going" }]), stored: again.stored })).get(".now").open, false);
  for (const open of [true, false]) { again.get(".now").open = true; (open ? again.get(".now .last") : again.get(".now a")).click(1); assert.equal(again.get(".now").open, open, "only the way to a post closes it"); }
  again.get(".now").open = true;
  again.get(".now summary").fire("keydown", { key: "Escape" });
  assert.equal(again.get(".now").open, false);
});
test("what began elsewhere comes into the panel without loading the page, and what ended there leaves it", async () => {
  let runs = [job()];
  const p = await open(inBar(job()), { server: (url) => ({ body: url === "/job/running" ? { now: runs.length ? nowHtml(runs.map((j) => ({ slug: "tide", ...j })), () => "High tide") : "" } : { what: "x", said: [], goOn: true, state: "going", id: Number(url.slice(5)) } }) }), first = p.get(".now li");
  const look = async () => { p.page.fire("focus"); await p.run(100); return p.all(".now [data-job]").map((b) => (b as unknown as { dataset: { job: string } }).dataset.job); };
  runs = [job(), job({ id: 6, what: "Second" })];
  assert.deepEqual([await look(), p.get(".now summary").textContent, p.went], [["5", "6"], "Running2", []]);
  assert.equal(p.get(".now li"), first, "the one that is followed already was put in anew");
  p.button("Stop", p.get('.now [data-job="6"]')); // it is followed
  runs = [];
  assert.deepEqual(await look(), []);
  assert.equal(p.all(".now").length, 0);
  runs = [job({ id: 7 })];
  assert.deepEqual([await look(), p.get(".now summary").textContent], [["7"], "Running1"]);
});
test("one that waits for the plan's limit says when it starts, and nobody has to continue it", async () => {
  const p = await open(inBar(job({ state: "waiting" })), { server: follows([{ state: "waiting", why: "Your plan is at its limit", until: "2027-01-01T10:00:00Z" }]) });
  assert.match(p.get(".last").textContent, /^Waiting\. Your plan is at its limit\. It starts by itself after .+\.$/);
  assert.doesNotMatch(p.get(".last").textContent, /continue/);
});
test("a job in the bar that failed stays there and says why", async () => {
  const p = await open(inBar(job()), { server: follows([{ state: "going" }, { state: "failed", why: "The line is dead" }]) });
  await p.run(1500);
  assert.deepEqual([p.all(".now").length, p.get(".last").textContent, p.went], [1, "Failed. The line is dead.", []]);
  p.button("Continue");
});
test("what a command said stands behind Show details", async () => {
  const p = await open(`<main>${jobBox(job())}</main>`, { server: follows([{ state: "failed", why: `It stopped. Try again${DETAILS}exit 1: <b>` }]) });
  assert.equal(p.get(".last").textContent, "Failed. It stopped. Try again.");
  assert.deepEqual([p.get("details summary").textContent, p.get("details p").textContent, "open" in p.get("details").attrs], ["Show details", "exit 1: <b>", false]);
  assert.doesNotMatch(jobBox(job({ why: `It stopped${DETAILS}exit 1` })), /exit 1|Details/, "nor before the script has run");
});
test("a job says how it stands", async () => {
  for (const [state, words] of [
    [{ state: "waiting" }, "Waiting. It starts by itself."], [{ state: "waiting", why: "It starts after “One”." }, "Waiting. It starts after “One”."],
    [{ state: "going" }, "Starting"], [{ state: "going", why: "Writing (20 seconds)" }, "Writing (20 seconds)"], [{ state: "going", why: "No answer for 40 seconds. You can wait or press Stop" }, "No answer for 40 seconds. You can wait or press Stop."], [{ state: "stopped" }, "Stopped."],
  ] as const) assert.equal((await open(`<main>${jobBox(job())}</main>`, { server: follows([state]) })).get(".last").textContent, words);
  const p = await open(`<main>${jobBox(job())}</main>`, { server: follows([{ state: "paused", why: "You have reached the limit", until: "2026-12-31T10:00:00Z" }]) });
  assert.match(p.get(".last").textContent, /^Paused\. You have reached the limit\. You can continue after .+\.$/);
});
test("Stop asks only when the job can't be continued, and says what is lost", async () => {
  const plain = await open(`<main>${jobBox(job())}</main>`, { server: follows([{ state: "going", goOn: true }]) });
  plain.button("Stop").click(1);
  await plain.run();
  assert.deepEqual([plain.all("dialog").length, plain.sent.map((s) => s.does)], [0, ["/do/job/stop"]]);
  for (const [paid, asks] of [[false, "Stop this? It can’t continue from here, so next time it starts from the beginning."], [true, "Stop this? If ElevenLabs has already started, you may be charged. A recording that still arrives is kept, and you can use it without paying again."]] as const) {
    const p = await open(`<main>${jobBox(job())}</main>`, { server: follows([{ state: "going", goOn: false, paid }]) });
    p.button("Stop").click(1);
    await p.run();
    assert.equal(p.get("dialog p").textContent, asks);
    assert.deepEqual([p.all("dialog button").map((b) => b.textContent), p.button("Stop", p.get("dialog")).matches(".bad")], [["Stop", "Keep going"], true]);
    p.button("Keep going").click(1);
    await p.run();
    assert.equal(p.sent.length, 0);
    p.button("Stop").click(1);
    await p.run();
    p.button("Stop", p.get("dialog")).click(1);
    await p.run();
    assert.deepEqual(p.sent.map((s) => s.does), ["/do/job/stop"]);
  }
  const waits = await open(`<main>${jobBox(job())}</main>`, { server: follows([{ state: "waiting", goOn: false }]) });
  waits.button("Stop").click(1);
  await waits.run();
  assert.equal(waits.all("dialog").length, 0, "nothing is lost of one that has not begun");
});

// ---- pressing ----
test("a question has its own words on its buttons, and its yes is red where something is lost", async () => {
  const p = await open(`<main>${act("Delete", "styles/delete", { id: 1 }, { ask: "Delete it?", bad: true, no: "Keep it" })}${act("Make", "look/make", {}, { ask: "Make it?" })}</main>`);
  p.button("Delete").click(1);
  await p.run();
  assert.deepEqual(p.all("dialog button").map((b) => [b.textContent, b.matches(".bad")]), [["Delete", true], ["Keep it", false]]);
  p.button("Keep it").click(1);
  await p.run();
  p.button("Make").click(1);
  await p.run();
  assert.deepEqual(p.all("dialog button").map((b) => [b.textContent, b.matches(".bad")]), [["Make", false], ["Cancel", false]]);
});
test("a question can ask for words: they are filled in, sent with the button, and there again when they were refused", async () => {
  const words = [{ name: "name", label: "Name", value: "Sea chart copy", most: 40 }, { name: "says", label: "Short description", value: "Ships", most: 160, rows: 2 }];
  const p = await open(`<main>${act("Make a copy", "styles/copy", { id: "a" }, { ask: "Make a copy", yes: "Save", words })}</main>`, { slug: "", server: () => ({ status: 400, body: { why: "There is already a style called Mine" } }) }), typed = () => p.all("dialog input, dialog textarea").map((f) => [f.name, f.value]);
  p.button("Make a copy").click(1);
  await p.run();
  assert.deepEqual([typed(), p.all("dialog button").map((b) => b.textContent), p.all("dialog .field").length], [[["name", "Sea chart copy"], ["says", "Ships"]], ["Save", "Cancel"], 2]);
  p.all("dialog input")[0].value = "Mine";
  p.button("Cancel").click(1);
  await p.run();
  assert.equal(p.sent.length, 0);
  p.button("Make a copy").click(1);
  await p.run();
  assert.deepEqual(typed()[0], ["name", "Sea chart copy"], "what was cancelled is not kept");
  p.all("dialog input")[0].value = "Mine";
  p.button("Save", p.get("dialog")).click(1);
  await p.run();
  assert.deepEqual(p.sent.map((s) => [s.does, s.given]), [["/do/styles/copy", { id: "a", name: "Mine", says: "Ships" }]]);
  assert.match(p.get("main").textContent, /There is already a style called Mine/);
  p.button("Make a copy").click(1);
  await p.run();
  assert.deepEqual(typed()[0], ["name", "Mine"]);
});
test("a second press of a double-click answers no question, and a press beside one closes it only once it could be read", async () => {
  let now = 1000;
  class Clock extends Date { static now() { return now; } }
  const p = await open(`<main>${act("Delete", "styles/delete", { id: 1 }, { ask: "Delete it?", bad: true })}</main>`, { more: { Date: Clock } });
  p.button("Delete").click(1);
  await p.run();
  p.button("Delete", p.get("dialog")).click(2);
  p.get("dialog").click(1);
  await p.run();
  assert.deepEqual([p.all("dialog").length, p.sent.length], [1, 0]);
  now += 500;
  p.get("dialog").click(1);
  await p.run();
  assert.deepEqual([p.all("dialog").length, p.sent.length], [0, 0], "later it closes, and that is a no");
  p.button("Delete").click(1);
  await p.run();
  p.button("Delete", p.get("dialog")).click(1);
  await p.run();
  assert.deepEqual(p.sent.map((x) => x.does), ["/do/styles/delete"]);
});
test("why something did not work can end with the way to the right page", async () => {
  const p = await open(`<main>${act("Open", "learn/link")}</main>`, { server: () => ({ status: 400, body: { why: "This is a video", see: { go: "/styles/learn/from-video", label: "Learn from a <b>video</b>" } } }) });
  p.button("Open").click();
  await p.run();
  assert.equal(p.get(".why").textContent, "This is a video. Learn from a <b>video</b>", "its words are text");
  assert.deepEqual(p.all(".why a").map((a) => a.attrs.href), ["/styles/learn/from-video"]);
});
test("why something did not work is read out with its button, and only as long as it is there", async () => {
  let why: string | undefined = "Too long";
  const p = await open(`<main>${act("Save", "words/save")}</main>`, { server: () => (why ? { status: 400, body: { why } } : { body: {} }) }), b = p.button("Save");
  b.click(1);
  await p.run();
  assert.deepEqual([p.get(".why").textContent, b.attrs["aria-describedby"]], ["Too long", p.get(".why").id]);
  assert.ok(b.attrs["aria-describedby"]);
  why = undefined;
  b.click(1);
  await p.run();
  assert.deepEqual([p.all(".why").length, b.attrs["aria-describedby"]], [0, undefined]);
});
test("what can't be reached or was not answered says what to do", async () => {
  for (const [server, words] of [[() => undefined, "Jauntcut is not responding. Check that it is still running in the Terminal"], [() => ({ status: 500, body: {} }), "That did not work. Reload the page and check before you try again"]] as const) {
    const p = await open(`<main>${act("Save", "words/save")}</main>`, { server });
    p.button("Save").click(1);
    await p.run();
    assert.equal(p.get(".why").textContent, words);
  }
  const old = await open(`<main>${act("Save", "words/save")}</main>`, { server: () => ({ status: 409, body: { old: true, why: "Reload the page" } }) });
  old.button("Save").click(1);
  await old.run();
  assert.equal(old.foot(), "Jauntcut was restarted. Reload this page.Reload");
});
test("Enter presses the button that belongs to the field, and never one that asks, is hidden or is another part's", async () => {
  const enter = async (html: string) => { const p = await open(`<main>${html}</main>`); p.get("input").fire("keydown", { key: "Enter" }); await p.run(); return p.sent.map((s) => s.does.slice(4)).join(); };
  const f = field("a", "A"), other = act("Other", "x/other"), quiet = act("Quiet", "x/quiet", {}, { quiet: true }), asks = act("Asks", "x/asks", {}, { quiet: true, ask: "Sure?" });
  assert.equal(await enter(group(`${other}<div class="pair">${f}${act("Pair", "x/pair", {}, { quiet: true })}</div>`)), "x/pair");
  assert.equal(await enter(group(`${f}${quiet}${other}`)), "x/other");
  assert.equal(await enter(group(`${f}${asks}${quiet}`)), "x/quiet");
  assert.equal(await enter(group(`${f}${asks}`)), "");
  assert.equal(await enter(group(`${f}${group(other)}`)), "", "a button of a part inside it");
  assert.equal(await enter(group(`${f}<div hidden>${other}</div>${quiet}`)), "x/quiet");
  assert.equal(await enter(group(`${f}${act("Off", "x/off", {}, { off: "Not yet" })}`)), "");
  assert.equal(await enter(`${f}${other}`), "", "a field in no part");
  assert.equal(await enter(group(`${filterBox("ideas", "Search", { name: "topic" })}${other}`)), "", "a search never starts a job");
});
test("after an action the button that was pressed has the focus again, also in a part that was folded or not chosen", async () => {
  const html = `<main>${picks("line", [{ key: 1, html: "One" }, { key: 2, html: "Two" }])}${panels("line", [{ key: 1, html: "x" }, { key: 2, html: more("More", act("Save", "words/save", { n: 2 })) }])}</main>`;
  for (const detail of [0, 1]) {
    const p = await open(html);
    p.button("Two").click(1);
    p.get("details").open = true;
    p.button("Save").click(detail);
    await p.run();
    assert.deepEqual(p.went, ["reload"]);
    const again = await open(html, { stored: p.stored });
    assert.deepEqual([again.doc.active?.textContent, again.get("details").open, again.get("#line-2").hidden], ["Save", true, false]);
    assert.equal("data-still" in again.button("Save").attrs, detail === 1, "who used the mouse sees no ring");
  }
});

// ---- what is typed ----
test("what was typed and comes back opens the part it is in", async () => {
  const html = `<main>${more("Edit", more("Deeper", group(field("a", "A"))))}${more("Other", group(field("b", "B")))}</main>`, p = await open(html);
  p.get("input").value = "mine";
  p.get("input").fire("input");
  const again = await open(html, { stored: p.stored });
  assert.equal(again.get("input").value, "mine");
  assert.deepEqual(again.all("details").map((d) => d.open), [true, true, false]);
});
test("a page that changed while something is typed offers to load again, and says that it is kept", async () => {
  const p = await open(`<main>${jobBox(job())}${group(field("a", "A"))}</main>`, { server: follows([{ state: "going" }, { state: "done" }]) });
  p.get("input").value = "mine";
  await p.run(1500);
  assert.deepEqual([p.went, p.foot()], [[], "Drawing the design is done. What you typed is kept.Reload"]);
});

// ---- lists ----
test("how many fit is said once, a moment after the last key", async () => {
  const p = await open(`<main>${group(`${filterBox("ideas", "Search")}${only("ideas", [{ tag: "tip", label: "Tips" }])}<ul id="ideas"><li data-tag="tip">Tea in Assam</li><li>Tides</li><li>Trains</li></ul>`)}</main>`), box = p.get("input");
  const type = (v: string) => { box.value = v; box.fire("input"); };
  assert.equal(p.spoken(), "", "nothing before something is typed");
  type("t");
  await p.run(300);
  type("ti");
  await p.run(300);
  assert.equal(p.spoken(), "");
  await p.run(200);
  assert.equal(p.spoken(), "1 idea shown");
  type("t");
  await p.run(500);
  assert.equal(p.spoken(), "3 ideas shown");
  type("zebra");
  await p.run(500);
  assert.equal(p.spoken(), "No idea matches");
  type("");
  p.button("Tips").click(1);
  await p.run(500);
  assert.equal(p.spoken(), "1 idea shown");
});
test("a filter that was kept doesn't hide the row the address points to", async () => {
  const html = `<main>${group(`${only("ideas", [{ tag: "tip", label: "Tips" }])}<ul id="ideas"><li id="idea-1" data-tag="tip">Tea</li><li id="idea-2">Tides</li></ul>`)}</main>`, p = await open(html);
  p.button("Tips").click(1);
  assert.deepEqual(p.all("li").map((l) => l.hidden), [false, true]);
  assert.deepEqual((await open(html, { stored: p.stored })).all("li").map((l) => l.hidden), [false, true]);
  const to = await open(html, { stored: p.stored, hash: "#idea-2" });
  assert.deepEqual(to.all("li").map((l) => l.hidden), [false, false]);
});
test("on a phone the chosen part comes into view with its heading, and one button leads back to the list", async () => {
  const html = `<main>${picks("line", [{ key: 1, html: "One" }, { key: 2, html: "Two" }])}${panels("line", [{ key: 1, html: "<h2>Line 1</h2>" }, { key: 2, html: "<h2>Line 2</h2>" }])}${picks("small", [{ key: 1, html: "Three" }], undefined, { row: true })}${panels("small", [{ key: 1, html: "<h2>Small</h2>" }])}</main>`, p = await open(html, { phone: true });
  p.button("Two").click(1);
  assert.deepEqual([p.get("#line-2").scrolled, p.doc.active?.textContent, p.get("#line-2 h2").tabIndex], [1, "Line 2", -1]);
  p.button("Two").click(1);
  assert.equal(p.all("#line-2 .back-up").length, 1);
  p.get("#line-2 .back-up").click(1);
  assert.deepEqual([p.doc.active?.textContent, p.button("Two").scrolled], ["Two", 1]);
  assert.equal(p.all("#small-1 .back-up").length, 0, "a row of small pictures stands beside its part");
  const wide = await open(html);
  wide.button("Two").click(1);
  assert.deepEqual([wide.get("#line-2").scrolled, wide.doc.active], [0, undefined]);
});
test("Edit the text, opened for one line of the preview, is open for the others until it is closed", async () => {
  const html = `<main><div data-live data-spots="spot"><iframe src="http://live/x"></iframe><p data-live-wrong hidden></p>${picks("spot", [1, 2].map((key) => ({ key, html: String(key) })), undefined, { row: true })}${panels("spot", [1, 2].map((key) => ({ key, html: `${more("Edit the text", "x")}${more("Swap the photo", "y")}` })))}</div></main>`;
  const p = await open(html), all = () => p.all("details").map((d) => d.open);
  assert.deepEqual(all(), [false, false, false, false]);
  p.get("details").open = true;
  assert.deepEqual(all(), [true, false, true, false]);
  assert.deepEqual((await open(html, { stored: p.stored })).all("details").map((d) => d.open), [true, false, true, false], "also after it was saved");
  p.all("details")[2].open = false;
  assert.deepEqual(all(), [false, false, false, false]);
});

// ---- typing on a slide ----
const slidePage = ({ title = "Bring a hat", version = "v1", bar = "Approve", ask, off }: { title?: string; version?: string; bar?: string; ask?: string; off?: string } = {}) => `<main><div data-live="2" data-spots="spot"><div data-anew="top"><p>${bar} soon</p></div><iframe src="http://live:1/x"></iframe><p data-live-wrong hidden></p>${picks("spot", [1, 2].map((key) => ({ key, html: String(key) })), 1, { row: true })}${panels("spot", [1, 2].map((key) => ({ key, html: `panel ${key}` })), 1)}${[1, 2].map((n) => `<div data-types="${n}" data-group="type-${n}"><textarea name="w-title" hidden>${n === 1 ? title : "Go early"}</textarea><div class="unseen">${act("Save the text", "words/type", { slug: "tide", n, version }, { ask, off })}</div></div>`).join("")}${act("Reset", "look/reset", { version }, { ask: "Undo all?", yes: "Reset" }).replace("<button ", "<button data-clears ")}</div></main><div class="bar">${bar}</div>`;
// The page with a frame that notes what it is told. `says` is what comes from it, as a real one would send it.
const typing = async (given: Parameters<typeof slidePage>[0] = {}, o: Parameters<typeof open>[1] = {}) => {
  const p = await open(slidePage(given), o), told: unknown[] = [], frame = p.get("iframe"), window = { postMessage: (m: { live: unknown }, to: string) => { assert.equal(to, "http://live:1"); told.push(JSON.parse(JSON.stringify(m.live))); } };
  frame.contentWindow = window;
  const says = (live: unknown, more: object = {}) => p.page.fire("message", { data: { live }, source: window, origin: "http://live:1", ...more });
  const write = async (n: number, text: string, key = "title") => { says({ typing: true }); says({ typed: { n, key, text } }); says({ typing: false }); await p.run(100); };
  return { ...p, told, frame, says, write, field: (n: number) => p.all("textarea")[n - 1], whys: () => p.all(".why").map((e) => e.textContent) };
};
test("a text typed on a slide is saved once it is left, and the page follows without loading again", async () => {
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: slidePage({ title: "Take a hat", version: "v2", bar: "Make the pictures" }), headers: { get: () => '"two"' } }) });
  p.says({ ready: true });
  assert.deepEqual(p.told, [{ write: true }]);
  p.frame.focus();
  await p.write(1, "Take a hat");
  assert.deepEqual(p.sent, [{ does: "/do/words/type", given: { slug: "tide", "w-title": "Take a hat", n: 1, version: "v1" } }]);
  assert.deepEqual([p.went, p.get(".bar").textContent, p.get("[data-anew]").textContent, p.field(1).value, p.field(1).defaultValue], [[], "Make the pictures", "Make the pictures soon", "Take a hat", "Take a hat"]);
  // All that is sent from now on is for the page as it is now, and the check of the address too.
  for (const b of p.all("[data-do]")) assert.equal(JSON.parse(b.dataset.with).version, "v2");
  assert.equal(p.body.up!.dataset.tag, '"two"');
});
test("what the frame says counts only for a known text, and only once somebody typed there", async () => {
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: slidePage({ title: "Take a hat" }) }) });
  p.says({ ready: true });
  await p.write(1, "Nobody typed this"); // the frame never had the focus
  p.frame.focus();
  p.says({ typing: true });
  for (const typed of [{ n: 9, key: "title", text: "x" }, { n: 1, key: "other", text: "x" }, { n: 1, key: "title", text: "  " }, { n: 1, key: "title", text: 5 }, { n: 1, key: "title", text: "x".repeat(2001) }]) p.says({ typed });
  p.says({ typed: { n: 1, key: "title", text: "From elsewhere" } }, { origin: "http://other" });
  p.says({ typed: { n: 1, key: "title", text: "From elsewhere" } }, { source: {} });
  await p.run(100);
  assert.deepEqual([p.sent, p.field(1).value], [[], "Bring a hat"]);
  await p.write(1, "Take a hat");
  assert.equal(p.sent.length, 1);
});
test("two texts typed one after the other are saved one after the other, the second for the page as the first left it", async () => {
  let version = 1;
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? (version++, { body: {} }) : { text: slidePage({ title: "Take a hat", version: `v${version}` }) }) });
  p.says({ ready: true });
  p.frame.focus();
  p.says({ typing: true });
  p.says({ typed: { n: 1, key: "title", text: "Take a hat" } });
  p.says({ typed: { n: 2, key: "title", text: "Go at dawn" } });
  assert.equal(p.sent.length <= 1, true);
  await p.run(100);
  assert.deepEqual(p.sent.map((s) => [s.given.n, s.given.version, s.given["w-title"]]), [[1, "v1", "Take a hat"], [2, "v2", "Go at dawn"]]);
});
test("a text that is refused stays on the slide and is there again after a reload, until Undo", async () => {
  const server = (url: string) => (url.startsWith("/do/") ? { status: 400, body: { why: "Not saved. “4,731” has no source." } } : { text: slidePage() }), p = await typing({}, { server });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Bring 4,731 hats");
  assert.match(p.whys().join(), /Not saved\. “4,731” has no source\..*Undo/);
  assert.deepEqual([p.field(1).value, p.field(1).defaultValue, p.went], ["Bring 4,731 hats", "Bring a hat", []]);
  const again = await typing({}, { server, stored: p.stored });
  again.says({ ready: true });
  await again.run(100);
  assert.deepEqual(again.told, [{ write: true }, { put: { n: 1, key: "title", text: "Bring 4,731 hats" } }]);
  assert.match(again.whys().join(), /has no source/);
  again.button("Undo").click();
  assert.deepEqual([again.told.at(-1), again.field(1).value, again.whys()], [{ put: { n: 1, key: "title", text: "Bring a hat", saved: true } }, "Bring a hat", []]);
  const last = await typing({}, { server, stored: again.stored });
  last.says({ ready: true });
  assert.deepEqual(last.told, [{ write: true }]);
});
test("where saving asks first, No puts the saved text back on the slide", async () => {
  const p = await typing({ ask: "The file was edited by hand. Save it?" });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Take a hat");
  assert.deepEqual(p.sent, []);
  p.get("dialog").close("");
  await p.run(100);
  assert.deepEqual([p.sent, p.told.at(-1), p.field(1).value], [[], { put: { n: 1, key: "title", text: "Bring a hat", saved: true } }, "Bring a hat"]);
});
test("a page that became another one loads again, but not while somebody types", async () => {
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: "<main><p>Something works on it</p></main>" }) });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Take a hat");
  assert.deepEqual(p.went, ["reload"]);
  const q = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: "<main></main>" }) });
  q.says({ ready: true });
  q.frame.focus();
  q.says({ typing: true });
  q.says({ typed: { n: 1, key: "title", text: "Take a hat" } });
  await q.run(200);
  assert.deepEqual(q.went, []);
  q.says({ typing: false });
  await q.run(100);
  assert.deepEqual(q.went, ["reload"]);
});
test("an older text that was never saved does not come over a newer one: it is only said what it was", async () => {
  const p = await typing({}, { server: () => undefined }); // nobody answers, so it stays unsaved
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Ride the train");
  const next = await typing({ title: "Walk along the coast" }, { stored: p.stored });
  next.says({ ready: true });
  await next.run(200);
  assert.deepEqual([next.sent, next.field(1).value, next.told], [[], "Walk along the coast", [{ write: true }]]);
  assert.match(next.foot(), /Not saved, as the slide has a newer text: “Ride the train”/);
  // Where it was saved after all, and only the answer never came, there is nothing to say.
  const same = await typing({ title: "Ride the train" }, { stored: p.stored });
  same.says({ ready: true });
  await same.run(200);
  assert.deepEqual([same.sent, same.foot()], [[], ""]);
});
test("what is being typed is kept in the tab with every letter, and no page loads by itself meanwhile", async () => {
  const p = await typing({}, { server: () => ({ body: {} }) });
  p.says({ ready: true });
  p.frame.focus();
  p.says({ typing: true });
  p.says({ draft: { n: 1, key: "title", text: "Take a ha" } });
  await p.run(200);
  assert.deepEqual(p.sent, []);
  const next = await typing({}, { stored: p.stored });
  assert.equal(next.field(1).value, "Take a ha");
  const busy = await typing({}, { server: (url) => (url.startsWith("/job/") ? { body: { id: 5, what: "Drawing", state: "done", said: [] } } : { body: {} }), more: {} });
  busy.says({ ready: true });
  busy.frame.focus();
  busy.says({ typing: true });
  busy.page.fire("focus");
  await busy.run(300);
  assert.deepEqual(busy.went, []);
});
test("one refused text holds no other one of its slide back, and Undo takes only that one back", async () => {
  const two = (title: string, how: string) => slidePage({ title }).replace('<div class="unseen">', `<textarea name="w-how" hidden>${how}</textarea><div class="unseen">`);
  let how = "Any hat";
  const server = (url: string, given?: Record<string, unknown>) => (!url.startsWith("/do/") ? { text: two("Bring a hat", how) } : "w-title" in given! ? { status: 400, body: { why: "Not saved. “4,731” has no source." } } : ((how = String(given!["w-how"])), { body: {} }));
  const p = await open(two("Bring a hat", how), { server }), frame = p.get("iframe"), window = { postMessage: () => undefined };
  frame.contentWindow = window;
  frame.focus();
  const write = async (key: string, text: string) => { for (const live of [{ typing: true }, { typed: { n: 1, key, text } }, { typing: false }]) p.page.fire("message", { data: { live }, source: window, origin: "http://live:1" }); await p.run(100); };
  await write("title", "Bring 4,731 hats");
  await write("how", "A wide one");
  assert.deepEqual([how, p.get('[name="w-title"]').value, p.get('[name="w-how"]').defaultValue], ["A wide one", "Bring 4,731 hats", "A wide one"]);
  assert.match(p.all(".why").map((e) => e.textContent).join(), /has no source/);
  p.button("Undo").click();
  await p.run(100);
  assert.deepEqual([p.get('[name="w-title"]').value, p.get('[name="w-how"]').value, p.all(".why").length], ["Bring a hat", "A wide one", 0]);
});
test("slides that changed elsewhere between a save and its answer load again, so that nothing lands on another slide", async () => {
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: slidePage({ title: "Take a hat" }).replace("Go early", "Another slide now") }) });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Take a hat");
  assert.deepEqual([p.went, p.field(2).defaultValue], [["reload"], "Go early"]);
});
test("once a text is left, nothing more is taken from the frame until somebody types there again", async () => {
  const p = await typing({}, { server: (url) => (url.startsWith("/do/") ? { body: {} } : { text: slidePage({ title: "Take a hat" }) }) });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Take a hat");
  p.says({ typed: { n: 2, key: "title", text: "By itself" } });
  await p.run(100);
  assert.equal(p.sent.length, 1);
});
test("while something works on the post nothing can be typed, and the frame is not asked for it", async () => {
  const p = await typing({ off: "Wait until the current job is done" });
  p.says({ ready: true });
  assert.deepEqual(p.told, []);
});
test("Reset takes along what was typed and never saved", async () => {
  const server = (url: string, given?: Record<string, unknown>) => (url === "/do/words/type" ? { status: 400, body: { why: "No" } } : url === "/do/look/reset" ? { body: { go: "/create/tide/look" } } : given ? undefined : { text: slidePage() }), p = await typing({}, { server });
  p.says({ ready: true });
  p.frame.focus();
  await p.write(1, "Bring 4,731 hats");
  p.button("Reset").click();
  await p.run(500);
  p.button("Reset", p.get("dialog")).click();
  await p.run(100);
  assert.ok(p.sent.some((s) => s.does === "/do/look/reset"));
  const next = await typing({}, { server, stored: p.stored });
  assert.equal(next.field(1).value, "Bring a hat");
});

// ---- slides that change places ----
const moving = (off?: string) => `<main>${picks("spot", [1, 2, 3, 4, 5].map((key) => ({ key, label: `Slide ${key}`, html: `<span>${key}</span>` })), 3, { row: true, key: "slide" })}<div data-mover="spot">${act("Move", "look/order", { slug: "tide", version: "v1" }, { off })}</div></main>`;
const shown = (p: Awaited<ReturnType<typeof open>>) => p.all("[data-pick]").map((b) => b.dataset.pick.slice(5)).join("");
test("Option and an arrow key move a slide one place, never past the cover or the last one, and the focus stays on it", async () => {
  const p = await open(moving(), { server: () => ({ body: { go: "/create/tide/look?slide=2" } }) }), key = (n: number, more: object) => { const b = p.get(`[data-pick="spot-${n}"]`); b.focus(); b.fire("keydown", { altKey: true, ...more }); };
  for (const [n, k] of [[2, "ArrowLeft"], [4, "ArrowRight"], [1, "ArrowRight"], [5, "ArrowLeft"]] as const) key(n, { key: k });
  key(3, { key: "ArrowLeft", altKey: false });
  await p.run(50);
  assert.deepEqual([p.sent, shown(p)], [[], "12345"]);
  key(3, { key: "ArrowLeft" });
  await p.run(50);
  assert.deepEqual([shown(p), p.sent.map((s) => [s.does, s.given.n, s.given.order])], ["13245", [["/do/look/order", 3, [1, 3, 2, 4, 5]]]]);
  const next = await open(moving(), { stored: p.stored });
  assert.equal(next.doc.active?.dataset.pick, "spot-3");
});
test("a move that is refused puts the slides back", async () => {
  const p = await open(moving(), { server: () => ({ status: 400, body: { why: "The slides changed" } }) });
  p.get('[data-pick="spot-3"]').fire("keydown", { altKey: true, key: "ArrowRight" });
  assert.equal(shown(p), "12435");
  await p.run(50);
  assert.deepEqual([shown(p), p.all(".why").map((e) => e.textContent)], ["12345", ["The slides changed"]]);
});
test("a finger that scrolls moves no slide, and one that rests on a slide for a moment takes it along", async () => {
  const p = await open(moving(), { server: () => ({ body: {} }) }), three = p.get('[data-pick="spot-3"]'), strip = p.get("#spot-list"), at = (clientX: number) => ({ clientX, clientY: 0, pointerType: "touch" });
  (p.body.up as unknown as { elementFromPoint: () => El }).elementFromPoint = () => p.get('[data-pick="spot-4"]');
  const stopped = () => { let n = 0; strip.fire("touchmove", { preventDefault: () => void n++ }); return n; };
  three.fire("pointerdown", at(5));
  p.page.fire("pointermove", at(40));
  await p.run(500);
  assert.deepEqual([stopped(), shown(p)], [0, "12345"]);
  p.page.fire("pointerup");
  three.fire("pointerdown", at(5));
  await p.run(400);
  assert.equal(stopped(), 1);
  p.page.fire("pointermove", at(8));
  p.page.fire("pointerup");
  await p.run(50);
  assert.deepEqual(p.sent.map((s) => s.given.order), [[1, 2, 4, 3, 5]]);
});

// ---- menus, switches and a list narrowed from the side ----
const menuPage = `<main>${moreMenu("Tides", [{ label: "Open", to: "/ideas" }, { label: "Delete", does: "idea/drop", given: { id: 1 }, ask: "Delete it?", bad: true }])}${moreMenu("Moon", [{ label: "Copy", to: "/styles" }])}<p>words</p></main>`;
test("one menu is open at a time, and a press outside or Tab out of it closes it", async () => {
  const p = await open(menuPage), [a, b] = p.all("details");
  a.open = true;
  assert.deepEqual([a.open, b.open], [true, false]);
  b.open = true;
  assert.deepEqual([a.open, b.open], [false, true]);
  p.get("p").click(1);
  assert.equal(b.open, false);
  a.open = true;
  a.querySelector("a")!.fire("focusin");
  assert.equal(a.open, true, "what stands in it can have the focus");
  p.get("p").fire("focusin");
  assert.equal(a.open, false);
});
test("in a menu Escape goes back to its button, and the arrow keys go round", async () => {
  const p = await open(menuPage), m = p.all("details")[0], top = m.querySelector("summary")!, press = (key: string) => (p.doc.active ?? top).fire("keydown", { key });
  top.focus();
  press("ArrowDown");
  assert.deepEqual([m.open, p.doc.active?.textContent], [true, "Open"]);
  press("ArrowDown");
  assert.equal(p.doc.active?.textContent, "Delete");
  press("ArrowDown");
  assert.equal(p.doc.active?.textContent, "Open");
  press("ArrowUp");
  assert.equal(p.doc.active?.textContent, "Delete");
  press("Escape");
  assert.equal(m.open, false);
  assert.ok(p.doc.active === top);
});
test("a form that is done with stays folded when the page has loaded again, and what folds it has the focus", async () => {
  const pressed = () => new Map([["pressed", JSON.stringify({ is: "finish/posted" + JSON.stringify({ slug: "tide" }), byKey: true })]]);
  const folded = more("I also posted it somewhere else", act("Mark as posted", "finish/posted", { slug: "tide" }));
  const shut = await open(`<main><div data-shut>${folded}</div></main>`, { stored: pressed() }), other = await open(`<main>${folded}</main>`, { stored: pressed() });
  assert.deepEqual([shut.all("details")[0].open, shut.doc.active === shut.get("summary")], [false, true]);
  assert.deepEqual([other.all("details")[0].open, other.doc.active === other.button("Mark as posted")], [true, true], "any other fold shows its button again");
});
test("a question asked from a menu doesn't close it, and only its yes sends anything", async () => {
  const p = await open(menuPage), m = p.all("details")[0];
  m.open = true;
  p.button("Delete", m).click(1);
  await p.run();
  assert.equal(p.sent.length, 0);
  p.get("dialog").fire("click");
  assert.equal(m.open, true);
});
test("a switch saves at once and says so, without loading the page again", async () => {
  const p = await open(`<main>${toggle("facts", "Facts", false, "settings/kind", { kind: "facts" })}</main>`, { slug: "", path: "/settings" }), f = p.get("input");
  f.checked = true;
  f.fire("change");
  await p.run(400);
  assert.deepEqual(p.sent.map((s) => s.given), [{ kind: "facts", facts: true }]);
  assert.match(p.sent[0].does, /settings\/kind$/);
  assert.deepEqual([p.get(".saved").textContent, p.spoken(), p.went, f.checked, f.disabled], ["Saved", "Saved", [], true, false]);
});
test("a switch that could not be saved goes back and says why", async () => {
  const p = await open(`<main>${toggle("facts", "Facts", true, "settings/kind")}</main>`, { slug: "", path: "/settings", server: () => ({ status: 400, body: { why: "Keep at least one kind" } }) }), f = p.get("input");
  f.checked = false;
  f.fire("change");
  await p.run();
  assert.deepEqual([f.checked, f.disabled, p.all(".saved").length], [true, false, 0]);
  assert.match(p.get("main").textContent, /Keep at least one kind/);
});
test("a group chosen in the menu at the side stands in the address, and the address chooses it", async () => {
  const html = (on: string) => `<main>${sideMenu("Kinds", [{ items: [{ label: "All", pick: "", on: on === "" }, { label: "Tips", pick: "tip", on: on === "tip" }] }], { list: "ideas", key: "kind" })}<ul id="ideas"><li data-tag="tip">Tea</li><li data-tag="fact">Tides</li></ul></main>`;
  const shown = (p: Awaited<ReturnType<typeof open>>) => p.all("#ideas li").map((l) => !l.hidden), p = await open(html(""));
  assert.deepEqual(shown(p), [true, true]);
  p.button("Tips").click(1);
  assert.deepEqual([shown(p), p.turned], [[true, false], ["http://here/create/tide/look?kind=tip"]]);
  assert.deepEqual(shown(await open(html("tip"))), [true, false], "with nothing kept in the tab");
  assert.deepEqual(shown(await open(html(""), { stored: p.stored })), [true, true], "the address counts, not what the tab kept");
});
test("what is typed is still there after a reload when a group was chosen in between, which changes the address", async () => {
  const html = (on: string) => `<main>${group(field("note", "Note"))}${sideMenu("Kinds", [{ items: [{ label: "All", pick: "", on: on === "" }, { label: "Tips", pick: "tip", on: on === "tip" }] }], { list: "ideas", key: "kind" })}<ul id="ideas"><li data-tag="tip">Tea</li></ul></main>`;
  const p = await open(html(""), { path: "/ideas?for=me", slug: "" }), f = p.get("input");
  p.button("Tips").click(1);
  f.value = "half a sentence";
  f.fire("input");
  await p.run(1000);
  assert.deepEqual(p.turned, ["http://here/ideas?for=me&kind=tip"]);
  assert.equal((await open(html("tip"), { path: "/ideas?for=me&kind=tip", slug: "", stored: p.stored })).get("input").value, "half a sentence");
  assert.equal((await open(html(""), { path: "/ideas?for=you", slug: "", stored: p.stored })).get("input").value, "", "another page is still another page");
});
test("an answer that leads to this page with another group chosen goes there", async () => {
  const html = `<main>${act("Save", "x/save")}${sideMenu("Kinds", [{ items: [{ label: "All", pick: "" }, { label: "Tips", pick: "tip", on: true }] }], { list: "ideas", key: "kind" })}<ul id="ideas"><li data-tag="tip">Tea</li></ul></main>`;
  const goes = async (go: string) => { const p = await open(html, { path: "/ideas?kind=tip", slug: "", server: () => ({ body: { go } }) }); p.button("Save").click(1); await p.run(100); return p.went; };
  assert.deepEqual([await goes("/ideas?kind=fact"), await goes("/ideas?kind=tip")], [["http://here/ideas?kind=fact"], ["reload"]]);
});
test("what is chosen in a list with a key stands in the address, and the address chooses it", async () => {
  const both = [{ key: "a", html: "One" }, { key: "b", html: "Two" }], html = (on?: string) => `<main>${picks("style", both, on, { key: "style" })}${panels("style", both, on)}</main>`;
  const p = await open(html(), { path: "/styles", slug: "" }), shown = (q: typeof p) => q.all("[data-panel]").map((e) => !e.hidden);
  p.button("Two").click(1);
  assert.deepEqual([shown(p), p.turned], [[false, true], ["http://here/styles?style=b"]]);
  p.button("Two").focus();
  (p.get("[data-picks]").onkeydown as Heard)({ key: "ArrowUp", preventDefault: () => undefined });
  assert.deepEqual([shown(p), p.turned.at(-1)], [[true, false], "http://here/styles?style=a"], "with the arrow keys too");
  p.button("Two").click(1);
  assert.deepEqual(shown(await open(html("a"), { path: "/styles?style=a", slug: "", stored: p.stored })), [true, false], "the address counts, not what the tab kept");
});
test("coming back to the window asks whether the page changed as it was loaded, whatever was opened in it since", async () => {
  const both = [{ key: "a", html: "One" }, { key: "b", html: "Two" }], p = await open(`<main>${picks("style", both, "a", { key: "style" })}${panels("style", both, "a")}</main>`, { path: "/styles?style=a", slug: "" });
  p.button("Two").click(1);
  assert.deepEqual(p.turned, ["http://here/styles?style=b"]);
  p.page.fire("focus");
  await p.run();
  assert.deepEqual(p.asked, ["http://here/styles?style=a"], "what is open can change what the page holds, so that address is another one");
});
test("a menu closes with a press elsewhere, and stays open with one in it", async () => {
  const p = await open(`<main><h2>A style</h2>${moreMenu("this", [{ label: "Archive", does: "x/hide" }])}</main>`), menu = p.get("details");
  menu.open = true;
  p.get("summary").click(1);
  assert.equal(menu.open, true);
  p.get("h2").click(1);
  assert.equal(menu.open, false);
});
// The window with the voices of a language, as voices-part.ts writes it.
const voices = async (more: Parameters<typeof open>[1] = {}) => {
  const heard = new Listed();
  heard.library.set("hi", { page: 0, more: true, voices: [{ id: "ravi1234567890abcdef", name: "Ravi", about: "", samples: { any: "https://api.elevenlabs.io/r.mp3" } }] });
  const p = await open(`<main>${voicesPage({ narrators: { en: FIRST_VOICES.en, hi: FIRST_VOICES.hi, mr: FIRST_VOICES.mr }, heard, open: "hi" }).replace(/<svg.*?<\/svg>/gs, "")}</main>`, { path: "/settings?part=voice&language=hi", slug: "", ...more }), said: string[] = [];
  for (const a of p.all("audio")) { a.play = async () => void said.push(`play ${String(a.src).split("/").at(-1)}`); a.pause = () => void said.push(`pause ${String(a.src).split("/").at(-1)}`); }
  return { ...p, said, dialog: p.get("dialog"), radios: () => p.all("input").filter((f) => f.type === "radio") };
};
test("one sample plays at a time, a second press stops it, and one that can't be played says so", async () => {
  const p = await voices(), rows = p.all("dialog [data-play]"), on = () => rows.map((b) => b.getAttribute("aria-pressed")), [first, ravi] = [FIRST_VOICES.hi.id, "ravi1234567890abcdef"];
  rows[0].click(1);
  assert.deepEqual([p.said.splice(0), on()], [[`play ${first}`], ["true", "false"]]);
  rows[1].click(1);
  assert.deepEqual([p.said.splice(0), on()], [[`pause ${first}`, `play ${ravi}`], ["false", "true"]]);
  rows[1].click(1);
  assert.deepEqual([p.said.splice(0), on()], [[`pause ${ravi}`], ["false", "false"]]);
  rows[0].click(1);
  rows[0].nextElementSibling.fire("ended");
  assert.deepEqual(on(), ["false", "false"]);
  rows[1].nextElementSibling.fire("error");
  const says = () => p.all("dialog [data-instead]").map((e) => e.hidden);
  assert.deepEqual(says(), [true, false]);
  // It can be tried again, and is asked for anew then.
  let loads = 0;
  rows[1].nextElementSibling.load = () => void loads++;
  p.said.length = 0;
  rows[1].click(1);
  assert.deepEqual([says(), loads, p.said, on()], [[true, true], 1, [`play ${ravi}`], ["false", "true"]]);
  rows[1].click(1);
  rows[1].click(1);
  assert.equal(loads, 1, "only after an error");
});
test("the window with voices opens by itself, sends the one that is chosen, and Cancel leaves all as it was", async () => {
  const p = await voices();
  assert.equal(p.dialog.open, true);
  const [now, other] = p.radios();
  now.checked = false;
  other.checked = true;
  other.fire("change");
  p.button("Use voice").click(1);
  await p.run();
  assert.deepEqual(p.sent, [{ does: "/do/settings/pick", given: { language: "hi", id: "ravi1234567890abcdef" } }]);
  const again = await voices();
  again.radios()[0].checked = false;
  again.radios()[1].checked = true;
  again.radios()[1].fire("change");
  again.button("Cancel").click(1);
  assert.deepEqual([again.dialog.open, again.radios().map((f) => f.checked), again.turned.at(-1), again.sent], [false, [true, false], "http://here/settings?part=voice", []]);
  assert.equal((again.doc.active as unknown as { dataset: Record<string, string> }).dataset.do, "settings/voices", "the focus is back at its button");
});
test("what was chosen and where the list stood are there again after Show more", async () => {
  const p = await voices();
  p.radios()[0].checked = false;
  p.radios()[1].checked = true;
  p.radios()[1].fire("change");
  p.get(".vmid").scrollTop = 340;
  p.button("Show more").click(1);
  await p.run();
  assert.deepEqual(p.sent, [{ does: "/do/settings/library", given: { language: "hi" } }]);
  const next = await voices({ stored: p.stored });
  assert.deepEqual([next.radios().map((f) => f.checked), next.get(".vmid").scrollTop], [[false, true], 340]);
});
// Settings as it was loaded, and as the server has it once the plan was asked for.
const planPage = (says: string, menu: string, more = "") => `<main><nav class="smenu"><ul><li><a href="/settings?part=voice"><span>Voice</span><small>${menu}</small></a></li></ul></nav><section data-asks-plan><div data-plan><div class="status"><h3>${says}</h3></div>${more}</div><input name="key" type="password"></section></main>`;
const CHECKING = "<span data-checking>Checking your plan</span>";
const planned = (then: () => { status?: number; body: object }, now = planPage("Creator, active", "Connected")) => (url: string) => (url === "/do/settings/plan" ? then() : { body: {}, text: now, headers: { get: () => '"two"' } });
test("the plan is asked for when Settings is opened, and put in without loading the page again", async () => {
  const p = await open(planPage(CHECKING, "Key saved"), { server: planned(() => ({ body: { changed: true } })), path: "/settings?part=voice", slug: "" });
  await p.run();
  assert.deepEqual(p.sent, [{ does: "/do/settings/plan", given: {} }]);
  assert.deepEqual([p.get("[data-plan] h3").textContent, p.get(".smenu small").textContent, p.went, p.foot()], ["Creator, active", "Connected", [], ""]);
  const same = await open(planPage("Free plan", "Free plan"), { server: planned(() => ({ body: { changed: false } })), path: "/settings?part=voice", slug: "" });
  await same.run();
  assert.equal(same.get("[data-plan] h3").textContent, "Free plan", "nothing new, nothing touched");
  same.page.fire("focus");
  await same.run();
  assert.equal(same.sent.length, 2, "asked again when somebody comes back to the window");
  const none = await open("<main><section></section></main>", { path: "/settings", slug: "" });
  await none.run();
  assert.deepEqual(none.sent, [], "without a key nobody is asked");
});
test("a plan that can't be checked says why, once, and goes when it can", async () => {
  let away = true;
  const p = await open(planPage(CHECKING, "Key saved"), { server: planned(() => (away ? { status: 400, body: { why: "ElevenLabs could not be reached. Is this Mac online?" } } : { body: { changed: true } })), path: "/settings?part=voice", slug: "" });
  await p.run();
  p.page.fire("focus");
  await p.run();
  assert.deepEqual([p.get("[data-plan] h3").textContent, p.all(".why").map((e) => e.textContent)], ["Plan not checked", ["ElevenLabs could not be reached. Is this Mac online?"]]);
  away = false;
  p.page.fire("focus");
  await p.run();
  assert.deepEqual([p.get("[data-plan] h3").textContent, p.all(".why").length], ["Creator, active", 0]);
});
test("a plan with a switch of its own loads the page again, as a switch works only on a page loaded with it", async () => {
  const p = await open(planPage(CHECKING, "Key saved"), { server: planned(() => ({ body: { changed: true } }), planPage("Plan not known", "Check plan", '<input type="checkbox" data-switch="settings/paid" data-name="paid" data-with="{}">')), path: "/settings?part=voice", slug: "" });
  await p.run();
  assert.deepEqual(p.went, ["reload"]);
});
test("a button that needs its fields waits until all are filled in", async () => {
  const p = await voices(), add = p.button("Add"), [name, id] = ["name", "id"].map((n) => p.all("dialog input").find((f) => f.name === n && f.type === "text")!);
  const type = (f: typeof name, v: string) => { f.value = v; f.fire("input"); return add.disabled; };
  assert.deepEqual([add.disabled, type(name, "Asha"), type(id, "  "), type(id, "21m00Tcm4TlvDq8ikWAM")], [true, true, true, false]);
  add.click(1);
  await p.run();
  assert.deepEqual(p.sent, [{ does: "/do/settings/narrator", given: { name: "Asha", id: "21m00Tcm4TlvDq8ikWAM", language: "hi" } }]);
});
test("a menu that opens low on the page comes into view as a whole", async () => {
  const p = await open(`<main>${moreMenu("this", [{ label: "Hide", does: "x/hide" }])}</main>`), pop = p.get(".pop");
  p.get("details").open = true;
  assert.equal(pop.scrolled, 1);
  p.get("details").open = false;
  assert.equal(pop.scrolled, 1, "not when it closes");
});
test("a kept address of the series on the Styles page leads to their own page", async () => {
  assert.deepEqual((await open("<main></main>", { path: "/styles", slug: "", hash: "#series" })).went, ["instead /series"]);
  assert.deepEqual((await open("<main></main>", { path: "/styles", slug: "" })).went, []);
});

test("green is only for what is done or good: no button, link, field or choice has it", () => {
  const greens = [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , does]) => /var\(--(green|greent|done)\)/.test(does)).map(([, what]) => what.replace(/\/\*[^]*?\*\//g, "").trim()).sort();
  assert.deepEqual(greens, [".bars .done,.track7 .done::before", ".for .i", ".ok", ".rs-ok>.i", ".status.tick .sign", ".switch .saved", ".tag.green", ".way .done>:is(a,.at)"]);
});
test("no link is ever underlined, not even under the pointer: colour and weight tell it apart", () => {
  assert.match(CSS, /(^|\n)a\{color:var\(--link\);font-weight:500;text-decoration:none\}/);
  assert.doesNotMatch(CSS, /underline/);
});

// ---- the lines of a post ----
const LINES = [1, 2, 3, 4].map((n) => ({ key: n, html: `Words ${n}`, title: `Words ${n}`, words: n, check: n === 2 || n === 4 }));
const linePage = (rest?: string) => `<main>${track("words", LINES, 2)}${partsOfPage("part", "What to see", [{ key: "text", label: "Text" }, { key: "check", label: "To check" }], "text", "show")}
${panels("part", [{ key: "text", html: lines("words", "Lines", LINES, 2) }, { key: "check", html: `<p>Descriptions</p>${goes("words", 3, "Show line 3")}` }], "text")}<img data-beside="words-2"><img data-beside="words-3" hidden>
<aside>${panels("words", LINES.map((l) => ({ key: l.key, html: `${panelHead("words", `Line ${l.key}`, [1, 2, 3, 4], l.key, "line")}<p>About ${l.key}</p>` })), 2)}</aside>${nextToCheck("words", rest)}</main>`;
const chosenOf = (p: Awaited<ReturnType<typeof open>>) => p.all("aside [data-panel]").filter((x) => !x.hidden).map((x) => x.id);
test("a line is chosen in its row, in the track and with the arrows of its panel, and all of them show the same one", async () => {
  const p = await open(linePage()), pressed = (q: string) => p.all(q).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.pick ?? b.dataset.goes);
  assert.deepEqual([chosenOf(p), pressed(".lines button"), pressed(".ltrack button")], [["words-2"], ["words-2"], ["words-2"]]);
  p.all(".ltrack button")[2].click(1);
  assert.deepEqual([chosenOf(p), pressed(".lines button"), pressed(".ltrack button")], [["words-3"], ["words-3"], ["words-3"]]);
  assert.deepEqual(p.all("[data-beside]").map((x) => x.hidden), [true, false], "the large picture is that of the chosen one");
  p.all("aside #words-3 [data-step]")[1].click();
  assert.deepEqual(chosenOf(p), ["words-4"]);
  assert.equal(p.doc.active, p.all("aside #words-4 [data-step]")[0], "at the last one the arrow back has the focus, because the other one can't be pressed");
  p.doc.active!.click();
  assert.deepEqual([chosenOf(p), p.doc.active === p.all("aside #words-3 [data-step]")[0]], [["words-3"], true], "the same arrow again can go on");
  assert.deepEqual(p.all(".lines button").map((b) => b.tabIndex), [-1, -1, 0, -1], "Tab goes past the lines that are not chosen");
});
test("a button in another part shows the line, with the part its row is in", async () => {
  const p = await open(linePage());
  p.button("To check").click();
  assert.deepEqual([p.get("#part-text").hidden, p.turned.at(-1)], [true, "http://here/create/tide/look?show=check"]);
  p.button("Show line 3").click();
  assert.deepEqual([p.get("#part-text").hidden, p.get("#part-check").hidden, chosenOf(p)], [false, true, ["words-3"]]);
  assert.equal(p.doc.active, p.get("#words-3 h2"), "pressed with a key, the focus goes on to what is shown");
});
test("Next to check goes through what waits, and round again; pressed with the mouse the focus stays on it", async () => {
  const p = await open(linePage()), next = p.get("[data-next]");
  next.focus();
  next.click(1);
  assert.deepEqual([chosenOf(p), p.doc.active === next], [["words-4"], true]);
  next.click(1);
  assert.deepEqual(chosenOf(p), ["words-2"]);
  next.click();
  assert.equal(p.doc.active, p.get("#words-4 h2"));
});
test("after the last line Next to check opens the part with the rest, and from there the first line", async () => {
  const p = await open(linePage("part-check")), next = p.get("[data-next]");
  next.click(1);
  assert.deepEqual(chosenOf(p), ["words-4"]);
  next.click(1);
  assert.deepEqual([p.get("#part-check").hidden, chosenOf(p)], [false, ["words-4"]]);
  next.click(1);
  assert.deepEqual([p.get("#part-check").hidden, chosenOf(p)], [true, ["words-2"]]);
});
test("on a phone what belongs to a line stands right under its row, and the row comes to the top", async () => {
  const p = await open(linePage(), { phone: true }), at = p.get(".lines");
  assert.deepEqual(at.children.map((x) => x.dataset.pick ?? x.id), [1, 2, 3, 4].flatMap((n) => [`words-${n}`, `words-${n}`]));
  assert.deepEqual(at.children.filter((x) => "data-panel" in x.attrs && !x.hidden).map((x) => x.id), ["words-2"]);
  const row = p.all(".lines [data-pick]")[2];
  row.click(1);
  assert.deepEqual([at.children.filter((x) => "data-panel" in x.attrs && !x.hidden).map((x) => x.id), row.scrolled], [["words-3"], 1]);
  assert.equal(p.all(".back-up").length, 0, "the row is right above it, so no way back is needed");
});
test("a photo of one's own is chosen in the browser, made smaller but never too small, and sent once it is agreed to", async () => {
  // The browser's own window is stood in for: it gives this file, or none when it is closed.
  type File = { width: number; height: number } | "odd" | undefined;
  const choose = async (file: File, letters = (_w: number, q: number) => Math.round(q * 1000), given: Record<string, unknown> = {}) => {
    const drawn: number[][] = [], p = await open(`<main>${act("Choose a photo from this Mac", "look/own", { slug: "tide", n: 2 }, { ask: "Is it yours?" }).replace("<button ", '<button data-file data-yes="Use my photo" ')}</main>`, {
      more: { createImageBitmap: async (f: File) => { if (f === "odd") throw new Error("no picture"); return f; } },
      made: (e) => {
        if (e.tag === "canvas") Object.assign(e, { getContext: () => ({ drawImage: () => undefined }), toDataURL: (_: string, q: number) => (drawn.push([Number(e.width), Number(e.height)]), `data:image/jpeg;base64,${"x".repeat(letters(Number(e.width), q))}`) });
        if (e.tag === "input") e.click = () => { assert.equal(e.accept, "image/*"); if (file) Object.assign(e, { files: [file] }), e.fire("change"); else e.fire("cancel"); };
      }, ...given,
    });
    p.button("Choose a photo from this Mac").click(1);
    await p.run(10);
    return { p, drawn, why: p.all(".why").map((x) => x.textContent) };
  };
  const good = await choose({ width: 6000, height: 3240 });
  assert.deepEqual([good.drawn, good.p.sent], [[[3000, 1620]], []], "nothing is sent before the question is answered");
  good.p.button("Use my photo").click(1);
  await good.p.run(10);
  assert.deepEqual(good.p.sent[0].given, { slug: "tide", n: 2, picture: "x".repeat(880) });
  assert.deepEqual((await choose({ width: 1100, height: 1200 })).drawn, [[1100, 1200]], "never made larger");
  // A request holds 1 MB: it is made smaller until it fits, down to 1080 on the shorter side.
  const heavy = await choose({ width: 4000, height: 4000 }, (w, q) => Math.round(w * q * 900));
  assert.deepEqual(heavy.drawn, [[1620, 1620], [1620, 1620], [1080, 1080]]);
  const all = await choose({ width: 4000, height: 4000 }, () => 2_000_000);
  assert.deepEqual([all.drawn.at(-1), all.why, all.p.sent], [[1080, 1080], ["This photo is too large to send from here. Make it smaller first"], []]);
  const small = await choose({ width: 3000, height: 900 });
  assert.deepEqual([small.why, small.drawn, small.p.sent], [["This photo is too small: 3000 by 900 pixels. Each side needs at least 1080 pixels"], [], []]);
  assert.deepEqual((await choose("odd")).why, ["Your browser can\u2019t open this photo. Save it as JPEG first"]);
  const none = await choose(undefined);
  assert.deepEqual([none.why, none.p.sent, none.p.button("Choose a photo from this Mac").disabled, none.p.all("dialog").length], [[], [], false, 0], "closed without a choice, all is as it was");
});
test("the large picture goes with the one chosen in the strip", async () => {
  const big = (n: number) => `<div class="big" data-beside="picture-${n}"${n === 1 ? "" : " hidden"}></div>`, item = (n: number) => ({ key: n, label: `Slide ${n}`, html: `${n}` });
  const p = await open(`<main>${picks("picture", [1, 2].map(item), 1, { row: true })}${big(1)}${big(2)}</main><aside>${panels("picture", [1, 2].map((n) => ({ key: n, html: `text ${n}` })), 1)}</aside>`), shown = () => p.all("[data-beside]").map((e) => !e.hidden);
  assert.deepEqual(shown(), [true, false]);
  p.all("[data-pick]")[1].click(1);
  assert.deepEqual([shown(), p.all("[data-panel]").map((e) => !e.hidden), p.all("[data-panel]")[1].scrolled], [[false, true], [false, true], 0]);
});
// ---- the posts, narrowed to those in progress, finished or posted ----
test("the posts are narrowed at once, part by part, and what is said counts the posts and not the parts", async () => {
  const html = (on: string) => `<main>${only("posts", [{ tag: "making", label: "In progress", count: 3 }, { tag: "out", label: "Posted", count: 1 }, { tag: "ready", label: "Finished", count: 0 }], "All", { key: "show", chosen: on, count: 4 })}<div id="posts" data-one="post"><section data-tag="making" data-fit="3">a</section><section data-tag="">ideas</section><section data-tag="out" data-fit="1">b</section></div><p data-none hidden>No posts here yet.</p></main>`;
  const p = await open(html(""), { path: "/", slug: "" }), shown = () => p.all("#posts section").map((x) => !x.hidden), press = async (tag: string) => { p.all("[data-only]").find((b) => b.dataset.of === tag)!.click(1); await p.run(1000); };
  assert.deepEqual(shown(), [true, true, true]);
  await press("making");
  assert.deepEqual([shown(), p.spoken(), p.turned.at(-1)], [[true, false, false], "3 posts shown", "http://here/?show=making"]);
  await press("out");
  assert.deepEqual([shown(), p.spoken()], [[false, false, true], "1 post shown"]);
  await press("ready");
  assert.deepEqual([shown(), p.spoken(), p.get("[data-none]").hidden], [[false, false, false], "No post matches", false]);
  await press("");
  assert.deepEqual([shown(), p.turned.at(-1), p.get("[data-none]").hidden], [[true, true, true], "http://here/", true]);
  assert.deepEqual((await open(html("out"), { path: "/?show=out", slug: "" })).all("#posts section").map((x) => !x.hidden), [false, false, true]);
});
// ---- settings ----
test("the addresses that parts of Settings had before still land on them", async () => {
  const goes = async (hash: string, path = "/settings") => (await open("<main></main>", { path, slug: "", hash })).went;
  for (const [was, is] of Object.entries({ assistant: "assistant", voice: "voice", narrators: "voice", ideas: "ideas", backup: "backup" })) assert.deepEqual(await goes(`#${was}`), [`instead /settings?part=${is}`]);
  for (const [hash, path] of [["", "/settings"], ["#none", "/settings"], ["#start", "/settings"], ["#preferences", "/settings"], ["#voice", "/settings?part=ideas"], ["#voice", "/ideas"]]) assert.deepEqual(await goes(hash, path), [], `${path}${hash}`);
});
test("what is not saved yet is said beside Save, and All and None tick a whole list", async () => {
  const list = `<div data-all-of="kinds"><span data-count>1 of 3</span><button type="button" data-tick="all">All</button><button type="button" data-tick="none">None</button>${tick("kinds", ["tip", "fact", "news"].map((v) => ({ value: v, label: v })), ["tip"], "Kinds")}</div>`;
  const p = await open(`<main>${group(`${field("for", "Where", { value: "India" })}${list}<div><p data-unsaved></p>${act("Save", "settings/ideas")}</div>`, "ideas")}</main>`, { path: "/settings", slug: "" });
  const says = () => [p.get("[data-unsaved]").textContent, "idle" in p.get("[data-do]").dataset, p.get("[data-count]").textContent], ticks = () => p.all("[name=kinds]").map((f) => f.checked);
  assert.deepEqual(says(), ["Nothing changed yet", true, "1 of 3"]);
  p.button("All").click(1);
  await p.run(500);
  assert.deepEqual([ticks(), says(), p.spoken()], [[true, true, true], ["Not saved yet", false, "3 of 3"], "3 of 3 ticked"]);
  p.button("None").click(1);
  assert.deepEqual([ticks(), says()], [[false, false, false], ["Not saved yet", false, "0 of 3"]]);
  const first = p.all("[name=kinds]")[0];
  first.checked = true;
  first.fire("change");
  assert.deepEqual(says(), ["Nothing changed yet", true, "1 of 3"], "as it was");
  const f = p.get("[name=for]");
  f.value = "Japan";
  f.fire("input");
  assert.deepEqual(says(), ["Not saved yet", false, "1 of 3"]);
  p.button("Save").click(1);
  await p.run();
  assert.deepEqual(p.sent[0].given, { for: "Japan", kinds: ["tip"] });
});
// ---- the ideas ----
// The real page with `many` ideas of three topics, best first, opened at an address.
const ideas = async (many: number, given: { query?: string; phone?: boolean; hash?: string; stored?: Map<string, string>; saved?: number[]; fresh?: number[]; turn?: string } = {}) => {
  const u = setUp(), kinds = ["story", "trip", "whatif"], query = given.query ?? "";
  const ids = u.memory.addIdeas(Array.from({ length: many }, (_, n) => ({ title: `Idea ${n}`, kind: kinds[n % 3], hook: `Opening line ${n}.`, turn: given.turn ?? "t", place: n === 4 ? "Kyoto" : "", questions: ["Why?"], now: { why: "w" }, sources: [], scores: { surprise: 3, easy: 3, now: 3, fresh: 3 } }) as never), { list: "2026-12-25", from: "list" });
  for (const n of given.saved ?? []) u.memory.setIdea(ids[n], "later");
  for (const n of given.fresh ?? []) u.memory.setIdea(ids[n], "new");
  const { body } = await ideaStep.page(u.ctx, { query: new URLSearchParams(query), name: "Ideas" }), p = await open(`<main>${body.replace(/<svg.*?<\/svg>/gs, "").replace(/<!--.*?-->/gs, "")}</main>`, { ...given, path: `/ideas${query && `?${query}`}`, slug: "" });
  const rows = () => p.all("[data-ideas] [data-pick]"), row = (n: number) => rows().find((b) => b.dataset.of === String(ids[n]))!;
  return {
    ...p, ids, row, rows, seen: () => rows().filter((b) => !b.hidden).length, on: () => rows().filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => ids.indexOf(Number(b.dataset.of))),
    panes: () => p.all("[data-ideas] [data-panel]").filter((e) => !e.hidden).map((e) => ids.indexOf(Number(String(e.id).replace("the-idea-", "")))), opened: () => "open" in p.get("[data-ideas]").dataset,
    numbers: () => rows().filter((b) => !b.hidden).map((b) => `${b.querySelector("b")!.textContent}: ${ids.indexOf(Number(b.dataset.of))}`), shows: () => p.all("[data-view]").filter((e) => e.getAttribute("aria-pressed") === "true").map((e) => e.dataset.view),
    topic: (tag: string) => p.all("[data-view]").find((b) => b.dataset.view === tag)!.click(1), type: async (words: string) => { const f = p.get("[data-topic-box]"); f.value = words; f.fire("input"); await p.run(1000); },
  };
};
test("the pane beside the ideas shows the one chosen, and always one that is in sight", async () => {
  const p = await ideas(30);
  assert.deepEqual([p.on(), p.panes(), p.shows(), p.seen()], [[0], [0], [""], 30]);
  p.row(3).click(1);
  assert.deepEqual([p.on(), p.panes()], [[3], [3]]);
  p.topic("trip");
  assert.deepEqual([p.seen(), p.on(), p.panes(), p.shows()], [10, [1], [1], ["trip"]], "another topic, so its best one");
  assert.equal(p.turned.at(-1), "http://here/ideas?kind=trip");
  await p.type("line 25.");
  assert.deepEqual([p.numbers(), p.on(), p.panes(), p.shows()], [["1: 25"], [25], [25], []]);
  await p.type("");
  assert.deepEqual([p.seen(), p.shows(), p.on(), p.panes()], [10, ["trip"], [25], [25]], "the topic is back");
  p.topic("");
  assert.deepEqual([p.seen(), p.shows(), p.panes(), p.turned.at(-1)], [30, [""], [25], "http://here/ideas"], "All again, and what is being read stays");
});
test("a topic shows its own ideas, and what is typed looks through all of them, each time numbered anew", async () => {
  const p = await ideas(30), one = () => "one" in p.get(".nm").dataset;
  assert.deepEqual([p.numbers().slice(0, 3), one()], [["1: 0", "2: 1", "3: 2"], false]);
  p.topic("trip");
  assert.deepEqual([p.numbers().slice(0, 3), one()], [["1: 1", "2: 4", "3: 7"], true], "here the topic is not said on each");
  await p.type("opening line");
  assert.deepEqual([p.seen(), p.numbers().slice(0, 3), one()], [30, ["1: 0", "2: 1", "3: 2"], false], "also those of other topics");
  await p.type("kyoto");
  assert.deepEqual([p.numbers(), p.on()], [["1: 4"], [4]]);
  p.topic("story");
  assert.deepEqual([p.numbers().slice(0, 2), p.get("[data-topic-box]").value, p.shows()], [["1: 0", "2: 3"], "", ["story"]], "a topic empties the box");
});
test("the saved ideas stand in one list, and a second press brings all back", async () => {
  const p = await ideas(9, { saved: [4, 6] }), b = p.get('[data-view="later"]'), none = () => p.all('[data-none-of="later"]').length;
  b.click(1);
  assert.deepEqual([p.numbers(), p.on(), b.getAttribute("aria-pressed"), none(), p.turned.at(-1)], [["1: 4", "2: 6"], [4], "true", 0, "http://here/ideas?kind=later"]);
  await p.type("line 8.");
  assert.deepEqual(p.numbers(), ["1: 8"], "what is typed looks through all ideas");
  await p.type("");
  b.click(1);
  assert.deepEqual([p.seen(), p.shows(), b.getAttribute("aria-pressed"), p.turned.at(-1)], [9, [""], "false", "http://here/ideas"]);
  const empty = await ideas(3);
  empty.get('[data-view="later"]').click(1);
  assert.deepEqual([empty.seen(), empty.get("[data-panels]").hidden, empty.get("[data-how]").hidden, empty.get('[data-none-of="later"]').hidden], [0, true, false, false]);
});
test("where nothing fits, the ideas say so with the words that were typed", async () => {
  const p = await ideas(9), hidden = (q: string) => p.all(q).map((e) => e.hidden);
  assert.deepEqual(hidden("[data-none-typed]"), [true]);
  await p.type("elephants");
  assert.deepEqual([p.seen(), hidden("[data-none-typed]"), hidden("[data-panels]"), hidden("[data-how]")], [0, [false], [true], [false]]);
  assert.ok(p.get("[data-none-typed]").textContent.includes("elephants"));
  await p.type("");
  assert.deepEqual([p.seen(), hidden("[data-none-typed]"), hidden("[data-panels]")], [9, [true], [false]]);
  p.topic("space");
  assert.deepEqual([p.seen(), p.shows(), hidden("[data-panels]"), p.all("[data-none-of]").filter((e) => !e.hidden).map((e) => e.dataset.noneOf)], [0, ["space"], [true], ["space"]], "a topic with none yet says what it is for");
});
test("Enter in the box asks for ideas only on a topic that has none here", async () => {
  const p = await ideas(9), f = p.get("[data-topic-box]"), enter = async (words: string) => { await p.type(words); f.fire("keydown", { key: "Enter" }); await p.run(); return p.sent.length; };
  assert.deepEqual([await enter(""), await enter("line 4."), await enter("elephants")], [0, 0, 1]);
  assert.deepEqual([p.sent[0].does, p.sent[0].given], ["/do/idea/suggest", { topic: "elephants" }]);
});
test("a long text opens, and the menu of an idea shows one part at a time", async () => {
  const p = await ideas(3), more = p.all("[data-shows]").filter((b) => !b.closest("[hidden]")), shown = () => p.all(".rest-of").filter((e) => !e.hidden).map((e) => e.id);
  more[0].click(1);
  assert.deepEqual(shown(), [`more-${p.ids[0]}`]);
  more[1].click(1);
  assert.deepEqual(shown(), ["where-from"]);
  p.topic("trip");
  assert.deepEqual(shown(), []);
  const long = await ideas(3, { turn: "A long story. ".repeat(30) }), b = long.get("[data-full]"), says = () => [b.textContent, b.getAttribute("aria-expanded"), long.get(".turn").classList.contains("cut")];
  assert.deepEqual(says(), ["Read more", "false", true]);
  b.click(1);
  assert.deepEqual(says(), ["Show less", "true", false]);
  b.click(1);
  assert.deepEqual(says(), ["Read more", "false", true]);
});
test("on a phone an idea opens as a screen of its own, and both ways back lead to its row", async () => {
  const p = await ideas(9, { phone: true });
  assert.equal(p.opened(), false);
  for (const back of [() => p.get("[data-back]").click(1), () => p.history.back()]) {
    p.row(5).click(1);
    assert.deepEqual([p.opened(), p.panes(), p.doc.active!.tag], [true, [5], "h2"], "read out from its heading");
    assert.equal(p.turned.at(-1), `new http://here/ideas?idea=${p.ids[5]}`);
    back();
    assert.deepEqual([p.opened(), p.doc.active === p.row(5), p.history.state], [false, true, null]);
  }
});
test("an address with an idea opens it, also the kind that led to one before, and back from it stays here", async () => {
  const one = await ideas(9, { phone: true });
  const p = await ideas(9, { phone: true, query: `idea=${one.ids[7]}` });
  assert.deepEqual([p.opened(), p.panes()], [true, [7]]);
  p.get("[data-back]").click(1);
  assert.deepEqual([p.opened(), p.turned.at(-1), p.went], [false, "http://here/ideas", []]);
  const old = await ideas(30, { hash: `#idea-${one.ids[8]}` });
  assert.deepEqual([old.on(), old.panes(), old.row(8).hidden], [[8], [8], false]);
});
test("what is new stands first in all ideas and in its topic", async () => {
  const p = await ideas(9, { fresh: [5, 7] });
  assert.deepEqual([p.numbers().slice(0, 3), p.panes()], [["1: 5", "2: 7", "3: 0"], [5]]);
  p.topic("trip");
  assert.deepEqual([p.numbers(), p.panes()], [["1: 7", "2: 1", "3: 4"], [7]]);
});
test("the arrow down goes from the box into the ideas", async () => {
  const p = await ideas(9), f = p.get("[data-topic-box]");
  f.focus();
  f.fire("keydown", { key: "ArrowDown" });
  assert.equal(p.doc.active, p.row(p.on()[0]));
});
test("what is known about a style stands below the list, for the one chosen in it", async () => {
  const p = await open('<main><div><select name="style"><option value="">Any</option><option value="a">A</option></select><div data-says="style"><p data-is="">Of any</p><p data-is="a">Of A</p></div></div></main>'), shown = () => p.all("[data-is]").filter((e) => !e.hidden).map((e) => e.textContent), s = p.get("select");
  assert.deepEqual(shown(), ["Of any"]);
  s.options = s.querySelectorAll("option");
  s.value = "a";
  s.fire("change");
  assert.deepEqual(shown(), ["Of A"]);
});
