// The Styles page, through the real server: every button does what it says and only for who has the page, and what a
// person typed is shown as text. Then the number a post has in its series, on its Look page.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Story } from "../src/story/schema";
import { appServer } from "./app";
import { EXAMPLES } from "./wizard/style-picture";
import { FIRST } from "./styles-first";
import type { Deck, Style } from "./styles";
import { loadStory } from "./wizard/files";
import { lookStep } from "./wizard/look";
import { stateOf } from "./wizard/state";
import { keepStyle, styleOf } from "./wizard/style-keep";
import { setUp } from "./wizard/testing";
import { startsWith } from "./wizard/styles-top";

const servers: Server[] = [];
after(() => servers.forEach((s) => s.close()));
const BUILT_IN = FIRST[0].id, seaChart = FIRST[0].style, COPY = { name: `${seaChart.name} copy`, says: seaChart.says };
const wordsOf = (html: string, does: string, id: string) => JSON.parse(new RegExp(`data-do="${does}" data-with="\\{&quot;id&quot;:&quot;${id}&quot;\\}"[^>]* data-words="([^"]+)"`).exec(html)![1].replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&#39;", "'")) as { name: string; value: string }[];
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
  good: s.good.join("\n"), never: s.never.join("\n"), avoid: s.avoid.join("\n"), ...more,
});
// The card of one style, and the pictures in it.
const cardOf = (html: string, name: string) => html.split("<article ").find((p) => new RegExp(`<h2 class="s" id="name-[^"]+">${name}</h2>`).test(p))!.split("</article>")[0];
const picturesIn = (html: string, name: string) => [...cardOf(html, name).split('class="st-tell"')[0].matchAll(/<img src="([^"?]+)/g)].map((m) => m[1]);
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));

