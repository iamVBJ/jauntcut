// What Jauntcut has learned from carousels (/styles/learned): what those you added have in common, by topic, and what each of it rests
// on. The styles learned from them are on the Styles page. Adding one is in study-add.ts, the counting in ../study-rules.ts.
import type { Memory } from "../memory";
import { ACCOUNTS, type Answer, type Counted, didBetter, isShelf, NINE, type Pattern, POSTS, type Said, SHELVES, type Shelf, type Studied } from "../study-rules";
import { sayDay } from "./idea-view";
import { icon } from "../look/icons";
import { addActions, addPage, SAYS, toAdd, toShelf, waiting } from "./study-add";
import { HALF } from "./styles-top";
import { number, Refused, type StepModule, text } from "./types";
import { act, empty, more, moreMenu, safe, segments, toggle, toLink } from "./ui";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const toPost = (p: Studied) => (/^https:\/\//.test(p.link) ? `<a href="${safe(p.link)}" target="_blank" rel="noreferrer">@${safe(p.account)}</a>` : `@${safe(p.account)}`);
const about = (times: number) => (Math.floor(times * 10) / 10).toFixed(1); // rounded up, 1.96 would read as the 2 it is not
const didHow = (p: Studied) => (p.times === undefined ? "Added because you like it" : didBetter(p) ? `It got ${about(p.times)} times the likes its account usually gets` : `It got ${about(p.times)} times the likes its account usually gets, so it is listed as one you like`);
const answersHtml = ({ notes, whole }: Pick<Studied, "notes" | "whole">) => `<dl class="facts"><dt>What the first slide promises</dt><dd>${safe(notes.promise)}</dd><dt>What the second slide gives</dt><dd>${safe(notes.second)}</dd><dt>On every slide</dt><dd>${safe(notes.rule)}</dd>
<dt>What each slide gives</dt><dd><ol>${notes.gives.map((g) => `<li>${safe(g)}</li>`).join("")}</ol></dd><dt>What the last slide asks for</dt><dd>${whole ? safe(notes.ask) : "Can’t tell, because some slides are missing"}</dd></dl>`;

type Known = { posts: Studied[]; said: Map<number, Record<string, Answer>> };
const known = (memory: Memory, shelf: Shelf): Known => {
  const posts = memory.studied(shelf).reverse();
  return { posts, said: new Map(posts.map((p) => [p.id, memory.answersOf(p.id)])) };
};
const whyHtml = (p: Pattern, { posts, said }: Known) => {
  const list = (what: Said) => {
    const some = posts.filter((x) => (said.get(x.id)?.[p.id]?.said ?? "unsure") === what);
    return some.length ? `<dt>${SAYS[what]}</dt><dd>${some.map((x) => { const at = said.get(x.id)?.[p.id]?.slide; return `${toPost(x)}${at ? `, slide ${at}` : ""}`; }).join("<br>")}</dd>` : "";
  };
  return `<dl class="facts">${p.first ? `<dt>The first ${NINE} posts</dt><dd>${p.first.seen} of ${p.first.of}, checked on ${sayDay(p.first.day)}. Only the totals were saved.</dd>` : ""}${list("yes")}${list("no")}${list("unsure")}</dl>`;
};
const whyIn = ({ seen, better, liked }: Counted) => [better ? `${better === seen ? (seen === 1 ? "It" : `All ${seen}`) : better} got far more likes than ${better === 1 ? "its account usually gets" : "their accounts usually get"}` : "", liked ? `${liked} ${liked === 1 ? "is" : "are"} there because you like ${liked === 1 ? "it" : "them"}` : ""].filter(Boolean).join(", ");
const patternRow = (p: Pattern & Counted, k: Known) => `<li>${toggle("on", p.says, !p.off, "study/use", { id: p.id }, { note: `${p.seen} of ${count(p.of, "carousel")} ${p.of === 1 ? "does" : "do"} this` })}
${more("See the posts", `${p.seen ? `<p class="soft">${whyIn(p)}. From ${p.first ? "at least " : ""}${count(p.accounts, "account")}. ${p.day ? `Last seen ${sayDay(p.day)}.` : ""}</p>` : ""}${whyHtml(p, k)}`)}</li>`;
const postRow = (p: Studied) => `<li id="post-${p.id}"><div><h3>${toPost(p)}</h3><p class="soft">${count(p.slides, "slide")}${p.whole ? "" : ", some slides missing"}. Added ${sayDay(p.day)}. ${didHow(p)}.</p>${more("What each slide does", answersHtml(p))}</div>
${moreMenu(`the post by @${p.account}`, [{ label: "Remove", icon: "bin", bad: true, does: "study/forget", given: { id: p.id }, ask: `Remove the post by @${p.account}? Jauntcut forgets what it learned from it. You can’t undo this.` }])}</li>`;
const rows = (all: string[], name: string) => `<ul class="rows ${name}">${all.join("")}</ul>`;

const learned: StepModule = {
  async page({ memory }, { query }) {
    const asked = query.get("shelf"), shelf: Shelf = isShelf(asked) ? asked : "go", k = known(memory, shelf), all = memory.patterns(shelf), rules = all.filter((p) => p.rule), hunches = all.filter((p) => !p.rule);
    const topics = segments("What the carousel is about", Object.entries(SHELVES).map(([t, name]) => ({ to: toShelf(t as Shelf), label: name, on: t === shelf })));
    const add = (look: "main" | "tint") => toLink(toAdd(shelf), "Learn from a carousel", { look, icon: "carousel" });
    const body = !all.length && !k.posts.length ? empty("Nothing learned for this topic yet", "Add a carousel you like, and Jauntcut learns how it is built.", add("main"))
      : `<section><h2>What most of them do</h2><p class="soft">More than half of the carousels do this, in at least ${POSTS} posts from ${ACCOUNTS} accounts. This does not prove that it made them successful.</p>${rules.length ? rows(rules.map((p) => patternRow(p, k)), "patterns") : "<p>Nothing yet. Add a few more carousels.</p>"}</section>
${hunches.length ? `<section><h2>What some of them do</h2><p class="soft">Jauntcut uses the top three of these, with less weight.</p>${rows(hunches.map((p) => patternRow(p, k)), "patterns")}</section>` : ""}
<section><h2>Carousels Jauntcut learned from</h2>${all.some((p) => p.first) ? `<p class="soft">Jauntcut came with ${NINE} travel carousels.${k.posts.length ? " You added these:" : ""}</p>` : ""}${k.posts.length ? rows([...k.posts].reverse().map(postRow), "studied") : "<p>You have not added any yet.</p>"}<div class="acts">${add("tint")}</div></section>`;
    return { title: "What good carousels have in common", body: `<p class="crumb"><a href="${HALF.carousels}">${icon("back")}Styles</a></p><h1>What good carousels have in common</h1><p class="lead">Jauntcut compared the carousels it learned from. It uses what is switched on here when it suggests outlines, never the text or pictures of those posts.</p>${waiting(memory)}${topics}${body}` };
  },
  actions: {
    // The switch: true or false, and nothing else.
    async use({ memory }, b) {
      if (typeof b.on !== "boolean") throw new Refused("Something is missing. Reload the page and try again");
      memory.turnPattern(text(b, "id"), !b.on);
      return {};
    },
    async forget({ memory }, b) {
      memory.forgetStudy(number(b, "id"));
      return {};
    },
    ...addActions,
  },
};
export const studyStep = { ...learned, add: addPage };
export type StudyStep = typeof studyStep;
