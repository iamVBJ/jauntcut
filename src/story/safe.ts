import { useLayoutEffect, useRef } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";
import { HEIGHT, SAFE, WIDTH } from "../lib";

// Stops the render if words sit where the app draws its own buttons and text.
export const useSafeWords = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const wait = delayRender("measuring words");
    let gone = false;
    const measure = () => {
      const el = ref.current;
      if (gone || !el) return;
      const frame = el.closest("[data-story]")!.getBoundingClientRect();
      if (!frame.width) return void requestAnimationFrame(measure); // the page is not laid out yet
      const words = document.createRange();
      words.selectNodeContents(el);
      const b = words.getBoundingClientRect(), k = frame.width / WIDTH; // the preview may be scaled down
      const box = { left: (b.left - frame.left) / k, top: (b.top - frame.top) / k, right: (b.right - frame.left) / k, bottom: (b.bottom - frame.top) / k };
      const ok = box.left >= SAFE.left && box.top >= SAFE.top && box.right <= WIDTH - SAFE.right && box.bottom <= HEIGHT - SAFE.bottom;
      if (!ok) cancelRender(new Error(`"${el.textContent}" leaves the safe area: ${Object.entries(box).map(([s, n]) => `${s} ${Math.round(n)}`).join(", ")}`));
      continueRender(wait);
    };
    document.fonts.ready.then(measure);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, []);
  return ref;
};
