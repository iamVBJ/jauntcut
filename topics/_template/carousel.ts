import type { Carousel } from "../../src/carousel/schema";

// Up to 10 still slides. Write the words here first; the look comes later, in slides.tsx.
// `npm run carousel <name> check` says what is still missing. The guide is docs/carousels.md.
export const carousel: Carousel = {
  slug: "__SLUG__",
  title: "",
  // language: "hi", // Hindi, or "mr" for Marathi: write the words in Devanagari. English without it
  type: "itinerary", // or "tips", which needs at least 3 tip slides
  // map: [79.8, 5.8, 81.9, 7.4], // west, south, east, north: only if the slides draw a map
  slides: [
    // The first is the cover and the last the summary. An itinerary also needs a route and a day.
    // { kind: "cover", alt: "What the picture shows", words: { title: "Three days by the sea" } },
  ],
  caption: "", // goes with the post, hashtags included
  facts: [
    // Pages you have read, and the day you read them. Every number, price and visa rule needs one.
    // { backs: ["40 minutes by train"], url: "https://...", checked: "2027-01-10" },
  ],
  own: [], // words with a number that are your own plan or count, like "Three days"
};
