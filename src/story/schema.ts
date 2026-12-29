import type { Language } from "../language";
import type { Box } from "./geo";
import type { StorySound } from "./sound";
import type { StoryLine } from "./timing";

// What a viewer will ask, and the words of the script that answer it. One left open says why.
export type Question = { ask: string; answer: string } | { ask: string; leftOpen: string };
// `backs`: the words of the script a source stands behind. `shows`: words with a number that are only
// drawn, not said, like the years on a timeline. Without either, a source for the picture.
export type Source = { claim: string; url: string; backs?: string[]; shows?: string[] };

// A narrated story: the words, who says them, and where every claim comes from.
export type Story = {
  slug: string;
  title: string;
  language?: Language; // English if not given
  voice: { id: string; name: string };
  map?: Box; // the part of the world the story needs, with room to spare; none if no scene draws a map
  lines: StoryLine[];
  questions?: Question[]; // the script check needs them; stories recorded before it have none
  sources: Source[];
  sound?: StorySound; // music and effects under the voice
};
