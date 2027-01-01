# The collection of styles: the plan

**Goal:** a Styles page with the first four styles, and choosing one in the wizard, so that directions, words and look follow it.

**Spec:** [styles-plan.md](styles-plan.md), part 2 of its order of work. Learning from a video is part 3 and not in here.

**Starts when** the wizard's new Preview step is finished. Until then only this file is written.

**One name has moved since the design.** What it calls "the previews" is the **Directions** step today: three rough versions, one of
which is picked. The step now called **Preview** plays the finished design and has nothing to do with styles.

**How it is built:** a style is data with a fixed shape. The four built-in ones are in the code, your own and the hidden marks in the
memory. A post gets its own copy in `topics/<slug>/style.json`, and every step reads that copy, never the collection.

## What holds for every task

- Test first, then the code. Stand-ins for the assistant; no network, no cost, no rendered video.
- A post without a style behaves as today, letter for letter: same prints, same prompts, same checks.
- Checks on sources, licences, readable words and safe edges are not a style's to change.
- Length: 60 to 120 seconds if a style asks for it, else 75 to 120 (changed on 1 January 2027: 60 to 120 for every video, and no style sets it). Five answered questions in every case.
- Carousels stay drawn or photos, never both, and have no style.
- No other channel's name in the code or on the page.
- Nothing is committed unless asked.

## What could go wrong that the design does not say

1. A post was approved before this came: its approvals must still count. Task 3 pins it.
2. A style is deleted while directions made with it wait to be picked: they can still be picked, with their own copy. Task 5.
3. Two posts of one series are started at the same moment: each gets its own number. Task 4.
4. A `style.json` changed by hand into something unreadable: the page says so in plain words, and nothing goes on without it. Task 3.
5. The same series number is typed for two posts: it is allowed, and said beside the field. Task 8.

## Task 1: What a style is

**Files:** new `scripts/styles.ts`, `scripts/styles-first.ts`, `scripts/styles_test.ts`; `package.json` (`styles-test`).

**Gives:**

```ts
export const STYLE: z.ZodType<Style>; // strict: a field it does not know is refused
export type Style = {
  name: string; says: string; holds: string;
  told: string[];                       // 3 to 12 steps, in order
  pictures: "drawn" | "photos" | "both"; shown: string; // what each is used for
  words: { size: "whole" | "short"; place: "free" | "fixed"; how: string };
  tone: "serious" | "playful"; movement: string;
  frame: "none" | "series";
  seconds: [number, number];
  good: string[]; never: string[]; avoid: string[];
};
export type Kept = { id: string; style: Style; own: boolean; hidden: boolean; from?: { url?: string; by?: string; day: string } };
export const styleProblems: (given: unknown) => string[]; // plain words, all at once
export const sayStyle: (s: Style) => string;              // for the assistant
export const FIRST: { id: string; style: Style; seen?: string }[]; // seen: the post it was taken from
```

- [x] Tests: each of the four in `FIRST` has no problems; a style without `holds` (and each other field in turn) is refused by the
  field's name; `seconds` of `[45, 60]`, `[60, 130]` and `[90, 70]` are refused; a field `checks: "off"` is refused; text that speaks of
  sources, licences, credits, safe edges or whether words can be read is refused, as those are not a style's; `short` with
  `place: "free"` is refused, as short captions stand in one place; no text in `FIRST` names a channel the notes learned from.
- [x] Write both files. The four come from `out/previews/styles/styles.md`: `sea-chart` (seen `lost-wave`), `red-line`
  (seen `lost-wave-photos`), `paper-map`, `dark-diagrams`. Paper map is the only playful one. Paper map and dark diagrams are 60 to 75
  and 60 to 90 seconds; the other two 75 to 120. Dark diagrams is `both`, with `frame: "series"`.

## Task 2: Keeping them

**Files:** `scripts/memory.ts` (version 3: tables `styles` and `series`), `scripts/memory_test.ts`.

