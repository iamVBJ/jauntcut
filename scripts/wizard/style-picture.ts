// What a style looks like on a shelf. None is without a picture. The first there is of these:
//   your own picture · the newest post made in it · the collage of the post it was learned from · an example Jauntcut drew in it ·
//   the example that comes with the app (brand/styles) · a cover drawn from its own words.
// Where a picture is from is always said with it: `says`, and `credits` for the photos in an example.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { picturesOf } from "../app-data";
import { type AnyStyle, isDeck, type Kept } from "../styles";
import { FIRST } from "../styles-first";
import { asOf, thumbOf } from "./style-thumb";
import { link, safe } from "./ui";

export const EXAMPLES = join(__dirname, "../../brand/styles");
export type Credit = { title: string; by: string; licence: string; terms?: string; page: string; changed?: string };
const CREDITS = JSON.parse(readFileSync(join(EXAMPLES, "credits.json"), "utf8")) as Record<string, Credit[]>;
export const creditsOf = (id: string): Credit[] => (Object.hasOwn(CREDITS, id) ? CREDITS[id] : []);
export const creditsHtml = (all: Credit[]) => `<ul class="dash">${all.map((c) => `<li>${link(c.page, c.title)}, ${safe(c.by)}. ${c.terms ? link(c.terms, c.licence) : safe(c.licence)}${c.changed ? `, ${safe(c.changed)}` : ""}</li>`).join("")}</ul>`;
// The file of an example, only of a style that comes with the app.
export const exampleOf = (id: string): string | undefined => {
  const file = FIRST.some((f) => f.id === id) ? join(EXAMPLES, `${id}.jpg`) : undefined;
  return file && statSync(file, { throwIfNoEntry: false })?.isFile() ? file : undefined;
};

export type Shown = { from: "mine" | "post" | "collage" | "drawn" | "example" | "cover"; says: string; alt: string; src?: string; cover?: string; credits?: Credit[] };
export type Told = { slug: string; title: string }; // a post, and its title
export const pictureOf = (root: string, { id, style }: Pick<Kept, "id" | "style">, posts: Told[]): Shown => {
  const deck = isDeck(style), kind = deck ? "carousel" : "video", own = (which: "mine" | "drawn") => { const f = thumbOf(root, id, which); return f && `/styles/thumb/${id}/${which}?${Math.round(statSync(f).mtimeMs)}`; };
  const mine = own("mine"), drew = "An example Jauntcut drew in this style.";
  if (mine) return { from: "mine", src: mine, alt: "Your own picture", says: "Your own picture." };
  for (const { slug, title } of posts) {
    const p = picturesOf(root, slug, deck ? "carousel" : "story")[0];
    if (p) return { from: "post", src: `/picture/${slug}/${p.n}?${Math.round(p.made)}`, alt: `Picture from your ${kind} “${title}”`, says: `Picture from your ${kind} “${title}”.` };
  }
  if (thumbOf(root, id)) return { from: "collage", src: `/styles/thumb/${id}`, alt: "Pictures from the post this style was learned from", says: "Pictures from the post this style was learned from." };
  const drawn = own("drawn");
  if (drawn) return { from: "drawn", src: drawn, alt: "An example drawn in this style", says: drew };
  const as = asOf(root, id), of = as ?? id;
  if (exampleOf(of)) return { from: "example", src: `/styles/example/${of}`, alt: "An example drawn in this style", says: as ? `An example Jauntcut drew in the style “${FIRST.find((f) => f.id === as)!.style.name}”.` : drew, credits: creditsOf(of) };
  return { from: "cover", alt: "", says: `A cover made from the name of the style. Your first ${kind} in it will show here.`, cover: coverOf({ id, style }) };
};
// In the shape of a video or of a slide, whatever is in it. The name of the style stands beside it, so the picture itself is only looked at.
export const shotOf = (s: Shown, style: AnyStyle, more = "") =>
  s.cover ? s.cover : `<span class="face${isDeck(style) ? " deck" : ""}"><img src="${safe(s.src!)}" alt="${more ? "" : safe(s.alt)}" loading="lazy"></span>`;

// ---- the cover ----
// The name in large type, on a colour the style speaks of, and its story as a track: one bar for each step, as long as its words.
export const SIZES = [19, 16, 13.5, 11.5, 9.5, 8]; // of the letters, in hundredths of the width: .t0 to .t5 in look/css-styles.ts
const ROOM = 82, NARROW = /[iljtfrI.,:;'’|!()[\] -]/, WIDE = /[A-ZMWmw@%&—]/;
export const wideOf = (s: string) => [...s].reduce((n, c) => n + (NARROW.test(c) ? 0.36 : /[MWmw@%]/.test(c) ? 0.9 : WIDE.test(c) ? 0.72 : 0.6), 0);
const sizeFor = (name: string, tall: number) => {
  const words = name.split(/\s+/), at = SIZES.findIndex((s) => {
    let lines = 1, now = 0;
    for (const w of words) { const wide = wideOf(w) * s; if (wide > ROOM) return false; if (now && now + 0.3 * s + wide > ROOM) { lines++; now = wide; } else now += (now ? 0.3 * s : 0) + wide; }
    return lines * s * 1.14 <= tall;
  });
  return at < 0 ? SIZES.length - 1 : at;
};
const GROUNDS: [name: string, words: RegExp][] = [
  ["teal", /\b(teal|turquoise|sea|ocean|water)\b/i], ["red", /\b(red|orange|rust|brick)\b/i], ["night", /\b(dark|black|night|charcoal)\b/i], ["yellow", /\b(yellow|gold|golden|sun\w*)\b/i],
  ["green", /\b(green|forest|leaf|leaves)\b/i], ["blue", /\b(blue|sky)\b/i], ["brown", /\b(brown|sepia|wood\w*|earth\w*)\b/i], ["plum", /\b(purple|violet|plum|pink)\b/i],
];
const groundOf = (id: string, s: AnyStyle) => {
  const said = `${s.shown} ${s.holds} ${s.words.how}`, first = GROUNDS.flatMap(([name, w]) => { const at = said.search(w); return at < 0 ? [] : [{ name, at }]; }).sort((a, b) => a.at - b.at)[0];
  return first?.name ?? GROUNDS[([...id].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261) >>> 11) % GROUNDS.length][0];
};
export const coverOf = ({ id, style: s }: Pick<Kept, "id" | "style">): string => {
  const long = s.told.map((t) => Math.min(14, Math.max(3, t.split(/\s+/).length))), gap = 1.5, by = (100 - gap * (long.length - 1)) / long.reduce((a, b) => a + b, 0);
  let x = 0;
  const bars = long.map((n) => { const w = n * by, bar = `<rect x="${x.toFixed(2)}" y="0" width="${w.toFixed(2)}" height="5" rx="1"/>`; x += w + gap; return bar; }).join("");
  return `<span class="face cover${isDeck(s) ? " deck" : ""} g-${groundOf(id, s)} t${sizeFor(s.name, isDeck(s) ? 88 : 132)}" aria-hidden="true"><span>${safe(s.name)}</span><svg viewBox="0 0 100 5">${bars}</svg></span>`;
};
