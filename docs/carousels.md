# Carousels

A carousel is a post of up to 20 still slides: an itinerary, or a set of tips or facts about any subject.
Every one is designed for its subject. The tool brings the checks, the maps and the export.

## Making one

```
carousel.ts -> check -> slides.tsx -> look -> you approve -> export -> post
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Words | `npm run new <slug> carousel`, write `topics/<slug>/carousel.ts`, then `npm run carousel <slug> check` | every fact beside its source, and anything missing. Nothing is drawn |
| 2. Map | give `map` in `carousel.ts`, then `npm run map <slug>` | `topics/<slug>/map.json`: the coastline, if the slides need one |
| 3. Photos | `npm run photos <slug> near`, pick, then `take <id> <name>` | real photos taken at each stop, each kept with its licence and credit |
| 4. Slides | write `topics/<slug>/slides.tsx` | one component that draws each slide |
| 5. Look | `npm run carousel <slug> look` | `out/carousels/<slug>/look.jpg`, all slides side by side, even if a check fails, and each at full size in `look/` beside it, with what was wrong in `look/failed.txt` |
| 6. Export | `npm run carousel <slug>` | the slides, caption, picture descriptions and sources, only if every check passes |
| 7. File away | once posted, `npm run post-topic <slug>` | everything moved to `posted/<slug>/`; `back` at the end brings it back |

Starting from an idea in the list instead: `npm run ideas -- start <number> <slug>` puts its hook on the cover and
its sources in `facts`, each without the day it was read, so the check asks you to read it again.
`npm run status <slug>` says how far it is and what comes next.

In Hindi or Marathi: `language: "hi"` or `"mr"` in `carousel.ts`, and a typeface from `src/devanagari.ts` in
`slides.tsx`. What the checks then read is under [Languages](../README.md#languages).

`npm run studio` shows it too, under Carousels: one frame is one slide.

Slides draw their own words and shapes. `src/story/geo.ts` turns places into pixels and
`src/story/path.ts` draws smooth lines; the story kit itself is for video and does not fit here.
A slide with prices or visa rules is handed `checked`, the day to show on it. It knows a visa rule by
the word visa, eTA or passport, so use the word: "Get the visa before you leave home", not "Apply
before you leave home".

Keep a statement in one text, also when part of it is drawn larger. `<div>Visa <b>RM 50</b></div>` is
read as "Visa RM 50"; two boxes side by side are read as two texts, and the check can't find it.

## Real photos

```
npm run photos <slug> near ["Galle Fort"]        photos taken within 1.5 km of that stop, or of every stop
npm run photos <slug> category "Stilt fishing"   a category on Wikimedia Commons
npm run photos <slug> find "words"               search Commons, and Pexels if there is a key
npm run photos <slug> take <id> <name>           download the one you picked
npm run photos <slug> own <file> <name>          use one of your own
```

Searching downloads no photo. It fills `out/carousels/<slug>/photos.html`, to open in a browser that
is online. A photo that is taken goes to `public/<slug>/photos/`, its licence and credit to
`topics/<slug>/photos.json`. Draw it with `<Photo slug="..." name="...">` from
`src/carousel/Photo.tsx`. The export puts every credit under the caption by itself.

| Source | Used | Why |
| --- | --- | --- |
| Wikimedia Commons | yes, no key | knows where a photo was taken, so it finds the exact place |
| Pexels | with `PEXELS_API_KEY` in `.env`, free with an account | good for mood; its rules ban generated pictures. It does not say where a photo was taken |
| Pixabay | no | its search service gives photos up to 1280 px, too small for a full slide, and has no way to leave out generated ones |
| Unsplash | no | its photos have to stay on its own servers, so they can't become part of a slide |

From Commons only CC BY, CC0 and public domain are kept. Share-alike licences are left out, because
they may ask for the whole post to be given away on the same terms. Each search says how many photos
it left out and why.

## What it refuses

**Facts**
- A number, price or visa rule with no source. Each number has to be inside words a source backs, and
  each sentence with a visa rule needs its own, in the caption too.
- A source that backs one word or number alone, like "7". It would vouch for every text with a 7 in
  it. Back the statement: "7 working days".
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
  cuts 34 px off each side), under the "1/20" counter, or on top of other words.
- Words in `carousel.ts` that are not on the slide, and numbers on a slide that are not in
  `carousel.ts`. So what was checked is what is shown.
- Words that don't stand out from what is behind them: 3 to 1 for large words, 4.5 to 1 for words under
  67 px, over the whole line and at every letter, on a drawing or a photo.
- A line in nearly the colour of the words that runs through their letters. One far thinner than the letters, or that
  begins and ends with the words, may be meant: that is a `NOTE`, and a person has to look.
- Hindi or Marathi words in a typeface without their letters, or with space between the letters.
- Words with something drawn over most of a letter, or not in one plain colour, so they can't be measured.

**Photos**
- A picture with no licence on file, a photo that is enlarged, or one not drawn with `<Photo>`.
- A caption that goes over 2,200 letters once the photo credits are in it.

**Files**
- More than 20 slides, a slide without a picture description, a file over 8 MB.

With real photos nobody can say what a slide shows before it is drawn. So there the descriptions are written in the
Look step, from the finished slides, and kept in `topics/<slug>/alts.json`, each with a print of the picture it was
written from: a slide that changes asks for its own again. By hand, `alt` in `carousel.ts` does as before.

Some things it lists and does not refuse, because a person has to judge them: numbers that are our
own plan and not a claim (`own`), travel times that are our estimate, facts without a number and
without a source, words marked `data-loose` or too faint to measure, letters the slide's font does not have, and whether each photo shows
what the slide says or shows people who can be recognised.

## Why it works this way

- **A design for each place, not templates.** Templates are quicker, but every place would look the
  same. Pictures made whole by a generator can get words and maps wrong with no way to check them.
- **Drawn or photographed, not both.** They are two looks, and mixing them weakens each. To offer
  both, make two carousels.
- **A layout for each slide too.** With photos, the picture decides where the words go: along the
  surf, in an open sky, on the paving. The same box or band on every slide looks like a template,
  even when nothing is shared in the code.
- **Up to 20 slides, 1080x1350, JPEG.** You post by hand, and the Instagram app takes 20. Its publishing
  service takes 10, so if posting from here comes back, a longer carousel still goes up by hand. The rest
  keeps to what that service takes: no taller than 4:5, JPEG only, up to 8 MB.
- **Fares are a typical range with a date,** not live prices.

## Not covered

- City maps. The map data has coastlines only, so a place inland needs streets and rivers from
  OpenStreetMap, with its credit on the slide.
- Finding the place, and posting.
- Whether a source is right, or a day is worth having. Read it.
