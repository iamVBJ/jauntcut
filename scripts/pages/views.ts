// How the posts did (/results). Put away for now: later.ts says what of it, and how to bring it back.
import type { NoResult } from "../app-data";
import { ASSISTANT } from "../assistant";
import { type IdeaKind, nameOfKind } from "../kinds";
import { safe } from "../post-page";
import { type Learned, postCount, shownPlace, type standings } from "../result-rules";
import { page } from "./frame";
import { big, date } from "./words";

// `titles`: of the posts that are there, by folder. `filed`: those that were archived. `none`: where posts are out and nobody has added how they did.
export const resultsPage = ({ posts, left }: ReturnType<typeof standings>, learned: Learned[], titles: Map<string, string>, filed: string[], none: NoResult[], today: string) => {
  const there = none.filter((p) => titles.has(p.post)), old = none.filter((p) => !titles.has(p.post)), archived = old.filter((p) => filed.includes(p.post)), lost = old.filter((p) => !filed.includes(p.post));
  // Two posts can have one title: then the folder of each tells which it is.
  const folder = (slug: string) => ([...titles].some(([other, title]) => other !== slug && title === titles.get(slug)) ? `<br>Folder: ${safe(slug)}` : "");
  // One without a page has nowhere to add them, so it is counted and named instead.
  const gone = (some: NoResult[], says: (n: number) => string, then = "") => (some.length ? `<p class="soft gone">${says(new Set(some.map((p) => p.post)).size)}: ${some.map((p) => `${safe(p.post)} on ${safe(shownPlace(p.where))}`).join(", ")}.${then}</p>` : "");
  const waiting = none.length ? `<section class="unread"><h2>Posts without results</h2>${there.length ? `<ul class="rows ask">${there.map((p) => `<li><div><b>${safe(titles.get(p.post)!)}</b><p class="soft">${safe(shownPlace(p.where))}, posted on ${date(p.day)}${folder(p.post)}</p></div>${p.from > today ? `<span class="soft">Add its views from ${date(p.from)}</span>` : `<a class="next" href="/post/${safe(p.post)}#posted">Add its views</a>`}</li>`).join("")}</ul>` : ""}${gone(archived, (n) => `${n} archived ${n === 1 ? "post has" : "posts have"} no views yet`, ` Ask ${safe(ASSISTANT.name)} to add them.`)}${gone(lost, (n) => (n === 1 ? "1 post is no longer in Jauntcut and has no views" : `${n} posts are no longer in Jauntcut and have no views`))}</section>` : "";
  if (!posts.length && !left.length) return page("Results", "Results", `<h1>No results yet</h1><p class="soft" style="margin:12px 0 18px">A week after you post something, add its views here. After four posts on one account you see which did better than usual.</p>${waiting}`);
  return page("Results", "Results", `<section><h1>How your posts did</h1>${posts.length ? `<table><tr><th>Compared with your usual</th><th>Post</th><th>Views</th></tr>${posts.map((p) => `<tr><td><b>${p.times.toFixed(1)} times</b></td><td>${safe(titles.get(p.post) ?? p.post)}<br><span class="soft">${safe(big(nameOfKind(p.kind as IdeaKind)))}, ${safe(p.format)}${folder(p.post)}</span></td><td>${p.readings.map((r) => `${r.views.toLocaleString("en-US")} on ${safe(shownPlace(r.where))}`).join("<br>")}</td></tr>`).join("")}</table>` : '<p class="soft">Not enough results yet. You need four posts on one account.</p>'}</section>${waiting}
${learned.length ? `<section><h2>Which kinds of ideas do best</h2><ul class="todo">${learned.map((k) => `<li><span><b>${safe(big(nameOfKind(k.name as IdeaKind)))}</b>, ${postCount(k.posts)}: ${safe(k.why)}</span></li>`).join("")}</ul></section>` : ""}
${left.length ? `<section><h2>Not compared</h2><ul class="todo">${left.map((x) => `<li><span>${safe(x)}</span></li>`).join("")}</ul></section>` : ""}`);
};
