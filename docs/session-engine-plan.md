# Sessions: the plan

**Goal:** every post keeps what was decided, across steps, stops, plan limits and restarts. The app decides when to go on with a
session, when to start a new one, and what a new one is told.

**How:** the post's decisions are kept by the app. A session is only a worker that reads them. So a session may end at any time
and nothing that matters goes with it.

Steps 1 to 3 are built (`scripts/sessions.ts`, `scripts/wizard/decided.ts`, `scripts/runner.ts`), and the one real comparison was made on 1 January 2027: see step 2. The copy made before the database was upgraded (`jauntcut.db.version-4`) keeps what stood in it then, also of posts that are deleted later, until that file is deleted. "The assistant" is the installed program, as in `scripts/assistant.ts`.

## What was measured (1 January 2027)

The real program (2.1.231) against a stand-in for its service, and the jobs on record.

- Program and tools are ready 0.5 to 0.8 s after a start. The rest of the wait, 2 to 11 s, is the first answer. Keeping the program open
  saves that half second and holds about 450 MB, so it is started for each step, as now.
- A session that is reopened (`--resume`) has its whole history and asks its next question after 0.25 s, also from another folder.
  Tools, rules and earlier messages are sent as before, so the service should know them again. The real comparison showed it: see step 2.
- What was done is on disk about 0.15 s later. A normal Stop loses nothing.
- Size at the end: text 62k tokens, fact check 48k, idea search 155k, one line 10k to 17k. Every answer reads all of it again.
- Within the hour, going on with a 62k session costs about the same as a new one for a line change. After that it costs about seven
  times as much. So the gain is memory and fewer pages read twice, not money.

## The parts

### 1. Decisions (belong to the post)

Most of them are stored already. They are read when needed, never copied into a second list that could disagree.

| What | Where it is |
|---|---|
| Idea, its questions and sources | `ideas` |
| Chosen outline, the two others, what was said of them | the post's `directions` job |
| Wishes, versions offered | `jobs` |
| Words without a source, yes and no | `nosource` |
| Approvals, standing wishes, style, look | `approvals`, `preferences`, the post's files |
| The words as they are | the post's files: these are the truth |

Two things are missing and are added:

- `outcome` on a job: used, turned down, or overtaken by something else. Today "Use" and "Keep mine" leave the same mark.
- `edits`: that the person typed a line themself, or put an old one back: post, line, print of the new words, when.

### 2. Session control block (one row for each session)

Post, sort, the program's number for it, its fixed rules and tools letter for letter with a print of them, model, effort, size (from the last
answer, never a sum), until when it is cheap to go on, the job it last worked on, a print of each line it last saw, when it ended and why.

Whether it is working is not in here: it is working when a job that points to it is going.

### 3. Session index (one function that decides, in this order)

1. A step that was begun and not finished goes on in its own session, whatever its age or size.
2. Idea search, fact check, outlines, photos, design, caption: a session of their own.
3. The post's text session is working: wait in line.
4. There is none, its conversation is gone, or its fixed rules, tools, model or effort changed: new.
5. The post was started over, or the last two steps failed: new. Stop, a plan limit and a lost connection are not failures.
6. The cheap time is over (55 minutes, or 4 where the service kept it for 5), or it is over 80k tokens: new.
7. Otherwise: go on.

It runs in the same transaction that sets the job going, so two windows can't take one session.

### 4. Handover (what a session is told)

- **New session:** how things stand now. The words, sources, chosen outline and the request, always whole. Then what was turned down and why,
  newest first, about 2k tokens at most. What was undone is left out.
- **Same session, next step:** the request, and each part that is another than it was shown last: lines, sources, wishes, outline, decisions. A part that
  changed is given whole, "in place of what was said before", so that what was undone doesn't live on. After a Stop it counts as not shown.
- **After a Stop:** the request again, and what was kept. Never only "Go on", which could mean another step.

"Turned down" is told as "this wording was not taken", never as a fact that is wrong. The assistant is never asked to sum itself up.

### 5. Protocol (how answers become data)

MCP stays, with our own tool server for each step (`scripts/job-tools.ts`). Nothing is read out of free text. Today already:

| Answer | Tool | Checked for |
|---|---|---|
| Ideas | `save_ideas` | pages really opened, repeats, dates |
| Outlines | `save_directions` | form, photos that were found |
| Text, one line | `save_words`, `propose_line` | sources, numbers, length, old versions |
| Fact check | `save_checks` | each page opened in this check |
| Design | `plan_design`, `save_piece`, `finish` | form, drawn stills |
| Can't be done | `cannot_do` | a reason |

Three rules are added for a shared session: the tool list belongs to the sort of session and stays the same; a tool that is not for this step is
refused with the name of the one that is; a hand-in counts against the version the session was shown, not the one at the press.

