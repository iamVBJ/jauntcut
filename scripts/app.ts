// The screen: every post, where it stands and what is next, and the wizard that makes new ones, in your browser.
//   npm run app           opens http://127.0.0.1:4321; Ctrl+C stops it
//   npm run app 5000      at another number, if that one is taken
// It answers only this Mac. Looking at a page changes nothing. What a button asks is taken from the screen's own
// pages alone: they hold a secret made at each start, which no other website can read. The pages are worked out
// from the files each time, and load again by themselves when you come back to them.
import { spawn } from "node:child_process";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { cards, detail, filedIn, filedPosts, ideasOrWhy, learnedFrom, noResults, picturesOf, slugsIn, videoOf } from "./app-data";
import { detailPage, ideasPage, nowHtml, postsPage, resultsPage, seriesPage, settingsPage, sorryPage, learnPage, stylesPage, withNow, wizardPage } from "./app-pages";
import { connected, DETAILS } from "./assistant";
import { titleIn } from "./filing";
import { LATER } from "./later";
import { makeLive } from "./live";
import { Memory } from "./memory";
import { moveIn, sayMoved } from "./move-in";
import { dayOf, kindIn } from "./next-step";
import { standings } from "./result-rules";
import { readResults } from "./results";
import { makeRunner } from "./runner";
import { tidyIdeas } from "./wizard/idea-limits";
import { collectAhead } from "./wizard/leads-ahead";
import { settings, type SettingsStep } from "./wizard/settings";
import { seriesStep } from "./wizard/series";
import { stylesStep } from "./wizard/styles-page";
import { DRAFTS, isDraft, slidesOf, sweepDrafts } from "./wizard/study-files";
import { type StudyStep, studyStep } from "./wizard/study-page";
import { learnActions, learnStart, startPage, videoPage, watchPage } from "./wizard/learn";
import { stillsOf } from "./wizard/learn-files";
import { exampleOf } from "./wizard/style-picture";
import { thumbOf, THUMBS } from "./wizard/style-thumb";
import { loadCarousel, loadStory } from "./wizard/files";
import { keepOriginal } from "./wizard/look-original";
import { lineSound } from "./wizard/line-takes";
import { postedActions, postedPart } from "./wizard/posted";
import { putAway } from "./wizard/put-away";
import { settled } from "./wizard/start-post";
import { asOne, firstOf, goOnAll, stopAll } from "./wizard/parts";
import { ideaOf, stateOf } from "./wizard/state";
import { MODULES } from "./wizard/steps";
import { styleWrong } from "./wizard/style-keep";
import { note, safe } from "./wizard/ui";
import { type Action, type Body, type Connected, type Ctx, type JobRecord, LINE_VOICE, number, Refused, type Reply, type Runner, type StepModule, type StepName, STEPS } from "./wizard/types";

const PORT = 4321;
const MINE = /^(localhost|127\.0\.0\.1)(:\d+)?$/; // another website that points its own name here is refused

