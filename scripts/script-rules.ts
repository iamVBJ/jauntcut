// What a story's script needs before its voice is recorded: it answers what a viewer will ask,
// stands on sources, and is long enough to explain. Whether an answer is a good one is for a
// person to judge; see script.ts, which prints each question beside its answer.
import type { Question, Story } from "../src/story/schema";
import { spokenText } from "../src/story/timing";
import { HOOK_WORDS } from "./idea-rules";

export const QUESTIONS = 5;
export const SECONDS = [75, 120];
const WORDS_A_MINUTE = 135; // measured on the first two recorded stories: 131 and 138
// "One" and "two" are left out: they are mostly not amounts ("one night", "the two").
export const NUMBER = /\d|\b(three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundreds?|thousands?|millions?|billions?|dozens?|half|twice)\b/i;

const count = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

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

  const words = count(spokenText(story.lines).replace(/\[[^\]]*\]/g, " "));
  const seconds = Math.round((words / WORDS_A_MINUTE) * 60);
  if (seconds < SECONDS[0] || seconds > SECONDS[1]) problems.push(`${words} spoken words, about ${seconds} s, needs ${SECONDS[0]} to ${SECONDS[1]}`);
  const hook = count(captions[0]);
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
