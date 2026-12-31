// Learn a style: from the link of a post, or a recording of a video, to a style that is saved or thrown away. A video and a carousel each
// have a page to begin, so what the link leads to is known before anything loads. A carousel goes on in study-add.ts once its slides are
// there. What happens in the browser is in ../learn-client.ts: the post is shown by its own site in a frame that is sealed off, and
// pictures are taken of that part of this tab alone, after the person allowed it.
import { ASSISTANT } from "../assistant";
import { icon, type IconName } from "../look/icons";
import type { Memory } from "../memory";
import { dayOf } from "../next-step";
import { notReady } from "./idea-view";
import { A_SECOND, chosen, dropPictures, FRAMES, frameOf, FROM, fromSlides, keepPost, LEARN_FROM, LEAST_STILLS, MOST_SECONDS, MOST_SEEN, type Post, postIn, linkedPost, putStill, stillsOf } from "./learn-files";
import { askedVideo, fieldsOf, taughtIn } from "./learn-jobs";
import { isShelf } from "../study-rules";
import { styleFields, styleIn } from "./style-form";
import { KEEPS, keepThumb, type Kind, saidSaved, tryCollage } from "./style-thumb";
import { dropDraft, isDraft, isOver, LEAST_SLIDES, MOST_BYTES, newDraft } from "./study-files";
import { askedOf } from "./study-jobs";
import { HALF, LEARNS, toStyle } from "./styles-top";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { type Action, type At, type Body, type Ctx, type JobRecord, number, Refused, type StepPage, text } from "./types";
import { act, field, group, head, jobBox, note, panels, picks, safe, split, toLink } from "./ui";

const START = "/styles/learn", startOf = (post: Post | undefined) => (post?.as === "carousel" ? fromSlides(post.shelf) : FROM.video), toJob = (id: number) => `/styles/learn/video?job=${id}`, toWatch = (draft: string) => `/styles/learn/watch?draft=${draft}`;
const open = (memory: Memory) => memory.jobs({ kind: "learn" }).filter((j) => !j.settled);
// What is being learned of a post already, as a video or as a carousel.
const begunWith = (memory: Memory, is: (a: { draft: string; link?: string }) => boolean): { go: string; carousel: boolean } | undefined => {
  const video = open(memory).find((j) => { const a = askedVideo(j); return !!a && is(a); }), slides = memory.jobs({ kind: "study" }).find((j) => { const a = askedOf(j); return !j.settled && !!a && is(a); });
  return video ? { go: toJob(video.id), carousel: false } : slides && { go: `/styles/learn/carousel?job=${slides.id}`, carousel: true };
};
const isGoing = (j: JobRecord) => j.state === "going" || j.state === "waiting";
// On the Styles page: those that wait to be read, or were not finished.
export const waitingVideos = (memory: Memory) => open(memory).map((j) => { const done = j.state === "done" && taughtIn(j); return note(`${isGoing(j) ? "Jauntcut is learning from a video" : done ? "A new style is ready. Check it, then save it or not" : "Learning from a video was not finished"}. <a class="next" href="${toJob(j.id)}">${done ? "Check the style" : "Open it"}</a>`); }).join("");
const sends = (as: Kind, link = true) => `<p class="soft fine">${as === "carousel" ? "The slides" : "The pictures"} are sent to ${ASSISTANT.name}, through your own account. ${link ? "The link is not sent. Names that can be seen in the pictures are. " : ""}${KEEPS}</p>`;
export const crumb = (to: string, label: string) => `<p class="crumb"><a href="${safe(to)}">${icon("back")}${safe(label)}</a></p>`;
export const PANE = "What happens with it";
// ---- what happens with a post, drawn: the pictures taken of it, the four that stay, and what is learned ----
const GETS: Record<Kind, [IconName, string][]> = {
  video: [["rule", "The order of the story"], ["photos", "The kind of pictures"], ["text", "How text stands on the screen"], ["move", "How things move"]],
  carousel: [["open", "What the first slide promises"], ["rule", "What each slide gives"], ["same", "What is on every slide"], ["ask", "What the last slide asks for"]],
};
const strip = (n: number, on: number[], numbers: boolean) => `<div class="${numbers ? "eight" : "forty"}" role="img" aria-label="${numbers ? "The slides in order" : `Up to ${n} pictures along the video`}, four of them marked">${Array.from({ length: n }, (_, i) => `<i${on.includes(i) ? ' class="on"' : ""}>${numbers ? i + 1 : ""}</i>`).join("")}</div>`;
// `link`: it comes from one, and plays here. `sent`: what is said of what leaves this Mac.
export const happens = (as: Kind, link = true, sent = sends(as, link)) => { const v = as === "video"; return `<h2>${PANE}</h2>${v ? strip(MOST_SEEN, [2, 13, 24, 36], false) : strip(8, [0, 2, 5, 7], true)}<p class="soft">${!v ? (link ? "You go through the slides once. Jauntcut takes a picture of each." : "Jauntcut looks at all slides, in the order you give them.") : link ? `The video plays once. Jauntcut takes ${A_SECOND} pictures a second and looks at up to ${MOST_SEEN} of them.` : `Jauntcut takes ${A_SECOND} pictures a second from the recording and looks at up to ${MOST_SEEN} of them.`}</p>
<div class="stays"><div class="coll${v ? "" : " deck"}" aria-hidden="true">${(v ? ["", "", "", ""] : [1, 3, 6, 8]).map((n) => `<i>${n}</i>`).join("")}</div><p>Up to four of them become the thumbnail of your new style: ${v ? "the first clear picture" : "the first slide"}, and others that differ most from it.</p></div>
<h3>What it learns</h3><ul class="gets">${GETS[as].map(([i, t]) => `<li>${icon(i)}<span>${t}</span></li>`).join("")}</ul>${sent}`; };
const button = (does: string, label: string, quiet = false, more = "") => `<button type="button" class="b${quiet ? " q" : ""}" data-watch-do="${does}"${more}>${label}</button>`;

