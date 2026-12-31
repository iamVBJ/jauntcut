// A switch that saves at once (toggle in wizard/ui.ts). The page is not loaded again for it, so nothing jumps: it says "Saved" beside it,
// and goes back to where it was, with the reason, if it could not be saved. It is part of the script in app-client.ts and uses what stands there.
export const SWITCH = `
// ---- switches ----
for (const f of all("[data-switch]")) f.addEventListener("change", async () => {
  const on = f.checked, box = f.closest(".switch");
  wrong(f);
  one(".saved", box)?.remove();
  f.disabled = true;
  try {
    const reply = await send(f.dataset.switch, { ...(slug ? { slug } : {}), ...JSON.parse(f.dataset.with), [f.dataset.name]: on });
    if (reply.go || reply.job) return follow(reply);
    if (on) f.setAttribute("checked", ""); else f.removeAttribute("checked");
    f.closest("label").after(made("p", { className: "saved", textContent: reply.say ?? "Saved" }));
    speak(reply.say ?? "Saved");
    // The page is as it should be now, though it was made before: coming back to it does not load it again.
    const r = await fetch(location.href, { method: "HEAD" }).catch(() => undefined);
    if (r?.ok) document.documentElement.dataset.tag = r.headers.get("etag");
  } catch (e) { f.checked = !on; wrong(f, e.message, e.see); }
  f.disabled = false;
  f.focus({ preventScroll: true });
});
`;
