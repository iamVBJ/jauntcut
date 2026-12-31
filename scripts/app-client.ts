import { LEARN } from "./learn-client";

// What the wizard's pages do in the browser, and how their pieces look. Which helper in wizard/ui.ts writes
// which data-… is said there. It is one script on every page: with nothing of the wizard on it, it does nothing.
// What is typed and not sent is kept in the tab, by page, so that loading it again never loses it. Never a password.
export const CLIENT = `
const all = (q, at = document) => [...at.querySelectorAll(q)], one = (q, at = document) => at.querySelector(q);
const made = (tag, more = {}, ...inside) => { const e = Object.assign(document.createElement(tag), more); e.append(...inside); return e; };
const here = location.pathname + location.search, kept = "typed " + here, slug = document.body.dataset.slug, secret = one("meta[name=jauntcut]").content;
const read = (key) => JSON.parse(sessionStorage.getItem(key) ?? "{}"), write = (key, what) => sessionStorage.setItem(key, JSON.stringify(what));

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
const keep = () => {
  const was = read(kept);
  for (const [f, name] of names) if (f.type !== "password") { if (changed(f)) was[name] = now(f); else delete was[name]; }
  write(kept, was);
};
{
  const was = read(kept);
  for (const [f, name] of names) if (name in was && f.type !== "password") { if (ticks(f)) f.checked = was[name]; else f.value = was[name]; }
}
document.addEventListener("input", keep);
document.addEventListener("change", keep);
const typing = () => fields().some((f) => changed(f) && (!f.dataset.filter || f === document.activeElement));

// ---- saying something at the foot of the page ----
const foot = made("div", { className: "foot", role: "status" });
document.body.append(foot);
const tell = (words, does, press) => {
  const b = made("button", { type: "button", textContent: does, onclick: press ?? (() => foot.replaceChildren()) });
  foot.replaceChildren(made("p", {}, made("span", { textContent: words }), b));
};
const again = () => { keep(); location.reload(); };
// While pictures are taken of a post, a page that loads again would lose them.
const loadOrOffer = (why = "This page has changed.") => (document.body.dataset.learning ? undefined : typing() ? tell(why + " What you typed stays.", "Load it again", again) : again());
const said = sessionStorage.getItem("said");
if (said) { sessionStorage.removeItem("said"); setTimeout(() => tell(said, "Close"), 50); } // a moment later, so that it is read out

const look = async () => {
  const r = await fetch(location.href, { method: "HEAD" }).catch(() => undefined);
  if (r?.ok && r.headers.get("etag") !== document.documentElement.dataset.tag) loadOrOffer();
};
addEventListener("focus", look);
addEventListener("pageshow", (e) => { if (e.persisted) { all("[data-busy]").forEach(free); look(); } });

// ---- doing ----
const send = async (does, given) => {
  const r = await fetch("/do/" + does, { method: "POST", headers: { "Content-Type": "application/json", "X-Jauntcut": secret }, body: JSON.stringify(given) }).catch(() => undefined);
  if (!r) throw new Error("No answer. Is Jauntcut still running in the Terminal?");
  const reply = await r.json().catch(() => ({}));
  if (reply.old) tell("Jauntcut was started again since this page was loaded.", "Load it again", again);
  if (!r.ok) throw new Error(reply.why ?? "That did not work");
  return reply;
};
const follow = ({ go, say, job }) => {
  if (job) sessionStorage.setItem("started", job);
  if (say) sessionStorage.setItem("said", say);
  const to = go && new URL(go, location.href);
  if (!to || to.origin !== location.origin || to.pathname + to.search === here) { if (to?.hash) history.replaceState(null, "", to); return location.reload(); }
  location.assign(to);
};
const free = (b) => { delete b.dataset.busy; b.removeAttribute("aria-disabled"); };
const wrong = (b, why) => {
  const at = b.closest(".act") ?? b;
  if (at.nextElementSibling?.classList.contains("why")) at.nextElementSibling.remove();
  if (why) at.after(made("p", { className: "why", role: "alert", textContent: why }));
};
const sure = (question, yes) => new Promise((ok) => {
  const no = made("button", { type: "button", className: "b q", textContent: "Cancel", autofocus: true }), go = made("button", { type: "button", className: "b", textContent: yes });
  const d = made("dialog", {}, made("p", { id: "sure", textContent: question }), made("div", { className: "acts" }, go, no));
  d.setAttribute("aria-labelledby", "sure");
  no.onclick = () => d.close();
  go.onclick = () => d.close("yes");
  d.onclick = (e) => { if (e.target === d) d.close(); };
  d.onclose = () => { d.remove(); ok(d.returnValue === "yes"); };
  document.body.append(d);
  d.showModal();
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
const press = async (b, byKey) => {
  if (b.dataset.busy) return;
  wrong(b);
  b.dataset.busy = "1"; // before the question, so that it is asked once
  const g = b.closest("[data-group]");
  if (b.dataset.ask && !(await sure(b.dataset.ask, b.textContent))) { free(b); return b.focus(); }
  b.setAttribute("aria-disabled", "true");
  try {
    const reply = await send(b.dataset.do, { ...(slug ? { slug } : {}), ...given(g), ...JSON.parse(b.dataset.with ?? "{}") });
    const was = read(kept);
    for (const f of inGroup(g)) delete was[names.get(f)];
    write(kept, was);
    if (byKey) sessionStorage.setItem("pressed", b.dataset.do + b.dataset.with);
    follow(reply);
  } catch (e) { free(b); wrong(b, e.message); }
};
document.addEventListener("click", (e) => { const b = e.target.closest("[data-do]"); if (b && !b.disabled) press(b, e.detail === 0); });
document.addEventListener("keydown", (e) => {
  const f = e.target;
  if (e.key === "Enter" && !e.isComposing && f.tagName === "INPUT" && !ticks(f)) one(".b:not(.q):not([disabled])[data-do]", f.closest("[data-group]") ?? made("p"))?.click();
});
const pressed = sessionStorage.getItem("pressed"); // who goes by keyboard is put back where they were
if (pressed) { sessionStorage.removeItem("pressed"); all("[data-do]").find((b) => b.dataset.do + b.dataset.with === pressed)?.focus({ preventScroll: true }); }

// ---- jobs ----
const local = (iso) => {
  const t = new Date(iso);
  if (isNaN(t)) return iso;
  const time = { hour: "numeric", minute: "2-digit" };
  return t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString([], time) : t.toLocaleString([], { weekday: "long", day: "numeric", month: "long", ...time });
};
for (const t of all("time[data-local]")) t.textContent = local(t.dateTime);
const GOING = ["waiting", "going"], OVER = { paused: "Paused", stopped: "Stopped", failed: "It did not work", done: "Done" };
const jobs = async (box) => {
  const id = Number(box.dataset.job), last = one(".last", box), lines = made("ul", { className: "said" }), buttons = made("div", { className: "acts" });
  last.before(lines);
  box.append(buttons);
  const button = (label, does) => { const b = made("button", { type: "button", className: "b q", textContent: label }); b.dataset.do = "job/" + does; b.dataset.with = JSON.stringify({ id }); return made("span", { className: "act" }, b); };
  let shown = "", missed = 0, heard;
  for (;;) {
    const r = await fetch("/job/" + id).catch(() => undefined), j = r?.ok ? await r.json().catch(() => undefined) : undefined;
    if (r?.status === 404) return;
    if (!j) { if (++missed === 3) last.textContent = "No answer. Is Jauntcut still running in the Terminal?"; await new Promise((ok) => setTimeout(ok, 3000)); continue; }
    missed = 0;
    const going = GOING.includes(j.state), words = j.state === "going" ? j.why ?? j.said.at(-1) ?? "Starting" : j.state === "waiting" ? "In line. " + (j.why ?? "It starts by itself.") : OVER[j.state] + "." + (j.why ? " " + j.why : "") + (j.until ? " It can go on after " + local(j.until) + "." : "");
    if (last.textContent !== words) last.textContent = words;
    if (heard !== undefined && j.said.length > heard) look(); // it may have handed something in
    heard = j.said.length;
    const before = j.said.slice(-5, j.state === "going" && !j.why ? -1 : undefined);
    if (lines.childElementCount !== before.length || lines.lastChild?.textContent !== before.at(-1)) lines.replaceChildren(...before.map((s) => made("li", { textContent: s })));
    if (shown !== j.state) {
      box.dataset.state = shown = j.state;
      const had = buttons.contains(document.activeElement);
      buttons.replaceChildren(...(going ? [button("Stop", "stop")] : j.state === "done" || !j.goOn ? [] : [button("Continue", "go-on")]));
      if (had) one("button", buttons)?.focus();
    }
    if (!going) { if (j.state === "done" && box.dataset.from !== "done") loadOrOffer("This is ready."); return; }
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
for (const box of all("[data-job]")) { box.dataset.from = box.dataset.state; jobs(box); }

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
    if (!row.hidden) fit++;
  }
  for (const e of all("[data-typed]", around)) e.textContent = typed;
  for (const e of all("[data-typed-only]", around)) e.hidden = !typed;
  for (const e of all("[data-none]", around)) e.hidden = fit > 0;
};
for (const f of all("[data-filter]")) { f.addEventListener("input", () => narrow(f.dataset.filter)); narrow(f.dataset.filter); }
const tagged = (b) => { tags[b.dataset.only] = b.dataset.of; for (const o of all("[data-only]")) if (o.dataset.only === b.dataset.only) o.setAttribute("aria-pressed", o === b); narrow(b.dataset.only); };
for (const b of all("[data-only]")) {
  b.onclick = () => { tagged(b); write("only " + here + b.dataset.only, b.dataset.of); };
  if (b.dataset.of && read("only " + here + b.dataset.only) === b.dataset.of) tagged(b);
}
const pick = (b) => {
  const at = b.closest("[data-picks]");
  for (const o of all("[data-pick]", at)) {
    o.setAttribute("aria-pressed", o === b);
    const p = document.getElementById(o.dataset.pick);
    if (p) p.hidden = o !== b;
  }
};
for (const at of all("[data-picks]")) {
  const key = "pick " + here + at.dataset.picks, list = all("[data-pick]", at), was = read(key), before = list.find((b) => b.dataset.pick === was);
  if (before) pick(before);
  for (const b of list) b.onclick = () => {
    pick(b);
    write(key, b.dataset.pick);
    const p = document.getElementById(b.dataset.pick);
    if (p && p.getBoundingClientRect().top > innerHeight - 120) p.scrollIntoView({ block: "start" }); // on a narrow screen it is below the list
  };
  at.onkeydown = (e) => {
    const by = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key], i = list.indexOf(document.activeElement);
    if (!by || i < 0) return;
    e.preventDefault();
    for (let n = i + by; list[n]; n += by) if (!list[n].hidden) { list[n].focus(); pick(list[n]); write(key, list[n].dataset.pick); return; }
  };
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
    if (typeof m?.wrong === "string") { bad.textContent = "It can’t play: " + m.wrong.slice(0, 300); bad.hidden = false; }
    if (m?.ready === true) { told = 1; if (on() > 1) go(on()); return; }
    if (!Number.isInteger(m?.at) || !spots[m.at - 1] || !told) return;
    if (told === 1) { told = 2; if (on() > 1) return; } // where it begins, before it went where the page was
    // What is being typed is not taken away: the page goes along again once that is left.
    if (box.contains(document.activeElement) && document.activeElement.matches("textarea, input")) return;
    pick(spots[m.at - 1]);
    write("pick " + here + box.dataset.spots, spots[m.at - 1].dataset.pick);
  });
  for (const b of spots) b.addEventListener("click", () => go(on()));
  spots[0]?.parentElement.addEventListener("keydown", (e) => { if (/^Arrow/.test(e.key)) go(on()); });
}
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
${LEARN}`;

