// How the Research step looks (its code name is words): the text as a list of lines or slides under a track of them, the chosen one with its
// sources in the pale pane beside it, and at the foot what is left to do. What its buttons do is in words.ts. Every word from a file, a job
// or a page goes through safe().
import type { Carousel, Slide } from "../../src/carousel/schema";
import { pinsOf, spans } from "../../src/carousel/words";
import { NAMES } from "../../src/language";
import { spokenText, type StoryLine } from "../../src/story/timing";
import { ASSISTANT } from "../assistant";
import { icon, type IconName } from "../look/icons";
import { dayOf, voiceOn } from "../next-step";
import { inFull, plainProblem } from "../plain-words";
import { lengthOf, undatedSays } from "../script-rules";
import { pickedOf } from "./directions-plan";
import { byHand } from "./files";
import { sayDay } from "./idea-view";
import { and, NAMED } from "./look-view";
import { LOST } from "./series-number";
import type { State } from "./state";
import { goes, inspector, type Line, lines, nextToCheck, panelHead, parts, TO_CHECK, track } from "./step-parts";
import { styleOf, styleWrong } from "./style-keep";
import { sweepingIn } from "./sweeping";
import { type Ctx, type JobRecord, Refused, STEP } from "./types";
import { act, bottomBar, facts, field, group, head, link, more, note, panels, safe, split, toLink, workNote } from "./ui";
import { FILE, putIn, resultOf, type Swept, sweptOf, type Told, toldOf } from "./words-keep";
import { aboutWhich, alongside, countOf, cueProblems, type How, isEmpty, type Judged, judge, linesSaying, nameOf, newProblems, printOf, type Result, saidOtherwise, saysMore, textsOf, unitOf, type Words } from "./words-shape";
import { credits, spoken, spokenShort, toneIn, typeHtml } from "./words-type";

export const WAY = "words";
const LEAD = "The text of your post, and the web pages its facts come from.";
const host = (url: string) => (URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, "") || url : url);

// ---- what a change costs ----
export const recordedNow = (ctx: Ctx, slug: string, w: Words) => w.kind === "story" && voiceOn(ctx.root, slug, w.it).recorded;
const cost = (ctx: Ctx, s: State, w: Words, next: Words, n?: number): string | undefined => {
  const says: string[] = [];
  if (w.kind === "story" && next.kind === "story" && spokenText(w.it.lines) !== spokenText(next.it.lines) && recordedNow(ctx, s.slug, w))
    says.push(`${n ? "This line" : "The voice"} is already recorded. You will have to record again, for about ${credits(spokenText(next.it.lines).length)} ElevenLabs credits.`);
  if (s.approved.length) says.push(`You will have to approve ${and(s.approved.map((a) => NAMED[a]))} again.`);
  if (byHand(ctx.root, s.slug, FILE[w.kind]) && !isEmpty(w)) says.push(LOST);
  return says.length ? `${says.join(" ")} Use the new version?` : undefined;
};
// The check again, on what would be written: one piece may leave what was wrong before, all of it may not.
export const stillWrong = (ctx: Ctx, w: Words, next: Words, r: Exclude<Result, { cannot: string }>) => {
  const today = dayOf(ctx.now), after = judge(next, today).problems;
  return r.part === "all" ? after : newProblems(judge(w, today).problems, after);
};

