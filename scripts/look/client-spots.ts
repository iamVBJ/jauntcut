// One of a list, shown in several places at once: its row, its part of the track, its large picture and its panel (wizard/step-parts.ts).
// It is part of the script in app-client.ts, stands there before pick(), and uses what stands above it.
//   data-beside="words-4"   shown only while that one is chosen, and hidden with it
//   data-goes="words-4"     a button that chooses it, wherever its row is
//   data-next="words"       a button to the next row of that list with data-check, and round again. data-rest: a part that comes after the last
//   data-under              a list whose panels stand under its rows on a phone, and beside it elsewhere
export const SPOTS = `
// ---- one of a list, in several places ----
const around = (name, id) => {
  for (const e of all("[data-beside]")) if (e.dataset.beside.startsWith(name + "-")) e.hidden = e.dataset.beside !== id;
  for (const e of all("[data-goes]")) if (e.dataset.goes.startsWith(name + "-") && e.getAttribute("aria-pressed")) e.setAttribute("aria-pressed", e.dataset.goes === id);
  // Tab goes from the chosen row on to what belongs to it, and the arrow keys go through the rows.
  for (const list of all("[data-under]")) if (list.dataset.picks === name) for (const b of all("[data-pick]", list)) b.tabIndex = b.dataset.pick === id ? 0 : -1;
};
const phone = matchMedia("(max-width:760px)");
const goTo = (id, byKey) => {
  const b = all("[data-pick]").find((x) => x.dataset.pick === id), p = document.getElementById(id), part = b?.closest("[data-panel]");
  if (!b) return;
  if (part?.hidden) goTo(part.id);
  b.click();
  if (!phone.matches) b.scrollIntoView({ block: "nearest" });
  const h = byKey && p && one("h2", p);
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: !phone.matches }); }
};
for (const b of all("[data-goes]")) b.addEventListener("click", (e) => {
  goTo(b.dataset.goes, !b.dataset.step && e.detail === 0);
  if (!b.dataset.step) return;
  // The same arrow in the panel that is shown now, or the other one where this way ends.
  const its = all("[data-step]", document.getElementById(b.dataset.goes));
  (its.find((x) => x.dataset.step === b.dataset.step && !x.disabled) ?? its.find((x) => !x.disabled))?.focus({ preventScroll: true });
});
for (const b of all("[data-next]")) b.addEventListener("click", (e) => {
  const rows = all("[data-pick]", document.getElementById(b.dataset.next + "-list")), here = rows.findIndex((r) => r.getAttribute("aria-pressed") === "true"), rest = b.dataset.rest, seen = rest && !document.getElementById(rest).hidden;
  const wait = rows.filter((r) => r.dataset.check !== undefined).map((r) => r.dataset.pick), after = seen ? undefined : wait.find((id) => rows.findIndex((r) => r.dataset.pick === id) > here);
  const to = after ?? (rest && !seen ? rest : wait[0] ?? rest);
  if (to) goTo(to, e.detail === 0);
});
const place = () => {
  for (const at of all("[data-under]")) for (const box of all("[data-panels]")) if (box.dataset.panels === at.dataset.picks) for (const b of all("[data-pick]", at)) {
    const p = document.getElementById(b.dataset.pick);
    if (p) phone.matches ? b.after(p) : box.append(p);
  }
};
if (phone.matches) place();
phone.addEventListener?.("change", place);
`;
