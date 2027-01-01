// The Styles page (/styles, and ?for=carousels): a card for each style over the whole width, with its picture and after it all about it. Which
// picture a style has is in style-picture.ts, what a style may hold in ../styles.ts. A post has its own copy of its style from the day it was started, so
// nothing done here changes one that is there.
import { ASSISTANT } from "../assistant";
import { icon } from "../look/icons";
import { type AnyStyle, isDeck, type Kept, PICTURES, SERIES, SHORT } from "../styles";
import { crumb, waitingVideos } from "./learn";
import { type Made, postsMade, shownBy } from "./made";
import { letGo, seriesStep, theStyle } from "./series";
import { waiting } from "./study-add";
import { big, inWords, namedIn, nameWords, same, styleFields, styleIn } from "./style-form";
import { creditsHtml, pictureOf, type Shown, shotOf } from "./style-picture";
import { copyThumb, dropThumb } from "./style-thumb";
import { HALF, type Half, learnBar, noStyles, seenIn, stylesTop, toStyle } from "./styles-top";
import { type Ctx, Refused, type StepModule, type StepPage, text } from "./types";
import { act, facts, group, link, more, moreMenu, note, safe, toLink } from "./ui";

const SHOWN = 3; // subjects beside a style before the rest is folded

// ---- one style ----
const pictureFor = (ctx: Ctx, k: Kept, made: Made[]): Shown => pictureOf(ctx.root, k, shownBy(k.id, made));
const toPosts = (posts: Pick<Made, "slug" | "title">[]) => posts.map((p) => `<a href="/post/${safe(p.slug)}">${safe(p.title)}</a>`).join(", ");
// Not how long a post in it is: that is up to its story.
const factsOf = (s: AnyStyle) => facts([{ icon: s.pictures === "drawn" ? "drawings" : "photos", text: PICTURES[s.pictures] }, { icon: "mood", text: big(s.tone) }]);
const goodFor = (s: AnyStyle) => `<div class="for tick"><h3>Good for</h3><ul>${s.good.slice(0, SHOWN).map((i) => `<li>${icon("tick")}<span>${safe(big(i))}</span></li>`).join("")}</ul></div>`;
// `copy`: the name that is suggested for a copy.
const menuOf = (k: Kept, used: boolean, copy: string) => {
  const { id, style: s } = k, gone = [`Delete the style “${s.name}”? You can’t undo this.`, used ? "Posts that use it do not change." : ""].filter(Boolean).join(" ");
  return moreMenu(s.name, [
    !k.hidden && { label: `Create ${isDeck(s) ? "carousel" : "video"}`, icon: "plus", does: "styles/use", given: { style: id } },
    k.own && !k.hidden && { label: "Edit", icon: "edit", to: `/styles?change=${id}` }, { label: "Rename", icon: "text", does: "styles/rename", given: { id }, ask: "Rename this style", yes: "Save", words: nameWords(s.name, s.says) },
    { label: "Make a copy", icon: "copy", does: "styles/copy", given: { id }, ask: "Make a copy", yes: "Save", words: nameWords(copy, s.says) },
    !k.hidden && { label: "Archive", icon: "box", does: "styles/hide", given: { id } },
    k.own && { label: "Delete", icon: "bin", bad: true, does: "styles/delete", given: { id }, ask: gone },
  ]);
};
// As little as it takes to choose: one sentence, what it is good for and what holds it together. What it is not good for and the rest is folded.
const card = (k: Kept, shown: Shown, posts: Made[], copy: string) => {
  const { id, style: s } = k, deck = isDeck(s);
  const from = k.from?.url ? `<p>Learned from ${link(k.from.url, k.from.by ? `a post by ${k.from.by}` : "this post")}.</p>` : k.from?.by ? `<p>Learned from a post by ${safe(k.from.by)}.</p>` : "";
  const whole = `<div class="all-of-it">${posts.length ? `<div><h3>Your posts in this style</h3><p>${toPosts(posts)}</p></div>` : ""}${inWords(s, SHOWN)}<div><h3>Where it is from</h3>${from}<p>${safe(shown.says)}</p>${shown.credits?.length ? creditsHtml(shown.credits) : ""}</div></div>`;
  return `<article id="style-${safe(id)}" aria-labelledby="name-${safe(id)}">${shotOf(shown, s, "beside its name")}<div class="st-tell"><div class="title"><h2 class="s" id="name-${safe(id)}">${safe(s.name)}</h2>${menuOf(k, posts.length > 0, copy)}</div>
<p>${safe(big(s.says))}.</p>${factsOf(s)}<div class="fors">${goodFor(s)}<div class="for"><h3>${same(deck)}</h3><p>${safe(big(s.holds))}</p></div></div>${more("See all details", whole)}</div></article>`;
};
const hiddenRow = (k: Kept, shown: Shown, used: boolean, copy: string) => `<li id="style-${safe(k.id)}">${shotOf(shown, k.style, "beside its name")}<b>${safe(k.style.name)}</b><div class="acts">${act("Restore", "styles/show", { id: k.id }, { look: "tint", icon: "undo", about: k.style.name })}${menuOf(k, used, copy)}</div></li>`;

