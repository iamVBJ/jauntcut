// The styles that come with the tool. Two are our own, from the lost wave videos; two were learned from watching one
// video each. A new one is added below, and none of these is ever replaced.
import type { Style } from "./styles";

const THEIRS = ["Characters, a name, a mark or sayings of another channel", "Colours and lettering that together look like somebody else's videos"];
export const FIRST: { id: string; style: Style; seen?: string }[] = [ // seen: the post it was taken from
  {
    id: "sea-chart", seen: "lost-wave",
    style: {
      name: "Sea chart", says: "One thing from the subject, drawn, runs through every scene",
      holds: "One thing out of the subject itself runs through every picture, like the waves of an old chart",
      told: ["the end of the story as a riddle, in one sentence", "what happened, where and when", "the detail that does not fit", "the other half of it, somewhere else", "what each half knows and lacks", "how somebody put the two together", "what that proves", "the two halves side by side, in a line that closes it"],
      pictures: "drawn", shown: "Drawn scenes in few colours: deep teal, bark brown, pale grey, one red and one yellow. Each scene is another view, such as a map, a village, a forest or one thing up close",
      words: { size: "whole", place: "free", how: "Large, in a quiet serif. A key word may turn yellow" },
      tone: "serious", movement: "Slow. Each change lands on the word it belongs to", frame: "none", seconds: [75, 120],
      good: ["history", "places", "mysteries with a turn"], never: [], avoid: [],
    },
  },
  {
    id: "red-line", seen: "lost-wave-photos",
    style: {
      name: "Red line photos", says: "Real photos, and one red line that means something different in each",
      holds: "One red line is in every picture and changes what it means: a level, a trace, a mark for a year",
      told: ["the end of the story as a riddle, in one sentence", "what happened, where and when", "the detail that does not fit", "the other half of it, somewhere else", "what each half knows and lacks", "how somebody put the two together", "what that proves", "the two halves side by side, in a line that closes it"],
      pictures: "photos", shown: "Real photos and old prints in their own colours, some split in two. Each says what it really shows",
      words: { size: "whole", place: "free", how: "A plain sans in a medium weight, placed by the picture" },
      tone: "serious", movement: "Slow moves across the photo. The line does the acting", frame: "none", seconds: [75, 120],
      good: ["true stories with real places to show"], never: [], avoid: [],
    },
  },
  {
    id: "paper-map",
    style: {
      name: "Paper map", says: "Countries on a cut-out map act like people",
      holds: "One map that the camera never really leaves. Countries behave like people",
      told: ["an odd claim", "what the place is", "the reason everybody guesses, which is wrong", "the two real causes, one after the other", "what follows from them", "who tried to change it", "who was there first", "how it stands today", "a hint at the next one"],
      pictures: "drawn", shown: "A map of cut paper. Lands lift, lean and talk, and date cards drop in",
      words: { size: "short", place: "fixed", how: "The key word in a second colour. A strip of paper carries the headline" },
      tone: "playful", movement: "Something new every second or two: a piece lifts, a line is drawn, a hand pushes, a card drops in", frame: "none", seconds: [60, 75],
      good: ["borders", "geography", "history", "odd facts", "news that turns on a place"], never: ["deaths", "war", "disasters"], avoid: THEIRS,
    },
  },
  {
    id: "dark-diagrams",
    style: {
      name: "Dark photos and diagrams", says: "Dark, close photos that cut to a diagram where something needs explaining",
      holds: "A small steady frame: the name of the series, its number, and a line that shows how far it is",
      told: ["the strangest thing about the subject, on its best photo", "what it is and where it is found", "how it does it", "how strong, fast or large that is, beside something everybody knows", "why it became so", "what it means for us"],
      pictures: "both", shown: "Close, dark photos with one light for what the thing looks like. Diagrams in thin lines on near black for how it works, each marked as an illustration",
      words: { size: "whole", place: "fixed", how: "Short sentences near the bottom, the key words in one warm colour. A part opens with a headline of two lines" },
      tone: "serious", movement: "Slow on photos, a motion that repeats in diagrams, a number that runs up", frame: "series", seconds: [60, 90],
      good: ["animals", "science", "how things work", "space", "machines"], never: [], avoid: THEIRS,
    },
  },
];
