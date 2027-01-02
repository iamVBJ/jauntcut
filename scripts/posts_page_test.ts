// The list of posts, the page of one post and the last step, as they are drawn: what comes first, which button is the strong one, and
// that what is put away is not spoken of. What the files say about a post is tested in app_test.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CSS } from "./look/css";
import { runInNewContext } from "node:vm";
import { sureOf } from "./pages/cards";
import type { Card, Detail, FiledPost, IdeaList } from "./app-data";
import { detailPage, postsPage } from "./app-pages";
import { POST } from "./look/client-post";

const TODAY = "2026-12-31", at = (s: string) => new Date(s).getTime();
const card = (slug: string, more: Partial<Card> = {}) => ({ slug, kind: "story", phase: "making", title: slug, stage: "the script is ready", next: "", notes: [], pictures: [{ n: 1, file: "1.png", made: 1 }], older: [], look: "drawn", count: 6, todo: "look", changed: at("2026-12-30T10:00:00"), ...more }) as Card;
const ready = (slug: string, more: Partial<Card> = {}) => card(slug, { kind: "carousel", phase: "ready", stage: "packed, and not noted as posted", todo: "files", ...more });
const out = (slug: string, day: string, more: Partial<Card> = {}) => card(slug, { phase: "out", stage: `posted on instagram, ${day}`, out: [{ where: "instagram", day }], ...more });
const idea = (id: number, hook: string, more: object = {}) => ({ number: id, id, idea: { title: hook, kind: "story", hook, turn: "t", questions: [], sources: [], now: { why: "w" }, ...more } }) as unknown as IdeaList["ideas"][number];
const list = (...ideas: IdeaList["ideas"]) => ({ date: TODAY, dates: [TODAY], newest: true, ideas }) as IdeaList;
const main = (html: string) => /<main>.*<\/main>/s.exec(html)![0];
const posts = (all: Card[], ideas?: IdeaList, more: { show?: string; views?: boolean; filed?: string[] } = {}) => main(postsPage(all, ideas, (more.filed ?? []).map((slug): FiledPost => ({ slug, title: slug, kind: "story", paid: false })), TODAY, more.show, more.views));
const one = (c: Card, more: Partial<Detail> = {}, posted = "", views?: boolean) => main(detailPage({ card: c, steps: [], fixes: [], video: false, says: [], packed: false, posted: false, ...more }, posted, views));
const words = (html: string) => html.replace(/<(svg|script|style)\b.*?<\/\1>/gs, "").replace(/<[^>]+>/g, "|").replace(/\|[|\s]*/g, "|");
const mains = (html: string) => [...html.matchAll(/<(?:button|a)[^>]* class="b"|<(?:button|a) class="b"/g)].length;
const inOrder = (html: string, ...all: string[]) => { const found = all.map((w) => html.indexOf(w)); assert.ok(found.every((n) => n >= 0), `${all.map((w, i) => `${w}: ${found[i]}`).join(", ")}`); assert.deepEqual(found, [...found].sort((a, b) => a - b), all.join(" / ")); };
const section = (html: string, tag: string) => new RegExp(`<section[^>]*data-tag="${tag}".*?</section>`, "s").exec(html)?.[0] ?? "";

