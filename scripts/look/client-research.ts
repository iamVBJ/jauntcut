// The browser's part of the Research page. Which data-rs-… says what is in wizard/words-list.ts, which writes them.
// The server says what each line holds and what is asked about it. Here is only which line is open, and what is typed and not saved:
// that is kept in the tab, by line, until it is saved or taken back. After every action the page is fetched and only the parts that
// changed are put in place, so the open line, the text in the box and the place on the page stay. The sound of a line and the panel
// beside the list are the browser's too: the server only says which recordings there are, and what the panel holds.
import { icon } from "./icons";

// What is typed, held against the text as it is stored. By itself, so that a test can run it.
//   d   the line as the server wrote it: fields [{ at, name, text }], voice, offer
//   m   what is typed for it: f (each text by its name), say (its own words for the voice), tone (how those sound),
//       was (each text as it was stored when the typing began), offer (the new text it is typed into, and in base what that said)
export const RESEARCH_TEXT = `
const rsStored = (d) => Object.fromEntries(d.fields.map((f) => [f.at, f.text]));
// Where the marked words of a text stand while it is typed in: each that lies whole before or after what changed.
const rsMarks = (was, now, marks) => {
  const least = Math.min(was.length, now.length);
  let a = 0, b = 0;
  while (a < least && was[a] === now[a]) a++;
  while (b < least - a && was.at(-1 - b) === now.at(-1 - b)) b++;
  return marks.flatMap(([from, to]) => (to <= a ? [[from, to]] : from >= was.length - b ? [[from + now.length - was.length, to + now.length - was.length]] : []));
};
const rsSame = (a, b) => Object.keys({ ...a, ...b }).every((at) => (a[at] ?? "").trim() === (b[at] ?? "").trim());
const rsTyped = (d, m) => { const is = rsStored(d); return Object.fromEntries(Object.entries(m.f).filter(([at, t]) => t.trim() !== (is[at] ?? "").trim())); };
const rsFrom = (d, m) => (!m.offer ? rsStored(d) : d.offer && d.offer.job === m.offer ? d.offer.text : m.base ?? rsStored(d));
// Of the voice: what it says without how it begins, whose words count for a text that was made, and another tone. One that was taken
// out of its field is gone (rsToneless).
const rsBare = (t) => t.replace(/^(?:\\s*\\[[^\\]]*\\])+\\s*/, ""), rsVoice = (d, m) => (m.offer && d.offer?.job === m.offer && d.offer.voice ? d.offer.voice : d.voice), rsTone = (d, m) => { const t = (m.tone ?? "").replace(/[\\[\\]]/g, "").trim(); return d.voice && t && t !== (rsVoice(d, m).tone ?? "") ? t : ""; };
const rsToneless = (d, m) => !!d.voice && typeof m.tone === "string" && !m.tone.replace(/[\\[\\]]/g, "").trim() && !!rsVoice(d, m).tone;
const rsDirty = (d, m) => !rsSame(m.f, rsFrom(d, m)) || typeof m.say === "string" || !!rsTone(d, m) || rsToneless(d, m) || (m.wish ?? "").trim() !== (m.began ?? "").trim(); // began: what the page itself wrote into the wish
const rsEmpty = (d, m) => Object.values(m.f).some((t) => !t.trim()) || (typeof m.say === "string" && !m.say.trim());
// Saving what was offered as it is uses that very version, with all that was found for it.
const rsUses = (d, m) => !!m.offer && !!d.offer && d.offer.job === m.offer && rsSame(m.f, rsFrom(d, m)) && typeof m.say !== "string" && !rsTone(d, m) && !rsToneless(d, m);
const rsCanSave = (d, m) => !rsEmpty(d, m) && (rsUses(d, m) || !rsSame(m.f, rsStored(d)) || !!rsTone(d, m) || rsToneless(d, m) || (typeof m.say === "string" && rsBare(m.say).trim() !== rsBare(d.voice?.says ?? "").trim()));
// The text as the voice says it: names and numbers as they were spoken, where the same whole word stands there still.
const rsSpoken = (d, m) => {
  const v = rsVoice(d, m), now = m.f[d.fields[0]?.at] ?? "", places = [];
  const whole = (before, after, shown) => !/[\\p{L}\\p{M}\\p{N}\\p{Sc}\\u200d]$|\\p{Nd}[.,:]$/u.test(before) && !(/^\\p{Nd}/u.test(shown) && /(?:^|\\s)[-−+]$/u.test(before)) && !(shown.endsWith(".") ? /^\\p{Nd}/u : /^[\\p{L}\\p{M}\\p{N}\\u200d%°]|^[.,:]\\p{Nd}/u).test(after);
  const text = now.normalize("NFC");
  for (const [shown, spoken] of [...(v.pairs ?? [])].sort((x, y) => y[0].length - x[0].length))
    for (let i = text.indexOf(shown); i >= 0; i = text.indexOf(shown, i + 1)) { const to = i + shown.length; if (whole(text.slice(0, i), text.slice(to), shown) && !places.some((p) => p.from < to && p.to > i)) places.push({ from: i, to, spoken }); }
  return places.sort((x, y) => y.from - x.from).reduce((t, p) => t.slice(0, p.from) + p.spoken + t.slice(p.to), text);
};
// What the voice says now: of a text that did not change, all that it said, and of another one that text.
const rsReads = (d, m) => { const at = d.fields[0]?.at; return (m.f[at] ?? "").trim() === (rsFrom(d, m)[at] ?? "").trim() ? rsVoice(d, m).says : rsSpoken(d, m); };
// What "Use the text" makes the voice say: the text in that way, or what it says now where those are the same words, with its own commas.
// Whether it has other words than that (own), and what it goes on following while the text is typed: that, or the text letter for letter.
const rsAlike = (a, b) => { const [x, y] = [a, b].map((t) => t.normalize("NFC").replace(/[^\\p{L}\\p{M}\\p{N}\\p{Sc}%°]+/gu, " ").trim().toLowerCase()); return x === y; };
const rsAsText = (d, m) => { const now = rsBare(rsReads(d, m)), text = rsSpoken(d, m); return rsAlike(now, text) ? now : text; };
const rsOwn = (d, m) => !rsAlike(typeof m.say === "string" ? m.say : rsBare(rsReads(d, m)), rsSpoken(d, m));
const rsFollows = (d, m) => [rsAsText, (d_, m_) => m_.f[d_.fields[0].at]].find((f) => m.say === f(d, m));
const rsSays = (d, m) => { const t = rsTone(d, m), own = typeof m.say === "string" ? m.say.trim() : t ? rsReads(d, m).trim() : rsToneless(d, m) ? rsBare(rsReads(d, m)).trim() : undefined; return own === undefined ? undefined : t ? "[" + t + "] " + rsBare(own) : own; };
const rsSave = (d, m) => ({
  n: d.n, print: m.print, from: "list", ...(m.offer ? { job: m.offer } : {}),
  ...Object.fromEntries(Object.entries(m.f).map(([at, t]) => [at === "caption" && d.unit !== "slide" ? at : "w-" + at, t.trim()])),
  ...(d.voice ? { ["voice-" + d.n]: rsSays(d, m) === undefined ? "same" : "own", ...(rsSays(d, m) === undefined ? {} : { say: rsSays(d, m) }), ...(rsToneless(d, m) ? { toneless: true } : {}) } : {}),
});
const rsAsk = (d, m, how, wish) => {
  const typed = rsTyped(d, m);
  return { n: d.n, print: m.print, how, ...(how === "own" ? { wish } : {}), ...(Object.keys(typed).length ? { draft: typed } : {}), ...(m.offer ? { job: m.offer } : {}) };
};
// The text was changed by something else since this was typed: what was typed stays, as the whole text, and what nobody typed into is as it
// is now. Texts that have no place any more come back by themselves. moved: a text that was typed into says something else now.
const rsMoved = (d, m) => {
  const is = rsStored(d), f = { ...is }, lost = [], began = m.was, mine = (at) => !began || m.f[at] !== began[at];
  let moved = false;
  for (const [at, t] of Object.entries(m.f)) if (!mine(at)) continue; else if (at in is) { f[at] = t; if (is[at] !== began?.[at] && t !== is[at]) moved = true; } else lost.push(t);
  return { lost, m: { ...m, print: d.print, was: is, f, offer: undefined, base: undefined, err: "", busy: false, moved: moved || !!(m.moved && !rsSame(f, is)) } };
};
// Where each text of a list went, when lines came, went or changed: the very same text, or else, between two that stayed, one that
// shares at least half of its words. -1: there is no such line any more, and what was typed for it goes into no other.
const rsWhere = (a, b) => {
  const words = (s) => s.toLowerCase().match(/[\\p{L}\\p{M}\\p{N}]+/gu) ?? [], to = a.map(() => -1), long = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  const alike = (x, y) => { const p = words(x), q = words(y), left = [...q]; let n = 0; for (const w of p) { const i = left.indexOf(w); if (i >= 0) { left.splice(i, 1); n++; } } return n / Math.max(p.length, q.length, 1); };
  for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) long[i][k] = a[i] === b[k] ? long[i + 1][k + 1] + 1 : Math.max(long[i + 1][k], long[i][k + 1]);
  let i = 0, k = 0, from = 0, start = 0;
  const between = () => {
    const free = b.map((_, n) => n).slice(start, k);
    for (let n = from; n < i; n++) { const best = free.map((x) => [alike(a[n], b[x]), x]).sort((x, y) => y[0] - x[0])[0]; if (best && best[0] >= 0.5) { to[n] = best[1]; free.splice(free.indexOf(best[1]), 1); } }
  };
  while (i < a.length || k < b.length) {
    if (i < a.length && k < b.length && a[i] === b[k]) { between(); to[i] = k; from = ++i; start = ++k; }
    else if (k >= b.length || (i < a.length && long[i + 1][k] >= long[i][k + 1])) i++;
    else k++;
  }
  between();
  return to;
};
// Where the text a job began from belongs once the job is over: the line that job was asked for, which may have another number now, and
// nowhere if it is known already: typed in another box, noted as not saved, or saved meanwhile. left: what of it is not.
const rsBack = (d, lines, known) => {
  const flat = (t) => t.replace(/\\s+/g, " ").trim(), has = new Set([...known, ...lines.flatMap((l) => (l.fields ?? []).map((f) => f.text))].map(flat)), left = Object.values(d.draft).filter((t) => !has.has(flat(t)));
  return { left, to: !left.length ? undefined : d.print === d.asked ? d.n : lines.find((l) => l.print === d.asked && !l.is)?.n };
};
// What the voice says, in the words of a new text, with each tone of the old one where it stood: before the same word, or else
// before what changed.
const rsTones = (says, words) => {
  const cut = (s) => s.match(/\\[[^\\]]*\\]|[^\\s\\[]+/g) ?? [], all_ = cut(says), old = all_.filter((x) => x[0] !== "["), now = cut(words), least = Math.min(old.length, now.length), out = [...now];
  let a = 0, b = 0, i = old.length;
  while (a < least && old[a] === now[a]) a++;
  while (b < least - a && old.at(-1 - b) === now.at(-1 - b)) b++;
  for (const x of all_.reverse()) if (x[0] !== "[") i--; else out.splice(i <= a ? i : old.length - i <= b ? now.length - (old.length - i) : a, 0, x);
  return out.length === now.length ? words : out.join(" ");
};
// Which text was refused: the one with the words that the refusal names, or the only one that was changed.
const rsRefused = (d, m, says) => {
  const typed = rsTyped(d, m), its = Object.keys(typed), named = [...says.matchAll(/“([^”]+)”/g)].map((x) => x[1]);
  return its.find((at) => named.some((x) => typed[at].includes(x) || x.includes(typed[at].trim()))) ?? (its.length === 1 ? its[0] : undefined);
};
// A refusal as it is said in the box: without the number of the line, and without the text that stands right above it.
const rsShort = (d, m, says) => {
  const no = "A number in this " + d.unit + " has no source";
  for (const t of Object.values(m.f)) says = says.replace("Line " + d.n + " has a number without a source: “" + t.normalize("NFC").replace(/\\s+/g, " ").trim() + "”", () => no);
  says = says.replace(/(?:Slide \\d+|The caption): “[^]*?” has a number without a source/g, () => no);
  return says.split(no + ". " + no).join(no) + (/[.!?]$/.test(says) ? "" : ".");
};
// Whether a press can be the answer to what is on the screen: not the second one of a double-click, nor one that was on its way
// before the question was there. A press by key has no detail: whoever goes there by key has come to it.
const rsTooSoon = (detail, shown) => detail > 1 || (detail > 0 && shown < 500);
// THE rule for a press that spends credits, sends for a source, or changes the voice of the post: whether it is meant for the button there.
// Every such button has data-rs-costs, and nothing else decides about it. One that was pressed can be replaced by another at the same
// place, however long that takes, so a second press at one point never counts by itself.
//   press    by: "mouse", "finger" or "key"; when it began (at), where (x, y), and whether the key is held down (held)
//   last     the press before it, whatever that was on: where, when, and how far the pointer went from there since (away)
//   shown    since when the button says that it costs
const rsMeant = (press, last, { shown = 0 } = {}) => {
  if (press.by === "key") return !press.held;
  if (press.at - shown < 500) return false; // it was on its way before
  const far = last ? Math.hypot(press.x - last.x, press.y - last.y) : 0;
  return press.by === "finger" ? !last || far > 24 || press.at - last.at >= 2000 : !!last && Math.max(far, last.away) >= 8;
};
// The presses on the page, as that rule needs them: the one that is made (own) and the one before it. Only what the pointer did before a
// press began counts as gone away, not that it slipped while the button was held down. opens: a line was opened by it.
const rsPresses = () => {
  let last = null, before = null, own = null;
  return {
    down: (p, opens = false) => { before = last; own = p; last = { ...p, away: 0, opens }; },
    up: (p) => { last = { ...p, away: 0, opens: !!last?.opens }; },
    move: (p) => { last ??= { ...p, at: 0, away: 0 }; last.away = Math.max(last.away, Math.hypot(p.x - last.x, p.y - last.y)); },
    cancel: () => { last = before; }, // a finger that moved the page pressed nothing
    before: () => before,
    by: () => last?.by,
    // One that only came too early, at another place, is forgotten: pressed again there, it counts.
    meant: (since = {}, key) => {
      const press = key ?? own, yes = !!press && rsMeant(press, before, since);
      if (!yes && !key && press && before && press.at - (since.shown ?? 0) < 500 && Math.hypot(press.x - before.x, press.y - before.y) > 24) last = before;
      return yes;
    },
  };
};
// Said before a line is recorded: a new recording that the video could only use together with others.
const rsNeeds = ({ needs: x }) => (x ? "The video can use a new recording of this line only if you also record " + (x.lines.length === 1 ? "line " : "lines ") + [x.lines.slice(0, -1).join(", "), x.lines.at(-1)].filter((t) => t !== "").join(" and ") + ", for about " + x.cost.toLocaleString("en-US") + " credits more." : "");
// The button at the start of a row: how the line stands (is), its title, and the same with the line for who can't see it (says). end: the
// one at the end of the row, which asks about recording it again.
//   v   how the line stands (wizard/line-voices.ts)   can: something can be recorded   playing: it plays now
//   heard: it was played to its end or stopped   why: what went wrong here   stopping: Stop was pressed
const rsPlay = (v, { can, playing, heard, stopping, why = v.why } = {}) => {
  const line = "line " + v.n;
  if (v.state === "recording") return { is: "recording", ...(stopping ? { title: "Stopping", says: "Stopping" } : { title: "Stop", says: "Stop recording " + line }) };
  if (v.src) return { ...(playing ? { is: "playing", title: "Pause", says: "Pause " + line } : { is: "ready", title: "Play " + line, says: "Play " + line }), ...(why || (heard && can) ? { end: why ? { title: "The new recording did not work", says: "The new recording of " + line + " did not work", wrong: true } : { title: "Record again", says: "Record " + line + " again", wrong: false } } : {}) };
  const says = why ? "Line " + v.n + " was not recorded" : "Record " + line;
  return { is: why ? "failed" : "none", title: says, says };
};
// What the pop-up says before anything is recorded. by: who reads the post. off: why nothing can be recorded, with the way to put it right.
// left: a change of this line is typed and not saved, and a recording would not have it. ask: whose voice it is has to be settled first. plan: what is not known of the plan. again: there is a recording already.
const rsRecord = (v, { by, off, left, ask, plan, again, why = v.why } = {}) => {
  const line = "ine " + v.n, cost = v.cost.toLocaleString("en-US") + (v.cost === 1 ? " credit" : " credits"), needs = rsNeeds(v), end = (t) => (/[.!?]$/.test(t) ? t : t + "."), wrong = why ? { why: end(why) } : {};
  if (off) return { is: "off", head: "L" + line + " can’t be recorded yet", ...wrong, says: end(off.says), also: [], ...(off.to ? { see: { go: off.to, label: off.label } } : {}) };
  if (left) return { is: "left", head: "L" + line + " has a change that is not saved", ...wrong, says: "Save it or cancel it first. What is saved is what gets recorded.", also: [], yes: "Open l" + line };
  if (ask) return { is: "ask", head: "Whose voice?", ...wrong, says: "Record l" + line + (again ? " again" : "") + " for " + cost + "?", also: [needs && "If you keep " + by + ", t" + needs.slice(1), plan].filter(Boolean) };
  return { is: "record", head: why && !again ? "L" + line + " was not recorded" : "Record l" + line + (again ? " again?" : "?"), ...wrong, says: cost + ", read by " + by + "." + (needs ? "" : again ? " The video then uses the new one." : " It is kept for the final video."), also: [needs, plan].filter(Boolean), yes: why ? "Try again" : "Record" };
};
`;

