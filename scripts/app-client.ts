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
const loadOrOffer = (why = "This page has changed.") => (typing() ? tell(why + " What you typed stays.", "Load it again", again) : again());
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
for (const b of all("[data-into]")) b.onclick = () => {
  const img = document.getElementById(b.dataset.into);
  if (!img) return;
  img.src = b.dataset.src;
  img.alt = b.dataset.alt;
  for (const o of all("[data-into]")) if (o.dataset.into === b.dataset.into) o.setAttribute("aria-pressed", o === b);
};
`;

export const WIZARD_CSS = `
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
[data-group]>*+*,[data-panel]>*+*{margin-top:16px}.field{display:block;max-width:640px}.field>span,legend{display:block;font-size:15px;font-weight:600;margin-bottom:6px}
input:not([type=radio],[type=checkbox]),textarea,select{width:100%;font:inherit;color:inherit;background:var(--lit);border:1.5px solid #6b7f89;border-radius:7px;padding:9px 12px}textarea{resize:vertical;line-height:1.5}::placeholder{color:#5b6f79;opacity:1}
.find input{font-size:19px;padding:12px 16px}.find{max-width:none}fieldset{border:0;min-width:0}
.choose{display:flex;flex-wrap:wrap;gap:12px}.choose legend{float:left;width:100%;margin:0 0 -4px}.choose label{display:flex;gap:10px;padding:12px 16px 12px 13px;background:var(--lit);border-radius:9px;box-shadow:inset 0 0 0 1.5px #aebbc1;cursor:pointer;min-width:0;max-width:340px}
.choose input{flex:none;width:18px;height:18px;margin-top:2px;accent-color:var(--go)}.choose label:has(:checked){box-shadow:inset 0 0 0 2.5px var(--go)}.choose label:has(:focus-visible){outline:3px solid var(--go);outline-offset:3px}.choose b{display:block;font-weight:600}.choose small{display:block;font-size:14px;line-height:1.4;color:var(--soft)}.choose .off{background:none;cursor:default}
.ticks{gap:8px}.ticks label{padding:7px 14px 7px 10px}
.note{padding:12px 16px;border-radius:9px;background:var(--lit);max-width:760px}.note.warn{background:#fbeecb}.note.wrong{background:#f9e0da}
.job{max-width:760px}main .job{background:var(--lit);border-radius:9px;padding:18px 20px}main .job>*+*{margin-top:8px}.said:empty,.last:empty,.job .acts:empty{display:none}.said li{font-size:15px;color:var(--soft)}
main .job[data-state=going] .last::before,.now .job[data-state=going] .last::before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:currentColor;margin-right:9px;animation:beat 1.6s ease-in-out infinite}@keyframes beat{50%{opacity:.25}}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(300px,440px);gap:32px 56px;align-items:start}.two>[data-panels]{position:sticky;top:24px}.two .big img,.two .big video{height:min(56vh,560px)}
.picks{display:block}.picks button{display:block;width:100%;font:inherit;text-align:left;color:inherit;background:none;border:0;border-top:1px solid var(--line);padding:12px 16px;cursor:pointer}.picks button:hover{background:#f8fafb99}.picks .has{color:var(--fix)}.picks [aria-pressed=true]{background:var(--lit);border-radius:9px;border-color:transparent;box-shadow:inset 0 0 0 2px var(--ink)}
.picks button:focus-visible,.film button:focus-visible{outline-offset:1px}.rows>*{padding:14px 0;border-bottom:1px solid var(--line)}
.only{display:flex;flex-wrap:wrap;gap:8px 22px}.only button{font:inherit;color:var(--soft);background:none;border:0;padding:4px 0;cursor:pointer}.only button:hover{color:var(--ink)}.only [aria-pressed=true]{color:var(--ink);font-weight:700;box-shadow:inset 0 -2.5px var(--ink)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:20px}.swap{font:inherit;color:inherit;text-align:left;background:none;border:0;padding:3px;cursor:pointer}.swap[aria-pressed=true]{box-shadow:0 0 0 2.5px var(--ink)}audio{width:100%;max-width:420px}
.more summary{font-weight:600;color:var(--go);width:fit-content}.more[open] summary{margin-bottom:12px}
dialog{margin:auto;max-width:min(480px,calc(100vw - 40px));padding:28px;border:0;border-radius:12px;color:var(--ink);background:var(--lit);font:inherit}dialog::backdrop{background:#14232b99}dialog p{font-size:18px;margin-bottom:22px;white-space:pre-line}
.foot{position:fixed;inset:auto 0 24px;display:flex;justify-content:center;pointer-events:none;z-index:5}.foot p{display:flex;gap:20px;align-items:baseline;max-width:min(640px,calc(100vw - 40px));padding:14px 20px;border-radius:9px;background:var(--ink);color:#fff;pointer-events:auto}.foot button{font:inherit;font-weight:700;color:#fff;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;white-space:nowrap}.foot :focus-visible{outline-color:#fff}
.set{display:grid;grid-template-columns:200px minmax(0,820px);gap:32px 72px;align-items:start}.set>nav{position:sticky;top:24px;display:block}.set>nav a{display:block;line-height:1.3;padding:7px 0;color:var(--soft);text-decoration:none}.set>nav a:hover{color:var(--ink);text-decoration:underline;text-underline-offset:3px}.set section>h3{margin:32px 0 0}.set section>h3+*{margin-top:4px}.set section{scroll-margin-top:24px}.set section+section{margin-top:52px;padding-top:36px;border-top:1px solid var(--line)}.set h2{font-size:24px;letter-spacing:-.01em;margin-bottom:6px}.set section>*+*{margin-top:16px}.set section>h2+*{margin-top:0}
.set .picks{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}.pair .field{max-width:none}.pair{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;align-items:end}.pair>*+*{margin-top:0!important}.pair .why{grid-column:1/-1;margin:0}.voices{max-height:460px;overflow:auto}.voices>*{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,260px) auto;gap:8px 20px;align-items:center}.voices audio{height:36px}
@media(max-width:1080px){.two,.set{grid-template-columns:minmax(0,1fr)}.two>[data-panels],.set>nav{position:static}.set>nav{display:flex;flex-wrap:wrap;gap:4px 22px}}
@media(max-width:640px){header{flex-wrap:wrap}header nav{overflow-x:auto}.now{padding:14px 20px}.way li{flex:1;height:20px;padding:0}.way li:last-child{flex:0 0 17px}.way li>span:not(.hid){position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.way a{position:absolute;left:-13px;top:-13px;width:44px;height:44px;overflow:hidden;text-indent:60px;white-space:nowrap;z-index:2}.way{margin:14px 0 46px}.way [aria-current]>span:not(.hid){top:28px;left:0;width:auto;height:auto;overflow:visible;clip-path:none;white-space:nowrap}.way li:last-child[aria-current]>span:not(.hid){left:auto;right:0}.choose label{max-width:none;flex:1 1 100%}.ticks label{flex:0 1 auto}.voices>*,.pair,.set .picks{grid-template-columns:minmax(0,1fr)}.foot{bottom:12px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
`;
