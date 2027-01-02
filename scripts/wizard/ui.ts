// The pieces the wizard's pages are built from. What each does in the browser is in app-client.ts. A page
// holds no script and no onclick: it says what it wants in data-… and the helpers below write those.
//
// Sending
//   act()        a button that does "<step>/<action>". It sends what it was given and every named field in the
//                nearest group(). It can't be pressed twice, an error stands beside it, and what was typed stays.
//   group()      the fields a button in it sends. Give it a `key` ("line-4") where the page has the same fields
//                more than once: what is typed and not sent yet comes back to the group with that key. Fields in a
//                group inside it are that group's own. Enter in a field presses the button beside it in the same
//                class="pair", else the group's main button, else its first one without a question. In a filterBox() it presses nothing.
//   field(), choose(), pull(), tick()   what can be filled in. All of a group's ticks with one name arrive as a list.
//   A password is never kept in the browser. Everything else typed and not sent survives loading the page again.
// Showing
//   jobBox()     a job: its lines, Stop, Continue. The page loads again when it is done. What follows DETAILS in why it
//                ended stands behind "Show details".
//   filterBox()  a search field that narrows the list with that id while you type. Each child of the list is
//                searched by its data-find, or by its words. In the page around it, [data-typed-only] is shown only while
//                something is typed, [data-typed] holds what was typed, [data-none] is shown when nothing fits.
//                With `name` it is also a field, so that act("Find ideas on this topic", …) in the same group sends it.
//   only()       buttons that narrow the same list to the children with that data-tag (several, with spaces). They work with filterBox().
//   picks()      a list of which one is chosen, and panels() the part beside it that shows the chosen one's. Same `name`
//                and `key`s in both. `row`: small pictures in a row, as under a big one. Up and down keys go through it,
//                and the chosen one is still chosen after loading again. The list's id is "<name>-list", for filterBox().
//   swap()       a button that puts another picture in the <img id="into">.
//   sound()      a player. Nothing is fetched until it is pressed.
//   until()      a moment, shown in the time of whoever looks.
//   more()       something to open. "Edit the text" in the preview is open for every line once it was opened for one.
//   moreMenu()   the button with three dots and its menu. A press outside or Escape closes it. What deletes stands last, in red.
//   segments()   one of a few, side by side: links, or with `name` a choice that is sent with its group.
//   toggle()     a switch that saves at once and says so. It is on its own: it is not sent with the fields around it.
//   sideMenu()   the dark menu at the left. An item leads somewhere (`to`), or narrows the list on the page (`pick`), as only() does.
// Placing
//   head()       the page's own heading, with what stands at its right. split() the white work area and the pale pane beside it,
//   sided()      the side menu and what it opens, bottomBar() what is left to do and its button, always in sight. Each of these
//                three is the outermost thing on its page, so that its ground reaches the edge of the window.
//   facts()      small facts beside one another, each with an icon. tag() a small coloured label, kindTag() that of a kind of idea.
//   empty()      where there is nothing yet: what will be here, and the button that starts it.
// Ranks of a button (`look`): "main" green, one on a page; "tint" pale, the others (as `quiet`); "text" words alone, for what is rarely
// needed; "plain" a row in a menu. A name in `icon` puts that drawing before the words (look/icons.ts).
// Looks: class="two" (a list, and beside it what belongs to the chosen one), "acts" (buttons side by side), "rows" (a list with
// lines between), "panel" (a light box), "soft", "fix" (red words), "big" (one large picture), "grid" (pictures to choose from).
import { ASSISTANT, DETAILS } from "../assistant";
import { type IdeaKind, isKind, nameOfKind } from "../kinds";
import { icon as drawing, type IconName } from "../look/icons";
import { safe } from "../post-page";
import type { JobRecord } from "./types";

