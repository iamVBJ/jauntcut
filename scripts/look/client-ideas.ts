// The ideas (wizard/idea.ts): the pane shows one of those that are in sight, whatever topic is chosen or typed. On a phone the pane is a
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
    const id = "ideas", field = all("[data-filter]", box).find((f) => f.dataset.filter === id), rows = () => all("[data-pick]", box), chosen = () => rows().find((b) => b.getAttribute("aria-pressed") === "true");
    const phone = () => matchMedia("(max-width:760px)").matches, open = (on) => { if (on) box.dataset.open = ""; else delete box.dataset.open; };
    const address = (idea) => { const to = new URL(location.href); if (idea) to.searchParams.set("idea", idea); else to.searchParams.delete("idea"); return to; };
    // On a phone the topics stand in one row, wider than the page: the chosen one comes into sight.
    const line = one(".smenu", box), inSight = () => { const b = line && one('[aria-pressed="true"]', line); if (b && line.scrollWidth > line.clientWidth) line.scrollLeft = b.offsetLeft - line.offsetLeft - 20; };
    let was;
    const sync = (typed, tag, fit) => {
      const seen = rows().filter((b) => !b.hidden), now = chosen();
      for (const e of all("[data-none-of]", box)) e.hidden = fit > 0 || !!typed || e.dataset.noneOf !== tag;
      for (const e of all("[data-none-typed]", box)) e.hidden = fit > 0 || !typed;
      for (const e of all("[data-more-typed]", box)) e.hidden = !fit || !typed;
      for (const e of all("[data-see]", box)) e.hidden = !!typed || !!tag;
      const words = plain(typed).split(" "), list = document.getElementById(id);
      for (const e of all("[data-elsewhere]", box)) e.hidden = !tag || !all("[data-pick]", list).some((b) => words.every((w) => plain(b.dataset.find).includes(w)));
      if (seen.length && (!now || now.hidden)) pick(seen[0]);
      for (const e of all("[data-panels]", box)) e.hidden = !seen.length;
      for (const e of all("[data-how]", box)) e.hidden = seen.length > 0;
      if (was !== undefined && was !== tag) {
        history.replaceState(null, "", address()); // another topic begins with its best one
        if (box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: "start" });
      }
      if (was !== tag) inSight();
      was = tag;
    };
    const again = () => sync(field?.value.trim() ?? "", tags[id] ?? "", all("[data-pick]", document.getElementById(id)).filter((b) => !b.hidden).length);
    narrowed[id] = sync;
    again();
    const show = (b) => {
      pick(b);
      open(true);
      const h = one("h2", document.getElementById(b.dataset.pick));
      if (!phone() || !h) return;
      scrollTo(0, 0);
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    };
    const shut = () => { open(false); inSight(); const b = chosen(); if (b && phone()) { b.scrollIntoView({ block: "center" }); b.focus({ preventScroll: true }); } };
    for (const b of rows()) b.addEventListener("click", () => {
      if (phone()) { history.replaceState(null, "", address()); history.pushState({ ideas: true }, "", address(b.dataset.of)); }
      show(b);
    });
    for (const b of all("[data-back]", box)) b.addEventListener("click", () => { if (history.state?.ideas) history.back(); else { history.replaceState(null, "", address()); shut(); } });
    addEventListener("popstate", () => { const to = new URL(location.href).searchParams.get("idea"), b = to && rows().find((r) => r.dataset.of === to); if (b) show(b); else shut(); });
    // From the search down into the list. "See all" leaves with its row, so the first of what it opened has the focus then.
    field?.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" && chosen()) { e.preventDefault(); chosen().focus(); } });
    for (const b of all("[data-see]", box)) b.addEventListener("click", () => chosen()?.focus({ preventScroll: true }));
    const asked = /^#idea-(\\d+)$/.exec(location.hash), its = asked && rows().find((b) => b.dataset.of === asked[1]); // as other pages led to it before
    if (its) { its.hidden = false; show(its); its.scrollIntoView({ block: "center" }); }
  }
}
`;
