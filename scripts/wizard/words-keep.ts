// Reads a post's words for the Words step, and puts new ones in: the file, the reasons of its lines without a
// source, and the photo searches. Used by the page when a person says yes, and by the job that writes an empty post.
import type { Carousel } from "../../src/carousel/schema";
import { spans } from "../../src/carousel/words";
import type { Language } from "../../src/language";
import type { Story } from "../../src/story/schema";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { loadCarousel, loadPost, loadStory, saveCarousel, saveStory, versionIn, wizardKind } from "./files";
import { keepSearches, searchesOf } from "./searches";
import { breaks, changesIn, clauseOf, doubtOf, ENDS, isJoin, isNot, isStated, isTurned, lostDoubt, type Read as Reading, sameSpelt, sameStem, says, sentenceOf, statedIn, worstOf } from "./spelling";
import { lookOf } from "./state";
import { type JobRecord, type NoSource, Refused } from "./types";
import { isCleared } from "./words-check";
import { type Alone, type Behind, behindIn, beyondScreen, fieldsOf, judge, judgedIn, looseHeard, looseIn, measured, type OneResult, otherWords, partIn, putAll, putOne, RESULT, type Result, searchesIn, type Step, stepsOf, type StoredAll, type StoredOne, type Sweep, textsBy, tidy, within, WORD, type Words } from "./words-shape";
import { pairsOf, placeOf } from "./words-voice";

export const FILE = { story: "story.ts", carousel: "carousel.ts" } as const;
export const loadWords = async ({ root, memory }: { root: string; memory: Memory }, slug: string): Promise<{ w: Words; version: string }> => {
  const kind = wizardKind(root, slug), version = versionIn(root, slug, FILE[kind]);
  if (!version) throw new Refused("The text of this post could not be found");
  const w: Words = kind === "story" ? { kind, it: await loadStory(root, slug) } : { kind, it: await loadCarousel(root, slug), ...(lookOf(memory, root, slug) === "photos" ? { photos: true } : {}) };
  if (versionIn(root, slug, FILE[kind]) !== version) throw new Refused("The text is being changed right now. Try again in a moment");
  return { w, version };
};
// News is read again each time, and so is anything with a last day.
export const isNews = async (memory: Memory, root: string, slug: string) => {
  const id = memory.post(slug)?.idea;
  return (id !== undefined && memory.idea(id)?.idea.kind === "news") || (await loadPost(root, slug)).goodUntil !== undefined;
};
export const urlsOf = (w: Words) => new Set((w.kind === "story" ? w.it.sources : w.it.facts).map((s) => s.url));

// ---- lines that stand on no page ----
export type Told = Alone & { why: string; agreed: boolean; heard?: true; shows?: string }; // heard: only the voice says it, so it is not found in the text on the screen. shows: with it, the short words to show
// Words that a person said no page says, by a No to its old source. They are kept for the post beside the lines without a source, with
// DENIED as their reason, also once they are gone. BESIDE: words that came in next to such, which are asked about but not remembered.
// at: where they stand, and whether the person said there that they are fine. In the list that is "(6 no, 9 yes)" behind the reason.
const DENIED = "Its source does not say this", BESIDE = "It came in beside words without a source";
export const SAID_NO = "The old source does not say this"; // the reason of a text that stands on no page since such a No
export const HEARD = "Only the voice says this"; // the reason of words that are open in what the voice says beyond the screen
export type Denied = { text: string; said: boolean; at: Map<number, boolean>; yes?: boolean }; // yes: agreed to, wherever that was
const rowOf = ({ text, why, agreed }: NoSource): Denied | undefined => {
  const said = why.startsWith(DENIED);
  if (!said && !why.startsWith(BESIDE)) return undefined;
  const at = new Map([...why.slice((said ? DENIED : BESIDE).length).matchAll(/(\d+) (yes|no)/g)].map(([, n, is]): [number, boolean] => [Number(n), is === "yes"]));
  return { text, said, at, yes: at.size ? [...at.values()].every(Boolean) : agreed };
};
const whyOf = ({ said, at }: Denied) => `${said ? DENIED : BESIDE}${at.size ? ` (${[...at].map(([n, yes]) => `${n} ${yes ? "yes" : "no"}`).join(", ")})` : ""}`;
export const openOf = (memory: Memory, slug: string): Denied[] => memory.noSource(slug).flatMap((l) => rowOf(l) ?? []);
// Slides that change places take along what was said of words on them. `to`: from the old place to the new one. All else that is kept is by its words.
export const moveOpen = (memory: Memory, slug: string, to: (n: number) => number) =>
  memory.keepNoSource(slug, memory.noSource(slug).map((l) => { const r = rowOf(l); return { text: l.text, why: r ? whyOf({ ...r, at: new Map([...r.at].map(([n, yes]) => [to(n), yes])) }) : l.why }; }));
