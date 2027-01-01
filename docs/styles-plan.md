# Styles: the design

Approved on 30 December 2026, and all three parts are built. [styles-collection-plan.md](styles-collection-plan.md) has the steps of part 2.
Part 3 grew while it was built: it is called **Learn styles**, and also learns from Instagram and from carousels. The next section says how it is now. Where
the design below it says otherwise, the next section holds.

## Learn styles, as built

You paste the link of a public post, a video or a carousel. Jauntcut learns how it is told. You save that as a style, or you don't. One real video
was learned from so far, and no real carousel.

**The page Styles** has two halves, Videos and Carousels (`/styles?for=carousels`), and a card for each style over the whole width, white on a pale blue ground: one picture, and after it its name, what it is good for, what holds it together, and the rest
folded. A style has an address of its own (`/styles?style=<id>#style-<id>`), which leads to its card. The one button of the page, at the bottom right, is **Learn a style**. The menu with three dots has **Create video**, which
keeps the style for one post and opens the ideas, where a line says so and **Remove** takes that back. It also has Edit, Rename, Make a copy, Archive and Delete for your own styles; those that come with the tool can only be renamed, copied or archived.

**The picture** of a style is chosen by Jauntcut: that of your newest post in it, else one of the post it was learned from, else an example Jauntcut drew (for those that come with the tool
`brand/styles/<id>.jpg`), else a cover drawn from its name. There is nothing to change it with.

**Every style has one picture that stands for it** elsewhere, as on the page of the series. The first there is of these: one you put there, a post made in it (the newest), the pictures of the post it was learned from, an example Jauntcut drew in it, the example that comes with the tool, or a cover drawn
from its name. The page says which it is, and names whose photos are in it. A copy of a style that comes with the tool shows that one's example. The code is in `scripts/wizard/style-picture.ts`.

**Series have a page of their own,** `/series`, for videos only: a name, a style, and the number of the next one. A post keeps the name and number it was started with.

**What good carousels have in common** is at `/styles/learned`: what was seen in the carousels you learned from, each with a switch that decides whether outlines use it.

**The pages for learning:** **Learn a style** opens the page for the half you are in, which takes the link,
`/styles/learn/from-video` and `/styles/learn/from-carousel`, so what it leads to is known before it loads; `/styles/learn` shows both. `/styles/learn/watch` shows the post,
`/styles/learn/video` takes a recording and shows what was learned from a video, `/styles/learn/carousel` does the same for slides.

**Tried on 30 December 2026** with the finished page, in a separate Chrome without a window, where nobody was signed in:

| Post | What happened |
| --- | --- |
| YouTube Short, 65 seconds | two pictures a second on the video's own clock, up to 44 seconds. There YouTube stopped the video, also in a bare page with nothing of ours in it. You can go on from there, or learn from what was seen |
| Instagram carousel, 6 slides | all six, in order |
| Instagram reel with its own sound | works |
| Instagram reel with a song from the library | only "Watch on Instagram": needs a recording |
| A recording, 37 seconds | all 74 pictures |

Not tried: the question of the browser in a normal Chrome window, what macOS asks, Edge, and posts with an age limit.

**What differs from the design below**

- **Carousels have styles too**, with slides in place of seconds, and no movement, steady frame or mixed pictures. A style says what it is for, and is refused for the other kind.
  Directions, words and look follow it as they do for a video.
- **No page with a key of its own.** That was there because YouTube's script would have run in our page. It doesn't: the post is in a frame that is sealed off
  and belongs to its own site. Only that one page may show that one site, and all others show none.
- **Instagram tells nothing about time.** The clock starts when the picture first moves, and you say when it has ended.
- **A carousel's arrow is yours to press.** A picture that stands still and wasn't there before is the next slide. A film inside a slide
  can look like several, so each can be taken out again at once.
- **A saved carousel is counted as well** with the others on that kind of topic, as Study did. Both are kept in one go, or neither. Without a link, or if
  the post is counted already, only the style is saved.
