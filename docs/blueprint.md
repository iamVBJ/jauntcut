# Jauntcut blueprint

How the whole tool works, what order to do things in, and where to make a change.
For every command option and editing tool, see the [README](../README.md).
For the picture version, open [architecture.html](architecture.html) in a browser.

## What it does

Jauntcut makes vertical videos (1080x1920, 60 fps) for Instagram Reels and YouTube Shorts,
about any place or subject. There are two ways in:

| | Story | Footage reel |
| --- | --- | --- |
| Starts from | an idea about a real place | your own photos and videos |
| Is cut to | a narrator's voice | the beat of a song |
| You write | `story.ts` and `scenes.tsx` | `reel.ts` |
| Picture | animated map and drawn scenes | your footage |
| Final check | `scripts/story-qa.ts` | `scripts/qa.py` |

Both are drawn by the same engine (Remotion) and leave through the same export step.

It also makes **carousels**: posts of still slides, for itineraries and tips. Those have their own
guide, [carousels.md](carousels.md).

## Making a story

```
ideas -> you pick -> script -> script check -> you approve -> map -> scenes -> stills
      -> you approve -> voice -> live preview -> you approve -> render -> checks -> post
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Find | `npm run ideas` | `ideas/<date>/found.json`: raw candidates for stories, places in season, offbeat places, trips and tips |
| 2. Shortlist | write `ideas/<date>/shortlist.json`, then `npm run ideas -- check` | 8 to 10 ideas, at least one of each kind, scored and ranked |
| 3. Pick | set `decision` to `picked`, `later` or `no` | the same idea is not offered twice |
| 4. Script | write `topics/<slug>/story.ts`, then `npm run script <slug>` | the script by scene, each viewer question beside its answer, and anything missing |
| 5. Map | `npm run map <slug>` | `topics/<slug>/map.json`: the coastline this story needs |
| 6. Photos | `npm run photos <slug> find "words"`, then `take <id> <name>` | real photos and old pictures with their licences, if the story wants them: [below](#real-photos-and-old-pictures) |
| 7. Scenes | write `topics/<slug>/scenes.tsx` | one scene for each line, or for several lines that share it |
| 8. Look | `npm run frames <slug>`, or `strip` to judge movement | stills in `out/stories/<slug>/`, on [estimated times](#before-the-voice) until there is a voice |
| 9. Voice | `npm run voice <slug>` | `public/<slug>/voice.mp3` and `topics/<slug>/voice.json` (the time of every letter, matched to the pauses heard in the recording) |
| | `npm run frames <slug>` once more | the same stills on the real times |
| 10. Sound | add `sound` to `story.ts`, then `npm run sound <slug>` | the sounds of the place, effects and any music mixed under the voice, and `out/stories/<slug>/sound.m4a` to listen to |
| 11. Watch | `npm run studio` | live preview with sound, no file made |
| 12. Render | `npm run render <slug>` | master, upload copy and the final checks |
| 13. Post | write `post.ts`, `npm run post <slug>`, approve, then `send <code>` | it goes out at its time: [posting.md](posting.md) |

Worth knowing:

- **A script has to explain, not only surprise.** List what a viewer will ask under `questions`
  and point each one at the words that answer it. The check wants at least 5 answered, 75 to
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

### Before the voice

Until the voice is recorded, `npm run frames` and the live preview work on estimated times: 135 words
a minute, with rests after commas and full stops as long as in the first recordings. On those two
recordings, every line started within 1.2 seconds of where the narrator says it. So the look, the words on screen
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

`share={between(f, cue("it took"), cue("to cross"))}` ties a part to the words, from
`src/story/motion.ts`. For places on a map, pass them through `view(camera)` first. `loose` turns
the word checks off for a label the camera carries out of view.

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
- **Words over a photo have to be readable.** `frames` measures them in each still and again just before
  they clear. A `halo`, a darker photo through `look`, or a quieter part of it are the ways out. In between,
  and over drawings, it does not measure.
- **Every photo on file is credited.** `frames` writes `out/stories/<slug>/credits.txt`. Those lines go under
  the post word for word, or `npm run post` refuses it.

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

First-time setup: put `ELEVENLABS_API_KEY` in `.env`, and save the world map
(`land-10m.json`, address at the top of `scripts/map.ts`) in `.cache/geo/`.

## Making a footage reel

```
inbox -> sort -> media -> review -> write reel.ts -> studio -> render -> post
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Sort | `npm run sort` | files moved from `inbox/` to `topics/<slug>/raw/` by GPS and time |
| 2. Prepare | `npm run media <slug>` | clean copies in `public/<slug>/`, and the song's beats |
| 3. Review | `npm run review <slug>` | frame strips and the usable moments of every clip |
| 4. Edit | write `topics/<slug>/reel.ts` | the cut: clips, lengths in beats, transitions, title |
| 5. Watch | `npm run studio`, `npm run peek <slug> 7.5` | live preview, or a few frames |
| 6. Render | `npm run render <slug>` | the finished files, if every check passes |
| 7. Post | `npm run post <slug>`, approve, then `send <code>`: [posting.md](posting.md) | it goes out at its time |
| 8. File away | `npm run post-topic <slug>` | everything moved to `posted/<slug>/` |

