// The Finish step: the caption, the files to post, and noting that they were posted. Nothing is sent from here.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Carousel } from "../../src/carousel/schema";
import { day } from "../../src/carousel/words";
import type { Story } from "../../src/story/schema";
import { videoOf } from "../app-data";
import { ASSISTANT } from "../assistant";
import { ALTS, altsMissing } from "../alts";
import { checkCarousel } from "../carousel-rules";
import { dayOf, newest } from "../next-step";
import { readyToPack } from "../pack";
import { changedSince, hasPassed } from "../post-files";
import { type HandPost, tooOld } from "../post-rules";
import { readingOf } from "../script-rules";
import { asOf } from "./approved";
import { captionProblems, CATEGORIES, creditsOf, labelOf, newNumbers, ownWords, Proposal } from "./caption";
import { madeSince } from "./drawn-from";
import { loadCarousel, loadPost, loadStory, savePost, topicDir, versionIn, wizardKind } from "./files";
import { free, inDays, losesNotes, notApproved, plain, refuseFor, said, stillsWrong, unfit, voiceStands, wentWrong, whys, type Why, working } from "./stands";
import { type State, stateOf } from "./state";
import { putWhole } from "./takes";
import { type Action, type Body, type Ctx, Refused, type StepModule, text } from "./types";
import { act, choose, field, group, jobBox, more, note, safe } from "./ui";

const FILM = "Making the video", SLIDES = "Making the slides", PACK = "Packing";
const LOST = "The file of the caption, post.ts, has notes written by hand. Saving here writes it afresh without them; the old one is kept in .cache/mcp.";

// Shows a file in the Finder. In an object, so that a test can put its own in place.
export const finder = {
  show: (path: string) => new Promise<void>((ok, no) => {
    const said = () => no(new Refused("The Finder did not open. The folder is out/packs, in Jauntcut’s own"));
    spawn("open", ["-R", path], { stdio: "ignore" }).on("error", said).on("close", (code) => (code ? said() : ok()));
  }),
};

// ---- how it stands ----
type Stand = {
  slug: string; st: State; post: HandPost; story?: Story; carousel?: Carousel;
  shut: Why[]; // why no files can be made
  made: boolean; there: boolean; unpassed: boolean; // made: they are of the post as it is now, and passed. there: some are, whatever they are of. unpassed: of the post as it is, but not passed
  steps: string; packed: boolean; // packed: the folder is of these files and words
};
const stand = async (ctx: Ctx, slug: string): Promise<Stand> => {
  const { root, memory, now } = ctx, kind = wizardKind(root, slug), st = await stateOf(memory, root, slug), post = await loadPost(root, slug), today = dayOf(now);
  const has = (f: string) => existsSync(join(root, f)), out = kind === "story" ? `out/instagram/${slug}.mp4` : `out/carousels/${slug}/1.jpg`, steps = `out/packs/${slug}/steps.html`;
  const old = tooOld(post, today).map((p) => ({ says: plain(p) })), closed = notApproved(st), there = has(out);
  const unchanged = there && !changedSince(root, slug, kind, out).length && madeSince(root, slug, out);
  const whole = (made: boolean) => ({ made, there, unpassed: unchanged && !made, steps, packed: made && newest(root, steps, [out, `topics/${slug}/post.ts`, `topics/${slug}/${ALTS}`]) });
  if (kind === "carousel") {
    const carousel = await loadCarousel(root, slug), dir = join(root, "out", "carousels", slug);
    const real = st.look === "photos", wrong = checkCarousel(carousel, today, real ? "apart" : "asked").problems.map((p) => ({ says: plain(p), to: `/create/${slug}/words`, label: "Open Words" }));
    if (real) wrong.push(...altsMissing(root, slug, carousel).map((p) => ({ says: plain(p), to: `/create/${slug}/look`, label: "Open Look" })));
    const count = there ? readdirSync(dir).filter((f) => /^\d+\.jpg$/.test(f)).length : 0;
    return { slug, st, post, carousel, shut: [...closed, ...old, ...wrong], ...whole(unchanged && has(`out/carousels/${slug}/caption.txt`) && count === carousel.slides.length) };
  }
  const story = await loadStory(root, slug), voice = unfit(memory, now, voiceStands(root, slug, story)).map((w) => ({ to: `/create/${slug}/voice`, label: "Open Voice", ...w }));
  const words = post.caption?.trim() ? captionProblems(slug, post, creditsOf(root, slug, story)).map((p) => ({ says: plain(p) })) : [{ says: "The caption is not written yet" }];
  // Packing reads the day of the paid plan from post.ts, where saving the caption puts it. Settings may have changed since.
  if (!words.length && !voice.length && post.paidVoiceSince !== memory.choices().paidVoiceSince) words.push({ says: "The day your paid voice plan started is not saved with the caption yet. Press Save the caption" });
  const stale = readingOf(story, today).problems.map((p) => ({ says: plain(p), to: `/create/${slug}/words`, label: "Open Words" }));
  // Until the voice is approved, what is still to do for it is Voice's to say.
  return { slug, st, post, story, shut: [...closed, ...old, ...stale, ...(closed.length ? [] : voice), ...words], ...whole(unchanged && hasPassed(root, slug)) };
};