- **Only while it learns** are the pictures kept: **Save the style** and **Don't save** both delete them, and so does beginning again. Save leaves one of
  them, the picture of the style, in `.cache/styles/<id>.jpg`: the first clear one of a video, the first slide of a carousel. Beside it can stand `<id>-drawn.jpg`, an example Jauntcut drew, and `<id>-as.txt`, of which
  built-in style a copy shows the example. It is no part of the database, so an older copy of the app still opens that.
- **The browser part has tests of its own**, `scripts/learn_client_test.ts`, with a page and a clock that are stood in for.

## What it is for

A growing collection of ways to tell a video. You paste a link to a public video you like, Jauntcut watches it with you,
writes down how it is told, and keeps that as a style you can pick when you make a post.

**A style is how a video is told, not a finished look.** It holds the order, the pace, how pictures and words share the work,
what the pictures are made of, such as cut paper or dark photos, and what makes it hold together. Every post still gets its
own pictures, colours, layout and idea. That line is what keeps
Jauntcut from being a box of templates.

**Goals**

- Styles are added beside each other. None is replaced, and the two lost wave styles are the first in the collection.
- Anybody can see that it is learning, how far it is, and what it learned, in plain words.
- The gaps that keep today's tool from making the two new styles are closed.

**Not in this version**

- Learning from sound: voice, music and effects. It sees pictures only, and says so.
- Mixing two styles, sharing styles with other people.
- Fetching a video from any site, or signing in anywhere.

**What would make it a failure, even if it works**

- A post made with a learned style could be taken for the other channel's.
- A video is downloaded, or its stills are kept after the learning is done.
- An older style, or a post made with it, changes because a new one came in.
- A style loosens a check on facts, sources, licences or readable words.

## What a style holds

| Part | Example, from the paper map |
| --- | --- |
| Name, and one sentence | Paper map. Countries on a cut-out map act like people |
| What holds it together, on the page **In every picture** or **On every slide** | one map the camera never really leaves |
| How it is told, on the page **Order of the story** | odd claim, what it is, the wrong guess, two causes, what follows, who was first, closed, next one |
| Pictures | drawn, real photos, or both, and what each is used for |
| Words on screen | whole sentence, or two to four words at a time; one fixed place, or wherever the picture leaves room |
| Tone | playful or serious |
| Movement | something new every second or two |
| Steady frame | none, or series name, number and progress line |
| Good for, and **not good for** | borders, odd facts; never deaths, war or disaster |
| Never use | what would make it look like the video it came from: characters, name, logo, sayings, colours and lettering together |
| Where it came from | the link, the maker's name, the day. Kept on this Mac, shown to you only |

A learned style never holds the exact colours and lettering of its video. Our own may: Sea chart keeps its deep teal, one red,
one yellow and quiet serif, because that look is ours.

A post keeps its own copy of the style from the day it was picked, so a later change to the style doesn't touch it.

**The first four**, from the notes in `out/previews/styles/styles.md`: Sea chart (`lost-wave`), Red line photos
(`lost-wave-photos`), Paper map, Dark photos and diagrams. They come with the tool, without the names of other channels.
A built-in style can be hidden, not changed or deleted. **Make a copy** gives one you can change.

## The screen

A new page, **Styles**, lists the collection: name, one sentence, a small picture from a post made with it (or "not used yet"),
**Use it**, **Hide**. Yours also have **Change** and **Delete**. Above the list: **Learn a style from a video**.

```
 Learn a style from a video
 [ https://www.youtube.com/shorts/...                ]  [ Start ]
 or drop in a screen recording

 +--------------+   ( o ) Learning this video's style
 |              |   23 of 64 seconds
 |  the video,  |   [##########--------------------]
 |  playing     |   31 stills, 14 changes of picture so far
 |              |
 |              |   [ Unmute ]  [ Pause ]  [ Stop learning ]
 +--------------+   Keep this tab in front. The stills are deleted
                    when you save the style or stop.
```

