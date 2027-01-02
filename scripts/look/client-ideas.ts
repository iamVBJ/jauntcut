// The ideas (wizard/idea.ts): one list, of which the row above it shows all or one topic, and the button beside the box the saved ones. What is
// typed looks through all of them. What fits stands first and is numbered anew, and the pane shows one idea. On a phone the pane is a
// screen of its own, and Back leads to the list. On the page of the outlines, what is known about a style stands below its name.
// It is part of the script in app-client.ts and uses what stands there.
export const IDEAS = `
// ---- ideas ----
// What there is to know about the one chosen in a list, below it.
for (const box of all("[data-says]")) {
  const s = one('select[name="' + box.dataset.says + '"]', box.parentElement), show = () => { for (const e of all("[data-is]", box)) e.hidden = e.dataset.is !== s.value; };
  if (s) { s.addEventListener("change", show); show(); }
}
{
  const box = one("[data-ideas]");
  if (box) {
    const field = one("[data-topic-box]", box), list = one(".nm", box), looks = all("[data-view]", box), items = all("[data-row]", box).sort((a, b) => a.dataset.row - b.dataset.row); // best first
    const rows = () => all("[data-pick]", box), chosen = () => rows().find((b) => b.getAttribute("aria-pressed") === "true");
    const phone = () => matchMedia("(max-width:760px)").matches, open = (on) => { if (on) box.dataset.open = ""; else delete box.dataset.open; };
    const address = (given) => { const to = new URL(location.href); for (const [k, v] of Object.entries(given)) if (v) to.searchParams.set(k, v); else to.searchParams.delete(k); return to; };
    let view = looks.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.view ?? "";
    const rest = (e) => { for (const o of all(".rest-of", box)) o.hidden = o !== e; }; // what the menu of an idea opened, one at a time
    const arrange = () => {
      rest();
      const typed = field.value.trim(), words = plain(typed).split(" "), fit = items.filter((li) => (typed ? words.every((w) => plain(one("[data-pick]", li).dataset.find).includes(w)) : !view || li.dataset.state === view || li.dataset.kind === view));
      list.append(...fit, ...items.filter((li) => !fit.includes(li)));
      for (const li of items) { const n = fit.indexOf(li), b = one("[data-pick]", li); li.hidden = b.hidden = n < 0; if (n >= 0) one("b", b).textContent = String(n + 1); }
      if (typed || !view || view === "later") delete list.dataset.one; else list.dataset.one = "";
      for (const b of looks) b.setAttribute("aria-pressed", !typed && b.dataset.view === view);
      for (const e of all("[data-away]", box)) e.hidden = !!typed || !!view;
      for (const e of all("[data-none-of]", box)) e.hidden = !!typed || e.dataset.noneOf !== view;
      for (const e of all("[data-none-typed]", box)) e.hidden = !typed || fit.length > 0;
      for (const e of all("[data-typed]", box)) e.textContent = typed;
      const now = chosen();
      if (fit.length && (!now || now.hidden)) pick(one("[data-pick]", fit[0]));
      for (const e of all("[data-panels]", box)) e.hidden = !fit.length;
      for (const e of all("[data-how]", box)) e.hidden = fit.length > 0;
      return fit.length;
    };
    field.addEventListener("input", () => { const fit = arrange(); if (field.value.trim()) speak(fit ? fit + " idea" + (fit === 1 ? "" : "s") + " shown" : "No idea matches"); });
    if (field.value.trim()) arrange(); // as the browser filled it in again
    for (const b of looks) b.addEventListener("click", () => {
      view = b.dataset.view === "later" && view === "later" && !field.value.trim() ? "" : b.dataset.view; // the saved ones go with a second press
      field.value = "";
      history.replaceState(null, "", address({ kind: view, idea: "" })); // it begins with its best one
      arrange();
    });
    const show = (b) => {
      rest();
      pick(b);
      open(true);
      const h = one("h2", document.getElementById(b.dataset.pick));
      if (!phone() || !h) return;
      scrollTo(0, 0);
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    };
    const shut = () => { open(false); const b = chosen(); if (b && phone()) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); } };
    for (const b of rows()) b.addEventListener("click", () => {
      if (phone()) { history.replaceState(null, "", address({ idea: "" })); history.pushState({ ideas: true }, "", address({ idea: b.dataset.of })); }
      show(b);
    });
    for (const b of all("[data-back]", box)) b.addEventListener("click", () => { if (history.state?.ideas) history.back(); else { history.replaceState(null, "", address({ idea: "" })); shut(); } });
    addEventListener("popstate", () => { const to = new URL(location.href).searchParams.get("idea"), b = to && rows().find((r) => r.dataset.of === to); if (b) show(b); else shut(); });
    // From the box down into the list. Enter asks for ideas only on a topic that has none here: nothing starts by accident.
    field.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" && chosen()) { e.preventDefault(); chosen().focus(); }
      if (e.key !== "Enter" || e.isComposing) return;
      e.stopPropagation(); // in other fields Enter presses the button of their group
      if (field.value.trim() && !rows().some((b) => !b.hidden)) all("[data-do]", box).find((b) => b.dataset.do === "idea/suggest").click();
    });
    // The rest of a long text, and the parts of the pane that its menu opens.
    for (const b of all("[data-full]", box)) b.addEventListener("click", () => { const on = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", on); b.textContent = on ? "Show less" : "Read more"; document.getElementById(b.dataset.full).classList.toggle("cut", !on); });
    for (const b of all("[data-shows]", box)) b.addEventListener("click", () => { const e = document.getElementById(b.dataset.shows); b.closest("details").open = false; rest(e); e.scrollIntoView({ block: "nearest" }); e.focus({ preventScroll: true }); });
    if ("open" in box.dataset && !phone()) chosen()?.scrollIntoView({ block: "nearest" }); // an address that names one further down
    const asked = /^#idea-(\\d+)$/.exec(location.hash), its = asked && rows().find((b) => b.dataset.of === asked[1]); // as other pages led to it before
    if (its) {
      view = "";
      arrange();
      show(its);
      its.scrollIntoView({ block: "center" });
    }
  }
}
`;
