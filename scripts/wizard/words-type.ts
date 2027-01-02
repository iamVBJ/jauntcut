// Words a person types themself, for one line, one slide or the caption: in Research, and in Preview at the spot where it
// was stopped. They pass the same check as those the assistant writes. In Research a line is only reworded, so what stood behind the old
// words stands behind the new ones. In Preview the person says so. Neither ever holds for a number that a page does not give.
import type { Carousel, Slide } from "../../src/carousel/schema";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { ASSISTANT } from "../assistant";
import { dayOf, voiceOn } from "../next-step";
import { numbersIn } from "../number-rules";
import { plainProblem } from "../plain-words";
import { byHand } from "./files";
import { changing, credits, voicesOf } from "./line-costs";
import { lookStep } from "./look";
import { LOST } from "./series-number";
import { free, freeBeside } from "./stands";
import { approve, stateOf } from "./state";
import { type Action, type Body, type Ctx, type JobRecord, number, type Outcome, Refused, type Reply, STEP, text, withPhotos } from "./types";
import { act, choose, field, group, safe, tick } from "./ui";
import { compared, type Denied, FILE, keepTold, keepWords, loadWords, newlyHeard, numbersOpen, type Offer, type Open, openAfter, openOf, putIn, resultOf, rowsAfter, SAID_NO, sayYes, sweptOf, tiedTo, toldOf, type Why } from "./words-keep";
import { cleanFor, cueProblems, cutTo, fieldsOf, isGiven, judge, type Leans, leansOn, lineOf, LONGEST, nameOf, newProblems, numbersGiven, numbersOf, ONE, type OneResult, printOf, respace, otherWords, saidHere, sourceless, staysOf, stepsOf, stillSaid, textsBy, unitOf, voiceAfter, type Words } from "./words-shape";
import { corrected } from "./spelling";
import { carryOver, keyOf, linesChecked, standsIn } from "./words-check";
import { likeness, placeOf, TAG } from "./words-voice";
export { credits };
export { leansOn, type Leans } from "./words-shape";
export { sayAgain, spokenPairs } from "./words-voice";

