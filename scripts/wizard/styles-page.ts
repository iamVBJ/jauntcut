// The Styles page (/styles, and ?for=carousels): a gallery of pictures, and over the page all about the one that is pressed. Which picture a style
// has is in style-picture.ts, what a style may hold in ../styles.ts. A post has its own copy of its style from the day it was started, so
// nothing done here changes one that is there.
import { ASSISTANT } from "../assistant";
import { icon } from "../look/icons";
import { type AnyStyle, isDeck, type Kept, PICTURES, SERIES } from "../styles";
import { crumb, waitingVideos } from "./learn";
import { type Made, postsMade, shownBy } from "./made";
import { letGo, seriesStep, theStyle } from "./series";
import { waiting } from "./study-add";
import { MOST_BYTES } from "./study-files";
import { big, inWords, lengthOf, same, styleFields, styleIn } from "./style-form";
import { creditsHtml, pictureOf, type Shown, shotOf } from "./style-picture";
import { copyThumb, dropMine, dropThumb, keepMine, thumbOf } from "./style-thumb";
import { create, HALF, type Half, learnNew, stylesTop, toStyle } from "./styles-top";
import { type Ctx, Refused, type StepModule, type StepPage, text } from "./types";
import { act, facts, group, link, more, moreMenu, note, safe, toLink } from "./ui";

const LONGEST = 40, SHOWN = 3; // characters in a name, and subjects beside a style before the rest is folded

// ---- one style ----
const pictureFor = (ctx: Ctx, k: Kept, made: Made[]): Shown => pictureOf(ctx.root, k, shownBy(k.id, made));
const toPosts = (posts: Pick<Made, "slug" | "title">[]) => posts.map((p) => `<a href="/post/${safe(p.slug)}">${safe(p.title)}</a>`).join(", ");
const factsOf = (s: AnyStyle) => facts([{ icon: s.pictures === "drawn" ? "drawings" : "photos", text: PICTURES[s.pictures] }, { icon: "mood", text: big(s.tone) }, { icon: isDeck(s) ? "carousel" : "clock", text: lengthOf(s) }]);
const forWhat = (title: string, items: string[], sign: "tick" | "close") => (items.length ? `<div class="for ${sign}"><h3>${title}</h3><ul>${items.slice(0, SHOWN).map((i) => `<li>${icon(sign)}<span>${safe(big(i))}</span></li>`).join("")}</ul></div>` : "");
const menuOf = (k: Kept, used: boolean) => {
  const { id, style: s } = k, gone = [`Delete the style “${s.name}”? You can’t undo this.`, used ? "Posts that use it do not change." : ""].filter(Boolean).join(" ");
  return moreMenu(s.name, [
    k.own && !k.hidden && { label: "Edit", icon: "edit", to: `/styles?change=${id}` }, { label: "Make a copy", icon: "copy", does: "styles/copy", given: { id } },
    k.own && !k.hidden && { label: "Change the picture", icon: "photos", to: `/styles?picture=${id}` }, !k.hidden && { label: "Hide", icon: "eyeoff", does: "styles/hide", given: { id } },
    k.own && { label: "Delete", icon: "bin", bad: true, does: "styles/delete", given: { id }, ask: gone },
  ]);
};
// As little as it takes to choose: its picture, one sentence, what it is good for and not. The rest is folded.
const turn = (by: -1 | 1, id: string) => `<button type="button" class="round" data-turn="${by}" aria-describedby="name-${safe(id)}" aria-label="${by < 0 ? "Previous" : "Next"} style">${icon(by < 0 ? "left" : "right")}</button>`;
const about = (k: Kept, shown: Shown, posts: Made[], several: boolean) => {
  const { id, style: s } = k, deck = isDeck(s);
  const from = k.from?.url ? `<p>Learned from ${link(k.from.url, k.from.by ? `a post by ${k.from.by}` : "this post")}.</p>` : k.from?.by ? `<p>Learned from a post by ${safe(k.from.by)}.</p>` : "";
  const whole = `<div class="all-of-it">${posts.length ? `<div><h3>Your posts in this style</h3><p>${toPosts(posts)}</p></div>` : ""}${inWords(s, SHOWN, !s.never.length)}<div><h3>Where it is from</h3>${from}<p>${safe(shown.says)}</p>${shown.credits?.length ? creditsHtml(shown.credits) : ""}</div></div>`;
  return `<div id="style-${safe(id)}" class="about${deck ? " deck" : ""}" data-panel hidden>${shotOf(shown, s, "beside its name")}<div class="sheet-text"><div class="title"><h2 class="s" id="name-${safe(id)}">${safe(s.name)}</h2>${menuOf(k, posts.length > 0)}<button type="button" class="round plain" data-leave aria-label="Close">${icon("close")}</button></div>
<div class="sheet-tell"><p>${safe(big(s.says))}.</p>${factsOf(s)}<div class="fors">${forWhat("Good for", s.good, "tick")}${s.never.length ? forWhat("Not good for", s.never, "close") : `<div class="for"><h3>${same(deck)}</h3><p>${safe(big(s.holds))}</p></div>`}</div>${more("See all details", whole)}</div>
<div class="sheet-end">${create(deck ? "carousel" : "video", "styles/use", id, s.name)}${several ? `<div class="turns">${turn(-1, id)}${turn(1, id)}</div>` : ""}</div></div></div>`;
};