// ---- the words themselves ----
const words = (s: string, w: Words) => (w.it.language ? `<span lang="${w.it.language}">${safe(s)}</span>` : safe(s));
const quoted = (says: string[], w: Words) => says.map((x) => `“${words(x, w)}”`).join(", ");
const list = (items: string[], cls = "rows") => (items.length ? `<ul class="${cls}">${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const small = (html: string) => `<small class="soft">${html}</small>`;
const under = (says: string[]) => (says.some(Boolean) ? `<span class="under">${says.filter(Boolean).map((x) => small(x)).join("")}</span>` : ""); // side by side where there is room
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
// What the check found, for the screen. It is put into plain words only here, after it was compared and sorted.
export const found = inFull;
// The line whose picture stays on the screen at each of these, if it is not its own.
const picturesOf = (all: StoryLine[]) => {
  let at = 0;
  return all.map((l, i) => (l.stay && at ? at : ((at = i + 1), undefined)));
};
const samePicture = (n?: number) => (n ? small(`Same picture as line ${n}`) : "");
const lineHtml = (l: StoryLine, w: Words) => `${words(l.caption, w)}${saidOtherwise(l) ? `<br>${small(spoken(l.say!, w))}` : ""}`;
const slideHtml = (s: Slide, w: Words) => [
  ...Object.values(s.words).map((t) => words(t, w)),
  ...(s.passport ? [words(s.passport, w)] : []),
  ...(s.stops ?? []).map((p) => `${safe(`${p.from} to ${p.to}`)} ${words(p.name, w)}${p.known ? `, ${words(p.known, w)}` : ""}${p.way ? `<br>${small(`${safe(`${p.way.minutes} minutes by ${p.way.by}`)}${p.way.says ? `, shown as ${words(p.way.says, w)}` : ""}`)}` : ""}`),
  ...(s.pins ?? []).map((p) => `${words(p.name, w)}${p.known ? `: ${words(p.known, w)}` : ""}`),
].join("<br>");
// In the list: its first text, and the others small below it.
const slideRow = (s: Slide, w: Words) => {
  const [first, ...rest] = Object.values(s.words), names = pinsOf(s).map((p) => p.name);
  return `${words(first ?? names.join(", "), w)}${rest.length ? `<span class="rest">${rest.map((t) => small(words(t, w))).join("")}</span>` : ""}`;
};
const pictureHtml = (s: Slide, w: Words) => (w.kind === "carousel" && w.photos ? "" : `<p class="soft">Picture: ${words(s.alt ?? "", w)}</p>`);
const unitHtml = (w: Words, n: number) => {
  const u = unitOf(w, n);
  if (u === undefined) return "";
  return typeof u === "string" ? `<p class="caption">${words(u, w)}</p>` : "caption" in u ? `<p>${lineHtml(u, w)}</p>` : `<p>${slideHtml(u, w)}</p>${pictureHtml(u, w)}`;
};
const wholeHtml = (w: Words) => {
  if (w.kind === "carousel") return `<ol class="rows">${w.it.slides.map((s, i) => `<li>${small(`Slide ${i + 1}`)}<br>${slideHtml(s, w)}</li>`).join("")}</ol>${unitHtml(w, 0)}`;
  const same = picturesOf(w.it.lines);
  return `<ol class="rows">${w.it.lines.map((l, i) => `<li>${small(`Line ${i + 1}`)}<br>${lineHtml(l, w)}${same[i] ? `<br>${samePicture(same[i])}` : ""}</li>`).join("")}</ol>`;
};

export type Seen = { ctx: Ctx; slug: string; version: string; s: State; w: Words; j: Judged; told: Told[]; swept: Swept[]; off?: string; busy?: string }; // busy: off only while a job works on the post

// ---- where the facts come from ----
const source = (url: string, claim?: string, more = "") => `<div class="source">${/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${icon("link", "s")}<span>${safe(host(url))}</span></a>` : `<b>${safe(url)}</b>`}${claim ? `<p>${safe(claim)}</p>` : ""}${more}</div>`;
const readOn = (url: string, day?: string) => (day ? small(`Read on ${safe(sayDay(day))}`) : /^https?:/.test(url) ? small("Date not known") : "");
const sourcesHtml = ({ ctx, w }: Seen, n: number): string[] => {
  const texts = w.kind === "story" ? [w.it.lines[n - 1].caption] : n ? textsOf(w.it.slides[n - 1]) : [w.it.caption];
  const row = (url: string, claim: string | undefined, backs: string[], day?: string) => {
    const part = backs.filter((b) => !texts.includes(b)); // all of it needs no saying
    return source(url, claim, `${readOn(url, day)}${part.length ? small(`For ${quoted(part, w)}`) : ""}`);
  };
  if (w.kind === "story") return w.it.sources.flatMap((s) => {
    const here = (s.backs ?? []).filter((b) => linesSaying(w.it.lines, b).includes(n));
    return here.length ? [row(s.url, s.claim, here, s.checked)] : [];
  });
  return w.it.facts.flatMap((f) => {
    const here = f.backs.filter((b) => texts.some((t) => spans(t, b).length));
    return here.length ? [row(f.url, ctx.memory.pagesRead(f.url)[0]?.claim, here, f.checked)] : [];
  });
};
const differHtml = (w: Words, approved = false) => {
  const all = w.it.differ;
  if (!all?.length) return all ? `<p class="soft">No disagreement was found between the sources.</p>` : approved ? "" : note("Jauntcut did not note if the sources disagree. For important facts, compare them yourself.");
  return `<section class="differ"><h2>Where the sources disagree</h2>${approved ? "" : `<p class="soft">Read this part before you approve the text.</p>`}${list(all.map((d) => `<b>${safe(d.about)}</b>${d.says.map((s) => `<br>${safe(s.who)}: ${safe(s.what)} <small>${link(s.url, host(s.url))}</small>`).join("")}<br>What the text does: ${safe(d.does)}`))}</section>`;
};
const everySource = (w: Words) => list((w.kind === "story" ? w.it.sources.map((s) => ({ ...s, day: s.checked })) : (w.it as Carousel).facts.map((f) => ({ claim: "", url: f.url, backs: f.backs, day: f.checked, shows: [] as string[] })))
  .map((s) => source(s.url, s.claim, `${readOn(s.url, s.day)}${[...(s.backs ?? []), ...(s.shows ?? [])].map((b) => small(`“${words(b, w)}”`)).join("")}`))) || `<p class="soft">There are no sources yet.</p>`;
const everyQuestion = (j: Judged, w: Words) => `${list(j.answered.map((a) => `<b>${words(a.ask, w)}</b><br><span class="soft">Line ${a.line}: “${words(a.answer, w)}”</span>`))}${j.open.length ? `<h3>Not answered</h3>${list(j.open.map((o) => `<b>${words(o.ask, w)}</b><br><span class="soft">${safe(o.leftOpen)}</span>`))}` : ""}`;

// ---- what waits for a yes ----
type More = { icon?: IconName; look?: "tint" | "text" };
const askLine = (label: string, { slug, w, off }: Seen, n: number, how: How, given: Record<string, unknown> = {}, { icon: sign, look = "tint" }: More = {}) => act(label, `${WAY}/line`, { slug, n, print: printOf(w, n), how, ...given }, { look, icon: sign, off, about: nameOf(w, n) });
// A yes, which needs no assistant: it can be given as long as no job is at the post.
const yes = ({ slug, busy }: Seen, label: string, all: { text: string; why: string }[], about?: string) => act(label, `${WAY}/agree`, { slug, lines: all.map(({ text: t, why }) => ({ text: t, why })) }, { off: busy, look: "tint", icon: "tick", about });
const gave = (says: string) => `<p class="ok">${icon("tick", "s")}<span>${says}</span></p>`;

const SAY_A_LOT = "Words such as every, only and first say a lot. Open the source and see if it says the same.";
const sweptHtml = (t: Swept, w: Words) => `<b>Does the source say ${quoted(t.says, w)}?</b><p>“${words(t.text, w)}”</p>${t.from.map(({ url, claim }) => source(url, claim ?? "Open the page to check")).join("")}`;
const narrow = (seen: Seen, t: Swept, look: More["look"] = "tint") => askLine(t.says.length > 1 ? "Use weaker words" : "Use a weaker word", seen, t.n, "narrow", { text: t.says.join(", ") }, { icon: "edit", look });
const SORT: Record<Told["sort"], string> = { nofact: "Not a fact", own: "A number or time Jauntcut chose", estimate: "An estimate", worked: "Calculated from other facts" };
const FINE_IF = "No source was found. That is fine if it is not a fact, or if it is your own choice or number.";
// Why it has none, and a word in it that says a lot.
const whyNone = (t: Told, w: Words): string[] => {
  const loud = t.sort === "nofact" ? sweepingIn(t.text, w.it.language) : [];
  const why = t.why ? `${SORT[t.sort]}: ${safe(t.why)}` : t.sort === "nofact" ? "" : `${SORT[t.sort]}. No reason given`;
  return [why && (/[.?!]$/.test(why) ? why : `${why}.`), loud.length ? `Is it really ${quoted(loud, w)}? If not, use ${loud.length > 1 ? "weaker words" : "a weaker word"}.` : ""].filter(Boolean);
};
const toldHtml = (t: Told, w: Words) => { const says = whyNone(t, w); return `<p>“${words(t.text, w)}”</p>${says.length ? small(says.join(" ")) : ""}`; };
const findSource = (seen: Seen, t: Told, look: More["look"] = "tint") => (t.sort === "estimate" ? "" : askLine("Find a source", seen, t.n, "source", { text: t.text }, { icon: "search", look }));
// What a picture shows, for somebody who can't see it, is no claim of the post: those are read and confirmed together.
export const describes = (w: Words, t: Told) => t.sort === "nofact" && !!t.why && w.kind === "carousel" && w.it.slides.some((s) => s.alt === t.text) && !sweepingIn(t.text, w.it.language).length;
const row = (html: string, buttons: string) => `<div>${html}</div><div class="acts">${buttons}</div>`; // in a list "rows ask": the text, and beside it its buttons

const sweepList = (seen: Seen) => {
  const { w, swept } = seen;
  return swept.length ? `<h2>Words that may say too much</h2><p class="soft">${SAY_A_LOT} If it does not, use a weaker word.</p>${list(swept.map((t) => row(`${small(nameOf(w, t.n))}${sweptHtml(t, w)}`, `${t.agreed ? gave("You confirmed this") : yes(seen, "Yes, it says this", [{ text: t.key, why: t.why }], nameOf(w, t.n))}${narrow(seen, t, t.agreed ? "text" : "tint")}`)), "rows ask")}` : "";
};
// Every one that is still open is shown, and answered by itself. Those that were kept fold away.
const aloneList = (seen: Seen) => {
  const { w, told } = seen, pictures = told.filter((t) => describes(w, t)), texts = told.filter((t) => !pictures.includes(t)), left = texts.filter((t) => !t.agreed), had = texts.filter((t) => t.agreed), open = pictures.filter((t) => !t.agreed);
  const rows = (ts: Told[]) => list(ts.map((t) => row(`${small(nameOf(w, t.n))}${toldHtml(t, w)}`, `${t.agreed ? gave("You said: no source needed") : yes(seen, "No source needed", [t], nameOf(w, t.n))}${findSource(seen, t, t.agreed ? "text" : "tint")}`)), "rows ask");
  const about = pictures.length ? `<h2>Picture descriptions</h2><p class="soft">For people who can’t see the pictures. Read them, then confirm them together.</p>${more(`${pictures.length} picture ${pictures.length === 1 ? "description" : "descriptions"}`, list(pictures.map((t) => `${small(nameOf(w, t.n))}<br>“${words(t.text, w)}”`)), open.length > 0)}<div class="acts">${open.length ? yes(seen, open.length === 1 ? "Confirm this description" : `Confirm these ${open.length} descriptions`, open) : gave("Confirmed")}</div>` : "";
  return `${left.length ? `<h2>Text with no source</h2><p class="soft">${FINE_IF}</p>${rows(left)}${left.length > 1 ? `<div class="acts">${yes(seen, `No source needed for all ${left.length}`, left)}</div>` : ""}` : ""}${had.length ? more(`You said: no source needed (${had.length})`, rows(had)) : ""}${about}`;
};
// Each thing that is open counts once, and so do the picture descriptions together: one press answers them.
const stillOpen = ({ w, j, told, swept }: Seen) => {
  const ts = told.filter((t) => !t.agreed), at = [...swept.filter((t) => !t.agreed), ...ts.filter((t) => !describes(w, t))], pictures = ts.length > ts.filter((t) => !describes(w, t)).length;
  return { problems: j.problems.length, at, pictures, count: at.length + Number(pictures) };
};

// ---- the pane: one line, slide or caption ----
const panelHtml = (seen: Seen, keys: number[], n: number, same?: number) => {
  const { ctx, slug, w, j, told } = seen, u = unitOf(w, n)!, problems = j.problems.filter((p) => aboutWhich(p) === n), sources = sourcesHtml(seen, n), alone = told.filter((t) => t.n === n && !describes(w, t)), pictures = told.filter((t) => t.n === n && describes(w, t)), wide = seen.swept.filter((t) => t.n === n), answers = j.answered.filter((a) => a.line === n);
  const whole = typeof u !== "string" && "caption" in u ? u.caption : undefined, of = (t: string) => (t === whole ? "" : `<p>“${words(t, w)}”</p>`);
  const [first = "", ...others] = typeof u === "string" || "caption" in u ? [] : [slideHtml(u, w)].flatMap((h) => h.split("<br>"));
  const text = typeof u === "string" ? `<p class="caption">${words(u, w)}</p>` : "caption" in u ? `<div class="echo"><p class="quote">${words(u.caption, w)}</p>${saidOtherwise(u) ? small(spoken(u.say!, w)) : toneIn(u.say) ? small(toneIn(u.say)) : ""}${samePicture(same)}</div>` : `<p class="quote">${first}</p>${others.length ? `<p>${others.join("<br>")}</p>` : ""}${pictureHtml(u, w)}`;
  const box = (title: string, html: string, buttons: string, kind = "") => `<div class="check${kind}"><h3>${title}</h3>${html}<div class="acts same">${buttons}</div></div>`;
  return `${panelHead("words", nameOf(w, n), keys, n, w.kind === "story" ? "line" : "slide")}${text}
${problems.length ? `<div class="check wrong"><h3>To fix</h3>${list(problems.map((p) => safe(found(p))))}</div>` : ""}
${wide.map((t) => (t.agreed ? `${gave(`You confirmed that the source says ${quoted(t.says, w)}`)}<div class="acts">${narrow(seen, t, "text")}</div>` : box(`Does the source say ${quoted(t.says, w)}?`, `${of(t.text)}<p>${SAY_A_LOT}</p>`, `${yes(seen, "Yes, it says this", [{ text: t.key, why: t.why }], nameOf(w, n))}${narrow(seen, t)}`))).join("")}
${alone.map((t) => (t.agreed ? `${gave(`You said: no source needed${t.text === whole ? "" : ` for “${words(t.text, w)}”`}`)}<div class="acts">${findSource(seen, t, "text")}</div>` : box(t.text === whole ? "This line has no source" : `No source for “${words(t.text, w)}”`, `<p>${whyNone(t, w).join(" ") || FINE_IF}</p>${whyNone(t, w).length ? `<p>${FINE_IF}</p>` : ""}`, `${yes(seen, "No source needed", [t], nameOf(w, n))}${findSource(seen, t)}`))).join("")}
${pictures.map((t) => (t.agreed ? gave("You confirmed the picture description") : box("Does this describe the picture?", `<p>“${words(t.text, w)}”</p>`, yes(seen, "Confirm this description", [t], nameOf(w, n))))).join("")}
${sources.length ? `<h3>${sources.length === 1 ? "Source" : "Sources"}</h3>${sources.join("")}` : alone.length ? "" : `<h3>Source</h3><p class="soft">None</p>`}
${answers.length ? `<h3>${answers.length === 1 ? "Question it answers" : "Questions it answers"}</h3>${list(answers.map((a) => `${words(a.ask, w)}<br>${small(`“${words(a.answer, w)}”`)}`), "asks")}` : ""}
<h3>Change this ${w.kind === "story" ? "line" : n ? "slide" : "caption"}</h3><p class="soft">${safe(ASSISTANT.name)} writes a new version. You compare the two before anything changes.</p>${recordedNow(ctx, slug, w) ? note("This line is already recorded. A new version is free to ask for, but if you use it, you have to record again.") : ""}
<div class="acts same">${askLine("Make it shorter", seen, n, "shorter")}${askLine("Make it simpler", seen, n, "simpler")}</div>
${group(`${field("wish", "Or describe another change", { rows: 2, hint: "Example: say why this matters to people in India" })}<div class="acts">${askLine("Ask for this change", seen, n, "own")}</div>`, `${w.kind}-${n}`)}
${more("Edit the text yourself", typeHtml(ctx, w, n, { slug, version: seen.version, from: "words", off: seen.busy }))}`;
};

// ---- a new version, beside the one there is ----
const measured = (w: Words, ctx: Ctx, j = judge(w, dayOf(ctx.now))) => {
  const wrong = j.problems.length, [least, most] = w.kind === "story" ? lengthOf(w.it) : [0, 0], long = j.seconds ?? 0;
  return facts([
    ...(w.kind === "story" ? [{ icon: "clock" as const, text: `${clock(long)} (${long < least ? `at least ${clock(least)}` : `limit ${clock(most)}`})` }, { icon: "question" as const, text: `${j.answered.length} ${j.answered.length === 1 ? "question" : "questions"} answered` }] : [{ icon: "carousel" as const, text: `${w.it.slides.length} slides` }]),
    { icon: wrong ? "warn" : "tick", text: wrong ? `${wrong} ${wrong === 1 ? "problem" : "problems"} to fix` : "No problems found" },
  ]);
};
const beside = (old: string, fresh: string) => `<div class="versus"><div><h3>Now</h3>${old}</div><div><h3>New</h3>${fresh}</div></div>`;
const changesHtml = (w: Words, next: Words, open = true) => {
  const { gone, come } = alongside(w, next);
  return gone.length || come.length ? more("What else changes", `${come.length ? `<h3>Added</h3>${list(come.map((c) => safe(c)))}` : ""}${gone.length ? `<h3>Removed</h3>${list(gone.map((g) => safe(g)))}` : ""}`, open) : "";
};
export const keepOld = (slug: string, job: number, label = "Keep the current version") => act(label, `${WAY}/keep`, { slug, job }, { quiet: true });
export const offerHtml = (seen: Seen, job: JobRecord, main = true): string => {
  const { ctx, slug, s, w, off, version } = seen, r = resultOf(job), top = `<h2>${safe(job.what)}</h2>`, wish = typeof job.input.wish === "string" && job.input.wish ? `<p class="soft">You asked: ${safe(job.input.wish)}</p>` : "";
  const say = (why: string) => `<section class="offer">${top}${wish}${note(safe(why), "warn")}<div class="acts">${keepOld(slug, job.id, "Close")}</div></section>`;
  if (!r) return say("The new version could not be opened. Ask again.");
  if ("cannot" in r) return say(`This change is not possible: ${r.cannot}`);
  const { next, errors, whys } = putIn(w, version, r, (n) => printOf(w, n));
  const wrong = [...errors, ...stillWrong(ctx, w, next, r)];
  if (wrong.length) return say(`This version no longer fits. ${wrong.map(found).join(". ")}`);
  const given = new Map(whys.map((x) => [x.text, x.why])), had = new Set(seen.told.map((t) => t.text));
  const alone = toldOf(ctx.memory, slug, judge(next, dayOf(ctx.now)).alone).filter((a) => !had.has(a.text)).map((a) => ({ ...a, why: given.get(a.text) ?? a.why }));
  const asked = new Set(seen.swept.map((t) => t.key)), wide = sweptOf(ctx.memory, slug, judge(next, dayOf(ctx.now)).sweeping).filter((t) => !asked.has(t.key));
  const n = r.part === "one" ? r.n : undefined, body = n !== undefined ? beside(unitHtml(w, n), unitHtml(next, n)) : beside(`${measured(w, ctx)}${wholeHtml(w)}`, `${measured(next, ctx)}${wholeHtml(next)}`);
  return `<section class="offer">${top}${wish}${body}${alone.length ? `<h3>Text with no source in the new version</h3>${list(alone.map((t) => toldHtml(t, next)))}` : ""}${wide.length ? `<h3>Words in the new version that may say too much</h3>${list(wide.map((t) => sweptHtml(t, next)))}` : ""}${JSON.stringify(next.it.differ) === JSON.stringify(w.it.differ) ? "" : differHtml(next)}${changesHtml(w, next, n !== undefined)}
<div class="acts">${act("Use the new version", `${WAY}/use`, { slug, job: job.id }, { off, quiet: !main, icon: "tick", ask: cost(ctx, s, w, next, n) })}${keepOld(slug, job.id)}</div></section>`;
};

// ---- a post with no text yet ----
const follows = (ctx: Ctx, slug: string) => {
  try {
    const p = pickedOf(ctx.root, slug);
    const style = styleOf(ctx.root, slug)?.style;
    return p ? `<p>It follows the outline you chose, “${safe(p.plan.name)}”. The facts are checked now.${style ? ` Style: “${safe(style.name)}”.` : ""}</p>` : "";
  } catch (e) {
    if (e instanceof Refused) return styleWrong(ctx.root, slug) ? "" : note(`${safe(e.message)}.`, "warn"); // the page still opens, and says what to do. Of the style the app says it on every page
    throw e;
  }
};
export const emptyHtml = ({ ctx, slug, off }: Seen, top: string) => {
  const id = ctx.memory.post(slug)?.idea, idea = id === undefined ? undefined : ctx.memory.idea(id)?.idea;
  const work = `${head(STEP.words, { lead: LEAD })}${top}<p>${safe(ASSISTANT.name)} reads the sources, writes the text and fixes what the automatic check finds. Then you read it and approve it. Nothing is drawn before that.</p>${follows(ctx, slug)}
${group(`${field("wish", `Anything ${ASSISTANT.name} should know? (optional)`, { rows: 3 })}<div class="acts">${act("Research and write the text", `${WAY}/write`, { slug }, { off, icon: "research" })}</div>${workNote()}`, "write")}`;
  return idea ? split(work, inspector(`<h2 class="s">${safe(idea.hook)}</h2><h3>Questions it will answer</h3>${list(idea.questions.map((q) => safe(q)), "dash")}<h3>First sources</h3>${idea.sources.map((s) => source(s.url, s.claim)).join("")}`), "Your idea") : work;
};

// ---- the page ----
const rowsOf = (seen: Seen, keys: number[]): { all: Line[]; same: (number | undefined)[] } => {
  const { w, j } = seen, { at } = stillOpen(seen), open = new Set(at.map((t) => t.n)), wrong = new Set(j.problems.map(aboutWhich)), same = w.kind === "story" ? picturesOf(w.it.lines) : [];
  const mark = (n: number) => (wrong.has(n) ? '<span class="tag red">To fix</span>' : open.has(n) ? TO_CHECK : "");
  return { same, all: keys.map((n) => {
    const texts = w.kind === "story" ? [w.it.lines[n - 1].caption] : n ? textsOf(w.it.slides[n - 1]) : [w.it.caption];
    const html = w.kind === "story" ? `${words(w.it.lines[n - 1].caption, w)}${under([saysMore(w.it.lines[n - 1], w) ? spokenShort(w.it.lines[n - 1], w) : "", toneIn(w.it.lines[n - 1].say), same[n - 1] ? `Same picture as line ${same[n - 1]}` : ""])}`
      : n ? slideRow(w.it.slides[n - 1], w) : `${small("Caption")}${words(w.it.caption.split("\n")[0], w)}`;
    return { key: n, no: n || "", html, title: n ? texts[0] ?? "" : "The caption", words: texts.join(" ").split(/\s+/).length, mark: mark(n), check: open.has(n) || wrong.has(n) };
  }) };
};
const TABS = ["text", "check", "questions", "sources"];
export const wordsHtml = (seen: Seen, { top, offers, cannotAsk, show }: { top: string; offers: string[]; cannotAsk?: string; show: string | null }): string => {
  const { slug, s, w, j, told, swept, busy } = seen, approved = s.approved.includes("words"), units = Array.from({ length: countOf(w) }, (_, i) => i + 1), keys = w.kind === "carousel" ? [...units, 0] : units;
  const open = stillOpen(seen), { all, same } = rowsOf(seen, keys), chosen = all.find((l) => l.check)?.key ?? keys[0], waiting = offers.length > 0, cues = w.kind === "story" ? cueProblems(w.it) : [], differ = w.it.differ?.length ?? 0;
  const checked = swept.length + told.length > 0, asks = j.answered.length + j.open.length > 0;
  const has = TABS.filter((t) => (t === "check" ? checked : t === "questions" ? asks : true)), tab = has.includes(show ?? "") ? show! : "text";
  const undated = j.undated.length ? note(`${undatedSays(j.undated.length)}: ${[...new Set(j.undated.map((u) => host(u.url)))].map((h) => safe(h)).join(", ")}. Check prices, visa rules and news again.`, "warn") : "";
  const fix = j.problems.length ? `<section class="tofix"><h2>To fix</h2>${list(j.problems.map((p) => { const n = aboutWhich(p); return `<span class="fix">${safe(found(p))}</span>${n !== undefined && keys.includes(n) ? ` ${goes("words", n, "Show it")}` : ""}`; }))}</section>` : "";
  const text = `${w.it.language ? note(`Ask someone who speaks ${NAMES[w.it.language]} to read the text before you approve it. The check can’t tell if it sounds natural.`, "warn") : ""}${differ && !approved ? `<div class="note warn told"><p>The sources disagree on ${differ === 1 ? "one point" : `${differ} points`}. Read that before you approve the text.</p>${goes("part", "sources", "Read it", { look: "tint" })}</div>` : ""}${lines("words", w.kind === "story" ? "Lines" : "Slides", all, chosen!)}`;
  const PART: Record<string, { label: string; icon?: IconName; count?: number; html: string }> = {
    text: { label: "Text", html: text },
    check: { label: open.count ? "To check" : "Checked", icon: open.count ? "flag" : "tick", ...(open.count ? { count: open.count } : {}), html: `${sweepList(seen)}${aloneList(seen)}` },
    questions: { label: "Questions it answers", html: everyQuestion(j, w) },
    sources: { label: "Sources", html: `${undated}${differHtml(w, approved)}${everySource(w)}` },
  };
  const work = `${head(STEP.words, { lead: LEAD })}${measured(w, seen.ctx, j)}${top}${offers.join("")}${fix}${cues.length ? note(`Some background sounds no longer match the text: ${safe(cues.map(plainProblem).join(". "))}. They are checked again in the ${STEP.look} step.`, "warn") : ""}
${track("words", all, chosen!)}${parts("part", "What to see", has.map((key) => ({ key, ...PART[key] })), tab, "show")}
${panels("part", has.map((key) => ({ key, html: PART[key].html })), tab)}`;
  const aside = inspector(`${panels("words", keys.map((n) => ({ key: n, html: panelHtml(seen, keys, n, same[n - 1]) })), chosen)}
<div class="other">${more("Change the whole text", group(`${field("wish", "What should change?", { rows: 2, hint: "Example: start with the people, not the date" })}<div class="acts">${act("Ask for a new version", `${WAY}/all`, { slug, how: "own" }, { off: cannotAsk, quiet: true })}</div>`, "all"))}</div>`);
  return `${split(work, aside, w.kind === "story" ? "The chosen line" : "The chosen slide")}${barHtml(seen, { approved, waiting, cannotAsk, busy })}`;
};
// What is left to do, and the one button that is the next step.
const barHtml = (seen: Seen, { approved, waiting, cannotAsk, busy }: { approved: boolean; waiting: boolean; cannotAsk?: string; busy?: string }) => {
  const { slug, s, j } = seen, { problems, count, pictures } = stillOpen(seen), next = (main: boolean) => nextToCheck("words", pictures ? "part-check" : undefined, main);
  const approve = (look: "main" | "tint" | "text") => act("Approve the text", `${WAY}/approve`, { slug, print: s.prints.words }, { off: busy, look, ...(look === "main" ? { icon: "tick" as const } : {}), ask: !count && !problems && j.undated.length ? `${undatedSays(j.undated.length)}. Approve the text anyway?` : undefined });
  const things = `${count} ${count === 1 ? "thing" : "things"}`, wrong = `${problems} ${problems === 1 ? "problem" : "problems"} to fix`, on = toLink(`/create/${slug}/look`, `Continue to ${STEP.look}`, { icon: "next" });
  const fix = act(`Let ${ASSISTANT.name} fix ${problems === 1 ? "this" : "these"}`, `${WAY}/all`, { slug, how: "fix" }, { off: cannotAsk, quiet: waiting });
  if (approved) return bottomBar(problems || count ? `You approved the text. Still open: ${[...(problems ? [wrong] : []), ...(count ? [`${things} to check`] : [])].join(", ")}` : "You approved the text", `${problems ? act(`Let ${ASSISTANT.name} fix ${problems === 1 ? "this" : "these"}`, `${WAY}/all`, { slug, how: "fix" }, { off: cannotAsk, quiet: true }) : count ? next(false) : ""}${on}`, problems || count ? "flag" : "tick");
  if (busy) return bottomBar(busy, approve("main"), "clock");
  if (waiting) return bottomBar(`A new version is ready. Compare the two${problems ? `. ${wrong}` : count ? `. ${things} to check` : ""}`, `${problems ? fix : count ? next(false) : ""}${approve("text")}`, "same");
  if (problems) return bottomBar(count ? `${wrong}, ${things} to check` : wrong, `${count ? next(false) : ""}${fix}`, "warn");
  return count ? bottomBar(`${things} to check`, `${approve("text")}${next(true)}`, "flag") : bottomBar("Ready to approve", approve("main"), "tick");
};
