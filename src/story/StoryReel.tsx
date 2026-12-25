import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, Sequence, staticFile, useCurrentFrame } from "remotion";
import { FPS, WIDTH } from "../lib";
import { photosIn, photosWaiting, textsIn } from "../measure";
import { type Photo, photoProblems } from "../photos";
import { Photos } from "./kit";
import type { Story } from "./schema";
import { isFresh } from "./sound";
import { type Alignment, cueTime, type LineTime, sceneLines } from "./timing";

// One narrated story: its own scenes, each holding one spoken line or several, cut to the voice.
// `cue(words)` is the frame, counted from the scene's start, where the voice says them.
export type SceneLine = { caption: string; from: number; frames: number }; // from: counted from the scene's start
export type SceneProps = { scene: number; lines: SceneLine[]; cue: (words: string) => number };
export type StoryTopic = { story: Story; voice: { lines: LineTime[]; alignment: Alignment }; mix?: unknown; photos?: Record<string, Photo>; Scene: React.FC<SceneProps> };

const TAIL = 0.6; // seconds the last scene holds after the last word
const frame = (s: number) => Math.round(s * FPS);
// A line starts when it is spoken; the first starts with the video.
export const lineStarts = (lines: LineTime[]) => lines.map((l, i) => (i ? frame(l.from) : 0));
export const storyFrames = (lines: LineTime[]) => frame(lines[lines.length - 1].to + TAIL);

// Stops the drawing at a picture with no licence on file, or one drawn larger than it is. With
// `report` it also says on the console what this frame shows, for `npm run frames` to check.
export const REPORT = "story frame measured ";
const Watch: React.FC<{ slug: string; onFile: Record<string, Photo>; report?: boolean }> = ({ slug, onFile, report }) => {
  const f = useCurrentFrame(), ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const wait = delayRender(`looking for pictures in frame ${f}`);
    let gone = false;
    const look = () => {
      if (gone) return;
      const root = ref.current?.closest<HTMLElement>("[data-story]");
      if (!root?.getBoundingClientRect().width || photosWaiting(root)) return void requestAnimationFrame(look);
      const photos = photosIn(root, WIDTH), { problems, used } = photoProblems(slug, photos, onFile);
      if (problems.length) cancelRender(new Error(problems.join("; ")));
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      if (report) setTimeout(console.debug, 0, REPORT + JSON.stringify({ f, texts: textsIn(root, WIDTH), photos: used }));
      setTimeout(() => continueRender(wait), 0);
    };
    document.fonts.ready.then(look);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, [f, slug, onFile, report]);
  return <span ref={ref} />;
};
// Leaves the letters out and keeps the edge drawn round them, which is part of what they stand on.
const BARE = `[data-story] *:not([data-halo], [data-halo] *) { color: transparent !important; -webkit-text-stroke-color: transparent !important; }
[data-story] text:not([data-halo]), [data-story] text:not([data-halo]) * { fill: transparent !important; stroke: transparent !important; }`;
const NONE: Record<string, Photo> = {};

export const StoryReel: React.FC<{ topic: StoryTopic; bare?: boolean; report?: boolean }> = ({ topic: { story, voice, mix, photos = NONE, Scene }, bare, report }) => {
  if (story.sound && !isFresh(mix, story.sound, voice.lines)) throw new Error(`the music and effects are not mixed for this story as it is now: npm run sound ${story.slug}`);
  const starts = [...lineStarts(voice.lines), storyFrames(voice.lines)];
  return (
    <AbsoluteFill data-story>
      {bare && <style>{BARE}</style>}
      <Photos.Provider value={{ slug: story.slug, onFile: photos }}>
        {sceneLines(story.lines).map((held, scene) => {
          const from = starts[held[0]];
          const lines = held.map((i) => ({ caption: story.lines[i].caption, from: starts[i] - from, frames: starts[i + 1] - starts[i] }));
          return (
            <Sequence key={scene} from={from} durationInFrames={starts[held[held.length - 1] + 1] - from}>
              <Scene scene={scene} lines={lines} cue={(words) => frame(cueTime(story.lines, voice.alignment, held, words)) - from} />
            </Sequence>
          );
        })}
      </Photos.Provider>
      <Watch slug={story.slug} onFile={photos} report={report} />
      <Audio src={staticFile(`${story.slug}/voice.mp3`)} />
      {story.sound ? <Audio src={staticFile(`${story.slug}/bed.wav`)} /> : null}
    </AbsoluteFill>
  );
};

// In a scene of several lines, shows each line's words only while it is spoken. Inside, frame 0
// is the start of the line and the length is the line's own.
export const Lines: React.FC<{ lines: SceneLine[]; children: (line: SceneLine, i: number) => React.ReactNode }> = ({ lines, children }) => (
  <>{lines.map((l, i) => <Sequence key={i} layout="none" from={l.from} durationInFrames={l.frames}>{children(l, i)}</Sequence>)}</>
);
