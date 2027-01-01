// The ideas: the page Ideas (/ideas), and the first step of a post (/create), which are one screen. At the left the topics, in the
// middle the list with its search, and beside it all about the chosen idea. Reading the page changes nothing.
import { learnedFrom } from "../app-data";
import { ASSISTANT } from "../assistant";
import { rankIdeas } from "../idea-rules";
import { timing } from "../idea-timing";
import { type IdeaKind, isKind, KIND_GROUPS, nameOfKind } from "../kinds";
import { type IconName, icon } from "../look/icons";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import { type Found, foundIn, IDEA_JOBS, isWhole, likeNotes } from "./idea-check";
import { LONGEST_TOPIC } from "./idea-jobs";
import { allOf, big, coveredBy, coveredNote, inTongue, kindOfIdea, lastDay, marks, notReady, sayDay, thinOnes, toPost } from "./idea-view";
import { nearestIn } from "../similar";
import { studiedFor } from "./directions-notes";
import { directionsJobsFor, styleIn } from "./directions-plan";
import { lastGathered } from "./leads";
import { ideaOf } from "./state";
import { startsWith } from "./styles-top";
import { type Body, type Ctx, type JobRecord, type KeptIdea, number, Refused, type StepModule, text } from "./types";
import { act, empty, filterBox, group, head, jobBox, KIND_ICON, more, moreMenu, nextBar, note, safe, sided, sideMenu, split, tag } from "./ui";

const LIST = "ideas", SEARCH = "Search your ideas, or type any topic";
export const GATHER = "Finding new ideas"; // what the run is called, by which it is known again
const GATHERS = [GATHER, "Look for new ideas"]; // and what it was called before
const LATE = ["waiting", "going", "paused"] as const;
// The style or series that was asked for on the Styles page. One that is gone meanwhile stops nothing.
const wanted = (ctx: Ctx, style: unknown) => {
  try {
    return styleIn(ctx, style);
  } catch {
    return styleIn(ctx, undefined);
  }
};
const isMine = (j: JobRecord) => Object.hasOwn(IDEA_JOBS, j.kind) || (j.kind === "run" && GATHERS.includes(j.what));
const topicOf = (j: JobRecord) => (typeof j.input.topic === "string" ? j.input.topic : "");
const kindIn = (j: JobRecord) => (isKind(j.input.kind) ? j.input.kind : undefined); // asked for from a topic with no ideas
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

// ---- the topics ----
// What each is, in one sentence, for whoever opens one that has no ideas yet. `about`: what is asked for there.
const KIND: Record<IdeaKind, { is: string; about?: string }> = {
  story: { is: "True stories that happened somewhere: a person, a date, a border or a building, and the surprise behind it." },
  whatif: { is: "Questions about things that never happened, answered with what science knows.", about: "what-if questions" },
  space: { is: "Rockets, planets and machines, and what they change for us." },
  how: { is: "How something works, from a zip to a power station, one step at a time." },
  fact: { is: "Surprising facts, each one explained and with its source.", about: "surprising facts" },
  news: { is: "A story in the news: what happened, why, and what it changes.", about: "the news" },
  farming: { is: "How food is grown, moved and cooked, and what farmers deal with." },
  defence: { is: "How ships, aircraft and armies work, and the history behind them." },
  seasonal: { is: "Places that are at their best in the next three months." },
  offbeat: { is: "Places worth the journey that most travellers have not heard of." },
  trip: { is: "Routes of a few days that you can really travel, stop by stop." },
  tip: { is: "One thing that makes a journey cheaper, safer or easier." },
};
const about = (k: IdeaKind) => KIND[k].about ?? nameOfKind(k);
const ORDER = KIND_GROUPS.flatMap((g) => g.kinds);
const OPEN = 12, FEW = 5; // with more ideas than this they stand by topic, and of each topic this many until it is chosen

