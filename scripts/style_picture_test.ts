// No style without a picture: which one it has, what is said of where it is from, and what stands in its place when there is none.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CSS } from "./look/css";
import { type AnyStyle, type Deck, type Kept } from "./styles";
import { FIRST } from "./styles-first";
import { coverOf, creditsOf, EXAMPLES, pictureOf, shotOf, SIZES, wideOf } from "./wizard/style-picture";
import { copyThumb, dropThumb, keepMine, thumbOf, THUMBS } from "./wizard/style-thumb";
import { jpegOf, setUp } from "./wizard/testing";

const OWN = "own-0123456789", OTHER = "own-aaaaaaaaaa", [SEA] = FIRST, seaChart = SEA.style;
const kept = (more: Partial<Kept> = {}): Kept => ({ id: OWN, style: { ...seaChart, name: "Mine" }, own: true, hidden: false, ...more });
const builtIn = (id: string): Kept => ({ id, style: FIRST.find((f) => f.id === id)!.style, own: false, hidden: false });
const { seconds: _s, frame: _f, movement: _m, words: _w, ...rest } = seaChart, DECK = { ...rest, name: "One a slide", for: "carousel", words: { place: "fixed", how: "Large" }, slides: [5, 7] } as unknown as Deck;
const project = () => { const w = setUp(); mkdirSync(join(w.root, THUMBS), { recursive: true }); return { ...w, thumb: (name: string) => writeFileSync(join(w.root, THUMBS, name), jpegOf("red")) }; };

test("a style shows its owner's own picture, then a post, then what it was learned from, then an example, and last a drawn cover", () => {
  const w = project(), posts = [{ slug: "none", title: "No pictures" }, { slug: "tide", title: "The <tide>" }], is = (p = posts) => pictureOf(w.root, kept(), p);
  assert.deepEqual([is([]).from, is([]).src], ["cover", undefined]);
  w.thumb(`${OWN}-drawn.jpg`);
  assert.deepEqual([is([]).from, is([]).src?.split("?")[0], is([]).says], ["drawn", `/styles/thumb/${OWN}/drawn`, "An example Jauntcut drew in this style."]);
  w.thumb(`${OWN}.jpg`);
  assert.deepEqual([is([]).from, is([]).src, is([]).says], ["collage", `/styles/thumb/${OWN}`, "Pictures from the post this style was learned from."]);
  assert.equal(is().from, "collage", "a post without pictures shows nothing");
  w.put({ "out/stories/tide/2.png": "x", "out/stories/tide/1.png": "x" });
  assert.match(is().src!, /^\/picture\/tide\/1\?/);
  assert.deepEqual([is().from, is().says], ["post", "Picture from your video “The <tide>”."]);
  w.thumb(`${OWN}-mine.jpg`);
  assert.deepEqual([is().from, is().src?.split("?")[0], is().says], ["mine", `/styles/thumb/${OWN}/mine`, "Your own picture."]);
  assert.doesNotMatch(shotOf(is(), kept().style), /<tide>/);
});
test("a picture that is damaged is as good as none", () => {
  const w = project();
  writeFileSync(join(w.root, THUMBS, `${OWN}.jpg`), "this is no picture");
  assert.equal(pictureOf(w.root, kept(), []).from, "cover");
  w.thumb(`${OWN}-drawn.jpg`);
  assert.equal(pictureOf(w.root, kept(), []).from, "drawn");
});
test("a built-in style has the example that comes with the app, and the post it was taken from where that is here", () => {
  const w = project();
  for (const { id } of FIRST) assert.deepEqual([pictureOf(w.root, builtIn(id), []).from, pictureOf(w.root, builtIn(id), []).src], ["example", `/styles/example/${id}`], id);
  w.put({ [`out/stories/${SEA.seen}/1.png`]: "x" });
  assert.match(pictureOf(w.root, builtIn(SEA.id), [{ slug: SEA.seen!, title: "The lost wave" }]).src!, new RegExp(`^/picture/${SEA.seen}/1`));
});
test("the examples are there for every built-in style, small, tall, and with whose photos are in them", () => {
  const size = (b: Buffer) => { for (let i = 2; ; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; };
  assert.deepEqual(readdirSync(EXAMPLES).sort(), [...FIRST.map((f) => `${f.id}.jpg`), "credits.json"].sort());
  for (const { id } of FIRST) {
    const file = join(EXAMPLES, `${id}.jpg`);
    assert.deepEqual(size(readFileSync(file)), [720, 1280], id);
    assert.ok(statSync(file).size < 150_000, `${id} is ${statSync(file).size} bytes`);
    const credits = creditsOf(id);
    assert.ok(credits.length, `${id} names nothing`);
    for (const c of credits) assert.ok(c.title && c.by && c.licence && /^https:\/\//.test(c.page) && (!/^CC/.test(c.licence) || c.terms), `${id}: ${JSON.stringify(c)}`);
  }
  assert.deepEqual(creditsOf("nobody"), []);
  assert.match(readFileSync(join(EXAMPLES, "../../.gitignore"), "utf8"), /^!brand\/styles\/\*\.jpg$/m, "else they never reach another Mac");
});
test("a copy of a built-in style shows the same example and says whose it is, with its credits", () => {
  const w = project();
  copyThumb(w.root, "red-line", OWN);
  const is = pictureOf(w.root, kept(), []);
  assert.deepEqual([is.from, is.src, is.says], ["example", "/styles/example/red-line", "An example Jauntcut drew in the style “Red line photos”."]);
  assert.deepEqual(is.credits, creditsOf("red-line"));
  copyThumb(w.root, OWN, OTHER);
  assert.equal(pictureOf(w.root, kept({ id: OTHER }), []).src, "/styles/example/red-line", "and so does a copy of the copy");
  writeFileSync(join(w.root, THUMBS, `${OWN}-as.txt`), "../../secret");
  assert.equal(pictureOf(w.root, kept(), []).from, "cover", "only the name of a style that is there");
});
test("a copy takes every picture along, and deleting a style leaves none", () => {
  const w = project();
  for (const f of [`${OWN}.jpg`, `${OWN}-mine.jpg`, `${OWN}-drawn.jpg`]) w.thumb(f);
  copyThumb(w.root, OWN, OTHER);
  assert.deepEqual(readdirSync(join(w.root, THUMBS)).filter((f) => f.startsWith(OTHER)), [`${OTHER}-drawn.jpg`, `${OTHER}-mine.jpg`, `${OTHER}.jpg`]);
  dropThumb(w.root, OWN);
  assert.deepEqual(readdirSync(join(w.root, THUMBS)).filter((f) => f.startsWith(OWN)), []);
  symlinkSync(join(w.root, "elsewhere"), join(w.root, THUMBS, `${OWN}-mine.jpg`));
  assert.equal(thumbOf(w.root, OWN, "mine"), undefined, "a link is no picture");
});
test("a picture of your own is made small, in the shape of the card, and is refused when it is none", async () => {
  const w = project();
  await keepMine(w.root, OWN, jpegOf("testsrc=s=1200x900"), "video");
  const jpeg = readFileSync(thumbOf(w.root, OWN, "mine")!);
  assert.ok(jpeg.length < 60_000, String(jpeg.length));
  await assert.rejects(keepMine(w.root, OTHER, Buffer.from("<svg>".repeat(50)), "video"), /not a usable picture/);
  await assert.rejects(keepMine(w.root, OTHER, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 1), Buffer.from([0xff, 0xd9])]), "video"), /not a usable picture/);
  await assert.rejects(keepMine(w.root, "sea-chart", jpegOf("red"), "video"), /built-in/);
  assert.deepEqual(readdirSync(join(w.root, THUMBS)), [`${OWN}-mine.jpg`], "nothing half done is left");
  assert.ok(!existsSync(join(w.root, "brand")));
});

