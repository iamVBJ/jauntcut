// The half of the Styles page on carousels: what those you added have in common, by topic, and what each of it rests on. Adding one
// is in study-add.ts, the counting in ../study-rules.ts.
import type { Memory } from "../memory";
import { ACCOUNTS, type Answer, type Counted, didBetter, isShelf, NINE, type Pattern, POSTS, type Said, SHELVES, type Shelf, type Studied } from "../study-rules";
import { ROW, sayDay } from "./idea-view";
import { addActions, addPage, SAYS, toAdd, toShelf, waiting } from "./study-add";
import { cardsOf } from "./styles-page";
import { stylesTop } from "./styles-top";
import { number, type StepModule, text } from "./types";
import { act, more, safe } from "./ui";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const toPost = (p: Studied) => (/^https:\/\//.test(p.link) ? `<a href="${safe(p.link)}" target="_blank" rel="noreferrer">@${safe(p.account)}</a>` : `@${safe(p.account)}`);
const about = (times: number) => (Math.floor(times * 10) / 10).toFixed(1); // rounded up, 1.96 would read as the 2 it is not
const didHow = (p: Studied) => (p.times === undefined ? "You like it" : didBetter(p) ? `It got ${about(p.times)} times the likes its account usually gets` : `It got ${about(p.times)} times the likes its account usually gets, so it counts as one you like`);
const answersHtml = ({ notes, slides, whole }: Pick<Studied, "notes" | "slides" | "whole">) => `<dl class="facts"><dt>What the first slide promises</dt><dd>${safe(notes.promise)}</dd><dt>What the second slide gives</dt><dd>${safe(notes.second)}</dd><dt>What holds the slides together</dt><dd>${safe(notes.rule)}</dd>
<dt>What each slide gives</dt><dd><ol>${notes.gives.map((g) => `<li>${safe(g)}</li>`).join("")}</ol></dd><dt>What the last slide asks for</dt><dd>${whole ? safe(notes.ask) : `Can’t tell: only ${slides} of its slides were there`}</dd></dl>`;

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
  return `<dl class="facts">${p.first ? `<dt>The first ${NINE} posts</dt><dd>${p.first.seen} of ${p.first.of}, read on ${sayDay(p.first.day)}. Only their totals were kept.</dd>` : ""}${list("yes")}${list("no")}${list("unsure")}</dl>`;
};
const whyIn = ({ seen, better, liked }: Counted) => [better ? `${better === seen ? (seen === 1 ? "It" : `All ${seen}`) : better} got far more likes than ${better === 1 ? "its account usually gets" : "their accounts usually get"}` : "", liked ? `${liked} ${liked === 1 ? "is" : "are"} there because you like ${liked === 1 ? "it" : "them"}` : ""].filter(Boolean).join(", ");
const patternRow = (p: Pattern & Counted, k: Known) => `<li ${ROW}><p class="when"><b>${p.seen} of ${p.of}</b></p><div><h3>${safe(p.says)}</h3><p class="soft">${p.off ? "Turned off, so Jauntcut doesn’t use it. " : ""}${p.seen ? `${whyIn(p)}. From ${p.first ? "at least " : ""}${count(p.accounts, "account")}. ` : ""}${p.day ? `Newest from ${sayDay(p.day)}` : "Not seen yet"}.</p>${more("See why", whyHtml(p, k))}</div>
<div class="acts">${p.off ? act("Turn on", "study/on", { id: p.id }, { quiet: true }) : act("Turn off", "study/off", { id: p.id }, { quiet: true })}</div></li>`;
const postRow = (p: Studied) => `<li ${ROW} id="post-${p.id}"><p class="when">${sayDay(p.day)}</p><div><h3>${toPost(p)}</h3><p class="soft">${count(p.slides, "slide")}${p.whole ? "" : ", not all of it"}. ${didHow(p)}.</p>${more("What it does", answersHtml(p))}</div>
<div class="acts">${act("Take it away", "study/forget", { id: p.id }, { quiet: true, ask: `Take away the post of @${p.account}? What was learned from it goes, and everything is counted again. This can’t be undone.` })}</div></li>`;
const rows = (all: string[]) => `<ul class="rows">${all.join("")}</ul>`;

const learned: StepModule = {
  async page(ctx, { query }) {
    const { memory } = ctx, asked = query.get("shelf"), shelf: Shelf = isShelf(asked) ? asked : "go", k = known(memory, shelf), all = memory.patterns(shelf), rules = all.filter((p) => p.rule), hunches = all.filter((p) => !p.rule);
    const topics = `<nav class="tabs" aria-label="What the post is about">${Object.entries(SHELVES).map(([t, name]) => `<a href="${toShelf(t as Shelf)}"${t === shelf ? ' aria-current="true"' : ""}>${name}</a>`).join("")}</nav>`;
    const body = !all.length && !k.posts.length ? `<section><h2>Nothing here yet</h2><p>For these topics Jauntcut goes by your idea alone. Add a carousel you like, and it works out how it is told.</p><a class="b" href="${toAdd(shelf)}">Add a carousel</a></section>`
      : `<section><h2>Most of them do this</h2><p class="soft">Seen in at least ${POSTS} posts from ${ACCOUNTS} accounts, and in more than half of all. That doesn’t prove it is why they did well.</p>${rules.length ? rows(rules.map((p) => patternRow(p, k))) : "<p>Nothing yet. It takes a few more posts.</p>"}</section>
${hunches.length ? `<section><h2>Some of them do this</h2><p class="soft">Seen in too few posts or accounts so far, or in half of them or fewer. Jauntcut uses the three seen most often, and counts on them less.</p>${rows(hunches.map((p) => patternRow(p, k)))}</section>` : ""}
<section><h2>The carousels it learned from</h2>${all.some((p) => p.first) ? `<p class="soft">It began with ${NINE} travel carousels, read on 30 December 2026. Those you added:</p>` : ""}${k.posts.length ? rows([...k.posts].reverse().map(postRow)) : "<p>None yet.</p>"}<a class="b q" href="${toAdd(shelf)}">Add a carousel</a></section>`;
    return { title: "Styles", body: `${stylesTop("carousels")}${waiting(memory)}${cardsOf(ctx, true, "None yet. Learn one from a carousel you like, and it stands here.")}
<section><h1 class="s">What good carousels have in common</h1><p>Counted over all carousels it learned from. Jauntcut uses this when it suggests ways to make your next post. It never copies their words or pictures.</p>${topics}</section>${body}` };
  },
  actions: {
    async off({ memory }, b) {
      memory.turnPattern(text(b, "id"), true);
      return {};
    },
    async on({ memory }, b) {
      memory.turnPattern(text(b, "id"), false);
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