type Found = { html: string; frame?: string; film?: boolean } | { file: string; type: string } | { steps: string } | { to: string } | { data: Buffer; type: string } | { json: object };
// A file is handed over only from the folder it is meant to be in, and where it really is: a link there could
// lead to .env, the memory, or anything else on this Mac. What is given back is the real one, which is then read.
const really = (root: string, file: string, ...folders: string[]): string | undefined => {
  try {
    const real = realpathSync(file), top = realpathSync(root);
    return folders.some((f) => real.startsWith(join(top, f) + sep)) && statSync(real).isFile() ? real : undefined;
  } catch {
    return undefined; // it isn't there
  }
};
const find = async (root: string, url: URL, now: Date, memory: Memory, views: boolean): Promise<Found | undefined> => {
  const [what = "", slug = "", n, ...more] = url.pathname.split("/").slice(1);
  if (more.length) return undefined;
  if (!slug && n === undefined) {
    if (what === "") return { html: postsPage(await cards(root, now, memory), ideasOrWhy(root, now, memory), filedPosts(root, memory), dayOf(now), url.searchParams.get("show") ?? "", views) };
    if (what === "results" && !views) return { to: "/" }; // put away: later.ts
    if (what === "results") return { html: resultsPage(standings(readResults(root, now, memory)), learnedFrom(root, now, memory), new Map((await cards(root, now, memory)).map((c) => [c.slug, c.title])), filedIn(root), noResults(memory), dayOf(now)) };
    return undefined;
  }
  if (!slugsIn(root).includes(slug)) return undefined; // so a name is always one folder in topics/
  if (what === "picture" && n && /^[1-9]\d*$/.test(n)) {
    const file = picturesOf(root, slug, kindIn(join(root, "topics", slug))).find((p) => p.n === Number(n))?.file;
    const real = file && really(root, join(root, file), join("out", "stories", slug), join("out", "carousels", slug));
    return real ? { file: real, type: file.endsWith(".png") ? "image/png" : "image/jpeg" } : undefined;
  }
  if (n !== undefined) return undefined;
  if (what === "post") return { html: detailPage(await detail(slug, root, now, memory), postedPart({ root, now, memory }, slug, "step", views), views) };
  if (what === "video") {
    const file = really(root, join(root, videoOf(slug)), join("out", "instagram"));
    return file ? { file, type: "video/mp4" } : undefined;
  }
  const pack = join("out", "packs", slug), steps = what === "steps" ? really(root, join(root, pack, "steps.html"), pack) : undefined;
  return steps ? { steps } : undefined;
};

