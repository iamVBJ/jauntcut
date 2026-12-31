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
import { FIRST } from "./styles-first";
import type { Style } from "./styles";
import { loadStory } from "./wizard/files";
import { lookStep } from "./wizard/look";
import { stateOf } from "./wizard/state";
import { keepStyle, styleOf } from "./wizard/style-keep";
import { setUp } from "./wizard/testing";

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
  const send = (method: string, path: string, headers: Record<string, string> = {}, body?: string) => new Promise<{ status: number; body: string }>((ok, no) => {
    const r = request({ port, host: "127.0.0.1", path, method, headers: { host: at, ...headers } }, (res) => {
      let all = "";
      res.setEncoding("utf8").on("data", (d: string) => (all += d)).on("end", () => ok({ status: res.statusCode!, body: all }));
    });
    r.on("error", no).end(body);
  });
  const page = async (query = "") => (await send("GET", `/styles${query}`)).body;
  const secret = /name="jauntcut" content="([^"]+)"/.exec(await page())![1];
  const press = async (name: string, given: object = {}, headers: Record<string, string> = {}) => {
    const { status, body } = await send("POST", `/do/${name}`, { origin: `http://${at}`, "content-type": "application/json", "x-jauntcut": secret ?? "", ...headers }, JSON.stringify(given));
    return { status, ...(JSON.parse(body) as { go?: string; say?: string; why?: string }) };
  };
  const post = (slug: string, more: Partial<Story> = {}, started = "2026-12-30") => {
    w.put({ [`topics/${slug}/story.ts`]: `import type { Story } from "../../src/story/schema";\nexport const story: Story = ${JSON.stringify(tide({ slug, ...more }))};\n` });
    w.memory.keepPost({ slug, look: "drawn", started });
  };
  return { ...w, send, page, press, post };
};
// What the form of a style sends: every field is text, and a list has one on each line.
const typed = (id: string, s: Style, more: object = {}) => ({
  id, name: s.name, says: s.says, holds: s.holds, told: s.told.join("\n"), pictures: s.pictures, shown: s.shown, size: s.words.size, place: s.words.place, how: s.words.how, tone: s.tone, movement: s.movement, frame: s.frame,
  least: String(s.seconds[0]), most: String(s.seconds[1]), good: s.good.join("\n"), never: s.never.join("\n"), avoid: s.avoid.join("\n"), ...more,
});
const refused = (r: { status: number; why?: string }, why: RegExp) => (assert.equal(r.status, 400, r.why ?? "it gave no reason"), assert.match(r.why ?? "", why));