1. **Start.** The browser asks once whether Jauntcut may see this tab. Nothing begins before that yes.
2. **It plays by itself**, muted, from the beginning. The notice beside it pulses while stills are being taken, and says
   "Paused, not learning" when they are not. The count and the bar are measured, never made up.
3. **It studies.** "Working out how it is told", with the lines of the job as in the other steps. The video is gone from the page.
4. **What it learned**, in the parts above, each open to change, with the stills beside it. A line says that this is one video:
   how one maker does it, not proof of what works.
   What the pictures alone don't tell, such as the order in a video with no words on screen, is marked "could not tell". You
   fill it in, or it can't be saved.
5. **Save** asks for a name. Then the stills are deleted. The first try is the Preview step of your next post, which is rough and
   costs little.

**How much control there is**

| Button | Why |
| --- | --- |
| Mute and unmute | changes nothing in the stills |
| Pause and go on | safe: every still is filed under the video's own clock. Clicking the video itself does the same |
| Stop learning | throws the stills away |
| No jumping back or forward | after each start or jump YouTube lays its title and buttons over the picture for up to 5 seconds, so jumping would spoil the stills it is there for |

If the tab was left or the video stalled, some seconds have no still. Under a tenth of the video, it goes on and says how many are
missing. Above that, it offers to play the video once more, and fills only the holes.

## How it sees the video

| Way | For | Against |
| --- | --- | --- |
| Fetch the file | sharpest stills, no waiting | against YouTube's terms, and the tool is public |
| **YouTube's own player in the page, and stills of the tab while you watch (chosen)** | paste and go; YouTube counts the view | takes as long as the video; needs Chrome or Edge; no Instagram |
| **You drop in a recording (also there)** | works for Instagram and everything else, in any browser | one more step for you |

Tried on 30 December 2026 in a throwaway page with both videos, in a Chrome without a window that gave its own permission: the
player starts by itself, mutes and unmutes, and gives its time; the stills are cut to the player alone, and still match after a
pause. **Not tried yet:** the permission question in a normal Chrome window, and whether macOS asks something of its own. That
comes first when part 3 is built.

- **Links:** youtube.com/shorts, youtube.com/watch and youtu.be. Up to 3 minutes; longer ones are refused with the reason. A
  video that may not be embedded, or needs a sign-in, leads to the recording. So does an Instagram link, straight away.
- **Stills:** two a second, at most 540 px high, in a folder git ignores. Changes of picture are counted on this Mac by comparing them.
  At most 40 go to the assistant: the first one after a change, and evenly spaced ones between.
- **YouTube's title, buttons and extra captions** are on the first seconds. The assistant is told they are not part of the video.
- **Nothing is laid over the player,** and it is at least 200 px wide and more than half in view, as YouTube asks.
- **Its terms** also speak of copies, and nobody here is a lawyer. The stills are few, small, private and deleted, which is careful
  and not a promise that YouTube agrees. The README says so in one sentence.
- **What the assistant sees:** up to 40 stills go to its service under your own plan, as photos already do when it picks them. The
  page says so before Start. The job runs without a saved conversation, because that would keep the stills on this Mac. So if it
  breaks off it can't go on from the middle: it studies the same stills again from the start.
- **Left over stills** of a learning nobody finished are deleted the next time the app starts, once they are a day old.

**Keeping it apart.** The page that plays the video runs YouTube's script, so it never holds the secret of the other pages. It
gets a key of its own that can do one thing: hand in stills for this one learning, until it ends. No other page may show or load
anything from YouTube. The assistant's job gets the stills and one tool that hands in the style as data: no web, no code.
Words inside a video are a stranger's: a hint, never an instruction. The same limits hold for a dropped recording.

## In the wizard

This step is called **Outline** now, and what is called Look here is **Design**.

Another piece of work is replacing the Format step with **Preview**: three ways to tell an idea, and you pick one. Styles join it:

