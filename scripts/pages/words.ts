// How the pages of posts say things: what a post is, how it stands, a day, and a button that copies words.
import { icon, type IconName } from "../look/icons";
import { safe } from "../post-page";
import { LATER } from "../later";
import { shownPlace } from "../result-rules";
import { inPlain } from "../wizard/stands";

export const KIND = { story: "Video", carousel: "Carousel", reel: "Reel" } as const;
export const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// How a post stands, as the page says it. On the left the line that next-step.ts makes, which commands read too, so it is
// changed only here, for showing. One that is not known is shown as it is.
const FILES: Record<string, string> = { "story.ts": "its text", "carousel.ts": "its text", "scenes.tsx": "its design", "slides.tsx": "its design", "photos.json": "its photos", "map.json": "its map", "voice.json": "its voice", "sound.json": "its background sounds", "reel.ts": "its clips", "layout.json": "its layout", "music.json": "its song", "voice.mp3": "its recording" };
const WITH_VIEWS = "Posted. Results added for";
const things = (n: string) => `${n} thing${n === "1" ? "" : "s"} to fix in the text`;
const STANDS: [RegExp, string | ((...m: string[]) => string)][] = [
  [/^only footage, .*$/, "Only clips so far"], [/^an empty folder$/, "Nothing here yet"], [/^posted, results noted for (.*)$/, (_, places) => `${WITH_VIEWS} ${places.replace(/[^,]+/g, (p) => p.replace(p.trim(), shownPlace(p.trim())))}`], [/^posted on .*$/, (all) => all.replace(/\bon (instagram|youtube)\b/gi, (_, p: string) => `on ${shownPlace(p)}`)], [/^it needs its map$/, "The map is missing"],
  [/^started, no (?:slides|lines) written yet$/, "No text yet"], [/^(\d+) problems? in the (?:words|script)$/, (_, n) => things(n)], [/^the (?:words are|script is) ready$/, "Text ready, no design yet"],
  [/^designed, not looked at yet$/, "Design ready to check"], [/^drawn, not exported yet$/, "Design ready, slides not made yet"], [/^its stills have not passed since it last changed$/, "The automatic check of the pictures is not done yet"], [/^designed, no stills yet$/, "Design ready, no pictures yet"],
  [/^its stills passed, with estimated times$/, "Pictures ready, no recording yet"], [/^its stills passed, and its voice is for other words or another speaker$/, "Pictures ready, the recording is not of this text or voice"], [/^its voice is recorded, so the times have changed$/, "Recording ready, the pictures need the automatic check"],
  [/^the sounds it asks for are not mixed for it as it is$/, "Background sounds not added yet"], [/^ready for its video$/, "Ready to make the video"], [/^its clips are chosen$/, "Clips chosen"], [/^started, no footage yet$/, "No clips yet"],
  [/^its footage is there, (\d+) files?$/, (_, n) => `${n} clip${n === "1" ? "" : "s"} added`], [/^its footage is prepared$/, "Clips ready to review"], [/^(.*) changed after the slides were exported$/, "Out of date: $1 changed after the slides were made"], [/^(.*) changed after the video was made$/, "Out of date: $1 changed after the video was made"],
  [/^its video has not passed its last check$/, "The finished video has not passed the automatic check"], [/^its video is made, and it has no caption yet$/, "Video ready, caption missing"], [/^can't be packed: (.*?)(, and \d+ more problems?)?$/s, (_, why, more = "") => `Not ready to post: ${inPlain(why)}${more}`],
  [/^ready to pack for posting by hand$/, "Ready to post"], [/^packed, and not noted as posted$/, "All files are in one folder"], [/^can't be read: /, "This post can’t be read: "],
];
// `views`: whether it says that they were added (later.ts).
export const plainly = (stage: string, views = LATER.views) => big(STANDS.reduce((s, [from, to]) => s.replace(from, to as string), stage.replace(/\b(?:topics|public)\/[a-z0-9-]+\/([a-z]+\.[a-z0-9]+)/g, (all, f: string) => FILES[f] ?? all)).replace(WITH_VIEWS, views ? WITH_VIEWS : "Posted on"));
export const date = (d: string, how: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...how, timeZone: "UTC" });
export const link = (url: string, text: string) => (/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${safe(text)}</a>` : safe(text));
// `about`: what is copied, where several buttons on a page have one label.
export const copy = (label: string, words: string, { quiet = false, about, icon: name }: { quiet?: boolean; about?: string; icon?: IconName } = {}) => `<button type="button" class="b${quiet ? " q" : ""}" data-copy="${safe(words)}"${about ? ` aria-label="${safe(`${label}: ${about}`)}"` : ""}>${name ? `${icon(name)}<span>${safe(label)}</span>` : safe(label)}</button>`;
// The page in the folder of a finished post that goes through posting it. It opens beside this one, because nothing on it leads back.
export const howTo = (slug: string, look: "main" | "text" = "text") => `<a class="b${look === "main" ? "" : " q text"}" href="/steps/${safe(slug)}" target="_blank">${icon("open")}<span>How to post it</span></a>`;
// Long words that are copied more than read: their start, and all of them in what opens.
const LONG = 260;
export const shortened = (words: string, what: string, lang?: string) => {
  const box = (html: string, as = "panel") => `<div class="${as}"${lang ? ` lang="${safe(lang)}"` : ""}>${html}</div>`;
  if (words.length <= LONG * 1.5) return box(safe(words));
  const start = words.slice(0, LONG), end = Math.max(start.lastIndexOf(" "), start.lastIndexOf("\n"));
  return `<div class="cut">${box(`<p class="cap">${safe(start.slice(0, end > 0 ? end : LONG).trimEnd())} …</p>`)}<details class="more"><summary>Show ${safe(what)}</summary>${box(safe(words))}</details></div>`;
};
