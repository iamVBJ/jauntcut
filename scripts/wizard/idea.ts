// The first step: pick an idea from the list, or have a topic looked into. Reading the page changes nothing.
import { learnedFrom } from "../app-data";
import { ASSISTANT } from "../assistant";
import { rankIdeas } from "../idea-rules";
import { KINDS, nameOfKind } from "../kinds";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import { type Found, foundIn, IDEA_JOBS, isWhole, likeNotes } from "./idea-check";
import { LONGEST_TOPIC } from "./idea-jobs";
import { asked, big, coveredBy, coveredNote, details, head, kindOfIdea, notReady, oldNotes, ROW, sayDay, thinOnes, toPost, whenRow, whyRow } from "./idea-view";
import { directionsJobsFor } from "./directions-plan";
import { lastGathered } from "./leads";
import { type Body, type Ctx, type JobRecord, type KeptIdea, number, Refused, type StepModule, text } from "./types";
import { act, filterBox, group, jobBox, more, note, only, safe } from "./ui";

const LIST = "ideas";
export const GATHER = "Look for new ideas"; // what the run is called, by which it is known again
const LATE = ["waiting", "going", "paused"] as const;
const isMine = (j: JobRecord) => Object.hasOwn(IDEA_JOBS, j.kind) || (j.kind === "run" && j.what === GATHER);
const topicOf = (j: JobRecord) => (typeof j.input.topic === "string" ? j.input.topic : "");
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// Best first, as `npm run ideas -- check` ranks them. If the results can't be read, the scores stand alone and the page says so.
const ranked = (ctx: Ctx, all: KeptIdea[]): { ideas: KeptIdea[]; why?: string } => {
  let points: Record<string, number> = {}, why: string | undefined;
  try {
    points = Object.fromEntries(learnedFrom(ctx.root, ctx.now, ctx.memory).map((k) => [k.name, k.points]));
  } catch (e) {
    why = (e as Error).message;
  }
  const at = new Map(rankIdeas(all.map((k) => k.idea), points).map((i, n) => [i, n])), turn = { suggested: 0, later: 1, made: 2, no: 3 };
  return { ideas: [...all].sort((a, b) => turn[a.state] - turn[b.state] || at.get(a.idea)! - at.get(b.idea)!), why };
};

const buttons = (ctx: Ctx, k: KeptIdea, post?: string) => {
  const to = { idea: k.id, ...(post ? { post } : {}) };
  if (k.state === "made") return act("Make it another way too", "idea/pick", to, { quiet: true });
  return `${act("Make this", "idea/pick", to)}${k.state === "later" ? act("Back to the list", "idea/back", { idea: k.id }, { quiet: true }) : act("Later", "idea/later", { idea: k.id }, { quiet: true })}${act("Not for me", "idea/no", { idea: k.id }, { quiet: true, ask: "This hides the idea for good." })}`;
};
const one = (ctx: Ctx, k: KeptIdea, notes: Parameters<typeof coveredBy>[2], post?: string, fresh = false) => {
  const i = k.idea, warned = k.state === "made" ? [] : coveredBy(ctx, k, notes), old = k.state === "made" ? "" : oldNotes(i, dayOf(ctx.now));
  const find = [i.title, i.hook, i.place ?? "", nameOfKind(kindOfIdea(i)), ...i.questions].join(" ");
  return `<li ${ROW} data-find="${safe(find)}" data-tag="${safe([kindOfIdea(i), k.state].join(" "))}">${whenRow(i)}<div>${head(i)}${k.state === "later" ? `<p class="soft">Kept for later</p>` : ""}${k.posts.length ? `<p>Made as ${k.posts.map((p) => toPost(ctx.root, p)).join(", ")}</p>` : ""}
${whyRow(i)}${coveredNote(ctx, warned)}${warned.length ? act("Find a new angle", "idea/angle", { idea: k.id, post: warned[0].post }, { quiet: true, off: notReady(ctx) }) : ""}${old}${old ? act("Look into it again", "idea/explore", { topic: i.title.slice(0, LONGEST_TOPIC) }, { quiet: true, off: notReady(ctx) }) : ""}${details(i, fresh, asked(i))}</div>
<div class="acts">${buttons(ctx, k, post)}</div></li>`;
};

