import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { FPS } from "../lib";
import type { Story } from "./schema";
import { isFresh } from "./sound";
import { type Alignment, cueTime, type LineTime, sceneLines } from "./timing";

// One narrated story: its own scenes, each holding one spoken line or several, cut to the voice.
// `cue(words)` is the frame, counted from the scene's start, where the voice says them.
export type SceneLine = { caption: string; from: number; frames: number }; // from: counted from the scene's start
export type SceneProps = { scene: number; lines: SceneLine[]; cue: (words: string) => number };
export type StoryTopic = { story: Story; voice: { lines: LineTime[]; alignment: Alignment }; mix?: unknown; Scene: React.FC<SceneProps> };

const TAIL = 0.6; // seconds the last scene holds after the last word
const frame = (s: number) => Math.round(s * FPS);
// A line starts when it is spoken; the first starts with the video.
export const lineStarts = (lines: LineTime[]) => lines.map((l, i) => (i ? frame(l.from) : 0));
export const storyFrames = (lines: LineTime[]) => frame(lines[lines.length - 1].to + TAIL);

export const StoryReel: React.FC<{ topic: StoryTopic }> = ({ topic: { story, voice, mix, Scene } }) => {
  if (story.sound && !isFresh(mix, story.sound, voice.lines)) throw new Error(`the music and effects are not mixed for this story as it is now: npm run sound ${story.slug}`);
  const starts = [...lineStarts(voice.lines), storyFrames(voice.lines)];
  return (
    <AbsoluteFill data-story>
      {sceneLines(story.lines).map((held, scene) => {
        const from = starts[held[0]];
        const lines = held.map((i) => ({ caption: story.lines[i].caption, from: starts[i] - from, frames: starts[i + 1] - starts[i] }));
        return (
          <Sequence key={scene} from={from} durationInFrames={starts[held[held.length - 1] + 1] - from}>
            <Scene scene={scene} lines={lines} cue={(words) => frame(cueTime(story.lines, voice.alignment, held, words)) - from} />
          </Sequence>
        );
      })}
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
