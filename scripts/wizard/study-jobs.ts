// Answers for one carousel: how it is told, as notes and as a style that can be used again, and yes, no or can't tell for each pattern of its shelf. It sees the slides
// and nothing else of the post. Its conversation is not kept, as the slides would lie in it. The counting is not its task.
import { z } from "zod";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { ASSISTANT } from "../assistant";
import { type Memory, sameWords } from "../memory";
import { isShelf, type Pattern, SAID, SHELVES, type Shelf, type Studied } from "../study-rules";
import { type Deck, SLIDES, styleProblems } from "../styles";
import { material } from "./idea-prompts";
import { HOW_TO_TELL, STRANGERS, TAUGHT } from "./learn-jobs";
import { isDraft, LEAST_SLIDES, slidesOf } from "./study-files";
import { type JobKind, type JobRecord, Refused, tool, type ToolReply } from "./types";

const AT_ONCE = 10, FRESH = 2;
const words = (most: number) => z.string().trim().min(1).max(most);
const NOTED = z.strictObject({
  promise: words(300).describe("what the first slide promises, or leaves unfinished"), second: words(300).describe("what the second slide gives straight away"),
  rule: words(300).describe("the rule that holds the slides together, or that there is none"), gives: z.array(words(160)).min(1).max(MOST_SLIDES).describe("for each slide in order, what it gives: a feeling, a fact, a name, a price, an ask"),
  ask: z.string().trim().max(300).describe("what the last slide asks for, or that it asks for nothing. Empty where not all slides are here"),
});
const SAYS = z.enum(SAID), SLIDE = z.number().int().nullable().describe("the slide that shows it, for a yes. Else null");
const TOLD = z.strictObject({
  ...TAUGHT, pictures: z.enum(["drawn", "photos"]), place: z.enum(["free", "fixed"]).describe("fixed: the words stand in one place on every slide. free: where the picture leaves room"),
  how: words(300).describe("how the words look and stand out, without the name of a typeface or an exact colour"), tone: z.enum(["serious", "playful"]),
});
const GIVEN = z.strictObject({
  notes: NOTED, style: TOLD.describe("how it is told, so that another carousel can be told the same way"),
  account: z.string().trim().max(60).nullable().describe("the name of the account, only if Instagram shows it above the slides. Else null"),
  answers: z.array(z.strictObject({ pattern: words(40).describe("its key"), said: SAYS, slide: SLIDE })).max(400),
  fresh: z.array(z.strictObject({
    says: words(160).describe("one plain sentence that a yes or no can be said to for any carousel"), whole: z.boolean().describe("true if it speaks of the last slide or of how many there are"), said: SAYS, slide: SLIDE,
    before: z.array(z.strictObject({ post: z.number().int(), said: SAYS })).describe("for every earlier post, by its number, what its notes say. unsure where they don't settle it"),
  })).max(20).describe(`new patterns worth asking of every carousel, ${FRESH} at most. Most posts have none`),
});
export type Seen = z.infer<typeof GIVEN>;
export const seenIn = (j: JobRecord | undefined): Seen | undefined => (j?.kind === "study" ? GIVEN.safeParse(j.result).data : undefined);

// What was asked. link, account and times only wait here for Keep it: the assistant is never told of them.
const ASKED = z.object({ draft: z.string().refine(isDraft), shelf: z.string().refine(isShelf), slides: z.number().int().min(LEAST_SLIDES).max(MOST_SLIDES), whole: z.boolean(), link: z.string(), account: z.string(), times: z.number().optional() });
export type AskedOf = { draft: string; shelf: Shelf; slides: number; whole: boolean; link: string; account: string; times?: number };
export const askedOf = (j: JobRecord | undefined): AskedOf | undefined => (j?.kind === "study" ? (ASKED.safeParse(j.input).data as AskedOf | undefined) : undefined);
const GONE = "The pictures were deleted after one day. Choose “Don’t save” and add the post again";
const askedNow = ({ job, root }: { job: JobRecord; root: string }): AskedOf & { files: string[] } => {
  const a = askedOf(job), files = a ? slidesOf(root, a.draft) : [];
  if (!a || files.length !== a.slides) throw new Refused(GONE);
  return { ...a, files };
};

