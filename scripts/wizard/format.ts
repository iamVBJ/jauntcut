// The second step: video or carousel, drawn or photos, and the language. Starting makes the post's folder.
import { NAMES } from "../../src/language";
import { slugsIn } from "../app-data";
import { ASSISTANT } from "../assistant";
import type { Idea } from "../idea-rules";
import { SLUG } from "../mcp-files";
import { dayOf } from "../next-step";
import { suggestionFor } from "./format-jobs";
import { ideaStep } from "./idea";
import { isWhole, likeNotes } from "./idea-check";
import { asked, coveredBy, coveredNote, details, head, notReady, oldNotes, toPost, whyNow } from "./idea-view";
import { type Format, refuseIfUsed, restartPost, settled, startPost } from "./start-post";
import { lookOf } from "./state";
import { type Body, type Ctx, type JobRecord, type KeptIdea, number, Refused, type StepModule, text } from "./types";
import { act, choose, group, jobBox, note, safe } from "./ui";

const KIND = { story: "Narrated video", carousel: "Carousel" } as const, LOOK = { drawn: "Drawn", photos: "Real photos" } as const;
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
const jobsFor = (ctx: Ctx, id: number) => ctx.memory.jobs({ kind: "format" }).filter((j) => j.input.idea === id);
const onItsWay = (j: JobRecord) => ["waiting", "going", "paused"].includes(j.state);

const kindOptions = (idea: Idea, mark: (k: string) => string) => [
  { value: "story", label: KIND.story, note: `A voice tells it over maps, drawings or photos, in 75 to 120 seconds.${mark("story")}` },
  { value: "carousel", label: KIND.carousel, note: `${idea.kind === "trip" ? "A trip, day by day, on up to 10 slides." : "As a set of tips, on up to 10 slides. It needs at least three points that each stand alone."}${mark("carousel")}` },
];
const lookOptions = (mark: (k: string) => string) => [
  { value: "drawn", label: LOOK.drawn, note: `Maps, drawings and movement made for this post.${mark("drawn")}` },
  { value: "photos", label: LOOK.photos, note: `Free photos and old pictures, with their credits.${mark("photos")}` },
];
const languageOptions = (ctx: Ctx, idea: Idea) => LANGUAGES.map((l) => ({
  value: l, label: NAMES[l],
  note: [...(idea.language === l ? ["The idea is in it."] : []), ...(ctx.memory.choices().narrators[l] ? [] : ["No narrator is chosen for it yet. A video can be started, and its voice step waits until you choose one in Settings."])].join(" ") || undefined,
}));

