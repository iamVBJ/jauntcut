// Noting where and when a post was posted by hand, and how it did. It says what was done outside, so no approval bears on it: it is
// on the last step, and on the page of a post that is packed, however that was made.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { day } from "../../src/carousel/words";
import { isKind, KINDS, nameOfKind } from "../kinds";
import { LATER } from "../later";
import { icon } from "../look/icons";
import { dayOf, kindIn } from "../next-step";
import { PLACES, shownPlace, SOONEST } from "../result-rules";
import { kindsOf, nameOf, noteResult } from "../results";
import { topicDir } from "./files";
import { inDays } from "./stands";
import { type Action, type Body, type Ctx, type Posted, Refused, text } from "./types";
import { act, choose, field, group, more, pull, safe } from "./ui";

const plus = (d: string, days: number) => new Date((day(d)! + days) * 86_400_000).toISOString().slice(0, 10);
const alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
// `Seen`: the page of a post shows it too, and asks for no more than this.
type Seen = Pick<Ctx, "root" | "now" | "memory">;
const packedAs = (slug: string) => join("out", "packs", slug, "steps.html");
const EARLY = (d: string) => `You can add its views from ${inDays(plus(d, SOONEST))}`;
const shown = (n: number) => n.toLocaleString("en-US");
// The numbers noted for a place, whichever way its name was written then, and the last of them.
const readingsOf = (ctx: Seen, slug: string, where: string) => ctx.memory.results().filter((r) => r.post === slug && alike(r.where, where));
const readingOf = (ctx: Seen, slug: string, where: string) => readingsOf(ctx, slug, where).sort((a, b) => (a.read < b.read ? -1 : 1)).at(-1);
// How it did: from a week after its day there is a form for the numbers, and then what was put in.
const viewsPart = (ctx: Seen, slug: string, p: Posted) => {
  const had = readingOf(ctx, slug, p.where), about = `views on ${p.where}`, value = (n?: number) => (n === undefined ? "" : shown(n));
  if (!had && plus(p.day, SOONEST) > dayOf(ctx.now)) return `<p class="soft">${EARLY(p.day)}.</p>`;
  const kind = kindsOf(ctx.memory, slug).length === 1 ? "" : pull("kind", "What kind of idea was it?", KINDS.map((k) => ({ value: k, label: nameOfKind(k).replace(/^./, (c) => c.toUpperCase()) })));
  const form = group(`${field("views", "Views", { value: value(had?.views), hint: "12.4K" })}${field("likes", "Likes (optional)", { value: value(had?.likes) })}${field("saves", "Saves (optional)", { value: value(had?.saves) })}${kind}<div class="acts">${act("Save the numbers", "finish/result", { slug, was: p.where, ...(had ? { read: had.read } : {}) }, { quiet: true, about })}</div>`, `result-${p.where}`);
  return had ? `<p>${shown(had.views)} ${had.views === 1 ? "view" : "views"}, added on ${inDays(had.read)}</p>${more("Edit the views", form)}` : form;
};
// The buttons, by name: a refusal says which one to press.
const CHANGE = "Change the app or date", ALSO = "I also posted it somewhere else";
const shut = (label: string, html: string) => `<div data-shut>${more(label, html)}</div>`; // folded again once its button is pressed
// `form`: how the form for a new place stands there. "step": as one of several things to do, which has a smaller heading. "quiet": beside
// something that comes first. "closed": while the files are out of date, so that nobody takes it for the next step. `views`: whether it asks how
// the post did (later.ts).
export const postedPart = (ctx: Seen, slug: string, form: "step" | "quiet" | "closed" = "quiet", views = LATER.views) => {
  const today = dayOf(ctx.now), all = ctx.memory.posted().filter((p) => p.post === slug);
  if (!all.length && !existsSync(join(ctx.root, packedAs(slug)))) return "";
  const remove = (p: Posted) => {
    const had = readingOf(ctx, slug, p.where);
    return act("I did not post it there", "finish/not-posted", { slug, was: p.where, ...(had ? { read: had.read } : {}) }, { look: "text", icon: "undo", about: p.where, ...(had ? { bad: true, ask: `Take ${shownPlace(p.where)} off the list? Its views are deleted too. You can’t undo this.` } : {}) });
  };
  const rows = all.map((p) => `<li><p class="posted-on">${icon("sent")}<b>${safe(shownPlace(p.where))}</b><span>${inDays(p.day)}</span></p>${views ? viewsPart(ctx, slug, p) : ""}
    ${shut(CHANGE, group(`${field("where", "App or site", { value: p.where })}${field("day", "Date", { type: "date", value: p.day })}<div class="acts">${act("Save", "finish/put-right", { slug, was: p.where }, { quiet: true, about: p.where })}${remove(p)}</div>`, `posted-${p.where}`))}</li>`).join("");
  const next = PLACES.find((p) => !all.some((a) => alike(a.where, p))) ?? "other";
  const add = group(`${choose("where", [...PLACES.map((p) => ({ value: p, label: p })), { value: "other", label: "Somewhere else" }], next, "Where did you post it?")}${field("other", "Name of the app or site")}${field("day", "Day you posted it", { type: "date", value: today })}<div class="acts">${act("Mark as posted", "finish/posted", { slug }, { quiet: true, icon: "sent" })}</div>`, "posted");
  if (rows) return `<h2>Posted on</h2><ul class="rows">${rows}</ul>${shut(ALSO, add)}`;
  return form === "closed" ? more("Already posted it? Mark it here", add) : form === "step" ? `<h3>Mark as posted</h3>${add}` : `<h2>Mark as posted</h2>${add}`;
};
const postedOf = (ctx: Ctx, slug: string) => ctx.memory.posted().filter((p) => p.post === slug);
const placeIn = (b: Body) => {
  const where = text(b, "where") === "other" && "other" in b ? (typeof b.other === "string" ? b.other.trim() : "") : text(b, "where");
  const name = PLACES.find((p) => alike(p, where)) ?? where.replace(/\s+/g, " ");
  if (!name) throw new Refused("Enter where you posted it");
  if (name.length > 60) throw new Refused("Use 60 characters or fewer");
  return name;
};
const dayIn = (ctx: Ctx, b: Body) => {
  const d = text(b, "day");
  if (day(d) === undefined) throw new Refused("Choose the date you posted it");
  if (d > dayOf(ctx.now)) throw new Refused(`${inDays(d)} is in the future. Choose today or an earlier date`);
  return d;
};
const CHANGED = "This changed after you opened the page. Reload it";
const noted = (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), was = text(b, "was");
  topicDir(ctx.root, slug);
  const entry = postedOf(ctx, slug).find((p) => p.where === was);
  if (!entry) throw new Refused(CHANGED);
  return { slug, was, entry };
};
const already = (where: string) => new Refused(`It is already marked as posted on ${where}. Press “${CHANGE}” there`);
// The views belong to the entry: they go where it goes, and count from its day. Views that are there already, such as
// those the command noted, are never mixed with others.
const takeAlong = (ctx: Ctx, slug: string, was: string, where: string, on: string) => {
  const mine = readingsOf(ctx, slug, was), there = alike(was, where) ? [] : readingsOf(ctx, slug, where);
  if (mine.length && there.length) throw new Refused(`This post already has other views on ${where}. Press “${ALSO}” and add ${where} to see them`);
  const from = mine.length ? was : where, [first] = [...mine, ...there].map((r) => r.read).sort();
  if (first === undefined) return;
  if (on > first) throw new Refused(`You added its views on ${inDays(first)}. Choose that day or an earlier one`);
  ctx.memory.moveResults(slug, from, { where: nameOf(ctx.memory.results().filter((r) => r.post !== slug || !alike(r.where, from)), where), posted: on });
};

