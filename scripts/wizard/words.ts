// Step 3, shown as Research: what the voice or the slides say, read, changed and approved before anything is drawn. How it looks is in words-view.ts.
import { ASSISTANT } from "../assistant";
import { dayOf } from "../next-step";
import { asked, connect } from "./look-view";
import { approve, stateOf } from "./state";
import { type Action, type Body, BUSY, BUSY_SHORT, type Ctx, ELSEWHERE, type JobRecord, number, Refused, STEP, type StepModule, text } from "./types";
import { act, field, group, jobBox, note, safe, toLink } from "./ui";
import { WORDS_KINDS } from "./words-jobs";
import { keepTold, keepWords, loadWords, type Offer, putIn, resultOf, sweptOf, toldOf } from "./words-keep";
import { HOWS, type How, isEmpty, judge, nameOf, printOf, unitOf } from "./words-shape";
import { typeWords } from "./words-type";
import { describes, emptyHtml, found, keepOld, offerHtml, type Seen, stillWrong, WAY, wordsHtml } from "./words-view";

const isWords = (j: JobRecord) => (WORDS_KINDS as readonly string[]).includes(j.kind);
const working = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["waiting", "going"] })[0];
// The first words of a post went in as they were handed in, so there is nothing left to decide about them.
const wentIn = (j: JobRecord) => {
  const r = resultOf(j);
  return !!r && "part" in r && r.part === "all" && r.written !== undefined;
};
const offers = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["done"] }).filter((j) => isWords(j) && !j.settled && !wentIn(j));

// ---- the page ----
const page: StepModule["page"] = async (ctx, at) => {
  const slug = at.slug ?? "", { w, version } = await loadWords(ctx, slug), s = await stateOf(ctx.memory, ctx.root, slug), j = judge(w, dayOf(ctx.now)), told = toldOf(ctx.memory, slug, j.alone), swept = sweptOf(ctx.memory, slug, j.sweeping);
  const busy = working(ctx, slug), off = busy ? BUSY_SHORT : undefined, cannotAsk = off ?? connect(ctx);
  const seen: Seen = { ctx, slug, version, s, w, j, told, swept, off: cannotAsk, busy: off }, canUse: Seen = { ...seen, off };
  const last = ctx.memory.jobs({ slug }).filter(isWords)[0], stuck = last && !last.settled && ["failed", "paused", "stopped"].includes(last.state) ? last : undefined;
  const top = `${asked(ctx) ? note(`${safe(asked(ctx)!)}. <a href="/settings?part=assistant">Open Settings</a>`, "warn") : ""}${busy ? jobBox(busy) : ""}${stuck ? `${jobBox(stuck)}<div class="acts">${keepOld(slug, stuck.id, "Close")}</div>` : ""}${remembering(ctx, slug, at.query.get("remember"))}`;
  const waiting = offers(ctx, slug).map((o, i) => offerHtml(canUse, o, i === 0));
  if (isEmpty(w)) return { title: STEP.words, body: emptyHtml(seen, `${top}${waiting.join("")}`) };
  return { title: STEP.words, body: wordsHtml(seen, { top, offers: waiting, cannotAsk, show: at.query.get("show") }) };
};
// Offered only after a change asked for in the person's own words was used, with those words.
const remembering = (ctx: Ctx, slug: string, id: string | null) => {
  const j = id && /^\d+$/.test(id) ? ctx.memory.job(Number(id)) : undefined, wish = j && ownWish(j);
  if (!j || !wish || j.slug !== slug || ctx.memory.preferences().some((p) => p.text === wish)) return "";
  return `<section class="offer">${group(`${field("text", "Do you want this in every post?", { value: wish })}<div class="acts">${act("Use this in every post", `${WAY}/remember`, { slug, job: j.id }, { quiet: true })}${toLink(`/create/${slug}/words`, "Only this time", { look: "tint" })}</div>`, `remember-${j.id}`)}</section>`;
};
const ownWish = (j: JobRecord) => (isWords(j) && j.kind !== "write-words" && j.state === "done" && j.input.how === "own" && typeof j.input.wish === "string" ? j.input.wish : undefined);

