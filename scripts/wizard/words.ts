// Step 3, Words: what the narrator or the slides say, read, changed and approved before anything is drawn.
import type { Carousel, Slide } from "../../src/carousel/schema";
import { pinsOf, spans } from "../../src/carousel/words";
import { NAMES } from "../../src/language";
import { spokenText, type StoryLine } from "../../src/story/timing";
import { ASSISTANT } from "../assistant";
import { dayOf, voiceOn } from "../next-step";
import { lengthOf, undatedSays } from "../script-rules";
import { byHand } from "./files";
import { pickedOf } from "./directions-plan";
import { approve, type State, stateOf } from "./state";
import { type Action, type Approvable, type Body, type Ctx, type JobRecord, number, Refused, type StepModule, text } from "./types";
import { act, field, group, jobBox, link, more, note, panels, picks, safe } from "./ui";
import { sweepingIn } from "./sweeping";
import { FILE, keepTold, keepWords, loadWords, type Offer, putIn, resultOf, type Swept, sweptOf, type Told, toldOf } from "./words-keep";
import { WORDS_KINDS } from "./words-jobs";
import { isDeck } from "../styles";
import { styleOf, styleWrong } from "./style-keep";
import { credits, typeHtml, typeWords } from "./words-type";
import { aboutWhich, alongside, countOf, cueProblems, HOWS, type How, isEmpty, type Judged, judge, linesSaying, nameOf, newProblems, printOf, type Result, saidOtherwise, saysMore, textsOf, unitOf, type Words } from "./words-shape";

