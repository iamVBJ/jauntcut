// The ideas: the page Ideas (/ideas), and the first step of a post (/create), which are one screen. One box for a topic, below it the
// topics, of which one is open with its ideas numbered from the newest, and beside them the chosen idea. The ideas that were saved
// stand behind a small button beside the title. One that a post was made from is not here: its post is on the page Posts, and the idea comes
// back when that post is deleted before it was posted. What was archived stands at the end, to be restored or deleted. Reading the page changes nothing.
import { ASSISTANT } from "../assistant";
import { kindsOf } from "../country-rules";
import { languagesOf } from "../idea-languages";
import { type IdeaKind, isKind, KIND_GROUPS, nameOfKind } from "../kinds";
import { type IconName, icon } from "../look/icons";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import { type Found, IDEA_JOBS, isWhole, likeNotes, PUT_AWAY, REPEATS } from "./idea-check";
import { joinFound, LONGEST_TOPIC, sharedOut } from "./idea-jobs";
import { cameWith, forgetPassed, isAway, isLate, isOpen, OPEN, PASSED_DAYS, ranked, tidyIdeas } from "./idea-limits";
import { allOf, big, coveredBy, coveredNote, foldsOf, inTongue, kindOfIdea, lastDay, marks, notReady, oldNotes, pointOf, restOf, sayDay, thinOnes, toPost } from "./idea-view";
import { nearestIn } from "../similar";
import { studiedFor } from "./directions-notes";
import { directionsJobsFor, styleIn } from "./directions-plan";
import { lastGathered } from "./leads";
import { endCollecting, GATHERS } from "./leads-ahead";
import { startAhead } from "./research-ahead";
import { inOnes } from "./parts";
import { ideaOf } from "./state";
import { startsWith } from "./styles-top";
import { type Body, type Ctx, type IdeaState, type JobRecord, type KeptIdea, number, Refused, type StepModule, text } from "./types";
import { act, empty, group, head, jobBox, KIND_ICON, more, moreMenu, nextBar, note, safe, split } from "./ui";

const LIST = "ideas", SUGGEST = "Get ideas", WHERE = "where-from";
export const GATHER = GATHERS[0]; // what the run is called, by which it is known again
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
// What each is, in one sentence, for whoever opens one that has no ideas now. `about`: what is asked for there.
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

// ---- one idea ----
const FIND = "Find a different idea on this topic", AGAIN = "Search this topic again";
const words = (i: KeptIdea["idea"]) => [i.hook, i.title, i.place ?? "", nameOfKind(kindOfIdea(i)), ...i.questions].join(" ");
// `n`: its number where it stands now. `home`: the part it belongs to, where it goes back to after a search (client-ideas.ts).
const row = (k: KeptIdea, { n, home, rank, on, seen, today }: { n: number; home: string; rank: number; on: boolean; seen: boolean; today: string }) =>
  `<li data-row="${rank}" data-home="${safe(home)}" data-state="${k.state}"><button type="button" id="idea-${k.id}" data-pick="the-idea-${k.id}" data-key="idea" data-of="${k.id}" data-find="${safe(words(k.idea))}" aria-controls="the-idea-${k.id}" aria-pressed="${on}" tabindex="${on ? 0 : -1}"${seen ? "" : " hidden"}><b>${n}</b><span${inTongue(k.idea.language)}>${safe(k.idea.hook)}</span>${lastDay(k.idea, today)}</button>${k.state === "new" ? addOne(k) : ""}</li>`;