// About as many slides as the one it came from, within what Jauntcut makes.
export const slidesFrom = (n: number, whole: boolean): [number, number] => [whole ? Math.max(SLIDES[0], n - 2) : SLIDES[0], Math.min(SLIDES[1], Math.max(SLIDES[0] + 2, n + (whole ? 2 : 4)))];
export const deckOf = ({ style: { place, how, ...rest } }: Seen, slides: number, whole: boolean): Deck => ({ for: "carousel", ...rest, words: { place, how }, slides: slidesFrom(slides, whole) });
const listed = (n: number[]) => n.join(", ");
export const wrongWith = ({ notes, answers, fresh }: Seen, about: { patterns: Pattern[]; earlier: Pick<Studied, "id" | "whole">[]; slides: number; whole: boolean }): string[] => {
  const { patterns, earlier, slides, whole } = about, wrong: string[] = [], had = new Set<string>();
  const check = (name: string, { said, slide }: { said: string; slide: number | null }, last?: boolean) => {
    if (last && !whole && said !== "unsure") wrong.push(`${name}: not all slides are here, so what it says of the last one or the length is unsure`);
    else if (said === "yes" && slide === null) wrong.push(`${name}: a yes needs to say which slide shows it`);
    else if (slide !== null && (slide < 1 || slide > slides)) wrong.push(`${name}: there is no slide ${slide}, only 1 to ${slides}`);
  };
  if (notes.gives.length !== slides) wrong.push(`gives has ${notes.gives.length} and there are ${slides} slides: one for each`);
  if (whole && !notes.ask) wrong.push("ask is empty, though the last slide is here");
  for (const a of answers) {
    const p = patterns.find((x) => x.id === a.pattern);
    if (!p) wrong.push(`${a.pattern} is no pattern here`);
    else if (had.has(p.id)) wrong.push(`${p.id}: answered twice`);
    else check(p.id, a, p.whole);
    had.add(a.pattern);
  }
  for (const p of patterns) if (!had.has(p.id)) wrong.push(`${p.id}: the answer is missing`);
  if (fresh.length > FRESH) wrong.push(`Two new patterns at most, and there are ${fresh.length}`);
  fresh.forEach((f, i) => {
    const name = `“${f.says}”`, left = earlier.filter((p) => f.before.filter((b) => b.post === p.id).length !== 1).map((p) => p.id), more = f.before.filter((b) => !earlier.some((p) => p.id === b.post));
    const part = f.whole ? earlier.filter((p) => !p.whole && f.before.some((b) => b.post === p.id && b.said !== "unsure")).map((p) => p.id) : [];
    if ([...patterns, ...fresh.slice(0, i)].some((p) => sameWords(p.says, f.says))) wrong.push(`${name} is there already`);
    if (f.said !== "yes") wrong.push(`${name}: a new pattern has to be seen in this post`);
    else check(name, f, f.whole);
    if (part.length) wrong.push(`${name}: not all slides of post ${listed(part)} were there, so that is unsure`);
    if (left.length || more.length) wrong.push(`${name}: needs one answer for each earlier post${left.length ? `, and post ${listed(left)} has not one` : ""}${more.length ? `. There is no post ${listed(more.map((b) => b.post))}` : ""}`);
  });
  return wrong;
};

const looked = new Map<number, Set<number>>(); // by job: the slides it saw. A job has a process of its own
const seeSlides = tool({
  name: "see_slides",
  description: `Shows the slides from one number to another, up to ${AT_ONCE} at once. See every one before you answer.`,
  input: z.strictObject({ from: z.number().int().min(1), to: z.number().int().min(1) }),
  async run(ctx, { from, to }) {
    const { files } = askedNow(ctx), seen = looked.get(ctx.job.id) ?? new Set<number>();
    if (to > files.length || from > to) throw new Refused(`There are slides 1 to ${files.length}`);
    if (to - from >= AT_ONCE) throw new Refused(`Ask for ${AT_ONCE} at most`);
    looked.set(ctx.job.id, seen);
    ctx.say(from === to ? `Looking at slide ${from}` : `Looking at slides ${from} to ${to}`);
    return files.slice(from - 1, to).flatMap((picture, i): Exclude<ToolReply, string> => (seen.add(from + i), [{ text: `Slide ${from + i} of ${files.length}` }, { picture }]));
  },
});
const saveStudy = tool({
  name: "save_study",
  description: "Hands in what you saw: the notes, one answer for every pattern, and new patterns if there are any. It is checked, and all that is wrong comes back at once.",
  input: GIVEN,
  async run(ctx, given) {
    const { shelf, slides, whole } = askedNow(ctx), seen = looked.get(ctx.job.id) ?? new Set<number>(), blind = Array.from({ length: slides }, (_, i) => i + 1).filter((n) => !seen.has(n));
    const wrong = [...(blind.length ? [`You have not seen ${blind.length === 1 ? "slide" : "slides"} ${listed(blind)}: look with see_slides first`] : []), ...wrongWith(given, { patterns: ctx.memory.patterns(shelf), earlier: ctx.memory.studied(shelf), slides, whole }), ...styleProblems(deckOf(given, slides, whole)).map((w) => `style: ${w}`)];
    if (wrong.length) {
      ctx.say(`The check found ${wrong.length === 1 ? "1 problem. Fixing it now" : `${wrong.length} problems. Fixing them now`}`);
      return `Not taken yet. Put this right and hand all of it in again:\n${wrong.map((w) => `- ${w}`).join("\n")}`;
    }
    ctx.handIn({ ...given, notes: { ...given.notes, ask: whole ? given.notes.ask : "" } } satisfies Seen);
    ctx.say("The style is ready to check");
    return "Taken. The person reads it, puts right what is wrong, and decides whether it is kept. You are done.";
  },
});

