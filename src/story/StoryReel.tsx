import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, getRemotionEnvironment, Sequence, staticFile, useCurrentFrame } from "remotion";
import { letterProblems, useDevanagari } from "../devanagari";
import { FPS, WIDTH } from "../lib";
import { drawPart, type Part, PARTS, photosIn, photosWaiting, textsIn } from "../measure";
import { type Photo, photoProblems } from "../photos";
import { videoProblem } from "./draft";
import type { Borders } from "./borders";
import { Photos } from "./kit";
import type { Story } from "./schema";
import { shortCaptions } from "./short";
import { isFresh } from "./sound";
import { Playing } from "./steady";
import { cueTime, type LineTime, sceneLines, type Voice, voiceFor } from "./timing";

// One narrated story: its own scenes, each holding one spoken line or several, cut to the voice.
// `cue(words)` is the frame, counted from the scene's start, where the voice says them.
export type SceneLine = { caption: string; from: number; frames: number }; // from: counted from the scene's start
export type SceneProps = { scene: number; lines: SceneLine[]; cue: (words: string) => number };
export type StoryTopic = { story: Story; voice?: Voice; mix?: unknown; photos?: Record<string, Photo>; borders?: Borders; Scene: React.FC<SceneProps> };

// Its recording, or estimated times until there is one. Worked out once: every frame asks.
type Spoken = Pick<StoryTopic, "story" | "voice">; // a script has a story without its Scene
const voices = new WeakMap<Spoken, ReturnType<typeof voiceFor>>();
export const voiceOf = (t: Spoken) => {
  const v = voices.get(t) ?? voiceFor(t.story.lines, t.voice, t.story.language);
  voices.set(t, v);
  return v;
};

const TAIL = 0.6; // seconds the last scene holds after the last word
const frame = (s: number) => Math.round(s * FPS);
// A line starts when it is spoken; the first starts with the video.
export const lineStarts = (lines: LineTime[]) => lines.map((l, i) => (i ? frame(l.from) : 0));
export const storyFrames = (lines: LineTime[]) => frame(lines[lines.length - 1].to + TAIL);

// Stops the drawing at a picture with no licence on file, or one drawn larger than it is. With
// `report` it also says on the console what this frame shows, for `npm run frames` to check.
export const REPORT = "story frame measured ";
const Watch: React.FC<{ slug: string; onFile: Record<string, Photo>; part?: Part; report?: boolean; letters?: Set<string> }> = ({ slug, onFile, part, report, letters }) => {
  const f = useCurrentFrame(), ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const wait = delayRender(`looking for pictures in frame ${f}`);
    let gone = false;
    const look = () => {
      if (gone) return;
      const root = ref.current?.closest<HTMLElement>("[data-story]");
      if (!root?.getBoundingClientRect().width || photosWaiting(root)) return void requestAnimationFrame(look);
      const photos = photosIn(root, WIDTH), { problems, used } = photoProblems(slug, photos, onFile);
      if (letters) problems.push(...letterProblems(root, letters));
      if (problems.length) cancelRender(new Error(problems.join("; ")));
      // Sent from a timer: with no code of ours on the stack, the renderer passes it on without printing it.
      if (report) setTimeout(console.debug, 0, REPORT + JSON.stringify({ f, texts: textsIn(root, WIDTH), photos: used }));
      drawPart(root, part);
      setTimeout(() => continueRender(wait), 0);
    };
    document.fonts.ready.then(look);
    return () => {
      gone = true;
      continueRender(wait);
    };
  }, [f, slug, onFile, part, report, letters]);
  return <span ref={ref} />;
};
const NONE: Record<string, Photo> = {};

// `stills` is for `npm run frames` alone: only it may draw a story that has no voice yet. `part` draws only
// the letters, or all but them, for it to measure.
export const StoryReel: React.FC<{ topic: StoryTopic; part?: Part; report?: boolean; stills?: boolean }> = ({ topic, part, report, stills = false }) => {
  const { story, mix, photos = NONE, Scene } = topic, voice = voiceOf(topic);
  const { isRendering, isStudio } = getRemotionEnvironment();
  const problem = videoProblem(story.slug, voice.estimated, { isRendering, stills });
  if (problem) throw new Error(problem);
  if (story.sound && !voice.estimated && !isFresh(mix, story.sound, voice.lines)) throw new Error(`the music and effects are not mixed for this story as it is now: npm run sound ${story.slug}`);
  const letters = useDevanagari(story.language);
  if (story.language && !letters) return null; // still loading: nothing is drawn, or judged, without them
  const starts = [...lineStarts(voice.lines), storyFrames(voice.lines)], scenes = sceneLines(story.lines), sceneStarts = [...scenes.map((held) => starts[held[0]]), starts.at(-1)!];
  return (
    <AbsoluteFill data-story lang={story.language}>
      {part && <style>{PARTS}</style>}
      <Photos.Provider value={{ slug: story.slug, onFile: photos }}>
        {scenes.map((held, scene) => {
          const from = starts[held[0]];
          const lines = held.map((i) => ({ caption: story.lines[i].caption, from: starts[i] - from, frames: starts[i + 1] - starts[i] }));
          return (
            <Sequence key={scene} from={from} durationInFrames={starts[held[held.length - 1] + 1] - from}>
              <Playing.Provider value={{ series: story.series, starts: sceneStarts, from, short: () => shortCaptions(story.lines, voice.alignment, held, starts, story.language) }}>
                <Scene scene={scene} lines={lines} cue={(words) => frame(cueTime(story.lines, voice.alignment, held, words)) - from} />
              </Playing.Provider>
            </Sequence>
          );
        })}
      </Photos.Provider>
      <Watch slug={story.slug} onFile={photos} part={part} report={report} letters={letters} />
      {!voice.estimated && <Audio src={staticFile(`${story.slug}/voice.mp3`)} />}
      {!voice.estimated && story.sound ? <Audio src={staticFile(`${story.slug}/bed.wav`)} /> : null}
      {voice.estimated && isStudio && <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: 24, background: "#000", color: "#fff", font: "36px system-ui", textAlign: "center" }}>Silent, with estimated times: {voice.estimated}</div>}
    </AbsoluteFill>
  );
};

// In a scene of several lines, shows each line's words only while it is spoken. Inside, frame 0
// is the start of the line and the length is the line's own.
export const Lines: React.FC<{ lines: SceneLine[]; children: (line: SceneLine, i: number) => React.ReactNode }> = ({ lines, children }) => (
  <>{lines.map((l, i) => <Sequence key={i} layout="none" from={l.from} durationInFrames={l.frames}>{children(l, i)}</Sequence>)}</>
);
