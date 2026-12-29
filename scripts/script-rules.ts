// What a story's script needs before its voice is recorded: it answers what a viewer will ask,
// stands on sources, and is long enough to explain. Whether an answer is a good one is for a
// person to judge; see script.ts, which prints each question beside its answer.
import { spans } from "../src/carousel/words";
import type { Question, Story } from "../src/story/schema";
import { spokenText, wordCount, WORDS_A_MINUTE } from "../src/story/timing";
import { HOOK_WORDS } from "./idea-rules";

export const QUESTIONS = 5;
export const SECONDS = [75, 120];
// "One" and "two" are left out: they are mostly not amounts ("one night", "the two").
export const NUMBER = /\d|\b(three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|billions?|dozens?|half|twice)\b/i;

export const checkScript = (story: Story) => {
  const problems: string[] = [];
  const captions = story.lines.map((l) => l.caption);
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
  const seconds = Math.round((words / WORDS_A_MINUTE) * 60);
  if (seconds < SECONDS[0] || seconds > SECONDS[1]) problems.push(`${words} spoken words, about ${seconds} s, needs ${SECONDS[0]} to ${SECONDS[1]}`);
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
  for (const i of without) if (NUMBER.test(captions[i])) problems.push(`line ${i + 1} gives a number without a source: "${captions[i]}"`);
  const unsourced = without.filter((i) => !NUMBER.test(captions[i])).map((i) => i + 1);

  return { problems, words, seconds, answered, open, unsourced };
};

// ---- numbers that are drawn and not said ----
const plain = (s: string) => s.replace(/\s+/g, " ").trim();
// Numbers in words: "three hundred" is 300, "forty-five" is 45, and "nineteen eighty" is 1980.
const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const TIMES: Record<string, number> = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const WORD = `(?:${[...UNITS, ...TENS, ...Object.keys(TIMES)].join("|")})`;
const IN_WORDS = new RegExp(`\\b${WORD}(?:(?:[ -]|(?<=hundred|thousand|million|billion) and )${WORD})*\\b`, "gi");
const valueOf = (words: string) => {
  let whole = 0, part = 0, ten = false; // ten: the word before was twenty, thirty and so on
  for (const w of words.toLowerCase().split(/[ -]/)) {
    if (w === "and") continue;
    if (w === "hundred") part = (part || 1) * 100;
    else if (TIMES[w]) { whole += (part || 1) * TIMES[w]; part = 0; }
    else {
      const n = TENS.includes(w) ? (TENS.indexOf(w) + 2) * 10 : UNITS.indexOf(w);
      // Added to a hundred, or a unit to a ten. Any others are said side by side, as in a year.
      part = part % 100 === 0 || (ten && n > 0 && n < 10) ? part + n : part * (n < 10 ? 10 : 100) + n;
    }
    ten = TENS.includes(w);
  }
  return whole + part;
};
// Where words a source shows are in the words on the screen. A short number alone, like the 7 on a
// scale, is only that label: it does not stand behind "7 people". A year may have words around it.
const shownAt = (drawn: string, words: string) => (/^\d{1,3}$/.test(plain(words)) && plain(words) !== drawn ? [] : spans(drawn, plain(words)));
type Found = { said: string; value: string; from: number; to: number };
// Every number in the words, the same whether it is written in digits or in words. "Dozens" has no value but itself.
const numbersIn = (words: string): Found[] => {
  const found: Found[] = [];
  let left = words;
  const take = (each: RegExp, value: (m: string) => string) => {
    for (const m of [...left.matchAll(each)]) found.push({ said: m[0], value: value(m[0]), from: m.index, to: m.index + m[0].length });
    left = left.replace(each, (m) => " ".repeat(m.length));
  };
  take(/\d[\d,.:]*\d|\d/g, (m) => (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(m) ? m.replaceAll(",", "") : m));
  take(IN_WORDS, (m) => String(valueOf(m)));
  take(new RegExp(NUMBER.source, "gi"), (m) => m.toLowerCase());
  return found.sort((a, b) => a.from - b.from);
};
// The numbers in words on the screen that the script does not say and no source shows. One the script
// says somewhere is let past wherever it is drawn: whether it means the same there is for a person to see.
export const onlyDrawn = (text: string, story: Story): string[] => {
  const drawn = plain(text), said = new Set(numbersIn(plain(story.lines.map((l) => l.caption).join(" "))).map((n) => n.value));
  const shown = story.sources.flatMap((s) => s.shows ?? []).flatMap((s) => shownAt(drawn, s));
  return numbersIn(drawn)
    .filter((n) => (/^\d/.test(n.said) || NUMBER.test(n.said)) && !said.has(n.value) && !shown.some(([from, to]) => from <= n.from && n.to <= to))
    .map((n) => n.said); // "one" and "two" are mostly not amounts: see NUMBER
};
// What is wrong with the `shows` of the sources, once every line was drawn. `drawn`: all that was on the screen.
export const shownWrong = (story: Story, drawn: string[]): string[] =>
  story.sources.flatMap((s) => s.shows ?? []).flatMap((s) => {
    if (!plain(s)) return ["a source shows empty words"];
    return drawn.some((d) => shownAt(plain(d), s).length) ? [] : [`a source shows "${s}", which no line draws`];
  });
