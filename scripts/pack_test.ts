// The folder for posting by hand: that it holds the exact files and words, and is not there when anything
// is wrong. No network.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { Memory } from "./memory";
import { dayOf } from "./next-step";
import { pack } from "./pack";
import { passed } from "./post-files";
import { hadPaid, type PlanChoices, seen } from "./voice-plan";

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
  return { root, read, make: (views?: boolean) => pack("tide", root, now, views), list: () => (existsSync(join(root, "out/packs/tide")) ? readdirSync(join(root, "out/packs/tide")).sort() : []) };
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

test("with real photos the descriptions written from the pictures go out, and an empty one is refused", async () => {
  const s = carousel(), alts = (texts: string[]) => writeFileSync(join(s.root, "topics/tide/alts.json"), JSON.stringify(Object.fromEntries(texts.map((text, i) => [i + 1, { text, of: "x" }]))));
  writeFileSync(join(s.root, "topics/tide/photos.json"), "{}");
  utimesSync(join(s.root, "topics/tide/photos.json"), new Date("2020-01-01"), new Date("2020-01-01"));
  alts(["A gate of red stone", "A tower", "A wall", "A well", ""]);
  assert.match((await s.make()).problems.join(), /slide 5 has no description of the picture/);
  alts(["A gate of red stone", "A tower", "A wall", "A well", "A lamp"]);
  assert.deepEqual((await s.make()).problems, []);
  assert.match(s.read("descriptions.txt"), /1\. A gate of red stone\n+2\. A tower\n[^]*5\. A lamp/);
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
  for (const words of ["Slow &lt;b&gt;days&lt;/b&gt; in Galle &amp; around.", "slide-01.jpg", "slide-05.jpg", "The tower of the fort", "How to post “Galle”", "Archive the post “", "(tide): run npm run post-topic tide."]) assert.ok(page.includes(words), words);
  assert.ok(!page.includes("<b>days"));
  assert.doesNotMatch(page, /npm run results/, "its views are added in the app");
  assert.match(page, /Once it is posted everywhere, archive it\. Copy these instructions/);
  assert.doesNotMatch(page, /\bviews\b/i, "views are put away: later.ts");
  await s.make(true);
  const withViews = s.read("steps.html");
  assert.ok(withViews.includes("open this post in Jauntcut and add its views"));
  assert.match(withViews, /Once it is posted everywhere and you have added its views, archive it\./, "one that is archived has no page to add them on");
  assert.doesNotMatch(withViews, /npm run results/);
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

test("a story needs only its words", async () => {
  const s = video("story", PAID), { problems } = await s.make();
  assert.deepEqual(problems, []);
  assert.deepEqual(s.list(), ["caption.txt", "steps.html", "tide.mp4"]);
  assert.ok(readFileSync(join(s.root, "out/packs/tide/tide.mp4")).equals(film));
  assert.match(s.read("steps.html"), /Turn on the AI label/);
  assert.doesNotMatch(s.read("steps.html"), /YouTube/);
  assert.match(s.read("steps.html"), /How to post “The wave”/);
});
test("news past the day it was good until is not packed, whatever kind of post it is", async () => {
  for (const make of [(until: string) => video("story", `${PAID}, goodUntil: ${until}`), (until: string) => video("reel", `, goodUntil: ${until}`), (until: string) => carousel({ post: `export const post = { goodUntil: ${until} };` })]) {
    const s = make('"2026-12-25"');
    assert.deepEqual((await s.make()).problems, [], "the day itself still counts");
    assert.match(s.read("steps.html"), /If you post after <b>25 December 2026<\/b>, check the facts again first/);
    assert.match((await make('"2026-12-24"').make()).problems.join(), /good until 2026-12-24/);
    assert.match((await make('"soon"').make()).problems.join(), /"soon".*not a day/);
  }
});
test("a video whose sources were read too long ago is not packed, and one whose sources have no day says so", async () => {
  const from = (checked?: string) => video("story", PAID, { body: STORY.replace(/ };\s*$/, `, sources: ${JSON.stringify([{ claim: "fare", url: "https://example.org/fare", backs: [], ...(checked ? { checked } : {}) }])} };`) });
  assert.match((await from("2026-11-24").make()).problems.join(), /example\.org\/fare: checked 31 days ago, 30 at most/);
  const fresh = from("2026-11-25"), undated = from();
  assert.deepEqual((await fresh.make()).problems, []);
  assert.match(fresh.read("steps.html"), /If you post after <b>25 December 2026<\/b>, check the facts again first/);
  assert.doesNotMatch(fresh.read("steps.html"), /no check date/);
  const { problems, undated: many } = await undated.make();
  assert.deepEqual([problems, many], [[], 1]);
  assert.match(undated.read("steps.html"), /We do not know when 1 source was last read\. Its facts may be old\. Check them again before posting\./);
});
test("with a YouTube title it has YouTube's words and steps too", async () => {
  const s = video("story", `${PAID}, youtube: { title: "The wave", category: "education" }`);
  assert.deepEqual((await s.make()).problems, []);
  assert.equal(s.read("youtube-title.txt"), "The wave");
  assert.equal(s.read("youtube-description.txt"), "A wave. #japan");
  const page = s.read("steps.html");
  for (const words of ["YouTube Studio", "Education", "AI use", "Share it.", "choose Public"]) assert.ok(page.includes(words), words);
  assert.doesNotMatch(page, /schedule/i);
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
test("once the plan was looked at, a date in post.ts does not vouch for a recording of a day that was not paid", async () => {
  const s = video("story", PAID), day = statSync(join(s.root, "public/tide/voice.mp3")).mtime, on = dayOf(day), next = dayOf(new Date(day.getTime() + 86_400_000));
  const know = (change: (c: PlanChoices) => PlanChoices) => { const m = new Memory(s.root); m.choose(change(m.choices())); m.close(); };
  assert.deepEqual((await s.make()).problems, [], "nothing was ever asked: the date in post.ts is all there is");
  know((c) => seen(c, { tier: "creator", status: "active" }, next));
  assert.match((await s.make()).problems.join(), /no paid ElevenLabs plan on the day the voice was recorded/);
  assert.deepEqual(s.list(), []);
  know((c) => hadPaid(c, on));
  assert.deepEqual((await s.make()).problems, [], "its owner said so");
  know((c) => seen(c, { tier: "free", status: "free" }, next));
  assert.deepEqual((await s.make()).problems, [], "free later takes nothing from it");
});
test("a post that did not pass a check is refused, with the reason", async () => {
  assert.match((await video("story", PAID, { unchecked: true }).make()).problems.join(), /has not passed its last check/);
  assert.match((await video("story").make()).problems.join(), /paidVoiceSince/);
  assert.match((await video("story", `${PAID}, generated: { instagram: false, youtube: false }`).make()).problems.join(), /label/);
  const s = video("reel");
  rmSync(join(s.root, "topics/tide/post.ts"));
  await assert.rejects(s.make(), /topics\/tide\/post\.ts.*caption/s);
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
