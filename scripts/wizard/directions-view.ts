// How three outlines look: each one with its slides or pictures side by side on a pale band, the sentence large in every one, and what it is
// after. Rough on purpose. The pictures are small copies from the photo archives, and nothing here was designed.
import { existsSync } from "node:fs";
import { NAMES } from "../../src/language";
import { type Noted, shelfFor } from "./directions-notes";
import { emptyIn, type Part, type Plan, type Directions, notedOf, smallFile, SORTS, toCheck } from "./directions-plan";
import type { Idea } from "../idea-rules";
import { icon, type IconName } from "../look/icons";
import { big } from "./idea-view";
import { toAdd, toShelf } from "./study-add";
import { STEP, stepName } from "./types";
import { act, facts, field, group, link, more, NEXT, safe, tag, toLink } from "./ui";

export const KIND = { story: "Video", carousel: "Carousel" } as const;
// Why somebody stays, how it begins and what it asks for, in short rows. The job has words of its own for these, in directions-plan.ts.
const WHY: Record<Plan["way"], string> = { guess: "They guess along", dream: "They wish they were there", use: "They learn to do something better", learn: "They understand something new", smile: "They see themselves in it and smile", follow: "They want to know how it ends" };
const START: Record<Plan["opens"], string> = { promise: "A promise", unfinished: "A sentence that stops halfway", question: "A question", answer: "The answer", scene: "A moment from the middle of the story", message: "A message, as if from a friend" };
const END: Record<Plan["asks"], string | undefined> = { save: "Save it", send: "Send it to someone", comment: "Leave a comment", follow: "Follow you", nothing: undefined };
export const pictureOf = (idea: number, id: string) => `/create/directions/${idea}/file/${id}.jpg`;
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const partOf = (p: Plan) => (p.kind === "carousel" ? "slide" : "picture"); // what one is called on the page

// ---- the slides side by side ----
type Track = { id: number; root: string; language: Directions["language"]; past?: boolean }; // past: of a post that has its text, so what was still open then is not said any more
const LONG = 64; // letters. More than that would not fit in a slide in the large type
const frame = (p: Plan, x: Part, i: number, { id, root, language, past }: Track) => {
  const says = `<p class="says${x.says.length > LONG ? " long" : ""}"${language === "en" ? "" : ` lang="${language}"`}><span class="hid">${big(partOf(p))} ${i + 1}: </span>${safe(x.says)}</p>`, unsure = !past && toCheck(x, language), there = x.photo && (!past || existsSync(smallFile(root, id, x.photo.id)));
  const small = (which: IconName, html: string) => `<small>${icon(which, "s")}<span>${html}</span></small>`, waits = emptyIn(p).includes(i + 1) || (x.photo && !there);
  const [is, inside] = there ? ["ph", `<img src="${safe(pictureOf(id, x.photo!.id))}" alt="${safe(x.shows)}" loading="lazy">${says}`]
    : waits ? ["wait", `${small("photos", `<b>No photo${p.busy && !past ? " yet" : ""}</b>${safe(big(x.shows))}`)}${says}`] : ["dr", `${says}${small("drawings", `<span class="hid">Drawing: </span>${safe(big(x.shows))}`)}`];
  return `<li${unsure ? ' class="unsure"' : ""}><div class="fr ${is}">${inside}</div>${unsure ? `<span class="unc">${icon("search", "s")}Fact not checked yet</span>` : ""}</li>`;
};
// So many beside one another that a sentence still has room, and rows of about one length.
const across = (p: Plan) => { const n = p.parts.length; return Math.ceil(n / Math.ceil(n / (p.kind === "story" ? 6 : 7))); };
const waitsFor = (p: Plan) => {
  const n = emptyIn(p).length;
  return p.busy && n ? `<p class="waits">${icon("clock", "s")}<span>${many(n, partOf(p))} ${n === 1 ? "has" : "have"} no photo yet. The photo site is busy. Jauntcut searches again in the ${stepName("look", p.kind)} step.</span></p>` : "";
};
type Fact = readonly [IconName, string, string | undefined];
const labelled = (all: Fact[], is = "") => `<ul class="df${is}">${all.map(([which, label, text]) => (text ? `<li>${icon(which)}<span><small>${label}</small>${safe(text)}</span></li>` : "")).join("")}</ul>`;
const after = (p: Plan) => labelled([["eye", `Why people keep ${p.kind === "story" ? "watching" : "swiping"}`, WHY[p.way]], ["open", "Opens with", START[p.opens]], ["ask", "Asks people to", END[p.asks]]]);
export const track = (p: Plan, t: Track) => {
  const video = p.kind === "story";
  return `<div class="tint trk${video ? " v" : ""}"><ol class="c${across(p)}">${p.parts.map((x, i) => frame(p, x, i, t)).join("")}</ol>${video ? after(p) : ""}${t.past ? "" : waitsFor(p)}</div>${video ? "" : after(p)}`;
};

