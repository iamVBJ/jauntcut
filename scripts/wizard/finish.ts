// The last step, Final files: the caption, the files to post, and noting where they were posted and how they did. Nothing is sent from here.
import { spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Carousel } from "../../src/carousel/schema";
import { day } from "../../src/carousel/words";
import type { Story } from "../../src/story/schema";
import { picturesOf, videoOf } from "../app-data";
import { ASSISTANT } from "../assistant";
import { ALTS, altsMissing } from "../alts";
import { LATER } from "../later";
import { checkCarousel } from "../carousel-rules";
import { dayOf, newest } from "../next-step";
import { readyToPack } from "../pack";
import { swipe } from "../pages/cards";
import { copy, howTo } from "../pages/words";
import { changedSince, hasPassed } from "../post-files";
import { type HandPost, tooOld } from "../post-rules";
import { readingOf } from "../script-rules";
import { sinceFor } from "../voice-plan";
import { asOf } from "./approved";
import { captionProblems, CATEGORIES, creditsOf, labelOf, newNumbers, ownWords, Proposal } from "./caption";
import { madeSince } from "./drawn-from";
import { loadCarousel, loadPost, loadStory, savePost, topicDir, versionIn, wizardKind } from "./files";
import { postedActions, postedPart } from "./posted";
import { free, inDays, losesNotes, notApproved, notConnected, plain, refuseFor, said, stillsWrong, unfit, voiceStands, wentWrong, whys, type Why, working } from "./stands";
import { type State, stateOf } from "./state";
import { putWhole } from "./takes";
import { type Action, type Body, type Ctx, Refused, STEP, stepName, type StepModule, text } from "./types";
import { act, bottomBar, choose, field, group, head, jobBox, more, note, safe, split } from "./ui";

const FILM = "Making the video", SLIDES = "Making the slides", PACK = "Putting all files in one folder", FOLDER = "Save files";
const MADE = [FILM, SLIDES, PACK, "Creating the posting folder", "Packing"]; // a job is known again by its name, and packing was called so before
const LOST = "The caption file of this post was edited outside Jauntcut. This change can rewrite it, and notes in it may be lost. Jauntcut keeps a copy of the old file.";

const ABOVE = "First do what the yellow box says";

