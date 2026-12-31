// Where each post stands and what comes next, worked out from real files in a folder of its own.
// Nothing is drawn or recorded.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { estimateVoice } from "../src/story/timing";
import { Memory } from "./memory";
import { type Step, stepOf } from "./next-step";
import { pack } from "./pack";
import { passed } from "./post-files";
import { checkScript } from "./script-rules";

const repo = resolve(__dirname, ".."), roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const NOW = new Date("2026-12-25T12:00:00Z");

const folder = () => {
  const root = mkdtempSync(join(tmpdir(), "status-"));
  roots.push(root);
  mkdirSync(join(root, "src"));
  cpSync(join(repo, "topics/_template"), join(root, "topics/_template"), { recursive: true });
  let clock = new Date("2026-12-20T10:00:00Z").getTime();
  // Each call is a minute after the one before, so what was made from what is never in doubt.
  const touch = (f: string) => utimesSync(join(root, f), new Date(clock), new Date(clock));
  const put = (files: Record<string, string | Buffer>) => {
    clock += 60_000;
    for (const [f, body] of Object.entries(files)) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), body);
      touch(f);
    }
  };
  const step = (slug = "tide") => stepOf(slug, root, NOW);
  const run = (script: string, ...args: string[]) => {
    const r = spawnSync(join(repo, "node_modules/.bin/tsx"), [join(repo, "scripts", script), ...args], { cwd: root, encoding: "utf8" });
    return { exit: r.status, said: r.stdout + r.stderr };
  };
  const packed = async () => {
    const { problems } = await pack("tide", root, NOW);
    assert.deepEqual(problems, []);
    clock += 60_000;
    touch("out/packs/tide/steps.html");
  };
  return { root, put, step, run, packed, remove: (f: string) => rmSync(join(root, f), { recursive: true }), read: (f: string) => readFileSync(join(root, f), "utf8"), has: (f: string) => existsSync(join(root, f)) };
};
const says = (s: Step, stage: RegExp, next: RegExp) => {
  assert.match(s.stage, stage, `${s.stage} | ${s.next}`);
  assert.match(s.next, next, `${s.stage} | ${s.next}`);
};
const made = (args: string[], name: string) => {
  const dir = mkdtempSync(join(tmpdir(), "made-"));
  roots.push(dir);
  execFileSync("ffmpeg", ["-v", "error", ...args, join(dir, name)]);
  return readFileSync(join(dir, name));
};
const film = made(["-f", "lavfi", "-i", "color=navy:s=1080x1920:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart"], "a.mp4");
const jpg = made(["-f", "lavfi", "-i", "color=red:s=1080x1350", "-frames:v", "1", "-update", "1", "-pix_fmt", "yuvj420p", "-bitexact"], "a.jpg");

// ---- carousels ----
const slide = (kind: string, what: string) => ({ kind, alt: `The ${what} of the fort`, words: { a: `About the ${what}` } });
const SLIDES = [slide("cover", "gate"), slide("tip", "tower"), slide("tip", "wall"), slide("tip", "well"), slide("summary", "lighthouse")];
const carousel = (change: object = {}) => `export const carousel = ${JSON.stringify({ slug: "tide", title: "Galle", type: "tips", slides: SLIDES, caption: "Slow days in Galle. #galle", facts: [], ...change })};`;

