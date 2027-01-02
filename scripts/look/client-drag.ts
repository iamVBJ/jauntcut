// The small slides of a carousel, which change places by dragging (wizard/slides-view.ts). It is part of the script in app-client.ts and uses
// what stands above it there. data-mover="spot" holds the button that sends the new order, for the list with that name. It is pressed for the
// person once a slide was let go somewhere else, so its question and what went wrong are as with any button. The first and the last one stay.
// With a mouse or a pen: a finger scrolls the page, and the buttons Move left and Move right do the same.
export const DRAG = `
// ---- slides that change places ----
for (const box of all("[data-mover]")) {
  const strip = document.getElementById(box.dataset.mover + "-list"), send_ = one("button", box), its = () => all("[data-pick]", strip), number = () => its().forEach((b, i) => { one("span", b).textContent = i + 1; });
  const first = its(), fixed = (b) => b === first[0] || b === first.at(-1);
  if (send_.disabled || first.length < 4) continue;
  const back = () => { strip.append(...first); number(); };
  let held, from, moved = false, dropped = 0;
  for (const b of first) if (!fixed(b)) b.dataset.moves = "";
  strip.addEventListener("dragstart", (e) => e.preventDefault()); // the browser's own, which takes the picture alone
  strip.addEventListener("click", (e) => { if (Date.now() - dropped < 60) { e.stopPropagation(); e.preventDefault(); } }, true); // letting go is no press
  strip.addEventListener("pointerdown", (e) => {
    const b = e.target.closest("[data-moves]");
    if (!b || e.button || e.pointerType === "touch" || send_.dataset.busy) return;
    held = b; from = e; moved = false;
  });
  addEventListener("pointermove", (e) => {
    if (!held || (!moved && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < 6)) return;
    if (!moved) { moved = true; held.classList.add("held"); strip.classList.add("moving"); }
    const to = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-moves]");
    if (!to || to === held || to.parentElement !== strip) return;
    const r = to.getBoundingClientRect(), after = its().indexOf(held) < its().indexOf(to);
    if (after ? e.clientX > r.left + r.width / 2 : e.clientX < r.left + r.width / 2) { after ? to.after(held) : to.before(held); number(); }
  });
  const drop = async (stays) => {
    const b = held;
    held = undefined;
    if (!b || !moved) return;
    b.classList.remove("held");
    strip.classList.remove("moving");
    dropped = Date.now();
    const order = its().map((x) => first.indexOf(x) + 1);
    if (!stays || order.every((n, i) => n === i + 1)) return back();
    send_.dataset.with = JSON.stringify({ ...JSON.parse(send_.dataset.with), order, n: first.indexOf(b) + 1 });
    await press(send_);
    if (!send_.dataset.busy) back(); // it was not done
  };
  addEventListener("pointerup", () => drop(true));
  addEventListener("pointercancel", () => drop(false));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && held && moved) drop(false); });
}
`;