**Gives on `Memory`:** `styles(): Kept[]` (first four, then own, by name), `style(id)`, `addStyle(style, from?)`,
`changeStyle(id, style)`, `hideStyle(id, hidden)`, `deleteStyle(id)`, `series(): Series[]`,
`addSeries({ name, style })`, `takeNumber(id): number`, `deleteSeries(id)`.

- [x] Tests: a memory of version 2 opens with everything still in it; a built-in one can be hidden and shown, and `changeStyle` and
  `deleteStyle` on it throw; a copy of a built-in one can be changed and leaves the first as it was; two `takeNumber` in a row
  give 1 and 2, also from two open memories; deleting a style leaves its series, which then says that its style is gone.
- [x] Write it. `takeNumber` reads and raises inside one `together`.

## Task 3: A post's own copy, and what follows from it

**Files:** new `scripts/wizard/style-keep.ts`; `src/story/schema.ts`, `scripts/script-rules.ts`, `scripts/wizard/types.ts`,
`scripts/wizard/state.ts`; tests in `scripts/styles_test.ts` and `scripts/story_test.ts`.

**Gives:**

```ts
export const keepStyle: (root: string, slug: string, s: { id: string; style: Style }) => void; // without the link it came from
export const styleOf: (root: string, slug: string) => { id: string; style: Style } | undefined; // unreadable: Refused
// types.ts
export type Look = "drawn" | "photos" | "both";
export const hasPhotos: (l: Look) => boolean; // photos, both
// schema.ts, on Story and on a line
seconds?: [number, number]; // what its style asks for
photo?: true;               // a real photo is shown while it is said
```

- [x] Tests: the prints of `lost-wave`, `lost-wave-photos` and one carousel are the same strings as before (written down from the code
  as it is now, before the change); an approved post is still approved; `checkScript` takes 62 seconds with `seconds: [60, 75]`,
  refuses them without, and refuses `seconds: [30, 60]` by itself; a `both` post needs its photos approved; an unreadable
  `style.json` is refused in plain words.
- [x] Write it, and go through every `=== "photos"` in `scripts/wizard`, `scripts/app-data.ts`, `scripts/app-pages.ts` and `scripts/alts.ts`:
  those that mean "has photos" take `hasPhotos`; those about carousels stay.

## Task 4: Starting a post with a style

**Files:** `scripts/wizard/start-post.ts`, `scripts/directions_step_test.ts`.

**Takes:** `Format` gets `look: Look` with `both`, and `style?: { id, style, series?: number }`.

- [x] Tests: the folder holds `style.json` and the story `seconds`; with a series, `series: { name, number }` and the next number is one
  higher; a start that fails uses up no number; starting over in the same series keeps its number; a carousel with a style is refused.
- [x] Write it. The number is taken last, once the folder is whole.

## Task 5: Choosing before the directions

**Files:** `scripts/wizard/directions.ts`, `directions-plan.ts`, `directions-jobs.ts`, `directions-view.ts`; `scripts/directions_step_test.ts`.

- The page asks **How should it be told?**: "Let Jauntcut choose", then every style that is not hidden with its sentence and what it is
  never for. A series, if there is one for that style. Choosing another and pressing the button makes new directions.
- The job's input holds the style's id. Its result holds the copies: `styles: Record<string, Style>`, and each plan `style?: string`.
- `wrongWith` gets the style. With one chosen: all three are videos, of that style, with its look and length; `opens` may be alike;
  `way`, `asks` and the first words still differ. With none chosen: each plan may name a style that is not hidden, or none.
- `both`: every scene says `made: "photo" | "drawing"`. The first is a photo and at least three are. A drawing has no photo.
- Grief with a playful style: refused by the check. The job then ends with a tool `not_this_style({ why, instead })`, `instead` being
  a serious style that is there, and the page shows the reason with a button for that one.

