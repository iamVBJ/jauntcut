// How the screen looks. Everything from a file goes through safe(), and no page has a form: the buttons
// copy words, change what is shown, or send what the wizard's pages ask, which app-client.ts does.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Idea } from "./idea-rules";
import { CLIENT, WIZARD_CSS } from "./app-client";
import type { Card, Detail, IdeaList, Picture } from "./app-data";
import { inLanguage } from "./idea-languages";
import { type IdeaKind, KINDS, nameOfKind } from "./kinds";
import { safe } from "./post-page";
import { type Learned, postCount, type standings } from "./result-rules";
import { undatedSays } from "./script-rules";
import type { State } from "./wizard/state";
import { type JobRecord, STEPS, type StepName } from "./wizard/types";
import { jobBox } from "./wizard/ui";

const KIND = { story: "Narrated video", carousel: "Carousel", reel: "Reel from your clips" } as const;
const COUNT = "No One Two Three Four Five Six Seven Eight Nine Ten".split(" ");
const many = (n: number, one: string, more: string) => `${COUNT[n] ?? n} ${n === 1 ? one : more}`;
const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
// A stage as the status list says it, without its file names.
const FILES: Record<string, string> = { "story.ts": "its script", "carousel.ts": "its words", "scenes.tsx": "its scenes", "slides.tsx": "its design", "photos.json": "its photos", "map.json": "its map", "voice.json": "its voice", "sound.json": "its sound", "reel.ts": "its clips", "layout.json": "its layout", "music.json": "its song", "voice.mp3": "its recording" };
export const plainly = (stage: string) => big(stage.replace(/\b(?:topics|public)\/[a-z0-9-]+\/([a-z]+\.[a-z0-9]+)/g, (all, f: string) => FILES[f] ?? all));
const date = (d: string, how: Intl.DateTimeFormatOptions = { day: "numeric", month: "long" }) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { ...how, timeZone: "UTC" });
const link = (url: string, text: string) => (/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${safe(text)}</a>` : safe(text));
const copy = (label: string, words: string, quiet = false) => `<button type="button" class="b${quiet ? " q" : ""}" data-copy="${safe(words)}">${label}</button>`;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--table:#e6ebee;--lit:#f8fafb;--ink:#14232b;--soft:#4d616b;--line:#c6d0d5;--go:#0a5f7a;--fix:#a8321a;color-scheme:light}
body{background:var(--table);color:var(--ink);font:500 16px/1.45 "Avenir Next",system-ui,sans-serif;font-variant-numeric:lining-nums;overflow-wrap:anywhere}
header{display:flex;align-items:center;gap:52px;min-height:68px;padding:0 48px;background:var(--lit)}
.brand{display:flex;align-items:center;gap:10px;color:inherit;text-decoration:none;min-height:44px}header b{font-size:20px;font-weight:700;letter-spacing:-.01em}@media (prefers-reduced-motion:no-preference){.brand svg path{transition:transform .6s cubic-bezier(.2,.8,.2,1)}.brand:hover svg path,.brand:focus-visible svg path{transform:translateX(-6px)}}
header nav{display:flex;gap:28px}header nav a{color:var(--soft);line-height:68px;text-decoration:none}header nav a:hover{color:var(--ink)}header nav [aria-current]{color:var(--ink);font-weight:600;box-shadow:inset 0 -3px var(--ink)}
main{max-width:1440px;margin:0 auto;padding:32px 48px 64px}
h1{font-size:34px;line-height:1.15;font-weight:700;letter-spacing:-.02em;text-wrap:balance}h2{font-size:19px;line-height:1.3;font-weight:700}h3{font-size:15px;font-weight:700;margin-bottom:6px}
section+section{margin-top:44px}section>h1+*{margin-top:20px}.s{font-size:24px}
a{color:var(--go)}.card{display:block;color:inherit;text-decoration:none}.card:hover h2{text-decoration:underline;text-underline-offset:3px}.card::after{content:"";position:absolute;inset:0}.card:focus-visible{outline:none}.card:focus-visible::after{outline:3px solid var(--go);outline-offset:6px}
.soft{color:var(--soft)}.fix{color:var(--fix);font-weight:600}img,video{display:block;max-width:100%}ul,ol{list-style:none}
.b{display:inline-block;font:inherit;font-size:15px;font-weight:600;background:var(--go);color:#fff;border:0;padding:9px 16px;border-radius:7px;cursor:pointer}
.b:hover{background:#084b61}.q{background:none;color:var(--go);box-shadow:inset 0 0 0 1.5px var(--go)}.q:hover{color:#fff}
:focus-visible{outline:3px solid var(--go);outline-offset:3px}
.dates{margin-top:44px}.dates ul{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:0 28px}.dates li{display:flex;gap:18px;padding:11px 0;border-bottom:1px solid var(--line)}.dates b{width:58px;flex:none}.dates h2{margin-bottom:6px}.dates p{margin-top:14px}
.making{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:28px}.m{position:relative;display:flex;gap:16px}.pic{position:relative;flex:none;align-self:start}.pic>:not(.mark){width:92px;height:164px;object-fit:cover;object-position:top}.ready .pic>:not(.mark){width:152px;height:190px}
.words{background:var(--lit);padding:12px 10px;font-size:13px;line-height:1.35;font-weight:600;overflow:hidden}.m h2{font-size:17px;line-height:1.25}.m p{font-size:14px;line-height:1.4;margin-top:4px}.next{position:relative;z-index:1;display:inline-block;padding:4px 0;font-size:15px;font-weight:600}
.pic .mark{position:absolute;left:0;bottom:0;width:auto;height:auto;padding:3px 8px 3px 7px;background:var(--ink);color:#fff;font-size:13px;font-weight:600}.mark::before,.film .play::before{content:"";display:inline-block;border:solid transparent;border-width:.32em 0 .32em .5em;border-left-color:currentColor;margin-right:6px}
.post{display:grid;grid-template:"about pic side" auto "steps pic side" 1fr/minmax(200px,250px) minmax(0,1fr) minmax(280px,380px);gap:0 48px;align-items:start}.about{grid-area:about}.post>section{grid-area:pic;margin:0}.post>.side{grid-area:side}
.steps{grid-area:steps;margin-top:28px}.steps li{position:relative;padding:0 0 22px 30px}.steps li::before{content:"";position:absolute;left:0;top:4px;width:17px;height:17px;border-radius:50%;box-shadow:inset 0 0 0 2px #8fa1aa;background:var(--table);z-index:1}
.steps li:not(:last-child)::after{content:"";position:absolute;left:7.5px;top:12px;bottom:-6px;width:2px;background:var(--line)}
.steps .done::before{background:var(--ink);box-shadow:none}.steps .fix-it::before{background:var(--fix);box-shadow:none}.steps b{display:block;font-weight:600}.steps span{font-size:14px;color:var(--soft)}.steps .fix-it span{color:var(--fix)}
.big{--tall:min(68vh,640px);display:flex;justify-content:center}.post .big{--tall:min(60vh,640px)}.big img{max-height:var(--tall);width:auto;height:auto}.big video{width:min(100%,calc(var(--tall)*.5625));aspect-ratio:9/16;background:var(--ink)}.post .note{margin-top:14px}.big .words{width:360px;height:var(--tall);font-size:26px;padding:40px 30px;line-height:1.3}
.film{display:flex;gap:4px;justify-content:center;flex-wrap:wrap;margin-top:18px}.film button{font:inherit;font-size:14px;background:none;border:0;padding:3px;cursor:pointer;color:var(--soft)}.film img,.film .play{width:52px;margin-bottom:3px}.film .play{display:grid;place-items:center;height:92px;background:var(--ink);color:#fff;font-size:26px}.film .play::before{margin:0 0 0 3px}.film .has{color:var(--fix);font-weight:700}.film [aria-pressed=true]{box-shadow:0 0 0 2.5px var(--ink);color:var(--ink)}
.todo>li{display:flex;gap:14px;padding:12px 0;border-bottom:1px solid var(--line)}.todo button{font:inherit;font-weight:700;color:var(--fix);background:none;border:0;cursor:pointer;min-width:36px;min-height:36px;margin:-6px 0;text-align:left;text-decoration:underline;text-underline-offset:3px;align-self:start}.todo i{font-style:normal;min-width:36px}
.side>*+*{margin-top:14px}.noted{margin:8px 0 28px;padding-top:26px;border-top:1px solid var(--line)}.side h3{margin:26px 0 0}.panel{background:var(--lit);border-radius:9px;padding:16px 18px;white-space:pre-wrap;max-height:240px;overflow:auto;font-size:15px}
.hand{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:clamp(36px,5vw,64px);align-items:start}
.swipe{position:relative;max-width:560px;margin-top:22px}.track{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}.track::-webkit-scrollbar{display:none}.track img{width:100%;flex:none;scroll-snap-align:start}
.swipe .go{position:absolute;top:calc(50% - 32px);width:38px;height:38px;border:0;border-radius:50%;background:#ffffffe6;color:var(--ink);font:700 20px/1 system-ui;cursor:pointer}.go.back{left:10px}.go.on{right:10px}.go[hidden]{display:none}
.dots{display:flex;gap:7px;justify-content:center;margin-top:14px}.dots i{width:8px;height:8px;border-radius:50%;background:#7b8d96}.dots .on{background:var(--ink)}
.do>li{display:grid;grid-template-columns:34px 1fr;gap:12px;padding-bottom:30px}.do>li>b{font-size:24px;line-height:1.05;color:var(--go)}.do>li>div>*+*{margin-top:10px}.alts li{display:flex;gap:14px;align-items:start;justify-content:space-between;padding:10px 0;border-top:1px solid var(--line);font-size:15px}
summary{cursor:pointer;padding:4px 0}.tabs{display:flex;flex-wrap:wrap;gap:0 26px;margin:14px 0 16px}.tabs a{padding:6px 0;color:var(--soft);text-decoration:none}.tabs a:hover{color:var(--ink)}.tabs [aria-current]{color:var(--ink);font-weight:700}
.idea{border-top:1px solid var(--line);padding:17px 24px}.idea summary{list-style:none;display:flex;gap:24px;justify-content:space-between;align-items:center}.idea summary::-webkit-details-marker{display:none}.idea summary::after{content:"";width:9px;height:9px;flex:none;border:solid var(--soft);border-width:0 2px 2px 0;transform:rotate(45deg)}
.idea[open] summary::after{transform:rotate(225deg)}.idea h2{font-size:21px}.idea .soft{font-size:15px}.idea[open]{background:var(--lit);border-color:transparent;border-radius:9px;padding:24px}.idea[open]+.idea{border-color:transparent}
.in{display:grid;grid-template-columns:1fr 1fr;gap:24px 56px;margin-top:20px}.in li{padding:3px 0}.in div>*+h3{margin-top:18px}.in .b{margin-top:10px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:12px 24px 12px 0;border-bottom:1px solid var(--line);vertical-align:top}th{font-size:14px;color:var(--soft);font-weight:600}
code{font:500 14px ui-monospace,monospace}
@media(max-width:1080px){.post{grid-template:"pic about" auto "pic side" auto "pic steps" 1fr/minmax(0,1fr) minmax(0,1fr);column-gap:36px}.post>.side{margin-top:24px}}
@media(max-width:640px){header{padding:0 20px;gap:0 24px}header nav{gap:18px}main{padding:24px 20px 48px}h1{font-size:28px}.in,.hand{grid-template-columns:minmax(0,1fr)}.post{grid-template:"pic" "about" "side" "steps"/minmax(0,1fr)}.about{margin-top:24px}.ready .pic>:not(.mark){width:112px;height:140px}.idea,.idea[open]{padding-inline:12px}}
`;

// Copies words and shows another picture.
const SCRIPT = `
for (const b of document.querySelectorAll("[data-copy]")) b.onclick = async () => {
  const was = b.textContent;
  try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; } catch { b.textContent = "Could not copy"; }
  setTimeout(() => (b.textContent = was), 1600);
};
const main = document.querySelector(".big img"), clip = document.querySelector(".big video"), film = [...document.querySelectorAll(".film button")];
const show = (n) => {
  const f = film.find((x) => x.dataset.n === String(n)), still = f?.querySelector("img");
  if (!f) return;
  if (still) { main.src = still.src; main.alt = "Picture " + n; }
  if (clip) { if (still) clip.pause(); clip.hidden = !!still; main.hidden = !still; }
  for (const x of film) x.setAttribute("aria-pressed", x === f);
  const box = main.closest(".big"), at = box.getBoundingClientRect();
  if (at.bottom < 120 || at.top > innerHeight - 120) box.scrollIntoView({ block: "start" }); // asked for from beside or below it
};
for (const b of document.querySelectorAll("[data-n]")) b.onclick = () => show(b.dataset.n);
for (const s of document.querySelectorAll(".swipe")) {
  const track = s.querySelector(".track"), dots = [...s.querySelectorAll(".dots i")], [back, on] = s.querySelectorAll(".go");
  const at = () => Math.round(track.scrollLeft / track.clientWidth);
  const mark = () => { dots.forEach((d, i) => d.classList.toggle("on", i === at())); back.hidden = at() === 0; on.hidden = at() === dots.length - 1; };
  const go = (by) => track.scrollTo({ left: (at() + by) * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  back.onclick = () => go(-1); on.onclick = () => go(1); track.onscroll = mark; mark();
}
`;

// A strip, cut by a grease-pencil line.
// The logo has one source, brand/mark.svg. The name beside it says what it is.
const LOGO = readFileSync(join(__dirname, "../brand/mark.svg"), "utf8").trim();
const MARK = LOGO.replace('role="img" aria-label="Jauntcut"', 'width="28" height="28" aria-hidden="true"');
const ICON = `data:image/svg+xml,${encodeURIComponent(LOGO)}`;
type Tab = "Posts" | "Ideas" | "Styles" | "Results" | "Settings" | "";
const TABS = [["Posts", "/"], ["Ideas", "/ideas"], ["Styles", "/styles"], ["Results", "/results"], ["Settings", "/settings"]] as const;
// What the server puts in stands before anything from a file, so that a title can't take its place.
export const page = (title: string, on: Tab, body: string, slug?: string) => `<!doctype html><html lang="en" data-tag="@TAG@"><head><meta charset="utf-8"><meta name="jauntcut" content="@SECRET@"><script type="module" nonce="@NONCE@">{${SCRIPT}}{${CLIENT}}</script><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)} – Jauntcut</title><link rel="icon" href="${ICON}"><style>${CSS}${WIZARD_CSS}</style></head><body${slug ? ` data-slug="${safe(slug)}"` : ""}>
<header><a class="brand" href="/">${MARK}<b>Jauntcut</b></a><nav aria-label="Pages">${TABS.map(([name, to]) => `<a href="${to}"${name === on ? ' aria-current="page"' : ""}>${name}</a>`).join("")}</nav></header>
<main>${body}</main></body></html>
`;

// What is being done now, on every page. A job that stands on the page itself is left out.
export const withNow = (html: string, jobs: JobRecord[]) => {
  const away = jobs.filter((j) => !html.includes(`data-job="${j.id}"`));
  return away.length ? html.replace("</header>", () => `</header><aside class="now" aria-label="Being done now">${away.map((j) => `<div>${jobBox(j)}${j.slug ? `<a href="/create/${safe(j.slug)}">See the post</a>` : j.kind === "study" || j.kind === "learn" ? `<a href="/styles/learn/${j.kind === "study" ? "carousel" : "video"}?job=${j.id}">See it</a>` : ""}</div>`).join("")}</aside>`) : html;
};

// ---- the wizard ----
const STEP: Record<StepName, string> = { idea: "Idea", directions: "Directions", words: "Words", look: "Look", voice: "Voice", preview: "Preview", finish: "Finish" };
type Post = { title: string; state: State; idea?: number }; // idea: the one it was started from, if that is known
const wayTo = (at: StepName, post?: Post) => {
  const names = STEPS.filter((s) => !post || s === "idea" || s === "directions" || post.state.steps.includes(s)), here = names.indexOf(at);
  const one = (s: StepName, i: number) => {
    const past = post ? s === "idea" || s === "directions" || (post.state.open.includes(s) && post.state.steps.indexOf(s) < post.state.steps.indexOf(post.state.at)) : i < here;
    const first = post?.idea === undefined ? undefined : s === "idea" ? `/create?post=${post.state.slug}` : s === "directions" ? `/create/directions/${post.idea}?post=${post.state.slug}` : undefined;
    const to = post ? first ?? (post.state.open.includes(s) ? `/create/${post.state.slug}/${s}` : undefined) : s === "idea" ? "/create" : undefined;
    const said = s === at ? "" : past ? ", done" : post?.state.open.includes(s) ? "" : ", not open yet";
    return `<li class="${past ? "done" : ""}"${s === at ? ' aria-current="step"' : ""}>${to && s !== at ? `<a href="${to}">${STEP[s]}</a>` : `<span>${STEP[s]}</span>`}<span class="hid">${said}</span></li>`;
  };
  return `<nav aria-label="Steps"><ol class="way">${names.map(one).join("")}</ol></nav>`;
};
export const wizardPage = (at: StepName, { title, body }: { title: string; body: string }, post?: Post) =>
  page(post ? `${STEP[at]}: ${post.title}` : title, "Posts", `<div class="step-top"><p class="of soft">${post ? `<a href="/post/${post.state.slug}">${title === post.title ? "See where it stands" : safe(post.title)}</a>` : "A new post"}</p>${wayTo(at, post)}</div><div class="step">${/<h1[\s>]/.test(body) ? "" : `<h1>${safe(title)}</h1>`}${body}</div>`, post?.state.slug);
export const stylesPage = ({ title, body }: { title: string; body: string }) => page(title, "Styles", `<h1>${safe(title)}</h1><div class="step">${body}</div>`);
// Those with what was learned from posts, or on the way to it.
export const learnPage = ({ title, body }: { title: string; body: string }) => page(title, "Styles", `<h1>${safe(title)}</h1><div class="step study">${body}</div>`);
export const settingsPage = ({ title, body }: { title: string; body: string }) => page(title, "Settings", `<h1>${safe(title)}</h1><div style="height:28px"></div>${body}`);

// With the time it was made: a browser then asks again for one that was made again, and the page counts as changed.
const pictureAt = (c: Card, p: Picture) => `/picture/${c.slug}/${p.n}?${Math.round(p.made)}`;
const videoAt = (c: Card) => `/video/${c.slug}?${Math.round(c.video ?? 0)}`;
const player = (c: Card) => `<video src="${videoAt(c)}" controls playsinline preload="metadata"></video>`;
const face = (c: Card) => {
  const video = c.video !== undefined;
  return `<div class="pic">${c.pictures.length ? `<img src="${pictureAt(c, c.pictures[0])}" alt="" loading="lazy">` : video ? `<video src="${videoAt(c)}" preload="metadata" muted></video>` : `<div class="words">${safe(c.words || c.title)}</div>`}${video ? '<span class="mark">Video</span>' : ""}</div>`;
};
const sort = (c: Card) => [c.kind ? KIND[c.kind] : "No kind yet", ...(c.kind === "carousel" && c.pictures.length ? [`${c.pictures.length} slides`] : []), ...(c.look ? [{ photos: "with photos", drawn: "drawn", both: "photos and drawings" }[c.look]] : [])].join(", ");
// Two posts can have one title. Where their kind and look don't tell them apart, their length does, or else their folder.
const apart = (c: Card, all: Card[]) => {
  const like = all.filter((o) => o !== c && o.title === c.title && sort(o) === sort(c));
  if (!like.length) return "";
  return `<br>${c.count && like.every((o) => o.count !== c.count) ? `${c.count} ${c.kind === "story" ? "lines" : "slides"}` : `Folder: ${c.slug}`}`;
};
// What to do next, in words, and where that is done. The wizard opens at the same step by itself.
const nextFor = (c: Card): { says: string; to: string } | undefined => {
  const post = `/post/${c.slug}`;
  if (c.phase === "out") return undefined;
  if (c.phase === "unread") return { says: "see what is wrong", to: post };
  if (c.phase === "ready") return { says: /^packed/.test(c.stage) ? "post it" : "have it packed", to: post };
  if (!c.todo) return { says: "see what it needs", to: post };
  const wrong = [c.stage, ...c.notes].some((s) => /^\d+ problems? in the (script|words)/.test(s));
  return { says: { words: !c.count ? "write the words" : wrong ? "put the words right" : "check the words", photos: "choose the photos", look: "choose the look", voice: "record or check the voice", files: "make the files" }[c.todo], to: `/create/${c.slug}` };
};

export const postsPage = (all: Card[], given: IdeaList | { why: string } | undefined, filed: string[], today: string) => {
  const ideas = given && "ideas" in given ? given : undefined, why = given && "why" in given ? given.why : undefined;
  const of = (phase: Card["phase"]) => all.filter((c) => c.phase === phase);
  const ready = of("ready"), making = of("making"), out = of("out"), unread = of("unread");
  const soon = (ideas?.ideas ?? []).map((i) => i.idea).filter((i) => i.now.date && i.now.date >= today && i.decision !== "no" && !i.topic && !all.some((c) => c.title === i.title)).sort((a, b) => a.now.date!.localeCompare(b.now.date!));
  // All of a card leads to the post, and the line at its end to what comes next.
  const small = (c: Card) => {
    const next = nextFor(c);
    return `<article class="m">${face(c)}<div><a class="card" href="/post/${c.slug}"><h2>${safe(c.title)}</h2></a><p class="soft">${sort(c)}${apart(c, all)}</p>${c.phase === "ready" ? "" : `<p${c.phase === "unread" ? ' class="fix"' : ""}>${safe(plainly(c.stage))}</p>`}${next ? `<a class="next" href="${next.to}">Next: ${next.says}</a>` : ""}</div></article>`;
  };
  const row = (title: string, cards: Card[]) => (cards.length ? `<section><h1 class="s">${title}</h1><div class="making">${cards.map(small).join("")}</div></section>` : "");
  const dates = why !== undefined ? `<aside class="dates"><h2>Dates coming up</h2><p class="fix">${safe(why)}</p></aside>` : soon.length ? `<aside class="dates"><h2>Dates coming up</h2><ul>${soon.slice(0, 5).map((i) => `<li><b>${date(i.now.date!, { day: "numeric", month: "short" })}</b><span>${safe(i.title)}</span></li>`).join("")}</ul><p><a href="/ideas">See all ${ideas!.ideas.length} ideas</a></p></aside>` : "";
  const first = `<section><div class="top"><h1>${all.length ? `${many(ready.length, "post is", "posts are")} ready to go out` : "No posts yet"}</h1><a class="b" href="/create">Create post</a></div>${ready.length ? `<div class="making ready">${ready.map(small).join("")}</div>` : `<p class="soft">${all.length ? "What is being made is below." : "Create post takes you from an idea to a folder ready to post."}</p>`}</section>`;
  return page("Posts", "Posts", `${first}
${row(`${COUNT[unread.length] ?? unread.length} can’t be read`, unread)}${row(many(making.length, "is being made", "are being made"), making)}${row(many(out.length, "is out", "are out"), out)}${dates}
${filed.length ? `<section><h1 class="s">Filed away</h1><p class="soft">${filed.map(safe).join(", ")}</p></section>` : ""}`);
};

// What to paste to an assistant, so that it can go on from here. It asks before what costs money, or heats the Mac.
export const requestFor = ({ card, fixes }: Detail) => [
  `Go on with the post "${card.title}" in topics/${card.slug}.`, `Where it stands: ${card.stage}.`,
  ...(fixes.length ? ["To fix:", ...fixes.map((f) => `- ${f.about}${f.at ? ` ${f.at}` : ""}: ${f.text}`)] : []),
  ...card.notes.map((n) => `Note: ${n}.`), ...(card.next ? [`Next: ${card.next}`] : []),
  "Ask me before you record a voice, render a video or post anything.",
].join("\n");

// The wizard makes narrated videos and carousels. A reel is made from your own clips, with the commands.
const inWizard = (c: Card) => c.kind === "story" || c.kind === "carousel";
const stepList = (d: Detail) => `<ol class="steps">${d.steps.map((s) => `<li class="${s.state === "fix" ? "fix-it" : s.state}"><b>${s.name}</b><span>${safe(s.says)}</span></li>`).join("")}</ol>`;

const handPage = (d: Detail, posted: string) => {
  const { card: c } = d, h = d.hand!, slides = c.kind === "carousel", n = c.pictures.length;
  const steps: [string, string][] = [
    h.packed
      ? [slides ? "Send the slides to your phone" : "Send the video to your phone", `<p class="soft">They are in <code>out/packs/${c.slug}</code>, ${slides ? "already in order" : "ready to upload"}.</p>${copy("Copy the folder’s name", `out/packs/${c.slug}`, true)}`]
      : ["Have it packed", `<p class="soft">That puts the files, the words and the steps in one folder.</p>${copy("Copy as a request", `Pack the post "${c.title}" for posting by hand: npm run pack ${c.slug}`)}`],
    [slides ? "Pick them all in Instagram, then paste the caption" : "Choose it in the app, then paste the caption", `<div class="panel">${safe(h.caption)}</div>${copy("Copy the caption", h.caption)}`],
    ...(h.title ? [["For YouTube, paste the title", `<p>${safe(h.title)}</p>${copy("Copy the title", h.title, true)}`] as [string, string]] : []),
    ...(h.alts.length ? [["Add what each slide shows", `<p class="soft">For people who can’t see it. One text for each slide.</p><details><summary>Show the ${h.alts.length} texts</summary><ol class="alts">${h.alts.map((a, i) => `<li><span>${i + 1}. ${safe(a)}</span>${copy("Copy", a, true)}</li>`).join("")}</ol></details>`] as [string, string]] : []),
    ["A week later, note how it did", `<p class="soft">Put in the account, the numbers the app shows, and the day it went out.</p>${copy("Copy the command", `npm run results ${c.slug} <account> views=<views> saves=<saves> posted=<day>`, true)}`],
  ];
  const film = n
    ? `<div class="swipe"><div class="track" tabindex="0" aria-label="The slides, in order">${c.pictures.map((p) => `<img src="${pictureAt(c, p)}" alt="${safe(h.alts[p.n - 1] ?? `Picture ${p.n}`)}">`).join("")}</div><button type="button" class="go back" aria-label="The one before">‹</button><button type="button" class="go on" aria-label="The next one">›</button><div class="dots">${c.pictures.map(() => "<i></i>").join("")}</div></div>`
    : "";
  return page(c.title, "Posts", `<div class="hand"><div><p class="soft">${sort(c)}${h.freshUntil ? `. Its facts count as fresh until ${date(h.freshUntil)}` : ""}${h.undated ? `. ${undatedSays(h.undated)}` : ""}</p><h1>${safe(c.title)}</h1>${d.video && !slides ? `<div class="big" style="margin-top:22px">${player(c)}</div>` : film}</div>
<div><ol class="do">${steps.map(([title, body], i) => `<li><b>${i + 1}</b><div><h2>${title}</h2>${body}</div></li>`).join("")}</ol>${posted ? `<section class="side noted">${posted}</section>` : ""}${h.packed ? `<p><a href="/steps/${c.slug}" target="_blank">Every step in full, app by app</a></p>` : ""}${notes(c)}${inWizard(c) ? `<p><a class="b q" href="/create/${c.slug}">Change this post</a></p>` : ""}</div></div>`);
};
// `inSteps`: the steps beside them say some already.
const notes = (c: Card, inSteps = false) => c.notes.filter((n) => !inSteps || !/^(no caption yet|\d+ problems? in the script)/.test(n)).map((n) => `<p class="soft">${safe(big(n))}</p>`).join("");

// `posted`: where it was noted as posted, and the button for that. Empty until it is packed.
export const detailPage = (d: Detail, posted = "") => {
  const { card: c, fixes } = d;
  if (d.hand) return handPage(d, posted);
  const wrong = new Set(fixes.map((f) => f.at)), n = c.pictures.length;
  const drawn = (at?: number) => c.pictures.find((p) => p.n === at), start = fixes.map((f) => drawn(f.at)).find((p) => p) ?? c.pictures[0];
  // The video comes first where there is one, and the pictures are under it to choose from.
  const film = n > (d.video ? 0 : 1) ? `<div class="film">${d.video ? '<button type="button" data-n="video" aria-pressed="true"><span class="play"></span>Video</button>' : ""}${c.pictures.map((p) => `<button type="button" data-n="${p.n}" aria-pressed="${!d.video && p === start}"${wrong.has(p.n) ? ' class="has"' : ""}><img src="${pictureAt(c, p)}" alt="" loading="lazy">${p.n}</button>`).join("")}</div>` : "";
  const old = c.older.length ? `<p class="note warn"><b>This video is from before the last changes.</b> ${safe(plainly(`${c.older.join(" and ")} changed after it was made`))}.</p>` : "";
  const shown = d.video || n ? `<div class="big">${d.video ? player(c) : ""}${n ? `<img src="${pictureAt(c, start)}" alt="Picture ${start.n}"${d.video ? " hidden" : ""}>` : ""}</div>${old}${film}` : `<div class="big"><div class="words">${safe(c.words || c.title)}</div></div>`;
  const list = (about: string) => {
    const some = fixes.filter((f) => f.about === about);
    return some.length ? `<h3>${about}</h3><ul class="todo">${some.map((f) => `<li>${drawn(f.at) ? `<button type="button" data-n="${f.at}" aria-label="Show picture ${f.at}">${f.at}</button>` : `<i>${f.at ?? ""}</i>`}<span>${safe(big(f.at ? f.text.replace(/^(line|slide) \d+:? /, "") : f.text))}</span></li>`).join("")}</ul>` : "";
  };
  return page(c.title, "Posts", `<div class="post"><div class="about"><p class="soft">${sort(c)}</p><h1 class="s">${safe(c.title)}</h1></div><section>${shown}</section>
<div class="side"><h2>${fixes.length ? `${fixes.length} thing${fixes.length === 1 ? "" : "s"} to fix` : "Where it stands"}</h2><p${c.phase === "unread" ? ' class="fix"' : ""}>${safe(plainly(c.stage))}.</p>${list("Pictures")}${list("Slides")}${list("Words")}${notes(c, true)}
${inWizard(c) && c.phase === "making" ? `<p><a class="b" href="/create/${c.slug}">${big(nextFor(c)!.says)}</a></p>` : inWizard(c) && c.phase === "out" ? `<p><a class="b q" href="/create/${c.slug}">Change this post</a></p>` : ""}${c.phase === "out" ? "" : `<p>${copy("Copy as a request", requestFor(d), c.kind === "story" || c.kind === "carousel")}</p><p class="soft">Paste it to your assistant. It fixes the files, and this page follows.</p>`}${c.phase === "out" ? posted : ""}</div>${stepList(d)}</div>`);
};

// ---- ideas ----
const kindOf = (i: Idea): IdeaKind => i.kind ?? "story";
export const ideasPage = (l: IdeaList | undefined, kind?: string) => {
  if (!l) return page("Ideas", "Ideas", `<h1>No ideas yet</h1><p class="soft" style="margin:12px 0 18px">Your assistant finds them: it reads what people look up and search for, and writes you a list to pick from.</p>${copy("Copy as a request", "Find me new ideas for posts: npm run ideas, then write the shortlist and check it.")}`);
  const there = KINDS.filter((k) => l.ideas.some((i) => kindOf(i.idea) === k)), on = there.find((k) => k === kind), shown = l.ideas.filter((i) => !on || kindOf(i.idea) === on);
  const at = (k?: string) => safe(`/ideas?list=${l.date}${k ? `&kind=${k}` : ""}`);
  const one = ({ number, idea: i }: IdeaList["ideas"][number], open: boolean) => {
    const format = "format" in i && i.format === "carousel" ? "carousel" : "story";
    const state = i.topic ? `Made into ${i.topic}. ` : i.decision === "picked" ? "Picked. " : i.decision === "later" ? "Kept for later. " : i.decision === "no" ? "Turned down. " : "";
    return `<details class="idea"${open ? " open" : ""}><summary><div><h2${i.language ? ` lang="${safe(i.language)}"` : ""}>${safe(i.hook)}</h2><p class="soft">${state ? `<b>${safe(state)}</b>` : ""}${safe(big(nameOfKind(kindOf(i))))}${i.language ? safe(`,${inLanguage(i.language)}`) : ""}: ${safe(i.title)}. ${i.now.date ? `Post by ${date(i.now.date)}. ` : ""}${safe(big(i.now.why))}</p></div></summary>
<div class="in"><div><h3>What viewers will ask</h3><ul>${i.questions.map((q) => `<li>${safe(q)}</li>`).join("")}</ul></div><div><h3>${"gives" in i ? "What it gives them" : "What they don’t expect"}</h3><p>${safe("gives" in i ? i.gives : i.turn)}</p><h3>Where it comes from</h3><ul>${i.sources.map((s) => `<li>${link(s.url, s.claim)}</li>`).join("")}</ul>
${l.newest && !i.topic ? copy("Copy as a request", `Start a post from idea ${number}, "${i.title}", as a ${format === "carousel" ? "carousel" : "narrated video"}: npm run ideas -- start ${number} <name> ${format}. Choose a short name for it, and show me the words before you design anything.`) : ""}</div></div></details>`;
  };
  return page("Ideas", "Ideas", `<div class="top"><h1>${l.ideas.length} idea${l.ideas.length === 1 ? "" : "s"} from ${date(l.date)}</h1><a class="b" href="/create">Pick one to make</a></div><div class="tabs"><a href="${at()}"${on ? "" : ' aria-current="true"'}>All ${l.ideas.length}</a>${there.map((k) => `<a href="${at(k)}"${k === on ? ' aria-current="true"' : ""}>${safe(big(nameOfKind(k)))} ${l.ideas.filter((i) => kindOf(i.idea) === k).length}</a>`).join("")}</div>
${shown.map((i, n) => one(i, n === 0)).join("")}
${l.dates.length > 1 ? `<section><h2>Other lists</h2><p>${l.dates.filter((d) => d !== l.date).map((d) => `<a href="/ideas?list=${d}">${date(d, { day: "numeric", month: "long", year: "numeric" })}</a>`).join(", ")}</p></section>` : ""}`);
};

// ---- results ----
export const resultsPage = ({ posts, left }: ReturnType<typeof standings>, learned: Learned[]) => {
  if (!posts.length && !left.length) return page("Results", "Results", `<h1>No results yet</h1><p class="soft" style="margin:12px 0 18px">A week after a post went out, note the views the app shows. After four posts on an account, this page says which did better than usual.</p>${copy("Copy the command", "npm run results <post> <account> views=<views> saves=<saves> posted=<day>", true)}`);
  return page("Results", "Results", `<section><h1>How your posts did</h1>${posts.length ? `<table><tr><th>Against your usual</th><th>Post</th><th>Views</th></tr>${posts.map((p) => `<tr><td><b>${p.times.toFixed(1)} times</b></td><td>${safe(p.post)}<br><span class="soft">${safe(big(nameOfKind(p.kind as IdeaKind)))}, ${safe(p.format)}</span></td><td>${p.readings.map((r) => `${r.views.toLocaleString("en-US")} on ${safe(r.where)}`).join("<br>")}</td></tr>`).join("")}</table>` : '<p class="soft">Not enough to compare yet.</p>'}</section>
${learned.length ? `<section><h2>What they say about each kind of idea</h2><ul class="todo">${learned.map((k) => `<li><span><b>${safe(big(nameOfKind(k.name as IdeaKind)))}</b>, ${postCount(k.posts)}: ${safe(k.why)}</span></li>`).join("")}</ul></section>` : ""}
${left.length ? `<section><h2>Not counted</h2><ul class="todo">${left.map((x) => `<li><span>${safe(x)}</span></li>`).join("")}</ul></section>` : ""}`);
};
export const sorryPage = (title: string, why: string) => page(title, "", `<h1>${safe(title)}</h1><p class="soft" style="margin-top:12px">${safe(why)}</p>`);
