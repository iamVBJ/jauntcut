// How the Design step looks (its code name is look): the photos first, where a post has real ones, then the pictures of the design. Every
// word from a file, a job or a stranger goes through safe(). In both parts the lines or slides are in the white work area, the chosen one in
// the pale pane beside it, and what is left to do in the bar at the foot, with the one button that is the next step.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { videoOf } from "../app-data";
import { ASSISTANT } from "../assistant";
import { voiceOn } from "../next-step";
import { LONGEST_ALT, notOfTheDrawing } from "../alts";
import { lookedFile } from "../looked-at";
import { creditLines } from "../photo-rules";
import { icon } from "../look/icons";
import { inFull, inOneLine, plainProblem } from "../plain-words";
import { byHand, loadStory, versionIn } from "./files";
import { LEAST_PHOTOS } from "./directions-plan";
import { DESIGNED, LOOK_KINDS, PICKED, roomIn, ROUNDS, stopsOf } from "./look-jobs";
import { type Apart, APPROVED, captionRoom, currentVersion, FILE, lookFaults, type Post, lookedAt, type Standing, standing, type Told, toldOf, type Version, versionsOf } from "./look-keep";
import { cameAs } from "../photo-rules";
import { findsFor, findsOf, forPhoto, photosStand, renamed, searchesFor, type Taken, textOfDesign } from "./look-photos";
import { LOST, loses, sameNumber } from "./series-number";
import type { State } from "./state";
import { inspector, type Line, lines, panelHead, TO_CHECK } from "./step-parts";
import { mannerOf } from "./style-look";
import { type Approvable, BUSY_SHORT, type Ctx, type JobRecord, STEP, stepName, withPhotos } from "./types";
import { act, bottomBar, field, group, head, jobBox, link, more, NEXT, note, panels, picks, safe, split, tag, toLink } from "./ui";

