// The pieces the wizard's pages are built from. What each does in the browser is in app-client.ts. A page
// holds no script and no onclick: it says what it wants in data-… and the helpers below write those.
//
// Sending
//   act()        a button that does "<step>/<action>". It sends what it was given and every named field in the
//                nearest group(). It can't be pressed twice, an error stands beside it, and what was typed stays.
//   group()      the fields a button in it sends. Give it a `key` ("line-4") where the page has the same fields
//                more than once: what is typed and not sent yet comes back to the group with that key. Fields in a
//                group inside it are that group's own. Enter in a field presses the group's first main button.
//   field(), choose(), tick()   what can be filled in. All of a group's ticks with one name arrive as a list.
//   A password is never kept in the browser. Everything else typed and not sent survives loading the page again.
// Showing
//   jobBox()     a job: its lines, Stop, Continue. The page loads again when it is done.
//   filterBox()  a search field that narrows the list with that id while you type. Each child of the list is
//                searched by its data-find, or by its words. In the page around it, [data-typed-only] is shown only while
//                something is typed, [data-typed] holds what was typed, [data-none] is shown when nothing fits.
//                With `name` it is also a field, so that act("Explore", …) in the same group sends it.
//   only()       buttons that narrow the same list to the children with that data-tag (several, with spaces). They work with filterBox().
//   picks()      a list of which one is chosen, and panels() the part beside it that shows the chosen one's. Same `name`
//                and `key`s in both. `row`: small pictures in a row, as under a big one. Up and down keys go through it,
//                and the chosen one is still chosen after loading again. The list's id is "<name>-list", for filterBox().
//   swap()       a button that puts another picture in the <img id="into">.
//   sound()      a player. Nothing is fetched until it is pressed.
//   until()      a moment, shown in the time of whoever looks.
//   more()       something to open.
// Looks: class="two" (a list, and beside it what belongs to the chosen one), "acts" (buttons side by side), "rows" (a list with
// lines between), "panel" (a light box), "soft", "fix" (red words), "big" (one large picture), "grid" (pictures to choose from).
import { safe } from "../post-page";
import type { JobRecord } from "./types";

export { safe };
const attr = (o: object) => safe(JSON.stringify(o));
const flag = (name: string, on: unknown) => (on ? ` ${name}` : "");
// `ask`: a question to say yes to first, for what costs credits, is heavy or undoes an approval. Its yes says `label` again.
// `off`: why it can't be pressed. It is shown beside the button.
export const act = (label: string, does: string, given: Record<string, unknown> = {}, { quiet = false, ask, off }: { quiet?: boolean; ask?: string; off?: string } = {}) =>
  `<span class="act"><button type="button" class="b${quiet ? " q" : ""}" data-do="${safe(does)}" data-with="${attr(given)}"${ask ? ` data-ask="${safe(ask)}"` : ""}${flag("disabled", off)}>${safe(label)}</button>${off ? `<small>${safe(off)}</small>` : ""}</span>`;
export const group = (html: string, key?: string) => `<div data-group${key === undefined ? "" : `="${safe(key)}"`}>${html}</div>`;
export const field = (name: string, label: string, { value = "", rows, hint, type = "text", list, lang }: { value?: string; rows?: number; hint?: string; type?: "text" | "date" | "password"; list?: string[]; lang?: string } = {}) => {
  const more = `${hint ? ` placeholder="${safe(hint)}"` : ""}${lang ? ` lang="${safe(lang)}"` : ""}`, id = list && `list-${name}`;
  return `<label class="field"><span>${safe(label)}</span>${rows ? `<textarea name="${safe(name)}" rows="${rows}"${more}>${value.startsWith("\n") ? "\n" : ""}${safe(value)}</textarea>` : `<input name="${safe(name)}" type="${type}" value="${safe(value)}"${more}${id ? ` list="${safe(id)}"` : ""} autocomplete="${type === "password" ? "new-password" : "off"}"${type === "password" ? ' spellcheck="false"' : ""}>`}${list ? `<datalist id="${safe(id!)}">${list.map((l) => `<option value="${safe(l)}">`).join("")}</datalist>` : ""}</label>`;
};
type Option = { value: string; label: string; note?: string; off?: string };
const option = (type: "radio" | "checkbox", name: string, o: Option, on: boolean) =>
  `<label${o.off ? ' class="off"' : ""}><input type="${type}" name="${safe(name)}" value="${safe(o.value)}"${flag("checked", on)}${flag("disabled", o.off)}><span><b>${safe(o.label)}</b>${o.note || o.off ? `<small>${safe(o.off ?? o.note!)}</small>` : ""}</span></label>`;
