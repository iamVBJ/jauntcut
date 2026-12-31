// The shelf of the Styles page: what is known of the chosen style stands in the pane beside it. On a phone the shelf is one row that
// scrolls sideways, what is known stands right below it, and the chosen one is brought into sight. Part of the script in app-client.ts.
export const SHELF = `
// ---- the shelf of styles ----
for (const shelf of all(".shelf")) {
  const under = all("[data-under]").find((b) => b.dataset.under === shelf.dataset.picks), narrow = matchMedia("(max-width:760px)");
  if (!under) continue;
  const home = under.parentElement, place = () => {
    const had = document.activeElement, on = one("[aria-pressed=true]", shelf);
    narrow.matches ? shelf.after(under) : home.append(under);
    if (had && under.contains(had)) had.focus({ preventScroll: true }); // moving it takes the focus away
    if (on && narrow.matches) shelf.scrollLeft = on.offsetLeft - (shelf.clientWidth - on.offsetWidth) / 2;
  };
  if (narrow.matches) place();
  narrow.addEventListener?.("change", place);
  // Another style begins at the top of the pane, wherever the one before was read to.
  for (const how of ["click", "keydown"]) shelf.addEventListener(how, () => { under.scrollTop = 0; });
}
`;
