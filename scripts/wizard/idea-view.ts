// How an idea looks on the pages for picking one and for picking its direction.
import { day as dayNumber } from "../../src/carousel/words";
import { NAMES } from "../../src/language";
import { slugsIn } from "../app-data";
import { ASSISTANT } from "../assistant";
import { type Idea, NEWS_FROM, NEWS_READ, STALE } from "../idea-rules";
import { nameOfKind } from "../kinds";
import { nearest } from "../similar";
import { MONTHS } from "../travel-rules";
import type { Found, LikeNote } from "./idea-check";
import type { Ctx, KeptIdea } from "./types";
import { link, more, note, safe } from "./ui";

export const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const ROW = 'class="idea-row"'; // the day, what it is, and the choices: side by side where there is room
export const sayDay = (d: string) => (dayNumber(d) === undefined ? d : new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }));
export const inTongue = (l: Idea["language"]) => (l ? ` lang="${safe(l)}"` : "");
export const kindOfIdea = (i: Idea) => i.kind ?? "story";
export const notReady = (ctx: Pick<Ctx, "assistant">) => (ctx.assistant === "ready" ? undefined : `Connect ${ASSISTANT.name} in Settings first`);

// As idea-rules.ts has them for a new idea. One that has been in the list for a while gets old there.
const ago = (n: number) => `${n} day${n === 1 ? "" : "s"} ago`;
export const gotOld = (i: Idea, today: string): string[] => {
  const now = dayNumber(today)!, since = (d: string | undefined) => (d === undefined || dayNumber(d) === undefined ? undefined : now - dayNumber(d)!), says: string[] = [];
  const isNews = i.kind === "news", past = since(i.now.date), happened = isNews && "happened" in i ? since(i.happened) : undefined, read = isNews && "read" in i ? since(i.read) : undefined, checked = since(i.official?.checked);
  if (past !== undefined && past > 0) says.push(isNews ? `This news was good until ${sayDay(i.now.date!)}. A post made from it now can’t go out` : `Its day, ${sayDay(i.now.date!)}, has passed`);
  if (happened !== undefined && happened > NEWS_FROM) says.push(`It happened ${ago(happened)}, which is old for news`);
  if (read !== undefined && read > NEWS_READ) says.push(`Its sources were last read ${ago(read)}. Things may have changed since`);
  if (checked !== undefined && checked > STALE) says.push(`Its official page was last read ${ago(checked)}, and has to be read again`);
  return says;
};

// Posts are there to open; one that was filed away has no page any more.
export const toPost = (root: string, slug: string, words = slug) => (slugsIn(root).includes(slug) ? `<a href="/post/${safe(slug)}">${safe(words)}</a>` : `${safe(words)} (filed away)`);
// What was covered, by the words or because the assistant said so. Its own posts are no repeat of it.
export const coveredBy = (ctx: Pick<Ctx, "root" | "memory">, k: KeptIdea, notes: LikeNote[] = []) => {
  const all = new Map<string, { post: string; title: string; day?: string; why: string; said?: LikeNote }>();
  for (const n of nearest(ctx.memory, ctx.root, k.idea, k.id)) if (n.post && n.same && !k.posts.includes(n.post)) all.set(n.post, { post: n.post, title: n.title, day: n.day, why: n.why });
  for (const n of notes) {
    if (!n.post || k.posts.includes(n.post)) continue;
    const there = all.get(n.post);
    // A match by the words stays a warning, also when the assistant says it is another story: you judge.
    if (there) there.said = n;
    else if (n.same) all.set(n.post, { post: n.post, title: n.title, why: n.why, said: n });
  }
  return [...all.values()];
};
// One warning, however many posts it is about. Two of them can have one title: then their short names tell them apart.
export const coveredNote = (ctx: Pick<Ctx, "root">, [c, ...others]: ReturnType<typeof coveredBy>) => {
  if (!c) return "";
  const also = others.map((o) => toPost(ctx.root, o.post, o.title === c.title ? o.post : o.title)), says = c.said && c.said.why !== c.why ? ` ${safe(ASSISTANT.name)} says ${c.said.same ? "it is the same" : "it is not the same"}: ${safe(c.said.why)}` : "";
  return note(`<b>You covered this</b> in ${toPost(ctx.root, c.post, c.title)}${c.day ? `, ${safe(sayDay(c.day))}` : ""}${also.length ? `, and in ${also.join(", ")}` : ""}. ${safe(big(c.why))}${/[.!?।]$/.test(c.why) ? "" : "."}${says}`, "warn");
};

