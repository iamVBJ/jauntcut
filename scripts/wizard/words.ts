// Step 3, shown as Research: what the voice or the slides say, read, changed and approved before anything is drawn. How it looks is in words-view.ts.
import { dayOf } from "../next-step";
import { asked, connect } from "./look-view";
import { approve, stateOf } from "./state";
import { type Action, type Body, BUSY, BUSY_SHORT, type Ctx, ELSEWHERE, type JobRecord, number, Refused, STEP, type StepModule, text } from "./types";
import { freeBeside } from "./stands";
import { act, field, group, jobBox, safe } from "./ui";
import { WORDS_KINDS } from "./words-jobs";
import { CHECK, CHECKING, isCheck, isUnasked, keepDoubted, keyOf, standsIn } from "./words-check";
import { goOnFrom, keepTold, keepWords, loadWords, type Offer, putIn, resultOf, sayYes, sweptOf, toldOf } from "./words-keep";
import { cleanFor, fieldsOf, fits, HOWS, type How, inPart, isEmpty, judge, lacking, LONGEST, nameOf, ONE, PART, type Part, partIn, printOf, respace, sweptIn, unitOf, withDraft, type Words } from "./words-shape";
import { offeredFor, settleAll, settleLine, tooLong, typeWords, useCorrected } from "./words-type";
import { tap } from "./words-list";
import { noteWritten } from "./written-check";
import { describes, emptyHtml, findingHtml, found, keepOld, lineJobsOf, offerHtml, type Seen, stillWrong, usable, WAY, wordsHtml } from "./words-view";

const isWords = (j: JobRecord) => (WORDS_KINDS as readonly string[]).includes(j.kind);
// The check of an older text holds nothing up: it only reads. What makes it needless, such as another text, ends it first.
const working = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["waiting", "going"] }).find((j) => !isCheck(j));
const endCheck = async (ctx: Ctx, slug: string) => {
  const its = ctx.memory.jobs({ slug, kind: CHECK, states: ["waiting", "going"] });
  for (const j of its) { await ctx.runner.stop(j.id); ctx.memory.changeJob(j.id, { settled: true }); }
  if (its.length) idle(ctx, slug); // something else may have begun meanwhile
};
// The first words of a post went in as they were handed in, so there is nothing left to decide about them.
const wentIn = (j: JobRecord) => {
  const r = resultOf(j);
  return !!r && "part" in r && r.part === "all" && r.written !== undefined;
};
const offers = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["done"] }).filter((j) => isWords(j) && !j.settled && !isUnasked(j) && !wentIn(j));