// ---- what its buttons do ----
const OUTDATED = "This page is out of date. Reload it, then try once more";
const idle = (ctx: Ctx, slug: string) => {
  if (working(ctx, slug)) throw new Refused(BUSY);
  if (ctx.memory.usedBy(slug)) throw new Refused(ELSEWHERE);
};
const canAsk = (ctx: Ctx, slug: string) => {
  idle(ctx, slug);
  if (connect(ctx)) throw new Refused(connect(ctx)!);
};
const wished = (b: Body) => {
  const wish = typeof b.wish === "string" ? b.wish.trim() : "";
  if (wish.length > 1000) throw new Refused("Your text is too long. The limit is 1,000 characters");
  return wish;
};
const ASKS: Record<How, string> = { shorter: "make it shorter", simpler: "make it simpler", own: "your change", source: "find a source", narrow: "use a weaker word" };
const write: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b);
  canAsk(ctx, slug);
  if (!isEmpty(w)) throw new Refused("The text is already written. Ask for a change instead");
  return { job: ctx.runner.think("write-words", { slug, what: "Researching and writing the text", input: { version, ...(wish ? { wish } : {}) } }) };
};
const changeLine: Action = async (ctx, b) => {
  const slug = text(b, "slug"), n = number(b, "n"), how = HOWS.find((h) => h === b.how), { w } = await loadWords(ctx, slug), wish = wished(b);
  canAsk(ctx, slug);
  if (!how) throw new Refused("Choose what should change");
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print) throw new Refused(OUTDATED);
  if (how === "own" && !wish) throw new Refused("First write what should change");
  const about = how === "source" || how === "narrow" ? text(b, "text") : undefined;
  if (how === "narrow" && !judge(w, dayOf(ctx.now)).sweeping.some((s) => s.n === n && s.says.join(", ") === about)) throw new Refused("This line was already changed. Reload the page");
  if (how === "source" && !judge(w, dayOf(ctx.now)).alone.some((a) => a.text === about)) throw new Refused("This line already has a source. Reload the page");
  return { job: ctx.runner.think("change-line", { slug, what: `${nameOf(w, n)}: ${ASKS[how]}`, input: { n, print: printOf(w, n), how, ...(how === "own" ? { wish } : {}), ...(about ? { text: about } : {}) } }) };
};
const changeAll: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b), fix = b.how === "fix";
  canAsk(ctx, slug);
  if (isEmpty(w)) throw new Refused("There is no text yet. Write the text first");
  if (!fix && !wish) throw new Refused("First write what should change");
  return { job: ctx.runner.think("change-words", { slug, what: fix ? "Fixing the problems in the text" : "Your change to the whole text", input: { version, how: fix ? "fix" : "own", ...(fix ? {} : { wish }) } }) };
};
const offered = (ctx: Ctx, b: Body): JobRecord => {
  const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job"));
  if (!j || j.slug !== slug || !isWords(j)) throw new Refused("This version could not be found. Reload the page");
  if (wentIn(j)) throw new Refused("This version is already in the post");
  if (j.settled) throw new Refused("You already answered this. Reload the page");
  return j;
};
const use: Action = async (ctx, b) => {
  const j = offered(ctx, b), slug = j.slug!;
  idle(ctx, slug);
  if (j.state !== "done") throw new Refused("This version is not ready yet");
  const r = resultOf(j), { w, version } = await loadWords(ctx, slug);
  if (!r || "cannot" in r) throw new Refused("There is no new version to use");
  const { next, errors, whys }: Offer = putIn(w, version, r, (n) => printOf(w, n)), wrong = [...errors, ...stillWrong(ctx, w, next, r)];
  if (wrong.length) throw new Refused(`This version no longer fits. ${wrong.map(found).join(". ")}`);
  ctx.memory.together(() => {
    keepWords(ctx.memory, ctx.root, slug, next, { version, r, whys, now: ctx.now });
    ctx.memory.changeJob(j.id, { settled: true });
  });
  return { go: `/create/${slug}/words${ownWish(j) ? `?remember=${j.id}` : ""}` };
};
const keep: Action = async (ctx, b) => {
  const j = offered(ctx, b);
  if (j.state === "waiting" || j.state === "going") throw new Refused("This is still running. Stop it first");
  ctx.memory.changeJob(j.id, { settled: true });
  return {};
};
const agree: Action = async (ctx, b) => {
  const slug = text(b, "slug"), shown = Array.isArray(b.lines) ? (b.lines as { text?: unknown; why?: unknown }[]) : [], { w } = await loadWords(ctx, slug);
  idle(ctx, slug);
  const { alone, sweeping } = judge(w, dayOf(ctx.now)), told = toldOf(ctx.memory, slug, alone), swept = sweptOf(ctx.memory, slug, sweeping);
  const all = [...told.map(({ text: t, why }) => ({ text: t, why })), ...swept.map((s) => ({ text: s.key, why: s.why }))];
  // Only what was on the page, word for word and with that reason, is agreed to.
  const yes = shown.map((l) => all.find((t) => t.text === l?.text && t.why === l?.why));
  if (!yes.length || yes.some((t) => !t)) throw new Refused(OUTDATED);
  ctx.memory.together(() => {
    keepTold(ctx.memory, slug, told, swept, yes.map((t) => t!.text));
    ctx.memory.agree(slug, yes.map((t) => t!.text));
  });
  return {};
};
const approveWords: Action = async (ctx, b) => {
  const slug = text(b, "slug"), print = text(b, "print");
  idle(ctx, slug);
  if ((await stateOf(ctx.memory, ctx.root, slug)).prints.words !== print) throw new Refused(OUTDATED);
  const { w } = await loadWords(ctx, slug), { problems, alone, sweeping } = judge(w, dayOf(ctx.now));
  if (isEmpty(w)) throw new Refused("There is no text to approve yet");
  if (problems.length) throw new Refused(`Fix these problems first: ${problems.map(found).join(". ")}`);
  const left = toldOf(ctx.memory, slug, alone).filter((t) => !t.agreed);
  const lines = left.filter((t) => !describes(w, t)).length;
  if (left.length) throw new Refused(!lines ? "Confirm the picture descriptions first" : `${lines === 1 ? "1 line still needs your answer. It is" : `${lines} lines still need your answer. They are`} under Text with no source`);
  const wide = sweptOf(ctx.memory, slug, sweeping).filter((t) => !t.agreed);
  if (wide.length) throw new Refused(`Check these words first: ${wide.map((t) => `${t.says.map((x) => `“${x}”`).join(", ")} in “${t.text}”`).join(", ")}`);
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

export const wordsStep: StepModule = { page, actions: { write, line: changeLine, all: changeAll, use, keep, agree, approve: approveWords, remember, type: typeWords } };