// ---- what it is, and more about it ----
const SORT_ICON: Record<keyof typeof SORTS, IconName> = { trip: "route", tips: "ideas", list: "rule", game: "question", message: "ask", story: "text" };
export const factsOf = (p: Plan, style?: string) => {
  const of = (made: "photo" | "drawing") => many(p.parts.filter((x) => x.made === made).length, made), n = p.parts.length;
  return facts([
    p.kind === "carousel" ? { icon: "carousel", text: `${KIND.carousel} of ${many(n, "slide")}` } : { icon: "video", text: KIND.story }, !!p.sort && { icon: SORT_ICON[p.sort], text: big(SORTS[p.sort]) }, p.kind === "story" && { icon: "clock", text: `${p.seconds} seconds` },
    p.look === "both" ? { icon: "photos", text: `${of("photo")}, ${of("drawing")}` } : p.look === "photos" ? { icon: "photos", text: p.kind === "story" ? many(n, "photo") : "Real photos" } : { icon: "drawings", text: p.kind === "story" ? many(n, "drawing") : "Drawings" },
    !!style && { icon: "styles", text: `Style: ${style}` },
  ]);
};
export const besides = (p: Plan) => labelled([["mood", "Mood", big(p.feeling)], ["same", p.kind === "story" ? "In every picture" : "On every slide", big(p.rule)], ["ideas", "Why it could work", big(p.why)]], " x");
const learnedOf = (p: Plan, { notes, posts }: Noted) => {
  const all = notes.filter((n) => p.learned.includes(n.key));
  return all.length ? `<h3>What it uses from the carousels it learned from</h3><p class="soft">Seen in ${posts} ${posts === 1 ? "carousel" : "carousels"}. It may not be the reason ${posts === 1 ? "it" : "they"} did well.</p><ul class="dash">${all.map((n) => `<li>${safe(n.says)} (in ${n.seen} of ${n.of}${n.rule ? "" : ", a small sample"})</li>`).join("")}</ul>`
    : notes.length ? `<p class="soft">${p.kind === "story" ? "Jauntcut learned from carousels only, so this video uses only the idea." : "It uses nothing from the carousels Jauntcut learned from."}</p>` : ""; // that there are none is said once, for all three
};
// What outlines are, or will be, built on, and the way to change that.
export const builtOn = ({ notes, posts }: Noted, idea: Idea, made: boolean) => {
  const says = made ? "Based on" : "They will be based on", rules = notes.filter((n) => n.rule).length, hunches = notes.length - rules, shelf = shelfFor(idea), add = `<a href="${toAdd(shelf)}">Learn from a carousel</a>`;
  return `<p class="soft fine">${notes.length ? `${says} ${many(posts, "carousel")} on this kind of topic: ${posts === 1 ? `${many(notes.length, "thing")} it does` : [...(rules ? [`${many(rules, "thing")} most of them do`] : []), ...(hunches ? [`${many(hunches, "thing")} some of them do`] : [])].join(", and ")}. <a href="${toShelf(shelf)}">See them</a>, or <a href="${toAdd(shelf)}">learn from another carousel</a>.` : posts ? `You turned off everything Jauntcut learned on this kind of topic, so it uses only the idea. ${add}` : made ? `When these outlines were made, Jauntcut had not learned from a carousel on this kind of topic. ${add}` : `Jauntcut has not learned from a carousel on this kind of topic yet. ${add}`}</p>`;
};
const creditsOf = (p: Plan) => {
  const all = p.parts.flatMap((x) => (x.photo ? [x.photo] : []));
  return all.length ? `<h3>Photo credits</h3><ul class="credits">${all.map((x) => `<li>${link(x.page, x.title || x.id)}, ${safe(x.by || "name unknown")}, ${safe(x.licence)}</li>`).join("")}</ul><p class="soft">These are small previews. The final photos are chosen in the ${STEP.look} step.</p>` : "";
};
// picked: which of them the post was made from, and `go` leads back to that post. voiceless: why no video can be begun.
export type Showing = { id: number; root: string; idea: Idea; got: Directions & { job: number }; pick: Record<string, unknown>; says: string; picked?: number; go?: string; off?: string; busy?: string; voiceless?: string };
const one = (s: Showing, p: Plan, i: number) => {
  const n = i + 1, { id, idea, got } = s, about = { idea: id, job: got.job, n }, picked = s.picked === n, its = p.style ? got.styles?.[p.style]?.name : undefined;
  return `<section class="direction${picked ? " chosen" : ""}" aria-labelledby="direction-${n}"><div class="oh"><div><h2 class="s" id="direction-${n}">${safe(p.name)}</h2>${picked ? tag("You chose this outline", "green", "tick") : ""}${factsOf(p, its)}</div>${picked && s.go ? toLink(s.go, NEXT, { icon: "next" }) : act(s.says, "directions/pick", { ...s.pick, ...about }, { look: "tint", icon: "next", about: p.name, off: p.kind === "story" ? s.voiceless : undefined })}</div>
${track(p, { id, root: s.root, language: got.language })}
<div class="folds">${more("More about this outline", `${besides(p)}${learnedOf(p, notedOf(got, idea))}${creditsOf(p)}`)}${more("Change this outline", group(`${field("wish", "What should change?", { rows: 2 })}<div class="acts">${act("Ask for this change", "directions/one", about, { look: "tint", about: p.name, off: s.off ?? s.busy })}</div>`, `one-${got.job}-${n}`))}</div></section>`;
};
export const strips = (s: Showing) => s.got.directions.map((p, i) => one(s, p, i)).join("");
export const inLanguage = (l: Directions["language"]) => (l === "en" ? "" : `, in ${NAMES[l]}`);
