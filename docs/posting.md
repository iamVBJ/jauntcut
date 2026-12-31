# Posting

You post by hand, in the apps. Jauntcut puts everything that takes into one folder, and sends nothing.

## Packing a post

`npm run pack <slug>`, or asking an [assistant app](mcp.md) to pack it, makes `out/packs/<slug>/`:

| File | What it is |
| --- | --- |
| `steps.html` | open this: every step in the app, with a button to copy each text |
| `slide-01.jpg` ... or `<slug>.mp4` | what to post, slides in order |
| `caption.txt` | the caption, with any photo credits |
| `descriptions.txt` | a carousel's descriptions, for people who can't see it |
| `youtube-title.txt`, `youtube-description.txt` | only if `post.ts` has a YouTube title |
| `add-the-song.txt` | only for a reel whose song is added in Instagram: how to line it up |

A carousel needs nothing more. A reel or story takes its caption from `topics/<slug>/post.ts`.
`npm run new` makes that file with an empty caption, so you can write it whenever it comes to you:

```ts
import type { HandPost } from "../../scripts/post-rules";

export const post: HandPost = {
  caption: "Japan solved an American earthquake...\n\n#history #japan",
  paidVoiceSince: "2027-01-05", // a story only: from which day on the voice plan was a paid one. Saving the caption in Create post writes it
  goodUntil: "2027-01-12", // news only: the last day it may go out. After it, the post is not packed
  youtube: { title: "The wave with no earthquake", category: "education" }, // only if it goes there too
};
```

**If anything is wrong there is no folder**, and an older one is taken away. The folder is made afresh
each time, so keep nothing of your own in it. If the post changes later, pack it again. It can't know
what you have already put up.

The steps follow the apps as they were in December 2026. Buttons move, so look around if one is not
where the page says.

## What it refuses

- **A video or slides older than what they were made from:** the script, scenes, voice or photos.
- **A video that did not pass its last check.** The check at the end of `npm run render` leaves the
  fingerprint of the file it passed in `out/instagram/<slug>-checked.txt`. Without it, or with another
  file, nothing is packed.
- **A carousel whose facts are too old today.** `steps.html` says until which day they count as fresh.
- **News after the day it was good until.**
- **A story voice recorded on a day your ElevenLabs plan was not a paid one.** Their free plan allows no commercial use, also not after you pay. Once Jauntcut has looked at
  your plan, what it saw counts, or what you said of that very day, and not a date in `post.ts` alone.
- **A story not labelled as computer-made on Instagram,** because its voice is. That is the default.
- **Borrowed music, sounds or a story's photos with no credit in the caption.** Copy the photo lines from
  `out/stories/<slug>/credits.txt`.
- **What a service would turn down:** too long, too large, wrong shape, more than five hashtags.

## Changing it

`npm run posting-test` checks it all. It needs no account and sends nothing.

## Not covered

- Posting for you, at once or at a set time. It was here until December 2026, and was taken out to keep
  the tool simple. [If you had set it up](#if-you-had-posts-sent-for-you), read on.
- Stories that disappear after a day, cover pictures, places, tags of people, and first comments.
- How a post did afterwards: you note that yourself, with [`npm run results`](blueprint.md#learning-from-results).

## If you had posts sent for you

**Before you update,** cancel what is still waiting: `npm run posts` lists it, and
`npm run post <slug> cancel` takes each one back. The new version has neither command, and a post that is
waiting goes out all the same: YouTube and your Cloudflare service hold it, not this Mac.

If you have updated already, take the publishing time off the video in YouTube Studio, and for Instagram
delete the service called `jauntcut-poster` in your Cloudflare account.

Afterwards you can delete that service, take the app's access away in your Google and Meta accounts, and
delete `accounts.json` and `posts/` here. Nothing reads them any more. `accounts.json` holds
keys, and so do the lines in `.env` that start with `GOOGLE_` and `POSTER_`: delete those too.