// ---- the page ----
const page: StepModule["page"] = async (ctx, at) => {
  const slug = at.slug ?? "", { w, version } = await loadWords(ctx, slug), s = await stateOf(ctx.memory, ctx.root, slug), j = judge(w, dayOf(ctx.now)), told = toldOf(ctx.memory, slug, j.alone), swept = sweptOf(ctx.memory, slug, j.sweeping);
  // What works on one line stands in that line, and the others can go on meanwhile. Any other job holds all of the post.
  const all = ctx.memory.jobs({ slug }).filter((o) => !isUnasked(o)), running = (o: JobRecord) => o.state === "waiting" || o.state === "going", ofLine = (o: JobRecord) => o.kind === "change-line" && typeof o.input.n === "number" && unitOf(w, o.input.n) !== undefined;
  const checking = all.find((o) => running(o) && isCheck(o)), busy = all.find((o) => running(o) && !ofLine(o) && !isCheck(o)), off = busy ? BUSY_SHORT : undefined, cannotAsk = off ?? connect(ctx), writing = all.some((o) => running(o) && ofLine(o));
  const seen: Seen = { ctx, slug, version, s, w, j, told, swept, check: standsIn(ctx.memory, slug, w), checking: !!checking, off: cannotAsk, busy: off, writing, rewriting: !!busy && isWords(busy) }, canUse: Seen = { ...seen, off: off ?? (writing ? BUSY_SHORT : undefined) };
  const over = (o?: JobRecord) => (o && !o.settled && ["failed", "paused", "stopped"].includes(o.state) ? o : undefined), stuck = over(all.filter((o) => isWords(o) && !ofLine(o))[0]), halted = s.approved.includes("words") ? undefined : over(all.find(isCheck));
  const never = !all.some((o) => isCheck(o) && !o.input.part) && !s.approved.includes("words") && !busy && !isEmpty(w);
  const id = at.query.get("remember"), of = id && /^\d+$/.test(id) ? ctx.memory.job(Number(id)) : undefined, remember = remembering(ctx, slug, id), line = of && ofLine(of) ? (of.input.n as number) : undefined;
  const top = `${asked(ctx) ? `<p class="note warn" id="rs-off">${safe(asked(ctx)!.replace(/ on this Mac$/, ""))}, so it can’t find sources or rewrite. You can still check and type. <a href="/settings?part=assistant">Open Settings</a></p>` : off ? `<p class="hid" id="rs-off">${off}</p>` : ""}${busy ? `<div tabindex="-1" data-rs-top="job-${busy.id}">${jobBox(busy)}</div>` : ""}${stuck ? `<div tabindex="-1" data-rs-top="over-${stuck.id}">${jobBox(stuck)}<div class="acts">${keepOld(slug, stuck.id, "OK")}</div></div>` : ""}${checking ? jobBox(checking) : halted ? `<div>${jobBox(halted)}<div class="acts">${keepOld(slug, halted.id, "OK")}</div></div>` : ""}${line === undefined ? remember : ""}`;
  const news = offers(ctx, slug).filter((o) => !ofLine(o)), waiting = news.map((o, i) => offerHtml(canUse, o, i === 0));
  if (isEmpty(w)) return { title: STEP.words, body: emptyHtml(seen, `${top}${waiting.join("")}`) };
  // Until whoever writes it is done the text may still change, so it is shown once it is checked. Should that stop, what there is can be read.
  if (busy?.kind === "write-words") return { title: STEP.words, body: findingHtml(seen, top) };
  const lines = lineJobsOf(seen, all.filter((o) => ofLine(o) && !o.settled));
  return { title: STEP.words, body: wordsHtml({ ...seen, lines }, { top, offers: waiting, never, ready: news.some((o) => usable(seen, o)), ended: news.length > 0 || !!stuck, show: at.query.get("show"), ...(line !== undefined && remember ? { remember: { n: line, html: remember } } : {}) }) };
};
// Offered only after a change asked for in the person's own words was used, with those words.
const remembering = (ctx: Ctx, slug: string, id: string | null) => {
  const j = id && /^\d+$/.test(id) ? ctx.memory.job(Number(id)) : undefined, wish = j && ownWish(j);
  if (!j || !wish || j.slug !== slug || ctx.memory.preferences().some((p) => p.text === wish)) return "";
  return `<section class="offer">${group(`${field("text", "Do this in every post?", { value: wish })}<div class="acts">${act("Yes, always", `${WAY}/remember`, { slug, job: j.id }, { quiet: true })}${tap("Only here", "forget")}</div>`, `remember-${j.id}`)}</section>`;
};
const ownWish = (j: JobRecord) => (isWords(j) && j.kind !== "write-words" && j.state === "done" && j.input.how === "own" && typeof j.input.wish === "string" ? j.input.wish : undefined);

