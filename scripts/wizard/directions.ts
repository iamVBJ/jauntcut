// The second step: three rough versions of the post to pick from. The one that is picked says whether it is a video or a
// carousel, drawn or with photos, and picking it makes the post's folder. It can all be chosen by hand as well.
import { existsSync } from "node:fs";
import { MOST_SLIDES } from "../../src/carousel/schema";
import { NAMES } from "../../src/language";
import { slugsIn } from "../app-data";
import { ASSISTANT } from "../assistant";
import type { Idea } from "../idea-rules";
import { type AnyStyle, isDeck, SERIES, type Style } from "../styles";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import type { Series } from "../../src/story/series";
import { loadStory } from "./files";
import { ideaStep } from "./idea";
import { isWhole, likeNotes } from "./idea-check";
import { asked, coveredBy, coveredNote, details, head, notReady, oldNotes, toPost, whyNow } from "./idea-view";
import { type Directions, type Picked, pickedOf, PHOTO_ID, directionsIn, directionsJobsFor, directionsFor, notedOf, smallFile, unfitIn } from "./directions-plan";
import { studiedFor } from "./directions-notes";
import { builtOn, KIND, strips } from "./directions-view";
import { type Format, refuseIfUsed, restartPost, settled, startPost } from "./start-post";
import { lookOf } from "./state";
import { styleOf } from "./style-keep";
import { type Body, type Ctx, type JobRecord, type KeptIdea, number, Refused, type StepModule, text } from "./types";
import { act, choose, field, group, jobBox, more, note, safe } from "./ui";

const LOOK = { drawn: "Drawn", photos: "Real photos" } as const;
const LOOKED = { ...LOOK, both: "Real photos and drawings" } as const;
const LANGUAGES = ["en", "hi", "mr"] as const;
const SETTINGS = `<a href="/settings">Settings</a>`;

const theIdea = (ctx: Ctx, id: number): KeptIdea => {
  const k = ctx.memory.idea(id);
  if (!k) throw new Refused("This idea isn’t there any more");
  if (!isWhole(k)) throw new Refused("This idea can’t be read, so nothing can be made from it");
  return k;
};
const oneOf = <T extends string>(b: Body, name: string, all: Record<T, unknown>, ask: string): T => {
  const v = b[name];
  if (typeof v !== "string" || !Object.hasOwn(all, v)) throw new Refused(ask);
  return v as T;
};
const formatIn = (b: Body): Format => ({ kind: oneOf(b, "kind", KIND, "Choose a video or a carousel"), look: oneOf(b, "look", LOOK, "Choose drawn or real photos"), language: oneOf(b, "language", NAMES, "Choose a language") });
const theSlug = (ctx: Ctx, slug: string) => {
  if (!SLUG.test(slug) || !slugsIn(ctx.root).includes(slug)) throw new Refused("This post isn’t there, or it was filed away");
  return slug;
};
const onItsWay = (j: JobRecord) => ["waiting", "going", "paused"].includes(j.state);

const kindOptions = (idea: Idea) => [
  { value: "story", label: KIND.story, note: "A voice tells it over maps, drawings or photos, in 75 to 120 seconds." },
  { value: "carousel", label: KIND.carousel, note: idea.kind === "trip" ? `A trip, day by day, on up to ${MOST_SLIDES} slides.` : `As a set of tips, on up to ${MOST_SLIDES} slides. It needs at least three points that each stand alone.` },
];
const LOOKS = [
  { value: "drawn", label: LOOK.drawn, note: "Maps, drawings and movement made for this post." },
  { value: "photos", label: LOOK.photos, note: "Free photos and old pictures, with their credits." },
];
const languageOptions = (ctx: Ctx, idea: Idea) => LANGUAGES.map((l) => ({
  value: l, label: NAMES[l],
  note: [...(idea.language === l ? ["The idea is in it."] : []), ...(ctx.memory.choices().narrators[l] ? [] : ["No narrator is chosen for it yet. A video can be started, and its voice step waits until you choose one in Settings."])].join(" ") || undefined,
}));

