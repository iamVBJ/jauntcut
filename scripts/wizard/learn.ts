// Learn styles: from the link of a post, or a recording of a video, to a style that is saved or thrown away. A carousel goes on
// in study-add.ts once its slides are there. What happens in the browser is in ../learn-client.ts: the post is shown by its own
// site in a frame that is sealed off, and pictures are taken of that part of this tab alone, after the person allowed it.
import { ASSISTANT } from "../assistant";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { notReady } from "./idea-view";
import { A_SECOND, chosen, dropPictures, FRAMES, frameOf, keepPost, LEAST_STILLS, MOST_SECONDS, MOST_SEEN, type Post, postIn, linkedPost, putStill, stillsOf } from "./learn-files";
import { askedVideo, fieldsOf, taughtIn } from "./learn-jobs";
import { styleFields, styleIn } from "./style-form";
import { dropDraft, isDraft, isOver, LEAST_SLIDES, MOST_BYTES, newDraft } from "./study-files";
import { askedOf } from "./study-jobs";
import { HALF } from "./styles-top";
import { type Action, type At, type Body, type Ctx, type JobRecord, number, Refused, type StepPage, text } from "./types";
import { act, field, group, jobBox, note, panels, picks, safe } from "./ui";

const START = "/styles/learn", toJob = (id: number) => `/styles/learn/video?job=${id}`, toWatch = (draft: string) => `/styles/learn/watch?draft=${draft}`;
const open = (memory: Memory) => memory.jobs({ kind: "learn" }).filter((j) => !j.settled);
// What is being learned of a post already, as a video or as a carousel.
const begunWith = (memory: Memory, is: (a: { draft: string; link?: string }) => boolean): { go: string; carousel: boolean } | undefined => {
  const video = open(memory).find((j) => { const a = askedVideo(j); return !!a && is(a); }), slides = memory.jobs({ kind: "study" }).find((j) => { const a = askedOf(j); return !j.settled && !!a && is(a); });
  return video ? { go: toJob(video.id), carousel: false } : slides && { go: `/styles/learn/carousel?job=${slides.id}`, carousel: true };
};
const isGoing = (j: JobRecord) => j.state === "going" || j.state === "waiting";
// On the Styles page: those that wait to be read, or were not finished.
export const waitingVideos = (memory: Memory) => open(memory).map((j) => { const done = j.state === "done" && taughtIn(j); return note(`${isGoing(j) ? "Jauntcut is learning from a video" : done ? "A style you had learned is ready for you to read. Save it, or throw it away" : "Learning from a video was not finished"}. <a href="${toJob(j.id)}">${done ? "Read it" : "See it"}</a>`); }).join("");
const sends = (what: string, more = ", but a name that can be seen in the pictures is") => `<p class="soft">${what} go to ${ASSISTANT.name}, under your own plan. The link is not sent${more}. The pictures stay on this Mac otherwise, and are deleted once you save the style or throw it away, or after a day.</p>`;
const button = (does: string, label: string, quiet = false, more = "") => `<button type="button" class="b${quiet ? " q" : ""}" data-watch-do="${does}"${more}>${label}</button>`;

export const learnStart = (): StepPage => ({
  title: "Learn styles",
  body: `<p class="lead">Seen a post you like? Paste its link. Jauntcut works out how it is told. You save that as a style, for your own videos or carousels, or throw it away.</p>
${group(`${field("link", "Link to the post", { hint: "https://www.youtube.com/shorts/… or https://www.instagram.com/p/…" })}<p class="soft">A public video on YouTube, up to ${MOST_SECONDS / 60} minutes, or a public post on Instagram: a reel or a carousel.</p><div class="acts">${act("Open it", "learn/link")}<a class="b q" href="${HALF.videos}">Back</a></div>`, "learn")}
<section><h2>No link, or it doesn’t play?</h2><p>Reels with a song from Instagram’s library play only on Instagram. Record your screen while one plays, and use that.</p><div class="acts"><a class="b q" href="/styles/learn/video">Use a recording</a><a class="b q" href="/styles/learn/carousel">Add screenshots of slides</a></div></section>`,
});

