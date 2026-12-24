import type { Box } from "./geo";
import type { StoryLine } from "./timing";

// A narrated story: the words, who says them, and where every claim comes from.
export type Story = {
  slug: string;
  title: string;
  voice: { id: string; name: string };
  map: Box; // the part of the world the story needs, with room to spare
  lines: StoryLine[];
  sources: { claim: string; url: string }[];
};
