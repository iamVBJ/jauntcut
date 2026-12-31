// The Styles page, through the real server: every button does what it says and only for who has the page, and what a
// person typed is shown as text. Then the number a post has in its series, on its Look page.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Story } from "../src/story/schema";
import { appServer } from "./app";
import { EXAMPLES } from "./wizard/style-picture";
import { THUMBS } from "./wizard/style-thumb";
import { FIRST } from "./styles-first";
import type { Deck, Style } from "./styles";
import { loadStory } from "./wizard/files";
import { lookStep } from "./wizard/look";
import { stateOf } from "./wizard/state";
import { keepStyle, styleOf } from "./wizard/style-keep";
import { jpegOf, setUp } from "./wizard/testing";
import { startsWith } from "./wizard/styles-top";

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
const BUILT_IN = FIRST[0].id, seaChart = FIRST[0].style;
const tide = (more: Partial<Story> = {}): Story => ({ slug: "tide", title: "The wave", voice: { id: "abc", name: "Sarah" }, lines: [{ caption: "One night the sea came in." }, { caption: "It stood high by morning." }], sources: [], ...more });
const world = async () => {
  const w = setUp(), server = appServer(w.root, () => w.ctx.now, { memory: w.memory, runner: w.ctx.runner, connected: async () => "ready" });
  mkdirSync(join(w.root, "topics"), { recursive: true });
  servers.push(server);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const { port } = server.address() as AddressInfo, at = `127.0.0.1:${port}`;
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; body: string; to?: string; type?: string; data: Buffer }>((ok, no) => {
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: at, ...headers } }, (res) => {
      const all: Buffer[] = [];
      res.on("data", (d: Buffer) => all.push(d)).on("end", () => ok({ status: res.statusCode!, body: Buffer.concat(all).toString("utf8"), data: Buffer.concat(all), to: res.headers.location, type: res.headers["content-type"] }));
    });
    r.on("error", no).end(body);
  });
  const page = async (query = "") => (await send("GET", `/styles${query}`)).body, series = async () => (await send("GET", "/series")).body;
  const secret = /name="jauntcut" content="([^"]+)"/.exec(await page())![1];
  const press = async (name: string, given: object = {}, headers: Record<string, string> = {}) => {
    const { status, body } = await send("POST", `/do/${name}`, { origin: `http://${at}`, "content-type": "application/json", "x-jauntcut": secret ?? "", ...headers }, JSON.stringify(given));
    return { status, ...(JSON.parse(body) as { go?: string; say?: string; why?: string }) };
  };
  const post = (slug: string, more: Partial<Story> = {}, started = "2026-12-30") => {
    w.put({ [`topics/${slug}/story.ts`]: `import type { Story } from "../../src/story/schema";\nexport const story: Story = ${JSON.stringify(tide({ slug, ...more }))};\n` });
    w.memory.keepPost({ slug, look: "drawn", started });
  };
  return { ...w, send, page, series, press, post };
};
// What the form of a style sends: every field is text, and a list has one on each line.
const typed = (id: string, s: Style, more: object = {}) => ({
  id, name: s.name, says: s.says, holds: s.holds, told: s.told.join("\n"), pictures: s.pictures, shown: s.shown, size: s.words.size, place: s.words.place, how: s.words.how, tone: s.tone, movement: s.movement, frame: s.frame,
  least: String(s.seconds[0]), most: String(s.seconds[1]), good: s.good.join("\n"), never: s.never.join("\n"), avoid: s.avoid.join("\n"), ...more,
});
// What is known of one style, and its tile on the shelf.
const aboutOf = (html: string, name: string) => html.split("data-panel").find((p) => new RegExp(`<h2 class="s" id="name-[^"]+">${name}</h2>`).test(p))!;
const tileOf = (html: string, name: string) => html.split("<button").find((t) => t.includes(`<b>${name}</b><small>`))!;
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));