test("a carousel is followed from its first word to filing away", async () => {
  const s = folder();
  s.put({ "topics/tide/carousel.ts": carousel({ slides: [], caption: "" }) });
  says(await s.step(), /started/, /topics\/tide\/carousel\.ts.*npm run carousel tide check/);
  s.put({ "topics/tide/carousel.ts": carousel({ caption: "" }) });
  says(await s.step(), /1 problem in the words/, /npm run carousel tide check/);
  s.put({ "topics/tide/carousel.ts": carousel() });
  says(await s.step(), /words are ready/, /topics\/tide\/slides\.tsx.*npm run carousel tide look/);
  s.put({ "topics/tide/slides.tsx": 'import land from "./map.json";' });
  says(await s.step(), /map/, /npm run map tide/);
  s.put({ "topics/tide/map.json": "[]" });
  says(await s.step(), /designed/, /npm run carousel tide look/);
  s.put({ "out/carousels/tide/look.jpg": jpg });
  says(await s.step(), /drawn/, /out\/carousels\/tide\/look\.jpg.*npm run carousel tide$/);
  s.put({ "out/carousels/tide/caption.txt": "Slow days in Galle. #galle\n", ...Object.fromEntries(SLIDES.map((_, i) => [`out/carousels/tide/${i + 1}.jpg`, jpg])) });
  says(await s.step(), /ready to pack/, /npm run pack tide/);
  await s.packed();
  says(await s.step(), /packed/, /out\/packs\/tide\/steps\.html.*npm run results tide/);
  s.put({ "results.json": JSON.stringify([{ post: "tide", where: "insta", kind: "tip", format: "carousel", posted: "2026-12-10", read: "2026-12-20", views: 10 }]) });
  says(await s.step(), /results/, /npm run post-topic tide/);
});
test("a post is out as soon as it is noted as posted, wherever that was, and ready again when the note is taken back", async () => {
  const s = folder(), at = async () => { const { phase, stage, next } = await s.step(); return { phase, stage, next }; };
  s.put({
    "topics/tide/carousel.ts": carousel(), "topics/tide/slides.tsx": "", "topics/tide/map.json": "[]", "out/carousels/tide/look.jpg": jpg,
    "out/carousels/tide/caption.txt": "Slow days in Galle. #galle\n", ...Object.fromEntries(SLIDES.map((_, i) => [`out/carousels/tide/${i + 1}.jpg`, jpg])),
  });
  await s.packed();
  const ready = await at(), memory = new Memory(s.root);
  try {
    assert.equal(ready.phase, "ready");
    assert.match(ready.stage, /^packed.*not noted as posted/);
    memory.addPosted({ post: "coast", where: "Instagram", day: "2026-12-23" });
    assert.deepEqual(await at(), ready, "another post's note says nothing of this one");
    memory.addPosted({ post: "tide", where: "Instagram", day: "2026-12-23" });
    const out = await at();
    assert.deepEqual([out.phase, out.stage], ["out", "posted on Instagram, 23 December 2026"]);
    assert.match(out.next, /a week after.*npm run results tide Instagram views=/);
    assert.deepEqual(await stepOf("tide", s.root, NOW, memory), await s.step(), "with the memory that is open, or its own");
    memory.addPosted({ post: "tide", where: "My blog", day: "2026-12-24" });
    assert.equal((await at()).stage, "posted on Instagram, 23 December 2026, and on My blog, 24 December 2026");
    s.put({ "topics/tide/slides.tsx": "// changed since" });
    assert.equal((await at()).phase, "out", "how its files stand no longer matters");
    s.put({ "topics/tide/slides.tsx": "", "out/carousels/tide/look.jpg": jpg, ...Object.fromEntries(SLIDES.map((_, i) => [`out/carousels/tide/${i + 1}.jpg`, jpg])) });
    await s.packed();
    memory.dropPosted("tide", "Instagram");
    memory.dropPosted("tide", "My blog");
    assert.deepEqual(await at(), ready);
  } finally {
    memory.close();
  }
});
test("a map asked for in the words is cut before the slides are designed", async () => {
  const s = folder();
  s.put({ "topics/tide/carousel.ts": carousel({ map: [79, 5, 81, 7] }) });
  says(await s.step(), /map/, /npm run map tide/);
});
test("slides changed after the export are to be made again, also when they were packed", async () => {
  const s = folder(), slides = { "out/carousels/tide/caption.txt": "Slow days in Galle. #galle\n", ...Object.fromEntries(SLIDES.map((_, i) => [`out/carousels/tide/${i + 1}.jpg`, jpg])) };
  s.put({ "topics/tide/carousel.ts": carousel(), "topics/tide/slides.tsx": "" });
  s.put(slides);
  await s.packed();
  s.put({ "topics/tide/slides.tsx": "changed" });
  says(await s.step(), /slides\.tsx changed after/, /npm run carousel tide look/);
  s.put(slides);
  says(await s.step(), /ready to pack/, /npm run pack tide/);
});
test("what packing would refuse is said, and not called ready", async () => {
  const s = folder(), caption = "Galle #a #b #c #d #e #f";
  s.put({ "topics/tide/carousel.ts": carousel({ caption }), "topics/tide/slides.tsx": "" });
  s.put({ "out/carousels/tide/caption.txt": `${caption}\n`, ...Object.fromEntries(SLIDES.map((_, i) => [`out/carousels/tide/${i + 1}.jpg`, jpg])) });
  says(await s.step(), /can't be packed.*6 hashtags/, /npm run pack tide/);
});

test("a slide that is gone, or a post.ts with nothing in it yet, is something to put right and not a post that can't be read", async () => {
  const s = folder();
  s.put({ "topics/tide/carousel.ts": carousel(), "topics/tide/slides.tsx": "", "topics/tide/post.ts": "" });
  s.put({ "out/carousels/tide/caption.txt": "Slow days in Galle. #galle\n", ...Object.fromEntries([1, 2, 4, 5].map((n) => [`out/carousels/tide/${n}.jpg`, jpg])) });
  says(await s.step(), /can't be packed: .*3\.jpg is missing/, /npm run pack tide/);
});

// ---- stories ----
const filler = (words: string) => ({ caption: `${words} ${"the sea kept rising over the quiet land ".repeat(5)}` });
const LINES = [{ caption: "The sea rose at midnight." }, ...["Nobody", "Trees", "Old books", "A priest", "Then"].map(filler)];
const ANSWERS = ["The sea rose", "Nobody", "Trees", "Old books", "A priest"];
const story = (change: object = {}) => ({ slug: "tide", title: "The wave", voice: { id: "v", name: "Sarah" }, map: [0, 0, 10, 10], lines: LINES, questions: ANSWERS.map((answer, i) => ({ ask: `Question ${"abcde"[i]}?`, answer })), sources: [], ...change });
const written = (change: object = {}) => `export const story = ${JSON.stringify(story(change))};`;
const text = LINES.map((l) => l.caption).join(" ");
const voice = (said = text, id = "v") => JSON.stringify({ text: said, voice: id, lines: [{ from: 0, to: 1 }] });
const stills = Object.fromEntries(LINES.map((_, i) => [`out/stories/tide/${i + 1}.png`, "png"]));
const POST = 'export const post = { caption: "A wave. #japan", paidVoiceSince: "2026-12-01" };';

test("a story is followed from its first word to the pack", async () => {
  assert.deepEqual(checkScript(story() as never).problems, []);
  const s = folder();
  s.put({ "topics/tide/story.ts": written({ lines: [], questions: [] }) });
  says(await s.step(), /started/, /topics\/tide\/story\.ts.*npm run script tide/);
  s.put({ "topics/tide/story.ts": written({ questions: [] }) });
  says(await s.step(), /1 problem in the script/, /npm run script tide/);
  s.put({ "topics/tide/story.ts": written() });
  says(await s.step(), /script is ready/, /topics\/tide\/scenes\.tsx.*npm run frames tide/);
  s.put({ "topics/tide/scenes.tsx": 'import land from "./map.json";' });
  says(await s.step(), /map/, /npm run map tide/);
  s.put({ "topics/tide/map.json": "[]" });
  says(await s.step(), /designed/, /npm run frames tide/);
  s.put({ ...stills });
  says(await s.step(), /not passed since/, /npm run frames tide/);
  s.put({ "out/stories/tide/checked.txt": "" });
  says(await s.step(), /stills passed/, /out\/stories\/tide.*npm run voice tide.*credits/);
  s.put({ "topics/tide/voice.json": voice(), "public/tide/voice.mp3": "voice" });
  says(await s.step(), /voice.*recorded/, /npm run frames tide/);
  s.put({ ...stills, "out/stories/tide/checked.txt": "" });
  says(await s.step(), /ready for its video/, /npm run render tide/);
  s.put({ "out/instagram/tide.mp4": film });
  says(await s.step(), /video.*not passed/, /story-qa\.ts tide/);
  passed(s.root, "tide");
  says(await s.step(), /no caption/, /topics\/tide\/post\.ts.*npm run pack tide/);
  s.put({ "topics/tide/post.ts": POST });
  says(await s.step(), /can't be packed|ready to pack/, /npm run pack tide/);
  await s.packed();
  says(await s.step(), /packed/, /steps\.html/);
  s.put({ "topics/tide/post.ts": POST.replace("A wave", "One wave") });
  says(await s.step(), /ready to pack/, /npm run pack tide/);
  s.put({ "topics/tide/scenes.tsx": "changed" });
  says(await s.step(), /scenes\.tsx changed after/, /npm run frames tide/);
});
test("a voice for other words, or another speaker, is not taken for this one", async () => {
  for (const v of [voice("Other words."), voice(text, "someone else")]) {
    const s = folder();
    s.put({ "topics/tide/story.ts": written(), "topics/tide/scenes.tsx": "", "topics/tide/voice.json": v, "public/tide/voice.mp3": "voice" });
    s.put({ ...stills, "out/stories/tide/checked.txt": "" });
    says(await s.step(), /stills passed/, /npm run voice tide/);
  }
});
test("sounds a story asks for are mixed before its video, and mixed again when they change", async () => {
  const s = folder(), sound = { places: [{ play: "waves", on: "The sea", db: -20 }] };
  s.put({ "topics/tide/story.ts": written({ sound }), "topics/tide/scenes.tsx": "", "topics/tide/voice.json": voice(), "public/tide/voice.mp3": "voice" });
  s.put({ ...stills, "out/stories/tide/checked.txt": "" });
  says(await s.step(), /sound/, /npm run sound tide/);
  s.put({ "topics/tide/sound.json": JSON.stringify({ sound: { places: [] }, lines: [{ from: 0, to: 1 }] }) });
  says(await s.step(), /sound/, /npm run sound tide/);
  s.put({ "topics/tide/sound.json": JSON.stringify({ sound, lines: [{ from: 0, to: 1 }] }) });
  says(await s.step(), /ready for its video/, /npm run render tide/);
});
test("news that is too old is said before anything is spent on it", async () => {
  const s = folder(), until = (day: string) => `export const post = { caption: "A wave.", goodUntil: "${day}" };`;
  s.put({ "topics/tide/story.ts": written(), "topics/tide/post.ts": until("2026-01-05") });
  assert.match((await s.step()).notes.join(), /good until 2026-01-05/);
  const voice = s.run("voice.ts", "tide");
  assert.equal(voice.exit, 1, voice.said);
  assert.match(voice.said, /good until 2026-01-05/);
  s.put({ "topics/tide/post.ts": until("2099-01-05") });
  assert.doesNotMatch((await s.step()).notes.join(), /good until/);
});
test("a story recorded before the script was right says so, and is not sent back to its first step", async () => {
  const s = folder();
  s.put({ "topics/tide/story.ts": written({ questions: [] }), "topics/tide/scenes.tsx": "", "topics/tide/voice.json": voice(), "public/tide/voice.mp3": "voice" });
  const step = await s.step();
  says(step, /designed|recorded/, /npm run frames tide/);
  assert.match(step.notes.join(), /1 problem in the script.*npm run script tide/);
});
test("a caption still to write is named while there is time for it", async () => {
  const s = folder();
  s.put({ "topics/tide/story.ts": written() });
  assert.match((await s.step()).notes.join(), /no caption yet.*topics\/tide\/post\.ts/);
  s.put({ "topics/tide/post.ts": 'export const post = { caption: " " };' });
  assert.match((await s.step()).notes.join(), /no caption yet/);
  s.put({ "topics/tide/post.ts": POST });
  assert.deepEqual((await s.step()).notes, []);
});

// ---- reels ----
const reel = (clips: object[]) => `export const reel = ${JSON.stringify({ slug: "tide", hook: "The sea", place: "Galle", clips })};`;
test("a reel is followed from its footage to the pack", async () => {
  const s = folder();
  s.put({ "topics/tide/raw/a.mov": "film" });
  says(await s.step(), /only footage/, /npm run new tide/);
  s.put({ "topics/tide/reel.ts": reel([]) });
  s.remove("topics/tide/raw/a.mov");
  says(await s.step(), /started/, /topics\/tide\/raw.*npm run media tide/);
  s.put({ "topics/tide/raw/a.mov": "film" });
  says(await s.step(), /footage/, /npm run media tide/);
  s.put({ "topics/tide/media.json": "{}" });
  says(await s.step(), /prepared/, /npm run review tide/);
  s.put({ "review/tide/report.json": "{}" });
  says(await s.step(), /clips/, /topics\/tide\/reel\.ts.*npm run check tide/);
  s.put({ "topics/tide/reel.ts": reel([{ src: "a.mov", beats: 2 }]) });
  says(await s.step(), /clips are chosen/, /npm run check tide.*npm run render tide/);
  s.put({ "out/instagram/tide.mp4": film });
  says(await s.step(), /not passed/, /npm run qa tide/);
  passed(s.root, "tide");
  s.put({ "topics/tide/post.ts": POST });
  says(await s.step(), /ready to pack/, /npm run pack tide/);
  s.put({ "topics/tide/layout.json": "{}" });
  says(await s.step(), /layout\.json changed after/, /npm run render tide/);
});

// ---- the end of each command ----
const lineOf = (said: string) => said.split("\n").filter((l) => l.startsWith("next  "));
test("a check of the words that passes says what comes next, and one that fails does not", () => {
  const s = folder();
  s.put({ "topics/tide/story.ts": written(), "topics/coast/story.ts": written({ slug: "coast", questions: [] }) });
  const good = s.run("script.ts", "tide"), bad = s.run("script.ts", "coast");
  assert.equal(good.exit, 0, good.said);
  assert.match(lineOf(good.said).join(), /design the scenes in topics\/tide\/scenes\.tsx/);
  assert.equal(bad.exit, 1);
  assert.deepEqual(lineOf(bad.said), []);
  s.put({ "topics/dunes/carousel.ts": carousel({ slug: "dunes" }), "topics/fort/carousel.ts": carousel({ slug: "fort", caption: "" }) });
  const slides = s.run("carousel.ts", "dunes", "check"), wrong = s.run("carousel.ts", "fort", "check");
  assert.equal(slides.exit, 0, slides.said);
  assert.match(lineOf(slides.said).join(), /design the slides in topics\/dunes\/slides\.tsx/);
  assert.equal(wrong.exit, 1);
  assert.deepEqual(lineOf(wrong.said), []);
});
test("a check that is only a part of making a video does not say what comes next", () => {
  const s = folder();
  s.put({ "topics/tide/story.ts": written() });
  process.env.PART_OF_RUN = "1";
  const { exit, said } = s.run("script.ts", "tide");
  delete process.env.PART_OF_RUN;
  assert.equal(exit, 0);
  assert.deepEqual(lineOf(said), []);
});
test("cutting the map says what comes next", () => {
  const s = folder(), land = { transform: { scale: [1, 1], translate: [0, 0] }, arcs: [[[1, 1], [5, 0], [0, 5], [-5, 0], [0, -5]]], objects: { land: { geometries: [{ type: "Polygon", arcs: [[0]] }] } } };
  s.put({ "topics/tide/story.ts": written(), "topics/tide/scenes.tsx": 'import land from "./map.json";', ".cache/geo/land-10m.json": JSON.stringify(land) });
  const { exit, said } = s.run("map.ts", "tide");
  assert.equal(exit, 0, said);
  assert.match(lineOf(said).join(), /npm run frames tide/);
});
// Two countries side by side, and a hill that both want.
const square = (x: number, y: number, side: number) => [[x, y], [x + side, y], [x + side, y + side], [x, y + side], [x, y]];
const bordersOn = {
  ".cache/geo/land-10m.json": JSON.stringify({ transform: { scale: [1, 1], translate: [0, 0] }, arcs: [[[1, 1], [5, 0], [0, 5], [-5, 0], [0, -5]]], objects: { land: { geometries: [{ type: "Polygon", arcs: [[0]] }] } } }),
  ".cache/borders/ne_10m_admin_0_countries_ind.geojson": JSON.stringify({ features: [["Nord", 1], ["Sud", 4]].map(([ADMIN, x]) => ({ properties: { ADMIN }, geometry: { type: "Polygon", coordinates: [square(x as number, 1, 3)] } })) }),
  ".cache/borders/ne_10m_admin_0_disputed_areas.geojson": JSON.stringify({ features: [{ properties: { BRK_NAME: "Green Hill", TYPE: "Disputed", NOTE_BRK: "Admin. by Nord; Claimed by Sud" }, geometry: { type: "Polygon", coordinates: [square(3, 2, 1)] } }] }),
};
test("borders are cut with the map, and a wrong name leaves both files as they were", () => {
  const s = folder(), wants = (countries: string[]) => written({ map: [0, 0, 10, 10], borders: { countries } });
  s.put({ ...bordersOn, "topics/tide/story.ts": wants(["Nord"]), "topics/tide/scenes.tsx": 'import borders from "./borders.json";' });
  const first = s.run("map.ts", "tide");
  assert.equal(first.exit, 0, first.said);
  assert.match(first.said, /borders: Nord.*Disputed here: Green Hill \(Admin\. by Nord; Claimed by Sud\)/);
  const [map, borders] = [s.read("topics/tide/map.json"), s.read("topics/tide/borders.json")];
  assert.deepEqual(Object.keys(JSON.parse(borders).countries), ["Nord"]);
  s.put({ "topics/tide/story.ts": wants(["Nordd"]) });
  const wrong = s.run("map.ts", "tide");
  assert.equal(wrong.exit, 1);
  assert.match(wrong.said, /no country "Nordd".*Nord/);
  assert.deepEqual([s.read("topics/tide/map.json"), s.read("topics/tide/borders.json")], [map, borders]);
});
test("borders without a file to cut them from name it, and the design waits for them", async () => {
  const s = folder(), { ".cache/geo/land-10m.json": land } = bordersOn;
  s.put({ ".cache/geo/land-10m.json": land, "topics/tide/story.ts": written({ map: [0, 0, 10, 10], borders: { countries: ["Nord"] } }), "topics/tide/scenes.tsx": 'import borders from "./borders.json";' });
  says(await s.step(), /map/, /npm run map tide/);
  const { exit, said } = s.run("map.ts", "tide");
  assert.equal(exit, 1);
  assert.match(said, /save https:\/\/raw\.githubusercontent\.com\/.*countries_ind\.geojson as \.cache\/borders\//);
  assert.ok(!s.has("topics/tide/map.json"), "and nothing is written half");
});
test("the voice and the sounds under it say what comes next", () => {
  const s = folder(), v = estimateVoice(LINES);
  const tone = made(["-f", "lavfi", "-i", `sine=frequency=220:duration=${Math.ceil(v.lines.at(-1)!.to) + 1}`, "-b:a", "128k"], "a.mp3");
  s.put({ "topics/tide/story.ts": written({ sound: { places: [{ play: "waves", on: "The sea rose", db: -40 }] } }), "topics/tide/scenes.tsx": "", "public/tide/voice.mp3": tone,
    "topics/tide/voice.json": JSON.stringify({ text, voice: "v", model: "eleven_v4", lines: v.lines, alignment: v.alignment, heard: v.alignment }) });
  const again = s.run("voice.ts", "tide");
  assert.equal(again.exit, 0, again.said);
  assert.match(again.said, /nothing recorded or charged/);
  assert.match(lineOf(again.said).join(), /npm run frames tide/);
  const mixed = s.run("sound.ts", "tide");
  assert.equal(mixed.exit, 0, mixed.said);
  assert.match(lineOf(mixed.said).join(), /npm run frames tide/);
});

// ---- what is missing, by name ----
test("drawing names the one thing that is missing", () => {
  const story = { "topics/tide/story.ts": written() }, slides = { "topics/tide/carousel.ts": carousel() }, map = 'import land from "./map.json";';
  for (const [files, args, why, not] of [
    [story, ["frames.ts", "tide"], /topics\/tide\/scenes\.tsx is not there/, /map/],
    [{ ...story, "topics/tide/scenes.tsx": map }, ["frames.ts", "tide"], /need a map.*npm run map tide/, /not there/],
    [slides, ["frames.ts", "tide"], /tide is a carousel: npm run carousel tide/, /scenes/],
    [{ "topics/tide/raw/a.mov": "film" }, ["frames.ts", "tide"], /has no story\.ts yet: npm run new tide story/, /scenes/],
    [story, ["frames.ts", "nowhere"], /there is no topics\/nowhere/, /scenes/],
    [slides, ["carousel.ts", "tide", "look"], /topics\/tide\/slides\.tsx is not there/, /map/],
    [{ ...slides, "topics/tide/slides.tsx": map }, ["carousel.ts", "tide"], /need a map.*npm run map tide/, /not there/],
  ] as const) {
    const s = folder();
    s.put(files as Record<string, string>);
    const { exit, said } = s.run(args[0], ...args.slice(1));
    assert.equal(exit, 1, said);
    assert.match(said, why);
    assert.doesNotMatch(said, not);
    assert.doesNotMatch(said, /\n\s+at /, "words, not code");
  }
});

// ---- the list ----
test("the list names every post with what comes next, ideas not started, and what was filed away", () => {
  const s = folder();
  s.put({
    "topics/tide/carousel.ts": carousel({ caption: "" }), "topics/coast/raw/a.mov": "film", "posted/dunes/topic/reel.ts": "", "posted/fort/topic/reel.ts": "",
    "results.json": JSON.stringify([{ post: "fort", where: "insta", kind: "tip", format: "reel", posted: "2026-12-10", read: "2026-12-20", views: 10 }]),
    "ideas/2026-12-20/shortlist.json": JSON.stringify([{ title: "Old wave", decision: "picked" }, { title: "Done wave", decision: "picked", topic: "tide" }, { title: "Not this", decision: "no" }].map((i) => ({ ...i, hook: "h", questions: [], now: { why: "w" }, sources: [], scores: {} }))),
  });
  const { exit, said } = s.run("status.ts");
  assert.equal(exit, 0, said);
  assert.match(said, /tide \(carousel\): 1 problem in the words\n +next +npm run carousel tide check/);
  assert.match(said, /coast: only footage/);
  assert.doesNotMatch(said, /_template/);
  assert.match(said, /Old wave/);
  assert.match(said, /npm run ideas -- start/);
  assert.doesNotMatch(said, /Done wave|Not this/);
  assert.match(said, /filed away: 2/i);
  assert.match(said, /no results noted: dunes/);
  assert.match(said, /status: 2 posts/);
  const one = s.run("status.ts", "tide").said;
  assert.match(one, /tide \(carousel\)/);
  assert.doesNotMatch(one, /coast|Old wave/);
});
test("a post whose files can't be read is listed with why, and the list fails", () => {
  const s = folder();
  s.put({ "topics/coast/raw/a.mov": "film", "topics/tide/story.ts": "export const story = {", "topics/dunes/carousel.ts": carousel() });
  const { exit, said } = s.run("status.ts");
  assert.equal(exit, 1);
  assert.match(said, /tide \(story\): can't be read/);
  assert.match(said, /dunes \(carousel\): can't be read: .*says its slug is tide/);
  assert.match(said, /coast: only footage/);
  assert.match(said, /3 posts, 2 can't be read/);
});
test("a name that is not there, or was filed away, says so", () => {
  const s = folder();
  s.put({ "posted/dunes/topic/reel.ts": "" });
  for (const [args, why] of [[["nowhere"], /no topics\/nowhere/], [["dunes"], /dunes was filed away.*npm run post-topic dunes back/], [["../src"], /small letters, numbers and dashes/], [["a", "b"], /usage/]] as const) {
    const r = s.run("status.ts", ...args);
    assert.equal(r.exit, 1, r.said);
    assert.match(r.said, why);
  }
  assert.match(s.run("status.ts").said, /nothing in topics\/ yet.*npm run new/s);
});
