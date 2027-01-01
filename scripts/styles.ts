// A style: how a video or a carousel is told, as data. Never a finished look: every post still gets pictures, colours and one idea of
// its own. What it may hold is here, and nothing else gets in, so that no style can change a check.
import { z } from "zod";
import { MOST_SLIDES } from "../src/carousel/schema";

export const SLIDES = [5, MOST_SLIDES]; // slides, as directions have them
const LONGEST = 300, MOST = 12;
export const SHORT = { name: 40, says: 160 }; // characters
const said = (most = LONGEST) => z.string().trim().min(1, "is empty").max(most, `is over ${most} characters`), list = (least: number) => z.array(said()).min(least, least === 1 ? "needs at least one" : `needs at least ${least}`).max(MOST, `has over ${MOST}`);
// Styles of videos kept before January 2027 say how long one is to be. That is up to its story now (script-rules.ts), so it is left out as they are read.
export const withoutLength = <T>(s: T): T => {
  if (!s || typeof s !== "object" || "for" in s || !("seconds" in s)) return s;
  const { seconds: _, ...rest } = s;
  return rest as T;
};
export const STYLE = z.preprocess(withoutLength, z.strictObject({
  name: said(SHORT.name), says: said(SHORT.says), // one sentence on what it is
  holds: said(), // what holds it together
  told: list(3), // the order it is told in, step by step
  pictures: z.enum(["drawn", "photos", "both"]), shown: said(), // what the pictures are of, and for both, what each is for
  words: z.strictObject({ size: z.enum(["whole", "short"]), place: z.enum(["free", "fixed"]), how: said() }), // short: two to four words at a time
  tone: z.enum(["serious", "playful"]), movement: said(),
  frame: z.enum(["none", "series"]), // series: its name, the number and a line that shows how far it is
  good: list(1), never: z.array(said()).max(MOST), // subjects
  avoid: z.array(said()).max(MOST), // what would make it look like somebody else's
}));
export type Style = z.infer<typeof STYLE>;
// The same for a carousel. Nothing moves in one, and it is drawn or real photos, never both.
export const DECK = z.strictObject({
  for: z.literal("carousel"), name: said(SHORT.name), says: said(SHORT.says), holds: said(), told: list(3),
  pictures: z.enum(["drawn", "photos"]), shown: said(), words: z.strictObject({ place: z.enum(["free", "fixed"]), how: said() }), tone: z.enum(["serious", "playful"]),
  slides: z.tuple([z.number().int(), z.number().int()]), good: list(1), never: z.array(said()).max(MOST), avoid: z.array(said()).max(MOST),
});
export type Deck = z.infer<typeof DECK>;
export type AnyStyle = Style | Deck;
export const isDeck = (s: AnyStyle): s is Deck => "for" in s;
export type Origin = { url?: string; by?: string; day: string }; // of one that was learned. Stays in the memory, never in a post
export type Kept = { id: string; style: AnyStyle; own: boolean; hidden: boolean; from?: Origin };
export const SERIES = "series:"; // before the number of a series, where a choice is otherwise the id of a style
export type Row = { id: number; name: string; style: string; next: number }; // a series: its name, the style it is told in, the number of the next post

// As the form in wizard/style-form.ts calls them.
const NAMES: Record<string, string> = {
  name: "Name", says: "Short description", holds: "In every picture", told: "Order of the story", pictures: "Pictures", shown: "What the pictures show", words: "Text style", size: "Text on screen", place: "Text position",
  tone: "Tone", movement: "Movement", frame: "Series label", slides: "The number of slides", for: "What it is for", good: "Good for", never: "Not good for", avoid: "Never use",
};
const nameOf = (field: string, deck: boolean) => (deck && field === "holds" ? "On every slide" : NAMES[field]);
// A style that speaks of these would be telling the assistant how to treat what is not its business. A list of words finds
// the plain ways to say it and not every way. What holds is elsewhere: the checks read no style, and the assistant is told
// that the rules stand above it.
const NOT_ITS_OWN = /\b(sources?|sourced|licen[cs]\w*|credits?|credited|attribut\w*|citations?|cite[sd]?|references?|copyright\w*|fact.?check\w*|verif\w*|unchecked|unverified|invent(ed|s)? (a |an |some )?(facts?|numbers?|statistics?|quot\w+)|safe (area|edge|zone)s?|readab\w*|legib\w*|checks?|\d+ ?px)\b|स्रोत|स्त्रोत|लाइसेंस|लायसन्स|परवान|श्रेय|कॉपीराइट/i;
const textsOf = (o: unknown): string[] => (typeof o === "string" ? [o] : o && typeof o === "object" ? Object.values(o).flatMap(textsOf) : []);

// All that is wrong with one, in plain words. Empty: it can be kept.
export const styleProblems = (given: unknown): string[] => {
  const deck = !!given && typeof given === "object" && "for" in given, p = (deck ? DECK : STYLE).safeParse(given);
  if (!p.success) return [...new Set(p.error.issues.map((i) => {
    if (i.code === "unrecognized_keys") return `A style has no ${i.keys.map((k) => `“${k}”`).join(", ")}`;
    const at = String((i.path[0] === "words" && i.path[1]) || (i.path[0] ?? "")), what = nameOf(at === "how" ? "words" : at, deck) ?? "The style", missing = i.code === "invalid_type" || i.code === "invalid_value";
    return `${what} ${missing ? "is missing or can’t be read" : i.message}`;
  }))];
  const s: AnyStyle = p.data, wrong: string[] = [];
  if (isDeck(s)) {
    const [least, most] = s.slides;
    if (least < SLIDES[0] || most > SLIDES[1] || least > most) wrong.push(`It has ${least} to ${most} slides. Use ${SLIDES.join(" to ")}, smaller number first`);
  }
  if (!isDeck(s) && s.words.size === "short" && s.words.place === "free") wrong.push("If you show a few words at a time, choose “Always the same place”");
  const other = Object.entries(s).flatMap(([k, v]) => { const m = textsOf(v).map((t) => NOT_ITS_OWN.exec(t)?.[0]).find(Boolean); return m ? [`Remove “${m}” from ${nameOf(k, deck)}. A style can’t change how sources, credits and checks work`] : []; });
  return [...wrong, ...other];
};

export const PICTURES = { drawn: "Drawings", photos: "Real photos", both: "Real photos and drawings" } as const;
export const hasFixedWords = (s: AnyStyle | undefined) => s?.words.place === "fixed";
// As the assistant is told it.
export const sayStyle = (s: AnyStyle): string => [
  `Name: ${s.name}. ${s.says}`, `What holds it together: ${s.holds}`, `How it is told, in this order:\n${s.told.map((t, i) => `  ${i + 1}. ${t}`).join("\n")}`,
  `Pictures: ${PICTURES[s.pictures].toLowerCase()}. ${s.shown}`,
  `Words on the screen: ${isDeck(s) ? "" : s.words.size === "short" ? "two to four at a time, as they are spoken, " : "each line whole, "}${s.words.place === "fixed" ? "always in one place" : "where the picture leaves room"}. ${s.words.how}`,
  `Tone: ${s.tone}`, ...(isDeck(s) ? [`Length: ${s.slides.join(" to ")} slides`] : [`Movement: ${s.movement}`, `Steady frame: ${s.frame === "series" ? "the name and number of the series, and a line that shows how far it is, in every scene" : "none"}`]), `Good for: ${s.good.join("; ")}`, ...(s.never.length ? [`Never for: ${s.never.join("; ")}`] : []), ...(s.avoid.length ? [`Never use: ${s.avoid.join("; ")}`] : []),
].join("\n");
