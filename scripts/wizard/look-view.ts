// How the Look step looks: the photos first, where a post has real ones, then the pictures of the design. Every
// word from a file, a job or a stranger goes through safe().
import { existsSync } from "node:fs";
import { join } from "node:path";
import { videoOf } from "../app-data";
import { ASSISTANT } from "../assistant";
import { voiceOn } from "../next-step";
import { LONGEST_ALT, notOfTheDrawing } from "../alts";
import { lookedFile } from "../looked-at";
import { creditLines } from "../photo-rules";
import { byHand, versionIn } from "./files";
import { LEAST_PHOTOS } from "./directions-plan";
import { DESIGNED, LOOK_KINDS, PICKED, roomIn, ROUNDS, saysOf, stopsOf } from "./look-jobs";
import { type Apart, captionRoom, currentVersion, FILE, lookFaults, type Post, lookedAt, type Standing, standing, type Told, toldOf, type Version, versionsOf } from "./look-keep";
import { cameAs } from "../photo-rules";
import { findsFor, findsOf, forPhoto, photosStand, renamed, searchesFor, type Taken, textOfDesign } from "./look-photos";
import { LOST, loses, sameNumber } from "./series-number";
import type { State } from "./state";
import { mannerOf } from "./style-look";
import { type Ctx, type JobRecord, withPhotos } from "./types";
import { act, field, group, jobBox, more, note, panels, picks, safe } from "./ui";

