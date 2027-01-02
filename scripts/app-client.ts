import { DETAILS } from "./assistant";
import { LEARN } from "./learn-client";
import { DRAG } from "./look/client-drag";
import { IDEAS } from "./look/client-ideas";
import { MENU } from "./look/client-menu";
import { OWN } from "./look/client-own";
import { RESEARCH } from "./look/client-research";
import { SETTINGS } from "./look/client-settings";
import { SPOTS } from "./look/client-spots";
import { SWITCH } from "./look/client-switch";
import { TYPE } from "./look/client-type";

// What the wizard's pages do in the browser. How their pieces look is in look/css.ts. Which helper in wizard/ui.ts writes
// which data-… is said there. It is one script on every page: with nothing of the wizard on it, it does nothing.
// What is typed and not sent is kept in the tab, by page, so that loading it again never loses it. Never a password.
export const CLIENT = `
const all = (q, at = document) => [...at.querySelectorAll(q)], one = (q, at = document) => at.querySelector(q);
const made = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
// This page, whatever is chosen on it: a choice that stands in the address (data-key) changes that without loading, and what is typed stays its own.
const pageOf = (to) => { for (const b of all("[data-key]")) to.searchParams.delete(b.dataset.key); return to.pathname + to.search; };
const here = pageOf(new URL(location.href)), kept = "typed " + here, slug = document.body.dataset.slug, secret = one("meta[name=jauntcut]").content;
if (location.pathname === "/styles" && location.hash === "#series") location.replace("/series"); // where they stood before
const read = (key) => JSON.parse(sessionStorage.getItem(key) ?? "{}"), write = (key, what) => sessionStorage.setItem(key, JSON.stringify(what));
let within; // a page that puts in by itself what is new on it, instead of loading again (client-research.ts)

// ---- what is typed ----
const fields = (at = document) => all("input, textarea, select", at).filter((f) => f.name || f.dataset.filter);
const ticks = (f) => f.type === "radio" || f.type === "checkbox";
const first = (f) => (ticks(f) ? f.defaultChecked : f.tagName === "SELECT" ? (all("option", f).find((o) => o.defaultSelected) ?? f.options[0])?.value : f.defaultValue);
const now = (f) => (ticks(f) ? f.checked : f.value);
const changed = (f) => now(f) !== first(f);
const names = new Map(), seen = {};
for (const f of fields()) {
  const at = f.closest("[data-group]")?.dataset.group || f.closest("[data-panel]")?.id || "", is = JSON.stringify([at, f.name || f.dataset.filter, ticks(f) ? f.value : ""]);
  seen[is] = (seen[is] ?? 0) + 1;
  names.set(f, is + seen[is]);
}
// What is typed on a slide is saved by itself (client-type.ts), so the saved text it was typed over is kept with it. Where that is another
// one by now, the older text may not come over it: it is only said what it was.
const onSlide = (f) => !!f.closest("[data-types]"), stale = [];
const keep = () => {
  const was = read(kept);
  for (const [f, name] of names) if (f.type !== "password") { if (changed(f)) was[name] = onSlide(f) ? [now(f), first(f)] : now(f); else delete was[name]; }
  write(kept, was);
};
const unfold = (e) => { for (let d = e.closest("details"); d; d = d.parentElement.closest("details")) d.open = true; };
{
  const was = read(kept);
  for (const [f, name] of names) if (name in was && f.type !== "password") { if (onSlide(f)) { const [text, over] = was[name]; if (over === first(f)) f.value = text; else if (text !== first(f)) stale.push(text); } else if (ticks(f)) f.checked = was[name]; else f.value = was[name]; if (changed(f)) unfold(f); }
}
document.addEventListener("input", keep);
document.addEventListener("change", keep);
let writing = false; // on a slide, in the frame
const typing = () => writing || fields().some((f) => changed(f) && (!f.dataset.filter || f === document.activeElement));

// ---- saying something at the foot of the page ----
const foot = made("div", { className: "foot", role: "status" });
document.body.append(foot);
// What nobody closed yet: what an action said, and of the last job that ended its words and where it leads. The first is
// never lost to the second, which waits in the tab until it is shown. Both are said again if this page loads itself again.
let word = sessionStorage.getItem("said"), over = read("over");
const tell = (words, does, press) => {
  const b = typeof press === "string" ? made("a", { href: press, textContent: does }) : made("button", { type: "button", textContent: does, onclick: press });
  foot.replaceChildren(made("p", {}, made("span", { textContent: words }), b));
};
const sayLeft = () => {
  if (word) return tell(word, "Close", () => { word = ""; sayLeft(); });
  sessionStorage.removeItem("over");
  if (over.words) tell(over.words, over.to ? "Open it" : "Close", over.to || (() => { over = {}; sayLeft(); }));
  else foot.replaceChildren();
};
const again = () => { keep(); if (word) sessionStorage.setItem("said", word); if (over.words) write("over", over); location.reload(); };
// While pictures are taken of a post, a page that loads again would lose them.
const loadOrOffer = (why = "This page has new content.") => (document.body.dataset.learning ? undefined : within ? within() : typing() ? tell(why + " What you typed is kept.", "Reload", again) : again());
sessionStorage.removeItem("said");
if (word || over.words) setTimeout(sayLeft, 50); // a moment later, so that it is read out
// For who can't see the page: one line on every page, and a change of it is read out.
const spoken = document.getElementById("spoken");
let speaks;
const speak = (words) => { clearTimeout(speaks); spoken.textContent = ""; speaks = setTimeout(() => { spoken.textContent = words; }, 400); };

// As it was loaded: what was opened on it since may have changed the address, and that is no new content.
let loaded = location.href, saving = 0; // saving: what is typed on a slide is being saved, and the page follows by itself (client-type.ts)
const look = async () => {
  if (saving) return;
  const r = await fetch(loaded, { method: "HEAD" }).catch(() => undefined);
  if (saving) return;
  if (r?.ok && r.headers.get("etag") !== document.documentElement.dataset.tag) loadOrOffer(); else lookNow();
};
addEventListener("focus", look);
addEventListener("pageshow", (e) => { if (e.persisted) { all("[data-busy]").forEach(free); look(); } });

// ---- doing ----
const SILENT = "Jauntcut is not responding. Check that it is still running in the Terminal";
const send = async (does, given) => {
  const r = await fetch("/do/" + does, { method: "POST", headers: { "Content-Type": "application/json", "X-Jauntcut": secret }, body: JSON.stringify(given) }).catch(() => undefined);
  if (!r) throw new Error(SILENT);
  const reply = await r.json().catch(() => ({}));
  if (reply.old) tell("Jauntcut was restarted. Reload this page.", "Reload", again);
  if (!r.ok) throw Object.assign(new Error(reply.why ?? "That did not work. Reload the page and check before you try again"), { see: reply.see });
  return reply;
};
// Whether the page stays, and only what is new was put in.
const follow = ({ go, say, job, stay }) => {
  const at = go ? new URL(go, location.href) : undefined;
  if (within && (!at || (at.origin === location.origin && at.pathname === location.pathname))) { within({ to: at ? at.href : loaded, say }); return true; }
  if (job) sessionStorage.setItem("started", job);
  if (say) sessionStorage.setItem("said", say);
  const to = go && new URL(go, location.href);
  if (to && stay && to.origin === location.origin && to.pathname === location.pathname) history.replaceState(null, "", to); // the same page with another thing chosen: it stays where it was scrolled to
  if (!to || to.origin !== location.origin || to.pathname + to.search === location.pathname + location.search) { if (to?.hash) history.replaceState(null, "", to); return location.reload(); }
  location.assign(to);
};
const free = (b) => { delete b.dataset.busy; b.removeAttribute("aria-disabled"); };
const wrong = (b, why, see) => { // see: a page of ours where it can be put right
  const at = b.closest(".act") ?? b;
  if (at.nextElementSibling?.classList.contains("why")) { at.nextElementSibling.remove(); b.removeAttribute("aria-describedby"); }
  if (!why) return;
  const id = "wrong-" + ++faults;
  at.after(made("p", { className: "why", role: "alert", id }, ...(see ? [why + ". ", made("a", { href: see.go, textContent: see.label })] : [why])));
  b.setAttribute("aria-describedby", id);
};
let faults = 0;
// A question, answered with true or false. One that asks for words (data-words) is answered with what was typed. Those stay on its button, so
// that they stand there again when they were refused.
const sure = (b) => new Promise((ok) => {
  const words = JSON.parse(b.dataset.words ?? "[]"), typed = words.map((w) => Object.assign(made(w.rows ? "textarea" : "input", { name: w.name, maxLength: w.most, placeholder: w.hint ?? "", autocomplete: "off" }), w.rows ? { rows: w.rows } : { type: "text" }));
  typed.forEach((f, i) => { f.defaultValue = f.value = words[i].value; });
  const no = made("button", { type: "button", className: "b q", textContent: b.dataset.no ?? "Cancel", autofocus: !typed.length }), go = made("button", { type: "button", className: "bad" in b.dataset ? "b bad" : "b", textContent: b.dataset.yes ?? b.textContent });
  const d = made("dialog", {}, made("p", { id: "sure", textContent: b.dataset.ask }), ...typed.map((f, i) => made("label", { className: "field" }, made("span", { textContent: words[i].label }), f)), made("div", { className: "acts" }, go, no));
  if (typed.length) d.className = "asks-words";
  d.setAttribute("aria-labelledby", "sure");
  no.onclick = () => d.close();
  go.onclick = () => d.close("yes");
  // The second press of a double-click lands on what just opened, and answers nothing there. A press by key has no detail.
  const at = Date.now();
  d.addEventListener("click", (e) => { if (e.detail > 1 || (e.detail && e.target === d && Date.now() - at < 500)) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  d.onclick = (e) => { if (e.target === d && !typed.some(changed)) d.close(); }; // a press beside it loses nothing that was typed
  d.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing && e.target.tagName === "INPUT") { e.preventDefault(); d.close("yes"); } };
  d.onclose = () => {
    const yes = d.returnValue === "yes";
    if (yes && typed.length) b.dataset.words = JSON.stringify(words.map((w, i) => ({ ...w, value: typed[i].value })));
    d.remove();
    ok(yes && typed.length ? Object.fromEntries(typed.map((f) => [f.name, f.value])) : yes);
  };
  document.body.append(d);
  d.showModal();
  typed[0]?.focus();
  typed[0]?.select();
});
const inGroup = (g) => (g ? fields(g).filter((f) => f.name && f.closest("[data-group]") === g) : []);
const given = (g) => {
  const body = {};
  for (const s of g ? all("[data-list]", g).filter((s) => s.closest("[data-group]") === g) : []) body[s.dataset.list] = [];
  for (const f of inGroup(g)) {
    if (f.type === "radio") { if (f.checked) body[f.name] = f.value; }
    else if (f.type === "checkbox") { if (!f.closest("[data-list]")) body[f.name] = f.checked; else if (f.checked) body[f.name].push(f.value); }
    else body[f.name] = f.value;
  }
  return body;
};
${OWN}
const press = async (b, byKey) => {
  if (b.dataset.busy) return;
  wrong(b);
  b.dataset.busy = "1"; // before the question, so that it is asked once
  const g = b.closest("[data-group]");
  const photo = "file" in b.dataset ? await photoFor(b) : {};
  const said = !photo || (b.dataset.ask ? await sure(b) : true);
  if (!photo || !said) { free(b); return b.focus(); }
  b.setAttribute("aria-disabled", "true");
  try {
    const reply = await send(b.dataset.do, { ...(slug ? { slug } : {}), ...given(g), ...JSON.parse(b.dataset.with ?? "{}"), ...photo, ...(typeof said === "object" ? said : {}) });
    const was = read(kept);
    for (const f of [...inGroup(g), ...("clears" in b.dataset ? all("[data-types] textarea") : [])]) delete was[names.get(f)]; // data-clears: nor is what was typed on the slides put back
    write(kept, was);
    write("pressed", { is: b.dataset.do + b.dataset.with, byKey });
    if (follow(reply) !== true) return;
    sessionStorage.removeItem("pressed");
    for (const f of inGroup(g)) if (!ticks(f)) f.value = first(f);
    free(b);
  } catch (e) { free(b); wrong(b, e.message, e.see); }
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b && !b.disabled) press(b, e.detail === 0); });
// The button beside the field, else the group's main one, else its first that asks nothing. A search starts nothing.
document.addEventListener("keydown", (e) => {
  const f = e.target, g = f.closest?.("[data-group]");
  if (e.key !== "Enter" || e.isComposing || f.tagName !== "INPUT" || ticks(f) || f.dataset.filter || !g) return;
  const its = all("[data-do]:not([disabled])", g).filter((b) => b.closest("[data-group]") === g && !b.closest("[hidden]")), pair = f.closest(".pair");
  (its.find((b) => pair?.contains(b)) ?? its.find((b) => !b.matches(".q")) ?? its.find((b) => !b.dataset.ask))?.click();
});

// ---- jobs ----
const local = (iso) => {
  const t = new Date(iso);
  if (isNaN(t)) return iso;
  const time = { hour: "numeric", minute: "2-digit" };
  return t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString([], time) : t.toLocaleString([], { weekday: "long", day: "numeric", month: "long", ...time });
};
for (const t of all("time[data-local]")) t.textContent = local(t.dateTime);
const GOING = ["waiting", "going"], OVER = { paused: "Paused", stopped: "Stopped", failed: "Failed", done: "Done" };
const full = (s) => (/[.!?…।]["”’)]*$/.test(s) ? s : s + ".");
// What runs, in the top bar. It is open until it is closed, also when the page loads again.
const isOn = (b) => GOING.includes(b.dataset.state);
const countNow = () => {
  const bar = one(".now"), its = bar ? all("[data-job]", bar) : [], [state, says] = [["going", "Running"], ["waiting", "Waiting"], ["paused", "Paused"]].find(([s]) => its.some((b) => b.dataset.state === s)) ?? ["", "Stopped"];
  if (!its.length) { sessionStorage.removeItem("running"); return void bar?.remove(); } // the next one does not open it by itself
  one("summary span", bar).textContent = says;
  one("summary b", bar).textContent = String(its.filter((b) => !state || b.dataset.state === state).length);
  bar.classList.toggle("on", state === "going");
};
// The same with what another look at the server brought: a row that is followed already stays.
const putNow = (its) => {
  const bar = one(".now"), key = (b) => b.dataset.job + isOn(b), keys = (e) => (e ? all("[data-job]", e).map(key).join() : "");
  if (keys(bar) === keys(its)) return;
  if (!its) { bar.remove(); return countNow(); }
  if (!bar) one("header .create").before(document.importNode(its, true));
  else {
    const had = new Map(all("[data-job]", bar).map((b) => [key(b), b.parentElement]));
    one("ul", bar).replaceChildren(...all("[data-job]", its).map((b) => had.get(key(b)) ?? document.importNode(b.parentElement, true)));
  }
  countNow();
  for (const b of all(".now [data-job]:not([data-from])")) { b.dataset.from = b.dataset.state; jobs(b); }
};
// What began since, or in another window.
const lookNow = async () => {
  const r = await fetch("/job/running").catch(() => undefined), its = r?.ok ? await r.json().catch(() => undefined) : undefined;
  if (typeof its?.now === "string" && !document.body.dataset.learning) putNow(its.now ? one(".now", new DOMParser().parseFromString(its.now, "text/html")) : undefined);
};
{
  const bar = one(".now");
  if (bar) bar.open = !!sessionStorage.getItem("running");
  countNow();
  const shut = (to) => { const b = one(".now"); if (b?.open) { b.open = false; if (to) one("summary", b).focus(); return true; } };
  document.addEventListener("toggle", (e) => { if (e.target.matches?.(".now")) { if (e.target.open) sessionStorage.setItem("running", "1"); else sessionStorage.removeItem("running"); } }, true);
  document.addEventListener("click", (e) => { if (e.target.isConnected !== false && (!e.target.closest?.(".now, dialog, .foot") || e.target.closest(".now a"))) shut(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && e.target.closest?.(".now") && shut(true)) e.preventDefault(); });
}
const lasted = (from) => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(from)) / 1000)), two = (n) => String(n).padStart(2, "0"), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ":" + two(m) : m) + ":" + two(s % 60); };
// One in the bar goes with its row, and one line says where to look. One on the page itself is seen when that loads again.
const jobDone = (box, what) => {
  const words = what + " is done.", bar = box.closest(".now"), a = bar && one("a", box.parentElement), to = a && new URL(a.getAttribute("href"), location.href);
  if (!bar) return loadOrOffer(words);
  if (box.parentElement.dataset.quiet !== undefined) { box.parentElement.remove(); countNow(); return; } // nobody pressed for it, and no page shows what it found
  over = { words, to: to && to.pathname + to.search !== here ? to.pathname + to.search + to.hash : "" };
  write("over", over);
  if (document.body.dataset.learning) return; // a line over the post, or a bar that goes, would be in its pictures: it is said when a page loads next
  box.parentElement.remove();
  countNow();
  sayLeft();
  if (within) within(); else if (!typing()) again();
};
// What a job of this page hands in while it is at work is put in as it comes. What is there already stays as it is.
let asked = 0; // of two answers at once, only the one that was asked for last counts
const arrive = async () => {
  const turn = ++asked, here_ = one("main [data-arrives]"), r = here_ && (await fetch(location.href).catch(() => undefined)), there = r?.ok ? one("main [data-arrives]", new DOMParser().parseFromString(await r.text(), "text/html")) : undefined;
  if (!there || turn !== asked || !here_.isConnected || here_.innerHTML === there.innerHTML) return;
  const was = one("ul", here_), now = one("ul", there);
  if (!was || !now) return here_.replaceChildren(...[...there.childNodes].map((n) => document.importNode(n, true)));
  [...now.children].forEach((li, i) => { const old = was.children[i]; if (old?.outerHTML === li.outerHTML) return; const fresh = document.importNode(li, true); if (old) old.replaceWith(fresh); else was.append(fresh); });
  while (was.children.length > now.children.length) was.lastChild.remove();
};
const jobs = async (box) => {
  const id = Number(box.dataset.job), last = one(".last", box), lines = made("ul", { className: "said" }), buttons = made("div", { className: "acts" });
  last.before(lines);
  box.append(buttons);
  const button = (label, does) => { const b = made("button", { type: "button", className: "b q", textContent: label }); b.dataset.do = "job/" + does; b.dataset.with = JSON.stringify({ id }); return made("span", { className: "act" }, b); };
  const stop = (j) => {
    const s = button("Stop", "stop"), b = one("button", s);
    if (j.state === "going" && !j.goOn) { b.dataset.ask = "Stop this? " + (j.paid ? "If ElevenLabs has already started, you may be charged. A recording that still arrives is kept, and you can use it without paying again." : "It can’t continue from here, so next time it starts from the beginning."); b.dataset.bad = ""; b.dataset.no = "Keep going"; }
    return s;
  };
  const row = box.closest(".now") && box.parentElement, clock = row && one(".t", row);
  let shown = "", missed = 0, heard, twin = false; // twin: it stands on the page itself too, where all else is said and done
  for (;;) {
    const r = await fetch("/job/" + id).catch(() => undefined), j = r?.ok ? await r.json().catch(() => undefined) : undefined;
    if (r?.status === 404 || box.isConnected === false) return;
    if (!j) { if (++missed === 3) last.textContent = SILENT + "."; await new Promise((ok) => setTimeout(ok, 3000)); continue; }
    missed = 0;
    if (clock) { clock.textContent = j.state === "going" ? lasted(j.began) : ""; twin ||= !!one('main [data-job="' + id + '"]'); }
    const going = GOING.includes(j.state), [why, raw] = (j.why ?? "").split(${JSON.stringify(DETAILS)});
    const words = j.state === "going" ? (why ? (why.includes(". ") ? full(why) : why) : j.said.at(-1) ?? "Starting") : j.state === "waiting" ? "Waiting. " + full(why || "It starts by itself") + (j.until ? " It starts by itself after " + local(j.until) + "." : "") : OVER[j.state] + "." + (why ? " " + full(why) : "") + (j.until && j.state !== "waiting" ? " You can continue after " + local(j.until) + "." : "");
    if (last.textContent !== words) last.textContent = words;
    if (heard !== undefined && j.said.length > heard && !twin) look(); // it may have handed something in
    if (heard !== undefined && j.said.length > heard && box.closest("main")) arrive();
    heard = j.said.length;
    const before = j.said.slice(-5, j.state === "going" && !j.why ? -1 : undefined);
    if (lines.childElementCount !== before.length || lines.lastChild?.textContent !== before.at(-1)) lines.replaceChildren(...before.map((s) => made("li", { textContent: s })));
    const stands = j.state + !!j.goOn;
    if (shown !== stands) {
      shown = stands;
      box.dataset.state = j.state;
      if (row) countNow();
      one("details", box)?.remove();
      if (raw && !going) last.after(made("details", {}, made("summary", { textContent: "Show details" }), made("p", { textContent: raw })));
      const had = buttons.contains(document.activeElement);
      buttons.replaceChildren(...(going ? [stop(j)] : j.state === "done" || !j.goOn ? [] : [button("Continue", "go-on")]));
      if (had) one("button", buttons)?.focus();
    }
    if (!going && twin) { if (j.state === "done") { row.remove(); countNow(); } return; }
    if (!going) { if (j.state === "done" && box.dataset.from !== "done") jobDone(box, j.what); else if (within && GOING.includes(box.dataset.from)) within(); return; } // what it held is free again
    await new Promise((ok) => setTimeout(ok, 1000));
  }
};
// What was just started is shown, wherever on the page its button was. The browser first puts the page back where it was.
const started = sessionStorage.getItem("started");
if (started) {
  sessionStorage.removeItem("started");
  addEventListener("load", () => setTimeout(() => {
    const box = one('main [data-job="' + Number(started) + '"]'), at = box?.getBoundingClientRect();
    if (at && (at.top < 0 || at.bottom > innerHeight)) box.scrollIntoView({ block: "center" });
  }, 50));
}
for (const box of all("[data-job]:not([data-from])")) { box.dataset.from = box.dataset.state; jobs(box); }

// ---- lists ----
const plain = (s) => s.normalize("NFC").toLowerCase().replace(/\\s+/g, " ").trim(), tags = {};
const narrow = (id) => {
  const box = all("[data-filter]").find((f) => f.dataset.filter === id), list = document.getElementById(id);
  if (!list) return;
  const typed = box?.value.trim() ?? "", words = plain(typed).split(" "), tag = tags[id] ?? "", around = (box ?? list).closest("[data-group], [data-panel], main");
  let fit = 0;
  for (const row of list.children) {
    if (row.matches("[data-none], [data-typed-only]")) continue;
    const text = plain(row.dataset.find ?? row.textContent);
    row.hidden = !(words.every((w) => text.includes(w)) && (!tag || (row.dataset.tag ?? "").split(" ").includes(tag)));
    if (!row.hidden) fit += Number(row.dataset.fit ?? 1); // fit: a part that holds several says how many
  }
  for (const e of all("[data-typed]", around)) e.textContent = typed;
  for (const e of all("[data-typed-only]", around)) e.hidden = !typed;
  for (const e of all("[data-none]", around)) e.hidden = fit > 0;
  const one_ = list.dataset.one ?? (id.startsWith("voices") ? "voice" : "idea");
  return () => speak(fit ? fit + " " + one_ + (fit === 1 ? "" : "s") + " shown" : "No " + one_ + " matches");
};
for (const f of all("[data-filter]")) { f.addEventListener("input", () => narrow(f.dataset.filter)?.()); narrow(f.dataset.filter); }
// data-key: the choice stands in the address too, so that it is there again after a reload and can be linked to.
const inAddress = (b) => { if (!b.dataset.key) return; const to = new URL(location.href); if (b.dataset.of) to.searchParams.set(b.dataset.key, b.dataset.of); else to.searchParams.delete(b.dataset.key); history.replaceState(null, "", to); };
const tagged = (b) => { tags[b.dataset.only] = b.dataset.of; for (const o of all("[data-only]")) if (o.dataset.only === b.dataset.only) o.setAttribute("aria-pressed", o.dataset.of === b.dataset.of); return narrow(b.dataset.only); };
for (const b of all("[data-only]")) {
  b.onclick = () => { tagged(b)?.(); write("only " + here + b.dataset.only, b.dataset.of); inAddress(b); };
  if (b.dataset.of && (b.dataset.key ? b.getAttribute("aria-pressed") === "true" : read("only " + here + b.dataset.only) === b.dataset.of)) tagged(b);
}
// The row the address points to is never hidden by what was typed or chosen here before.
const row = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))), list = row && row.hidden && row.parentElement.id;
if (list) {
  const every = all("[data-only]").find((b) => b.dataset.only === list && !b.dataset.of), box = all("[data-filter]").find((f) => f.dataset.filter === list);
  if (every) tagged(every);
  if (row.hidden && box) { box.value = ""; narrow(list); }
  row.scrollIntoView();
}
${SPOTS}
${DRAG}
const pick = (b) => {
  const at = b.closest("[data-picks]");
  around(at.dataset.picks, b.dataset.pick);
  for (const o of all("[data-pick]", at)) {
    o.setAttribute("aria-pressed", o === b);
    if (o.getAttribute("tabindex") !== null) o.setAttribute("tabindex", o === b ? 0 : -1); // Tab goes past the others
    const p = document.getElementById(o.dataset.pick);
    if (p) p.hidden = o !== b;
  }
};
for (const at of all("[data-picks]")) {
  const key = "pick " + here + at.dataset.picks, list = all("[data-pick]", at), was = read(key), before = list.find((b) => b.dataset.pick === was && !b.dataset.key); // with a key the address says it
  if (before) pick(before);
  for (const b of list) b.onclick = () => {
    pick(b);
    write(key, b.dataset.pick);
    inAddress(b);
    const p = document.getElementById(b.dataset.pick);
    if (!p) return;
    if (at.contains(p)) return b.scrollIntoView({ block: "start" }); // on a phone, right under its row
    if (!at.matches(".picks") || !matchMedia("(max-width:760px)").matches) { if (p.getBoundingClientRect().top > innerHeight - 120 && !all("[data-beside]").some((x) => x.dataset.beside === p.id)) p.scrollIntoView({ block: "start" }); return; }
    // On a phone it stands below the list: it comes into view, and a button leads back.
    p.scrollIntoView({ block: "start" });
    const h = one("h2", p);
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    if (!one(".back-up", p)) p.append(made("button", { type: "button", className: "b q back-up", textContent: "Back to the list", onclick: () => { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); } }));
  };
  at.onkeydown = (e) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], list = all("[data-pick]", at), i = list.indexOf(document.activeElement);
    if (!by || i < 0) return;
    e.preventDefault();
    for (let n = i + by; list[n]; n += by) if (!list[n].hidden) { list[n].focus(); pick(list[n]); write(key, list[n].dataset.pick); inAddress(list[n]); return; }
  };
}
// Who opens "Edit the text" for one line of the preview goes on with the next: it is open or closed for all of them.
{
  const key = "edit " + here, its = all("[data-live] details").filter((d) => one("summary", d).textContent === "Edit the text"), set = (on) => { for (const d of its) if (d.open !== on) d.open = on; };
  if (typeof read(key) === "boolean") set(read(key));
  document.addEventListener("toggle", (e) => { if (its.includes(e.target)) { write(key, e.target.open); set(e.target.open); } }, true);
}
// ---- a post that plays ----
// It is another website to the browser, so it is only listened to: which line or slide it is at, and what went wrong.
for (const box of all("[data-live]")) {
  const frame = one("iframe", box), from = new URL(frame.src).origin, spots = all("[data-pick]", document.getElementById(box.dataset.spots + "-list")), bad = one("[data-live-wrong]", box);
  const on = () => spots.findIndex((b) => b.getAttribute("aria-pressed") === "true") + 1, go = (n) => frame.contentWindow.postMessage({ live: { go: n } }, from);
  let told = 0;
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== from) return;
    const m = e.data?.live;
    if (typeof m?.wrong === "string") { bad.textContent = "The preview can’t play: " + m.wrong.slice(0, 300); bad.hidden = false; }
    if (m?.ready === true) { told = 1; if (on() > 1) go(on()); return; }
    if (!Number.isInteger(m?.at) || !spots[m.at - 1] || !told) return;
    if (told === 1) { told = 2; if (on() > 1) return; } // where it begins, before it went where the page was
    // What is being typed is not taken away: the page goes along again once that is left.
    if (box.contains(document.activeElement) && document.activeElement.matches("textarea, input")) return;
    pick(spots[m.at - 1]);
    inAddress(spots[m.at - 1]);
    write("pick " + here + box.dataset.spots, spots[m.at - 1].dataset.pick);
  });
  for (const b of spots) b.addEventListener("click", () => go(on()));
  spots[0]?.parentElement.addEventListener("keydown", (e) => { if (/^Arrow/.test(e.key)) go(on()); });
}
${TYPE}
// ---- pictures that are dropped or chosen ----
// Each is drawn anew and smaller, so nothing that was stored in the file goes along, and sent by itself. One that can't be opened is named, and the others go on.
for (const box of all("[data-drop]")) {
  const input = one("input", box), says = one("[role=status]", box), most = Number(box.dataset.most);
  let busy = false;
  const smaller = async (file) => {
    const pic = await createImageBitmap(file), by = Math.min(1, 1400 / Math.max(pic.width, pic.height)), c = made("canvas", { width: Math.max(1, Math.round(pic.width * by)), height: Math.max(1, Math.round(pic.height * by)) }), g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = "high";
    g.drawImage(pic, 0, 0, c.width, c.height);
    pic.close();
    for (const q of [0.85, 0.65, 0.45]) { const b = c.toDataURL("image/jpeg", q).split(",")[1]; if (b.length * 0.75 <= most) return b; }
    throw new Error();
  };
  const take = async (given) => {
    const files = [...given].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), bad = [];
    if (busy || !files.length) return;
    busy = true;
    const still = [input, ...all("main button")].filter((b) => !b.disabled); // nothing is started or thrown away half way
    for (const b of still) b.disabled = true;
    let sent = 0;
    for (const [i, f] of files.entries()) {
      says.textContent = "Adding " + (i + 1) + " of " + files.length;
      const jpeg = await smaller(f).catch(() => undefined);
      if (!jpeg) { bad.push(f.name + " can’t be opened here. Save it as JPEG or PNG first."); continue; }
      try { await send(box.dataset.drop, { ...JSON.parse(box.dataset.with), jpeg }); sent++; } catch (e) { bad.push(f.name + " was not added: " + e.message + "."); }
    }
    busy = false;
    input.value = "";
    says.textContent = bad.join(" ");
    if (!sent) { for (const b of still) b.disabled = false; return; }
    if (bad.length) sessionStorage.setItem("said", bad.join(" "));
    again();
  };
  input.addEventListener("change", () => take(input.files));
  box.addEventListener("dragover", (e) => { e.preventDefault(); box.classList.add("over"); });
  box.addEventListener("dragleave", () => box.classList.remove("over"));
  box.addEventListener("drop", (e) => { e.preventDefault(); box.classList.remove("over"); take(e.dataTransfer.files); });
}
if (one("[data-drop]")) for (const t of ["dragover", "drop"]) addEventListener(t, (e) => e.preventDefault()); // beside the box a file would open instead of the page
for (const b of all("[data-into]")) b.onclick = () => {
  const img = document.getElementById(b.dataset.into);
  if (!img) return;
  img.src = b.dataset.src;
  img.alt = b.dataset.alt;
  for (const o of all("[data-into]")) if (o.dataset.into === b.dataset.into) o.setAttribute("aria-pressed", o === b);
};
${MENU}${SWITCH}${SETTINGS}${IDEAS}${RESEARCH}
// After the page has loaded again, the button that was pressed has the focus again. Last, as the part it is in must be shown first.
const pressed = read("pressed");
if (pressed.is) {
  sessionStorage.removeItem("pressed");
  const its = all("[data-do]").find((b) => b.dataset.do + b.dataset.with === pressed.is && !b.disabled), menu = its?.closest(".menu,[data-shut]"), b = menu ? one("summary", menu) : its; // a menu stays closed, and so does a form that is done with
  if (b) {
    unfold(menu ? menu.parentElement : b);
    if (!pressed.byKey) { b.dataset.still = ""; document.addEventListener("keydown", () => delete b.dataset.still, { once: true }); } // no ring for who used the mouse
    b.focus({ preventScroll: true });
  }
}
${LEARN}`;