export const WIZARD_CSS = `
.study>*+section{margin-top:52px}.study section>p+.acts{margin-top:14px}.study section>h2+p{margin-top:4px}.style-card.deck .shot{aspect-ratio:4/5}.study>.watch{margin-top:24px}.watch{display:grid;grid-template-columns:minmax(0,420px) minmax(0,1fr);gap:28px 56px;align-items:start}.watch .screen{isolation:isolate;overflow:hidden;background:#fff;height:min(78vh,760px)}.watch.youtube .screen{height:auto;aspect-ratio:9/16;background:#000;max-height:78vh}.watch iframe{display:block;width:100%;height:100%;border:0}.watch.file .screen{height:auto;overflow:visible;background:none}.watch.file video{display:block;width:100%;max-height:70vh;background:#000}
.beside>*+*,.beside [data-when]>*+*{margin-top:14px}.sign{display:flex;gap:10px;align-items:center;font-size:20px}.sign i{width:13px;height:13px;border-radius:50%;background:#6b7f89}.sign.on i{background:var(--fix);animation:beat 1.6s ease-in-out infinite}.beside progress{display:block;width:100%;max-width:420px;accent-color:var(--go)}.beside .fix{color:var(--fix);font-weight:600}.taken{display:flex;flex-wrap:wrap;gap:8px}.taken img{display:block;height:84px;width:auto}.taken button{padding:0;border:2px solid transparent;background:none;cursor:pointer}.taken button:hover,.taken button:focus-visible{border-color:var(--fix)}.taken button:disabled{opacity:.4}
@media(prefers-reduced-motion:reduce){.sign.on i{animation:none}}@media(max-width:760px){.watch{grid-template-columns:minmax(0,1fr)}}
[hidden]{display:none!important}.b[disabled]{background:#c9d3d8;color:#3f525c;cursor:default;box-shadow:none}
.b.q:hover:not([disabled]){background:#084b61;box-shadow:none}.b[aria-disabled]{opacity:.75;cursor:progress}.b[aria-disabled]::after{content:"…"}
a.b{text-decoration:none}.act{display:inline-flex;flex-wrap:wrap;gap:6px 12px;align-items:center;max-width:100%}.act small{font-size:14px;color:var(--soft)}
.acts{display:flex;flex-wrap:wrap;gap:12px;align-items:center}.why{color:var(--fix);font-weight:600;margin-top:8px;flex-basis:100%}
.top{display:flex;flex-wrap:wrap;gap:16px 32px;justify-content:space-between;align-items:center}.top+*{margin-top:20px}
.now{padding:14px 48px;background:var(--ink);color:#fff}.now>*{max-width:1344px;margin:0 auto}.now>*+*{margin-top:12px;padding-top:12px;border-top:1px solid #ffffff33}
.now>*{display:flex;gap:20px;align-items:center}.now>*>a{white-space:nowrap}.now .job{flex:1;max-width:none;display:flex;flex-wrap:wrap;gap:4px 20px;align-items:center}.now .said{display:none}.now .last{flex:1;min-width:200px;color:#cfdbe0}.now a{color:#fff}
.now .b.q{color:#fff;box-shadow:inset 0 0 0 1.5px #fff}.now .why{color:#ffc9bd}.now :focus-visible{outline-color:#fff}
.way{display:flex;gap:0;margin:14px 0 34px;counter-reset:step}.way li{flex:1;position:relative;padding-top:28px;font-size:15px;color:var(--soft)}.way li:last-child{flex:none}
.way li::before{content:"";position:absolute;left:0;top:0;width:17px;height:17px;border-radius:50%;box-shadow:inset 0 0 0 2px #6b7f89;background:var(--table);z-index:1}
.way li:not(:last-child)::after{content:"";position:absolute;left:17px;right:0;top:7.5px;height:2px;background:#aebbc1}.way .done::before{background:var(--ink);box-shadow:none}.way .done:not(:last-child)::after{background:var(--ink)}
.way [aria-current]{color:var(--ink);font-weight:700}.way [aria-current]::before{background:var(--go);box-shadow:0 0 0 4px var(--table),0 0 0 6px var(--go)}.way a{color:var(--ink)}
.hid{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.of{font-size:15px}.of a{color:inherit}.hand .b.q{margin-top:14px}.step>h1{margin-bottom:20px}.step>*+*{margin-top:20px}.step>h1+*{margin-top:0}
[data-group]>*+*,[data-panel]>*+*{margin-top:16px}[data-panel]>.two>div>*+*{margin-top:12px}.field{display:block;max-width:640px}.field>span,legend{display:block;font-size:15px;font-weight:600;margin-bottom:6px}
input:not([type=radio],[type=checkbox]),textarea,select{width:100%;font:inherit;color:inherit;background:var(--lit);border:1.5px solid #6b7f89;border-radius:7px;padding:9px 12px}textarea{resize:vertical;line-height:1.5}::placeholder{color:#5b6f79;opacity:1}
.find input{font-size:19px;padding:12px 16px}.find{max-width:none}fieldset{border:0;min-width:0}
.choose{display:flex;flex-wrap:wrap;gap:12px}.choose legend{float:left;width:100%;margin:0 0 -4px}.choose label{display:flex;gap:10px;padding:12px 16px 12px 13px;background:var(--lit);border-radius:9px;box-shadow:inset 0 0 0 1.5px #aebbc1;cursor:pointer;min-width:0;max-width:340px}
.choose input{flex:none;width:18px;height:18px;margin-top:2px;accent-color:var(--go)}.choose label:has(:checked){box-shadow:inset 0 0 0 2.5px var(--go)}.choose label:has(:focus-visible){outline:3px solid var(--go);outline-offset:3px}.choose b{display:block;font-weight:600}.choose small{display:block;font-size:14px;line-height:1.4;color:var(--soft)}.choose .off{background:none;cursor:default}
.ticks{gap:8px}.ticks label{padding:7px 14px 7px 10px}
.note{padding:12px 16px;border-radius:9px;background:var(--lit);max-width:760px}.note.warn{background:#fbeecb}.note.wrong{background:#f9e0da}
.job{max-width:760px}main .job{background:var(--lit);border-radius:9px;padding:18px 20px}main .job>*+*{margin-top:8px}.said:empty,.last:empty,.job .acts:empty{display:none}.said li{font-size:15px;color:var(--soft)}
main .job[data-state=going] .last::before,.now .job[data-state=going] .last::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:currentColor;margin-right:9px;animation:beat 1.6s ease-in-out infinite}@keyframes beat{50%{opacity:.25}}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,440px);gap:32px 56px;align-items:start}.two>[data-panels]{position:sticky;top:24px}.two .big{--tall:min(56vh,560px)}
.picks{display:block}.picks button{display:block;width:100%;font:inherit;text-align:left;color:inherit;background:none;border:0;border-top:1px solid var(--line);padding:12px 16px;cursor:pointer}.picks button:hover{background:#f8fafb99}.picks .has{color:var(--fix)}.picks [aria-pressed=true]{background:var(--lit);border-radius:9px;border-color:transparent;box-shadow:inset 0 0 0 2px var(--ink)}
.picks button:focus-visible,.film button:focus-visible{outline-offset:1px}.rows>*{padding:14px 0;border-bottom:1px solid var(--line)}
.idea-row{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:4px 24px}.idea-row>div>*+*,.thin>*+*{margin-top:6px}.idea-row>.acts{gap:4px;justify-content:end;align-self:start}.idea-row>.acts>*+*{margin-top:0}.idea-row>.acts .q:not(:hover){box-shadow:none}.idea-row>.acts .q{padding-inline:12px}
.when{line-height:1.3;padding-top:2px}.when small{display:block;font-size:14px;color:var(--soft)}.when b{white-space:nowrap}
.only{display:flex;flex-wrap:wrap;gap:8px 22px}.only button{font:inherit;color:var(--soft);background:none;border:0;padding:4px 0;min-width:24px;cursor:pointer}.only button:hover{color:var(--ink)}.only [aria-pressed=true]{color:var(--ink);font-weight:700;box-shadow:inset 0 -2.5px var(--ink)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}.swap{font:inherit;color:inherit;text-align:left;background:none;border:0;padding:3px;cursor:pointer}.swap[aria-pressed=true]{box-shadow:0 0 0 2.5px var(--ink)}audio{width:100%;max-width:420px}
.more summary{font-weight:600;color:var(--go);width:fit-content}.more[open] summary{margin-bottom:12px}
dialog{margin:auto;max-width:min(480px,calc(100vw - 40px));padding:28px;border:0;border-radius:12px;color:var(--ink);background:var(--lit);font:inherit}dialog::backdrop{background:#14232b99}dialog p{font-size:18px;margin-bottom:22px;white-space:pre-line}
.foot{position:fixed;inset:auto 0 24px;display:flex;justify-content:center;pointer-events:none;z-index:5}.foot p{display:flex;gap:20px;align-items:baseline;max-width:min(640px,calc(100vw - 40px));padding:14px 20px;border-radius:9px;background:var(--ink);color:#fff;pointer-events:auto}.foot button{font:inherit;font-weight:700;color:#fff;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}.foot :focus-visible{outline-color:#fff}
.set{display:grid;grid-template-columns:200px minmax(0,820px);gap:32px 72px;align-items:start}.set>nav{position:sticky;top:24px;display:block}.set>nav a{display:block;line-height:1.3;padding:7px 0;color:var(--soft);text-decoration:none}.set>nav a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}.set section>h3{margin:32px 0 0}.set section>h3+*{margin-top:4px}.set section{scroll-margin-top:24px}.set section+section{margin-top:52px;padding-top:36px;border-top:1px solid var(--line)}.set h2{font-size:24px;letter-spacing:-.01em;margin-bottom:6px}.set section>*+*{margin-top:16px}.set section>h2+*{margin-top:0}
.set .picks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.pair .field{max-width:none}.pair{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;align-items:end}.pair>*+*{margin-top:0!important}.pair .why{grid-column:1/-1;margin:0}.voices{max-height:460px;overflow:auto}.voices>*{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,260px) auto;gap:8px 20px;align-items:center}.voices audio{height:36px}
.live{display:grid;grid-template-columns:minmax(0,400px) minmax(0,1fr);gap:28px 48px;align-items:start}.live .screen{position:sticky;top:20px}.live iframe{display:block;border:0;border-radius:14px;background:#000;max-width:100%}.live .screen>*+*{margin-top:12px}.live .film{justify-content:flex-start}.live [data-panels]{margin-top:20px}.live [data-panels]+.side{margin-top:28px}
.film-frame{aspect-ratio:9/16;width:min(100%,calc(min(74vh,max(100vh - 320px,460px))*9/16))}.slide-frame{aspect-ratio:4/5;width:min(100%,400px,max(100vh - 320px,400px)*4/5)}
@media(max-width:900px){.live{grid-template-columns:minmax(0,1fr)}.live .screen{position:static}.live iframe{margin:0 auto}}
.direction{display:grid;grid-template-columns:minmax(260px,340px) minmax(0,1fr);gap:24px 48px;align-items:start;padding-top:32px;border-top:1px solid var(--line)}.direction+section{padding-top:32px;border-top:1px solid var(--line)}.direction.chosen{border-top:4px solid var(--ink)}.tells>*+*{margin-top:12px}.tells h2{font-size:24px;letter-spacing:-.01em}.tells .more li{padding:4px 0;font-size:15px}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(124px,1fr));gap:18px 12px}.tile:first-child{grid-column:span 2;grid-row:span 2}.tile .shot{display:block;aspect-ratio:4/5;background:var(--lit);overflow:hidden}.tall .shot{aspect-ratio:9/16}.tile img{width:100%;height:100%;object-fit:cover}.tile p{margin-top:7px;font-size:14px;line-height:1.35}.tile:first-child p{font-size:20px;line-height:1.25;font-weight:600}
.tile .none{display:block;height:100%;padding:12px 10px;font-size:14px;line-height:1.35;color:var(--soft);box-shadow:inset 0 0 0 1.5px #aebbc1}.tile:first-child .none{font-size:17px;padding:20px}.none b{display:block;margin-bottom:6px}.tile small{font-size:14px;font-weight:600;color:var(--fix)}
.lead{max-width:760px;margin-top:12px}.styles{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,520px),1fr));gap:44px 48px}.style-card{display:grid;grid-template-columns:168px minmax(0,1fr);gap:24px;align-items:start;padding-top:24px;border-top:1px solid var(--line)}.style-card>div>*+*{margin-top:12px}.style-card h2+p{margin-top:4px}.style-card h2{font-size:22px}
.style-card .shot{display:block;aspect-ratio:9/16;background:var(--lit)}.style-card .shot img{width:100%;height:100%;object-fit:cover}.style-card .none{padding:14px;color:var(--soft);font-size:15px;box-shadow:inset 0 0 0 1.5px #aebbc1}.good{display:grid;grid-template-columns:1fr 1fr;gap:12px 24px;font-size:15px}.dash li{padding-left:14px;text-indent:-14px}.dash li::before{content:"– "}
.facts{max-width:640px;font-size:15px}.facts dt{font-weight:600}.facts dd{margin:2px 0 12px}.facts ol{list-style:decimal;padding-left:20px}.step>#series{margin-top:56px;padding-top:32px;border-top:1px solid var(--line)}#series>*+*{margin-top:16px}#series .pair{max-width:460px}.pair.even{grid-template-columns:1fr 1fr;max-width:420px}
@media(max-width:640px){.style-card{grid-template-columns:104px minmax(0,1fr);gap:16px}.style-card .good{grid-template-columns:minmax(0,1fr)}}
.study .tabs{margin:28px 0 0}.study>.job:first-child{margin-top:24px}.study section+section{margin-top:44px}.study .idea-row h3{font-size:17px;margin:0}.study section>.b{margin-top:16px}.study .facts{max-width:760px}
.slides{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:16px 12px;max-width:900px}.slides img{width:100%;aspect-ratio:4/5;object-fit:contain;background:#d3dbdf}.slides div{display:flex;gap:4px;align-items:center;margin-top:6px}.slides b{flex:1}.slides .b{padding:0;width:30px;height:30px;box-shadow:none;font-size:20px;line-height:1}
.slides-in>*+*{margin-top:12px}.drop{max-width:640px;border:2px dashed #6b7f89;border-radius:9px}.drop.over{border-color:var(--go);background:var(--lit)}.drop:has(:focus-visible){outline:3px solid var(--go);outline-offset:3px}.drop label{display:block;padding:26px 20px;cursor:pointer}.drop input{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}.drop p{padding:0 20px 18px}.drop p:empty{display:none}
.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;max-width:640px;align-items:end;margin-top:16px}.more>*+.field{margin-top:12px}
.read{display:grid;grid-template-columns:minmax(0,1fr) minmax(260px,400px);gap:32px 56px;align-items:start}.read .field{max-width:none}.big-slide{position:sticky;top:24px}.big-slide [data-panel] img{max-height:64vh;margin:0 auto}.big-slide .film img{height:65px;object-fit:cover}
.answer{display:grid;grid-template-columns:minmax(0,1fr) 72px;gap:12px 16px;align-items:end}.answer .choose{gap:8px}.answer .choose label{padding:6px 12px 6px 9px}.answer .choose legend{font-size:16px;margin:0 0 2px}.answer>p{grid-column:1/-1}.read .rows .field+.more,.read .rows .choose+.field,.read .rows .field+.field{margin-top:12px}.answer .choose+.field{margin-top:0!important}.more .choose+.choose{margin-top:12px}
@media(max-width:900px){.read{grid-template-columns:minmax(0,1fr)}.big-slide{position:static;order:-1}}@media(max-width:640px){.four{grid-template-columns:1fr 1fr}}
@media(max-width:900px){.direction{grid-template-columns:minmax(0,1fr)}}
@media(max-width:900px){.idea-row{grid-template-columns:96px minmax(0,1fr)}.idea-row>.acts{grid-column:2;justify-content:start}}
@media(max-width:1080px){.two{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:32px}.set{grid-template-columns:minmax(0,1fr)}.set>nav{position:static}.set>nav{display:flex;flex-wrap:wrap;gap:4px 22px}}
@media(max-width:740px){.two{grid-template-columns:minmax(0,1fr)}.two>[data-panels]{position:static}}
@media(max-width:640px){.idea-row{grid-template-columns:minmax(0,1fr)}.idea-row>.acts{grid-column:1}.when small{display:inline}header{flex-wrap:wrap}header nav{overflow-x:auto;gap:0 11px;font-size:15px}header nav a{white-space:nowrap}.now{padding:14px 20px}.way li{flex:1;height:20px;padding:0}.way li:last-child{flex:0 0 17px}.way li>span:not(.hid){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.way a{position:absolute;left:-13px;top:-13px;width:44px;height:44px;overflow:hidden;text-indent:60px;white-space:nowrap;z-index:2}.way{margin:14px 0 46px}.way [aria-current]>span:not(.hid){top:28px;left:0;width:auto;height:auto;overflow:visible;clip-path:none;white-space:nowrap}.way li:last-child[aria-current]>span:not(.hid){left:auto;right:0}.choose label{max-width:none;flex:1 1 100%}.ticks label,.answer .choose label{flex:0 1 auto}.voices>*,.pair,.set .picks{grid-template-columns:minmax(0,1fr)}.foot{bottom:12px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
`;
