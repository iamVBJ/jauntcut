// How an idea looks on the pages for picking one and for choosing its outline.
import { NAMES } from "../../src/language";
import { type IconName, icon } from "../look/icons";
import { slugsIn } from "../app-data";
import { ASSISTANT } from "../assistant";
import type { Idea } from "../idea-rules";
import { gotOld, sayDay, shortDay, timing, whenShort } from "../idea-timing";
import { nameOfKind } from "../kinds";
import { nearestIn } from "../similar";
import { MONTHS } from "../travel-rules";
import { type Found, FOUND_NOW, type LikeNote, NOT_READ, WAITS } from "./idea-check";
import type { Ctx, KeptIdea } from "./types";
import { facts as small, kindTag, link, more, note, safe, tag } from "./ui";

export { gotOld, sayDay };
export const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const ROW = 'class="idea-row"'; // what was seen in studied posts: how often, what it is, and the choices, side by side where there is room
export const inTongue = (l: Idea["language"]) => (l ? ` lang="${safe(l)}"` : "");
export const kindOfIdea = (i: Idea) => i.kind ?? "story";
export const notReady = (ctx: Pick<Ctx, "assistant">) => (ctx.assistant === "ready" ? undefined : `Connect ${ASSISTANT.name} in Settings first`);

// Posts are there to open; one that was archived has no page any more.
// Its name is that of its folder, read as words: two posts from one idea have one title, and this tells them apart.
const nameOfPost = (slug: string) => big(slug.replaceAll("-", " "));
export const toPost = (root: string, slug: string, words = nameOfPost(slug)) => (slugsIn(root).includes(slug) ? `<a href="/post/${safe(slug)}">${safe(words)}</a>` : `${safe(words)} (archived)`);
// What was covered, by the words or because the assistant said so. Its own posts are no repeat of it.
export const coveredBy = (ctx: Pick<Ctx, "root" | "memory">, k: KeptIdea, notes: LikeNote[] = [], near = nearestIn(ctx.memory, ctx.root)) => {
  const all = new Map<string, { post: string; title: string; day?: string; why: string; said?: LikeNote }>();
  for (const n of near(k.idea, k.id)) if (n.post && n.same && !k.posts.includes(n.post)) all.set(n.post, { post: n.post, title: n.title, day: n.day, why: n.why });
  for (const n of notes) {
    if (!n.post || k.posts.includes(n.post)) continue;
    const there = all.get(n.post);
    // A match by the words stays a warning, also when the assistant says it is another story: you judge.
    if (there) there.said = n;
    else if (n.same) all.set(n.post, { post: n.post, title: n.title, why: n.why, said: n });
  }
  return [...all.values()].map((c) => ({ ...c, title: ctx.memory.named(c.post)?.name ?? c.title }));
};
// One warning, however many posts it is about. Two of them can have one title: then their short names tell them apart.
export const coveredNote = (ctx: Pick<Ctx, "root">, [c, ...others]: ReturnType<typeof coveredBy>) => {
  if (!c) return "";
  const also = others.map((o) => toPost(ctx.root, o.post, o.title === c.title ? undefined : o.title)), says = c.said && c.said.why !== c.why ? ` ${safe(ASSISTANT.name)} thinks it is ${c.said.same ? "the same" : "a different"} topic: ${safe(c.said.why)}` : "";
  return note(`<b>You already made a post about this:</b> ${toPost(ctx.root, c.post, c.title)}${c.day ? `, ${safe(sayDay(c.day))}` : ""}${also.length ? `, and ${also.join(", ")}` : ""}. ${safe(big(c.why))}${/[.!?।]$/.test(c.why) ? "" : "."}${says}`, "warn");
};

const siteOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") : url);
export const sourcesOf = (all: { claim: string; url: string }[]) => `<ul class="srcs">${all.map((s) => `<li>${link(s.url, siteOf(s.url))}<small>${safe(s.claim)}</small></li>`).join("")}</ul>`;
const ended = (s: string) => safe(big(/[.!?…।]["”’)]*$/.test(s.trim()) ? s.trim() : `${s.trim()}.`));
const block = (title: string, html: string) => (html ? `<h3>${title}</h3>${html}` : "");
const said = (title: string, words: string | undefined) => block(title, words?.trim() ? `<p>${ended(words)}</p>` : "");
// What it is, in one line of small marks: its kind, its language if that is not English, and its place if it has one.
export const marks = (i: Idea, more = "") => `<div class="marks">${kindTag(kindOfIdea(i))}${more}${i.language ? tag(`In ${NAMES[i.language]}`, "grey") : ""}${i.place?.trim() ? small([{ icon: "globe", text: i.place }]) : ""}</div>`;
// Only what goes out of date has a day here. An anniversary or a season is told where the idea itself is.
export const lastDay = (i: Idea, today: string) => {
  const t = timing(i, today);
  return t.expires ? tag(t.expires.late ? whenShort(t, today)! : `Post by ${shortDay(t.expires.by, today)}`, t.expires.late ? "red" : "yellow", "clock") : "";
};
export const oldNotes = (i: Idea, today: string) => gotOld(i, today).map((s) => note(safe(`${s}.`), "warn")).join("");
const whyNow = (i: Idea) => said("Why now", i.now.why);
const asked = (i: Idea) => block("Questions viewers will ask", i.questions.length ? `<ul class="qs"${inTongue(i.language)}>${i.questions.map((q) => `<li>${safe(q)}</li>`).join("")}</ul>` : "");
const point = (i: Idea) => ("gives" in i ? said("What viewers get", i.gives) : said("The surprise", i.turn));
const besides = (i: Idea) => `${"known" in i && i.known?.length ? block("What science knows", `<ul class="qs">${i.known.map((k) => `<li>${safe(k)}</li>`).join("")}</ul>`) : ""}${"guess" in i ? said("Only a guess", i.guess) : ""}${"months" in i && i.months?.length ? said("Best months to go", i.months.map((m) => MONTHS[m - 1]).filter(Boolean).join(", ")) : ""}${"safe" in i ? said("Travel warning nearby", i.safe) : ""}${said("Whose passport the visa rule is for", i.passport)}`;
// When to post, if there is something to say, and how fresh the facts are.
const whenAndFresh = (i: Idea, today: string) => {
  const t = timing(i, today), when = t.expires && !t.expires.late ? t.expires.says : t.best?.says, page = i.official ? ` ${link(i.official.url, "Open the official page")}` : "";
  return `${when ? block("When to post", `<p>${safe(when)}</p>`) : ""}${block("How fresh the facts are", `${t.fresh?.checked ? `<p>Checked on ${safe(sayDay(t.fresh.checked))}.${page}</p>` : page ? `<p>${page.trim()}</p>` : ""}${oldNotes(i, today)}`)}`;
};
// All there is to know about one idea, under its sentence and its buttons.
export const allOf = (i: Idea, today: string) => `${point(i)}${asked(i)}${whenAndFresh(i, today)}${block("Sources", i.sources.length ? sourcesOf(i.sources) : "")}${more("More about this idea", `${said("Short title", i.title)}${timing(i, today).best || timing(i, today).expires ? "" : whyNow(i)}${besides(i)}`)}`;
// Beside the list an idea is told in a few lines: what is in it, and one row each for the questions, the day and the sources, which open.
const LONG = 230; // letters: of more than this the first lines are shown, and a button for the rest
export const pointOf = (i: Idea, id: number) => {
  const all = ("gives" in i ? i.gives : i.turn)?.trim();
  if (!all) return "";
  return all.length > LONG ? `<p class="turn cut" id="turn-${id}">${ended(all)}</p><button type="button" class="b q text rd" data-full="turn-${id}" aria-expanded="false">Read more</button>` : `<p class="turn">${ended(all)}</p>`;
};
const fold = (id: number, drawn: IconName, title: string, html: string) => `<details class="fold" name="about-${id}"><summary>${icon(drawn)}<span>${safe(title)}</span>${icon("right", "s")}</summary><div class="in">${html}</div></details>`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const foldsOf = (i: Idea, id: number, today: string) => {
  const t = timing(i, today), when = t.expires ? { icon: "clock" as const, title: `${t.expires.late ? "Too late since" : "Post by"} ${shortDay(t.expires.by, today)}`, says: t.expires.says } : t.best && { icon: "calendar" as const, title: `Best around ${shortDay(t.best.day, today)}`, says: t.best.says };
  return `<div class="folds-of">${i.questions.length ? fold(id, "question", count(i.questions.length, "viewer question"), `<ul${inTongue(i.language)}>${i.questions.map((q) => `<li>${safe(q)}</li>`).join("")}</ul>`) : ""}${when ? fold(id, when.icon, when.title, `<p>${safe(when.says)}</p>`) : ""}${i.sources.length ? fold(id, "link", count(i.sources.length, "source"), sourcesOf(i.sources)) : ""}</div>`;
};
// What is only good to know. It is asked for in the menu of the idea.
export const restOf = (i: Idea, today: string) => {
  const t = timing(i, today);
  return `${said("Short title", i.title)}${t.best || t.expires ? "" : whyNow(i)}${besides(i)}${t.fresh?.checked ? block("How fresh the facts are", `<p>Checked on ${safe(sayDay(t.fresh.checked))}.</p>`) : ""}${i.official ? block("Official page", `<p>${link(i.official.url, siteOf(i.official.url))}</p>`) : ""}`;
};
// Where the outlines are what matters, all of it folds away. What went out of date is said beside it.
export const aboutIdea = (i: Idea) => more("More about this idea", `<div class="all-of">${point(i)}${asked(i)}${said("Short title", i.title)}${whyNow(i)}${besides(i)}${block("Sources", i.sources.length ? sourcesOf(i.sources) : "")}</div>`);

// Why an idea did not pass, in plain words. The assistant reads the line as the check has it, so that stays as it is. One that is not here is shown as it came.
const landOf = (s: string) => s.split("-").map((w) => (/^(and|of|the)$/.test(w) ? w : big(w))).join(" ");
const WHY: [RegExp, string | ((...found: string[]) => string)][] = [
  [/^this was made before, as (.*?)\. Take another/, (as: string) => `You already made this: ${as.replaceAll(/"([^"]*)"/g, "“$1”")}`],
  [/^an idea like this was archived or deleted, as (.*?)\. Take another/, (as: string) => `An idea like this is in the archive or was deleted: ${as.replaceAll(/"([^"]*)"/g, "“$1”")}`],
  [/^has no turn: /, "There is no surprise at the end"], [/^does not say its place$/, "The place is missing"], [/^asks the same question twice$/, "Two viewer questions are the same"],
  [/^does not say what it gives the viewer$/, "It is not clear what the viewer gets from it"], [/^".*" is not a carousel or a reel$/, "It does not say whether it is a video or a carousel"],
  [/^does not say when to go$/, "The best months to go are missing"], [/^none of its months is /, "It is not in season in the next three months"], [/^does not say which country it is in$/, "The country is missing"],
  [/^travel advice for (.+) could not be read$/, (x) => `The travel advice for ${landOf(x)} could not be opened`],
  [/^the UK or German government advised against travel to (.+)$/, (x) => `The UK or German government advises against travel to ${landOf(x)}`],
  [/^part of (.+) has a travel warning: /, (x) => `Part of ${landOf(x)} has a travel warning, and it is not clear that this place is outside it`],
  [/^needs two news or official sites: /, "It needs two news or official sources"], [/^needs two sites of its own: /, "It needs two independent sources, not only what one side says about itself"],
  [/^needs a source of its own: /, "It needs a reliable source, not only pages that anyone can edit"],
  [/^its hook does not say "if"/, "The opening line sounds as if this really happened"], [/^does not say what is known$/, "It does not say what science knows"], [/^does not say what is only a guess$/, "It does not say what is only a guess"],
  [/^needs the day to post it by$/, "The last day to post it is missing"], [/^needs an official page$/, "An official source is missing"], [/^(.+) is not an official page$/, (x) => `${x} is not an official source`],
  [/^its official page was read (\d+) days ago, (\d+) at most$/, (n, most) => `The official source was last checked ${n} days ago. The limit is ${most} days`],
  [/^does not say whose passport its visa rule is for$/, "It does not say which passport the visa rule is for"],
  [/^map scores .*, needs/, "It does not need a map"], [/^show scores .*, needs/, "It is hard to show in pictures"], [/^useful scores .*, needs/, "It is not useful enough"],
  [/^surprise scores .*, needs/, "It is not surprising enough"], [/^fresh scores .*, needs/, "It has been told too often"], [/^now scores .*, needs/, "There is no reason to post it now"],
  [/^good at any time, so now can score /, "It is not tied to a date, so it was rated too high"], [/^sources come from \d+ site, needs 2$/, "All sources are from one website. It needs two"],
  [/^(\S+) is outside (\S+) to \S+$/, (d, from) => (d < from ? "Its date is too soon" : "Its date is too far away")],
  [/^hook is (\d+) words, (\d+) at most$/, (n, most) => `The opening line has ${n} words. The limit is ${most}`],
  [/^(\d+) viewer questions, needs (\d+)$/, (n, least) => `It has ${n} viewer question${n === "1" ? "" : "s"}. It needs ${least}`],
  [/^already decided: no$/, "You deleted this idea before"], [/^already decided: archived$/, "This idea is in the archive"], [/^already decided: picked$/, "You already used this idea"], [/^another idea has this title: /, "Another idea has the same title"], [new RegExp(`^${FOUND_NOW}`), "This search found the same idea already"], [new RegExp(`^${WAITS}`), "An idea like this is in your list already"],
  [new RegExp(`^${NOT_READ}: (.+)$`), (url) => `This source was not opened, so it does not count: ${url}`], [/^"(.*)" is not the address of a web page$/, (x) => `This source is not a valid web address: ${x}`],
];
export const whyThin = (line: string): string => {
  for (const [is, says] of WHY) {
    const found = is.exec(line);
    if (found) return typeof says === "string" ? says : says(...found.slice(1));
  }
  return line;
};
// What did not pass. It can be read, and not made.
export const thinOnes = (all: Found["thin"]) => all.map((t) => `<li class="thin"><h3${inTongue(t.language)}>${safe(t.hook)}</h3><p class="soft">${safe(big(nameOfKind(t.kind)))}: ${safe(t.title)}</p>
<p class="fix">You can’t use this one, because:</p><ul class="fix">${t.problems.map((p) => `<li>${safe(big(whyThin(p)))}</li>`).join("")}</ul>${more("Sources", sourcesOf(t.sources))}</li>`).join("");
