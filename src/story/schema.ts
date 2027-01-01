import type { Language } from "../language";
import type { Box } from "./geo";
import type { Series } from "./series";
import type { StorySound } from "./sound";
import type { StoryLine } from "./timing";

// What a viewer will ask, and the words of the script that answer it. One left open says why.
export type Question = { ask: string; answer: string } | { ask: string; leftOpen: string };
// `backs`: the words of the script a source stands behind. `shows`: words with a number that are only
// drawn, not said, like the years on a timeline. Without either, a source for the picture.
// `checked`: the day the page was last read, 2026-12-25. Scripts written before it was noted have none.
// `lasting`: does not go stale, like the year a fort was built.
export type Source = { claim: string; url: string; backs?: string[]; shows?: string[]; checked?: string; lasting?: true };
// Something the pages read do not agree on: who says what, and what our words do about it.
export type Differ = { about: string; says: { who: string; what: string; url: string }[]; does: string };

// A narrated story: the words, who says them, and where every claim comes from.
export type Story = {
  slug: string;
  title: string;
  language?: Language; // English if not given
  voice: { id: string; name: string };
  map?: Box; // the part of the world the story needs, with room to spare; none if no scene draws a map
  borders?: { countries: string[]; about?: string[] }; // countries to draw, by their usual English names. about: disputed places it is about, though the script names none
  series?: Series; // the row of posts it belongs to, and which one it is
  seconds?: [number, number]; // only in stories begun before January 2027, when a style set the length. Nothing reads it any more
  lines: StoryLine[];
  questions?: Question[]; // the script check needs them; stories recorded before it have none
  sources: Source[];
  differ?: Differ[]; // empty: looked for, and found none
  sound?: StorySound; // music and effects under the voice
};