export const sourcesOf = (all: { claim: string; url: string }[]) => `<ul>${all.map((s) => `<li>${safe(s.claim)} ${link(s.url, URL.canParse(s.url) ? new URL(s.url).hostname.replace(/^www\./, "") : s.url)}</li>`).join("")}</ul>`;
const part = (label: string, words: string | undefined) => (words?.trim() ? `<p><b>${label}</b> ${safe(words)}</p>` : "");
export const head = (i: Idea) => `<h2${inTongue(i.language)}>${safe(i.hook)}</h2>
<p class="soft">${safe(big(nameOfKind(kindOfIdea(i))))}${i.language ? `, in ${NAMES[i.language]}` : ""}: ${safe(i.title)}</p>`;
export const whyNow = (i: Idea) => `<p><b>Why now:</b> ${safe(big(i.now.why))}${i.now.date ? ` (${i.kind === "news" ? "post it by" : "for"} ${safe(sayDay(i.now.date))})` : ""}</p>`;
// The same with the day apart, so that a list can be gone through by its days.
export const whenRow = (i: Idea) => {
  const d = i.now.date, known = d !== undefined && dayNumber(d) !== undefined;
  return `<p class="when">${d ? `<small>${i.kind === "news" ? "Post it by" : "For"}</small> <b>${known ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : safe(d)}</b>` : "<small>No set day</small>"}</p>`;
};
export const whyRow = (i: Idea) => `<p><b>Why now:</b> ${safe(big(i.now.why))}</p>`;
export const asked = (i: Idea) => (i.questions.length ? `<p><b>Viewers will ask:</b> <span${inTongue(i.language)}>${i.questions.map(safe).join(" ")}</span></p>` : "");
// `first`: what else is kept in it, before the rest.
export const details = (i: Idea, open = false, first = "") => more(first ? "Questions, sources and the rest" : "Sources and the rest of it", `${first}${part("Where:", i.place)}${"gives" in i ? part("What it gives the viewer:", i.gives) : part("The turn at the end:", i.turn)}
${"known" in i && i.known?.length ? part("What is known:", i.known.join(" ")) : ""}${"guess" in i ? part("Only a guess:", i.guess) : ""}
${"months" in i && i.months?.length ? part("When to go:", i.months.map((m) => MONTHS[m - 1]).filter(Boolean).join(", ")) : ""}${"safe" in i ? part("Travel warning nearby:", i.safe) : ""}${part("The visa rule is for:", i.passport)}
${i.official ? `<p><b>Official page:</b> ${link(i.official.url, i.official.url)}, read ${safe(sayDay(i.official.checked))}</p>` : ""}${sourcesOf(i.sources)}`, open);
export const oldNotes = (i: Idea, today: string) => gotOld(i, today).map((s) => note(safe(`${s}.`), "warn")).join("");

// What did not pass. It can be read, and not made.
export const thinOnes = (all: Found["thin"]) => all.map((t) => `<li class="thin"><h3${inTongue(t.language)}>${safe(t.hook)}</h3><p class="soft">${safe(big(nameOfKind(t.kind)))}: ${safe(t.title)}</p>
<p class="fix">Too thin to make as it is:</p><ul class="fix">${t.problems.map((p) => `<li>${safe(big(p))}</li>`).join("")}</ul>${more("Sources", sourcesOf(t.sources))}</li>`).join("");
