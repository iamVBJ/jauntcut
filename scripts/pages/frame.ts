// The frame every page stands in: the top bar with the five pages, the steps of a post, what is being done now, and the
// pages that are little more than that. Everything from a file goes through safe(), and no page has a form: its buttons
// copy words, change what is shown, or send what the wizard's pages ask, which app-client.ts does.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CLIENT } from "../app-client";
import { LATER } from "../later";
import { POST } from "../look/client-post";
import { CSS } from "../look/css";
import { icon, type IconName } from "../look/icons";
import { safe } from "../post-page";
import { whole } from "../wizard/stands";
import type { State } from "../wizard/state";
import { type JobRecord, stepName, STEPS, type StepName } from "../wizard/types";
import { COLLECT } from "../wizard/leads-ahead";
import { AHEAD } from "../wizard/research-ahead";
import { jobBox } from "../wizard/ui";

// The logo has one source, brand/mark.svg. The name beside it says what it is.
const LOGO = readFileSync(join(__dirname, "../../brand/mark.svg"), "utf8").trim();
const MARK = LOGO.replace('role="img" aria-label="Jauntcut"', 'width="30" height="30" aria-hidden="true"');
const ICON = `data:image/svg+xml,${encodeURIComponent(LOGO)}`;
export type Tab = "Posts" | "Ideas" | "Series" | "Styles" | "Settings" | "Results" | "";
type Page = { name: Exclude<Tab, "">; to: string; icon: IconName };
const PAGES = (views: boolean): Page[] => [{ name: "Posts", to: "/", icon: "posts" }, { name: "Ideas", to: "/ideas", icon: "ideas" }, { name: "Series", to: "/series", icon: "series" }, { name: "Styles", to: "/styles", icon: "styles" }, ...(views ? [{ name: "Results", to: "/results", icon: "stats" } as const] : []), { name: "Settings", to: "/settings", icon: "settings" }];
const links = (on: Tab, views: boolean) => PAGES(views).map((p) => `<a href="${p.to}"${p.name === on ? ' aria-current="page"' : ""}>${icon(p.icon)}<span>${p.name}</span></a>`).join("");
// What the server puts in stands before anything from a file, so that a title can't take its place. `band`: the steps, between the
// top bar and the page.
export const page = (title: string, on: Tab, body: string, slug?: string, band = "", views = LATER.views) => `<!doctype html><html lang="en" data-tag="@TAG@"><head><meta charset="utf-8"><meta name="jauntcut" content="@SECRET@"><script type="module" nonce="@NONCE@">{${POST}}{${CLIENT}}</script><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)} – Jauntcut</title><link rel="icon" href="${ICON}"><style>${CSS}</style></head><body${slug ? ` data-slug="${safe(slug)}"` : ""}>
<header><a class="brand" href="/">${MARK}<b>Jauntcut</b></a><nav aria-label="Pages">${links(on, views)}</nav><a class="b create" href="/create">${icon("plus")}<span>Create post</span></a></header>${band}
<main>${body}</main><nav class="tabbar" aria-label="Pages">${links(on, views)}</nav><p class="hid" role="status" id="spoken"></p></body></html>
`;

// What is being done now, on every page: a button in the top bar that says how much, and under it a panel with each job, how long it has been
// going and the way to where it belongs. app-client.ts keeps all of it as it is now.
const placeOf = (j: JobRecord, nameOf: (slug: string) => string): [string, string] => {
  if (j.slug) return [`/create/${j.slug}`, nameOf(j.slug)];
  if (j.kind === "study" || j.kind === "learn") return [`/styles/learn/${j.kind === "study" ? "carousel" : "video"}?job=${j.id}`, "Open it"];
  return [(j.kind === "directions" || j.kind === AHEAD) && Number.isInteger(j.input.idea) ? `/create/directions/${j.input.idea}` : "/create", "Open it"];
};
const ORDER: Partial<Record<JobRecord["state"], number>> = { going: 0, waiting: 1, paused: 2 };
export const nowHtml = (jobs: JobRecord[], nameOf: (slug: string) => string) => {
  const all = [...jobs].sort((a, b) => ORDER[a.state]! - ORDER[b.state]! || a.id - b.id), state = all[0].state;
  const row = (j: JobRecord) => { const [to, says] = placeOf(j, nameOf); return `<li${j.kind === AHEAD || j.what === COLLECT ? " data-quiet" : ""}>${jobBox(j)}<span class="t"></span><a href="${safe(to)}">${safe(says)}</a></li>`; };
  return `<details class="now"><summary><i class="beat"></i><span>${state === "going" ? "Running" : state === "waiting" ? "Waiting" : "Paused"}</span><b>${all.filter((j) => j.state === state).length}</b></summary><ul aria-label="Running">${all.map(row).join("")}</ul></details>`;
};
const CREATE = '<a class="b create" href="/create">';
export const withNow = (html: string, jobs: JobRecord[], nameOf: (slug: string) => string) => (jobs.length ? html.replace(CREATE, () => `${nowHtml(jobs, nameOf)}${CREATE}`) : html);

