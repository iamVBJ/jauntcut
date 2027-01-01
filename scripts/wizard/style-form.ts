// A style as a person reads and changes it: the same fields for one of their own and for one that was just learned.
import { ASSISTANT } from "../assistant";
import { type AnyStyle, type Deck, isDeck, PICTURES, SHORT, type Style } from "../styles";
import { type Body, Refused } from "./types";
import { choose, field, more, safe, type Word } from "./ui";

export const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (items: string[]) => `<ul class="dash">${items.map((i) => `<li>${safe(i)}</li>`).join("")}</ul>`;
const sayWords = (s: AnyStyle) => [isDeck(s) ? "" : s.words.size === "short" ? "a few words at a time, following the voice" : "the whole line at once", s.words.place === "fixed" ? "always in the same place" : "where there is space"].filter(Boolean).join(", ");
export const same = (deck: boolean) => (deck ? "On every slide" : "In every picture");
// The whole style, folded on its card. `shown`: how many of what it is good for stand there already. All of them are here only where there are more.
export const inWords = (s: AnyStyle, shown: number) => {
  const one = (label: string, html: string) => `<div><dt>${label}</dt><dd>${html}</dd></div>`;
  return `<div><h3>Order of the story</h3><ol class="order">${s.told.map((t) => `<li>${safe(big(t))}</li>`).join("")}</ol></div><dl class="dts">${one("Pictures", `${safe(PICTURES[s.pictures])}. ${safe(s.shown)}`)}
${one(isDeck(s) ? "Text on the slides" : "Text on screen", `${big(sayWords(s))}. ${safe(s.words.how)}`)}${isDeck(s) ? "" : one("Movement", safe(s.movement))}${s.avoid.length ? one("Never use", list(s.avoid.map(big))) : ""}${s.good.length > shown ? one("Good for", list(s.good.map(big))) : ""}${s.never.length ? one("Not good for", list(s.never.map(big))) : ""}</dl>`;
};

// What stands in the fields. null: the pictures alone did not tell it, and it has to be filled in before it can be saved.
type Maybe<T> = { [K in keyof T]?: T[K] | null };
export type Fields = Omit<Maybe<Style>, "words"> & Pick<Maybe<Deck>, "slides"> & { words?: Maybe<Style["words"]> };
const NOT = `${ASSISTANT.name} could not tell. Please fill this in`;
// Name and description, asked for by the button that saves a style.
export const POST = { name: 100, says: 160 }; // a post can have a longer name than a style
export const nameWords = (name?: string | null, says?: string | null, most = SHORT): Word[] => [
  { name: "name", label: "Name", value: name ?? "", most: most.name, ...(name === null ? { hint: NOT } : {}) },
  { name: "says", label: "Short description", value: says ?? "", most: most.says, rows: 2, ...(says === null ? { hint: NOT } : {}) },
];
// `named`: its name and description are asked for when it is saved, so they are not here.
export const styleFields = (s: Fields, deck: boolean, folded = false, named = false): string => {
  const w = s.words ?? {}, mark = (label: string, v: unknown) => (v === null ? `${label} (please fill in)` : label), hint = (v: unknown) => (v === null ? { hint: NOT } : {});
  const line = (name: string, label: string, v: string | null | undefined, rows?: number) => field(name, mark(label, v), { value: v ?? "", rows, ...hint(v) });
  const lines = (name: string, label: string, v: string[] | null | undefined, rows = 4) => field(name, mark(`${label} (one per line)`, v), { value: (v ?? []).join("\n"), rows, ...hint(v) });
  const pick = (name: string, label: string, of: { value: string; label: string; note?: string }[], v: string | null | undefined) => choose(name, of, v ?? undefined, mark(label, v));
  const [least, most] = s.slides ?? ["", ""];
  const first = `${named ? "" : `${line("name", "Name", s.name)}${line("says", "Short description", s.says, 2)}`}${line("holds", same(deck), s.holds, 2)}${lines("told", "Order of the story", s.told, 8)}
${pick("pictures", "Pictures", Object.entries(PICTURES).filter(([v]) => !deck || v !== "both").map(([value, label]) => ({ value, label })), s.pictures)}${line("shown", "What the pictures show", s.shown, 3)}`;
  const rest = `${deck ? "" : pick("size", "Text on screen", [{ value: "whole", label: "The whole line at once" }, { value: "short", label: "A few words at a time", note: "They follow the voice and stay in one place" }], w.size)}${pick("place", "Text position", [{ value: "free", label: "Where there is space" }, { value: "fixed", label: "Always the same place" }], w.place)}${line("how", "Text style", w.how, 2)}
${pick("tone", "Tone", [{ value: "serious", label: "Serious" }, { value: "playful", label: "Playful", note: "Not used for subjects where people were hurt" }], s.tone)}${deck ? "" : `${line("movement", "Movement", s.movement, 2)}
${pick("frame", "Series label", [{ value: "none", label: "None" }, { value: "series", label: "Series name and number", note: "With a progress line" }], s.frame)}`}
${deck ? `<div class="pair even">${field("least", "Fewest slides", { value: String(least) })}${field("most", "Most slides", { value: String(most) })}</div>` : ""}${lines("good", "Good for", s.good)}${lines("never", "Not good for", s.never)}${lines("avoid", "Never use", s.avoid)}`;
  return folded ? `${first}${more(`More: text, tone, ${deck ? "slides" : "movement"} and subjects`, rest, [w.size, w.place, w.how, s.tone, s.movement, s.frame, s.good, s.never, s.avoid].includes(null))}` : `${first}\n${rest}`;
};

export const said = (b: Body, name: string) => (typeof b[name] === "string" ? (b[name] as string).trim() : "");
const each = (b: Body, name: string) => said(b, name).split("\n").map((l) => l.replace(/^\s*[-•]\s+/, "").trim()).filter(Boolean);
export const namedIn = (b: Body) => ({ name: said(b, "name"), says: said(b, "says").replace(/\.$/, "") });
export const whole = (b: Body, name: string) => (/^\d{1,4}$/.test(said(b, name)) ? Number(said(b, name)) : NaN);
// Whatever is wrong with it is said by the memory, which keeps no style that has a fault.
export const styleIn = (b: Body, deck: boolean): AnyStyle => {
  const slides: [number, number] = [whole(b, "least"), whole(b, "most")];
  if (deck && slides.some(Number.isNaN)) throw new Refused("Enter whole numbers for the fewest and most slides");
  const both = { ...namedIn(b), holds: said(b, "holds"), told: each(b, "told"), shown: said(b, "shown"), tone: said(b, "tone") as Style["tone"] };
  const lists = { good: each(b, "good"), never: each(b, "never"), avoid: each(b, "avoid") }, place = said(b, "place") as Style["words"]["place"], how = said(b, "how");
  return deck ? { for: "carousel", ...both, pictures: said(b, "pictures") as Deck["pictures"], words: { place, how }, slides, ...lists }
    : { ...both, pictures: said(b, "pictures") as Style["pictures"], words: { size: said(b, "size") as Style["words"]["size"], place, how }, movement: said(b, "movement"), frame: said(b, "frame") as Style["frame"], ...lists };
};