export const WHAT = { finding: "Finding photos", picking: "Choosing photos", taking: "Adding a photo", removing: "Removing a photo", designing: "Making the design", changing: "Changing the design", drawing: "Making the pictures", telling: "Describing the pictures", back: "Restoring an earlier design", another: "Choosing another photo" };
// What some of them were called before, as jobs of then still are.
const ONCE: Record<string, string> = { "Picking photos": WHAT.picking, "Fetching a photo": WHAT.taking, Designing: WHAT.designing, "Drawing the pictures": WHAT.drawing, "Going back to another design": WHAT.back };
const at = (slug: string, name: string, tag?: string | number) => `/create/${safe(slug)}/look/file/${safe(name)}${tag === undefined ? "" : `?${safe(String(tag))}`}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const found = (line: string) => safe(inFull(line)); // what a check found, for the screen
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const and = (l: (string | number)[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
// The beginning of a longer text, never broken off inside a word.
export const short = (text: string, most: number) => {
  if (text.length <= most) return text;
  const cut = text.slice(0, most), end = /\s/.test(text[most]) ? most : cut.search(/\s\S*$/);
  return `${(end > 0 ? cut.slice(0, end) : [...cut].slice(0, -1).join("")).replace(/[\s,;:./–-]+$/, "")}…`;
};
// What a line or slide says: each piece of a slide on its own line where there is room, and in one line with dots between.
const pieces = (p: Post, n: number) => (p.kind === "story" ? [p.it.lines[n - 1].caption] : Object.values(p.it.slides[n - 1].words));
const saysHtml = (p: Post, n: number) => pieces(p, n).map((t) => safe(t)).join("<br>");
const saysShort = (p: Post, n: number) => inOneLine(pieces(p, n));
const lang = (p: Post) => (p.it.language ? ` lang="${p.it.language}"` : "");
export const asked = (ctx: Ctx) => ctx.assistant === "ready" ? undefined : ctx.assistant === "missing" ? `${ASSISTANT.name} is not set up on this Mac` : `${ASSISTANT.name} is not signed in`;
export const connect = (ctx: Ctx) => (asked(ctx) ? `Connect ${ASSISTANT.name} in Settings first` : undefined); // beside a button
export const offLine = (ctx: Ctx) => (asked(ctx) ? note(`${safe(asked(ctx)!)}. You can still view and approve what is already made. <a href="/settings?part=assistant">Open Settings</a>`, "warn") : "");

// ---- what a change costs ----
export const NAMED: Record<Approvable, string> = { words: "the text", photos: "the photos", look: "the design", voice: "the voice" };
export const costs = (ctx: Ctx, st: State, p: Post, undoes: Approvable[]): string => {
  const gone = st.approved.filter((a) => undoes.includes(a)), recorded = p.kind === "story" && voiceOn(ctx.root, st.slug, p.it).recorded;
  return [
    ...(gone.length ? [`You will have to approve ${and(gone.map((a) => (a === "look" && p.kind === "carousel" ? "the slides" : NAMED[a])))} again.`] : []),
    ...(recorded ? [`Your recording is kept. ${p.kind === "story" && p.it.sound ? "You may have to add the sounds again, and you" : "You"} will have to listen to it once more.`] : []),
    ...(p.kind === "story" && existsSync(join(ctx.root, videoOf(st.slug))) ? ["You will have to make the video again."] : []),
  ].join(" ");
};
// A new design can need another map or other sounds, and those stand in the post's own file. Said in the question alone.
export const edited = (ctx: Ctx, slug: string, p: Post) => (byHand(ctx.root, slug, p.kind === "story" ? "story.ts" : "carousel.ts") ? LOST : "");
export const question = (...says: string[]) => says.filter(Boolean).join(" ") || undefined;

// ---- jobs ----
export type Seen = { ctx: Ctx; slug: string; st: State; p: Post; busy?: JobRecord };
// The last job of this step, if it did not end well and nothing was started since.
export const wentWrong = ({ ctx, slug }: Seen, whats: readonly string[]) => {
  const j = ctx.memory.jobs({ slug })[0];
  return j && whats.includes(ONCE[j.what] ?? j.what) && !j.settled && ["failed", "stopped", "paused"].includes(j.state) ? jobBox(j) : "";
};

// ---- photos ----
// On the page the credit is short, with links. What goes under the post stays as creditLines writes it, and so does one without its address.
export const credit = ({ photo: p }: Taken) => {
  const all = (says: string[]) => `<ul class="credit">${says.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  if (p.from === "own") return all(["Your own photo"]);
  if (!URL.canParse(p.page) || (/^CC BY/i.test(p.licence) && !URL.canParse(p.licenceUrl))) return all([safe(creditLines([p]).join(" "))]);
  return all([`Photo by ${safe(p.by || "an unnamed photographer")}`, URL.canParse(p.licenceUrl) ? link(p.licenceUrl, `Licence: ${p.licence}`) : safe(`Licence: ${p.licence}`), link(p.page, "See the original photo"), ...(p.from === "Wikimedia Commons" ? ["Edges cut off"] : [])]);
};
const titleOf = (t: Taken) => short(t.photo.title, 120) || `The photo ${t.name}`;
const photoHtml = (s: Seen, t: Taken, why?: string) => {
  const room = roomIn(t.photo, s.p.kind), others = t.at.length > 1 ? ` It is used for ${s.p.unit}s ${and(t.at)}.` : "";
  return `<div class="photo"><img src="${at(s.slug, `photo-${t.name}.jpg`, t.photo.id)}" alt="${safe(titleOf(t))}"></div>
${credit(t)}
${why ? `<p>${safe(why)}</p>` : ""}${others ? `<p class="soft">${safe(others.trim())}</p>` : ""}
${t.photo.people ? note("People can be recognised in this photo. Avoid it if the post advertises something.", "warn") : ""}${room < 1 ? note("This photo is too small to fill the screen. It can only be shown smaller.", "warn") : ""}
<div class="acts">${act("Remove photo", "look/drop", { slug: s.slug, name: t.name }, { quiet: true, icon: "bin", bad: true, off: s.busy && BUSY_SHORT, about: t.at.length ? `${s.p.unit} ${and(t.at)}` : titleOf(t) })}</div>`;
};
const FIRST_SHOWN = 6;
// Slides can change places. What is asked of one says which picture it has too, so that an older page can't mean another slide.
export const itsArt = (p: Post, n: number) => (p.kind === "carousel" ? { art: p.arts[n - 1] } : {});
const RIGHTS = "Use this photo only if you took it or have the right to post it. Jauntcut copies it into the post and adds no credit.";
// The button asks for a file first, and sends it made smaller: look/client-own.ts.
export const ownPhoto = (s: Seen, n: number, old: string | undefined, label: string, look: "tint" | "plain", off?: string) =>
  act(label, "look/own", { slug: s.slug, n, ...itsArt(s.p, n), ...(old ? { old } : {}) }, { look, icon: "upload", off, about: `${s.p.unit} ${n}`, ask: RIGHTS }).replace("<button ", '<button data-file data-yes="Use my photo" ');
