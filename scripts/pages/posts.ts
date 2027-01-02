// The first page (/): every post, where it stands and what is next. What is being made comes first, what is out comes last and is small.
import type { Card, FiledPost, IdeaList } from "../app-data";
import { timing, whenShort } from "../idea-timing";
import { LATER } from "../later";
import { icon } from "../look/icons";
import { safe } from "../post-page";
import { shownPlace } from "../result-rules";
import { act, empty, facts, more, only, tag, toLink } from "../wizard/ui";
import { awayMenu, face, factsOf, isWrong, nextButton, nextFor, sureOf, track } from "./cards";
import { page } from "./frame";
import { date, plainly } from "./words";

const SOON = 60, SHOWN = 5; // days ahead that are still soon, and how many ideas or posted posts are shown
const GROUPS = { making: "In progress", ready: "Finished", out: "Posted" } as const;
type Group = keyof typeof GROUPS;

// How it stands, with a sign where something is to be put right.
const standing = (stands: string) => `<p class="st${isWrong(stands) ? " bad" : ""}">${icon(isWrong(stands) ? "warn" : "info", "s")}<span>${safe(stands)}</span></p>`;
// All of a card leads to the post, and its button to what comes next. That button looks the same on every card, finished or not.
const card = (c: Card, all: Card[]) => {
  const next = nextFor(c);
  return `<article class="m">${face(c)}<div class="says"><a class="card" href="/post/${c.slug}"><h3>${safe(c.title)}</h3></a>${factsOf(c, all)}${c.phase === "making" ? `${standing(next?.stands ?? plainly(c.stage))}${track(c)}` : ""}</div>${next ? `<p class="does">${nextButton(next, c.title)}</p>` : ""}${awayMenu(c)}</article>`;
};
const lastDay = (c: Card) => c.out?.at(-1)?.day ?? "";
export const dayOut = (d: string, today: string) => date(d, { day: "numeric", month: "long", ...(d.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
const row = (c: Card, today: string, views: boolean) =>
  `<li class="m small">${face(c)}<a class="card" href="/post/${c.slug}"><h3>${safe(c.title)}</h3></a>${c.out?.length ? facts(c.out.flatMap((o) => [{ icon: "sent" as const, text: shownPlace(o.where) }, { icon: "calendar" as const, text: dayOut(o.day, today) }])) : `<p class="soft">${safe(plainly(c.stage, views))}</p>`}${views && /results noted/.test(c.stage) ? tag("Views added", "green") : ""}${awayMenu(c)}</li>`;
const filedRow = (p: FiledPost) => `<li><b>${safe(p.title)}</b><div class="acts">${act("Restore", "post/restore", { slug: p.slug }, { look: "tint", icon: "undo", about: p.title })}${act("Delete", "post/delete", { slug: p.slug, filed: true }, { look: "text", icon: "bin", bad: true, about: p.title, ask: sureOf(p, "Delete") })}</div></li>`;

// Ideas with a day that is near: the last one to post on, or the one that fits best. A suggestion, so it is quiet.
const soonFrom = (ideas: IdeaList["ideas"], all: Card[], today: string) => {
  const last = new Date(Date.parse(`${today}T00:00:00Z`) + SOON * 86_400_000).toISOString().slice(0, 10);
  return ideas.filter(({ idea: i }) => i.decision !== "no" && i.decision !== "archived" && !i.topic && !all.some((c) => (c.first ?? c.title) === i.title)).flatMap((k) => {
    const when = timing(k.idea, today), day = when.expires?.late ? undefined : (when.expires?.by ?? when.best?.day);
    return day && day <= last ? [{ ...k, day, ends: !!when.expires, says: whenShort(when, today)! }] : [];
  }).sort((a, b) => a.day.localeCompare(b.day)).slice(0, SHOWN);
};
const soonPart = (given: IdeaList | { why: string } | undefined, all: Card[], today: string, hide: string) => {
  const box = (html: string) => `<section class="soon" data-tag="" data-fit="0"${hide}><div class="gh"><h2>Ideas to post soon</h2>${toLink("/ideas", "See all ideas", { look: "text", icon: "ideas" })}</div>${html}</section>`;
  if (given && "why" in given) return box(`<p class="fix">${safe(given.why)}</p>`);
  const soon = soonFrom(given?.ideas ?? [], all, today);
  return soon.length ? box(`<ul class="rows ask">${soon.map(({ id, idea: i, ends, says }) => `<li><div><a href="/ideas${id === undefined ? "" : `?idea=${id}`}">${safe(i.hook || i.title)}</a>${ends ? tag(says, "yellow", "clock") : `<small>${icon("calendar", "s")}${safe(says)}</small>`}</div>${id === undefined ? "" : act("Use this idea", "idea/pick", { idea: id }, { look: "text", icon: "next", about: i.hook || i.title })}</li>`).join("")}</ul>`) : "";
};

// `show`: the group that is chosen, from the address. `views`: whether a posted one says that its views were added (../later.ts).
export const postsPage = (all: Card[], given: IdeaList | { why: string } | undefined, filed: FiledPost[], today: string, show = "", views = LATER.views) => {
  const of = (phase: Card["phase"]) => all.filter((c) => c.phase === phase), latest = (a: Card, b: Card) => (b.changed ?? 0) - (a.changed ?? 0);
  const making = of("making").sort(latest), ready = of("ready").sort(latest), out = of("out").sort((a, b) => lastDay(b).localeCompare(lastDay(a))), unread = of("unread");
  const chosen = show in GROUPS ? (show as Group) : "", hide = (tag: Group | "") => (chosen && chosen !== tag ? " hidden" : "");
  const part = (tag: Group, look: string, title: string, cards: Card[], html: string) => (cards.length ? `<section class="${look}" data-tag="${tag}" data-fit="${cards.length}"${hide(tag)}><h2>${title} <span class="n">${cards.length}</span></h2><div class="tint">${html}</div></section>` : "");
  const grid = (cards: Card[]) => `<div class="making">${cards.map((c) => card(c, all)).join("")}</div>`, rows = (cards: Card[]) => `<ul class="rows">${cards.map((c) => row(c, today, views)).join("")}</ul>`;
  const lost = unread.length ? `<section class="lost" data-tag="" data-fit="${unread.length}"${hide("")}><h2>Posts that can’t be read <span class="n">${unread.length}</span></h2><ul class="rows">${unread.map((c) => `<li class="m small">${face(c)}<a class="card" href="/post/${c.slug}"><h3>${safe(c.title)}</h3></a><p class="fix">${safe(plainly(c.stage).replace(/[\s.:]+$/, ""))}</p>${awayMenu(c)}</li>`).join("")}</ul></section>` : "";
  const old = filed.length ? `<section data-tag="" data-fit="0"${hide("")}>${more(`Archived posts (${filed.length})`, `<ul class="rows ask">${filed.map(filedRow).join("")}</ul>`)}</section>` : "";
  const count = { making, ready, out }, buttons = all.length ? only("posts", (Object.keys(GROUPS) as Group[]).map((g) => ({ tag: g, label: GROUPS[g], count: count[g].length })), "All", { key: "show", chosen, count: all.length }) : "";
  const none = chosen && !count[chosen].length ? "" : " hidden";
  return page("Posts", "Posts", `<div class="head posts"><h1>Posts</h1>${buttons ? `<div class="acts">${buttons}</div>` : ""}</div>${all.length ? "" : empty("No posts yet", "You start with an idea and end with a folder that has everything to post.", toLink("/create", "Create your first post", { icon: "plus" }))}
<div class="posts" id="posts" data-one="post">${part("making", "begun", "In progress", making, grid(making))}${part("ready", "done", "Finished, not posted yet", ready, grid(ready))}${soonPart(given, all, today, hide(""))}${part("out", "out", "Posted", out, `<div class="posted">${rows(out.slice(0, SHOWN))}${out.length > SHOWN ? more(`Show all ${out.length}`, rows(out.slice(SHOWN))) : ""}</div>`)}${lost}${old}</div>${all.length ? `<p class="soft" data-none${none}>No posts here yet.</p>` : ""}`);
};