// Shows a file in the Finder. In an object, so that a test can put its own in place.
export const finder = {
  show: (path: string) => new Promise<void>((ok, no) => {
    const said = () => no(new Refused("Finder did not open. Open the folder out/packs inside the Jauntcut folder"));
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
    const real = st.look === "photos", wrong = checkCarousel(carousel, today, real ? "apart" : "asked").problems.map((p) => ({ says: plain(p), to: `/create/${slug}/words`, label: `Open ${STEP.words}` }));
    if (real) wrong.push(...altsMissing(root, slug, carousel).map((p) => ({ says: plain(p), to: `/create/${slug}/look`, label: `Open ${stepName("look", kind)}` })));
    const count = there ? readdirSync(dir).filter((f) => /^\d+\.jpg$/.test(f)).length : 0;
    return { slug, st, post, carousel, shut: [...closed, ...old, ...wrong], ...whole(unchanged && has(`out/carousels/${slug}/caption.txt`) && count === carousel.slides.length) };
  }
  const story = await loadStory(root, slug), stands = voiceStands(root, slug, story), voice = unfit(memory, now, stands).map((w) => ({ to: `/create/${slug}/voice`, label: `Open ${STEP.voice}`, ...w }));
  const words = post.caption?.trim() ? captionProblems(slug, post, creditsOf(root, slug, story)).map((p) => ({ says: plain(p) })) : [{ says: "Write the caption first" }];
  // Packing reads from post.ts from which day the plan was paid, where saving the caption puts it. The recording may be another one since.
  if (!words.length && !voice.length && post.paidVoiceSince !== sinceFor(memory.choices(), stands.recordedOn)) words.push({ says: "Press Save the caption once more, so that this post says that its voice is from a paid plan" });
  const stale = readingOf(story, today).problems.map((p) => ({ says: plain(p), to: `/create/${slug}/words`, label: `Open ${STEP.words}` }));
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
const label = `<section class="ailabel"><h2>When you post it</h2><ul class="rows"><li><b>Instagram</b><p>Turn on the AI label, because the voice is made by a computer. “How to post it” shows where.</p></li><li><b>YouTube</b><p>Answer No to the AI question, unless the video shows a real person, place or event in a way that never happened.</p></li></ul></section>`;

const captionPart = (ctx: Ctx, s: Stand, busy: boolean) => {
  const { slug, post } = s, story = s.story!, now = post.caption?.trim() ?? "", needs = notApproved(s.st, "words");
  const p = proposal(ctx, slug), given = p?.given, credits = creditsOf(ctx.root, slug, story), value = given?.caption ?? now, title = given ? (given.youtubeTitle ?? post.youtube?.title) : post.youtube?.title;
  const head = "<h2>Caption</h2>", shown = (words: string) => `<p class="panel"${story.language ? ` lang="${story.language}"` : ""}>${safe(words)}</p>`;
  if (needs.length || busy) return `${head}${whys(needs)}${now ? shown(now) : ""}`;
  const failed = ctx.memory.jobs({ slug, kind: "caption" })[0], numbers = value ? newNumbers([ownWords(value, credits), title ?? ""], story) : [];
  const ask = losesNotes(ctx.root, slug, "post.ts") ? LOST : undefined, waiting = existsSync(waitsIn(ctx, slug));
  const drop = p ? act("Don’t save", "finish/drop", { slug, job: p.id }, { look: "text", icon: "close" }) : "";
  // Its main button only while there is something new to save.
  const form = `${group(`${field("caption", "Caption", { value, rows: 12, lang: story.language })}
      ${more("Also posting to YouTube", `${field("title", "YouTube title", { value: title ?? "", lang: story.language })}
      ${choose("category", CATEGORIES.map((c) => ({ value: c, label: c === "travel" ? "Travel" : "Education" })), given?.category ?? post.youtube?.category ?? "education", "YouTube category")}${waiting ? note("Your YouTube description is saved. It is used when you add a title.") : ""}`, !!title || waiting)}
      ${numbers.length ? note(`${numbers.map((n) => `“${safe(n)}”`).join(", ")} ${numbers.length > 1 ? "are" : "is"} not in the text of the video. Check that ${numbers.length > 1 ? "they are" : "it is"} right.`, "warn") : ""}
      <div class="acts">${act("Save the caption", "finish/caption", { slug, was: versionIn(ctx.root, slug, "post.ts") ?? "", ...(p ? { job: p.id } : {}) }, { ask, quiet: !!now && !given })}${given ? drop : ""}</div>`, `caption-${p?.id ?? "own"}`)}
    ${given && now ? more("Your current caption", shown(now)) : ""}
    ${credits.length ? more("Photo and sound credits that must be in the caption", `<ul class="rows">${credits.map((c) => `<li>${safe(c.line)}</li>`).join("")}</ul>`) : ""}`;
  const wish = (label: string, quiet: boolean) => group(`${field("wish", "Anything it should mention? (optional)")}<div class="acts">${act(label, "finish/write", { slug }, { quiet })}</div>`, "wish");
  const news = `${p && !given ? `${note(`The caption ${safe(ASSISTANT.name)} wrote can’t be read. Ask for a new one.`, "wrong")}<div class="acts">${drop}</div>` : ""}${failed && ["failed", "paused", "stopped"].includes(failed.state) ? jobBox(failed) : ""}`;
  if (ctx.assistant !== "ready") return `${head}${news}${note(`${safe(ASSISTANT.name)} is not ${ctx.assistant === "missing" ? "set up on this Mac" : "signed in"}, so write the caption yourself. <a href="/settings?part=assistant">Open Settings</a>`)}${given ? theirs() : ""}${form}`;
  return `${head}${news}${given ? theirs() : ""}${value ? `${form}${more("Ask for another caption", wish("Ask for another caption", true))}` : `${wish("Write a caption for me", false)}${more("Write it yourself", form)}`}`;
};
const theirs = () => note(`${safe(ASSISTANT.name)} wrote this caption. Press Save the caption to keep it.`);

// ---- making the files ----
const HARD = "Your Mac may get warm, and other big jobs wait until this is done.";
// The video that is there, whatever it is of. With the time it was made, so that one made again is loaded again.
const watch = (ctx: Ctx, slug: string) => `<div class="big"><video src="/video/${safe(slug)}?${Math.round(statSync(join(ctx.root, videoOf(slug)), { throwIfNoEntry: false })?.mtimeMs ?? 0)}" controls playsinline preload="metadata"></video></div>`;
// `html`: the files and how they stand. `bar`: what is left to do, always in sight. `first`: whether the caption still asks for the main button.
const filesPart = async (ctx: Ctx, s: Stand, first: boolean): Promise<{ html: string; bar: string }> => {
  const { slug } = s, film = !!s.story, what = film ? "video" : "slides", is = film ? "is" : "are", wrong = wentWrong(ctx, slug, MADE), head = `<h2>Final ${what}</h2>`;
  const title = ctx.memory.named(slug)?.name ?? ((s.story ?? s.carousel!).title || slug), ask = film ? `Make the video “${title}”? It takes ten minutes or more. ${HARD}` : `Make the slides for “${title}”? It takes a few minutes. ${HARD}`;
  const failed = wrong ? `${note(`${wrong.state === "stopped" ? "This was stopped before it was done" : s.made ? `The ${what} ${is} ready, but could not be put in one folder` : s.unpassed && film ? "The video was made, but it has not passed the automatic check" : `The ${what} could not be made`}.`, "wrong")}${said(wrong)}${s.story ? stillsWrong(slug, voiceStands(ctx.root, slug, s.story).failed) : ""}` : "";
  const seen = !s.there ? "" : film ? watch(ctx, slug) : swipe(slug, picturesOf(ctx.root, slug, "carousel"), (n) => s.carousel!.slides[n - 1]?.alt?.trim() || `Slide ${n}`);
  // Which of the two it is, where the files tell. For slides they don't.
  const oldOnes = !s.there ? "" : !film ? (wrong ? "" : "These slides are out of date, or the automatic check is not done. Make them again.") : !s.unpassed ? "This video is out of date. Make it again." : wrong ? "" : "This video is up to date but has not passed the automatic check. Make it again.";
  const off = s.shut.length ? ABOVE : undefined, look = first || off ? "tint" : "main", todo = `${s.shut.length} thing${s.shut.length === 1 ? "" : "s"} to do first`;
  const make = (again = false) => act(`Make the ${what}${again || s.there ? " again" : ""}`, "finish/make", { slug }, { look: again ? "text" : look, icon: again || s.there ? "same" : film ? "video" : "carousel", ask, off });
  const after = `<div class="acts">${make(true)}</div>`;
  if (!s.made) return { html: `${head}${failed}${oldOnes ? note(oldOnes, "warn") : ""}${whys(s.shut)}${seen || (off ? "" : `<p class="soft">Not made yet. ${film ? "It takes ten minutes or more" : "It takes a few minutes"}, and your Mac may get warm.</p>`)}`, bar: bottomBar(off ? todo : s.there ? `The ${what} ${film ? "has" : "have"} to be made again` : `Everything is ready to make the ${what}`, make(), off ? "warn" : s.there ? "info" : "tick") };
  if (s.packed) return { html: `${head}${whys(s.shut)}${seen}${after}`, bar: bottomBar("Everything you need is in one folder", `${act("Show in Finder", "finish/show", { slug }, { quiet: true, icon: "folder" })}${howTo(slug, look === "main" || !first ? "main" : "text")}`, "tick") };
  const found = s.shut.length ? [] : await readyToPack(slug, ctx.root, ctx.now).then((r) => r.problems, (e: Error) => [e.message.replaceAll(`${resolve(ctx.root)}/`, "")]);
  return {
    html: `${head}${failed}${whys(s.shut)}${found.length ? `${note("Fix this first:", "wrong")}<ul class="rows">${found.map((p) => `<li>${safe(plain(p))}</li>`).join("")}</ul>` : ""}${seen}${after}`,
    bar: bottomBar(off ? todo : `The ${what} ${is} ready`, act(FOLDER, "finish/pack", { slug }, { look, icon: "folder", off }), off ? "warn" : "tick"),
  };
};

const start = (again: boolean): Action => async (ctx, b) => {
  const slug = text(b, "slug"), s = await stand(ctx, slug), kind = s.story ? "story" : "carousel";
  refuseFor(s.shut);
  if (!again && !s.made) throw new Refused("Something changed after you opened this page. Reload it and make the video or slides again");
  free(ctx, slug);
  // It can stand in line, so each command holds the post against what is approved now before it makes anything.
  const as = asOf(s.st.prints.voice);
  return { job: ctx.runner.run([...(again ? [kind === "story" ? ["render", slug, as] : ["carousel", slug, as]] : []), ["pack", slug, as]], { slug, what: !again ? PACK : kind === "story" ? FILM : SLIDES, heavy: true }) };
};

// `views`: whether it asks how the post did (../later.ts).
export const finishPage = async (ctx: Ctx, { slug = "" }: { slug?: string }, views = LATER.views) => {
  const s = await stand(ctx, slug), job = working(ctx, slug), c = s.carousel, what = c ? "slides" : "video";
  const caption = c
    ? `<h2>Caption</h2><p class="panel"${c.language ? ` lang="${c.language}"` : ""}>${safe(c.caption)}</p><div class="acts">${copy("Copy the caption", c.caption, { quiet: true, icon: "copy" })}</div><p class="soft">You approved this with the text. To change it, go to <a href="/create/${safe(slug)}/words">${STEP.words}</a>.</p>`
    : `${captionPart(ctx, s, !!job)}${label}`;
  // One main button on the page: that of the caption, as long as there is something to write or to save.
  const first = !c && !job && !notApproved(s.st, "words").length && (!s.post.caption?.trim() || !!proposal(ctx, slug)?.given);
  const until = s.post.goodUntil && day(s.post.goodUntil) !== undefined && !tooOld(s.post, dayOf(ctx.now)).length ? note(`This is news. Post it by ${inDays(s.post.goodUntil)}.`, "warn") : "";
  const files = job ? { html: `<h2>Final ${what}</h2>${jobBox(job)}`, bar: "" } : await filesPart(ctx, s, first), posted = postedPart(ctx, slug, s.packed ? "quiet" : "closed", views);
  const lead = `The caption and the finished ${what}. You post ${c ? "them" : "it"} yourself: nothing is sent from here.`;
  return { title: STEP.finish, body: `${split(`${head(STEP.finish, { lead })}${until}${caption}`, `<section class="final">${files.html}</section>${posted ? `<section>${posted}</section>` : ""}`, `The finished ${what}`)}${files.bar}` };
};

export const finishStep: StepModule = {
  page: (ctx, at) => finishPage(ctx, at),

  actions: {
    async write(ctx, b) {
      const slug = text(b, "slug"), wish = typeof b.wish === "string" ? b.wish.trim() : "";
      if (wizardKind(ctx.root, slug) !== "story") throw new Refused(`The caption of a carousel is written in ${STEP.words}`);
      refuseFor(notApproved(await stateOf(ctx.memory, ctx.root, slug), "words"));
      if (notConnected(ctx)) throw new Refused(notConnected(ctx));
      if (wish.length > 500) throw new Refused("Use 500 characters or fewer");
      free(ctx, slug);
      return { job: ctx.runner.think("caption", { slug, what: "Writing the caption", input: wish ? { wish } : {} }) };
    },
    async caption(ctx, b) {
      const slug = text(b, "slug"), was = typeof b.was === "string" && b.was ? b.was : undefined;
      if (wizardKind(ctx.root, slug) !== "story") throw new Refused(`Change the caption of a carousel in ${STEP.words}`);
      refuseFor(notApproved(await stateOf(ctx.memory, ctx.root, slug), "words"));
      const caption = text(b, "caption").replace(/\r\n?/g, "\n"), title = typeof b.title === "string" ? b.title.trim() : "", category = CATEGORIES.find((c) => c === b.category);
      const story = await loadStory(ctx.root, slug), { youtube, ...kept } = await loadPost(ctx.root, slug), choices = ctx.memory.choices(), { recordedOn } = voiceStands(ctx.root, slug, story), since = recordedOn ? sinceFor(choices, recordedOn) : choices.paidVoiceSince;
      if (title && !category) throw new Refused("Choose Travel or Education for YouTube");
      const waits = waitsIn(ctx, slug), description = youtube?.description || (existsSync(waits) ? readFileSync(waits, "utf8") : undefined);
      const post: HandPost = {
        ...kept, caption, ...(since ? { paidVoiceSince: since } : {}), ...(kept.generated ? { generated: labelOf(kept) } : {}),
        ...(title ? { youtube: { ...(description ? { description } : {}), title, category: category! } } : {}),
      };
      const wrong = captionProblems(slug, post, creditsOf(ctx.root, slug, story));
      if (wrong.length) throw new Refused(`Not saved. ${wrong.map(plain).join(". ")}`);
      if (versionIn(ctx.root, slug, "post.ts") !== was) throw new Refused("The caption was changed somewhere else. Copy your text, then reload the page");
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
      if (!existsSync(steps)) throw new Refused("There is no folder yet. Make the video or slides first");
      await finder.show(steps);
      return { say: "Opened in Finder" };
    },
    ...postedActions,
  },
};
