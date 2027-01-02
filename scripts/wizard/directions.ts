// The second step: three short outlines of the post to choose from. The one that is chosen says whether it is a video or a
// carousel, drawn or with photos, and choosing it makes the post's folder. It can all be chosen by hand as well.
import { existsSync } from "node:fs";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { NAMES } from "../../src/language";
import { slugsIn } from "../app-data";
import { ASSISTANT, DETAILS } from "../assistant";
import { hasVoiceKey } from "../env-file";
import type { Idea } from "../idea-rules";
import { type AnyStyle, isDeck, SERIES, type Style } from "../styles";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import type { Series } from "../../src/story/series";
import { loadStory } from "./files";
import { ideaStep } from "./idea";
import { isWhole, likeNotes } from "./idea-check";
import { isAway } from "./idea-limits";
import { aboutIdea, big, coveredBy, coveredNote, inTongue, lastDay, marks, notReady, oldNotes, toPost } from "./idea-view";
import { type Directions, type Picked, pickedOf, PHOTO_ID, directionsIn, directionsJobsFor, directionsFor, notedOf, offered, seriousOnes, smallFile, styleIn, unfitIn } from "./directions-plan";
import { studiedFor } from "./directions-notes";
import { startsWith } from "./styles-top";
import { besides, builtOn, factsOf, inLanguage, KIND, strips, track } from "./directions-view";
import { startAhead } from "./research-ahead";
import { whole } from "./stands";
import { type Format, refuseIfUsed, restartPost, settled, startPost } from "./start-post";
import { ideaOf, lookOf } from "./state";
import { styleOf } from "./style-keep";
import { type Body, type Ctx, type JobRecord, type KeptIdea, number, Refused, STEP, type StepModule, text } from "./types";
import { act, choose, empty, field, group, head, jobBox, more, nextBar, note, pull, safe, segments, toLink, workNote } from "./ui";

const LOOK = { drawn: "Drawings", photos: "Real photos" } as const;
const LOOKED = { ...LOOK, both: "Real photos and drawings" } as const;
const LANGUAGES = ["en", "hi", "mr"] as const;

const theIdea = (ctx: Ctx, id: number): KeptIdea => {
  const k = ctx.memory.idea(id);
  if (!k) throw new Refused("This idea was deleted. Reload the page");
  if (!isWhole(k)) throw new Refused("This idea could not be opened. Choose another one");
  return k;
};
const oneOf = <T extends string>(b: Body, name: string, all: Record<T, unknown>, ask: string): T => {
  const v = b[name];
  if (typeof v !== "string" || !Object.hasOwn(all, v)) throw new Refused(ask);
  return v as T;
};
const formatIn = (b: Body): Format => ({ kind: oneOf(b, "kind", KIND, "Choose a video or a carousel"), look: oneOf(b, "look", LOOK, "Choose drawings or real photos"), language: oneOf(b, "language", NAMES, "Choose a language") });
// Without an outline: in the style that was asked for, which says the format too, or as it was filled in. Whether a playful one suits the
// subject is checked while outlines are made, so without them there is none.
// A video has a voice, so it is not begun before there is a key to record it with. A carousel has none.
const NO_KEY = "A video needs your ElevenLabs key, for its voice", ADD_KEY = { go: "/settings?part=voice", label: "Add your key" };
const voiced = (ctx: Ctx, kind: Format["kind"]) => { if (kind === "story" && !hasVoiceKey(ctx.root)) throw new Refused(NO_KEY, ADD_KEY); };
// A style that was asked for by name can be one for videos only.
const toldIn = (ctx: Ctx, told: unknown) => {
  const got = styleIn(ctx, told), its = got.style === undefined ? undefined : got.styles[got.style];
  if (its) voiced(ctx, isDeck(its) ? "carousel" : "story");
  return got;
};
const PLAYFUL = "is a playful style, and only outlines are checked for whether it suits the subject";
const byHand = (ctx: Ctx, b: Body): Format => {
  const { style: id, series, styles } = b.told ? styleIn(ctx, b.told) : { styles: {} as Record<string, AnyStyle> };
  if (id === undefined) return formatIn(b);
  const style = styles[id];
  if (style.tone === "playful") throw new Refused(`“${style.name}” ${PLAYFUL}. Make outlines first, or choose another style`);
  return { kind: isDeck(style) ? "carousel" : "story", look: style.pictures, language: oneOf(b, "language", NAMES, "Choose a language"), style: { id, style }, ...(series === undefined ? {} : { series }) };
};
const theSlug = (ctx: Ctx, slug: string) => {
  if (!SLUG.test(slug) || !slugsIn(ctx.root).includes(slug)) throw new Refused("This post does not exist or was archived");
  return slug;
};
const onItsWay = (j: JobRecord) => ["waiting", "going", "paused"].includes(j.state);