// ---- while it is watched ----
const going = (site: string) => `<div data-when="going" hidden><p class="sign"><i></i><b data-sign role="status"></b></p><progress data-bar max="1" value="0" aria-label="How far it is"></progress><p data-clock></p><p data-count></p><p data-todo></p>
<div class="acts">${site === "youtube" ? button("mute", "Unmute", true) : ""}${button("done", "That was all of it")}${button("pause", "Pause", true)}${button("stop", "Stop learning", true)}</div><p class="soft">Keep this tab in front. Stop throws the pictures away.</p></div>
<div data-when="holes" hidden><p data-holes></p><div class="acts">${button("again", "Play it once more")}${button("anyway", "Learn from what is there", true)}${button("stop", "Stop learning", true)}</div></div>
<p class="fix" data-bad role="alert" hidden></p>`;
const watch = (given: object, screen: string, before: string, site: string) => `<div class="watch ${site}" data-watch="${safe(JSON.stringify({ most: MOST_SECONDS, second: A_SECOND, least: LEAST_STILLS, slides: LEAST_SLIDES, bytes: MOST_BYTES, ...given }))}">${screen}<div class="beside"><div data-when="before">${before}</div>${going(site)}</div></div>`;
const TITLE = { youtube: "YouTube", instagram: "Instagram" };
export const watchPage = (ctx: Ctx, { query }: At): (StepPage & { frame: string }) | { to: string } => {
  const draft = query.get("draft"), post = isDraft(draft) && !isOver(ctx.root, draft) ? linkedPost(ctx.root, draft) : undefined;
  if (!isDraft(draft) || !post) return { to: START };
  const begun = begunWith(ctx.memory, (a) => a.draft === draft);
  if (begun) return { to: begun.go };
  const off = notReady(ctx), dis = off ? " disabled" : "", yt = post.site === "youtube";
  const frame = `<div class="screen" data-screen><iframe src="${safe(frameOf(post))}" title="The post, shown by ${TITLE[post.site]}" allow="autoplay; encrypted-media" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  const ask = `<p>Your browser asks once whether Jauntcut may see this tab. Say yes, and pictures are taken of the post alone.</p>`;
  const before = `${off ? note(safe(off), "warn") : ""}${yt ? `<p><b>Start</b> plays the video from the beginning, without sound. Jauntcut takes ${A_SECOND} pictures a second while you watch.</p>${ask}<div class="acts">${button("video", "Start", false, dis)}` : `<p>${post.as === "either" ? "Is it a video or a carousel?" : "Press Start, then play the video once."}</p>${ask}<div class="acts">${button("video", post.as === "either" ? "It’s a video" : "Start", false, dis)}${post.as === "either" ? button("carousel", "It’s a carousel", false, dis) : ""}`}${button("stop", "Leave it", true)}</div>
${sends(yt || post.as === "video" ? `Up to ${MOST_SEEN} of the pictures` : `Up to ${MOST_SEEN} of the pictures, or all slides of a carousel,`, yt ? undefined : "")}${yt ? "" : `<p class="soft">Instagram shows the name of the account and its likes around a post, so those are in the pictures. If it says “Watch on Instagram”, it plays only there: <a href="/styles/learn/video?draft=${draft}">use a recording</a>.</p>`}`;
  return { title: "Learn styles", frame: FRAMES[post.site], body: watch({ draft, site: post.site, origin: FRAMES[post.site] }, frame, before, post.site) };
};

// ---- what it learned ----
const throwAway = (j: JobRecord) => act("Throw away", "learn/throw", { job: j.id }, { quiet: true, ask: "Throw this style away? Its pictures and what was learned are deleted. This can’t be undone." });
export const stillAt = (draft: string, n: number) => `/styles/still/${draft}/${n}`;
const strip = (root: string, draft: string) => chosen(stillsOf(root, draft));
const readForm = ({ root }: Ctx, j: JobRecord): StepPage => {
  const a = askedVideo(j)!, t = taughtIn(j)!, all = strip(root, a.draft), unsure = Object.values(t).includes(null);
  const form = group(`${styleFields(fieldsOf(t, a.seconds), false, true)}<div class="acts">${act("Save the style", "learn/save", { job: j.id })}${throwAway(j)}</div>`, `learned-${j.id}`);
  const beside = all.length ? `<div class="big-slide tall">${panels("still", all.map((s) => ({ key: s.n, html: `<img src="${stillAt(a.draft, s.n)}" alt="At ${s.at} seconds" loading="lazy">` })))}${picks("still", all.map((s) => ({ key: s.n, html: `<img src="${stillAt(a.draft, s.n)}" alt="" loading="lazy">${s.at} s`, label: `At ${s.at} seconds` })), undefined, { row: true })}</div>` : `<p class="soft">Its pictures are gone: they are kept for a day. You can still save the style.</p>`;
  return { title: "What it learned", body: `<p class="lead">Put right what is wrong and give it a name you will know again. This is how one video is told, and no proof that it works.</p>${unsure ? note("Some of it the pictures alone don’t tell. Those fields say so, and need you before it can be saved.", "warn") : ""}${a.missing ? `<p class="soft">${a.missing} of ${a.missing + a.stills} pictures are missing, where the tab was away or the video stood still.</p>` : ""}<div class="read">${form}${beside}</div>` };
};
export const videoPage = (ctx: Ctx, { query }: At): StepPage | { to: string } => {
  const id = query.get("job"), draft = query.get("draft");
  if (id !== null) {
    const j = /^[1-9]\d*$/.test(id) ? ctx.memory.job(Number(id)) : undefined;
    if (j?.kind !== "learn") throw new Refused("This isn’t there any more");
    if (j.settled) return { to: HALF.videos };
    if (j.state === "done" && askedVideo(j) && taughtIn(j)) return readForm(ctx, j);
    return { title: "Learning from a video", body: `${jobBox(j)}<p class="soft">It works out how the video is told, which takes some minutes. You can go on elsewhere meanwhile. Its conversation is not saved on your Mac, so after a break it starts from the first picture again.</p><div class="acts">${throwAway(j)}<a class="b q" href="${HALF.videos}">Back to Styles</a></div>` };
  }
  if (!isDraft(draft) || isOver(ctx.root, draft)) return { to: `/styles/learn/video?draft=${newDraft()}` };
  const begun = begunWith(ctx.memory, (a) => a.draft === draft);
  if (begun) return { to: begun.go };
  const off = notReady(ctx), drop = `<div class="screen" data-screen><video data-film muted playsinline hidden></video><div class="drop" data-film-drop><label><input type="file" accept="video/*"${off ? " disabled" : ""}><span><b>Drop the recording here</b> or choose it.</span></label></div></div>`;
  return { title: "Learn from a recording", body: watch({ draft, site: "file" }, drop, `${off ? note(safe(off), "warn") : ""}<p>A recording of your screen while the video plays, up to ${MOST_SECONDS / 60} minutes. Cut it to the video first, if you can. Learning starts as soon as it is dropped.</p><p>The recording itself stays where it is. Pictures are taken from it in this browser.</p>${sends(`Up to ${MOST_SEEN} pictures`)}<div class="acts"><a class="b q" href="${START}">Back</a></div>`, "file") };
};

// ---- what the buttons do ----
const freeDraft = ({ memory, root }: Ctx, b: Body): string => {
  if (!isDraft(b.draft) || isOver(root, b.draft)) throw new Refused("This isn’t there any more. Start again");
  const begun = begunWith(memory, (a) => a.draft === b.draft);
  if (begun) throw new Refused(`Jauntcut is learning from this ${begun.carousel ? "carousel" : "video"} already, so its pictures stay as they are`);
  return b.draft;
};
const theJob = ({ memory }: Ctx, b: Body): JobRecord => {
  const j = memory.job(number(b, "job"));
  if (j?.kind !== "learn" || j.settled) throw new Refused("This isn’t there any more: it was saved or thrown away");
  return j;
};
const known = ({ memory }: Ctx, { url }: Post): { go: string; say: string } | undefined => {
  const style = memory.styles().find((s) => s.from?.url === url), begun = begunWith(memory, (a) => a.link === url);
  if (begun) return { go: begun.go, say: "This one is there already, and waits for you" };
  return style && { go: "for" in style.style ? HALF.carousels : HALF.videos, say: `You learned from this post already: it is the style “${style.style.name}”` };
};
export const learnActions: Record<string, Action> = {
  async link(ctx, b) {
    if (typeof b.link !== "string" || !b.link.trim()) throw new Refused("Paste the link to a post first");
    const post = postIn(b.link), there = known(ctx, post);
    if (there) return there;
    const draft = newDraft();
    keepPost(ctx.root, draft, post);
    return { go: toWatch(draft) };
  },
  // Before the first picture of a new try. Played once more, to fill holes, nothing is thrown out.
  async afresh(ctx, b) {
    dropPictures(ctx.root, freeDraft(ctx, b));
    return {};
  },
  async still(ctx, b) {
    putStill(ctx.root, freeDraft(ctx, b), number(b, "n"), b.cut === true, Buffer.from(typeof b.jpeg === "string" ? b.jpeg : "", "base64"));
    return {};
  },
  async done(ctx, b) {
    const off = notReady(ctx), draft = freeDraft(ctx, b), all = stillsOf(ctx.root, draft), seconds = typeof b.seconds === "number" ? b.seconds : NaN, post = linkedPost(ctx.root, draft);
    if (off) throw new Refused(off);
    if (all.length < LEAST_STILLS) throw new Refused(`Only ${all.length} ${all.length === 1 ? "picture was" : "pictures were"} taken, which is too little to learn from. Start again, and keep this tab in front`);
    if (!(seconds > 0 && seconds <= MOST_SECONDS + 1)) throw new Refused(`A video may be ${MOST_SECONDS / 60} minutes at most`);
    const by = typeof b.by === "string" ? b.by.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 80) : "", length = Math.max(seconds, all.at(-1)!.at);
    const job = ctx.runner.think("learn", { what: "Learning from a video", input: { draft, seconds: length, stills: all.length, missing: Math.max(0, Math.floor(length * A_SECOND) - all.length), ...(post ? { link: post.url } : {}), ...(by ? { by } : {}) } });
    return { go: toJob(job), job };
  },
  async save(ctx, b) {
    const { memory, root, now } = ctx, j = theJob(ctx, b), a = askedVideo(j);
    if (!a || !taughtIn(j) || j.state !== "done") throw new Refused("This isn’t finished");
    const style = styleIn(b, false);
    memory.together(() => {
      memory.addStyle(style, { ...(a.link ? { url: a.link } : {}), ...(a.by ? { by: a.by } : {}), day: dayOf(now) });
      memory.emptyJob(j.id);
    });
    dropDraft(root, a.draft);
    return { go: HALF.videos, say: `“${style.name}” is saved. Press Use it for your next video` };
  },
  async throw(ctx, b) {
    if (b.job === undefined) {
      const draft = text(b, "draft");
      dropDraft(ctx.root, freeDraft(ctx, { draft }));
      return { go: START };
    }
    const j = theJob(ctx, b), a = askedVideo(j);
    if (isGoing(j)) await ctx.runner.stop(j.id);
    if (a) dropDraft(ctx.root, a.draft);
    ctx.memory.emptyJob(j.id);
    return { go: START, say: "Thrown away. Nothing of it is left" };
  },
};