// ---- how it is told ----
const offered = (ctx: Ctx) => ctx.memory.styles().filter((s) => !s.hidden);
// `now`: the series the post is in, whose number it keeps.
const styleOptions = (ctx: Ctx, now?: Series) => {
  const all = ctx.memory.styles(), rows = ctx.memory.series().flatMap((r) => { const s = all.find((x) => x.id === r.style)?.style; return s && !isDeck(s) ? [{ r, s }] : []; });
  const never = (s: AnyStyle) => (s.never.length ? ` Never for ${s.never.join(", ")}.` : "");
  return [
    { value: "", label: "Let Jauntcut choose", note: "Each of the three goes its own way, as a video or a carousel." },
    ...rows.map(({ r, s }) => ({ value: `${SERIES}${r.id}`, label: `${r.name}, number ${now?.name === r.name ? now.number : r.next}`, note: `${now?.name === r.name ? "The series this post is in" : "The next one of your series"}, told as ${s.name}.${never(s)}` })),
    ...offered(ctx).map(({ id, style: s }) => ({ value: id, label: s.name, note: `${s.says}. ${isDeck(s) ? `A carousel of ${s.slides.join(" to ")} slides` : `A video of ${s.seconds.join(" to ")} seconds`}.${never(s)}` })),
  ];
};
// What the job gets: the chosen one, or all there are to choose from, whole. So what happens to a style meanwhile changes nothing.
const styleIn = (ctx: Ctx, given: unknown) => {
  const chosen = typeof given === "string" ? given : "", all = ctx.memory.styles(), row = chosen.startsWith(SERIES) ? ctx.memory.series().find((r) => `${SERIES}${r.id}` === chosen) : undefined, one = all.find((s) => s.id === (row?.style ?? chosen) && (row || !s.hidden));
  if (chosen && !one) throw new Refused("This style isn’t there any more. Choose another");
  const some = one ? [one] : offered(ctx);
  return {
    ...(one ? { style: one.id } : {}), ...(row ? { series: row.id } : {}), styles: Object.fromEntries(some.map((s) => [s.id, s.style])),
    ...(one?.style.tone === "playful" ? seriousOnes(ctx) : {}),
  };
};
// What may tell a subject that a playful one is wrong for.
const seriousOnes = (ctx: Ctx) => ({ serious: Object.fromEntries(offered(ctx).filter((s) => s.style.tone === "serious").map((s) => [s.id, s.style.says])) });
// Another one chosen here takes the place of what was asked for on the Styles page. The same one waits until a post is started.
const chosenHere = (ctx: Ctx, given: unknown) => { if ((typeof given === "string" ? given : "") !== (ctx.memory.choices().style ?? "")) ctx.memory.choose({ style: undefined }); };

// The three a button was pressed on, which may no longer be the newest.
const theThree = (ctx: Ctx, k: KeptIdea, b: Body) => {
  const job = number(b, "job"), got = directionsIn(ctx.memory.job(job), k.id, k.idea);
  if (!got) throw new Refused("These directions aren’t there any more. Load the page again");
  return { job, got };
};
const theOne = (ctx: Ctx, k: KeptIdea, b: Body) => {
  const { job, got } = theThree(ctx, k, b), n = number(b, "n"), plan = got.directions[n - 1];
  if (!plan) throw new Refused("There is no such direction");
  return { job, got, n, plan };
};
// Pressed twice, or in two windows: the second would be a post nobody asked for.
const notMeanwhile = (k: KeptIdea, b: Body) => {
  if (number(b, "made") !== k.posts.length) throw new Refused("A post was started from this idea meanwhile. Load the page again");
};
const LONGEST = 600;
const short = (b: Body, name: string, what: string) => {
  const s = typeof b[name] === "string" ? b[name].normalize("NFC").trim() : "";
  if (!s) throw new Refused(`Say ${what} first`);
  if (s.length > LONGEST) throw new Refused(`That is ${s.length} letters. Say it in ${LONGEST} at most`);
  return s;
};
const think = (ctx: Ctx, k: KeptIdea, what: string, input: Record<string, unknown>) => {
  const why = notReady(ctx);
  if (why) throw new Refused(why);
  if (directionsJobsFor(ctx.memory, k.id).some(onItsWay)) throw new Refused("Directions of this idea are on their way already");
  return { job: ctx.runner.think("directions", { what, input: { idea: k.id, studied: studiedFor(ctx.memory, k.idea), ...input } }) };
};

// Of one that is changed: the style and series it has. With none chosen it may also move to another one that is there.
const again = (ctx: Ctx, got: Directions) => ({ ...(got.style === undefined ? {} : { style: got.style }), ...(got.series === undefined ? {} : { series: got.series }), styles: { ...(got.style === undefined ? styleIn(ctx, "").styles : {}), ...got.styles }, ...(got.style !== undefined && got.styles?.[got.style]?.tone === "playful" ? seriousOnes(ctx) : {}) });
// The series may be gone since, and then the post starts without one.
const seriesOf = (ctx: Ctx, got: Directions) => (got.series !== undefined && ctx.memory.series().some((r) => r.id === got.series) ? got.series : undefined);