export const RESEARCH = `
// ---- the list of Research ----
${RESEARCH_TEXT}
{
  const rs = one("[data-rs]"), list = rs && one("[data-rs-list]", rs);
  if (rs) {
    const key = "research " + slug, was = read(key);
    let is = JSON.parse(rs.dataset.rs), open = was.open ?? null, view = "", eds = was.eds ?? {}, sent = was.sent ?? {}, lost = was.lost ?? [], stood = was.stood; // sent: typed, and put away while its line is rewritten. stood: the lines as they were
    const SIDE = "research side", side = { shut: false, ...read(SIDE) }, room = matchMedia("(min-width:901px)"); // the panel, as it was left: folded away, and which of its lists is folded out
    for (const m of Object.values(eds)) m.busy = false; // what was being saved when the page went was answered to nobody
    const presses = rsPresses();
    const store = () => write(key, { open, eds, sent, lost, stood });
    const lis = () => all("[data-rs-line]", list), liOf = (k) => lis().find((l) => l.dataset.rsLine === String(k)), dataOf = (li) => JSON.parse(li?.dataset.rsIs ?? "{}");
    const waits = (li) => Number(li.dataset.rsOpen) > 0 && li.dataset.rsLine !== "fix", still = matchMedia("(prefers-reduced-motion:reduce)"), box = document.getElementById("rs-box");
    let shows = ""; // which of the views of the open line is shown, or which of its checks
    const mine = () => (open === null ? undefined : one(".rs-mine", liOf(open))), ed = () => (open === null ? undefined : eds[open]);
    // What there is to check in the open line, where it is seen: in the panel, or below the line where there is no panel.
    const card = () => (open === null ? undefined : [...all("[data-rs-line-about] [data-rs-check]", rs), ...all("[data-rs-check]", liOf(open))].find((x) => x.offsetWidth));
    const sees = (root) => {
      const m = ed(), k = m && dataOf(liOf(open)).is ? "why" : shows, // why: what is doubtful in a line that has a new text
        its = all("[data-rs-check]", root), on = its.find((x) => x.dataset.rsCheck === k), from = one("[data-rs-from]", root);
      for (const x of its) { x.hidden = x !== on; x.classList.toggle("rs-read", !!m && rsDirty(dataOf(liOf(open)), m)); } // once the words were changed it is only read
      if (from) from.hidden = !!on && ("rsOwn" in on.dataset || !one(".rs-about", from));
      return on;
    };
    const top = () => (one(".rs-track", rs)?.getBoundingClientRect().height ?? 0) + (one("header")?.getBoundingClientRect().height ?? 0) + 8;
    const foot_ = () => Math.min(one(".rs-bar")?.getBoundingClientRect().top ?? innerHeight, one(".foot > p")?.getBoundingClientRect().top ?? innerHeight); // what is said at the foot stays until it is closed, and covers no answer
    const show = (e = open === null ? undefined : liOf(open)) => { // between the track and the bar. What fits already stays where it is
      if (!e) return;
      const r = e.getBoundingClientRect(), up = top(), low = foot_() - 16, ask = e.dataset?.rsLine && all(".rs-ask", e).find((x) => x.offsetWidth);
      if (r.top >= up && r.bottom <= low) return;
      let by = r.height > low - up || r.top < up ? r.top - up : r.bottom - low;
      by += Math.max(ask ? ask.getBoundingClientRect().bottom - by - low : 0, 0); // below a long text its question is what has to be seen
      const two = ask && one(".rs-two", ask.parentElement), more_ = two ? two.getBoundingClientRect().bottom - by - low : 0;
      if (more_ > 0 && more_ <= 120 && ask.getBoundingClientRect().top - by - more_ >= up) by += more_; // and its answers, where only a little is missing
      // What stands above the list is not left cut in half under the header: it goes all the way, if the line stays in view, or stays.
      const edge = one("header")?.getBoundingClientRect().bottom ?? 0;
      for (const x of [one(".band"), one("[data-rs-part=head]", rs), one("[data-rs-part=top]", rs)]) {
        const b = x?.getBoundingClientRect();
        if (!b?.height || b.top - by >= edge || b.bottom - by <= edge) continue;
        const more = b.bottom - by - edge;
        if (r.top - by - more >= up || r.top - by < up) by += more; else if (by > 0) by = Math.max(0, b.top - edge);
      }
      scrollBy({ top: by, behavior: still.matches ? "auto" : "smooth" });
    };
    // The page never puts the focus on a button that costs something by itself: it goes to the head of the line.
    const focusOn = (e) => { const to = e && "rsCosts" in e.dataset ? all("[data-rs-head]", e.closest(".rs-li") ?? document).find((x) => x.offsetWidth) : e; to?.focus({ preventScroll: true }); return to; };
    // A line that opened in its box: on a touch screen the keyboard does not come up before somebody presses the text.
    const head = () => {
      const m = ed(), its = m ? all("textarea, input", mine()).filter((x) => !x.readOnly && !x.closest("[hidden]")) : [], t = its.find((x) => x.closest(".rs-over")?.querySelector("mark")) ?? its[0]; // the text with the marked words first
      if (t && presses.by() === "finger" && m.wish === null) return focusOn(one(".rs-edit", mine()));
      if (view && card()) return focusOn(one("[data-rs-head]", card()));
      const to = t ?? one("[data-rs-head]", m ? mine() : one("[data-rs-view]:not([hidden])", liOf(open)) ?? liOf(open)), ask = one(".rs-ask", card());
      for (const x of all("#rs-ask-now", rs)) x.removeAttribute("id");
      if (ask) { ask.id = "rs-ask-now"; to?.setAttribute("aria-describedby", ask.id); } // what there is to check is read out with the text
      return focusOn(to);
    };
    // Which words of a text were pressed, and where in them.
    const spot = (e, its) => {
      const p = document.caretPositionFromPoint?.(e.clientX, e.clientY), r = p ? { in: p.offsetNode, at: p.offset } : ((x) => x && { in: x.startContainer, at: x.startOffset })(document.caretRangeFromPoint?.(e.clientX, e.clientY));
      if (r?.in.nodeType !== 3 || !its?.contains(r.in)) return undefined;
      const walk = document.createTreeWalker(its, NodeFilter.SHOW_TEXT);
      let text = "", at = 0;
      while (walk.nextNode()) { if (walk.currentNode === r.in) at = text.length + r.at; if (walk.currentNode.parentElement.closest("small") === r.in.parentElement.closest("small")) text += walk.currentNode.data; }
      return { text, in: at };
    };
    const calm = (li) => !!li && !!one('[data-rs-view="calm"]', li) && !!dataOf(li).fields; // it waits for nothing, so it opens in the box

    // ---- what is typed for a line ----
    const make = (d, more = {}) => ({ n: d.n, print: d.print, f: rsStored(d), was: rsStored(d), say: null, wish: null, err: "", ...more });
    // A line is changed as a whole. Where only the voice says what is asked about, its words are shown along with the text.
    const begun = (d, asks_) => make(d, { ...(d.voice && "rsVoiced" in (asks_?.dataset ?? {}) ? { heard: true } : {}), ...(d.fields.length ? {} : { wish: "" }) });
    const edit = (at) => {
      const li = liOf(open), d = dataOf(li);
      if (!d.fields || eds[open] || d.is) return;
      eds[open] = begun(d, one("[data-rs-view]:not([hidden])", li));
      view = "";
      paint();
      show();
      const t = all("textarea", mine()).find((x) => x.dataset.rsF === at);
      if (t) focusOn(t); else head();
    };
    // Its own words for the voice come along: the rewrite was only of the text.
    const fromOffer = (d, k) => make(d, { offer: d.offer.job, base: d.offer.text, f: { ...d.offer.text }, ...(typeof sent[k]?.say === "string" ? { say: sent[k].say } : {}), ...(typeof sent[k]?.tone === "string" ? { tone: sent[k].tone } : {}) });
    // A source that was found for words that stayed is asked about without a box.
    const asksSource = (d, k) => !!d.offer?.found && typeof sent[k]?.say !== "string" && !(sent[k] && (rsTone(d, sent[k]) || rsToneless(d, sent[k])));
    const drop = (k) => { delete eds[k]; store(); };
    // Typed text goes out of the way while its line is rewritten. One typed into a new text lies over what was typed before that (under).
    const putAway = (k, m, d) => { delete eds[k]; if (rsDirty(d, m)) sent[k] = { ...m, busy: false, err: "", under: m.offer ? sent[k] : undefined }; };
    const typedIn = (m) => [...Object.entries(m.f).filter(([at, t]) => t.trim() && t !== (m.was ?? {})[at]).map(([, t]) => t), ...(typeof m.say === "string" && m.say.trim() ? [m.say] : []), ...((m.wish ?? "").trim() && m.wish.trim() !== (m.began ?? "").trim() ? [m.wish] : [])];
    const giveUp = (m) => { for (let x = m; x; x = x.under) for (const t of typedIn(x)) if (!lost.includes(t)) lost.push(t); };
    // It comes back once nothing works on its line any more.
    const giveBack = (k, d) => {
      let m = sent[k];
      delete sent[k];
      for (; m; m = m.under) {
        const under = m.under;
        let x = { ...m, offer: undefined, base: undefined, under: undefined, ...(m.wish === null ? { pic: false } : {}) };
        if (x.print !== d.print) { const { lost: gone, m: now } = rsMoved(d, x); for (const t of gone) if (!lost.includes(t)) lost.push(t); x = now; }
        if (!rsDirty(d, x)) continue;
        if (eds[k]) giveUp(x); else eds[k] = x;
        if (under) giveUp(under);
        return;
      }
    };
    // What nobody typed into is not kept, and what was typed stays with its line until it is saved or taken back.
    const leave = () => { const m = ed(), li = open !== null && liOf(open); if (m && (!li || !rsDirty(dataOf(li), m))) delete eds[open]; view = ""; };
    const notSaved = (left) => left.length === 1 ? liOf(left[0]).dataset.rsName + " has a change that is not saved." : left.length + " changes are not saved.";
    const unsaved = () => Object.keys(eds).filter((k) => { const li = liOf(k); return li && rsDirty(dataOf(li), eds[k]); });

    // ---- the box ----
    const grow = (t) => { if (!CSS.supports("field-sizing", "content")) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; } };
    const area = (at, label, text, d, fixed) => { const t = made("textarea", { value: text, rows: 1, readOnly: !!fixed }); t.dataset.rsF = at; t.setAttribute("aria-label", label); if (d.lang) t.lang = d.lang; return t; };
    // Behind each text stand the same words once more, unseen but for the marks of what is asked about, so they stay marked while it is typed in.
    const over = (t) => { const under_ = made("div", { className: "rs-under" }); under_.setAttribute("aria-hidden", "true"); const both = made("div", { className: "rs-over" }, under_, t); lit(t); return both; };
    const lit = (t) => {
      const li = liOf(open), at = t.dataset.rsF, was = rsStored(dataOf(li))[at], now = t.value, under_ = t.previousElementSibling, asked_ = ed()?.offer || was === undefined ? [] : all('[data-rs-view="' + shows + '"] mark[data-rs-m]', li).map((x) => x.dataset.rsM.split(" ")).filter((x) => x[0] === at).map((x) => [Number(x[1]), Number(x[2])]);
      const marks = rsMarks(was ?? "", now, [...new Map(asked_.map((x) => [x.join(), x])).values()].sort((x, y) => x[0] - y[0]));
      let end = 0;
      under_.replaceChildren(...marks.flatMap(([from, to]) => { const two = [now.slice(end, from), made("mark", { textContent: now.slice(from, to) })]; end = to; return two; }), now.slice(end) + "\u200b"); // the last one keeps an empty line at the end as high as in the text
    };
    // The tones to pick from. One that the line has and the list has not can be picked too, so nothing is lost by looking.
    const paintTone = (t, had, now) => {
      for (const x of new Set([had, now])) if (![...t.options].some((o) => o.value === x)) t.append(made("option", { value: x, textContent: x[0].toUpperCase() + x.slice(1) }));
      if (t.value !== now) t.value = now;
    };
    // What of the voice is shown beside the text: its words, which follow what is typed until they are typed themselves, how it sounds, and
    // which pauses and tones in the middle of the old words are not in the new ones.
    const paintVoice = (d, m, at) => {
      const say = one("#rs-say", at), v = rsVoice(d, m), now = rsReads(d, m), its = typeof m.say === "string" ? m.say : rsBare(now), gone = typeof m.say === "string" || now === v.says ? [] : v.inner, no = one("[data-rs-without]", at), line = voiced()?.lines[d.n - 1];
      if (say.value !== its) { say.value = its; grow(say); }
      paintTone(one("#rs-tone", at), v.tone ?? "", m.tone ?? v.tone ?? "");
      no.hidden = !gone.length;
      one("span", no).textContent = "Without " + gone.map((x) => "“" + x + "”").join(" and ");
      // Each of these is there where it would change something: the voice as the text, and as it was before.
      const text = rsAsText(d, m).trim(), had = rsBare(d.voice.says);
      one('[data-rs-with=\\'"same"\\']', at).hidden = !text || !rsOwn(d, m);
      one('[data-rs-with=\\'"keep"\\']', at).hidden = its === had || had.trim() === text;
      const again_ = one("[data-rs-again]", at), t = rsToneless(d, m) ? "" : rsTone(d, m) || v.tone, says = (t ? "[" + t + "] " : "") + rsBare(its), was = (d.voice.tone ? "[" + d.voice.tone + "] " : "") + rsBare(d.voice.says);
      if (!again_) return;
      again_.hidden = !line?.src || says.trim() === was.trim();
      again_.textContent = "This line is recorded. The new text has to be recorded again, for about " + says.trim().length.toLocaleString("en-US") + " credits." + (line?.needs ? " The video then also needs a new recording of " + (line.needs.lines.length === 1 ? "line " : "lines ") + line.needs.lines.join(", ") + ", for about " + line.needs.cost.toLocaleString("en-US") + " credits." : "");
    };
    const check = () => { // what can be pressed now, without touching what is typed
      const m = ed(), at = mine(), d = dataOf(liOf(open)), save = one("[data-rs-do=save]", at);
      if (!m || !save) return;
      const empty = rsEmpty(d, m);
      save.disabled = "rsOff" in save.dataset || !!m.busy || !rsCanSave(d, m);
      // While it is saved nothing more is typed, as that would not be in what is saved.
      for (const t of all("textarea, input", at)) t.readOnly = !!m.busy || (!!t.dataset.rsF && !!m.offer && !!d.offer?.fixed);
      for (const b of all("[data-rs-do=cancel], [data-rs-do=back], [data-rs-do=says], select", at)) b.disabled = !!m.busy;
      for (const b of all(".rs-wand", at)) b.disabled = !!m.busy || b.hasAttribute("aria-describedby");
      const says = one("[data-rs-says]", at), words = empty ? "The text can’t be empty." : "";
      if (says.textContent !== words) says.textContent = words;
      one("[data-rs-err]", at).hidden = !m.err;
      says.hidden = !words;
      if (d.voice && one("#rs-say", at)) paintVoice(d, m, at);
      const cost = one("[data-rs-cost]", at); // what a change costs is said once there is one
      if (cost) cost.hidden = !rsDirty(d, m) || !(cost.lastChild.textContent.trim() || one("[data-rs-again]:not([hidden])", cost));
    };
    // What a new text is held against: what was typed for this line, if something was.
    const beforeOf = (d) => sent[open]?.f ?? d.offer?.before ?? rsStored(d);
    // The box is about what the picture shows: a change of it that is described, or its new words. Those are shown, and no text of the slide.
    const picOf = (m, d) => (m.offer ? d.offer?.alt : m.pic ? d.alt : undefined);
    const paintBox = () => {
      const m = ed(), at = mine(), d = dataOf(liOf(open));
      at.replaceChildren(document.importNode(box.content, true));
      const q = (s) => one(s, at), pic = picOf(m, d), fixed = m.offer && d.offer?.fixed;
      if (m.moved) { q("[data-rs-tell]").hidden = false; one("p", q("[data-rs-tell]")).textContent = "This " + d.unit + " changed since you typed. Your text is kept."; q("[data-rs-now]").textContent = "Now: “" + Object.values(rsStored(d)).join(" · ") + "”"; }
      if (pic !== undefined) {
        q("[data-rs-pic]").hidden = false;
        one("p", q("[data-rs-pic]")).textContent = pic;
        if (m.offer) one("small", q("[data-rs-pic]")).textContent = "New picture description";
        q("[data-rs-do=save]").hidden = !m.offer;
      }
      const names = Object.fromEntries(d.fields.map((f) => [f.at, f.name])), its = Object.keys(m.f);
      q(".rs-box").hidden = pic !== undefined || !its.length;
      if (pic === undefined) q("[data-rs-texts]").append(...its.map((k) => over(area(k, its.length > 1 ? names[k] ?? "Text" : "The text", m.f[k], d, fixed))));
      const also = q("[data-rs-also]"); // places, times and the picture of a slide, where nothing can be typed
      also.hidden = !d.also || pic !== undefined || !!m.offer;
      if (!also.hidden) also.replaceChildren(...d.also.map((textContent) => made("p", { textContent })));
      q("[data-rs-wish]").hidden = m.wish === null;
      q("[data-rs-tools]").hidden = m.wish !== null;
      one("input", q("[data-rs-wish]")).value = m.wish ?? "";
      if (!d.wide) for (const b of all("[data-rs-do=how]", at)) if (b.dataset.rsWith === '"narrow"') b.remove(); // no word in it says too much
      if (m.err) { one("span", q("[data-rs-err]")).textContent = m.err; if (its.length > 1) all("[data-rs-f]", at).find((t) => t.dataset.rsF === m.at)?.parentElement.after(q("[data-rs-err]")); }
      if (m.offer && d.offer) {
        const before = beforeOf(d), text = Object.values(before).join(" · "), more = one("[data-rs-more]", liOf(open));
        q("[data-rs-was]").hidden = fixed || rsSame(before, m.f) || !text;
        one("span", q("[data-rs-was]")).textContent = text;
        if (pic !== undefined) { q("[data-rs-was]").hidden = !d.alt; one("span", q("[data-rs-was]")).textContent = d.alt ?? ""; one("button", q("[data-rs-was]")).hidden = true; }
        if (more?.childNodes.length) { q("[data-rs-else]").hidden = false; q("[data-rs-else]").replaceChildren(...[...more.childNodes].map((x) => x.cloneNode(true))); }
        q("[data-rs-cost]")?.remove(); // said with what is new
      }
      if (d.voice) { q("[data-rs-own]").hidden = !m.heard; q("[data-rs-sound]").hidden = !m.sound && !rsTone(d, m) && !rsToneless(d, m); }
      check();
      for (const t of all("textarea", at)) grow(t);
      const texts = q("[data-rs-texts]"), first = one("mark", texts); // of a long caption what is asked about is in view
      if (first && texts.scrollHeight > texts.clientHeight) texts.scrollTop = Math.max(first.offsetTop - 60, 0);
    };

    // ---- the page as it stands ----
    const closed = (l, on) => { for (const x of all(":scope > :is(.rs-row, .rs-play, .rs-end)", l)) x.hidden = on; }; // what a row is made of, which an open line has not
    const paint = () => {
      if (open !== null && !liOf(open)) open = null;
      const li = open === null ? undefined : liOf(open), d = dataOf(li), left = unsaved();
      if (li && d.offer && !eds[open] && !asksSource(d, open)) eds[open] = fromOffer(d, open);
      for (const l of lis()) {
        const k = l.dataset.rsLine, on = l === li, row = one(".rs-row", l), typed = left.includes(k), own = one("[data-rs-unsaved]", l);
        l.hidden = k === "fix" && !on;
        l.classList.toggle("open", on);
        if (row) { closed(l, on); own.hidden = !typed; one("[data-rs-mark]", l).hidden = typed; }
        one(".rs-open", l).hidden = !on;
        if (!on && one(".rs-mine", l).firstChild) one(".rs-mine", l).replaceChildren();
      }
      shows = "";
      if (li) {
        const views = all("[data-rs-view]", li), names = [...views.map((v) => v.dataset.rsView), ...all("[data-rs-check]", li).map((x) => x.dataset.rsCheck)], at = d.is === "offer" ? "found" : d.is ? "job" : names.includes("err") ? "err" : names.includes(view) ? view : names.includes("p0") ? "p0" : "calm";
        // Its text opens in the box at once, also where something is asked about it: the question stands beside it. A slide without texts shows what it has.
        if (d.fields && !eds[open] && (at === "calm" ? !one("[data-rs-after]", li) : /^p\\d/.test(at) && d.fields.length)) eds[open] = begun(d, views.find((v) => v.dataset.rsView === at));
        const m = eds[open], src = one("[data-rs-beside]", li);
        shows = at;
        one(".rs-in", li).hidden = !!m;
        for (const v of views) v.hidden = v.dataset.rsView !== at;
        const after = one("[data-rs-after]", li);
        if (after) after.hidden = at !== "calm";
        if (m) paintBox(); else mine().replaceChildren();
        // What to check and the sources, where there is no panel. That there is no source is said only where nothing else is.
        const on = sees(src);
        src.hidden = !on && (!!d.is || (!calm(li) && !one(".rs-about", src)));
      }
      around();
      store();
    };
    // What is asked now, and since when: a press that was meant for what stood there before answers nothing.
    let asking = "", since = 0;
    const noteShown = () => {
      const li = open === null ? undefined : liOf(open), h = li && (card() ?? all(".rs-open h2", li).find((x) => !x.closest("[hidden]"))), is_ = [open, view, h?.textContent ?? "", all(".rs-bar button, .rs-bar a").filter((b) => !b.hidden).map((b) => b.textContent).join()].join("|");
      if (is_ !== asking) { asking = is_; since = Date.now(); }
    };
    // The track and the bar, which go along with every letter that is typed.
    let now_ = null; // the part of the track that was last brought into view, where it is wider than the screen
    const seen_ = (b) => { const t = one(".rs-track", rs); if (t.scrollWidth > t.clientWidth) t.scrollTo({ left: b.offsetLeft - (t.clientWidth - b.offsetWidth) / 2, behavior: "instant" }); };
    const around = () => {
      if (open === null) now_ = null;
      const li = open === null ? undefined : liOf(open), left = unsaved(), bar = one(".rs-bar"), track = one(".rs-track", rs), first = lis().find(waits) ?? lis().find((l) => l.dataset.rsLine !== "fix");
      for (const b of all(".rs-seg", track)) {
        const on = b.dataset.rsTo === open;
        b.classList.toggle("cur", on);
        if (on) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
        if (on && now_ !== open) { now_ = open; seen_(b); }
        b.tabIndex = b.dataset.rsTo === (li && open !== "fix" ? open : first?.dataset.rsLine) ? 0 : -1;
      }
      const on_ = one(".acts [data-do], .acts a", bar); // it goes on by itself, so what is not saved is asked about first
      if (on_ && left.length) Object.assign(on_.dataset, { ask: notSaved(left) + " Go on without " + (left.length === 1 ? "it?" : "them?"), yes: "Go on", no: "Stay here" });
      else if (on_) for (const x of ["ask", "yes", "no"]) delete on_.dataset[x];
      rs.classList.toggle("rs-typed", !!li && left.includes(open));
      const gone = one("[data-rs-lost]", rs);
      const button = (label, press) => Object.assign(made("button", { type: "button", className: "rs-link", textContent: label }), { onclick: press });
      if (gone.dataset.of !== lost.join("|")) {
        gone.dataset.of = lost.join("|");
        gone.replaceChildren(...lost.map((t, i) => {
          const words = made("p", { className: "rs-lost", textContent: t }), copy = button("Copy", async () => {
            const took = await navigator.clipboard?.writeText(t).then(() => true, () => false);
            if (!took) { getSelection().selectAllChildren(words); if (!document.execCommand("copy")) return speak("Press Command and C to copy it"); }
            copy.textContent = "Copied";
          });
          return made("div", { className: "note warn" }, made("p", {}, made("b", { textContent: "This text was not saved" })), words, copy, button("Remove", () => { lost.splice(i, 1); store(); around(); }));
        }));
      }
      paintSide();
      paintSound();
      noteShown();
    };

    // ---- the panel beside the list ----
    // It has the questions and the sources of the whole text, both folded until somebody opens one. While a line is open its sources stand
    // above them, and they are folded again until one is asked for; after it, what was opened is open again.
    let ofLine = null, beside_ = "";
    const has = () => open !== null && open !== "fix", outNow = () => (has() ? ofLine : side.out ?? null);
    const paintSide = () => {
      const at = one("[data-rs-side]", rs), li = open === null || open === "fix" ? undefined : liOf(open), is_ = [open, li?.dataset.v].join("|"), its = one("[data-rs-line-about]", at);
      one(".rs-ground", rs).classList.toggle("rs-shut", !!side.shut);
      if (is_ !== beside_) {
        const other = beside_.split("|")[0] !== is_.split("|")[0];
        if (other) ofLine = null;
        its.classList.toggle("rs-fresh", other); // its sources are read through once, when the line opens
        beside_ = is_;
        const from = li && one("[data-rs-beside]", li);
        its.replaceChildren(...(from ? [...from.childNodes].map((x) => x.cloneNode(true)) : []));
        its.hidden = !from;
        const links = one(".rs-about", its);
        // One line passes down all of them and each appears as it is passed, at one pace, however many there are.
        if (links) {
          const scan = made("div", { className: "rs-scan" });
          links.replaceWith(scan);
          scan.append(links);
          scan.style.setProperty("--rs-t", Math.min(1600, Math.max(600, links.offsetHeight * 7)) + "ms");
        }
        const name = one("[data-rs-side-name]", at);
        name.hidden = !li;
        name.textContent = li?.dataset.rsName ?? "";
        one(".rs-side-in", at).scrollTop = 0;
        standsFor();
      }
      if (li) sees(its);
      const out = outNow();
      for (const x of all("[data-rs-sec]", at)) { const on = x.dataset.rsSec === out; one(".rs-sec-in", x).hidden = !on; one(".rs-sec-h", x).setAttribute("aria-expanded", on); }
      for (const x of all("[data-rs-n]", rs)) { const n = one('[data-rs-part="' + x.dataset.rsN + '"]').dataset.n; if (x.textContent !== n) x.textContent = n; }
      fitSide();
    };
    // It is as high as the room between the track and the bar, also before the page is scrolled, and scrolls
    // as one. Folded, it stands at the edge of the window.
    const fitSide = () => {
      const at = one("[data-rs-side]", rs), r = at.getBoundingClientRect(), low = one(".rs-bar")?.getBoundingClientRect().top ?? innerHeight;
      if (!r.width) return;
      at.style.setProperty("--room", Math.max(0, Math.floor(low - Math.max(r.top, one(".rs-track", rs).getBoundingClientRect().bottom))) + "px");
      one(".rs-ground", rs).style.setProperty("--outer", Math.max(0, document.documentElement.clientWidth - rs.getBoundingClientRect().right) + "px");
    };
    addEventListener("scroll", fitSide, { passive: true });
    new ResizeObserver(fitSide).observe(document.body);
    addEventListener("resize", fitSide);
    // The words a source stands for are shown in the open line while somebody points at it, or has the focus on it.
    const standsFor = (li) => {
      if (!CSS.highlights) return;
      CSS.highlights.delete("rs-backs");
      const seen = li && open !== null && (one(".rs-over", mine()) ? mine() : one("[data-rs-view]:not([hidden])", liOf(open))), found = [];
      for (const p of seen ? all(".rs-q, .rs-more, .rs-under", seen).filter((x) => x.offsetWidth && !one("p", x)) : []) {
        const its = [], walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        let text = "";
        while (walk.nextNode()) { its.push([text.length, walk.currentNode]); text += walk.currentNode.data; }
        for (const b of JSON.parse(li.dataset.rsBacks)) {
          const from = text.indexOf(b), to = from + b.length;
          if (from < 0) continue;
          const range = new Range(), a = its.findLast(([i]) => i <= from), z = its.findLast(([i]) => i < to);
          range.setStart(a[1], from - a[0]);
          range.setEnd(z[1], to - z[0]);
          found.push(range);
        }
      }
      if (found.length) CSS.highlights.set("rs-backs", new Highlight(...found));
    };
    for (const [on_, off_] of [["pointerover", "pointerout"], ["focusin", "focusout"]]) {
      one("[data-rs-line-about]", rs).addEventListener(on_, (e) => { const li = e.target.closest("[data-rs-backs]"); if (li) standsFor(li); });
      one("[data-rs-line-about]", rs).addEventListener(off_, () => standsFor());
    }
    const foldOut = (id) => { if (has()) ofLine = id; else side.out = id; write(SIDE, side); paintSide(); };
    // Where there is no room for a panel a part of it opens over the page: the very same one, which goes back when that closes.
    const lend = (d) => { const p = one("[data-rs-slot]", d) && one('[data-rs-part="' + d.id.slice(3) + '"]'); if (p) one("[data-rs-slot]", d).append(p); };
    const giveIn = (d) => { const p = one("[data-rs-slot] > [data-rs-part]", d); if (p) document.getElementById("rs-in-" + p.dataset.rsPart).append(p); };
    // The whole caption folded away again leaves the question in view, which had moved down with it.
    list.addEventListener("toggle", (e) => { if (e.target.matches(".rs-whole") && !e.target.open && open !== null && !eds[open]) show(); }, true);
    room.addEventListener("change", () => { if (room.matches) for (const d of all("dialog.rs-dialog")) if (d.open && one("[data-rs-slot]", d)) d.close(); });

    // ---- hearing a line ----
    // One sound at a time. on: the line that plays, or was paused in the middle (n, src, where it begins and ends in the file).
    const SIGNS = { play: ${JSON.stringify(icon("play"))}, pause: ${JSON.stringify(icon("pause"))}, stop: ${JSON.stringify(icon("stop"))}, warn: ${JSON.stringify(icon("warn"))}, same: ${JSON.stringify(icon("same"))} };
    const player = new Audio(), heard = new Set(), priced = new Map(), says_ = {}, asked_ = new Set(), stops = new Set(), began = new Map(); // began: since when the button of a line is Stop
    let on = null, paid = false, voicesWas, voices_, rec = null; // rec: the line the pop-up asks about (n), whether again, and what of the plan it says
    const voiced = () => { const t = one("[data-rs-voices]")?.dataset.rsVoices; if (t !== voicesWas) { voicesWas = t; voices_ = t && JSON.parse(t); } return voices_; };
    const whose = () => { const e = one("[data-rs-part=whose]", rs); return e?.firstElementChild ? e : undefined; };
    const plays = (n) => on?.n === n && !player.paused, at_ = () => Math.max(0, player.currentTime - on.from);
    const quiet = () => { if (!on) return; player.pause(); on = null; };
    const isOf = (v) => ({ can: !voices_.off, heard: heard.has(v.src), stopping: stops.has(v.job), playing: plays(v.n), ...(says_[v.n]?.print === v.print ? { why: says_[v.n].why } : {}) });
    // Since when a button of the pop-up says that it costs something, by what it does and with what.
    const costs_ = (b) => { b.dataset.rsCosts = ""; priced.set(b.dataset.rsDo + " " + b.dataset.rsWith, { shown: Date.now() }); };
    const looks = (b, is_, title, label, sign) => { if (b.dataset.of === is_) return; b.dataset.of = is_; b.title = title; b.setAttribute("aria-label", label); one("i", b).innerHTML = SIGNS[sign]; };
    const paintSound = () => {
      const now = voiced();
      if (!now) return;
      if (on) { const v = now.lines[on.n - 1]; if (v?.src !== on.src || open === String(on.n)) quiet(); } // an open line has no button to stop it
      for (const v of now.lines) {
        if (v.state !== "recording") began.delete(v.n); else if (!began.has(v.n)) began.set(v.n, Date.now());
        const l = liOf(v.n), b = l && one(":scope > .rs-play", l), slot = l && one("[data-rs-end]", l);
        if (!b) continue;
        const p = rsPlay(v, isOf(v));
        looks(b, p.is + p.title, p.title, p.says, { playing: "pause", recording: "stop", failed: "warn" }[p.is] ?? "play");
        b.dataset.is = p.is;
        b.style.setProperty("--at", on?.n === v.n && v.seconds ? Math.min(100, (at_() / v.seconds) * 100) : 0);
        let e = slot.firstElementChild;
        if (!p.end) { if (e) { if (document.activeElement === e) focusOn(b); e.remove(); } continue; }
        if (!e) { e = made("button", { type: "button", className: "rs-again" }, made("i", {})); e.dataset.rsDo = "again"; e.dataset.rsWith = v.n; slot.append(e); }
        looks(e, p.end.title, p.end.title, p.end.says, p.end.wrong ? "warn" : "same");
        e.classList.toggle("bad", p.end.wrong);
      }
      for (const b of all(".rs-seg", rs)) { const it = !!on && plays(on.n) && b.dataset.rsTo === String(on.n); b.classList.toggle("plays", it); if (it) b.style.setProperty("--at", Math.min(100, (at_() / (now.lines[on.n - 1].seconds || 1)) * 100)); }
      paintRecord();
    };
    // ---- the pop-up before a recording ----
    // Nothing is recorded from a row: the button there only opens this, and the one in here says what it costs.
    const asksAt = document.getElementById("rs-record");
    const paintRecord = () => {
      if (!rec || !asksAt?.open) return;
      const now = voiced(), v = now.lines[rec.n - 1];
      if (!v || v.state === "recording" || (v.src && !rec.again)) return asksAt.close(); // recorded meanwhile, in another window
      const said_ = says_[v.n]?.print === v.print ? says_[v.n] : undefined, plan = paid ? undefined : now.paid, r = rsRecord(v, { by: now.by, off: now.off, left: unsaved().includes(String(v.n)), ask: !!whose(), plan, again: rec.again, ...(said_ ? { why: said_.why } : {}) }), is_ = JSON.stringify([r, said_?.see, whose()?.dataset.v, v.print]), at = one("[data-rs-asks]", asksAt);
      if (at.dataset.of === is_) return;
      at.dataset.of = is_;
      rec.plan = !!plan;
      const button = (label, does_, given, look) => { const b = made("button", { type: "button", className: look }, made("span", { textContent: label })); b.dataset.rsDo = does_; if (given !== undefined) b.dataset.rsWith = JSON.stringify(given); return b; }, leads = ({ go: to, label }, look) => made("a", { href: to, className: look, textContent: label });
      const why = r.why ? [made("p", { className: "why", role: "alert" }, r.why, ...(said_?.see ? [" ", leads(said_.see, "")] : []))] : [], says = made("p", { textContent: r.says }), also = r.also.map((textContent) => made("p", { className: "soft", textContent })), no = button("Cancel", "unpop", undefined, "b q");
      one("h2", asksAt).textContent = r.head;
      one("[data-rs-away]", asksAt).hidden = r.is !== "off";
      if (r.is === "ask") {
        const its = [...whose().childNodes].map((x) => x.cloneNode(true)), two = its.find((x) => x.matches?.(".rs-two"));
        for (const b of all("[data-rs-costs]", two)) costs_(b);
        two.append(no);
        at.replaceChildren(...why, ...its.filter((x) => x !== two), says, ...also, two);
      } else if (r.is === "left") at.replaceChildren(...why, says, made("div", { className: "rs-two" }, button(r.yes, "show", v.n, "b"), no));
      else if (r.is === "off") at.replaceChildren(...why, says, ...(r.see ? [made("div", { className: "rs-two" }, leads(r.see, "b"))] : []));
      else {
        const yes = button(r.yes, "record", v.n, "b");
        costs_(yes);
        at.replaceChildren(...why, says, ...also, made("div", { className: "rs-two" }, yes, no));
      }
      since = Date.now();
      if (!asksAt.contains(document.activeElement) || document.activeElement === asksAt) focusOn(one("h2", asksAt));
    };
    const askRecord = (n, again = false) => { quiet(); rec = { n, again }; delete one("[data-rs-asks]", asksAt).dataset.of; backTo = one(":scope > .rs-play", liOf(n)); asksAt.showModal(); popped = Date.now(); paintSound(); focusOn(one("h2", asksAt)); };
    const over_ = () => { if (!on) return; heard.add(on.src); quiet(); paintSound(); };
    const tick = () => { if (!on || player.paused) return; if (on.to !== undefined && player.currentTime >= on.to) return over_(); paintSound(); requestAnimationFrame(tick); };
    player.addEventListener("ended", over_);
    player.addEventListener("timeupdate", () => { if (on && !player.paused && on.to !== undefined && player.currentTime >= on.to) over_(); }); // where nothing is drawn, as in a tab behind another
    player.addEventListener("error", () => { if (!on) return; const { n } = on; on = null; paintSound(); tell("The recording of line " + n + " could not be played.", "Close", () => { word = ""; sayLeft(); }); });
    addEventListener("pagehide", () => player.pause());
    const play = async (n) => {
      const v = voiced().lines[n - 1];
      delete says_[n];
      if (on?.n !== n || on.src !== v.src) { quiet(); on = { n, src: v.src, from: v.from ?? 0, to: v.to }; player.src = v.src; player.currentTime = on.from; }
      try { await player.play(); } catch (e) { if (e.name === "NotAllowedError") on = null; paintSound(); return; } // a browser that wants a press first: the button is there
      tick();
    };
    const wrongHere = (n, e) => { says_[n] = { print: voiced().lines[n - 1]?.print, why: e.message.replace(/[.,]? (?:then )?[Rr]eload the page(?: to hear it)?[.]?$/, ""), see: e.see }; }; // the page was fetched anew already
    // Asked for with the press in the pop-up, which says what it costs. does_: this, or with the answer to whose voice it is. The pop-up
    // stays until the answer is there, and says what went wrong.
    const record = async (does_, given = {}) => {
      const { n, again, plan } = rec, v = voiced().lines[n - 1], sends = (what, more) => send(what, { slug, n, print: v.print, ...more, ...(plan || paid ? { paid: true } : {}) });
      const anew = again ? { again: true, ...(v.take ? { take: v.take } : {}) } : {}; // the take that is there, so that one made meanwhile in another window is not paid for again
      try {
        let reply = await sends(does_, does_ === "voice/line" ? anew : given);
        if (plan) paid = true;
        if (does_ === "voice/keep-voice" && !reply.job && again) reply = await sends("voice/line", anew);
        delete says_[n];
        if (reply.job) asked_.add(String(reply.job));
        await fresh();
        if (reply.ask) return; // whose voice it is came up meanwhile: the pop-up asks that now
        if (rec?.n === n) asksAt.close();
        speak(reply.job ? "Recording" : "");
        if (!reply.job && voiced().lines[n - 1]?.src) await play(n);
      } catch (e) {
        if (/reload the page/i.test(e.message)) await fresh();
        wrongHere(n, e);
        paintSound();
        if (!asksAt.open) speak("Line " + n + " was not recorded");
      }
    };
    const hear = async (n) => {
      const v = voiced().lines[n - 1];
      if (v.state === "recording") {
        if (stops.has(v.job)) return;
        stops.add(v.job);
        paintSound();
        try { await send("job/stop", { id: v.job }); } catch (e) { stops.delete(v.job); paintSound(); throw e; }
      } else if (plays(n)) { player.pause(); heard.add(v.src); paintSound(); }
      else if (v.src) await play(n);
      else askRecord(n);
    };
    // It plays by itself once it is there, if it is still what the person waits for.
    const hears = async (id) => {
      for (;;) {
        const r = await fetch("/job/" + id).catch(() => undefined), j = r?.ok ? await r.json().catch(() => undefined) : undefined, n = voiced()?.lines.find((l) => String(l.job) === id)?.n;
        if (r?.status === 404 || n === undefined) break;
        if (j && !GOING.includes(j.state)) {
          const wants = asked_.has(id) && !stops.has(Number(id));
          await fresh();
          const v = voiced().lines[n - 1];
          if (wants && !v?.src) speak("Line " + n + " was not recorded");
          else if (wants && open !== String(n) && player.paused && !document.activeElement?.matches("textarea, input") && !all("dialog").some((d) => d.open)) await play(n);
          break;
        }
        await new Promise((ok) => setTimeout(ok, 1000));
      }
      watched.delete(id);
    };
    const settle = () => { // after the page was put in anew: what is typed, held against what is there now
      const plain_ = lis().filter((l) => Number(l.dataset.rsLine) > 0), texts = plain_.map((l) => Object.values(rsStored(dataOf(l))).join(" · "));
      if (stood && stood.join("|") !== texts.join("|")) {
        // What is typed belongs to the text it began from. That may have another number now, or be gone.
        const where = rsWhere(stood, texts), to = (k) => (!(Number(k) > 0) ? k : where[k - 1] === undefined ? undefined : where[k - 1] < 0 ? undefined : String(where[k - 1] + 1)), move = (them) => { const now = {}; for (const [k, m] of Object.entries(them)) { const at = to(k); if (at === undefined) giveUp(m); else { m.n = Number(at); now[at] = m; } } return now; };
        eds = move(eds);
        sent = move(sent);
        if (open !== null && Number(open) > 0) open = to(open) ?? (stood.length === texts.length ? open : null);
      }
      stood = texts;
      for (const k of Object.keys(eds)) {
        const li = liOf(k), m = eds[k], d = dataOf(li);
        if (!li || !d.fields) { giveUp(m); delete eds[k]; continue; }
        if (d.is && !(d.offer && d.offer.job === m.offer)) { putAway(k, m, d); continue; }
        if (!d.is && m.offer) { if (!rsDirty(d, m)) { delete eds[k]; continue; } m.offer = m.base = undefined; }
        if (m.print !== d.print) { const x = rsMoved(d, m); for (const t of x.lost) if (!lost.includes(t)) lost.push(t); if (rsDirty(d, x.m)) eds[k] = x.m; else delete eds[k]; }
      }
      for (const k of Object.keys(sent)) {
        const li = liOf(k), d = dataOf(li);
        if (!li || !d.fields) { giveUp(sent[k]); delete sent[k]; }
        else if (!d.is) giveBack(k, d);
        else if (d.offer && sent[k].offer === d.offer.job && !eds[k]) { const { under, ...m } = sent[k]; eds[k] = m; if (under) sent[k] = under; else delete sent[k]; }
      }
    };

    // ---- the page, put in anew ----
    let turn = 0, last;
    const watched = new Set();
    const put = async (to) => {
      const mineIs = ++turn;
      const r = await fetch(to ?? loaded).catch(() => undefined), html = r?.ok ? await r.text() : undefined;
      if (mineIs !== turn) return last;
      if (html === undefined) return void tell(r ? "This page could not be loaded." : SILENT + ".", "Reload", again);
      const doc = new DOMParser().parseFromString(html, "text/html"), next = one("[data-rs]", doc);
      if (!next) return void again(); // there is no text any more, or it is another page
      if (to) { loaded = new URL(to, location.href).href; history.replaceState(null, "", loaded); }
      const anchor = () => (open !== null && liOf(open)) || lis().find((l) => !l.hidden && l.getBoundingClientRect().bottom > top()), at = anchor(), k = at?.dataset.rsLine, before = at?.getBoundingClientRect().top;
      const had = document.activeElement, hadIn = had?.closest?.("[data-rs-line], [data-rs-part]"), caret = had?.closest?.(".rs-mine") && "selectionStart" in had ? { at: had.dataset.rsF ?? had.id, from: had.selectionStart, to: had.selectionEnd, down: had.closest(".rs-texts")?.scrollTop ?? 0 } : undefined;
      const tops = () => all("[data-rs-top]", rs).map((x) => x.dataset.rsTop), hadTops = tops(), openWas = open, isWas = open === null ? undefined : dataOf(liOf(open)).is;
      const fill = (old, now) => { old.replaceChildren(...[...now.childNodes].map((x) => document.importNode(x, true))); for (const a of [...now.attributes]) if (a.name.startsWith("data-") || a.name === "aria-label") old.setAttribute(a.name, a.value); };
      let late = false; // what the pop-up before the approval asks about is no longer the text that stands there
      for (const p of all("[data-rs-part]", doc)) {
        const old = one('[data-rs-part="' + p.dataset.rsPart + '"]');
        if (!old) return void again();
        if (old.dataset.v !== p.dataset.v) { if (p.dataset.rsPart === "done" && old.closest("dialog").open) late = true; fill(old, p); delete old.dataset.says; }
      }
      const lines = all("[data-rs-line]", doc), nows = lis();
      if (lines.map((l) => l.dataset.rsLine).join() !== nows.map((l) => l.dataset.rsLine).join()) {
        // Lines came or went. Those that are there stay where they are, with what is open in them.
        const kept_ = new Map(nows.map((l) => [l.dataset.rsLine, l]));
        let prev;
        for (const l of lines) {
          let li = kept_.get(l.dataset.rsLine);
          if (li) kept_.delete(l.dataset.rsLine); else li = document.importNode(l, true);
          if (prev ? prev.nextElementSibling !== li : list.firstElementChild !== li) { if (prev) prev.after(li); else list.prepend(li); }
          prev = li;
        }
        for (const l of kept_.values()) l.remove();
      }
      for (const l of lines) {
        const old = liOf(l.dataset.rsLine);
        if (old.dataset.v === l.dataset.v) continue;
        const row = one(".rs-row", old);
        if (row) row.replaceChildren(...[...one(".rs-row", l).childNodes].map((x) => document.importNode(x, true)));
        const no = one(".rs-open > .rs-no", old), its = one(".rs-open > .rs-no", l);
        if (no && its) no.replaceWith(document.importNode(its, true));
        for (const q of [".rs-in", "[data-rs-beside]"]) one(q, old).replaceChildren(...[...one(q, l).childNodes].map((x) => document.importNode(x, true)));
        for (const a of [...l.attributes]) if (a.name.startsWith("data-")) old.setAttribute(a.name, a.value);
      }
      const boxIs = box.innerHTML; // with why something in it can't be pressed now
      box.innerHTML = doc.getElementById("rs-box").innerHTML;
      const band = one(".band"), newBand = one(".band", doc);
      if (band && newBand && band.innerHTML !== newBand.innerHTML) band.replaceChildren(...[...newBand.childNodes].map((x) => document.importNode(x, true)));
      const bar = one(".now"), newBar = one(".now", doc), ids = (b) => (b ? all("[data-job]", b).map((x) => x.dataset.job).join() : "");
      if (ids(bar) !== ids(newBar)) { bar?.remove(); if (newBar) one("main").before(document.importNode(newBar, true)); }
      is = JSON.parse(next.dataset.rs);
      document.documentElement.dataset.tag = doc.documentElement.dataset.tag;
      const typed = ed();
      settle();
      const m = ed(), typingIn = m === typed && had?.isConnected && had.closest(".rs-mine") && m && !dataOf(liOf(open)).is;
      if (typingIn && open === openWas && !ed().moved && box.innerHTML === boxIs && one(".rs-edit", mine())) { paintAround(); check(); } else paint();
      watch();
      const stays = k === openWas && open !== null ? open : k;
      if (stays !== undefined && liOf(stays)) scrollBy(0, liOf(stays).getBoundingClientRect().top - before);
      if (caret && !had.isConnected && ed()) { // the box somebody types in was put in anew
        const t = all("textarea, input", mine()).find((x) => (x.dataset.rsF ?? x.id) === caret.at) ?? one("textarea", mine());
        if (t && !t.closest("[hidden]")) { focusOn(t); t.setSelectionRange(caret.from, caret.to); const at_ = t.closest(".rs-texts"); if (at_) at_.scrollTop = caret.down; }
      }
      if (had && had !== document.body && !had.isConnected && document.activeElement === document.body) { // what had the focus was put in anew
        const same = hadIn?.isConnected && had.dataset?.rsDo ? all("[data-rs-do]", hadIn).find((b) => b.dataset.rsDo === had.dataset.rsDo && b.dataset.rsWith === had.dataset.rsWith && !b.disabled && !b.closest("[hidden]")) : undefined;
        if (same) focusOn(same); else if (open !== null) head(); else focusOn(inBar());
      }
      if (late) { document.getElementById("rs-done").close(); word = "The text changed. Read it again."; sayLeft(); }
      const typing_ = !!document.activeElement?.matches("textarea, input, select") || all("dialog").some((d) => d.open);
      // What a job of the whole text is at, or made, stands above the list: it is shown, unless somebody types.
      if (tops().some((x) => !hadTops.includes(x)) && !typing_) toTop();
      // The text that was waited for in the open line.
      else if (open !== null && open === openWas && isWas === "writing" && dataOf(liOf(open)).is !== "writing") show();
    };
    const toTop = () => {
      const e = one("[data-rs-top]", rs);
      if (!e) return;
      scrollBy({ top: e.getBoundingClientRect().top - (one("header")?.getBoundingClientRect().height ?? 0) - 16, behavior: still.matches ? "auto" : "smooth" });
      focusOn(e);
    };
    // Everything but the box somebody types in.
    const paintAround = () => {
      const left = unsaved();
      for (const l of lis()) { const k = l.dataset.rsLine, on = k === open, row = one(".rs-row", l); l.hidden = k === "fix" && !on; if (row) { closed(l, on); one("[data-rs-unsaved]", l).hidden = !left.includes(k); one("[data-rs-mark]", l).hidden = left.includes(k); } }
      if (open !== null) one(".rs-in", liOf(open)).hidden = true;
      around();
      store();
    };
    const fresh = (to) => (last = put(to));
    // What an action of the page's other buttons answers, and what changed elsewhere, comes in the same way.
    within = async ({ to, say } = {}) => {
      if (say) { word = say; sayLeft(); }
      for (const d of all("dialog.rs-dialog")) if (d.open && to !== undefined) d.close();
      await fresh(to);
    };

    // ---- jobs that rewrite one line ----
    const watch = () => {
      for (const b of all("[data-job]")) {
        const id = b.dataset.job;
        if (b.dataset.from === "list") { if (!watched.has(id)) { watched.add(id); follows(id); } }
        else if (b.dataset.from === "voice") { if (!watched.has(id)) { watched.add(id); hears(id); } }
        else if (!("from" in b.dataset)) { b.dataset.from = b.dataset.state; jobs(b); }
      }
    };
    const follows = async (id) => {
      let state;
      for (;;) {
        const r = await fetch("/job/" + id).catch(() => undefined), j = r?.ok ? await r.json().catch(() => undefined) : undefined, b = one('[data-job="' + id + '"][data-from="list"]');
        if (r?.status === 404 || !b) break;
        if (j) {
          const says = j.state === "going" ? (j.why || j.said.at(-1) || "") : "", p = one(".last", b);
          if (p.textContent !== says) p.textContent = says;
          if (!GOING.includes(j.state)) {
            watched.delete(id);
            const li = b.closest("[data-rs-line]"), was_ = li.dataset.rsName;
            await fresh();
            if (j.state === "done") speak(was_ + ": " + (one("[data-rs-mark]", li)?.textContent ?? "done"));
            return;
          }
          if (state !== undefined && state !== j.state) fresh();
          state = j.state;
        }
        await new Promise((ok) => setTimeout(ok, 1000));
      }
      watched.delete(id);
    };
    const ask = async (li, more) => { // starts one, and says so in its line
      const k = li.dataset.rsLine, m = eds[k];
      await send("words/line", { slug, ...more });
      if (m) putAway(k, m, dataOf(li));
      store();
      await fresh();
    };
    // The newest job of a line is over, and nothing of it is taken. What was there before comes back: a new text made earlier, or what was typed.
    // wish: whether what was asked for comes back too, as it was never tried.
    const close = async (li, wish = false) => {
      const d = dataOf(li), k = li.dataset.rsLine;
      await send("words/keep", { slug, job: d.job });
      if (!sent[k] && d.draft && !(d.older ?? []).length) { // nothing is kept here for it, but the job still has what was typed
        const texts = (m) => (m ? [...Object.values(m.f), ...texts(m.under)] : []), { to, left } = rsBack(d, lis().map(dataOf), [...lost, ...[...Object.values(eds), ...Object.values(sent)].flatMap(texts)]), it = to === undefined ? undefined : dataOf(liOf(to));
        if (it && !eds[to] && !sent[to]) sent[to] = make(it, { f: { ...rsStored(it), ...d.draft } }); else lost.push(...left);
      }
      if (sent[k] && !wish) Object.assign(sent[k], { wish: null, pic: false });
      if (eds[k]?.offer === d.job) delete eds[k];
      await fresh();
    };

    // ---- going from line to line ----
    let from_ = null; // where the page stood before a line was opened, until somebody scrolls
    for (const on_ of ["wheel", "touchmove"]) addEventListener(on_, () => { from_ = null; }, { passive: true });
    const go = (k, { then } = {}) => {
      const li = liOf(k);
      if (!li) return;
      from_ = open === null ? { k: String(k), y: scrollY } : null;
      if (open !== String(k)) { leave(); open = String(k); }
      view = "";
      paint();
      show();
      if (then) then(); else head();
    };
    // What a job said about a line is read once: the way out of the line is also the answer to it. One that can still go on is left.
    const isOver = (li) => { const d = dataOf(li); return d.is === "closed" || (d.is === "stopped" && one("[data-rs-view=job] [data-job]", li)?.dataset.state !== "paused"); };
    const inBar = () => all("button, a", one(".rs-bar")).find((b) => b.offsetWidth && !b.disabled);
    const shutIt = () => { const k = open, back = from_?.k === k ? from_.y : undefined; from_ = null; leave(); open = null; paint(); focusOn(k !== null && k !== "fix" ? one(".rs-row", liOf(k)) : inBar()); if (back !== undefined) scrollTo({ top: back, behavior: "instant" }); };
    // After a change was saved or given up: a line that waits for nothing closes, and one that asks something is there again.
    const after_ = (li) => { if (li.dataset.rsLine !== open) return; if (calm(li) && !unsaved().includes(open) && !dataOf(li).is) shutIt(); else again_(li); };
    const next = (from) => {
      const its = lis(), i = Math.max(-1, its.findIndex((l) => l.dataset.rsLine === from));
      for (let n = 1; n <= its.length; n++) { const l = its[(i + n) % its.length]; if (waits(l) && !eds[l.dataset.rsLine]) return go(l.dataset.rsLine); }
      const left = its.find((l) => waits(l) && l.dataset.rsLine !== open);
      if (left) return go(left.dataset.rsLine);
      leave();
      open = null;
      paint();
      speak("Nothing is left to check");
      focusOn(inBar() ?? one(".rs-row", liOf(from ?? "") ?? list)); // while it is worked on the bar has nothing to press
    };
    let backTo, popped = 0, hit = null, gone_ = null; // hit: the last press in a pop-up, and gone_: that press, once the pop-up it was in has closed
    const pop = (id) => {
      const d = document.getElementById("rs-" + id), on = all("dialog.rs-dialog").find((x) => x.open);
      if (!d) return;
      if (room.matches && one("[data-rs-slot]", d)) { if (on) { on.dataset.on = "1"; on.close(); } side.shut = false; foldOut(id); return void focusOn(one('[data-rs-sec="' + id + '"] .rs-sec-h', rs)); }
      if (on) { on.dataset.on = "1"; on.close(); giveIn(on); } else backTo = document.activeElement;
      lend(d);
      const typed = one("[data-rs-typed]", d), left = unsaved();
      if (typed) { typed.hidden = !left.length; typed.textContent = left.length ? notSaved(left) + (left.length === 1 ? " The text goes on without it." : " The text goes on without them.") : ""; }
      d.showModal();
      popped = Date.now();
      d.scrollTop = 0;
      focusOn(one("textarea", d) ?? one("h2", d));
    };
    for (const d of all("dialog.rs-dialog")) {
      d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
      d.addEventListener("close", () => { gone_ = hit && { ...hit, at: Date.now() }; hit = null; if (!d.open) giveIn(d); if (d.dataset.on) return void delete d.dataset.on; if (d === asksAt) rec = null; focusOn(backTo?.isConnected && backTo !== document.body ? backTo : inBar()); });
    }
    const noMenu = () => { const m = one(".rs-menu:not([hidden])", rs); if (!m) return false; m.hidden = true; one(".rs-wand", rs)?.setAttribute("aria-expanded", "false"); return true; };

    // ---- saving ----
    // Why something was refused, in the box: one message, the newest, below the text it is about, and both of them in view.
    const refused = (m, says, more = {}) => {
      Object.assign(m, { err: /[.!?]$/.test(says) ? says : says + ".", at: undefined, ...more });
      store();
      const k = Object.keys(eds).find((x) => eds[x] === m);
      if (k === undefined || k !== open) return false;
      paint();
      const e = one("[data-rs-err]", mine()), seen = new Range();
      seen.setStartBefore(e.previousElementSibling?.matches(".rs-over") ? e.previousElementSibling : one(".rs-edit", mine()).firstElementChild);
      seen.setEndAfter(e);
      show(seen);
      focusOn(e);
      return true;
    };
    // Where a change of a picture description was begun.
    const toPics = (li) => { if (liOf("pics")) go("pics"); else again_(li); };
    const save = async (b) => {
      const k = open, li = liOf(k), d = dataOf(li), m = eds[k], pic = picOf(m, d) !== undefined, shuts = calm(li) && !m.offer;
      if (m.busy || !rsCanSave(d, m)) return;
      if (!(await mayLose(b))) return false;
      m.busy = true;
      m.err = "";
      check();
      try {
        let to, reply;
        const once = () => (rsUses(dataOf(liOf(k)), m) ? send("words/use", { slug, job: m.offer }) : send("words/type", { slug, version: is.version, ...rsSave(dataOf(liOf(k)), m) }));
        try { reply = await once(); } catch (e) {
          // Something else on the page changed, and this line did not: it is sent once more.
          if (!/out of date/.test(e.message)) throw e;
          await fresh();
          const moved_ = Object.keys(eds).find((x) => eds[x] === m);
          if (moved_ !== k || dataOf(liOf(k)).print !== m.print) throw e;
          m.busy = true;
          reply = await once();
        }
        to = reply.go;
        m.busy = false;
        delete eds[k];
        delete sent[k];
        store();
        for (const job of d.older ?? []) await send("words/keep", { slug, job }).catch(() => undefined);
        if (reply.say) { word = reply.say; sayLeft(); }
        await fresh(to);
        if (open === k) { const now = liOf(k); if (pic) toPics(now); else if (!shuts && (waits(now) || one("[data-rs-after]", now))) arrive(); else shutIt(); }
        speak("Saved");
      } catch (e) {
        const late = /out of date/.test(e.message);
        m.busy = false;
        if (!refused(m, late ? "The text changed elsewhere. Read it, then press Save again." : rsShort(d, m, e.message), { at: rsRefused(d, m, e.message) }) && !Object.values(eds).includes(m) && eds[open]) { paint(); show(); head(); } // the line itself changed, which the box says
      }
    };
    // The file was written by hand, so its notes can go: that is asked once, before the first thing is saved.
    let sureOf = false;
    const mayLose = async (b) => {
      if (!is.lost || sureOf) return true;
      Object.assign(b.dataset, { ask: is.lost, yes: "Save" });
      const yes = await sure(b);
      delete b.dataset.ask;
      delete b.dataset.yes;
      if (!yes) focusOn(b);
      return (sureOf = yes);
    };
    // What is asked in the open line now, brought into view with the focus: the wish, once nothing else is asked.
    const arrive = () => {
      const li = liOf(open), wish = !waits(li) && one("[data-rs-after]", li);
      paint();
      show(wish || li);
      if (wish) focusOn(one("input", wish)); else head();
    };
    // Where the person goes after an answer: the next question of this line, the wish that is asked about once nothing else is, or the next line.
    const onward = (from) => {
      if (open !== from) return;
      const li = liOf(open);
      if (!li || (!waits(li) && !one("[data-rs-after]", li))) return next(open);
      arrive();
    };
    const again_ = (li) => { if (li.dataset.rsLine === open) { paint(); show(); head(); } };
    // ---- what the buttons do ----
    const does = {
      // The text is typed in from where it was pressed.
      go: (b, _, e) => {
        const at = e?.detail ? spot(e, one(".rs-say", b)) : undefined;
        go(b.closest("[data-rs-line]").dataset.rsLine);
        const t = document.activeElement, from = at && t?.matches(".rs-texts textarea") ? t.value.indexOf(at.text) : -1;
        if (from >= 0) t.setSelectionRange(from + at.in, from + at.in);
      },
      // The key that recorded a line may be pressed twice, and by then the focus is on Stop.
      hear: (b, n, e) => { if (!e?.detail && voiced().lines[n - 1].state === "recording" && Date.now() - began.get(n) < 1000) return here(b); return hear(n); },
      again: (_, n) => askRecord(n, true),
      record: () => record("voice/line"),
      usevoice: (_, narrator) => record("voice/use-voice", { narrator }),
      keepvoice: (_, given) => record("voice/keep-voice", given),
      fold: () => { side.shut = !side.shut; write(SIDE, side); paintSide(); focusOn(one(side.shut ? ".rs-strip [data-rs-do=fold]" : ".rs-side-top [data-rs-do=fold]", rs)); },
      sec: (_, id) => foldOut(outNow() === id ? null : id),
      unfold: (_, id) => { side.shut = false; foldOut(id); focusOn(one('[data-rs-sec="' + id + '"] .rs-sec-h', rs)); },
      jump: (_, to) => go(to),
      show: (b, n) => { const d = b.closest("dialog"); if (d) { d.dataset.on = "1"; d.close(); giveIn(d); } go(n); },
      shut: async () => { const li = liOf(open); if (li && isOver(li)) { const k = open; await close(li, dataOf(li).is === "stopped"); if (open !== k) return; } shutIt(); },
      yes: async (b, lines) => { const from = open; await send("words/agree", { slug, lines }); view = ""; await fresh(); onward(from); },
      // A source that was found for this line, which is right or not.
      take: async (b, job) => {
        const from = open, d = dataOf(liOf(open));
        if (!(await mayLose(b))) return;
        const reply = await send("words/use", { slug, job });
        delete sent[from];
        for (const id of d.older ?? []) await send("words/keep", { slug, job: id }).catch(() => undefined);
        await fresh(reply.go);
        onward(from);
      },
      refuse: async () => { const li = liOf(open); await close(li); after_(li); },
      number: async () => { const li = liOf(open), d = dataOf(li), m = ed(); if (m) return void (await written(li, d, m, "source")); await ask(li, rsAsk(d, make(d), "source")); again_(li); },
      picture: (_, n) => go(n, { then: () => { if (dataOf(liOf(n)).is) return void head(); if (!eds[n]) edit(); const m = eds[n]; if (!m) return; m.pic = true; m.wish ||= m.began = "Change the picture description: "; paint(); show(); const i = one("[data-rs-wish] input", mine()); focusOn(i)?.setSelectionRange(i.value.length, i.value.length); } }),
      wand: (b) => { if (noMenu()) return; const m = one(".rs-menu", mine()), more = document.documentElement.scrollHeight - innerHeight - scrollY; m.classList.remove("rs-up"); m.style.right = ""; m.hidden = false; b.setAttribute("aria-expanded", "true"); let r = m.getBoundingClientRect(); if (r.left < 12) { m.style.right = r.left - 12 + "px"; r = m.getBoundingClientRect(); } const low = foot_() - 12;
        if (r.bottom - low > more) { m.classList.add("rs-up"); r = m.getBoundingClientRect(); } // at the end of the page there is nothing to scroll to: it opens above the box
        focusOn(one("button:not([disabled])", m)); if (r.top < top()) scrollBy({ top: r.top - top() - 12, behavior: still.matches ? "auto" : "smooth" }); else if (r.bottom > low) scrollBy({ top: r.bottom - low, behavior: still.matches ? "auto" : "smooth" }); },
      how: async (_, how) => {
        const li = liOf(open), d = dataOf(li), m = ed();
        noMenu();
        if (how === "voice") { m.sound = true; store(); paint(); show(); return void focusOn(one("#rs-tone", mine())); }
        if (how === "own") { m.wish = m.kept ?? ""; paint(); return void focusOn(one("[data-rs-wish] input", mine())); }
        await written(li, d, m, how);
      },
      wish: async () => { const li = liOf(open), m = ed(), wish = (m.wish ?? "").trim(); if (wish) await written(li, dataOf(li), m, "own", wish); else focusOn(one("[data-rs-wish] input", mine())); },
      nowish: () => { if (!ed().pic) ed().kept = ed().wish; ed().wish = null; if (ed().pic) return void unpic(); if (!dataOf(liOf(open)).fields.length) { const li = liOf(open); drop(open); return void after_(li); } paint(); focusOn(one(".rs-wand", mine())); },
      back: () => { ed().f = { ...beforeOf(dataOf(liOf(open))) }; paint(); head(); },
      says: (_, to) => { const m = ed(), d = dataOf(liOf(open)); const reads = rsBare(rsReads(d, m)), as = (t) => (t === reads ? null : t); m.say = to === "same" ? as(rsAsText(d, m)) : to === "keep" ? as(rsBare(d.voice.says)) : rsBare(rsTones(rsVoice(d, m).says, rsReads(d, m))); if (to === "tones") m.heard = true; paint(); if (m.heard) focusOn(one("#rs-say", mine())); else head(); },
      save: (b) => save(b),
      cancel: async () => { const li = liOf(open), m = ed(), pic = picOf(m, dataOf(li)) !== undefined; if (pic && !m.offer) return unpic(); const shuts = !m.offer && shows !== "err"; if (m.offer) await close(li); else drop(open); if (pic) toPics(li); else if (shuts) shutIt(); else after_(li); },
      stop: async (_, id) => { const li = liOf(open); await send("job/stop", { id }); await close(li, true); after_(li); },
      close: async () => { const li = liOf(open); await close(li, dataOf(li).is === "stopped"); after_(li); },
      pop: (_, id) => pop(id),
      unpop: (b) => b.closest("dialog").close(),
      forget: async () => { await fresh(location.pathname); const li = open !== null && liOf(open); if (li) after_(li); },
    };
    const written = async (li, d, m, how, wish) => {
      try { await ask(li, rsAsk(d, m, how, wish)); } catch (e) {
        if (how !== "own") m.wish = null;
        if (/out of date/.test(e.message)) await fresh();
        if (!refused(m, e.message) && eds[open]) { paint(); head(); }
        return;
      }
      if (m.pic && li.dataset.rsLine === open) toPics(li); else again_(li);
    };
    // No change of the picture description after all. Text that was typed for the slide before that stays with it.
    const unpic = () => { const li = liOf(open); Object.assign(ed(), { pic: false, wish: null, began: undefined, err: "" }); if (!rsDirty(dataOf(li), ed())) drop(open); toPics(li); };
    const run = async (b, e) => {
      if (b.dataset.busy || b.disabled) return;
      const what = b.dataset.rsDo, wide = b.dataset.rsWith === undefined ? undefined : JSON.parse(b.dataset.rsWith);
      wrong(b);
      b.dataset.busy = "1";
      const slow = setTimeout(() => b.setAttribute("aria-disabled", "true"), 150);
      try { await does[what](b, wide, e); } catch (x) { const m = b.closest(".rs-edit") && ed(); if (/out of date/.test(x.message)) await fresh(); if (m && refused(m, x.message)) { /* said in the box */ } else if (b.isConnected) { wrong(b, x.message, x.see); focusOn(b); } else tell(x.message, "Close", () => { word = ""; sayLeft(); }); }
      clearTimeout(slow);
      free(b);
    };
    // The presses on the page, and the key that is down: what the rule for a press that costs goes by. Only Enter and Space press a button,
    // and a key that was let go in another window is not down any more.
    const point = (e) => ({ by: e.pointerType === "mouse" ? "mouse" : "finger", x: e.clientX, y: e.clientY, at: Date.now() });
    let key_ = null;
    addEventListener("pointerdown", (e) => { if (e.isPrimary) presses.down(point(e), !!e.target.closest?.("[data-rs-press], .rs-row, .rs-seg")); }, true);
    addEventListener("pointerup", (e) => { if (e.isPrimary) presses.up(point(e)); }, true);
    addEventListener("pointercancel", (e) => { if (e.isPrimary) presses.cancel(); }, true);
    addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") presses.move(point(e)); }, { capture: true, passive: true });
    addEventListener("keydown", (e) => { if (e.key !== "Enter" && e.key !== " ") return; if (e.repeat && key_) key_.held = true; else key_ = { at: Date.now(), held: e.repeat }; }, true);
    addEventListener("keyup", () => { if (key_) key_.up = Date.now(); }, true);
    addEventListener("blur", () => { key_ = null; });
    const meant = (b, e) => {
      const now = Date.now(), own = priced.get(b.dataset.rsDo + " " + b.dataset.rsWith) ?? {}, key = key_ && (!key_.up || now - key_.up < 50) ? key_ : { at: now }; // a press that no key made comes from what reads the page aloud
      return presses.meant(e.detail ? { ...own, shown: Math.max(own.shown ?? 0, since) } : own, e.detail ? undefined : { by: "key", ...key });
    };
    const here = (b) => { b.classList.remove("rs-here"); void b.offsetWidth; b.classList.add("rs-here"); setTimeout(() => b.classList.remove("rs-here"), 600); };
    // What answers something, or is sent, is only pressed once it could be read.
    const ANSWERS = ["yes", "take", "refuse", "number"];
    document.addEventListener("click", (e) => {
      const b = e.target.closest("button, a, [role=button]"), d = e.target.closest("dialog.rs-dialog"), answers = !!b && (ANSWERS.includes(b.dataset.rsDo) || !!b.closest(".rs-bar, [data-rs-after], [data-rs-top], [data-group=fix]"));
      // The second press of a double one lands on what was under the pop-up: a row, the bar, or the menu of the app. It is swallowed, and so is the next.
      if (e.detail && !d && gone_ && Date.now() - gone_.at < 500 && Math.hypot(e.clientX - gone_.x, e.clientY - gone_.y) < 40) { gone_.at = Date.now(); e.stopImmediatePropagation(); e.preventDefault(); return; }
      if (e.detail && d) hit = { x: e.clientX, y: e.clientY };
      const words_ = !!e.target.closest("[data-rs-press], [data-rs-shut], .rs-row, .rs-play, .rs-end") && e.detail > 1; // the second press on a line that just opened or closed, or that just began to play
      // An answer costs nothing, but where the press before it opened the line, the question was not read yet.
      if (b && ("rsCosts" in b.dataset || (!d && e.detail && ANSWERS.includes(b.dataset.rsDo) && presses.before()?.opens))) { if (!meant(b, e)) { e.stopImmediatePropagation(); e.preventDefault(); here(b); } return; }
      if (d ? rsTooSoon(e.detail, Date.now() - popped) && (e.target === d || !!b) : (answers || words_) && rsTooSoon(e.detail, Date.now() - since)) { e.stopImmediatePropagation(); e.stopPropagation(); e.preventDefault(); }
    }, true);
    // On to the next step without a text that is typed and not saved: that is asked first. A button that sends asks it by itself.
    document.addEventListener("click", async (e) => {
      const a = e.target.closest(".rs-bar a[href]"), left = a ? unsaved() : [];
      if (!left.length || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (await sure(a)) location.href = a.href; else focusOn(a);
    });
    document.addEventListener("click", (e) => {
      const p = e.target.closest("[data-rs-press]"), b = e.target.closest("[data-rs-do]");
      if (p && p.closest(".rs-in")) { if (!String(getSelection())) edit(p.dataset.rsPress); return; } // words that were just selected are not pressed
      if (b) run(b, e);
    });
    document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".rs-menu, .rs-wand")) noMenu(); });
    document.addEventListener("focusout", (e) => { if (e.target.closest(".rs-menu, .rs-wand") && e.relatedTarget && !e.relatedTarget.closest(".rs-menu, .rs-wand")) noMenu(); });
    document.addEventListener("input", (e) => {
      const t = e.target, m = ed(), d = m && dataOf(liOf(open));
      if (!m || !t.closest(".rs-mine")) return;
      if ("rsF" in t.dataset) { const follows_ = d.voice && rsFollows(d, m), v = d.unit === "caption" ? t.value : t.value.replace(/\\s*\\n+\\s*/g, " "); if (v !== t.value) t.value = v; m.f = { ...m.f, [t.dataset.rsF]: v }; if (follows_) m.say = follows_(d, m); grow(t); lit(t); }
      else if (t.id === "rs-say") { m.say = t.value === rsBare(rsReads(d, m)) ? null : t.value; grow(t); }
      else if (t.id === "rs-tone") m.tone = t.value;
      else if (t.closest("[data-rs-wish]")) m.wish = t.value;
      m.err = "";
      check();
      const w = m.offer && one("[data-rs-was]", mine());
      if (w && d.offer) w.hidden = d.offer.fixed || rsSame(beforeOf(d), m.f);
      around();
      store();
    });
    document.addEventListener("keydown", (e) => {
      if (e.repeat && e.key === "Enter" && e.target.closest?.(".rs button, .rs-bar button, .rs [role=button]")) return void e.preventDefault(); // a key that is held down is one press
      const t = e.target, b = t.closest?.("[role=button]");
      if (b && rs.contains(b) && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (b.dataset.rsDo) run(b, e); else edit(b.dataset.rsPress); return; }
      const m = t.closest?.(".rs-menu"), track = t.closest?.(".rs-track"), by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if ((m || track) && (by || e.key === "Home" || e.key === "End")) {
        const its = all("button", m ?? track).filter((x) => x.offsetWidth && !x.disabled), i = its.indexOf(t);
        e.preventDefault();
        const to = focusOn(e.key === "Home" ? its[0] : e.key === "End" ? its.at(-1) : its[(i + by + its.length) % its.length]);
        if (track) seen_(to);
        return;
      }
      if (e.isComposing) return;
      if (e.key === "Enter" && t.closest?.("[data-rs-wish]") && t.tagName === "INPUT") { e.preventDefault(); return void run(one("[data-rs-do=wish]", mine()), e); }
      if (e.key === "Enter" && t.dataset?.rsF !== undefined) { if (dataOf(liOf(open)).unit !== "caption") e.preventDefault(); return; }
      if (e.key !== "Escape" || open === null || all("dialog").some((d) => d.open)) return;
      const x = ed(), d = dataOf(liOf(open));
      if (noMenu()) focusOn(one(".rs-wand", mine()));
      else if (x && x.wish !== null && d.fields.length && (x.wish.trim() === (x.began ?? "").trim())) does.nowish(); // one that was typed stays with its line
      else if (x && !x.offer && !rsDirty(d, x) && shows === "err") { drop(open); paint(); head(); }
      else if (!x && view) { view = ""; paint(); head(); }
      else shutIt();
    });

    settle();
    const wants = is.show;
    if (open !== null && !liOf(open)) open = null;
    if (wants === "check" && !was.eds) { open = null; const l = lis().find(waits); if (l) open = l.dataset.rsLine; }
    paint();
    watch();
    if (open !== null) addEventListener("load", () => setTimeout(show, 60));
    if (wants === "questions" || wants === "sources") pop(wants);
  }
}`;
