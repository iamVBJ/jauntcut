// How three directions look side by side: every slide small, the first one large, and what each is after. Rough on
// purpose. The pictures are small copies from the photo archives, and nothing here was designed.
import { NAMES } from "../../src/language";
import { type Noted, shelfFor } from "./directions-notes";
import { ASKS, emptyIn, OPENS, type Part, type Plan, type Directions, notedOf, SORTS, toCheck, unitOf, WAYS } from "./directions-plan";
import type { Idea } from "../idea-rules";
import { big } from "./idea-view";
import { toAdd, toShelf } from "./study-add";
import { act, field, group, link, more, note, safe } from "./ui";

export const KIND = { story: "Narrated video", carousel: "Carousel" } as const;
export const pictureOf = (idea: number, id: string) => `/create/directions/${idea}/file/${id}.jpg`;

const tile = (p: Plan, x: Part, i: number, idea: number, language: Directions["language"]) => {
  const unsure = toCheck(x, language);
  const shot = x.photo ? `<img src="${safe(pictureOf(idea, x.photo.id))}" alt="${safe(x.shows)}" loading="lazy">` : `<span class="none">${emptyIn(p).includes(i + 1) ? `<b>No photo${p.busy ? " yet" : ""}</b>` : x.made ? "<b>Drawing</b>" : ""}${safe(x.shows)}</span>`;
  return `<li class="tile${unsure ? " unsure" : ""}"><span class="shot">${shot}</span><p${language === "en" ? "" : ` lang="${language}"`}><span class="hid">${unitOf(p)} ${i + 1}: </span>${safe(x.says)}</p>${unsure ? "<small>To check</small>" : ""}</li>`;
};
const waitsFor = (p: Plan) => {
  const n = emptyIn(p).length;
  return p.busy && n ? note(`${n} ${unitOf(p)}${n === 1 ? " has" : "s have"} no photo yet: ${safe(p.busy)}. The Look step searches again.`, "warn") : "";
};
const sizeOf = (p: Plan) => (p.kind === "carousel" ? `${p.parts.length} slides` : `${p.seconds} seconds, ${p.parts.length} scenes`);
const learnedOf = (p: Plan, { notes, posts }: Noted) => {
  const all = notes.filter((n) => p.learned.includes(n.key));
  return all.length ? more("What it learned from", `<p class="soft">From ${posts} ${posts === 1 ? "carousel" : "carousels"}. It doesn’t prove that this is why they did well.</p><ul>${all.map((n) => `<li>${safe(n.says)} (${n.seen} of ${n.of}${n.rule ? "" : ", seen in few so far"})</li>`).join("")}</ul>`)
    : `<p class="soft">${notes.length && p.kind === "story" ? "This was learned from carousels, so a video goes by the idea alone." : notes.length ? "It does none of the things found so far." : "Jauntcut has learned from no carousel on this kind of topic yet, so it goes by the idea alone."}</p>`;
};
// What directions are, or will be, built on, and the way to change that.
export const builtOn = ({ notes, posts }: Noted, idea: Idea, says = "Built on") => {
  const rules = notes.filter((n) => n.rule).length, hunches = notes.length - rules, shelf = shelfFor(idea), add = `<a href="${toAdd(shelf)}">Add a carousel you like</a>`, count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  return `<p class="soft">${notes.length ? `${says} what ${count(posts, "carousel")} on this kind of topic ${posts === 1 ? "does" : "have in common"}: ${[...(rules ? [`${count(rules, "thing")} most of them do`] : []), ...(hunches ? [`${count(hunches, "thing")} some of them do`] : [])].join(" and ")}. <a href="${toShelf(shelf)}">See them</a>. ${add}.` : `${posts ? "Everything learned on this kind of topic is turned off" : "Jauntcut has learned from no carousel on this kind of topic yet"}, so they go by the idea alone. ${add}.`}</p>`;
};
const creditsOf = (p: Plan) => {
  const all = p.parts.flatMap((x) => (x.photo ? [x.photo] : []));
  return all.length ? more("Whose photos these are", `<ul>${all.map((x) => `<li>${link(x.page, x.title || x.id)}, ${safe(x.by || "no name given")}, ${safe(x.licence)}</li>`).join("")}</ul><p class="soft">Small copies, only for this page. The Look step chooses again and saves the real ones.</p>`) : "";
};
export type Showing = { id: number; idea: Idea; got: Directions & { job: number }; pick: Record<string, unknown>; says: string; picked?: number; off?: string; busy?: string };
const one = (s: Showing, p: Plan, i: number) => {
  const n = i + 1, { id, idea, got } = s, about = { idea: id, job: got.job, n };
  return `<section class="direction${s.picked === n ? " chosen" : ""}" aria-labelledby="direction-${n}"><div class="tells"><h2 id="direction-${n}">${safe(p.name)}</h2>
<p><b>${KIND[p.kind]}${p.sort ? `, ${SORTS[p.sort]}` : ""}</b><br>${sizeOf(p)}, ${{ photos: "real photos", drawn: "drawn", both: `${p.parts.filter((x) => x.made === "photo").length} photos and ${p.parts.filter((x) => x.made === "drawing").length} drawings` }[p.look]}${p.style && got.styles?.[p.style] ? `<br>Told as ${safe(got.styles[p.style].name)}` : ""}</p>
<p>The viewer should ${WAYS[p.way]}. It opens ${OPENS[p.opens]} and asks ${ASKS[p.asks]}.</p>
<p><b>Feeling:</b> ${safe(big(p.feeling))}</p><p><b>What holds it together:</b> ${safe(big(p.rule))}</p><p><b>Why this way:</b> ${safe(big(p.why))}</p>${waitsFor(p)}
${s.picked === n ? "<p><b>You picked this one.</b></p>" : ""}<div class="acts">${act(s.says, "directions/pick", { ...s.pick, ...about }, { quiet: s.picked === n })}</div>
${more("Change this one", group(`${field("wish", "What should be different?", { rows: 2 })}<div class="acts">${act("Change it", "directions/one", about, { quiet: true, off: s.off ?? s.busy })}</div>`, `one-${got.job}-${n}`))}${learnedOf(p, notedOf(got, idea))}${creditsOf(p)}</div>
<ol class="tiles${p.kind === "story" ? " tall" : ""}">${p.parts.map((x, j) => tile(p, x, j, id, got.language)).join("")}</ol></section>`;
};
export const strips = (s: Showing) => `<p class="soft">Rough on purpose, in ${NAMES[s.got.language]}. Nothing is made until you pick one. “To check” marks what no source was read for yet: the Words step does that.</p>${builtOn(notedOf(s.got, s.idea), s.idea)}${s.got.directions.map((p, i) => one(s, p, i)).join("")}`;
