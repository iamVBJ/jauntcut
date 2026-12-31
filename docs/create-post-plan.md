# Create post: the design

Why **Create post** works the way it does. How to use it is in the [README](../README.md#create-post), and where each part
of the code lives is in the [blueprint](blueprint.md). "The assistant" here is the program the README tells you to connect.

## What it is for

The screen (`npm run app`) used to show only where each post stands. To make anything, you copied a request and pasted it
somewhere else. Now the screen is where posts are made: you choose, read and approve, and the assistant does the research,
writing and design behind it. It is for anyone who runs Jauntcut on their own Mac.

**Goals**

- One guided path from a topic to a folder ready to post by hand, for narrated videos and carousels.
- Topics fetched from the sources, or any topic you type.
- The assistant built in, on each person's own plan, with no key to get.
- It remembers what was covered, what you prefer and what it has read.

**Not in this version**

- Scheduling, sending, or connecting Instagram or YouTube.
- Reels from your own clips. They are made with the commands.
- Windows, a hosted version, or several people on one copy.

**What would make it a failure, even if it works**

- A fact without a source gets through unseen, or a check is loosened so that a step can be passed.
- Credits are spent, or a video is started, without you pressing the button for it.
- It covers the same topic twice without saying so.
- Jauntcut sees, stores or passes on somebody's sign-in.

## The steps

You can go back to any step you have reached, and forward only past what is approved. Some steps have another name on the page than in the code and here:
Directions is shown as **Outline**, Words as **Research**, Look as **Design** and Finish as **Final files**. Idea is one screen with the page Ideas.

| Step | You | The assistant | Jauntcut |
| --- | --- | --- | --- |
| 1. Idea | pick, or type a topic | shortlists the finds, researches your topic | fetches, searches, warns of repeats |
| 2. Directions | choose a style or leave it open; pick one of three, change one, or ask for others | three rough versions, slide by slide, with real photos | checks them, draws the strips, makes the post's folder |
| 3. Words | read, ask for changes, approve | writes with sources, rewrites lines | runs the script check |
| 4. Look | look, comment, approve | designs, looks at its own stills, fixes | draws and checks stills |
| 5. Voice (video) | confirm the credits, listen | nothing | looks at the ElevenLabs plan and records nothing on a free one, records, mixes the sounds |
| 6. Preview | watch it play or swipe through it, change words, a photo or a picture where you stopped, say it is right | nothing, or the change you ask for | plays the post live, checks the changed pictures again |
| 7. Finish | make the files, check the caption, put all files in one folder | writes a video's caption | makes the video or slides, packs them |

**Idea.** Exploring a topic brings back up to three angles. Each is a full idea and passes the same checks as a fetched one.
If the sources are too thin for three, it says so. An idea like one you covered gets a warning with a link, not a block.

**Directions.** It took the place of a step called Format, which only asked for video or carousel. Each direction says that itself, and why.
You can still choose by hand. For carousels they follow what the Styles page holds on [good carousels](director-plan.md#study) for that kind of topic, and name what they followed. More in [the director](director-plan.md). Drawn pictures and real photos are mixed only in a video whose style asks for both. With a [style](styles-plan.md) chosen, all three are videos told in it, and one that doesn't suit the subject comes back with the reason. Once there are words, the idea, the kind and the
language are fixed. Once there is a design, so is drawn or photos. **Make it another way too** starts a second post instead.

**Words.** They are settled before anything is drawn. A changed line appears beside the old one and must still match its
source. The check stops a number or visa rule without a source, and only lists other lines that have none. So the assistant
says of each why it states no fact, and you confirm that list. There is no way round a failed check.

**Look.** Photos are chosen first, in a step of their own, so a design is made for pictures you agreed to. The assistant says
its idea, then writes one scene at a time. Each is kept at once, so what is broken off costs one scene. It can draw only a
limited number of times, then stops and shows what is left. Every design is kept, so you can go back to the one before.

**Voice.** Record is the yes, after the exact words and about how many credits. It stays closed until Settings has the key. Right before it
records, Jauntcut asks ElevenLabs which plan it is, and records nothing on a free one or a trial: that plan allows no commercial use, and packing refuses such a voice.
Where ElevenLabs doesn't say, you do, for that day only.

**Preview.** The post plays in the page without being made: a video with its voice and movement, a carousel to swipe. It is put
together in a moment from the files as they are, so what you change shows at once. It opens as soon as there is a design, whatever is approved; until the
voice is recorded it is silent, on estimated times. It is no approval of its own: **It looks and sounds right** approves the look and
the voice together. What you type passes the same check as any other words. A page behind the old words stays only if you say it still
fits, and never for a number it doesn't give. Words the voice says have to be recorded again, which costs credits; changing only the
screen does not.
The design is code, so it runs in a sealed frame, at an address of its own that the app's page and its secret are closed to. It can
reach its own photos, sounds and typefaces, and nothing else. See `scripts/live.ts`.

**Finish.** The files are packed for posting by hand. **Mark as posted** asks where and when, so the post counts as covered. It then stands under **Posted** on the Posts page. The same button is on the page of every packed post, also of one made without these steps.

**Going back.** Changing something approved undoes its own approval and those after it. The screen says first what that costs.

## The assistant

### Three ways it could have been connected

| Way | For | Against |
| --- | --- | --- |
| A key in Jauntcut | simple to run | a cost for each use, and setting up |
| **Each person's own installed program (chosen)** | no key, uses the plan they have | needs that program installed and signed in |
| Working only from an assistant app | already there | no guided steps |

Jauntcut asks the program only whether somebody is signed in. It never reads an address, token or file of it, and has no login
form of its own. Keys in the environment are taken out before it starts, so that it can never charge one by surprise. All of
this sits behind one file, `scripts/assistant.ts`, so another way of connecting could replace it.

### How a job runs

- One assistant job at a time, and one heavy job at a time: drawing, recording, mixing, video, packing. The two can run side
  by side, so you can explore a topic while a video is made. A design job draws, so it needs both.
- What has to wait stands in line, says what it waits for, and can be taken out. **Stop** always works.
- Nothing can change a post while a job is working on it.
- When the plan's limit is reached, the job is paused with what it has finished. **Continue** goes on from there.
- If the screen is closed during a job, the job is listed as stopped at the next start.

### What a job may do

Web pages can hold text that tries to steer it, and design files are code that runs on your Mac. So no job gets both the web
and code:

| Job | Web | Can hand in |
| --- | --- | --- |
| Shortlist, Explore, New angle | yes | ideas, as data |
| Make three directions | no, only the two photo archives through our own search | three plans, as data |
| Learn a style | no, sees the stills or slides of one post | how it is told, as data. Its conversation is not kept |
| Write or change the words | yes | words, questions, sources, photo searches and a carousel's caption, as data |
| Pick photos | no, sees what Jauntcut found | which photo for which line, as data |
| Design or change the look | no | the scenes or slides, as code, and the map and sound settings, as data |
| Write a video's caption | no | the caption, as data |

- "As data" means through a tool that checks it and stores it. Jauntcut writes `story.ts`, `carousel.ts` and `post.ts` itself,
  with every word quoted.
- A job gets its own tools by name and nothing else: not your other connections, settings, hooks or notes. Jauntcut reads the
  list a job starts with, and stops the job if it is not exactly its own.
- No job can run commands, touch other files, record a voice, render, pack, approve, or read `.env`.
- Photo titles are strangers' words, so the design job gets only the picture and a name Jauntcut gave it.
- A design is checked for what it imports, and drawn in a browser that macOS keeps away from your files and the internet.
  Its author has still read words that came from the web. All this lowers the risk and does not remove it.

What was learnt by running the program against a stand-in, with traps laid for it:

- A failed job can still call itself a success. Go by the error flag and the exit code, never by that word.
- Every option has to be given again when a job goes on: none of them is remembered.
- To go on, a job has to be sent a new line. What its tools had handed in is still there, a half-written answer is not.

## Memory

| Way | For | Against |
| --- | --- | --- |
| Settings files only | readable, nothing new | weak search; the screen and a job can overwrite each other |
| **A database beside the post files (chosen)** | good search, safe when two write, nothing to install | needs a recent Node |
| Everything in a database | one place | rebuilds how posts work, for little gain |

It is `jauntcut.db`, using the SQLite inside Node, and git leaves it out. **Each thing has one home:** how far a post is comes
from its files, and the database never holds a copy of that.

| Kept | Used for |
| --- | --- |
| Ideas, and what became of each | the list, repeats |
| What was posted, where and when | repeats, results |
| Pages read, with the day | reading old facts again |
| Preferences, one sentence each | every writing and design job |
| Choices, such as language and voice, and what was seen of the ElevenLabs plan | defaults, and which recordings may be used |
| Approvals, with a fingerprint of what was approved | the steps |
| Jobs | progress, Continue |
| Results you type | ranking ideas |

- If an approved file changes by any route, its fingerprint no longer fits and the step opens again.
- Preferences are never guessed. After you accept a change you asked for in your own words, it offers to remember it.

## Now that the screen can change things

- Reading a page still changes nothing.
- Changes are accepted only from the screen's own pages: this Mac's address, the right origin, and a secret made at each
  start. Any other website is refused.
- A saved key is never shown again. The page only says that it is saved.

## How we know it works

Tests use stand-ins for the assistant and for the voice service, so they cost nothing. They cover: a step can't be passed with
a failing check; a changed file undoes its approval; a job's tools are exactly its list; a request from another site is
refused; a key never appears in a page, a log or an error; a repeat under another title is found; moving in keeps every idea
and result.

Tried by hand on 30 December 2026, with real pages:

| Tried | What came of it |
| --- | --- |
| Drawn look for a story of 23 lines | The first version failed after 28 minutes, so design jobs now save piece by piece. Later runs took 12 and 22 minutes and passed every check, though some words still lie over figures |
| Words of a photo carousel, 9 slides | 11 minutes, 10 sources, and four points on which the sources disagree, each shown |
| Photos for it | With wider searches, one for every slide in 5 minutes or less. One showed the wrong tram: whether a photo shows the right thing is for you to see |
| Design with those photos | 13 minutes and four drawings. A line ran through the words of one slide and no check saw it. That is caught now |
| Putting that right | 90 seconds. Only that slide changed. One of nine picture descriptions was wrong, so read them |
| The same post, on to the end | Approved and packed, from the idea to the files |

**Not tried yet:** a real recording, a whole video, and a plan's limit really being reached.