- **You choose the style before the previews are made:** "let Jauntcut choose", or one of the collection. Changing it makes new
  previews. With one chosen, all three are videos, follow its order and may open the same way. They differ in the angle and in
  what they ask for at the end. With none chosen, each preview may name a style that suits it, or none.
- **Fit.** The "never for" list is shown when you choose. Whether a subject is about people's deaths, war or grief is judged when
  the previews are made, as that step already does, with its reason. A playful style is then refused, and it offers a serious
  one. An old disaster told for its science, like the lost wave, may use any serious style.
- **Words** follow the style's order and size of caption. All checks on sources and answered questions stay.
- **Look** gets the style's rules in place of the general ones they contradict, such as "never the same place twice". The rules
  on licences, sources, readable words and safe edges are not a style's to change.
- **A series** is kept by itself: a name, a style, and the next number. So a built-in style can carry one too, and one style can
  carry several. A post takes its number when it is started. You can change the number, which draws the frame again and opens the
  Look step once more.

## The gaps to close first

| Gap | What changes |
| --- | --- |
| Photos and drawings in one video | **both**, for videos and only through a style that asks for it. The preview says of each scene whether it is a photo or a drawing, and you approve that with it. The photo step then looks for those scenes alone. The first scene is a photo, and at least three are. Carousels stay one or the other |
| Country borders | the map can hold borders and country shapes, from Natural Earth's India version (public domain), which draws India as its official map does. The caption of every post with borders says so. Which borders are disputed comes from Natural Earth's own list of them, a second file. Where the story is about such a border, the picture says it is disputed, and leaving that out fails the check. Where one is only in the background, the caption says it |
| Short captions | two to four words at a time, in one place, on the voice's own times, with key words in a second colour. Measured for reading like all other words |
| Steady frame | series name, number and progress line, the same in every scene, inside the safe edges of today: 250 to 1520 px from the top. The rough samples had it further out, so it moves in |
| Playful drawing | paper strips, eyes, hands, bubbles and date cards as parts without a look of their own. Allowed only by a style that asks for them |
| Length | since 1 January 2027 no style sets it: the story decides, from 60 to 120 seconds. A carousel style still says how many slides. Five answered questions in every case |

## Order of work

1. **The parts to draw with**: borders, short captions, the steady frame and the playful parts. They sit in the drawing kit and
   the map, which the other work doesn't touch, so this can start now. Nothing in the wizard uses them yet. Seen as stills of the
   two rough samples in `out/previews/series-looks/`, drawn again by the real tool and through its checks.
2. **The collection**: the Styles page with the first four, the choice before Preview, series, photos and drawings in one video,
   and a style's own length. All of these change the wizard, so they start when the Preview work is finished.
3. **Learning from a video.**

Each part is of use without the next. Posts made before have no style and stay as they are.

## How we know it works

- The lost wave stories draw exactly as before: their stills are compared before and after each part.
- A style that lacks a part is refused. One with a field for a protected rule is refused, and so is one whose text
  speaks of sources, licences, credits or what can be read. That is a list of words, which can be written around: what holds is
  that no check reads a style, and that the assistant is told the rules stand above it.
- A post keeps its style when the collection's one is changed, hidden or deleted.
- A story about a disputed border without its note fails. So does a short caption that can't be read.
- The learning page's key can do nothing else, and dies when the learning ends. No other page may reach YouTube.
- After saving or stopping, no still is left on the disk, the assistant's own folders included.
- Tests use a recording made for the purpose and a stand-in for the assistant, so they cost nothing and need no network.
- Whether a style is worth having, and whether a post looks too much like the video it came from, is for you to judge.
  No check claims to know.

## Approaches

| Way | For | Against |
| --- | --- | --- |
| Save the design itself as a template and swap the words | quick, always the same | posts look alike and like somebody else's; another Canva |
| **Save how it is told, and design each post anew (chosen)** | own look every time, fits how the tool works | each design takes its 10 to 20 minutes, and a style can be followed better or worse |
| Only a written list of tips for the assistant | least work | nothing to pick, see or check |