const unitsOf = (w: Words) => [...(w.kind === "story" ? w.it.lines : w.it.slides).map((_, i) => i + 1), ...(w.kind === "carousel" ? [0] : [])];
// All texts of a line or slide, with what only the voice says of it, and what of some words is open in them.
const allTexts = (w: Words, n: number): string[] => behindIn(w, n).map((t) => t.text);
const openIn = (w: Words, n: number, words: string, alone: Alone[] = []): { text: string; heard?: true }[] => [...looseIn(w, n, words, alone).map((text) => ({ text })), ...looseHeard(w, n, words).map((text) => ({ text, heard: true as const }))];
// Where such words stand with nothing behind them. What is noted for a line counts before what only reads the same there.
const standing = (rows: Denied[], w: Words, alone: Alone[] = []): Open[] => unitsOf(w).flatMap((n) => {
  const all: Open[] = [];
  for (const known of [true, false]) for (const r of rows.filter((x) => x.at.has(n) === known)) for (const { text, heard } of openIn(w, n, r.text, alone)) {
    const same = all.find((x) => x.text === text), agreed = known ? r.at.get(n)! : !!r.yes;
    if (same && known) same.agreed &&= agreed;
    else if (!same && (known || !all.some((x) => x.text.includes(text) || text.includes(x.text)))) all.push({ text, n, agreed, said: r.said, ...(heard ? { heard } : {}) });
  }
  // On the screen they may stand only inside words that were agreed to, "some say" and all. Then it is the voice that is asked about.
  const covered = (text: string) => all.some((x) => x.agreed && !x.heard && x.text !== text && spans(allTexts(w, n)[0], text).every((at) => within(at, spans(allTexts(w, n)[0], x.text))));
  return all.map((x) => (!x.agreed && !x.heard && covered(x.text) && looseHeard(w, n, x.text).includes(x.text) ? { ...x, heard: true as const } : x));
});
export const toldOf = (memory: Memory, slug: string, alone: Alone[]): Told[] => {
  const kept = new Map(memory.noSource(slug).map((l): [string, NoSource] => [l.text, l])), cleared = isCleared(memory, slug), rows = openOf(memory, slug), w = judgedIn(alone), seen = new Set(alone.map((a) => a.text));
  // What is agreed to is the words with their reason, so a reason that changed is asked about again.
  return [...alone.map((a): Told => {
    const had = kept.get(a.text), row = had && rowOf(had), was = row ? (row.said ? SAID_NO : "") : had?.why, why = a.why ?? was ?? "";
    return { ...a, why, agreed: ((row ? (row.at.get(a.n) ?? !!row.yes) : !!had?.agreed) && was === why) || (!row && a.sort === "nofact" && cleared(a.text, why)) }; // cleared: by the fact check, for just this reason. A No of a person is never cleared by it
  }), ...(w ? standing(rows, w, alone) : []).map(({ text: x, n, agreed, heard }): Told => {
    // The same words in two lines are two questions, so the second one is told apart by the words around it.
    const text = [x, ...(seen.has(x) ? longer(w!, n, x) : [])].find((t) => !seen.has(t)) ?? x;
    seen.add(text);
    return { text, n, sort: "nofact", why: heard ? HEARD : "", agreed, ...(heard ? { heard, shows: x } : {}) };
  })];
};
const longer = (w: Words, n: number, words: string): string[] => allTexts(w, n).filter((t) => t.includes(words)).flatMap((t) => [...t.split(new RegExp(`(?<=${ENDS.source})`)).filter((s) => s.includes(words)).map((s) => tidy(s, w.it.language)), t]);
// A yes to a text is one to the words in it that no source says, too. It answers for its own line and no other.
export const sayYes = (memory: Memory, slug: string, w: Words, yes: Told[], alone: Alone[]) => {
  const rows = openOf(memory, slug);
  for (const { text, n } of yes) {
    const inside = rows.filter((r) => text.includes(r.text) && allTexts(w, n).some((t) => t.includes(r.text)));
    for (const r of inside) r.at.set(n, true);
    if (!inside.length && !alone.some((a) => a.text === text)) rows.push({ text, said: rows.some((r) => r.said && r.text.includes(text)), at: new Map([[n, true]]) });
  }
  memory.keepNoSource(slug, [...rows.map((r) => ({ text: r.text, why: whyOf(r) })), ...memory.noSource(slug).filter((l) => !rowOf(l))]);
};

// ---- what a change of the text leaves open ----
// One rule holds for every change, by hand, by the assistant or in a whole new version: what is new in a text, says something and has no
// source behind it is open, if it says the same as words that were said no to anywhere in the post, or came into a line or slide where a
// No was said or words are open. So is what is left of such words, in whatever order or place. What the voice says beyond the screen is a
// text of its line like the others. Words that were agreed to stay so while they stand whole, or nothing new and nothing that turns them
// comes among them, and no doubt goes. Everything else is asked about no more than it was.
export type Open = { text: string; n: number; agreed: boolean; said: boolean; fresh?: boolean; told?: boolean; heard?: true }; // fresh: not open in just these words before. told: the old source of this very text does not say it

