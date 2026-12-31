// The pieces only the steps of a post have, from Research on: a list of lines or slides with a mark on what waits for the person, the
// track of them above it, the parts of a page side by side, and the pane that shows the chosen one. What each does in the browser is in
// look/client-spots.ts and in picks() of app-client.ts; how they look is in look/css-steps.ts.
//   parts()     the parts of a page, side by side; panels() with the same name holds them. The one that is open stands in the address.
//   lines()     a list like picks(). `check`: it waits for the person, and nextToCheck() goes there. On a phone the chosen one's panel stands under its row.
//   track()     the same lines as one strip, each as long as it has words. For the mouse: whoever uses keys or a reader has the list.
//   panelHead() what a panel is about, with the way to the one before and after it.
//   goes()      a button that shows one of a list, wherever it stands on the page: in another part, or folded away.
//   inspector() what the pale pane holds. It stays in sight beside a long list, and scrolls by itself.
import { icon, type IconName } from "../look/icons";
import { safe, tag } from "./ui";

type Key = string | number;
const id = (name: string, key: Key) => safe(`${name}-${key}`);
type Part = { key: string; label: string; icon?: IconName; count?: number };
export const parts = (name: string, label: string, items: Part[], chosen: string, key: string) =>
  `<div class="seg parts" role="group" aria-label="${safe(label)}" id="${safe(name)}-list" data-picks="${safe(name)}">${items.map((p) => `<button type="button" data-pick="${id(name, p.key)}" data-key="${safe(key)}" data-of="${safe(p.key)}" aria-controls="${id(name, p.key)}" aria-pressed="${p.key === chosen}">${p.icon ? icon(p.icon) : ""}<span>${safe(p.label)}</span>${p.count === undefined ? "" : `<span class="n">${p.count}</span>`}</button>`).join("")}</div>`;

export type Line = { key: Key; no?: Key; html: string; words: number; title: string; picture?: string; mark?: string; check?: boolean }; // html, picture, mark: ready for the page. title: its words, for the track
export const TO_CHECK = tag("To check", "yellow", "flag");
export const lines = (name: string, label: string, all: Line[], chosen: Key) =>
  `<div class="lines" role="group" aria-label="${safe(label)}" id="${safe(name)}-list" data-picks="${safe(name)}" data-under>${all.map((l) => `<button type="button" data-pick="${id(name, l.key)}"${l.check ? " data-check" : ""} aria-controls="${id(name, l.key)}" aria-pressed="${l.key === chosen}"><span class="no">${l.no ?? ""}</span>${l.picture ? `<span class="thumb">${l.picture}</span>` : ""}<span class="what">${l.html}</span>${l.mark ?? ""}</button>`).join("")}</div>`;
export const track = (name: string, all: Line[], chosen: Key) =>
  all.length < 2 ? "" : `<div class="ltrack" aria-hidden="true">${all.map((l) => `<button type="button" tabindex="-1" data-goes="${id(name, l.key)}"${l.check ? ' class="chk"' : ""} aria-pressed="${l.key === chosen}" title="${safe(l.title)}" style="flex-grow:${Math.max(1, l.words)}"><span>${l.no ?? ""}${l.check ? icon("flag", "s") : ""}</span></button>`).join("")}</div>`;

export const goes = (name: string, key: Key, label: string, { look = "text", icon: sign }: { look?: "main" | "tint" | "text"; icon?: IconName } = {}) =>
  `<button type="button" class="${{ main: "b", tint: "b q", text: "b q text" }[look]}" data-goes="${id(name, key)}">${sign ? icon(sign) : ""}<span>${safe(label)}</span></button>`;
// `rest`: where the last things to check are, if they belong to no line.
export const nextToCheck = (name: string, rest?: string, main = true) => `<button type="button" class="${main ? "b" : "b q"}" data-next="${safe(name)}"${rest ? ` data-rest="${safe(rest)}"` : ""}><span>Next to check</span>${icon("next")}</button>`;

export const panelHead = (name: string, title: string, keys: Key[], key: Key, one: string) => {
  const at = keys.indexOf(key), to = (by: -1 | 1, says: string) => {
    const next = keys[at + by];
    return `<button type="button" class="b q text" data-step="${by}"${next === undefined ? " disabled" : ` data-goes="${id(name, next)}"`} aria-label="${says}" title="${says}">${icon(by < 0 ? "left" : "right")}</button>`;
  };
  return `<div class="which"><h2>${safe(title)}</h2>${keys.length > 1 ? `<span class="steps">${to(-1, `The ${one} before`)}${to(1, `The next ${one}`)}</span>` : ""}</div>`;
};
export const inspector = (html: string) => `<div class="insp">${html}</div>`;