const kindOptions = (idea: Idea, key: boolean) => [
  { value: "story", label: KIND.story, icon: "video" as const, note: "A voice tells the story over maps, drawings or photos.", ...(key ? {} : { off: "Needs your ElevenLabs key" }) },
  { value: "carousel", label: KIND.carousel, icon: "carousel" as const, note: idea.kind === "trip" ? `A trip, day by day, on up to ${MOST_SLIDES} slides.` : `A set of tips on up to ${MOST_SLIDES} slides. It needs at least three separate tips.` },
];
const LOOKS = [
  { value: "drawn", label: LOOK.drawn, icon: "drawings" as const, note: "Maps and drawings made for this post." },
  { value: "photos", label: LOOK.photos, icon: "photos" as const, note: "Free photos and old pictures. The credits are added for you." },
];
// The language, with what is good to know about it said once below.
const languages = (ctx: Ctx, idea: Idea, name: string, on: string) => {
  return `<div class="lang"><span class="lab" aria-hidden="true">Language</span>${segments("Language", LANGUAGES.map((l) => ({ value: l, label: NAMES[l], on: l === on })), { name })}${idea.language ? `<p class="soft fine">The idea is written in ${NAMES[idea.language]}.</p>` : ""}</div>`;
};

// ---- how it is told ----
// `now`: the series the post is in, whose number it keeps.
const styleOptions = (ctx: Ctx, now?: Series): { value: string; label: string; note: string }[] => {
  const all = ctx.memory.styles(), rows = ctx.memory.series().flatMap((r) => { const s = all.find((x) => x.id === r.style)?.style; return s && !isDeck(s) ? [{ r, s }] : []; });
  const here = ctx.memory.choices().style, asked = (id: string) => (id === here ? " You chose this on the Styles page." : "");
  return [
    { value: "", label: "Let Jauntcut choose", note: "The three can have different styles, and can be videos or carousels." },
    ...rows.map(({ r, s }) => ({ value: `${SERIES}${r.id}`, label: `${big(r.name)}, number ${now?.name === r.name ? now.number : r.next}`, note: `${now?.name === r.name ? "This post is in this series" : "The next video in your series"}. Style: ${s.name}.` })),
    ...offered(ctx).map(({ id, style: s }) => ({ value: id, label: big(s.name), note: `${big(s.says)}. ${isDeck(s) ? "A carousel" : "A video"}.${asked(id)}` })),
  ];
};
// In a list, as there can be many. What there is to know about the chosen one stands below it.
const styleField = (options: ReturnType<typeof styleOptions>, on: string) =>
  `<div>${pull("told", "Style", options, on)}<div class="says-of" data-says="told">${options.map((o) => `<p class="soft fine" data-is="${safe(o.value)}"${o.value === on ? "" : " hidden"}>${safe(o.note)}</p>`).join("")}</div></div>`;
// Another one chosen here takes the place of what was asked for on the Styles page. The same one waits until a post is started.
const chosenHere = (ctx: Ctx, given: unknown) => { if ((typeof given === "string" ? given : "") !== (ctx.memory.choices().style ?? "")) ctx.memory.choose({ style: undefined }); };