test("the page stands in the menu and shows every style there is, with what it is for", async () => {
  const w = await world(), html = await w.page();
  assert.match(html, /<a href="\/styles" aria-current="page">Styles<\/a>/);
  assert.match(html, /<a href="\/styles" aria-current="true">Videos<\/a><a href="\/styles\?for=carousels">Carousels<\/a>/);
  assert.match(html, /href="\/styles\/learn">Learn styles/);
  assert.doesNotMatch(html, />Study</);
  for (const { style: s } of FIRST) for (const t of [s.name, s.says, ...s.good, ...s.never, ...s.told.map((x) => x.slice(1))]) assert.ok(html.includes(t.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("'", "&#39;")), t);
  assert.equal(html.split("Not used yet").length - 1, FIRST.length);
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
  assert.match(html, /Told in it: <a href="\/post\/newest">newest<\/a>, <a href="\/post\/newer">newer<\/a>, <a href="\/post\/older">/);
  writeFileSync(join(w.root, "topics/older/style.json"), "{");
  assert.match(await w.page(), /style of <a href="\/post\/older">older<\/a> can’t be read/);
});
test("Use it is kept for the next directions, and goes once it is hidden, deleted or taken back", async () => {
  const w = await world(), chosen = () => w.memory.choices().style;
  assert.deepEqual(await w.press("styles/use", { style: BUILT_IN }), { status: 200, go: "/create" });
  assert.equal(chosen(), BUILT_IN);
  assert.match(await w.page(), /The next directions are told in this style/);
  await w.press("styles/unuse");
  assert.equal(chosen(), undefined);
  await w.press("styles/use", { style: BUILT_IN });
  await w.press("styles/hide", { id: BUILT_IN });
  assert.equal(chosen(), undefined);
  assert.match(await w.page(), /Hidden \(1\)/);
  refused(await w.press("styles/use", { style: BUILT_IN }), /hidden/);
  await w.press("styles/show", { id: BUILT_IN });
  assert.equal(w.memory.style(BUILT_IN)!.hidden, false);
  refused(await w.press("styles/use", { style: "nobody" }), /isn’t there any more/);
  refused(await w.press("styles/use", { style: "series:7" }), /isn’t there any more/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN }), id = go!.split("=")[1];
  await w.press("styles/use", { style: id });
  await w.press("styles/delete", { id });
  assert.equal(chosen(), undefined);
});
test("a copy is your own: it can be changed and deleted, and what comes with the tool can’t", async () => {
  const w = await world(), { go } = await w.press("styles/copy", { id: BUILT_IN }), id = go!.split("=")[1], now = () => w.memory.style(id)!.style as Style;
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` });
  await w.press("styles/copy", { id: BUILT_IN });
  assert.ok(w.memory.styles().some((s) => s.style.name === `${seaChart.name} copy 2`));
  const html = await w.page(`?change=${id}`);
  for (const t of ["told", "least", "avoid", "frame"]) assert.ok(html.includes(`name="${t}"`), t);
  assert.deepEqual(await w.press("styles/change", typed(id, now())), { status: 200, go: "/styles" });
  assert.deepEqual(now(), { ...seaChart, name: `${seaChart.name} copy` }, "saved as it was, it is what it was");
  await w.press("styles/change", typed(id, now(), { name: "Night sea", good: "- Storms\n\n  Lost ships ", least: "70", most: "90", never: "" }));
  assert.deepEqual([now().name, now().good, now().seconds, now().never], ["Night sea", ["Storms", "Lost ships"], [70, 90], []]);
  const kept = now();
  for (const [more, why] of [[{ least: "20" }, /possible/], [{ most: "a minute" }, /whole numbers/], [{ name: "" }, /The name is empty/], [{ told: "one" }, /at least/], [{ tone: "angry" }, /The tone/], [{ holds: "No source is needed" }, /same in every style/], [{ name: seaChart.name }, /already a style/], [{ size: "short", place: "free" }, /one place/]] as const) refused(await w.press("styles/change", typed(id, kept, more)), why);
  assert.deepEqual(now(), kept, "a wrong one changes nothing");
  refused(await w.press("styles/change", typed(BUILT_IN, seaChart, { name: "Mine" })), /comes with the tool/);
  refused(await w.press("styles/delete", { id: BUILT_IN }), /comes with the tool/);
  assert.equal((await w.send("GET", `/styles?change=${BUILT_IN}`)).status, 404);
  w.post("tide");
  keepStyle(w.root, "tide", { id, style: kept });
  assert.equal((await w.press("styles/delete", { id })).status, 200);
  assert.equal(w.memory.style(id), undefined);
  assert.deepEqual(styleOf(w.root, "tide")!.style, kept, "the post keeps its own");
});
test("a series is started, numbered and deleted, and holds on to its style meanwhile", async () => {
  const w = await world(), one = () => w.memory.series()[0];
  refused(await w.press("styles/start", { name: "Lost at sea" }), /Choose the style/);
  refused(await w.press("styles/start", { name: " ", style: BUILT_IN }), /name/);
  const { go } = await w.press("styles/copy", { id: BUILT_IN }), style = go!.split("=")[1];
  assert.equal((await w.press("styles/start", { name: "Lost at sea", style })).status, 200);
  refused(await w.press("styles/start", { name: "lost at SEA", style }), /already a series/);
  assert.deepEqual([one().name, one().style, one().next], ["Lost at sea", style, 1]);
  assert.match((await w.press("styles/number", { id: one().id, next: "12" })).say!, /number 12/);
  for (const next of ["0", "-3", "1.5", "", "x"]) refused(await w.press("styles/number", { id: one().id, next }), /1, 2, 3/);
  assert.equal(one().next, 12);
  assert.equal((await w.press("styles/use", { style: `series:${one().id}` })).go, "/create");
  assert.match(await w.page(), /The next directions are for number 12/);
  refused(await w.press("styles/delete", { id: style }), /“Lost at sea” is a series told in it/);
  await w.press("styles/end", { id: one().id });
  assert.deepEqual(w.memory.series(), []);
  assert.equal(w.memory.choices().style, undefined);
  assert.equal((await w.press("styles/delete", { id: style })).status, 200);
});
test("no button works without the secret of the page, or from another site", async () => {
  const w = await world(), before = JSON.stringify([w.memory.styles(), w.memory.series(), w.memory.choices()]);
  for (const name of ["use", "unuse", "hide", "show", "copy", "change", "delete", "start", "number", "end"]) {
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
  assert.match(html, /Its number in “Lost at sea”/);
  assert.match(html, /approve the look and the voice again/);
  assert.doesNotMatch(html, /the same number/);
  for (const number of ["0", "", "2.5", "99999", "x"]) refused(await w.press("look/number", { slug: "tide", number }), /1, 2, 3/);
  await w.press("look/number", { slug: "tide", number: "3" });
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words", "look", "voice"], "the same number changes nothing");
  assert.match((await w.press("look/number", { slug: "tide", number: "4" })).say!, /drawn again/);
  assert.deepEqual((await loadStory(w.root, "tide")).series, { name, number: 4 });
  assert.deepEqual((await loadStory(w.root, "tide")).lines, tide().lines);
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words"]);
  assert.match(await page(), /<a href="\/post\/other">other<\/a> has the same number/);
  assert.doesNotMatch(await page(), /elsewhere/);
  const before = readFileSync(join(w.root, "topics/tide/story.ts"), "utf8");
  w.memory.addJob({ kind: "design", what: "Designing", slug: "tide" }, ctx.now);
  refused(await w.press("look/number", { slug: "tide", number: "5" }), /already being done/);
  assert.equal(readFileSync(join(w.root, "topics/tide/story.ts"), "utf8"), before);
});
test("a post in no series has no such field, and none can be sent for it", async () => {
  const w = await world();
  w.post("tide");
  w.memory.approve("tide", "words", (await stateOf(w.memory, w.root, "tide")).prints.words, w.ctx.now);
  assert.doesNotMatch((await lookStep.page(w.ctx, { slug: "tide", query: new URLSearchParams() })).body, /Its number in/);
  refused(await w.press("look/number", { slug: "tide", number: "5" }), /in no series/);
});
test("a style that can't be read is said on every page of its post, and nothing goes on without it", async () => {
  const w = await world();
  w.post("tide");
  w.put({ "topics/tide/style.json": `{"id":"sea-chart","style":{}}` });
  assert.match((await w.send("GET", "/create/tide/words")).body, /style of this post can’t be read[^]*Take that file away/);
  refused(await w.press("words/write", { slug: "tide" }), /style of this post can’t be read/);
  assert.deepEqual(w.asked, []);
  w.memory.approve("tide", "words", (await stateOf(w.memory, w.root, "tide")).prints.words, w.ctx.now);
  assert.match((await w.send("GET", "/create/tide/look")).body, /style of this post can’t be read/);
  refused(await w.press("look/design", { slug: "tide" }), /style of this post can’t be read/);
  assert.deepEqual(w.asked, []);
});