// ---- the wizard ----
export type AppOptions = { memory?: Memory; runner?: Runner & { close?(): Promise<void> }; connected?: () => Promise<Connected>; modules?: Record<StepName, StepModule>; settings?: SettingsStep; styles?: StepModule; series?: StepModule; views?: boolean; collects?: boolean; live?: ReturnType<typeof makeLive> };
type Parts = { modules: Record<StepName, StepModule>; settings: SettingsStep; styles: StepModule; series: StepModule; study: StudyStep };
const isStep = (s: string): s is StepName => (STEPS as readonly string[]).includes(s);
const makes = (root: string, slug: string) => ["story", "carousel"].includes(kindIn(join(root, "topics", slug)) ?? "");
const standing = async ({ root, memory }: Ctx, slug: string) => {
  const state = await stateOf(memory, root, slug), { title } = state.kind === "story" ? await loadStory(root, slug) : await loadCarousel(root, slug);
  return { title: memory.named(slug)?.name ?? (title?.trim() || slug), state };
};
const MEDIA = /^(image\/(png|jpeg|webp|gif)|audio\/[\w.-]+|video\/mp4)$/; // a file that could hold a script is not handed over
const OWN = ["public", join("out", "stories"), join("out", "carousels"), join(".cache", "photos"), join(".cache", "designs")]; // each has a folder for every post
const nameIn = (part = "") => {
  try {
    const name = decodeURIComponent(part);
    return /^[^./\\\0][^/\\\0]*$/.test(name) ? name : undefined; // one file, never a way to another folder
  } catch {
    return undefined;
  }
};
// What spends credits or starts a video has a button with its own question, on its own page. Going on from here asks nothing.
const ASKED_FIRST = ["voice", LINE_VOICE, "render"], joins = (s: unknown[]) => s[0] === LINE_VOICE && s[2] === "join";
const toDo = ({ kind, input, result }: JobRecord): unknown[][] => {
  if (kind !== "run") return [];
  const did = (result as { did?: unknown } | null | undefined)?.did, steps = Array.isArray(input.steps) ? (input.steps as unknown[]) : [];
  return steps.slice(Number.isInteger(did) && (did as number) > 0 ? (did as number) : 0).filter((s) => Array.isArray(s));
};
// Those of a window that was killed are closed first, so that none is shown as if it went on.
const running = (memory: Memory) => {
  const its = () => memory.jobs({ states: ["waiting", "going", "paused"] }), all = its(), whole = (some: JobRecord[]) => [...new Set(some.map(firstOf))].map((id) => asOne(memory.partsOf(id)));
  if (all.every((j) => j.state === "paused" || memory.ownerLives(j.id))) return whole(all);
  memory.closeLeft(new Date());
  return whole(its());
};
const asked = (memory: Memory, id: number) => { const all = memory.partsOf(id); return all.length ? asOne(all) : undefined; };
const titled = (root: string, memory: Memory) => (slug: string) => memory.named(slug)?.name ?? titleIn(join(root, "topics", slug)) ?? slug;
// Its commands failed in part, and what was to follow has begun all the same: for the page it is through.
const followed = (j: JobRecord) => j.kind === "run" && j.state === "failed" && j.settled && !!j.input.then;
const asksFirst = (j: JobRecord) => toDo(j).some((s) => ASKED_FIRST.includes(s[0] as string) && !joins(s));
const costs = (j: JobRecord) => toDo(j).some((s) => (s[0] === "voice" && !s.includes("kept")) || (s[0] === LINE_VOICE && !joins(s))); // `kept` uses what is paid for already
const findInWizard = async (ctx: Ctx, url: URL, { modules, settings, styles, series, study }: Parts): Promise<Found | undefined> => {
  const [what, a, b, c, d, ...more] = url.pathname.split("/").slice(1), { root, memory } = ctx, query = url.searchParams;
  if (more.length) return undefined;
  if (what === "job") {
    if (a === "running" && b === undefined) { const all = running(memory); return { json: { now: all.length ? nowHtml(all, titled(root, memory)) : "" } }; }
    const j = b === undefined && /^[1-9]\d*$/.test(a ?? "") ? asked(memory, Number(a)) : undefined;
    return j && { json: { id: j.id, ...(followed(j) ? { state: "done" } : { state: j.state, why: j.why }), what: j.what, said: j.said, until: j.until, began: j.began, goOn: !j.settled && !asksFirst(j), ...(costs(j) ? { paid: true } : {}) } };
  }
  // The sound of one line, or of a whole recording that lines are played from.
  if (what === "voice") {
    const name = nameIn(b), sound = c === undefined && name && slugsIn(root).includes(a) ? lineSound(root, a, name) : undefined;
    if (!sound || "data" in sound) return sound;
    const real = really(root, sound.file, join("topics", a, "takes"));
    return real ? { file: real, type: sound.type } : undefined;
  }
  if (what === "settings") {
    if (a === undefined) return { html: settingsPage(await settings.page(ctx, { query })) };
    return a === "sample" && b && c && d === undefined ? settings.sample(ctx, b, c) : undefined;
  }
  if (what === "ideas") return a === undefined ? (query.has("list") ? { to: "/ideas" } : { html: ideasPage(await modules.idea.page(ctx, { query, name: "Ideas" })) }) : undefined; // list: from when each search had a page of its own
  if (what === "series") return a === undefined ? { html: seriesPage(await series.page(ctx, { query })) } : undefined;
  if (what === "styles") {
    // Where the topics of what was learned stood before that had its own page.
    if (a === undefined) return query.has("shelf") ? { to: `/styles/learned?shelf=${encodeURIComponent(query.get("shelf")!)}` } : { html: stylesPage(await styles.page(ctx, { query })) };
    if (a === "learned" && b === undefined) return { html: learnPage(await study.page(ctx, { query })) };
    if (a === "slide" && isDraft(b) && /^[1-9]\d?$/.test(c ?? "") && d === undefined) {
      const real = really(root, slidesOf(root, b)[Number(c) - 1] ?? "", join(DRAFTS, b));
      return real ? { file: real, type: "image/jpeg" } : undefined;
    }
    if (a === "still" && isDraft(b) && /^\d{1,3}$/.test(c ?? "") && d === undefined) {
      const real = really(root, stillsOf(root, b).find((s) => s.n === Number(c))?.file ?? "", join(DRAFTS, b));
      return real ? { file: real, type: "image/jpeg" } : undefined;
    }
    if (a === "example" && b && c === undefined) { // one that comes with the app, from its own folder
      const file = exampleOf(b);
      return file ? { file, type: "image/jpeg" } : undefined;
    }
    if (a === "thumb" && b && (c === undefined || c === "drawn") && d === undefined && memory.style(b)) {
      const real = really(root, thumbOf(root, b, c) ?? "", THUMBS);
      return real ? { file: real, type: "image/jpeg" } : undefined;
    }
    if (a !== "learn" || c !== undefined) return undefined;
    const shown = b === undefined ? learnStart({ query }) : b === "from-video" ? startPage("video", { query }) : b === "from-carousel" ? startPage("carousel", { query }) : b === "carousel" ? await study.add(ctx, { query }) : b === "video" ? videoPage(ctx, { query }) : b === "watch" ? watchPage(ctx, { query }) : undefined;
    return shown && ("to" in shown ? { to: shown.to } : { html: learnPage(shown), ...("frame" in shown && typeof shown.frame === "string" ? { frame: shown.frame } : {}), ...(b === "video" ? { film: true } : {}) });
  }
  if (what !== "create") return undefined;
  // Going back to the idea or the directions for a post that is there: its own steps stay on top.
  const from = query.get("post") ?? "", back = async (idea?: number) => {
    const known = slugsIn(root).includes(from) && makes(root, from) ? await ideaOf(memory, root, from) : undefined;
    return known !== undefined && (idea ?? known) === known ? standing(ctx, from) : undefined;
  };
  if (a === undefined) return { html: wizardPage("idea", await modules.idea.page(ctx, { query }), await back()) };
  if (a === "directions" && c === "file" && b !== undefined) {
    const name = nameIn(d), file = name ? await modules.directions.file?.(ctx, b, name) : undefined, real = file && MEDIA.test(file.type) ? really(root, file.file, join(".cache", "directions", b)) : undefined;
    return real ? { file: real, type: file!.type } : undefined;
  }
  if (a === "directions" && c === undefined && /^[1-9]\d*$/.test(b ?? "")) return memory.idea(Number(b)) && { html: wizardPage("directions", await modules.directions.page(ctx, { idea: Number(b), query }), await back(Number(b))) };
  if (!slugsIn(root).includes(a)) return undefined;
  if (!makes(root, a)) return b === undefined ? { to: `/post/${a}` } : undefined;
  // The two steps before a post had a folder. Until its text is written they can be chosen anew, where they are for every post.
  if (b === "idea" || b === "directions") {
    if (c !== undefined) return undefined;
    const its = await ideaOf(memory, root, a);
    if (!(await settled(memory, root, a)).words) return { to: b === "idea" || its === undefined ? `/create?post=${a}` : `/create/directions/${its}?post=${a}` };
    return { html: wizardPage(b, await modules[b].page(ctx, { slug: a, query }), await standing(ctx, a)) };
  }
  if (b !== undefined && !isStep(b)) return undefined;
  const state = await stateOf(memory, root, a), at = `/create/${a}/${state.at}`;
  if (b === undefined) return { to: at };
  if (c !== undefined) {
    const name = nameIn(d);
    if (c !== "file" || !name || !state.open.includes(b)) return undefined;
    const file = await modules[b].file?.(ctx, a, name);
    const real = file && MEDIA.test(file.type) ? really(root, file.file, ...OWN.map((f) => join(f, a))) : undefined;
    return real ? { file: real, type: file!.type } : undefined;
  }
  if (!state.open.includes(b)) return { to: b === "preview" && state.open.includes("look") && !state.steps.includes(b) ? `/create/${a}/look` : at }; // an address from before carousels had one page for both
  const shown = await modules[b].page(ctx, { slug: a, query }), wrong = styleWrong(root, a);
  return { html: wizardPage(b, wrong ? { ...shown, body: `${note(`${safe(wrong)}.`, "warn")}${shown.body}` } : shown, await standing(ctx, a)) };
};

