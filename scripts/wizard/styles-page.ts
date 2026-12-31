// The Styles page: every way a video can be told, and your series. The cards of carousel styles are here too, and shown by study-page.ts. What a style may hold is in ../styles.ts. A post has
// its own copy of its style from the day it was started, so nothing done here changes one that is there.
import { picturesOf, slugsIn } from "../app-data";
import { isDeck, type Kept, PICTURES, SERIES, type Row } from "../styles";
import { FIRST } from "../styles-first";
import { inWords, lengthOf, list, said, styleFields, styleIn, whole } from "./style-form";
import { styleOf } from "./style-keep";
import { HALF, stylesTop } from "./styles-top";
import { waitingVideos } from "./learn";
import { type Ctx, number, Refused, type StepModule, text } from "./types";
import { act, choose, field, group, link, more, note, safe } from "./ui";

const LONGEST = 40; // letters in a name

// ---- what was made with each ----
type Made = { by: Map<string, string[]>; unread: string[] }; // the posts of each style, newest first
const made = ({ root, memory }: Ctx): Made => {
  const by = new Map<string, { slug: string; started: string }[]>(), unread: string[] = [];
  for (const slug of slugsIn(root)) {
    try {
      const s = styleOf(root, slug);
      if (s) by.set(s.id, [...(by.get(s.id) ?? []), { slug, started: memory.post(slug)?.started ?? "" }]);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      unread.push(slug);
    }
  }
  return { by: new Map([...by].map(([id, all]) => [id, all.sort((a, b) => b.started.localeCompare(a.started) || a.slug.localeCompare(b.slug)).map((p) => p.slug)])), unread };
};
const toPost = (slug: string) => `<a href="/post/${safe(slug)}">${safe(slug)}</a>`;
const pictureFor = (root: string, id: string, posts: string[], kind: "story" | "carousel") => {
  const seen = FIRST.find((f) => f.id === id)?.seen;
  for (const slug of [...posts, ...(seen && slugsIn(root).includes(seen) ? [seen] : [])]) {
    const p = picturesOf(root, slug, kind)[0];
    if (p) return `<a class="shot" href="/post/${safe(slug)}"><img src="/picture/${safe(slug)}/${p.n}?${Math.round(p.made)}" alt="The first picture of ${safe(slug)}" loading="lazy"></a>`;
  }
  return `<div class="shot none">${posts.length ? "Nothing is drawn in it yet" : "Not used yet"}</div>`;
};

// ---- one style ----
const card = (ctx: Ctx, k: Kept, posts: string[], chosen: boolean, rows: Row[]) => {
  const { id, style: s } = k, mine = rows.filter((r) => r.style === id);
  const buttons = k.hidden ? act("Show it again", "styles/show", { id }, { quiet: true }) : `${chosen ? act("Don’t use it", "styles/unuse", {}, { quiet: true }) : act("Use it", "styles/use", { style: id })}${act("Hide", "styles/hide", { id }, { quiet: true })}`;
  const gone = [`Delete “${s.name}”? This can’t be undone.`, posts.length ? "The posts told in it keep it as it is." : ""].filter(Boolean).join(" ");
  return `<article class="style-card${isDeck(s) ? " deck" : ""}">${pictureFor(ctx.root, id, posts, isDeck(s) ? "carousel" : "story")}<div><h2>${safe(s.name)}</h2><p>${safe(s.says)}.</p><p class="soft">${safe(PICTURES[s.pictures])}, ${s.tone}, ${lengthOf(s)}</p>${k.from?.url ? `<p class="soft">Learned from ${link(k.from.url, k.from.by ? `a post by ${k.from.by}` : "this post")}</p>` : ""}
${chosen ? note(`The next directions are told in this style. <a href="/create">Pick an idea</a>`) : ""}<div class="good"><div><h3>Good for</h3>${list(s.good)}</div>${s.never.length ? `<div><h3>Never for</h3>${list(s.never)}</div>` : ""}</div>
${posts.length ? `<p class="soft">Told in it: ${posts.map(toPost).join(", ")}</p>` : ""}${!isDeck(s) && s.frame === "series" && !k.hidden && !mine.length ? `<p class="soft">Its frame shows the name and number of a series. <a href="#series">Start one</a> to have it.</p>` : ""}
${more("All of it", inWords(s))}<div class="acts">${buttons}${act("Make a copy", "styles/copy", { id }, { quiet: true })}${k.own ? `<a class="b q" href="/styles?change=${safe(id)}">Change</a>${act("Delete", "styles/delete", { id }, { quiet: true, ask: gone })}` : ""}</div></div></article>`;
};

