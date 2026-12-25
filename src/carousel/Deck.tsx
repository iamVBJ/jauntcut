// One carousel as a composition where each frame is one slide, so the studio steps through it and
// the export draws it a frame at a time. After drawing, the page measures every word on the slide
// and reports it on the console; scripts/carousel.ts holds that against carousel.ts.
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { photosIn, photosWaiting, textsIn } from "../measure";
import { type CarouselTopic, WIDTH } from "./schema";
import { checkedLine, REPORT } from "./words";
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
      if (photosWaiting(ref.current)) return void requestAnimationFrame(look);
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      setTimeout(console.debug, 0, REPORT + JSON.stringify({ n, texts: textsIn(ref.current, WIDTH), photos: photosIn(ref.current, WIDTH) }));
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