// ---- the caption ----
// What the job handed in last, if it was not used or turned down. Read again here: a stored result can be anything.
const proposal = (ctx: Ctx, slug: string) => {
  const job = ctx.memory.jobs({ slug, kind: "caption", states: ["done"] })[0];
  if (!job || job.settled) return undefined;
  const read = Proposal.safeParse(job.result);
  return { id: job.id, given: read.success ? read.data : undefined };
};
const settle = (ctx: Ctx, slug: string, b: Body) => {
  const job = typeof b.job === "number" ? ctx.memory.job(b.job) : undefined;
  if (job?.slug === slug && job.kind === "caption") ctx.memory.changeJob(job.id, { settled: true });
};
// A YouTube description written by hand waits here while there is no title: in post.ts it would ask for one.
const waitsIn = (ctx: Ctx, slug: string) => join(ctx.root, "topics", slug, "youtube-description.txt");
const label = '<p class="soft">On Instagram the video is labelled as made with AI, because its voice is made by a computer. The steps say where to turn that on. On YouTube the answer is No, unless it shows a real person, event or place in a way that never was.</p>';

const captionPart = (ctx: Ctx, s: Stand, busy: boolean) => {
  const { slug, post } = s, story = s.story!, now = post.caption?.trim() ?? "", needs = notApproved(s.st, "words");
  const p = proposal(ctx, slug), given = p?.given, credits = creditsOf(ctx.root, slug, story), value = given?.caption ?? now, title = given ? (given.youtubeTitle ?? post.youtube?.title) : post.youtube?.title;
  const head = "<h2>Caption</h2>", shown = (words: string) => `<p class="panel"${story.language ? ` lang="${story.language}"` : ""}>${safe(words)}</p>`;
  if (needs.length || busy) return `${head}${whys(needs)}${now ? shown(now) : ""}`;
  const failed = ctx.memory.jobs({ slug, kind: "caption" })[0], numbers = value ? newNumbers([ownWords(value, credits), title ?? ""], story) : [];
  const ask = losesNotes(ctx.root, slug, "post.ts") ? LOST : undefined;
  return `${head}${p && !given ? note("What was handed in can’t be read. Ask for it again", "wrong") : ""}${given ? note(`${ASSISTANT.name} wrote this. It is not saved until you press Save.`) : ""}
    ${failed && ["failed", "paused", "stopped"].includes(failed.state) ? jobBox(failed) : ""}
    ${group(`${field("caption", "Under the video", { value, rows: 12, lang: story.language })}${field("title", "YouTube title, only if it goes there too", { value: title ?? "", lang: story.language })}
      ${choose("category", CATEGORIES.map((c) => ({ value: c, label: c === "travel" ? "Travel" : "Education" })), given?.category ?? post.youtube?.category ?? "education", "YouTube category")}${existsSync(waitsIn(ctx, slug)) ? note("The YouTube description you wrote is kept, and is used again once there is a title") : ""}
      ${numbers.length ? note(`The script doesn’t say ${numbers.map((n) => `“${safe(n)}”`).join(", ")}. Make sure it is right`, "warn") : ""}
      <div class="acts">${act("Save the caption", "finish/caption", { slug, was: versionIn(ctx.root, slug, "post.ts") ?? "", ...(p ? { job: p.id } : {}) }, { ask })}${p ? act("Don’t use it", "finish/drop", { slug, job: p.id }, { quiet: true }) : ""}</div>`, `caption-${p?.id ?? "own"}`)}
    ${given && now ? more("The caption you have now", shown(now)) : ""}
    ${credits.length ? more("Credits it has to hold, word for word", `<ul class="rows">${credits.map((c) => `<li>${safe(c.line)}</li>`).join("")}</ul>`) : ""}
    ${ctx.assistant === "ready" ? group(`${field("wish", "What should it be like? You can leave this empty")}${act(value ? "Write another" : "Write the caption", "finish/write", { slug }, { quiet: !!value })}`, "wish")
      : note(`${safe(ASSISTANT.name)} is not connected, so write the caption yourself, or <a href="/settings">connect it in Settings</a>`)}`;
};