// One of several. `label` says what is chosen, for who can't see the page.
export const choose = (name: string, options: Option[], value?: string, label?: string) =>
  `<fieldset class="choose">${label ? `<legend>${safe(label)}</legend>` : ""}${options.map((o) => option("radio", name, o, o.value === value)).join("")}</fieldset>`;
// Any of several. The button sends `name` as a list of the ticked ones, also when that is none.
export const tick = (name: string, options: Option[], values: string[] = [], label?: string) =>
  `<fieldset class="choose ticks" data-list="${safe(name)}">${label ? `<legend>${safe(label)}</legend>` : ""}${options.map((o) => option("checkbox", name, o, values.includes(o.value))).join("")}</fieldset>`;
export const link = (url: string, label: string) => (/^https?:\/\//.test(url) ? `<a href="${safe(url)}" target="_blank" rel="noreferrer">${safe(label)}</a>` : safe(label));

// A job on a page. The page follows it by itself, and loads again when it is done. Without the script it still says how it stood.
export const jobBox = (j: JobRecord) =>
  `<div class="job" data-job="${j.id}" data-state="${j.state}"><p class="what"><b>${safe(j.what)}</b></p><p class="last" role="status">${safe(j.why ?? j.said.at(-1) ?? "")}</p></div>`;
export const until = (iso: string) => `<time datetime="${safe(iso)}" data-local>${safe(iso.slice(0, 16).replace("T", " "))} UTC</time>`;
export const note = (html: string, kind: "plain" | "warn" | "wrong" = "plain") => `<p class="note ${kind}">${html}</p>`;
export const more = (label: string, html: string, open = false) => `<details class="more"${flag("open", open)}><summary>${safe(label)}</summary>${html}</details>`;

export const filterBox = (list: string, label: string, { name, hint, value = "" }: { name?: string; hint?: string; value?: string } = {}) =>
  `<label class="field find"><span>${safe(label)}</span><input type="search" data-filter="${safe(list)}"${name ? ` name="${safe(name)}"` : ""} value="${safe(value)}"${hint ? ` placeholder="${safe(hint)}"` : ""} autocomplete="off"></label>`;
export const only = (list: string, tags: { tag: string; label: string }[], all = "All") =>
  `<div class="only" role="group" aria-label="Show">${[{ tag: "", label: all }, ...tags].map((t, i) => `<button type="button" data-only="${safe(list)}" data-of="${safe(t.tag)}" aria-pressed="${i === 0}">${safe(t.label)}</button>`).join("")}</div>`;

type Pick = { key: string | number; html: string; bad?: boolean; label?: string }; // label: what a small picture is, for who can't see it
const panelId = (name: string, key: string | number) => safe(`${name}-${key}`);
export const picks = (name: string, items: Pick[], chosen?: string | number, { row = false }: { row?: boolean } = {}) =>
  `<div class="${row ? "film" : "picks"}" id="${safe(name)}-list" data-picks="${safe(name)}">${items.map((p, i) => `<button type="button" data-pick="${panelId(name, p.key)}" aria-controls="${panelId(name, p.key)}" aria-pressed="${chosen === undefined ? i === 0 : p.key === chosen}"${p.bad ? ' class="has"' : ""}${p.label ? ` aria-label="${safe(p.label)}"` : ""}>${p.html}</button>`).join("")}</div>`;
export const panels = (name: string, items: { key: string | number; html: string }[], chosen?: string | number) =>
  `<div data-panels="${safe(name)}">${items.map((p, i) => `<div id="${panelId(name, p.key)}" data-panel${flag("hidden", chosen === undefined ? i !== 0 : p.key !== chosen)}>${p.html}</div>`).join("")}</div>`;
export const swap = (into: string, src: string, alt: string, html: string, on = false) => `<button type="button" class="swap" data-into="${safe(into)}" data-src="${safe(src)}" data-alt="${safe(alt)}" aria-pressed="${on}">${html}</button>`;
export const sound = (src: string, label: string) => `<audio controls preload="none" src="${safe(src)}" aria-label="${safe(label)}"></audio>`;
