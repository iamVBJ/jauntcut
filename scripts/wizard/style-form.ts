// A style as a person reads and changes it: the same fields for one of their own and for one that was just learned.
import { type AnyStyle, type Deck, isDeck, PICTURES, type Style } from "../styles";
import { type Body, Refused } from "./types";
import { choose, field, more, safe } from "./ui";

export const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const list = (items: string[]) => `<ul class="dash">${items.map((i) => `<li>${safe(i)}</li>`).join("")}</ul>`;
const range = ([a, b]: [number, number], what: string) => (a === b ? `${a} ${what}` : `${a} to ${b} ${what}`);
export const lengthOf = (s: AnyStyle) => (isDeck(s) ? range(s.slides, "slides") : range(s.seconds, "seconds"));
export const inWords = (s: AnyStyle) => `<dl class="facts"><dt>What holds it together</dt><dd>${safe(big(s.holds))}</dd><dt>How it is told</dt><dd><ol>${s.told.map((t) => `<li>${safe(big(t))}</li>`).join("")}</ol></dd>
<dt>Pictures</dt><dd>${safe(PICTURES[s.pictures])}. ${safe(s.shown)}</dd><dt>Words on the ${isDeck(s) ? "slides" : "screen"}</dt><dd>${isDeck(s) ? "" : s.words.size === "short" ? "A few at a time, as they are spoken, " : "Each line whole, "}${isDeck(s) ? (s.words.place === "fixed" ? "Always in one place" : "Where the picture leaves room") : s.words.place === "fixed" ? "always in one place" : "where the picture leaves room"}. ${safe(s.words.how)}</dd>
${isDeck(s) ? "" : `<dt>Movement</dt><dd>${safe(s.movement)}</dd>`}${s.avoid.length ? `<dt>What it never uses</dt><dd>${list(s.avoid)}</dd>` : ""}</dl>`;

// What stands in the fields. null: the pictures alone did not tell it, and it has to be filled in before it can be saved.
type Maybe<T> = { [K in keyof T]?: T[K] | null };
export type Fields = Omit<Maybe<Style>, "words"> & Pick<Maybe<Deck>, "slides"> & { words?: Maybe<Style["words"]> };
const NOT = "Could not tell. Fill it in";
export const styleFields = (s: Fields, deck: boolean, folded = false): string => {
  const w = s.words ?? {}, mark = (label: string, v: unknown) => (v === null ? `${label} (could not tell)` : label), hint = (v: unknown) => (v === null ? { hint: NOT } : {});
  const line = (name: string, label: string, v: string | null | undefined, rows?: number) => field(name, mark(label, v), { value: v ?? "", rows, ...hint(v) });
  const lines = (name: string, label: string, v: string[] | null | undefined, rows = 4) => field(name, mark(`${label}, one on each line`, v), { value: (v ?? []).join("\n"), rows, ...hint(v) });
  const pick = (name: string, label: string, of: { value: string; label: string; note?: string }[], v: string | null | undefined) => choose(name, of, v ?? undefined, mark(label, v));
  const [least, most] = (deck ? s.slides : s.seconds) ?? ["", ""], what = deck ? "Slides" : "Seconds";
  const first = `${line("name", "Name", s.name)}${line("says", "What it is, in one sentence", s.says)}${line("holds", "What holds it together", s.holds, 2)}${lines("told", "How it is told, step by step", s.told, 8)}
${pick("pictures", "Pictures", Object.entries(PICTURES).filter(([v]) => !deck || v !== "both").map(([value, label]) => ({ value, label })), s.pictures)}${line("shown", "What the pictures show", s.shown, 3)}`;
  const rest = `${deck ? "" : pick("size", "Words on the screen", [{ value: "whole", label: "Each line whole" }, { value: "short", label: "A few words at a time", note: "As they are spoken, and always in one place" }], w.size)}${pick("place", "Where the words stand", [{ value: "free", label: "Where the picture leaves room" }, { value: "fixed", label: "Always in one place" }], w.place)}${line("how", "How the words look", w.how, 2)}
${pick("tone", "Tone", [{ value: "serious", label: "Serious" }, { value: "playful", label: "Playful", note: "Never used for a subject somebody was hurt by" }], s.tone)}${deck ? "" : `${line("movement", "How things move", s.movement, 2)}
${pick("frame", "Steady frame", [{ value: "none", label: "No frame" }, { value: "series", label: "The name and number of its series", note: "With a line that shows how far the video is" }], s.frame)}`}
<div class="pair even">${field("least", `${what} at least`, { value: String(least) })}${field("most", `${what} at most`, { value: String(most) })}</div>${lines("good", "Good for", s.good)}${lines("never", "Never for", s.never)}${lines("avoid", "What it never uses", s.avoid)}`;
  return folded ? `${first}${more("Words, tone, length and what it is good for", rest, [w.size, w.place, w.how, s.tone, s.movement, s.frame, s.good, s.never, s.avoid].includes(null))}` : `${first}\n${rest}`;
};

export const said = (b: Body, name: string) => (typeof b[name] === "string" ? (b[name] as string).trim() : "");
const each = (b: Body, name: string) => said(b, name).split("\n").map((l) => l.replace(/^\s*[-•]\s+/, "").trim()).filter(Boolean);
export const whole = (b: Body, name: string) => (/^\d{1,4}$/.test(said(b, name)) ? Number(said(b, name)) : NaN);
// Whatever is wrong with it is said by the memory, which keeps no style that has a fault.
export const styleIn = (b: Body, deck: boolean): AnyStyle => {
  const length: [number, number] = [whole(b, "least"), whole(b, "most")];
  if (length.some(Number.isNaN)) throw new Refused(deck ? "Give the number of slides as two whole numbers" : "Give the length as two whole numbers of seconds");
  const both = { name: said(b, "name"), says: said(b, "says").replace(/\.$/, ""), holds: said(b, "holds"), told: each(b, "told"), shown: said(b, "shown"), tone: said(b, "tone") as Style["tone"] };
  const lists = { good: each(b, "good"), never: each(b, "never"), avoid: each(b, "avoid") }, place = said(b, "place") as Style["words"]["place"], how = said(b, "how");
  return deck ? { for: "carousel", ...both, pictures: said(b, "pictures") as Deck["pictures"], words: { place, how }, slides: length, ...lists }
    : { ...both, pictures: said(b, "pictures") as Style["pictures"], words: { size: said(b, "size") as Style["words"]["size"], place, how }, movement: said(b, "movement"), frame: said(b, "frame") as Style["frame"], seconds: length, ...lists };
};
