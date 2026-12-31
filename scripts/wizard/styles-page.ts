// The Styles page (/styles, and ?for=carousels): a shelf of pictures, and what is known of the style that is chosen on it. Which picture a style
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
import { CHOOSE, type Half, learnNew, nextUses, stylesTop, toStyle } from "./styles-top";
import { type Ctx, Refused, type StepModule, type StepPage, text } from "./types";
import { act, facts, group, link, more, moreMenu, note, panels, safe, split, toLink } from "./ui";

const LONGEST = 40, SHOWN = 3, POSTS = 4; // characters in a name, subjects and posts beside a style before the rest is folded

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
const about = (k: Kept, shown: Shown, posts: Made[], chosen: boolean) => {
  const { id, style: s } = k, kind = isDeck(s) ? "carousel" : "video", said = posts.slice(0, POSTS), rest = posts.slice(POSTS);
  const from = k.from?.url ? `<p class="fine soft">Learned from ${link(k.from.url, k.from.by ? `a post by ${k.from.by}` : "this post")}.</p>` : k.from?.by ? `<p class="fine soft">Learned from a post by ${safe(k.from.by)}.</p>` : "";
  const whole = `<div class="all-of-it">${inWords(s, SHOWN, !s.never.length)}${rest.length ? `<div><h3>More posts in this style</h3><p>${toPosts(rest)}</p></div>` : ""}${shown.credits?.length ? `<div><h3>In the picture</h3>${creditsHtml(shown.credits)}</div>` : ""}</div>`;
  return `<div class="about"><div><div class="whose">${shotOf(shown, s, "beside its name")}<div><p class="soft">Selected style</p><h2 class="s">${safe(s.name)}</h2></div></div><p>${safe(big(s.says))}.</p>${factsOf(s)}${said.length ? `<p>Used in ${toPosts(said)}${rest.length ? ` and ${rest.length} more` : ""}</p>` : ""}${from}<p class="fine soft">${safe(shown.says)}</p>
<div class="acts">${chosen ? `<p class="used">${icon("tick")}<span>Used for your next ${kind}</span></p>${toLink("/create", "Pick an idea", { look: "tint" })}${act(CHOOSE, "styles/unuse", {}, { look: "text" })}` : act(`Use for my next ${kind}`, "styles/use", { style: id }, { icon: "tick", about: s.name })}${menuOf(k, posts.length > 0)}</div></div>${forWhat("Good for", s.good, "tick")}${s.never.length ? forWhat("Not good for", s.never, "close") : `<div class="for"><h3>${same(isDeck(s))}</h3><p>${safe(big(s.holds))}</p></div>`}</div>${more("See all details", whole)}`;
};

// ---- the shelf ----
// The same buttons as picks() in ui.ts, as pictures. What is known of the chosen one is in the pane beside them, on a phone right below (look/client-shelf.ts).
const tile = (k: Kept, shown: Shown, on: boolean, next: boolean) =>
  `<button type="button" data-pick="style-${safe(k.id)}" data-key="style" data-of="${safe(k.id)}" aria-controls="style-${safe(k.id)}" aria-pressed="${on}"><span class="face-box">${shotOf(shown, k.style, "beside its name")}${next ? `<em>${icon("flag", "s")}Next ${isDeck(k.style) ? "carousel" : "video"}</em>` : ""}</span><b>${safe(k.style.name)}</b></button>`;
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
  const { memory } = ctx, deck = half === "carousels", all = own(memory.styles().filter((k) => isDeck(k.style) === deck)), made = await postsMade(ctx), next = memory.choices().style, broken = made.filter((p) => p.broken);
  const shown = all.filter((k) => !k.hidden).map((k) => ({ k, id: k.id, posts: made.filter((p) => p.style === k.id), picture: pictureFor(ctx, k, made) })), hidden = all.filter((k) => k.hidden), one = broken.length === 1;
  const on = (shown.find((s) => s.id === asked) ?? shown.find((s) => s.id === next) ?? shown[0])?.id;
  const shelf = shown.length ? `<div class="shelf${deck ? " decks" : ""}" id="style-list" data-picks="style" role="group" aria-label="${deck ? "Carousel" : "Video"} styles">${shown.map((s) => tile(s.k, s.picture, s.id === on, s.id === next)).join("")}</div>` : hidden.length ? "<p>All styles are hidden. Show one to use it.</p>" : "";
  const pane = shown.length ? `<div data-under="style">${panels("style", shown.map((s) => ({ key: s.id, html: about(s.k, s.picture, s.posts, s.id === next) })), on)}</div>` : "";
  const work = `${stylesTop(half, memory)}${broken.length ? note(`<span class="unread">The style of ${toPosts(broken)}</span> can’t be read, because ${one ? "its file was" : "their files were"} edited outside Jauntcut. Ask ${safe(ASSISTANT.name)} to remove ${one ? "it. The post then continues without it" : "them. The posts then continue without them"}.`, "warn") : ""}${deck ? waiting(memory) : waitingVideos(memory)}
${shelf}
${learnNew(half, !all.length)}
${hidden.length ? more(`Hidden styles (${hidden.length})`, `<ul class="rows hidden-styles">${hidden.map((k) => hiddenRow(k, pictureFor(ctx, k, made), made.some((p) => p.style === k.id))).join("")}</ul>`, !shown.length || hidden.some((k) => k.id === asked)) : ""}`;
  return { title: "Styles", body: pane ? split(work, pane, "The style you chose", "styles") : work };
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
  return { title: `Picture of ${s.name}`, body: `${crumb(back, "Styles")}<h1>Change the picture</h1><p class="lead">This picture stands for the style “${safe(s.name)}” on the shelf. It is never used in a post.</p>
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
      return { say: nextUses(ctx.memory) };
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
      ctx.memory.hideStyle(text(b, "id"), false);
      return {};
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
      const id = text(b, "id"), told = ctx.memory.series().filter((r) => r.style === id);
      if (told.length) throw new Refused(`The series ${told.map((r) => `“${r.name}”`).join(", ")} ${told.length === 1 ? "uses" : "use"} this style. Delete the series first, or hide the style`);
      ctx.memory.together(() => { ctx.memory.deleteStyle(id); dropThumb(ctx.root, id); }); // both or neither: a picture is never left without its style
      letGo(ctx, id);
      return {};
    },
    // Where the buttons of a series led before it had its own page.
    start: seriesStep.actions.start, number: seriesStep.actions.number, end: seriesStep.actions.end,
  },
};
