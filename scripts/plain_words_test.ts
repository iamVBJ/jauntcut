// What the checks really say, and what is shown of it. Every line here comes from the check itself, so one that is
// worded anew shows up as a failure and does not reach the screen unnoticed.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Carousel, Slide } from "../src/carousel/schema";
import type { DrawnText } from "../src/carousel/words";
import type { Story } from "../src/story/schema";
import { altProblems, LONGEST_ALT, tooLong } from "./alts";
import { checkCarousel, slideProblems } from "./carousel-rules";
import { inFull, inOneLine, plainProblem } from "./plain-words";
import { checkScript } from "./script-rules";
import { POSSIBLE } from "./styles";
import { cueProblems } from "./wizard/words-shape";

const TODAY = "2026-12-25", A = "https://example.org/a";
// Each raw line has to be among what the check found, word for word, and is then shown as the second.
const shows = (found: string[], ...pairs: [raw: string, shown: string][]) => {
  for (const [raw, shown] of pairs) {
    assert.ok(found.includes(raw), `the check does not say this any more: ${raw}\nIt says:\n${found.join("\n")}`);
    assert.equal(plainProblem(raw), shown);
  }
};
const story = (change: Partial<Story>): Story => ({ slug: "x", title: "X", lines: [{ caption: "The sea came in." }], sources: [], questions: [], ...change }) as Story;
const slide = (kind: Slide["kind"], change: Partial<Slide> = {}): Slide => ({ kind, alt: "a coast", words: { title: "A slow coast" }, ...change });
const carousel = (change: Partial<Carousel>): Carousel => ({ slug: "x", title: "X", type: "itinerary", caption: "The coast.", facts: [], slides: [slide("cover"), slide("summary")], ...change });
const wrong = (change: Partial<Carousel>) => checkCarousel(carousel(change), TODAY).problems;

test("what the check of a script finds is shown in plain words", () => {
  const long = "word ".repeat(310).trim();
  shows(checkScript(story({ lines: [{ caption: long }] }), TODAY).problems, [`310 spoken words, about ${checkScript(story({ lines: [{ caption: long }] }), TODAY).seconds} s, needs 75 to 120`, `the text takes about ${checkScript(story({ lines: [{ caption: long }] }), TODAY).seconds} seconds to speak. It has to be 75 to 120 seconds`],
    ["the first line is 310 words, 12 at most", "the first line is too long: 310 words, and the limit is 12"]);
  shows(checkScript(story({ seconds: [5, 900] }), TODAY).problems, [`its style asks for 5 to 900 s, and ${POSSIBLE.join(" to ")} are possible`, `the style asks for 5 to 900 seconds, but only ${POSSIBLE.join(" to ")} are possible`]);
  shows(checkScript(story({
    lines: [{ caption: "The sea came in." }, { caption: "It took 13 houses." }],
    questions: [{ ask: "Why?", leftOpen: " " }, { ask: "Who?", answer: "nobody knows" }, { ask: "What?", answer: "The sea came in." }, { ask: "Where?", answer: "sea came" }],
    sources: [{ claim: "c", url: A, backs: ["at midnight"], checked: TODAY }],
  }), TODAY).problems,
  ['"Why?" has no answer and no reason for leaving it open', "the viewer question “Why?” has no answer, and no reason why it is left open"],
  ['"Who?" points to "nobody knows", which the script does not say', "the answer to “Who?” should be “nobody knows”, but the text does not say that"],
  ['"Where?" and "What?" point to the same words', "the same sentence answers both “Where?” and “What?”"],
  ["1 viewer questions answered, needs 5", "the text answers only 1 viewer question. It needs at least 5"],
  ['a source backs "at midnight", which the script does not say', "a source belongs to “at midnight”, but the text does not say that"],
  ['line 2 gives a number without a source: "It took 13 houses."', "line 2 has a number without a source: “It took 13 houses.”"]);
});