// ---- making the files ----
const HARD = "Your Mac works hard and gets warm meanwhile, and nothing else heavy can start.";
// The video that is there, whatever it is of. With the time it was made, so that one made again is loaded again.
const watch = (ctx: Ctx, slug: string) => `<div class="big"><video src="/video/${safe(slug)}?${Math.round(statSync(join(ctx.root, videoOf(slug)), { throwIfNoEntry: false })?.mtimeMs ?? 0)}" controls playsinline preload="metadata"></video></div>`;
const filesPart = async (ctx: Ctx, s: Stand) => {
  const { slug } = s, film = !!s.story, what = film ? "video" : "slides", wrong = wentWrong(ctx, slug, [FILM, SLIDES, PACK]);
  const title = (s.story ?? s.carousel!).title || slug, ask = film ? `Make the video of ${title}? It takes ten minutes or more. ${HARD}` : `Make the slides of ${title}? It takes a few minutes. ${HARD}`;
  const failed = wrong ? `${note(wrong.state === "stopped" ? "It was stopped before it was done" : s.made ? `The ${what} ${film ? "is" : "are"} made. Packing did not work` : s.unpassed && film ? "The video was made, but did not pass its last check" : `The ${what} could not be made`, "wrong")}${said(wrong)}${s.story ? stillsWrong(slug, voiceStands(ctx.root, slug, s.story).failed) : ""}` : "";
  const player = film && s.there ? watch(ctx, slug) : "";
  // Which of the two it is, where the files tell. For slides they don't.
  const oldOnes = !s.there ? "" : !film ? (wrong ? "" : "The slides there are from before the last changes, or did not pass the last check") : !s.unpassed ? "This video is from before the last changes" : wrong ? "" : "This video is of the post as it is now, but it did not pass the last check";
  const make = (label: string, quiet = false) => act(label, "finish/make", { slug }, { quiet, ask, off: s.shut.length ? "Not yet: see what is missing above" : undefined });
  if (!s.made) return `<h2>Files</h2>${player}${failed}${oldOnes ? note(oldOnes, "warn") : ""}${whys(s.shut)}${make("Make the files")}`;
  if (s.packed) return `<h2>Files</h2>${player}${whys(s.shut)}${note(`Everything to post is in out/packs/${safe(slug)}/`)}<div class="acts"><a class="b" href="/steps/${safe(slug)}">Open the steps</a>${act("Show in Finder", "finish/show", { slug }, { quiet: true })}${make("Make them again", true)}</div>`;
  const found = s.shut.length ? [] : await readyToPack(slug, ctx.root, ctx.now).then((r) => r.problems, (e: Error) => [e.message.replaceAll(`${resolve(ctx.root)}/`, "")]);
  return `<h2>Files</h2>${player}${failed}${note(`The ${what} ${film ? "is" : "are"} made and up to date. ${film ? "It does" : "They do"} not have to be made again, only packed.`)}${whys(s.shut)}${found.length ? `${note("This is in the way of packing", "wrong")}<ul class="rows">${found.map((p) => `<li>${safe(plain(p))}</li>`).join("")}</ul>` : ""}
    <div class="acts">${act("Pack them", "finish/pack", { slug }, { off: s.shut.length ? "Not yet: see what is missing above" : undefined })}${make("Make them again", true)}</div>`;
};