const patternsIn = (memory: Memory, shelf: Shelf) => {
  const all = memory.patterns(shelf);
  return all.length ? `THE PATTERNS. Answer each by its key, for this post alone\n${material("the patterns", all.map((p) => `- ${p.id}: ${p.says}${p.whole ? " (speaks of the last slide or the length)" : ""}`).join("\n"))}` : "THE PATTERNS\nThere are none on this shelf yet, so answers is empty.";
};
const earlierIn = (memory: Memory, shelf: Shelf) => {
  const all = memory.studied(shelf);
  return all.length ? `EARLIER POSTS, only for a new pattern\n${all.map((p) => material(`post ${p.id}`, `The first slide: ${p.notes.promise}\nThe second: ${p.notes.second}\nThe rule: ${p.notes.rule}\nEach slide: ${p.notes.gives.map((g, i) => `${i + 1}. ${g}`).join(" ")}\nThe last asks: ${p.whole ? p.notes.ask : "not known"}`)).join("\n")}` : "EARLIER POSTS\nNone, so before is empty for a new pattern.";
};
export const studyJobs: JobKind[] = [{
  name: "study", web: false, code: false, draws: false, kept: false, turns: 24, effort: "medium", tools: [seeSlides, saveStudy],
  done: (result) => (GIVEN.safeParse(result).success ? undefined : `${ASSISTANT.name} stopped without a result. Try again`),
  async prompt(ctx) {
    const { shelf, slides, whole } = askedNow(ctx);
    return {
      system: [
        "You study how one carousel is told, for a person who admires it. Jauntcut counts over many such posts what they have in common, and builds other posts on that. You answer for this one post only.",
        `WHAT YOU DO
- Look at every slide with see_slides, in order. Then hand in with save_study: the notes, the style and the answers.
- Describe the way it is told, in your own words and in plain English, so that it helps for any subject. Never quote a sentence from a slide, and leave out the names of people and accounts.
- In the notes say nothing of colours, lettering and layout, unless a pattern asks for it.
- ${STRANGERS}
- The pictures may show what belongs to the app and not to the post, such as buttons, dots, counts or comments. Leave that out.`,
        HOW_TO_TELL,
        `YES, NO OR UNSURE
- yes only where a slide shows it, and you name that slide. no where it is clearly not so. unsure where you can't tell. unsure is a good answer: it counts neither way, and a guess would make a rule that is not true.
- Don't be kind to the post. It is not praise to say yes.${whole ? "" : "\n- Not all slides of this post are here. So every pattern that speaks of the last slide or of the length is unsure, and ask stays empty."}`,
        patternsIn(ctx.memory, shelf),
        `A NEW PATTERN
- Only where this post does something on purpose that none of the patterns says, and that other carousels could do too. ${FRESH} at most, and none is the usual answer.
- For each say from the notes of every earlier post whether it did that too. The notes often don't settle it: then unsure.`,
        earlierIn(ctx.memory, shelf),
      ].join("\n\n"),
      ask: `Study this carousel. It has ${whole ? "" : "at least "}${slides} slides${whole ? "" : ", and not all are here"}, and is about: ${SHELVES[shelf].toLowerCase()}.`,
    };
  },
}];
