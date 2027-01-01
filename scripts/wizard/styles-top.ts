// What both halves of the Styles page have: its name and the way to the other half, and the button that leads to a new style. Where the idea for that post is chosen, a line says the style it will have (startsWith).
import { icon } from "../look/icons";
import type { Memory } from "../memory";
import { isDeck, SERIES } from "../styles";
import { FROM, LEARN_FROM } from "./learn-files";
import type { Kind } from "./style-thumb";
import { act, head, safe, segments, toLink } from "./ui";

export type Half = "videos" | "carousels";
export const HALF = { videos: "/styles", carousels: "/styles?for=carousels" } as const;
export const LEARNED = "/styles/learned"; // what carousels have in common
const LEAD = {
  videos: "A style is how a video tells its story. Jauntcut picks one that fits, unless you choose one here.",
  carousels: "A style is how a carousel tells its story. Jauntcut picks one that fits, unless you choose one here.",
} as const;
// Starts a post in a series: it is kept, and the page where its idea is chosen opens. Of a style this is in its menu.
export const create = (as: Kind, does: "series/use", style: string, about: string, look: "main" | "tint" = "main") => act(`Create ${as}`, does, { style }, { look, icon: "plus", about });
// A style, at its own row. It is named twice: one that is archived is in a list that only opens when it is asked for.
export const toStyle = (id: string, deck: boolean) => `/styles?${deck ? "for=carousels&" : ""}style=${encodeURIComponent(id)}#style-${encodeURIComponent(id)}`;
// On the page of the ideas: what the next post will be told in, and the way out of it. It is for one post, whichever way that is started.
// `again`: for a post that is there, which keeps its number if it is in that series already.
export const startsWith = (memory: Memory, again = false): string => {
  const { style } = memory.choices(), r = memory.series().find((x) => `${SERIES}${x.id}` === style), s = memory.styles().find((k) => k.id === style)?.style;
  const what = r ? `Series: ${r.name}${again ? "" : `, video ${r.next}`}` : s && `Style: ${s.name}`;
  return what ? `<div class="note in-style">${icon(r ? "series" : "styles")}<b>${safe(what)}</b>${act("Remove", "styles/unuse", {}, { look: "text", about: r?.name ?? s?.name })}</div>` : "";
};
// The two ways to a new style, where it is not known which.
export const LEARNS = () => `<div class="acts">${(["video", "carousel"] as const).map((k) => toLink(FROM[k], LEARN_FROM[k], { look: "tint", icon: k })).join("")}</div>`;
const WHAT = (as: Kind) => `Paste the link of a ${as} you like. Jauntcut learns how it tells its story, not its pictures or words.`;
// The way to a new style of this half stands at the bottom right, as Next does on other pages. While there is none yet it is in the middle.
const learns = (half: Half) => `<div class="acts">${toLink(FROM[half === "videos" ? "video" : "carousel"], "Learn a style", { look: "main", icon: "link" })}</div>`;
export const learnBar = (half: Half): string => `<div class="bar lone">${learns(half)}</div>`;
export const noStyles = (half: Half): string => `<div class="empty"><h2>No ${half === "videos" ? "video" : "carousel"} styles yet</h2><p>${WHAT(half === "videos" ? "video" : "carousel")}</p>${learns(half)}</div>`;
export const seenIn = (half: Half): string => (half === "carousels" ? `<p><a class="next" href="${LEARNED}">See what Jauntcut has learned from carousels</a></p>` : "");
export const stylesTop = (half: Half): string => head("Styles", { lead: LEAD[half], right: segments("Styles for", [{ to: HALF.videos, label: "Videos", icon: "video", on: half === "videos" }, { to: HALF.carousels, label: "Carousels", icon: "carousel", on: half === "carousels" }]) });
