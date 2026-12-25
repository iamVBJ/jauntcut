// One carousel as a composition where each frame is one slide, so the studio steps through it and
// the export draws it a frame at a time. After drawing, the page measures every word on the slide
// and reports it on the console; scripts/carousel.ts holds that against carousel.ts.
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { type CarouselTopic, WIDTH } from "./schema";
import { checkedLine, type DrawnText, REPORT } from "./words";

// A piece of text is the outermost element with letters directly inside it.
const piecesIn = (root: Element): Element[] =>
  [...root.children].flatMap((el) => {
    if (["STYLE", "SCRIPT", "DEFS", "defs", "title", "desc"].includes(el.tagName)) return [];
    return [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) ? [el] : piecesIn(el);
  });
const wordsOf = (node: Node): string => (node.nodeName === "BR" ? " " : node.nodeType === Node.TEXT_NODE ? node.textContent! : [...node.childNodes].map(wordsOf).join(""));
const stretch = (m: DOMMatrix | null) => (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1);

const measure = (root: HTMLElement): DrawnText[] => {
  const frame = root.getBoundingClientRect(), k = frame.width / WIDTH; // the preview may be scaled
  return piecesIn(root).map((el) => {
    const inside = document.createRange();
    inside.selectNodeContents(el);
    const boxes = [...inside.getClientRects()]
      .filter((b) => b.width && b.height)
      .map((b) => ({ left: (b.left - frame.left) / k, top: (b.top - frame.top) / k, right: (b.right - frame.left) / k, bottom: (b.bottom - frame.top) / k }));
    // The smallest letters in it count, with every scaling between them and the slide.
    const letters = [el, ...el.querySelectorAll("*")].filter((e) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()));
    let scale = 1, seen = 1;
    if (el instanceof SVGGraphicsElement) scale *= stretch(el.getCTM() as DOMMatrix | null);
    for (let up: Element | null = el; up && up !== root; up = up.parentElement) {
      const style = getComputedStyle(up);
      seen *= Number(style.opacity);
      if (!(up instanceof SVGElement) && style.transform !== "none") scale *= stretch(new DOMMatrix(style.transform));
    }
    return {
      text: wordsOf(el),
      boxes,
      size: Math.min(...letters.map((e) => parseFloat(getComputedStyle(e).fontSize))) * scale,
      loose: Boolean(el.closest("[data-loose]")),
      hidden: !boxes.length || seen < 0.3 || getComputedStyle(el).visibility !== "visible",
    };
  });
};

export const Deck: React.FC<{ topic: CarouselTopic }> = ({ topic: { carousel, Slide } }) => {
  const n = useCurrentFrame() + 1;
  const slide = carousel.slides[n - 1];
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const wait = delayRender(`measuring slide ${n}`);
    let gone = false;
    const look = () => {
      if (gone || !ref.current) return;
      if (!ref.current.getBoundingClientRect().width) return void requestAnimationFrame(look); // not laid out yet
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      setTimeout(console.debug, 0, REPORT + JSON.stringify({ n, texts: measure(ref.current) }));
      setTimeout(() => continueRender(wait), 0);
    };
    document.fonts.ready.then(look);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, [n]);
  return (
    <AbsoluteFill ref={ref} style={{ overflow: "hidden" }}>
      <Slide key={n} slide={slide} n={n} checked={checkedLine(carousel, slide)} />
    </AbsoluteFill>
  );
};