// ---- what a button asks ----
const MOST = 1024 * 1024; // letters in one request
class No extends Error { constructor(readonly status: number, why: string, readonly old = false) { super(why); } }
const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
const mayAsk = (req: IncomingMessage, secret: string) => {
  const { host = "", origin, "content-type": type = "", "x-jauntcut": given } = req.headers;
  if (![`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`].includes(host) || origin !== `http://${host}`) throw new No(403, "This request did not come from Jauntcut. Reload the page");
  if (!/^application\/json(; ?charset=utf-8)?$/i.test(type)) throw new No(403, "This request did not come from Jauntcut. Reload the page");
  if (typeof given !== "string" || !same(given, secret)) throw new No(403, "Reload the page and try again", true);
};
// Who is still sending when it is refused would find the line cut and never see why: so the rest is let go by, for a while.
const PASSING = 2000; // ms
const letBy = (req: IncomingMessage) => new Promise<void>((ok) => {
  if (req.complete || req.destroyed) return ok();
  const late = setTimeout(ok, PASSING), over = () => (clearTimeout(late), ok());
  req.once("end", over).once("close", over).once("error", over).resume();
});
const bodyOf = async (req: IncomingMessage): Promise<Body> => {
  const parts: Buffer[] = [];
  let size = 0;
  const much = () => new No(413, "This text is too long");
  if (Number(req.headers["content-length"] ?? 0) > MOST) throw much();
  // Leaving a loop over the request itself would cut the line before the answer is out.
  for await (const part of req.iterator({ destroyOnReturn: false }) as AsyncIterable<Buffer>) {
    if ((size += part.length) > MOST) throw much();
    parts.push(part);
  }
  try {
    const body: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Body;
  } catch { /* said below */ }
  throw new No(400, "Something went wrong. Reload the page and try again");
};
const jobActions: Record<string, Action> = {
  stop: async ({ runner, memory }, b) => {
    const j = asked(memory, number(b, "id"));
    if (!j) throw new Refused("This job no longer exists");
    if (j.state === "done" || followed(j)) throw new Refused("This is already done. Reload the page"); // what came after it goes on, and has a Stop of its own
    await stopAll(memory, runner, number(b, "id"));
    return {};
  },
  "go-on": async ({ runner, memory }, b) => {
    const j = asked(memory, number(b, "id"));
    if (!j || !["paused", "stopped", "failed"].includes(j.state)) throw new Refused("This job can’t be continued. Reload the page");
    // A step that closed one says why, and leaves it stopped. Why another failed stands in its box already.
    if (j.settled) throw new Refused(`${(j.state === "stopped" && j.why?.split(DETAILS)[0]) || "This is already finished"}. Reload the page`);
    if (asksFirst(j)) throw new Refused("Continue this from the post. You see the cost there first");
    return { job: goOnAll(memory, runner, j.id) };
  },
};
// A line can be heard while its text is still being worked on, and which voice reads a post is asked there too.
const EARLY = ["line", "use-voice", "keep-voice"];
// aside: asked by Settings itself when it is opened. It holds up no press, and says nothing new of the assistant.
const actionFor = (path: string, { modules, settings, styles, series, study }: Parts): { step: string; run: Action; early: boolean; aside: boolean } => {
  const [, step = "", name = "", ...more] = path.split("/").slice(1);
  const actions = more.length ? undefined : step === "job" ? jobActions : step === "settings" ? settings.actions : step === "styles" ? styles.actions : step === "series" ? series.actions : step === "study" ? study.actions : step === "learn" ? learnActions : step === "post" ? putAway.actions : isStep(step) ? modules[step].actions : undefined;
  if (!actions || !Object.hasOwn(actions, name)) throw new No(404, "This does not work. Reload the page");
  return { step, run: actions[name], early: step === "voice" && EARLY.includes(name), aside: step === "settings" && name === "plan" };
};
// What is asked of a post that is there, at a step that is open.
const checkStep = async (ctx: Ctx, step: string, slug: unknown): Promise<string> => {
  if (!isStep(step) || step === "idea" || step === "directions") return typeof slug === "string" && slugsIn(ctx.root).includes(slug) ? slug : step;
  if (typeof slug !== "string" || !slugsIn(ctx.root).includes(slug)) throw new No(404, "This post was archived or deleted");
  return slug;
};
const NOTED = [...Object.values(postedActions), MODULES.finish.actions.show]; // what was done outside, and a folder that is there, wait for no approval
const answer = async (ctx: Ctx, step: string, run: Action, body: Body, early = false): Promise<Reply> => {
  if (!NOTED.includes(run) && isStep(step) && step !== "idea" && step !== "directions") {
    const { open } = await stateOf(ctx.memory, ctx.root, body.slug as string);
    if (!early && !open.includes(step)) throw new No(409, "Approve the previous step first");
    const wrong = styleWrong(ctx.root, body.slug as string);
    if (wrong) throw new Refused(wrong); // nothing goes on in a style nobody can read
  }
  if ((step === "look" || step === "words") && typeof body.slug === "string") await keepOriginal(ctx, body.slug); // for Reset, before anything changes
  const { go, job, say, ask, changed } = await run(ctx, body);
  if (go !== undefined && !/^\/(?![/\\])/.test(go)) throw new Error(`${step} leads away from this screen`);
  return { go, job, say, ask, changed };
};