// The three a button was pressed on, which may no longer be the newest.
const theThree = (ctx: Ctx, k: KeptIdea, b: Body) => {
  const job = number(b, "job"), got = directionsIn(ctx.memory.job(job), k.id, k.idea);
  if (!got) throw new Refused("These outlines are out of date. Reload the page");
  return { job, got };
};
const theOne = (ctx: Ctx, k: KeptIdea, b: Body) => {
  const { job, got } = theThree(ctx, k, b), n = number(b, "n"), plan = got.directions[n - 1];
  if (!plan) throw new Refused("This outline could not be found. Reload the page");
  return { job, got, n, plan };
};
// Pressed twice, or in two windows: the second would be a post nobody asked for.
const notMeanwhile = (k: KeptIdea, b: Body) => {
  if (number(b, "made") !== k.posts.length) throw new Refused("Another post was just started from this idea. Reload the page to see it");
};
const LONGEST = 600;
const short = (b: Body, name: string) => {
  const s = typeof b[name] === "string" ? b[name].normalize("NFC").trim() : "";
  if (s.length > LONGEST) throw new Refused(`Your text has ${s.length} characters. The limit is ${LONGEST}`);
  return s;
};
const think = (ctx: Ctx, k: KeptIdea, what: string, input: Record<string, unknown>) => {
  const why = notReady(ctx);
  if (why) throw new Refused(why);
  if (directionsJobsFor(ctx.memory, k.id).some(onItsWay)) throw new Refused("Outlines for this idea are already being made");
  if (k.state === "new" || isAway(k)) ctx.memory.setIdea(k.id, "suggested"); // no longer new, or put away since this page was opened: it is worked on again
  return { job: ctx.runner.think("directions", { what, input: { idea: k.id, studied: studiedFor(ctx.memory, k.idea), ...input } }) };
};

// Of one that is changed: the style and series it has. With none chosen it may also move to another one that is there.
const again = (ctx: Ctx, got: Directions) => ({ ...(got.style === undefined ? {} : { style: got.style }), ...(got.series === undefined ? {} : { series: got.series }), styles: { ...(got.style === undefined ? styleIn(ctx, "").styles : {}), ...got.styles }, ...(got.style !== undefined && got.styles?.[got.style]?.tone === "playful" ? seriousOnes(ctx) : {}) });
// What the three on their way were asked for with. Changing one alone asks for neither.
const askedWith = ({ input }: JobRecord) => {
  const { n, style, styles, language } = input as { n?: unknown; style?: unknown; styles?: Record<string, { name?: unknown } | undefined>; language?: unknown }, name = typeof style === "string" ? (styles?.[style]?.name ?? style) : undefined;
  return n === undefined ? `<p class="soft">Style: ${name === undefined ? "Jauntcut chooses" : safe(String(name))}. Language: ${NAMES[LANGUAGES.find((l) => l === language) ?? "en"]}. To change them, press Stop and choose again.</p>` : "";
};
// The series may be gone since, and then the post starts without one.
const seriesOf = (ctx: Ctx, got: Directions) => (got.series !== undefined && ctx.memory.series().some((r) => r.id === got.series) ? got.series : undefined);