const addOne = (k: KeptIdea) => `<span class="act"><button type="button" class="b q ic" data-do="idea/add" data-with="${safe(JSON.stringify({ ideas: [k.id] }))}" aria-label="${safe(`Add to your list: ${k.idea.title}`)}" title="Add to your list">${icon("plus")}</button></span>`;
// A button that is only a bookmark, filled once the idea is saved. Its name says what a press does.
const keep = (k: KeptIdea) => { const kept = k.state === "later", says = kept ? "Undo save" : "Save for later"; return `<span class="act"><button type="button" class="b q ic" data-do="idea/${kept ? "back" : "later"}" data-with="${safe(JSON.stringify({ idea: k.id }))}" aria-label="${safe(`${says}: ${k.idea.title}`)}" title="${says}"${kept ? " data-kept" : ""}>${icon("bookmark")}</button></span>`; };
const GONE = "Delete this idea? You can’t undo this, and it won’t be suggested again.";
const awayRow = (k: KeptIdea) => `<li><span${inTongue(k.idea.language)}>${safe(k.idea.hook)}</span><div class="acts">${act("Restore", "idea/restore", { idea: k.id }, { look: "tint", icon: "undo", about: k.idea.title })}${act("Delete", "idea/no", { idea: k.id }, { look: "text", icon: "bin", bad: true, about: k.idea.title, ask: GONE })}</div></li>`;
const SHOWN = 20; // of the archived ones, before "Show all"
const awayPart = (all: KeptIdea[]) => {
  const rows = (some: KeptIdea[]) => `<ul class="rows ask">${some.map(awayRow).join("")}</ul>`;
  return all.length ? more(`Archived ideas (${all.length})`, `${rows(all.slice(0, SHOWN))}${all.length > SHOWN ? more(`Show all ${all.length}`, rows(all.slice(SHOWN))) : ""}`) : "";
};
const pane = (ctx: Ctx, k: KeptIdea, [notes, near]: [Parameters<typeof coveredBy>[2], Parameters<typeof coveredBy>[3]], shown: boolean, post?: string) => {
  const i = k.idea, warned = coveredBy(ctx, k, notes, near), off = notReady(ctx), to = { idea: k.id, ...(post ? { post } : {}) }, title = i.title, today = dayOf(ctx.now);
  const angle = { idea: k.id, ...(warned[0] ? { post: warned[0].post } : {}) };
  return `<div id="the-idea-${k.id}" data-panel${shown ? "" : " hidden"}><button type="button" class="b q text back" data-back>${icon("back")}<span>Back to the list</span></button>
<h2 class="s"${inTongue(i.language)}>${safe(i.hook)}</h2>${i.place?.trim() ? `<p class="at">${safe(i.place)}</p>` : ""}${pointOf(i, k.id)}
<div class="acts">${act("Use this idea", "idea/pick", to, { about: title })}${keep(k)}${moreMenu(title, [
    { label: "More about this idea", icon: "info", shows: `more-${k.id}` },
    { label: FIND, icon: "ideas", does: "idea/angle", given: angle, off }, { label: AGAIN, icon: "same", does: "idea/explore", given: { topic: i.title.slice(0, LONGEST_TOPIC) }, off },
    { label: "Where ideas come from", icon: "find", shows: WHERE },
    { label: "Archive", icon: "box", does: "idea/archive", given: { idea: k.id } }, { label: "Delete", icon: "bin", bad: true, does: "idea/no", given: { idea: k.id }, ask: GONE },
  ])}</div>
${coveredNote(ctx, warned)}${oldNotes(i, today)}${foldsOf(i, k.id, today)}<div class="rest-of" id="more-${k.id}" tabindex="-1" hidden>${restOf(i, today)}</div></div>`;
};

