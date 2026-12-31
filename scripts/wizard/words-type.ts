// Words a person types themself, for one line, one slide or the caption: in Research, and in Preview at the spot where it
// was stopped. They pass the same check as those the assistant writes. A page that stood behind the old words stands
// behind the new ones only if the person says so, and never for a number it does not give.
import type { Carousel, Slide } from "../../src/carousel/schema";
import { spans } from "../../src/carousel/words";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { ASSISTANT } from "../assistant";
import { dayOf, voiceOn } from "../next-step";
import { numbersIn } from "../number-rules";
import { plainProblem } from "../plain-words";
import { byHand } from "./files";
import { lookStep } from "./look";
import { LOST } from "./series-number";
import { free } from "./stands";
import { approve, stateOf } from "./state";
import { type Action, type Body, type Ctx, number, Refused, STEP, text, withPhotos } from "./types";
import { act, choose, field, group, safe, tick } from "./ui";
import { FILE, keepWords, loadWords, sweptOf, toldOf } from "./words-keep";
import { cueProblems, judge, linesSaying, nameOf, newProblems, printOf, textsOf, unitOf, type Words } from "./words-shape";

export const credits = (n: number) => (n < 100 ? n : Math.round(n / 100) * 100).toLocaleString("en-GB");
const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") || url : url);
const one = (s: unknown) => (typeof s === "string" ? s.normalize("NFC").replace(/[\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/[\s\p{Cc}]+/gu, " ").trim() : ""); // on one line, as the check reads it
const whole = (s: unknown) => (typeof s === "string" ? s.normalize("NFC").replace(/[\u202a-\u202e\u2066-\u2069\ufeff]/g, "").replace(/\r\n?/g, "\n").trim() : "");
const MOST = 5000;

// What leans on the words of one spot: the pages behind them, and the questions of a viewer they answer.
export type Leans = { sort: "source" | "answer"; was: string; about: string; url?: string };
const says = (w: Words, words: string) => (w.kind === "story" ? w.it.lines.map((l) => l.caption).join(" ").includes(words) : [...w.it.slides.flatMap(textsOf), w.it.caption].some((t) => spans(t, words).length > 0));
export const leansOn = (w: Words, n: number): Leans[] => {
  if (w.kind === "story") {
    const here = (b: string) => linesSaying(w.it.lines, b).includes(n);
    return [...w.it.sources.flatMap((s) => (s.backs ?? []).filter(here).map((was): Leans => ({ sort: "source", was, about: s.claim, url: s.url }))),
      ...(w.it.questions ?? []).flatMap((q): Leans[] => ("answer" in q && here(q.answer) ? [{ sort: "answer", was: q.answer, about: q.ask }] : []))];
  }
  const texts = n ? textsOf(w.it.slides[n - 1]) : [w.it.caption];
  return w.it.facts.flatMap((f) => f.backs.filter((b) => texts.some((t) => spans(t, b).length)).map((was): Leans => ({ sort: "source", was, about: "", url: f.url })));
};

const TAG = /^(?:\s*\[[^\]]*\])+\s*/; // how to speak it, like [softly]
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
const labelsOf = (words: Record<string, string>) => {
  let more = 0;
  return new Map(Object.keys(words).map((k): [string, string] => [k, Object.hasOwn(NAMED, k) ? NAMED[k] : `Text ${++more}`]));
};
const amounts = (s: string, w: Words) => numbersIn(s, w.it.language).filter((x) => x.amount).map((x) => x.value);
export type Typed = { next: Words; left: string[]; lost: string[] }; // left: sounds that had to go. lost: pages that no longer stand behind anything
// `still`: which of leansOn() the person says are still true of the new words.
export const typed = (w: Words, n: number, b: Body, still: number[], today: string): Typed => {
  const was = unitOf(w, n);
  if (was === undefined) throw new Refused("This line was removed. Reload the page");
  let next: Words, fresh: [was: string, now: string][];
  if (w.kind === "story") {
    const l = w.it.lines[n - 1], caption = one(b.caption), own = b[`voice-${n}`] === "own" ? one(b.say) : undefined;
    if (!caption) throw new Refused("A line can’t be empty");
    if (own === "") throw new Refused("Write what the voice should say");
    const same = caption === l.caption, keeps = b[`voice-${n}`] === "keep" || same;
    const say = own ? (TAG.test(own) ? own : `${TAG.exec(l.say ?? "")?.[0] ?? ""}${own}`) : keeps ? (l.say ?? l.caption) : l.say && TAG.test(l.say) ? `${TAG.exec(l.say)![0]}${caption}` : undefined;
    next = { kind: "story", it: { ...w.it, lines: w.it.lines.map((x, i) => (i === n - 1 ? { caption, ...(say && say !== caption ? { say } : {}), ...(x.stay ? { stay: true as const } : {}), ...(x.photo ? { photo: true as const } : {}) } : x)) } };
    fresh = [[l.caption, caption]];
  } else if (n === 0) {
    const caption = whole(b.caption);
    if (!caption) throw new Refused("The caption can’t be empty");
    next = { ...w, it: { ...w.it, caption } };
    fresh = [[w.it.caption, caption]];
  } else {
    const s = was as Slide, words = Object.fromEntries(Object.entries(s.words).map(([k, old]) => [k, b[`w-${k}`] === undefined ? old : one(b[`w-${k}`])]));
    const empty = Object.keys(words).filter((k) => !words[k]);
    const labels = labelsOf(s.words);
    if (empty.length) throw new Refused(`${and(empty.map((k) => `“${labels.get(k)}”`))} can’t be empty. To remove ${empty.length > 1 ? "one" : "it"}, ask for a change instead`);
    next = { ...w, it: { ...w.it, slides: w.it.slides.map((x, i) => (i === n - 1 ? { ...x, words } : x)) } };
    fresh = Object.keys(words).filter((k) => words[k] !== s.words[k]).map((k) => [s.words[k], words[k]]);
  }
  if (Math.max(...fresh.map(([, now]) => now.length), 0) > MOST) throw new Refused(`Your text is too long. The limit is ${MOST.toLocaleString("en-GB")} characters`);
  if (printOf(next, n) === printOf(w, n)) throw new Refused("You have not changed anything");

  // What stood behind the old words: carried over where the person said so, and otherwise gone.
  const over = new Map<Leans, string>();
  leansOn(w, n).forEach((l, i) => {
    if (says(next, l.was)) return;
    const to = still.includes(i) ? (fresh.find(([old]) => old.includes(l.was)) ?? fresh.find(([old]) => l.was.includes(old)) ?? fresh[0])?.[1] ?? "" : "";
    if (l.sort === "answer" && !to) throw new Refused(`This line answers a viewer question: “${l.about}”. If your new text still answers it, tick the box. If not, ask for a change instead`);
    const known = new Set([...amounts(l.was, w), ...amounts(l.about, w)]), more = l.sort === "source" && to ? amounts(to, w).filter((v) => !known.has(v)) : [];
    if (more.length) throw new Refused(`The notes from ${host(l.url!)} do not mention ${more.join(" or ")}. Remove the number, or ask for a change so that ${ASSISTANT.name} finds a source`);
    over.set(l, to);
  });
  const moved = (was: string, sort: Leans["sort"], url?: string) => {
    const l = [...over.keys()].find((x) => x.was === was && x.sort === sort && x.url === url);
    return l ? over.get(l)! : was;
  };
  const backs = (all: string[], url: string) => [...new Set(all.map((x) => moved(x, "source", url)).filter(Boolean))];
  const left: string[] = [], lost: string[] = [];
  if (next.kind === "story") {
    const it = next.it, sources = it.sources.flatMap((s) => {
      const now = s.backs && backs(s.backs, s.url);
      if (s.backs?.length && !now!.length && !s.shows?.length) return lost.push(host(s.url)), [];
      return [{ ...s, ...(now ? { backs: now } : {}) }];
    });
    const done: Story = { ...it, sources, ...(it.questions ? { questions: it.questions.map((q) => ("answer" in q ? { ...q, answer: moved(q.answer, "answer") } : q)) } : {}) };
    next = { kind: "story", it: withoutLost(w.it as Story, done, left) };
  } else {
    const facts = next.it.facts.flatMap((f) => {
      const now = backs(f.backs, f.url);
      return f.backs.length && !now.length ? (lost.push(host(f.url)), []) : [{ ...f, backs: now }];
    });
    const own = next.it.own?.filter((o) => says(next, o) || !says(w, o));
    next = { ...next, it: { ...next.it, facts, ...(own ? { own } : {}) } as Carousel };
  }
  const wrong = newProblems(judge(w, today).problems, judge(next, today).problems);
  if (wrong.length) throw new Refused(`Not saved. ${wrong.map(plainProblem).map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join(". ")}`);
  return { next, left, lost };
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
  const lang = w.it.language, leans = leansOn(w, n), recorded = w.kind === "story" && voiceOn(ctx.root, slug, w.it).recorded, again = w.kind === "story" ? `about ${credits(spokenText(w.it.lines).length)} ElevenLabs credits` : "";
  const inputs = typeof u === "string" ? field("caption", "The caption", { value: u, rows: 8, lang })
    : "caption" in u ? `${field("caption", "Text on the screen", { value: u.caption, rows: 3, lang })}${u.say && u.say !== u.caption ? `<p class="soft">${spoken(u.say, w)}</p>` : ""}
${choose(`voice-${n}`, [{ value: "same", label: "The new text", note: recorded ? `You record it again in the ${STEP.voice} step, for ${again}` : "Nothing is recorded yet, so this is free" }, { value: "keep", label: "What it says now", note: "Only the text on the screen changes" }, { value: "own", label: "Something else" }], "same", "What should the voice say?")}
${field("say", "Text for the voice", { rows: 2, lang })}`
      : Object.entries(u.words).map(([k, v]) => field(`w-${k}`, labelsOf(u.words).get(k)!, { value: v, rows: v.length > 60 ? 3 : v.length > 32 ? 2 : undefined, lang })).join("") || `<p class="soft">This slide has only places and times. Describe the change you want below.</p>`;
  const still = tick("still", [...leans.map((l, i) => ({ value: String(i), label: l.sort === "answer" ? `It still answers the viewer question: ${l.about}` : `${host(l.url!)} still supports it${l.about ? `: ${l.about}` : ""}`, note: `“${l.was}”` })),
    { value: "nofact", label: "The new text has no facts in it", note: "A number always needs a source" }], [], "Is your new text still right? Tick what is true.");
  const ask = byHand(ctx.root, slug, FILE[w.kind]) ? `${LOST} Save it?` : undefined;
  return group(`${inputs}${still}<div class="acts">${act("Save the text", "words/type", { slug, n, version, print: printOf(w, n), from }, { off, ask, quiet: true })}</div>`, `type-${w.kind}-${n}`);
};

