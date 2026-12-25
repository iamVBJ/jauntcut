import React from "react";
import { Composition, Folder, getRemotionEnvironment } from "remotion";
import { z } from "zod";
import { Deck } from "./carousel/Deck";
import { HEIGHT as SLIDE_HEIGHT, WIDTH as SLIDE_WIDTH } from "./carousel/schema";
import { Reel } from "./Reel";
import { reelSchema } from "./schema";
import { StoryReel, storyFrames, voiceOf } from "./story/StoryReel";
import { carousels, stories, topics } from "./topics.generated";
import { FPS, HEIGHT, WIDTH, totalFrames } from "./lib";

// One composition per folder in topics/. Add topics with `npm run new <slug>`.
// One fixed component per story, so it is not remade on every render.
const storyReels = stories.map((t) => ({ ...t, Reel: ({ bare, report, stills }: { bare?: boolean; report?: boolean; stills?: boolean }) => <StoryReel topic={t} bare={bare} report={report} stills={stills} /> }));
// One composition per carousel, a frame a slide. Named apart, as a place may have a video too.
const decks = carousels.map((t) => ({ ...t, Deck: ({ bare }: { bare?: boolean }) => <Deck topic={t} bare={bare} /> }));

export const RemotionRoot: React.FC = () => (
  <>
  <Folder name="Stories">
    {storyReels.map((t) => (
      <Composition key={t.story.slug} id={t.story.slug} component={t.Reel} fps={FPS} width={WIDTH} height={HEIGHT} durationInFrames={storyFrames(voiceOf(t).lines)} defaultProps={{ bare: false, report: false, stills: false }} />
    ))}
  </Folder>
  <Folder name="Carousels">
    {decks.map((t) => (
      <Composition key={t.carousel.slug} id={`${t.carousel.slug}-carousel`} component={t.Deck} fps={1} width={SLIDE_WIDTH} height={SLIDE_HEIGHT} durationInFrames={t.carousel.slides.length} defaultProps={{ bare: false }} />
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
