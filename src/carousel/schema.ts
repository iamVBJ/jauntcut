import type { Language } from "../language";
import type { Box, Point } from "../story/geo";
import type { Differ } from "../story/schema";

// A post of still slides about a place: what each one says, and where every claim comes from.
// How the slides look is in slides.tsx, next to it.
export const WIDTH = 1080;
export const HEIGHT = 1350; // 4:5, the tallest Instagram's publishing service takes
export const MOST_SLIDES = 20; // what the Instagram app takes, posting by hand. Its publishing service takes 10

export type Fact = {
  backs: string[]; // the words of the carousel this source stands behind
  url: string;
  checked: string; // the day it was last read, 2026-12-25
  lasting?: true; // does not go stale: when a fort was built, not what it costs to go in
};
export type Pin = { name: string; at: Point; known?: string }; // known: what the place is known for
// How you get to a stop from the one before it. `says` is what the slide says about it, if anything.
export type Way = { by: "walk" | "bike" | "road" | "train" | "boat" | "flight"; minutes: number; says?: string };
export type Stop = Pin & { from: string; to: string; way?: Way }; // from, to: 09:00
export type Slide = {
  kind: "cover" | "route" | "day" | "travel" | "visa" | "costs" | "tip" | "summary";
  alt?: string; // what the picture shows, for people who can't see it. With real photos it is written later: scripts/alts.ts
  words: Record<string, string>; // all the slide says, by names of your choosing
  pins?: Pin[];
  stops?: Stop[]; // of a day
  passport?: string; // whose passport a visa slide is for, as the slide says it
  art?: number; // which picture of slides.tsx it has, once slides were put in another order. None: the one of its own place
};
export type Carousel = {
  slug: string;
  title: string;
  type: "itinerary" | "tips";
  language?: Language; // English if not given
  map?: Box; // the part of the world the slides draw, if they draw one
  slides: Slide[];
  caption: string; // goes with the post, hashtags included
  facts: Fact[];
  differ?: Differ[]; // what the sources do not agree on. Empty: looked for, and found none
  own?: string[]; // words with a number that are our own plan or count, not a claim
};

// The picture each slide has, by its number in slides.tsx and in the names of its photos. Slides can change places without the design being
// written anew, and one that is taken out leaves its number unused. Numbers that are there twice say nothing, and every slide has the picture of its place.
export const artsOf = (slides: Pick<Slide, "art">[]): number[] => {
  const arts = slides.map((s, i) => s.art ?? i + 1);
  return new Set(arts).size === arts.length && arts.every((a) => Number.isInteger(a) && a >= 1 && a <= 999) ? arts : slides.map((_, i) => i + 1);
};

// `checked` has to be shown on a slide with prices or visa rules: the day they were last read.
export type SlideProps = { slide: Slide; n: number; checked?: string }; // n: of its picture
export type CarouselTopic = { carousel: Carousel; Slide: React.FC<SlideProps> };
