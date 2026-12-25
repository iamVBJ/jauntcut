// One carousel as a composition where each frame is one slide, so the studio steps through it and
// the export draws it a frame at a time. After drawing, the page measures every word on the slide
// and reports it on the console; scripts/carousel.ts holds that against carousel.ts.
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { type CarouselTopic, WIDTH } from "./schema";
import { checkedLine, type DrawnPhoto, type DrawnText, REPORT } from "./words";

// A piece of text is the outermost element with letters directly inside it.
const piecesIn = (root: Element): Element[] =>
  [...root.children].flatMap((el) => {
    if (["STYLE", "SCRIPT", "DEFS", "defs", "title", "desc"].includes(el.tagName)) return [];
    return [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) ? [el] : piecesIn(el);
  });
const wordsOf = (node: Node): string => (node.nodeName === "BR" ? " " : node.nodeType === Node.TEXT_NODE ? node.textContent! : [...node.childNodes].map(wordsOf).join(""));
const stretch = (m: DOMMatrix | null) => (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1);

const hasLetters = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
// Any way of writing a colour, as numbers: painted on one pixel and read back.
const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
const colourOf = (css: string): [number, number, number, number] => {
  paint.clearRect(0, 0, 1, 1);
  paint.fillStyle = "transparent"; // stays, if the colour is one it does not know
  paint.fillStyle = css;
  paint.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
};

const photosIn = (root: HTMLElement): DrawnPhoto[] => {
  const k = root.getBoundingClientRect().width / WIDTH;
  return [root, ...root.querySelectorAll("*")].flatMap((el) => {
    const box = el.getBoundingClientRect(), size = { width: box.width / k, height: box.height / k };
    if (el instanceof HTMLImageElement) return [{ src: el.currentSrc || el.src, ...size, natural: [el.naturalWidth, el.naturalHeight] as [number, number] }];
    const other = el instanceof SVGImageElement ? new URL(el.href.baseVal, location.href).href : /url\("([^"]+)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1];
    return other ? [{ src: other, ...size, natural: [0, 0] as [number, number] }] : [];
  });
};

const measure = (root: HTMLElement): DrawnText[] => {
  const frame = root.getBoundingClientRect(), k = frame.width / WIDTH; // the preview may be scaled
  return piecesIn(root).map((el) => {
    const boxesOf = (nodes: Node[]) =>
      nodes.flatMap((node) => {
        const inside = document.createRange();
        inside.selectNodeContents(node);
        return [...inside.getClientRects()]
          .filter((b) => b.width && b.height)
          .map((b) => ({ left: (b.left - frame.left) / k, top: (b.top - frame.top) / k, right: (b.right - frame.left) / k, bottom: (b.bottom - frame.top) / k }));
      });
    const boxes = boxesOf([el]);
    // The smallest letters in it count, with every scaling between them and the slide.
    const letters = [el, ...el.querySelectorAll("*")].filter(hasLetters);
    const sizeOf = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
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
      size: Math.min(...letters.map(sizeOf)) * scale,
      inks: letters.map((e) => {
        const style = getComputedStyle(e), [r, g, b, a] = colourOf(e instanceof SVGElement ? style.fill : style.color);
        return { colour: [r, g, b, a * seen * (e === el ? 1 : Number(style.opacity))] as [number, number, number, number], size: sizeOf(e) * scale, boxes: boxesOf([...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE)) };
      }),
      loose: Boolean(el.closest("[data-loose]")),
      hidden: !boxes.length || seen < 0.3 || getComputedStyle(el).visibility !== "visible",
    };
  });
};

// `bare` draws the slide with its letters left out, to see what is behind them.
export const Deck: React.FC<{ topic: CarouselTopic; bare?: boolean }> = ({ topic: { carousel, Slide }, bare }) => {
  const n = useCurrentFrame() + 1;
  const slide = carousel.slides[n - 1];
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const wait = delayRender(`measuring slide ${n}`);
    let gone = false;
    const look = () => {
      if (gone || !ref.current) return;
      if (!ref.current.getBoundingClientRect().width) return void requestAnimationFrame(look); // not laid out yet
      // A photo is given its file after the slide is drawn. One that fails is complete too, with no size.
      if ([...ref.current.querySelectorAll("img")].some((img) => !img.currentSrc || !img.complete)) return void requestAnimationFrame(look);
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      setTimeout(console.debug, 0, REPORT + JSON.stringify({ n, texts: measure(ref.current), photos: photosIn(ref.current) }));
      setTimeout(() => continueRender(wait), 0);
    };
    document.fonts.ready.then(look);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, [n]);
  return (
    <AbsoluteFill ref={ref} data-deck style={{ overflow: "hidden" }}>
      {bare && <style>{"[data-deck] * { color: transparent !important; } [data-deck] text, [data-deck] text * { fill: transparent !important; }"}</style>}
      <Slide key={n} slide={slide} n={n} checked={checkedLine(carousel, slide)} />
    </AbsoluteFill>
  );
};