// ---- the list ----
// One row of the list that opens: a topic (its key is the topic), or what a search brought (its key is that of the job).
type Part = { key: string; title: string; icon: IconName; html?: string; topic?: true; ideas: KeptIdea[] };
const close = (j: JobRecord) => act("Close", "idea/seen", { job: j.id }, { look: "text", icon: "close", about: j.what });
const thinPart = (f: Found) => (f.thin.length ? more(`${f.thin.length} more ${f.thin.length === 1 ? "idea was" : "ideas were"} left out`, `<ul class="rows">${thinOnes(f.thin)}</ul>`) : "");
const asksFor = (j: JobRecord) => { const k = kindIn(j); return k ? `about ${about(k)}` : `about “${topicOf(j)}”`; };
// What a search brought back, until it is closed. Its ideas stand first in the list, in a row of their own that opens.
const broughtBack = (j: JobRecord, f: Found | undefined, there: number) => {
  if (!f) return { title: j.what, html: `${note("The result could not be opened. Please search again.", "wrong")}`, close: close(j) };
  const fewer = f.fewer ? ` ${safe(f.fewer)}` : "", gone = f.saved.length && !there ? `<p class="soft">${f.saved.length === 1 ? "It was" : "They were"} used, archived or deleted.</p>` : "";
  if (j.kind === "shortlist") return { title: f.saved.length ? many(there || f.saved.length, "new idea") : "No new ideas", html: `<p>From the ${f.leads ? `search on ${safe(sayDay(f.leads))}` : "last search"}.${f.missing?.length ? ` No good idea found for: ${safe(f.missing.join(", "))}.` : ""}${fewer}</p>${gone}${thinPart(f)}`, close: close(j) };
  const title = j.kind === "explore" ? `${f.saved.length ? many(there || f.saved.length, "idea") : "No ideas"} ${asksFor(j)}` : f.saved.length ? "A different idea" : "No different idea found", few = !f.saved.length || (j.kind === "explore" && f.saved.length < 3);
  const made = f.thin.some((t) => t.problems.some((p) => p.startsWith(REPEATS) || p === "already decided: picked")), put = f.thin.some((t) => t.problems.some((p) => p.startsWith(PUT_AWAY) || /^already decided: (no|archived)$/.test(p)));
  const why = made ? "Some were left out, because you already made them." : put ? "Some were left out, because they are in the archive or were deleted." : f.saved.length ? "There were not enough good sources for three ideas." : "There were not enough good sources.";
  return { title, html: `${few ? note(`${why}${fewer}`, "warn") : ""}${gone}${thinPart(f)}`, close: close(j) };
};
type Brought = ReturnType<typeof broughtBack>;
const top = ({ title, html, close = "" }: Omit<Brought, "close"> & { close?: string }) => `<div class="top"><h2>${safe(title)}</h2>${close}</div>${html}`;

