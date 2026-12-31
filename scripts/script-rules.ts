// What a story's script needs before its voice is recorded: it answers what a viewer will ask,
// stands on sources, and is long enough to explain. Whether an answer is a good one is for a
// person to judge; see script.ts, which prints each question beside its answer.
import { day, spans } from "../src/carousel/words";
import type { Question, Source, Story } from "../src/story/schema";
import { languageProblems, SPEED } from "../src/language";
import { seriesProblem, seriesText } from "../src/story/series";
import { spokenText, wordCount } from "../src/story/timing";
import { ageProblem, dayHere, freshUntilOf, lastingProblem } from "./fresh-rules";
import { HOOK_WORDS } from "./idea-rules";
import { amountsIn, numbersIn } from "./number-rules";
import { POSSIBLE } from "./styles";

export const QUESTIONS = 5;
export const SECONDS = [75, 120];
// How long this one may be: as its style asks, but never outside of what any style may.
export const lengthOf = (s: Pick<Story, "seconds">) => s.seconds ?? SECONDS;

// Which sources were read too long ago, by the rule a carousel has. Scripts written before the day was noted
// have none: those are not wrong and not passed either, so they are listed. One without a page has no day.
export const readingOf = (story: Story, today: string): { problems: string[]; undated: Source[]; freshUntil?: string } => {
  const now = day(today), problems: string[] = [];
  if (now === undefined) throw new Error(`${today} is not a day`);
  const sources = story.sources ?? []; // a file written by hand may leave them out
  for (const s of sources) {
    const all = [s.checked === undefined ? undefined : ageProblem(s, now), ...(s.lasting ? [...(s.backs ?? []), ...(s.shows ?? [])].map(lastingProblem) : [])];
    problems.push(...all.filter((p) => p !== undefined));
  }
  return { problems, undated: sources.filter((s) => s.checked === undefined && /^https?:/.test(s.url)), freshUntil: freshUntilOf(sources) };
};
export const undatedSays = (n: number) => `${n} ${n === 1 ? "source has" : "sources have"} no day on which ${n === 1 ? "it was" : "they were"} read, so nobody checked whether ${n === 1 ? "it still holds" : "they still hold"}`;

export const checkScript = (story: Story, today = dayHere()) => {
  const captions = story.lines.map((l) => l.caption);
  const problems = languageProblems([...captions, ...story.lines.flatMap((l) => l.say ?? [])], story.language);
  const row = story.series && seriesProblem(story.series);
  if (row) problems.push(row);
  const counts = (s: string) => amountsIn(s, story.language).length > 0;
  const script = captions.join(" ");
  const begins = captions.map((_, i) => captions.slice(0, i).join(" ").length + (i ? 1 : 0));
  const lineAt = (letter: number) => begins.filter((b) => b <= letter).length - 1;
  // Every place the words are said, as [first, last] line.
  const linesOf = (words: string) => {
    const at: [number, number][] = [];
    if (words.trim()) for (let i = script.indexOf(words); i >= 0; i = script.indexOf(words, i + 1)) at.push([lineAt(i), lineAt(i + words.length - 1)]);
    return at;
  };

  const words = wordCount(spokenText(story.lines));
  const seconds = Math.round((words / SPEED[story.language ?? "en"]) * 60);
  const [least, most] = lengthOf(story);
  if (!(least >= POSSIBLE[0] && most <= POSSIBLE[1] && least <= most)) problems.push(`its style asks for ${least} to ${most} s, and ${POSSIBLE.join(" to ")} are possible`);
  if (seconds < least || seconds > most) problems.push(`${words} spoken words, about ${seconds} s, needs ${least} to ${most}`);
  const hook = wordCount(captions[0] ?? "");
  if (hook > HOOK_WORDS) problems.push(`the first line is ${hook} words, ${HOOK_WORDS} at most`);

  const answered: { ask: string; answer: string; line: number }[] = [];
  const open: Extract<Question, { leftOpen: string }>[] = [];
  for (const q of story.questions ?? []) {
    if ("leftOpen" in q) {
      if (q.leftOpen.trim()) open.push(q);
      else problems.push(`"${q.ask}" has no answer and no reason for leaving it open`);
      continue;
    }
    const [at] = linesOf(q.answer);
    const other = answered.find((a) => a.answer.includes(q.answer) || q.answer.includes(a.answer));
    if (!at) problems.push(`"${q.ask}" points to "${q.answer}", which the script does not say`);
    else if (other) problems.push(`"${q.ask}" and "${other.ask}" point to the same words`);
    else answered.push({ ...q, line: at[0] + 1 });
  }
  if (answered.length < QUESTIONS) problems.push(`${answered.length} viewer questions answered, needs ${QUESTIONS}`);

  const backed = new Set<number>();
  for (const said of story.sources.flatMap((s) => s.backs ?? [])) {
    const at = linesOf(said);
    if (!at.length) problems.push(`a source backs "${said}", which the script does not say`);
    for (const [a, b] of at) for (let i = a; i <= b; i++) backed.add(i);
  }
  const without = captions.map((_, i) => i).filter((i) => !backed.has(i));
  for (const i of without) if (counts(captions[i])) problems.push(`line ${i + 1} gives a number without a source: "${captions[i]}"`);
  const unsourced = without.filter((i) => !counts(captions[i])).map((i) => i + 1);

  const { problems: old, undated } = readingOf(story, today);
  return { problems: [...problems, ...old], words, seconds, answered, open, unsourced, undated };
};

// ---- numbers that are drawn and not said ----
const plain = (s: string) => s.replace(/\s+/g, " ").trim();
// Where words a source shows are in the words on the screen. A short number alone, like the 7 on a
// scale, is only that label: it does not stand behind "7 people". A year may have words around it.
const shownAt = (drawn: string, words: string) => (/^\p{Nd}{1,3}$/u.test(plain(words)) && plain(words) !== drawn ? [] : spans(drawn, plain(words)));
// The numbers in words on the screen that the script does not say and no source shows. One the script
// says somewhere is let past wherever it is drawn: whether it means the same there is for a person to see. So is the
// number of a post in its series, written as series.ts writes it. A number in the name of the series is not.
export const onlyDrawn = (text: string, story: Story): string[] => {
  const whole = plain(text), drawn = story.series && whole === plain(seriesText(story.series)) ? plain(story.series.name) : whole;
  const said = new Set(numbersIn(plain(story.lines.map((l) => l.caption).join(" ")), story.language).map((n) => n.value));
  const shown = story.sources.flatMap((s) => s.shows ?? []).flatMap((s) => shownAt(drawn, s));
  return numbersIn(drawn, story.language)
    .filter((n) => n.amount && !said.has(n.value) && !shown.some(([from, to]) => from <= n.from && n.to <= to))
    .map((n) => n.said); // "one" and "two" are mostly not amounts
};
// What is wrong with the `shows` of the sources, once every line was drawn. `drawn`: all that was on the screen.
export const shownWrong = (story: Story, drawn: string[]): string[] =>
  story.sources.flatMap((s) => s.shows ?? []).flatMap((s) => {
    if (!plain(s)) return ["a source shows empty words"];
    return drawn.some((d) => shownAt(plain(d), s).length) ? [] : [`a source shows "${s}", which no line draws`];
  });