const copyName = (name: string, taken: string[]) => {
  for (let n = 1; ; n++) {
    const end = n === 1 ? " copy" : ` copy ${n}`, one = `${name.slice(0, SHORT.name - end.length).trim()}${end}`;
    if (!taken.includes(one.toLowerCase())) return one;
  }
};
// Your own first, the newest at the front, then those that come with the app.
const own = (all: Kept[]) => [...all.filter((k) => k.own).reverse(), ...all.filter((k) => !k.own)];
const shelfPage = async (ctx: Ctx, half: Half, asked: string | null): Promise<StepPage> => {
  const { memory } = ctx, deck = half === "carousels", all = own(memory.styles().filter((k) => isDeck(k.style) === deck)), made = await postsMade(ctx), broken = made.filter((p) => p.broken);
  const shown = all.filter((k) => !k.hidden).map((k) => ({ k, posts: made.filter((p) => p.style === k.id), picture: pictureFor(ctx, k, made) })), hidden = all.filter((k) => k.hidden), one = broken.length === 1;
  const taken = memory.styles().map((k) => k.style.name.toLowerCase()), copy = (k: Kept) => copyName(k.style.name, taken);
  const rest = `${all.length ? "" : noStyles(half)}${seenIn(half)}
${hidden.length ? more(`Archived styles (${hidden.length})`, `<ul class="rows hidden-styles">${hidden.map((k) => hiddenRow(k, pictureFor(ctx, k, made), made.some((p) => p.style === k.id), copy(k))).join("")}</ul>`, !shown.length || hidden.some((k) => k.id === asked)) : ""}`;
  return { title: "Styles", body: `${stylesTop(half)}${broken.length ? note(`<span class="unread">The style of ${toPosts(broken)}</span> can’t be read, because ${one ? "its file was" : "their files were"} edited outside Jauntcut. Ask ${safe(ASSISTANT.name)} to remove ${one ? "it. The post then continues without it" : "them. The posts then continue without them"}.`, "warn") : ""}${deck ? waiting(memory) : waitingVideos(memory)}
<div class="st-ground">${shown.length ? `<div class="st-cards">${shown.map((s) => card(s.k, s.picture, s.posts, copy(s.k))).join("\n")}</div>` : hidden.length ? "<p>All styles are archived. Restore one to use it.</p>" : ""}
${rest}</div>${all.length ? learnBar(half) : ""}` };
};

const ownStyle = (ctx: Pick<Ctx, "memory">, id: string): Kept => {
  const k = theStyle(ctx, id);
  if (!k.own) throw new Refused(`“${k.style.name}” is a built-in style and can’t be edited. Make a copy and edit that`);
  return k;
};

export const stylesStep: StepModule = {
  async page(ctx, { query }) {
    const id = query.get("change");
    if (id !== null) {
      const k = ownStyle(ctx, id);
      return { title: `Edit ${k.style.name}`, body: `${crumb(toStyle(id, isDeck(k.style)), "Styles")}<h1>Edit “${safe(k.style.name)}”</h1><p class="soft">Posts that already use this style do not change.</p>${group(`${styleFields(k.style, isDeck(k.style))}\n<div class="acts">${act("Save", "styles/change", { id })}${toLink(toStyle(id, isDeck(k.style)), "Cancel", { look: "tint" })}</div>`, `style-${id}`)}` };
    }
    return shelfPage(ctx, query.get("for") === "carousels" ? "carousels" : "videos", query.get("style"));
  },
  actions: {
    async use(ctx, b) {
      const what = text(b, "style");
      if (what.startsWith(SERIES)) return seriesStep.actions.use(ctx, b);
      if (theStyle(ctx, what).hidden) throw new Refused("This style is archived. Restore it first");
      ctx.memory.choose({ style: what });
      return { go: "/create" };
    },
    async unuse(ctx) {
      ctx.memory.choose({ style: undefined });
      return { say: "Jauntcut chooses a style that fits each idea" };
    },
    async hide(ctx, b) {
      const id = text(b, "id");
      ctx.memory.hideStyle(id, true);
      letGo(ctx, id);
      return { say: "Archived. You find it at the end of this page" };
    },
    async show(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.hideStyle(k.id, false);
      return { go: HALF[isDeck(k.style) ? "carousels" : "videos"], say: "Restored" };
    },
    async copy(ctx, b) {
      const { id: from, style } = theStyle(ctx, text(b, "id")), id = ctx.memory.addStyle({ ...style, ...namedIn(b) });
      copyThumb(ctx.root, from, id);
      return { go: `/styles?change=${id}` };
    },
    async rename(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.nameStyle(k.id, namedIn(b));
      return k.hidden ? {} : { go: toStyle(k.id, isDeck(k.style)) };
    },
    async change(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.changeStyle(k.id, styleIn(b, isDeck(k.style)));
      return { go: toStyle(k.id, isDeck(k.style)), say: "Saved" };
    },
    async delete(ctx, b) {
      const id = text(b, "id"), deck = isDeck(theStyle(ctx, id).style), told = ctx.memory.series().filter((r) => r.style === id);
      if (told.length) throw new Refused(`The series ${told.map((r) => `“${r.name}”`).join(", ")} ${told.length === 1 ? "uses" : "use"} this style. Delete the series first, or archive the style`);
      ctx.memory.together(() => { ctx.memory.deleteStyle(id); dropThumb(ctx.root, id); }); // both or neither: a picture is never left without its style
      letGo(ctx, id);
      return { go: HALF[deck ? "carousels" : "videos"] };
    },
    // Where the buttons of a series led before it had its own page.
    start: seriesStep.actions.start, number: seriesStep.actions.number, end: seriesStep.actions.end,
  },
};