// ---- posted ----
const PLACES = ["Instagram", "YouTube"];
const plus = (d: string, days: number) => new Date((day(d)! + days) * 86_400_000).toISOString().slice(0, 10);
const alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const postedPart = (ctx: Ctx, s: Stand) => {
  const { slug } = s, today = dayOf(ctx.now), all = ctx.memory.posted().filter((p) => p.post === slug), read = ctx.memory.results().filter((r) => r.post === slug);
  if (!all.length && !existsSync(join(ctx.root, s.steps))) return "";
  const rows = all.map((p) => `<li><b>${safe(p.where)}</b>, ${inDays(p.day)}${plus(p.day, 7) <= today && !read.some((r) => alike(r.where, p.where)) ? note(`It has been out for a week: <a href="/results">note how many views it had</a>`) : ""}
    ${more("Put it right", group(`${field("where", "Where", { value: p.where })}${field("day", "Day", { type: "date", value: p.day })}<div class="acts">${act("Save", "finish/put-right", { slug, was: p.where })}${act("It wasn’t posted there", "finish/not-posted", { slug, was: p.where }, { quiet: true })}</div>`, `posted-${p.where}`))}</li>`).join("");
  const next = PLACES.find((p) => !all.some((a) => alike(a.where, p))) ?? "other";
  return `<h2>Posted</h2>${rows ? `<ul class="rows">${rows}</ul>` : ""}${group(`${choose("where", [...PLACES.map((p) => ({ value: p, label: p })), { value: "other", label: "Somewhere else" }], next, "Where did you post it?")}${field("other", "Where, if somewhere else")}${field("day", "On which day", { type: "date", value: today })}${act("I posted it", "finish/posted", { slug }, { quiet: all.length > 0 })}`, "posted")}`;
};
const postedOf = (ctx: Ctx, slug: string) => ctx.memory.posted().filter((p) => p.post === slug);
const placeIn = (b: Body) => {
  const where = text(b, "where") === "other" && "other" in b ? (typeof b.other === "string" ? b.other.trim() : "") : text(b, "where");
  const name = PLACES.find((p) => alike(p, where)) ?? where.replace(/\s+/g, " ");
  if (!name) throw new Refused("Say where you posted it");
  if (name.length > 60) throw new Refused("Give the place a shorter name, 60 letters at most");
  return name;
};
const dayIn = (ctx: Ctx, b: Body) => {
  const d = text(b, "day");
  if (day(d) === undefined) throw new Refused("Choose the day it was posted");
  if (d > dayOf(ctx.now)) throw new Refused(`${inDays(d)} has not come yet`);
  return d;
};
const noted = (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), was = text(b, "was");
  topicDir(ctx.root, slug);
  if (!postedOf(ctx, slug).some((p) => p.where === was)) throw new Refused("This was changed since the page was loaded. Load it again");
  return { slug, was };
};

const start = (again: boolean): Action => async (ctx, b) => {
  const slug = text(b, "slug"), s = await stand(ctx, slug), kind = s.story ? "story" : "carousel";
  refuseFor(s.shut);
  if (!again && !s.made) throw new Refused("Something changed since this page was loaded, so the files have to be made again first. Load the page again");
  free(ctx, slug);
  // It can stand in line, so each command holds the post against what is approved now before it makes anything.
  const as = asOf(s.st.prints.voice);
  return { job: ctx.runner.run([...(again ? [kind === "story" ? ["render", slug, as] : ["carousel", slug, as]] : []), ["pack", slug, as]], { slug, what: !again ? PACK : kind === "story" ? FILM : SLIDES, heavy: true }) };
};

