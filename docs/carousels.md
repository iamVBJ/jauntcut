# Carousels

A carousel is a post of up to 10 still slides about a place: an itinerary, or a set of tips.
Every one is designed for its place. The tool brings the checks, the maps and the export.

## Making one

```
carousel.ts -> check -> slides.tsx -> look -> you approve -> export -> post by hand
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Words | write `topics/<slug>/carousel.ts`, then `npm run carousel <slug> check` | every fact beside its source, and anything missing. Nothing is drawn |
| 2. Map | give `map` in `carousel.ts`, then `npm run map <slug>` | `topics/<slug>/map.json`: the coastline, if the slides need one |
| 3. Slides | write `topics/<slug>/slides.tsx` | one component that draws each slide |
| 4. Look | `npm run carousel <slug> look` | `out/carousels/<slug>/look.jpg`, all slides side by side, even if a check fails |
| 5. Export | `npm run carousel <slug>` | the slides, caption, picture descriptions and sources, only if every check passes |

`npm run studio` shows it too, under Carousels: one frame is one slide.

Slides draw their own words and shapes. `src/story/geo.ts` turns places into pixels and
`src/story/path.ts` draws smooth lines; the story kit itself is for video and does not fit here.
A slide with prices or visa rules is handed `checked`, the day to show on it.

## What it refuses

**Facts**
- A number, price or visa rule with no source. Each number has to be inside words a source backs.
- A source last checked more than 30 days ago. `lasting: true` is for facts that do not go stale,
  such as the year a fort was built. Prices and visa rules can never be lasting.
- A visa slide that does not say whose passport it is for.
- Prices or visa rules shown without the day they were checked.

**Days**
- A stop that starts before the last one ends and the way there is travelled.
- A journey faster than its kind of transport can go, measured in a straight line.
- A day longer than 14 hours.

**Slides**
- Words smaller than 30 px (11 points on a phone), closer than 60 px to an edge (the profile grid
  cuts 34 px off each side), under the "1/10" counter, or on top of other words.
- Words in `carousel.ts` that are not on the slide, and numbers on a slide that are not in
  `carousel.ts`. So what was checked is what is shown.
- More than 10 slides, a slide without a picture description, a file over 8 MB.

Some things it lists and does not refuse, because a person has to judge them: numbers that are our
own plan and not a claim (`own`), travel times that are our estimate, facts without a number and
without a source, words marked `data-loose`, and letters the slide's font does not have.

## Why it works this way

- **A design for each place, not templates.** Templates are quicker, but every place would look the
  same. Pictures made whole by a generator can get words and maps wrong with no way to check them.
- **10 slides, 1080x1350, JPEG.** The app allows 20 slides, but its publishing service takes 10, no
  taller than 4:5, JPEG only, up to 8 MB. Keeping to that leaves scheduled posting open.
- **Fares are a typical range with a date,** not live prices.

## Not covered

- City maps. The map data has coastlines only, so a place inland needs streets and rivers from
  OpenStreetMap, with its credit on the slide.
- Finding the place, and posting.
- Whether a source is right, or a day is worth having. Read it.
