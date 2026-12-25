import { useLayoutEffect, useRef } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import { HEIGHT, SAFE, WIDTH } from "../lib";

type Edges = { left: number; top: number; right: number; bottom: number };
// A line of text is a fifth empty space at its top and bottom, so its box is cut to its letters.
export const collide = (a: Edges, b: Edges) => {
  const letters = ({ top, bottom }: Edges) => [top + (bottom - top) * 0.2, bottom - (bottom - top) * 0.2];
  const [p, q] = [letters(a), letters(b)];
  return a.left < b.right && b.left < a.right && p[0] < q[1] && q[0] < p[1];
};

// Stops the render if words sit where the app draws its own buttons and text, or on other words
// (it knows the ones measured here, not text a scene draws by itself; words still to be spoken
// count, as they already hold their place). Words that move or
// change are measured again whenever `changes` does. `loose` leaves them unchecked.
const measured = new Set<Element>();
const linesOf = (el: Element) => {
  const words = document.createRange();
  words.selectNodeContents(el);
  return { all: words.getBoundingClientRect(), each: [...words.getClientRects()] };
};
export const useSafeWords = <T extends Element>(changes: (string | number)[] = [], loose = false) => {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    if (loose) return;
    const wait = delayRender("measuring words");
    const el = ref.current;
    let gone = false;
    const measure = () => {
      if (gone || !el) return;
      const story = el.closest("[data-story]")!;
      const frame = story.getBoundingClientRect();
      if (!frame.width) return void requestAnimationFrame(measure); // the page is not laid out yet
      const { all: b, each } = linesOf(el), k = frame.width / WIDTH; // the preview may be scaled down
      const box = { left: (b.left - frame.left) / k, top: (b.top - frame.top) / k, right: (b.right - frame.left) / k, bottom: (b.bottom - frame.top) / k };
      const ok = box.left >= SAFE.left && box.top >= SAFE.top && box.right <= WIDTH - SAFE.right && box.bottom <= HEIGHT - SAFE.bottom;
      if (!ok) cancelRender(new Error(`"${el.textContent}" leaves the safe area: ${Object.entries(box).map(([s, n]) => `${s} ${Math.round(n)}`).join(", ")}`));
      measured.add(el);
      const under = [...measured].find((o) => o !== el && story.contains(o) && linesOf(o).each.some((q) => each.some((p) => collide(p, q))));
      if (under) cancelRender(new Error(`"${el.textContent}" sits on "${under.textContent}"`));
      continueRender(wait);
    };
    document.fonts.ready.then(measure);
    return () => {
      gone = true;
      if (el) measured.delete(el);
      continueRender(wait);
    };
  }, [...changes, loose]);
  return ref;
};