// Best first, as `npm run ideas -- check` ranks them. If the results can't be read, the scores stand alone and the page says so.
const ranked = (ctx: Ctx, all: KeptIdea[]): { ideas: KeptIdea[]; why?: string } => {
  let points: Record<string, number> = {}, why: string | undefined;
  try {
    points = Object.fromEntries(learnedFrom(ctx.root, ctx.now, ctx.memory).map((k) => [k.name, k.points]));
  } catch (e) {
    why = (e as Error).message;
  }
  const at = new Map(rankIdeas(all.map((k) => k.idea), points).map((i, n) => [i, n])), turn = { suggested: 0, later: 2, made: 3, no: 4 }, today = dayOf(ctx.now);
  const place = (k: KeptIdea) => turn[k.state] + (k.state === "suggested" && timing(k.idea, today).expires?.late ? 1 : 0); // too late to post: below all that are not
  return { ideas: [...all].sort((a, b) => place(a) - place(b) || at.get(a.idea)! - at.get(b.idea)!), why };
};

// ---- one idea ----
const FIND = "Find a different idea on this topic", AGAIN = "Search this topic again";
// `under`: it stands below the heading of its own topic, which is not said again in each row.
type Shown = { k: KeptIdea; from?: "new"; rest?: boolean; under?: boolean; hidden: boolean };
const words = (i: KeptIdea["idea"]) => [i.hook, i.title, i.place ?? "", nameOfKind(kindOfIdea(i)), ...i.questions].join(" ");
const row = ({ k, from, rest, under, hidden }: Shown, on: boolean, today: string) => {
  const i = k.idea, kind = kindOfIdea(i) as IdeaKind, by = `${under ? "" : `<span>${icon(KIND_ICON[kind], "s")}${safe(big(nameOfKind(kind)))}</span>`}${i.place?.trim() ? `<span>${safe(i.place)}</span>` : ""}`, state = k.state === "later" ? tag("Saved", "green", "bookmark") : k.state === "made" ? tag("Used", "grey", "tick") : from ? tag("New", "green") : "", right = `${k.state === "made" ? "" : lastDay(i, today)}${state}`;
  return `<button type="button" id="idea-${k.id}" data-pick="the-idea-${k.id}" data-key="idea" data-of="${k.id}" data-find="${safe(words(i))}" data-tag="${kind} ${k.state}"${rest ? " data-rest" : ""} aria-controls="the-idea-${k.id}" aria-pressed="${on}" tabindex="${on ? 0 : -1}"${hidden ? " hidden" : ""}><span class="say"${inTongue(i.language)}>${safe(i.hook)}</span>${by ? `<span class="by">${by}</span>` : ""}${right ? `<span class="right">${right}</span>` : ""}</button>`;
};
const pane = (ctx: Ctx, k: KeptIdea, [notes, near]: [Parameters<typeof coveredBy>[2], Parameters<typeof coveredBy>[3]], shown: boolean, post?: string) => {
  const i = k.idea, used = k.state === "made", warned = used ? [] : coveredBy(ctx, k, notes, near), off = notReady(ctx), to = { idea: k.id, ...(post ? { post } : {}) }, title = i.title;
  const angle = { idea: k.id, ...(warned[0] ? { post: warned[0].post } : {}) };
  return `<div id="the-idea-${k.id}" data-panel${shown ? "" : " hidden"}><button type="button" class="b q text back" data-back>${icon("back")}<span>Back to the list</span></button>
<div class="pane-top">${marks(i, k.state === "later" ? tag("Saved for later", "green", "bookmark") : used ? tag("Used", "grey", "tick") : "")}${moreMenu(title, [
    { label: FIND, icon: "ideas", does: "idea/angle", given: angle, off }, { label: AGAIN, icon: "same", does: "idea/explore", given: { topic: i.title.slice(0, LONGEST_TOPIC) }, off },
    !used && { label: "Remove", icon: "bin", bad: true, does: "idea/no", given: { idea: k.id }, ask: "Remove this idea? You can’t bring it back." },
  ])}</div><h2 class="s"${inTongue(i.language)}>${safe(i.hook)}</h2>
<div class="acts">${act(used ? "Make another post from this idea" : "Use this idea", "idea/pick", to, { about: title })}${used ? "" : k.state === "later" ? act("Undo save", "idea/back", { idea: k.id }, { look: "text", icon: "undo", about: title }) : act("Save for later", "idea/later", { idea: k.id }, { look: "text", icon: "bookmark", about: title })}</div>
${k.posts.length ? `<p class="soft">Used for: ${k.posts.map((p) => toPost(ctx.root, p)).join(", ")}</p>` : ""}${coveredNote(ctx, warned)}${allOf(i, dayOf(ctx.now))}</div>`;
};

