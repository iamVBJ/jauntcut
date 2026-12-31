// The gallery of the Styles page: a picture that is pressed opens what is known of it over the page. The address says which one is open, so
// it is there again after a reload and can be linked to, and Back closes it. Part of the script in app-client.ts.
//   data-tile="style-x"   a picture, and the panel in the sheet that it opens
//   data-turn="1"         to the next one, or with -1 to the one before, and round again. The arrow keys do the same
//   data-leave            closes the sheet
export const SHELF = `
// ---- the gallery of styles ----
for (const sheet of all("[data-sheet]")) {
  const tiles = all("[data-tile]"), key = sheet.dataset.sheet, panel = (t) => document.getElementById(t.dataset.tile);
  const asked = () => { const id = new URL(location.href).searchParams.get(key); return id && tiles.find((t) => t.dataset.of === id); };
  const address = (id) => { const to = new URL(location.href); if (id) to.searchParams.set(key, id); else to.searchParams.delete(key); return to; };
  let on, down;
  const show = (t) => {
    on = t;
    for (const x of tiles) panel(x).hidden = x !== t;
    const h = one("h2", panel(t));
    sheet.setAttribute("aria-label", h.textContent);
    if (!sheet.open) {
      const page = document.documentElement;
      page.style.setProperty("--bar", innerWidth - page.clientWidth + "px"); // the page behind stays where it is when its scroll bar goes
      sheet.append(foot); // what is said there would be behind it
      sheet.showModal();
    }
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
    sheet.scrollTop = 0;
  };
  const turn = (by) => {
    show(tiles[(tiles.indexOf(on) + by + tiles.length) % tiles.length]);
    history.replaceState(history.state, "", address(on.dataset.of));
  };
  for (const t of tiles) t.addEventListener("click", () => { history.pushState({ sheet: true }, "", address(t.dataset.of)); show(t); });
  for (const b of all("[data-turn]", sheet)) b.addEventListener("click", () => {
    turn(Number(b.dataset.turn));
    all("[data-turn]", panel(on)).find((x) => x.dataset.turn === b.dataset.turn).focus({ preventScroll: true }); // so that it can be pressed again
  });
  for (const b of all("[data-leave]", sheet)) b.addEventListener("click", () => sheet.close());
  // Beside it, and not where a text that was being selected ended.
  sheet.addEventListener("pointerdown", (e) => { down = e.target; });
  sheet.addEventListener("click", (e) => { if (e.target === sheet && down === sheet) sheet.close(); });
  sheet.addEventListener("keydown", (e) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!by || tiles.length < 2 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    turn(by);
  });
  // However it was closed: by its button, by Escape, by a press beside it, or by Back.
  sheet.addEventListener("close", () => {
    document.body.append(foot);
    if (asked()) { if (history.state?.sheet) history.back(); else history.replaceState(null, "", address()); }
    on.focus();
  });
  addEventListener("popstate", () => { const t = asked(); if (t) show(t); else if (sheet.open) sheet.close(); });
  if (asked()) show(asked());
}
`;