// What a job brought back, until you have looked at it.
const broughtBack = (ctx: Ctx, j: JobRecord, f: Found | undefined, all: Map<number, KeptIdea>, post?: string) => {
  const close = act(j.kind === "shortlist" ? "Close" : "Keep these in the list", "idea/seen", { job: j.id }, { quiet: true });
  if (!f) return `<section><h2>${safe(j.what)}</h2>${note("What it handed in can’t be read, so nothing of it is shown.", "wrong")}${act("Close", "idea/seen", { job: j.id }, { quiet: true })}</section>`;
  const ideas = f.saved.flatMap((s) => all.get(s.id) ?? []).filter((k) => k.state !== "no"), thin = f.thin.length ? `<h3>${many(f.thin.length, "more", "more")}, too thin</h3><ul class="rows">${thinOnes(f.thin)}</ul>` : "";
  if (j.kind === "shortlist")
    return `<section><h2>${f.saved.length ? `${many(f.saved.length, "new idea")} in the list` : "No new ideas"}</h2><p>From what was gathered${f.leads ? ` on ${safe(sayDay(f.leads))}` : ""}.${f.missing?.length ? ` Nothing good enough for: ${safe(f.missing.join(", "))}.` : ""}${f.fewer ? ` ${safe(f.fewer)}` : ""}</p>${thin}<div class="acts">${close}</div></section>`;
  const few = j.kind === "explore" && f.saved.length < 3, notes = new Map(f.saved.map((s) => [s.id, s.like]));
  const title = j.kind === "explore" ? `${f.saved.length ? many(f.saved.length, "angle") : "No angle"} on “${topicOf(j)}”` : f.saved.length ? "A new angle" : "No new angle";
  return `<section><h2>${safe(title)}</h2>${few || !f.saved.length ? note(`${few && f.saved.length ? "The sources were too thin for three." : "The sources were too thin."}${f.fewer ? ` ${safe(f.fewer)}` : ""}`, "warn") : ""}
<ul class="rows">${ideas.map((k) => one(ctx, k, notes.get(k.id), post, true)).join("")}</ul>${thin}<div class="acts">${ideas.length ? close : act("Close", "idea/seen", { job: j.id }, { quiet: true })}</div></section>`;
};

// What a job has found while it goes on. What did not pass may still be put right, so that is not shown yet.
const soFar = (ctx: Ctx, j: JobRecord, f: Found | undefined, all: Map<number, KeptIdea>, post?: string) => {
  const ideas = f?.saved.flatMap((s) => all.get(s.id) ?? []).filter((k) => k.state !== "no") ?? [];
  if (!ideas.length) return "";
  if (j.kind === "shortlist") return `<p class="soft">${many(ideas.length, "new idea")} so far, in the list below.</p>`;
  const notes = new Map(f!.saved.map((s) => [s.id, s.like]));
  return `<section><h2>${j.kind === "explore" ? `${many(ideas.length, "angle")} so far` : "A new angle"}</h2><p class="soft">You can make ${ideas.length === 1 ? "it" : "one"} now.${j.state === "going" ? " The search goes on meanwhile." : ""}</p>
<ul class="rows">${ideas.map((k) => one(ctx, k, notes.get(k.id), post, true)).join("")}</ul></section>`;
};

const jobsNow = (ctx: Ctx) => {
  const all = ctx.memory.jobs().filter((j) => isMine(j) && !j.settled);
  // Gathering ends as failed when one source could not be read. The list is written all the same, and the source is named below.
  return { going: all.filter((j) => (LATE as readonly string[]).includes(j.state)), failed: all.filter((j) => (j.state === "failed" || j.state === "stopped") && !(j.kind === "run" && ctx.memory.jobs({ kind: "shortlist" }).some((s) => s.id > j.id))), done: all.filter((j) => j.state === "done" && j.kind !== "run") };
};
const gathering = (ctx: Ctx) => jobsNow(ctx).going.some((j) => j.kind === "run" || j.kind === "shortlist");
// The page of the last leads is shown whatever is wrong with them.
const lastTime = (root: string) => {
  try {
    const g = lastGathered(root);
    if (!g) return "";
    return `<p class="soft">Last gathered on ${safe(sayDay(g.day))}.</p>${g.unread.length ? note(`${many(g.unread.length, "source")} could not be read then: ${safe(g.unread.slice(0, 5).join("; "))}${g.unread.length > 5 ? `; and ${g.unread.length - 5} more` : ""}`, "warn") + (g.unread.length > 5 ? more("All that could not be read", `<ul>${g.unread.map((u) => `<li>${safe(u)}</li>`).join("")}</ul>`) : "") : ""}`;
  } catch (e) {
    return note(safe((e as Error).message), "wrong");
  }
};