// ---- the list ----
type Part = { title: string; icon?: IconName; html?: string; see?: IdeaKind; rows: Shown[] };
const close = (j: JobRecord) => act("Close", "idea/seen", { job: j.id }, { look: "text", icon: "close", about: j.what });
const thinPart = (f: Found) => (f.thin.length ? more(`${f.thin.length} more ${f.thin.length === 1 ? "idea was" : "ideas were"} left out`, `<ul class="rows">${thinOnes(f.thin)}</ul>`) : "");
const asksFor = (j: JobRecord) => { const k = kindIn(j); return k ? `about ${about(k)}` : `about “${topicOf(j)}”`; };
// What a search brought back, until it is closed. Its ideas stand first in the list, under its name.
const broughtBack = (j: JobRecord, f: Found | undefined, there: number) => {
  if (!f) return { title: j.what, html: `${note("The result could not be opened. Please search again.", "wrong")}`, close: close(j) };
  const fewer = f.fewer ? ` ${safe(f.fewer)}` : "";
  if (j.kind === "shortlist") return { title: f.saved.length ? `${many(f.saved.length, "new idea")} added to your list` : "No new ideas", html: `<p>From the ${f.leads ? `search on ${safe(sayDay(f.leads))}` : "last search"}.${f.missing?.length ? ` No good idea found for: ${safe(f.missing.join(", "))}.` : ""}${fewer}</p>${thinPart(f)}`, close: close(j) };
  const title = j.kind === "explore" ? `${f.saved.length ? many(there || f.saved.length, "idea") : "No ideas"} ${asksFor(j)}` : f.saved.length ? "A different idea" : "No different idea found", few = !f.saved.length || (j.kind === "explore" && f.saved.length < 3);
  return { title, html: `${few ? note(`${f.saved.length ? "There were not enough good sources for three ideas." : "There were not enough good sources."}${fewer}`, "warn") : ""}${thinPart(f)}`, close: close(j) };
};
type Brought = ReturnType<typeof broughtBack>;
const top = ({ title, html, close = "" }: Omit<Brought, "close"> & { close?: string }) => `<div class="top"><h2>${safe(title)}</h2>${close}</div>${html}`;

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
    return `<p class="soft">Last search: ${safe(sayDay(g.day))}.</p>${g.unread.length ? note(`The last search could not read ${many(g.unread.length, "source")}: ${safe(g.unread.slice(0, 5).join("; "))}${g.unread.length > 5 ? `; and ${g.unread.length - 5} more` : ""}`, "warn") + (g.unread.length > 5 ? more("Show all of them", `<ul>${g.unread.map((u) => `<li>${safe(u)}</li>`).join("")}</ul>`) : "") : ""}`;
  } catch (e) {
    return note(safe((e as Error).message), "wrong");
  }
};

// Which ones those are, as far as they say it, so that they can be found and put right.
const named = (all: KeptIdea[]) => {
  const says = all.slice(0, 5).flatMap(({ idea: i }) => (typeof i?.title === "string" && i.title.trim() ? [`“${safe(i.title)}”${typeof i.kind === "string" && !isKind(i.kind) ? ` (its topic “${safe(String(i.kind))}” is not known)` : ""}`] : []));
  return says.length ? `: ${says.join(", ")}` : "";
};
const theIdea = (ctx: Ctx, body: Body): KeptIdea => {
  const k = ctx.memory.idea(number(body, "idea"));
  if (!k) throw new Refused("This idea was removed. Reload the page");
  return k;
};
const ready = (ctx: Ctx) => {
  const why = notReady(ctx);
  if (why) throw new Refused(why);
};
const change = (state: "no" | "later" | "suggested") => async (ctx: Ctx, body: Body) => {
  const k = theIdea(ctx, body);
  if (k.state === "made" || k.posts.length) throw new Refused("You already made a post from this idea, so you can’t save or remove it");
  ctx.memory.setIdea(k.id, state);
  return {};
};
const clean = (s: string) => s.normalize("NFC").replace(/[\p{Cc}\s]+/gu, " ").trim();