export const formatStep: StepModule = {
  async page(ctx, { idea: id, slug: at, query }) {
    const slug = at ?? query.get("post") ?? undefined, post = slug === undefined ? undefined : theSlug(ctx, slug), known = id ?? (post ? ctx.memory.post(post)?.idea : undefined);
    if (known === undefined) throw new Refused("This post was not started from an idea here, so there is no format to choose");
    const k = theIdea(ctx, known), i = k.idea, off = notReady(ctx), now = post ? await settled(ctx.memory, ctx.root, post) : undefined, other = !!post && ctx.memory.post(post)?.idea !== k.id;
    const top = `${head(i)}${whyNow(i)}${asked(i)}${details(i)}`;

    if (post && now!.words) {
      const look = lookOf(ctx.memory, ctx.root, post);
      return { title: "Format", body: `${other ? note(`${toPost(ctx.root, post)} has words already, so its idea stays as it is.`, "warn") : top}
${note(`This post is a ${KIND[now!.kind].toLowerCase()} in ${NAMES[now!.language]}. It has words, so its idea, kind and language stay as they are.`)}
${now!.design ? note(`Its look is ${LOOK[look].toLowerCase()}. It has a design, so that stays too.`) : group(`${choose("look", lookOptions(() => ""), look, "Drawn or photos")}<div class="acts">${act("Change the look", "format/look", { slug: post })}</div>`)}
<div class="acts"><a class="b" href="/create/${post}">Go on with it</a><a class="b q" href="/create/format/${k.id}">Make it another way too</a></div>` };
    }

    const jobs = jobsFor(ctx, k.id), going = jobs.find(onItsWay), s = suggestionFor(ctx.memory, k.id, i), again = !post && k.posts.length > 0;
    const { look: usualLook, language: usualLanguage } = ctx.memory.choices(), here = post && !other;
    const made = again ? await Promise.all(k.posts.filter((p) => slugsIn(ctx.root).includes(p)).map((p) => settled(ctx.memory, ctx.root, p).then((x) => x.kind, () => undefined))) : [];
    const first = s?.kind ?? ("format" in i && i.format === "carousel" ? "carousel" : "story"), left = (["story", "carousel"] as const).filter((x) => !made.includes(x));
    // Another way means another kind, as long as there is one left.
    const chosen: Format = {
      kind: here ? now!.kind : again && !left.includes(first) && left.length ? left[0] : first,
      look: here ? lookOf(ctx.memory, ctx.root, post) : (s?.look ?? usualLook),
      language: here ? now!.language : (i.language ?? usualLanguage),
    };
    const mark = (what: string) => (s && (s.kind === what || s.look === what) ? ` ${ASSISTANT.name} suggests this.` : "");
    const warned = again || here ? [] : coveredBy(ctx, k, likeNotes(ctx.memory).get(k.id));
    const failed = !going && !s ? jobs.find((j) => (j.state === "failed" || j.state === "stopped") && !j.settled) : undefined;
    return {
      title: "Choose a format",
      body: `${top}
${again ? note(`Made already as ${k.posts.map((p) => toPost(ctx.root, p)).join(", ")}. This starts another post, and leaves ${k.posts.length === 1 ? "that one" : "those"} as ${k.posts.length === 1 ? "it is" : "they are"}.`) : ""}
${post ? note(`${here ? "Changing this" : "Taking this idea"} starts ${toPost(ctx.root, post)} over. It has no words yet, so nothing is lost.`) : ""}
${coveredNote(ctx, warned)}${warned.length ? `<div class="acts">${act("Find a new angle", "format/angle", { idea: k.id, post: warned[0].post }, { quiet: true, off })}</div>` : ""}${oldNotes(i, dayOf(ctx.now))}
${s ? note(`<b>${safe(ASSISTANT.name)} suggests a ${KIND[s.kind].toLowerCase()}, ${s.look === "drawn" ? "drawn" : "with real photos"}:</b> ${safe(s.reason)}`) : going ? `${jobBox(going)}<p class="soft">You don’t have to wait for it.</p>` : `${failed ? note(`No suggestion this time${failed.why ? `: ${safe(failed.why)}` : ""}`, "warn") : ""}<div class="acts">${act("Suggest a format", "format/suggest", { idea: k.id }, { quiet: true, off })}</div>`}
${group(`${choose("kind", kindOptions(i, mark), chosen.kind, "Video or carousel")}${choose("look", lookOptions(mark), chosen.look, "Drawn or photos, never both in one post")}${choose("language", languageOptions(ctx, i), chosen.language, "Language")}
${LANGUAGES.every((l) => ctx.memory.choices().narrators[l]) ? "" : `<p class="soft">You choose a narrator for each language in ${SETTINGS}.</p>`}
<div class="acts">${post ? act(here ? "Change it" : "Use this idea", "format/change", { slug: post, idea: k.id }) : act("Start the post", "format/start", { idea: k.id, made: k.posts.length })}${here ? `<a class="b q" href="/create?post=${post}">Pick another idea</a><a class="b q" href="/create/${post}">Leave it as it is</a>` : `<a class="b q" href="/create${post ? `?post=${post}` : ""}">Back to the ideas</a>`}</div>`, `format-${k.id}`)}`,
    };
  },
  actions: {
    async start(ctx, body) {
      const k = theIdea(ctx, number(body, "idea")), f = formatIn(body);
      // Pressed twice, or in two windows: the second would be a post nobody asked for.
      if (number(body, "made") !== k.posts.length) throw new Refused("A post was started from this idea meanwhile. Load the page again");
      return { go: `/create/${await startPost(ctx, k, f)}/words` };
    },
    async change(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug"));
      return { go: `/create/${await restartPost(ctx, slug, theIdea(ctx, number(body, "idea")), formatIn(body))}/words` };
    },
    async look(ctx, body) {
      const slug = theSlug(ctx, text(body, "slug")), look = oneOf(body, "look", LOOK, "Choose drawn or real photos"), was = ctx.memory.post(slug);
      refuseIfUsed(ctx.memory, slug);
      if ((await settled(ctx.memory, ctx.root, slug)).design) throw new Refused("This post has a design already, so its look stays as it is");
      ctx.memory.keepPost({ slug, idea: was?.idea, look, started: was?.started ?? ctx.now.toISOString() });
      return { go: `/create/${slug}` };
    },
    async suggest(ctx, body) {
      const why = notReady(ctx), k = theIdea(ctx, number(body, "idea"));
      if (why) throw new Refused(why);
      if (jobsFor(ctx, k.id).some(onItsWay)) throw new Refused("A suggestion is on its way already");
      return { job: ctx.runner.think("format", { what: `Suggest a format for “${k.idea.title}”`, input: { idea: k.id } }) };
    },
    // The answer is shown with the ideas, so that is where it leads.
    async angle(ctx, body) {
      await ideaStep.actions.angle(ctx, body);
      return { go: "/create" };
    },
  },
};
