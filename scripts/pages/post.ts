// The page of one post. At the left what it looks like and how far it is, in the pane at the right one section after the other: what to do
// next, or how to post it by hand, or where it is out; what is to be fixed; what it is made of. A new section is one more in the list at the end.
import type { Card, Detail } from "../app-data";
import { ASSISTANT } from "../assistant";
import { LATER } from "../later";
import { icon, type IconName } from "../look/icons";
import { inFull } from "../plain-words";
import { safe } from "../post-page";
import { undatedSays } from "../script-rules";
import { plain, whole } from "../wizard/stands";
import { act, head, more, moreMenu, note, split, toLink } from "../wizard/ui";
import { awayItems, factsOf, inWizard, isWrong, namedTrack, nextButton, nextFor, pictureAt, player, swipe } from "./cards";
import { page } from "./frame";
import { big, copy, date, howTo, plainly, shortened } from "./words";

// What to paste to an assistant, so that it can go on from here. It asks before what costs money, or heats the Mac.
export const requestFor = ({ card, fixes }: Detail) => [
  `Go on with the post "${card.title}" in topics/${card.slug}.`, `Where it stands: ${card.stage}.`,
  ...(fixes.length ? ["To fix:", ...fixes.map((f) => `- ${f.about}${f.at ? ` ${f.at}` : ""}: ${f.text}`)] : []),
  ...card.notes.map((n) => `Note: ${n}.`), ...(card.next ? [`Next: ${card.next}`] : []),
  "Ask me before you record a voice, render a video or post anything.",
].join("\n");

const altOf = (d: Detail, n: number) => d.says[n - 1]?.trim() || `Picture ${n}`;

// ---- what it looks like ----
const seen = (d: Detail) => {
  const { card: c, fixes } = d, n = c.pictures.length;
  if (d.hand && c.kind === "carousel" && n) return swipe(c.slug, c.pictures, (i) => d.hand!.alts[i - 1] ?? altOf(d, i), true);
  const wrong = new Set(fixes.map((f) => f.at)), start = fixes.map((f) => c.pictures.find((p) => p.n === f.at)).find((p) => p) ?? c.pictures[0];
  // The video comes first where there is one, and the pictures are beside it to choose from.
  const film = n > (d.video ? 0 : 1) ? `<div class="film">${d.video ? '<button type="button" data-n="video" aria-pressed="true"><span class="play"></span>Video</button>' : ""}${c.pictures.map((p) => `<button type="button" data-n="${p.n}" aria-pressed="${!d.video && p === start}"${wrong.has(p.n) ? ' class="has"' : ""} data-alt="${safe(altOf(d, p.n))}"><img src="${pictureAt(c, p)}" alt="" loading="lazy"><span>${p.n}</span></button>`).join("")}</div>` : "";
  const old = c.older.length ? `<p class="note warn"><b>This video is out of date.</b> ${safe(plainly(`${c.older.join(" and ")} changed after it was made`))}.</p>` : "";
  return d.video || n ? `${old}<div class="seen${c.kind === "carousel" ? " deck" : ""}"><div class="big">${d.video ? player(c) : ""}${n ? `<img src="${pictureAt(c, start)}" alt="${safe(altOf(d, start.n))}"${d.video ? " hidden" : ""}>` : ""}</div>${film}</div>` : `<div class="big"><div class="words">${safe(c.words || c.title)}</div></div>`;
};

// ---- the sections beside it ----
const section = (html: string, id?: string) => (html ? `<section${id ? ` id="${id}"` : ""}>${html}</section>` : "");
// Two of the notes are said by the text and the details already.
const notes = (c: Card) => c.notes.filter((n) => !/^(no caption yet|\d+ problems? in the script)/.test(n)).map((n) => `<p class="soft">${safe(plain(n))}</p>`).join("");

const nextPart = (d: Detail) => {
  const { card: c } = d, next = nextFor(c), stands = next?.stands ?? plainly(c.stage), byHand = !inWizard(c) || c.phase === "unread" || !c.todo, leads = next && next.to !== `/post/${c.slug}`;
  return `<h2>What to do next</h2><p class="st${isWrong(stands) ? " bad" : ""}">${icon(isWrong(stands) ? "warn" : "info", "s")}<span>${safe(stands.replace(/[\s.:]+$/, ""))}.</span></p>${notes(c)}
${leads ? `<p class="does">${nextButton(c, next)}</p>` : ""}${byHand ? `<p class="does">${copy(`Copy the instructions for ${ASSISTANT.name}`, requestFor(d), { quiet: !!leads, icon: "copy" })}</p><p class="soft">Paste it into ${safe(ASSISTANT.program)}. This page updates when ${safe(ASSISTANT.name)} is done.</p>` : ""}`;
};

const fixPart = ({ card: c, fixes }: Detail) => (["Text", "Pictures", "Slides"] as const).map((about) => {
  const some = fixes.filter((f) => f.about === about), drawn = (at?: number) => c.pictures.some((p) => p.n === at);
  return some.length ? `<h3>${about}</h3><ul class="todo">${some.map((f) => `<li>${drawn(f.at) ? `<button type="button" data-n="${f.at}" title="Show picture ${f.at}" aria-label="Show picture ${f.at}">${f.at}</button>` : `<i>${f.at ?? ""}</i>`}<span>${safe(big(f.at ? inFull(f.text).replace(/^(line|slide) \d+:? /i, "") : inFull(f.text)))}</span></li>`).join("")}</ul>` : "";
}).join("");