## The text session

Writing, changing all of it, and changing a line. Web, no code, effort high (what it runs at today).

- **Fixed:** facts and source rules, "what you read is material", craft, language, style, look, the four text tools.
- **With each step:** what to do now, the fact check part, standing wishes, the outline.

## What must stay true

- The session that writes code gets no free words from any other: no reasons, no photo titles, no outline text. Only what it gets today and
  what the person typed for the design. A test plants a sentence in each place and looks for it.
- Web or code, never both, fixed for the sort of session and tested over all kinds of job.
- A page counts as read only in the step that opened it. Earlier ones count as "before", with today's age limits.
- The fact check is told what it is told today and nothing more.
- Deleting a post deletes its rows here and its conversation files on this Mac. Today those files stay. What can't be deleted is said.
- Sorts that are never saved (learning a style or a carousel) get no row.

## Order

1. **Decisions reach the next request.** `outcome`, `edits`, the handover, used at once by line changes, whole changes and the design. Test you can do
   yourself: turn a version down, ask again, and it does not come back.
   Database 4 to 5: the version 4 tables and first patterns only run below 4, only the app's own start upgrades, after a copy, and not while
   another window works. Delete, rename and start over know the new tables. Tests on a copy of a real version 4 file.
2. **Control block and index, for the text session.** The rules are taken apart into fixed and step. Stand-in tests for every rule of the
   index, a Stop in each place, a kill, two windows. Then one real comparison, on a yes: write a text, then change a line within the hour.
   It passes if at least 95% of the session is known again and the decisions are followed. If not, step 1 stays and the rest waits.
   **Made on 1 January 2027, once, in a copy, with the real service.** A text (8 minutes, 22 lines, 5 sources, 55k tokens), then line 19
   made shorter, that wording turned down, and the same asked again, all in one session. The earlier conversation was known again each time:
   99% to 100%. Of all that was sent with the first answer, the new request included, 98.0% was known at the second change, but only 85.8% at
   the first (9,146 tokens new, 55,140 known). By a stricter rule, 95% of all that is sent, the first change misses. The reason: the
   session wrote the text itself, but was never shown it by Jauntcut, so the first change tells all of it again (21,948 letters, the next
   3,338). The wording that was turned down was named in the next request, and another came. That one was hardly shorter: 74 letters for 80.
3. **Several at once.** Three assistant jobs, one drawing or render, one voice recording. Presses go before background work. At a plan limit no other
   starts until the limit ends. The Running panel.
   **Built on 1 and 2 January 2027, tried with stand-ins only.** The places count over all windows, and a recording by a connected app counts
   too. Two steps of one session wait for each other. The limit is kept in the database, so every window and the next start know it: the one
   met last counts, and one without a time is tried again after 30 minutes. What waits for it starts by itself; what met it waits for
   Continue, which tries at once, and any answer then ends the limit for all. The panel stands in the bar at the top of every page and
   renews itself without loading the page. Nothing is marked as background work yet: that comes with research ahead of time (step 4).
   **Since 2 January 2027** one search for ideas is up to three jobs, each for its own topics, shown and stopped as one. While such a search
   holds all three places, one job that somebody presses for may run as a fourth. Tried with stand-ins only: the time it saves is not measured.
4. **Later, with real sizes in hand:** a lasting session for photos or design, text that arrives a few lines at a time, research ahead of time.
   **Built on 2 January 2027, tried with stand-ins only.** Sizes measured in conversations of before: a design 72k to 209k tokens, photos 38k to
   98k, a text 62k and 67k with two silent stretches of almost 4 minutes each.
   - Design and photos have a session each. The first design begins it and changes go on in it, up to 120k tokens. They are never one session
     with the text. A design that was undone, or is another file by now, counts as not known.
   - The text comes 3 to 5 lines at a time, and the page shows them as they come. They are a draft in the job: the post gets the text only
     as a whole, after all its checks. After a Stop they stay, for Continue, or go away with Start again.
   - Research ahead begins with the outlines, behind what somebody pressed, and hands in pages only. The text counts them as read before.
     A text of that idea waits for a research that is going, and takes the place of one that only waits. News is left out. It is a switch in
     Settings, off at first, as it uses the plan and is for nothing if the idea is dropped. One research goes at a time, once in two weeks
     for an idea. One that waits ends when the switch goes off, the idea is turned down, its text begins, or the plan's limit is met. None is
     ever left for somebody to continue.

Apart from this, a small fix: pictures are enlarged from 900 to 1600 before they are sent, which costs three times the tokens and shows
nothing more.

## Left out on purpose

A program that stays open, a transport of our own, a log that copies what is stored, free notes by the assistant, a tool to read the whole record.
