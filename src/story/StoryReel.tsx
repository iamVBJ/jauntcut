import React from "react";
import { AbsoluteFill, Audio, Sequence, staticFile } from "remotion";
import { FPS } from "../lib";
import type { Story } from "./schema";
import { type Alignment, type LineTime, phraseTime } from "./timing";

// One narrated story: its own scenes, one per spoken line, cut to the voice.
// `cue(words)` is the frame, counted from the scene's start, where the voice says them.
export type SceneProps = { line: number; cue: (words: string) => number };
export type StoryTopic = { story: Story; voice: { lines: LineTime[]; alignment: Alignment }; Scene: React.FC<SceneProps> };

const TAIL = 0.6; // seconds the last scene holds after the last word
const frame = (s: number) => Math.round(s * FPS);
// A scene starts when its line does; the first starts with the video.
export const sceneStarts = (lines: LineTime[]) => lines.map((l, i) => (i ? frame(l.from) : 0));
export const storyFrames = (lines: LineTime[]) => frame(lines[lines.length - 1].to + TAIL);

export const StoryReel: React.FC<{ topic: StoryTopic }> = ({ topic: { story, voice, Scene } }) => {
  const starts = sceneStarts(voice.lines);
  const end = storyFrames(voice.lines);
  return (
    <AbsoluteFill data-story>
      {starts.map((from, i) => (
        <Sequence key={i} from={from} durationInFrames={(starts[i + 1] ?? end) - from}><Scene line={i} cue={(words) => frame(phraseTime(story.lines, voice.alignment, i, words)) - from} /></Sequence>
      ))}
      <Audio src={staticFile(`${story.slug}/voice.mp3`)} />
    </AbsoluteFill>
  );
};