// The address from before there were two: on to the right one where it can be told, else both.
export const learnStart = ({ query }: At): StepPage | { to: string } => {
  const shelf = query.get("shelf"), asked = query.get("for");
  if (isShelf(shelf) || asked === "carousels") return { to: fromSlides(isShelf(shelf) ? shelf : undefined) };
  if (asked === "videos") return { to: FROM.video };
  return { title: "Learn styles", body: `${crumb(HALF.videos, "Styles")}${head("Learn styles", { lead: "Jauntcut studies how a post you like tells its story and turns that into a style. What kind of post is it?" })}${LEARNS()}` };
};
const BEGIN: Record<Kind, { label: string; hint: string; what: string; open: string; none: string; other: string; upload: string }> = {
  video: {
    label: "Link to the video", hint: "https://www.youtube.com/shorts/…", what: `A public video, up to ${MOST_SECONDS / 60} minutes: a YouTube video or Short, or an Instagram reel or video post.`, open: "Open the video",
    none: "No link, or it doesn’t play?", other: "Reels with a song from Instagram’s library play only on Instagram. Record your screen while the video plays, then add the recording. This works for videos from any app.", upload: "Add a screen recording",
  },
  carousel: {
    label: "Link to the carousel", hint: "https://www.instagram.com/p/…", what: `A public Instagram post with ${LEAST_SLIDES} to ${MOST_SLIDES} slides.`, open: "Open the carousel",
    none: "No link, or it doesn’t open?", other: "Take a screenshot of each slide, then add them. This works for carousels from any app.", upload: "Add screenshots",
  },
};
export const startPage = (as: Kind, { query }: At): StepPage => {
  const b = BEGIN[as], asked = query.get("shelf"), shelf = as === "carousel" && isShelf(asked) ? asked : undefined;
  return {
    title: LEARN_FROM[as],
    body: split(`${crumb(as === "video" ? HALF.videos : HALF.carousels, "Styles")}${head(LEARN_FROM[as], { lead: `Jauntcut studies how a ${as} you like tells its story and turns that into a style. You see the style first, then you save it or not.` })}
${group(`${field("link", b.label, { hint: b.hint })}<p class="soft">${b.what}</p><div class="acts">${act(b.open, "learn/link", { as, ...(shelf ? { shelf } : {}) }, { icon: as })}</div>`, `learn-${as}`)}
<div class="no-link"><h2>${b.none}</h2><p>${b.other}</p><div class="acts">${toLink(`/styles/learn/${as}${shelf ? `?shelf=${shelf}` : ""}`, b.upload, { look: "tint", icon: "upload" })}</div></div>`, happens(as), PANE),
  };
};