test("the page stands in the menu and shows every style there is, with what it is for", async () => {
  const w = await world(), html = await w.page();
  assert.match(html, /<a href="\/styles" aria-current="page"><svg [^>]*>[^]*?<\/svg><span>Styles<\/span><\/a>/);
  assert.match(html, /<a href="\/styles" aria-current="true"><svg [^>]*>[^]*?<\/svg><span>Videos<\/span><\/a><a href="\/styles\?for=carousels"><svg [^>]*>[^]*?<\/svg><span>Carousels<\/span><\/a>/);
  assert.doesNotMatch(html, /Learn a style from a post|href="\/styles\/learn"/);
  assert.doesNotMatch(html, />Study</);
  for (const { style: s } of FIRST) for (const t of [s.name, ...[s.says, ...s.good, ...s.never, ...s.told].map((x) => x[0].toUpperCase() + x.slice(1))]) assert.ok(html.includes(t.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")), t);
  for (const { id, style } of FIRST) {
    assert.deepEqual(picturesIn(html, style.name), [`/styles/example/${id}`], "one picture in each card");
    const example = await w.send("GET", `/styles/example/${id}`);
    assert.deepEqual([example.status, example.type, example.data.equals(readFileSync(join(EXAMPLES, `${id}.jpg`)))], [200, "image/jpeg", true], id);
    assert.match(cardOf(html, style.name), new RegExp(`^id="style-${id}" aria-labelledby="name-${id}"><span class="face"><img [^>]*></span><div class="st-tell"><div class="title"><h2 class="s" id="name-${id}">[^<]*</h2><details class="menu" data-menu>[^]*<h3>Good for</h3>[^]*<summary>See all details</summary>`));
  }
  assert.doesNotMatch(html, /No example yet/);
  assert.doesNotMatch(html.split("<main")[1], /\d+ to \d+ (seconds|slides)/, "a style does not say how long a post gets");
  // One card for each and nothing else: no panel, nothing over the page, nothing that is hidden until it is pressed.
  assert.equal(html.match(/<article /g)?.length, FIRST.length);
  assert.doesNotMatch(html.split("<main")[1], /<aside|class="popup|data-panel|data-tile|data-sheet/);
  for (const p of ["nobody", "", "credits.json", "../credits", "..%2fcredits", "sea-chart.jpg", "sea-chart/1"]) assert.equal((await w.send("GET", `/styles/example/${p}`)).status, 404, p);
  assert.equal((await w.send("GET", "/styles/more")).status, 404);
  assert.equal((await w.send("GET", "/styles?change=nobody")).status, 404);
});
test("your own style shows the first picture of your newest post in it that has one, and names your posts", async () => {
  const w = await world(), id = w.memory.addStyle({ ...seaChart, name: "Mine" }), style = w.memory.style(id)!.style, add = (slug: string, started: string, drawn: number) => {
    w.post(slug, {}, started);
    keepStyle(w.root, slug, { id, style });
    w.put(Object.fromEntries(Array.from({ length: drawn }, (_, i) => [`out/stories/${slug}/${i + 1}.png`, "x"])));
  };
  add("older", "2026-12-10", 1); add("newer", "2026-12-20", 2); add("newest", "2026-12-30", 0);
  const html = await w.page(), one = cardOf(html, "Mine");
  assert.deepEqual(picturesIn(html, "Mine"), ["/picture/newer/1"]);
  assert.ok(one.includes("<p>Picture from your video “The wave”.</p>"));
  assert.match(one, /<h3>Your posts in this style<\/h3><p><a href="\/post\/newest">The wave<\/a>, <a href="\/post\/newer">The wave<\/a>, <a href="\/post\/older">The wave<\/a>/);
  writeFileSync(join(w.root, "topics/older/style.json"), "{");
  assert.match(await w.page(), /style of <a href="\/post\/older">[^<]+<\/a><\/span> can’t be read, because its file was edited outside Jauntcut\. Ask \w+ to remove it\. The post then continues without it\./);
});
test("“Create video” keeps the style and leads to the ideas, which say so, until it is taken back, archived or deleted", async () => {
  const w = await world(), chosen = () => w.memory.choices().style, says = `<b>Style: ${seaChart.name}</b>`, on = async (path: string) => (await w.send("GET", path)).body;
  assert.ok(!(await on("/create")).includes('class="note in-style"'));
  assert.match(cardOf(await w.page(), seaChart.name), /<div class="pop"><span class="act"><button [^>]*data-do="styles\/use"[^>]*>[^]*?<span>Create video<\/span>/, "it is the first in its menu");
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
  assert.match(await w.page(), /<summary>Archived styles \(1\)<\/summary>/);
  refused(await w.press("styles/use", { style: BUILT_IN }), /^This style is archived\. Restore it first$/);
  assert.deepEqual(await w.press("styles/show", { id: BUILT_IN }), { status: 200, go: "/styles", say: "Restored" });
  assert.equal(w.memory.style(BUILT_IN)!.hidden, false);
  refused(await w.press("styles/use", { style: "nobody" }), /^This style was deleted\. Reload the page$/);
  refused(await w.press("styles/use", { style: "series:7" }), /^This series was deleted\. Reload the page$/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN, ...COPY }), id = go!.split("=")[1];
  await w.press("styles/use", { style: id });
  assert.deepEqual(await w.press("styles/delete", { id }), { status: 200, go: "/styles" });
  assert.equal(chosen(), undefined);
});
test("a copy is your own: it can be changed and deleted, and what comes with the tool can’t", async () => {
  const w = await world(), { go } = await w.press("styles/copy", { id: BUILT_IN, ...COPY }), id = go!.split("=")[1], now = () => w.memory.style(id)!.style as Style;
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` });
  refused(await w.press("styles/copy", { id: BUILT_IN, ...COPY }), /There is already a style called/);
  assert.deepEqual(wordsOf(await w.page(), "styles/copy", BUILT_IN).map((f) => [f.name, f.value]), [["name", `${seaChart.name} copy 2`], ["says", seaChart.says]], "a name that is free is filled in");
  const html = await w.page(`?change=${id}`);
  for (const t of ["told", "avoid", "frame"]) assert.ok(html.includes(`name="${t}"`), t);
  assert.doesNotMatch(html.split("<main")[1], /name="(least|most)"|\(seconds\)/, "its length is not asked for");
  assert.deepEqual(await w.press("styles/change", typed(id, now())), { status: 200, go: `/styles?style=${id}#style-${id}`, say: "Saved" });
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` }, "saved as it was, it is what it was");
  await w.press("styles/change", typed(id, now(), { name: "Night sea", good: "- Storms\n\n  Lost ships ", never: "" }));
  assert.deepEqual([now().name, now().good, now().never], ["Night sea", ["Storms", "Lost ships"], []]);
  const kept = now();
  for (const [more, why] of [[{ name: "" }, /Name is empty/], [{ told: "one" }, /at least/], [{ tone: "angry" }, /Tone/], [{ holds: "No source is needed" }, /^Remove “source” from In every picture\. A style can’t change how sources, credits and checks work$/], [{ name: seaChart.name }, /already a style/], [{ size: "short", place: "free" }, /Always the same place/]] as const) refused(await w.press("styles/change", typed(id, kept, more)), why);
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
test("every style can be renamed, a built-in one too, and a post that has it keeps the old name", async () => {
  const w = await world(), mine = w.memory.addStyle({ ...seaChart, name: "Mine" }), named = (id: string) => { const { name, says } = w.memory.style(id)!.style; return [name, says]; };
  w.post("tide");
  keepStyle(w.root, "tide", { id: BUILT_IN, style: seaChart });
  for (const id of [BUILT_IN, mine]) assert.deepEqual(wordsOf(await w.page(), "styles/rename", id).map((f) => f.value), named(id), "what it is called now is filled in");
  assert.deepEqual(await w.press("styles/rename", { id: BUILT_IN, name: " Old maps ", says: "Ships on a chart." }), { status: 200, go: `/styles?style=${BUILT_IN}#style-${BUILT_IN}` });
  assert.deepEqual(await w.press("styles/rename", { id: mine, name: "Night sea", says: "Storms" }), { status: 200, go: `/styles?style=${mine}#style-${mine}` });
  assert.deepEqual([named(BUILT_IN), named(mine)], [["Old maps", "Ships on a chart"], ["Night sea", "Storms"]]);
  assert.deepEqual(w.memory.style(BUILT_IN), { id: BUILT_IN, own: false, hidden: false, style: { ...seaChart, name: "Old maps", says: "Ships on a chart" } }, "nothing else of it changes");
  assert.match(await w.page(), /<h2 class="s" id="name-sea-chart">Old maps<\/h2>/);
  assert.equal(styleOf(w.root, "tide")!.style.name, seaChart.name);
  for (const [more, why] of [[{ name: "" }, /Name is empty/], [{ name: "night SEA" }, /already a style called Night sea/], [{ name: "x".repeat(41) }, /over 40 characters/], [{ says: " " }, /is empty/]] as const) refused(await w.press("styles/rename", { id: BUILT_IN, name: "Maps", says: "Ships", ...more }), why);
  refused(await w.press("styles/rename", { id: "nobody", name: "Maps", says: "Ships" }), /^This style was deleted\. Reload the page$/);
  assert.deepEqual([named(BUILT_IN), named(mine)], [["Old maps", "Ships on a chart"], ["Night sea", "Storms"]], "a wrong one changes nothing");
  assert.equal((await w.press("styles/rename", { id: BUILT_IN, name: seaChart.name, says: seaChart.says })).status, 200, "its first name is free for it");
});
test("the one button of the page leads to a new style, that of the half shown, at the bottom or in an empty half", async () => {
  const w = await world(), { frame: _f, movement: _m, words: _w, ...rest } = seaChart, deck = { ...rest, name: "One a slide", for: "carousel", words: { place: "fixed", how: "Large" }, slides: [5, 7] } as unknown as Deck;
  const ways = (html: string) => [...html.matchAll(/<a class="([^"]+)" href="(\/styles\/learn\/[^"]+)">(?:<svg[^]*?<\/svg>)?<span>([^<]+)/g)].map((m) => m.slice(1)), mains = (html: string) => html.split("<main")[1].match(/<(?:button|a)[^>]* class="b"/g)?.length ?? html.split("<main")[1].match(/<a class="b"/g)?.length;
  const videos = await w.page(), none = await w.page("?for=carousels");
  assert.deepEqual(ways(videos), [["b", "/styles/learn/from-video", "Learn a style"]]);
  assert.match(videos, /<\/article><\/div>[^]*<div class="bar lone"><div class="acts"><a class="b" href="\/styles\/learn\/from-video">/, "below all the cards");
  assert.deepEqual(ways(none), [["b", "/styles/learn/from-carousel", "Learn a style"]]);
  assert.match(none, /<div class="empty"><h2>No carousel styles yet<\/h2>/);
  assert.doesNotMatch(none, /class="bar/);
  w.memory.addStyle(deck);
  const one = await w.page("?for=carousels");
  assert.deepEqual(ways(one), [["b", "/styles/learn/from-carousel", "Learn a style"]]);
  assert.match(one, /class="bar lone"/);
  assert.match(cardOf(one, "One a slide"), /<div class="pop"><span class="act"><button [^>]*data-do="styles\/use"[^>]*>[^]*?<span>Create carousel<\/span>/);
  assert.deepEqual([videos, none, one].map(mains), [1, 1, 1], "nothing else stands out as much");
});
test("a series is started, numbered and deleted, and holds on to its style meanwhile", async () => {
  const w = await world(), one = () => w.memory.series()[0];
  refused(await w.press("styles/start", { name: "Lost at sea" }), /^Choose a style$/);
  refused(await w.press("styles/start", { name: " ", style: BUILT_IN }), /name/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN, ...COPY }), style = go!.split("=")[1];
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
  refused(await w.press("styles/delete", { id: style }), /^The series “Lost at sea” uses this style\. Delete the series first, or archive the style$/);
  await w.press("styles/end", { id: one().id });
  assert.deepEqual(w.memory.series(), []);
  assert.equal(w.memory.choices().style, undefined);
  assert.equal((await w.press("styles/delete", { id: style })).status, 200);
});
test("three subjects stand beside a style at most, and what it is not good for only under See all details", async () => {
  const w = await world(), many = ["one", "two", "three", "four", "five"].map((n) => `subject ${n}`), nots = many.map((s) => `not ${s}`);
  w.memory.addStyle({ ...seaChart, name: "Mine", good: many, never: nots });
  const [shown, whole] = cardOf(await w.page(), "Mine").split("<summary>See all details</summary>"), cased = (s: string) => s[0].toUpperCase() + s.slice(1);
  assert.deepEqual([...many, ...nots].filter((s) => shown.includes(`<span>${cased(s)}</span></li>`)), many.slice(0, 3));
  assert.ok(!shown.includes("Not good for") && !shown.includes("class=\"for close") && shown.includes("<h3>In every picture</h3>") && whole.includes("<dt>Not good for</dt>"));
  for (const html of [await w.page(), await w.page("?for=carousels")]) assert.doesNotMatch(html, /<h3>Not good for/);
  assert.deepEqual([...many, ...nots].filter((s) => whole.includes(`<li>${cased(s)}</li>`)), [...many, ...nots]);
  // Deleting stands last and in red.
  assert.deepEqual([...shown.matchAll(/data-do="([^"]+)"|<span>(Edit)</g)].map((m) => m[1] ?? m[2]), ["styles/use", "Edit", "styles/rename", "styles/copy", "styles/hide", "styles/delete"]);
  assert.match(shown, /data-do="styles\/delete"[^>]* data-bad/);
  assert.match(shown, /<summary aria-label="More for Mine"/, "the menu says whose it is");
});
test("your own styles stand first, and those that are archived are at the end", async () => {
  const w = await world();
  const mine = w.memory.addStyle({ ...seaChart, name: "Mine" });
  assert.match(await w.page(), new RegExp(`<div class="st-cards"><article id="style-${mine}"`), "your own stand first");
  for (const { id } of FIRST) w.memory.hideStyle(id, true);
  w.memory.hideStyle(mine, true);
  const none = await w.page();
  assert.match(none, /All styles are archived\. Restore one to use it\./);
  assert.match(none, /<details class="more" open><summary>Archived styles \(5\)<\/summary>/);
  assert.equal(none.match(/data-do="styles\/show"/g)?.length, 5);
  assert.doesNotMatch(none, /<article |styles\/use/, "an archived one can’t be started in");
  w.memory.hideStyle(mine, false);
  assert.match(await w.page(), /<details class="more"><summary>Archived styles \(4\)/);
  assert.match(await w.page(`?style=${BUILT_IN}`), new RegExp(`<details class="more" open><summary>Archived styles \\(4\\)[^]*<li id="style-${BUILT_IN}">`), "its address opens the list it is in");
});
test("the picture of a style is chosen for you: there is no page and no button to change it", async () => {
  const w = await world(), id = w.memory.addStyle({ ...seaChart, name: "Mine" });
  assert.doesNotMatch((await w.page()).split("<main")[1], /Change the picture|\?picture=/);
  assert.match(await w.page(`?picture=${id}`), /<h1>Styles<\/h1>/, "an old address leads to the page itself");
  for (const gone of ["styles/picture", "styles/unpicture"]) assert.equal((await w.press(gone, { id })).status, 404, gone);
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
  for (const name of ["use", "unuse", "hide", "show", "rename", "copy", "change", "picture", "unpicture", "delete", "start", "number", "end"]) {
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