// ---- your series ----
const seriesHtml = (rows: Row[], all: Kept[], chosen?: string) => {
  const one = (r: Row) => {
    const s = all.find((k) => k.id === r.style)?.style, on = chosen === `${SERIES}${r.id}`;
    return `<li>${group(`<h3>${safe(r.name)}</h3><p class="soft">${s ? `Told as ${safe(s.name)}` : "Its style is gone, so no post can be started in it"}</p>${on ? note(`The next directions are for number ${r.next} of this series. <a href="/create">Pick an idea</a>`) : ""}
<div class="pair">${field("next", "Number of the next post", { value: String(r.next) })}${act("Save the number", "styles/number", { id: r.id }, { quiet: true })}</div>
<div class="acts">${s ? (on ? act("Don’t use it", "styles/unuse", {}, { quiet: true }) : act("Make the next one", "styles/use", { style: `${SERIES}${r.id}` })) : ""}${act("Delete the series", "styles/end", { id: r.id }, { quiet: true, ask: `Delete the series “${r.name}”? The posts in it keep its name and their numbers. This can’t be undone.` })}</div>`, `series-${r.id}`)}</li>`;
  };
  const shown = all.filter((k) => !k.hidden && !isDeck(k.style));
  return `<section id="series"><h1 class="s">Your series</h1><p>Videos that belong together: one name, one style, and a number that goes up by itself.</p>${rows.length ? `<ul class="rows">${rows.map(one).join("")}</ul>` : ""}
${shown.length ? more("Start a series", group(`${field("name", "Its name", { hint: "Lost at sea" })}${choose("style", shown.map(({ id, style: s }) => ({ value: id, label: s.name, note: s.says })), undefined, "The style it is told in")}<div class="acts">${act("Start the series", "styles/start")}</div>`, "series-new"), !rows.length) : `<p class="soft">Show a style first, or make one: a series is told in one.</p>`}</section>`;
};

const copyName = (name: string, taken: string[]) => {
  for (let n = 1; ; n++) {
    const end = n === 1 ? " copy" : ` copy ${n}`, one = `${name.slice(0, LONGEST - end.length).trim()}${end}`;
    if (!taken.includes(one.toLowerCase())) return one;
  }
};
const theStyle = ({ memory }: Ctx, id: string): Kept => {
  const s = memory.style(id);
  if (!s) throw new Refused("This style isn’t there any more");
  return s;
};
const theSeries = ({ memory }: Ctx, id: number): Row => {
  const r = memory.series().find((x) => x.id === id);
  if (!r) throw new Refused("This series isn’t there any more");
  return r;
};
// Kept for the next directions no longer, once it can't be chosen there.
const letGo = ({ memory }: Ctx, what: string) => { if (memory.choices().style === what) memory.choose({ style: undefined }); };

