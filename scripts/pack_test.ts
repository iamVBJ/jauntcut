// The folder for posting by hand: that it holds the exact files and words, and is not there when anything
// is wrong. No network, no accounts.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { pack } from "./pack";
import { passed } from "./post-files";

const roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const now = new Date("2026-12-25T12:00:00Z"), old = new Date("2026-12-20T10:00:00Z"), later = new Date("2026-12-21T10:00:00Z");
const folder = (files: Record<string, string | Buffer>, made: Record<string, string | Buffer>) => {
  const root = mkdtempSync(join(tmpdir(), "pack-"));
  roots.push(root);
  for (const [all, when] of [[files, old], [made, later]] as const)
    for (const [f, body] of Object.entries(all)) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), body);
      utimesSync(join(root, f), when, when);
    }
  const read = (f: string) => readFileSync(join(root, "out/packs/tide", f), "utf8");
  return { root, read, make: () => pack("tide", root, now), list: () => (existsSync(join(root, "out/packs/tide")) ? readdirSync(join(root, "out/packs/tide")).sort() : []) };
};
const made = (args: string[], name: string) => {
  const dir = mkdtempSync(join(tmpdir(), "made-"));
  roots.push(dir);
  execFileSync("ffmpeg", ["-v", "error", ...args, join(dir, name)]);
  return readFileSync(join(dir, name));
};
const film = made(["-f", "lavfi", "-i", "color=navy:s=1080x1920:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart"], "a.mp4");
const jpg = (colour: string) => made(["-f", "lavfi", "-i", `color=${colour}:s=1080x1350`, "-frames:v", "1", "-update", "1", "-pix_fmt", "yuvj420p", "-bitexact"], "a.jpg");
const colours = ["red", "green", "blue", "white", "navy"].map(jpg);

// ---- carousels ----
const CAPTION = "Slow <b>days</b> in Galle & around.\n\n#galle #srilanka";
const slide = (kind: string, what: string, words = `About the ${what}`) => ({ kind, alt: `The ${what} of the fort`, words: { a: words } });
const facts = (checked: string) => [{ claim: "fare", url: "https://example.org/fare", checked, backs: ["Rs 100 a seat"] }];
const carousel = (change: { caption?: string; checked?: string; post?: string } = {}) => folder({
  "topics/tide/carousel.ts": `export const carousel = ${JSON.stringify({ slug: "tide", title: "Galle", type: "tips", slides: [slide("cover", "gate"), slide("tip", "tower", "Rs 100 a seat"), slide("tip", "wall"), slide("tip", "well"), slide("summary", "lighthouse")], caption: change.caption ?? CAPTION, facts: facts(change.checked ?? "2026-12-20") })};`,
  "topics/tide/slides.tsx": "", ...(change.post ? { "topics/tide/post.ts": change.post } : {}),
}, {
  ...Object.fromEntries(colours.map((c, i) => [`out/carousels/tide/${i + 1}.jpg`, c])), "out/carousels/tide/caption.txt": `${change.caption ?? CAPTION}\n`,
});