// ---- what its buttons do ----
const OUTDATED = "This page is out of date. Reload it, then try once more";
const idle = (ctx: Ctx, slug: string) => {
  if (working(ctx, slug)) throw new Refused(BUSY);
  if (ctx.memory.usedBy(slug)) throw new Refused(ELSEWHERE);
};
const connected = (ctx: Ctx) => {
  if (connect(ctx)) throw new Refused(connect(ctx)!);
};
const canAsk = (ctx: Ctx, slug: string) => {
  idle(ctx, slug);
  connected(ctx);
};
const wished = (b: Body) => {
  const wish = typeof b.wish === "string" ? b.wish.trim() : "";
  if (wish.length > 1000) throw new Refused("Your text is too long. The limit is 1,000 characters");
  return wish;
};
const ASKS: Record<How, string> = { shorter: "make it shorter", simpler: "make it simpler", correct: "correct the writing", own: "your change", source: "find a source", narrow: "use a weaker word" };
const write: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b);
  canAsk(ctx, slug);
  if (!isEmpty(w)) throw new Refused("The text is already written. Ask for a change instead");
  return { job: ctx.runner.think("write-words", { slug, what: "Researching and writing the text", input: { version, ...(wish ? { wish } : {}) } }) };
};
// Which words may change, and what was typed and not saved yet. Both are held against the text as it is stored. `from`: the
// new version this one starts from, or else that same text.
const OTHERS_TOO = "You also changed other words. Choose the whole text, then ask again", NOTHING = "Your text is empty. Write something first";
const limitsOf = (w: Words, from: Words, n: number, b: Body): { part?: Part; draft?: Record<string, string> } => {
  const stored = fieldsOf(w, n), offer = fieldsOf(from, n), clean = cleanFor(w, n), none = (v: unknown) => v === undefined || v === null;
  const p = none(b.part) ? undefined : PART.safeParse(b.part), part = p?.data;
  if (p && (!part || !Object.hasOwn(stored, part.at) || !fits(part, stored[part.at]))) throw new Refused(OUTDATED);
  // A new version that changed more than these words can't be gone on from with only them.
  const there = part && partIn(stored[part.at], part, offer[part.at] ?? "");
  if (part && !there) throw new Refused(OTHERS_TOO);
  if (part && none(b.draft) && !there!.was.trim()) throw new Refused(NOTHING);
  if (none(b.draft)) return { part };
  if (typeof b.draft !== "object" || Array.isArray(b.draft) || Object.entries(b.draft!).some(([at, v]) => !Object.hasOwn(offer, at) || typeof v !== "string")) throw new Refused(OUTDATED);
  // Text that is stored with its letters in another way was not typed anew.
  const typed = Object.entries(b.draft as Record<string, string>).filter(([at, v]) => clean(v) !== clean(stored[at] ?? "") || clean(v) !== clean(offer[at]));
  if (typed.some(([, v]) => !clean(v))) throw new Refused(NOTHING);
  if (typed.some(([, v]) => clean(v).length > LONGEST)) throw tooLong();
  if (!typed.length) return { part };
  if (!part) return { draft: Object.fromEntries(typed.map(([at, v]) => [at, respace(offer[at], v, clean)])) };
  const [at, now] = typed[0], is = typed.length === 1 && at === part.at ? inPart(stored[at], part, clean(now), clean) : undefined;
  if (!is) throw new Refused(OTHERS_TOO);
  if (!is.mid.trim()) throw new Refused(NOTHING);
  return { part, draft: { [at]: is.text } };
};
const changeLine: Action = async (ctx, b) => {
  const slug = text(b, "slug"), n = number(b, "n"), how = HOWS.find((h) => h === b.how), { w, version } = await loadWords(ctx, slug), wish = wished(b);
  freeBeside(ctx, slug, { n, name: nameOf(w, n), again: true }); // several lines may stand in line at once
  connected(ctx);
  if (!how) throw new Refused("Choose what should change");
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print) throw new Refused(OUTDATED);
  if (how === "own" && !wish) throw new Refused("First write what should change");
  const offer = b.job === undefined || b.job === null ? undefined : offeredFor(ctx, slug, n, number(b, "job")), { from, typed } = offer ? startOf(w, version, offer) : { from: w, typed: undefined };
  const { part, draft } = limitsOf(w, from, n, typed ? { ...b, draft: b.draft && typeof b.draft === "object" ? { ...typed, ...b.draft } : (b.draft ?? typed) } : b), base = draft ? withDraft(from, n, draft) : from, j = judge(base, dayOf(ctx.now));
  let about: string | undefined, texts: string[] | undefined;
  if (how === "source") {
    const lack = lacking(base, n), told = toldOf(ctx.memory, slug, j.alone), has = (t: unknown) => typeof t === "string" && (lack.includes(t) || told.some((a) => a.text === t));
    // A page stands behind words on the screen, so none can be found for what is only heard.
    const heard = (t: unknown) => told.some((a) => a.n === n && a.heard && a.text === t) && !lack.includes(t as string);
    if (Array.isArray(b.texts) ? b.texts.some(heard) : heard(b.text)) throw new Refused("Only the voice says this, so it can’t have a source. Change what the voice says");
    if (Array.isArray(b.texts)) texts = [...new Set(b.texts as string[])];
    else if (b.text !== undefined && b.text !== null) about = text(b, "text");
    // With none named it is about whatever has no source, which the job looks up itself.
    if (texts ? !texts.length || !texts.every(has) : about !== undefined ? !has(about) : !lack.length) throw new Refused("This line already has a source. Reload the page");
  }
  if (how === "narrow" && (part || draft || offer || b.text === undefined || b.text === null)) {
    // Where no words are named it is about all in it that say a lot, also in text nobody saved yet.
    const now = part && inPart(fieldsOf(w, n)[part.at], part, fieldsOf(base, n)[part.at], cleanFor(w, n))!.mid, wide = sweptIn(base, n, part && { ...part, to: part.from + now!.length, was: now! });
    if (!wide.length) throw new Refused("No word here says too much. Choose another change");
    about = wide.join(", ");
  } else if (how === "narrow") {
    about = text(b, "text");
    if (!j.sweeping.some((s) => s.n === n && s.says.join(", ") === about)) throw new Refused("This line was already changed. Reload the page");
  }
  // Read by the one schema the job itself reads it by, so nothing can be asked that it does not understand.
  const input = ONE.parse({ n, print: printOf(w, n), how, ...(how === "own" ? { wish } : {}), ...(about ? { text: about } : {}), ...(texts ? { texts } : {}), ...(part ? { part } : {}), ...(draft ? { draft } : {}), ...(offer ? { job: offer.id } : {}) });
  return { job: ctx.runner.think("change-line", { slug, what: `${nameOf(w, n)}: ${ASKS[how]}`, input }) };
};
// The words with a new version of one line in them, which another change goes on from.
const startOf = (w: Words, version: string, offer: JobRecord) => {
  const r = resultOf(offer);
  if (!r || "cannot" in r || r.part !== "one") throw new Refused("There is no new version to go on from. Reload the page");
  const put = putIn(w, version, r, (n) => printOf(w, n));
  if (put.errors.length) throw new Refused(`This version no longer fits. ${put.errors.map(found).join(". ")}`);
  return goOnFrom(put, r);
};
const changeAll: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b), fix = b.how === "fix";
  canAsk(ctx, slug);
  if (isEmpty(w)) throw new Refused("There is no text yet. Write the text first");
  if (!fix && !wish) throw new Refused("First write what should change");
  await endCheck(ctx, slug);
  return { job: ctx.runner.think("change-words", { slug, what: fix ? "Fixing the problems in the text" : "Your change to the whole text", input: { version, how: fix ? "fix" : "own", ...(fix ? {} : { wish }) } }) };
};
// For a text that was written before its writer had to check it.
const check: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w } = await loadWords(ctx, slug);
  canAsk(ctx, slug);
  if (isEmpty(w)) throw new Refused("There is no text to check yet");
  if (ctx.memory.jobs({ slug, kind: CHECK, states: ["waiting", "going"] }).length) throw new Refused("The lines are already being checked");
  return { job: ctx.runner.think(CHECK, { slug, what: CHECKING }) };
};
const offered = (ctx: Ctx, b: Body): JobRecord => {
  const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job"));
  if (!j || j.slug !== slug || !isWords(j)) throw new Refused("This version could not be found. Reload the page");
  if (wentIn(j)) throw new Refused("This version is already in the post");
  if (j.settled) throw new Refused("You already answered this. Reload the page");
  return j;
};
const use: Action = async (ctx, b) => {
  const j = offered(ctx, b), slug = j.slug!, r = resultOf(j), { w, version } = await loadWords(ctx, slug);
  // A new version of one line goes in beside work on other lines, and one of all of it only when nothing else runs.
  const lock = () => (r && "part" in r && r.part === "one" ? freeBeside(ctx, slug, { n: r.n, name: nameOf(w, r.n) }) : idle(ctx, slug));
  lock();
  if (j.state !== "done") throw new Refused("This version is not ready yet");
  if (!r || "cannot" in r) throw new Refused("There is no new version to use");
  const offer: Offer = putIn(w, version, r, (n) => printOf(w, n)), { next, errors, whys } = offer, wrong = [...errors, ...(offer.before ? [] : stillWrong(ctx, w, next, r))];
  if (wrong.length) throw new Refused(`This version no longer fits. ${wrong.map(found).join(". ")}`);
  if (offer.before && r.part === "one") {
    return { go: `/create/${slug}/words`, ...(await useCorrected(ctx, b, { slug, n: r.n, w, version, offer, job: j })) };
  }
  if (r.part === "all") await endCheck(ctx, slug);
  const settle = r.part === "one" ? settleLine(ctx, slug, w, r.n) : undefined;
  ctx.memory.together(() => {
    keepWords(ctx.memory, ctx.root, slug, next, { version, r, whys, now: ctx.now, was: w });
    if (r.part === "all" && r.given.doubts) noteWritten(ctx, slug, next, r.given.doubts, w);
    settle?.(next);
    settleAll(ctx, j);
  });
  return { go: `/create/${slug}/words${ownWish(j) ? `?remember=${j.id}` : ""}` };
};
const keep: Action = async (ctx, b) => {
  const its = ctx.memory.job(number(b, "job")), j = its && isCheck(its) && its.slug === text(b, "slug") ? its : offered(ctx, b);
  if (j.state === "waiting" || j.state === "going") throw new Refused("This is still running. Stop it first");
  ctx.memory.changeJob(j.id, { settled: true });
  return {};
};
// What a yes is given to, and noting it. Nothing is noted before the whole of it is known to be right.
const yesTo = (ctx: Ctx, slug: string, w: Words, b: Body) => {
  const shown = Array.isArray(b.lines) ? (b.lines as { text?: unknown; why?: unknown }[]) : [], { alone, sweeping } = judge(w, dayOf(ctx.now)), told = toldOf(ctx.memory, slug, alone), swept = sweptOf(ctx.memory, slug, sweeping), doubts = standsIn(ctx.memory, slug, w).doubts;
  const sure = doubts.filter((d) => shown.some((l) => l?.text === d.text && l?.why === d.why)), all = [...told.map(({ text: t, why }) => ({ text: t, why })), ...swept.map((s) => ({ text: s.key, why: s.why }))];
  // Only what was on the page, word for word and with that reason, is agreed to.
  const yes = shown.filter((l) => !sure.some((d) => l?.text === d.text && l?.why === d.why) || all.some((t) => t.text === l?.text && t.why === l?.why)).map((l) => all.find((t) => t.text === l?.text && t.why === l?.why)), has = (t: string) => yes.some((y) => y?.text === t);
  if (yes.some((t) => !t)) throw new Refused(OUTDATED);
  const keep = () => ctx.memory.together(() => {
    keepTold(ctx.memory, slug, told.slice(0, alone.length), swept, yes.map((t) => t!.text));
    ctx.memory.agree(slug, yes.map((t) => t!.text));
    sayYes(ctx.memory, slug, w, told.filter((x) => has(x.text)), alone);
    keepDoubted(ctx.memory, slug, sure.map((d) => keyOf(w, d.n)));
  });
  return { n: yes.length + sure.length, keep, doubts: doubts.filter((d) => !sure.includes(d)), told: told.filter((t) => !t.agreed && !has(t.text)), wide: swept.filter((t) => !t.agreed && !has(t.key)) }; // told, wide: what is left after it
};
const agree: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w } = await loadWords(ctx, slug);
  freeBeside(ctx, slug); // a yes to words that are there changes none of them
  const yes = yesTo(ctx, slug, w, b);
  if (!yes.n) throw new Refused(OUTDATED);
  yes.keep();
  return {};
};
// The yes to the text, and in the same press to everything in it that the pop-up before the next step named (lines).
const approveWords: Action = async (ctx, b) => {
  const slug = text(b, "slug"), print = text(b, "print");
  idle(ctx, slug);
  if ((await stateOf(ctx.memory, ctx.root, slug)).prints.words !== print) throw new Refused(OUTDATED);
  const { w } = await loadWords(ctx, slug), { problems } = judge(w, dayOf(ctx.now));
  if (isEmpty(w)) throw new Refused("There is no text to approve yet");
  if (problems.length) throw new Refused(`Fix these problems first: ${problems.map(found).join(". ")}`);
  const yes = yesTo(ctx, slug, w, b), { told: left, wide, doubts } = yes;
  const lines = left.filter((t) => !describes(w, t)).length;
  if (left.length) throw new Refused(!lines ? "Confirm the picture descriptions first" : `${lines === 1 ? "1 line still needs your answer. It is" : `${lines} lines still need your answer. They are`} under Text with no source`);
  if (wide.length) throw new Refused(`Check these words first: ${wide.map((t) => `${t.says.map((x) => `“${x}”`).join(", ")} in “${t.text}”`).join(", ")}`);
  if (doubts.length) throw new Refused(`Check ${doubts.map((d) => nameOf(w, d.n).toLowerCase()).join(", ")} first: ${doubts[0].why}`);
  await endCheck(ctx, slug);
  if (yes.n) yes.keep();
  await approve(ctx.memory, ctx.root, slug, "words", print, ctx.now);
  return { go: `/create/${slug}/look` };
};
const remember: Action = async (ctx, b) => {
  const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job")), said = text(b, "text");
  if (!j || j.slug !== slug || !ownWish(j)) throw new Refused("This change could not be found");
  if (said.length > 300) throw new Refused("Write one short sentence, up to 300 characters");
  ctx.memory.addPreference(said);
  return { go: `/create/${slug}/words` };
};

export const wordsStep: StepModule = { page, actions: { write, check, line: changeLine, all: changeAll, use, keep, agree, approve: approveWords, remember, type: typeWords } };
