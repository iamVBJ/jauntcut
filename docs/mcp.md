# Using Jauntcut from an assistant app

An assistant app that speaks MCP (Model Context Protocol) can use Jauntcut for you: it reads the
guides, writes a topic's files, runs the checks, looks at the stills, finds photos, and gets a post
ready. It runs on your Mac, through the same commands you would type.

## Connect it

Install Jauntcut first ([README](../README.md#install)). Then print the settings:

```bash
npm run mcp -- setup
```

Paste what it prints into the app's MCP settings, beside any servers already there, and restart the
app. The settings hold full paths, so print them again after moving the folder or changing Node.

Try it by asking: *list my Jauntcut topics*.

## What it can do

| | Tools |
| --- | --- |
| Read | `list_topics`, `post_status` (how far each post is and what comes next), `read_guide`, `read_topic_file` |
| Write | `write_topic_file`, `edit_topic_file`, `new_topic` |
| Check and look | `check`, `check_types`, `look` |
| Gather | `find_ideas`, `find_photos`, `take_photo`, `make_map`, `prepare_reel`, `look_at_clip`, `mix_sound` |
| **Asks you first** | `record_voice`, `render_video` |
| Finish | `export_carousel`, `pack_post`, `prepare_post`, `list_posts` |
| Long commands | `job`, `stop_job` |

## What it can't do

- **Send, change or cancel a post, or touch your accounts.** `pack_post` puts all you need to post by
  hand in one folder, with no account ([what is in it](posting.md#by-hand)). If you have connected accounts,
  `prepare_post` checks the post and makes the page to look at. You send it yourself, in Terminal:
  [posting.md](posting.md).
- **Spend voice credits or render without your yes.** The question comes from the app, not from
  words in the chat, and says how many credits. A yes counts for the files as they were when you were asked.
  If the app can't ask, nothing starts, and you get the command to run yourself.
- **Read or write anything but a topic's own files.** It can write `reel.ts`, `story.ts`,
  `scenes.tsx`, `carousel.ts`, `slides.tsx` and `post.ts`, and can't read `.env` or `accounts.json`.
- **Replace a file it has not read,** or one you changed since. The old file, and the last carousel export,
  are kept in `.cache/mcp/<slug>/`.

One thing to know: **those files are code, and checking or drawing a topic runs it on your Mac**, with your
rights. The limits above are on the tools, not on what such code could do. So let the app ask before
it writes a file, and use an assistant you would trust with a Terminal. Every tool that runs
those files is marked as risky, so an app that asks only about risky tools asks about these too.

## Good to know

- One command runs at a time. One that takes longer than 45 seconds goes on by itself, and the
  assistant asks about it with `job`.
- Closing the app stops what is running, a render included.
- `look` draws stills, never a video. A story can be looked at before its voice is recorded, so approve the
  words and the look first and pay for the voice last. Pictures are made smaller before they are handed over; the full
  ones are in `out/`.
- Pictures, files and check results go to the assistant you use, and so to whoever runs it.

## Changing it

`scripts/mcp.ts` holds the tools, `mcp-files.ts` what may be read and written, `mcp-jobs.ts` runs the
commands. `npm run mcp-test` drives the real server with stand-in commands, so it costs nothing.
