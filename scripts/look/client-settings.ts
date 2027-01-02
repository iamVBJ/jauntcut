// What only Settings does in the browser: the addresses its parts had before, "All" and "None" beside ticks, what is said of what is not
// saved yet, a button that waits for its fields (data-needs), samples that are played (data-play), the window with the voices of a
// language (data-opens) and the ElevenLabs plan, which is asked for when the page is opened (data-asks-plan). It is part of the script in app-client.ts and uses what stands there.
export const SETTINGS = `
// ---- settings ----
{
  // One part was a place on one long page before: /settings#voice.
  const was = { assistant: "assistant", voice: "voice", narrators: "voice", ideas: "ideas", backup: "backup" }[location.hash.slice(1)];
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
    for (const e of all("[data-needs]")) one("[data-do]", e).disabled = its(e).some((f) => !f.value.trim());
    for (const box of all("[data-all-of]")) { const every = all("input", box); one("[data-count]", box).textContent = every.filter((f) => f.checked).length + " of " + every.length; }
  };
  for (const b of all("[data-tick]")) b.addEventListener("click", () => {
    for (const f of all("input", b.closest("[data-all-of]"))) f.checked = b.dataset.tick === "all";
    keep();
    say();
    speak(one("[data-count]", b.closest("[data-all-of]")).textContent + " ticked");
  });
  for (const b of all("[data-folds]")) b.addEventListener("click", () => {
    const e = document.getElementById(b.dataset.folds);
    e.hidden = !e.hidden;
    b.setAttribute("aria-expanded", String(!e.hidden));
    b.textContent = e.hidden ? "Change" : "Close";
    if (!e.hidden) one("input", e).focus();
  });
  // One sample at a time.
  let plays;
  const quiet = () => { if (!plays) return; const { b, a } = plays; plays = undefined; a.pause(); a.currentTime = 0; b.setAttribute("aria-pressed", "false"); };
  for (const b of all("[data-play]")) {
    const a = b.nextElementSibling, failed = one("[data-instead]", b.closest("[data-voice]"));
    a.addEventListener("ended", quiet);
    a.addEventListener("error", () => { if (plays?.b === b) quiet(); failed.hidden = false; speak(failed.textContent); a.dataset.again = ""; });
    b.addEventListener("click", () => {
      const on = plays?.b === b;
      quiet();
      if (on) return;
      failed.hidden = true;
      if ("again" in a.dataset) { delete a.dataset.again; a.load(); } // after an error it asks anew only when told
      plays = { b, a };
      b.setAttribute("aria-pressed", "true");
      a.play().catch(() => undefined); // what went wrong is said by its error, and stopping it early is none
    });
  }
  for (const d of all("dialog[data-opens]")) {
    const mid = one(".vmid", d), at = "voices at " + d.dataset.opens;
    d.showModal();
    mid.scrollTop = Number(sessionStorage.getItem(at) ?? 0); // where "Show more" was pressed
    sessionStorage.removeItem(at);
    for (const b of all("[data-do]", mid)) b.addEventListener("click", () => sessionStorage.setItem(at, String(mid.scrollTop)));
    for (const b of all("[data-shut]", d)) b.addEventListener("click", () => d.close());
    d.addEventListener("click", (e) => { if (e.target === d && !fields(d).some(changed)) d.close(); }); // a press beside it loses nothing
    d.addEventListener("close", () => {
      quiet();
      for (const f of fields(d)) if (ticks(f)) f.checked = first(f); else f.value = first(f);
      keep();
      say();
      sessionStorage.removeItem(at);
      const to = new URL(location.href);
      to.searchParams.delete("language");
      history.replaceState(null, "", to);
      one("[data-do]", document.getElementById("voice-" + d.dataset.opens)).focus();
    });
  }
  // The page is there at once, and the plan comes after it. Only its own place and the menu change, so nothing typed or open is lost.
  if (one("[data-asks-plan]")) {
    let asking = false;
    const ask = async () => {
      if (asking) return;
      asking = true;
      const at = one("[data-plan]");
      try {
        const { changed } = await send("settings/plan", {}), r = changed && (await fetch(loaded).catch(() => undefined));
        one("[data-no-plan]")?.remove();
        if (r?.ok) {
          const there = new DOMParser().parseFromString(await r.text(), "text/html"), row = at && one("[data-plan]", there), menu = one(".smenu", there), notes = all(".smenu a");
          if (row && one("[data-switch]", row)) loadOrOffer(); // a switch works only on a page that was loaded with it
          else if (row) at.replaceChildren(...[...row.childNodes].map((n) => document.importNode(n, true)));
          all("a", menu).forEach((a, i) => { const was = notes[i] && one("small", notes[i]), now = one("small", a); if (was && now) was.textContent = now.textContent; });
          document.documentElement.dataset.tag = r.headers.get("etag"); // it is no news any more (look)
        }
      } catch (e) {
        one("[data-no-plan]")?.remove();
        const still = at && one("[data-checking]", at);
        if (still) still.textContent = "Plan not checked";
        if (at) { const p = made("p", { className: "why", role: "alert", textContent: full(e.message) }); p.dataset.noPlan = ""; at.append(p); }
      }
      asking = false;
    };
    ask();
    if (one("[data-plan]")) addEventListener("focus", ask); // back from ElevenLabs, where it may have been upgraded
  }
  document.addEventListener("input", say);
  document.addEventListener("change", say);
  say();
}
`;
