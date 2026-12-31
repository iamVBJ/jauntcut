# Styles, part 1: the parts to draw with

**Goal:** country borders, short captions, a steady series frame and paper pieces, ready for any story to use.

**How:** pure maths in small files of their own, tested without a browser. Drawing parts beside the kit that take all their
colours and type from the story. Checks where `npm run frames` already checks.

**Design:** [styles-plan.md](styles-plan.md), "The gaps to close first" and "Order of work", part 1.

## Rules for every task

- The two lost wave stories that have a design draw as before.
- No part has a look of its own. No new package. Nothing under `scripts/wizard/` or `src/carousel/` changes: other work is there.
- Words stay between 250 and 1520 px from the top, 90 px from the left and 150 px from the right.
- No existing check is loosened. What can't be checked is named and counted.
- Only stills are drawn, never a video. Nothing is committed until asked.

## What could go wrong, and the test that holds it

1. A country is spelled another way ("Burma"): refused, with the names that come close. Task 1.
2. The story asks for other countries, or another box, than were cut: refused until cut again. Task 1.
3. A map draws China and not India, so a disputed area lies outside the drawn country but on its edge: still listed. Task 1.
4. The voice says a word another way than it is written ("1700", "seventeen hundred"): the caption still comes on time. Task 2.
5. One word alone, or words said very fast: never on screen for less than half a second, as the check would miss them. Task 2.

## Task 1: country borders

**Files:** create `src/story/borders.ts`, `scripts/borders_test.ts`. Change `src/story/schema.ts`, `src/story/StoryReel.tsx`
(type only), `scripts/map.ts`, `scripts/frames.ts`, `scripts/topic-list.ts`, `scripts/topic-files.ts`, `scripts/next-step.ts`,
`scripts/post-files.ts`, `package.json` (`story-test`).

**Gives:**

```ts
// Story
borders?: { countries: string[]; about?: string[] } // about: disputed places the story is about, though the script doesn't name them
// borders.ts
type Disputed = { name: string; names: string[]; note: string; rings: Point[][] };
type Borders = { box: Box; countries: Record<string, Point[][]>; disputed: Disputed[] };
cutBorders(countries: Feature[], disputed: Feature[], wanted: string[], box: Box): Borders
shapesOf(b: Borders): (name: string, cam: Camera) => string        // an SVG path; throws for a name that was not cut
borderCredits(b: Borders): string[]                                // the lines under the post
disputeProblems(story: Story, b: Borders | undefined, drawn: string[][]): string[] // drawn: the words on screen, by line
```

- A place counts as disputed if its type is Disputed, Indeterminate or Breakaway, or its note says "claimed". It is listed if it
  is in the box and touches a drawn country: a point of it lies inside that country, or is a point of its edge.
- `npm run map` writes `topics/<slug>/borders.json` when the story has `borders`, from `.cache/borders/`. A missing source is named
  with its address. `map.json` stays as it is.
- The story is about a place if `about` has it, or the script or title says one of its names. "Jammu and Kashmir" is also named by
  "Kashmir". Then some line must draw its name and, in the same line, a word for disputed: disputed, contested, claimed, "no man's
  land"; in Hindi and Marathi विवादित or वादग्रस्त.
- Credits: `Map: Natural Earth. Borders follow India's official view.` and, if there are any, `Disputed, on this map: A, B.` They go
  in `credits.txt`, and `post-files.ts` asks for them in the caption as it does for photos.

**Tests:** `cuts only the countries asked for`, `an unknown country is refused with names that come close`, `a disputed place is listed
when only its neighbour is drawn`, `one far from every drawn country is not`, `a place that is leased or patrolled and claimed by nobody
is not disputed`, `a story about one must say so on the picture`, `one in the background goes under the post`, `other countries or another
box than were cut are refused`, and, on the real files if they are there and named as not checked if not, `India's map lists Aksai Chin
and Arunachal Pradesh`.

## Task 2: short captions

**Files:** create `src/story/short.ts`, `src/story/steady.tsx`, `scripts/short_test.ts`. Change `src/story/StoryReel.tsx`.

**Gives:**

```ts
type Short = { words: string; from: number; frames: number }; // from: counted from the scene's start
shortCaptions(lines: StoryLine[], voice: Voice, held: number[], starts: number[]): Short[]
// steady.tsx, a file beside the kit: the wizard offers designs all that is in kit.tsx, and these wait for part 2
<ShortWords y={1300} look={...} keys={["thin strip"]} keyLook={{ color }} halo={edge} />
```

- Two to four words, cut at commas and full stops first, never across two lines. One word stands alone only if its line is one word.
- A piece starts when its first word is said. Words the voice says another way are placed by their order between the words that match.
- Each stays until the next, and the last until its line ends. One under half a second joins its neighbour. If that would make more
  than four words, the later one starts later.
- Pieces change at once, without fading, so that each is measured. A key phrase the captions don't have stops the drawing.

**Tests:** `two to four words each, and all of them in order`, `a pause in the sentence is where it is cut`, `each starts as its first
word is spoken`, `"1700" comes when "seventeen hundred" is said`, `none is shown for less than half a second`, `the three real recordings
keep every word` (counts what it read).

## Task 3: the steady frame

**Files:** create `src/story/series.ts`. Change `src/story/schema.ts`, `src/story/StoryReel.tsx`, `src/story/steady.tsx`, `scripts/script-rules.ts`. Test in `scripts/short_test.ts`.

**Gives:** `Story.series?: { name: string; number: number }`, `seriesText(s) -> "Case files · 4"`,
`<SeriesFrame look={type} line={{ done, rest, height }} note? />`.

- The name stands at the top, just inside the safe edge. The progress line stands just inside the lower one, one piece for each scene, as long as the scene
  lasts. `note` stands right of the name. None of these can be moved, so they are the same in every scene.
- The number is no claim: `onlyDrawn` lets past exactly `seriesText`, and nothing that only contains it.

**Tests:** `the number of the series needs no source`, `the same number in other words still does`, `the pieces of the line add up to
the whole and fill in time`.

## Task 4: paper pieces

**Files:** create `src/story/paper.tsx`, `src/story/torn.ts`, tests in `scripts/paper_test.ts`.

**Gives:** `<Strip>` torn paper with words, `<Eyes>`, `<Bubble>`, `<Hand>`, `<DateCard>`. Each takes its colours and type; `share` brings it
in. `torn(w, h, seed, rough) -> XY[]` is the ragged edge.

- The edge is the same in every frame, and never eats into the paper by more than `rough`. Eyes look at a point, and never past the
  rim. A bubble's tip reaches the point it was given.
- Words go through the kit, so they are measured like all others.

## Task 5: seen working

- Draw both rough samples again as real stories, three lines each, with `npm run frames`. All checks pass, or the failure is shown.
- Compare the lost wave stills with those taken before task 1.
- `npm run typecheck`, `npm run story-test`, `npm run topic-test`, `npm run posting-test`.
- Add the parts to the kit table in `docs/blueprint.md`, and the borders to its Map row.
- A fresh reader goes through the whole change.