export const finishStep: StepModule = {
  async page(ctx, { slug = "" }) {
    const s = await stand(ctx, slug), job = working(ctx, slug);
    const caption = s.story ? `${captionPart(ctx, s, !!job)}${label}` : `<h2>Caption</h2><p class="panel"${s.carousel!.language ? ` lang="${s.carousel!.language}"` : ""}>${safe(s.carousel!.caption)}</p><p class="soft">Approved with the words. To change it, <a href="/create/${safe(slug)}/words">go back to Words</a>.</p>`;
    const until = s.post.goodUntil && day(s.post.goodUntil) !== undefined && !tooOld(s.post, dayOf(ctx.now)).length ? note(`This is news: post it by ${inDays(s.post.goodUntil)}`) : "";
    const files = job ? `<h2>Files</h2>${jobBox(job)}` : await filesPart(ctx, s), posted = postedPart(ctx, s);
    return { title: "Finish", body: `<p class="of"><a href="/create/${safe(slug)}/preview">See it play first</a></p><div class="two"><div><section class="side">${caption}</section></div><div><section class="side">${until}${files}</section>${posted ? `<section class="side">${posted}</section>` : ""}</div></div>` };
  },

  actions: {
    async write(ctx, b) {
      const slug = text(b, "slug"), wish = typeof b.wish === "string" ? b.wish.trim() : "";
      if (wizardKind(ctx.root, slug) !== "story") throw new Refused("A carousel’s caption is written with its words");
      refuseFor(notApproved(await stateOf(ctx.memory, ctx.root, slug), "words"));
      if (ctx.assistant !== "ready") throw new Refused(`${ASSISTANT.name} is not connected. Connect it in Settings`);
      if (wish.length > 500) throw new Refused("Say it in 500 letters at most");
      free(ctx, slug);
      return { job: ctx.runner.think("caption", { slug, what: "Writing the caption", input: wish ? { wish } : {} }) };
    },
    async caption(ctx, b) {
      const slug = text(b, "slug"), was = typeof b.was === "string" && b.was ? b.was : undefined;
      if (wizardKind(ctx.root, slug) !== "story") throw new Refused("A carousel’s caption is changed in Words");
      refuseFor(notApproved(await stateOf(ctx.memory, ctx.root, slug), "words"));
      const caption = text(b, "caption").replace(/\r\n?/g, "\n"), title = typeof b.title === "string" ? b.title.trim() : "", category = CATEGORIES.find((c) => c === b.category);
      const story = await loadStory(ctx.root, slug), { youtube, ...kept } = await loadPost(ctx.root, slug), since = ctx.memory.choices().paidVoiceSince;
      if (title && !category) throw new Refused("Choose Travel or Education for YouTube");
      const waits = waitsIn(ctx, slug), description = youtube?.description || (existsSync(waits) ? readFileSync(waits, "utf8") : undefined);
      const post: HandPost = {
        ...kept, caption, ...(since ? { paidVoiceSince: since } : {}), ...(kept.generated ? { generated: labelOf(kept) } : {}),
        ...(title ? { youtube: { ...(description ? { description } : {}), title, category: category! } } : {}),
      };
      const wrong = captionProblems(slug, post, creditsOf(ctx.root, slug, story));
      if (wrong.length) throw new Refused(`Not saved. ${wrong.map(plain).join(". ")}`);
      if (versionIn(ctx.root, slug, "post.ts") !== was) throw new Refused("The caption was changed elsewhere since this page was loaded. Copy your words, then load the page again");
      free(ctx, slug);
      if (!title && youtube?.description) putWhole(waits, youtube.description);
      savePost(ctx.root, slug, post, was);
      if (title) rmSync(waits, { force: true });
      settle(ctx, slug, b);
      return {};
    },
    async drop(ctx, b) {
      settle(ctx, text(b, "slug"), b);
      return {};
    },
    make: start(true),
    pack: start(false),
    async show(ctx, b) {
      const slug = text(b, "slug");
      topicDir(ctx.root, slug); // so the name is one folder, and never a path or an option
      const steps = resolve(ctx.root, "out", "packs", slug, "steps.html");
      if (!existsSync(steps)) throw new Refused("There is no folder yet. Make the files first");
      await finder.show(steps);
      return { say: "Shown in the Finder" };
    },
    async posted(ctx, b) {
      const slug = text(b, "slug"), where = placeIn(b), on = dayIn(ctx, b);
      topicDir(ctx.root, slug);
      const all = postedOf(ctx, slug);
      if (!all.length && !existsSync(join(ctx.root, "out", "packs", slug, "steps.html"))) throw new Refused("Make the files first: nothing is packed for this post yet");
      if (all.some((p) => alike(p.where, where))) throw new Refused(`It is noted for ${where} already. Press Put it right there`);
      ctx.memory.addPosted({ post: slug, where, day: on });
      return {};
    },
    async "put-right"(ctx, b) {
      const { slug, was } = noted(ctx, b), where = placeIn(b), on = dayIn(ctx, b);
      if (postedOf(ctx, slug).some((p) => p.where !== was && alike(p.where, where))) throw new Refused(`It is noted for ${where} already`);
      ctx.memory.together(() => {
        ctx.memory.dropPosted(slug, was);
        ctx.memory.addPosted({ post: slug, where, day: on });
      });
      return {};
    },
    async "not-posted"(ctx, b) {
      const { slug, was } = noted(ctx, b);
      ctx.memory.dropPosted(slug, was);
      return {};
    },
  },
};
