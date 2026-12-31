// What stands above both halves of the Styles page: how videos are told, and what carousels have in common.
export type Half = "videos" | "carousels";
export const HALF = { videos: "/styles", carousels: "/styles?for=carousels" } as const;
const NAME = { videos: "Videos", carousels: "Carousels" } as const;
const LEAD = {
  videos: "Ways to tell a video. Pick one for your next video, or let Jauntcut choose. Every post still gets pictures and colours of its own.",
  carousels: "Ways to tell a carousel. Pick one for your next carousel, or let Jauntcut choose. Every post still gets pictures and colours of its own.",
} as const;
export const stylesTop = (half: Half): string => `<div class="top"><p class="lead">${LEAD[half]}</p><a class="b" href="/styles/learn">Learn styles</a></div>
<nav class="tabs halves" aria-label="Styles for">${(Object.keys(HALF) as Half[]).map((h) => `<a href="${HALF[h]}"${h === half ? ' aria-current="true"' : ""}>${NAME[h]}</a>`).join("")}</nav>`;
