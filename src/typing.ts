// Typing on the slides of a carousel themselves, where they are played in the app (live.tsx). Only the words of a slide that are in carousel.ts
// can be changed, each where the design put it: its place, typeface and size stay. What doesn't fit there any more is not taken, so nobody
// has to count letters. What was typed is told to the app when the text is left. Nothing is saved here.

const EDGE = 38; // pixels of a slide that stay free beside its words, where the design kept as much
const LOOSE = 2; // and how much two texts may come nearer to each other: letters are never as large as their boxes
const SOON = 12; // from how many letters on it is said how much room is left
const ROOM = 400; // letters taken at once at most

type Texts = Record<string, string>[];
type Shown = { n: number; key: string; e: HTMLElement | SVGElement; field: HTMLElement; slide: HTMLElement; twins: Element[]; most?: number; saved: string; before: string; good: string; told: string };
type Words = { n: number; key: string; text: string };
type Tell = (what: { typed: Words } | { draft: Words } | { typing: boolean }) => void; // draft: while it is typed, so that it is not lost if the page loads again
const plain = (s: string) => s.replace(/\s+/g, " ").trim();
const letters = (s: string) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment);

// ---- whether it fits ----
type Box = { left: number; right: number; top: number; bottom: number };
const boxes = (e: Element): Box[] => {
  const r = document.createRange();
  r.selectNodeContents(e);
  return [...r.getClientRects()].filter((b) => b.width && b.height);
};
// Every text on a slide, also those that are not in carousel.ts, such as a number the design draws.
const textsOn = (slide: Element): Element[] => {
  const all = new Set<Element>(), walk = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
  for (let t = walk.nextNode(); t; t = walk.nextNode()) if (t.textContent!.trim() && t.parentElement && !t.parentElement.closest("style,script,[data-halo]")) all.add(t.parentElement);
  return [...all];
};
// How far a text stands out of the room it has: the slide without its edge, and every box around it that is cut off at its side or can be seen.
const spill = (e: Element, slide: Element, by: number): number => {
  const s = slide.getBoundingClientRect(), edge = EDGE * by, all = boxes(e), rooms: Box[] = [{ left: s.left + edge, right: s.right - edge, top: s.top + edge, bottom: s.bottom - edge }];
  for (let at: Element | null = e; at && at !== slide; at = at.parentElement) {
    const c = getComputedStyle(at), r = at.getBoundingClientRect(), whole = r.width >= s.width - 2 && r.height >= s.height - 2;
    if (!whole && c.display !== "inline" && (c.overflow !== "visible" || parseFloat(c.borderTopWidth) > 0 || !/^(transparent|rgba\(.*, 0\))$/.test(c.backgroundColor))) rooms.push(r);
  }
  return Math.max(0, ...rooms.flatMap((r) => all.flatMap((b) => [r.left - b.left, b.right - r.right, r.top - b.top, b.bottom - r.bottom])));
};
const into = (a: Box[], b: Box[]) => Math.max(0, ...a.flatMap((x) => b.map((y) => Math.min(Math.min(x.right, y.right) - Math.max(x.left, y.left), Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top)))));
type Stand = { out: Map<Element, number>; near: Map<Element, Map<Element, number>> };
const standing = (slide: HTMLElement, by: number): Stand => {
  const all = textsOn(slide), at = new Map(all.map((e) => [e, boxes(e)]));
  return { out: new Map(all.map((e) => [e, spill(e, slide, by)])), near: new Map(all.map((a, i) => [a, new Map(all.slice(i + 1).map((b) => [b, into(at.get(a)!, at.get(b)!)]))])) };
};
// No worse than the design drew it. A longer text can push another one, so all of them are looked at.
const noWorse = (now: Stand, was: Stand, by: number) =>
  [...now.out].every(([e, out]) => out <= (was.out.get(e) ?? 0) + by) && [...now.near].every(([a, its]) => [...its].every(([b, deep]) => deep <= (was.near.get(a)?.get(b) ?? 0) + LOOSE * by));