// The idea of a post whose text is written: to read, as it can no longer be another one.
const chosenFor = async (ctx: Ctx, slug: string) => {
  const id = await ideaOf(ctx.memory, ctx.root, slug), k = id === undefined ? undefined : ctx.memory.idea(id), i = k && isWhole(k) ? k.idea : undefined;
  return { title: "Your idea", body: `${head("Your idea")}${i ? `<div class="its-idea">${marks(i)}<h2 class="s"${inTongue(i.language)}>${safe(i.hook)}</h2>${allOf(i, dayOf(ctx.now))}</div>` : empty("No saved idea", "This post was not started from an idea in your list.")}${nextBar(`/create/${slug}/directions`)}` };
};
export const ideaStep: StepModule = {
  async page(ctx, { slug, query, name = "Pick an idea" }) {
    if (slug) return chosenFor(ctx, slug);
    const all = ctx.memory.ideas(), whole = all.filter(isWhole), broken = all.filter((k) => !isWhole(k)), off = notReady(ctx), today = dayOf(ctx.now);
    const said = query.get("post") ?? "", post = SLUG.test(said) ? said : undefined;
    const { going, failed, done } = jobsNow(ctx), found = new Map([...going, ...done].map((j) => [j.id, foundIn(j)])), notes = likeNotes(ctx.memory);
    const { ideas, why } = ranked(ctx, whole.filter((k) => k.state !== "no")), byId = new Map(ideas.map((k) => [k.id, k]));
    // The topic and the idea the address asks for. One that isn't there is no reason to show nothing.
    const asks = query.get("kind") ?? "", topic = isKind(asks) || asks === "later" || asks === "made" ? asks : "", fits = (k: KeptIdea) => !topic || topic === kindOfIdea(k.idea) || topic === k.state;
    const wanted = byId.get(Number(query.get("idea"))), asked = wanted && fits(wanted) ? wanted : undefined;

    // First what searches brought, each idea once and never a second time below. Then the rest: by topic, once there are many.
    const above = new Set<number>(), fresh = new Set([...going, ...done].filter((j) => j.kind === "shortlist").flatMap((j) => found.get(j.id)?.saved.map((s) => s.id) ?? []));
    const its = (f: Found | undefined) => (f?.saved ?? []).flatMap((s) => { const k = above.has(s.id) ? undefined : byId.get(s.id); if (!k) return []; above.add(k.id); return [k]; });
    const shown = (k: KeptIdea, rest = false): Shown => ({ k, ...(fresh.has(k.id) ? { from: "new" } : {}), ...(rest && k !== asked ? { rest } : {}), hidden: !fits(k) || (!topic && rest && k !== asked) });
    const parts: Part[] = [], before: string[] = [];
    for (const j of going) {
      const f = found.get(j.id), n = (f?.saved ?? []).filter((s) => byId.has(s.id)).length;
      before.push(jobBox(j));
      if (n && j.kind === "shortlist") before.push(`<p class="soft">${many(n, "new idea")} so far, in the list below.</p>`);
      else if (n) parts.push({ title: j.kind === "explore" ? `${many(n, "idea")} ${asksFor(j)} so far` : "A different idea", html: `<p class="soft">You can use ${n === 1 ? "it" : "one"} now.${j.state === "going" ? " The search continues." : ""}</p>`, rows: its(f).map((k) => shown(k)) });
    }
    for (const j of failed) before.push(`<div class="ended">${jobBox(j)}${close(j)}</div>`);
    for (const j of done) {
      const f = found.get(j.id), rows = j.kind === "shortlist" ? [] : its(f).map((k) => shown(k)), b = broughtBack(j, f, rows.length);
      if (rows.length) parts.push({ title: b.title, html: `${b.close}${b.html}`, rows });
      else before.push(`<section class="brought">${top(b)}</section>`);
    }
    const rest = ideas.filter((k) => !above.has(k.id)), grouped = rest.length > OPEN;
    if (grouped) for (const kind of ORDER) {
      const of = rest.filter((k) => kindOfIdea(k.idea) === kind), most = of.length > FEW + 1 ? FEW : of.length;
      if (of.length) parts.push({ title: big(nameOfKind(kind)), icon: KIND_ICON[kind], ...(most < of.length ? { see: kind } : {}), rows: of.map((k, n) => ({ ...shown(k, n >= most), under: true })) });
    } else if (rest.length) parts.push({ title: parts.length ? "Your other ideas" : "", rows: rest.map((k) => shown(k)) });
    const rows = parts.flatMap((p) => p.rows), chosen = asked ?? rows.find((r) => !r.hidden)?.k, seen = rows.some((r) => !r.hidden);

    const count = (tag: string) => ideas.filter((k) => kindOfIdea(k.idea) === tag || k.state === tag).length, n = (tag: string) => count(tag) || undefined;
    const menu = sideMenu("Topics", [
      { items: [{ label: "All ideas", icon: "ideas", pick: "", note: ideas.length || undefined, on: !topic }, { label: "Saved for later", icon: "bookmark", pick: "later", note: n("later"), on: topic === "later" }, { label: "Already used", icon: "tick", pick: "made", note: n("made"), on: topic === "made" }] },
      ...KIND_GROUPS.map((g) => ({ name: g.name, items: g.kinds.map((k) => ({ label: big(nameOfKind(k)), icon: KIND_ICON[k], pick: k, note: n(k), on: topic === k })) })),
    ], { list: LIST, key: "kind" });
    const running = gathering(ctx) ? "A search is already running" : undefined, find = (main: boolean) => act("Find new ideas", "idea/find", {}, { look: main ? "main" : "tint", icon: "find", off: off ?? running });
    const heading = (p: Part) => (p.title ? `<div class="part" data-head${p.rows.some((r) => !r.hidden) ? "" : " hidden"}><h2>${p.icon ? icon(p.icon) : ""}${safe(p.title)}</h2>${p.see ? `<button type="button" class="b q text" data-only="${LIST}" data-of="${p.see}" data-key="kind" aria-pressed="false" data-see${topic ? " hidden" : ""}>See all ${count(p.see)}<span class="hid"> in ${safe(p.title)}</span></button>` : ""}${p.html ?? ""}</div>` : "");
    // Where nothing is to be seen: what would be here, and how it gets here.
    const none = (tag: string, html: string) => `<div data-none-of="${tag}"${!seen && topic === tag ? "" : " hidden"}>${group(html)}</div>`;
    const nones = [
      ...(ideas.length ? [] : [none("", empty("No ideas yet", "Type any topic above, or let Jauntcut look at what people search for and ask about right now.", find(true)))]),
      ...(count("later") ? [] : [none("later", empty("Nothing saved yet", "Press “Save for later” on an idea, and it waits for you here."))]),
      ...(count("made") ? [] : [none("made", empty("No idea used yet", "An idea you made a post from is listed here, so that you can use it again."))]),
      ...ORDER.filter((k) => !count(k)).map((k) => none(k, empty(big(nameOfKind(k)), KIND[k].is, act(`Find ideas about ${about(k)}`, "idea/explore", { topic: about(k), kind: k }, { icon: "find", off })))),
    ].join("");
    const typed = (main: boolean) => act("Find new ideas about “@@”", "idea/explore", {}, { look: main ? "main" : "tint", icon: "find", off }).replace("@@", "<span data-typed></span>");
    const work = `${head(name)}${startsWith(ctx.memory, !!post)}
${off ? note(`${safe(ASSISTANT.name)} is not connected, so Jauntcut can’t look for new ideas. <a href="/settings?part=assistant">Connect it in Settings</a>. You can still use the ideas in your list.`) : ""}${post ? note(`Choose a different idea for ${toPost(ctx.root, post)}.`) : ""}
${group(`<div class="look-for">${filterBox(LIST, SEARCH, { name: "topic", hint: SEARCH })}${ideas.length ? find(false) : ""}</div>
${before.join("")}${why ? note(`Your results could not be read, so the order does not use them: ${safe(why)}`, "warn") : ""}${broken.length ? note(`${many(broken.length, "idea")} could not be opened and ${broken.length === 1 ? "is" : "are"} not shown${named(broken)}.`, "warn") : ""}
<div class="irows" id="${LIST}" data-picks="idea" role="group" aria-label="Ideas">${parts.map((p) => `${heading(p)}${p.rows.map((r) => row(r, r.k === chosen, today)).join("")}`).join("")}</div>
<div class="typed" data-none-typed hidden><p>Nothing in this list about “<span data-typed></span>”.</p>${typed(true)}<p class="soft">${safe(ASSISTANT.name)} reads about it and suggests up to three ideas, each with its sources. It takes some minutes.</p><button type="button" class="b q" data-elsewhere hidden data-only="${LIST}" data-of="" data-key="kind" aria-pressed="false">Look in all your ideas</button></div>
<div class="typed" data-more-typed hidden>${typed(false)}</div>`)}
${nones}
<section class="foot-note"><h2>Where new ideas come from</h2><p class="soft">Jauntcut checks what people search for, ask and read, and suggests about one idea for each topic you chose in <a href="/settings?part=ideas">Settings</a>. The first search of the day takes about ten minutes. You can keep working. The best ideas stand first.</p>${lastTime(ctx.root)}</section>`;
    const near = nearestIn(ctx.memory, ctx.root), aside = `<div data-panels="idea"${seen ? "" : " hidden"}>${rows.map(({ k }) => pane(ctx, k, [notes.get(k.id), near], k === chosen, post)).join("")}</div><p class="soft how" data-how${seen ? " hidden" : ""}>The idea you choose is shown here, with its questions and sources.</p>`;
    return { title: name, body: sided(menu, split(work, aside, "The chosen idea"), `data-ideas${asked ? " data-open" : ""}`) };
  },
  actions: {
    async pick(ctx, body) {
      const k = theIdea(ctx, body), post = body.post === undefined ? undefined : text(body, "post");
      if (post !== undefined && !SLUG.test(post)) throw new Refused("This post could not be found");
      if (!isWhole(k)) throw new Refused("This idea could not be opened. Choose another one");
      const asked = directionsJobsFor(ctx.memory, k.id).some((j) => ["waiting", "going", "paused", "done"].includes(j.state));
      // Only a help. The next page works without it, and can ask again.
      if (ctx.assistant === "ready" && !asked) try {
        const { language, style } = ctx.memory.choices();
        ctx.runner.think("directions", { what: `Making three outlines for “${k.idea.title}”`, input: { idea: k.id, studied: studiedFor(ctx.memory, k.idea), language: k.idea.language ?? language, ...wanted(ctx, style) } });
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
      if (topic.length > LONGEST_TOPIC) throw new Refused(`Your topic has ${topic.length} characters. The limit is ${LONGEST_TOPIC}`);
      if (jobsNow(ctx).going.some((j) => j.kind === "explore" && topicOf(j).toLowerCase() === topic.toLowerCase())) throw new Refused("Jauntcut is already looking for ideas on this topic");
      const kind = isKind(body.kind) ? body.kind : undefined; // from a topic with no ideas: then all of them are of that one
      return { job: ctx.runner.think("explore", { what: `Finding ideas about ${kind ? about(kind) : `“${topic}”`}`, input: { topic, ...(kind ? { kind } : {}) } }) };
    },
    async angle(ctx, body) {
      ready(ctx);
      const k = theIdea(ctx, body), post = body.post === undefined ? undefined : text(body, "post");
      if (post !== undefined && !SLUG.test(post)) throw new Refused("This post could not be found");
      if (!isWhole(k)) throw new Refused("This idea could not be opened. Choose another one");
      if (jobsNow(ctx).going.some((j) => j.kind === "angle" && j.input.idea === k.id)) throw new Refused("Jauntcut is already looking for a different idea on this topic");
      return { job: ctx.runner.think("angle", { what: `Finding a different idea about “${k.idea.title}”`, input: { idea: k.id, ...(post ? { post } : {}) } }) };
    },
    async find(ctx) {
      ready(ctx);
      if (gathering(ctx)) throw new Refused("A search for new ideas is already running");
      return { job: ctx.runner.run([["ideas"]], { what: GATHER, heavy: false, evenIfFailed: true, then: { kind: "shortlist", what: "Writing the list of ideas", input: {} } }) };
    },
    async seen(ctx, body) {
      const j = ctx.memory.job(number(body, "job"));
      if (!j || !isMine(j)) throw new Refused("This was already closed. Reload the page");
      if ((LATE as readonly string[]).includes(j.state)) throw new Refused("This is still running. Stop it first");
      ctx.memory.changeJob(j.id, { settled: true });
      return {};
    },
  },
};
