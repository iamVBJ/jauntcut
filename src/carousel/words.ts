// What a slide says and has to show, shared by the drawing and the checks.
import type { Carousel, Slide } from "./schema";

export const VISA = /\b(e-?visas?|visas?|eta|passports?)\b/i;
const MONEY = /[$€£¥₹฿₫]|\b(rs|inr|usd|lkr|eur|gbp|thb|vnd|jpy|idr|myr|rupees?|dollars?|euros?|pounds?|baht|yen|dong|fares?|fees?)\b/i;
export const goesStale = (s: string) => VISA.test(s) || MONEY.test(s);

// Every place `part` is said in `whole`, as [start, end]. A number has to match whole: 250 is not
// said by 1,250, 2505 or 250.5.
export const spans = (whole: string, part: string) => {
  const found: [number, number][] = [];
  if (!part.trim()) return found;
  for (let i = whole.indexOf(part); i >= 0; i = whole.indexOf(part, i + 1)) {
    const end = i + part.length;
    const cut = (/^\d/.test(part) && /\d[.,:]?$/.test(whole.slice(0, i))) || (/\d$/.test(part) && /^[.,:]?\d/.test(whole.slice(end)));
    if (!cut) found.push([i, end]);
  }
  return found;
};

// What a slide has to show, and what it may.
export const pinsOf = (s: Slide) => [...(s.pins ?? []), ...(s.stops ?? [])];
export const mustShow = (s: Slide) => [...Object.values(s.words), ...(s.passport ? [s.passport] : []), ...pinsOf(s).flatMap((p) => (p.known ? [p.name, p.known] : [p.name])), ...(s.stops ?? []).flatMap((p) => p.way?.says ?? [])];
export const mayShow = (s: Slide) => (s.stops ?? []).flatMap((p) => [p.from, p.to]);

export const day = (s: string) => {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s) : NaN;
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === s ? at / 86_400_000 : undefined;
};
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

export const checkedLine = (c: Carousel, s: Slide): string | undefined => {
  const claims = mustShow(s).filter(goesStale);
  const days = c.facts.filter((f) => f.backs.some((b) => claims.some((t) => spans(t, b).length)) && day(f.checked)).map((f) => f.checked).sort();
  if (!days.length) return undefined;
  const [y, m, d] = days[0].split("-").map(Number);
  return `Checked ${d} ${MONTHS[m - 1]} ${y}`;
};

// ---- what the page says it drew ----
export type DrawnText = {
  text: string;
  boxes: { left: number; top: number; right: number; bottom: number }[]; // one a line, in slide pixels
  size: number; // of the letters, after any scaling
  loose?: boolean; // marked data-loose: decoration that may sit anywhere
  hidden?: boolean; // in the page, but can't be seen
  counting?: boolean; // marked data-counting: a number on its way to the real one
  // Each colour of letters in it: 0 to 255, and how solid from 0 to 1. Gone: faded out, or not said yet.
  inks?: { colour: [number, number, number, number]; gone?: boolean; size: number; boxes: DrawnText["boxes"] }[];
};
// `natural` is the file's own size; 0 when it did not load, or was drawn some other way than <Photo>.
export type DrawnPhoto = { src: string; width: number; height: number; natural: [number, number] };
export type Drawn = { texts: DrawnText[]; photos?: DrawnPhoto[] };
export const REPORT = "carousel slide measured "; // starts the line the page writes on its console