type Kind = "old" | "agreed" | "open" | "new";
type Word = Reading & { is: Kind; said?: boolean; claim?: "like" | "same" }; // claim: it says what was said no to
type Stand = { from: number; to: number; agreed: boolean; said: boolean };
type Read = Behind & { words: Word[]; stand: Stand[]; no: [number, number][] }; // no: where words stood whose page was said no to
export type Compared = { on: boolean; no: boolean; now: Read[]; lost: boolean }; // on: something in it is open, or words that were agreed to changed. lost: nothing is left of the open words
type Point = { text: string; agreed: boolean; said: boolean; no?: true; moved?: true }; // moved: from another line, so it counts here only where it stands whole
const wordsAt = (text: string, l?: Language): Word[] => [...text.matchAll(WORD)].map((m) => ({ from: m.index, to: m.index + m[0].length, key: keyOf(m[0], l), little: !says(m[0], l), is: "new" }));
const loudIn = (words: Word[], l?: Language) => [...new Set(words.filter((w) => !w.little && !isNot(w.key, l)).map((w) => w.key))];
// Whether some words say what others that were said no to did: half of those, or half of them. "same": all of those, or all but one.
const likeIn = (words: string[], denied: string[], l?: Language): "like" | "same" | undefined => {
  const both = denied.filter((x) => words.some((y) => sameStem(x, y, l))).length;
  if (both && both >= denied.length - Number(denied.length > 2)) return "same";
  return both && (both * 2 >= denied.length || (both > 1 && both * 2 >= words.length)) ? "like" : undefined;
};
// What was said no to: all of it, and each part of a long one, cut at its commas and joining words. One word of a part is no claim.
type Claim = { words: string[]; part?: true };
const claimsOf = (text: string, l?: Language): Claim[] => {
  const all = wordsAt(text, l), parts: Word[][] = [[]];
  all.forEach((w, i) => { if (isJoin(w.key, l) || (i && /[,;:—–]/.test(text.slice(all[i - 1].to, w.from)))) parts.push([]); parts.at(-1)!.push(w); });
  const whole = loudIn(all, l), cut = parts.map((p) => loudIn(p, l)).filter((p) => p.length > 1 && p.length < whole.length);
  return [{ words: whole }, ...cut.map((words): Claim => ({ words, part: true }))];
};
const hasOf = (words: string[], key: string, l?: Language) => words.some((x) => sameStem(x, key, l));
const claimIn = (words: string[], c: Claim, l?: Language) => (c.part && c.words.filter((x) => hasOf(words, x, l)).length < 2 ? undefined : likeIn(words, c.words, l));
// Where words stand whole and in their order, whatever capitals and marks are around them.
const wholeIn = (words: Word[], keys: string[], free: (i: number) => boolean = () => true) => (keys.length ? words.findIndex((_, i) => keys.every((k, j) => words[i + j]?.key === k && free(i + j))) : -1);
const keyOf = (s: string, l?: Language) => { const x = s.normalize("NFC").toLowerCase().replace(/['’‘]/g, ""); return l ? x : sameSpelt(x); };
const lastLoud = (words: Word[]) => words.reduce((at, w, i) => (w.little ? at : i), -1);

const comparing = (was: Words, next: Words, old: number[], n: number, points: Point[], rows: Denied[]): Compared => {
  const l = next.it.language, olds = old.flatMap((x) => behindIn(was, x)), before = olds.map((t) => t.text), texts = behindIn(next, n), others = otherWords(was, next, old[0] ?? n);
  const mine = before.map((text) => points.filter((p) => !p.moved).map((p) => ({ p, at: spans(text, p.text) })));
  const a = before.map((text, t) => wordsAt(text, l).map((w): Word => {
    const within = mine[t].filter((x) => x.at.some(([s, e]) => s < w.to && e > w.from)).map((x) => x.p), p = within.find((x) => !x.agreed) ?? within[0];
    return { ...w, is: !p ? "old" : p.agreed ? "agreed" : "open", said: within.some((x) => x.said && x.agreed === p!.agreed) };
  }));
  const b = texts.map((t, k): Read => ({ ...t, words: wordsAt(t.text, l), stand: [], no: points.filter((p) => p.no && !t.shown).flatMap(({ text: x }): [number, number][] => {
    const { text } = t, from = next.kind === "story" || before.length === texts.length ? before[k] ?? "" : before.find((o) => o.includes(x)) ?? "";
    if (!from.includes(x)) return [];
    if (n || next.kind === "story") return [[0, text.length]];
    const place = placeOf(from, x, text), i = place === undefined ? -1 : text.indexOf(place); // a caption is long, so there it is the place itself
    return i < 0 ? [] : [[i, i + place!.length]];
  }) }));
  const from = a.flat(), into = b.flatMap((t) => t.words), textOf = (w: Word) => b.find((t) => t.words.includes(w))!, used = new Set<Word>(), seen = new Set<Word>();
  const same = (o: Word, w: Word) => { w.is = o.is; w.said = o.said; used.add(o); seen.add(w); };
  // Of what the voice says only that counts which the screen does not. The old page of a text still says what the voice goes on saying.
  a.forEach((all, t) => { for (const w of all) if (olds[t].shown && within([w.from, w.to], olds[t].shown!)) used.add(w); });
  for (const t of b) if (t.shown) for (const w of t.words) if ([...t.shown, ...points.filter((p) => p.no).flatMap((p) => spans(t.text, p.text))].some(([s, e]) => s <= w.from && w.to <= e)) { w.is = "old"; seen.add(w); }
  // First those that stand whole. A "not" that came before them in their sentence turns them all the same, and so does a doubt that went.
  const stood = new Set<Point>();
  for (const p of points) {
    if (p.no) continue;
    const keys = wordsAt(p.text, l).map((w) => w.key), nots = (words: Word[], i: number, text: string) => { let k = i; while (k && !breaks(text, words[k - 1], words[k])) k--; return words.slice(k, i).filter((w) => isNot(w.key, l)).length; };
    const home = a.map((words, t) => ({ words, t, i: wholeIn(words, keys, (i) => !used.has(words[i])) })).find((x) => x.i >= 0);
    for (const t of b) {
      const i = wholeIn(t.words, keys, (k) => !seen.has(t.words[k]));
      if (i < 0 || (p.agreed && nots(t.words, i, t.text) > (home ? nots(home.words, home.i, before[home.t]) : 0))) continue;
      if (p.agreed && home && lostDoubt(statedIn(before[home.t], home.words, home.words[home.i + keys.length - 1], l), statedIn(t.text, t.words, t.words[i + keys.length - 1], l), l)) continue;
      const here = t.words.slice(i, i + keys.length);
      here.forEach((w, j) => { w.is = p.agreed ? "agreed" : "open"; w.said = p.said; seen.add(w); if (home) used.add(home.words[home.i + j]); });
      t.stand.push({ from: here[0].from, to: here.at(-1)!.to, agreed: p.agreed, said: p.said });
      stood.add(p);
      break;
    }
  }
  const o = from.filter((w) => !used.has(w)), w = into.filter((x) => !seen.has(x)), raw = (all: Word[], text: (x: Word) => string) => all.map((x) => text(x).slice(x.from, x.to)).join(" "), oldText = (x: Word) => before[a.findIndex((t) => t.includes(x))], newText = (x: Word) => textOf(x).text;
  const pairs = pairsOf(o.map((x) => x.key), w.map((x) => x.key));
  let i = 0, k = 0;
  for (const [x, y] of [...pairs, [o.length, w.length]]) {
    // Between two words that stayed, a mistake that was put right is the same word still.
    if (x > i && y > k) {
      const spelt = worstOf(changesIn(raw(o.slice(i, x), oldText), raw(w.slice(k, y), newText), others, l, before.join("\n"))), kind = (["open", "agreed", "old"] as const).map((q) => o.slice(i, x).find((z) => z.is === q)).find(Boolean)!;
      if (!spelt || (spelt === 1 && kind.is === "old")) {
        o.slice(i, x).forEach((z) => used.add(z));
        w.slice(k, y).forEach((z) => { z.is = kind.is; z.said = kind.said; seen.add(z); });
      }
    }
    if (x < o.length) same(o[x], w[y]);
    [i, k] = [x + 1, y + 1];
  }
  // What was agreed to was so in its own words: one that turns them, come or gone among them, makes another statement of it.
  const partner = new Map(pairs.map(([x, y]) => [o[x], w[y]]));
  for (const p of points) {
    if (!p.agreed || p.moved || stood.has(p)) continue;
    const t = mine.findIndex((all) => all.some((x) => x.p === p && x.at.length)), at = t < 0 ? undefined : mine[t].find((x) => x.p === p)!.at[0];
    const kept = at ? a[t].filter((x) => !x.little && x.from >= at[0] && x.to <= at[1] && partner.has(x)) : [];
    if (!kept.length) continue;
    const ends = [kept[0], kept.at(-1)!].map((x) => partner.get(x)!), here = textOf(ends[0]);
    if (textOf(ends[1]) !== here) continue;
    const then = clauseOf(before[t], a[t], kept[0], kept.at(-1)!, l), now = clauseOf(here.text, here.words, ends[0], ends[1], l);
    const surer = lostDoubt(statedIn(before[t], a[t], kept.at(-1)!, l), statedIn(here.text, here.words, ends[1], l), l);
    if (surer || isTurned(then, now, (x) => partner.has(x), l)) for (const x of now) x.is = "new";
  }
  // Then those that only moved. Words that were agreed to were so in their own order, and a "not" turns what stands beside it.
  for (const x of w) {
    if (seen.has(x) || x.little || isNot(x.key, l)) continue;
    const y = (["open", "old"] as const).map((q) => o.find((z) => !used.has(z) && z.key === x.key && z.is === q)).find(Boolean);
    if (y) same(y, x);
  }
  // Where a "not" went, the word it stood by says something else now.
  o.forEach((x, at) => {
    if (used.has(x) || !isNot(x.key, l)) return;
    const near = pairs.find(([j, m]) => j > at && !w[m].little) ?? pairs.filter(([j, m]) => j < at && !w[m].little).at(-1);
    if (near) w[near[1]].is = "new";
  });
  // What says the same as words that were said no to, wherever those stand or stood. Once a new word is one of theirs, the old ones of its
  // sentence count too, as far as nothing stands behind them, and what is open then is all of the claim.
  const denied = rows.filter((r) => r.said || r.at.size).flatMap((r) => claimsOf(r.text, l));
  for (const t of b) {
    const held: [number, number][] = [...t.held, ...t.stand.map((s): [number, number] => [s.from, s.to])], free = (x: Word) => !held.some(([s, e]) => s < x.to && e > x.from);
    for (const run of runsIn(t)) {
      const news = run.filter((x) => x.is === "new" || (t.shown && x.is === "open")), words = loudIn(news, l), here = news.length ? sentenceOf(t.text, t.words, news[0]).filter(free) : [], all = loudIn(here, l);
      const found = denied.flatMap((d) => { const how = claimIn(words, d, l) ?? (loudIn(news.filter(free), l).some((x) => hasOf(d.words, x, l)) ? claimIn(all, d, l) : undefined); return how ? [{ d, how }] : []; });
      if (!found.length) continue;
      const claim = found.some((x) => x.how === "same") ? "same" : "like", ours = here.filter((x) => news.includes(x) || (!x.little && x.is !== "open" && found.some(({ d }) => hasOf(d.words, x.key, l))));
      const from = ours[0]?.from ?? 0, to = ours.at(-1)?.to ?? 0, known = here.filter((x) => x.is === "old" || x.is === "agreed").some((x) => x.from >= from && x.to <= to && measured(t.text.slice(x.from, x.to), next).length);
      for (const x of news) x.claim = claim;
      if (!known) for (const x of here) if (x.from >= from && x.to <= to && x.is !== "open") { x.is = "new"; x.claim = claim; }
    }
  }
  const own = points.filter((p) => !p.moved), open = own.filter((p) => !p.agreed && !p.no);
  return { on: own.some((p) => !p.agreed || !stood.has(p)), no: points.some((p) => p.no), now: b, lost: open.length > 0 && !into.some((x) => !x.little && x.is === "open") };
};
// The words of a new text that did not stand there before, with the little ones among them, up to where a sentence ends.
const runsIn = ({ text, words, stand }: Read, off: [number, number][] = []): Word[][] => {
  const all: Word[][] = [[]], held = [...stand.map((s): [number, number] => [s.from, s.to]), ...off];
  words.forEach((w, i) => {
    if (i && breaks(text, words[i - 1], w)) all.push([]);
    if (/[#@]$/.test(text.slice(0, w.from)) || held.some(([a, z]) => a < w.to && z > w.from) || (!w.little && w.is === "old")) all.push([]);
    else all.at(-1)!.push(w);
  });
  return all.filter((run) => run.some((w) => !w.little));
};
// The stretches of the new texts that are open, or agreed to. held: where a source stands. stood: whether words were in the post already.
const stretches = (c: Compared, n: number, { all, stood, l }: { all: boolean; stood: (words: Word[]) => boolean; l?: Language }): Open[] => c.now.flatMap((t) => runsIn(t, t.held).flatMap((found): Open[] => {
  const run = [...found], old = (w?: Word) => w?.little && w.is === "old";
  while (run[0]?.little && (isJoin(run[0].key, l) || (old(run[0]) && !/^(?:the|an?)$/.test(run[0].key)))) run.shift();
  while (old(run.at(-1))) run.pop();
  // An "and then they were" at its end leads on to other words.
  const end = lastLoud(run) + 1, join = run.findIndex((w, k) => k >= end && isJoin(w.key, l)), words = join < 0 ? run : run.slice(0, join), loud = words.filter((w) => !w.little), claim = loud.some((w) => w.claim);
  // What is asked about only because a claim is nowhere to be found has to be one of its own, or a whole sentence: a livelier word is none.
  const alone = () => { const whole = sentenceOf<Word>(t.text, t.words, words[0]); return whole.every((w) => found.includes(w)) && isStated(whole, l); };
  if (!(c.on || claim || (all && (loud.filter((w) => w.is === "new").length > 1 || alone()))) || (loud.every((w) => w.is === "new") && stood(words)) || (t.shown && loud.every((w) => within([w.from, w.to], t.shown!)))) return []; // what the voice only reads off the screen is asked about there
  const from = words[0].from, to = words.at(-1)!.to, was = loud.some((w) => w.said && w.is === "open");
  return [{ text: tidy(t.text.slice(from, to), l), n, agreed: loud.every((w) => w.is === "agreed"), said: claim || loud.some((w) => w.said) || c.no || c.lost || all, fresh: true, told: was || t.no.some(([a, z]) => a < to && z > from), ...(t.shown ? { heard: true as const } : {}) }];
}));
// The words of a new text that a page is tied to by a Yes, where others of it are open: without those, and where that Yes is about all of
// the text (`whole`) only the parts that still hold something of what the page was read for, or a number that it gives (`gives`).
export const tiedTo = (c: Compared, s: string, was: string, whole: boolean, gives: (words: string) => boolean, l?: Language): string[] => {
  const t = c.on || c.now.some((x) => x.words.some((w) => w.claim === "same")) ? c.now.find((x) => x.text.includes(s)) : undefined;
  if (!t) return [s];
  const mine = new Set(wordsAt(was, l).filter((w) => !w.little).map((w) => w.key)), at = t.text.indexOf(s), kept: [number, number][] = [];
  const own = (w: Word) => !w.little && mine.has(w.key), others = (w: Word) => !w.little && (w.is === "open" || w.claim === "same") && !mine.has(w.key);
  let from = at;
  const parts = s.split(/(?<=[,;:.!?।—–]\s+)/).map((p) => { const to = from + p.length, words = t.words.filter((w) => w.from >= from && w.to <= to), part = { from, to, words }; from = to; return part; });
  if (!parts.some((p) => p.words.some(own))) return [s];
  const add = (a: number, z: number) => { if (kept.at(-1)?.[1] === a) kept.at(-1)![1] = z; else kept.push([a, z]); };
  for (const p of parts) {
    if (!p.words.some(others)) { if (!c.on || p.words.some(own) || !whole || gives(t.text.slice(p.from, p.to)) || !p.words.some((w) => !w.little && w.is === "new")) add(p.from, p.to); continue; }
    if (!p.words.some(own)) continue;
    // Both in one part: cut at the words that are open, with those that came around them.
    let start = p.from;
    for (let i = 0; i < p.words.length; i++) {
      if (own(p.words[i]) || p.words[i].is === "old") continue;
      let k = i;
      while (k + 1 < p.words.length && !own(p.words[k + 1]) && p.words[k + 1].is !== "old") k++;
      if (p.words.slice(i, k + 1).some(others)) { if (p.words[i].from > start) add(start, p.words[i].from); start = p.words[k].to; }
      i = k;
    }
    if (p.to > start) add(start, p.to);
  }
  const left = kept.map(([a, z]) => tidy(t.text.slice(a, z), l)).filter((x) => says(x, l));
  return left.length ? left : [s];
};
// Which line or slide of one version is which of the other. In a whole new version that is read off their words, wherever they stand:
// first those that are the same, then those most alike. One that has none like it is new.
type Pair = { old?: number; now: number; same: boolean };
const pairsIn = (was: Words, next: Words, n: number | undefined): Pair[] => {
  if (n !== undefined) return unitsOf(next).map((x) => ({ old: x, now: x, same: x !== n }));
  const l = next.it.language, read = (w: Words) => new Map(unitsOf(w).filter(Boolean).map((x) => [x, allTexts(w, x).join("\n")])), a = read(was), b = read(next), all: Pair[] = [];
  const pair = (old: number, now: number, same: boolean) => { a.delete(old); b.delete(now); all.push({ old, now, same }); };
  if (was.kind === "carousel" && next.kind === "carousel") all.push({ old: 0, now: 0, same: was.it.caption === next.it.caption });
  const [xs, ys] = [[...a.keys()], [...b.keys()]];
  for (const [i, k] of pairsOf([...a.values()], [...b.values()])) pair(xs[i], ys[k], true);
  for (const [k, text] of [...b]) { const i = [...a].find(([, t]) => t === text)?.[0]; if (i !== undefined) pair(i, k, true); }
  const loud = (all: Map<number, string>) => [...all].map(([x, t]) => ({ x, words: loudIn(wordsAt(t, l), l) })), olds = loud(a), news = loud(b);
  const alike = olds.flatMap((o) => news.map((w) => ({ o: o.x, w: w.x, much: (2 * o.words.filter((x) => w.words.includes(x)).length) / (o.words.length + w.words.length || 1) }))).filter((x) => x.much >= 0.3).sort((p, q) => q.much - p.much || Math.abs(p.o - p.w) - Math.abs(q.o - q.w));
  for (const { o, w } of alike) if (a.has(o) && b.has(w)) pair(o, w, false);
  return [...all, ...[...b.keys()].map((now) => ({ now, same: false }))];
};
// All words that are open or agreed to once `was` has become `next`: by a change of line n, or with none by a whole new version. rows: what
// is known of the post. no: words of line n whose page a person has just said no to.
export const openAfter = (was: Words, next: Words, n: number | undefined, rows: Denied[], no: string[] = []): Open[] => {
  const l = next.it.language, here = standing(rows, was);
  if (!rows.length && !no.length) return [];
  const pairs = pairsIn(was, next, n), keysOf = (s: string) => wordsAt(s, l).map((w) => w.key), holds = (w: Words, x: number | undefined, text: string) => x !== undefined && allTexts(w, x).some((t) => wholeIn(wordsAt(t, l), keysOf(text)) >= 0);
  const changed = pairs.filter((p) => !p.same).map(({ old, now }) => {
    // One that a whole new version took to another line stays agreed to there.
    const moved = n === undefined ? here.filter((p) => p.agreed && p.n !== old && !holds(next, pairs.find((x) => x.old === p.n)?.now, p.text)) : [];
    const points: Point[] = [...here.filter((p) => p.n === old), ...no.map((text): Point => ({ text, agreed: false, said: true, no: true })), ...moved.map((p): Point => ({ ...p, moved: true }))];
    return { now, c: comparing(was, next, old === undefined ? [] : [old], now, points, rows) };
  });
  // Words that were open and are found nowhere in a whole new version may be said in others now, so all that is new in it is asked about.
  const left = (text: string) => { const words = loudIn(wordsAt(text, l), l); return changed.some(({ c }) => c.now.some((t) => t.stand.some((s) => !s.agreed && likeIn(loudIn(wordsAt(t.text.slice(s.from, s.to), l), l), words, l)) || runsIn(t).some((run) => likeIn(loudIn(run, l), words, l)))); };
  const all = n === undefined && here.some((p) => !p.agreed && !pairs.some((x) => x.same && x.old === p.n) && !left(p.text));
  // In a whole new version words that only stand in another line now are not new.
  const texts = n === undefined ? unitsOf(was).map((x) => ({ x, texts: allTexts(was, x).map((t) => wordsAt(t, l)) })) : [];
  const stood = (words: Word[]) => { const first = words.findIndex((w) => !w.little), keys = words.slice(first, lastLoud(words) + 1).map((w) => w.key), has = (s: string) => { const own = keysOf(s).join(" "), it = keys.join(" "); return ` ${own} `.includes(` ${it} `) || ` ${it} `.includes(` ${own} `); }; return texts.some(({ x, texts: ts }) => ts.some((t) => wholeIn(t, keys) >= 0) && !here.some((p) => p.n === x && has(p.text))); };
  const open = [...pairs.filter((p) => p.same).flatMap(({ old, now }) => here.filter((p) => p.n === old).flatMap((p) => openIn(next, now, p.text).map((x): Open => ({ agreed: p.agreed, said: p.said, n: now, ...x })))),
    ...changed.flatMap(({ now, c }) => [...c.now.flatMap((t) => t.stand.flatMap((s) => openIn(next, now, t.text.slice(s.from, s.to)).map((x): Open => ({ ...x, n: now, agreed: s.agreed, said: s.said, told: s.said && !s.agreed })))), ...stretches(c, now, { all, stood, l })])];
  const once = new Map<string, Open>();
  for (const p of open) { const key = `${p.n} ${p.text}`, had = once.get(key); once.set(key, had ? { ...p, agreed: p.agreed && had.agreed, said: p.said || had.said, told: p.told || had.told, heard: p.heard && had.heard } : p); }
  return [...once.values()];
};
// What the voice says beyond the screen since its own words for line n were typed: the parts of its sentences with a word in them that neither
// the screen nor the voice had before. Nobody else asks about those, as what stands on the screen is all that the check reads. An "Imagine that"
// states nothing, and a doubt claims nothing.
export const newlyHeard = (was: Words, next: Words, n: number, open: Open[]): Open[] => {
  const l = next.it.language, heard = next.kind === "story" ? behindIn(next, n).find((t) => t.shown) : undefined;
  if (!heard) return [];
  const before = new Set(allTexts(was, n).flatMap((t) => wordsAt(t, l).map((w) => w.key))), all = wordsAt(heard.text, l), parts: Word[][] = [[]];
  all.forEach((w, i) => { if (i && (breaks(heard.text, all[i - 1], w) || /[,;:—–]/.test(heard.text.slice(all[i - 1].to, w.from)))) parts.push([]); parts.at(-1)!.push(w); });
  const fresh = (w: Word) => !w.little && !before.has(w.key) && !doubtOf(w.key, l) && !within([w.from, w.to], heard.shown!), claims = (p: Word[]) => { const news = p.filter(fresh).length; return news > 1 || (news === 1 && (isStated(p, l) || p.some((w) => !w.little && !fresh(w)))); };
  for (const p of parts) while (p[0]?.little && isJoin(p[0].key, l)) p.shift();
  const found = parts.filter(claims).flatMap((p) => looseHeard(next, n, tidy(heard.text.slice(p[0].from, p.at(-1)!.to), l))).filter((text) => wordsAt(text, l).some((w) => !before.has(w.key)));
  return [...new Set(found)].filter((text) => !open.some((p) => p.n === n && (p.text.includes(text) || text.includes(p.text)))).map((text) => ({ text, n, agreed: false, said: false, fresh: true, heard: true as const }));
};
export const compared = (was: Words, next: Words, n: number, rows: Denied[], no: string[]): Compared => comparing(was, next, [n], n, [...standing(rows, was).filter((p) => p.n === n), ...no.map((text): Point => ({ text, agreed: false, said: true, no: true }))], rows);
// What is known of the post after that. Words that were said no to stay known when they are gone, in all the ways they were said.
export const rowsAfter = (rows: Denied[], open: Open[]): Denied[] => {
  const all = new Map(rows.filter((r) => r.said).map((r): [string, Denied] => [r.text, { text: r.text, said: true, at: new Map() }]));
  for (const p of open) {
    const r = all.get(p.text) ?? { text: p.text, said: false, at: new Map<number, boolean>() };
    all.set(p.text, { ...r, said: r.said || p.said, at: r.at.set(p.n, p.agreed) });
  }
  return [...all.values()];
};
// The numbers in words that have just become open. No page behind these very words gives them, so the text can't be kept with them.
// One that the voice only reads off the screen has the source it has there, whatever words stand around it.
export const numbersOpen = (w: Words, open: Open[]): string[] => [...new Set(open.filter((p) => p.fresh && !p.agreed).flatMap((p) => (p.heard ? beyondScreen(w, p.n, p.text) : measured(p.text, w))).map((x) => x.said))];
// ---- lines that say more than a page may ----
export type Swept = Sweep & { key: string; why: string; agreed: boolean };
// What is confirmed is the line, its sweeping words and what its pages say. Any of them changed, it is asked again.
export const sweptOf = (memory: Memory, slug: string, sweeping: Sweep[]): Swept[] => {
  const kept = new Map(memory.noSource(slug).map((l): [string, NoSource] => [l.text, l])), cleared = isCleared(memory, slug), seen = new Set<string>();
  return sweeping.flatMap((s) => {
    const key = `${s.says.map((x) => `“${x}”`).join(", ")} in: ${s.text}`, had = kept.get(key);
    if (seen.has(key)) return [];
    seen.add(key);
    // A carousel's file holds no claims. One that another post noted later on the same page changes nothing here.
    const from = s.from.map(({ url, claim }) => {
      const known = claim === undefined ? memory.pagesRead(url).map((p) => p.claim) : [claim];
      return { url, claim: known.find((c) => had?.why.includes(`${url}: ${c}`)) ?? known[0] };
    }), why = from.map(({ url, claim }) => `${url}: ${claim ?? ""}`).join("\n");
    return [{ ...s, from, key, why, agreed: (!!had?.agreed && had.why === why) || cleared(key, why) }];
  });
};
// The list as it is kept: `told` are the texts that stand alone. Of the sweeping ones only those that were confirmed: the rest are worked out each time.
export const keepTold = (memory: Memory, slug: string, told: Why, swept: Swept[], yes: string[] = [], rows = openOf(memory, slug)) =>
  memory.keepNoSource(slug, [...rows.map((r) => ({ text: r.text, why: whyOf(r) })), ...told.filter((t) => !rows.some((r) => r.text === t.text)).map(({ text, why }) => ({ text, why })), ...swept.filter((s) => s.agreed || yes.includes(s.key)).map((s) => ({ text: s.key, why: s.why }))]);
export type Why = { text: string; why: string }[];
// Those the assistant still has to say something about. One that was there before without a reason is not its to explain.
export const unexplained = (memory: Memory, slug: string, alone: Alone[], given: Why, before: Alone[] = []): Alone[] => {
  const has = new Set([...given.map((g) => g.text), ...before.map((b) => b.text)]);
  return toldOf(memory, slug, alone).filter((a) => !a.why && !has.has(a.text) && alone.some((x) => x.text === a.text));
};

// ---- a result of a job, put into the words as they are now ----
export const resultOf = (j: JobRecord): Result | undefined => {
  const r = RESULT.safeParse(j.result);
  return r.success ? r.data : undefined;
};
// `before`, of a correction: the words it began from. It brings only spelling, so what stands behind them is still what counts: saving
// it is like typing it, and `next` only shows how it will be. Its sounds and our own numbers are those of the new words already.
export type Offer = { next: Words; before?: Words; errors: string[]; whys: Why; unsure?: string[]; searches?: StoredAll["searches"] | StoredOne["searches"] };
// One after the other: a new version that began from another one goes in on top of it. The part that was asked about is
// counted in the text as it is in the post.
const putSteps = (w: Words, r: OneResult): Offer => {
  let next = w, before: Words | undefined, unsure: string[] | undefined;
  const whys: Why = [], searches = searchesOfOne(r);
  for (const { only, ...step } of stepsOf(r)) {
    const at = only && (next === w ? only : partIn(fieldsOf(w, r.n)[only.at] ?? "", only, fieldsOf(next, r.n)[only.at] ?? ""));
    if (only && !at) return { next: w, errors: ["The text has changed since then. Ask for this change again"], whys: [] };
    const put = putOne(next, { n: r.n, ...step, ...(at ? { only: at } : {}) }, w);
    whys.push(...(step.given.noSource ?? []), ...(step.given.own ?? [])); // of two reasons for the same words the last counts
    if (put.errors.length) return { next: put.next, errors: put.errors, whys };
    before = step.how === "correct" ? withRest(next, put.next) : undefined;
    [next, unsure] = [put.next, put.unsure];
  }
  return { next, errors: [], whys, ...(before ? { before } : {}), ...(unsure ? { unsure } : {}), ...(searches ? { searches } : {}) };
};
const withRest = (w: Words, { it }: Words): Words => (w.kind === "story" ? { ...w, it: { ...w.it, ...("sound" in it && it.sound ? { sound: it.sound } : {}) } } : { ...w, it: { ...w.it, ...("own" in it && it.own ? { own: it.own } : {}) } });
// What another change of the same line goes on from: the changes before, and of a correction only its text, as if it was typed.
export const goOnFrom = (o: Offer, r: OneResult): { from: Words; steps: Step[]; typed?: Record<string, string> } => {
  const steps = stepsOf(r);
  return o.before ? { from: o.before, steps: steps.slice(0, -1), typed: fieldsOf(o.next, r.n) } : { from: o.next, steps };
};
const searchesOfOne = (r: OneResult) => stepsOf(r).flatMap((s) => (s.given.searches?.length ? [s.given.searches] : [])).at(-1);
export const putIn = (w: Words, version: string, r: Exclude<Result, { cannot: string }>, printNow: (n: number) => string): Offer => {
  if (r.part === "one") {
    if (printNow(r.n) !== r.print) return { next: w, errors: ["The text has changed since then. Ask for this change again"], whys: [] };
    return putSteps(w, r);
  }
  if (r.version !== version) return { next: w, errors: ["The text has changed since then. Ask for this change again"], whys: [] };
  return { ...putAll(w, r.given), whys: [...r.given.noSource, ...(r.given.own ?? [])] };
};

// Writes them. `version` is the file they were made from: changed since, by any route, it is not written over. `was`: the words before a
// change of them. `open`: what that change left open, where it was worked out already.
export const keepWords = (memory: Memory, root: string, slug: string, next: Words, { version, r, whys, now, was, open = openAfter(was ?? next, next, r.part === "one" ? r.n : undefined, openOf(memory, slug)) }: { version: string; r: Exclude<Result, { cannot: string }>; whys: Why; now: Date; was?: Words; open?: Open[] }) => {
  const { alone, sweeping } = judge(next, dayOf(now)), told = toldOf(memory, slug, alone).slice(0, alone.length), swept = sweptOf(memory, slug, sweeping), given = new Map(whys.map((x) => [x.text, x.why]));
  if (next.kind === "story") saveStory(root, slug, next.it as Story, version);
  else saveCarousel(root, slug, next.it as Carousel, version);
  // The assistant gave a reason for each text of a whole new version that stands alone, and that is the one to show.
  // A text that stands alone and was never said no to is asked about as such.
  open = open.filter((p) => !(p.fresh && (r.part === "all" ? given.has(p.text) : !p.said) && alone.some((a) => a.text === p.text)));
  const rows = rowsAfter(openOf(memory, slug), open);
  for (const t of told) { const same = rows.find((x) => x.text === t.text); if (same && !same.at.has(t.n)) same.at.set(t.n, t.agreed); } // a yes to a whole text goes on beside a No to the same words elsewhere
  keepTold(memory, slug, told.map((t) => ({ text: t.text, why: t.agreed || t.sort === "worked" ? t.why : (given.get(t.text) ?? t.why) })), swept, [], rows);
  if (r.part === "all") keepSearches(root, slug, searchesIn(r.given));
  else if (r.n > 0 && searchesOfOne(r)) keepSearches(root, slug, { ...searchesOf(root, slug), [r.n]: searchesOfOne(r)! });
};