const theIdea = (ctx: Ctx, body: Body): KeptIdea => {
  const k = ctx.memory.idea(number(body, "idea"));
  if (!k) throw new Refused("This idea isn’t there any more");
  return k;
};
const ready = (ctx: Ctx) => {
  const why = notReady(ctx);
  if (why) throw new Refused(why);
};
const change = (state: "no" | "later" | "suggested") => async (ctx: Ctx, body: Body) => {
  const k = theIdea(ctx, body);
  if (k.state === "made" || k.posts.length) throw new Refused("A post was made from this idea, so it stays as it is");
  ctx.memory.setIdea(k.id, state);
  return {};
};
const clean = (s: string) => s.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim();

export const ideaStep: StepModule = {
  async page(ctx, { query }) {
    const all = ctx.memory.ideas(), whole = all.filter(isWhole), broken = all.length - whole.length, byId = new Map(whole.map((k) => [k.id, k])), off = notReady(ctx);
    const said = query.get("post") ?? "", post = SLUG.test(said) ? said : undefined;
    const { going, failed, done } = jobsNow(ctx), found = new Map([...going, ...done].map((j) => [j.id, foundIn(j)])), notes = likeNotes(ctx.memory);
    // What an open answer shows is not in the list a second time.
    const above = new Set([...going, ...done].filter((j) => j.kind !== "shortlist").flatMap((j) => found.get(j.id)?.saved.map((s) => s.id) ?? []));
    const { ideas, why } = ranked(ctx, whole.filter((k) => k.state !== "no" && !above.has(k.id)));
    const kinds = KINDS.filter((k) => ideas.some((i) => kindOfIdea(i.idea) === k)), later = ideas.filter((i) => i.state === "later").length, made = ideas.filter((i) => i.state === "made").length;
    const tags = [...kinds.map((k) => ({ tag: k as string, label: `${big(nameOfKind(k))} ${ideas.filter((i) => kindOfIdea(i.idea) === k).length}` })), ...(later ? [{ tag: "later", label: `Later ${later}` }] : []), ...(made ? [{ tag: "made", label: `Made ${made}` }] : [])];
    return {
      title: "Pick an idea",
      body: `${off ? note(`Looking for ideas needs ${safe(ASSISTANT.name)}, which isn’t connected. <a href="/settings">Connect it in Settings</a>. You can pick from the list without it.`) : ""}
${post ? note(`Choose the idea ${toPost(ctx.root, post)} is about instead.`) : ""}
${going.map((j) => `${jobBox(j)}${soFar(ctx, j, found.get(j.id), byId, post)}`).join("")}${failed.map((j) => `${jobBox(j)}<div class="acts">${act("Hide this", "idea/seen", { job: j.id }, { quiet: true })}</div>`).join("")}
${done.map((j) => broughtBack(ctx, j, found.get(j.id), byId, post)).join("")}
${why ? note(`What your results say about each kind can’t be read, so it isn’t used here: ${safe(why)}`, "warn") : ""}${broken ? note(`${many(broken, "idea")} in the list can’t be read, and ${broken === 1 ? "isn’t" : "aren’t"} shown.`, "warn") : ""}
${ideas.length ? '<p class="soft">Best first. Nothing here for you? <a href="#find">Find new ideas</a>.</p>' : ""}${done.length || above.size ? "<h2>Your ideas</h2>" : ""}${group(`${filterBox(LIST, "Search your ideas, or type any topic", { name: "topic", hint: "A place, a question, a thing" })}${tags.length > 1 ? only(LIST, tags) : ""}
${ideas.length ? `<ul class="rows" id="${LIST}">${ideas.map((k) => one(ctx, k, notes.get(k.id), post)).join("")}</ul><p class="soft" data-none hidden>Nothing in your list fits that.</p>` : `<ul class="rows" id="${LIST}"></ul><p class="soft">No ideas in the list yet. Type a topic, or find new ideas.</p>`}
<div class="note" data-typed-only hidden><p><b>Explore “<span data-typed></span>”</b></p><p class="soft">Reads up on it and brings back three angles, each with its sources.</p>${act("Explore", "idea/explore", {}, { off })}</div>`)}
<section id="find"><h2>Find new ideas</h2><p class="soft">Gathers what people look up, ask and read about, then writes a shortlist, about one for each kind chosen in <a href="/settings">Settings</a>. The first time in a day takes about ten minutes. You can go on meanwhile.</p>
${act("Find new ideas", "idea/find", {}, { off: off ?? (gathering(ctx) ? "It is looking already" : undefined) })}${lastTime(ctx.root)}</section>`,
    };
  },
  actions: {
    async pick(ctx, body) {
      const k = theIdea(ctx, body), post = body.post === undefined ? undefined : text(body, "post");
      if (post !== undefined && !SLUG.test(post)) throw new Refused("There is no such post");
      if (!isWhole(k)) throw new Refused("This idea can’t be read, so nothing can be made from it");
      const asked = directionsJobsFor(ctx.memory, k.id).some((j) => ["waiting", "going", "paused", "done"].includes(j.state));
      // Only a help. The next page works without it, and can ask again.
      if (ctx.assistant === "ready" && !asked) try {
        ctx.runner.think("directions", { what: `Make three directions for “${k.idea.title}”`, input: { idea: k.id, language: k.idea.language ?? ctx.memory.choices().language } });
      } catch {}
      return { go: `/create/directions/${k.id}${post ? `?post=${post}` : ""}` };
    },
    no: change("no"),
    later: change("later"),
    back: change("suggested"),
    async explore(ctx, body) {
      ready(ctx);
      const topic = clean(text(body, "topic"));
      if (!/[\p{L}\p{N}]/u.test(topic)) throw new Refused("Type a topic first");
      if (topic.length > LONGEST_TOPIC) throw new Refused(`That is ${topic.length} letters. Say the topic in ${LONGEST_TOPIC} at most`);
      if (jobsNow(ctx).going.some((j) => j.kind === "explore" && topicOf(j).toLowerCase() === topic.toLowerCase())) throw new Refused("This topic is being looked into already");
      return { job: ctx.runner.think("explore", { what: `Explore “${topic}”`, input: { topic } }) };
    },
    async angle(ctx, body) {
      ready(ctx);
      const k = theIdea(ctx, body), post = body.post === undefined ? undefined : text(body, "post");
      if (post !== undefined && !SLUG.test(post)) throw new Refused("There is no such post");
      if (!isWhole(k)) throw new Refused("This idea can’t be read");
      if (jobsNow(ctx).going.some((j) => j.kind === "angle" && j.input.idea === k.id)) throw new Refused("A new angle on this is being looked for already");
      return { job: ctx.runner.think("angle", { what: `Find a new angle on “${k.idea.title}”`, input: { idea: k.id, ...(post ? { post } : {}) } }) };
    },
    async find(ctx) {
      ready(ctx);
      if (gathering(ctx)) throw new Refused("It is looking for new ideas already");
      return { job: ctx.runner.run([["ideas"]], { what: GATHER, heavy: false, evenIfFailed: true, then: { kind: "shortlist", what: "Write the shortlist", input: {} } }) };
    },
    async seen(ctx, body) {
      const j = ctx.memory.job(number(body, "job"));
      if (!j || !isMine(j)) throw new Refused("This isn’t there any more");
      if ((LATE as readonly string[]).includes(j.state)) throw new Refused("It is still going. Stop it first");
      ctx.memory.changeJob(j.id, { settled: true });
      return {};
    },
  },
};