// ---- typing ----
// `root`: what holds the slides, and can hold something over them. `width`: of a slide as it is designed.
export const typeOn = (root: HTMLElement, slides: HTMLElement[], texts: Texts, width: number, tell: Tell) => {
  const all: Shown[] = [], stands = new Map<HTMLElement, Stand>(), by = (s: HTMLElement) => s.getBoundingClientRect().width / width || 1;
  const frame = document.createElement("div"), left = document.createElement("span");
  frame.style.cssText = "position:absolute;box-sizing:border-box;border:2px solid #1D5870;border-radius:6px;box-shadow:0 0 0 2px #ffffffd9;pointer-events:none;z-index:3";
  left.style.cssText = "position:absolute;right:-2px;background:#1E2C37;color:#fff;border-radius:5px;padding:2px 8px;font:500 14px/20px system-ui;white-space:nowrap";
  left.setAttribute("role", "status");
  let on: Shown | undefined;

  const read = (t: Shown) => (t.field === t.e ? t.e.textContent! : (t.field as HTMLTextAreaElement).value).replace(/\s/g, " ");
  const write = (t: Shown, text: string, caret?: number) => {
    const at = t.e.firstChild;
    if (t.e.childNodes.length === 1 && at!.nodeType === Node.TEXT_NODE) (at as Text).data = text;
    else t.e.textContent = text;
    for (const x of t.twins) x.textContent = text;
    if (t.field !== t.e) (t.field as HTMLTextAreaElement).value = text;
    else if (caret !== undefined && t.e.firstChild) getSelection()!.collapse(t.e.firstChild, Math.min(caret, text.length));
  };
  const fits = (t: Shown) => noWorse(standing(t.slide, by(t.slide)), stands.get(t.slide)!, by(t.slide));
  // How many more letters there is room for, tried with its own words. A text of its own beside the typed one, so that the caret stays.
  const room = (t: Shown, most: number): number => {
    if (t.most !== undefined) return Math.min(most, Math.max(0, t.most - read(t).length));
    const more = document.createTextNode(""), own = `${plain(read(t)) || "and so on"} `;
    t.e.append(more);
    let has = 0, not = most + 1;
    while (not - has > 1) {
      const mid = (has + not) >> 1;
      more.data = own.repeat(Math.ceil(mid / own.length)).slice(0, mid);
      if (fits(t)) has = mid;
      else not = mid;
    }
    more.remove();
    return has;
  };
  const place = () => {
    if (!on) return void frame.remove();
    const its = on.field === on.e ? boxes(on.e) : [on.e.getBoundingClientRect()], r = root.getBoundingClientRect(), b = its.length ? its : [on.e.getBoundingClientRect()];
    const x = Math.min(...b.map((i) => i.left)) - 8, y = Math.min(...b.map((i) => i.top)) - 6, x2 = Math.max(...b.map((i) => i.right)) + 8, y2 = Math.max(...b.map((i) => i.bottom)) + 6;
    Object.assign(frame.style, { left: `${x - r.left}px`, top: `${y - r.top}px`, width: `${x2 - x}px`, height: `${y2 - y}px` });
    Object.assign(left.style, y2 + 30 < r.bottom ? { top: "calc(100% + 4px)", bottom: "" } : { top: "", bottom: "calc(100% + 4px)" });
    if (!frame.isConnected) root.append(frame);
  };
  const count = () => {
    const has = on ? room(on, SOON + 1) : SOON + 1;
    if (has > SOON) return left.remove();
    left.textContent = `${has} left`;
    if (!left.isConnected) frame.append(left);
  };
  const caretIn = (t: Shown) => { const at = getSelection(); return at?.focusNode && t.e.contains(at.focusNode) ? at.focusOffset : t.e.textContent!.length; };
  // What came in and has no room is left out again: as much of it as fits stays, and what stood there stays whole.
  const draft = (t: Shown, text: string) => {
    if (!text || text === t.told) return;
    t.told = text;
    tell({ draft: { n: t.n, key: t.key, text } });
  };
  const settle = (t: Shown) => {
    const now = read(t), was = t.good;
    if (t.field !== t.e) write(t, t.most === undefined ? now : now.slice(0, t.most));
    else if (now.length > was.length && / {2}/.test(now) && plain(now) === plain(was)) write(t, was, Math.max(0, caretIn(t) - (now.length - was.length))); // one space is enough, and more would take no room
    else {
      for (const x of t.twins) x.textContent = now;
      if (!fits(t) && now.length > 0) {
        let a = 0, z = 0;
        while (a < was.length && a < now.length && was[a] === now[a]) a++;
        while (z < was.length - a && z < now.length - a && was.at(-1 - z) === now.at(-1 - z)) z++;
        const came = letters(now.slice(a, now.length - z)), end = z ? now.slice(-z) : "", put = (k: number) => now.slice(0, a) + came.slice(0, k).join("") + end;
        let has = 0, not = came.length;
        while (not - has > 1) {
          const mid = (has + not) >> 1;
          write(t, put(mid));
          if (fits(t)) has = mid;
          else not = mid;
        }
        write(t, put(has), a + came.slice(0, has).join("").length);
        if (!fits(t) && put(has).length >= was.length) write(t, was, Math.min(a, was.length)); // it only stood better with what was there
      }
    }
    t.good = read(t);
    draft(t, plain(t.good));
    place();
    count();
  };
  const enter = (t: Shown) => {
    on = t;
    if (!stands.has(t.slide)) stands.set(t.slide, standing(t.slide, by(t.slide))); // as designed: the first time somebody types there
    t.before = t.good = read(t);
    t.told = plain(t.saved);
    tell({ typing: true });
    place();
    count();
  };
  const leave = (t: Shown) => {
    if (on === t) on = undefined;
    place();
    const now = plain(read(t)) || plain(t.saved);
    if (now !== read(t)) write(t, now === plain(t.saved) ? t.saved : now);
    if (now !== plain(t.saved)) {
      t.saved = now;
      tell({ typed: { n: t.n, key: t.key, text: now } });
    } else if (t.told !== now) tell({ draft: { n: t.n, key: t.key, text: t.saved } }); // as it was: nothing of it is kept
    tell({ typing: false });
  };
  const ready = (t: Shown) => {
    const { field } = t;
    field.addEventListener("focus", () => enter(t));
    field.addEventListener("blur", () => leave(t));
    field.addEventListener("input", (e) => { if (!(e as InputEvent).isComposing) settle(t); else place(); });
    field.addEventListener("compositionend", () => settle(t));
    // Plain words in one line, whatever they are copied from.
    field.addEventListener("paste", (e) => {
      e.preventDefault();
      document.execCommand("insertText", false, ((e as ClipboardEvent).clipboardData?.getData("text/plain") ?? "").replace(/\s+/g, " ").slice(0, ROOM));
    });
    field.addEventListener("drop", (e) => e.preventDefault());
    field.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      if (e.key === "Escape") write(t, t.before);
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      field.blur();
    });
  };

  // ---- finding the words ----
  for (const [i, words] of texts.entries()) {
    const slide = slides[i], there = [...slide.querySelectorAll<HTMLElement | SVGElement>("*")].filter((e) => !/^(style|script)$/i.test(e.tagName)), taken = new Set<Element>();
    for (const [key, value] of Object.entries(words)) {
      const same = there.filter((e) => plain(e.textContent ?? "") === plain(value)), e = same.find((x) => !x.closest("[data-halo]") && !taken.has(x) && x.childNodes.length === 1 && x.firstChild!.nodeType === Node.TEXT_NODE);
      if (!e || !plain(value)) continue; // drawn in pieces: it is changed by asking for it
      taken.add(e);
      const twins = same.filter((x) => x.closest("[data-halo]") && !x.children.length), name = `${key}, slide ${i + 1}`, t: Shown = { n: i + 1, key, e, field: e as HTMLElement, slide, twins, saved: e.textContent!, before: "", good: "", told: "" };
      if (e instanceof SVGElement) {
        // Letters along a curve can't be typed in, nor measured: a field that nobody sees takes what is typed, and there is as much room as there was.
        const f = document.createElement("textarea"), r = e.getBoundingClientRect(), s = slide.getBoundingClientRect();
        t.most = f.maxLength = letters(t.saved).join("").length;
        f.value = t.saved;
        f.rows = 1;
        f.style.cssText = `position:absolute;opacity:0;border:0;padding:0;margin:0;resize:none;cursor:text;z-index:2;left:${(100 * (r.left - s.left)) / s.width}%;top:${(100 * (r.top - s.top)) / s.height}%;width:${(100 * r.width) / s.width}%;height:${(100 * r.height) / s.height}%`;
        slide.style.position = "relative";
        slide.append(f);
        t.field = f;
      } else {
        try { e.contentEditable = "plaintext-only"; } catch { e.contentEditable = "true"; }
        e.setAttribute("role", "textbox");
        e.style.cursor = "text";
        e.style.userSelect = "text";
      }
      t.field.setAttribute("aria-label", name);
      t.field.spellcheck = false;
      t.field.style.outline = "none";
      ready(t);
      all.push(t);
    }
  }
  // A picture or a shade may lie over the words: pressed there, they are meant all the same.
  root.addEventListener("click", (e) => {
    const at = e.target as Element;
    if (at.closest("button, textarea, [contenteditable]")) return;
    const near = (t: Shown) => boxes(t.e).some((b) => e.clientX > b.left - 6 && e.clientX < b.right + 6 && e.clientY > b.top - 6 && e.clientY < b.bottom + 6), t = all.find(near);
    if (!t) return;
    t.field.focus({ preventScroll: true });
    if (t.field === t.e) getSelection()!.collapse(t.e.firstChild, t.e.textContent!.length);
  });
  addEventListener("resize", () => { stands.clear(); place(); });
  root.addEventListener("scroll", place, true);
  return {
    found: all.length,
    // Words that were typed and not saved, put back after the page was loaded again, or taken back.
    put: (n: number, key: string, text: string, saved = false) => {
      const t = all.find((x) => x.n === n && x.key === key);
      if (!t || t === on) return;
      if (!stands.has(t.slide)) stands.set(t.slide, standing(t.slide, by(t.slide)));
      write(t, text);
      if (saved) t.saved = text;
    },
  };
};