// ---- the drawn cover ----
const cover = (name: string, more: Partial<AnyStyle> = {}, id = OWN) => coverOf({ id, style: { ...seaChart, name, ...more } as AnyStyle });
test("a cover has the name in full as text, and one bar for each step of the story", () => {
  const html = cover(`"><script>x</script>`);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
  assert.equal(html.match(/<rect /g)?.length, seaChart.told.length);
  assert.doesNotMatch(html, /style="|No example/);
  assert.match(html, /aria-hidden="true"/, "the name stands below it already");
});
test("the letters of a cover are as large as the longest word and the whole name leave room for", () => {
  const at = (name: string) => Number(/ t(\d)/.exec(cover(name))![1]);
  assert.equal(at("Maps"), 0);
  assert.equal(at("Bolt-on fixes until it's real"), 0, "four short lines have room");
  assert.ok(at("How the people of one small street came to rebuild all of their houses") > at("Red line"));
  for (const name of ["Maps", "Paper map", "Extraordinarily", "Dark photos and diagrams", "WWWWWWWWWW MMMMM", "Internationalisation of everything alive"]) {
    const size = SIZES[at(name)];
    for (const w of name.split(" ")) assert.ok(wideOf(w) * size <= 82, `“${w}” does not fit at ${size}`);
  }
  assert.equal(at("Donaudampfschifffahrtsgesellschaftskapit"), SIZES.length - 1, "one endless word is broken at the smallest size");
});
test("the ground of a cover is a colour the style speaks of, or else always the same one for the same style", () => {
  const ground = (html: string) => / g-(\w+)/.exec(html)![1];
  assert.equal(ground(cover("A", { shown: "Large shapes in warm red and black" })), "red");
  assert.equal(ground(cover("A", { shown: "Dark scenes at night, with one yellow lamp" })), "night");
  const plain = { shown: "Simple shapes", holds: "One line", words: { ...seaChart.words, how: "Large" } };
  assert.equal(ground(cover("A", plain)), ground(cover("B", plain)));
  assert.ok(new Set(["0", "1", "2", "3", "4", "5", "6", "7"].map((n) => ground(cover("A", plain, `own-${n.repeat(10)}`)))).size > 2);
  for (const g of new Set([...CSS.matchAll(/\.g-(\w+)\{/g)].map((m) => m[1]))) assert.ok(g);
});
test("white or dark letters can be read on every ground of a cover", () => {
  const lum = (hex: string) => { const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const all = [...CSS.matchAll(/\.g-(\w+)\{--g:#(\w{6});--on:#(\w{6})/g)];
  assert.ok(all.length >= 6);
  for (const [, name, a, b] of all) { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); assert.ok((x + 0.05) / (y + 0.05) >= 4.5, name); }
});
test("a carousel style has the same cover in its own shape", () => {
  assert.match(shotOf(pictureOf(project().root, { ...kept(), style: DECK }, []), DECK), /class="face cover/);
  assert.match(pictureOf(project().root, { ...kept(), style: DECK }, []).says, /Your first carousel in it will show here\.$/);
});
