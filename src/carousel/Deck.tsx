// One carousel as a composition where each frame is one slide, so the studio steps through it and
// the export draws it a frame at a time. After drawing, the page measures every word on the slide
// and reports it on the console; scripts/carousel.ts holds that against carousel.ts.
import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame } from "remotion";
import { letterProblems, useDevanagari } from "../devanagari";
import { drawPart, type Part, PARTS, photosIn, photosWaiting, textsIn } from "../measure";
import { artsOf, type CarouselTopic, WIDTH } from "./schema";
import { checkedLine, REPORT } from "./words";
// `part` draws only the letters of a slide, or all but them, to measure whether they can be read.
export const Deck: React.FC<{ topic: CarouselTopic; part?: Part }> = ({ topic: { carousel, Slide }, part }) => {
  const n = useCurrentFrame() + 1;
  const slide = carousel.slides[n - 1];
  const ref = useRef<HTMLDivElement>(null);
  const letters = useDevanagari(carousel.language), loading = carousel.language && !letters;
  useLayoutEffect(() => {
    if (loading) return; // nothing is drawn yet
    const wait = delayRender(`measuring slide ${n}`);
    let gone = false;
    const look = () => {
      if (gone || !ref.current) return;
      if (!ref.current.getBoundingClientRect().width) return void requestAnimationFrame(look); // not laid out yet
      if (photosWaiting(ref.current)) return void requestAnimationFrame(look);
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      setTimeout(console.debug, 0, REPORT + JSON.stringify({ n, texts: textsIn(ref.current, WIDTH), photos: photosIn(ref.current, WIDTH), letters: letters && letterProblems(ref.current, letters) }));
      drawPart(ref.current, part);
      setTimeout(() => continueRender(wait), 0);
    };
    document.fonts.ready.then(look);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, [n, part, letters, loading]);
  if (loading) return null;
  return (
    <AbsoluteFill ref={ref} lang={carousel.language} style={{ overflow: "hidden" }}>
      {part && <style>{PARTS}</style>}
      <Slide key={n} slide={slide} n={artsOf(carousel.slides)[n - 1]} checked={checkedLine(carousel, slide)} />
    </AbsoluteFill>
  );
};
