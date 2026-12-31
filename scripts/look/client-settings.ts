// What only Settings does in the browser: the addresses its parts had before, "All" and "None" beside ticks, and what is said of what is
// not saved yet. The page works without it. It is part of the script in app-client.ts and uses what stands there.
export const SETTINGS = `
// ---- settings ----
{
  // One part was a place on one long page before: /settings#voice.
  const was = { assistant: "assistant", voice: "elevenlabs", narrators: "voices", start: "new", ideas: "ideas", preferences: "rules", backup: "backup" }[location.hash.slice(1)];
  if (was && location.pathname === "/settings" && !/[?&]part=/.test(location.search)) location.replace("/settings?part=" + was);
  // On a phone the menu is one line that is wider than the screen, so the part that is open is brought into sight.
  const here = one(".smenu a[aria-current]"), line = here && here.closest("ul");
  if (line && line.scrollWidth > line.clientWidth) line.scrollLeft = here.offsetLeft - line.offsetLeft - 20;
  const its = (e) => inGroup(e.closest("[data-group]")), say = () => {
    for (const p of all("[data-unsaved]")) {
      const some = its(p).some(changed), b = one("[data-do]", p.parentElement);
      p.textContent = some ? "Not saved yet" : "Nothing changed yet";
      if (some) delete b.dataset.idle; else b.dataset.idle = "";
    }
    for (const e of all("[data-when-changed]")) e.hidden = !its(e).some(changed);
    for (const box of all("[data-all-of]")) { const every = all("input", box); one("[data-count]", box).textContent = every.filter((f) => f.checked).length + " of " + every.length; }
  };
  for (const b of all("[data-tick]")) b.addEventListener("click", () => {
    for (const f of all("input", b.closest("[data-all-of]"))) f.checked = b.dataset.tick === "all";
    keep();
    say();
    speak(one("[data-count]", b.closest("[data-all-of]")).textContent + " ticked");
  });
  for (const a of all("audio")) a.addEventListener("error", () => {
    const instead = a.nextElementSibling;
    if (instead?.matches("[data-instead]")) { a.hidden = true; instead.hidden = false; }
  });
  document.addEventListener("input", say);
  document.addEventListener("change", say);
  say();
}
`;