export const directionsStep: StepModule = {
  async page(ctx, { idea: id, slug: at, query }) {
    const slug = at ?? query.get("post") ?? undefined, post = slug === undefined ? undefined : theSlug(ctx, slug), known = id ?? (post ? ctx.memory.post(post)?.idea : undefined);
    if (known === undefined) throw new Refused("This post was not started from an idea here, so there are no directions for it");
    const k = theIdea(ctx, known), i = k.idea, off = notReady(ctx), now = post ? await settled(ctx.memory, ctx.root, post) : undefined, other = !!post && ctx.memory.post(post)?.idea !== k.id;
    const top = `${head(i)}${whyNow(i)}${asked(i)}${details(i)}`;

    if (post && now!.words) {
      const look = lookOf(ctx.memory, ctx.root, post), made = pickedOf(ctx.root, post), styled = styleOf(ctx.root, post);
      return { title: "Directions", body: `${other ? note(`${toPost(ctx.root, post)} has words already, so its idea stays as it is.`, "warn") : top}
${made ? note(`It was made from the direction “${safe(made.plan.name)}”.`) : ""}
${note(`This post is a ${KIND[now!.kind].toLowerCase()} in ${NAMES[now!.language]}. It has words, so its idea, kind and language stay as they are.`)}
${styled ? note(`It is told in the style “${safe(styled.style.name)}”, which goes with ${LOOKED[look].toLowerCase()}, so that stays too.`) : now!.design ? note(`Its look is ${LOOKED[look].toLowerCase()}. It has a design, so that stays too.`) : group(`${choose("look", LOOKS, look, "Drawn or photos")}<div class="acts">${act("Change the look", "directions/look", { slug: post })}</div>`)}
<div class="acts"><a class="b" href="/create/${post}">Go on with it</a><a class="b q" href="/create/directions/${k.id}">Make it another way too</a></div>` };
    }

    const jobs = directionsJobsFor(ctx.memory, k.id), going = jobs.find(onItsWay), got = directionsFor(ctx.memory, k.id, i), again = !post && k.posts.length > 0;
    const { look: usualLook, language: usualLanguage } = ctx.memory.choices(), here = post && !other, was = here ? pickedOf(ctx.root, post) : undefined;
    const made = again ? await Promise.all(k.posts.filter((p) => slugsIn(ctx.root).includes(p)).map((p) => settled(ctx.memory, ctx.root, p).then((x) => x.kind, () => undefined))) : [];
    const first = "format" in i && i.format === "carousel" ? "carousel" : "story", left = (["story", "carousel"] as const).filter((x) => !made.includes(x));
    // Another way means another kind, as long as there is one left.
    const chosen: Format = {
      kind: here ? now!.kind : again && !left.includes(first) && left.length ? left[0] : first,
      look: here ? lookOf(ctx.memory, ctx.root, post) : usualLook,
      language: here ? now!.language : (i.language ?? usualLanguage),
    };
    const warned = again || here ? [] : coveredBy(ctx, k, likeNotes(ctx.memory).get(k.id)), language = unfitIn(jobs[0])?.language ?? got?.language ?? chosen.language;
    // Why there is nothing newer than what is shown: the last one broke off, or what it brought can't be read.
    const last = jobs[0], broke = !last || going || last.id === got?.job || unfitIn(last) ? undefined : last.state === "done" ? "The last directions can’t be read, so they are not shown" : last.state === "failed" ? `No directions this time${last.why ? `: ${last.why}` : ""}` : undefined;
    const start = post ? { slug: post, idea: k.id } : { idea: k.id, made: k.posts.length }, busy = going ? "New ones are on their way" : undefined;
    // Not "language", as the form below has that: of buttons with one name, a browser lets only one be chosen on a page.
    const tongue = choose("tongue", languageOptions(ctx, i), language, "Language");
    // The style: the one that was asked for on the Styles page, then that of what is shown, as long as it is still there.
    const styles = styleOptions(ctx, here && now!.kind === "story" ? (await loadStory(ctx.root, post)).series : undefined), wanted = ctx.memory.choices().style ?? (got?.series === undefined ? got?.style : `${SERIES}${got.series}`), told = choose("told", styles, styles.some((s) => s.value === wanted) ? wanted : "", "How should it be told?");
    const unfit = going ? undefined : unfitIn(last), other_ = unfit?.instead ? offered(ctx).find((s) => s.id === unfit.instead) : undefined;
    return {
      title: got ? "Pick a direction" : "Directions",
      body: `${top}
${again ? note(`Made already as ${k.posts.map((p) => toPost(ctx.root, p)).join(", ")}. This starts another post, and leaves ${k.posts.length === 1 ? "that one" : "those"} as ${k.posts.length === 1 ? "it is" : "they are"}.`) : ""}
${post ? note(`${here ? "Changing this" : "Taking this idea"} starts ${toPost(ctx.root, post)} over. It has no words yet, so nothing is lost.${was && was.job !== got?.job ? ` It was made from the direction “${safe(was.plan.name)}”.` : ""}`) : ""}
${coveredNote(ctx, warned)}${warned.length ? `<div class="acts">${act("Find a new angle", "directions/angle", { idea: k.id, post: warned[0].post }, { quiet: true, off })}</div>` : ""}${oldNotes(i, dayOf(ctx.now))}
${going ? `${jobBox(going)}<p class="soft">It looks for real photos first, so this takes some minutes. You can go on elsewhere meanwhile${got ? ", or pick one of those below" : ""}.</p>` : broke ? note(safe(broke), "warn") : ""}
${unfit ? `${note(`<b>${safe(unfit.name)} doesn’t suit this subject.</b> ${safe(unfit.why)}`, "warn")}${other_ ? `<div class="acts">${act(`Tell it as ${other_.style.name}`, "directions/make", { idea: k.id, tongue: language, told: other_.id }, { off })}</div>` : ""}` : ""}
${got ? `${strips({ id: k.id, idea: i, got, pick: start, says: here ? "Take this one instead" : "Pick this one", picked: was?.job === got.job ? was.n : undefined, off, busy })}
<section><h2>None of these</h2>${group(`${field("wrong", "What is wrong with them?", { rows: 2, hint: "Too loud, too much like an advert, I have seen this before" })}<p class="soft">It goes into the next three, and into what is kept in mind for later posts.</p>${told}${tongue}<div class="acts">${act("Make three others", "directions/others", { idea: k.id, job: got.job }, { quiet: true, off: off ?? busy })}</div>`, `others-${k.id}`)}</section>`
    : going ? "" : group(`<p>Three rough versions of this idea, slide by slide, before anything is made.</p>${builtOn(studiedFor(ctx.memory, i), i, "They will be built on")}${told}${tongue}<div class="acts">${act("Show me three directions", "directions/make", { idea: k.id }, { off })}</div>`, `make-${k.id}`)}
${more("Choose without a direction", group(`${choose("kind", kindOptions(i), chosen.kind, "Video or carousel")}${choose("look", LOOKS, chosen.look, "Drawn or photos, never both in one post")}${choose("language", languageOptions(ctx, i), chosen.language, "Language")}
${LANGUAGES.every((l) => ctx.memory.choices().narrators[l]) ? "" : `<p class="soft">You choose a narrator for each language in ${SETTINGS}.</p>`}
<div class="acts">${post ? act(here ? "Change it" : "Use this idea", "directions/change", start, { quiet: !!got }) : act("Start the post", "directions/start", start, { quiet: !!got })}</div>`, `format-${k.id}`), !!off && !got)}
<div class="acts">${here ? `<a class="b q" href="/create?post=${post}">Pick another idea</a><a class="b q" href="/create/${post}">Leave it as it is</a>` : `<a class="b q" href="/create${post ? `?post=${post}` : ""}">Back to the ideas</a>`}</div>`,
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
      if (slug === undefined) notMeanwhile(k, body);
      const go = `/create/${slug === undefined ? await startPost(ctx, k, f, picked) : await restartPost(ctx, slug, k, f, picked)}/words`;
      return { go, ...(got.series !== undefined && f.series === undefined ? { say: "The series these were made for is gone, so this post is in none" } : {}) };
    },
    async make(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), done = think(ctx, k, `Make three directions for “${k.idea.title}”`, { language: oneOf(body, "tongue", NAMES, "Choose a language"), ...styleIn(ctx, body.told) });
      chosenHere(ctx, body.told);
      return done;
    },
    async others(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), { job } = theThree(ctx, k, body), done = think(ctx, k, `Make three other directions for “${k.idea.title}”`, { language: oneOf(body, "tongue", NAMES, "Choose a language"), ...styleIn(ctx, body.told), from: job, wrong: short(body, "wrong", "what is wrong") });
      chosenHere(ctx, body.told);
      return done;
    },
    async one(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), { got, job, n, plan } = theOne(ctx, k, body);
      return think(ctx, k, `Change the direction “${plan.name}”`, { language: got.language, ...again(ctx, got), studied: notedOf(got, k.idea), from: job, n, wish: short(body, "wish", "what should be different") });
    },
    async start(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), f = formatIn(body);
      notMeanwhile(k, body);
      return { go: `/create/${await startPost(ctx, k, f)}/words` };
    },
    async change(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug"));
      return { go: `/create/${await restartPost(ctx, slug, theIdea(ctx, number(body, "idea")), formatIn(body))}/words` };
    },
    async look(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug")), look = oneOf(body, "look", LOOK, "Choose drawn or real photos"), was = ctx.memory.post(slug);
      refuseIfUsed(ctx.memory, slug);
      if (styleOf(ctx.root, slug)) throw new Refused("This post is told in a style, so its look stays as the style has it");
      if ((await settled(ctx.memory, ctx.root, slug)).design) throw new Refused("This post has a design already, so its look stays as it is");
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