// ---- while it is watched ----
const going = (site: string) => `<div data-when="going" hidden><p class="sign"><i></i><b data-sign role="status"></b></p><progress data-bar max="1" value="0" aria-label="How far it is"></progress><p data-clock></p><p data-count></p><p data-todo></p>
<div class="acts">${site === "youtube" ? button("mute", "Unmute", true) : ""}${button("done", "The video has ended")}${button("pause", "Pause", true)}${button("stop", "Stop and delete the pictures", true)}</div><p class="soft">Keep this tab open in front.</p></div>
<div data-when="holes" hidden><p data-holes></p><div class="acts">${button("again", "Play it again")}${button("anyway", "Continue with these pictures", true)}${button("stop", "Stop and delete the pictures", true)}</div></div>
<p class="fix" data-bad role="alert" hidden></p>`;
// Laid out as split() in ui.ts: the post in the white part, and what to do beside it.
const watch = (given: object, top: string, screen: string, before: string, site: string) => `<div class="split watch ${site}" data-watch="${safe(JSON.stringify({ most: MOST_SECONDS, second: A_SECOND, least: LEAST_STILLS, slides: LEAST_SLIDES, bytes: MOST_BYTES, ...given }))}"><div class="work">${top}${screen}</div><aside class="aside" aria-label="What to do"><div data-when="before">${before}</div>${going(site)}</aside></div>`;
const TITLE = { youtube: "YouTube", instagram: "Instagram" };
export const watchPage = (ctx: Ctx, { query }: At): (StepPage & { frame: string }) | { to: string } => {
  const draft = query.get("draft"), post = isDraft(draft) && !isOver(ctx.root, draft) ? linkedPost(ctx.root, draft) : undefined;
  if (!isDraft(draft) || !post) return { to: START };
  const begun = begunWith(ctx.memory, (a) => a.draft === draft);
  if (begun) return { to: begun.go };
  const off = notReady(ctx), dis = off ? " disabled" : "", yt = post.site === "youtube";
  const frame = `<div class="screen" data-screen><iframe src="${safe(frameOf(post))}" title="The post, shown by ${TITLE[post.site]}" allow="autoplay; encrypted-media" sandbox="allow-scripts allow-same-origin allow-popups allow-presentation" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  const slides = post.as === "carousel", take = `Take pictures of the ${post.as}`;
  const before = `${off ? note(safe(off), "warn") : ""}<h2>${take}</h2><ol class="to-do"><li>${yt ? `The video plays from the beginning, without sound. Jauntcut takes ${A_SECOND} pictures a second while you watch.` : slides ? "Press the button, then go through all slides with the arrow on the post." : "Press the button, then play the video once."}</li><li>Your browser asks to share this tab. Allow it. Jauntcut only takes pictures of the post.</li></ol>
<div class="acts">${button(post.as, take, false, dis)}${button("stop", "Cancel", true)}</div>
${yt ? "" : `<p>If it says “Watch on Instagram”, it ${slides ? "opens" : "plays"} only there. <a href="/styles/learn/${post.as}?draft=${draft}">Add ${slides ? "screenshots" : "a screen recording"}</a> instead.</p>`}${sends(post.as)}${yt ? "" : `<p class="soft fine">Instagram shows the name of the account and its likes around a post, so those are in the pictures and can be in the thumbnail.</p>`}`;
  const top = `${crumb(startOf(post), LEARN_FROM[post.as])}<h1>${LEARN_FROM[post.as]}</h1>`;
  return { title: LEARN_FROM[post.as], frame: FRAMES[post.site], body: watch({ draft, site: post.site, origin: FRAMES[post.site] }, top, frame, before, post.site) };
};

// ---- what it learned ----
const throwAway = (j: JobRecord) => act("Don’t save", "learn/throw", { job: j.id }, { quiet: true, bad: true, ask: "Don’t save this style? Its pictures and what was learned are deleted. You can’t undo this.", no: "Go back" });
export const stillAt = (draft: string, n: number) => `/styles/still/${draft}/${n}`;
const seenOf = (root: string, draft: string) => chosen(stillsOf(root, draft));
const readForm = ({ root }: Ctx, j: JobRecord): StepPage => {
  const a = askedVideo(j)!, t = taughtIn(j)!, all = seenOf(root, a.draft), unsure = Object.values(t).includes(null);
  const form = group(`${styleFields(fieldsOf(t, a.seconds), false, true)}<div class="acts">${act("Save the style", "learn/save", { job: j.id })}${throwAway(j)}</div>`, `learned-${j.id}`);
  const beside = all.length ? `<div class="big-slide tall">${panels("still", all.map((s) => ({ key: s.n, html: `<img src="${stillAt(a.draft, s.n)}" alt="At ${s.at} seconds" loading="lazy">` })))}${picks("still", all.map((s) => ({ key: s.n, html: `<img src="${stillAt(a.draft, s.n)}" alt="" loading="lazy">${s.at} s`, label: `At ${s.at} seconds` })), undefined, { row: true })}</div>` : `<p class="soft">The pictures were deleted after one day. You can still save the style. Its thumbnail is then a cover made from its name.</p>`;
  return { title: "Check the new style", body: `<h1>Check the new style</h1><p class="lead">Correct anything that is wrong and give it a clear name. This comes from one post, so it may not work every time.</p>${unsure ? note(`${ASSISTANT.name} could not work out everything from the pictures. Fill in the marked fields before you save.`, "warn") : ""}${a.missing ? `<p class="soft">${a.missing} of ${a.missing + a.stills} pictures are missing because the tab was hidden or the video paused.</p>` : ""}<div class="read">${form}${beside}</div>` };
};
export const videoPage = (ctx: Ctx, { query }: At): StepPage | { to: string } => {
  const id = query.get("job"), draft = query.get("draft");
  if (id !== null) {
    const j = /^[1-9]\d*$/.test(id) ? ctx.memory.job(Number(id)) : undefined;
    if (j?.kind !== "learn") throw new Refused("This isn’t there any more");
    if (j.settled) return { to: HALF.videos };
    if (j.state === "done" && askedVideo(j) && taughtIn(j)) return readForm(ctx, j);
    return { title: "Learning from a video", body: `${jobBox(j)}<p class="soft">This takes a few minutes. You can leave this page. If this is interrupted, it starts again from the first picture.</p><div class="acts">${throwAway(j)}${toLink(HALF.videos, "Back to Styles", { look: "tint" })}</div>` };
  }
  if (!isDraft(draft) || isOver(ctx.root, draft)) return { to: `/styles/learn/video?draft=${newDraft()}` };
  const begun = begunWith(ctx.memory, (a) => a.draft === draft);
  if (begun) return { to: begun.go };
  if (linkedPost(ctx.root, draft)?.as === "carousel") return { to: `/styles/learn/carousel?draft=${draft}` };
  const off = notReady(ctx), drop = `<div class="screen" data-screen><video data-film muted playsinline hidden></video><div class="drop" data-film-drop><label>${icon("upload")}<span><b>Drop the recording here, or</b> <span class="b q">Add a screen recording</span></span><input type="file" accept="video/*"${off ? " disabled" : ""}></label></div></div>`;
  const top = `${crumb(FROM.video, LEARN_FROM.video)}${head("Learn from a screen recording", { lead: `Record your screen while the video plays, up to ${MOST_SECONDS / 60} minutes. Cut off everything before and after the video. Jauntcut starts as soon as you add the file.` })}`;
  return { title: "Learn from a screen recording", body: watch({ draft, site: "file" }, top, drop, `${off ? note(safe(off), "warn") : ""}${happens("video", false)}<p class="soft fine">The recording itself stays on your Mac.</p>`, "file") };
};

// ---- what the buttons do ----
const freeDraft = ({ memory, root }: Ctx, b: Body): string => {
  if (!isDraft(b.draft) || isOver(root, b.draft)) throw new Refused("This isn’t there any more. Start again");
  const begun = begunWith(memory, (a) => a.draft === b.draft);
  if (begun) throw new Refused(`Jauntcut is already learning from this ${begun.carousel ? "carousel" : "video"}`);
  return b.draft;
};
const theJob = ({ memory }: Ctx, b: Body): JobRecord => {
  const j = memory.job(number(b, "job"));
  if (j?.kind !== "learn" || j.settled) throw new Refused("This style was already saved or deleted");
  return j;
};
const known = ({ memory }: Ctx, { url }: Post): { go: string; say: string } | undefined => {
  const style = memory.styles().find((s) => s.from?.url === url), begun = begunWith(memory, (a) => a.link === url);
  if (begun) return { go: begun.go, say: "You already added this post. Check it here" };
  return style && { go: toStyle(style.id, "for" in style.style), say: `You already have a style from this post: “${style.style.name}”` };
};
export const learnActions: Record<string, Action> = {
  async link(ctx, b) {
    const as = text(b, "as") as Kind;
    if (!Object.hasOwn(FROM, as)) throw new Refused("Something is missing. Reload the page and try again");
    if (typeof b.link !== "string" || !b.link.trim()) throw new Refused(`Paste the link to a ${as} first`);
    const post = postIn(b.link, as), there = known(ctx, post);
    if (there) return there;
    const draft = newDraft();
    keepPost(ctx.root, draft, { ...post, ...(as === "carousel" && isShelf(b.shelf) ? { shelf: b.shelf } : {}) });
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
    if (all.length < LEAST_STILLS) throw new Refused(`Only ${all.length} ${all.length === 1 ? "picture was" : "pictures were"} taken, which is not enough. Start again and keep this tab in front`);
    if (!(seconds > 0 && seconds <= MOST_SECONDS + 1)) throw new Refused(`Videos can be up to ${MOST_SECONDS / 60} minutes long`);
    const by = typeof b.by === "string" ? b.by.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 80) : "", length = Math.max(seconds, all.at(-1)!.at);
    const job = ctx.runner.think("learn", { what: "Learning from a video", input: { draft, seconds: length, stills: all.length, missing: Math.max(0, Math.floor(length * A_SECOND) - all.length), ...(post ? { link: post.url } : {}), ...(by ? { by } : {}) } });
    return { go: toJob(job), job };
  },
  async save(ctx, b) {
    const { memory, root, now } = ctx, j = theJob(ctx, b), a = askedVideo(j);
    if (!a || !taughtIn(j) || j.state !== "done") throw new Refused("This is not finished yet");
    const style = styleIn(b, false), collage = await tryCollage(seenOf(root, a.draft), "video"); // before the pictures go
    const id = memory.together(() => {
      const added = memory.addStyle(style, { ...(a.link ? { url: a.link } : {}), ...(a.by ? { by: a.by } : {}), day: dayOf(now) });
      memory.emptyJob(j.id);
      return added;
    });
    const thumb = keepThumb(root, id, collage);
    dropDraft(root, a.draft);
    return { go: toStyle(id, false), say: saidSaved(style.name, "video", thumb) };
  },
  async throw(ctx, b) {
    if (b.job === undefined) {
      const draft = text(b, "draft");
      const free = freeDraft(ctx, { draft }), go = startOf(linkedPost(ctx.root, free));
      dropDraft(ctx.root, free);
      return { go };
    }
    const j = theJob(ctx, b), a = askedVideo(j);
    if (isGoing(j)) await ctx.runner.stop(j.id);
    if (a) dropDraft(ctx.root, a.draft);
    ctx.memory.emptyJob(j.id);
    return { go: FROM.video, say: "Not saved" };
  },
};