// The cards of one half, with those that are hidden folded away.
export const cardsOf = (ctx: Ctx, deck: boolean, none: string): string => {
  const all = ctx.memory.styles().filter((k) => isDeck(k.style) === deck), rows = ctx.memory.series(), { by, unread } = made(ctx), chosen = ctx.memory.choices().style, shown = all.filter((k) => !k.hidden), hidden = all.filter((k) => k.hidden);
  const cards = (some: Kept[]) => `<div class="styles">${some.map((k) => card(ctx, k, by.get(k.id) ?? [], !k.hidden && chosen === k.id, rows)).join("")}</div>`;
  return `${unread.length ? note(`The style of ${unread.map(toPost).join(", ")} can’t be read. Its file style.json was changed by hand`, "warn") : ""}${shown.length ? cards(shown) : `<p>${none}</p>`}
${hidden.length ? more(`Hidden (${hidden.length})`, cards(hidden), !shown.length) : ""}`;
};
const halfOf = (k: Kept) => HALF[isDeck(k.style) ? "carousels" : "videos"];

export const stylesStep: StepModule = {
  async page(ctx, { query }) {
    const id = query.get("change");
    if (id !== null) {
      const k = theStyle(ctx, id);
      if (!k.own) throw new Refused(`${k.style.name} comes with the tool, so it stays as it is. Make a copy, and change that`);
      return { title: `Change ${k.style.name}`, body: `<p class="soft">Posts that are told in it already keep it as it was.</p>${group(`${styleFields(k.style, isDeck(k.style))}\n<div class="acts">${act("Save", "styles/change", { id })}<a class="b q" href="${halfOf(k)}">Back</a></div>`, `style-${id}`)}` };
    }
    return { title: "Styles", body: `${stylesTop("videos")}${waitingVideos(ctx.memory)}
${cardsOf(ctx, false, "Every style is hidden, so directions are made without one.")}${seriesHtml(ctx.memory.series(), ctx.memory.styles(), ctx.memory.choices().style)}` };
  },
  actions: {
    async use(ctx, b) {
      const what = text(b, "style");
      if (what.startsWith(SERIES)) theStyle(ctx, theSeries(ctx, Number(what.slice(SERIES.length))).style);
      else if (theStyle(ctx, what).hidden) throw new Refused("This style is hidden. Show it again first");
      ctx.memory.choose({ style: what });
      return { go: "/create" };
    },
    async unuse(ctx) {
      ctx.memory.choose({ style: undefined });
      return {};
    },
    async hide(ctx, b) {
      const id = text(b, "id");
      ctx.memory.hideStyle(id, true);
      letGo(ctx, id);
      return {};
    },
    async show(ctx, b) {
      ctx.memory.hideStyle(text(b, "id"), false);
      return {};
    },
    async copy(ctx, b) {
      const { style } = theStyle(ctx, text(b, "id")), name = copyName(style.name, ctx.memory.styles().map((s) => s.style.name.toLowerCase()));
      return { go: `/styles?change=${ctx.memory.addStyle({ ...style, name })}` };
    },
    async change(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.changeStyle(k.id, styleIn(b, isDeck(k.style)));
      return { go: halfOf(k) };
    },
    async delete(ctx, b) {
      const id = text(b, "id"), told = ctx.memory.series().filter((r) => r.style === id);
      if (told.length) throw new Refused(`${told.map((r) => `“${r.name}”`).join(", ")} ${told.length === 1 ? "is a series" : "are series"} told in it. Delete ${told.length === 1 ? "that" : "those"} first, or hide the style`);
      ctx.memory.deleteStyle(id);
      letGo(ctx, id);
      return {};
    },
    async start(ctx, b) {
      const style = said(b, "style");
      if (!style) throw new Refused("Choose the style it is told in");
      ctx.memory.addSeries({ name: said(b, "name"), style });
      return {};
    },
    async number(ctx, b) {
      const next = whole(b, "next");
      ctx.memory.nextNumber(number(b, "id"), next);
      return { say: `The next one is number ${next}` };
    },
    async end(ctx, b) {
      const id = number(b, "id");
      ctx.memory.deleteSeries(id);
      letGo(ctx, `${SERIES}${id}`);
      return {};
    },
  },
};