const jobsNow = (ctx: Ctx) => {
  // A search that several do side by side stands here once.
  const ones = inOnes(ctx.memory.jobs().filter(isMine)).filter((o) => !o.one.settled), all = ones.map((o) => o.one), found = new Map(ones.map((o) => [o.one.id, joinFound(o.all)]));
  // Gathering ends as failed when one source could not be read. The list is written all the same, and the source is named below.
  return { found, going: all.filter((j) => (LATE as readonly string[]).includes(j.state)), failed: all.filter((j) => (j.state === "failed" || j.state === "stopped") && !(j.kind === "run" && ctx.memory.jobs({ kind: "shortlist" }).some((s) => s.id > j.id))), done: all.filter((j) => j.state === "done" && j.kind !== "run") };
};
const gathering = (ctx: Ctx) => jobsNow(ctx).going.some((j) => j.kind === "run" || j.kind === "shortlist");
// The page of the last leads is shown whatever is wrong with them.
const lastTime = (root: string) => {
  try {
    const g = lastGathered(root);
    if (!g) return "";
    return `<p class="soft">Last collected: ${safe(sayDay(g.day))}.</p>${g.unread.length ? note(`Could not read ${many(g.unread.length, "source")}: ${safe(g.unread.slice(0, 5).join("; "))}${g.unread.length > 5 ? `; and ${g.unread.length - 5} more` : ""}`, "warn") + (g.unread.length > 5 ? more("Show all of them", `<ul>${g.unread.map((u) => `<li>${safe(u)}</li>`).join("")}</ul>`) : "") : ""}`;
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
  if (!k || k.state === "no") throw new Refused("This idea was deleted. Reload the page");
  return k;
};
const ready = (ctx: Ctx) => {
  const why = notReady(ctx);
  if (why) throw new Refused(why);
};
const unmade = (ctx: Ctx, body: Body): KeptIdea => {
  const k = theIdea(ctx, body);
  if (k.state === "made" || k.posts.length) throw new Refused("You already made a post from this idea, so you can’t change it here");
  return k;
};
const change = (state: IdeaState, say?: string) => async (ctx: Ctx, body: Body) => {
  const k = unmade(ctx, body);
  if (state !== "no" && k.state !== "new" && !isOpen(k)) throw new Refused("This idea was archived. Reload the page");
  ctx.memory.setIdea(k.id, state);
  return say ? { say } : {};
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
    const { going, failed, done, found } = jobsNow(ctx), notes = likeNotes(ctx.memory);
    const { ideas: shown, why } = ranked(ctx, whole.filter((k) => k.state === "new" || isOpen(k))), ideas = shown.filter(isOpen), fresh = shown.filter((k) => k.state === "new"), byId = new Map(shown.map((k) => [k.id, k])), away = whole.filter(isAway).sort((a, b) => b.list.localeCompare(a.list) || b.id - a.id);
    // The topic and the idea the address asks for. One that isn't there is no reason to show nothing.
    const asks = query.get("kind") ?? "", topic = isKind(asks) || asks === "later" ? asks : "", fits = (k: KeptIdea) => !topic || topic === kindOfIdea(k.idea) || topic === k.state;
    const wanted = byId.get(Number(query.get("idea"))), asked = wanted && fits(wanted) ? wanted : undefined;
    const view = topic === "later"; // the saved ones, in one list without the topics

    // First the new ones that wait to be added, in one part. Then what was asked for by hand, each idea once and never a second time below, and
    // the rest by topic. All of them newest first.
    const above = new Set(fresh.map((k) => k.id)), rank = new Map(shown.map((k, n) => [k, n])), sorted = (all: KeptIdea[]) => all.sort((a, b) => rank.get(a)! - rank.get(b)!);
    const its = (f: Found | undefined) => sorted((f?.saved ?? []).flatMap((s) => { const k = above.has(s.id) ? undefined : byId.get(s.id); if (!k) return []; above.add(k.id); return [k]; }));
    const parts: Part[] = [], before: string[] = [], isFresh = (f: Found | undefined) => !!f?.saved.some((s) => fresh.some((k) => k.id === s.id)), all_ = going.find((j) => j.kind === "shortlist"), last = done.filter((j) => j.kind === "shortlist" && isFresh(found.get(j.id))).at(-1);
    if (fresh.length) {
      const html = all_ && isFresh(found.get(all_.id)) ? `<p class="soft">You can use ${fresh.length === 1 ? "it" : "one"} now.${all_.state === "going" ? " The search continues." : ""}</p>` : last ? broughtBack(last, found.get(last.id), fresh.length).html : "";
      parts.push({ key: "new", icon: "wand", title: `${many(fresh.length, "new idea")}${html && !last ? " so far" : ""}`, html: `<div class="got"><div>${html}</div>${act("Add all", "idea/add", { ideas: fresh.map((k) => k.id) }, { look: "text", icon: "plus" })}</div>`, ideas: fresh });
    }
    for (const j of going) {
      const found_ = its(found.get(j.id)), n = found_.length;
      before.push(jobBox(j));
      if (n) parts.push({ key: `job-${j.id}`, icon: "wand", title: j.kind === "explore" ? `${many(n, "idea")} ${asksFor(j)} so far` : "A different idea", html: `<p class="soft">You can use ${n === 1 ? "it" : "one"} now.${j.state === "going" ? " The search continues." : ""}</p>`, ideas: found_ });
    }
    for (const j of failed) {
      before.push(`<div class="ended">${jobBox(j)}${close(j)}</div>`);
    }
    for (const j of done) {
      if (j.kind === "shortlist" && found.get(j.id)?.saved.length) continue; // its ideas are above, or in the list, or others took their place
      const f = found.get(j.id), found_ = its(f), b = broughtBack(j, f, found_.length);
      if (found_.length) parts.push({ key: `job-${j.id}`, icon: "wand", title: b.title, html: `<div class="got"><div>${b.html}</div>${b.close}</div>`, ideas: found_ });
      else before.push(`<section class="brought">${top(b)}</section>`);
    }
    const saved = ideas.filter((k) => k.state === "later");
    if (shown.length) for (const kind of ORDER) {
      const all = shown.filter((k) => kindOfIdea(k.idea) === kind), of = all.filter((k) => !above.has(k.id));
      if (of.length || !all.length) parts.push({ key: kind, icon: KIND_ICON[kind], title: big(nameOfKind(kind)), topic: true, ideas: of, ...(of.length ? {} : { html: `<p>${safe(KIND[kind].is)}</p>${act(`Find ideas about ${about(kind)}`, "idea/explore", { topic: about(kind), kind }, { look: "tint", icon: "find", off })}` }) });
    }
    const opened = (asked ? parts.find((p) => p.ideas.includes(asked)) : undefined) ?? (topic ? parts.find((p) => p.key === topic) ?? parts.find((p) => p.ideas.some(fits)) : undefined) ?? parts.find((p) => p.ideas.length);
    const flat = view ? saved : [], sight = view ? flat : opened?.ideas ?? [], chosen = asked && sight.includes(asked) ? asked : sight[0];

    const rows = (all: KeptIdea[], home: (k: KeptIdea) => string, seen: boolean) => all.map((k, n) => row(k, { n: n + 1, home: home(k), rank: rank.get(k)!, on: k === chosen, seen, today })).join("");
    const homes = new Map(parts.flatMap((p) => p.ideas.map((k) => [k, p.key]))), homeOf = (k: KeptIdea) => homes.get(k)!; // each stands in one part
    const part = (p: Part) => { const on = !view && p === opened; return `<li data-part="${safe(p.key)}"><button type="button" class="tb" aria-expanded="${on}"${p.topic ? ` data-topic="${p.key}"` : ""}>${icon(p.icon)}<span>${safe(p.title)}</span>${p.topic ? `<small>${p.ideas.length}<span class="hid"> ${p.ideas.length === 1 ? "idea" : "ideas"}</span></small>` : ""}${icon("right", "s")}</button><div class="inside"${on ? "" : " hidden"}>${p.html ? group(p.html) : ""}<ol class="nm" data-home-of="${safe(p.key)}">${rows(p.ideas.filter((k) => !flat.includes(k)), homeOf, on)}</ol></div></li>`; };
    const where = `<h3>Where new ideas come from</h3><p>Once a day, while it is open, Jauntcut collects what people search for, ask and read. ${SUGGEST} turns that into about one idea for each topic you chose in <a href="/settings?part=ideas">Settings</a>. This takes some minutes. You can keep working.</p><p>Add the ones you like to your list. The next time you get ideas, the others go to the archive. They are removed ${PASSED_DAYS} days after they were found.</p><p>Each topic has up to ${OPEN} ideas, the newest first. When you add more, the last ones go to the archive. Saved ideas stay.</p>${lastTime(ctx.root)}`;

    const work = `<div class="head"><h1>${safe(name)}</h1><button type="button" class="b q ic" data-view="later" aria-pressed="${view}" title="Saved">${icon("bookmark")}<span class="hid">Saved: </span>${saved.length}</button></div>${startsWith(ctx.memory, !!post)}
${off ? note(`${safe(ASSISTANT.name)} is not connected, so Jauntcut can’t look for new ideas. <a href="/settings?part=assistant">Connect it in Settings</a>. You can still use the ideas in your list.`) : ""}${post ? note(`Choose a different idea for ${toPost(ctx.root, post)}.`) : ""}
${group(`<div class="look-for"><label class="field find"><span>Topic</span><input type="search" name="topic" data-topic-box value="" placeholder="Type any topic" autocomplete="off"></label>${act(SUGGEST, "idea/suggest", {}, { look: shown.length ? "tint" : "main", icon: "wand", off })}</div>`)}
${before.join("")}${why ? note(`Your results could not be read, so the order does not use them: ${safe(why)}`, "warn") : ""}${broken.length ? note(`${many(broken.length, "idea")} could not be opened and ${broken.length === 1 ? "is" : "are"} not shown${named(broken)}.`, "warn") : ""}
<div id="${LIST}" data-picks="idea"><div data-flat${view ? "" : " hidden"}><div data-of-view="later"${view ? "" : " hidden"}><h2>Saved</h2><p class="soft" data-none-of="later"${saved.length ? " hidden" : ""}>Nothing saved yet. Press the bookmark of an idea, and it waits for you here.</p></div><div data-none-typed hidden><h2>No ideas about “<span data-typed></span>” yet</h2><p class="soft">${SUGGEST} looks for up to three, each with its sources.</p></div><ol class="nm">${rows(flat, homeOf, true)}</ol></div>
<div data-parts${view ? " hidden" : ""}>${shown.length ? `<ul class="ix">${parts.map(part).join("")}</ul>` : empty("No ideas yet", `Type any topic above and press ${SUGGEST}. Leave the box empty to get ideas on all topics, from what people search for and ask about right now.`)}${awayPart(away)}</div></div>`;
    const near = nearestIn(ctx.memory, ctx.root), aside = `<div data-panels="idea"${chosen ? "" : " hidden"}>${shown.map((k) => pane(ctx, k, [notes.get(k.id), near], k === chosen, post)).join("")}<div class="rest-of" id="${WHERE}" tabindex="-1" hidden>${shown.length ? where : ""}</div></div><div class="how" data-how${chosen ? " hidden" : ""}><p class="soft">The idea you choose is shown here, with its questions and sources.</p>${shown.length ? "" : where}</div>`;
    return { title: name, body: split(work, aside, "The chosen idea", `data-ideas${asked ? " data-open" : ""}`) };
  },
  actions: {
    async pick(ctx, body) {
      const k = theIdea(ctx, body), post = body.post === undefined ? undefined : text(body, "post");
      if (post !== undefined && !SLUG.test(post)) throw new Refused("This post could not be found");
      if (!isWhole(k)) throw new Refused("This idea could not be opened. Choose another one");
      const asked = directionsJobsFor(ctx.memory, k.id).some((j) => ["waiting", "going", "paused", "done"].includes(j.state));
      if (k.state === "new" || isAway(k)) ctx.memory.setIdea(k.id, "suggested"); // used is added too. Away: pressed on a page from before
      // Only a help. The next page works without it, and can ask again.
      if (ctx.assistant === "ready" && !asked) try {
        const { language, style } = ctx.memory.choices();
        ctx.runner.think("directions", { what: `Making three outlines for “${k.idea.title}”`, input: { idea: k.id, studied: studiedFor(ctx.memory, k.idea), language: k.idea.language ?? language, ...wanted(ctx, style) } });
      } catch {}
      if (ctx.assistant === "ready") startAhead(ctx, k);
      return { go: `/create/directions/${k.id}${post ? `?post=${post}` : ""}` };
    },
    // One of the new ideas, or all of them. Those that the next ideas pushed out a moment ago are added too: they were on the page.
    async add(ctx, body) {
      const asked = Array.isArray(body.ideas) ? body.ideas.filter((n) => typeof n === "number") : [];
      ctx.memory.together(() => {
        const ids = asked.filter((n) => ["new", "passed"].includes(ctx.memory.idea(n)?.state ?? ""));
        if (!ids.length) throw new Refused("This was already done. Reload the page");
        for (const id of ids) ctx.memory.setIdea(id, isLate(ctx.memory.idea(id)!, dayOf(ctx.now)) ? "later" : "suggested"); // one that is too late would go to the archive at once
        tidyIdeas(ctx, [...ids, ...cameWith(ctx.memory, ids)]);
      });
      return {};
    },
    no: change("no"),
    later: change("later"),
    back: change("suggested"),
    archive: change("archived", "Archived. You find it below all topics"),
    // It comes back as a saved one: among the others the next search could put it away again.
    async restore(ctx, body) {
      const k = unmade(ctx, body);
      if (!isAway(k)) throw new Refused("This idea was already restored. Reload the page");
      ctx.memory.setIdea(k.id, "later");
      return { say: "Restored. You find it under Saved" };
    },
    // The one button beside the box: ideas on the topic that was typed, or on all topics where nothing was.
    async suggest(ctx, body) {
      return ideaStep.actions[typeof body.topic === "string" && !clean(body.topic) ? "find" : "explore"](ctx, { topic: body.topic });
    },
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
      await endCollecting(ctx);
      forgetPassed(ctx);
      const { ideas: choice } = ctx.memory.choices();
      return { job: ctx.runner.run([["ideas"]], { what: GATHER, heavy: false, evenIfFailed: true, then: sharedOut(kindsOf(choice), languagesOf(choice)).map((input) => ({ kind: "shortlist", what: "Writing the list of ideas", input })) }) };
    },
    async seen(ctx, body) {
      const [its] = inOnes(ctx.memory.partsOf(number(body, "job"))), j = its?.one;
      if (!j || !isMine(j)) throw new Refused("This was already closed. Reload the page");
      if ((LATE as readonly string[]).includes(j.state)) throw new Refused("This is still running. Stop it first");
      ctx.memory.together(() => its.all.forEach((p) => ctx.memory.changeJob(p.id, { settled: true })));
      return {};
    },
  },
};
