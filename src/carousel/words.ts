// What a slide says and has to show, shared by the drawing and the checks.
import { checkedOn } from "../language";
import type { Carousel, Slide } from "./schema";

// Hindi and Marathi add endings to a word, so only its start has to be one.
const START = "(?<![\\p{L}\\p{M}])", END = "(?![\\p{L}\\p{M}])", DOT = "\\u093c?"; // DOT: the one under a letter, often left out
// Words that only begin like one of these are left out: वीजेचा is "of electricity", फीसदी percent, यूरोप Europe,
// पौंडिचेरी a town, and किरायेदार and भाडेकरू a tenant.
export const VISA = new RegExp(`\\b(e-?visas?|visas?|eta|passports?)\\b|${START}(?:ई-?)?(?:वीज़(?:[ाे]|ों)|वीजा(?!ं)|वीज(?:े|ों)${END}|व्हिसा|पासपोर्ट|पारपत्र)`, "iu");
const MONEY = new RegExp(`[$€£¥₹฿₫]|(?<![a-z])(rs|rm|inr|usd|lkr|eur|gbp|thb|vnd|jpy|idr|myr|rupees?|dollars?|euros?|pounds?|baht|yen|dong|ringgit|fares?|fees?)(?![a-z])|${START}(?:(?:रु|रू)${END}|फ${DOT}ी${END}(?! सद)|रुप[एयै]|रूप[एय]ै?|डॉलर|(?:यू|यु)रो(?!प(?!ेक्षा|र्यंत|ैकी))|पाउंड|पौंड(?!िचे)|किरा[यए](?!ा?े?दार)|भाड${DOT}(?:े(?!कर)|[ा्])|शुल्क|फ${DOT}ीस(?!द))`, "iu");
export const goesStale = (s: string) => VISA.test(s) || MONEY.test(s);

// Every place `part` is said in `whole`, as [start, end]. A number has to match whole: 250 is not
// said by 1,250, 2505 or 250.5.
export const spans = (whole: string, part: string) => {
  const found: [number, number][] = [];
  if (!part.trim()) return found;
  for (let i = whole.indexOf(part); i >= 0; i = whole.indexOf(part, i + 1)) {
    const end = i + part.length;
    const cut = (/^\p{Nd}/u.test(part) && /\p{Nd}[.,:]?$/u.test(whole.slice(0, i))) || (/\p{Nd}$/u.test(part) && /^[.,:]?\p{Nd}/u.test(whole.slice(end)));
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

export const checkedLine = (c: Carousel, s: Slide): string | undefined => {
  const claims = mustShow(s).filter(goesStale);
  const days = c.facts.filter((f) => f.backs.some((b) => claims.some((t) => spans(t, b).length)) && day(f.checked)).map((f) => f.checked).sort();
  return days.length ? checkedOn(days[0], c.language) : undefined;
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
export type Drawn = { texts: DrawnText[]; photos?: DrawnPhoto[]; letters?: string[] }; // letters: what is wrong with how Hindi or Marathi is set
export const REPORT = "carousel slide measured "; // starts the line the page writes on its console