test("posts in progress come first, then the finished ones, then a few ideas, and the posted ones last", () => {
  const html = posts([out("gone", "2026-12-20"), ready("whole"), card("begun"), card("bad", { phase: "unread", stage: "can't be read: x", todo: undefined })], list(idea(3, "The sea took it.", { now: { why: "w", date: "2027-01-16" } })), { filed: ["old-one"] });
  inOrder(html, "<h1>Posts</h1>", ">In progress", ">Finished, not posted yet", ">Ideas to post soon", "<h2>Posted <", "can’t be read", "old-one");
});
test("the buttons above the list have a count each, work without loading, and the choice stands in the address", () => {
  const all = [card("a"), card("b"), ready("c"), out("d", "2026-12-20")], html = posts(all), chosen = posts(all, undefined, { show: "ready" });
  assert.deepEqual([...html.matchAll(/data-only="posts" data-of="(\w*)" data-key="show" aria-pressed="(\w+)">(?:<svg.*?<\/svg>)?([^<]+) <span class="n">(\d+)</g)].map((m) => m.slice(1).join(" ")), [" true All 4", "making false In progress 2", "ready false Finished 1", "out false Posted 1"]);
  assert.match(html, /<div[^>]* id="posts"[^>]* data-one="post"/);
  assert.deepEqual([...html.matchAll(/<section[^>]*data-tag="(\w+)" data-fit="(\d+)"/g)].map((m) => m.slice(1).join(" ")), ["making 2", "ready 1", "out 1"]);
  assert.match(chosen, /data-of="ready" data-key="show" aria-pressed="true"/);
  assert.match(section(chosen, "making"), /^<section[^>]* hidden/);
  assert.doesNotMatch(section(chosen, "ready"), /^<section[^>]* hidden/);
  assert.match(posts(all, undefined, { show: "nonsense" }), /data-of="" data-key="show" aria-pressed="true"/);
});
test("what is said aloud of all posts is their number, without the ideas and the archived ones", () => {
  const all = [card("a"), ready("c"), card("bad", { phase: "unread", stage: "can't be read: x", todo: undefined }), card("worse", { phase: "unread", stage: "can't be read: y", todo: undefined })];
  const html = posts(all, list(idea(3, "The sea took it.", { now: { why: "w", date: "2027-01-16" } })), { filed: ["old-one"] });
  const parts = [...html.matchAll(/<section[^>]*data-tag="[^>]*>/g)].map(([t]) => Number(/data-fit="(\d+)"/.exec(t)?.[1] ?? 1)); // as narrow() in app-client.ts counts them
  assert.deepEqual([parts.length, parts.reduce((x, y) => x + y, 0)], [5, all.length]);
});
test("a post in progress has its facts apart, the track of its steps and how it stands, and all of it is one link to where it goes on", () => {
  const html = section(posts([card("tide", { stage: "7 problems in the script", todo: "words", look: "photos" })]), "making");
  assert.match(html, /<ul class="facts"><li>.*<span>Video<\/span><\/li><li>.*<span>Real photos<\/span><\/li><\/ul>/s);
  assert.deepEqual([...html.matchAll(/<i( class="\w+")?><\/i>/g)].map((m) => m[1]?.slice(8, -1) ?? "-"), ["done", "done", "here", "-", "-", "-", "-"]);
  assert.match(words(html), /\|7 things to fix in the text\|Step 3 of 7, Research\|/);
  assert.doesNotMatch(html.replace(/<details class="menu".*?<\/details>/s, ""), /class="b[ "]/, "no button, only its menu");
  assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), ["/create/tide/words"]);
  assert.doesNotMatch(html, / →|class="next"/);
});
test("the track has five steps where there is no voice, stands where the next step is done, and a reel has none", () => {
  const track = (c: Card) => /Step \d of \d, [\w ]+/.exec(posts([c]))?.[0];
  assert.equal(track(card("a", { kind: "carousel", todo: "look", stage: "the words are ready" })), "Step 4 of 5, Slides");
  assert.equal(track(card("b", { todo: "voice", stage: "ready for its video" })), "Step 5 of 7, Voice");
  assert.equal(track(card("c", { todo: "files", stage: "ready for its video" })), "Step 7 of 7, Final files");
  assert.equal(track(card("d", { todo: "files", stage: "2 problems in the script" })), "Step 3 of 7, Research"); // approved, and not right all the same
  assert.equal(track(card("e", { kind: "reel", todo: undefined, stage: "its clips are chosen" })), undefined);
});
test("the post that was worked on last stands first", () => {
  const html = posts([card("aaa", { changed: at("2026-12-01T10:00:00") }), card("bbb", { changed: at("2026-12-30T10:00:00") }), card("ccc", { changed: at("2026-12-15T10:00:00") })]);
  inOrder(html, 'href="/create/bbb"', 'href="/create/ccc"', 'href="/create/aaa"');
});
test("two posts with one title are told apart by what differs, and by their folder only where nothing else does", () => {
  const said = (...two: Partial<Card>[]) => { const html = posts(two.map((m, i) => card(`tide-${"ab"[i]}`, { title: "Tide", ...m }))); return ["tide-a", "tide-b"].map((s) => words(/<ul class="facts">.*?<\/ul>/s.exec(html.slice(html.search(new RegExp(`href="/create/${s}["/]`))))![0]).split("|").filter(Boolean)); };
  assert.deepEqual(said({ look: "photos" }, {}), [["Video", "Real photos"], ["Video", "Drawings"]]);
  assert.deepEqual(said({ count: 8 }, { count: 17 }), [["Video", "Drawings", "8 lines"], ["Video", "Drawings", "17 lines"]]);
  assert.deepEqual(said({ count: 1 }, { count: 17 })[0], ["Video", "Drawings", "1 line"]);
  assert.deepEqual(said({ changed: at("2026-12-28T10:00:00") }, {}), [["Video", "Drawings", "Changed on 28 December"], ["Video", "Drawings", "Changed on 30 December"]]);
  assert.deepEqual(said({ changed: at("2026-12-30T09:05:00") }, {}), [["Video", "Drawings", "Changed on 30 December at 09:05"], ["Video", "Drawings", "Changed on 30 December at 10:00"]]);
  assert.deepEqual(said({}, {}), [["Video", "Drawings", "Folder: tide-a"], ["Video", "Drawings", "Folder: tide-b"]]);
});
test("ideas to post soon are a plain list of five at most, the nearest day first, each with its button", () => {
  const day = (d: string) => ({ now: { why: "w", date: d } }), html = posts([card("used", { title: "Used up." })], list(
    idea(1, "Any day."), idea(2, "Late.", day("2027-01-20")), idea(3, "Rule changes.", { ...day("2027-01-08"), kind: "news" }), idea(4, "Gone by.", day("2026-12-20")), idea(5, "Next summer.", day("2027-07-01")), idea(6, "Not this.", { ...day("2027-01-02"), decision: "no" }),
    idea(7, "Used up.", day("2027-01-03")), idea(8, "Eight.", day("2027-01-21")), idea(9, "Nine.", day("2027-01-22")), idea(10, "Ten.", day("2027-01-23")), idea(11, "Eleven.", day("2027-01-24"))));
  const soon = /<section[^>]*class="soon".*?<\/section>/s.exec(html)![0];
  assert.deepEqual([...soon.matchAll(/<a href="\/ideas\?idea=(\d+)">([^<]+)</g)].map((m) => m[1]), ["3", "2", "8", "9", "10"]);
  assert.match(words(soon), /\|Rule changes\.\|Good to post by 8 January\|Use this idea\|Late\.\|Good to post around 20 January\|Use this idea\|/);
  assert.match(soon, /class="b q text" data-do="idea\/pick" data-with="\{&quot;idea&quot;:3\}" aria-label="Use this idea: Rule changes\."/);
  assert.match(soon, /href="\/ideas">.*See all ideas/s);
  assert.doesNotMatch(posts([card("x")], list(idea(1, "Any day."))), /Ideas to post soon/);
});
test("posted ones are small rows, the newest first, and more than five are folded", () => {
  const days = ["2026-12-01", "2026-12-07", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2025-12-02"], html = section(posts(days.map((d) => out(`on-${d}`, d))), "out"), [first, rest] = html.split('<details class="more"');
  assert.deepEqual([...first.matchAll(/href="\/post\/on-([\d-]+)"/g)].map((m) => m[1]), ["2026-12-07", "2026-12-06", "2026-12-05", "2026-12-04", "2026-12-03"]);
  assert.match(rest, /<summary>Show all 7<\/summary>/);
  assert.deepEqual([...rest.matchAll(/href="\/post\/on-([\d-]+)"/g)].map((m) => m[1]), ["2026-12-01", "2025-12-02"]);
  assert.match(words(first), /\|Instagram\|7 December\|/);
  assert.match(words(rest), /\|Instagram\|2 December 2025\|/); // another year is said
  assert.doesNotMatch(section(posts(days.slice(0, 5).map((d) => out(`on-${d}`, d))), "out"), /<details class="more"/);
});
test("every post has a menu to put it away, and the question says what is lost with it", () => {
  const does = (html: string) => [...html.matchAll(/data-do="post\/(\w+)" data-with="([^"]+)"([^>]*)>(?:<svg.*?<\/svg>)?<span>([^<]+)/gs)].map((m) => [m[4], m[1], m[2].replaceAll("&quot;", ""), / data-ask="([^"]+)"/.exec(m[3])?.[1]].filter(Boolean).join(" | "));
  assert.deepEqual(does(posts([card("a", { paid: true }), ready("b"), out("c", "2026-12-20"), card("d", { phase: "unread", stage: "can't be read: x" }), card("e", { kind: "reel" })], undefined, { filed: ["f"] })), [
    "Rename | rename | {slug:a} | Rename this post", "Archive | archive | {slug:a}", "Discard | delete | {slug:a} | Discard “a”? This deletes its text, pictures, paid recordings and video. You can’t undo this.",
    "Rename | rename | {slug:e} | Rename this post", "Archive | archive | {slug:e}", "Discard | delete | {slug:e} | Discard “e”? This deletes its clips, settings and video. You can’t undo this.",
    "Rename | rename | {slug:b} | Rename this post", "Archive | archive | {slug:b}", "Delete | delete | {slug:b} | Delete “b”? This deletes its text, pictures and files. You can’t undo this.",
    "Rename | rename | {slug:c} | Rename this post", "Archive | archive | {slug:c}", "Delete | delete | {slug:c} | Delete “c”? This deletes its text, pictures and video, and what was noted about posting it. You can’t undo this. What you posted stays online.",
    "Rename | rename | {slug:d} | Rename this post", "Archive | archive | {slug:d}", "Delete | delete | {slug:d} | Delete “d”? This deletes its text, pictures and video. You can’t undo this.",
    "Restore | restore | {slug:f}", "Delete | delete | {slug:f,filed:true} | Delete “f”? This deletes its text, pictures and video. You can’t undo this.",
  ]);
  assert.deepEqual(does(one(card("a"))).map((d) => d.split(" | ")[0]), ["Rename", "Archive", "Discard"], "on its own page too");
  const sure = (p: Partial<FiledPost>) => /its (.*?)\. You/.exec(sureOf({ title: "x", paid: false, ...p }, "Delete"))![1];
  assert.deepEqual([{ footage: true }, { kind: "reel" as const, footage: true }, { kind: "carousel" as const, paid: true, video: 1 }, { kind: "story" as const, paid: true, isOut: true }].map(sure), ["text, pictures, original footage and files", "original footage, settings and video", "text, pictures, paid recordings and video", "text, pictures, paid recordings and video, and what was noted about posting it"]);
  assert.doesNotMatch(posts([card("a", { kind: undefined, footage: true })]), /post\/archive/, "a folder with footage alone can't be restored, so it is not archived");
});
test("with no posts there is one invitation, and a choice with nothing in it says so", () => {
  const html = posts([]);
  assert.match(html, /<div class="empty"><h2>No posts yet<\/h2>.*<a class="b" href="\/create">/s);
  assert.doesNotMatch(html, /data-only/);
  assert.match(posts([card("a")]), /<p[^>]* data-none hidden>/);
});
test("each group of posts has its heading on white and a ground of its own, and ideas have none", () => {
  const html = posts([card("a"), ready("b"), out("c", "2026-12-20")], list(idea(1, "Soon.", { now: { why: "w", date: "2027-01-05" } })));
  for (const tag of ["making", "ready", "out"]) assert.match(section(html, tag), /^<section[^>]*><h2>[^<]+<span class="n">1<\/span><\/h2><div class="tint">/, tag);
  assert.equal(html.match(/class="tint"/g)?.length, 3);
});
test("what is to be fixed on the page of a post is yellow, and red is left for deleting and for what went wrong", () => {
  const rules = (what: string) => [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes(what)).map((m) => m[2]).join(";");
  for (const what of [".st.bad", ".todo button", ".parts .bad span", ".seen .film .has"]) { assert.match(rules(what), /background:var\(--yelt\)/, what); assert.doesNotMatch(rules(what), /--red/, what); }
});
test("no post has a button: one in progress goes on where it stopped, a finished one opens its page, and none of the words that were changed", () => {
  const html = posts([card("a"), card("b"), ready("c", { stage: "ready to pack for posting by hand" }), ready("d"), ready("e", { stage: "ready to pack for posting by hand", todo: "words" }), out("f", "2026-12-20")], list(idea(1, "Soon.", { now: { why: "w", date: "2027-01-05" } })));
  assert.deepEqual([mains(section(html, "making")), mains(section(html, "ready")), mains(html)], [0, 0, 0]);
  const leads = (tag: string) => [...section(html, tag).matchAll(/<a class="card" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([leads("making"), leads("ready"), leads("out")], [["/create/a", "/create/b"], ["/post/c", "/post/d", "/post/e"], ["/post/f"]]);
  assert.equal([...html.matchAll(/<article class="m">/g)].length, 5); // each in a box of its own, and what is posted stays a small row
  assert.doesNotMatch(html, /Review text|Write text|Fix text|Review post|Save files|posting folder|posting steps|Ready to post|\bviews\b/i);
});

test("the page of a post has the names of all steps, what is next beside it, and what it is made of", () => {
  const html = one(card("tide", { stage: "2 problems in the script", todo: "words" }), { steps: [{ name: "Text", state: "fix", says: "2 things to fix" }, { name: "Voice", state: "open", says: "Not recorded yet" }, { name: "Posting", state: "open", says: "Not ready yet" }], fixes: [{ about: "Text", at: 1, text: "x" }, { about: "Text", text: "y" }] });
  const track = /<ol class="track7".*?<\/ol>/s.exec(html)![0];
  assert.deepEqual(words(track).split("|").filter(Boolean), ["Idea", ", done", "Outline", ", done", "Research", "Design", ", not open yet", "Voice", ", not open yet", "Preview", ", not open yet", "Final files", ", not open yet"]);
  assert.match(track, /aria-current="step"/);
  assert.match(html, /<div class="split"><div class="work">.*<h1>tide<\/h1>.*<aside class="aside"/s);
  inOrder(html, "<aside", "<h2>What to do next</h2>", ">Resume<", "<h3>Text</h3>", "<h2>Details</h2>", "Not recorded yet");
  assert.doesNotMatch(html, /Not ready yet/); // what is next says that
  assert.equal(mains(html), 1);
  assert.match(html, /data-menu.*href="\/create\/tide"/s);
});
test("what is to be fixed, and a detail of more than one sentence, end with a full stop", () => {
  const html = one(card("tide", { stage: "2 problems in the script", todo: "words" }), { steps: [{ name: "Text", state: "done", says: "12 lines. Its facts may be old" }, { name: "Voice", state: "open", says: "Not recorded yet" }], fixes: [{ about: "Text", text: "0 viewer questions answered, needs 5" }, { about: "Text", at: 2, text: 'line 2 gives a number without a source: "13 houses"' }] });
  assert.match(html, /<span>The text answers no viewer question yet\. It needs at least 5\.<\/span>/);
  assert.match(html, /<span>Has a number without a source: “13 houses”\.<\/span>/);
  assert.match(html, /<span>12 lines\. Its facts may be old\.<\/span>/);
  assert.match(html, /<span>Not recorded yet<\/span>/);
});
test("a post whose files are in one folder is at the last step, also when nobody approved the steps before it", () => {
  assert.match(words(one(ready("fort", { todo: "look" }), { hand: { caption: "", alts: [], packed: true } })), /\|Step 5 of 5, Final files\|/);
  assert.match(words(one(ready("fort", { todo: "look", stage: "ready to pack for posting by hand" }), { hand: { caption: "", alts: [], packed: false } })), /\|Step 4 of 5, Slides\|/);
});
test("a finished post is posted from its page: the files first, and one main button", () => {
  const hand = { caption: `${"Slow days. ".repeat(60)}`, alts: ["A gate", "A tower"], packed: true }, c = ready("fort", { pictures: [1, 2].map((n) => ({ n, file: `${n}.jpg`, made: 1 })) });
  for (const packed of [true, false]) {
    const html = one(packed ? c : { ...c, stage: "ready to pack for posting by hand" }, { hand: { ...hand, packed }, packed }, packed ? '<h3>Mark as posted</h3>' : "");
    assert.equal(mains(html), 1, String(packed));
    assert.match(words(html), packed ? /\|Send the slides to your phone\|[^|]*\|Show in Finder\|How to post it\|/ : /\|Save all files in one folder\|/);
    assert.equal([...html.matchAll(/<p class="cap">/g)].length, 1); // a long caption is cut, and whole in what opens
    assert.match(html, /<summary>Show the whole caption<\/summary>/);
  }
});
test("a posted post says where and when in a section of its own, and a page without a number of views has no empty place for it", () => {
  const html = one(out("tide", "2026-12-20"), { posted: true, packed: true }, '<h2>Posted on</h2><p>Instagram</p>');
  assert.match(html, /<section id="posted"><h2>Posted on<\/h2>/);
  assert.doesNotMatch(html, /What to do next|\bviews\b/i);
  assert.equal([...html.matchAll(/<li class="done"/g)].length, 7);
});

// ---- in the browser ----
test("a small picture beside the slides goes to its slide, and the arrows go one on or back", () => {
  type Part = { attrs: Record<string, unknown>; onclick?: () => void; textContent: string; setAttribute: (k: string, v: unknown) => void; classList: { toggle: () => void } };
  const part = (): Part => { const p: Part = { attrs: {}, textContent: "", setAttribute: (k, v) => void (p.attrs[k] = v), classList: { toggle: () => undefined } }; return p; };
  const dots = [part(), part(), part()], small = [part(), part(), part()], go = [part(), part()], nth = part();
  const reel = { scrollLeft: 0, clientWidth: 400, onscroll: undefined as (() => void) | undefined, scrollTo: ({ left }: { left: number }) => { reel.scrollLeft = left; reel.onscroll!(); } };
  const swipe = { querySelector: (q: string) => ({ ".track": reel, ".nth": nth })[q], querySelectorAll: (q: string) => ({ ".dots i": dots, "[data-slide]": small, ".go": go })[q] };
  const document = { getElementById: () => part(), querySelector: () => null, querySelectorAll: (q: string) => (q === ".swipe" ? [swipe] : []) };
  runInNewContext(POST, { document, matchMedia: () => ({ matches: true }) });
  const at = () => [nth.textContent, small.findIndex((b) => b.attrs["aria-pressed"] === true), go.map((g) => g.attrs["aria-disabled"])];
  assert.deepEqual(at(), ["Slide 1 of 3", 0, [true, false]]);
  small[2].onclick!();
  assert.deepEqual(at(), ["Slide 3 of 3", 2, [false, true]]);
  go[0].onclick!();
  assert.deepEqual(at(), ["Slide 2 of 3", 1, [false, false]]);
});