`npm run render` does this, and stops at the first failure:

```
derive -> layout -> check -> qa --pre -> render -> upload copy -> qa --post
```

- **derive** makes what can't be done live: slow motion, reverse, steadying, depth, cutouts.
- **layout** finds where the titles cover the least of the picture.
- **check** tests the edit: lengths, beats, enlargement, reading speed.
- **qa** tests the picture and sound before and after rendering.

## The parts

| Part | Where | Job |
| --- | --- | --- |
| Entry point | `src/Root.tsx` | lists every story and reel for the studio and the renderer |
| Topic list | `scripts/topics.ts` | scans `topics/` and writes `src/topics.generated.ts` |
| Footage engine | `src/Reel.tsx`, `src/Media.tsx` | titles, transitions, camera moves, colour |
| Footage format | `src/schema.ts` | what `reel.ts` may contain, checked before use |
| Shared maths | `src/lib.ts` | beats to frames, file paths, sizes, safe area |
| Reel rules | `src/config.ts` | length limits, pacing, reading speed |
| Story engine | `src/story/StoryReel.tsx` | puts scenes and voice on one timeline |
| Story format | `src/story/schema.ts` | what `story.ts` contains |
| Story timing | `src/story/timing.ts` | when each line and phrase is spoken, and which lines share a scene |
| Script rules | `scripts/script-rules.ts` | what a script needs before its voice is recorded |
| Sound | `scripts/sound.ts`, `mix-rules.ts`, `effects.ts`, `audio.ts` | makes and mixes the sounds under the voice, and measures them |
| Scene kit | `src/story/kit.tsx`, `motion.ts`, `path.ts`, `picture.ts` | photos, routes, timelines, counters, labels and words |
| Photos | `src/photos.ts`, `src/measure.ts` | the licence and credit of each photo, and what the page really drew |
| Word checks | `src/story/safe.ts` | stops words that leave the safe area or sit on other words |
| Map maths | `src/story/geo.ts` | places to pixels, camera moves, coastlines |
| Carousels | `src/carousel/`, `scripts/carousel.ts`, `carousel-rules.ts` | checks the facts, days and slides of a carousel, draws and exports it |
| Photos | `scripts/photos.ts`, `photo-rules.ts`, `src/carousel/Photo.tsx` | finds real photos for a carousel, keeps their licence and credit |
| Idea rules | `scripts/idea-rules.ts` | scoring, dates, spotting sudden interest |
| Vision tools | `scripts/*.swift` | faces, cutouts, depth, steadying, on this Mac only |
| Render | `scripts/render.sh` | runs the steps above in order |
| Export | `scripts/export-ig.sh` | upload copy at Instagram's loudness, no metadata |
| Posting | `scripts/post.ts`, `post-steps.ts`, `post-rules.ts`, `post-files.ts`, `post-page.ts` | checks a post, shows it, and sends only the approved one |
| Accounts | `scripts/accounts.ts`, `account-file.ts` | which accounts there are, and their keys |
| YouTube | `scripts/youtube.ts` | signs in, uploads with a publishing time, cancels |
| Instagram | `scripts/instagram.ts`, `poster/` | hands posts to a small service in your Cloudflare account, which posts them on time |
| Assistant apps | `scripts/mcp.ts`, `mcp-files.ts`, `mcp-jobs.ts` | lets an app use the commands above, within limits: [mcp.md](mcp.md) |
| Website | `site/`, `wrangler.jsonc` | jauntcut.com, separate from the tool |

