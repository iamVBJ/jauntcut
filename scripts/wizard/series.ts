// Series (/series): sets of videos with one name and one style, which Jauntcut numbers. What a series is kept as is in ../memory.ts.
// A post has its own copy of the name and number from the day it was started, so nothing done here changes one that is there.
import { icon } from "../look/icons";
import { isDeck, type Kept, type Row, SERIES } from "../styles";
import { type Made, postsMade, shownBy } from "./made";
import { said, whole } from "./style-form";
import { pictureOf, type Shown, shotOf } from "./style-picture";
import { CHOOSE, nextUses, toStyle } from "./styles-top";
import { type Ctx, number, Refused, type StepModule, text } from "./types";
import { act, empty, field, group, head, more, moreMenu, safe, toLink } from "./ui";

const POSTS = 6; // named in a row, the rest is folded

export const theStyle = ({ memory }: Pick<Ctx, "memory">, id: string): Kept => {
  const s = memory.style(id);
  if (!s) throw new Refused("This style was deleted. Reload the page");
  return s;
};
const theSeries = ({ memory }: Ctx, id: number): Row => {
  const r = memory.series().find((x) => x.id === id);
  if (!r) throw new Refused("This series was deleted. Reload the page");
  return r;
};
// Kept for the next outlines no longer, once it can't be chosen there.
export const letGo = ({ memory }: Ctx, what: string) => { if (memory.choices().style === what) memory.choose({ style: undefined }); };

type Told = { k?: Kept; shown?: Shown; posts: Made[] };
const toPosts = (posts: Made[]) => `<ul class="posts">${posts.map((p) => `<li><a href="/post/${safe(p.slug)}">${safe(p.title)}</a> <span class="soft">Number ${p.series!.number}</span></li>`).join("")}</ul>`;
// `main`: its button is the one that stands out. `open`: its number is being changed.
const one = (r: Row, { k, shown, posts }: Told, chosen: boolean, main: boolean, open: boolean) => {
  const about = r.name, n = posts.length, said = posts.slice(0, POSTS), rest = posts.slice(POSTS);
  const use = !k ? "" : chosen ? `<p class="used">${icon("tick")}<span>Your next video is number ${r.next} in this series</span></p>${toLink("/create", "Pick an idea", { look: "tint" })}${act(CHOOSE, "series/unuse", {}, { look: "text" })}` : act("Use for my next video", "series/use", { style: `${SERIES}${r.id}` }, { look: main ? "main" : "tint", icon: "tick", about });
  const menu = moreMenu(about, [{ label: "Change the number", icon: "edit", to: `/series?number=${r.id}` }, { label: "Delete the series", icon: "bin", bad: true, does: "series/end", given: { id: r.id }, ask: `Delete the series “${r.name}”? Posts you already made keep their name and number. You can’t undo this.` }]);
  return `<li id="series-${r.id}">${k && shown ? `<a href="${toStyle(k.id, false)}" aria-label="${safe(`See the style ${k.style.name}`)}">${shotOf(shown, k.style, "beside its name")}</a>` : `<span class="face none">${icon("warn")}</span>`}<div><h2>${safe(r.name)}</h2>
<p class="soft">${k ? `Style: ${safe(k.style.name)}` : "Its style was deleted, so you can’t make new videos in this series"}</p><p class="soft">${n ? `${n === 1 ? "1 video" : `${n} videos`}` : "No videos yet"}</p>${n ? toPosts(said) : ""}${rest.length ? more(`${rest.length} more`, toPosts(rest)) : ""}
${open ? group(`<div class="pair">${field("next", "Number of the next video", { value: String(r.next) })}${act("Save the number", "series/number", { id: r.id }, { look: "tint", about })}</div>`, `series-${r.id}`) : chosen && k ? "" : `<p class="next-is"><b>Next: number ${r.next}</b></p>`}
<div class="acts">${use}${menu}</div></div></li>`;
};
// The styles for a new series, as small pictures to choose from.
const looks = (all: { k: Kept; shown: Shown }[]) => `<fieldset class="looks"><legend>Style</legend><div>${all.map(({ k, shown }) => `<label><input type="radio" class="hid" name="style" value="${safe(k.id)}">${shotOf(shown, k.style, "beside its name")}<b>${safe(k.style.name)}</b></label>`).join("")}</div></fieldset>`;
export const seriesStep: StepModule = {
  async page(ctx, { query }) {
    const { memory } = ctx, rows = memory.series(), all = memory.styles().filter((k) => !isDeck(k.style)), made = await postsMade(ctx), chosen = memory.choices().style, open = query.get("number");
    const pictures = new Map(all.map((k) => [k.id, pictureOf(ctx.root, k, shownBy(k.id, made))]));
    const told = (r: Row): Told => ({ k: all.find((k) => k.id === r.style), shown: pictures.get(r.style), posts: made.filter((p) => p.series?.name === r.name).sort((a, b) => b.series!.number - a.series!.number) });
    const shown = all.filter((k) => !k.hidden).map((k) => ({ k, shown: pictures.get(k.id)! }));
    const form = group(`${field("name", "Series name", { hint: "Example: Lost at sea" })}${looks(shown)}<div class="acts">${act("Create the series", "series/start", {}, { look: rows.length ? "tint" : "main" })}</div>`, "series-new");
    return { title: "Series", body: `${head("Series", { lead: "A series is a set of videos with one name and one style, and Jauntcut numbers them for you." })}
<section id="series">${rows.length ? `<ul class="rows">${rows.map((r) => one(r, told(r), chosen === `${SERIES}${r.id}`, rows.length === 1, open === String(r.id))).join("")}</ul>` : shown.length ? "" : empty("No series yet", "Every series needs a style. Show or add one first.", toLink("/styles", "Go to Styles"))}
${!shown.length ? (rows.length ? `<p class="soft">Show or add a style first. Every series needs one.</p>` : "") : rows.length ? more("Create a series", form) : `<div class="first-series"><h2>Create your first series</h2>${form}</div>`}</section>` };
  },
  actions: {
    async use(ctx, b) {
      const what = text(b, "style");
      theStyle(ctx, theSeries(ctx, Number(what.slice(SERIES.length))).style);
      ctx.memory.choose({ style: what });
      return { say: nextUses(ctx.memory) };
    },
    async unuse(ctx) {
      ctx.memory.choose({ style: undefined });
      return { say: "Jauntcut chooses a style that fits each idea" };
    },
    async start(ctx, b) {
      const style = said(b, "style");
      if (!style) throw new Refused("Choose a style");
      ctx.memory.addSeries({ name: said(b, "name"), style });
      return { say: "The series is created" };
    },
    async number(ctx, b) {
      const next = whole(b, "next");
      ctx.memory.nextNumber(number(b, "id"), next);
      return { go: "/series", say: `The next video in this series is number ${next}` };
    },
    async end(ctx, b) {
      const id = number(b, "id");
      ctx.memory.deleteSeries(id);
      letGo(ctx, `${SERIES}${id}`);
      return {};
    },
  },
};
