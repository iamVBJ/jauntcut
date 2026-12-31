// What stands above both halves of the Styles page: its name, the two halves, and what is chosen for the next post where the shelf
// below can't show it.
import type { Memory } from "../memory";
import { isDeck, SERIES } from "../styles";
import { FROM, LEARN_FROM } from "./learn-files";
import type { Kind } from "./style-thumb";
import { act, head, safe, segments, toLink } from "./ui";

export type Half = "videos" | "carousels";
export const HALF = { videos: "/styles", carousels: "/styles?for=carousels" } as const;
export const LEARNED = "/styles/learned"; // what carousels have in common
const LEAD = {
  videos: "A style decides how a video tells its story. Jauntcut chooses one that fits each idea, unless you choose one here. Every video still gets its own pictures and colours.",
  carousels: "A style decides how a carousel tells its story. Jauntcut chooses one that fits each idea, unless you choose one here. Every carousel still gets its own pictures and colours.",
} as const;
export const CHOOSE = "Let Jauntcut choose";
// Where a style stands on the shelf, chosen.
export const toStyle = (id: string, deck: boolean) => `/styles?${deck ? "for=carousels&" : ""}style=${encodeURIComponent(id)}`;
// What the next post will use, once a style or a series is chosen.
export const nextUses = (memory: Memory): string | undefined => {
  const { style } = memory.choices(), r = memory.series().find((x) => `${SERIES}${x.id}` === style), s = memory.styles().find((k) => k.id === style)?.style;
  return r ? `Your next video is number ${r.next} in the series “${r.name}”` : s && `Your next ${isDeck(s) ? "carousel" : "video"} uses the style “${s.name}”`;
};
// Only for a series, or a style of the other half: one of this half has its mark on the shelf.
const nextLine = (half: Half, memory: Memory) => {
  const { style } = memory.choices(), s = memory.styles().find((k) => k.id === style), here = s && !s.hidden && isDeck(s.style) === (half === "carousels"), says = here ? undefined : nextUses(memory);
  return says ? `<div class="note"><div class="acts"><span>${safe(says)}.</span>${act(CHOOSE, "styles/unuse", {}, { look: "text" })}</div></div>` : "";
};
// The two ways to a new style, where it is not known which.
export const LEARNS = () => `<div class="acts">${(["video", "carousel"] as const).map((k) => toLink(FROM[k], LEARN_FROM[k], { look: "tint", icon: k })).join("")}</div>`;
const WHAT = (as: Kind) => `Paste the link of a ${as} you like. Jauntcut learns how it tells its story, not its pictures or words.`;
// The way to a new style of this half. `none`: there is not one yet, so it is what the page is for.
export const learnNew = (half: Half, none: boolean): string => {
  const as = half === "videos" ? "video" : "carousel", seen = half === "carousels" ? `<p><a class="next" href="${LEARNED}">See what Jauntcut has learned from carousels</a></p>` : "";
  return none ? `<div class="empty"><h2>No ${as} styles yet</h2><p>${WHAT(as)}</p><div class="acts">${toLink(FROM[as], LEARN_FROM[as], { icon: as })}</div></div>${seen}`
    : `<section class="learn-new"><h2>Learn a new style</h2><p>${WHAT(as)}</p><div class="acts">${toLink(FROM[as], LEARN_FROM[as], { look: "tint", icon: as })}</div>${seen}</section>`;
};
export const stylesTop = (half: Half, memory: Memory): string => `${head("Styles", { lead: LEAD[half], right: segments("Styles for", [{ to: HALF.videos, label: "Videos", icon: "video", on: half === "videos" }, { to: HALF.carousels, label: "Carousels", icon: "carousel", on: half === "carousels" }]) })}${nextLine(half, memory)}`;
