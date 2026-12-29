# Posting

There are two ways: [by hand](#by-hand), which needs no account here, or sent for you, which is the rest
of this guide.

## By hand

`npm run pack <slug>`, or asking an [assistant app](mcp.md) to pack it, puts all a post needs into
`out/packs/<slug>/`:

| File | What it is |
| --- | --- |
| `steps.html` | open this: every step in the app, with a button to copy each text |
| `slide-01.jpg` ... or `<slug>.mp4` | what to post, slides in order |
| `caption.txt` | the caption, with any photo credits |
| `descriptions.txt` | a carousel's descriptions, for people who can't see it |
| `youtube-title.txt`, `youtube-description.txt` | only if `post.ts` has a YouTube title |
| `add-the-song.txt` | only for a reel whose song is added in Instagram: how to line it up |

A carousel needs nothing more. A reel or story takes its caption from `topics/<slug>/post.ts`, where
the time and accounts can be left out. `npm run new` makes that file with an empty caption, so you can write it
whenever it comes to you:

```ts
import type { HandPost } from "../../scripts/post-rules";

export const post: HandPost = {
  caption: "Japan solved an American earthquake...\n\n#history #japan",
  paidVoiceSince: "2027-01-05", // a story only: the day the paid voice plan started
  goodUntil: "2027-01-12", // news only: the last day it may go out. After it, the post is not packed or sent
  youtube: { title: "The wave with no earthquake", category: "education" }, // only if it goes there too
};
```

It is held to the same checks as a post that is sent ([what it refuses](#what-it-refuses)), and to the
app's five hashtags. **If anything is wrong there is no folder**, and an older one is taken away. The folder
is made afresh each time, so keep nothing of your own in it. If the post changes later, pack it again. It says if the post
was already sent from here; it can't know what you put up by hand.

The steps follow the apps as they were in December 2026. Buttons move, so look around if one is not
where the page says.

## Sent for you

Sends a finished reel, story or carousel to Instagram and YouTube at a time you choose. Nothing goes
out until you have seen the exact post and said yes to it.

## How it works

```
post.ts -> npm run post <slug> -> you look -> you approve -> npm run post <slug> send <code> -> goes out by itself
```

| Step | Do this | You get |
| --- | --- | --- |
| 1. Write | `topics/<slug>/post.ts` | when, where to, and the words |
| 2. Look | `npm run post <slug>` | `out/posts/<slug>/look.html`: the files, words, time and accounts, and a code. Nothing is sent |
| 3. Approve | say yes to that page | |
| 4. Send | `npm run post <slug> send <code>` | both services hold it until its time |
| 5. Follow | `npm run posts` | what is waiting, what went out, with links, and what went wrong |
| Change your mind | `npm run post <slug> cancel` | it no longer goes out |

**The code is the approval.** It is worked out from every byte of every file, every word, the time,
the labels and the accounts. Change any of them and the code is a different one, so an old yes can
never send a new post.

```ts
import type { Post } from "../../scripts/post-rules";

export const post: Post = {
  at: "2027-01-26T18:30:00+05:30", // always with its time zone
  to: ["places-ig", "places-yt"], // nicknames of your accounts
  caption: "Japan solved an American earthquake...\n\n#history #japan", // a carousel brings its own
  youtube: { title: "The wave with no earthquake", category: "education" }, // the caption is the description
  generated: { instagram: true, youtube: false }, // label it as computer-made there?
  paidVoiceSince: "2027-01-05", // the day the paid voice plan started
};
```

## Who holds the post

| | YouTube | Instagram |
| --- | --- | --- |
| Until its time | YouTube, as a private video with a publishing time | `poster/`, a small service in your own Cloudflare account |
| Why | it can do this itself | its publishing service has no scheduling, and fetches files only from a public address |
| Laptop needed | only while sending | only while sending |
| Takes | videos up to 3 minutes | videos and carousels |

`poster/` is one Cloudflare Worker with one Durable Object. It keeps the files, wakes up ten minutes
early, hands them to Instagram, and publishes on time. A file can be opened from outside only in that
short time, at an address nobody can guess, and is deleted afterwards.

## Your accounts

```
npm run accounts                             every account, and whether its key still works
npm run accounts add youtube <nickname>
npm run accounts add instagram <nickname>
npm run accounts remove <nickname>
```

Add as many as you like, and name the ones a post goes to in its `to`. Adding one again under the same
nickname gives it a new key. An Instagram account with a post waiting can't be removed until that post
is cancelled.

| | You give | How often |
| --- | --- | --- |
| YouTube | a Google app of your own (an ID and a secret), then one sign-in for each channel | once |
| Instagram | a Meta app of your own, then one key for each account from its dashboard | once: the service renews the key every week |

Keys never go into git, onto the screen or into a post. Google's are in `.env` and `accounts.json`,
readable by you alone. Instagram's are kept only by your posting service, which never gives them back.

### YouTube, once

1. In [Google Cloud](https://console.cloud.google.com/), make a project and turn on **YouTube Data API v3**.
2. Under **Google Auth Platform**, fill in the app's name, choose **External**, then **Publish app**.
   Left in "Testing", every sign-in runs out after 7 days.
3. Under **Clients**, make one of the kind **Desktop app**.
4. `npm run accounts google`, and paste its ID and secret.
5. `npm run accounts add youtube <nickname>`. Google warns that it has not checked the app: it is your
   own. Pick the channel and allow it.

### Instagram, once

The account has to be public, and a creator or business one (Instagram, Settings, Account type).

1. `npm run accounts service`. It opens Cloudflare's sign-in if needed and puts `poster/` in your
   account. The free plan is enough.
2. In [Meta for Developers](https://developers.facebook.com/apps/), make an app of the type **Business**
   and add **Instagram**, with Instagram login.
3. There, under **Generate access tokens**, add your account and press **Generate token**. It needs
   `instagram_business_basic` and `instagram_business_content_publish`.
4. `npm run accounts add instagram <nickname>`, and paste it.

For your own accounts Meta asks for no review of the app.

## What it refuses

- **Anything but the approved post.** Every file is read again before it is sent.
- **A video or slides older than what they were made from:** the script, scenes, voice or photos.
- **A video that did not pass its last check.** The check at the end of `npm run render` leaves the
  fingerprint of the file it passed in `out/instagram/<slug>-checked.txt`. Without it, or with another file, there is nothing to approve.
- **A carousel whose facts will be too old on the day it goes out.** Its sources are checked for that day.
- **A story voice recorded before the paid plan began.** ElevenLabs' free plan allows no commercial use.
- **A story not labelled as computer-made on Instagram,** because its voice is.
- **Borrowed music, sounds or a story's photos with no credit in the caption.** Copy the photo lines from
  `out/stories/<slug>/credits.txt`.
- **What a service would turn down:** too long, too large, wrong shape, too many hashtags.
- **A reel whose song is added in Instagram.** That can only be done in the app: [by hand](#by-hand).
- **A time without its zone, less than 20 minutes away, or more than 90 days.**
- **The same topic twice on one account.** Cancel the first, or it stays.

## Cancelling

`npm run post <slug> cancel` also works after the topic was renamed. It says *NOT cancelled* if the service
doesn't know the post, or if it is already out.

## When something goes wrong

| `npm run posts` says | Means | Do |
| --- | --- | --- |
| `unfinished` | sending stopped halfway | send it again: it carries on where it stopped |
| `failed` | it did not go out, with the reason | put it right and look at it again |
| `unsure` | Instagram never said whether it went out | look on Instagram. If it is not there, cancel it and send it again |
| `stopped` | the video is on YouTube, private, with no time | YouTube Studio |
| `gone` | the service no longer has it | look at the account |
| `unknown` | the service could not be asked | `npm run accounts` |

Trouble with Instagram is tried again for an hour. After that the post is given up, not posted at a
time you did not choose. It is never sent twice to be safe: without an answer, the service first looks
at what is on the account. It exits 1 if anything is wrong, but **nothing tells you by itself**: run it
after a post was due.

## Changing it

`npm run posting-test` checks it all with stand-ins for the services. `npm run poster-live-test` runs
`poster/` in Cloudflare's own runtime on this Mac. Neither needs an account or sends anything. After
changing `poster/`, run `npm run accounts service` again; the key and the waiting posts stay.

## Not covered

- Stories that disappear after a day, cover pictures, places, tags of people, and first comments.
- A message when something fails.
- How a post did afterwards.
