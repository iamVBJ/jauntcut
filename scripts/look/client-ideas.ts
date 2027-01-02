// The ideas (wizard/idea.ts): one topic is open at a time, and the pane shows one of its ideas. What is typed, and the button beside
// the title for the saved ones, bring the ideas that fit into one list, numbered anew; after that each goes back to its topic. On a phone the pane is a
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
    const field = one("[data-topic-box]", box), flat = one("[data-flat]", box), into = one(".nm", flat), parts = one("[data-parts]", box), tops = all(".tb", box), looks = all("[data-view]", box);
    const items = all("[data-row]", box).sort((a, b) => a.dataset.row - b.dataset.row), homes = Object.fromEntries(all("[data-home-of]", box).map((e) => [e.dataset.homeOf, e])); // best first
    const rows = () => all("[data-pick]", box), chosen = () => rows().find((b) => b.getAttribute("aria-pressed") === "true"), isOpen = (t) => t.getAttribute("aria-expanded") === "true";
    const phone = () => matchMedia("(max-width:760px)").matches, open = (on) => { if (on) box.dataset.open = ""; else delete box.dataset.open; };
    const address = (given) => { const to = new URL(location.href); for (const [k, v] of Object.entries(given)) if (v) to.searchParams.set(k, v); else to.searchParams.delete(k); return to; };
    let view = looks.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.view ?? "";
    const rest = (e) => { for (const o of all(".rest-of", box)) o.hidden = o !== e; }; // what the menu of an idea opened, one at a time
    const arrange = () => {
      rest();
      const typed = field.value.trim(), words = plain(typed).split(" "), one_ = !!typed || !!view, openOne = tops.find(isOpen)?.parentElement.dataset.part, n = {};
      let fit = 0;
      for (const li of items) {
        const b = one("[data-pick]", li), its = typed ? words.every((w) => plain(b.dataset.find).includes(w)) : !!view && li.dataset.state === view, home = li.dataset.home;
        (its ? into : homes[home]).append(li);
        one("b", b).textContent = String(its ? ++fit : (n[home] = (n[home] ?? 0) + 1));
        b.hidden = !its && (one_ || home !== openOne);
      }
      flat.hidden = !one_;
      parts.hidden = one_;
      for (const e of all("[data-of-view]", box)) e.hidden = !!typed || e.dataset.ofView !== view;
      for (const e of all("[data-none-typed]", box)) e.hidden = !typed || fit > 0;
      for (const e of all("[data-typed]", box)) e.textContent = typed;
      const seen = rows().filter((b) => !b.hidden), now = chosen(), none = !items.length || (one_ && !seen.length);
      if (seen.length && (!now || now.hidden)) pick(seen[0]);
      for (const e of all("[data-panels]", box)) e.hidden = none;
      for (const e of all("[data-how]", box)) e.hidden = !none;
      return fit;
    };
    const look = (of) => { view = of; for (const b of looks) b.setAttribute("aria-pressed", b.dataset.view === of); };
    const unfold = (top) => { for (const t of tops) { const on = t === top; t.setAttribute("aria-expanded", on); one(".inside", t.parentElement).hidden = !on; } };
    field.addEventListener("input", () => { const fit = arrange(); if (field.value.trim()) speak(fit ? fit + " idea" + (fit === 1 ? "" : "s") + " shown" : "No idea matches"); });
    if (field.value.trim()) arrange(); // as the browser filled it in again
    for (const b of looks) b.addEventListener("click", () => {
      look(view === b.dataset.view && !field.value.trim() ? "" : b.dataset.view);
      field.value = "";
      history.replaceState(null, "", address({ kind: view, idea: "" }));
      arrange();
    });
    for (const t of tops) t.addEventListener("click", () => {
      const on = !isOpen(t);
      unfold(on ? t : undefined);
      history.replaceState(null, "", address({ kind: on ? t.dataset.topic : "", idea: "" })); // it begins with its best one
      arrange();
      if (on) t.parentElement.scrollIntoView({ block: "nearest" });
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
      if (e.key === "Enter" && !(field.value.trim() && !rows().some((b) => !b.hidden))) e.stopPropagation();
    });
    // The rest of a long text, and the parts of the pane that its menu opens.
    for (const b of all("[data-full]", box)) b.addEventListener("click", () => { const on = b.getAttribute("aria-expanded") !== "true"; b.setAttribute("aria-expanded", on); b.textContent = on ? "Show less" : "Read more"; document.getElementById(b.dataset.full).classList.toggle("cut", !on); });
    for (const b of all("[data-shows]", box)) b.addEventListener("click", () => { const e = document.getElementById(b.dataset.shows); b.closest("details").open = false; rest(e); e.scrollIntoView({ block: "nearest" }); e.focus({ preventScroll: true }); });
    if ("open" in box.dataset && !phone()) chosen()?.scrollIntoView({ block: "nearest" }); // an address that names one further down
    const asked = /^#idea-(\\d+)$/.exec(location.hash), its = asked && rows().find((b) => b.dataset.of === asked[1]); // as other pages led to it before
    if (its) {
      look("");
      unfold(tops.find((t) => t.parentElement.dataset.part === its.closest("[data-row]").dataset.home));
      arrange();
      show(its);
      its.scrollIntoView({ block: "center" });
    }
  }
}
`;