export const findHtml = (s: Seen, n: number, old?: string) => {
  const finds = findsFor(s.ctx.root, s.slug, n, stopsOf(s.p, n), findsOf(s.ctx.root, s.slug)).slice(0, 36), off = s.busy ? BUSY_SHORT : undefined, about = `${s.p.unit} ${n}`;
  const words = [...new Set([n, 0].flatMap((i) => searchesFor(s.ctx.root, s.slug, i)))], own = { slug: s.slug, n, ...itsArt(s.p, n), ...(old ? { old } : {}) };
  const grid = (all: typeof finds) => `<div class="finds">${all.map((f) => `<div><img src="${at(s.slug, `find-${f.id}.jpg`)}" alt="${safe(short(f.title, 120) || f.id)}" loading="lazy"><small class="soft">${safe(f.by || "Name unknown")}</small><small class="soft">${safe(f.licence)}</small>${f.people ? "<small>People can be recognised</small>" : ""}${roomIn(cameAs(f), s.p.kind) < 1 ? "<small>Too small to fill the screen</small>" : ""}${act("Use this photo", "look/swap", { slug: s.slug, n, id: f.id, ...(old ? { old } : {}) }, { quiet: true, off, about: short(f.title, 120) || f.id })}</div>`).join("")}</div>`;
  const rest = finds.slice(FIRST_SHOWN);
  return `${finds.length ? `<h3>${old ? "Other photos" : "Photos to choose from"}</h3>` : old ? `<p class="soft">No other photos yet</p>` : ""}${words.length ? `<p class="soft">Searched for: ${words.map((w) => `“${safe(w)}”`).join(" ")}</p>` : ""}
${finds.length ? grid(finds.slice(0, FIRST_SHOWN)) : ""}${rest.length ? more(`Show ${rest.length} more`, grid(rest)) : ""}
${group(`<div class="pair">${field("words", words.length ? "Search with other words" : "Search for a photo", { hint: "Example: stilt fishermen Sri Lanka" })}${act("Search", "look/search", { slug: s.slug, n, ...itsArt(s.p, n) }, { quiet: true, icon: "search", off, about })}</div><p class="soft">English works best.</p>`, `search-${s.p.arts[n - 1]}`)}
<h3>Or use your own photo</h3><div class="acts">${ownPhoto(s, n, old, "Choose a photo from this Mac", "tint", off)}</div>
${more("Paste a file path instead", group(`${field("path", "The path of the photo", { hint: "Example: /Users/you/Pictures/bay.jpg" })}<p class="soft">In Finder, select the picture and press Option + Command + C. Then paste it here. Its full size is used.</p><div class="acts">${act("Use my photo", "look/own", own, { quiet: true, off, about, ask: RIGHTS })}</div>`, `own-${s.p.arts[n - 1]}`))}`;
};
// The two parts of this step, for a post with real photos: which one is open, and whether the other can be.
const tabs = ({ ctx, slug, st, p }: Seen, on: "photos" | "design") => {
  const done = st.approved.includes("photos"), ready = done || (p.kind === "carousel" && textOfDesign(ctx.root, slug, FILE[p.kind]) !== undefined), tab = (to: string, name: string, here: boolean) => `<a href="/create/${safe(slug)}/look${to}"${here ? ' aria-current="page"' : ""}>${name}</a>`, second = `2. Look at the ${shown(p)}`;
  return `<nav class="seg" aria-label="Parts of this step">${tab("?show=photos", `${done ? icon("tick") : ""}<span>1. Choose photos</span>${done ? '<span class="hid">, approved</span>' : ""}`, on === "photos")}${ready ? tab("", second, on === "design") : `<span>${second}<span class="hid"> (after you approve the photos)</span></span>`}</nav>`;
};
const shown = (p: Post) => (p.kind === "story" ? "pictures" : "slides");
const chosenPart = (p: Post) => (p.kind === "story" ? "The chosen line" : "The chosen slide");
export const photosBody = (s: Seen): string => {
  const { ctx, slug, st, p, busy } = s, numbers = forPhoto(p), stand = photosStand(ctx.root, slug, p, numbers), done = ctx.memory.jobs({ slug, kind: "pick-photos" }).find((j) => j.state === "done"), picked = PICKED.safeParse(done?.result).data;
  const approved = st.approved.includes("photos"), any = numbers.some((n) => findsFor(ctx.root, slug, n, stopsOf(p, n)).length), off = busy ? BUSY_SHORT : undefined, room = captionRoom(ctx.root, slug, p);
  // A photo is missing only once it was searched for and picking is over. Without the assistant nobody picks but the person.
  const ran = ctx.memory.jobs({ slug }), over = (j: JobRecord) => ["done", "failed", "stopped"].includes(j.state);
  const tried = !busy && ran.some((j) => j.what === WHAT.finding && over(j)) && (asked(ctx) !== undefined || ran.some((j) => j.kind === "pick-photos" && over(j)));
  const none = stand.loose.length ? "Jauntcut does not know which photo belongs here" : tried ? "No photo chosen" : "No photo chosen yet", missed = tried && !stand.loose.length;
  const items = numbers.map((n) => {
    const here = stand.taken.filter((t) => t.at.includes(n)), left = p.arts.every((a, i) => a === i + 1) ? picked?.left.find((l) => l.n === n)?.why : undefined, [first = "", ...rest] = pieces(p, n);
    const line: Line = { key: n, no: n, title: "", words: 1, check: missed && !here.length, picture: here[0] ? `<img src="${at(slug, `photo-${here[0].name}.jpg`, here[0].photo.id)}" alt="">` : icon("photos"), html: `<span${lang(p)}>${safe(first)}</span>${rest.length ? `<span class="rest"${lang(p)}><small>${rest.map((t) => safe(t)).join("</small><small>")}</small></span>` : ""}${here.length || stand.loose.length ? "" : `<small class="none">${none}</small>`}`, mark: missed && !here.length ? tag("No photo", "yellow", "flag") : "" };
    return { ...line, panel: `${panelHead("photo", `${cap(p.unit)} ${n}`, numbers, n, p.unit)}<p class="quote"${lang(p)}>${safe(first)}</p>${rest.length ? `<p class="also"${lang(p)}>${rest.map((t) => safe(t)).join("<br>")}</p>` : ""}${here.map((t) => photoHtml(s, t, picked?.picked.find((x) => x.name === t.name)?.why)).join("") || `<p class="${missed ? "fix" : "soft"}">${none}</p>${left ? `<p class="soft">${safe(left)}</p>` : ""}`}${findHtml(s, n, here[0]?.name)}` };
  });
  const chosen = items.find((i) => i.check)?.key ?? numbers[0], have = numbers.length - stand.without.length, first = !approved && !stand.taken.length;
  const search = act(any ? `Search again for all ${p.unit}s` : `Find photos for all ${p.unit}s`, "look/find", { slug }, { quiet: !first || any, icon: "search", off });
  const pick = any && stand.without.length ? act(stand.taken.length ? `Let ${ASSISTANT.name} choose the missing photos` : `Let ${ASSISTANT.name} choose the photos`, "look/pick", { slug }, { quiet: !first || !!connect(ctx), off: off ?? connect(ctx) }) : "";
  const missing = stand.without.length ? `${stand.loose.length ? `Jauntcut does not know which ${p.unit} ${stand.loose.length > 1 ? `${stand.loose.length} photos are` : "one photo is"} for, and ${many(stand.without.length, p.unit)} ${stand.without.length > 1 ? "have" : "has"} no photo.` : `${cap(p.unit)}${stand.without.length > 1 ? "s" : ""} ${and(stand.without)} ${stand.without.length > 1 ? "have" : "has"} no photo.`}${st.look === "both" && (stand.without.includes(1) || numbers.length - stand.without.length < LEAST_PHOTOS) ? ` This style needs a photo in the first line, and at least ${LEAST_PHOTOS} photos in total.` : ""} ${stand.loose.length ? "Approve them all the same?" : "Approve anyway?"}` : undefined;
  const apart = (ts: Taken[], title: (t: Taken) => string) => `<div class="loose">${ts.map((t) => `<section><h3>${title(t)}</h3>${photoHtml(s, t)}</section>`).join("")}</div>`;
  const wrong = stand.wrong[0] ?? (room.fault && "The caption is too long for the photo credits"), says = stand.loose.length && !have ? many(stand.taken.length, "photo") + " in this post" : `${have} of ${numbers.length} ${p.unit}s ${have === 1 ? "has" : "have"} a photo`;
  const approve = (why?: string) => act(NEXT, "look/approve-photos", { slug, print: st.prints.photos }, { icon: "next", ask: missing, off: why });
  const bar = approved ? bottomBar("You approved the photos", toLink(`/create/${slug}/look`, NEXT, { icon: "next" }), "tick")
    : off ? bottomBar(off, approve(off), "clock") : wrong ? bottomBar(cap(wrong), approve(wrong), "warn") : first ? bottomBar("Choose at least one photo first", any && !connect(ctx) ? pick : any ? "" : search, "photos") : bottomBar(says, approve(), "photos");
  const inBar = !approved && !off && !wrong && first, mine = `${inBar && !any ? "" : search}${inBar && any && !connect(ctx) ? "" : pick}`;
  const work = `${head(stepName("look", p.kind), { lead: st.look === "both" ? `This video mixes photos and drawings. ${numbers.length} of its ${p.count} lines show a photo. Choose those first. The other lines get a drawing in the next part.` : "Choose the photos first. The design is then made around them." })}${tabs(s, "photos")}
${offLine(ctx)}${busy ? jobBox(busy) : wentWrong(s, [WHAT.finding, WHAT.picking, WHAT.taking, WHAT.removing])}
${stand.wrong.map((w) => note(safe(w), "wrong")).join("")}${room.warn ? note(safe(room.warn), "warn") : ""}${room.fault ? apartHtml(room.fault) : ""}
${stand.loose.length && stand.loose.length === stand.taken.length ? note(`This post already has ${many(stand.loose.length, "photo")}. ${stand.loose.length === 1 ? "It is" : "They are"} below the list, because Jauntcut does not know which ${p.unit} ${stand.loose.length === 1 ? "it is" : "they are"} for.`) : ""}${mine ? `<div class="acts same">${mine}</div>` : ""}<p class="soft">Searches free photo archives. You can change every photo.</p>
${lines("photo", p.kind === "story" ? "Lines" : "Slides", items, chosen)}
${stand.loose.length ? `<section><h2>Photos in this post (${stand.loose.length})</h2><p class="soft">Jauntcut does not know which ${p.unit} these photos are for. Remove the ones you do not use. ${p.kind === "story" ? "The text of the post" : "The caption"} names every photographer here.</p>${apart(stand.loose, (t) => safe(t.name))}</section>` : ""}
${stand.spare.length ? `<section><h2>Photos for lines that now have a drawing</h2><p class="soft">The video does not show these photos, but still credits them. Remove them, or ask in ${STEP.words} for a photo on that line.</p>${apart(stand.spare, (t) => `Line ${and(t.at)}`)}</section>` : ""}`;
  return `${split(work, inspector(panels("photo", items.map((i) => ({ key: i.key, html: i.panel })), chosen)), chosenPart(p))}${bar}`;
};