// ---- the gallery ----
// Only pictures and names. Pressing one opens what is known of it over the page (look/client-shelf.ts), and the address says which.
const tile = (k: Kept, shown: Shown) =>
  `<button type="button" data-tile="style-${safe(k.id)}" data-key="style" data-of="${safe(k.id)}" aria-haspopup="dialog"><span class="face-box">${shotOf(shown, k.style, "beside its name")}<i>${icon("expand")}</i></span><b>${safe(k.style.name)}</b><small>${k.style.pictures === "both" ? "Photos and drawings" : safe(PICTURES[k.style.pictures])}</small></button>`;
const hiddenRow = (k: Kept, shown: Shown, used: boolean) => `<li>${shotOf(shown, k.style, "beside its name")}<b>${safe(k.style.name)}</b><div class="acts">${act("Show it again", "styles/show", { id: k.id }, { look: "tint", about: k.style.name })}${menuOf(k, used)}</div></li>`;

const copyName = (name: string, taken: string[]) => {
  for (let n = 1; ; n++) {
    const end = n === 1 ? " copy" : ` copy ${n}`, one = `${name.slice(0, LONGEST - end.length).trim()}${end}`;
    if (!taken.includes(one.toLowerCase())) return one;
  }
};
// Your own first, the newest at the front, then those that come with the app.
const own = (all: Kept[]) => [...all.filter((k) => k.own).reverse(), ...all.filter((k) => !k.own)];
const shelfPage = async (ctx: Ctx, half: Half, asked: string | null): Promise<StepPage> => {
  const { memory } = ctx, deck = half === "carousels", all = own(memory.styles().filter((k) => isDeck(k.style) === deck)), made = await postsMade(ctx), broken = made.filter((p) => p.broken);
  const shown = all.filter((k) => !k.hidden).map((k) => ({ k, posts: made.filter((p) => p.style === k.id), picture: pictureFor(ctx, k, made) })), hidden = all.filter((k) => k.hidden), one = broken.length === 1;
  const shelf = shown.length ? `<div class="shelf${deck ? " decks" : ""}" role="group" aria-label="${deck ? "Carousel" : "Video"} styles">${shown.map((s) => tile(s.k, s.picture)).join("")}</div>
<dialog class="popup" data-sheet="style">${shown.map((s) => about(s.k, s.picture, s.posts, shown.length > 1)).join("")}</dialog>` : hidden.length ? "<p>All styles are hidden. Show one to use it.</p>" : "";
  return { title: "Styles", body: `${stylesTop(half)}${broken.length ? note(`<span class="unread">The style of ${toPosts(broken)}</span> can’t be read, because ${one ? "its file was" : "their files were"} edited outside Jauntcut. Ask ${safe(ASSISTANT.name)} to remove ${one ? "it. The post then continues without it" : "them. The posts then continue without them"}.`, "warn") : ""}${deck ? waiting(memory) : waitingVideos(memory)}
${shelf}
${learnNew(half, !all.length)}
${hidden.length ? more(`Hidden styles (${hidden.length})`, `<ul class="rows hidden-styles">${hidden.map((k) => hiddenRow(k, pictureFor(ctx, k, made), made.some((p) => p.style === k.id))).join("")}</ul>`, !shown.length || hidden.some((k) => k.id === asked)) : ""}` };
};

