// The menu behind three dots (moreMenu in wizard/ui.ts). It opens and closes by itself, as anything that folds does. Here: one at a time,
// closed by a press outside, by Escape and by leaving it with Tab, and gone through with the arrow keys. It is part of the script in
// app-client.ts and uses what stands there.
export const MENU = `
// ---- menus ----
{
  const menus = all("[data-menu]"), shut = (but) => { for (const m of menus) if (m.open && m !== but) m.open = false; };
  const left = (e) => { const t = e.target; if (!t.closest?.("dialog")) shut(t.closest?.("[data-menu]")); }; // a question asked from a menu belongs to it
  document.addEventListener("click", left);
  document.addEventListener("focusin", left);
  for (const m of menus) {
    const top = one("summary", m), its = () => all("a, button:not([disabled])", one(".pop", m));
    m.addEventListener("toggle", () => {
      m.classList.remove("left");
      if (!m.open) return;
      shut(m);
      if (one(".pop", m).getBoundingClientRect().left < 8) m.classList.add("left"); // no room at that side
      one(".pop", m).scrollIntoView({ block: "nearest" }); // nor behind the bars at the foot
    });
    m.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && m.open) { e.preventDefault(); m.open = false; return top.focus(); }
      const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!by || e.target.matches("textarea, input")) return;
      e.preventDefault();
      m.open = true;
      const list = its(), at = list.indexOf(document.activeElement);
      list[at < 0 ? (by > 0 ? 0 : list.length - 1) : (at + by + list.length) % list.length]?.focus();
    });
  }
}
`;