// ---- the design ----
export const imageOf = (s: Seen, stand: Standing, n: number) => {
  const pic = stand.pictures.find((x) => x.n === n);
  // Those that were not exported are only shown here, and nowhere as pictures of the post.
  return pic && { src: pic.file === lookedFile(s.slug, n) ? at(s.slug, `slide-${n}.jpg`, pic.made) : `/picture/${safe(s.slug)}/${n}?${pic.made}`, fresh: pic.fresh };
};
export const apartHtml = ({ says, to, label }: Apart) => note(`${safe(says)}. <a href="${safe(to)}">${safe(label)}</a>`, "wrong");
// What the slide shows, for people who can't see it. Read beside the very picture, and put right there.
export const toldHtml = (s: Seen, t: Told, off?: string) => {
  const why = t.stands || !t.of ? "" : t.text ? "This describes an older picture. Check it and correct it." : "No description yet";
  return `<h3>Picture description</h3><p class="soft">For people who can’t see the picture.</p>${why ? note(safe(why), "warn") : ""}${t.of ? group(`${field("text", `One sentence, up to ${LONGEST_ALT} characters`, { value: t.text, rows: 3, lang: s.p.it.language })}<div class="acts">${act("Save the description", "look/describe", { slug: s.slug, n: t.n, of: t.of }, { quiet: true, off, about: `${s.p.unit} ${t.n}`, ask: costs(s.ctx, s.st, s.p, ["look"]) || undefined })}</div>`, `alt-${s.p.arts[t.n - 1]}-${t.of}`) : `<p class="soft">You can add it after the pictures are made again.</p>`}`;
};
export const comment = (s: Seen, n: number, off?: string) => {
  const ask = question(edited(s.ctx, s.slug, s.p), costs(s.ctx, s.st, s.p, ["look", "voice"]));
  return group(`${field("wish", "What should change?", { rows: 3, hint: "Example: the text is hard to read over the waves" })}<div class="acts">${act(`Change this ${s.p.kind === "story" ? "picture" : "slide"}`, "look/change", { slug: s.slug, n, ...itsArt(s.p, n) }, { quiet: true, off, ask, about: `${s.p.unit} ${n}` })}${act("Change the whole design", "look/change", { slug: s.slug, n: 0 }, { quiet: true, off, ask })}</div>`, `picture-${s.p.arts[n - 1]}`);
};
// A round of a job that somebody may have seen is a design of its own, and says that the job went on from it.
const wentOnTo = (v: Version, all: Version[]) => (v.job === undefined || v.approved ? undefined : Math.max(0, ...all.filter((o) => o.job === v.job && o.n > v.n).map((o) => o.n)) || undefined);
// Why a design was kept, as it was put when older ones were.
const KEPT: Record<string, string> = { "The one you approved": APPROVED, "Before the photos were swapped": "Before you changed the photos", "As it was before": "Before the last change", "Before going back": "Before you went back to an older design" };
const versionHtml = (s: Seen, v: Version, all: Version[], now: number | undefined, off?: string) =>
  `<li class="version">${v.cover ? `<img src="${at(s.slug, `version-${v.n}.jpg`, v.print)}" alt="">` : ""}<div><b>Design ${v.n}</b>${v.n === now ? ` ${tag("Current", "grey")}` : ""}<br><small class="soft"><time datetime="${safe(v.made)}" data-local>${safe(v.made.slice(0, 10))}</time>. ${safe(short(KEPT[v.why] ?? v.why, 200))}${wentOnTo(v, all) ? `. Not finished: ${safe(ASSISTANT.name)} continued with design ${wentOnTo(v, all)}` : ""}${v.approved && (KEPT[v.why] ?? v.why) !== APPROVED ? ". You approved it" : ""}</small>${v.n === now ? "" : `<div class="acts">${act("Use this design again", "look/back", { slug: s.slug, version: v.n }, { quiet: true, off, about: `design ${v.n}`, ask: backAsk(s) })}</div>`}</div></li>`;
