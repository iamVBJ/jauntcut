// One post in short, for the list of posts and for its own page: its picture, what it is, how far it is, and what to do next.
import type { Card, FiledPost, Picture } from "../app-data";
import type { IconName } from "../look/icons";
import { dayOf } from "../next-step";
import { safe } from "../post-page";
import { STEP, STEPS, type StepName } from "../wizard/types";
import { nameWords, POST } from "../wizard/style-form";
import { facts, moreMenu, toLink } from "../wizard/ui";
import { big, date, KIND, plainly } from "./words";

// With the time it was made: a browser then asks again for one that was made again, and the page counts as changed.
export const pictureAt = (c: { slug: string }, p: Picture) => `/picture/${c.slug}/${p.n}?${Math.round(p.made)}`;
export const videoAt = (c: Card) => `/video/${c.slug}?${Math.round(c.video ?? 0)}`;
export const player = (c: Card) => `<video src="${videoAt(c)}" controls playsinline preload="metadata" aria-label="${safe(`The video: ${c.title}`)}"></video>`;
export const face = (c: Card) => {
  const video = c.video !== undefined;
  return `<div class="pic${c.kind === "carousel" ? " deck" : ""}">${c.pictures.length ? `<img src="${pictureAt(c, c.pictures[0])}" alt="" loading="lazy">` : video ? `<video src="${videoAt(c)}" preload="metadata" muted></video>` : `<div class="words">${safe(c.words || c.title)}</div>`}${video ? '<span class="mark"><span class="hid">The video is made</span></span>' : ""}</div>`;
};
// All slides, one at a time, as the app shows them. `film`: small ones beside it too, where there is room, to go to one at once.
export const swipe = (slug: string, pictures: Picture[], alt: (n: number) => string, film = false) =>
  `<div class="swipe${film ? " filmed" : ""}"><div class="reach"><div class="track" tabindex="0" role="group" aria-label="The slides, in order">${pictures.map((p) => `<img src="${pictureAt({ slug }, p)}" alt="${safe(alt(p.n))}">`).join("")}</div><button type="button" class="go back" aria-label="Previous slide" aria-disabled="true">‹</button><button type="button" class="go on" aria-label="Next slide"${pictures.length < 2 ? ' aria-disabled="true"' : ""}>›</button></div><div class="dots">${pictures.map(() => "<i></i>").join("")}</div><p class="nth soft" role="status">Slide 1 of ${pictures.length}</p>${film ? `<div class="film">${pictures.map((p, i) => `<button type="button" data-slide="${i}" aria-pressed="${!i}" aria-label="Slide ${i + 1}"><img src="${pictureAt({ slug }, p)}" alt="" loading="lazy">${i + 1}</button>`).join("")}</div>` : ""}</div>`;

type Fact = { icon: IconName; text: string };
const whatItIs = (c: Card): Fact[] => [
  c.kind ? { icon: c.kind === "carousel" ? "carousel" : "video", text: `${KIND[c.kind]}${c.kind === "carousel" && c.pictures.length ? ` of ${c.pictures.length} slide${c.pictures.length === 1 ? "" : "s"}` : ""}` } : { icon: "folder", text: "Not started" },
  ...(c.look ? [{ icon: c.look === "drawn" ? "drawings" : "photos", text: { photos: "Real photos", drawn: "Drawings", both: "Photos and drawings" }[c.look] } as const] : []),
];
// Two posts can have one title. Where what they are doesn't tell them apart, their length does, or when they were last worked on. Their
// folder says nothing to a person, so it stands there only when nothing else differs.
const localDay = (c: Card) => (c.changed === undefined ? undefined : dayOf(new Date(c.changed))), clock = (c: Card) => (c.changed === undefined ? undefined : new Date(c.changed).toTimeString().slice(0, 5));
const apart = (c: Card, all: Card[]): Fact[] => {
  const is = (o: Card) => JSON.stringify([whatItIs(o), o.out]), like = all.filter((o) => o !== c && o.title === c.title && is(o) === is(c));
  const differs = <T,>(of: (o: Card) => T | undefined) => { const mine = of(c); return mine !== undefined && like.every((o) => of(o) !== mine); };
  if (!like.length) return [];
  if (c.count && differs((o) => o.count)) return [{ icon: "text", text: `${c.count} ${c.kind === "story" ? "line" : "slide"}${c.count === 1 ? "" : "s"}` }];
  if (differs(localDay)) return [{ icon: "calendar", text: `Changed on ${date(localDay(c)!)}` }];
  if (differs((o) => `${localDay(o)} ${clock(o)}`)) return [{ icon: "calendar", text: `Changed on ${date(localDay(c)!)} at ${clock(c)}` }];
  return [{ icon: "folder", text: `Folder: ${c.slug}` }];
};
export const factsOf = (c: Card, all: Card[] = []) => facts([...whatItIs(c), ...apart(c, all)]);

