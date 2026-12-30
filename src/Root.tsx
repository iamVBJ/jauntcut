import React from "react";
import { Composition, Folder, getRemotionEnvironment } from "remotion";
import { z } from "zod";
import { Deck } from "./carousel/Deck";
import { type CarouselTopic, HEIGHT as SLIDE_HEIGHT, WIDTH as SLIDE_WIDTH } from "./carousel/schema";
import type { Part } from "./measure";
import { Reel } from "./Reel";
import { reelSchema } from "./schema";
import { StoryReel, storyFrames, type StoryTopic, voiceOf } from "./story/StoryReel";
import { FPS, HEIGHT, WIDTH, totalFrames } from "./lib";

// One composition per post it is given: every one of topics/ for the studio (index.ts), and only the one
// asked for when a picture or video is drawn (scripts/bundle.ts). Add topics with `npm run new <slug>`.
export const rootOf = ({ topics, stories, carousels }: { topics: { slug: string }[]; stories: StoryTopic[]; carousels: CarouselTopic[] }): React.FC => {
  // One fixed component per story, so it is not remade on every render.
  // One with no lines or slides yet has no length, and would stop the drawing of every other post.
  const storyReels = stories.filter((t) => t.story.lines.length).map((t) => ({ ...t, Reel: ({ part, report, stills }: { part?: Part; report?: boolean; stills?: boolean }) => <StoryReel topic={t} part={part} report={report} stills={stills} /> }));
  // One composition per carousel, a frame a slide. Named apart, as a place may have a video too.
  const decks = carousels.filter((t) => t.carousel.slides.length).map((t) => ({ ...t, Deck: ({ part }: { part?: Part }) => <Deck topic={t} part={part} /> }));

  return () => (
    <>
    <Folder name="Stories">
      {storyReels.map((t) => (
        <Composition key={t.story.slug} id={t.story.slug} component={t.Reel} fps={FPS} width={WIDTH} height={HEIGHT} durationInFrames={storyFrames(voiceOf(t).lines)} defaultProps={{ part: undefined, report: false, stills: false }} />
      ))}
    </Folder>
    <Folder name="Carousels">
      {decks.map((t) => (
        <Composition key={t.carousel.slug} id={`${t.carousel.slug}-carousel`} component={t.Deck} fps={1} width={SLIDE_WIDTH} height={SLIDE_HEIGHT} durationInFrames={t.carousel.slides.length} defaultProps={{ part: undefined }} />
      ))}
    </Folder>
    <Folder name="Reels">
      {topics.map((t) => {
        const parsed = reelSchema.safeParse(t);
        if (!parsed.success) {
          // A topic that isn't filled in yet shouldn't take the others down. Said in the
          // Studio only: a render loads this file for every frame and tab, so it repeated
          // dozens of times there, and `npm run check` already fails that topic by name.
          if (getRemotionEnvironment().isStudio) console.warn(`Skipping topic ${t.slug}: ${z.prettifyError(parsed.error)}`);
          return null;
        }
        const props = parsed.data;
        return (
          <Composition
            key={props.slug}
            id={props.slug}
            component={Reel}
            schema={reelSchema}
            defaultProps={props}
            fps={FPS}
            width={WIDTH}
            height={HEIGHT}
            durationInFrames={totalFrames(props)}
            calculateMetadata={({ props: p }) => ({ durationInFrames: totalFrames(reelSchema.parse(p)) })}
          />
        );
      })}
    </Folder>
    </>
  );
};