test("a carousel needs no post.ts, and its slides, words and steps are in one folder", async () => {
  const s = carousel(), { problems, dir } = await s.make();
  assert.deepEqual(problems, []);
  assert.equal(dir, join(s.root, "out/packs/tide"));
  assert.deepEqual(s.list(), ["caption.txt", "descriptions.txt", "slide-01.jpg", "slide-02.jpg", "slide-03.jpg", "slide-04.jpg", "slide-05.jpg", "steps.html"]);
  colours.forEach((c, i) => assert.ok(readFileSync(join(dir!, `slide-0${i + 1}.jpg`)).equals(c), `slide ${i + 1}`));
  assert.equal(s.read("caption.txt"), CAPTION, "exactly the caption, so all of it can be copied");
  assert.match(s.read("descriptions.txt"), /1\. The gate of the fort\n+2\. The tower/);
  const page = s.read("steps.html");
  for (const words of ["Slow &lt;b&gt;days&lt;/b&gt; in Galle &amp; around.", "slide-01.jpg", "slide-05.jpg", "The tower of the fort", "npm run results tide", "npm run post-topic tide"]) assert.ok(page.includes(words), words);
  assert.ok(!page.includes("<b>days"));
  assert.doesNotMatch(page, /YouTube/);
  assert.equal(page.match(/src="data:image\/jpeg;base64,/g)?.length, 5, "small pictures, to tap them in order");
  assert.doesNotMatch(page, /(src|href)="http/, "it loads nothing from anywhere");
});
test("it says until which day its facts are fresh", async () => {
  const s = carousel({ checked: "2026-12-01" });
  assert.deepEqual((await s.make()).problems, []);
  assert.match(s.read("steps.html"), /31 December 2026/);
  const stale = carousel({ checked: "2026-11-01" });
  assert.match((await stale.make()).problems.join(), /checked 54 days ago/);
  assert.deepEqual(stale.list(), []);
});
test("a planned day counts for the facts, and one that has passed does not", async () => {
  const at = (when: string) => ({ checked: "2026-12-20", post: `export const post = { at: "${when}" };` });
  assert.match((await carousel(at("2027-02-10T18:30:00+05:30")).make()).problems.join(), /checked 52 days ago/);
  assert.match((await carousel(at("2027-01-10T18:30:00")).make()).problems.join(), /time zone/);
  const past = carousel(at("2026-12-10T18:30:00+05:30"));
  assert.deepEqual((await past.make()).problems, []);
  assert.doesNotMatch(past.read("steps.html"), /planned for/);
});
test("the app takes five hashtags, so more are refused", async () => {
  const tags = (n: number) => `Galle ${[..."abcdef"].slice(0, n).map((l) => `#galle${l}`).join(" ")}`;
  assert.deepEqual((await carousel({ caption: tags(5) }).make()).problems, []);
  assert.match((await carousel({ caption: tags(6) }).make()).problems.join(), /6 hashtags.*5/);
});
test("a folder from before goes when the post no longer passes", async () => {
  const s = carousel();
  await s.make();
  writeFileSync(join(s.root, "out/packs/tide/note.txt"), "old");
  await s.make();
  assert.ok(!s.list().includes("note.txt"), "it is made afresh");
  writeFileSync(join(s.root, "topics/tide/slides.tsx"), "changed");
  assert.match((await s.make()).problems.join(), /slides\.tsx changed after/);
  assert.deepEqual(s.list(), []);
});

// ---- videos ----
const STORY = 'export const story = { slug: "tide", title: "The wave" };', REEL = 'export const reel = { slug: "tide" };';
const post = (more: string) => `export const post = { caption: "A wave. #japan"${more} };`;
const video = (main: "story" | "reel", more = "", change: { body?: string; files?: Record<string, string>; unchecked?: boolean } = {}) => {
  const s = folder({ [`topics/tide/${main}.ts`]: change.body ?? (main === "story" ? STORY : REEL), "topics/tide/scenes.tsx": "", "public/tide/voice.mp3": "voice", "topics/tide/post.ts": post(more) }, { "out/instagram/tide.mp4": film, ...change.files });
  if (!change.unchecked) passed(s.root, "tide");
  return s;
};
const PAID = ', paidVoiceSince: "2026-12-19"';

test("a story needs only its words: no account and no time", async () => {
  const s = video("story", PAID), { problems } = await s.make();
  assert.deepEqual(problems, []);
  assert.deepEqual(s.list(), ["caption.txt", "steps.html", "tide.mp4"]);
  assert.ok(readFileSync(join(s.root, "out/packs/tide/tide.mp4")).equals(film));
  assert.match(s.read("steps.html"), /Turn on the AI label/);
  assert.doesNotMatch(s.read("steps.html"), /YouTube/);
});
test("news past the day it was good until is not packed, whatever kind of post it is", async () => {
  for (const make of [(until: string) => video("story", `${PAID}, goodUntil: ${until}`), (until: string) => video("reel", `, goodUntil: ${until}`), (until: string) => carousel({ post: `export const post = { goodUntil: ${until} };` })]) {
    const s = make('"2026-12-25"');
    assert.deepEqual((await s.make()).problems, [], "the day itself still counts");
    assert.match(s.read("steps.html"), /fresh until <b>25 December 2026/);
    assert.match((await make('"2026-12-24"').make()).problems.join(), /good until 2026-12-24/);
    assert.match((await make('"soon"').make()).problems.join(), /"soon".*not a day/);
  }
  assert.match((await video("story", `${PAID}, goodUntil: "2026-12-30", at: "2027-01-02T18:30:00+05:30"`).make()).problems.join(), /good until 2026-12-30/, "nor planned for later");
});
test("with a YouTube title it has YouTube's words and steps too", async () => {
  const s = video("story", `${PAID}, youtube: { title: "The wave", category: "education" }, at: "2027-01-26T18:30:00+05:30", to: ["nobody"]`);
  assert.deepEqual((await s.make()).problems, []);
  assert.equal(s.read("youtube-title.txt"), "The wave");
  assert.equal(s.read("youtube-description.txt"), "A wave. #japan");
  const page = s.read("steps.html");
  for (const words of ["YouTube Studio", "Education", "AI use", "26 January 2027", "18:30"]) assert.ok(page.includes(words), words);
  assert.match((await video("story", `${PAID}, youtube: { title: "${"x".repeat(101)}", category: "travel" }`).make()).problems.join(), /101 letters/);
});
test("a reel whose song is added in the app can be posted this way, with how to line it up", async () => {
  const body = 'export const reel = { slug: "tide", music: { song: "x", mode: "instagram" } };', card = "tide: add the audio in Instagram\nSong:   Funky <Town>\n";
  const s = video("reel", "", { body, files: { "out/instagram/tide-audio.txt": card } });
  assert.deepEqual((await s.make()).problems, []);
  assert.equal(s.read("add-the-song.txt"), card);
  assert.match(s.read("steps.html"), /Funky &lt;Town&gt;/);
  assert.match((await video("reel", "", { body }).make()).problems.join(), /tide-audio\.txt is missing/);
});
test("what would be refused for sending is refused here too", async () => {
  assert.match((await video("story", PAID, { unchecked: true }).make()).problems.join(), /has not passed its last check/);
  assert.match((await video("story").make()).problems.join(), /paidVoiceSince/);
  assert.match((await video("story", `${PAID}, generated: { instagram: false, youtube: false }`).make()).problems.join(), /label/);
  const s = video("reel");
  rmSync(join(s.root, "topics/tide/post.ts"));
  await assert.rejects(s.make(), /topics\/tide\/post\.ts.*caption/s);
});
test("a post that already went out from here is said, so it is not put up twice", async () => {
  const s = video("reel");
  mkdirSync(join(s.root, "posts"));
  writeFileSync(join(s.root, "posts/tide.json"), JSON.stringify({ "places-ig": { at: "2027-01-10T18:30:00+05:30", done: true }, other: { at: "2027-01-10T18:30:00+05:30", done: true, cancelled: true } }));
  const { notes } = await s.make();
  assert.match(notes.join(), /already sent.*places-ig/);
  assert.doesNotMatch(notes.join(), /other/);
  assert.match(s.read("steps.html"), /places-ig/);
});

test("a post whose sending stopped halfway is not said to go out by itself", async () => {
  const s = video("reel");
  mkdirSync(join(s.root, "posts"));
  writeFileSync(join(s.root, "posts/tide.json"), JSON.stringify({ "places-ig": { at: "2027-01-10T18:30:00+05:30", done: false } }));
  const { notes } = await s.make();
  assert.match(notes.join(), /places-ig stopped halfway/);
  assert.doesNotMatch(notes.join(), /already sent|by itself/);
});

test("the command says where the folder is, and exits with an error when there is none", () => {
  const run = (root: string, ...args: string[]) => {
    const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/pack.ts"), ...args], { cwd: root, encoding: "utf8" });
    return { exit: r.status, said: r.stdout + r.stderr };
  };
  const good = video("reel"), ok = run(good.root, "tide");
  assert.equal(ok.exit, 0, ok.said);
  assert.match(ok.said, /out\/packs\/tide/);
  const bad = run(video("reel", "", { unchecked: true }).root, "tide");
  assert.equal(bad.exit, 1);
  assert.match(bad.said, /FAIL  the video has not passed/);
  assert.match(bad.said, /no folder was made/);
  // Reached through a linked folder it still has to run, and not end well without doing anything.
  symlinkSync(resolve("scripts"), join(good.root, "scripts"));
  const linked = spawnSync(resolve("node_modules/.bin/tsx"), ["scripts/pack.ts", "tide"], { cwd: good.root, encoding: "utf8" });
  assert.match(linked.stdout, /out\/packs\/tide/);
  for (const args of [[], ["../x"], ["nowhere"]]) assert.equal(run(good.root, ...args).exit, 1);
});