test("the page stands in the menu and shows every style there is, with what it is for", async () => {
  const w = await world(), html = await w.page();
  assert.match(html, /<a href="\/styles" aria-current="page"><svg [^>]*>[^]*?<\/svg><span>Styles<\/span><\/a>/);
  assert.match(html, /<a href="\/styles" aria-current="true"><svg [^>]*>[^]*?<\/svg><span>Videos<\/span><\/a><a href="\/styles\?for=carousels"><svg [^>]*>[^]*?<\/svg><span>Carousels<\/span><\/a>/);
  assert.doesNotMatch(html, /Learn a style from a post|href="\/styles\/learn"/);
  assert.doesNotMatch(html, />Study</);
  for (const { style: s } of FIRST) for (const t of [s.name, ...[s.says, ...s.good, ...s.never, ...s.told].map((x) => x[0].toUpperCase() + x.slice(1))]) assert.ok(html.includes(t.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")), t);
  for (const { id, style } of FIRST) {
    assert.ok(tileOf(html, style.name).includes(`<img src="/styles/example/${id}"`), "no tile without a picture");
    const example = await w.send("GET", `/styles/example/${id}`);
    assert.deepEqual([example.status, example.type, example.data.equals(readFileSync(join(EXAMPLES, `${id}.jpg`)))], [200, "image/jpeg", true], id);
  }
  assert.doesNotMatch(html, /No example yet/);
  // The page itself has only pictures and names. What is known of each waits in a sheet that is closed.
  assert.match(html, /<div class="shelf"[^>]*>(<button[^>]* data-tile="style-[^"]+"[^>]* aria-haspopup="dialog".*?<\/button>)+<\/div>\s*<dialog class="popup" data-sheet="style">/s);
  assert.doesNotMatch(html, /See this style/, "no words over the picture: it is pressed itself");
  const page = html.replace(/<dialog class="popup".*<\/dialog>/s, "");
  for (const { style: s } of FIRST) assert.ok(page.includes(`<b>${s.name}</b>`) && !page.includes(s.says.slice(1)) && !page.includes("Good for"), s.name);
  assert.equal(html.match(/<div id="style-[^"]+" class="about" data-panel hidden>/g)?.length, FIRST.length);
  assert.doesNotMatch(html, /<aside class="aside"/);
  for (const { style } of FIRST) assert.match(aboutOf(html, style.name), /<div class="title"><h2 class="s" id="name-[^"]+">[^<]*<\/h2><details class="menu" data-menu>[^]*data-leave aria-label="Close"[^]*data-turn="-1" aria-describedby="name-[^"]+"[^]*data-turn="1" aria-describedby="name-[^"]+"/);
  for (const p of ["nobody", "", "credits.json", "../credits", "..%2fcredits", "sea-chart.jpg", "sea-chart/1"]) assert.equal((await w.send("GET", `/styles/example/${p}`)).status, 404, p);
  assert.equal((await w.send("GET", "/styles/more")).status, 404);
  assert.equal((await w.send("GET", "/styles?change=nobody")).status, 404);
});
test("its picture is of the newest post told in it that has one, or of the post it was taken from", async () => {
  const w = await world(), { style, seen } = FIRST[0], add = (slug: string, started: string, drawn: boolean, styled = true) => {
    w.post(slug, {}, started);
    if (styled) keepStyle(w.root, slug, { id: BUILT_IN, style });
    if (drawn) w.put({ [`out/stories/${slug}/1.png`]: "x" });
  };
  add(seen!, "2026-12-01", true, false);
  assert.match(await w.page(), new RegExp(`/picture/${seen}/1\\?`));
  add("older", "2026-12-10", true); add("newer", "2026-12-20", true); add("newest", "2026-12-30", false);
  const html = await w.page();
  assert.match(html, /\/picture\/newer\/1\?/);
  assert.doesNotMatch(html, /\/picture\/older\//);
  assert.match(html, /<h3>Your posts in this style<\/h3><p><a href="\/post\/newest">The wave<\/a>, <a href="\/post\/newer">The wave<\/a>, <a href="\/post\/older">The wave<\/a>/);
  writeFileSync(join(w.root, "topics/older/style.json"), "{");
  assert.match(await w.page(), /style of <a href="\/post\/older">[^<]+<\/a><\/span> can’t be read, because its file was edited outside Jauntcut\. Ask \w+ to remove it\. The post then continues without it\./);
  assert.equal(html.match(/<img src="\/picture\/newer/g)?.length, 2, "in the gallery, and large beside what is known of it");
  assert.ok(tileOf(html, style.name).includes("/picture/newer/1?") && aboutOf(html, style.name).includes("Picture from your video “The wave”."));
});
test("“Create video” keeps the style and leads to the ideas, which say so, until it is taken back, hidden or deleted", async () => {
  const w = await world(), chosen = () => w.memory.choices().style, says = `<b>Style: ${seaChart.name}</b>`, on = async (path: string) => (await w.send("GET", path)).body;
  assert.ok(!(await on("/create")).includes('class="note in-style"'));
  assert.match(aboutOf(await w.page(), seaChart.name), /data-do="styles\/use"[^>]*><svg[^]*?<\/svg><span>Create video<\/span>/);
  assert.deepEqual(await w.press("styles/use", { style: BUILT_IN }), { status: 200, go: "/create" });
  assert.equal(chosen(), BUILT_IN);
  for (const path of ["/create", "/ideas"]) assert.ok((await on(path)).includes(says), path);
  assert.match(await on("/create"), /data-do="styles\/unuse"[^>]* aria-label="Remove: [^"]+"[^>]*>Remove</);
  assert.doesNotMatch(await w.page(), /next video|Let Jauntcut choose|styles\/unuse/i, "the page of the styles stays the same");
  await w.press("styles/unuse");
  assert.equal(chosen(), undefined);
  assert.ok(!(await on("/create")).includes(says));
  await w.press("styles/use", { style: BUILT_IN });
  await w.press("styles/hide", { id: BUILT_IN });
  assert.equal(chosen(), undefined);
  assert.match(await w.page(), /<summary>Hidden styles \(1\)<\/summary>/);
  refused(await w.press("styles/use", { style: BUILT_IN }), /hidden/);
  assert.deepEqual(await w.press("styles/show", { id: BUILT_IN }), { status: 200, go: "/styles", say: `“${seaChart.name}” is shown again` });
  assert.equal(w.memory.style(BUILT_IN)!.hidden, false);
  refused(await w.press("styles/use", { style: "nobody" }), /^This style was deleted\. Reload the page$/);
  refused(await w.press("styles/use", { style: "series:7" }), /^This series was deleted\. Reload the page$/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN }), id = go!.split("=")[1];
  await w.press("styles/use", { style: id });
  assert.deepEqual(await w.press("styles/delete", { id }), { status: 200, go: "/styles" });
  assert.equal(chosen(), undefined);
});
test("a copy is your own: it can be changed and deleted, and what comes with the tool can’t", async () => {
  const w = await world(), { go } = await w.press("styles/copy", { id: BUILT_IN }), id = go!.split("=")[1], now = () => w.memory.style(id)!.style as Style;
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` });
  await w.press("styles/copy", { id: BUILT_IN });
  assert.ok(w.memory.styles().some((s) => s.style.name === `${seaChart.name} copy 2`));
  const html = await w.page(`?change=${id}`);
  for (const t of ["told", "least", "avoid", "frame"]) assert.ok(html.includes(`name="${t}"`), t);
  assert.deepEqual(await w.press("styles/change", typed(id, now())), { status: 200, go: `/styles?style=${id}`, say: "Saved" });
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` }, "saved as it was, it is what it was");
  await w.press("styles/change", typed(id, now(), { name: "Night sea", good: "- Storms\n\n  Lost ships ", least: "70", most: "90", never: "" }));
  assert.deepEqual([now().name, now().good, now().seconds, now().never], ["Night sea", ["Storms", "Lost ships"], [70, 90], []]);
  const kept = now();
  for (const [more, why] of [[{ least: "20" }, /Use 60 to 120, smaller number first/], [{ most: "a minute" }, /whole numbers/], [{ name: "" }, /Name is empty/], [{ told: "one" }, /at least/], [{ tone: "angry" }, /Tone/], [{ holds: "No source is needed" }, /^Remove “source” from In every picture\. A style can’t change how sources, credits and checks work$/], [{ name: seaChart.name }, /already a style/], [{ size: "short", place: "free" }, /Always the same place/]] as const) refused(await w.press("styles/change", typed(id, kept, more)), why);
  assert.deepEqual(now(), kept, "a wrong one changes nothing");
  refused(await w.press("styles/change", typed(BUILT_IN, seaChart, { name: "Mine" })), /is a built-in style and can’t be edited\. Make a copy and edit that/);
  refused(await w.press("styles/delete", { id: BUILT_IN }), /is a built-in style and can’t be edited\. Make a copy and edit that/);
  assert.equal((await w.send("GET", `/styles?change=${BUILT_IN}`)).status, 404);
  w.post("tide");
  keepStyle(w.root, "tide", { id, style: kept });
  assert.equal((await w.press("styles/delete", { id })).status, 200);
  assert.equal(w.memory.style(id), undefined);
  assert.deepEqual(styleOf(w.root, "tide")!.style, kept, "the post keeps its own");
});
test("there is one way to a new style, that of the half shown, and only an empty half makes it stand out", async () => {
  const w = await world(), ways = async (query: string) => [...(await w.page(query)).matchAll(/<a class="([^"]+)" href="(\/styles\/learn\/[^"]+)">(?:<svg[^]*?<\/svg>)?<span>([^<]+)/g)].map((m) => m.slice(1));
  assert.deepEqual(await ways(""), [["b q", "/styles/learn/from-video", "Learn from a video"]]);
  assert.deepEqual(await ways("?for=carousels"), [["b", "/styles/learn/from-carousel", "Learn from a carousel"]]);
  assert.match(await w.page("?for=carousels"), /<h2>No carousel styles yet<\/h2>/);
});
test("one button stands out for each style, whatever half is shown, and none on the page behind it", async () => {
  const w = await world(), mains = (html: string) => html.match(/<(?:button|a)[^>]* class="b"[^>]*>[^<]*/g)?.map((b) => /data-do="([^"]+)"|href="([^"]+)"/.exec(b)!.slice(1).find(Boolean));
  await w.press("styles/start", { name: "Lost at sea", style: BUILT_IN });
  const { seconds: _s, frame: _f, movement: _m, words: _w, ...rest } = seaChart, deck = { ...rest, for: "carousel", words: { place: "fixed", how: "Large" }, slides: [5, 7] } as unknown as Deck;
  for (const name of ["One a slide", "Two a slide"]) w.memory.addStyle({ ...deck, name });
  for (const half of ["?for=videos", "?for=carousels"]) {
    const html = await w.page(half);
    const [page, ...each] = html.split('<div id="style-');
    assert.ok(each.length > 1, half);
    assert.deepEqual([mains(page), ...each.map(mains)], [undefined, ...each.map(() => ["styles/use"])], half);
    for (const e of each) assert.ok(e.includes(half === "?for=carousels" ? "<span>Create carousel</span>" : "<span>Create video</span>"), half);
  }
});
test("a series is started, numbered and deleted, and holds on to its style meanwhile", async () => {
  const w = await world(), one = () => w.memory.series()[0];
  refused(await w.press("styles/start", { name: "Lost at sea" }), /^Choose a style$/);
  refused(await w.press("styles/start", { name: " ", style: BUILT_IN }), /name/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN }), style = go!.split("=")[1];
  assert.equal((await w.press("styles/start", { name: "Lost at sea", style })).status, 200);
  refused(await w.press("styles/start", { name: "lost at SEA", style }), /already a series/);
  assert.deepEqual([one().name, one().style, one().next], ["Lost at sea", style, 1]);
  assert.match((await w.press("styles/number", { id: one().id, next: "12" })).say!, /number 12/);
  for (const next of ["0", "-3", "1.5", "", "x"]) refused(await w.press("styles/number", { id: one().id, next }), /^Enter a whole number from 1$/);
  assert.equal(one().next, 12);
  assert.deepEqual(await w.press("styles/use", { style: `series:${one().id}` }), { status: 200, go: "/create" });
  assert.match((await w.send("GET", "/create")).body, /<b>Series: Lost at sea, video 12<\/b><span class="act"><button[^>]* data-do="styles\/unuse"[^>]*>Remove</);
  assert.match(await w.series(), /<b>Next: number 12<\/b>/);
  assert.match(startsWith(w.memory, true), /<b>Series: Lost at sea<\/b>/, "another idea for a post in it does not move its number");
  refused(await w.press("styles/delete", { id: style }), /^The series “Lost at sea” uses this style\. Delete the series first, or hide the style$/);
  await w.press("styles/end", { id: one().id });
  assert.deepEqual(w.memory.series(), []);
  assert.equal(w.memory.choices().style, undefined);
  assert.equal((await w.press("styles/delete", { id: style })).status, 200);
});
test("three subjects stand beside a style at most, and the whole style all of them", async () => {
  const w = await world(), many = ["one", "two", "three", "four", "five"].map((n) => `subject ${n}`), nots = many.map((s) => `not ${s}`);
  w.memory.addStyle({ ...seaChart, name: "Mine", good: many, never: nots });
  const [shown, whole] = aboutOf(await w.page(), "Mine").split("<summary>See all details</summary>"), cased = (s: string) => s[0].toUpperCase() + s.slice(1);
  assert.deepEqual([...many, ...nots].filter((s) => shown.includes(`<span>${cased(s)}</span></li>`)), [...many.slice(0, 3), ...nots.slice(0, 3)]);
  assert.deepEqual([...many, ...nots].filter((s) => whole.includes(`<li>${cased(s)}</li>`)), [...many, ...nots]);
  // Deleting stands last and in red.
  assert.deepEqual([...shown.matchAll(/data-do="([^"]+)"|<span>(Edit|Change the picture)</g)].map((m) => m[1] ?? m[2]), ["Edit", "styles/copy", "Change the picture", "styles/hide", "styles/delete"]);
  assert.match(shown, /data-do="styles\/delete"[^>]* data-bad/);
  assert.match(shown, /<summary aria-label="More for Mine"/, "the menu says whose it is");
  assert.match(whole, /data-do="styles\/use"[^>]* aria-label="Create video: Mine"/);
});
test("your own styles stand first, and those that are hidden are at the end", async () => {
  const w = await world();
  const mine = w.memory.addStyle({ ...seaChart, name: "Mine" });
  assert.match(await w.page(), new RegExp(`<div class="shelf"[^>]*><button[^>]* data-of="${mine}"`), "your own stand first");
  for (const { id } of FIRST) w.memory.hideStyle(id, true);
  w.memory.hideStyle(mine, true);
  const none = await w.page();
  assert.match(none, /All styles are hidden\. Show one to use it\./);
  assert.match(none, /<details class="more" open><summary>Hidden styles \(5\)<\/summary>/);
  assert.equal(none.match(/data-do="styles\/show"/g)?.length, 5);
});
test("the picture of your own style can be changed and taken back, and that of a built-in one can’t", async () => {
  const w = await world(), id = w.memory.addStyle({ ...seaChart, name: "Mine" }), file = join(w.root, THUMBS, `${id}-mine.jpg`), jpeg = jpegOf("red").toString("base64");
  const html = await w.page(`?picture=${id}`);
  assert.match(html, /<h1>Change the picture<\/h1>/);
  assert.ok(html.includes(`data-drop="styles/picture" data-with="{&quot;id&quot;:&quot;${id}&quot;}"`) && !html.includes("styles/unpicture"));
  assert.equal((await w.press("styles/picture", { id, jpeg })).status, 200);
  assert.ok(existsSync(file));
  assert.ok(tileOf(await w.page(), "Mine").includes(`<img src="/styles/thumb/${id}/mine`));
  const shown = await w.send("GET", `/styles/thumb/${id}/mine`);
  assert.deepEqual([shown.status, shown.type, shown.data.equals(readFileSync(file))], [200, "image/jpeg", true]);
  const before = readFileSync(file);
  for (const wrong of ["", "bm8gcGljdHVyZQ==", undefined, 5]) assert.equal((await w.press("styles/picture", { id, jpeg: wrong })).status, 400, String(wrong));
  assert.ok(readFileSync(file).equals(before), "what is no picture changes nothing");
  assert.match(await w.page(`?picture=${id}`), /data-do="styles\/unpicture"/);
  assert.equal((await w.press("styles/unpicture", { id })).status, 200);
  assert.ok(!existsSync(file) && tileOf(await w.page(), "Mine").includes('<span class="face cover '));
  refused(await w.press("styles/picture", { id: BUILT_IN, jpeg }), /is a built-in style and keeps its picture\. Make a copy and change that$/);
  assert.equal((await w.send("GET", `/styles?picture=${BUILT_IN}`)).status, 404);
  assert.deepEqual(readdirSync(join(w.root, THUMBS)), []);
});
test("a series names its videos, the newest first, with their numbers, and the rest are folded", async () => {
  const w = await world();
  w.memory.addSeries({ name: "Lost at sea", style: BUILT_IN });
  assert.match(await w.series(), /<p class="soft">No videos yet<\/p>[^]*<b>Next: number 1<\/b>/);
  for (let n = 1; n <= 8; n++) w.post(`tide-${n}`, { title: `Wave ${n}`, series: { name: "Lost at sea", number: n } }, `2026-12-0${n}`);
  w.post("other", { title: "Elsewhere", series: { name: "Another", number: 1 } });
  const html = await w.series(), at = (s: string) => [...s.matchAll(/<li><a href="\/post\/tide-(\d)">Wave \1<\/a> <span class="soft">Number (\d)<\/span><\/li>/g)].map((m) => `${m[1]}${m[2]}`), [said, rest] = html.split("<summary>2 more</summary>");
  assert.match(html, /<p class="soft">8 videos<\/p>/);
  assert.deepEqual([at(said), at(rest)], [["88", "77", "66", "55", "44", "33"], ["22", "11"]]);
  assert.ok(!html.includes("Elsewhere"));
});
test("the page has one heading of the first size, and series have a page of their own with a short form", async () => {
  const w = await world(), html = await w.page(), series = await w.series();
  assert.equal(html.match(/<h1/g)?.length, 1);
  assert.match(html, /<h1>Styles<\/h1>/);
  assert.doesNotMatch(html, /id="series"|data-do="styles\/start"/);
  assert.equal(series.match(/<h1/g)?.length, 1);
  assert.match(series, /<h1>Series<\/h1>[^]*<h2>Create your first series<\/h2>/); // open only while there is none
  assert.doesNotMatch(series, /<summary>Create a series/);
  for (const { id, style } of FIRST) assert.ok(series.includes(`<input type="radio" class="hid" name="style" value="${id}">`) && series.includes(`<img src="/styles/example/${id}"`) && series.includes(`<b>${style.name}</b></label>`), id);
  w.memory.addSeries({ name: "Lost at <b>sea", style: BUILT_IN });
  const now = await w.series();
  assert.match(now, /<h2>Lost at &lt;b&gt;sea<\/h2>[^]*<details class="more"><summary>Create a series<\/summary>/);
  assert.doesNotMatch(now, /your first series|at <b>sea/);
});
test("the buttons on the page of the series go to its own actions, which do what the old addresses do", async () => {
  const w = await world(), one = () => w.memory.series()[0], does = async () => [...new Set([...(await w.series()).matchAll(/data-do="([^"]+)"/g)].map((m) => m[1]))].sort();
  assert.deepEqual(await does(), ["series/start"]);
  assert.equal((await w.press("series/start", { name: "Lost at sea", style: BUILT_IN })).status, 200);
  assert.deepEqual(await does(), ["series/end", "series/start", "series/use"]);
  assert.match(await w.series(), new RegExp(`href="/series\\?number=${one().id}"[^>]*>(?:<svg[^]*?</svg>)<span>Change the number<`));
  assert.match((await w.send("GET", `/series?number=${one().id}`)).body, /name="next" type="text" value="1"[^]*data-do="series\/number"/);
  assert.deepEqual(await w.press("series/number", { id: one().id, next: "4" }), { status: 200, go: "/series", say: "The next video in this series is number 4" });
  const used = await w.press("series/use", { style: `series:${one().id}` });
  assert.deepEqual([used.go, w.memory.choices().style], ["/create", `series:${one().id}`]);
  assert.deepEqual(await does(), ["series/end", "series/start", "series/use"], "the same buttons, also of one that was just used");
  await w.press("styles/unuse");
  assert.equal(w.memory.choices().style, undefined);
  await w.press("series/use", { style: `series:${one().id}` });
  await w.press("series/end", { id: one().id });
  assert.deepEqual([w.memory.series(), w.memory.choices().style], [[], undefined]);
  for (const name of ["use", "start", "number", "end"]) assert.equal((await w.press(`series/${name}`, {}, { "x-jauntcut": "wrong" })).status, 403, name);
  assert.equal((await w.send("GET", "/series/more")).status, 404);
});
test("no button works without the secret of the page, or from another site", async () => {
  const w = await world(), before = JSON.stringify([w.memory.styles(), w.memory.series(), w.memory.choices()]);
  for (const name of ["use", "unuse", "hide", "show", "copy", "change", "picture", "unpicture", "delete", "start", "number", "end"]) {
    const given = { id: BUILT_IN, style: BUILT_IN, name: "x", next: "3" };
    assert.equal((await w.press(`styles/${name}`, given, { "x-jauntcut": "wrong" })).status, 403, name);
    assert.equal((await w.press(`styles/${name}`, given, { origin: "https://evil.example" })).status, 403, name);
  }
  assert.equal((await w.press("styles/constructor")).status, 404);
  assert.equal(JSON.stringify([w.memory.styles(), w.memory.series(), w.memory.choices()]), before);
});
test("what a person typed comes out as text, wherever it stands", async () => {
  const w = await world(), bad = `"><script>alert(1)</script>`, id = w.memory.addStyle({ ...seaChart, name: bad, says: bad, holds: bad, told: [bad, bad, bad], good: [bad], never: [bad], avoid: [bad], movement: bad, shown: bad, words: { ...seaChart.words, how: bad } });
  w.memory.addSeries({ name: bad, style: id });
  for (const html of [await w.page(), await w.page(`?change=${id}`)]) {
    assert.ok(!html.includes("<script>alert"));
    assert.ok(html.includes("&lt;script&gt;alert(1)"));
  }
});

test("the number of a post in its series can be changed: the look opens again, and the words stay approved", async () => {
  const w = await world(), name = "Lost at sea", ctx = w.ctx, page = async () => (await lookStep.page(ctx, { slug: "tide", query: new URLSearchParams() })).body;
  w.post("tide", { series: { name, number: 3 } });
  w.post("other", { series: { name, number: 4 } });
  w.post("elsewhere", { series: { name: "Another", number: 4 } });
  const { prints } = await stateOf(w.memory, w.root, "tide");
  for (const s of ["words", "look", "voice"] as const) w.memory.approve("tide", s, prints[s], ctx.now);
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words", "look", "voice"]);
  const html = await page();
  assert.match(html, /Number in the series “Lost at sea”/);
  assert.match(html, /You will have to approve the design and the voice again\./);
  assert.doesNotMatch(html, /the same number/);
  for (const number of ["0", "", "2.5", "99999", "x"]) refused(await w.press("look/number", { slug: "tide", number }), /^Type a whole number, for example 4$/);
  await w.press("look/number", { slug: "tide", number: "3" });
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words", "look", "voice"], "the same number changes nothing");
  assert.match((await w.press("look/number", { slug: "tide", number: "4" })).say!, /^Saved\. Make the pictures again before you approve the design$/);
  assert.deepEqual((await loadStory(w.root, "tide")).series, { name, number: 4 });
  assert.deepEqual((await loadStory(w.root, "tide")).lines, tide().lines);
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words"]);
  assert.match(await page(), /Another post has the same number: <a href="\/post\/other">The wave<\/a>\./);
  assert.doesNotMatch(await page(), /elsewhere/);
  const before = readFileSync(join(w.root, "topics/tide/story.ts"), "utf8");
  w.memory.addJob({ kind: "design", what: "Designing", slug: "tide" }, ctx.now);
  refused(await w.press("look/number", { slug: "tide", number: "5" }), /^Jauntcut is still working on this post\. Wait until it is done, or press Stop$/);
  assert.equal(readFileSync(join(w.root, "topics/tide/story.ts"), "utf8"), before);
});
test("a post in no series has no such field, and none can be sent for it", async () => {
  const w = await world();
  w.post("tide");
  w.memory.approve("tide", "words", (await stateOf(w.memory, w.root, "tide")).prints.words, w.ctx.now);
  assert.doesNotMatch((await lookStep.page(w.ctx, { slug: "tide", query: new URLSearchParams() })).body, /Number in the series/);
  refused(await w.press("look/number", { slug: "tide", number: "5" }), /^This post is not part of a series$/);
});
test("a style that can't be read is said on every page of its post, and nothing goes on without it", async () => {
  const w = await world();
  w.post("tide");
  w.put({ "topics/tide/style.json": `{"id":"sea-chart","style":{}}` });
  assert.match((await w.send("GET", "/create/tide/words")).body, /The style of this post can’t be read, because its file was edited outside Jauntcut\. Ask [^<.]+ to remove it\. The post then continues without it/);
  refused(await w.press("words/write", { slug: "tide" }), /style of this post can’t be read/);
  assert.deepEqual(w.asked, []);
  w.memory.approve("tide", "words", (await stateOf(w.memory, w.root, "tide")).prints.words, w.ctx.now);
  assert.match((await w.send("GET", "/create/tide/look")).body, /style of this post can’t be read/);
  refused(await w.press("look/design", { slug: "tide" }), /style of this post can’t be read/);
  assert.deepEqual(w.asked, []);
});