- [x] Tests, each with a stand-in: every rule above, once kept and once broken; directions made with a style that was deleted since are
  still picked with their copy; directions from before this came are still read; the page never offers a hidden style.
- [x] Write it.

## Task 6: Words that follow it

**Files:** `scripts/wizard/words-jobs.ts`, `words-shape.ts`, `words.ts`; `scripts/words_step_test.ts`.

- The prompt gets `sayStyle` and, in place of the general order and length, those of the style. What it says of sources, questions
  and facts is the same text as without.
- `both`: each line says whether a photo is shown, and only those need `searches`. At least three, the first among them.
- Short captions: a line still is one whole thought; the page says that it is shown a few words at a time.

- [x] Tests: without a style the prompt is the same string as before; with one it holds the order and the length, and still `FACTS` whole; a
  line with a photo and no search is sent back; a drawn line with a search is too.
- [x] Write it.

## Task 7: A look that follows it

**Files:** `scripts/wizard/look-jobs.ts`, `design-check.ts`, `look-photos.ts`, `look.ts`, `look-view.ts`, `preview.ts`; `scripts/look_step_test.ts`,
`scripts/design_test.ts`.

- `checkDesign` takes `more: string[]`. `story/steady` is let in for short captions or a series, `story/paper` for a playful style. Else
  both are refused, as today. `partsText` shows a design just those it may use.
- The style's rules take the place of "never the same layout twice" where the words have a fixed place, and of "drawn or photos"
  for `both`. `CHECKS`, the numbers rule and the safe area stay whole.
- Checked: a style with short captions uses `<ShortWords>`, one with a series `<SeriesFrame>`, one with both has `<Photo>`.
- Asked for and not checked, and the page says so: that a scene meant as a drawing shows no photo, and that the style was followed well.
- Photos are looked for and picked for the lines with a photo alone.

- [x] Tests: each point above; without a style the system prompt is the same string as before; a design without a style that brings in
  `story/paper` is still refused.
- [x] Write it.

## Task 8: The Styles page, and the number of a post

**Files:** new `scripts/wizard/styles-page.ts`, `scripts/styles_page_test.ts`; `scripts/app.ts`, `scripts/app-pages.ts`,
`scripts/app-client.ts` only if a new behaviour is needed; `scripts/wizard/look.ts`.

- `/styles`, in the menu between Ideas and Results. For each: name, sentence, what it is good for and never for, the first picture of
  the newest post made with it, or of the post it was taken from, or "not used yet". **Use it**, **Hide** (hidden ones are under
  "Hidden", with **Show**), **Make a copy**. Your own also **Change** and **Delete**, which asks first.
- **Use it** keeps the choice for the next directions and leads to the ideas. It is used once a post is started, or taken off there.
- **Series:** name, style, next number, **Start a series**, **Delete**.
- The Look page of a post in a series has its number in a field. Changing it makes the look unapproved, as the frame is drawn again.

- [x] Tests: every button through the real server with its secret, and refused without it; a name with `<script>` in it comes out as text;
  Change and Delete on a built-in one are refused though no button offers them; a changed number opens Look again and leaves the words approved.
- [x] Write it.

## Task 9: Seeing that it holds

- [x] Look at `/styles` and the directions page in the browser, wide and at 375 px, with a throwaway memory.
- [x] Draw the stills of `lost-wave` and `lost-wave-photos` before the first change and after the last, and compare them picture by picture.
- [x] Draw both samples in `out/previews/series-looks/made-by-jauntcut` once more: no failure.
- [x] Run every test suite and the typecheck, and report what fails as it is.
- [x] A fresh reviewer reads all of it against the design.
- [x] README and `docs/create-post-plan.md` say what a style is; `docs/styles-plan.md` says what is built.

**What only a real run can show:** how well the assistant follows a style. That uses your plan and takes 10 to 20 minutes for one
design, so it is asked for first.