test("what the check of a carousel finds is shown in plain words", () => {
  shows(wrong({ slides: Array.from({ length: 24 }, (_, i) => slide(i ? "summary" : "cover")) }), ["24 slides, 20 at most", "there are 24 slides. The limit is 20"],
    ["an itinerary needs a route slide", "a trip needs a slide with the route"], ["an itinerary needs a day slide", "a trip needs a slide for each day"]);
  shows(wrong({ type: "tips", slides: [slide("cover"), slide("tip"), slide("tip"), slide("summary")] }), ["2 tips, needs 3", "there are only 2 tips. It needs at least 3"]);
  shows(wrong({ type: "tips", slides: [slide("cover"), slide("tip"), slide("summary")] }), ["1 tips, needs 3", "there is only 1 tip. It needs at least 3"]);
  shows(checkScript(story({}), TODAY).problems, ["0 viewer questions answered, needs 5", "the text answers no viewer question yet. It needs at least 5"]);
  shows(wrong({ slides: [slide("cover"), slide("visa", { alt: " " }), slide("summary", { alt: "a".repeat(1200) })] }),
    ["slide 2: no description of the picture", "slide 2: the picture description is missing"], ["slide 3: the description is 1200 letters, 1000 at most", "slide 3: the picture description has 1200 characters. The limit is 1000"],
    ["slide 2: does not say whose passport the visa rules are for", "slide 2: say which passport the visa rules are for"]);
  shows(wrong({ caption: " " }), ["no caption", "no caption is written yet"]);
  shows(wrong({ caption: "a".repeat(2300) }), ["the caption is 2300 letters, 2200 at most", "the caption is too long: 2300 characters, and the limit is 2200"]);
  shows(wrong({ caption: Array.from({ length: 35 }, (_, i) => `#tag${i}`).join(" ") }), ["the caption has 35 hashtags, 30 at most", "the caption has 35 hashtags. The limit is 30"]);
  shows(wrong({ slides: [slide("cover"), slide("tip", { words: { title: "It takes 40 minutes" } }), slide("summary")], caption: "It takes 50 minutes.", own: ["about 3 stops", "visa costs 20 dollars"], facts: [{ url: A, checked: TODAY, backs: ["said by nobody"] }] }),
    ['slide 2: "It takes 40 minutes" has no source for every number in it', "slide 2: “It takes 40 minutes” has a number without a source"],
    ['the caption: "It takes 50 minutes." has no source for every number in it', "the caption: “It takes 50 minutes.” has a number without a source"],
    ['a source backs "said by nobody", which is said nowhere', "a source belongs to “said by nobody”, but the text does not say that"],
    ['own words "about 3 stops" are said nowhere', "“about 3 stops” is marked as our own number, but the post does not say it"],
    ['own words "visa costs 20 dollars" are a price or visa rule: they need a source', "“visa costs 20 dollars” is a price or visa rule, so it needs a source"]);
  const over = "a".repeat(LONGEST_ALT + 1);
  shows(altProblems(carousel({}), 1, over, TODAY), [`slide 1: the description is ${over.length} letters, ${LONGEST_ALT} at most`, `slide 1: the picture description has ${over.length} characters. The limit is ${LONGEST_ALT}`]);
  shows([tooLong(2300, 2200)], ["the caption is 2300 letters with its photo credits, 2200 at most", "the caption and its photo credits have 2300 characters. The limit is 2200"]);
});

test("on its own on a page it is a whole sentence, with one full stop", () => {
  assert.equal(inFull("0 viewer questions answered, needs 5"), "The text answers no viewer question yet. It needs at least 5.");
  assert.equal(inFull('line 2 gives a number without a source: "It took 13 houses."'), "Line 2 has a number without a source: “It took 13 houses.”");
  assert.equal(inFull("Is it so?"), "Is it so?");
});

test("what is wrong with a slide as it was drawn is shown in plain words", () => {
  const at = (text: string, left: number, top: number, size = 40): DrawnText => ({ text, size, boxes: [{ left, top, right: left + 300, bottom: top + 50 }] });
  shows(slideProblems(carousel({}), 1, { texts: [at("A slow coast", 200, 500), at("only 7 left", 210, 510), at("tiny", 200, 900, 22), at("far left", 10, 700), at("in the corner", 800, 70)] }),
    ['"only 7 left" shows a number that is not in carousel.ts', "“only 7 left” shows a number that is not in the text"],
    ['"A slow coast" sits on "only 7 left"', "“A slow coast” overlaps “only 7 left”"], ['"far left" is less than 60 px from the edge', "“far left” is too close to the edge"],
    [`"in the corner" is under the app's slide counter`, "“in the corner” is hidden by the slide counter of the app"], ['"tiny" is 22 px, 30 at least', "“tiny” is too small to read"]);
});

test("a sound that has no place any more is told in plain words", () => {
  const lines = [{ caption: "The sea came, and the sea went." }, { caption: "Then it was still." }];
  shows(cueProblems(story({ lines, sound: { places: [{ play: "waves", on: "was still", until: "sea came" }], effects: [{ play: "bell", on: "at noon" }, { play: "thud", on: "the sea" }, { play: "tick", on: "sea" }] } })),
    ['the sound waves ends on "sea came", which is said before "was still"', "the sound waves would end before it starts"],
    ['the sound bell lands on "at noon", which the voice does not say', "the sound bell starts at “at noon”, but the voice does not say that"],
    ['the sound tick lands on "sea", which the voice says twice', "the sound tick starts at “sea”, but the voice says that twice"]);
});

test("a line that is not known comes back as it is, and so does one that is plain already", () => {
  for (const line of [...wrong({ slides: [slide("tip"), slide("tip")] }).filter((p) => /^the (?:first|last) slide/.test(p)), ...slideProblems(carousel({}), 1, { texts: [] }), "something else: 3 of 4", ""]) assert.equal(plainProblem(line), line);
  assert.deepEqual(wrong({ slides: [slide("tip"), slide("tip")] }).filter((p) => /^the (?:first|last) slide/.test(p)), ["the first slide is not the cover", "the last slide is not the summary"]);
  assert.deepEqual(slideProblems(carousel({}), 1, { texts: [] }), ['"A slow coast" is not on the slide']);
});

test("the pieces of a slide in one line: a dot between them, and none after a sentence that has ended", () => {
  assert.equal(inOneLine(["Take the train", "Sit on the right"]), "Take the train · Sit on the right");
  assert.equal(inOneLine(["You can miss it.", "Sri Lanka's south coast"]), "You can miss it. Sri Lanka's south coast");
  assert.equal(inOneLine(["वह शहर अब नहीं है।", "क्यों?", "देखिए"]), "वह शहर अब नहीं है। क्यों? देखिए");
  assert.equal(inOneLine([]), "");
});