const PLAIN = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "no-cache", "Content-Security-Policy": "frame-ancestors 'none'" };
const sendJson = (res: ServerResponse, status: number, what: object) => res.writeHead(status, { ...PLAIN, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }).end(JSON.stringify(what));
// `frame`: the one other address a page may show: where a post of ours plays (live.ts), or, on the page that learns from a link, the
// site that post is on. `film`: a recording the person chose may be played there. It stays in the browser.
const sendPage = (res: ServerResponse, status: number, html: string, secret: string, frame?: string, more: Record<string, string> = {}, film = false) => {
  // How far a job has come, and all that runs elsewhere, is followed by the page itself: that is no change of the page.
  const tag = `"${createHash("sha256").update(html.replace(/<details class="now">[^]*?<\/details>/, "").replace(/<p class="last"[^]*?<\/p>/g, "")).digest("hex").slice(0, 16)}"`, nonce = randomBytes(16).toString("base64");
  const body = html.replace("@TAG@", () => tag.replaceAll('"', "&quot;")).replace("@SECRET@", () => secret).replace("@NONCE@", () => nonce);
  res.writeHead(status, { ...PLAIN, "Content-Type": "text/html; charset=utf-8", ETag: tag, "Content-Security-Policy": `default-src 'none'; img-src 'self' data:; media-src 'self'${film ? " blob:" : ""}; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; ${frame ? `frame-src ${frame}/; ` : ""}base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, ...more });
  res.end(body);
};
// All of it, or the part a player asks for.
const sendPart = (req: IncomingMessage, res: ServerResponse, size: number, type: string, part: (from: number, to: number) => NodeJS.ReadableStream | Buffer, more: Record<string, string> = {}) => {
  const [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "") ?? [];
  const some = a !== undefined && (a || b);
  const from = some ? (a ? Number(a) : Math.max(0, size - Number(b))) : 0, to = some && a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (some && from > to) return void res.writeHead(416, { ...PLAIN, "Content-Range": `bytes */${size}` }).end();
  res.writeHead(some ? 206 : 200, { ...PLAIN, "Content-Type": type, "Content-Length": to - from + 1, "Accept-Ranges": "bytes", ...more, ...(some ? { "Content-Range": `bytes ${from}-${to}/${size}` } : {}) });
  if (req.method === "HEAD" || !size) return void res.end();
  const what = part(from, to);
  if (Buffer.isBuffer(what)) res.end(what);
  else what.on("error", () => res.destroy()).pipe(res);
};
const sendFile = (req: IncomingMessage, res: ServerResponse, file: string, type: string, more?: Record<string, string>) => sendPart(req, res, statSync(file).size, type, (start, end) => createReadStream(file, { start, end }), more);

// What was kept in files before is read in at the start. If a file can't be, the pages say which and why.
const remembering = (root: string, now: Date) => {
  const memory = new Memory(root, { upgrade: true });
  try {
    const got = moveIn(memory, root, now);
    if (got && (got.files.length || got.left.length)) console.log(sayMoved(got));
  } catch (e) {
    console.error((e as Error).message);
  }
  return memory;
};
const FRESH = 30_000; // how long the assistant's state is taken as it was: asking it starts a program
export const appServer = (root: string, clock = () => new Date(), given: AppOptions = {}): Server & { finish(): Promise<void> } => {
  const memory = given.memory ?? remembering(root, clock()), runner = given.runner ?? makeRunner(memory, root, clock);
  const parts: Parts = { modules: given.modules ?? MODULES, settings: given.settings ?? settings, styles: given.styles ?? stylesStep, series: given.series ?? seriesStep, study: studyStep }, secret = randomBytes(32).toString("base64url");
  // Screenshots of a post nobody finished learning from: at the start, each time Styles is opened, and every hour.
  const sweep = () => {
    try {
      sweepDrafts(root, clock());
    } catch (e) {
      console.error(`Old screenshots in ${DRAFTS} could not be deleted: ${(e as Error).message}`);
    }
  };
  // Ideas that are too late to post, or too many in their topic: at the start, and every hour.
  const tidy = () => {
    try {
      tidyIdeas({ root, memory, now: clock() });
    } catch (e) {
      console.error(`Old ideas could not be archived: ${(e as Error).message}`);
    }
  };
  // What new ideas are made from: at the start, and every hour, which does it once a day. Only the real app asks for it: it reads the web.
  const collect = () => {
    if (given.collects) try {
      collectAhead({ root, memory, runner, now: clock() });
    } catch (e) {
      console.error(`The topics for new ideas could not be collected: ${(e as Error).message}`);
    }
  };
  const often = () => (sweep(), tidy(), collect());
  often();
  const sweeping = setInterval(often, 60 * 60 * 1000).unref(), again = setTimeout(collect, 60 * 1000).unref(); // after a crash, what it left is ended first
  const live = given.live ?? makeLive(root, () => (server.address() as { port: number } | null)?.port);
  let known: { at: number; state: Promise<Connected> } | undefined;
  const assistant = (anew = false) => {
    if (anew || !known || Date.now() - known.at > FRESH) known = { at: Date.now(), state: (given.connected ?? connected)().catch((e) => (console.error(e), "missing" as const)) };
    return known.state;
  };
  const context = async (anew = false): Promise<Ctx> => ({ root, now: clock(), memory, runner, assistant: await assistant(anew), live });
  const lines = new Map<string, Promise<unknown>>(); // by post: one action after the other
  const inLine = <T>(who: string, what: () => Promise<T>): Promise<T> => {
    const mine = (lines.get(who) ?? Promise.resolve()).then(what, what), over = mine.catch(() => undefined).then(() => void (lines.get(who) === over && lines.delete(who)));
    lines.set(who, over);
    return mine;
  };
  const act = async (req: IncomingMessage, res: ServerResponse) => {
    try {
      mayAsk(req, secret);
      const { step, run, early, aside } = actionFor(new URL(req.url!, "http://localhost").pathname, parts), body = await bodyOf(req), ctx = await context(step === "settings" && !aside);
      const who = await checkStep(ctx, step, body.slug);
      const reply = await (step === "job" || aside ? answer(ctx, step, run, body) : inLine(who, async () => answer({ ...ctx, now: clock() }, step, run, body, early)));
      if (step === "settings" && !aside) known = undefined;
      sendJson(res, 200, reply);
    } catch (e) {
      const status = e instanceof No ? e.status : e instanceof Refused ? 400 : 500;
      if (status === 500) console.error(e);
      await letBy(req);
      if (!req.complete) res.setHeader("Connection", "close"); // too slow: the rest of it is not read
      if (!res.headersSent) sendJson(res, status, { why: (e as Error).message || "That did not work. Reload the page and check before you try again", ...(e instanceof Refused && e.see ? { see: e.see } : {}), ...(e instanceof No && e.old ? { old: true } : {}) });
    }
  };
  const server = createServer(async (req, res) => {
    if (!MINE.test(req.headers.host ?? "")) return void res.writeHead(403, PLAIN).end("only for this Mac");
    const looks = req.method === "GET" || req.method === "HEAD", does = /^\/do(\/|\?|$)/.test(req.url ?? "");
    if (does && req.method === "POST") return act(req, res);
    if (does || !looks) return void res.writeHead(405, { ...PLAIN, Allow: does ? "POST" : "GET, HEAD" }).end(does ? "for the buttons only" : "for looking only");
    const studying = /^\/styles(\/|\?|$)/.test(req.url ?? ""), more = studying ? { "Cache-Control": "no-store" } : undefined; // the browser keeps none of a stranger's pictures
    if (studying) sweep();
    const show = (status: number, html: string, frame = live.origin(), film = false) => sendPage(res, status, withNow(html, running(memory), titled(root, memory)), secret, frame, more, film);
    try {
      const url = URL.canParse(req.url ?? "", "http://localhost") ? new URL(req.url!, "http://localhost") : undefined;
      const part = url?.pathname.split("/")[1] ?? "";
      const found = url && (["create", "ideas", "settings", "styles", "series", "job", "voice"].includes(part) ? await findInWizard(part === "job" || part === "voice" ? { root, now: clock(), memory, runner, assistant: "missing" } : await context(part === "settings"), url, parts) : await find(root, url, clock(), memory, given.views ?? LATER.views));
      if (!found) return show(404, sorryPage("This page doesn’t exist", "The post may have been renamed, archived or deleted. Posts shows all you have."));
      if ("html" in found) return show(200, found.html, found.frame, found.film);
      if ("to" in found) return void res.writeHead(302, { ...PLAIN, Location: found.to }).end();
      if ("json" in found) return void sendJson(res, 200, found.json);
      if ("data" in found) return sendPart(req, res, found.data.length, found.type, (start, end) => found.data.subarray(start, end + 1));
      if ("file" in found) return sendFile(req, res, found.file, found.type, more);
      // Made by `npm run pack`, with its pictures and its copy buttons inside it. In a sandbox it is a site of its
      // own: its script can't read this screen's pages, or the secret in them.
      res.writeHead(200, { ...PLAIN, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; sandbox allow-scripts" });
      res.end(readFileSync(found.steps));
    } catch (e) {
      if (!(e instanceof Refused)) console.error(e);
      if (res.headersSent) return void res.destroy();
      show(e instanceof Refused ? 404 : 500, sorryPage("This page can’t be opened", (e as Error).message));
    }
  });
  // The jobs are stopped first, so that each is listed as stopped and none goes on alone.
  let finished: Promise<void> | undefined;
  const finish = () => (finished ??= (async () => {
    clearInterval(sweeping);
    clearTimeout(again);
    await live.close();
    await given.runner?.close?.();
    if (!given.runner) await (runner as Runner & { close(): Promise<void> }).close();
    if (!given.memory) memory.close();
  })().catch((e) => console.error(e)));
  server.on("close", finish);
  return Object.assign(server, { finish });
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [given, ...more] = process.argv.slice(2), port = given === undefined ? PORT : Number(given);
  if (more.length || !Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error("usage: npm run app [a number from 1024 to 65535]");
    process.exit(1);
  }
  const at = `http://127.0.0.1:${port}`; // not localhost, which can be another program with the same number
  const opened = () => {
    try {
      return appServer(".", undefined, { collects: true });
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      console.error(e.message);
      return process.exit(1);
    }
  };
  const server = opened();
  let leaving = false;
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => {
    if (leaving) process.exit(1); // pressed twice: without waiting
    leaving = true;
    server.close();
    server.closeAllConnections();
    void server.finish().then(() => process.exit(0));
  });
  server
    .on("error", (e: NodeJS.ErrnoException) => {
      console.error(e.code === "EADDRINUSE" ? `${port} is taken, perhaps by this screen in another window: open ${at}, or npm run app ${port + 1}` : e.message);
      process.exit(1);
    })
    .listen(port, "127.0.0.1", () => {
      console.log(`${at}\nCtrl+C stops it.`);
      if (process.stdout.isTTY) spawn("open", [at], { stdio: "ignore" }).on("error", () => undefined);
    });
}