// ---- saving it ----
const and = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
export const typeWords: Action = async (ctx, b) => {
  const slug = text(b, "slug"), n = number(b, "n"), { w, version } = await loadWords(ctx, slug), today = dayOf(ctx.now), before = await stateOf(ctx.memory, ctx.root, slug);
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print || version !== b.version) throw new Refused("This page is out of date. Copy your text, then reload the page");
  const still = (Array.isArray(b.still) ? b.still : []).map(Number), { next, left, lost } = typed(w, n, b, still, today);
  const had = new Set(judge(w, today).alone.map((a) => a.text)), whys = judge(next, today).alone.filter((a) => !had.has(a.text)).map((a) => ({ text: a.text, why: "You wrote this yourself" }));
  free(ctx, slug);
  keepWords(ctx.memory, ctx.root, slug, next, { version, r: { part: "one", n, print: printOf(w, n), how: "own", given: { sources: [] } }, whys, now: ctx.now });
  // The yes that Words would ask for, given where it was typed. Never for a number, and only for what is new here.
  const own = toldOf(ctx.memory, slug, judge(next, today).alone).filter((t) => !had.has(t.text) && !t.agreed && t.sort === "nofact" && !amounts(t.text, next).length);
  if (own.length && Array.isArray(b.still) && b.still.includes("nofact")) ctx.memory.agree(slug, own.map((t) => t.text));
  const saved = [`${nameOf(w, n)} is saved`, ...(left.length ? [`Sounds removed, because their text is gone: ${and(left)}`] : []), ...(lost.length ? [`Sources removed: ${and([...new Set(lost)])}`] : [])].join(". ");
  if (b.from !== "preview") return { say: `${saved}.` };
  // In Preview what was approved before stays approved for all but these words, which the person has just written and
  // answers for. What the check wants a yes to is asked in Words, as for any other words.
  const j = judge(next, today), open = j.problems.length || toldOf(ctx.memory, slug, j.alone).some((t) => !t.agreed) || sweptOf(ctx.memory, slug, j.sweeping).some((t) => !t.agreed);
  if (!before.approved.includes("words")) return { say: `${saved}. The preview shows your new text.` };
  if (open) return { go: `/create/${slug}/words`, say: `${saved}. Some text has no source yet. Check it below.` };
  await approve(ctx.memory, ctx.root, slug, "words", (await stateOf(ctx.memory, ctx.root, slug)).prints.words, ctx.now);
  if (before.approved.includes("photos")) await approve(ctx.memory, ctx.root, slug, "photos", (await stateOf(ctx.memory, ctx.root, slug)).prints.photos, ctx.now);
  else if (withPhotos(before.look)) return { say: `${saved}.` };
  const { job } = await lookStep.actions.draw(ctx, { slug });
  return { job, say: `${saved}. The preview shows your new text. Jauntcut is checking the pictures again.` };
};
