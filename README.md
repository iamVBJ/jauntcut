# Jauntcut

Explain anything on Instagram and YouTube: history, science, farming, defence, the news, a trip. Every post is
designed for its subject, not filled into a template, and every number in a story or carousel needs a source.
Three kinds:

| | Starts from | You get | Guide |
| --- | --- | --- | --- |
| **Footage reel** | your photos, clips and a song | a beat-cut vertical video, 1080x1920, 60 fps | this page |
| **Story** | an idea: a place, a what if, how something works | a narrated video with maps, drawings and real photos | [below](#stories), and [docs/blueprint.md](docs/blueprint.md) |
| **Carousel** | a subject, a trip or a set of tips | 2 to 20 still slides with sourced facts | [docs/carousels.md](docs/carousels.md) |

It also [finds topics](#finding-topics), and packs what you approve so that you can [post it](#posting).

**[Create post](#create-post) does it step by step in your browser**, with Claude doing the research, writing and design
behind your choices, on your own Claude plan.

Website and install guide: [jauntcut.com](https://jauntcut.com)  
How the whole tool fits together: [docs/blueprint.md](docs/blueprint.md)

Lost track? `npm run status` lists every post, how far it is and the one thing to do next. `npm run app` shows
the same [in your browser](#create-post), with the pictures, and is where you make a new one.

Stories and carousels can be in English, Hindi or Marathi: [languages](#languages).

For footage reels:

- **Edits are code.** Each reel is one `reel.ts` file: clips, lengths in beats, speed,
  transitions, grade and title style. A Zod schema validates it before anything renders.
- **On-device vision.** Small Swift tools run Apple Vision and Core ML locally for subject
  cutouts, depth, saliency, faces, on-screen text, visual similarity and stabilisation.
  No footage leaves the machine.
- **Quality gates.** Every render runs derive -> layout -> check -> titles -> QA -> render -> QA and
  stops at the first failure: replaced footage or song, enlarged pictures, titles that are cut off or
  hard to read, repeated scenes, text over faces, frozen frames, file spec and leftover metadata.
  Skin tones, clipped highlights and loudness are warnings: they are listed, and don't stop it.
- **One system, many looks.** 11 title styles and 15 transitions besides the plain cut, each driven by something
  in the footage (a doorway, a camera whip, a light) rather than stock app effects.

Built with Remotion 4, React 19, TypeScript, Swift, Python (NumPy, Pillow) and ffmpeg.

## How it works

```
inbox/ --sort--> topics/<slug>/raw --media--> public/<slug> --review--> frame strips, scores
                                                   |
                       topics/<slug>/reel.ts  <----+  (you write the edit)
                                                   |
   derive (depth, cutouts, stabilised and slowed clips) -> layout (text placement)
   -> check -> titles -> qa --pre -> render (Remotion) -> Instagram copy -> qa --post
```

## Install

On a Mac, paste this into Terminal:

```bash
curl -fsSL https://jauntcut.com/install.sh | bash
```

It checks the Mac and Apple's command-line tools, installs Node, ffmpeg, NumPy and Pillow if
they are missing or Node is too old (Homebrew), clones Jauntcut into `~/jauntcut`, installs its packages,
downloads the depth model (checksums verified) and runs a self-check. It never uses `sudo`,
and running it again updates an existing install. Options: `--check` (report only, change
nothing), `--dir <path>`, `--no-depth`, `--yes`; pass them after `bash -s --`.
Read [install.sh](install.sh) first if you prefer.

## Requirements

- macOS 14 (Sonoma) or newer; Apple silicon recommended (Intel works, the vision steps are slower)
- The Xcode command-line tools (`swiftc`), for the analysis steps
- Node 22.16 or newer, but not 23
- ffmpeg and ffprobe (`brew install ffmpeg`)
- Python 3 with NumPy and Pillow (`pip3 install numpy pillow`)

| Works on | Commands |
| --- | --- |
| Any OS, once media is prepared | `npm run studio`, `npm run check`, `npm run typecheck` |
| macOS only | `sort`, `media`, `review`, `derive`, `layout`, `qa`, `render`, `frames`, `carousel`, `peek`, `titles`, `regress`, `timing-test`, `gates-test` |

What draws uses the macOS sandbox, and does not draw without it. The other macOS-only steps use
Apple Vision, Core ML, `sips` and `avconvert`. Each Swift tool
reads files and writes JSON or PNG, so a Linux version of any one step can replace it
without touching the rest.

## Manual setup

The installer does all of this; by hand:

```bash
npm ci                        # also generates src/topics.generated.ts
cp places.example.json places.json   # known places for the GPS sorter (optional)
```

For 3D moves on photos (`depth3d`), download Apple's Core ML build of Depth Anything V2
Small, `DepthAnythingV2SmallF16.mlpackage`, from
[apple/coreml-depth-anything-v2-small](https://huggingface.co/apple/coreml-depth-anything-v2-small)
into `.cache/models/`. Everything else needs no model download.

Your own topics, footage, music and `places.json` are git-ignored; only `topics/_template`
is part of the project.

## Workflow

```bash
npm run sort                  # inbox/ -> topics/<place>/raw by GPS and time
                              # inbox/<topic>/ forces that topic, GPS ignored
npm run sort -- --dry         # show the plan without moving anything
npm run sort -- --undo        # put the last batch back in inbox/
npm run rename-topic new-2026-10-12-1 night-market
npm run new night-market      # writes its reel.ts, and post.ts for the caption; also starts a topic without sorting (story and carousel: see below)
# put a track in music/, and media in raw/ if it was not sorted in
npm run media night-market    # convert media, analyse the beat
npm run review night-market   # frame strips, blur/shake, activity, internal cuts, burned-in text
# write the clip list in reel.ts (check fails videos that were not reviewed)
npm run studio                # preview and tweak
npm run render night-market   # checks, then renders out/night-market.mp4
npm run app                   # the same as status, as a screen in your browser
npm run status                # where every post stands and what comes next; a name after it: only that one
```

`status` works for every kind of post. It reads the files each time, so there is no list to keep up, and the
commands that make something end by saying the same next step. It knows nothing you did outside
the tool, like posting by hand.

`npm run media all` prepares every topic with footage; one that fails is named and the others go on.
`npm run render all` renders every reel that has clips, and stops at the first that fails a check.
A post you have only just started never stops the others: it is named and left out.

Footage from a place whose topic was filed away starts a new topic.

Once a reel, story or carousel is posted, `npm run post-topic <slug>` moves its topic, footage,
media, voice, stills, slides and finished files to `posted/<slug>/`. Nothing is deleted, and
`npm run post-topic <slug> back` puts it all back.

On the Posts page the same is in the “…” menu of each post: **Archive**, and **Restore** at the end of the page. **Rename** there changes what the app calls a post,
and what you say about it, not its files. **Delete**, or **Discard** for one that isn't
finished, removes a post with everything made for it, paid recordings too. It always asks first, and it can't be undone.

`npm run rename-topic <old> <new>` gives any of the three another name, with everything made for it.

## Finding topics

```bash
npm run ideas                 # candidates for the next weeks -> ideas/<date>/found.json
npm run ideas -- check        # takes in ideas/<date>/shortlist.json if there is one, checks and ranks the newest list
npm run ideas -- made 3 <name>            # a post that is there already was made from idea 3
npm run ideas -- for India, Australia     # who the ideas are for
npm run ideas -- about Oman, Japan        # the countries they are about, or: about anywhere
npm run ideas -- kinds what if, space     # the kinds of idea to look for, or: kinds all
npm run ideas -- in Hindi, English        # the languages of the questions, news and lookups read
npm run ideas -- choice                   # says what is chosen
```

**You choose the countries**, by their English names with commas between them. The choice stays until you
change it, and every run starts by saying it. Until you choose, ideas are for India and about anywhere.

- *for* sets whose questions, news and trending searches are read, and whose passport the visa questions
  are about. Trending searches are always read in the USA and UK too.
- *about* keeps dates, lookups, trending places, routes and festivals to those countries, and asks what
  people want to know about each. For each country it also judges up to 40 towns and 40 parks or rural areas
  with a usable guide on Wikivoyage. One that Wikipedia has in 30 languages or fewer counts as offbeat.

What is in other countries is counted, and what has no country on Wikidata is counted and kept in
`found.json`, so that nothing is left out unsaid.

**You choose the kinds** too, from twelve. Fewer kinds make a shorter run, and a list is only asked for the kinds it was
gathered for. The last seven need no place, so *about* does not narrow them.

**You choose the languages** from English, Hindi and Marathi. Until you choose, it is English. Hindi and Marathi each add:

- what people type into Google in that language, and the headlines and news of its Indian edition;
- pages looked up more than usual on its own Wikipedia, each with what it is called in English. Far fewer
  people read these than the English ones, so only each day's 100 most read are compared;
- for Hindi, its Wikipedia's "did you know". Marathi Wikipedia has none.

Dates, launches, festivals, routes and English Wikipedia are read whichever languages you choose. A list gathered in Hindi or
Marathi needs an idea in each. An idea in one says so (`language: "hi"` or `"mr"`), with its hook and questions in that
language, and the post you start from it is in it too. Its title and sources can stay in English. The typed questions may include
Hindi in Latin letters: people type it that way.

| Kind | In the list | Where candidates come from |
| --- | --- | --- |
| history and places | `story` | anniversaries with a place on the map, 2 to 6 weeks ahead; places looked up far more than usual on Wikipedia; trending Google searches that are places |
| where to go this season | `seasonal` | Wikivoyage's featured places for the next three months, judged on NASA's 25-year climate averages; yearly festivals on Wikidata |
| places few people know | `offbeat` | Wikivoyage's lesser-known picks, judged the same way |
| trip plans | `trip` | Wikivoyage's routes up to 800 km across, judged at the middle of their stops |
| travel tips | `tip` | what people type into Google, and two weeks of news on visas and new flights: leads only |
| what if | `whatif` | what people type into Google after "what if" |
| space and technology | `space` | rocket launches with a known day, asteroids passing by, NASA's news, anniversaries in science, science and technology headlines |
| how things work | `how` | what people type into Google after "how does", "why do" and the like |
| facts | `fact` | what people ask Google; subjects looked up far more than usual on Wikipedia, without people, shows and matches; Wikipedia's "did you know" |
| farming and food | `farming` | what people ask Google about farmers, crops, rice, coffee; two weeks of farming news; dates in farming |
| army and defence | `defence` | what people ask Google about submarines, jets, tanks, missiles, radar; two weeks of defence news; dates in military history |
| news explained | `news` | what Wikipedia's editors chose from today's news, world and national headlines, trending searches |

Lookups are ranked by how many times a place's usual day they reached. A place with fewer than 100 lookups
on a usual day is listed apart (`unknownBefore` in `found.json`), by how many people looked: there, even a passing link
makes thousands of times the usual. Look there too, for a place few people know.

**News here means the story explained**, not breaking news: what happened, why, and what it changes. It is told with maps,
charts and drawings. Don't make a picture that could be taken for a photo of the event, and don't use press photos.
Headlines and searches are leads: read the reports themselves. On health, law, money and politics, tell what
the sources say and give no advice; YouTube does not pay for made-up experts.

**Defence means how things work, and history.** Name whose claim it is: an army's numbers about itself, or about its
enemy, are a claim until someone else confirms them. Leave out where forces are now and anything that helps make or
use a weapon. Draw a battle or show it on a map; never make it look like footage. **On farming**, take the dose of a
fertiliser or pesticide only from the official page of the country it is for, and name that country.

A month is good when it averages 15 to 28 °C with under 90 mm of rain. That misses snow and
northern lights, which come from the festivals instead.

It needs no key. Each site is asked once a second at most, so a day's first run takes about ten minutes, or
fifteen with Hindi and Marathi; it
exits 1 and lists anything it could not read, and running it again asks only for that. Google's
suggestions and news feed are not official services, and may stop working.

You write the shortlist from what it found (the `Idea` type in `scripts/idea-rules.ts`): a hook, at
least four questions viewers will ask, a reason to post now and sources. A story also has its turn
at the end. The travel kinds say what they give the viewer, and whether they are a carousel or a
reel. The kinds without a place have a turn and say carousel or reel. The check also wants:

- **a score of 1 or 2** for surprise, now and fresh, and for map (stories), useful (travel) or show (the
  kinds without a place: can it be drawn?), and sources from two sites. A 0 on any of them fails;
- **when to go**, for places in season and trips: at least one of the next three months;
- **travel advice** from the UK and Germany, taking the stricter: a country either advises against is
  refused. Where part of it has a warning, `safe` says why this place is outside it, and the check
  prints what Germany says about it. No warning is not proof: search the place itself for news too;
- **an official page read in the last 14 days**, for every tip and every visa rule, and whose
  passport the rule is for. Whether the page really is the official one is for you to judge;
- **a source of its own** for the kinds without a place: Wikipedia, Reddit or a list of headlines is not enough. Defence needs two;
- **what is known, apart from what is a guess**, for a what if (`known`, `guess`), and an "if" in its hook (अगर or यदि, जर or तर);
- **the official page, read in the last 14 days**, for anything in space with a date: launches slip;
- **for news**, two sites that did the reporting, the day it happened (`happened`, 14 days ago at most), the day
  the sources were read (`read`, 3 days ago at most) and a day to post it by (`now.date`), within two weeks;
- **one idea of each kind** the list was gathered for.

Then pick one by its number in the check:

```bash
npm run ideas -- start 3 <name>          # story, carousel or reel after the name chooses another kind
```

It starts the post with the idea's title, hook, questions and sources in place, and marks the idea as picked. An
idea for a reel becomes a narrated video, unless you say `reel`, for your own clips. What the idea doesn't know,
like which words a source stands behind, is left empty for the check to ask for. News takes its last day along, as
`goodUntil` in `post.ts`: after it, no voice is recorded, and the post is not packed. For the others press **Save for later**, or
**Archive** or **Delete** in the menu with three dots, in [Create post](#create-post); ideas picked, archived or deleted are refused in later weeks.
The app keeps up to ten ideas in each topic, the newest first. When more come, the last ones go to the archive, and so does one that is
too late to post. Saved ideas stay, and so do those with outlines. An archived idea can be restored at the end of the page, and is then a saved one.

**The list learns from your posts.** It knows which idea a post came from when you began it with `start` or
in Create post; for a post you started yourself, say it with `npm run ideas -- made <number> <name>`. A week after posting, type in what Instagram or YouTube shows. This is done with the
command: the page for it is built, and put away for now.

```bash
npm run results <name> insta views=12.4K saves=310 posted=2027-01-26
npm run results               # every post, and what was learned
```

Once there are enough posts to tell, kinds of idea that do better on your accounts move up the list,
and kinds that do worse move down. Nothing is connected or sent:
[how it decides](docs/blueprint.md#learning-from-results).

## Stories

A narrated video about a real place, with no footage. You write `topics/<slug>/story.ts` (the
words, their sources, the questions a viewer will ask) and `scenes.tsx` (the picture).

```bash
npm run new <slug> story # starts story.ts, with notes on what goes where, and post.ts for the caption
npm run script <slug>    # is it 60 to 120 s, are 5 questions answered, does every number have a source?
npm run map <slug>       # the coastline it needs
npm run photos <slug> find "words"   # real photos and old pictures, with their licences
npm run frames <slug>    # stills, no video; before there is a voice, on estimated times
npm run voice <slug>     # records the voice; uses ElevenLabs credits, needs ELEVENLABS_API_KEY in .env and a paid plan
npm run line-voice <slug> as=<print>        # records one line on its own, or several with commas between; uses credits. The app fills in the print
npm run line-voice <slug> join as=<print>   # joins the lines that are recorded into the voice of the video; uses no credits
npm run sound <slug>     # waves, wind and effects under the voice
npm run studio           # watch it live
npm run render <slug>    # checks, then makes the video
```

Every step, and the parts for building scenes: [docs/blueprint.md](docs/blueprint.md).

## Carousels

```bash
npm run new <slug> carousel     # starts carousel.ts, with notes on what goes where
npm run carousel <slug> check   # the words, facts and days in topics/<slug>/carousel.ts
npm run photos <slug> near      # real photos taken at each stop, with their licences
npm run carousel <slug> look    # every slide side by side -> out/carousels/<slug>/look.jpg
npm run carousel <slug>         # slides, caption, descriptions and sources, if every check passes
```

Up to 20 still slides for an itinerary or a set of tips, designed for the place in
`topics/<slug>/slides.tsx`. What is checked, and why: [docs/carousels.md](docs/carousels.md)

## Languages

Put `language: "hi"` (Hindi) or `language: "mr"` (Marathi) in `story.ts` or `carousel.ts`, and write the words in
Devanagari. Without it, a post is in English. The checks then read that language: numbers in words or in either
kind of digits (`साढ़े तीन सौ`, `तीनशे`, `५ लाख`), prices, visa rules, sentences that end with `।`, and how long the
script takes to say. A post that reads as another language than its file says is refused. That is judged over the
whole post, so a single Marathi line in a Hindi one is not noticed, nor is a Hindi number word in an English one.

The typefaces are in `src/devanagari.ts`: Mukta, Baloo, Tiro Devanagari and Kohinoor Devanagari. The Mac brings
them, so there is nothing to install; if one is missing, the check says which to download in Font Book. A word
set in any other typeface, or with space between its letters, is refused. Ordinals such as `सातवाँ` or `सातवा` are
not taken for numbers, just as "seventh" is not. Whether the wording sounds natural is for someone who speaks it.

A footage reel can't have titles in Hindi or Marathi: they are drawn letter by letter, and the check says so. The
topic finder reads Hindi and Marathi sources once you choose them: [finding topics](#finding-topics).

## Create post

```bash
npm run app          # opens http://127.0.0.1:4321 in your browser; Ctrl+C stops it
```

Press **Create post** and go through the steps: seven for a video, six for a carousel, which needs no voice. Each opens when you have approved the one before it. Preview opens earlier, once there is a design.

| Step | You | Behind it |
| --- | --- | --- |
| Idea | choose a topic, then an idea from the list, or search for any topic of your own | finds new ideas, or reads up on yours and brings back three angles with their sources |
| Outline | choose a [style](#styles) or let Jauntcut choose, and the language; then choose one of three short outlines, built on what [good carousels have in common](#learn-styles), change one, or ask for three new ones. Or **skip the outline** and choose video or carousel, drawings or real photos, yourself | looks for free photos and thinks up three ways to tell the idea, slide by slide. Small copies go into `.cache/directions/`. If the photo archive is too busy, it goes on without and marks the places that still need a photo |
| Research | read the text line by line. Every line was checked against its sources as it was written, so only the doubtful ones have a yellow number. Press a line to open it: what is doubtful stands in the panel beside it, with its sources to look at. You reword the whole line, with a check and a cross on its right to save or cancel. Or let the wand make it weaker, shorter, simpler or correct while you go on with the next line. Its sources stay with it and nothing more is asked, but a new number that no source gives is not saved. A rewrite of the whole text shows only the lines that differ, old above new. **Viewer questions** and **Sources** are folded up beside the text until you open them, and an open line shows its own sources there | writes it from pages it opened, and holds every line against them in the same go. What they don’t say, and what it could not open, is marked yellow for you. A line you reword is not checked again. It can be wrong, so read the text once before you approve it |
| Design | with real photos, first choose and swap those, also with **a photo from this Mac**; then look at the pictures and ask for a change, or for a completely new design | designs the scenes or slides for this subject, and keeps every earlier design |
| Voice | press **Make the recording**, for a video, and listen | looks at your ElevenLabs plan first, records once for each yes with the voice you chose for that language in Settings, then mixes the sounds of the place. Where some lines were recorded before, it records only the others and joins all of them |
| Preview | watch it play, or swipe through it, before anything is rendered. Stop anywhere and change the words, the photo or the picture there | plays the real design live in the page, and checks what you changed |
| Final files | make the video or the slides, look at them, save the caption, then press **Save files**, which puts all of them in one folder, open it with **Show in Finder** and read **How to post it** | renders and checks, or exports the slides, and packs the post |

From Research on, what waits for you stands in a bar at the foot of the page, with the one button that is next: **Next**, on every step. In Research
it can be pressed at any time: if lines are left to check, it lists them, and one press on **Accept all** confirms all of them.
The steps at the top lead back, also to the idea and the outline. Only a real problem, or a text that is still being written, has to be finished first.

**Claude** does the research, writing and design through Claude Code on your Mac, signed in as you: it uses your own
plan's limit, and there is no Claude key to get. If the limit is reached, the job waits and says until when. Without Claude,
the commands below still work. **ElevenLabs** records the voice and needs its key, saved under **Settings, Voice**: it goes
into `.env`, and no page shows it again. In the app a video can be started only once there is a key. A carousel needs none. It uses credits, so nothing is recorded without your press.

**A voice from ElevenLabs' free plan may not be used in posts,** also not after you pay. So Jauntcut looks at your plan when you save the key, each time you open
**Settings**, and right before each recording, and records nothing on a free plan or a trial. No date is typed any more. If you limit what the
key may do, it must still be allowed to make speech, and to read your voices and your account. If ElevenLabs doesn't say which plan you have, Jauntcut asks
you, and your answer counts for that day only. For a recording made before Jauntcut looked, the Voice step asks whether you had a paid plan on that day.

**You can hear one line of a video before the whole text is recorded.** Each line in Research starts with a play button. Where nothing is recorded yet, it first asks and says what it costs. Each recording is kept in
`topics/<slug>/takes/`, so the same words by the same voice are not paid for again, unless you ask for a new recording. If you change one line, only
that line has to be recorded again. The others are taken from the recordings that are there, also from one of the whole text, as long as a pause is
heard before and after the line. If you record a line again while the whole text is recorded, the Voice step names that line, and says which other
lines have to be recorded too before the video can use it. If you change the text back, `npm run voice <slug>` uses the recording of the whole text
that is kept, also one that was joined from lines, and nothing is charged. If there is none but every line is recorded, it joins them. When every line
is recorded, **Join the lines** makes one recording of them, with about half a second between two lines. That uses no credits. **Record in one go**
always makes a new recording. It can sound smoother, and costs the whole text. If lines were recorded on different days, you need a paid plan on each
of those days.

A job can use only the tools Jauntcut gives it. It runs no commands and reads no files of yours. A job that reads the web can't write
code, and the one that writes a design can't read the web. A design is code, though, which then runs on your Mac to be drawn. It is
checked first and refused if it reaches for files or the internet, and it is drawn in a browser that macOS keeps away from both. That
lowers the risk a lot and can't remove it. A source counts only if the
page was really opened. Whether the page says what the line says is for you to read.

The other pages:

- **Posts** shows what is in progress first, then what is finished, a few ideas to post soon, and what is posted. Each post says how far it is and what is
  next. After you posted one, press **Mark as posted** on its page: you can change the app or the date later, take it back, or add another place.
- **Ideas** is the same screen as the first step: the topics, the list with a search, and the idea you chose. Most ideas are good on any day. Only one that goes out of date
  says until when, and one that is too late stands at the end. Once a day, while it is open, the app runs `npm run ideas` by itself, so that **Get ideas** has
  everything at hand. That reads public pages only and uses nothing of your plan. **Get ideas** does use it: up to three searches go side by side, each for
  topics of its own, and the page shows them as one. What it brings waits at the top until you add it to your list, one by one or with **Add all**. What you didn't add goes to the archive when the next ideas come, and 30 days after it was found it is removed. A subject that waits, was used, archived or deleted isn't brought again, unless there is something new to tell. **Stop** ends all of them, and **Continue** goes on with what is not done.
- **Series** and **Styles**, [below](#styles).
- **Settings** has a part each for Claude, the voice, the ideas you get, and the backup. Under **Voice** your ElevenLabs account comes first.
  Once its key is saved, the voices stand below it, one for each language with a sample to play. Each language starts with a voice of
  ElevenLabs' Voice Library, from `scripts/first-voices.ts`. **Change voice** opens a list of the voices for that language alone, from your
  account and from the library. ElevenLabs' own default voices are left out, because it ended them on 31 December 2026.

How posts did, with their views, has a page too. It is put away for now, with `views` in `scripts/later.ts`. The numbers, the command and the ranking of ideas stay.

The screen only answers this Mac, and no website can press its buttons or read its pages. Other programs and other accounts on the same Mac could:
stop it with Ctrl+C when you are done if you share the Mac.

### Styles

A style is how a video or a carousel is told: the order, what the pictures are made of and how the words stand. How long a video gets is up to its story, from 60 to 120 seconds. It is no
finished look. Each post still gets pictures, colours and one idea of its own. For videos the **Styles** page has four to begin with: Sea chart,
Red line photos, Paper map, and Dark photos and diagrams, which is the only way to have real photos and drawings in one video.
The page has a half for videos and one for carousels, and one card for each style: a picture of it, and beside it what it is good for and what holds it together. **See all details** opens the rest, also what it is not good for.

- **Create video** (or **Create carousel**), in the “…” menu of a style, takes you to your ideas, and the post you start there gets this style. A line above the ideas says so, and **Remove**
  takes it back. If an idea already has outlines in another style, the page says so and offers to make new ones. A playful style needs an outline, because that is where it is checked. You can also choose a style with the outlines.
- Jauntcut chooses the picture of a style: that of your newest post in it, else one of the post it was learned from, else an example.
  With none of these it has a cover drawn from its name. Under **See all details** the page says which it is.
- Every style can be renamed or archived from its “…” menu. The four that come with Jauntcut can't be changed otherwise or deleted: press **Make a copy** and change that.
  A post keeps its own copy of its style, so renaming, changing or deleting one later touches no post.
- A playful style is refused for a subject people were hurt by, and a serious one is offered instead.
- A **series** has a name, a video style and a number that goes up by itself. It has a page of its own, **Series**: create one there, and press **Create video**.
  You can change the next number there, and the number of a post under Design.
- Countries on a map have their real shape. They need two files of borders on this Mac: `npm run map` names them and where they
  are ([more](docs/blueprint.md#country-borders)). Without them a map shows coasts only.
- No style changes the checks on sources, licences, numbers and what can be read.

Jauntcut checks that the parts a style needs are there. Whether the style was followed well is for you to judge.

#### Learn styles

At the bottom right of the Styles page, **Learn a style** takes the link of a post you like. Jauntcut works out how it is told, and shows you.
You put right what is wrong, then press **Save the style** and give it a name, or **Don't save**. A name is suggested.

| The post | How it is seen |
| --- | --- |
| A public YouTube video, up to 3 minutes | it plays in the page, and two pictures a second are taken while you watch |
| A public Instagram carousel | you press its arrow from slide to slide, and each is taken. A picture that is no slide can be taken out again |
| A public Instagram reel | you press play. One with a song from Instagram's library plays only on Instagram: use a recording |
| Anything else | for a video, **add a screen recording**; for a carousel, **add screenshots** of 3 to 20 slides |

An Instagram link with `/p/` can be a video or a carousel: it is what you chose. The link of a video doesn't open under **Learn from a carousel**, and you are
led to the other page.

- A link needs Chrome or Edge. The browser asks first whether Jauntcut may see this tab, and only the post itself is taken. Nothing is downloaded, and
  you sign in nowhere.
- The pictures, at most 40 of a video, go to your assistant's service under your own plan. The link doesn't, but a name that can be seen in the pictures
  does: Instagram shows the account and its likes around a post. They are few, small and private, and deleted once you save the style or don't, or
  once they are a day old, at the latest when the app is next open. All that stays of a saved style is one small picture, below. The conversation isn't saved on your Mac. The terms of YouTube and Instagram are for you to read.
- When you save, Jauntcut keeps the first clear picture of a video, or the first slide of a carousel, as the picture of the style, until a post you made in
  it takes its place. It stays on this Mac, in `.cache/styles/`, never in git, and goes when you delete the style. It can show a name that stood in the
  pictures. If it can't be made, the style has a cover drawn from its name.
- It learns how a post is told, not its words, pictures, exact colours or lettering. It hears nothing. What pictures alone don't tell, you fill in.
- One post is no proof of what works. So a saved carousel whose link you gave is also counted with the others on that kind of topic: a place to go, history, how things
  work, news. What is seen in five posts from three accounts, and in more than half of those that could tell, is listed under **What good carousels have in common**, and the
  outlines of your next carousel are built on it. It starts with nine travel carousels. Each has a switch to turn it off, and you can take a post away.

### What it remembers, and keeping a copy

Ideas, what you covered, your choices, styles, series, carousels it learned from, approvals and results are in `jauntcut.db`. The first time you run this version,
what was in `ideas/` and `results.json` is read into it, and those files are kept in `ideas/before-database/`.

**Settings, Backup** copies it with your posts, photos, sounds, packed files and the pictures of your styles to a folder you choose, on another disk if you can.
Finished videos in `out/`, your own clips in `inbox/` and songs in `music/` are not in it, and neither is your key.

To bring a copy back: stop the screen with Ctrl+C, move the present `jauntcut.db` and any `jauntcut.db-wal` and `jauntcut.db-shm`
out of the folder, then copy everything inside the backup into Jauntcut's folder, also the hidden folder `.cache`
(in Finder, Cmd+Shift+. shows it): the pictures of your styles are in there. Start the screen again and save your key once more.

## Posting

```bash
npm run pack <slug>                 # files, words and steps in one folder, to post it by hand
```

Reels and stories are for Instagram and YouTube Shorts, carousels for Instagram. You post them yourself,
and nothing here is connected to an account. What is in the folder, and what is refused:
[docs/posting.md](docs/posting.md)

**If you had posts sent at a set time with an earlier version,** cancel what is waiting before you
update. It goes out otherwise, and the command to cancel it is gone: [how](docs/posting.md#if-you-had-posts-sent-for-you)

## From an assistant app

```bash
npm run mcp -- setup                # prints what to paste into the app's MCP settings
```

An app that speaks MCP can then write the files, run the checks and look at the stills for you. It
asks before it spends voice credits or renders, and it can't send a post: [docs/mcp.md](docs/mcp.md)

## Trending / Instagram audio

You add the real sound in Instagram; the reel is cut to a guide copy of it.

```bash
npm run song -- search "funkytown lipps"        # find it (metadata only)
npm run song -- add 1440894579 funkytown        # save to music/funkytown/
# In Instagram: open the trending reel's sound -> Use audio. Start a screen
# recording, THEN press play on the sound. AirDrop it to inbox/_audio/.
npm run song -- guide funkytown inbox/_audio/rec.mov   # exact snippet, beats
```

Then in the topic's `reel.ts`: `music: { song: "funkytown", mode: "instagram" }`.
`npm run render` cuts to the guide's beats; `out/<slug>.mp4` keeps the guide audio
for checking, `out/instagram/<slug>.mp4` has NO audio, and
`out/instagram/<slug>-audio.txt` says how to add and line up the sound.
(`npm run song -- preview <slug>` uses Apple's 30 s preview instead; it's a
download, and Instagram's snippet may start elsewhere, so alignment is by ear.)

## Editing tools (per clip in reel.ts)

| want | write |
|---|---|
| trim | `startAt` + `beats` |
| speed / ramp | `speed: 1.5`, `ramp: { atBeat: 2, speed: 2 }` |
| real slow motion | `speed: 0.5, smooth: true` (interpolated) |
| reverse | `reverse: true` |
| steady a shaky moment | `stabilize: true` |
| transition in | `transition: "dissolve" \| "dip-black" \| "dip-white" \| "zoom" \| "blur" \| "whip"` |
| colour | `grade: { exposure: 0.3, temperature: -0.2, tint: 0.1 }`, or `grade: "none"` for footage graded elsewhere |
| one look across the reel | `python3 scripts/grade_match.py <slug>`: measures every clip and prints per-clip `grade` suggestions; advisory, keep each place's real tone |
| its own sound | `sound: 0.6` |
| whip that follows the pan | `transition: "whip", transitionDir: "right"` (way the picture moves; gap-free, motion-blurred) |
| glitch cut | `transition: "glitch"` (red/blue split + jitter; avoid: reads as an app template) |
| zoom punch on every beat | `pulse: 0.04` |
| impact shake | `shake: 1, shakeAtBeat: 0` |
| freeze frame (push-in) | `freeze: { atBeat: 4 }` (holds from that beat to the clip end) |
| palace title (French luxury) | reel-level `titleStyle: "palace"`: hook splits at its comma into spaced Bodoni Moda capitals that settle ("VERSAILLES") and an italic line |
| portal transition | `transition: "portal", portal: { x, y, w, h }`: the next shot fades in inside a soft-edged, arch-topped opening of the previous shot (a doorway) and the camera pushes through without ever slowing; the next shot keeps moving forward (ends 1.1x closer) and the rest of the frame dissolves in at the end (a hard pop, an ease-in pause and a settle-back stop read as a jump) |
| push into a portal | `motion: "push-into"` with `focal` on the doorway: zoom that moves from the first frame and keeps accelerating (1.6x over the clip and its transition), so it builds into the portal as one move (a steady zoom then a fast portal felt like two moves); re-measure the portal box at the cut (the door is bigger). Time the portal to whole beats (`transitionSeconds` = 2 beats): 0.8 s rushed a 91 BPM song |
| no place tag under the title | reel-level `placeTag: false` (Versailles; the exhale title never has one) |
| photo moves that never stop | reel-level `photoMoves: "continuous"`: pushes, pans, pulls and parallax run at constant speed through the cut instead of easing to a stop (Versailles). Standard when cutting on motion |
| light bloom transition | `transition: "bloom", at: { x, y }`: a light in the previous shot swells to fill the frame and this shot emerges from the glow (rejected on the spa reel: reads as an app effect) |
| water ripple transition | `transition: "ripple", at: { x, y }`: this shot spreads out from a point (water) behind a soft rippling wavefront (rejected on the spa reel: reads as an app effect) |
| frame portal | `portal: { ..., arch: false }` for a rectangular opening (a painting, a window); give the previous clip `freeze: { atBeat: <its beats> }` so it holds still while the camera pushes in. Only where the story goes through the opening: the spa painting -> tray portal read as an effect with no meaning |
| 2.5D parallax on a photo | `parallax: { amount: 0.06, x: 0.5, y: 0.95 }`: the subject (Vision cutout) lifts off the photo and moves a little faster than the background |
| 3D camera move on a photo (depth) | `motion: "still", depth3d: { amount: 0.18, x, y }`: a depth map (Depth Anything V2 Small, Apple's Core ML build in `.cache/models`, `scripts/depth.swift`) cuts the photo into slices; nearer slices push in faster, like a slider shot. Far depth (sky) is one flat plane (slicing it streaked the clouds). Use where Vision's subject cutout picks the wrong thing |
| Real iPhone depth | `depth3d: { ..., phone: true }` (or the file name of the unedited original of an edited photo): uses the depth the iPhone recorded with the photo (`scripts/phonedepth.swift`) instead of the estimate. Portrait/dual-camera HEICs carry it; measured, not guessed |
| Rack focus (photo) | `depth3d: { ..., rack: { from, to, blur, start, end } }`: focus pulls from depth `from` to `to` (0 = far plane, 1 = nearest) between those fractions of the clip; each depth slice blurs in proportion to its distance from the focus plane (Versailles: statue -> palace) |
| title standing behind the subject of a photo | `behind: { text: "FULL THROTTLE", y: 0.54, size: 80, color: "#C83A46" }` (colour sampled from the photo reads and matches better than white over a light background) (Vision cutout; y = ground line the letters rise out of, before `zoom`) |
| text set into the scene (video) | `scene: { text: "CHIANG MAI", x: 0.5, y: 0.8, size: 180, atBeat: 0.5 }`: motion-tracked to the ground it stands on, letters rise out of the ground line (`sinkAtBeat` sinks them back; `followX: 0` keeps it centred on screen while the camera pans), moving subjects pass in front (per-frame Vision cutouts); `erase: true` = the subject wipes the letters away as it drives through |
| smooth a 30 fps clip | `interpolate: true` (motion-interpolated 60 fps copy for ramps). Very fast pans tear: there, play real frames at 2x or 1x (even cadence on 60 fps). Slow motion: 0.5x on 60 fps, not 0.75x |
| subject wipe | `transition: "subject-wipe"`: the next shot opens behind the previous shot's moving subject (rejected on the circuit reel: read as a frame wipe) |
| speed ramp into / out of a whip | `rampOut: 3` on the clip before, `rampIn: 2.5` on the clip after (`rampBeats`, default 0.75) |
| breath title (spa, wellness) | reel-level `titleStyle: "breath"`: hook in light Cormorant Garamond italic, letters come out of a blur one by one like a slow exhale, small widely spaced Jost tag under it |
| exhale title (spa) | reel-level `titleStyle: "exhale"`: lowercase light Jost in two staggered left-aligned lines split at the comma, no place tag; letter spacing widens the whole time (a long exhale), leaves like mist. Breaks the centred title + tag layout every other reel uses |
| race title (motorsport) | reel-level `titleStyle: "race"`: hook in Anton capitals slanted like livery lettering; each word drives into its own slot on the half-beat and they drive off right at the end (circuit) |
| hand title (art / craft places) | reel-level `titleStyle: "hand"`: hook handwritten in Caveat, each line written on at writing speed, slightly tilted, no place tag (Artistic Village) |
| sketch-to-paint transition (photos) | `transition: "sketch", transitionSeconds: 0.96`: paper fades over the previous shot, a pencil sketch of the photo draws itself (strongest lines first; `scripts/sketch.py` via derive), then colour blooms out from `focal` like a watercolour wash. Use at 1-2 meaningful moments, not every cut, and only where drawing/painting is the story (it was wrong after the ceramic painters) |
| glaze transition (painted ceramics) | `transition: "glaze", glaze: { x0, y0, x1, y1 }`: the photo arrives unpainted (pale grey, like white bisque) and colour is dabbed on in soft round touches across the glaze area, then the rest colours in (Artistic Village: painters -> their ceramics board) |
| real motion blur on a moving title | race titles get it automatically: Remotion's `HtmlInCanvasMotionBlur` (`@remotion/motion-blur`, experimental; 12 samples, 180-degree shutter). Keep shadows outside the blurred layer (they leave boxes inside it) |
| graphic match cut | `transition: "match", match: { from: { x, y, r }, to: { x, y, r } }`: a round shape in the previous shot (a chandelier) is held on the same spot as a round shape in this one (a foot bath) while one dissolves into the other, then the frame glides to this shot's own framing |
| light-order dissolve | `transition: "luma"`: the previous shot gives way brightest areas first, so this shot seeps in through the highlights (soft, for calm reels; 1.2-1.4 s) |
| photo that arrives moving | `settle: { x: 0.08, y: 0.05, beats: 3.5, turn: 4 }`: across a dissolve, the photo carries on the previous shot's real camera move (starts offset, lands with a fast-to-soft ease) and keeps turning slowly overhead; cover zoom is automatic per frame (eases off as it lands) and counted in the upscale check. Match the direction to the outgoing shot's drift (spa: the camera turning down from the painting -> the tray drifts up-left) |
| shutter title (a window shot) | reel-level `titleStyle: "shutter"`: upright Cormorant Garamond; the words open from the centre outward like shutters parting, and leave by growing and softening as the camera carries on through them (tree house) |
| lift title (flying, take-offs) | reel-level `titleStyle: "lift"`: Inter capitals rising into place left to right with a small overshoot, like a wing inflating; at the end they keep rising out of frame (paramotoring) |
| air title (flying, soaring music) | reel-level `titleStyle: "air"`: thin Jost capitals, widely spaced, set in the sky; letters come out of blur from the centre outward, the line drifts up as its spacing opens, and dissolves back into blur at the end (paramotoring, replacing "lift") |
| lockup title (film-title lockup) | reel-level `titleStyle: "lockup"`: first word in small spaced Inter caps over the rest in a large Instrument Serif italic; the small word settles in, the big letters rise out of blur, the lockup lifts and fades at the end (paramotoring) |
| ink title (old villages, Asian mood) | reel-level `titleStyle: "ink"`: hook in Yuji Syuku brush lettering, written on left to right behind a ragged brush edge while the ink settles, then a vermilion seal with the place's city stamps beside it (Mae Kampong) |
| painted look (anime background painting) | clip `paint: 0.55`: colour flattened by edge-preserving blurs, thin ink lines, soft bloom, mixed with the footage at that strength; rendered by `npm run derive` (Mae Kampong) |
| lanterns coming up | clip `glow: { from, to }` (videos): a warm bloom on the highlights that grows across the shot, rendered by `npm run derive` |
| drifting mist | clip `mist: { amount, y }`: two layers of soft noise drifting sideways in a feathered band at height y; carries on across cuts |
| footage wider than 9:16 (GoPro) | `reframe: { x0, x1 }`: the crop's centre glides across the frame at constant speed; aim it off the rider onto the view, or shots from a boom-mounted camera all look alike |
| cut to the song's structure | find the drop (bass-band onset) in the full song, start the guide so the key moment lands on it (`npm run song -- file <slug> <file> --start S --drop S`), and start it exactly on a beat (firstBeat 0): cuts are offset by firstBeat in Instagram mode. Paramotoring: the lift-off on the drop at 1:20.02, the reel on 1:12.8-1:45.0 |
| no opening title | `hook: ""`: no text and no darkened band |
| two look-alike shots of one long take | `allowSimilar: [{ a: "FILE@startAt", b: "FILE@startAt", reason }]` names single clips of one file; QA still lists them as warnings with the reason |
| cinema grade (film look) | reel-level `grade: { ..., film: { curve, fade, roll, split, shadows, highlights } }`: filmic S-curve with lifted blacks and white roll-off, teal shadows and warm upper mids (skin) by split toning; skies keep their colour. Paramotoring: `curve 0.7, fade 0.04, roll 0.04, split 1.0, lift 0.15, deep 0.45` (`lift` opens the lower mids so darker skin is not pulled into shadow; `deep` keeps the teal in true shadows). Check faces graded vs ungraded. Footage that arrives already graded gets a per-clip `grade: { saturation, exposure }` to sit with the rest |
| low-resolution footage you choose to keep | list the file in `topics/<slug>/lowres.txt` (media prepares it at its own size instead of skipping it) and give its clips `allow: ["upscale"]` (check reports the enlargement as a warning with the factor) |

Reverse / smooth / stabilise are pre-rendered by `npm run derive` (the render runs it).

Pacing per reel: `style: "calm"` (default, cinematic) or `style: "energetic"` (fast
beat cuts: shorter shots allowed, shorter holds required). Limits in `src/config.ts`.

## Footage edited before it arrives

Works like raw footage. Drop it in `inbox/<topic>/` (exports usually lose GPS).
`npm run review` finds cuts inside a file (shots never span them) and burned-in
captions/watermarks; HDR exports are converted to SDR; 1080x1920 exports are held
still automatically (no room to zoom without upscaling); use `grade: "none"` if
it's already graded.

## Quick checks while editing

Run one of these at a time: `peek`, `frames`, `carousel` and `render` share one work folder
(`.cache/bundle`), and a second one started meanwhile can break the first.

- `npm run peek <slug> 7.5 12.2 | 5.6-7.9 | clip:4 [text]`: labelled frames of any moments
  in a few seconds (out/qa/<slug>-peek.jpg), instead of a full render.
- `npm run titles <slug>`: whether every title can be read and fits the screen, measured on the real drawing.
  Rendering runs it too.
- `npm run regress -- compare <slug>`: only the reels you name (a full check of every reel takes longer).
- `python3 scripts/grade_match.py <slug>`: measures each clip's colour against the reel and
  prints suggestions only (applying them wholesale flattened the circuit reel: judge by eye).

## Safety nets

- `npm run regress -- save|compare`: renders 1 frame/s of every reel; proves an
  engine change didn't alter existing reels. A reel that was never saved is reported and fails, not skipped.
- `npm run timing-test`: exact frame-number test of speed, ramps, reverse, slow-mo.
- `npm run gates-test`: proves the gates report what they can't check (unreviewed footage, a silent upload copy, replaced footage, a lost sound).
- `npm run reel-test`: proves that replaced footage and songs are noticed, and that sorting and installing don't say all is well when it isn't.
- `npm run topic-test`: proves that starting, renaming and filing away move the right files, and that `status` names the step that really comes next.
- `npm run path-test`: runs the commands one after another in a copy of the project, and proves that what one leaves, the next can use.
- `npm run title-test`: proves that a title that is cut off or can't be read is caught, in every title style. It takes 2 to 3 minutes.
- `npm run drawn-test`: proves that words lost in a drawing, or covered by it, are caught in narrated videos and carousels.
- `npm run wall-test`: proves that a design (`scenes.tsx`, `slides.tsx`), which is code, runs only in the browser that
  draws it, and that this browser can't reach the internet, your files or your keys. The studio is outside that wall:
  it shows every design in your own browser, so open it only for designs you trust.
- `npm run qa <slug> --pre` also checks the picture: burnt-out highlights (over 3% of
  the frame) and crushed blacks (over 10%) per clip, and skin tones on every real face
  (vectorscope hue within 123+-12 deg, not over-saturated, not in shadow or burnt out).
  A face that isn't skin (a painting) is marked `allow: ["skin"]` and still listed.
- `npm run check` also checks reading speed: on-screen text at most 17 characters/s.

## Rules the scripts enforce

- Originals in `raw/` are never modified.
- HEIC becomes sRGB JPG. Video becomes H.264 SDR bt709. HDR video is flagged
  and skipped if this ffmpeg can't tone-map it.
- Nothing is upscaled: media under 1080x1920 is skipped, and `npm run check`
  fails if a crop or zoom, including the one that steadying adds, would enlarge a source past 1:1.
- Footage or a song replaced after `npm run media` fails `npm run check` until it is prepared again.
- Every cut lands on a beat of the track. `npm run check` also fails if a clip
  runs past the end of its video or the music is too short.
- Export: h264, crf 14, yuv420p, bt709, JPEG frames at quality 100.

## License

Code: MIT, see [LICENSE](LICENSE). Fonts in `public/fonts/` are under the SIL Open Font
License 1.1 (texts in `public/fonts/licenses/`). Remotion has its own license: free for
individuals and small teams, a company license above that; see
[remotion.dev/license](https://remotion.dev/license). No music is included.
