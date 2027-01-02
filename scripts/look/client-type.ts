// Typing on the slides themselves (src/typing.ts in the frame, wizard/slides-view.ts on the page). It is part of the script in app-client.ts,
// stands there after the post that plays, and uses what stands above it. The frame is another website to the browser and holds a design that
// nobody may have read: it only says which text of which slide was typed. Only a text that is known here is taken, and only while the
// frame is being used; the saving itself checks the words as it does anywhere.
//   data-types="3"    the hidden fields and the button of slide 3. They are filled and pressed here, one save after the other
//   data-anew="top"   a part of the page that is put in anew after a save, as the page itself stays: loading it again would empty the slide
//   data-shows="id"   a row of a menu that shows a part below, one at a time
export const TYPE = `
// ---- typing on a slide ----
for (const box of all("[data-live]")) {
  const groups = new Map(all("[data-types]", box).map((g) => [Number(g.dataset.types), g])), frame = one("iframe", box), from = new URL(frame.src).origin;
  const say = (what) => frame.contentWindow.postMessage({ live: what }, from), its = (g) => all("textarea", g), sender = (g) => one("[data-do]", g), key = (f) => f.name.slice(2);
  for (const g of groups.values()) sender(g).tabIndex = -1;
  const parts = all("[data-shows]", box);
  for (const b of parts) b.addEventListener("click", () => {
    for (const o of parts) document.getElementById(o.dataset.shows).hidden = o !== b;
    const e = document.getElementById(b.dataset.shows);
    b.closest("details").open = false;
    e.scrollIntoView({ block: "nearest" });
    e.focus({ preventScroll: true });
  });
  if (!groups.size || [...groups.values()].some((g) => sender(g).disabled)) continue; // not while something works on the post
  let entered = false, late = false, line = Promise.resolve(), waits = 0, down = false;
  const refused = new Set(), soon = (ms) => new Promise((ok) => setTimeout(ok, ms)), loadLate = () => { if (late && !writing && !waits) { late = false; again(); } };
  if (stale.length) { word = (word ? word + " " : "") + "Not saved, as the slide has a newer text: “" + stale.join("”, “") + "”"; setTimeout(sayLeft, 50); keep(); }
  addEventListener("pointerdown", () => { down = true; }, true);
  for (const e of ["pointerup", "pointercancel"]) addEventListener(e, () => { down = false; }, true);
  // The page as it is now, put in around the slide, after \`sent\` was saved. Not when it became another page, or when anything else on the
  // slides is another one than here: then it loads, once nobody is typing.
  const renew = async (sent, n) => {
    const r = await fetch(loaded).catch(() => undefined);
    if (!r?.ok) return false;
    const next = new DOMParser().parseFromString(await r.text(), "text/html"), anew = (d) => all("[data-anew], .bar", d), acts = (d) => all("main [data-do]", d).filter((b) => !b.closest("[data-anew], .bar")), fits = (a, b, is) => a.length === b.length && a.every((x, i) => is(x) === is(b[i]));
    while (down || one("[data-busy]")) await soon(50); // a button that is pressed right now stays until that is done
    const old = anew(document), now = anew(next), was = acts(document), will = acts(next), mine = [...groups.values()], there = all("[data-types]", next), fields_ = (all_) => all_.flatMap(its);
    if (!fits(old, now, (e) => e.dataset.anew ?? "") || !fits(was, will, (b) => b.dataset.do + "|" + (b.closest(".act")?.querySelector("small")?.textContent ?? ""))) return false;
    if (!fits(mine, there, (g) => g.dataset.types + "|" + g.dataset.group) || !fits(fields_(mine), fields_(there), (f) => f.name)) return false;
    const pairs = fields_(mine).map((f, i) => [f, fields_(there)[i].defaultValue]);
    if (pairs.some(([f, text]) => f !== sent && f.defaultValue !== text)) return false;
    old.forEach((e, i) => e.replaceWith(document.importNode(now[i], true)));
    was.forEach((b, i) => { for (const a of ["data-with", "data-ask", "disabled", "title"]) { const v = will[i].getAttribute(a); if (v === null) b.removeAttribute(a); else b.setAttribute(a, v); } });
    const [, text] = pairs.find(([f]) => f === sent);
    if (text !== sent.defaultValue) { const same = !changed(sent); sent.defaultValue = text; if (same) { sent.value = text; say({ put: { n, key: key(sent), text, saved: true } }); } } // written a little differently
    keep();
    document.documentElement.dataset.tag = r.headers.get("etag") ?? "";
    for (const t of all("time[data-local]")) if (!t.dataset.done) { t.dataset.done = ""; t.textContent = local(t.dateTime); }
    return true;
  };
  // What is wrong stands under the slide for one text. Once that is put right the others of this slide that were refused are tried again.
  const others = (n, g) => { for (const f of its(g)) if (refused.has(f) && changed(f)) { refused.delete(f); queue(n, g, f, f.value); } };
  const undo = (n, g, f) => { refused.delete(f); f.value = f.defaultValue; say({ put: { n, key: key(f), text: f.value, saved: true } }); keep(); wrong(sender(g)); };
  // Each text goes by itself, so that one that is refused holds no other one back.
  const save = async (n, g, f, text) => {
    const b = sender(g);
    if (text === f.defaultValue) return keep();
    wrong(b);
    if (b.dataset.ask && !(await sure(b))) return undo(n, g, f);
    try {
      const reply = await send(b.dataset.do, { slug, [f.name]: text, ...JSON.parse(b.dataset.with) });
      f.defaultValue = text;
      refused.delete(f);
      keep();
      if (reply.say) { word = reply.say; sayLeft(); }
      if (await renew(f, n)) others(n, g); else late = true;
    } catch (e) {
      refused.add(f);
      wrong(b, e.message, e.see);
      b.closest(".act").nextElementSibling?.append(" ", made("button", { type: "button", className: "b q text", textContent: "Undo", onclick: () => { undo(n, g, f); others(n, g); } }));
    }
  };
  const queue = (n, g, f, text) => { waits++; saving++; line = line.then(() => save(n, g, f, text)).catch((e) => wrong(sender(g), e.message)).finally(() => { waits--; saving--; loadLate(); }); };
  addEventListener("message", (e) => {
    if (e.source !== frame.contentWindow || e.origin !== from) return;
    const m = e.data?.live;
    if (m?.ready === true) {
      say({ write: true });
      // What was typed before and not saved stands there again, and is tried once more, so that it is said what is wrong with it.
      for (const [n, g] of groups) for (const f of its(g).filter(changed)) { say({ put: { n, key: key(f), text: f.value } }); queue(n, g, f, f.value); }
    }
    if (m?.typing === true && document.activeElement === frame) entered = writing = true;
    // While it is typed it is only kept, and once it is left it is saved.
    const t = m?.typed ?? m?.draft, g = t && groups.get(t.n), f = g && its(g).find((x) => key(x) === t.key);
    if (f && entered && typeof t.text === "string" && t.text.trim() && t.text.length <= 2000) {
      f.value = t.text;
      keep();
      if (m.typed) queue(t.n, g, f, t.text);
    }
    if (m?.typing === false) { entered = writing = false; setTimeout(loadLate, 50); }
  });
}
`;