export { safe };
const attr = (o: object) => safe(JSON.stringify(o));
const flag = (name: string, on: unknown) => (on ? ` ${name}` : "");
// `ask`: a question to say yes to first, for what costs credits, is heavy or undoes an approval. Its yes says `label` again.
// `off`: why it can't be pressed. It is shown with the button, and read out with it.
// `about`: what it is for, where several buttons on a page have one label ("Slide 3"). Only for who can't see the page.
// `bad`: the yes to its question is red, for what is deleted or lost. `no`: what the other button in the question says.
export type Rank = "main" | "tint" | "text" | "plain";
const RANK: Record<Rank, string> = { main: "b", tint: "b q", text: "b q text", plain: "b q plain" }; // q: not the one Enter presses
// The button to the next step has the same name on every step, and its arrow (.fwd) stands after the word.
export const NEXT = "Next";
const inside = (label: string, icon?: IconName) => (icon ? `${icon === "next" ? drawing(icon).replace('class="i"', 'class="i fwd"') : drawing(icon)}<span>${safe(label)}</span>` : safe(label));
// `words`: what its question asks for, filled in already. What is typed there is sent with the button. `yes`: what stands on the button of the
// question, where that is not its own label.
export type Word = { name: string; label: string; value: string; most: number; rows?: number; hint?: string };
type Act = { words?: Word[]; yes?: string; quiet?: boolean; look?: Rank; icon?: IconName; ask?: string; off?: string; about?: string; bad?: boolean; no?: string };
export const act = (label: string, does: string, given: Record<string, unknown> = {}, { quiet = false, look = quiet ? "tint" : "main", icon, ask, off, about, bad, no, yes, words }: Act = {}) => {
  const why = `why-${does}-${JSON.stringify(given)}`.replace(/[^\w-]+/g, "-"); // from what it does: a page made again is the same page
  return `<span class="act"><button type="button" class="${RANK[look]}" data-do="${safe(does)}" data-with="${attr(given)}"${about ? ` aria-label="${safe(`${label}: ${about}`)}"` : ""}${ask ? ` data-ask="${safe(ask)}"` : ""}${flag("data-bad", bad)}${no ? ` data-no="${safe(no)}"` : ""}${yes ? ` data-yes="${safe(yes)}"` : ""}${words ? ` data-words="${attr(words)}"` : ""}${off ? ` disabled aria-describedby="${safe(why)}"` : ""}>${inside(label, icon)}</button>${off ? `<small id="${safe(why)}">${safe(off)}</small>` : ""}</span>`;
};
// A link that looks like a button. Only to a page of ours: link() leads to other websites.
export const toLink = (to: string, label: string, { look = "main", icon, about }: { look?: Rank; icon?: IconName; about?: string } = {}) => {
  if (!/^[/?#](?![/\\])/.test(to)) throw new Error(`"${to}" leads away from Jauntcut`);
  return `<a class="${RANK[look]}" href="${safe(to)}"${about ? ` aria-label="${safe(`${label}: ${about}`)}"` : ""}>${inside(label, icon)}</a>`;
};
// `about`: what it belongs to, said to who can't see the page.
// `shows`: the id of a part of this page that is hidden until then (client-ideas.ts).
type InMenu = { label: string; icon?: IconName; bad?: boolean } & ({ to: string } | { shows: string } | ({ does: string; given?: Record<string, unknown>; ask?: string; no?: string; yes?: string; words?: Word[]; off?: string }));
export const moreMenu = (about: string, items: (InMenu | false | undefined)[]) => {
  const there = items.filter((i) => !!i), all = [...there.filter((i) => !i.bad), ...there.filter((i) => i.bad)];
  return all.length ? `<details class="menu" data-menu><summary aria-label="${safe(`More for ${about}`)}" title="More">${drawing("more")}</summary><div class="pop">${all.map((i) => ("to" in i ? toLink(i.to, i.label, { look: "plain", icon: i.icon }) : "shows" in i ? `<button type="button" class="${RANK.plain}" data-shows="${safe(i.shows)}">${inside(i.label, i.icon)}</button>` : act(i.label, i.does, i.given, { look: "plain", icon: i.icon, bad: i.bad, ask: i.ask, no: i.no, yes: i.yes, words: i.words, off: i.off }))).join("")}</div></details>` : "";
};
export const group = (html: string, key?: string) => `<div data-group${key === undefined ? "" : `="${safe(key)}"`}>${html}</div>`;
export const field = (name: string, label: string, { value = "", rows, hint, type = "text", list, lang }: { value?: string; rows?: number; hint?: string; type?: "text" | "date" | "password"; list?: string[]; lang?: string } = {}) => {
  const more = `${hint ? ` placeholder="${safe(hint)}"` : ""}${lang ? ` lang="${safe(lang)}"` : ""}`, id = list && `list-${name}`;
  return `<label class="field"><span>${safe(label)}</span>${rows ? `<textarea name="${safe(name)}" rows="${rows}"${more}>${value.startsWith("\n") ? "\n" : ""}${safe(value)}</textarea>` : `<input name="${safe(name)}" type="${type}" value="${safe(value)}"${more}${id ? ` list="${safe(id)}"` : ""} autocomplete="${type === "password" ? "new-password" : "off"}"${type === "password" ? ' spellcheck="false"' : ""}>`}${list ? `<datalist id="${safe(id!)}">${list.map((l) => `<option value="${safe(l)}">`).join("")}</datalist>` : ""}</label>`;
};
type Option = { value: string; label: string; note?: string; off?: string; icon?: IconName };
const option = (type: "radio" | "checkbox", name: string, o: Option, on: boolean) =>
  `<label${o.off ? ' class="off"' : ""}><input type="${type}" name="${safe(name)}" value="${safe(o.value)}"${flag("checked", on)}${flag("disabled", o.off)}>${o.icon ? drawing(o.icon) : ""}<span><b>${safe(o.label)}</b>${o.note || o.off ? `<small>${safe(o.off ?? o.note!)}</small>` : ""}</span></label>`;
// One of several. `label` says what is chosen, for who can't see the page.
export const choose = (name: string, options: Option[], value?: string, label?: string) =>
  `<fieldset class="choose">${label ? `<legend>${safe(label)}</legend>` : ""}${options.map((o) => option("radio", name, o, o.value === value)).join("")}</fieldset>`;
// One of many, where cards for all of them would fill the page. Nothing is chosen until somebody does.
export const pull = (name: string, label: string, options: Option[], value?: string) =>
  `<label class="field"><span>${safe(label)}</span><select name="${safe(name)}">${value === undefined ? '<option value="">Choose one</option>' : ""}${options.map((o) => `<option value="${safe(o.value)}"${flag("selected", o.value === value)}>${safe(o.label)}</option>`).join("")}</select></label>`;
// Any of several. The button sends `name` as a list of the ticked ones, also when that is none.
export const tick = (name: string, options: Option[], values: string[] = [], label?: string) =>
  `<fieldset class="choose ticks" data-list="${safe(name)}">${label ? `<legend>${safe(label)}</legend>` : ""}${options.map((o) => option("checkbox", name, o, values.includes(o.value))).join("")}</fieldset>`;
type Segment = { label: string; icon?: IconName; count?: number; on?: boolean } & ({ to: string } | { value: string });
export const segments = (label: string, items: Segment[], { name }: { name?: string } = {}) => {
  const words = (s: Segment) => `${s.icon ? drawing(s.icon) : ""}<span>${safe(s.label)}</span>${s.count === undefined ? "" : `<span class="n">${s.count}</span>`}`;
  if (items.every((s) => "to" in s)) return `<nav class="seg" aria-label="${safe(label)}">${items.map((s) => `<a href="${safe(s.to)}"${s.on ? ' aria-current="true"' : ""}>${words(s)}</a>`).join("")}</nav>`;
  if (!name) throw new Error(`"${label}" needs a name to be sent under`);
  return `<fieldset class="seg"><legend class="hid">${safe(label)}</legend>${items.map((s) => `<label><input type="radio" class="hid" name="${safe(name)}" value="${safe("value" in s ? s.value : s.to)}"${flag("checked", s.on)}>${words(s)}</label>`).join("")}</fieldset>`;
};
// Its action is sent `given` and, under `name`, true or false.
export const toggle = (name: string, label: string, on: boolean, does: string, given: Record<string, unknown> = {}, { note }: { note?: string } = {}) =>
  `<div class="act switch"><label class="toggle"><span><b>${safe(label)}</b>${note ? `<small>${safe(note)}</small>` : ""}</span><input type="checkbox" role="switch" class="sw"${flag("checked", on)} data-switch="${safe(does)}" data-name="${safe(name)}" data-with="${attr(given)}"></label></div>`;
export const link = (url: string, label: string) => (/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${safe(label)}</a>` : safe(label));

// Once on a page, at its main start button, and only where the time is not said already.
export const workNote = () => `<p class="soft">${safe(ASSISTANT.name)} does this in the background. It takes some minutes and uses your ${safe(ASSISTANT.name)} plan. You can go on working.</p>`;

// A job on a page. The page follows it by itself, and loads again when it is done. Without the script it still says how it stood.
export const jobBox = (j: JobRecord) =>
  `<div class="job" data-job="${j.id}" data-state="${j.state}"><p class="what"><b>${safe(j.what)}</b></p><p class="last" role="status">${safe(j.why?.split(DETAILS)[0] ?? j.said.at(-1) ?? "")}</p></div>`;
export const until = (iso: string) => `<time datetime="${safe(iso)}" data-local>${safe(iso.slice(0, 16).replace("T", " "))} UTC</time>`;
export const note = (html: string, kind: "plain" | "warn" | "wrong" = "plain") => `<p class="note ${kind}">${html}</p>`;
export const more = (label: string, html: string, open = false) => `<details class="more"${flag("open", open)}><summary>${safe(label)}</summary>${html}</details>`;

export const filterBox = (list: string, label: string, { name, hint, value = "" }: { name?: string; hint?: string; value?: string } = {}) =>
  `<label class="field find"><span>${safe(label)}</span><input type="search" data-filter="${safe(list)}"${name ? ` name="${safe(name)}"` : ""} value="${safe(value)}"${hint ? ` placeholder="${safe(hint)}"` : ""} autocomplete="off"></label>`;
type Only = { tag: string; label: string; icon?: IconName; count?: number };
// `key`: the choice is kept in the address too, as ?key=, and the server says which is `chosen` from there. `count`: of all together.
export const only = (list: string, tags: Only[], all = "All", { key, chosen = "", count }: { key?: string; chosen?: string; count?: number } = {}) =>
  `<div class="only seg" role="group" aria-label="Show">${[{ tag: "", label: all, count } as Only, ...tags].map((t) => `<button type="button" data-only="${safe(list)}" data-of="${safe(t.tag)}"${key ? ` data-key="${safe(key)}"` : ""} aria-pressed="${t.tag === chosen}">${t.icon ? drawing(t.icon) : ""}${safe(t.label)}${t.count === undefined ? "" : ` <span class="n">${t.count}</span>`}</button>`).join("")}</div>`;

type Pick = { key: string | number; html: string; bad?: boolean; label?: string }; // label: what a small picture is, for who can't see it
const panelId = (name: string, key: string | number) => safe(`${name}-${key}`);
// `key`: the choice is kept in the address too, as ?key=, and the server chooses from there.
export const picks = (name: string, items: Pick[], chosen?: string | number, { row = false, key }: { row?: boolean; key?: string } = {}) =>
  `<div class="${row ? "film" : "picks"}" id="${safe(name)}-list" data-picks="${safe(name)}">${items.map((p, i) => `<button type="button" data-pick="${panelId(name, p.key)}"${key ? ` data-key="${safe(key)}" data-of="${safe(String(p.key))}"` : ""} aria-controls="${panelId(name, p.key)}" aria-pressed="${chosen === undefined ? i === 0 : p.key === chosen}"${p.bad ? ' class="has"' : ""}${p.label ? ` aria-label="${safe(p.label)}"` : ""}>${p.html}</button>`).join("")}</div>`;
export const panels = (name: string, items: { key: string | number; html: string }[], chosen?: string | number) =>
  `<div data-panels="${safe(name)}">${items.map((p, i) => `<div id="${panelId(name, p.key)}" data-panel${flag("hidden", chosen === undefined ? i !== 0 : p.key !== chosen)}>${p.html}</div>`).join("")}</div>`;
export const swap = (into: string, src: string, alt: string, html: string, on = false) => `<button type="button" class="swap" data-into="${safe(into)}" data-src="${safe(src)}" data-alt="${safe(alt)}" aria-pressed="${on}">${html}</button>`;
// `ready`: its length is shown before it is played. For one recording on a page, not for a list of voices.
export const sound = (src: string, label: string, ready = false) => `<audio controls preload="${ready ? "metadata" : "none"}" src="${safe(src)}" aria-label="${safe(label)}"></audio>`;

// ---- how a page is laid out ----
export const facts = (all: ({ icon?: IconName; text: string } | false | undefined)[]) => {
  const there = all.filter((f) => !!f);
  return there.length ? `<ul class="facts">${there.map((f) => `<li>${f.icon ? drawing(f.icon, "s") : ""}<span>${safe(f.text)}</span></li>`).join("")}</ul>` : "";
};
export type Tone = IdeaKind | "green" | "yellow" | "red" | "grey";
export const tag = (text: string, tone: Tone, icon?: IconName) => `<span class="tag ${tone}">${icon ? drawing(icon, "s") : ""}${safe(text)}</span>`;
export const KIND_ICON: Record<IdeaKind, IconName> = { story: "history", seasonal: "sun", offbeat: "compass", trip: "route", tip: "bag", whatif: "question", space: "planet", how: "gear", fact: "info", farming: "plant", defence: "shield", news: "news" };
export const kindTag = (kind: string) => { const name = nameOfKind(kind).replace(/^./, (c) => c.toUpperCase()); return isKind(kind) ? tag(name, kind, KIND_ICON[kind]) : tag(name, "grey"); };
// `pick`: the data-tag it narrows the list to, "" for all of it. `note`: a number or a word or two at its right.
type InSide = { label: string; icon?: IconName; note?: string | number; on?: boolean } & ({ to: string } | { pick: string });
// `list`: the id of the list its picks narrow. `key`: the choice is kept in the address too, as ?key=pick.
export const sideMenu = (label: string, groups: { name?: string; items: InSide[] }[], { title, list, key }: { title?: string; list?: string; key?: string } = {}) => {
  const one = (i: InSide) => {
    const words = `${i.icon ? drawing(i.icon) : ""}<span>${safe(i.label)}</span>${i.note === undefined ? "" : `<small>${safe(String(i.note))}</small>`}`;
    if ("to" in i) return `<li><a href="${safe(i.to)}"${i.on ? ' aria-current="page"' : ""}>${words}</a></li>`;
    if (!list) throw new Error(`"${i.label}" narrows a list, and none is named`);
    return `<li><button type="button" data-only="${safe(list)}" data-of="${safe(i.pick)}"${key ? ` data-key="${safe(key)}"` : ""} aria-pressed="${!!i.on}">${words}</button></li>`;
  };
  return `<nav class="smenu" aria-label="${safe(label)}">${title ? `<h1>${safe(title)}</h1>` : ""}${groups.map((g) => `${g.name ? `<h2>${safe(g.name)}</h2>` : ""}<ul>${g.items.map(one).join("")}</ul>`).join("")}</nav>`;
};
// `is`: what the page needs to know about it, as attributes.
export const sided = (menu: string, html: string, is = "") => `<div class="sided"${is && ` ${is}`}>${menu}<div class="pane">${html}</div></div>`;
export const split = (work: string, aside: string, label: string, is = "") => `<div class="split"${is && ` ${is}`}><div class="work">${work}</div><aside class="aside" aria-label="${safe(label)}">${aside}</aside></div>`;
export const head = (title: string, { lead, count, right }: { lead?: string; count?: number | string; right?: string } = {}) =>
  `<div class="head"><h1>${safe(title)}${count === undefined ? "" : ` <span class="n">${safe(String(count))}</span>`}</h1>${right ? `<div class="acts">${right}</div>` : ""}${lead ? `<p class="lead">${safe(lead)}</p>` : ""}</div>`;
export const empty = (title: string, text: string, button = "") => `<div class="empty"><h2>${safe(title)}</h2><p>${safe(text)}</p>${button ? `<div class="acts">${button}</div>` : ""}</div>`;
export const nextBar = (to: string) => `<div class="bar lone"><div class="acts">${toLink(to, NEXT, { icon: "next" })}</div></div>`; // where there is nothing to say beside it
export const bottomBar = (says: string, buttons: string, icon?: IconName) => `<div class="bar"><p class="st">${icon ? drawing(icon) : ""}<span>${safe(says)}</span></p><div class="acts">${buttons}</div></div>`;
