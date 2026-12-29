import type { HandPost } from "../../scripts/post-rules";

// The words that go under the video. `npm run pack <name>` needs the caption.
// To have it sent for you it also needs a time and your accounts. The guide is docs/posting.md.
export const post: HandPost = {
  caption: "", // hashtags included, 5 at most in the app
  // paidVoiceSince: "2027-01-05", // a narrated video: the day your paid voice plan started
  // goodUntil: "2027-01-12", // news: the last day it may go out, before it is old
  // youtube: { title: "The wave with no earthquake", category: "education" }, // or "travel": only if it goes there too
};
