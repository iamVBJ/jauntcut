// The look every page shares: the icons, the frame with its menu and its steps, and the helpers the pages are built from.
// What a helper does in the browser is in app_client_test.ts. How it all looks is seen in a browser, not here.
import assert from "node:assert/strict";
import { test } from "node:test";
import { postsPage, resultsPage, settingsPage, wizardPage } from "./app-pages";
import { KINDS } from "./kinds";
import { LATER } from "./later";
import { CSS } from "./look/css";
import { icon, ICONS, type IconName, isIcon } from "./look/icons";
import { page } from "./pages/frame";
import { copy } from "./pages/words";
import { type State } from "./wizard/state";
import { STEP, STEPS } from "./wizard/types";
import { act, bottomBar, choose, empty, facts, head, KIND_ICON, kindTag, moreMenu, only, picks, segments, sided, sideMenu, split, tag, tick, toggle, toLink } from "./wizard/ui";

const words = (html: string) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, "|").replace(/\|[|\s]*/g, "|").replace(/^\||\|$/g, "");
const icons = (html: string) => [...html.matchAll(/<svg class="i[^"]*"[^>]*>(.*?)<\/svg>/gs)].map((m) => (Object.keys(ICONS) as IconName[]).find((n) => ICONS[n] === m[1]));
const bodyOf = (html: string) => html.replace(/<(script|style)\b.*?<\/\1>/gs, "");
const NASTY = `<b onclick="x">"&'`;

// ---- icons ----
test("every icon is a drawing of its own that holds nothing but lines, and is never read out", () => {
  const all = Object.entries(ICONS);
  for (const [name, is] of all) assert.match(is, /^(<(path|rect|circle)( (d|x|y|width|height|rx|cx|cy|r|stroke-width)="[\w\s.,-]+")+\/>)+$/, name);
  assert.equal(new Set(all.map(([, is]) => is)).size, all.length, "no two are the same");
  assert.equal(icon("posts"), `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS.posts}</svg>`);
  assert.match(icon("posts", "s"), /^<svg class="i s"/);
  assert.deepEqual([isIcon("series"), isIcon("constructor"), isIcon("nothing")], [true, false, false]);
});
test("each kind of idea has an icon and a colour of its own", () => {
  assert.deepEqual(Object.keys(KIND_ICON).sort(), [...KINDS].sort());
  assert.equal(new Set(Object.values(KIND_ICON)).size, KINDS.length);
  for (const k of KINDS) assert.match(CSS, new RegExp(`\\.tag\\.${k}\\{`), k);
  assert.equal(words(kindTag("whatif")), "What if");
  assert.equal(words(kindTag(NASTY)), "&lt;b onclick=&quot;x&quot;&gt;&quot;&amp;'", "one that is not known is shown as it was written");
});

// ---- the frame ----
const frame = (on: Parameters<typeof page>[1], body = "") => bodyOf(page("x", on, body));
test("the top bar has five pages with an icon each, and Create post at the right on every page", () => {
  const html = frame("Ideas"), top = /<header>.*?<\/header>/s.exec(html)![0], nav = /<nav aria-label="Pages">.*?<\/nav>/s.exec(top)![0];
  assert.deepEqual([...nav.matchAll(/<a href="([^"]+)"( aria-current="page")?>/g)].map((m) => `${m[1]}${m[2] ? "*" : ""}`), ["/", "/ideas*", "/series", "/styles", "/settings"]);
  assert.equal(words(nav), "Posts|Ideas|Series|Styles|Settings");
  assert.deepEqual(icons(nav), ["posts", "ideas", "series", "styles", "settings"]);
  assert.match(top, /<\/nav><a class="b create" href="\/create"><svg.*<span>Create post<\/span><\/a><\/header>/s);
});
test("on a phone the same five pages stand in a bar at the bottom", () => {
  const html = frame("Series"), bar = /<nav class="tabbar" aria-label="Pages">.*?<\/nav>/s.exec(html)![0];
  assert.equal(words(bar), "Posts|Ideas|Series|Styles|Settings");
  assert.deepEqual([...bar.matchAll(/aria-current="page">.*?<span>(\w+)/gs)].map((m) => m[1]), ["Series"]);
  assert.ok(html.indexOf("</main>") < html.indexOf('class="tabbar"'), "after what the page is about");
});
test("with the views back, Results is in both menus, and the bar of a phone still stands in one row", () => {
  const html = bodyOf(page("x", "Results", "", undefined, "", true));
  for (const nav of [/<nav aria-label="Pages">.*?<\/nav>/s, /<nav class="tabbar".*?<\/nav>/s]) assert.equal(words(nav.exec(html)![0]), "Posts|Ideas|Series|Styles|Results|Settings");
  assert.match(CSS, /\.tabbar\{display:grid;grid-auto-flow:column;grid-auto-columns:minmax\(0,1fr\);/, "as many columns as there are pages");
});
test("what gets the focus is never under the bars at the foot of the window", () => {
  assert.match(CSS, /html:has\(\.bar\)\{scroll-padding-bottom:\d+px\}/, "the bar of a step");
  assert.match(CSS, /@media\(max-width:760px\)\{\n:root\{--gap:16px\}html\{scroll-padding:68px 0 72px\}html:has\(\.bar\)\{scroll-padding-bottom:\d+px\}/, "the pages on a phone");
});
const state = (more: Partial<State> = {}) => ({ slug: "tide", kind: "story", steps: ["words", "look", "voice", "preview", "finish"], open: ["words", "look"], approved: ["words"], at: "look", ...more }) as State;
test("the steps are a band with a name, an icon and how each stands", () => {
  const html = bodyOf(wizardPage("look", { title: "Design", body: "<p>x</p>" }, { title: "The tide", state: state(), idea: 3 })), band = /<div class="band">.*?<\/div>/s.exec(html)![0];
  assert.deepEqual(STEPS.map((s) => STEP[s]), ["Idea", "Outline", "Research", "Design", "Voice", "Preview", "Final files"]);
  assert.equal(words(/<ol class="way">.*?<\/ol>/s.exec(band)![0]), "Idea|, done|Outline|, done|Research|, done|Design|Voice|, not open yet|Preview|, not open yet|Final files|, not open yet");
  assert.deepEqual(icons(/<ol class="way">.*?<\/ol>/s.exec(band)![0]), ["tick", "tick", "tick", "design", "voice", "preview", "files"], "a tick on what is done, else what the step is");
  assert.match(band, /^<div class="band"><p class="of"><a href="\/post\/tide"><svg.*?<span>The tide<\/span><\/a>/s);
  assert.equal((band.match(/class="playhead"/g) ?? []).length, 1);
  assert.match(band, /<li class="" aria-current="step"><svg class="playhead"/);
  assert.ok(html.indexOf('class="band"') < html.indexOf("<main>"), "above the page, from edge to edge");
});
test("before there is a post the band has no name to go back to, and leads to Posts", () => {
  const band = /<div class="band">.*?<\/div>/s.exec(bodyOf(wizardPage("idea", { title: "Idea", body: "" })))![0];
  assert.match(band, /<p class="of"><a href="\/"><svg.*?<span>New post<\/span><\/a><span class="count"><b>Idea<\/b> Step 1 of 7<\/span><\/p>/s);
});
test("a name that two pages use for different things is styled for its own page alone", () => {
  // "says" is the sentence of an outline and the words on a card, "back" leaves an idea and goes one slide back.
  for (const name of ["says", "back"]) assert.doesNotMatch(CSS, new RegExp(`(^|[},\\n])\\.${name}[{.:,]`), name);
});

test("a page never says a link with a line under it, and has one ground: white", () => {
  assert.doesNotMatch(CSS, /underline/);
  assert.match(CSS, /--page:#fff/);
  assert.match(CSS, /html\{background:var\(--page\)/);
  for (const t of ["shell", "raised", "ink", "slate", "page", "pane", "well", "green", "greent", "done", "yel", "yelt", "red", "line", "line2", "edge", "f1", "f2", "f3", "fb", "fs"]) assert.match(CSS, new RegExp(`--${t}:`), t);
});
test("every colour that is asked for is there", () => {
  const has = new Set([...CSS.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  assert.deepEqual([...new Set([...CSS.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]))].filter((v) => !has.has(v)), []);
});

// ---- buttons and links ----
test("a button has a rank and may have an icon; quiet still means the second rank", () => {
  assert.match(act("Save", "x/y"), /<button type="button" class="b" data-do="x\/y"[^>]*>Save<\/button>/);
  assert.match(act("Save", "x/y", {}, { quiet: true }), /class="b q" /);
  assert.match(act("Save", "x/y", {}, { look: "tint" }), /class="b q" /);
  assert.match(act("Save", "x/y", {}, { look: "text" }), /class="b q text" /);
  assert.match(act("Save", "x/y", {}, { look: "plain" }), /class="b q plain" /);
  assert.match(act("Save", "x/y", {}, { look: "main", quiet: true }), /class="b" /, "said outright, it counts");
  const with_ = act(NASTY, "x/y", {}, { icon: "edit" });
  assert.deepEqual([icons(with_), words(with_)], [["edit"], "&lt;b onclick=&quot;x&quot;&gt;&quot;&amp;'"]);
});
test("a link can look like a button, and says where it goes", () => {
  assert.equal(toLink("/create", "Create post"), '<a class="b" href="/create">Create post</a>');
  assert.match(toLink("/a?b=1&c=2", "See", { look: "text", icon: "right", about: "Tides" }), /^<a class="b q text" href="\/a\?b=1&amp;c=2" aria-label="See: Tides"><svg.*<span>See<\/span><\/a>$/s);
  for (const to of ["https://x.org", "//x.org", "javascript:x", "/\\x.org"]) assert.throws(() => toLink(to, "x"), /leads away/, to); // link() is for other websites
});

// ---- the menu behind three dots ----
test("a list to choose from can keep its choice in the address", () => {
  const all = [{ key: "a", html: "One" }, { key: 2, html: "Two" }];
  assert.match(picks("style", all, 2, { key: "style" }), /data-pick="style-2" data-key="style" data-of="2" aria-controls="style-2" aria-pressed="true"/);
  assert.doesNotMatch(picks("style", all, 2), /data-key|data-of/);
});
test("a button that copies says its label as it was written", () => {
  assert.equal(words(copy(NASTY, "x")), "&lt;b onclick=&quot;x&quot;&gt;&quot;&amp;'");
  assert.match(copy(NASTY, "x", { icon: "copy" }), /<span>&lt;b onclick=&quot;x&quot;&gt;&quot;&amp;'<\/span><\/button>$/);
  assert.match(copy("Copy", "x"), /<button type="button" class="b" data-copy="x">Copy<\/button>/);
});
test("the menu puts what is lost last and in red, and says what it belongs to", () => {
  const html = moreMenu("The tide", [{ label: "Delete", icon: "bin", does: "x/delete", given: { id: 1 }, bad: true, ask: "Delete it?" }, { label: "Edit", icon: "edit", to: "/styles?change=a" }, false, { label: "Hide", does: "x/hide", given: { id: 1 } }]);
  assert.match(html, /^<details class="menu" data-menu><summary aria-label="More for The tide" title="More"><svg/);
  assert.equal(words(html.replace(/<summary.*?<\/summary>/s, "")), "Edit|Hide|Delete");
  assert.match(html, /<a class="b q plain" href="\/styles\?change=a"/);
  assert.match(html, /<button type="button" class="b q plain" data-do="x\/delete"[^>]* data-ask="Delete it\?" data-bad>/);
  assert.equal(moreMenu("x", [false, undefined]), "", "with nothing in it there is no button");
});

// ---- one of several ----
test("segments are links with a count, or a choice that is sent with its group", () => {
  const links = segments("Styles for", [{ to: "/styles", label: "Videos", icon: "video", count: 4, on: true }, { to: "/styles?for=carousels", label: "Carousels", icon: "carousel", count: 0 }]);
  assert.match(links, /^<nav class="seg" aria-label="Styles for"><a href="\/styles" aria-current="true">/);
  assert.equal(words(links), "Videos|4|Carousels|0");
  const pick = segments("Language", [{ value: "en", label: "English" }, { value: "hi", label: "Hindi", on: true }], { name: "language" });
  assert.match(pick, /^<fieldset class="seg"><legend class="hid">Language<\/legend><label><input type="radio" class="hid" name="language" value="en"><span>English<\/span><\/label><label><input type="radio" class="hid" name="language" value="hi" checked>/);
  assert.throws(() => segments("x", [{ value: "a", label: "A" }]), /name/, "a choice without a name could not be sent");
});
test("a switch says what it is, whether it is on, and what it saves", () => {
  const on = toggle("sounds", "Background sounds", true, "settings/sounds", { a: 1 });
  assert.match(on, /<label class="toggle"><span><b>Background sounds<\/b><\/span><input type="checkbox" role="switch" class="sw" checked data-switch="settings\/sounds" data-name="sounds" data-with="{&quot;a&quot;:1}">/);
  assert.doesNotMatch(toggle("a", "A", false, "x/y"), /checked/);
  assert.match(toggle("a", "A", false, "x/y", {}, { note: "What it does" }), /<b>A<\/b><small>What it does<\/small>/);
  assert.doesNotMatch(on, / name=/, "it is not sent with the other fields of its group");
});
test("ticks and choices keep their fields, and are marked as light rows", () => {
  assert.match(tick("kinds", [{ value: "a", label: "A" }], ["a"], "Kinds"), /<fieldset class="choose ticks" data-list="kinds"><legend>Kinds<\/legend><label><input type="checkbox" name="kinds" value="a" checked>/);
  assert.match(choose("x", [{ value: "a", label: "A", note: "why", icon: "video" }], "a"), /<input type="radio"[^>]*><svg class="i".*<b>A<\/b><small>why<\/small>/s);
});

// ---- small things ----
test("facts stand side by side with an icon each, and none is joined to another", () => {
  const html = facts([{ icon: "video", text: "Video" }, undefined, { icon: "clock", text: NASTY }]);
  assert.deepEqual(icons(html), ["video", "clock"]);
  assert.equal((html.match(/<li>/g) ?? []).length, 2);
  assert.doesNotMatch(html, /·|, </);
  assert.match(html, /^<ul class="facts">/);
  assert.equal(facts([]), "");
});
test("a tag has its words and a tone that is known", () => {
  assert.equal(tag("Post by 8 January", "yellow"), '<span class="tag yellow">Post by 8 January</span>');
  assert.match(tag(NASTY, "green", "tick"), /^<span class="tag green"><svg.*<\/svg>&lt;b/s);
});
test("the side menu fills the one that is open, and can narrow a list on the page", () => {
  const html = sideMenu("Settings", [{ items: [{ to: "/settings?part=voices", label: "Voices", icon: "voice", on: true }, { to: "/settings?part=rules", label: "Your rules", icon: "rule", note: "2" }] }, { name: "Travel", items: [{ pick: "trip", label: "Trip plans", icon: "route", note: 4 }] }], { title: "Settings", list: "ideas", key: "kind" });
  assert.match(html, /^<nav class="smenu" aria-label="Settings"><h1>Settings<\/h1>/);
  assert.match(html, /<a href="\/settings\?part=voices" aria-current="page"><svg/);
  assert.match(html, /<h2>Travel<\/h2>/);
  assert.match(html, /<button type="button" data-only="ideas" data-of="trip" data-key="kind" aria-pressed="false">/);
  assert.equal(words(html), "Settings|Voices|Your rules|2|Travel|Trip plans|4");
  assert.throws(() => sideMenu("x", [{ items: [{ pick: "a", label: "A" }] }]), /list/);
  assert.match(sided(html, "<p>x</p>"), /^<div class="sided"><nav.*<\/nav><div class="pane"><p>x<\/p><\/div><\/div>$/s);
});
test("split puts the work at the left and the pale pane at the right, with a name", () => {
  assert.equal(split("<p>a</p>", "<p>b</p>", "The chosen line"), '<div class="split"><div class="work"><p>a</p></div><aside class="aside" aria-label="The chosen line"><p>b</p></aside></div>');
});
test("the head has the one heading of the first size, its count, a line on it, and what stands at the right", () => {
  assert.equal(head("Posts"), '<div class="head"><h1>Posts</h1></div>');
  assert.equal(head(NASTY, { lead: "What <they> are", count: 12, right: "<i>r</i>" }), '<div class="head"><h1>&lt;b onclick=&quot;x&quot;&gt;&quot;&amp;\' <span class="n">12</span></h1><div class="acts"><i>r</i></div><p class="lead">What &lt;they&gt; are</p></div>');
});
test("an empty place invites, and the bar at the foot says what is left beside its buttons", () => {
  assert.equal(empty("No posts yet", "You start with an idea.", toLink("/create", "Create post")), '<div class="empty"><h2>No posts yet</h2><p>You start with an idea.</p><div class="acts"><a class="b" href="/create">Create post</a></div></div>');
  assert.match(bottomBar("4 things to check", act("Next", "x/y"), "flag"), /^<div class="bar"><p class="st"><svg.*<span>4 things to check<\/span><\/p><div class="acts"><span class="act">/s);
});
test("buttons that narrow a list look like segments and still work as before", () => {
  assert.match(only("ideas", [{ tag: "tip", label: "Tips", icon: "bag", count: 2 }]), /^<div class="only seg" role="group" aria-label="Show"><button type="button" data-only="ideas" data-of="" aria-pressed="true">All<\/button><button type="button" data-only="ideas" data-of="tip" aria-pressed="false"><svg.*Tips <span class="n">2<\/span><\/button><\/div>$/s);
});

// ---- put away for later ----
test("views are put away: no page in the menu speaks of them", () => {
  assert.equal(LATER.views, false);
  const html = bodyOf(postsPage([], undefined, [], "2026-12-31"));
  assert.doesNotMatch(html, /Results|\bviews?\b/i);
  assert.match(bodyOf(resultsPage({ posts: [], left: [] }, [], new Map(), [], [], "2026-12-31")), /No results yet/, "what is put away still draws");
});
test("Settings stands with its name in the dark menu, and the title says which part is open", () => {
  const html = settingsPage({ title: "Voices", body: sided(sideMenu("Settings", [{ items: [{ to: "/settings?part=voices", label: "Voices", icon: "voice", on: true }] }], { title: "Settings" }), "<h2>Voices</h2>") });
  assert.match(html, /<title>Voices, Settings/);
  assert.equal(html.match(/<h1/g)?.length, 1);
  assert.match(bodyOf(html), /<div class="sided"><nav class="smenu" aria-label="Settings"><h1>Settings<\/h1>/);
});