const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") || url : url);
const one = (s: unknown) => (typeof s === "string" ? s.normalize("NFC").replace(/[\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\s\p{Cc}]+/gu, " ").trim() : ""); // on one line, as the check reads it
const whole = (s: unknown) => (typeof s === "string" ? s.normalize("NFC").replace(/[\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\r\n?/g, "\n").trim() : "");
export const tooLong = () => new Refused(`Your text is too long. The limit is ${LONGEST.toLocaleString("en-GB")} characters`);

const saidOnly = (say: string) => say.replace(/\s*\[[^\]]*\]\s*/g, " ").trim();
export const spokenShort = (l: { caption: string; say?: string }, w: Words) => { const said = safe(saidOnly(l.say ?? l.caption)); return `Spoken: ${w.it.language ? `<span lang="${w.it.language}">${said}</span>` : said}`; };
// What the voice says, with how it says it after that and not in the middle of the text.
export const spoken = (say: string, w: Words) => {
  const tone = toneIn(say);
  return `${spokenShort({ caption: "", say }, w)}${tone ? `<br>${tone}` : ""}`;
};
const toneOf = (how: string[]) => `How the voice says it: ${safe(how.join(", "))}`;
export const toneIn = (say = "") => { const how = [...say.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean); return how.length ? toneOf(how) : ""; };
// The names of a slide's texts as the page shows them.
const NAMED: Record<string, string> = { title: "Title", sub: "Subtitle", how: "How to do it", note: "Note", place: "Place" };
export const labelsOf = (words: Record<string, string>) => {
  let more = 0;
  return new Map(Object.keys(words).map((k): [string, string] => [k, Object.hasOwn(NAMED, k) ? NAMED[k] : `Text ${++more}`]));
};
const amounts = (s: string, w: Words) => numbersIn(s, w.it.language).filter((x) => x.amount).map((x) => x.value);
export type Typed = { next: Words; left: string[]; lost: string[]; open: Open[] }; // left: sounds that had to go. lost: pages that no longer stand behind anything. open: what a person said no to, and what is new beside it
type Entered = { next: Words; fresh: [was: string, now: string][] }; // fresh: each text that changed, as it was and as it is
// What was typed, put in. Text that only is stored with its letters in another way did not change. From the list (`list`)
// everything around what was changed stays as it is stored too, also the lines a text has.
const entered = (w: Words, n: number, b: Body, list = false): Entered => {
  const was = unitOf(w, n), typedNow = (old: string, now: string, raw: unknown) => (cleanFor(w, n)(old) === now ? old : list && now ? respace(old, raw as string, cleanFor(w, n)) : now);
  if (was === undefined) throw new Refused("This line was removed. Reload the page");
  let next: Words, fresh: [was: string, now: string][];
  if (w.kind === "story") {
    const l = w.it.lines[n - 1], caption = typedNow(w.it.lines[n - 1].caption, one(b.caption), b.caption), own = b[`voice-${n}`] === "own" ? one(b.say) : undefined;
    if (!caption) throw new Refused("A line can’t be empty");
    if (own === "") throw new Refused("Write what the voice should say");
    const same = caption === l.caption, keeps = b[`voice-${n}`] === "keep" || same;
    // Without a tone: the one it had was taken out of its field.
    const say = own ? (TAG.test(own) || b.toneless === true ? own : `${TAG.exec(l.say ?? "")?.[0] ?? ""}${own}`) : keeps ? (l.say ?? l.caption) : voiceAfter(w, l, caption);
    next = { kind: "story", it: { ...w.it, lines: w.it.lines.map((x, i) => (i === n - 1 ? { caption, ...(say && say !== caption ? { say } : {}), ...(x.stay ? { stay: true as const } : {}), ...(x.photo ? { photo: true as const } : {}) } : x)) } };
    fresh = [[l.caption, caption]];
  } else if (n === 0) {
    const caption = typedNow(w.it.caption, whole(b.caption), b.caption);
    if (!caption) throw new Refused("The caption can’t be empty");
    next = { ...w, it: { ...w.it, caption } };
    fresh = [[w.it.caption, caption]];
  } else {
    const s = was as Slide, words = Object.fromEntries(Object.entries(s.words).map(([k, old]) => [k, b[`w-${k}`] === undefined ? old : typedNow(old, one(b[`w-${k}`]), b[`w-${k}`])]));
    const empty = Object.keys(words).filter((k) => !words[k]);
    const labels = labelsOf(s.words);
    if (empty.length) throw new Refused(`${and(empty.map((k) => `“${labels.get(k)}”`))} can’t be empty. To remove ${empty.length > 1 ? "one" : "it"}, ${list ? "use “Describe a change”" : "ask for a change instead"}`);
    next = { ...w, it: { ...w.it, slides: w.it.slides.map((x, i) => (i === n - 1 ? { ...x, words } : x)) } };
    fresh = Object.keys(words).filter((k) => words[k] !== s.words[k]).map((k) => [s.words[k], words[k]]);
  }
  if (Math.max(...fresh.map(([, now]) => now.length), 0) > LONGEST) throw tooLong();
  return { next, fresh };
};
const freshIn = (w: Words, put: Words, n: number): Entered["fresh"] => { const now = textsBy(put, n); return textsBy(w, n).flatMap((old, i) => (old === now[i] ? [] : [[old, now[i] ?? ""] as [string, string]])); };
const UNCHANGED = "You have not changed anything";
// Which of leansOn() lost their words in this line. The same words with their letters stored in another way are not lost, and
// a question is still answered where another line gives the same answer.
const lostIn = (next: Words, n: number, leans: Leans[]) => leans.flatMap((l, i) => {
  const said = [l.was, one(l.was)];
  return said.some((x) => (l.sort === "answer" ? stillSaid(next, x) : saidHere(next, n, x))) ? [] : [i];
});
const notes = (l: Leans) => (l.sort === "source" ? [l.was, l.about] : []);
// The words of a new text that a page may stand behind when the person says it still says them: those that took the place of its own,
// with what else gives its numbers. Only where no such place is found it is all of the text, or where that has numbers of another page
// the words around its own. The caption of a carousel is long, so there a place is within one sentence, or else it is the new
// sentence that is most like the old words, and those with its numbers. `old`: the text as it was.
const standsFor = (l: Leans, old: string, to: string, w: Words, caption: boolean): string[] => {
  const own = numbersGiven(notes(l), w), others = (s: string) => numbersOf(s, w).filter((x) => !isGiven(x.value, own)), mine = (s: string) => numbersOf(s, w).length - others(s).length, many = (s: string) => (s.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0) > 1;
  const bare = (s: string) => s.replace(/^[^\p{L}\p{N}\p{Sc}]+|[^\p{L}\p{M}\p{N}\p{Sc}%°]+$/gu, ""), nearest = (all: string[]) => [...all].sort((a, b) => likeness(l.was, b) - likeness(l.was, a)).slice(0, 1);
  // Cut where a number of another page stands, and then down to the parts of the sentence that hold its own.
  const around = (s: string) => {
    const at = others(s), pieces = [...at.map((x, i) => s.slice(i ? at[i - 1].to : 0, x.from)), s.slice(at.at(-1)?.to ?? 0)].map(bare).filter(many);
    const has = pieces.filter(mine).map((p) => {
      const parts = p.split(/(?<=[,;:.!?।—–])\s+/), here = parts.map((x) => mine(x) > 0), few = bare(parts.slice(here.indexOf(true), here.lastIndexOf(true) + 1).join(" "));
      return many(few) && p.includes(few) ? few : p;
    });
    return has.length ? has : nearest(pieces);
  };
  // Where that has a number of another page, or lacks one of its own, it is the words around its numbers.
  const place = placeOf(old, l.was, to), inOne = (s: string) => !/[.!?।]\s|\n/.test(s), clear = !others(to).length || (!!place && !others(place).length && mine(place) === mine(to));
  if (place && clear && (!caption || inOne(place) || !inOne(l.was))) {
    // One word says little by itself, and may be said anywhere: those beside it go with it.
    const at = to.indexOf(place), before = /(?:[^\s.!?।]+\s+)?\S*$/.exec(to.slice(0, at))![0], next = /^[^\s.!?।]*(?:\s+\S+)?/.exec(to.slice(at + place.length))![0], near = many(place) ? place : bare(`${before}${place}${next}`);
    const more = to.split(/(?<=[,;:.!?।—–])\s+/).filter((s) => !place.includes(s.trim()) && (s.includes(place) ? mine(s) > mine(place) && !others(s).length : mine(s))).map(bare); // also where its number only moved out of that place
    return [...new Set([others(near).length ? place : near, ...(mine(place) < mine(to) ? more : [])])];
  }
  if (caption) {
    const all = to.split(/(?<=[.!?।])\s+|\n+/).map((s) => s.trim()).filter((s) => many(s.replace(/#\S+/g, ""))), fresh = all.filter((s) => !old.includes(s)), here = fresh.length ? fresh : all, best = nearest(here);
    return [...new Set([...best, ...here.filter(mine)])].flatMap((s) => (others(s).length ? around(s) : [bare(s)]));
  }
  return others(to).length ? around(to) : [to];
};
// `still`: which of leansOn() the person says are still true of the new words.
// `list`: it was asked in Research, one by one, with these leans. A page may then stand behind only some of the new words, and
// what another line says too keeps what stands behind it there. `fixed`: a text that was corrected and not typed, with the words
// that took the place of others by nothing but spelling, by their number in `list`. `had`: words of the post that were open already.
export const typed = (w: Words, n: number, b: Body, still: number[], today: string, list?: Leans[], fixed?: { put: Words; at: Map<number, string> }, had: Denied[] = []): Typed => {
  const { next: put, fresh } = fixed ? { next: fixed.put, fresh: freshIn(w, fixed.put, n) } : entered(w, n, b, !!list);
  let next = put;
  if (printOf(next, n) === printOf(w, n)) throw new Refused(UNCHANGED);

  // What stood behind the old words: carried over where the person said so, and otherwise gone.
  const over = new Map<Leans, string[]>(), placed = (was: string) => fresh.map(([old, now]) => placeOf(old, was, now)).find((p) => p !== undefined);
  const changeOf = (was: string) => fresh.find(([old]) => old.includes(was)) ?? fresh.find(([old]) => was.includes(old)) ?? fresh[0] ?? ["", ""], textFor = (was: string) => changeOf(was)[1];
  // What is said no to, or is open already, is never tied to another page by its Yes. Words that run on into the next line stay behind it.
  const asked = list ?? leansOn(w, n), gone = lostIn(next, n, asked), cutOf = new Map(asked.map((l) => [l, cutTo(w, n, l.was)])), here = (l: Leans) => cutOf.get(l)!.here;
  const no = asked.filter((l, i) => l.sort === "source" && gone.includes(i) && !still.includes(i)).map(here), c = compared(w, next, n, had, no);
  const tied = (l: Leans, words: string[]) => (l.sort === "source" ? [...new Set(words.flatMap((s) => tiedTo(c, s, here(l), s === textFor(here(l)), (x) => numbersOf(x, w).some((v) => isGiven(v.value, numbersGiven(notes(l), w))), w.it.language)))] : words), beside = (l: Leans) => (l.sort === "source" ? cutOf.get(l)!.out : []);
  if (list) {
    const lost = lostIn(next, n, list);
    list.forEach((l, i) => {
      const elsewhere = stillSaid(next, l.was);
      if (!lost.includes(i)) return void (elsewhere || over.set(l, [one(l.was)]));
      const to = still.includes(i) ? textFor(here(l)) : "", kept = elsewhere ? [l.was] : beside(l), is = to && fixed?.at.get(i);
      if (is) return void over.set(l, l.sort === "answer" ? [is] : [...kept, is]);
      if (l.sort === "answer") {
        if (!to) throw new Refused(`Your text still has to answer the viewer question “${l.about}”`);
        return void over.set(l, [to]);
      }
      const words = to ? tied(l, standsFor({ ...l, was: here(l), about: here(l) === l.was ? l.about : `${l.about} ${l.was}` }, changeOf(here(l))[0], to, w, w.kind === "carousel" && !n)) : [];
      // Where the new words are about the number of another page, which stands behind them, this one has nothing left here: one word without a
      // number says nothing by itself, and would stand behind any other line that has it too.
      over.set(l, [...kept, ...words.filter((x) => (x.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0) > 1 || numbersOf(x, w).length || x === to)]);
    });
  } else asked.forEach((l, i) => {
    if (stillSaid(next, l.was)) return;
    if (stillSaid(next, one(l.was))) return void over.set(l, [one(l.was)]);
    const to = still.includes(i) ? textFor(here(l)) : "";
    if (l.sort === "answer" && !to) throw new Refused(`This line answers a viewer question: “${l.about}”. If your new text still answers it, tick the box. If not, ask for a change instead`);
    const known = numbersGiven([l.was, l.about], w), more = l.sort === "source" && to ? amounts(to, w).filter((v) => !isGiven(v, known)) : [];
    if (more.length) throw new Refused(`The notes from ${host(l.url!)} do not mention ${more.join(" or ")}. Remove the number, or ask for a change so that ${ASSISTANT.name} finds a source`);
    over.set(l, [...beside(l), ...(to ? tied(l, [to]) : [])]);
  });
  if (list && w.kind === "story") {
    const answers = [...over].filter(([l]) => l.sort === "answer"), all = (w.it.questions ?? []).flatMap((q) => ("answer" in q && q.answer ? [answers.find(([l]) => l.was === q.answer && l.about === q.ask)?.[1][0] ?? q.answer] : []));
    if (all.some((x, i) => all.some((y, k) => i !== k && x.includes(y)))) for (const [l] of answers) {
      const place = placed(l.was);
      if (place) over.set(l, [place]);
    }
  }
  const moved = (was: string, sort: Leans["sort"], url?: string): string[] => {
    const l = [...over.keys()].find((x) => x.was === was && x.sort === sort && x.url === url);
    return l ? over.get(l)! : [was];
  };
  const backs = (all: string[], url: string) => [...new Set(all.flatMap((x) => moved(x, "source", url)).filter(Boolean))];
  const left: string[] = [], lost: string[] = [];
  if (next.kind === "story") {
    const it = next.it, sources = it.sources.flatMap((s) => {
      const now = s.backs && backs(s.backs, s.url);
      if (s.backs?.length && !now!.length && !s.shows?.length) return lost.push(host(s.url)), [];
      return [{ ...s, ...(now ? { backs: now } : {}) }];
    });
    const done: Story = { ...it, sources, ...(it.questions ? { questions: it.questions.map((q) => ("answer" in q ? { ...q, answer: moved(q.answer, "answer")[0] ?? "" } : q)) } : {}) };
    next = { kind: "story", it: withoutLost(w.it as Story, done, left) };
  } else {
    const facts = next.it.facts.flatMap((f) => {
      const now = backs(f.backs, f.url);
      return f.backs.length && !now.length ? (lost.push(host(f.url)), []) : [{ ...f, backs: now }];
    });
    const own = next.it.own?.filter((o) => stillSaid(next, o) || !stillSaid(w, o));
    next = { ...next, it: { ...next.it, facts, ...(own ? { own } : {}) } as Carousel };
  }
  // A number needs a page behind the very words it stands in, once those are open.
  const open = openAfter(w, next, n, had, no), wrong = newProblems(judge(w, today).problems, judge(next, today).problems);
  noSource(numbersOpen(next, open));
  if (wrong.length) throw notThis(wrong);
  return { next, left, lost, open: [...open, ...newlyHeard(w, next, n, open)] };
};
// A sound lands on words of the voice. Where those are gone it has nothing to land on, so it goes too, and is named.
const withoutLost = (was: Story, now: Story, left: string[]): Story => {
  if (!now.sound || !newProblems(cueProblems(was), cueProblems(now)).length) return now;
  const good = (words: string, s: Story) => {
    const t = spokenText(s.lines), i = t.indexOf(words);
    return i >= 0 && t.indexOf(words, i + 1) < 0;
  };
  const gone = (words: string) => good(words, was) && !good(words, now);
  const places = now.sound.places?.flatMap(({ until, ...p }) => {
    if (gone(p.on)) return left.push(p.play), [];
    const t = spokenText(now.lines), ends = until !== undefined && !gone(until) && t.indexOf(until) > t.indexOf(p.on);
    if (until !== undefined && !ends) left.push(`the end of ${p.play}`);
    return [{ ...p, ...(ends ? { until } : {}) }];
  });
  const effects = now.sound.effects?.filter((e) => !gone(e.on) || (left.push("play" in e ? e.play : e.title), false));
  return { ...now, sound: { ...now.sound, ...(places ? { places } : {}), ...(effects ? { effects } : {}) } };
};

// ---- what is filled in ----
export const typeHtml = (ctx: Ctx, w: Words, n: number, { slug, version, from, off }: { slug: string; version: string; from: "words" | "preview"; off?: string }) => {
  const u = unitOf(w, n);
  if (u === undefined) return "";
  const lang = w.it.language, leans = leansOn(w, n), voices = voicesOf(ctx, slug, w), again = w.kind === "story" && voices ? changing(voices, n, voiceOn(ctx.root, slug, w.it).recorded, STEP.voice) : "";
  const inputs = typeof u === "string" ? field("caption", "The caption", { value: u, rows: 8, lang })
    : "caption" in u ? `${field("caption", "Text on the screen", { value: u.caption, rows: 3, lang })}${u.say && u.say !== u.caption ? `<p class="soft">${spoken(u.say, w)}</p>` : ""}
${choose(`voice-${n}`, [{ value: "same", label: "The new text", note: again }, { value: "keep", label: "What it says now", note: "Only the text on the screen changes" }, { value: "own", label: "Something else" }], "same", "What should the voice say?")}
${field("say", "Text for the voice", { rows: 2, lang })}`
      : Object.entries(u.words).map(([k, v]) => field(`w-${k}`, labelsOf(u.words).get(k)!, { value: v, rows: v.length > 60 ? 3 : v.length > 32 ? 2 : undefined, lang })).join("") || `<p class="soft">This slide has only places and times. Describe the change you want below.</p>`;
  const still = tick("still", [...leans.map((l, i) => ({ value: String(i), label: l.sort === "answer" ? `It still answers the viewer question: ${l.about}` : `${host(l.url!)} still supports it${l.about ? `: ${l.about}` : ""}`, note: `“${l.was}”` })),
    { value: "nofact", label: "The new text has no facts in it", note: "A number always needs a source" }], [], "Is your new text still right? Tick what is true.");
  const ask = byHand(ctx.root, slug, FILE[w.kind]) ? `${LOST} Save it?` : undefined;
  return group(`${inputs}${still}<div class="acts">${act("Save the text", "words/type", { slug, n, version, print: printOf(w, n), from }, { off, ask, quiet: true })}</div>`, `type-${w.kind}-${staysOf(w, n)}`);
};

// For what is typed on a slide itself (src/typing.ts): the same button and fields, which nobody sees. look/client-type.ts fills them and
// presses it once a text is left, and what is wrong with the text is said there.
export const typeHidden = (ctx: Ctx, w: Words, n: number, { slug, version, off }: { slug: string; version: string; off?: string }) => {
  const u = unitOf(w, n);
  if (typeof u !== "object" || !("words" in u) || !Object.keys(u.words).length) return "";
  const ask = byHand(ctx.root, slug, FILE[w.kind]) ? `${LOST} Save it?` : undefined;
  return group(`${Object.entries(u.words).map(([k, v]) => `<textarea name="w-${safe(k)}" hidden>${v.startsWith("\n") ? "\n" : ""}${safe(v)}</textarea>`).join("")}<div class="unseen">${act("Save the text", "words/type", { slug, n, version, print: printOf(w, n), from: "slides" }, { off, ask, quiet: true })}</div>`, `type-${w.kind}-${staysOf(w, n)}`).replace("<div data-group", `<div data-types="${n}" data-group`);
};

// ---- saving it ----
const and = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
const LATE = "This page is out of date. Copy your text, then reload the page";
const numbered = (v: unknown) => (Array.isArray(v) ? v : []).filter((x) => /^\d+$/.test(String(x))).map(Number);
// What the check finds in it.
const notThis = (wrong: string[]) => new Refused(`Not saved. ${wrong.map(plainProblem).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(". ")}`);
const noSource = (said: string[]) => {
  if (said.length) throw new Refused(`${and(said.map((x) => `“${x}”`))} ${said.length > 1 ? "have" : "has"} no source.`);
};
// Saving from the list of Research, or using a new version there. What stood behind the old words goes on with the new ones, and nothing is
// asked. `gone` in the request: those of leansOn() that are said not to hold any more, which the page itself never sends. `put`: the words with the new text in them. `offer`: a new version of this line that the person
// uses or went on from, with the sources it found. It is settled with the save.
type InList = { slug: string; n: number; w: Words; version: string; put: Words; offer?: Offer; job?: JobRecord };
const saveInList = (ctx: Ctx, b: Body, { slug, n, w, version, put, offer, job }: InList): Reply => {
  // What a correction made of words is held against those it began from, as if it was typed.
  const today = dayOf(ctx.now), from = offer ? (offer.before ?? offer.next) : w, r = offer && (resultOf(job!) as OneResult);
  // A carousel's file holds no claims, so what was noted when the page was read is shown, and counts as what it says.
  const found = r ? stepsOf(r).flatMap((s) => s.given.sources) : [], noted = (url: string) => found.filter((s) => s.url === url).at(-1)?.claim ?? ctx.memory.pagesRead(url)[0]?.claim ?? "";
  const leans = leansOn(from, n).map((l): Leans => ({ ...l, about: l.about || (l.url ? noted(l.url) : "") }));
  // What is new in it has to stand in the notes or the words of a page behind this line, and so has a number only the voice says.
  // `fell`: one that is not new, and lost its page all the same.
  // A page may say more than one thing, and a carousel's file doesn't say which of them it stands there for.
  const allOf = (l: Leans) => (w.kind === "carousel" && l.sort === "source" && l.url ? ctx.memory.pagesRead(l.url).map((p) => p.claim) : []);
  const check = (known: Leans[], fell: (said: string) => boolean = () => false) => {
    const more = known.flatMap((l) => [...notes(l), ...allOf(l)]), news = sourceless(put, n, w, more), all = sourceless(put, n, undefined, more), of = (k: "shown" | "heard") => all[k].filter((x) => news[k].includes(x) || fell(x));
    noSource([...new Set([...of("shown"), ...of("heard")])]);
  };
  check(leans);

  const lost = lostIn(put, n, leans), others = offer?.before && otherWords(from, put, n), texts = freshIn(from, put, n), at = new Map<number, string>();
  if (others) for (const i of lost) {
    const [old, now] = texts.find(([x]) => x.includes(leans[i].was)) ?? ["", ""], is = corrected(old, leans[i].was, now, others, w.it.language);
    if (is) at.set(i, is.now);
  }
  const gone = numbered(b.gone), still = lost.filter((i) => !gone.includes(i));
  const answer = lost.find((i) => gone.includes(i) && leans[i].sort === "answer");
  if (answer !== undefined) throw new Refused(`Your text still has to answer the viewer question “${leans[answer].about}”`);
  // A number that only a page gave which no longer stands behind this text has no source any more, shown or spoken.
  const left = leans.filter((_, i) => !lost.includes(i) || still.includes(i)), fell = numbersGiven(leans.filter((_, i) => lost.includes(i) && gone.includes(i)).flatMap(notes), w);
  check(left, (said) => [...numbersGiven([said], w)].some((v) => isGiven(v, fell)));

  // Just what was offered: there is nothing typed to look at.
  const had = openOf(ctx.memory, slug), open = from === w ? [] : openAfter(w, from, n, had);
  const done: Typed = printOf(put, n) === printOf(from, n) ? { next: from, left: [], lost: [], open } : typed(from, n, b, still, today, leans, others && { put, at }, from === w ? had : rowsAfter(had, open));
  const wrong = newProblems(judge(w, today).problems, judge(done.next, today).problems);
  if (wrong.length) throw notThis(wrong);
  return save(ctx, b, { slug, n, w, version, today, ...done, whys: offer?.whys ?? [], searches: offer?.searches as string[] | undefined, job, typedBy: !offer?.before || !!r?.draft || printOf(put, n) !== printOf(offer.next, n), took: !!offer && printOf(put, n) === printOf(offer.next, n) });
};
// Whatever keeps it from being saved, that is said first.
const notSaved = async (what: () => Promise<Reply>): Promise<Reply> => {
  try {
    return await what();
  } catch (e) {
    if (!(e instanceof Refused) || e.message.startsWith("Not saved.")) throw e;
    throw new Refused(`Not saved. ${e.message}`, e.see);
  }
};
const typeInList: Action = (ctx, b) => notSaved(async () => {
  const slug = text(b, "slug"), n = number(b, "n"), { w, version } = await loadWords(ctx, slug);
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print || version !== b.version) throw new Refused(LATE);
  freeBeside(ctx, slug, { n, name: nameOf(w, n) });
  const job = b.job === undefined || b.job === null ? undefined : offeredFor(ctx, slug, n, number(b, "job")), r = job && resultOf(job);
  // One that no longer fits brings nothing with it: then the typed text is like any other.
  const read = r && "part" in r && r.part === "one" ? putIn(w, version, r, (k) => printOf(w, k)) : undefined, offer = read && !read.errors.length ? read : undefined;
  const { next } = entered(offer?.next ?? w, n, b, true), put = offer?.before ? withUnit(offer.before, next, n) : next;
  if (printOf(put, n) === printOf(w, n)) throw new Refused(UNCHANGED);
  return saveInList(ctx, b, { slug, n, w, version, put, offer, job });
});
// A correction is used as if it was typed: what stood behind a word that may have been right is asked about, and what had no source
// in the text it began from still needs one.
export const useCorrected = (ctx: Ctx, b: Body, o: { slug: string; n: number; w: Words; version: string; offer: Offer; job: JobRecord }): Promise<Reply> => notSaved(async () => {
  const put = withUnit(o.offer.before!, o.offer.next, o.n);
  if (printOf(put, o.n) !== printOf(o.w, o.n)) return saveInList(ctx, b, { ...o, put });
  settleAll(ctx, o.job); // what was typed is put right, and is just what stands in the post
  return {};
});
const withUnit = (w: Words, from: Words, n: number): Words => {
  const at = <T>(all: T[], other: T[]) => all.map((x, i) => (i === n - 1 ? other[i] : x));
  if (w.kind === "story") return { kind: "story", it: { ...w.it, lines: at(w.it.lines, (from.it as Story).lines) } };
  const it = from.it as Carousel;
  return { ...w, it: { ...w.it, ...(n ? { slides: at(w.it.slides, it.slides) } : { caption: it.caption }) } };
};
// The new version of this very line that is waiting for an answer.
export const offeredFor = (ctx: Ctx, slug: string, n: number, id: number): JobRecord => {
  const j = ctx.memory.job(id);
  if (!j || j.slug !== slug || lineOf(j) !== n) throw new Refused("This version could not be found. Reload the page");
  if (j.settled) throw new Refused("You already answered this. Reload the page");
  if (j.state !== "done") throw new Refused("This version is not ready yet");
  return j;
};
// A new version that was used, with those it began from. outcome: what became of it, if the person wrote on and its own words went nowhere.
export const settleAll = (ctx: Ctx, job: JobRecord, outcome: Outcome = "used") => {
  const done = new Set<number>();
  for (let j: JobRecord | undefined = job; j && !done.has(j.id); j = typeof j.input.job === "number" ? ctx.memory.job(j.input.job) : undefined) {
    done.add(j.id);
    if (!j.settled) ctx.memory.changeJob(j.id, { settled: true, outcome: j === job ? outcome : "overtaken" });
  }
};
// That the person typed what stands in a line now. Are those the words a version took the place of, then that one is turned down after all.
// One that left the words alone, such as a source that was found for them, is not turned down by that.
const reworded = (j: JobRecord, w: Words, n: number): boolean => {
  const r = resultOf(j), u = unitOf(w, n), there = fieldsOf(w, n), line = typeof u === "object" && "caption" in u ? u : undefined, alt = typeof u === "object" && "alt" in u ? u.alt : undefined;
  return !!r && "part" in r && r.part === "one" && stepsOf(r).some(({ given: g }) => (g.caption !== undefined && (g.caption !== there.caption || (line !== undefined && g.say !== line.say)))
    || (g.say !== undefined && g.say !== line?.say) || Object.entries(g.slide?.words ?? {}).some(([at, t]) => t !== there[at]) || (g.slide?.alt !== undefined && g.slide.alt !== alt));
};
const noteEdit = (ctx: Ctx, slug: string, next: Words, n: number) => {
  const print = printOf(next, n), its = ctx.memory.jobs({ slug, kind: "change-line" }).filter((j) => lineOf(j) === n && j.outcome === "used"), from = its.find((j) => ONE.safeParse(j.input).data?.print === print && reworded(j, next, n));
  if (from) for (const j of its) if (j.id >= from.id) ctx.memory.changeJob(j.id, { outcome: reworded(j, next, n) ? "refused" : "overtaken" });
  ctx.memory.addEdit(slug, { n, print, how: from ? "restored" : "typed" }, ctx.now);
};
const save = (ctx: Ctx, b: Body, { slug, n, w, version, today, next, left, lost, whys: brought, searches, job, typedBy, took, open }: Typed & { slug: string; n: number; w: Words; version: string; today: string; whys: Why; searches?: string[]; job?: JobRecord; typedBy: boolean; took: boolean }): Reply => {
  const had = new Set(judge(w, today).alone.map((a) => a.text)), known = new Map(brought.map((x) => [x.text, x.why])), after = judge(next, today).alone;
  const whys = after.filter((a) => !had.has(a.text)).map((a) => ({ text: a.text, why: known.get(a.text) ?? (typedBy ? reasonOf(a.text, open) : "") }));
  freeBeside(ctx, slug, { n, name: nameOf(w, n) });
  const settle = settleLine(ctx, slug, w, n);
  ctx.memory.together(() => {
    keepWords(ctx.memory, ctx.root, slug, next, { version, r: { part: "one", n, print: printOf(w, n), how: "own", given: { sources: [], ...(searches ? { searches } : {}) } }, whys, now: ctx.now, was: w, open });
    settle(next);
    if (job) settleAll(ctx, job, took ? "used" : "overtaken");
    if (!took) noteEdit(ctx, slug, next, n);
  });
  const went = alsoGone(left, lost);
  return went.length ? { say: `${went.join(". ")}.` } : {};
};
// A line that a person rewords is theirs, so saving it asks nothing more about its new words. What was asked before about words that are still
// there goes on being asked, in this line and in any other, and so are a number that was not in the line and words that were said no to. A
// strong word is still there as long as it is said, but where the check had doubted the line, the new words are the answer to that.
// Begun before the text is stored.
export const settleLine = (ctx: Ctx, slug: string, was: Words, n: number) => {
  const today = dayOf(ctx.now), about = (w: Words) => { const { alone, sweeping } = judge(w, today), told = toldOf(ctx.memory, slug, alone), swept = sweptOf(ctx.memory, slug, sweeping); return { alone, told, swept, open: [...told.map((t) => ({ ...t, key: t.text, says: [] as string[] })), ...swept].filter((t) => !t.agreed) }; };
  const had = about(was).open, before = new Set(had.map((t) => t.key)), line = linesChecked(ctx.memory, slug).get(keyOf(was, n)), strong = new Set(line?.why && !line.kept ? [] : had.filter((t) => t.n === n).flatMap((t) => t.says.map((x) => x.toLowerCase()))), numbers = new Set(spokenIn(was, n).flatMap((t) => amounts(t, was)));
  return (next: Words) => {
    // Where a person once said that a page does not say something, what is open in this line because of it stays open.
    const now = about(next), rows = openOf(ctx.memory, slug), no = rows.some((r) => r.said) ? rows.filter((r) => r.at.get(n) === false).map((r) => r.text) : [];
    const yes = new Set(now.open.filter((t) => t.n === n && !before.has(t.key) && !t.says.some((x) => strong.has(x.toLowerCase())) && amounts(t.text, next).every((x) => numbers.has(x)) && t.why !== SAID_NO && !no.some((x) => t.text.includes(x) || x.includes(t.text))).map((t) => t.key));
    keepTold(ctx.memory, slug, now.told.slice(0, now.alone.length), now.swept, [...yes]);
    ctx.memory.agree(slug, [...yes]);
    sayYes(ctx.memory, slug, next, now.told.filter((t) => t.n === n && yes.has(t.text)), now.alone);
    carryOver(ctx.memory, slug, was, next, n);
  };
};
const spokenIn = (w: Words, n: number) => [...textsBy(w, n), ...(w.kind === "story" ? [w.it.lines[n - 1]?.say ?? ""] : [])];
// Why a text that was typed has no source: the person wrote it, or said that its old one does not say it.
const reasonOf = (text: string, open: Open[]) => (open.some((p) => p.told && !p.agreed && text.includes(p.text)) ? SAID_NO : "You wrote this yourself");
const alsoGone = (left: string[], lost: string[]) => [...(left.length ? [`Sounds removed, because their text is gone: ${and(left)}`] : []), ...(lost.length ? [`Sources removed: ${and([...new Set(lost)])}`] : [])];
// The yes that Words would ask for, given where it was typed. Never for a number, and only for what is new here.
const agreeOwn = (ctx: Ctx, slug: string, next: Words, alone: Parameters<typeof toldOf>[2], had: Set<string>, open: Open[], b: Body) => {
  const own = toldOf(ctx.memory, slug, alone).filter((t) => (alone.some((a) => a.text === t.text) ? !had.has(t.text) : open.some((p) => p.fresh && p.text === t.text)) && !t.agreed && t.sort === "nofact" && !amounts(t.text, next).length);
  if (own.length && Array.isArray(b.still) && b.still.includes("nofact")) {
    ctx.memory.agree(slug, own.map((t) => t.text));
    sayYes(ctx.memory, slug, next, own, alone);
  }
};
const DOUBTED = "The fact check found something that may be wrong. Look at it below."; // approving the text asks for it too
// On the slides it is saved as in the list of Research, and what was approved stays approved for all but these words, which the person has
// just written. What the check wants a yes to is asked in Research. The slide shows it at once, and its picture is made with all others.
const typeOnSlide: Action = async (ctx, b) => {
  const slug = text(b, "slug"), before = await stateOf(ctx.memory, ctx.root, slug), reply = await typeInList(ctx, b);
  if (!before.approved.includes("words")) return reply;
  const { w } = await loadWords(ctx, slug), { problems, alone, sweeping } = judge(w, dayOf(ctx.now));
  if (problems.length || toldOf(ctx.memory, slug, alone).some((t) => !t.agreed) || sweptOf(ctx.memory, slug, sweeping).some((t) => !t.agreed)) return { say: `Saved. Some text has no source yet. Check it in ${STEP.words}.` };
  if (standsIn(ctx.memory, slug, w).doubts.length) return { say: `Saved. The fact check found something that may be wrong. Check it in ${STEP.words}.` };
  for (const step of ["words", "photos"] as const) if (before.approved.includes(step)) await approve(ctx.memory, ctx.root, slug, step, (await stateOf(ctx.memory, ctx.root, slug)).prints[step], ctx.now);
  return reply;
};
export const typeWords: Action = async (ctx, b) => {
  if (b.from === "list") return typeInList(ctx, b);
  if (b.from === "slides") return typeOnSlide(ctx, b);
  const slug = text(b, "slug"), n = number(b, "n"), { w, version } = await loadWords(ctx, slug), today = dayOf(ctx.now), before = await stateOf(ctx.memory, ctx.root, slug);
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print || version !== b.version) throw new Refused(LATE);
  const still = (Array.isArray(b.still) ? b.still : []).map(Number), { next, left, lost, open } = typed(w, n, b, still, today, undefined, undefined, openOf(ctx.memory, slug));
  const had = new Set(judge(w, today).alone.map((a) => a.text)), whys = judge(next, today).alone.filter((a) => !had.has(a.text)).map((a) => ({ text: a.text, why: reasonOf(a.text, open) }));
  free(ctx, slug);
  ctx.memory.together(() => {
    keepWords(ctx.memory, ctx.root, slug, next, { version, r: { part: "one", n, print: printOf(w, n), how: "own", given: { sources: [] } }, whys, now: ctx.now, was: w, open });
    noteEdit(ctx, slug, next, n);
  });
  agreeOwn(ctx, slug, next, judge(next, today).alone, had, open, b);
  const saved = [`${nameOf(w, n)} is saved`, ...alsoGone(left, lost)].join(". ");
  if (b.from !== "preview") return { say: `${saved}.` };
  // In Preview what was approved before stays approved for all but these words, which the person has just written and
  // answers for. What the check wants a yes to is asked in Words, as for any other words.
  const j = judge(next, today), asks = j.problems.length || toldOf(ctx.memory, slug, j.alone).some((t) => !t.agreed) || sweptOf(ctx.memory, slug, j.sweeping).some((t) => !t.agreed);
  if (!before.approved.includes("words")) return { say: `${saved}. The preview shows your new text.` };
  if (asks) return { go: `/create/${slug}/words`, say: `${saved}. Some text has no source yet. Check it below.` };
  if (standsIn(ctx.memory, slug, next).doubts.length) return { go: `/create/${slug}/words`, say: `${saved}. ${DOUBTED}` };
  await approve(ctx.memory, ctx.root, slug, "words", (await stateOf(ctx.memory, ctx.root, slug)).prints.words, ctx.now);
  if (before.approved.includes("photos")) await approve(ctx.memory, ctx.root, slug, "photos", (await stateOf(ctx.memory, ctx.root, slug)).prints.photos, ctx.now);
  else if (withPhotos(before.look)) return { say: `${saved}.` };
  const { job } = await lookStep.actions.draw(ctx, { slug });
  return { job, say: `${saved}. The preview shows your new text. Jauntcut is checking the pictures again.` };
};
