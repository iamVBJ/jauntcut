// What a style asks of a design: the parts it needs besides the usual ones, what the assistant is told, and what is
// looked for in the code. It only ever adds: the checks of the pictures, the numbers and the room for words are the same
// with every style.
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Series } from "../../src/story/series";
import { ASSISTANT } from "../assistant";
import { type AnyStyle, isDeck, sayStyle } from "../styles";
import { EXTRA, type Extra } from "./design-check";
import type { Post } from "./look-keep";
import { textOfDesign } from "./look-photos";
import { styleOf } from "./style-keep";
import { Refused } from "./types";

// Real country borders, kept on this Mac: `npm run map` names the two files and where they come from.
const BORDERS = ["ne_10m_admin_0_countries_ind.geojson", "ne_10m_admin_0_disputed_areas.geojson"].map((f) => join(".cache", "borders", f));
export type Manner = { style?: AnyStyle; series?: Series; short: boolean; more: Extra[] };
const PLAIN: Manner = { short: false, more: [] };
// A design that uses such a part already, as one written by hand may, can go on using it.
export const mannerOf = (root: string, slug: string, p: Post): Manner => {
  const style = styleOf(root, slug)?.style;
  if (p.kind !== "story") return style ? { ...PLAIN, style } : PLAIN;
  if (style && isDeck(style)) throw new Refused(`The style of this post is for a carousel, and this is a video. Ask ${ASSISTANT.name} to remove it. The post then continues without it`);
  const { series } = p.it, short = style?.words.size === "short", has = textOfDesign(root, slug, "scenes.tsx") ?? "";
  const wants: Record<Extra, boolean> = { "story/steady": short || !!series, "story/paper": style?.tone === "playful", "story/borders": !!style && style.pictures !== "photos" && BORDERS.every((f) => existsSync(join(root, f))) };
  return { style, series, short, more: (Object.keys(EXTRA) as Extra[]).filter((m) => wants[m] || new RegExp(`from\\s*["']\\.\\./\\.\\./src/${m}["']`).test(has)) };
};
export const isFixed = (m: Manner) => m.style?.words.place === "fixed";

const bare = (code: string) => code.replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, "");
const uses = (code: string, part: string) => new RegExp(`<${part}\\b`).test(bare(code)) || new RegExp(`typeof ${part}\\b`).test(bare(code));
// What all of a design has to use, once it is all there.
export const mannerFaults = (m: Manner, design: string): string[] => [
  ...(m.short && !uses(design, "ShortWords") ? ["the style shows the captions a few words at a time: draw them with <ShortWords> of ../../src/story/steady"] : []),
  ...(m.series && !uses(design, "SeriesFrame") ? [`this video is number ${m.series.number} of a series: draw <SeriesFrame> of ../../src/story/steady in every scene`] : []),
];

// ---- what it is told ----
const COUNTRIES = `Countries: the shape of a country comes from ./borders.json alone, and is never drawn from memory. Give borders, the countries by their usual English names, together with the map box they are cut to. Then, in piece 0: import borders from "./borders.json", const shape = shapesOf(borders) of ../../src/story/borders, and <path d={shape("Chad", cam)} />. They follow India's official view of its borders, and the caption says so by itself. Drawing tells which areas on it are disputed. If the post is about one of those, a line has to show its name and that it is disputed, which is checked: where the approved words don't, say so with cannot_do.`;
export const mannerText = (m: Manner): string[] => (!m.style && !m.series ? [] : [[
  ...(m.style ? [`The style the person chose for this ${isDeck(m.style) ? "carousel" : "video"}\n<material about="the style">\n${sayStyle(m.style).replace(/<(\/?)material/gi, "‹$1material")}\n</material>
- Follow it in what the pictures are of, what holds them together${isDeck(m.style) ? "" : ", how they move"}, the tone and how the words stand. What it says of these comes before the usual taste above.
- It is a way of telling and no finished look. The colours, the shapes and what is seen come from this subject, so that two ${isDeck(m.style) ? "carousels" : "videos"} in this style are not taken for one another.
- What is checked, the rule on numbers and the room the words have are the same as ever, whatever the style says.${isDeck(m.style) ? "" : `${m.style.pictures === "photos" ? "" : `\n- ${m.more.includes("story/borders") ? COUNTRIES : "There are no country borders on this Mac: show a coast from ./map.json where a place is needed, and never draw the shape of a country from memory."}`}
- ${m.style.tone === "playful" ? "It is playful, so ../../src/story/paper has eyes, hands, strips, bubbles and a date card. Use them where they tell something. The fun is in the thing and never at somebody's cost." : "It is serious: nothing in it has a face that has none, and nothing is a joke."}`}`] : ["A series"]),
  m.series ? `- This video is number ${m.series.number} of the series ${JSON.stringify(m.series.name)}. Put <SeriesFrame> of ../../src/story/steady inside <Svg> in every scene, with the same look in each, as a part in piece 0. It writes the name, the number and how far the video is by itself: never type them. Its texts are at the very top and its line is at the lower end of the room for words, so the captions stay clear of both.`
    : m.style && !isDeck(m.style) && m.style.frame === "series" ? "- This video is in no series, so leave the frame with the name and number out, and draw nothing in its place." : "",
].filter(Boolean).join("\n")]);
export const WHOLE = "- Show each caption whole and as it is written, with <Words> and <Say> of the kit, large (64 to 104 px).";
const FEW = `- Show the captions with <ShortWords> of ../../src/story/steady, large (76 to 120 px), in one place through the whole video: one part in piece 0 that every scene uses. It takes the words and the times from the voice by itself, two to four words at a time, so never type a caption. keys are words of that scene's captions that stand out in keyLook, letter for letter. Over a picture give it a halo. Its y is the top, and it takes two rows at most.`;
export const wordsRule = (m: Manner) => (m.short ? FEW : WHOLE);
export const FIXED = "- The words stand in one place in every scene, at one size, as the style has it. Keep that place free in every picture. The pictures round it are never the same twice.";
export const BOTH = (drawing: string) => `Real photos and drawings
- A line with photo: true is shown with the real photo that is named for it, large, mostly filling the frame. The other lines are drawn. Where photos has none for such a line, that line is drawn too.
- Look at each with see_photos before you place anything. The words never sit on a face or on what the photo is about.
- Use each photo for the lines it is named for. Crop it so that its subject stays. It may never be enlarged beyond its own size: the post says beside each photo how much closer you may go. A thin line or a mark over a photo that explains it is fine.
- A picture that is not the thing itself, such as another kind or a later print, may only be shown where the words of the post allow it. If one doesn't fit what its words say, say so in note.
- A drawing shows what no photo can: how it works, how large, how fast, where. It has the same colours and the same light as the photos beside it, so that both belong to one video. Draw things as they are shaped, with depth, light and texture made from shapes. Flat clip art is not good enough.

${drawing}`;