const WAY = "words";
const isWords = (j: JobRecord) => (WORDS_KINDS as readonly string[]).includes(j.kind);
const working = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["waiting", "going"] })[0];
// The first words of a post went in as they were handed in, so there is nothing left to decide about them.
const wentIn = (j: JobRecord) => {
  const r = resultOf(j);
  return !!r && "part" in r && r.part === "all" && r.written !== undefined;
};
const offers = (ctx: Ctx, slug: string) => ctx.memory.jobs({ slug, states: ["done"] }).filter((j) => isWords(j) && !j.settled && !wentIn(j));
const and = (list: string[]) => (list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") || url : url);

// ---- what a change costs ----
const APPROVED: Record<Approvable, string> = { words: "the words", photos: "the photos", look: "the look", voice: "the voice" };
const recordedNow = (ctx: Ctx, slug: string, w: Words) => w.kind === "story" && voiceOn(ctx.root, slug, w.it).recorded;
const cost = (ctx: Ctx, s: State, w: Words, next: Words, n?: number): string | undefined => {
  const says: string[] = [];
  if (w.kind === "story" && next.kind === "story" && spokenText(w.it.lines) !== spokenText(next.it.lines) && recordedNow(ctx, s.slug, w))
    says.push(`${n ? "This line is recorded. Changing it" : "The voice is recorded. Changing the words"} means recording again, about ${credits(spokenText(next.it.lines).length)} credits.`);
  if (s.approved.length) says.push(`It undoes your approval of ${and(s.approved.map((a) => APPROVED[a]))}.`);
  if (byHand(ctx.root, s.slug, FILE[w.kind]) && !isEmpty(w)) says.push("This post’s file was written by hand. It is written again, and comments in it are lost. A copy of the old file stays in .cache/mcp.");
  return says.length ? `${says.join(" ")} Use the new version?` : undefined;
};

// ---- the page ----
const words = (s: string, w: Words) => (w.it.language ? `<span lang="${w.it.language}">${safe(s)}</span>` : safe(s));
const list = (items: string[], cls = "rows") => (items.length ? `<ul class="${cls}">${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const SIDE = 'style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;margin:12px 0"';
const beside = (old: string, fresh: string) => `<div ${SIDE}><div><h3>As it is</h3>${old}</div><div><h3>New</h3>${fresh}</div></div>`;
const minutes = (s: number) => (s < 60 ? `${s} seconds` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} minutes`);
const scenesOf = (lines: StoryLine[]) => {
  let scene = 0;
  return lines.map((l) => (l.stay && scene ? { scene, opens: false } : { scene: ++scene, opens: true }));
};
const lineHtml = (l: StoryLine, w: Words) => `${words(l.caption, w)}${saidOtherwise(l) ? `<br><small class="soft">The voice says: ${words(l.say!, w)}</small>` : ""}`;
const slideHtml = (s: Slide, w: Words) => [
  ...Object.values(s.words).map((t) => words(t, w)),
  ...(s.passport ? [words(s.passport, w)] : []),
  ...(s.stops ?? []).map((p) => `${safe(`${p.from} to ${p.to}`)} ${words(p.name, w)}${p.known ? `, ${words(p.known, w)}` : ""}${p.way ? `<br><small class="soft">${safe(`${p.way.minutes} minutes by ${p.way.by}`)}${p.way.says ? `, shown as ${words(p.way.says, w)}` : ""}</small>` : ""}`),
  ...(s.pins ?? []).map((p) => `${words(p.name, w)}${p.known ? `: ${words(p.known, w)}` : ""}`),
].join("<br>");
const unitHtml = (w: Words, n: number) => {
  const u = unitOf(w, n);
  if (u === undefined) return "";
  return typeof u === "string" ? `<div class="panel">${words(u, w)}</div>` : "caption" in u ? `<p>${lineHtml(u, w)}</p>` : `<p>${slideHtml(u, w)}</p>${w.kind === "carousel" && w.photos ? "" : `<p class="soft">The picture: ${words(u.alt ?? "", w)}</p>`}`;
};
const wholeHtml = (w: Words) => {
  if (w.kind === "carousel") return `<ol class="rows">${w.it.slides.map((s, i) => `<li><small class="soft">Slide ${i + 1}</small><br>${slideHtml(s, w)}</li>`).join("")}</ol>${unitHtml(w, 0)}`;
  const at = scenesOf(w.it.lines);
  return `<ol class="rows">${w.it.lines.map((l, i) => `<li>${at[i].opens ? `<small class="soft">Scene ${at[i].scene}</small><br>` : ""}${lineHtml(l, w)}</li>`).join("")}</ol>`;
};

type Seen = { ctx: Ctx; slug: string; version: string; s: State; w: Words; j: Judged; told: Told[]; swept: Swept[]; off?: string; busy?: string }; // busy: off only while a job works on the post
const sourcesHtml = ({ ctx, w }: Seen, n: number): string[] => {
  const row = (url: string, claim: string | undefined, backs: string[], day?: string) => `${link(url, host(url))}${readOn(url, day)}${claim ? `<br>${safe(claim)}` : ""}<br><small class="soft">Stands behind ${backs.map((b) => `“${words(b, w)}”`).join(", ")}</small>`;
  if (w.kind === "story") return w.it.sources.flatMap((s) => {
    const here = (s.backs ?? []).filter((b) => linesSaying(w.it.lines, b).includes(n));
    return here.length ? [row(s.url, s.claim, here, s.checked)] : [];
  });
  const texts = n ? textsOf(w.it.slides[n - 1]) : [w.it.caption];
  return w.it.facts.flatMap((f) => {
    const here = f.backs.filter((b) => texts.some((t) => spans(t, b).length));
    return here.length ? [row(f.url, ctx.memory.pagesRead(f.url)[0]?.claim, here, f.checked)] : [];
  });
};
const readOn = (url: string, day?: string) => (day ? ` <small class="soft">read on ${safe(day)}</small>` : /^https?:/.test(url) ? ' <small class="soft">no day noted on which it was read</small>' : "");
const differHtml = (w: Words) => {
  const all = w.it.differ;
  if (!all?.length) return `<p class="soft">${all ? "No page that was read disagrees with another." : "Whether the sources disagree on anything was not noted for these words."}</p>`;
  return `<section class="side"><h2>Where the sources disagree</h2>${list(all.map((d) => `<b>${safe(d.about)}</b>${d.says.map((s) => `<br>${safe(s.who)}: ${safe(s.what)} <small>${link(s.url, host(s.url))}</small>`).join("")}<br>What the words do: ${safe(d.does)}`))}<p class="soft">Approving the words means you have seen this.</p></section>`;
};
const quoted = (says: string[], w: Words) => says.map((x) => `“${words(x, w)}”`).join(", ");
const sweptHtml = (t: Swept, w: Words) => `<b>Does the source say ${quoted(t.says, w)}?</b><br>“${words(t.text, w)}”${t.from.map(({ url, claim }) => `<br><small class="soft">${link(url, host(url))}: ${claim ? safe(claim) : "what it says is not noted. Open it and look"}</small>`).join("")}`;
const narrow = (seen: Seen, t: Swept) => askLine("Say less", seen, t.n, "narrow", { text: t.says.join(", ") });
const SORT: Record<Told["sort"], string> = { nofact: "States no fact", own: "Our own number, not a fact", estimate: "Our estimate", worked: "Worked out, not read on a page" };
const toldHtml = (t: Told, w: Words) => `“${words(t.text, w)}”<br><small class="soft">${SORT[t.sort]}: ${t.why ? safe(t.why) : "no reason is noted. Read it, and decide whether it states a fact"}${t.sort === "nofact" && sweepingIn(t.text, w.it.language).length ? `. It says ${quoted(sweepingIn(t.text, w.it.language), w)}, which is a claim if it is meant` : ""}</small>`;
const askLine = (label: string, { slug, w, off }: Seen, n: number, how: How, given: Record<string, unknown> = {}) => act(label, `${WAY}/line`, { slug, n, print: printOf(w, n), how, ...given }, { quiet: how !== "own", off });
const findSource = (seen: Seen, t: Told) => (t.sort === "estimate" ? "" : askLine("Find a source", seen, t.n, "source", { text: t.text }));

const panelHtml = (seen: Seen, n: number) => {
  const { ctx, slug, w, j, told } = seen, problems = j.problems.filter((p) => aboutWhich(p) === n), sources = sourcesHtml(seen, n), alone = told.filter((t) => t.n === n), wide = seen.swept.filter((t) => t.n === n), answers = j.answered.filter((a) => a.line === n);
  const recorded = recordedNow(ctx, slug, w);
  return `<h2>${nameOf(w, n)}</h2>${unitHtml(w, n)}
${problems.length ? `<h3>To put right</h3>${list(problems.map((p) => `<span class="fix">${safe(p.charAt(0).toUpperCase() + p.slice(1))}</span>`))}` : ""}
<h3>${sources.length === 1 ? "Source" : "Sources"}</h3>${list(sources) || `<p class="soft">None</p>`}
${alone.length ? `<h3>Without a source</h3>${list(alone.map((t) => `${toldHtml(t, w)}<div class="acts">${findSource(seen, t)}</div>`))}` : ""}
${wide.length ? `<h3>Words that claim a lot</h3>${list(wide.map((t) => `${sweptHtml(t, w)}<div class="acts">${t.agreed ? "<small>You said yes</small>" : ""}${narrow(seen, t)}</div>`))}` : ""}
${answers.length ? `<h3>Answers</h3>${list(answers.map((a) => `${words(a.ask, w)}<br><small class="soft">“${words(a.answer, w)}”</small>`))}` : w.kind === "story" ? `<h3>Answers</h3><p class="soft">No question of a viewer points here</p>` : ""}
<h3>Change ${n || w.kind === "story" ? `this ${w.kind === "story" ? "line" : "slide"}` : "the caption"}</h3>${recorded ? note("This is recorded. Asking for a new version costs nothing. Using it means recording again.") : ""}
${more("Type it yourself", typeHtml(ctx, w, n, { slug, version: seen.version, from: "words", off: seen.busy }))}
<div class="acts">${askLine("Shorter", seen, n, "shorter")}${askLine("Simpler", seen, n, "simpler")}</div>
${group(`${field("wish", "Or say what you want", { rows: 2, hint: "Say why it matters to somebody in India" })}<div class="acts">${askLine("Ask for this", seen, n, "own")}</div>`, `${w.kind}-${n}`)}`;
};

const changesHtml = (w: Words, next: Words, open = true) => {
  const { gone, come } = alongside(w, next);
  return gone.length || come.length ? more("What changes along with it", `${come.length ? `<h3>New</h3>${list(come.map((c) => safe(c)))}` : ""}${gone.length ? `<h3>Gone</h3>${list(gone.map((g) => safe(g)))}` : ""}`, open) : "";
};
const keepOld = (slug: string, job: number, label = "Keep the old one") => act(label, `${WAY}/keep`, { slug, job }, { quiet: true });
const offerHtml = (seen: Seen, job: JobRecord, version: string): string => {
  const { ctx, slug, s, w, off } = seen, r = resultOf(job), head = `<h2>${safe(job.what)}</h2>`, wish = typeof job.input.wish === "string" && job.input.wish ? `<p class="soft">You asked: ${safe(job.input.wish)}</p>` : "";
  const say = (why: string) => `<section class="side">${head}${wish}${note(safe(why), "warn")}<div class="acts">${keepOld(slug, job.id, "Close this")}</div></section>`;
  if (!r) return say("What came back can’t be read, so it can’t be used. Ask again");
  if ("cannot" in r) return say(`It can’t be done as asked: ${r.cannot}`);
  const { next, errors, whys } = putIn(w, version, r, (n) => printOf(w, n));
  const wrong = [...errors, ...stillWrong(ctx, w, next, r)];
  if (wrong.length) return say(`It can’t be used any more. ${wrong.join(". ")}`);
  const given = new Map(whys.map((x) => [x.text, x.why])), had = new Set(seen.told.map((t) => t.text));
  const alone = toldOf(ctx.memory, slug, judge(next, dayOf(ctx.now)).alone).filter((a) => !had.has(a.text)).map((a) => ({ ...a, why: given.get(a.text) ?? a.why }));
  const asked = new Set(seen.swept.map((t) => t.key)), wide = sweptOf(ctx.memory, slug, judge(next, dayOf(ctx.now)).sweeping).filter((t) => !asked.has(t.key));
  const n = r.part === "one" ? r.n : undefined, body = n !== undefined ? beside(unitHtml(w, n), unitHtml(next, n)) : beside(`${measured(w, ctx)}${wholeHtml(w)}`, `${measured(next, ctx)}${wholeHtml(next)}`);
  return `<section class="side">${head}${wish}${body}${alone.length ? `<h3>Without a source in the new one</h3>${list(alone.map((t) => toldHtml(t, next)))}` : ""}${wide.length ? `<h3>Words that claim a lot in the new one</h3>${list(wide.map((t) => sweptHtml(t, next)))}` : ""}${JSON.stringify(next.it.differ) === JSON.stringify(w.it.differ) ? "" : differHtml(next)}${changesHtml(w, next, n !== undefined)}
<div class="acts">${act("Use this", `${WAY}/use`, { slug, job: job.id }, { off, ask: cost(ctx, s, w, next, n) })}${keepOld(slug, job.id)}</div></section>`;
};
// The check again, on what would be written: one piece may leave what was wrong before, all of it may not.
const stillWrong = (ctx: Ctx, w: Words, next: Words, r: Exclude<Result, { cannot: string }>) => {
  const today = dayOf(ctx.now), after = judge(next, today).problems;
  return r.part === "all" ? after : newProblems(judge(w, today).problems, after);
};

const measured = (w: Words, ctx: Ctx, j = judge(w, dayOf(ctx.now))) => {
  const wrong = j.problems.length ? `<span class="fix">${j.problems.length} to put right</span>` : "nothing to put right";
  return `<p class="soft">${w.kind === "story" ? `${w.it.lines.length} lines, about ${minutes(j.seconds ?? 0)} (${lengthOf(w.it).join(" to ")} seconds is right), ${j.answered.length} questions answered` : `${w.it.slides.length} slides`}, ${wrong}${j.undated.length ? `, ${j.undated.length} ${j.undated.length === 1 ? "source" : "sources"} not checked for age` : ""}</p>`;
};
const everySource = (w: Words) => more("Every source", list((w.kind === "story" ? w.it.sources.map((s) => ({ ...s, day: s.checked })) : (w.it as Carousel).facts.map((f) => ({ claim: "", url: f.url, backs: f.backs, day: f.checked, shows: [] as string[] })))
  .map((s) => `${link(s.url, host(s.url))}${readOn(s.url, s.day)}${s.claim ? `<br>${safe(s.claim)}` : ""}${[...(s.backs ?? []), ...(s.shows ?? [])].map((b) => `<br><small class="soft">“${words(b, w)}”</small>`).join("")}`)));
const everyQuestion = (j: Judged, w: Words) => (j.answered.length || j.open.length ? more("What a viewer will ask", `${list(j.answered.map((a) => `${words(a.ask, w)}<br><small class="soft">Line ${a.line}: “${words(a.answer, w)}”</small>`))}${j.open.length ? `<h3>Left open</h3>${list(j.open.map((o) => `${words(o.ask, w)}<br><small class="soft">${safe(o.leftOpen)}</small>`))}` : ""}`) : "");

// ---- a post with no words yet ----
const follows = (ctx: Ctx, slug: string) => {
  try {
    const p = pickedOf(ctx.root, slug);
    const style = styleOf(ctx.root, slug)?.style;
    return p ? `<p>They follow the direction you picked, “${safe(p.plan.name)}”: its rule, its order and how it ends. Its facts are checked now.${style ? ` The ${isDeck(style) ? "carousel" : "video"} is told in the style “${safe(style.name)}”.` : ""}</p>` : "";
  } catch (e) {
    if (e instanceof Refused) return styleWrong(ctx.root, slug) ? "" : note(safe(e.message), "warn"); // the page still opens, and says what to do. Of the style the app says it on every page
    throw e;
  }
};
const emptyHtml = ({ ctx, slug, w, off }: Seen) => {
  const id = ctx.memory.post(slug)?.idea, idea = id === undefined ? undefined : ctx.memory.idea(id)?.idea;
  return `<p>Nothing is written yet. ${safe(ASSISTANT.name)} reads the sources, writes ${w.kind === "story" ? "the script" : "the slides and the caption"} and puts right what the check finds. You read it before anything is drawn.</p>${follows(ctx, slug)}
${group(`${field("wish", "Anything it should know first (you can leave this empty)", { rows: 2 })}<div class="acts">${act("Write the words", `${WAY}/write`, { slug }, { off })}</div>`, "write")}
${idea ? `<section class="side"><h2>${safe(idea.hook)}</h2><h3>What it has to answer</h3>${list(idea.questions.map((q) => safe(q)))}<h3>Where it starts reading</h3>${list(idea.sources.map((s) => `${link(s.url, host(s.url))}<br>${safe(s.claim)}`))}</section>` : ""}`;
};

const page: StepModule["page"] = async (ctx, at) => {
  const slug = at.slug ?? "", { w, version } = await loadWords(ctx, slug), s = await stateOf(ctx.memory, ctx.root, slug), j = judge(w, dayOf(ctx.now)), told = toldOf(ctx.memory, slug, j.alone), swept = sweptOf(ctx.memory, slug, j.sweeping);
  const busy = working(ctx, slug), off = busy ? "Wait until the job on this post is done, or stop it" : undefined;
  const cannotAsk = off ?? (ctx.assistant === "ready" ? undefined : `${ASSISTANT.name} is not connected`);
  const seen: Seen = { ctx, slug, version, s, w, j, told, swept, off: cannotAsk, busy: off }, canUse: Seen = { ...seen, off };
  const last = ctx.memory.jobs({ slug }).filter(isWords)[0], stuck = last && !last.settled && ["failed", "paused", "stopped"].includes(last.state) ? last : undefined;
  const title = "Words", approved = s.approved.includes("words");
  const top = `${ctx.assistant === "ready" ? "" : note(`${safe(ASSISTANT.name)} is not connected, so nothing can be written or changed here. <a href="/settings">Connect it in Settings</a>.`, "warn")}${busy ? jobBox(busy) : ""}${stuck ? `${jobBox(stuck)}<div class="acts">${keepOld(slug, stuck.id, "Close this")}</div>` : ""}`;
  const again = remembering(ctx, slug, at.query.get("remember"));
  const waiting = offers(ctx, slug).map((o) => offerHtml(canUse, o, version)).join("");
  if (isEmpty(w)) return { title, body: `${top}${waiting}${emptyHtml(seen)}` };
  const scenes = w.kind === "story" ? scenesOf(w.it.lines) : [], has = new Set(j.problems.map(aboutWhich));
  const units = Array.from({ length: countOf(w) }, (_, i) => i + 1), keys = w.kind === "carousel" ? [...units, 0] : units;
  const pick = (n: number) => (w.kind === "story" ? `${scenes[n - 1].opens ? `<small class="soft">Scene ${scenes[n - 1].scene}</small><br>` : ""}${saysMore(w.it.lines[n - 1], w) ? lineHtml(w.it.lines[n - 1], w) : words(w.it.lines[n - 1].caption, w)}` : `<small class="soft">${nameOf(w, n)}</small><br>${n ? words(Object.values(w.it.slides[n - 1].words).join(" · ") || pinsOf(w.it.slides[n - 1]).map((p) => p.name).join(", "), w) : words(w.it.caption.split("\n")[0], w)}`);
  const cues = w.kind === "story" ? cueProblems(w.it) : [];
  const fix = j.problems.length ? `<section class="side"><h2>To put right</h2>${list(j.problems.map((p) => `<span class="fix">${safe(p.charAt(0).toUpperCase() + p.slice(1))}</span>`))}<div class="acts">${act(`Have ${ASSISTANT.name} put these right`, `${WAY}/all`, { slug, how: "fix" }, { off: cannotAsk })}</div></section>` : "";
  const old = j.undated.length ? note(`${undatedSays(j.undated.length)}: ${[...new Set(j.undated.map((u) => host(u.url)))].map((h) => safe(h)).join(", ")}. A price, a visa rule or news may have changed since.`, "warn") : "";
  const body = `${measured(w, ctx, j)}${top}${again}${waiting}${differHtml(w)}${fix}${cues.length ? note(`The background sounds no longer fit: ${safe(cues.join(". "))}. They are looked at again in the Look step.`, "warn") : ""}
<div class="two">${picks("words", keys.map((n) => ({ key: n, html: pick(n), bad: has.has(n) })))}${panels("words", keys.map((n) => ({ key: n, html: panelHtml(seen, n) })))}</div>
${everyQuestion(j, w)}${everySource(w)}
<section class="side"><h2>Change all of it</h2>${group(`${field("wish", "What should be different", { rows: 2, hint: "Start with the people, not the date" })}<div class="acts">${act("Ask for a new version", `${WAY}/all`, { slug, how: "own" }, { off: cannotAsk, quiet: true })}</div>`, "all")}</section>
<section class="side">${sweepHtml(seen, off)}${agreeHtml(seen, off)}${old}${w.it.language ? note(`Ask somebody who speaks ${NAMES[w.it.language]} to read the words before you approve them. The check does not hear whether they sound natural.`, "warn") : ""}
<div class="acts">${approved ? `<p>You approved these words.</p><a class="b" href="/create/${safe(slug)}/look">Go on to the look</a>` : act("Approve the words", `${WAY}/approve`, { slug, print: s.prints.words }, { off, ask: j.undated.length ? `${undatedSays(j.undated.length)}. Approve the words all the same?` : undefined })}</div></section>`;
  return { title, body };
};
const sweepHtml = (seen: Seen, off?: string) => {
  const { slug, w, swept } = seen;
  if (!swept.length) return "";
  return `<h2>Words that claim a lot</h2><p class="soft">Every, only or the first is a claim of its own. Say yes only if the page says just that. If it says less, have the line say less.</p>${list(swept.map((t) => `${sweptHtml(t, w)}<div class="acts">${t.agreed ? "<small>You said yes</small>" : act("Yes, it says that", `${WAY}/agree`, { slug, lines: [{ text: t.key, why: t.why }] }, { off, quiet: true })}${narrow(seen, t)}</div>`))}`;
};
const agreeHtml = (seen: Seen, off?: string) => {
  const { slug, w, told } = seen, left = told.filter((t) => !t.agreed), agree = (label: string, ts: Told[], quiet = false) => act(label, `${WAY}/agree`, { slug, lines: ts.map(({ text: t, why }) => ({ text: t, why })) }, { off, quiet });
  if (!told.length) return "";
  // What a picture shows, for somebody who can't see it, is no claim of the post: those are read and agreed to together.
  const alts = new Set(w.kind === "carousel" ? w.it.slides.map((s) => s.alt) : []), pictures = told.filter((t) => t.sort === "nofact" && t.why && alts.has(t.text) && !sweepingIn(t.text, w.it.language).length), lines = told.filter((t) => !pictures.includes(t)), open = pictures.filter((t) => !t.agreed);
  const about = pictures.length ? `<details><summary>What the pictures show, for people who can’t see them (${pictures.length})</summary>${list(pictures.map((t) => `${safe(nameOf(w, t.n))}: “${words(t.text, w)}”`))}</details><div class="acts">${open.length ? agree(open.length === 1 ? "Agree to this description" : `Agree to these ${open.length} descriptions`, open, true) : "<small>You agreed</small>"}</div>` : "";
  return `<h2>Without a source</h2><p class="soft">No page stands behind these. Agree only to what states no fact, or is really our own.</p>${list(lines.map((t) => `${toldHtml(t, w)}<div class="acts">${t.agreed ? `<small>You agreed</small>` : agree("Agree", [t], true)}${findSource(seen, t)}</div>`))}${about}${left.length > 1 ? `<div class="acts">${agree(`Agree to all ${left.length}`, left)}</div>` : ""}`;
};
// Offered only after a change asked for in the person's own words was used, with those words.
const remembering = (ctx: Ctx, slug: string, id: string | null) => {
  const j = id && /^\d+$/.test(id) ? ctx.memory.job(Number(id)) : undefined, wish = j && ownWish(j);
  if (!j || !wish || j.slug !== slug || ctx.memory.preferences().some((p) => p.text === wish)) return "";
  return `<section class="side">${group(`${field("text", "Do you want this in every post?", { value: wish })}<div class="acts">${act("Remember this for every post", `${WAY}/remember`, { slug, job: j.id })}<a class="b q" href="/create/${safe(slug)}/words">Only this time</a></div>`, `remember-${j.id}`)}</section>`;
};
const ownWish = (j: JobRecord) => (isWords(j) && j.kind !== "write-words" && j.state === "done" && j.input.how === "own" && typeof j.input.wish === "string" ? j.input.wish : undefined);

// ---- what its buttons do ----
const idle = (ctx: Ctx, slug: string) => {
  if (working(ctx, slug)) throw new Refused("A job is working on this post. Wait until it is done, or stop it");
  if (ctx.memory.usedBy(slug)) throw new Refused("A connected app is working on this post. Wait for it, or stop it there first");
};
const canAsk = (ctx: Ctx, slug: string) => {
  idle(ctx, slug);
  if (ctx.assistant !== "ready") throw new Refused(`${ASSISTANT.name} is not connected. Connect it in Settings first`);
};
const wished = (b: Body) => {
  const wish = typeof b.wish === "string" ? b.wish.trim() : "";
  if (wish.length > 1000) throw new Refused("That is too long. Say it in fewer words");
  return wish;
};
const ASKS: Record<How, string> = { shorter: "shorter", simpler: "simpler", own: "your change", source: "find a source", narrow: "say less" };
const write: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b);
  canAsk(ctx, slug);
  if (!isEmpty(w)) throw new Refused("This post has words already. Ask for a change instead");
  return { job: ctx.runner.think("write-words", { slug, what: "Writing the words", input: { version, ...(wish ? { wish } : {}) } }) };
};
const changeLine: Action = async (ctx, b) => {
  const slug = text(b, "slug"), n = number(b, "n"), how = HOWS.find((h) => h === b.how), { w } = await loadWords(ctx, slug), wish = wished(b);
  canAsk(ctx, slug);
  if (!how) throw new Refused("Say how it should change");
  if (n < 0 || unitOf(w, n) === undefined || printOf(w, n) !== b.print) throw new Refused("It has changed since this page was loaded. Look at it again, then ask");
  if (how === "own" && !wish) throw new Refused("Write what you want changed first");
  const about = how === "source" || how === "narrow" ? text(b, "text") : undefined;
  if (how === "narrow" && !judge(w, dayOf(ctx.now)).sweeping.some((s) => s.n === n && s.says.join(", ") === about)) throw new Refused("It doesn’t say that any more");
  if (how === "source" && !judge(w, dayOf(ctx.now)).alone.some((a) => a.text === about)) throw new Refused("This has a source now");
  return { job: ctx.runner.think("change-line", { slug, what: `${nameOf(w, n)}: ${ASKS[how]}`, input: { n, print: printOf(w, n), how, ...(how === "own" ? { wish } : {}), ...(about ? { text: about } : {}) } }) };
};
const changeAll: Action = async (ctx, b) => {
  const slug = text(b, "slug"), { w, version } = await loadWords(ctx, slug), wish = wished(b), fix = b.how === "fix";
  canAsk(ctx, slug);
  if (isEmpty(w)) throw new Refused("There is nothing to change yet. Have the words written first");
  if (!fix && !wish) throw new Refused("Write what you want changed first");
  return { job: ctx.runner.think("change-words", { slug, what: fix ? "Putting right what the check found" : "All of it: your change", input: { version, how: fix ? "fix" : "own", ...(fix ? {} : { wish }) } }) };
};
const offered = (ctx: Ctx, b: Body): JobRecord => {
  const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job"));
  if (!j || j.slug !== slug || !isWords(j)) throw new Refused("There is no such version of this post");
  if (wentIn(j)) throw new Refused("These words are in the post already");
  if (j.settled) throw new Refused("You have decided about this already");
  return j;
};
const use: Action = async (ctx, b) => {
  const j = offered(ctx, b), slug = j.slug!;
  idle(ctx, slug);
  if (j.state !== "done") throw new Refused("It is not finished");
  const r = resultOf(j), { w, version } = await loadWords(ctx, slug);
  if (!r || "cannot" in r) throw new Refused("There is no new version in it that could be used");
  const { next, errors, whys }: Offer = putIn(w, version, r, (n) => printOf(w, n)), wrong = [...errors, ...stillWrong(ctx, w, next, r)];
  if (wrong.length) throw new Refused(`It can’t be used any more. ${wrong.join(". ")}`);
  ctx.memory.together(() => {
    keepWords(ctx.memory, ctx.root, slug, next, { version, r, whys, now: ctx.now });
    ctx.memory.changeJob(j.id, { settled: true });
  });
  return { go: `/create/${slug}/words${ownWish(j) ? `?remember=${j.id}` : ""}` };
};
const keep: Action = async (ctx, b) => {
  const j = offered(ctx, b);
  if (j.state === "waiting" || j.state === "going") throw new Refused("It is still working. Stop it first");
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
  if (!yes.length || yes.some((t) => !t)) throw new Refused("It has changed since this page was loaded. Look at it again, then agree");
  ctx.memory.together(() => {
    keepTold(ctx.memory, slug, told, swept, yes.map((t) => t!.text));
    ctx.memory.agree(slug, yes.map((t) => t!.text));
  });
  return {};
};
const approveWords: Action = async (ctx, b) => {
  const slug = text(b, "slug"), print = text(b, "print");
  idle(ctx, slug);
  if ((await stateOf(ctx.memory, ctx.root, slug)).prints.words !== print) throw new Refused("It has changed since this page was loaded. Look at it again, then approve");
  const { w } = await loadWords(ctx, slug), { problems, alone, sweeping } = judge(w, dayOf(ctx.now));
  if (isEmpty(w)) throw new Refused("There are no words to approve yet");
  if (problems.length) throw new Refused(`The check still finds this wrong. ${problems.join(". ")}`);
  const left = toldOf(ctx.memory, slug, alone).filter((t) => !t.agreed);
  if (left.length) throw new Refused(`No source stands behind this, and you have not agreed to it yet. ${left.map((t) => `“${t.text}”`).join(", ")}`);
  const wide = sweptOf(ctx.memory, slug, sweeping).filter((t) => !t.agreed);
  if (wide.length) throw new Refused(`You have not said yet whether the source says this. ${wide.map((t) => `${t.says.map((x) => `“${x}”`).join(", ")} in “${t.text}”`).join(", ")}`);
  await approve(ctx.memory, ctx.root, slug, "words", print, ctx.now);
  return { go: `/create/${slug}/look` };
};
const remember: Action = async (ctx, b) => {
  const slug = text(b, "slug"), j = ctx.memory.job(number(b, "job")), said = text(b, "text");
  if (!j || j.slug !== slug || !ownWish(j)) throw new Refused("This was not a change you asked for");
  if (said.length > 300) throw new Refused("Make it one short sentence");
  ctx.memory.addPreference(said);
  return { go: `/create/${slug}/words` };
};

export const wordsStep: StepModule = { page, actions: { write, line: changeLine, all: changeAll, use, keep, agree, approve: approveWords, remember, type: typeWords } };