export const postedActions: Record<string, Action> = {
  async posted(ctx, b) {
    const slug = text(b, "slug"), where = placeIn(b), on = dayIn(ctx, b);
    topicDir(ctx.root, slug);
    const all = postedOf(ctx, slug);
    if (!all.length && !existsSync(join(ctx.root, packedAs(slug)))) throw new Refused("Save the files first");
    if (all.some((p) => alike(p.where, where))) throw already(where);
    ctx.memory.together(() => {
      takeAlong(ctx, slug, where, where, on);
      ctx.memory.addPosted({ post: slug, where, day: on });
    });
    return {};
  },
  async "put-right"(ctx, b) {
    const { slug, was } = noted(ctx, b), where = placeIn(b), on = dayIn(ctx, b);
    if (postedOf(ctx, slug).some((p) => p.where !== was && alike(p.where, where))) throw already(where);
    ctx.memory.together(() => {
      takeAlong(ctx, slug, was, where, on);
      ctx.memory.dropPosted(slug, was);
      ctx.memory.addPosted({ post: slug, where, day: on });
    });
    return {};
  },
  async "not-posted"(ctx, b) {
    ctx.memory.together(() => {
      const { slug, was } = noted(ctx, b);
      if ((b.read ?? undefined) !== readingOf(ctx, slug, was)?.read) throw new Refused(CHANGED); // a page from before there were views did not ask
      ctx.memory.dropPosted(slug, was);
      ctx.memory.dropResults(slug, was);
    });
    return {};
  },
  // The numbers the app shows, a week on. `read`: the day of the ones that are corrected, which these take the place
  // of. All checks are those of the command (results.ts), and so is the name it is counted under.
  async result(ctx, b) {
    const { slug, was, entry } = noted(ctx, b), had = readingOf(ctx, slug, was), typed = (name: string) => (typeof b[name] === "string" ? b[name].trim() : "");
    if ((b.read ?? undefined) !== had?.read) throw new Refused(CHANGED);
    if (!had && plus(entry.day, SOONEST) > dayOf(ctx.now)) throw new Refused(EARLY(entry.day));
    if (!typed("views")) throw new Refused("Enter how many views it had");
    if (kindsOf(ctx.memory, slug).length !== 1 && !isKind(b.kind)) throw new Refused("Choose what kind of idea it was");
    const kept = (["comments", "shares"] as const).filter((c) => had?.[c] !== undefined).map((c) => [c, String(had![c])]); // noted by the command, and not on this page
    const given = { posted: entry.day, views: typed("views"), ...Object.fromEntries(["likes", "saves"].filter(typed).map((c) => [c, typed(c)])), ...Object.fromEntries(kept), ...(had ? { read: had.read } : {}), ...(isKind(b.kind) ? { kind: b.kind } : {}), format: kindIn(join(ctx.root, "topics", slug))! };
    try {
      noteResult(ctx.memory, ctx.root, ctx.now, slug, had?.where ?? was, given);
    } catch (e) {
      throw new Refused((e as Error).message);
    }
    return {};
  },
};