export const designList = (s: Seen, versions: Version[], now: number | undefined, off?: string) => `<ul class="rows">${versions.map((v) => versionHtml(s, v, versions, now, off)).join("")}</ul>`;
export const everyDesign = (s: Seen, versions: Version[], now: number | undefined, off?: string) => (versions.length ? more(`All designs (${versions.length})`, designList(s, versions, now, off)) : "");
export const backAsk = (s: Seen) => question("The pictures are made again, which takes a minute or two. Your current design is kept.", edited(s.ctx, s.slug, s.p), costs(s.ctx, s.st, s.p, ["photos", "look", "voice"]));
export const jobNews = (s: Seen, last: JobRecord | undefined) => {
  if (!last || last.state !== "done" || last.settled) return "";
  const r = DESIGNED.safeParse(last.result), wish = typeof last.input.wish === "string" ? last.input.wish.trim() : "";
  if (!r.success) return `<section class="offer">${note("The report could not be opened. Check the pictures, or ask again.", "warn")}<div class="acts">${act("Close", "look/keep", { slug: s.slug, job: last.id }, { quiet: true })}</div></section>`;
  const { note: says, idea, stays, near, cannot, rounds, saved } = r.data, left = r.data.left.filter((l) => !notOfTheDrawing(l)), since = saved !== undefined && versionIn(s.ctx.root, s.slug, FILE[s.p.kind]) !== saved;
  const some = (all: [number, number][]) => `${cap(s.p.unit)}${all.length > 1 ? "s" : ""} ${and(all.map(([n]) => n))}`, seen = since || !near ? [] : [
    ...near.same.map(([n]) => `${cap(s.p.unit)} ${n} looks almost the same as ${s.p.unit} ${n - 1}`),
    ...(near.across.length ? [`On ${some(near.across).toLowerCase()} the text overlaps the drawing`] : []),
    ...(near.flat.length ? [`${some(near.flat)} ${near.flat.length > 1 ? "are" : "is"} mostly one plain colour`] : []),
  ];
  const blind = since || !near ? [] : [...new Set([...near.missing, ...near.blind])].sort((a, b) => a - b);
  const why = typeof stays === "string" ? stays : stays?.map((x) => `${s.p.unit}${x.lines.length > 1 ? "s" : ""} ${and(x.lines)}: ${x.why.replace(/[.\s]+$/, "")}.`).join(" ");
  return `<section class="offer"><h2>${safe(last.kind === "design" ? "Your new design is ready" : "Your change is ready")}</h2>${wish ? `<p class="soft">You asked: ${safe(wish)}</p>` : ""}${says ? `<p>${safe(says)}</p>` : idea ? `<p>The idea: ${safe(idea)}</p>` : ""}${since ? note(`The design has changed since${says ? ", so this may be out of date" : ""}.`, "warn") : ""}${seen.length ? note(`Please check, this may be fine: ${safe(seen.join(". "))}.${why ? ` ${safe(ASSISTANT.name)}’s reason: ${safe(why)}` : ""}`) : ""}${blind.length ? note(`Jauntcut could not check whether the text overlaps the drawing on ${safe(s.p.unit)}${blind.length > 1 ? "s" : ""} ${and(blind)}. Please check ${blind.length > 1 ? "them" : "it"} yourself.`) : ""}${cannot ? note(`Part of your change was not possible: ${safe(cannot)}`, "warn") : ""}
${left.length ? note(`After ${rounds === 1 ? "1 try" : `${rounds} tries`}, ${left.length === 1 ? "1 problem is" : `${left.length} problems are`} left. You can see ${left.length === 1 ? "it" : "them"} below, next to the picture or above all pictures.`, "warn") : ""}
<div class="acts">${act(wish ? "Keep this change" : "Close", "look/keep", { slug: s.slug, job: last.id }, { quiet: true })}</div></section>`;
};
const numberHtml = async (s: Seen, off?: string) => {
  const { ctx, slug, st, p } = s, series = p.kind === "story" ? p.it.series : undefined;
  if (!series) return "";
  const same = await Promise.all((await sameNumber(ctx.root, slug, series)).map(async (x) => ({ slug: x, title: (await loadStory(ctx.root, x)).title }))), ask = [loses(ctx.root, slug) ? LOST : "", costs(ctx, st, p, ["look", "voice"])].filter(Boolean).join(" ");
  return group(`<div class="pair">${field("number", `Number in the series “${series.name}”`, { value: String(series.number) })}${act("Change the number", "look/number", { slug }, { quiet: true, off, ask: ask || undefined })}</div>${same.length ? `<p class="soft">${same.length === 1 ? "Another post has" : "Other posts have"} the same number: ${same.map((x) => `<a href="/post/${safe(x.slug)}">${safe(x.title)}</a>`).join(", ")}.</p>` : ""}`, "number");
};
export const designBody = async (s: Seen): Promise<string> => {
  const { ctx, slug, st, p, busy } = s, stand = standing(ctx.root, slug, p), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand), off = busy ? BUSY_SHORT : undefined, none = off ?? connect(ctx), parts = withPhotos(st.look) ? tabs(s, "design") : "", lost = edited(ctx, slug, p);
  const anyWrong = stand.failed.size > 0 || stand.general.length > 0, real = withPhotos(st.look), room = real ? captionRoom(ctx.root, slug, p) : {}, told = real ? toldOf(ctx.root, slug, p, stand) : [];
  await lookedAt(ctx.root, slug);
  // A drawing that found something wrong is told on the pictures themselves, not as a job that broke.
  const box = busy ? jobBox(busy) : wentWrong(s, [WHAT.designing, WHAT.changing, WHAT.telling, ...(anyWrong ? [] : [WHAT.drawing, WHAT.back])]);
  const versions = versionsOf(ctx.root, slug), number = await numberHtml(s, off), each = p.kind === "story" ? "a picture for every line" : "every slide", story = p.kind === "story";
  if (!stand.design) {
    const work = `${head(stepName("look", p.kind), { lead: `${ASSISTANT.name} designs ${each}${real ? " around your photos" : ""}, makes the pictures on this Mac and checks the result, up to ${ROUNDS} times.` })}${parts}${offLine(ctx)}${box}
${group(`${field("wish", `Anything ${ASSISTANT.name} should know? (optional)`, { rows: 3, hint: "Example: calm, and mostly the sea at night" })}<div class="acts">${act("Make the design", "look/design", { slug }, { off: none, icon: "design", ask: question(lost) })}</div>`, "design")}<p class="soft">This takes a few minutes, and your Mac may be slow.</p>${number}${everyDesign(s, versions, undefined, off)}`;
    return split(work, inspector(`<h2>Your text</h2><ol class="told-lines">${Array.from({ length: p.count }, (_, i) => `<li><small class="soft">${cap(p.unit)} ${i + 1}</small><p${lang(p)}>${saysHtml(p, i + 1)}</p></li>`).join("")}</ol>`), "Your text");
  }
  const now = await currentVersion(ctx.root, slug, versions), before = versions.find((v) => (now ? v.n < now.n : true));
  const old = stand.pictures.some((x) => !x.fresh) || (!!stand.sheet && !stand.sheet.fresh), drawn = stand.pictures.length > 0 || !!stand.sheet, swapped = renamed(ctx.root, slug, p.unit, textOfDesign(ctx.root, slug, FILE[p.kind]) ?? "");
  const last = ctx.memory.jobs({ slug }).find((j) => (LOOK_KINDS as readonly string[]).includes(j.kind)), draw = (quiet: boolean) => act(drawn ? "Make the pictures again" : "Make the pictures", "look/draw", { slug }, { off, quiet, icon: drawn ? "same" : "photos" }), someFresh = stand.pictures.some((x) => x.fresh);
  const units = Array.from({ length: p.count }, (_, i) => i + 1), chosen = units.find((n) => stand.failed.get(n)?.length) ?? 1;
  const items = units.map((n) => {
    const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [], [first = "", ...rest] = pieces(p, n);
    return {
      key: n, bad: wrong.length > 0, label: `${cap(p.unit)} ${n}${wrong.length ? ", needs fixing" : ""}`, html: `${img ? `<img src="${img.src}" alt="">` : ""}${n}`,
      big: `<div class="big" data-beside="picture-${n}"${n === chosen ? "" : " hidden"}>${img ? `<img src="${img.src}" alt="${safe(`${cap(p.unit)} ${n}: ${saysShort(p, n)}`)}"${n === chosen ? "" : ' loading="lazy"'}>` : `<div class="words"${lang(p)}>${saysHtml(p, n)}</div>`}</div>`,
      panel: `${panelHead("picture", `${cap(p.unit)} ${n}`, units, n, p.unit)}<p class="quote"${lang(p)}>${safe(first)}</p>${rest.length ? `<p class="also"${lang(p)}>${rest.map((t) => safe(t)).join("<br>")}</p>` : ""}
${!img ? `<p class="soft">No picture yet</p>` : img.fresh || !someFresh ? "" : note("This picture is out of date", "warn")}${wrong.length ? `<div class="check wrong"><h3>To fix</h3><ul class="rows">${wrong.map((w) => `<li class="fix">${found(w)}</li>`).join("")}</ul></div>` : ""}${(stand.notes.get(n) ?? []).map((w) => `<div class="check"><h3>Please check, this may be fine</h3><p>${found(w)}</p></div>`).join("")}${told[n - 1] ? toldHtml(s, told[n - 1], off) : ""}${comment(s, n, none)}`,
    };
  });
  const approved = st.approved.includes("look"), { style } = mannerOf(ctx.root, slug, p);
  const unseen = style && drawn ? `<p class="soft">Jauntcut can’t check whether the pictures match the style “${safe(style.name)}”${st.look === "both" ? ", or whether a line with a drawing shows a photo" : ""}. Please check it yourself.</p>` : "";
  const sounds = p.kind === "story" && p.it.sound ? [...(p.it.sound.places ?? []).map((x) => `${cap(x.play)}, from “${x.on}”${x.until ? ` until “${x.until}”` : " to the end of the line"}`), ...(p.it.sound.effects ?? []).map((x) => `${cap("play" in x ? x.play : x.title)}, at “${x.on}”`), ...(p.it.sound.music ? [`Music: ${p.it.sound.music.title}`] : [])] : [];
  // One thing at a time, in the bar: what is out of date, what is wrong, what is not described, and then the yes.
  const stale = !drawn || old, untolds = stand.passed ? told.filter((t) => !t.stands).map((t) => t.n) : [], toTell = untolds.length, problems = [...stand.failed.values()].flat().length + stand.general.length;
  const fix = (quiet: boolean) => act(problems === 1 ? "Fix the problem" : "Fix the problems", "look/fix", { slug }, { quiet, off: none, ask: question(lost) }), describe = (quiet: boolean) => act(`Let ${ASSISTANT.name} describe the pictures`, "look/tell", { slug }, { quiet, off: none, ask: question(costs(ctx, st, p, ["look"])) });
  const approveIt = (why?: string) => act(NEXT, "look/approve", { slug, print: st.prints.look }, { icon: "next", off: why }), wrongs = `${problems} ${problems === 1 ? "problem" : "problems"} to fix`, untold = `${cap(p.unit)}${toTell === 1 ? "" : "s"} ${and(untolds)} ${toTell === 1 ? "has" : "have"} no up-to-date picture description yet`;
  const still = [...(stale ? [drawn ? "The pictures are out of date" : "The pictures are not made yet"] : []), ...(anyWrong ? [wrongs] : []), ...(toTell ? [untold] : [])], tries = (first: boolean) => `${anyWrong ? fix(first ? stale : true) : ""}${stale || !stand.passed ? draw(first ? !stale && anyWrong : true) : ""}${toTell ? describe(!first || stale || anyWrong) : ""}`;
  const bar = approved ? bottomBar(["You approved the design", ...still].join(". "), `${tries(false)}${toLink(`/create/${slug}/voice`, NEXT, { icon: "next" })}`, still.length ? "flag" : "tick")
    : off ? bottomBar(off, approveIt(off), "clock") : stale || anyWrong || !stand.passed || (toTell && !connect(ctx)) ? bottomBar(still.join(". ") || cap(faults[0] ?? "The pictures are not checked yet"), byMain(tries(true)), "warn")
      : faults.length ? bottomBar(cap(plainProblem(faults[0])), `${toTell ? describe(true) : ""}${approveIt(faults[0])}`, "warn") : bottomBar("Ready to approve", approveIt(), "tick");
  const work = `${head(STEP.look, { lead: "Look at every picture. Change what you do not like, then approve the design." })}${parts}${offLine(ctx)}${box}${busy ? "" : jobNews(s, last)}
${swapped.length ? note(`You changed ${swapped.length === 1 ? "one photo" : `${swapped.length} photos`} after the design was made. Make the pictures again to show ${swapped.length === 1 ? "it" : "them"}.`, "warn") : ""}
${stale ? note(drawn ? "These pictures are out of date, because something changed after they were made." : "The pictures of this design are not made yet.", "warn") : ""}
${room.fault ? apartHtml(room.fault) : ""}${room.warn ? note(safe(room.warn), "warn") : ""}${stand.general.length ? `<section class="tofix"><h2>Problems with the whole design</h2><ul class="rows">${stand.general.map((g) => `<li class="fix">${found(g)}</li>`).join("")}</ul>${stand.general.some((g) => /^photos? /.test(g)) ? `<p><a href="/create/${safe(slug)}/look?show=photos">Open the photos</a></p>` : ""}</section>` : ""}
${picks("picture", items, chosen, { row: true })}<div class="stage">${items.map((i) => i.big).join("")}</div>
${unseen}${before ? `<div class="acts">${act("Go back to the previous design", "look/back", { slug, version: before.n }, { look: "text", icon: "undo", off, ask: backAsk(s) })}</div>` : ""}`;
  const aside = inspector(`${panels("picture", items.map((i) => ({ key: i.key, html: i.panel })), chosen)}
<div class="other">${sounds.length ? more(`Background sounds (${sounds.length})`, `<ul class="rows"${lang(p)}>${sounds.map((x) => `<li>${safe(x)}</li>`).join("")}</ul><p class="soft">You can hear them in the ${STEP.voice} step. To change them, describe it under “What should change?”.</p>`) : ""}${number ? more("Number in the series", number) : ""}${everyDesign(s, versions, now?.n, off)}
${more("Make a completely new design", group(`${field("wish", "What should the new design look like? (optional)", { rows: 2 })}<div class="acts">${act("Make a completely new design", "look/design", { slug }, { quiet: true, off: none, ask: question(`${ASSISTANT.name} makes a new design from the beginning. Your current design is kept.`, lost, costs(ctx, st, p, ["look", "voice"])) })}</div>`, "again"))}</div>`);
  return `${split(work, aside, chosenPart(p))}${bar}`;
};
// In a bar the next step stands last, where the thumb and the eye end.
const byMain = (html: string) => { const all = html.split(/(?=<span class="act">)/); return [...all.filter((b) => !b.includes('class="b"')), ...all.filter((b) => b.includes('class="b"'))].join(""); };