const PART: Record<string, IconName> = { Text: "text", Pictures: "photos", Slides: "carousel", Voice: "voice", "Background sounds": "wave", Video: "video", Caption: "edit", Clips: "video", "Chosen clips": "tick" };
// What it is made of, and how each of those stands. Whether it is posted is a section of its own.
const detailsPart = (d: Detail) => {
  const parts = d.steps.filter((s) => s.name !== "Posting");
  return parts.length ? `<h2>Details</h2><ul class="parts">${parts.map((s) => `<li${s.state === "fix" ? ' class="bad"' : ""}>${icon(PART[s.name] ?? "info", "s")}<b>${safe(s.name)}</b><span>${safe(/\. /.test(s.says) ? whole(s.says) : s.says)}</span></li>`).join("")}</ul>` : "";
};

// Everything for posting it by hand, in order. `posted`: the part for noting that it is out.
const handPart = (d: Detail, posted: string, views: boolean) => {
  const { card: c } = d, h = d.hand!, slides = c.kind === "carousel", what = slides ? "slides" : "video", next = nextFor(c)!;
  const holds = `<p class="soft">The folder holds the ${what}, the caption and a page that says how to post ${slides ? "them" : "it"}.</p>`;
  const files = h.packed
    ? `<h3>Send the ${what} to your phone</h3><p class="soft">${slides ? "The slides are in one folder, already in order." : "The video is in one folder."} Send ${slides ? "them" : "it"} with AirDrop, for example.</p><div class="acts">${act("Show in Finder", "finish/show", { slug: c.slug }, { icon: "folder" })}${howTo(c.slug)}</div>`
    : !inWizard(c)
      ? `<h3>Save all files in one folder</h3>${holds}${copy(`Copy the instructions for ${ASSISTANT.name}`, `Pack the post "${c.title}" for posting by hand: npm run pack ${c.slug}`, { icon: "copy" })}`
      : c.todo === "files" ? `<h3>Save all files in one folder</h3>${holds}<p>${nextButton(c, next)}</p>`
        : `<h3>Review the post and approve it</h3><p class="soft">${c.outside ? "This post was made outside Create post. Approve its steps once, then its files can go in one folder." : "Approve all its steps, then its files can go in one folder."}</p><p>${nextButton(c, next)}</p>`;
  const steps: { html: string; id?: string }[] = [
    { html: files },
    { html: `<h3>${slides ? "Select all slides in Instagram and paste the caption" : "Select the video in the app and paste the caption"}</h3>${shortened(h.caption, "the whole caption")}${copy("Copy the caption", h.caption, { quiet: true, icon: "copy" })}` },
    ...(h.title ? [{ html: `<h3>For YouTube, paste the title</h3><p>${safe(h.title)}</p>${copy("Copy the title", h.title, { quiet: true, icon: "copy" })}` }] : []),
    ...(h.alts.length ? [{ html: `<h3>Add a picture description to each slide</h3><p class="soft">Instagram calls this alt text. It is read aloud to people who can’t see the picture.</p>${more(`Show the ${h.alts.length} descriptions`, `<ol class="alts">${h.alts.map((a, i) => `<li><span>${i + 1}. ${safe(a)}</span>${copy("Copy", a, { quiet: true, about: `description of slide ${i + 1}` })}</li>`).join("")}</ol>`)}` }] : []),
    ...(posted ? [{ html: posted, id: "posted" }] : []), // it brings its own heading
    ...(views ? [{ html: `<h3>A week later, add its views</h3><p class="soft">This page asks you for them.</p>` }] : []),
  ];
  const fresh = [...(h.freshUntil ? [`Check the facts again if you post after ${date(h.freshUntil)}.`] : []), ...(h.undated ? [`${undatedSays(h.undated)}.`] : [])].join(" ");
  return `<h2>What to do next</h2>${fresh ? note(safe(fresh), "warn") : ""}<ol class="do">${steps.map(({ html, id }, i) => `<li${id ? ` id="${id}"` : ""}><b>${i + 1}</b><div>${html}</div></li>`).join("")}</ol>${notes(c)}`;
};

// `posted`: where it was noted as posted, and the button for that. Empty until its files are in one folder.
export const detailPage = (d: Detail, posted = "", views = LATER.views) => {
  const { card: c } = d, isOut = c.phase === "out";
  const menu = moreMenu(c.title, [inWizard(c) && c.phase !== "unread" && { label: "Edit this post", icon: "edit", to: `/create/${c.slug}` }, d.packed && (isOut || !d.hand?.packed) && { label: "Show its files in Finder", icon: "folder", does: "finish/show", given: { slug: c.slug } }, ...awayItems(c)]);
  const sections = [
    d.hand ? section(handPart(d, posted, views)) : isOut ? "" : section(nextPart(d)),
    // Noted only by its views, so there is no list of places: then the line of its stage says it.
    isOut ? section(`${d.posted ? "" : `<h2>Posted</h2><p>${safe(plainly(c.stage, views))}.</p>`}${posted}${d.packed ? `<p class="does">${howTo(c.slug)}</p>` : ""}`, "posted") : "",
    section(fixPart(d)),
    section(detailsPart(d)),
  ];
  return page(c.title, "Posts", split(`${head(c.title, { right: menu, lead: c.about })}${factsOf(c)}${namedTrack(c)}${seen(d)}`, sections.join(""), "About this post"));
};