// ---- how far it is ----
const AT: Record<string, StepName> = { words: "words", photos: "look", look: "look", voice: "voice", files: "finish" };
// The step where the next thing is done, which is not always the first that is not approved. None: it was not made in steps.
export const wayOf = (c: Card): { steps: StepName[]; at: number } | undefined => {
  if (!inWizard(c) || (!c.todo && c.phase !== "out")) return undefined;
  const steps = STEPS.filter((s) => s !== "voice" || c.kind === "story");
  if (c.phase === "out") return { steps, at: steps.length };
  if (/^packed/.test(c.stage)) return { steps, at: steps.length - 1 }; // everything is made, whether or not each step was approved
  const leads = nextFor(c)?.to.split("/")[3] as StepName; // /create/<slug>/<step>
  return { steps, at: steps.indexOf(steps.includes(leads) ? leads : AT[c.todo!]) };
};
const stateAt = (i: number, at: number) => (i < at ? "done" : i === at ? "here" : "");
export const track = (c: Card) => {
  const way = wayOf(c);
  return way ? `<div class="way7"><p class="bars" aria-hidden="true">${way.steps.map((_, i) => `<i${stateAt(i, way.at) && ` class="${stateAt(i, way.at)}"`}></i>`).join("")}</p><small>Step ${way.at + 1} of ${way.steps.length}, ${STEP[way.steps[way.at]]}</small></div>` : "";
};
// The same with the name of every step, on the page of the post. One that is open leads there.
export const namedTrack = (c: Card) => {
  const way = wayOf(c);
  if (!way) return "";
  const open = c.phase === "out" || !c.todo ? -1 : way.steps.indexOf(AT[c.todo]);
  const one = (s: StepName, i: number) => {
    const state = stateAt(i, way.at), name = `<span>${STEP[s]}</span><span class="hid">${state === "done" ? ", done" : state ? "" : ", not open yet"}</span>`;
    return `<li${state ? ` class="${state}"` : ""}${state === "here" ? ' aria-current="step"' : ""}>${i > 1 && i <= open ? `<a href="/create/${c.slug}/${s}">${name}</a>` : `<span class="at">${name}</span>`}</li>`;
  };
  return `<nav class="along" aria-label="Steps"><ol class="track7">${way.steps.map(one).join("")}</ol><p class="soft">${way.at < way.steps.length ? `Step ${way.at + 1} of ${way.steps.length}, ${STEP[way.steps[way.at]]}` : "All steps done"}</p></nav>`;
};

