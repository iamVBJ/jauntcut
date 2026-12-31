import type { Story } from "../../src/story/schema";

// A narrated video. Write the words here first; the picture comes later, in scenes.tsx.
// `npm run script <name>` says what is still missing. The guide is docs/blueprint.md.
export const story: Story = {
  slug: "__SLUG__",
  title: "",
  // language: "hi", // Hindi, or "mr" for Marathi: write the words in Devanagari. English without it
  voice: { id: "OZ0L6eISlOejga3XjDFt", name: "Talia" }, // any ElevenLabs voice
  map: [-180, -60, 180, 80], // west, south, east, north: narrow it to the part of the world the story needs, or take it out if there is no map
  lines: [
    // The first line is the hook. `say` is for a name or number the voice should read differently.
    // `stay: true` plays a line in the scene of the one before it.
    // { caption: "In 1700 the sea rose at midnight.", say: "In seventeen hundred, the sea rose at midnight." },
  ],
  questions: [
    // What a viewer will ask, and the words above that answer it. At least 5 answered.
    // { ask: "When was this?", answer: "In 1700" },
    // { ask: "Will it happen again?", leftOpen: "nobody can say" },
  ],
  sources: [
    // Pages you have read. `backs`: the words above that each one stands behind. Every number needs one.
    // A number that is only drawn, like a year on a timeline, goes in `shows`, as it is on the screen.
    // { claim: "What the page says", url: "https://...", backs: ["In 1700 the sea rose"], shows: ["Trees dated, 1885"] },
  ],
};