## Where files live

| Folder | Holds | In git |
| --- | --- | --- |
| `src/`, `scripts/`, `poster/`, `docs/`, `site/` | the tool itself | yes |
| `topics/_template/` | the starting point for a new reel | yes |
| `topics/<slug>/` | your stories and edits | **no** |
| `ideas/` | found topics and shortlists | **no** |
| `inbox/`, `music/`, `places.json` | your footage, songs and places | **no** |
| `public/<slug>/` | prepared media and recorded voice | **no** |
| `review/`, `.cache/` | working files, can be made again | **no** |
| `out/` | masters; upload copies are in `out/instagram/` | **no** |
| `posted/` | reels you have finished with | **no** |
| `accounts.json`, `.env` | your accounts and keys | **no** |
| `posts/` | what was sent where | **no** |

The repository is public, so your own work is left out on purpose. That also means **git does
not back it up**. Keep a copy of `topics/`, `ideas/`, `public/`, `music/` and `out/` elsewhere.

## Outside services

| Service | Used for | Sent | Key |
| --- | --- | --- | --- |
| Wikipedia, Google Trends | topic finder | dates, countries, page names | none |
| ElevenLabs | story voice | the script | `ELEVENLABS_API_KEY` |
| YouTube | posting | the approved video and its words | your Google app, and a sign-in for each channel |
| Cloudflare, then Instagram | posting | the approved files and words | your Cloudflare account, and a key for each Instagram account |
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
| How ideas are found or scored | `scripts/ideas.ts`, `scripts/travel.ts` and their rules in `scripts/idea-rules.ts`, `scripts/travel-rules.ts` | `npm run ideas-test` |
| Voice timing, sound, the scene kit, the script check or the map | `src/story/`, `scripts/script-rules.ts`, `scripts/mix-rules.ts` | `npm run story-test` |
| Photos: where from, which licences, credits | `scripts/photos.ts`, `scripts/photo-rules.ts`, `src/photos.ts` | `npm run story-test` and `npm run carousel-test` |
| What a carousel may contain, or its checks | `src/carousel/`, `scripts/carousel-rules.ts`, `scripts/photo-rules.ts` | `npm run carousel-test` |
| Posting, accounts or their checks | `scripts/post-*.ts`, `scripts/youtube.ts`, `poster/` | `npm run posting-test`, and `npm run poster-live-test` for `poster/` |
| What an assistant app may do | `scripts/mcp*.ts` | `npm run mcp-test` |
| A title, transition or colour look | `src/schema.ts`, then `src/Reel.tsx` or `src/Media.tsx` | `npm run regress -- compare` |
| Speed, ramps or slow motion | `src/lib.ts` | `npm run timing-test` |
| A quality rule | `scripts/check.ts`, `scripts/qa.py`, `src/config.ts` | `npm run gates-test` |
| Anything in TypeScript | | `npm run typecheck` |

Run `gates-test` and `timing-test` one after the other: both add a test reel to the same list of
topics, and fail if they overlap.

`npm run regress -- save` first, before changing the footage engine, so there is something to
compare with. It covers footage reels only, not stories.

## Not built yet

- **Scheduled making.** Posting at a chosen time works; finding and making the next post is started by hand.
- **Learning from results:** recording how each video did, and using it to choose topics.
- **Trending videos as an idea source.** This needs a YouTube key.
- **City maps** for carousels and stories. The map data has coastlines only.
- **Filing away a posted story.** `npm run post-topic` accepts footage reels only.
- **Automatic tests on GitHub.** Tests run on this Mac, by hand.