export const WHAT = { finding: "Finding photos", picking: "Picking photos", taking: "Fetching a photo", designing: "Designing", changing: "Changing the design", drawing: "Drawing the pictures", telling: "Describing the pictures", back: "Going back to another design" };
const at = (slug: string, name: string, tag?: string | number) => `/create/${safe(slug)}/look/file/${safe(name)}${tag === undefined ? "" : `?${safe(String(tag))}`}`;
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const and = (l: (string | number)[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
// The beginning of a longer text, never broken off inside a word.
export const short = (text: string, most: number) => {
  if (text.length <= most) return text;
  const cut = text.slice(0, most), end = /\s/.test(text[most]) ? most : cut.search(/\s\S*$/);
  return `${(end > 0 ? cut.slice(0, end) : [...cut].slice(0, -1).join("")).replace(/[\s,;:./–-]+$/, "")}…`;
};
const lang = (p: Post) => (p.it.language ? ` lang="${p.it.language}"` : "");
export const asked = (ctx: Ctx) => ctx.assistant === "ready" ? undefined : ctx.assistant === "missing" ? `${ASSISTANT.name} isn’t set up on this Mac` : `${ASSISTANT.name} isn’t signed in`;
export const offLine = (ctx: Ctx) => (asked(ctx) ? note(`${safe(asked(ctx)!)}. What is made already can still be looked at and approved. <a href="/settings">Open Settings</a>`, "warn") : "");

// ---- what a change costs ----
const NAMED = { words: "the words", photos: "the photos", look: "the look", voice: "the voice" } as const;
export const costs = (ctx: Ctx, st: State, p: Post, undoes: (keyof typeof NAMED)[]): string => {
  const gone = st.approved.filter((a) => undoes.includes(a)), recorded = p.kind === "story" && voiceOn(ctx.root, st.slug, p.it).recorded;
  return [
    ...(gone.length ? [`You have to approve ${and(gone.map((a) => NAMED[a]))} again.`] : []),
    ...(recorded ? [`The recording stays, as the words are the same. ${p.kind === "story" && p.it.sound ? "Its sounds may have to be mixed again, and you" : "You"} listen to it once more.`] : []),
    ...(p.kind === "story" && existsSync(join(ctx.root, videoOf(st.slug))) ? ["The video has to be made again."] : []),
  ].join(" ");
};
const byHandLine = (ctx: Ctx, slug: string, p: Post) => {
  const main = p.kind === "story" ? "story.ts" : "carousel.ts";
  return byHand(ctx.root, slug, main) ? note(`This post’s file ${main} was written by hand. If a new design needs another map${p.kind === "story" ? " or other sounds" : ""}, it is written again and comments in it are lost. A copy of the old file stays in .cache/mcp.`) : "";
};

// ---- jobs ----
export type Seen = { ctx: Ctx; slug: string; st: State; p: Post; busy?: JobRecord };
// The last job of this step, if it did not end well and nothing was started since.
const wentWrong = ({ ctx, slug }: Seen, whats: readonly string[]) => {
  const j = ctx.memory.jobs({ slug })[0];
  return j && whats.includes(j.what) && !j.settled && ["failed", "stopped", "paused"].includes(j.state) ? jobBox(j) : "";
};

// ---- photos ----
const credit = (t: Taken) => (t.photo.from === "own" ? "Your own picture" : creditLines([t.photo]).join(" "));
const photoHtml = (s: Seen, t: Taken, why?: string) => {
  const room = roomIn(t.photo, s.p.kind), others = t.at.length > 1 ? ` It is used for ${s.p.unit}s ${and(t.at)}.` : "";
  return `<div class="big"><img src="${at(s.slug, `photo-${t.name}.jpg`, t.photo.id)}" alt="${safe(`The photo ${t.name}`)}" style="height:auto;max-height:min(68vh,640px);object-fit:contain"></div>
<p class="soft" style="overflow-wrap:anywhere">${safe(credit(t))}</p>${t.photo.from === "own" ? "" : `<p class="soft">Licence: ${safe(t.photo.licence)}</p>`}
${why ? `<p>${safe(why)}</p>` : ""}${others ? `<p class="soft">${safe(others.trim())}</p>` : ""}
${t.photo.people ? note("Shows people who can be recognised. Think twice before it promotes anything", "warn") : ""}${room < 1 ? note("It is too small to fill the whole frame, so it can only be a part of the picture", "warn") : ""}
<div class="acts">${act("Take this one off", "look/drop", { slug: s.slug, name: t.name }, { quiet: true, off: s.busy?.what && "Wait until it is done" })}</div>`;
};
export const findHtml = (s: Seen, n: number, old?: string) => {
  const finds = findsFor(s.ctx.root, s.slug, n, stopsOf(s.p, n), findsOf(s.ctx.root, s.slug)).slice(0, 36), off = s.busy ? "Wait until it is done" : undefined;
  const words = [...new Set([n, 0].flatMap((i) => searchesFor(s.ctx.root, s.slug, i)))];
  return `<h3>${finds.length ? "Other finds" : "Nothing found yet"}</h3>${words.length ? `<p class="soft">Searched for: ${words.map((w) => safe(w)).join(", ")}</p>` : ""}
<div class="grid">${finds.map((f) => `<div><img src="${at(s.slug, `find-${f.id}.jpg`)}" alt="${safe(short(f.title, 120) || f.id)}" loading="lazy" style="width:100%;height:170px;object-fit:contain"><p class="soft" style="font-size:14px;overflow-wrap:anywhere">${safe(f.by || "Unnamed")}, ${safe(f.licence)}${f.people ? ". Shows people who can be recognised" : ""}${roomIn(cameAs(f), s.p.kind) < 1 ? ". Too small to fill the frame" : ""}</p>${act("Use this one", "look/swap", { slug: s.slug, n, id: f.id, ...(old ? { old } : {}) }, { quiet: true, off })}</div>`).join("")}</div>
${group(`${field("words", "Search in other words", { hint: "Two to five words, best in English" })}<div class="acts">${act("Search", "look/search", { slug: s.slug, n }, { quiet: true, off })}</div>`, `search-${n}`)}
${group(`${field("path", "Or use a picture of your own: where it is on this Mac", { hint: "/Users/you/Pictures/bay.jpg" })}<div class="acts">${act("Use my picture", "look/own", { slug: s.slug, n, ...(old ? { old } : {}) }, { quiet: true, off, ask: "Use it only if you took it, or have the right to post it. It is copied into the post, and gets no credit line." })}</div>`, `own-${n}`)}`;
};
export const photosBody = (s: Seen): string => {
  const { ctx, slug, st, p, busy } = s, numbers = forPhoto(p), stand = photosStand(ctx.root, slug, p.unit, p.count, numbers), done = ctx.memory.jobs({ slug, kind: "pick-photos" }).find((j) => j.state === "done"), picked = PICKED.safeParse(done?.result).data;
  const approved = st.approved.includes("photos"), any = numbers.some((n) => findsFor(ctx.root, slug, n, stopsOf(p, n)).length), off = busy ? "Wait until it is done" : undefined, room = captionRoom(ctx.root, slug, p);
  // A photo is missing only once it was searched for and picking is over. Without the assistant nobody picks but the person.
  const ran = ctx.memory.jobs({ slug }), over = (j: JobRecord) => ["done", "failed", "stopped"].includes(j.state);
  const tried = !busy && ran.some((j) => j.what === WHAT.finding && over(j)) && (asked(ctx) !== undefined || ran.some((j) => j.kind === "pick-photos" && over(j)));
  const items = numbers.map((n) => {
    const here = stand.taken.filter((t) => t.at.includes(n)), left = picked?.left.find((l) => l.n === n)?.why;
    const small = here[0] ? `<img src="${at(slug, `photo-${here[0].name}.jpg`, here[0].photo.id)}" alt="" style="width:64px;height:64px;object-fit:cover;float:left;margin-right:12px">` : "";
    return {
      key: n, bad: tried && !here.length, html: `${small}<small>${cap(p.unit)} ${n}</small><br><span${lang(p)}>${safe(short(saysOf(p, n), 140))}</span>${here.length ? "" : `<br><small>${tried ? "No photo" : "No photo yet"}</small>`}`,
      panel: `<h2>${cap(p.unit)} ${n}</h2><p${lang(p)}>${safe(saysOf(p, n))}</p>${here.map((t) => photoHtml(s, t, picked?.picked.find((x) => x.name === t.name)?.why)).join("") || `<p class="${tried ? "fix" : "soft"}">${tried ? "No photo was found for it, or none was picked" : "No photo yet"}</p>${left ? `<p class="soft">${safe(left)}</p>` : ""}`}${findHtml(s, n, here[0]?.name)}`,
    };
  });
  const search = act(any ? "Search again for all" : "Find photos", "look/find", { slug }, { quiet: any || stand.taken.length > 0, off });
  const pick = any && stand.without.length ? act(stand.taken.length ? "Let it pick the missing ones" : "Let it pick", "look/pick", { slug }, { quiet: true, off: off ?? asked(ctx) }) : "";
  const missing = stand.without.length ? `${cap(p.unit)}${stand.without.length > 1 ? "s" : ""} ${and(stand.without)} ${stand.without.length > 1 ? "have" : "has"} no photo.${st.look === "both" && (stand.without.includes(1) || numbers.length - stand.without.length < LEAST_PHOTOS) ? ` The style wants a photo in the first line, and at least ${LEAST_PHOTOS} in all.` : ""} Approve all the same?` : undefined;
  return `<p>${st.look === "both" ? `This video has real photos and drawings. ${numbers.length} of its ${p.count} lines are shown with a photo, and those come first. The others are drawn with the design, which is made for the photos you approve.` : "This post uses real photos, so they come first. The design is made for the ones you approve."}</p>${offLine(ctx)}${busy ? jobBox(busy) : wentWrong(s, [WHAT.finding, WHAT.picking, WHAT.taking])}
${stand.wrong.map((w) => note(safe(w), "wrong")).join("")}<div class="acts">${search}${pick}</div>
<div class="two">${picks("photo", items)}${panels("photo", items.map((i) => ({ key: i.key, html: i.panel })))}</div>
${stand.loose.length ? `<h2>Not tied to a ${p.unit}</h2><p class="soft">Every photo on the list is credited, so take off those the post doesn’t use.</p>${stand.loose.map((t) => `<section class="side"><h3>${safe(t.name)}</h3>${photoHtml(s, t)}</section>`).join("")}` : ""}
${stand.spare.length ? `<h2>For lines that are drawn now</h2><p class="soft">These are not shown in the video, and are credited as long as they are on the list. Take them off, or say in Words that their line has a photo.</p>${stand.spare.map((t) => `<section class="side"><h3>Line ${and(t.at)}</h3>${photoHtml(s, t)}</section>`).join("")}` : ""}
${room.warn ? note(safe(room.warn), "warn") : ""}${room.fault ? apartHtml(room.fault) : ""}
${approved ? note(`You approved these photos. <a href="/create/${safe(slug)}/look">Open the design</a>`) : `<div class="acts">${act("Approve the photos", "look/approve-photos", { slug, print: st.prints.photos }, { ask: missing, off: off ?? (stand.taken.length ? (stand.wrong[0] ?? (room.fault && "The caption has no room for the credits yet")) : "There are no photos yet") })}</div>`}`;
};

// ---- the design ----
export const imageOf = (s: Seen, stand: Standing, n: number) => {
  const pic = stand.pictures.find((x) => x.n === n);
  // Those that were not exported are only shown here, and nowhere as pictures of the post.
  return pic && { src: pic.file === lookedFile(s.slug, n) ? at(s.slug, `slide-${n}.jpg`, pic.made) : `/picture/${safe(s.slug)}/${n}?${pic.made}`, fresh: pic.fresh };
};
const apartHtml = ({ says, to, label }: Apart) => note(`${safe(says)}. <a href="${safe(to)}">${safe(label)}</a>`, "wrong");
// What the slide shows, for people who can't see it. Read beside the very picture, and put right there.
export const toldHtml = (s: Seen, t: Told, off?: string) => {
  const why = t.stands ? "" : !t.of ? "It is written once the slide is drawn as it is now" : t.text ? "This was written for another picture. Read it beside this one, and put it right" : "Nobody has written it yet";
  return `<h3>What it shows, for people who can’t see it</h3>${why ? note(safe(why), t.of ? "warn" : "plain") : ""}${t.of ? group(`${field("text", `One plain sentence, up to ${LONGEST_ALT} letters`, { value: t.text, rows: 3, lang: s.p.it.language })}<div class="acts">${act(t.stands ? "Save it" : t.text ? "It is right for this picture" : "Save it", "look/describe", { slug: s.slug, n: t.n, of: t.of }, { quiet: true, off, ask: costs(s.ctx, s.st, s.p, ["look"]) || undefined })}</div>`, `alt-${t.n}-${t.of}`) : ""}`;
};
export const comment = (s: Seen, n: number, off?: string) => {
  const ask = costs(s.ctx, s.st, s.p, ["look", "voice"]) || undefined;
  return group(`${field("wish", "What should be different?", { rows: 3, hint: "The words are hard to read over the waves" })}<div class="acts">${act(`Change this ${s.p.kind === "story" ? "picture" : "slide"}`, "look/change", { slug: s.slug, n }, { off, ask })}${act("Change all of them", "look/change", { slug: s.slug, n: 0 }, { quiet: true, off, ask })}</div>`, `picture-${n}`);
};
// A round of a job that somebody may have seen is a design of its own, and says that the job went on from it.
const wentOnTo = (v: Version, all: Version[]) => (v.job === undefined || v.approved ? undefined : Math.max(0, ...all.filter((o) => o.job === v.job && o.n > v.n).map((o) => o.n)) || undefined);
const versionHtml = (s: Seen, v: Version, all: Version[], now: number | undefined, off?: string) =>
  `<li><div class="top"><div style="flex:1">${v.cover ? `<img src="${at(s.slug, `version-${v.n}.jpg`, v.print)}" alt="" style="width:72px;float:left;margin-right:14px">` : ""}<b>Design ${v.n}</b>${v.n === now ? " (this one)" : ""}<br><small class="soft"><time datetime="${safe(v.made)}" data-local>${safe(v.made.slice(0, 10))}</time>. ${safe(short(v.why, 200))}${wentOnTo(v, all) ? `, not finished yet: ${safe(ASSISTANT.name)} went on to design ${wentOnTo(v, all)}` : ""}${v.approved && v.why !== "The one you approved" ? ". You approved it" : ""}</small></div>${v.n === now ? "" : act("Go back to this one", "look/back", { slug: s.slug, version: v.n }, { quiet: true, off, ask: backAsk(s) })}</div></li>`;
const everyDesign = (s: Seen, versions: Version[], now: number | undefined, off?: string) => (versions.length ? more(`Every design, ${versions.length} so far`, `<ul class="rows">${versions.map((v) => versionHtml(s, v, versions, now, off)).join("")}</ul>`) : "");
export const backAsk = (s: Seen) => `The pictures are drawn again, which takes a minute or two. The design you have now is kept too. ${costs(s.ctx, s.st, s.p, ["photos", "look", "voice"])}`.trim();
export const jobNews = (s: Seen, last: JobRecord | undefined) => {
  if (!last || last.state !== "done" || last.settled) return "";
  const r = DESIGNED.safeParse(last.result), wish = typeof last.input.wish === "string" ? last.input.wish.trim() : "";
  if (!r.success) return `<section class="side">${note("What came back can’t be read. Look at the pictures, or ask again", "warn")}<div class="acts">${act("Close this", "look/keep", { slug: s.slug, job: last.id }, { quiet: true })}</div></section>`;
  const { note: says, idea, stays, near, cannot, rounds, saved } = r.data, left = r.data.left.filter((l) => !notOfTheDrawing(l)), since = saved !== undefined && versionIn(s.ctx.root, s.slug, FILE[s.p.kind]) !== saved;
  const some = (all: [number, number][]) => `${cap(s.p.unit)}${all.length > 1 ? "s" : ""} ${and(all.map(([n]) => n))}`, seen = since || !near ? [] : [
    ...(near.same.length ? [`${some(near.same)} ${near.same.length > 1 ? "look" : "looks"} almost like the one before`] : []),
    ...(near.across.length ? [`On ${some(near.across).toLowerCase()} the words lie across something drawn`] : []),
    ...(near.flat.length ? [`${some(near.flat)} ${near.flat.length > 1 ? "are" : "is"} mostly empty: flat colour with nothing drawn`] : []),
  ];
  const blind = since || !near ? [] : [...new Set([...near.missing, ...near.blind])].sort((a, b) => a - b);
  const why = typeof stays === "string" ? stays : stays?.map((x) => `${s.p.unit}${x.lines.length > 1 ? "s" : ""} ${and(x.lines)}: ${x.why.replace(/[.\s]+$/, "")}.`).join(" ");
  return `<section class="side"><h2>${safe(last.kind === "design" ? "The design is here" : "Changed")}</h2>${wish ? `<p class="soft">You asked: ${safe(wish)}</p>` : ""}${says ? `<p>${safe(says)}</p>` : idea ? `<p>The idea: ${safe(idea)}</p>` : ""}${since ? note(`The design was changed after this was written${says ? ", so it may not be true of it any more" : ""}`, "warn") : ""}${seen.length ? note(`Measured, not a fault: ${safe(seen.join(". "))}.${why ? ` Why it was left so: ${safe(why)}` : ""}`) : ""}${blind.length ? note(`Not known whether the words lie across something drawn, so look at ${safe(s.p.unit)}${blind.length > 1 ? "s" : ""} ${and(blind)} yourself`) : ""}${cannot ? note(`Not all of it could be done: ${safe(cannot)}`, "warn") : ""}
${left.length ? note(`After ${rounds === 1 ? "one round" : `${rounds} rounds`} of drawing, ${left.length === 1 ? "one thing is" : `${left.length} things are`} still not right. ${left.length === 1 ? "It is" : "They are"} shown below, at the picture ${left.length === 1 ? "it belongs" : "each belongs"} to or above them all`, "warn") : ""}
<div class="acts">${act(wish ? "Keep it" : "Close this", "look/keep", { slug: s.slug, job: last.id }, { quiet: true })}${wish ? act("Remember this for every post", "look/remember", { slug: s.slug, job: last.id }, { quiet: true }) : ""}</div></section>`;
};
const numberHtml = async (s: Seen, off?: string) => {
  const { ctx, slug, st, p } = s, series = p.kind === "story" ? p.it.series : undefined;
  if (!series) return "";
  const same = await sameNumber(ctx.root, slug, series), ask = [loses(ctx.root, slug) ? LOST : "", costs(ctx, st, p, ["look", "voice"])].filter(Boolean).join(" ");
  return group(`<div class="pair" style="max-width:460px">${field("number", `Its number in “${series.name}”`, { value: String(series.number) })}${act("Change the number", "look/number", { slug }, { quiet: true, off, ask: ask || undefined })}</div>${same.length ? `<p class="soft">${same.map((x) => `<a href="/post/${safe(x)}">${safe(x)}</a>`).join(", ")} ${same.length === 1 ? "has" : "have"} the same number.</p>` : ""}`, "number");
};
export const designBody = async (s: Seen): Promise<string> => {
  const { ctx, slug, st, p, busy } = s, stand = standing(ctx.root, slug, p), faults = lookFaults(ctx.root, ctx.memory, slug, p, ctx.now, stand), off = busy ? "Wait until it is done" : undefined, none = off ?? asked(ctx);
  const back = withPhotos(st.look) ? `<p class="of"><a href="/create/${safe(slug)}/look?show=photos">Look at the photos again</a></p>` : "";
  const anyWrong = stand.failed.size > 0 || stand.general.length > 0, real = withPhotos(st.look), room = real ? captionRoom(ctx.root, slug, p) : {}, told = real ? toldOf(ctx.root, slug, p, stand) : [];
  await lookedAt(ctx.root, slug);
  // A drawing that found something wrong is told on the pictures themselves, not as a job that broke.
  const box = busy ? jobBox(busy) : wentWrong(s, [WHAT.designing, WHAT.changing, WHAT.telling, ...(anyWrong ? [] : [WHAT.drawing, WHAT.back])]);
  if (!stand.design) return `${back}<p>${safe(ASSISTANT.name)} designs ${p.kind === "story" ? "a scene for every line" : "every slide"}${withPhotos(st.look) ? " around your photos" : ""}, draws them on this Mac and looks at them, up to ${ROUNDS} times over. Your Mac works hard for some minutes.</p>${offLine(ctx)}${byHandLine(ctx, slug, p)}${box}${await numberHtml(s, off)}
${group(`${field("wish", "Anything it should know first (you can leave this empty)", { rows: 2, hint: "Calm, and mostly the sea at night" })}<div class="acts">${act("Design it", "look/design", { slug }, { off: none })}</div>`, "design")}${everyDesign(s, versionsOf(ctx.root, slug), undefined, off)}`;
  const versions = versionsOf(ctx.root, slug), now = await currentVersion(ctx.root, slug, versions), before = versions.find((v) => (now ? v.n < now.n : true));
  const old = stand.pictures.some((x) => !x.fresh) || (stand.sheet && !stand.sheet.fresh), drawn = stand.pictures.length > 0 || !!stand.sheet, swapped = renamed(ctx.root, slug, p.unit, textOfDesign(ctx.root, slug, FILE[p.kind]) ?? "");
  const last = ctx.memory.jobs({ slug }).find((j) => (LOOK_KINDS as readonly string[]).includes(j.kind)), again = act(drawn ? "Draw again" : "Draw the pictures", "look/draw", { slug }, { off, quiet: stand.passed });
  const items = Array.from({ length: p.count }, (_, i) => i + 1).map((n) => {
    const img = imageOf(s, stand, n), wrong = stand.failed.get(n) ?? [];
    return {
      key: n, bad: wrong.length > 0, label: `${cap(p.unit)} ${n}${wrong.length ? ", something is wrong" : ""}`, html: `${img ? `<img src="${img.src}" alt=""><br>` : ""}${n}`,
      panel: `<div class="two"><div class="big">${img ? `<img src="${img.src}" alt="${safe(`${cap(p.unit)} ${n}`)}">` : `<div class="words panel"${lang(p)}>${safe(saysOf(p, n))}</div>`}</div><div><h2>${cap(p.unit)} ${n}</h2><p${lang(p)}>${safe(saysOf(p, n))}</p>
${!img ? `<p class="soft">Not drawn yet</p>` : img.fresh ? "" : note("Drawn before the last change", "warn")}${wrong.length ? `<h3>To put right</h3><ul class="rows">${wrong.map((w) => `<li class="fix">${safe(w)}</li>`).join("")}</ul>` : ""}${(stand.notes.get(n) ?? []).map((w) => note(`Seen in the drawing, and not a fault by itself: ${safe(w)}`)).join("")}${told[n - 1] ? toldHtml(s, told[n - 1], off) : ""}${comment(s, n, none)}</div></div>`,
    };
  });
  const sheet = stand.sheet ? `<div class="big"><img src="${at(slug, "sheet.jpg", stand.sheet.made)}" alt="All slides side by side" style="height:auto;max-width:100%"></div>` : "";
  const approved = st.approved.includes("look"), { style } = mannerOf(ctx.root, slug, p);
  const unseen = style && drawn ? `<p class="soft">Look yourself: no check says how well the pictures follow the style “${safe(style.name)}”${st.look === "both" ? ", or that a drawn line shows no photo" : ""}.</p>` : "";
  const sounds = p.kind === "story" && p.it.sound ? [...(p.it.sound.places ?? []).map((x) => `${cap(x.play)}, from “${x.on}”${x.until ? ` until “${x.until}”` : " to the end of the line"}`), ...(p.it.sound.effects ?? []).map((x) => `${cap("play" in x ? x.play : x.title)}, on “${x.on}”`), ...(p.it.sound.music ? [`Music: ${p.it.sound.music.title}`] : [])] : [];
  return `${back}${offLine(ctx)}${byHandLine(ctx, slug, p)}${box}${busy ? "" : jobNews(s, last)}${await numberHtml(s, off)}
${swapped.length ? note(`${swapped.length === 1 ? "One photo was" : `${swapped.length} photos were`} swapped since this was designed. Draw again puts the new ${swapped.length === 1 ? "one" : "ones"} in the same place`, "warn") : ""}
${!drawn ? note("This design has not been drawn yet", "warn") : old ? note("These pictures were drawn before the last change", "warn") : ""}
${room.fault ? apartHtml(room.fault) : ""}${room.warn ? note(safe(room.warn), "warn") : ""}${stand.general.length ? `<h2>Wrong, and not about one ${p.unit} alone</h2><ul class="rows">${stand.general.map((g) => `<li class="fix">${safe(g)}</li>`).join("")}</ul><p class="soft">${stand.general.some((g) => /^photos? /.test(g)) ? `<a href="/create/${safe(slug)}/look?show=photos">Open the photos</a>, or have it put right in the design` : "Have it put right in the design"} with the button below.</p>` : ""}${sheet}
${panels("picture", items.map((i) => ({ key: i.key, html: i.panel })))}${picks("picture", items, undefined, { row: true })}
${sounds.length ? `<h2>Sounds under the voice</h2><ul class="rows"${lang(p)}>${sounds.map((x) => `<li>${safe(x)}</li>`).join("")}</ul><p class="soft">You hear them in Voice. To change them, say so above.</p>` : ""}
${approved ? note(`You approved this look. <a href="/create/${safe(slug)}/${st.next ? (st.next === "voice" ? "voice" : "look") : "preview"}">Go on</a>`) : ""}
${unseen}<div class="acts">${approved ? "" : act("Approve the look", "look/approve", { slug, print: st.prints.look }, { off: off ?? faults[0] })}${stand.passed && !old ? "" : again}${anyWrong ? act("Put right what is wrong", "look/fix", { slug }, { quiet: true, off: none }) : ""}${stand.passed && told.some((t) => !t.stands) ? act(`Let ${ASSISTANT.name} describe the pictures`, "look/tell", { slug }, { quiet: true, off: none, ask: costs(ctx, st, p, ["look"]) || undefined }) : ""}${before ? act("Go back to the one before", "look/back", { slug, version: before.n }, { quiet: true, off, ask: backAsk(s) }) : ""}</div>
${everyDesign(s, versions, now?.n, off)}
${more("Start over with another design", group(`${field("wish", "What should the new one be like? (you can leave this empty)", { rows: 2 })}<div class="acts">${act("Make a new design", "look/design", { slug }, { quiet: true, off: none, ask: `A new design is made from the beginning. This one is kept. ${costs(ctx, st, p, ["look", "voice"])}`.trim() })}</div>`, "again"))}`;
};