// ---- the wizard ----
const STEP_ICON: Record<StepName, IconName> = { idea: "ideas", directions: "outline", words: "research", look: "design", voice: "voice", preview: "preview", finish: "files" };
// The yellow line of the logo, over the step you are at.
const PLAYHEAD = '<svg class="playhead" viewBox="0 0 14 61" aria-hidden="true"><path d="M7 8v53" stroke="#1E2C37" stroke-width="4"/><path d="M7 8v53" stroke="#FFCF4A" stroke-width="2.5"/><path d="M1.5 1h11v7L7 12.5 1.5 8z" fill="#FFCF4A" stroke="#1E2C37"/></svg>';
type Post = { title: string; state: State };
const stepsOf = (post?: Post) => STEPS.filter((s) => !post || s === "idea" || s === "directions" || post.state.steps.includes(s));
const wayTo = (at: StepName, post?: Post) => {
  const names = stepsOf(post), here = names.indexOf(at);
  const one = (s: StepName, i: number) => {
    const past = post ? s === "idea" || s === "directions" || (post.state.open.includes(s) && post.state.steps.indexOf(s) < post.state.steps.indexOf(post.state.at)) : i < here;
    const to = post ? (s === "idea" || s === "directions" || post.state.open.includes(s) ? `/create/${post.state.slug}/${s}` : undefined) : s === "idea" ? "/create" : undefined;
    const said = s === at ? "" : past ? ", done" : post?.state.open.includes(s) ? "" : ", not open yet";
    const words = `${icon(past && s !== at ? "tick" : s === "look" && post?.state.kind === "carousel" ? "carousel" : STEP_ICON[s])}<span>${stepName(s, post?.state.kind)}</span>`;
    return `<li class="${past ? "done" : ""}"${s === at ? ' aria-current="step"' : ""}>${s === at ? PLAYHEAD : ""}${to && s !== at ? `<a href="${to}">${words}</a>` : `<span class="at">${words}</span>`}<span class="hid">${said}</span></li>`;
  };
  return `<nav aria-label="Steps"><ol class="way">${names.map(one).join("")}</ol></nav>`;
};
const headOf = (title: string, body: string) => (/<h1[\s>]/.test(body) ? "" : `<h1>${safe(title)}</h1>`); // a body may bring its own
// The name of the post leads to its page. On a phone the band is thin, and one line under the name says which step this is.
const bandOf = (at: StepName, post?: Post) =>
  `<div class="band"><p class="of"><a href="${post ? `/post/${post.state.slug}` : "/"}">${icon("back")}<span>${post ? safe(post.title) : "New post"}</span></a><span class="count"><b>${stepName(at, post?.state.kind)}</b> Step ${stepsOf(post).indexOf(at) + 1} of ${stepsOf(post).length}</span></p>${wayTo(at, post)}</div>`;
export const wizardPage = (at: StepName, { title, body }: { title: string; body: string }, post?: Post) =>
  page(post ? `${stepName(at, post.state.kind)}: ${post.title}` : title, "Posts", `<div class="step">${headOf(title, body)}${body}</div>`, post?.state.slug, bandOf(at, post));
export const stylesPage = ({ title, body }: { title: string; body: string }) => page(title, "Styles", `${headOf(title, body)}<div class="step">${body}</div>`);
// Those with what was learned from posts, or on the way to it.
export const learnPage = ({ title, body }: { title: string; body: string }) => page(title, "Styles", `${headOf(title, body)}<div class="step study">${body}</div>`);
export const seriesPage = ({ title, body }: { title: string; body: string }) => page(title, "Series", `${headOf(title, body)}<div class="step">${body}</div>`);
// The name Settings stands in its own dark menu at the left, and the title says which part is open.
export const settingsPage = ({ title, body }: { title: string; body: string }) => page(`${title}, Settings`, "Settings", `${headOf(title, body)}${body}`);

export const sorryPage = (title: string, why: string) => page(title, "", `<div class="empty"><h1>${safe(title)}</h1><p>${safe(whole(why))}</p><div class="acts"><a class="b" href="/">Go to Posts</a></div></div>`);
