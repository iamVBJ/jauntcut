// Plays one post in the app, without rendering: the same components that are drawn for the video or the slides.
// It runs in a frame that is sealed off from the app (scripts/live.ts), and tells it only where it is. The app tells
// it only where to go. Nothing is measured here: the checks belong to the stills and the real video.
import { Player, type PlayerRef, Thumbnail } from "@remotion/player";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Deck } from "./carousel/Deck";
import { type CarouselTopic, HEIGHT as SLIDE_HEIGHT, WIDTH as SLIDE_WIDTH } from "./carousel/schema";
import { FPS, HEIGHT, WIDTH } from "./lib";
import { isFresh } from "./story/sound";
import { lineStarts, StoryReel, storyFrames, type StoryTopic, voiceOf } from "./story/StoryReel";

const tell = (what: object) => window.parent.postMessage({ live: what }, "*"); // to whoever holds the frame: that is only the app
const wrong = (e: unknown) => tell({ wrong: String((e as Error)?.message ?? e).slice(0, 300) });

// Where the app asks to go: a line or a slide, from 1.
const asked = (e: MessageEvent, most: number): number | undefined => {
  const go = e.source === window.parent ? (e.data as { live?: { go?: unknown } } | null)?.live?.go : undefined;
  return typeof go === "number" && Number.isInteger(go) && go >= 1 && go <= most ? go : undefined;
};

const Film: React.FC<{ topic: StoryTopic; starts: number[]; frames: number }> = ({ topic, starts, frames }) => {
  const ref = useRef<PlayerRef>(null), [played, setPlayed] = useState(false); // the space key is the player's only once it was used
  useEffect(() => {
    const p = ref.current!;
    let last = "";
    // `at` is the line or slide, from 1. Told only when it is another one, or when it starts or stops.
    const say = () => {
      const frame = p.getCurrentFrame(), next = starts.findIndex((s) => s > frame), what = { at: next < 0 ? starts.length : Math.max(1, next), playing: p.isPlaying() };
      const key = JSON.stringify(what);
      if (key !== last) tell(what);
      last = key;
    };
    const told = (e: MessageEvent) => {
      const go = asked(e, starts.length);
      if (go === undefined) return;
      p.pause();
      // Late enough in the line to have its words on: it is shown to be looked at.
      const from = starts[go - 1], till = starts[go] ?? frames;
      p.seekTo(Math.round(from + (till - from) * 0.75));
      say();
    };
    p.addEventListener("frameupdate", say);
    p.addEventListener("play", say);
    p.addEventListener("play", () => setPlayed(true));
    p.addEventListener("pause", say);
    p.addEventListener("error", (e) => wrong(e.detail.error));
    window.addEventListener("message", told);
    tell({ ready: true, count: starts.length });
    say();
  }, [starts, frames]);
  return <Player ref={ref} component={StoryReel} inputProps={{ topic }} durationInFrames={frames} fps={FPS} compositionWidth={WIDTH} compositionHeight={HEIGHT} controls clickToPlay doubleClickToFullscreen={false} allowFullscreen={false} spaceKeyToPlayOrPause={played} acknowledgeRemotionLicense style={{ width: "100%", height: "100%" }} />;
};

// Side by side, one at a time, as in the app they are posted in: swiped, scrolled, or with the arrows.
const ARROW: React.CSSProperties = { position: "absolute", top: "50%", width: 34, height: 34, marginTop: -17, borderRadius: 17, border: 0, background: "#fffffff0", color: "#111", font: "600 18px/34px system-ui", padding: 0, cursor: "pointer", boxShadow: "0 1px 5px #0006" };
const Swipe: React.FC<{ topic: CarouselTopic; count: number }> = ({ topic, count }) => {
  const track = useRef<HTMLDivElement>(null), [at, setAt] = useState(1);
  const go = (n: number, smooth = true) => track.current!.scrollTo({ left: (n - 1) * track.current!.clientWidth, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  useEffect(() => {
    const told = (e: MessageEvent) => {
      const n = asked(e, count);
      if (n !== undefined) go(n, false);
    };
    window.addEventListener("message", told);
    tell({ ready: true, count });
    return () => window.removeEventListener("message", told);
  }, [count]);
  useEffect(() => tell({ at, playing: false }), [at]);
  return (
    <div style={{ position: "relative", height: "100%" }}>
      <div ref={track} tabIndex={0} role="group" aria-label="Slides" onScroll={(e) => setAt(Math.min(count, Math.max(1, Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth) + 1)))} style={{ display: "flex", height: "100%", overflowX: "auto", overflowY: "hidden", scrollSnapType: "x mandatory", scrollbarWidth: "none", outline: "none" }}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} style={{ flex: "0 0 100%", height: "100%", scrollSnapAlign: "start", scrollSnapStop: "always" }}>
            <Thumbnail component={Deck} inputProps={{ topic }} frameToDisplay={i} durationInFrames={count} fps={1} compositionWidth={SLIDE_WIDTH} compositionHeight={SLIDE_HEIGHT} style={{ width: "100%", height: "100%" }} />
          </div>
        ))}
      </div>
      {at > 1 && <button type="button" aria-label="The slide before" onClick={() => go(at - 1)} style={{ ...ARROW, left: 10 }}>‹</button>}
      {at < count && <button type="button" aria-label="The next slide" onClick={() => go(at + 1)} style={{ ...ARROW, right: 10 }}>›</button>}
    </div>
  );
};

window.addEventListener("error", (e) => wrong(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => wrong(e.reason));
export const play = (stories: StoryTopic[], carousels: CarouselTopic[]) => {
  const [t] = stories, [c] = carousels, root = createRoot(document.getElementById("live")!);
  if (t) {
    // Sounds that are not mixed with this voice yet are left out here. The app's page says so.
    const { lines, estimated } = voiceOf(t), mixed = !t.story.sound || estimated || isFresh(t.mix, t.story.sound, lines), topic = mixed ? t : { ...t, story: { ...t.story, sound: undefined } };
    root.render(<Film topic={topic} starts={lineStarts(lines)} frames={storyFrames(lines)} />);
  } else if (c) root.render(<Swipe topic={c} count={c.carousel.slides.length} />);
  else wrong("There is no design here to play");
};