export const directionsStep: StepModule = {
  async page(ctx, { idea: id, slug: at, query }) {
    const slug = at ?? query.get("post") ?? undefined, post = slug === undefined ? undefined : theSlug(ctx, slug), from = post ? await ideaOf(ctx.memory, ctx.root, post) : undefined, known = id ?? from;
    if (known === undefined) return { title: "Your outline", body: `${head("Your outline")}${empty("No saved outline", "This post was made without one.")}${post ? nextBar(`/create/${post}/words`) : ""}` };
    const k = theIdea(ctx, known), i = k.idea, off = notReady(ctx), key = hasVoiceKey(ctx.root), now = post ? await settled(ctx.memory, ctx.root, post) : undefined, other = !!post && from !== k.id;
    // The idea in short, above everything. All there is to know about it opens below it.
    const ctxOf = (html: string) => `<div class="ctx"><div><p class="say"${inTongue(i.language)}>${safe(i.hook)}</p>${marks(i, lastDay(i, dayOf(ctx.now)))}</div>${html}${aboutIdea(i)}</div>`;

    if (post && now!.words) {
      const look = lookOf(ctx.memory, ctx.root, post), made = pickedOf(ctx.root, post), styled = styleOf(ctx.root, post);
      return { title: "Your outline", body: `${head(made ? "Your outline" : `Your ${KIND[now!.kind].toLowerCase()}`, { lead: `This post is a ${KIND[now!.kind].toLowerCase()} in ${NAMES[now!.language]}. Its text is written, so you can no longer change the idea, format or language.` })}
${other ? note(`The text of ${toPost(ctx.root, post)} is already written, so you can’t change its idea.`, "warn") : ctxOf("")}
${made && !other ? `<section class="direction"><div class="oh"><div><h2 class="s">${safe(made.plan.name)}</h2>${factsOf(made.plan)}</div></div>${track(made.plan, { id: k.id, root: ctx.root, language: made.language, past: true })}<div class="folds">${more("More about this outline", besides(made.plan))}</div></section>` : made ? note(`It was made from the outline “${safe(made.plan.name)}”.`) : ""}
<section class="pictures">${styled || now!.design ? "<h2>Pictures</h2>" : ""}${styled ? `<p>It uses the style “${safe(styled.style.name)}” with ${LOOKED[look].toLowerCase()}. You can no longer change this.</p>` : now!.design ? `<p>It uses ${LOOKED[look].toLowerCase()}. The design is already made, so you can no longer change this.</p>` : group(`${choose("look", LOOKS, look, "Pictures")}<div class="acts">${act("Save this choice", "directions/look", { slug: post }, { look: "tint" })}</div>`)}</section>${other ? `<section class="pictures"><h2>The idea you chose</h2>${ctxOf("")}</section>` : ""}
<div class="acts">${toLink(`/create/directions/${k.id}`, "Make another post from this idea", { look: "tint", icon: "plus" })}</div>${nextBar(`/create/${post}/words`)}` };
    }

    const jobs = directionsJobsFor(ctx.memory, k.id), going = jobs.find(onItsWay), got = directionsFor(ctx.memory, k.id, i), again = !post && k.posts.length > 0;
    const { look: usualLook, language: usualLanguage } = ctx.memory.choices(), here = post && !other, was = here ? pickedOf(ctx.root, post) : undefined;
    const made = again ? await Promise.all(k.posts.filter((p) => slugsIn(ctx.root).includes(p)).map((p) => settled(ctx.memory, ctx.root, p).then((x) => x.kind, () => undefined))) : [];
    const first = "format" in i && i.format === "carousel" ? "carousel" : "story", left = (["story", "carousel"] as const).filter((x) => !made.includes(x));
    // Another way means another kind, as long as there is one left.
    const chosen: Format = {
      kind: !key ? "carousel" : here ? now!.kind : again && !left.includes(first) && left.length ? left[0] : first,
      look: here ? lookOf(ctx.memory, ctx.root, post) : usualLook,
      language: here ? now!.language : (i.language ?? usualLanguage),
    };
    const warned = again || here ? [] : coveredBy(ctx, k, likeNotes(ctx.memory).get(k.id)), language = unfitIn(jobs[0])?.language ?? got?.language ?? chosen.language;
    // Why there is nothing newer than what is shown: the last one broke off, or what it brought can't be read.
    const last = jobs[0], [why, raw] = (last?.why ?? "").split(DETAILS), broke = !last || going || last.id === got?.job || unfitIn(last) ? undefined : last.state === "done" ? "The newest outlines could not be opened. Ask for three new ones." : last.state === "failed" ? whole(`The outlines could not be made${why ? `: ${why}` : ""}`) : undefined;
    const start = post ? { slug: post, idea: k.id } : { idea: k.id, made: k.posts.length }, busy = going ? "New outlines are being made" : undefined;
    // Not "language", as the form below has that: of buttons with one name, a browser lets only one be chosen on a page.
    const tongue = languages(ctx, i, "tongue", language);
    // The style: the one that was asked for on the Styles page, then that of what is shown, as long as it is still there.
    const styles = styleOptions(ctx, here && now!.kind === "story" ? (await loadStory(ctx.root, post)).series : undefined), wanted = ctx.memory.choices().style ?? (got?.series === undefined ? got?.style : `${SERIES}${got.series}`), told = styleField(styles, wanted !== undefined && styles.some((s) => s.value === wanted) ? wanted : "");
    const unfit = going ? undefined : unfitIn(last), other_ = unfit?.instead ? offered(ctx).find((s) => s.id === unfit.instead) : undefined;
    const picked = got && was?.job === got.job ? was.n : undefined, title = got ? "Choose an outline" : "Three ways to tell it";
    // What was asked for on the Styles or Series page, as long as it is there: the outlines that are shown may be older, and may have none of it.
    const kept = ctx.memory.choices().style, waits = kept && styles.some((s) => s.value === kept) ? styleIn(ctx, kept) : undefined, its = waits?.style === undefined ? undefined : waits.styles[waits.style], row = ctx.memory.series().find((r) => r.id === waits?.series);
    const elsewhere = its && got && !going && !unfit && kept !== (got.series === undefined ? got.style : `${SERIES}${got.series}`) ? `<div class="note"><p>These outlines are not ${row ? `for the series “${safe(row.name)}”` : `in the style “${safe(its.name)}”`}.</p><div class="acts">${act("Make new outlines", "directions/make", { idea: k.id, tongue: language, told: kept! }, { look: "tint", icon: "same", off })}</div></div>` : "";
    const gets = its && its.tone !== "playful" ? { told: kept! } : {}, format = "told" in gets ? startsWith(ctx.memory, !!post) : `${its ? `<p>“${safe(its.name)}” ${PLAYFUL}. A post you start here does not use it.</p>` : ""}${choose("kind", kindOptions(i, key), chosen.kind, "Format")}${choose("look", LOOKS, chosen.look, "Pictures")}`;
    const skip = more("Skip the outline", group(`<p>${"told" in gets ? "" : "You choose the format here. "}The next step is ${STEP.words}, where the text is written.</p>${format}${languages(ctx, i, "language", chosen.language)}
<div class="acts">${post ? act(here ? "Start again with these choices" : "Use this idea", "directions/change", { ...start, ...gets }, { look: "tint", ...(here ? { ask: "Start again with these choices? Jauntcut keeps a copy of the old version." } : {}) }) : act("Start without an outline", "directions/start", { ...start, ...gets }, { look: "tint" })}</div>`, `format-${k.id}`), !!off && !got);
    return {
      title,
      body: `${head(title, { lead: got ? `Three short outlines of your idea${inLanguage(got.language)}. ${here ? "You can still choose another one" : `Choose one to start the post${post ? " again" : ""}`}. Its facts are checked in the next step, ${STEP.words}.` : "Jauntcut writes three short outlines of your idea. You choose one. Nothing else is made before that." })}
${ctxOf(toLink(`/create${post ? `?post=${post}` : ""}`, "Choose another idea", { look: "text", icon: "back" }))}
${again ? note(`You already made ${k.posts.map((p) => toPost(ctx.root, p)).join(", ")} from this idea. This starts a new post and does not change ${k.posts.length === 1 ? "that one" : "those"}.`) : ""}
${post ? `<div class="note"><p>If you ${here ? "change this" : "use this idea"}, ${toPost(ctx.root, post)} starts again from the beginning. Its text is not written yet, so nothing is lost.${was && !picked ? ` It was made from the outline “${safe(was.plan.name)}”.` : ""}</p>${here && !picked ? `<div class="acts">${toLink(`/create/${post}`, "Keep the post as it is", { look: "tint" })}</div>` : ""}</div>` : ""}
${key ? "" : note(`${NO_KEY}. You can make a carousel without one. ${toLink(ADD_KEY.go, ADD_KEY.label, { look: "text", icon: "key" })}`, "warn")}
${coveredNote(ctx, warned)}${warned.length ? `<div class="acts">${act("Find a different idea on this topic", "directions/angle", { idea: k.id, post: warned[0].post }, { look: "tint", icon: "ideas", off })}</div>` : ""}${oldNotes(i, dayOf(ctx.now))}
${going ? `${jobBox(going)}${askedWith(going)}<p class="soft">Jauntcut looks for photos first, so this takes a few minutes. You can leave this page${got ? ", or choose one of the outlines below" : ""}.</p>` : broke ? `${note(safe(broke), "warn")}${last.state === "failed" && raw ? more("Show details", `<p>${safe(raw)}</p>`) : ""}` : ""}
${unfit ? `${note(`<b>${safe(unfit.name)} doesn’t suit this subject.</b> ${safe(unfit.why)}`, "warn")}${other_ ? `<div class="acts">${act(`Use the style ${other_.style.name} instead`, "directions/make", { idea: k.id, tongue: language, told: other_.id }, { look: got ? "tint" : "main", off })}</div>` : ""}` : ""}
${elsewhere}${got ? `${strips({ id: k.id, root: ctx.root, idea: i, got, pick: start, says: here ? "Use this outline instead" : "Use this outline", picked, go: post && `/create/${post}`, off, busy, ...(key ? {} : { voiceless: "Needs your ElevenLabs key" }) })}
<section class="tint fits"><h2>None of these fits?</h2>${group(`<div class="op"><div>${field("wrong", "What is wrong with them? (optional)", { rows: 2, hint: "Example: too loud, too much like an advert, I have seen this before" })}<p class="soft fine">What you write is also remembered for later posts.</p>${builtOn(notedOf(got, i), i, true)}</div><div>${told}${tongue}</div></div><div class="acts">${act("Make three new outlines", "directions/others", { idea: k.id, job: got.job }, { look: "tint", icon: "same", off: off ?? busy })}</div>`, `others-${k.id}`)}${skip}</section>`
    : going ? skip : `<section class="tint fits">${group(`<div class="op even"><div>${told}</div><div>${tongue}</div></div>${builtOn(studiedFor(ctx.memory, i), i, false)}<div class="acts">${act("Show me three outlines", "directions/make", { idea: k.id }, { look: unfit && other_ ? "tint" : "main", icon: "outline", off })}</div>${off ? "" : workNote()}`, `make-${k.id}`)}${skip}</section>`}`,
    };
  },
  async file(ctx, idea, name) {
    const [, id] = /^(.+)\.jpg$/.exec(name) ?? [];
    if (!/^[1-9]\d*$/.test(idea) || !id || !PHOTO_ID.test(id)) return undefined;
    const file = smallFile(ctx.root, Number(idea), id);
    return existsSync(file) ? { file, type: "image/jpeg" } : undefined;
  },
  actions: {
    async pick(ctx, body) {
      const slug = body.slug === undefined ? undefined : theSlug(ctx, text(body, "slug")), k = theIdea(ctx, number(body, "idea")), { got, job, n, plan } = theOne(ctx, k, body);
      const f: Format = { kind: plan.kind, look: plan.look, language: got.language, ...(plan.style === undefined ? {} : { style: { id: plan.style, style: got.styles![plan.style] } }), ...(seriesOf(ctx, got) === undefined ? {} : { series: got.series }) }, picked: Picked = { job, n, language: got.language, care: got.care, plan };
      voiced(ctx, plan.kind);
      if (slug === undefined) notMeanwhile(k, body);
      const go = `/create/${slug === undefined ? await startPost(ctx, k, f, picked) : await restartPost(ctx, slug, k, f, picked)}/words`;
      return { go, ...(got.series !== undefined && f.series === undefined ? { say: "The series was removed, so this post is not part of a series" } : {}) };
    },
    async make(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), done = think(ctx, k, `Making three outlines for “${k.idea.title}”`, { language: oneOf(body, "tongue", NAMES, "Choose a language"), ...toldIn(ctx, body.told) });
      chosenHere(ctx, body.told);
      startAhead(ctx, k);
      return done;
    },
    async others(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), { job } = theThree(ctx, k, body), wrong = short(body, "wrong"), done = think(ctx, k, `Making three new outlines for “${k.idea.title}”`, { language: oneOf(body, "tongue", NAMES, "Choose a language"), ...toldIn(ctx, body.told), from: job, ...(wrong ? { wrong } : {}) });
      chosenHere(ctx, body.told);
      startAhead(ctx, k);
      return done;
    },
    async one(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), { got, job, n, plan } = theOne(ctx, k, body), wish = short(body, "wish");
      if (!wish) throw new Refused("First write what should change");
      return think(ctx, k, `Changing the outline “${plan.name}”`, { language: got.language, ...again(ctx, got), studied: notedOf(got, k.idea), from: job, n, wish });
    },
    async start(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), f = byHand(ctx, body);
      voiced(ctx, f.kind);
      notMeanwhile(k, body);
      return { go: `/create/${await startPost(ctx, k, f)}/words` };
    },
    async change(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug")), k = theIdea(ctx, number(body, "idea")), f = byHand(ctx, body);
      voiced(ctx, f.kind);
      return { go: `/create/${await restartPost(ctx, slug, k, f)}/words` };
    },
    async look(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug")), look = oneOf(body, "look", LOOK, "Choose drawings or real photos"), was = ctx.memory.post(slug);
      refuseIfUsed(ctx.memory, slug);
      if (styleOf(ctx.root, slug)) throw new Refused("The style decides the pictures of this post, so you can’t change them here");
      if ((await settled(ctx.memory, ctx.root, slug)).design) throw new Refused("The design is already made, so you can’t switch between drawings and photos");
      ctx.memory.keepPost({ slug, idea: was?.idea, look, started: was?.started ?? ctx.now.toISOString() });
      return { go: `/create/${slug}` };
    },
    // The answer is shown with the ideas, so that is where it leads.
    async angle(ctx, body) {
      await ideaStep.actions.angle(ctx, body);
      return { go: "/create" };
    },
  },
};
