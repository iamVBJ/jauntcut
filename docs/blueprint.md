# Jauntcut blueprint

How the whole tool works, what order to do things in, and where to make a change.
For every command option and editing tool, see the [README](../README.md).
For the picture version, open [architecture.html](architecture.html) in a browser.

## What it does

Jauntcut makes vertical videos (1080x1920, 60 fps) for Instagram Reels and YouTube Shorts,
about any place or subject. There are two ways in:

| | Story | Footage reel |
| --- | --- | --- |
| Starts from | an idea: a real place, or a subject that needs none | your own photos and videos |
| Is cut to | a narrator's voice | the beat of a song |
| You write | `story.ts` and `scenes.tsx` | `reel.ts` |
| Picture | animated map and drawn scenes | your footage |
| Final check | `scripts/story-qa.ts` | `scripts/qa.py` |

Both are drawn by the same engine (Remotion) and leave through the same export step.

It also makes **carousels**: posts of still slides, for itineraries and tips. Those have their own
guide, [carousels.md](carousels.md).

**Where was I?** `npm run status` lists every post with how far it is and the one thing to do next, for all three
kinds. It works that out from the files, so it can't fall behind, and it calls a check passed only if it
runs it itself or its pass was noted. Most commands below end by saying the same next step.
`npm run app` shows it in the browser, with the pictures and what to fix, and there **Create post** takes a post from idea to
finished files in seven steps: [how](../README.md#create-post). This page is the same work by hand, command by command.

## Making a story

```
ideas -> you pick -> script -> script check -> you approve -> map -> scenes -> stills
      -> you approve -> voice -> live preview -> you approve -> render -> checks -> post
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Find | `npm run ideas` | `ideas/<date>/found.json`: raw candidates for history and places, travel, what if, space, how things work, facts, farming, defence and news explained |
| | `npm run ideas -- for <countries>`, `npm run ideas -- about <countries>` | who ideas are for, and the countries they are about, kept in `jauntcut.db`. Until you choose: for India, about anywhere |
| | `npm run ideas -- kinds <kinds, or all>` | the kinds to look for, kept there too. Until you choose: all twelve |
| | `npm run ideas -- in <languages>` | the languages whose questions, news and Wikipedia lookups are read, kept there too: English, Hindi, Marathi. Until you choose: English |
| 2. Shortlist | write `ideas/<date>/shortlist.json`, then `npm run ideas -- check`, which takes it into `jauntcut.db` | 8 to 10 ideas, at least one of each kind it was gathered for, and one in Hindi or Marathi if it was gathered in them, scored and ranked |
| 3. Pick | `npm run ideas -- start <number> <slug>`; for the others press **Save for later** or **Remove** in Create post | the post, with the idea's hook, questions and sources in its file. The same idea is not offered twice, and its results are known by kind |
| 4. Script | write `topics/<slug>/story.ts`, then `npm run script <slug>` | the script by scene, each viewer question beside its answer, and anything missing. Without an idea from the list, start with `npm run new <slug> story` |
| 5. Map | `npm run map <slug>` | `topics/<slug>/map.json`: the coastline this story needs, and `borders.json` if it asks for country borders |
| 6. Photos | `npm run photos <slug> find "words"`, then `take <id> <name>` | real photos and old pictures with their licences, if the story wants them: [below](#real-photos-and-old-pictures) |
| 7. Scenes | write `topics/<slug>/scenes.tsx` | one scene for each line, or for several lines that share it |
| 8. Look | `npm run frames <slug>`, or `strip` to judge movement | stills in `out/stories/<slug>/`, on [estimated times](#before-the-voice) until there is a voice |
| 9. Voice | `npm run voice <slug>`. It looks at your ElevenLabs plan first and records nothing on a free one | `public/<slug>/voice.mp3` and `topics/<slug>/voice.json` (the time of every letter, matched to the pauses heard in the recording) |
| | `npm run frames <slug>` once more | the same stills on the real times |
| 10. Sound | add `sound` to `story.ts`, then `npm run sound <slug>` | the sounds of the place, effects and any music mixed under the voice, and `out/stories/<slug>/sound.m4a` to listen to |
| 11. Watch | `npm run studio` | live preview with sound, no file made |
| 12. Render | `npm run render <slug>` | master, upload copy and the final checks |
| 13. Post | write the caption in `topics/<slug>/post.ts`. Then `npm run pack <slug>` | the files, the words and the steps in one folder, to post by hand: [posting.md](posting.md) |
| 14. File away | `npm run post-topic <slug>` | everything moved to `posted/<slug>/`: [below](#filing-away) |
| 15. Learn | a week later, `npm run results <slug> <account> views=12.4K` | how it did against your usual post, and a better ranking next time: [below](#learning-from-results) |

Worth knowing:

- **A script has to explain, not only surprise.** List what a viewer will ask under `questions`
  and point each one at the words that answer it. The check wants at least 5 answered, 60 to
  120 seconds, and a source for every line with a number. A question may be left open with a
  reason. The check only proves the words are there; you judge whether they answer it.
- **One scene can hold several lines.** Mark a line `stay: true` and it plays in the scene of
  the line before it. Inside the scene, `<Lines>` shows each line's words while it is spoken.
- **Approve the script and the look before the voice.** A script that fails the check is not recorded.
  Recording uses ElevenLabs credits. Unchanged words are never charged twice;
  `npm run voice <slug> again` records a new take on purpose.
- **Movement follows the voice.** A scene calls `cue("some words")` to get the frame where
  those words are spoken, so a new recording moves the animation with it.
- **Every story gets its own look.** `scenes.tsx` is designed for that place, not filled in
  from a template.
- **Words must stay in view.** Text from the kit, or using `useSafeWords`, stops the render if it
  sits where the app draws its own buttons, or on top of other such text.
- **A story appears in the studio once it has `story.ts` and `scenes.tsx`,** and `map.json` if the
  scenes draw a map. One that lacks its map is left out, and `npm run frames` says so.

### On the graphics chip

`npm run render` and `npm run frames` draw stories on the Mac's graphics chip. On an Apple M5, two drawn
stretches of 80 frames took 52 ms a frame, against 105 to 288 ms without it; a story made of photos took
about the same either way. Edges come out slightly smoother, and two runs can differ in ways too small to
see, so don't compare stills byte for byte. Footage reels and carousels are drawn as before, without it.
Turning the finished frames into a video file still uses the processor.

### Before the voice

Until the voice is recorded, `npm run frames` and the live preview work on estimated times: 135 words
a minute in English, 150 in Hindi and 120 in Marathi, with rests after commas and full stops as long as in the first recordings. On those two,
both in English, every line started within 1.2 seconds of where the narrator says it. So the look, the words on screen
and the order of the movement can be judged before anything is paid for. The exact moment cannot, so look
at the stills again once the voice is there. The preview is silent and says so along the bottom.

If the words change after recording, the times are estimated again, and it says so. Estimated times are
never used for anything else: `npm run render` and `npm run sound` refuse until there is a voice for these words.

### The scene kit

`src/story/kit.tsx` has the parts most stories need. They bring movement and the word checks, and
no look: you pass the type, colours and lines, so two stories built from them can look unrelated.

| Part | Draws | Moved by |
| --- | --- | --- |
| `<Photo>` | a real photo or an old picture, moving slowly from one view to another | `share` |
| `<Words>`, `<Say>` | a sentence, phrase by phrase as it is spoken | `cue("...")` |
| `<Route>` | a journey through places, with a traveller at its head | `share`, 0 to 1 |
| `<Timeline>` | years on a line in any direction; each mark appears as it is reached | `now`, a year |
| `<Counter>` | a number that runs up or down, and shows its real value only at the end | `share` |
| `<Label>` | a name beside something, with a line to it if wanted | `share` |
| `<ShortWords>` | what is being said, two to four words at a time in one place, with key words in a second colour, from `src/story/steady.tsx` | the voice |
| `<SeriesFrame>` | the name and number of a series, and a line that fills as the video goes on, from `src/story/steady.tsx` | time |
| `<Strip>`, `<Eyes>`, `<Bubble>`, `<Hand>`, `<DateCard>` | cut paper for a light, playful story, from `src/story/paper.tsx` | `share`, `lookAt`, `grip` |

`share={between(f, cue("it took"), cue("to cross"))}` ties a part to the words, from
`src/story/motion.ts`. For places on a map, pass them through `view(camera)` first. `loose` turns
the word checks off for a label the camera carries out of view.

### Country borders

Give `borders: { countries: ["India", "Nepal"] }` beside `map` in `story.ts`, then `npm run map <slug>`. In the design,
`shapesOf(borders)` from `src/story/borders.ts` gives the path of each country for a camera.

- The shapes are Natural Earth's, as India officially sees them. `credits.txt` says so, and the post's caption has to.
- `npm run map` lists the disputed places among them. They go in the caption as well.
- If the script names one of them, or `borders.about` does, a line has to show its name together with a word such as
  "disputed", or `npm run frames` fails.
- It knows each place by Natural Earth's names and the common ones in `borders.ts`. A story that uses another name has to
  give the place in `borders.about`, or this is not checked.
- Two files are needed in `.cache/borders/`. The command names them and where they are if they are missing.

### Real photos and old pictures

A map explains where. A photo shows that the place is real, and an old print or chart shows how it was
seen then. Use a map only where it explains something.

```
npm run photos <slug> near 39.65,141.97          taken within 1.5 km of that latitude,longitude
npm run photos <slug> category "Jōdogahama"      a category on Wikimedia Commons
npm run photos <slug> find "words"               search Commons, and Pexels if there is a key
npm run photos <slug> take <id> <name>           download the one you picked
```

Searching downloads nothing: it fills `out/stories/<slug>/photos.html`. Where photos may come from, and
why, is in [carousels.md](carousels.md#real-photos). In a scene:

```tsx
<Photo name="bay" from={{ at: [0.5, 0.4] }} to={{ at: [0.6, 0.4], zoom: 1.2 }} share={f / lines[0].frames} />
```

`at` is the point of the photo kept in the middle, each way from 0 to 1. `zoom` 1 just fills the frame. Give
`x`, `y`, `w` and `h` to put it in a smaller box.

- **A picture that is not the thing itself says so on screen.** A print from the 1830s is not a photo of
  1700, and a dead forest in Alaska is not the one in Washington. Nothing can check this for you:
  `frames` lists each photo beside its line, for you to judge.
- **The drawing stops** at a picture with no licence on file, or one drawn larger than it is. That holds for
  the stills, the live preview and the render.
- **Every photo on file is credited.** `frames` writes `out/stories/<slug>/credits.txt`. Those lines go under
  the post word for word, or `npm run pack` refuses it.

### Words that can be read

`frames` measures the words of every line each half second, in its still, and just before they clear, over a
drawing as over a photo. So words that move, or have something move behind them, are caught too. A line
fails if its words

- don't stand out from what is behind them: 3 to 1 for large words, 4.5 to 1 under 67 px, over the whole line
  and at every letter;
- have something drawn over most of a letter;
- have a line in nearly their own colour running through their letters. One far thinner than the letters, or that
  begins and ends with the words, may be meant: it is told as a `NOTE` and fails nothing;
- are not in one plain colour, such as a gradient, as there is then no one colour to measure.

A `halo`, a quieter part of the picture, a darker photo through `look`, or larger words are the ways out. An edge
drawn under the letters in another colour counts as part of what they stand on.

That counts as a failure in the still, at the end of the line, for half a second or longer in between, or all
the time the words are there. The message says when: `(32.6 to 33.1 s)`. Words hard to read at one measured
moment only are listed under *For a moment*, and don't fail: something may just be passing.

Words are not judged while they fade in or out, only once they are there. Words left dim are judged. Words
marked `data-loose`, fainter than 0.3, or never still long enough are not measured, and are listed so nobody
takes them for checked. What comes and goes between two half seconds is not seen: look at `strip`, or play it
in the studio. A story of eight lines takes about 50 seconds; while you work on one line, draw only that one.

`npm run render` runs `frames` first, so a story that fails here is not rendered.

### Numbers that are only drawn

A year on a timeline or a distance on a map is a claim too, even if the voice never says it. `frames` fails a
line that draws a number the script doesn't say, unless a source `shows` it:

```ts
{ claim: "The trees were dated", url: "https://...", shows: ["Trees dated, 1885"] }
```

Give the words as they are on the screen. "Ten" and "10" count as the same number. A short number alone, like
the 7 on a scale, stands only behind a label that is just that. `<Counter>` is judged by the number it ends on;
one you draw yourself needs `data-counting` on it while it runs. A `shows` that no line draws fails too.
What it can't tell is whether a number the script says means the same thing where it is drawn.

### Sound

A story is a voice and the sounds of where it happens: the sea under a line about the coast, a
rumble when the ground shakes. Use one where it puts the listener there, and leave the other lines
to the voice. Music is for when it is asked for. All of it is written next to the words, in
`story.ts`:

```ts
sound: {
  places: [
    { on: "One midnight in January", play: "waves" },
    { on: "The dead trees said", until: "but not which day", play: "wind", db: 2 },
  ],
  effects: [
    { on: "the shore had dropped", play: "rumble" },
    { on: "Japan had the date", play: "bell", db: -3 },
  ],
  // only if wanted
  music: { file: "tide.mp3", start: 4, title: "...", by: "...", licence: "CC BY 4.0", url: "https://..." },
},
```

- **Places** last: `waves` and `wind` run from the words in `on` to the end of that line, or
  `until` other words. They sit 18 dB under the voice and come up in long pauses.
- **Music** is a file in `music/`. It sits 20 dB under the voice, rises to 12 dB under in a pause
  of 0.7 s or more, and goes lower under a line that is spoken softly. It has to be as long as the
  story.
- **Effects** land on the words in `on`: `rumble`, `thud`, `whoosh`, `surf` (one wave), `tick` and
  `bell`. These and the places are made by this tool, so nobody else has a claim on them. A file from `music/` works too: give
  `file`, the credit, and `hit`, the second its loudest moment comes.
- **Anything borrowed needs a title, a maker, a licence and a link,** and the credit is printed to
  go with the post. The tool cannot tell whether a licence is true or allows the use: read it.
- **Every line has to stay easy to follow.** Music needs to be 15 dB under the voice, and the
  loudest moment of music and effects together 8 dB. A line that fails is named and nothing renders.
- **Change the words, the voice or the sound, and it has to be mixed again.** An old mix stops the
  stills and the render. Replacing a music file with another of the same name is not noticed.

First-time setup: save the ElevenLabs key under Settings (it goes into `.env` as `ELEVENLABS_API_KEY`), and save the world map
(`land-10m.json`, address at the top of `scripts/map.ts`) in `.cache/geo/`.

## Making a footage reel

```
inbox -> sort -> media -> review -> write reel.ts -> studio -> render -> post
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Sort | `npm run sort`, or `npm run new <slug>` and add the files yourself | files moved from `inbox/` to `topics/<slug>/raw/` by GPS and time |
| 2. Prepare | `npm run media <slug>` | clean copies in `public/<slug>/`, and the song's beats |
| 3. Review | `npm run review <slug>` | frame strips and the usable moments of every clip |
| 4. Edit | write `topics/<slug>/reel.ts` | the cut: clips, lengths in beats, transitions, title |
| 5. Watch | `npm run studio`, `npm run peek <slug> 7.5` | live preview, or a few frames |
| 6. Render | `npm run render <slug>` | the finished files, if every check passes |
| 7. Post | write the caption in `topics/<slug>/post.ts`. Then `npm run pack <slug>` | the files, the words and the steps in one folder, to post by hand: [posting.md](posting.md) |
| 8. File away | `npm run post-topic <slug>` | everything moved to `posted/<slug>/`: [below](#filing-away) |

`npm run render` does this, and stops at the first failure:

```
derive -> layout -> check -> titles -> qa --pre -> render -> upload copy -> qa --post
```

- **derive** makes what can't be done live: slow motion, reverse, steadying, depth, cutouts.
- **layout** finds where the titles cover the least of the picture.
- **check** tests the edit: lengths, beats, enlargement, reading speed, and that the footage and song are the ones that were prepared.
- **titles** draws every title and measures whether it fits the screen and can be read. Words standing in a scene are only checked for the screen's edges.
- **qa** tests the picture and sound before and after rendering.

## Filing away

`npm run post-topic <slug>` works for reels, stories and carousels. It moves the topic, its media and
voice, stills, slides and finished files to `posted/<slug>/`, so it no longer shows in the studio.
Nothing is deleted. `npm run post-topic <slug> back` puts every file back where it was: the list is in
`posted/<slug>/filed.json`.

It refuses a topic whose files another topic uses. It can't know whether you have posted it.

## Renaming

`npm run rename-topic <old> <new>` works for reels, stories and carousels. It moves the same things as
filing away, and the record of what was sent, so nothing is posted twice under the new name. It changes the
name inside the post's own files, in `places.json`, and in other topics that use its files. A caption
that happens to hold the same word is left alone. Either all of it is renamed or nothing is.

It refuses a name that is taken or was filed away, a post that is still waiting to go out or was only
half sent, and a name that would mix up its finished files with another topic's. Pages made earlier that
still show the old name are listed: make them again. `npm run sort -- --undo` can't take back footage
that was sorted in before a rename.

## The parts

| Part | Where | Job |
| --- | --- | --- |
| Entry point | `src/Root.tsx` | one composition for each post it is given: all of them for the studio, one for a drawing |
| Where a post stands | `scripts/status.ts`, `next-step.ts` | works out from the files how far each post is and what comes next |
| The screen | `scripts/app.ts`, `app-data.ts`, `app-client.ts`, `plain-words.ts` | shows the posts, ideas, series, styles and settings in the browser, and runs Create post; answers only this Mac |
| How its pages look | `scripts/pages/`, `scripts/look/`, `scripts/wizard/ui.ts` | each page, the frame around it, the style sheet, the icons, what happens in the browser, and the pieces every page is built from |
| The steps of Create post | `scripts/wizard/`: `idea`, `directions` (shown as Outline), `words` (Research), `look` (Design), `voice`, `preview`, `finish` (Final files) | one file for a step, with its `-jobs` and `-view`; what several share is in `step-parts.ts`, `stands.ts` and `state.ts` |
| Styles and series | `scripts/styles.ts`, `scripts/wizard/styles-page.ts`, `series.ts`, `made.ts`, `style-picture.ts`, `style-thumb.ts` | the collection, the series, which posts were made in each, and the picture a style is shown with |
| Put away for now | `scripts/later.ts` | what is built and not shown: how posts did. Set `views` to true and all of it is back |
| Languages | `src/language.ts`, `src/devanagari.ts`, `src/numbers.ts` | speaking speed, dates, typefaces and numbers in words, for English, Hindi and Marathi |
| Start, rename and file away | `scripts/new-topic.ts`, `start-topic.ts`, `rename-topic.ts`, `post-topic.ts`; `filing.ts` archives, restores and deletes, also for the app; `topic-files.ts` knows what belongs to a topic | makes a new topic, gives one another name, and moves a finished one out of the way and back |
| Which reels | `scripts/reels.ts` | finds the reels a command is to work on, and says why one can't be used |
| Topic lists | `scripts/topics.ts`, `topic-list.ts` | scans `topics/` and writes `src/topics.generated.ts` for the commands, without the designs, and `src/designs.generated.ts` for the studio, with them |
| The wall around a design | `scripts/drawing.ts`, `walls.ts`, `bundle.ts`, `browser.sh`, `browser.sb`, `remotion.config.ts` | a design is code: it runs only in a browser that is locked in by macOS, with one post in its page |
| Footage engine | `src/Reel.tsx`, `src/Media.tsx` | titles, transitions, camera moves, colour |
| Footage format | `src/schema.ts` | what `reel.ts` may contain, checked before use |
| Shared maths | `src/lib.ts` | beats to frames, file paths, sizes, safe area |
| Reel rules | `src/config.ts` | length limits, pacing, reading speed |
| Story engine | `src/story/StoryReel.tsx` | puts scenes and voice on one timeline |
| Story format | `src/story/schema.ts` | what `story.ts` contains |
| Story timing | `src/story/timing.ts` | when each line and phrase is spoken, and which lines share a scene |
| Script rules | `scripts/script-rules.ts` | what a script needs before its voice is recorded |
| The ElevenLabs plan | `scripts/voice-plan.ts` | reads which plan it is, and for which days it is known to be a paid one: only a recording made on such a day may go in a post |
| Sound | `scripts/sound.ts`, `mix-rules.ts`, `effects.ts`, `audio.ts` | makes and mixes the sounds under the voice, and measures them |
| Scene kit | `src/story/kit.tsx`, `motion.ts`, `path.ts`, `picture.ts` | photos, routes, timelines, counters, labels and words |
| More parts for a scene | `src/story/steady.tsx`, `short.ts`, `series.ts`, `paper.tsx`, `torn.ts`, `borders.ts` | short captions, the frame of a series, cut paper, country borders |
| Photos | `src/photos.ts`, `src/measure.ts` | the licence and credit of each photo, and what the page really drew |
| Word checks | `src/story/safe.ts` | stops words that leave the safe area or sit on other words |
| Map maths | `src/story/geo.ts` | places to pixels, camera moves, coastlines |
| Carousels | `src/carousel/`, `scripts/carousel.ts`, `carousel-rules.ts` | checks the facts, days and slides of a carousel, draws and exports it |
| Photos | `scripts/photos.ts`, `photo-rules.ts`, `src/carousel/Photo.tsx` | finds real photos for a carousel, keeps their licence and credit |
| Idea rules | `scripts/idea-rules.ts`, `idea-timing.ts`, `kinds.ts`, `knowledge-rules.ts`, `idea-languages.ts` | the kinds, the languages, what each needs, scoring, dates, when an idea goes out of date, spotting sudden interest |
| Results | `scripts/results.ts`, `result-rules.ts` | notes how posts did, and what that says about each kind of idea |
| Vision tools | `scripts/*.swift` | faces, cutouts, depth, steadying, on this Mac only |
| Render | `scripts/render.sh` | runs the steps above in order |
| Export | `scripts/export-ig.sh` | upload copy at Instagram's loudness, no metadata |
| Posting by hand | `scripts/pack.ts`, `pack-page.ts`, `post-rules.ts`, `post-files.ts`, `post-page.ts` | checks a post, and puts the files, the words and the steps in one folder |
| Assistant apps | `scripts/mcp.ts`, `mcp-files.ts`, `mcp-jobs.ts` | lets an app use the commands above, within limits: [mcp.md](mcp.md) |
| Website | `site/`, `wrangler.jsonc` | jauntcut.com, separate from the tool |

## Where files live

| Folder | Holds | In git |
| --- | --- | --- |
| `src/`, `scripts/`, `docs/`, `site/` | the tool itself | yes |
| `topics/_template/` | the starting point for a new reel, story or carousel | yes |
| `topics/<slug>/` | your stories and edits | **no** |
| `ideas/` | found topics and shortlists | **no** |
| `inbox/`, `music/`, `places.json` | your footage, songs and places | **no** |
| `public/<slug>/` | prepared media and recorded voice | **no** |
| `review/`, `.cache/` | working files, can be made again | **no** |
| `.cache/styles/` | the pictures of your own styles: what stayed of the post one was learned from, one you put there, one Jauntcut drew. They can't be made again, and are in the backup | **no** |
| `.cache/own/<post>/` | the last photo you chose from this Mac, made smaller, until the next one | **no** |
| `brand/styles/` | the examples of the four styles that come with the tool, and whose photos are in them (`credits.json`) | yes |
| `out/` | masters; upload copies are in `out/instagram/` | **no** |
| `posted/` | posts you have finished with | **no** |
| `.env` | your keys | **no** |
| `jauntcut.db` | your ideas, what was covered, choices, approvals and how your posts did | **no** |

The repository is public, so your own work is left out on purpose. That also means **git does
not back it up**. **Settings, Backup** copies most of it, and [how to bring it back](../README.md#what-it-remembers-and-keeping-a-copy)
is in the README. Keep `music/`, `inbox/` and the finished videos in `out/` elsewhere yourself.

## Learning from results

No account is connected. You read the numbers in Instagram or YouTube and type them. The page for this is put away for now (`scripts/later.ts`); the command, the numbers
and the ranking of ideas are not:

```bash
npm run results tide-pools insta views=12.4K saves=310 shares=95 posted=2027-01-26
npm run results                 # every post, and what was learned
```

`insta` is any name you give the account; keep to it. `likes` and `comments` can be noted too, and
`read=2027-02-03` says you read them on another day. The day a post went out is only needed the first
time. The kind of idea comes from the `topic` on its idea in the
shortlist; without one, add `kind=` and the word in the list for its kind, like `kind=story` or `kind=farming`
([all of them](../README.md#finding-topics)).

- **Read them 7 to 30 days after posting.** Earlier or later numbers are kept, but not counted. With
  several readings, the one nearest a week counts.
- **A post is held against the usual one on its own account:** the middle of them all, so one lucky post
  doesn't move it. This needs four posts on that account.
- **A kind of idea gains or loses one point** when its posts did better or worse than the rest, and chance
  alone would do that at most once in ten times. With only a few posts it can't tell, and says so.
  A kind with a point less moves down the list; it is not refused.
- **The point stands beside the score, not in it:** `8/10 +1 from your results`.
- Only views count. Saves and shares are shown for every 1,000 views, and formats are compared, for you
  to weigh.

A better kind is a hint, not a cause: the hook, the day and the place change between posts too.

## Outside services

| Service | Used for | Sent | Key |
| --- | --- | --- | --- |
| Wikipedia and its sister sites, Google's suggestions, trends and news, NASA, The Space Devs' launch list, UK and German travel advice | topic finder | dates, countries, places and page names, the first words of a question | none |
| ElevenLabs | story voice; which plan you have, and the voices of your account | the script | `ELEVENLABS_API_KEY` |
| Apple iTunes search | finding a song | the search words | none |

Raw footage is never uploaded: all picture analysis runs on this Mac.

## Rules the tool keeps

- Checks report what is really there. Anything that can't be checked is listed, not passed.
- A failed check stops the render, and the command exits with an error.
- Original footage in `raw/` is never changed.
- Every claim in a story has a source in its `story.ts`.
- Nothing is posted without a yes to that exact post. A person approves the script, the look, the final
  video, and the post itself: one changed letter and the yes no longer counts.
- Test a design with stills or the live preview. Render video only for the finished piece.

## Changing something

| To change | Go to | Then run |
| --- | --- | --- |
| How ideas are found or scored | `scripts/ideas.ts`, `scripts/travel.ts`, `scripts/knowledge.ts` and their rules in `scripts/idea-rules.ts`, `scripts/travel-rules.ts`, `scripts/knowledge-rules.ts`; the kinds in `scripts/kinds.ts` | `npm run ideas-test` |
| The choice of countries, their names, and what is asked for each | `scripts/country-rules.ts`, `scripts/countries.ts` | `npm run ideas-test` |
| The languages ideas come in, and what is asked in Hindi and Marathi | `scripts/idea-languages.ts` | `npm run ideas-test` |
| What results teach, and when they count | `scripts/result-rules.ts`, `scripts/results.ts` | `npm run ideas-test` |
| How stories are drawn, or the order of a render | `scripts/render.sh`, and `STORY_GL` in `scripts/bundle.ts` for the graphics chip | `npm run story-test` and `npm run gates-test` |
| Voice timing, sound, the scene kit, the script check or the map | `src/story/`, `scripts/script-rules.ts`, `scripts/mix-rules.ts` | `npm run story-test` |
| Photos: where from, which licences, credits | `scripts/photos.ts`, `scripts/photo-rules.ts`, `src/photos.ts` | `npm run story-test` and `npm run carousel-test` |
| What a carousel may contain, or its checks | `src/carousel/`, `scripts/carousel-rules.ts`, `scripts/photo-rules.ts` | `npm run carousel-test` |
| Packing a post, or its checks | `scripts/post-*.ts`, `scripts/pack*.ts` | `npm run posting-test` |
| Starting, renaming and filing away | `scripts/new-topic.ts`, `rename-topic.ts`, `post-topic.ts`, `filing.ts`, `topic-files.ts`, `topics/_template/`, `scripts/reels.ts` | `npm run topic-test` and `npm run path-test` |
| What an assistant app may do | `scripts/mcp*.ts` | `npm run mcp-test` |
| A title, transition or colour look | `src/schema.ts`, then `src/Reel.tsx` or `src/Media.tsx` | `npm run title-test` and `npm run regress -- compare` |
| Speed, ramps or slow motion | `src/lib.ts` | `npm run timing-test` |
| Whether words can be read | `src/measure.ts`, `scripts/legible.ts`, `scripts/photo-rules.ts` | `npm run story-test` and `npm run drawn-test` |
| A quality rule | `scripts/check.ts`, `scripts/qa.py`, `scripts/reel-rules.ts`, `src/config.ts` | `npm run gates-test` and `npm run reel-test` |
| A language: its numbers, dates, speed or typefaces | `src/language.ts`, `src/devanagari.ts`, `src/numbers.ts` | `npm run language-test` and `npm run letters-test` |
| The screen, its pages and what a button may do | `scripts/app*.ts`, `scripts/pages/`, `scripts/look/`, `scripts/wizard/ui.ts` | `npm run app-test` and `npm run wizard-test` |
| Whether how posts did is shown | `scripts/later.ts` | `npm run app-test`, `npm run wizard-test` and `npm run ideas-test` |
| A step of Create post | `scripts/wizard/<step>.ts` and its `-jobs` and `-view`; what the steps share is in `types.ts`, `state.ts` and `step-parts.ts` | `npm run wizard-test` |
| Styles, their pictures, series, and learning a style | `scripts/styles*.ts`, `scripts/wizard/style*.ts`, `series.ts`, `learn*.ts`, `study*.ts`, `brand/styles/` | `npm run styles-test` and `npm run study-test` |
| The ElevenLabs plan, and which recordings may go in a post | `scripts/voice-plan.ts` | `npm run wizard-test` and `npm run posting-test` |
| How Claude is run, and what a job may do | `scripts/assistant.ts`, `scripts/runner.ts`, `scripts/job-tools.ts` | `npm run wizard-test` |
| What a design may contain | `scripts/wizard/design-check.ts` | `npm run wizard-test` |
| Where a design runs and what it can reach, or a new version of Remotion | `scripts/walls.ts`, `drawing.ts`, `bundle.ts`, `browser.sb` | `npm run wall-test` |
| What is remembered, moving old files in, backing up | `scripts/memory.ts`, `scripts/move-in.ts`, `scripts/similar.ts`, `scripts/backup.ts` | `npm run memory-test` and `npm run ideas-test` |
| Anything in TypeScript | | `npm run typecheck` |

Run `wall-test` on its own, as it draws. Run `gates-test`, `timing-test`, `drawn-test`, `letters-test` and `title-test` one after the other: each adds a test post to the same list of
topics, and they fail if they overlap.

`npm run regress -- save` first, before changing the footage engine, so there is something to
compare with. It covers footage reels only, not stories.

## Not built yet

- **Posting for you,** at once or at a set time. You post by hand.
- **Scheduled making.** Finding and making the next post is started by hand.
- **Trending videos as an idea source.** This needs a YouTube key.
- **Hindi and Marathi** for the titles of footage reels.
- **Reels from your own clips in Create post.** They are made with the commands below.
- **City maps** for carousels and stories. The map data has coastlines only.
- **Automatic tests on GitHub.** Tests run on this Mac, by hand.