// ---- another picture ----
const ownStyle = (ctx: Pick<Ctx, "memory">, id: string, why: string): Kept => {
  const k = theStyle(ctx, id);
  if (!k.own) throw new Refused(`“${k.style.name}” is a built-in style and ${why}`);
  return k;
};
const KEEPS_ITS = "keeps its picture. Make a copy and change that", NO_EDIT = "can’t be edited. Make a copy and edit that";
const picturePage = async (ctx: Ctx, id: string): Promise<StepPage> => {
  const k = ownStyle(ctx, id, KEEPS_ITS), s = k.style, now = pictureFor(ctx, k, await postsMade(ctx)), back = toStyle(id, isDeck(s));
  return { title: `Picture of ${s.name}`, body: `${crumb(back, "Styles")}<h1>Change the picture</h1><p class="lead">This picture stands for the style “${safe(s.name)}” on the Styles page. It is never used in a post.</p>
<div class="new-picture"><div>${shotOf(now, s)}<p class="fine soft">${safe(now.says)}</p></div><div><div class="drop" data-drop="styles/picture" data-with="${safe(JSON.stringify({ id }))}" data-most="${MOST_BYTES}"><label>${icon("upload")}<span><b>Drop a picture here, or</b> <span class="b q">Choose a file</span><small>${isDeck(s) ? "Upright pictures fit best, 4 to 5." : "Upright pictures fit best, 9 to 16."} The middle is shown.</small></span><input type="file" accept="image/*"></label><p role="status"></p></div>
<p class="soft">Jauntcut makes it smaller and keeps it on this Mac. The location and time saved in it are removed.</p><div class="acts">${thumbOf(ctx.root, id, "mine") ? act("Remove my picture", "styles/unpicture", { id }, { look: "tint", icon: "undo" }) : ""}${toLink(back, "Back to the style", { look: "tint" })}</div></div></div>` };
};

export const stylesStep: StepModule = {
  async page(ctx, { query }) {
    const id = query.get("change"), picture = query.get("picture");
    if (picture !== null) return picturePage(ctx, picture);
    if (id !== null) {
      const k = ownStyle(ctx, id, NO_EDIT);
      return { title: `Edit ${k.style.name}`, body: `${crumb(toStyle(id, isDeck(k.style)), "Styles")}<h1>Edit “${safe(k.style.name)}”</h1><p class="soft">Posts that already use this style do not change.</p>${group(`${styleFields(k.style, isDeck(k.style))}\n<div class="acts">${act("Save", "styles/change", { id })}${toLink(toStyle(id, isDeck(k.style)), "Cancel", { look: "tint" })}</div>`, `style-${id}`)}` };
    }
    return shelfPage(ctx, query.get("for") === "carousels" ? "carousels" : "videos", query.get("style"));
  },
  actions: {
    async use(ctx, b) {
      const what = text(b, "style");
      if (what.startsWith(SERIES)) return seriesStep.actions.use(ctx, b);
      if (theStyle(ctx, what).hidden) throw new Refused("This style is hidden. Show it again first");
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
      return { say: "Hidden. You find it at the end of this page" };
    },
    async show(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.hideStyle(k.id, false);
      return { go: HALF[isDeck(k.style) ? "carousels" : "videos"], say: `“${k.style.name}” is shown again` };
    },
    async copy(ctx, b) {
      const { id: from, style } = theStyle(ctx, text(b, "id")), name = copyName(style.name, ctx.memory.styles().map((s) => s.style.name.toLowerCase())), id = ctx.memory.addStyle({ ...style, name });
      copyThumb(ctx.root, from, id);
      return { go: `/styles?change=${id}` };
    },
    async change(ctx, b) {
      const k = theStyle(ctx, text(b, "id"));
      ctx.memory.changeStyle(k.id, styleIn(b, isDeck(k.style)));
      return { go: toStyle(k.id, isDeck(k.style)), say: "Saved" };
    },
    // Made smaller in the browser first, and again here: what is kept is never the file itself.
    async picture(ctx, b) {
      const k = ownStyle(ctx, text(b, "id"), KEEPS_ITS);
      await keepMine(ctx.root, k.id, Buffer.from(typeof b.jpeg === "string" ? b.jpeg : "", "base64"), isDeck(k.style) ? "carousel" : "video");
      return {};
    },
    async unpicture(ctx, b) {
      dropMine(ctx.root, ownStyle(ctx, text(b, "id"), KEEPS_ITS).id);
      return {};
    },
    async delete(ctx, b) {
      const id = text(b, "id"), deck = isDeck(theStyle(ctx, id).style), told = ctx.memory.series().filter((r) => r.style === id);
      if (told.length) throw new Refused(`The series ${told.map((r) => `“${r.name}”`).join(", ")} ${told.length === 1 ? "uses" : "use"} this style. Delete the series first, or hide the style`);
      ctx.memory.together(() => { ctx.memory.deleteStyle(id); dropThumb(ctx.root, id); }); // both or neither: a picture is never left without its style
      letGo(ctx, id);
      return { go: HALF[deck ? "carousels" : "videos"] };
    },
    // Where the buttons of a series led before it had its own page.
    start: seriesStep.actions.start, number: seriesStep.actions.number, end: seriesStep.actions.end,
  },
};