// ---- what to do next ----
// In words, and where that is done: on a card, and on the page of the post. `stands`: how the post stands, wherever the line of its stage
// is about something else than this next step, so that the two never disagree.
// `says` is a button, so it is two or three words: buttons of one list stand under each other and have one width.
export type Next = { says: string; to: string; stands?: string };
const FAULTY = /^\d+ problems? in the (script|words)/, TOO_MANY = /^can't be packed: \d+ slides/, NO_DESIGN = /^the (words are|script is) ready$/;
const UNCHECKED = /^(designed, (not looked at|no stills) yet|its stills have not passed|its voice is recorded, so the times)/;
const FOLDER = "save files", CHECK = "check pictures";
export const nextFor = (c: Card): Next | undefined => {
  const post = `/post/${c.slug}`, make = `/create/${c.slug}`, [text, look, voice, finish] = (["words", "look", "voice", "finish"] as const).map((s) => `${make}/${s}`), at = (stage: RegExp) => stage.test(c.stage);
  if (c.phase === "out") return undefined;
  if (c.phase === "unread") return { says: "see problem", to: post };
  if (at(/^packed/)) return { says: "post on Instagram", to: post };
  if (c.phase === "ready") return !inWizard(c) ? { says: FOLDER, to: post } : c.todo === "files" ? { says: FOLDER, to: finish } : { says: "review post", to: make };
  if (!c.todo) return { says: "open post", to: post };
  // The text and the photos: until those are approved, how the rest stands is not what counts.
  // One line or slide is the opening that a new post brings from its idea.
  if ((c.count ?? 0) < 2) return { says: "write text", to: text, stands: "No text yet" };
  if (at(TOO_MANY)) return { says: "fix slide count", to: text };
  if (at(FAULTY)) return { says: "fix text", to: text };
  const faults = c.notes.map((n) => FAULTY.exec(n)?.[0]).find((n) => n); // its voice is recorded, so its stage is about something else
  if (faults) return { says: "fix text", to: text, stands: plainly(faults) };
  if (c.todo === "words") return { says: "review text", to: make, stands: "Text written, not approved yet" };
  if (c.todo === "photos") return { says: "choose photos", to: make, stands: "Photos not approved yet" };
  if (c.todo !== "voice") {
    if (at(NO_DESIGN)) return { says: "make design", to: make };
    if (at(/^it needs its map$|^designed, not looked at yet$/)) return { says: "review design", to: look };
    if ((at(UNCHECKED) || c.unchecked) && c.failed) return { says: "fix pictures", to: look, stands: "The pictures have problems" }; // another check would only say so again
    if (at(UNCHECKED) || c.unchecked) return { says: c.pictures.length ? CHECK : "make pictures", to: look, ...(at(UNCHECKED) ? {} : { stands: "The pictures need the automatic check" }) }; // never a video of pictures nobody checked
    if (c.todo === "look") return { says: "review design", to: make, stands: "Design not approved yet" };
  }
  if (at(/^its stills passed, with estimated times$/)) return { says: "record voice", to: voice };
  if (at(/^its stills passed, and its voice is for other words/)) return { says: "record again", to: voice };
  if (at(/^its voice is recorded, so the times/)) return { says: CHECK, to: voice };
  if (at(/^the sounds it asks for/)) return { says: "add sounds", to: voice };
  if (c.todo === "voice" && c.silent) return { says: "record voice", to: voice, stands: "No recording yet" };
  if (c.todo === "voice") return { says: "review voice", to: voice, stands: "Voice not approved yet" };
  if (at(/^its video is made, and it has no caption/)) return { says: "write caption", to: finish };
  if (at(/^can't be packed/)) return { says: "see problem", to: finish };
  return { says: `make ${c.kind === "carousel" ? "slides" : "video"}${at(/ changed after the |^its video has not passed/) ? " again" : ""}`, to: make };
};
const ICONS_FOR: [RegExp, IconName][] = [[/^(fix|write)/, "edit"], [/^review text/, "research"], [/^see/, "warn"], [/^check/, "tick"], [/photos$|pictures$/, "photos"], [/design$/, "design"], [/^record/, "voice"], [/voice$/, "speaker"], [/^add sounds/, "wave"], [/files$/, "folder"], [/^post on/, "sent"], [/slides/, "carousel"], [/video/, "video"], [/^(open|review)/, "eye"]];
const iconFor = (says: string): IconName => ICONS_FOR.find(([about]) => about.test(says))?.[1] ?? "right";
export const nextButton = (next: Next, about?: string) => toLink(next.to, big(next.says), { icon: iconFor(next.says), about });
// Whether how it stands is something to put right.
export const isWrong = (stands: string) => /to fix|problem|can’t be|not ready|out of date|has not passed|missing/i.test(stands);

// The wizard makes videos and carousels. A reel is made from your own clips, with the commands.
export const inWizard = (c: Card) => c.kind === "story" || c.kind === "carousel";

// ---- putting it away ----
// What the question says before a post is deleted.
export const sureOf = (p: Pick<FiledPost, "title" | "kind" | "paid" | "footage" | "video" | "isOut">, word: "Delete" | "Discard") => {
  const goes = [...(p.kind === "reel" ? [p.footage ? "original footage" : "clips", "settings"] : ["text", "pictures", ...(p.footage ? ["original footage"] : []), ...(p.paid ? ["paid recordings"] : [])]), p.kind === "reel" || p.kind === "story" || p.video !== undefined ? "video" : "files"];
  return `${word} “${p.title}”? This deletes its ${goes.slice(0, -1).join(", ")} and ${goes.at(-1)}${p.isOut ? ", and what was noted about posting it" : ""}. You can’t undo this.${p.isOut ? " What you posted stays online." : ""}`;
};
// One that is still being made is discarded, one that is finished is deleted. Both are the same, and archiving is the way back.
export const awayItems = (c: Card) => {
  const word = c.phase === "making" ? "Discard" : "Delete";
  return [
    { label: "Rename", icon: "text" as const, does: "post/rename", given: { slug: c.slug }, ask: "Rename this post", yes: "Save", words: nameWords(c.title, c.about ?? (c.words && c.words.length <= POST.says ? c.words : ""), POST) },
    // A folder with footage alone has nothing to restore it by.
    c.kind && { label: "Archive", icon: "box" as const, does: "post/archive", given: { slug: c.slug } },
    { label: word, icon: "bin" as const, bad: true, does: "post/delete", given: { slug: c.slug }, ask: sureOf({ ...c, paid: !!c.paid, isOut: !!c.out?.length || c.phase === "out" }, word) },
  ];
};
export const awayMenu = (c: Card) => moreMenu(c.title, awayItems(c));
