// The Voice and Finish steps. Nothing is recorded, drawn or sent: the runner only notes what it was asked, and the
// one film here is four seconds of plain colour, made by ffmpeg to be packed.
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import type { Story } from "../src/story/schema";
import { spokenText } from "../src/story/timing";
import { cards } from "./app-data";
import { postsPage } from "./app-pages";
import { projectOf } from "./copy-for-test";
import { saveVoiceKey } from "./env-file";
import { Memory } from "./memory";
import { pack } from "./pack";
import { passed } from "./post-files";
import type { HandPost } from "./post-rules";
import { checkScript } from "./script-rules";
import { toRecord } from "./voice-print";
import { captionProblems, creditsOf, newNumbers, ownWords } from "./wizard/caption";
import { loadPost, loadStory, savePost } from "./wizard/files";
import { finder, finishStep } from "./wizard/finish";
import { finishJobs } from "./wizard/finish-jobs";
import { lookStep } from "./wizard/look";
import { keepDesign } from "./wizard/look-keep";
import { approve, stateOf } from "./wizard/state";
import { inPlace, waiting } from "./wizard/takes";
import { setUp } from "./wizard/testing";
import type { Approvable, Connected } from "./wizard/types";
import { voiceStep } from "./wizard/voice";

const KEY = "sk_not_a_real_key_0123456789", SARAH = { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" }, OTHER = { id: "AbCdEf0123456789", name: "Asha" };
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour);
const filler = "The water moved slowly over the flat land and the people watched it from the hill above the harbour";
const LINES = ["In 1700 the sea rose at midnight.", "[softly] Nobody had felt the ground shake.", "The wave came from another shore.", "Trees there had drowned that winter.", "Old books kept the exact night.", ...Array.from({ length: 8 }, () => `${filler}.`)];
const STORY: Story = {
  slug: "tide", title: "The <b>wave</b>", voice: SARAH,
  lines: LINES.map((l) => (l.startsWith("[") ? { caption: l.replace("[softly] ", ""), say: l } : { caption: l })),
  questions: [["When?", "In 1700"], ["Was it felt?", "Nobody had felt"], ["From where?", "another shore"], ["What was left?", "Trees there had drowned"], ["How do we know?", "Old books"]].map(([ask, answer]) => ({ ask, answer })),
  sources: [{ claim: "The day", url: "https://example.org/a", backs: ["In 1700 the sea rose"] }],
};
const SOUND = { places: [{ on: "the sea rose", play: "waves" as const }], effects: [{ on: "The wave", file: "a.wav", title: "Waves", by: "Ann", licence: "CC BY 4.0", url: "https://example.org/waves" }] };
const PHOTO = { id: "1", title: "Shore 1923", by: "Bo <i>", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY-SA 4.0", licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0", width: 2000, height: 3000, people: false };
const PHOTO_CREDIT = '"Shore 1923" by Bo <i>, CC BY-SA 4.0. https://commons.wikimedia.org/x\nThis photo is cropped. CC BY-SA 4.0: https://creativecommons.org/licenses/by-sa/4.0';
const CAPTION = "The sea rose, and nobody knew why.\n\n#history #japan";

const world = ({ assistant = "ready" as Connected, story = STORY, key = true, paid = "2026-12-01" as string | undefined } = {}) => {
  const w = setUp({ assistant }), { root, memory, ctx } = w, times = new Map<string, Date>();
  const put = (day: number, files: Record<string, string | Buffer>) => {
    w.put(Object.fromEntries(Object.keys(files).map((f) => [f, ""])));
    for (const [f, body] of Object.entries(files)) {
      writeFileSync(join(root, f), body);
      utimesSync(join(root, f), at(day), at(day));
      times.set(f, at(day));
    }
  };
  const tell = (s: Story) => `import type { Story } from "../../src/story/schema";\nexport const story: Story = ${JSON.stringify(s)};\n`;
  put(10, { "topics/tide/story.ts": tell(story), "topics/tide/scenes.tsx": "// a design" });
  if (key) saveVoiceKey(root, KEY);
  memory.choose({ paidVoiceSince: paid });
  const line = (s: Story) => s.lines.map((_, i) => ({ from: i * 5, to: i * 5 + 4 }));
  const it = {
    ...w, put, tell,
    approve: async (...steps: Approvable[]) => {
      const { prints } = await stateOf(memory, root, "tide");
      for (const s of steps) memory.approve("tide", s, prints[s], ctx.now);
    },
    record: (day = 20, s: Story = story) => put(day, { "public/tide/voice.mp3": `voice of ${day}`, "topics/tide/voice.json": JSON.stringify({ text: spokenText(s.lines), voice: s.voice.id, model: "eleven_v4", lines: line(s) }) }),
    mix: (s: Story = story) => put(21, { "topics/tide/sound.json": JSON.stringify({ sound: s.sound, lines: line(s) }), "out/stories/tide/sound.m4a": "mix" }),
    draw: (good = true) => put(22, { [`out/stories/tide/${good ? "checked" : "failed"}.txt`]: good ? "every line was drawn" : "3. the words <can't> be read\n" }),
    voice: async () => (await voiceStep.page(ctx, { slug: "tide", query: new URLSearchParams() })).body,
    finish: async () => (await finishStep.page(ctx, { slug: "tide", query: new URLSearchParams() })).body,
    shown: async (page: "voice" | "finish", does: string) => shown(await it[page](), does),
    does: async (does: string, change: object = {}) => {
      const [step, name] = does.split("/") as ["voice" | "finish", string];
      return (step === "voice" ? voiceStep : finishStep).actions[name](ctx, { slug: "tide", ...change });
    },
    runs: () => w.asked.filter((a) => a.run).map((a) => a.run),
    end: (state: "done" | "failed" | "stopped", why?: string, did = 0) => { // did: how many of its commands went well, as the runner notes it
      const id = memory.jobs()[0].id;
      memory.changeJob(id, { state, why, ended: at(28).toISOString(), ...(did ? { result: { did } } : {}) });
      return id;
    },
  };
  return it;
};
const unsafe = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
// A button as it is on the page: what it sends, what it asks first, and whether it can be pressed.
const shown = (html: string, does: string) => {
  const [, tag] = new RegExp(`<button ([^>]*data-do="${does}"[^>]*)>`).exec(html) ?? [];
  if (!tag) return undefined;
  return { given: JSON.parse(unsafe(/data-with="([^"]*)"/.exec(tag)![1])) as Record<string, unknown>, ask: unsafe(/data-ask="([^"]*)"/.exec(tag)?.[1] ?? ""), off: / disabled/.test(tag) };
};
// Every file and folder, with when it was changed, links as they are.
const everyFile = (root: string) => readdirSync(root, { withFileTypes: true, recursive: true }).map((d) => join(d.parentPath, d.name)).filter((f) => !/jauntcut\.db/.test(f)).sort().map((f) => [f, lstatSync(f).mtimeMs, lstatSync(f).ino, lstatSync(f).size].join(" "));
// All that is not a tag of the page itself, so a strange tag shows.
const clean = (html: string) => assert.doesNotMatch(html, /<b>wave|<can't>|Bo <i>/);

test("the script used here passes the real check, or the rest shows nothing", () => assert.deepEqual(checkScript(STORY).problems, []));

// ---- voice ----
test("Voice shows the words as they are spoken, the narrator and the credits, and a press records", async () => {
  const w = world();
  await w.approve("words", "look");
  const html = await w.voice(), b = shown(html, "voice/record")!, credits = spokenText(STORY.lines).length.toLocaleString("en-US");
  assert.ok(html.includes("[softly] Nobody had felt the ground shake."));
  assert.ok(b.ask.includes(`${credits} credits`) && b.ask.includes("Sarah"), b.ask);
  assert.equal(b.off, false);
  assert.equal(w.asked.length, 0, "looking starts nothing");
  const { job } = await w.does("voice/record", b.given);
  assert.deepEqual(w.runs(), [[["voice", "tide", `as=${toRecord(STORY)}`], ["frames", "tide"]]]);
  assert.equal(w.asked[0].about.heavy, true);
  assert.equal(w.memory.job(job!)?.slug, "tide");
  assert.match(await w.voice(), /data-job=/);
});
test("the sounds are mixed before the pictures are checked", async () => {
  const w = world({ story: { ...STORY, sound: SOUND } });
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  assert.deepEqual(w.runs(), [[["voice", "tide", `as=${toRecord(STORY)}`], ["sound", "tide"], ["frames", "tide"]]]);
});
test("two presses never record twice, at once or one after the other", async () => {
  const w = world();
  await w.approve("words", "look");
  const { given } = (await w.shown("voice", "voice/record"))!;
  const both = await Promise.allSettled([w.does("voice/record", given), w.does("voice/record", given)]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  w.record();
  w.end("done");
  await assert.rejects(w.does("voice/record", given), /already recorded.*Nothing was recorded or charged/);
  assert.equal(w.runs().length, 1);
});
test("Record again says it is charged again, and an old page can't do it a second time", async () => {
  const w = world();
  await w.approve("words", "look");
  w.record();
  w.draw();
  const html = await w.voice(), b = shown(html, "voice/again")!;
  assert.equal(shown(html, "voice/record"), undefined);
  assert.match(html, /already recorded.*not charged again/s);
  assert.match(b.ask, /charged again: about [\d,]+ credits/);
  await w.does("voice/again", b.given);
  const over = `over=${inPlace(w.root, "tide")}`;
  assert.match(over, /^over=[0-9a-f]{12}$/);
  assert.deepEqual(w.runs(), [[["voice", "tide", "again", `as=${toRecord(STORY)}`, over], ["frames", "tide"]]]);
  await assert.rejects(w.does("voice/again", b.given), /already being done/);
  w.record(23);
  w.end("done");
  await assert.rejects(w.does("voice/again", b.given), /recording changed.*nothing was recorded or charged/);
  assert.equal(w.runs().length, 1);
});
test("words or a narrator changed since the page was loaded are not recorded", async () => {
  for (const change of [{ ...STORY, voice: OTHER }, { ...STORY, lines: STORY.lines.map((l, i) => (i === 2 ? { ...l, say: "The wave came from far." } : l)) }]) {
    const w = world();
    await w.approve("words", "look");
    const { given } = (await w.shown("voice", "voice/record"))!;
    w.put(11, { "topics/tide/story.ts": w.tell(change) });
    await w.approve("words", "look"); // even if somebody approved the change elsewhere
    await assert.rejects(w.does("voice/record", given), /changed since this page was loaded, so nothing was recorded/);
    assert.deepEqual(w.asked, []);
  }
});
test("what changes while a recording stands in line is not recorded", async () => {
  const w = world({ key: false }), NO_KEY = /ELEVENLABS_API_KEY is missing/, CHANGED = /changed after you said yes, so nothing was recorded or charged/;
  await w.approve("words", "look");
  saveVoiceKey(w.root, KEY); // the step asks for one. The command below is started without it, so it can never record
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  rmSync(join(w.root, ".env"));
  const [, ...words] = w.runs()[0]![0], { ELEVENLABS_API_KEY: _, ...env } = process.env;
  const voice = (...more: string[]) => {
    const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve("scripts/voice.ts"), ...more], { cwd: w.root, encoding: "utf8", env });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.equal(existsSync(join(w.root, "public")), false);
    return r.stderr;
  };
  assert.match(voice(...words), NO_KEY, "the same words get as far as the key");
  for (const change of [{ ...STORY, voice: OTHER }, { ...STORY, language: "mr" as const }, { ...STORY, lines: STORY.lines.map((l, i) => (i === 2 ? { ...l, say: "The wave came from far." } : l)) }]) {
    w.put(11, { "topics/tide/story.ts": w.tell(change) });
    for (const again of [[], ["again"]]) {
      const said = voice("tide", ...again, words[1]);
      assert.match(said, CHANGED);
      assert.doesNotMatch(said, NO_KEY, "it stops before it would need the key");
    }
  }
});
test("Voice stays closed, and says why, until all is there that a voice needs", async () => {
  const HINDI = { ...STORY, language: "hi" as const };
  const cases: [string, Parameters<typeof world>[0], RegExp, Approvable[], (w: ReturnType<typeof world>) => void][] = [
    ["no key", { key: false }, /No ElevenLabs key is saved/, ["words", "look"], () => undefined],
    ["no paid plan", { paid: undefined }, /doesn’t have the day/, ["words", "look"], (w) => w.memory.choose({ paidVoiceSince: undefined })],
    ["a paid plan to come", { paid: "2026-12-31" }, /31 December 2026, which has not come yet/, ["words", "look"], () => undefined],
    ["no day at all", { paid: "soon" }, /doesn’t have the day/, ["words", "look"], () => undefined],
    ["no narrator for Hindi", { story: HINDI }, /No narrator is chosen for Hindi/, ["words", "look"], () => undefined],
    ["words not approved", {}, /words have to be approved first/, [], () => undefined],
    ["look not approved", {}, /look has to be approved first/, ["words"], () => undefined],
    ["a script that fails", { story: { ...STORY, sources: [] } }, /no longer pass their check/, ["words", "look"], () => undefined],
    ["a narrator that is none", { story: { ...STORY, voice: { id: "../x", name: "x" } } }, /no narrator yet/, ["words", "look"], () => undefined],
    ["old news", {}, /only good until 29 December 2026/, ["words", "look"], (w) => w.put(10, { "topics/tide/post.ts": 'export const post = { goodUntil: "2026-12-29" };' })],
  ];
  for (const [name, how, why, approved, more] of cases) {
    const w = world(how);
    more(w);
    await w.approve(...approved);
    const html = await w.voice(), b = shown(html, "voice/record")!;
    assert.match(html, why, name);
    assert.equal(b.off, true, name);
    assert.doesNotMatch(html, new RegExp(KEY), name);
    await assert.rejects(w.does("voice/record", b.given), why, name);
    assert.deepEqual(w.asked, [], name);
  }
  const w = world({ key: false });
  assert.match(await w.voice(), /href="\/settings"/);
});
test("the narrator from Settings goes into the script, and the words stay approved", async () => {
  const w = world();
  await w.approve("words", "look");
  w.memory.choose({ narrators: { en: OTHER } });
  const b = (await w.shown("voice", "voice/narrator"))!;
  assert.match(b.ask, /notes in it are lost/, "it was written by hand");
  await w.does("voice/narrator", b.given);
  const s = await loadStory(w.root, "tide");
  assert.deepEqual(s, { ...STORY, voice: OTHER });
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words", "look"]);
  await assert.rejects(w.does("voice/narrator", b.given), /changed since/);
});
test("a run that failed halfway says which part, keeps the voice, and costs nothing to finish", async () => {
  const w = world({ story: { ...STORY, sound: SOUND } });
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  w.record();
  w.end("failed", "line 3 is hard to follow", 1);
  let html = await w.voice();
  assert.match(html, /The sounds could not be mixed\. The voice is recorded and kept/);
  assert.match(html, /Line 3 is hard to follow/);
  await w.does("voice/rest");
  assert.deepEqual(w.runs()[1], [["sound", "tide"], ["frames", "tide"]]);
  w.mix();
  w.draw(false);
  w.end("failed");
  html = await w.voice();
  assert.match(html, /The pictures did not pass with the real times/);
  assert.match(html, /href="\/create\/tide\/look"/);
  assert.match(html, /3\. the words &lt;can't&gt; be read/);
  clean(html);
  await w.does("voice/rest");
  assert.deepEqual(w.runs()[2], [["frames", "tide"]]);
  assert.ok(!w.runs().slice(1).flat().some((s) => s![0] === "voice"));
});
test("a recording that failed kept nothing, and is not blamed once the words have changed", async () => {
  const w = world();
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  w.end("failed", "voice service said 401");
  assert.match(await w.voice(), /did not work, and nothing was kept/);
  w.put(29, { "topics/tide/story.ts": w.tell({ ...STORY, title: "Another" }) });
  assert.doesNotMatch(await w.voice(), /did not work/);
});
test("the voice is approved only if it is of these words by this narrator, mixed, checked and paid for", async () => {
  const story = { ...STORY, sound: SOUND }, w = world({ story });
  await w.approve("words", "look");
  const print = async () => (await stateOf(w.memory, w.root, "tide")).prints.voice, press = async () => w.does("voice/approve", { print: await print() });
  await assert.rejects(press(), /Nothing is recorded yet/);
  w.record(20, { ...story, voice: OTHER });
  await assert.rejects(press(), /other words, or by another narrator/);
  w.record();
  await assert.rejects(press(), /sounds are not mixed/);
  w.mix({ ...story, sound: { places: [] } });
  await assert.rejects(press(), /sounds are not mixed/, "a mix of other sounds");
  w.mix();
  await assert.rejects(press(), /pictures have not passed/);
  w.draw();
  w.memory.choose({ paidVoiceSince: "2026-12-21" });
  await assert.rejects(press(), /recorded on 20 December 2026, before your paid plan started on 21 December 2026/);
  w.memory.choose({ paidVoiceSince: "2026-12-20" });
  await assert.rejects(w.does("voice/approve", { print: "an older one" }), /has changed since this page was loaded/);
  assert.equal(w.memory.approval("tide", "voice"), undefined);
  assert.deepEqual(await press(), { go: "/create/tide/preview" });
  assert.equal((await stateOf(w.memory, w.root, "tide")).next, undefined);
});
test("only the recording and its mix can be listened to, and only while they are of this post", async () => {
  const story = { ...STORY, sound: SOUND }, w = world({ story }), file = (name: string) => voiceStep.file!(w.ctx, "tide", name);
  assert.equal(await file("voice.mp3"), undefined);
  w.record();
  assert.deepEqual(await file("voice.mp3"), { file: join(w.root, "public/tide/voice.mp3"), type: "audio/mpeg" });
  assert.equal(await file("mix.m4a"), undefined);
  w.mix();
  assert.equal((await file("mix.m4a"))?.type, "audio/mp4");
  assert.match(await w.voice(), /mix\.m4a\?made=/);
  rmSync(join(w.root, "out"), { recursive: true });
  assert.doesNotMatch(await w.voice(), /mix\.m4a/);
  for (const name of ["../story.ts", "voice.json", ".env", ""]) assert.equal(await file(name), undefined, name);
  await assert.rejects(voiceStep.file!(w.ctx, "../tide", "voice.mp3"));
});
test("sounds that can't be mixed can be left out, and only the voice is asked for again", async () => {
  const w = world({ story: { ...STORY, sound: SOUND } });
  await w.approve("words", "look");
  w.record();
  await w.does("voice/quiet", (await w.shown("voice", "voice/quiet"))!.given);
  assert.deepEqual(await loadStory(w.root, "tide"), STORY);
  assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, ["words", "look"]);
});

// ---- recording, with a stand-in for the voice service ----
// voice.ts itself runs, in a process of its own, with the real ffmpeg. Only fetch is replaced: it notes each charge
// and answers with a tone, another one each time. AT: the nth file that is put under its name fails there, or with
// KILL the program is killed. No key of anybody's and no network is used.
const lab = mkdtempSync(join(tmpdir(), "voice-"));
after(() => rmSync(lab, { recursive: true, force: true }));
const STAND_IN = join(lab, "service.cjs"), TONES = [1, 2, 3].map((n) => join(lab, `${n}.mp3`));
TONES.forEach((f, i) => execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=${300 + i * 200}:duration=2`, "-b:a", "64k", f]));
// Fills a disk to the last byte it gives, as another program could.
writeFileSync(join(lab, "fill.cjs"), `
const fs = require("node:fs");
module.exports = (file, leave = 0) => {
  const free = () => { const s = fs.statfsSync(file); return s.bavail * s.bsize; };
  const to = fs.openSync(file, "a");
  for (let size = 1 << 20; size >= 512 && (!leave || free() > leave); ) try {
    if (leave) size = Math.min(size, Math.max(512, free() - leave));
    fs.writeSync(to, require("node:crypto").randomBytes(size));
    fs.fsyncSync(to);
  } catch { size /= 2; }
  try { fs.closeSync(to); } catch {}
};`);
writeFileSync(STAND_IN, `
const fs = require("node:fs"), rename = fs.renameSync, log = process.env.CHARGES, wait = (ms) => new Promise((ok) => setTimeout(ok, Number(ms || 0)));
let n = 0;
fs.renameSync = (a, b) => {
  if (process.env.STEPS) fs.appendFileSync(process.env.STEPS, b + "\\n");
  if (++n === Number(process.env.AT)) {
    if (process.env.KILL) process.kill(process.pid, "SIGKILL");
    throw new Error("made to fail");
  }
  return rename(a, b);
};
require("node:module").syncBuiltinESMExports();
globalThis.fetch = async (url, { body }) => {
  if (!String(url).startsWith("https://api.elevenlabs.io/")) throw new Error("asked for " + url);
  fs.appendFileSync(log, "charged\\n");
  const nth = fs.readFileSync(log, "utf8").trim().split("\\n").length, characters = [...JSON.parse(body).text];
  if (process.env.OTHER_WORDS) characters[0] = "?";
  const at = (more) => characters.map((_, i) => i * 0.05 + more);
  if (process.env.FILL) {
    if (process.env.NO_ROOM) for (const f of fs.readdirSync("topics/tide/takes")) if (f.startsWith("room-")) fs.rmSync("topics/tide/takes/" + f);
    require(${JSON.stringify(join(lab, "fill.cjs"))})(process.env.FILL);
  }
  await wait(process.env.THINKS);
  return { ok: true, headers: { get: () => String(characters.length) }, text: async () => {
    fs.appendFileSync(log + ".arriving", "x");
    await wait(process.env.ARRIVES);
    return JSON.stringify({ audio_base64: fs.readFileSync(${JSON.stringify(TONES)}[nth - 1]).toString("base64"), alignment: { characters, character_start_times_seconds: at(0), character_end_times_seconds: at(0.04) } }) + " ".repeat(Number(process.env.BIG || 0));
  } };
};`);
const TSX = [process.execPath, "--require", STAND_IN, "--import", resolve("node_modules/tsx/dist/loader.mjs"), resolve("scripts/voice.ts")];
const service = (w: ReturnType<typeof world>) => {
  const log = join(mkdtempSync(join(lab, "log-")), "charges"), { ELEVENLABS_API_KEY: _, ...plain } = process.env;
  const env = (more: Record<string, string>) => ({ ...plain, ELEVENLABS_API_KEY: "a-stand-in", CHARGES: log, ...more });
  const mine = (f: string) => join(w.root, f), read = (f: string) => (existsSync(mine(f)) ? readFileSync(mine(f)) : undefined);
  return {
    log, env,
    charges: () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0),
    voice: (words: string[], more: Record<string, string> = {}) => {
      const r = spawnSync(TSX[0], [...TSX.slice(1), ...words], { cwd: w.root, encoding: "utf8", env: env(more) });
      return { ...r, said: r.stdout + r.stderr };
    },
    pair: () => ({ mp3: read("public/tide/voice.mp3")?.toString("base64"), json: read("topics/tide/voice.json")?.toString() }),
    approved: async () => (await stateOf(w.memory, w.root, "tide")).approved,
  };
};
const tone = (n: number) => readFileSync(TONES[n - 1]).toString("base64");
const until = async (what: () => boolean, name: string) => {
  for (const began = Date.now(); !what(); await new Promise((ok) => setTimeout(ok, 50))) if (Date.now() - began > 20_000) throw new Error(`waited 20 seconds for ${name}`);
};
const lastRun = (w: ReturnType<typeof world>) => w.runs().at(-1)![0].slice(1);

test("a recording that fails or is killed at any step is not paid for twice", async () => {
  let between = 0;
  for (const first of [true, false]) for (const KILL of ["yes", ""]) {
    let at = 1, whole = false;
    const names: string[] = [];
    for (; !whole; at++) {
      assert.ok(at < 20, "it never got through");
      const w = world(), s = service(w), what = `${first ? "first" : "another"} take, ${KILL ? "killed" : "failing"} at ${at}`;
      if (!first) {
        w.record(); // from before there were hashes
        w.draw();
      }
      await w.approve("words", "look", ...(first ? [] : ["voice" as const]));
      const old = s.pair(), does = first ? "voice/record" : "voice/again";
      await w.does(does, (await w.shown("voice", does))!.given);
      const words = lastRun(w), steps = join(lab, "steps");
      rmSync(steps, { force: true });
      const r = s.voice(words, { AT: String(at), KILL, STEPS: steps });
      const done = readFileSync(steps, "utf8").trim().split("\n");
      whole = done.length < at; // it never came to so many
      if (!whole) names.push(done[at - 1].split("/").at(-1)!.replace(/[0-9a-f]{12}/, "#").replace(/\d+/, "#"));
      if (whole) {
        assert.equal(s.charges(), 1, what);
        break;
      }
      const saidAgain = !KILL && at === 2; // the answer could not be put under its name, so it was written once more
      assert.ok(KILL ? r.signal === "SIGKILL" : r.status === (saidAgain ? 0 : 1), `${what}: ${r.said}`);
      w.end(KILL ? "stopped" : "failed", r.stderr);
      const files = everyFile(w.root), approved = await s.approved(), html = await w.voice(), now = s.pair();
      await w.finish();
      assert.deepEqual(everyFile(w.root), files, `${what}: looking changes no file`);
      if (now.mp3 === old.mp3 && now.json !== old.json) { // stopped between the two files
        between++;
        assert.deepEqual(approved, ["words", "look"], what);
        assert.equal(shown(html, "voice/kept")?.off, false, `${what}: it can be put in place`);
        assert.equal(shown(html, "voice/approve"), undefined, `${what}: these times are not of the sound that is there`);
        assert.doesNotMatch(html, /voice\.mp3\?made=/, what);
      } else if (now.mp3 === old.mp3) {
        assert.deepEqual(now, old, what);
        assert.deepEqual(approved, first ? ["words", "look"] : ["words", "look", "voice"], `${what}: the old take stands as it was`);
      } else {
        assert.equal(now.mp3, tone(1), what);
        assert.equal(JSON.parse(now.json!).mp3, inPlace(w.root, "tide"), what);
        assert.deepEqual(approved, ["words", "look"], `${what}: a new take was not heard yet`);
      }
      const next = s.voice(words);
      assert.equal(next.status, 0, next.said);
      assert.equal(s.charges(), 1, what);
      assert.equal(s.pair().mp3, tone(1), what);
      const more = s.voice(["tide"]);
      assert.equal(more.status, 0, more.said);
      assert.equal(s.charges(), 1, `${what}: and never again`);
      if (!first) assert.ok(readdirSync(join(w.root, "topics/tide/takes")).some((f) => f.endsWith(".mp3") && readFileSync(join(w.root, "topics/tide/takes", f)).toString("base64") === old.mp3), `${what}: the old take is kept`);
    }
    assert.deepEqual(names.slice(0, 2), ["recording-#.json", "paid-#.json"], "nothing comes between the answer and saving it");
    assert.ok(names.length >= (first ? 6 : 8), names.join());
  }
  assert.ok(between >= 4, `${between} times it was stopped between the two files`);
});
test("without ffmpeg the paid recording waits, the page says so, and using it asks for no credits", async () => {
  const w = world(), s = service(w), noFfmpeg = { PATH: "/usr/bin:/bin" };
  w.record();
  w.draw();
  await w.approve("words", "look", "voice");
  const old = s.pair(), before = (await w.shown("voice", "voice/again"))!.given;
  await w.does("voice/again", before);
  const r = s.voice(lastRun(w), noFfmpeg);
  assert.equal(r.status, 1, r.said);
  assert.match(r.said, /arrived and is kept.*ffmpeg.*next try uses it, and is not charged/s);
  w.end("failed", r.stderr);
  assert.deepEqual(s.pair(), old);
  assert.deepEqual(await s.approved(), ["words", "look", "voice"]);
  const html = await w.voice(), b = shown(html, "voice/kept")!;
  assert.match(html, /paid for, as a new take.*using it costs nothing/s);
  assert.doesNotMatch(html, /nothing was kept/);
  assert.equal(shown(html, "voice/again"), undefined);
  assert.equal(b.ask, "");
  await assert.rejects(w.does("voice/again", before), /paid for and waits to be used/);
  await w.does("voice/kept", b.given);
  assert.deepEqual(lastRun(w), ["tide", "kept", `as=${toRecord(STORY)}`]);
  const again = s.voice(lastRun(w));
  assert.equal(again.status, 0, again.said);
  assert.equal(s.charges(), 1);
  assert.equal(s.pair().mp3, tone(1));
  assert.deepEqual(await s.approved(), ["words", "look"]);
  assert.equal(s.voice(lastRun(w)).status, 1, "kept never records");
  assert.equal(s.charges(), 1);
});
test("a first recording that could not be put in place is not said to be lost", async () => {
  const w = world(), s = service(w);
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  w.end("failed", s.voice(lastRun(w), { PATH: "/usr/bin:/bin" }).stderr);
  const html = await w.voice();
  assert.match(html, /arrived and is kept/);
  assert.doesNotMatch(html, /nothing was kept/);
  assert.equal(shown(html, "voice/record"), undefined);
  assert.equal(shown(html, "voice/kept")!.off, false);
  await assert.rejects(w.does("voice/record", shown(html, "voice/kept")!.given), /paid for and waits to be used/);
});
test("a recording whose times are of other words is kept, never charged by itself, and can be set aside", async () => {
  const w = world(), s = service(w);
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  const words = lastRun(w), r = s.voice(words, { OTHER_WORDS: "yes" });
  assert.match(r.said, /arrived and is kept.*different script/s);
  w.end("failed", r.stderr);
  assert.equal(s.voice(words).status, 1);
  assert.equal(s.charges(), 1);
  const html = await w.voice(), b = shown(html, "voice/aside")!;
  assert.match(html, /can’t be used/);
  assert.equal(shown(html, "voice/kept"), undefined);
  assert.match(b.ask, /charged again/);
  await w.does("voice/aside", b.given);
  assert.ok(readdirSync(join(w.root, "topics/tide/takes")).some((f) => f.startsWith("unused-")));
  assert.ok(await w.shown("voice", "voice/record"));
  assert.equal(s.voice(words).status, 0);
  assert.equal(s.charges(), 2);
});
test("Stop waits for a recording that is asked for already, however slow, and until it is saved", async () => {
 for (const [slow, sign] of [["ARRIVES", ".arriving"], ["THINKS", ""]] as const) {
  const w = world(), s = service(w), words = ["tide", `as=${toRecord(STORY)}`];
  const child = spawn(TSX[0], [...TSX.slice(1), ...words], { cwd: w.root, env: s.env({ [slow]: "4000" }), stdio: "ignore" }), ended = new Promise((ok) => child.on("close", ok));
  await until(() => existsSync(`${s.log}${sign}`), "the answer to begin");
  const at = Date.now();
  child.kill("SIGTERM");
  setTimeout(() => child.kill("SIGTERM"), 200);
  assert.equal(await ended, 143);
  assert.ok(Date.now() - at > 3000, "longer than an ordinary program gets");
  assert.equal(s.pair().mp3, undefined, "it was stopped, so it is not in place");
  assert.equal(s.voice(words).status, 0);
  assert.equal(s.charges(), 1);
  assert.equal(s.pair().mp3, tone(1));
 }
});
test("a second recording waits for one that goes on after the app was killed, and an old mark does not block", async () => {
  const w = world(), s = service(w);
  await w.approve("words", "look");
  await w.does("voice/record", (await w.shown("voice", "voice/record"))!.given);
  w.memory.changeJob(w.memory.jobs()[0].id, { began: new Date().toISOString() }); // this one really runs, so by the real clock
  const words = lastRun(w), app = spawn("sh", ["-c", '"$@" & wait', "sh", ...TSX, ...words], { cwd: w.root, env: s.env({ THINKS: "7000" }), stdio: ["ignore", "pipe", "pipe"] });
  await until(() => s.charges() === 1, "the first to be charged");
  app.kill("SIGKILL");
  app.stdout.destroy();
  app.stderr.destroy();
  w.end("failed", "Jauntcut was closed while it was going");
  const html = await w.voice();
  assert.match(html, /still running/);
  assert.equal(shown(html, "voice/record")!.off, true);
  await assert.rejects(w.does("voice/record", shown(html, "voice/record")!.given), /still running/);
  for (const TZ of [undefined, "Asia/Kolkata", "America/New_York", "UTC"]) {
    const second = s.voice(words, TZ ? { TZ } : {});
    assert.equal(second.status, 1, String(TZ));
    assert.match(second.said, /still running, so nothing was recorded or charged/, `whatever the clock it goes by, ${TZ}`);
  }
  await until(() => s.pair().mp3 !== undefined && !readdirSync(join(w.root, "topics/tide/takes")).some((f) => /^(recording|paid)-/.test(f)), "the first to finish");
  assert.equal(s.charges(), 1);
  assert.doesNotMatch(await w.voice(), /still running|nothing was kept|did not work/);

  // The number of a program that is gone, and one that another program has by now.
  const gone = spawnSync("true").pid, mark = (pid: number, began: string) => writeFileSync(join(w.root, `topics/tide/takes/recording-${pid}.json`), JSON.stringify({ began }));
  const began = execFileSync("ps", ["-o", "lstart=", "-p", String(process.ppid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).trim();
  mark(gone, began);
  mark(process.ppid, "Mon Jan  1 00:00:00 2024");
  assert.equal(s.voice(["tide"]).status, 0);
  mark(process.ppid, began);
  assert.equal(s.voice(["tide"]).status, 1, "one that is really there does");
});
test("an approved voice is held to its sound and its mix, and one from before there were hashes counts as recorded", async () => {
  const w = world({ story: { ...STORY, sound: SOUND } }), s = service(w), put = (f: string, tone: number) => writeFileSync(join(w.root, "public/tide", f), readFileSync(TONES[tone]));
  w.record();
  w.mix();
  w.draw();
  assert.equal(await w.shown("voice", "voice/record"), undefined, "it needs no new one");
  await w.approve("words", "look", "voice");
  assert.deepEqual(await s.approved(), ["words", "look", "voice"]);
  put("voice.mp3", 1);
  assert.deepEqual(await s.approved(), ["words", "look"], "another sound beside the same times");
  await w.approve("voice");
  put("bed.wav", 1);
  assert.deepEqual(await s.approved(), ["words", "look"], "another mix");
  const w2 = world(), s2 = service(w2);
  assert.equal(s2.voice(["tide"]).status, 0);
  await w2.approve("words", "look", "voice");
  assert.equal(s2.voice(["tide"]).status, 0, "matched again, for nothing");
  assert.deepEqual(await s2.approved(), ["words", "look", "voice"]);
  writeFileSync(join(w2.root, "public/tide/voice.mp3"), readFileSync(TONES[1]));
  assert.deepEqual(await s2.approved(), ["words", "look"]);
  assert.equal(s2.pair().mp3, tone(2), "a sound put there by hand stays");
  assert.equal(s.charges() + s2.charges(), 1);
});

// A disk of its own, small enough to be filled.
test("on a full disk nothing is charged, and what is charged is kept when the disk fills up meanwhile", async () => {
  const dir = mkdtempSync(join(lab, "disk-")), image = join(dir, "small.dmg"), disk = join(dir, "disk"), temp = join(dir, "temp"), full = join(disk, "full");
  execFileSync("hdiutil", ["create", "-quiet", "-size", "60m", "-fs", "APFS", "-volname", "jauntcut-test", image]);
  execFileSync("hdiutil", ["attach", "-quiet", "-nobrowse", "-mountpoint", disk, image]);
  try {
    const w = world(), root = join(disk, "project"), topic = join(root, "topics/tide"), log = join(dir, "charges");
    mkdirSync(topic, { recursive: true });
    mkdirSync(temp);
    writeFileSync(join(topic, "story.ts"), w.tell(STORY));
    const press = (more: Record<string, string> = {}) => {
      const r = spawnSync(TSX[0], [...TSX.slice(1), "tide", `as=${toRecord(STORY)}`], { cwd: root, encoding: "utf8", env: { ...service(w).env({ CHARGES: log, BIG: "1000000", TMPDIR: temp, ...more }) } });
      return { status: r.status, said: r.stdout + r.stderr };
    };
    const charges = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").length : 0), away = () => readdirSync(temp).filter((f) => f.startsWith("jauntcut-paid-"));
    // Room for the mark and nothing more.
    execFileSync(process.execPath, ["-e", `require(${JSON.stringify(join(lab, "fill.cjs"))})(process.argv[1], 3000000)`, full]);
    for (let i = 0; i < 3; i++) {
      const r = press();
      assert.equal(r.status, 1, r.said);
      assert.match(r.said, /not enough room on the disk.*nothing was recorded or charged/);
      assert.deepEqual(readdirSync(join(topic, "takes")), [], "it leaves nothing behind either");
    }
    assert.equal(charges(), 0);

    rmSync(full);
    const during = press({ FILL: full });
    assert.equal(charges(), 1, during.said);
    assert.ok(statSync(full).size > 20_000_000, "it did fill up");
    assert.equal(during.status, 0, during.said); // what the room had to spare is enough to put it in place too
    assert.doesNotMatch(during.said, /temporary folder/, "it went into the room that was taken");
    assert.deepEqual(away(), []);
    rmSync(full);
    const next = press();
    assert.equal(next.status, 0, next.said);
    assert.equal(charges(), 1);

    // As if even the room were gone: then it is kept on another disk, and found there, also by the page.
    rmSync(join(topic, "voice.json"));
    const worst = press({ FILL: full, NO_ROOM: "yes" });
    assert.equal(charges(), 2, worst.said);
    assert.match(worst.said, /temporary folder/);
    assert.equal(away().length, 1);
    rmSync(full);
    const was = process.env.TMPDIR;
    process.env.TMPDIR = temp;
    try {
      const files = everyFile(root);
      assert.ok(waiting(root, "tide", STORY));
      assert.deepEqual(everyFile(root), files, "looking changes no file");
    } finally {
      if (was === undefined) delete process.env.TMPDIR;
      else process.env.TMPDIR = was;
    }
    assert.equal(away().length, 1);
    const last = press();
    assert.equal(last.status, 0, last.said);
    assert.equal(charges(), 2);
    assert.deepEqual(away(), [], "it was used, so it is not left there");
  } finally {
    execFileSync("hdiutil", ["detach", "-quiet", "-force", disk]);
  }
});

// ---- the caption ----
const credited = { ...STORY, sound: SOUND };
const WITH_CREDITS = `${CAPTION}\n\nSound: "Waves" by Ann, CC BY 4.0, https://example.org/waves\n${PHOTO_CREDIT}`;
test("save_caption takes only a caption that would be packed and says nothing new", async () => {
  const w = world({ story: credited });
  w.put(10, { "topics/tide/photos.json": JSON.stringify({ shore: PHOTO }) });
  const id = w.memory.addJob({ kind: "caption", what: "x", slug: "tide" }, w.ctx.now), t = w.toolCtx(id), [kind] = finishJobs, [save] = kind.tools;
  const hand = async (caption: string, more = {}) => String(await save.run(t, { caption, ...more }));
  for (const [caption, why, more] of [
    [CAPTION, /credit, word for word: "Waves" by Ann/, {}], [CAPTION, /Shore 1923/, {}],
    [`${WITH_CREDITS}\n#a #b #c #d`, /6 hashtags/, {}], [`It killed 4,000 people. ${WITH_CREDITS}`, /does not say "4,000"/, {}],
    [`It was 1923. ${WITH_CREDITS}`, /does not say "1923"/, {}],
    [WITH_CREDITS, /does not say "50"/, { youtubeTitle: "50 waves" }], [WITH_CREDITS, /can't have < or >/, { youtubeTitle: "<b>" }],
    [`समुद्र रात में उठा और किसी को पता नहीं चला\n${WITH_CREDITS}`, /Hindi or Marathi/, {}],
  ] as const) {
    assert.match(await hand(caption, more), why, caption);
    assert.equal(w.memory.job(id)?.result, undefined, "nothing is handed in");
  }
  assert.match(await hand(WITH_CREDITS), /^Saved/);
  assert.deepEqual(w.memory.job(id)?.result, { caption: WITH_CREDITS });
  assert.equal(existsSync(join(w.root, "topics/tide/post.ts")), false, "a job writes no file");
  assert.equal(kind.web || kind.code || kind.draws, false);
  assert.equal(kind.done!(undefined), "No caption was handed in");
  assert.equal(kind.done!({ caption: "x" }), undefined);
});
test("a Hindi caption has to be in Hindi, with credits in any letters", async () => {
  const lines = ["समुद्र रात में उठा और किसी को पता नहीं चला।"].map((caption) => ({ caption }));
  const w = world({ story: { ...STORY, language: "hi", lines, sound: SOUND } }), t = w.toolCtx(w.memory.addJob({ kind: "caption", what: "x", slug: "tide" }, w.ctx.now)), [save] = finishJobs[0].tools;
  const credit = '"Waves" by Ann, CC BY 4.0, https://example.org/waves';
  assert.match(String(await save.run(t, { caption: `The sea rose at night\n${credit}` })), /Latin letters/);
  assert.match(String(await save.run(t, { caption: `समुद्र रात में उठा था।\n#समुद्र\n${credit}` })), /^Saved/);
});
test("the job is told the language, the credits and what the person likes, as data", async () => {
  const w = world({ story: credited });
  w.memory.addPreference("No questions");
  const job = w.memory.job(w.memory.addJob({ kind: "caption", what: "x", slug: "tide", input: { wish: "Shorter" } }, w.ctx.now))!;
  const { system, ask } = await finishJobs[0].prompt({ root: w.root, memory: w.memory, now: w.ctx.now, job });
  assert.match(system, /in English/);
  const data = JSON.parse(ask.slice(ask.indexOf("{")));
  assert.deepEqual([data.likes, data.wish, data.script.length, data.credits], [["No questions"], "Shorter", LINES.length, ['"Waves" by Ann, CC BY 4.0, https://example.org/waves']]);
});
test("a photo named after a year does not hide that year elsewhere", async () => {
  const w = world();
  w.put(10, { "topics/tide/photos.json": JSON.stringify({ a: { ...PHOTO, title: "1923" } }) });
  const credits = creditsOf(w.root, "tide", STORY), own = ownWords(`In 1923 it came back.\n${credits[0].line}`, credits);
  assert.deepEqual(newNumbers([own], STORY), ["1923"]);
});
test("a caption is saved by a press, and what else is in post.ts stays", async () => {
  const w = world();
  await w.approve("words");
  w.put(10, { "topics/tide/post.ts": '// my notes\nexport const post = { caption: "", goodUntil: "2027-01-12", generated: { instagram: false, youtube: true }, youtube: { title: "Old", category: "travel", description: "Mine" } };' });
  const job = w.memory.addJob({ kind: "caption", what: "x", slug: "tide" }, w.ctx.now);
  w.memory.changeJob(job, { state: "done", result: { caption: `${CAPTION}</textarea><script>`, youtubeTitle: "The wave" } });
  const html = await w.finish(), b = shown(html, "finish/caption")!;
  assert.doesNotMatch(html, /<\/textarea><script>/);
  assert.match(html, /not saved until you press Save/);
  assert.match(b.ask, /notes written by hand/);
  assert.equal((await loadPost(w.root, "tide")).caption, "", "shown is not saved");
  await assert.rejects(w.does("finish/caption", { ...b.given, caption: "#a #b #c #d #e #f", title: "" }), /6 hashtags/);
  await w.does("finish/caption", { ...b.given, caption: CAPTION, title: "The wave", category: "education" });
  assert.deepEqual(await loadPost(w.root, "tide"), {
    caption: CAPTION, goodUntil: "2027-01-12", paidVoiceSince: "2026-12-01", generated: { instagram: true, youtube: true },
    youtube: { title: "The wave", category: "education", description: "Mine" },
  } satisfies HandPost);
  assert.equal(w.memory.job(job)?.settled, true);
  await assert.rejects(w.does("finish/caption", { ...b.given, caption: "Another", title: "" }), /changed elsewhere/);
  await w.does("finish/caption", { ...(await w.shown("finish", "finish/caption"))!.given, caption: CAPTION, title: "" });
  assert.equal((await loadPost(w.root, "tide")).youtube, undefined);
  assert.match(await w.finish(), /description you wrote is kept/);
  await w.does("finish/caption", { ...(await w.shown("finish", "finish/caption"))!.given, caption: `${CAPTION} again`, title: "" });
  await w.does("finish/caption", { ...(await w.shown("finish", "finish/caption"))!.given, caption: CAPTION, title: "New", category: "travel" });
  assert.deepEqual((await loadPost(w.root, "tide")).youtube, { title: "New", category: "travel", description: "Mine" }, "what was written by hand comes back");
  assert.doesNotMatch(await w.finish(), /description you wrote is kept/);
});
test("a caption can be turned down, and one that can't be read does no harm", async () => {
  const w = world({ assistant: "signedout" });
  await w.approve("words");
  const job = w.memory.addJob({ kind: "caption", what: "x", slug: "tide" }, w.ctx.now);
  w.memory.changeJob(job, { state: "done", result: { caption: ["<img>"] } });
  const html = await w.finish();
  assert.match(html, /can’t be read/);
  assert.match(html, /href="\/settings"/, "without the assistant it can be written by hand");
  assert.ok(shown(html, "finish/caption"));
  assert.equal(shown(html, "finish/write"), undefined);
  await assert.rejects(w.does("finish/write"), /not connected/);
  await w.does("finish/drop", shown(html, "finish/drop")!.given);
  assert.doesNotMatch(await w.finish(), /can’t be read/);
  const other = w.memory.addJob({ kind: "words", what: "x", slug: "tide" }, w.ctx.now);
  await w.does("finish/drop", { job: other });
  assert.equal(w.memory.job(other)?.settled, false, "only a caption's job is touched");
});
test("a caption is asked for once the words are approved", async () => {
  const w = world();
  await assert.rejects(w.does("finish/write"), /words have to be approved first/);
  await assert.rejects(w.does("finish/caption", { was: "", caption: CAPTION, title: "" }), /words have to be approved first/);
  await w.approve("words");
  await w.does("finish/write", { wish: " Shorter " });
  assert.deepEqual([w.asked[0].think, w.asked[0].about.input], ["caption", { wish: "Shorter" }]);
  await assert.rejects(w.does("finish/write"), /already being done/);
});

// ---- the files ----
const dir = mkdtempSync(join(tmpdir(), "film-"));
after(() => rmSync(dir, { recursive: true, force: true }));
execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=navy:s=1080x1920:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart", join(dir, "a.mp4")]);
const film = readFileSync(join(dir, "a.mp4"));
const finished = async (post: HandPost = { caption: CAPTION, paidVoiceSince: "2026-12-01" }, story = STORY) => {
  const w = world({ story });
  w.record();
  if (story.sound) w.mix();
  w.draw();
  w.put(23, { "topics/tide/post.ts": `export const post = ${JSON.stringify(post)};` });
  await w.approve("words", "look", "voice");
  return w;
};
const filmed = (w: Awaited<ReturnType<typeof finished>>, checked = true) => {
  w.put(25, { "out/instagram/tide.mp4": film });
  if (checked) passed(w.root, "tide");
};
test("Make the files asks first, then makes the video and packs it", async () => {
  const w = await finished(), b = (await w.shown("finish", "finish/make"))!;
  assert.match(b.ask, /ten minutes or more.*works hard/);
  assert.equal(b.off, false);
  await assert.rejects(w.does("finish/pack"), /have to be made again first/, "packing never starts a video");
  await w.does("finish/make", b.given);
  await assert.rejects(w.does("finish/make", b.given), /already being done/);
  const as = `as=${(await stateOf(w.memory, w.root, "tide")).prints.voice}`;
  assert.deepEqual(w.runs(), [[["render", "tide", as], ["pack", "tide", as]]]);
  assert.equal(w.asked[0].about.heavy, true);
});
test("no video is started while anything is missing", async () => {
  const cases: [string, (w: Awaited<ReturnType<typeof finished>>) => void, RegExp][] = [
    ["a design changed since", (w) => w.put(12, { "topics/tide/scenes.tsx": "// another" }), /look has to be approved first/],
    ["words changed since", (w) => w.put(12, { "topics/tide/story.ts": w.tell({ ...STORY, title: "x" }) }), /words have to be approved first/],
    ["another take", (w) => w.put(20, { "topics/tide/voice.json": "{}" }), /voice has to be approved first/],
    ["stills drawn before the voice", (w) => w.put(19, { "out/stories/tide/checked.txt": "x" }), /pictures have not passed/],
    ["no caption", (w) => w.put(23, { "topics/tide/post.ts": "export const post = {};" }), /caption is not written yet/],
    ["six hashtags", (w) => w.put(23, { "topics/tide/post.ts": 'export const post = { caption: "#a #b #c #d #e #f", paidVoiceSince: "2026-12-01" };' }), /6 hashtags/],
    ["old news", (w) => w.put(23, { "topics/tide/post.ts": `export const post = ${JSON.stringify({ caption: CAPTION, paidVoiceSince: "2026-12-01", goodUntil: "2026-12-29" })};` }), /only good until 29 December 2026/],
    ["no paid plan", (w) => w.memory.choose({ paidVoiceSince: undefined }), /free plan allows no commercial use/],
    ["another day in Settings", (w) => w.memory.choose({ paidVoiceSince: "2026-12-02" }), /Press Save the caption/],
  ];
  for (const [name, change, why] of cases) {
    const w = await finished();
    change(w);
    const html = await w.finish();
    assert.match(html, why, name);
    assert.equal(shown(html, "finish/make")!.off, true, name);
    await assert.rejects(w.does("finish/make"), why, name);
    assert.deepEqual(w.asked, [], name);
  }
});
test("a video that is made is not made again when only packing failed", async () => {
  const w = await finished();
  await w.does("finish/make");
  filmed(w);
  w.end("failed", "no space left");
  const html = await w.finish();
  assert.match(html, /Packing did not work/);
  assert.ok(shown(html, "finish/pack") && !shown(html, "finish/pack")!.off);
  await w.does("finish/pack");
  assert.deepEqual(w.runs()[1], [["pack", "tide", `as=${(await stateOf(w.memory, w.root, "tide")).prints.voice}`]]);
  w.end("done");
  w.put(26, { "topics/tide/voice.json": readFileSync(join(w.root, "topics/tide/voice.json"), "utf8") });
  w.put(27, { "out/stories/tide/checked.txt": "x" });
  assert.equal(await w.shown("finish", "finish/pack"), undefined, "something it was made from is newer");
  await assert.rejects(w.does("finish/pack"), /made again first/);
});
test("a video that did not pass its last check is not packed", async () => {
  const w = await finished();
  filmed(w, false);
  assert.equal(await w.shown("finish", "finish/pack"), undefined);
  assert.match(await w.finish(), /did not pass the last check/);
});
test("the video can be watched in Finish, and says when it is not of the post as it is", async () => {
  const w = await finished(), said = async () => { const html = await w.finish(); return { plays: /<video src="\/video\/tide\?\d+" controls/.test(html), old: html.includes("This video is from before the last changes"), unpassed: html.includes("it did not pass the last check") }; };
  assert.deepEqual(await said(), { plays: false, old: false, unpassed: false }); // none is made
  filmed(w);
  assert.deepEqual(await said(), { plays: true, old: false, unpassed: false });
  w.put(25, { "out/instagram/tide.mp4": "another film, not checked" });
  assert.deepEqual(await said(), { plays: true, old: false, unpassed: true });
  w.put(26, { "topics/tide/voice.json": readFileSync(join(w.root, "topics/tide/voice.json"), "utf8") });
  assert.deepEqual(await said(), { plays: true, old: true, unpassed: false });
});
test("what packing finds is said without commands", async () => {
  const w = await finished();
  filmed(w);
  utimesSync(join(w.root, "public/tide/voice.mp3"), at(20), at(20));
  rmSync(join(w.root, "out/instagram/tide-checked.txt"));
  writeFileSync(join(w.root, "out/instagram/tide-checked.txt"), "another file");
  const { plain } = await import("./wizard/stands"), { problems } = await pack("tide", w.root, w.ctx.now);
  assert.ok(problems.length);
  for (const p of problems.map(plain)) assert.doesNotMatch(p, /npm run|npx|topics\//, p);
  assert.equal(plain("topics/tide/scenes.tsx changed after out/instagram/tide.mp4 was made: make it again"), "The design changed after it was made: make it again");
});
test("the caption check here and the one in packing find the same", async () => {
  for (const [caption, good] of [[WITH_CREDITS, true], [CAPTION, false], [WITH_CREDITS.replace("CC BY 4.0", "CC0"), false], [`${WITH_CREDITS} #a #b #c #d`, false], [WITH_CREDITS.replace("cropped", "cut"), false]] as const) {
    const w = await finished({ caption, paidVoiceSince: "2026-12-01" }, credited);
    w.put(10, { "topics/tide/photos.json": JSON.stringify({ shore: PHOTO }) });
    w.put(23, { "out/stories/tide/checked.txt": "x" });
    filmed(w);
    const { problems } = await pack("tide", w.root, w.ctx.now), mine = captionProblems("tide", await loadPost(w.root, "tide"), creditsOf(w.root, "tide", credited));
    assert.equal(problems.length === 0, good, problems.join());
    assert.equal(mine.length, problems.length, `${mine.join()} / ${problems.join()}`);
  }
});
test("once packed: the steps, the Finder, and where it was posted", async () => {
  const w = await finished(), opened: string[] = [], was = finder.show;
  filmed(w);
  finder.show = async (path) => void opened.push(path);
  try {
    await assert.rejects(w.does("finish/show"), /no folder yet/);
    await assert.rejects(w.does("finish/posted", { where: "Instagram", day: "2026-12-30" }), /nothing is packed/);
    assert.deepEqual((await pack("tide", w.root, w.ctx.now)).problems, []);
    const html = await w.finish();
    assert.match(html, /href="\/steps\/tide"/);
    assert.match(html, /out\/packs\/tide\//);
    await w.does("finish/show");
    assert.deepEqual(opened, [join(w.root, "out/packs/tide/steps.html")]);
    for (const slug of ["../tide", "-R", "tide/..", "/etc"]) await assert.rejects(w.does("finish/show", { slug }), /isn’t there/, slug);
    assert.equal(opened.length, 1);
  } finally {
    finder.show = was;
  }
  const post = (where: string, day: string, more = {}) => w.does("finish/posted", { where, day, ...more }), all = () => w.memory.posted().map((p) => `${p.where} ${p.day}`);
  await assert.rejects(post("Instagram", "2026-12-31"), /31 December 2026 has not come yet/);
  for (const day of ["2026-02-30", "yesterday"]) await assert.rejects(post("Instagram", day), /Choose the day/);
  await assert.rejects(post("other", "2026-12-30", { other: " " }), /Say where/);
  const listed = async () => postsPage(await cards(w.root, w.ctx.now, w.memory), undefined, [], "2026-12-30");
  assert.match(await listed(), /One post is ready to go out/);
  await post("Instagram", "2026-12-30");
  assert.match(await listed(), /No posts are ready to go out.*One is out<.*Posted on Instagram, 30 December 2026/s);
  await assert.rejects(post("other", "2026-12-29", { other: "instagram" }), /noted for Instagram already/);
  await post("other", "2026-12-29", { other: "My <b>blog</b>" });
  assert.deepEqual(all(), ["My <b>blog</b> 2026-12-29", "Instagram 2026-12-30"]);
  assert.doesNotMatch(await w.finish(), /My <b>blog/);
  await w.does("finish/put-right", { was: "My <b>blog</b>", where: "youtube", day: "2026-12-24" });
  assert.deepEqual(all(), ["YouTube 2026-12-24", "Instagram 2026-12-30"]);
  await assert.rejects(w.does("finish/put-right", { was: "YouTube", where: "Instagram", day: "2026-12-24" }), /already/);
  assert.doesNotMatch(await w.finish(), /href="\/results"/);
  await w.does("finish/put-right", { was: "YouTube", where: "YouTube", day: "2026-12-23" });
  assert.match(await w.finish(), /out for a week.*href="\/results"/);
  w.memory.addResult({ post: "tide", where: "YouTube", kind: "story", format: "story", posted: "2026-12-23", read: "2026-12-30", views: 10 });
  assert.doesNotMatch(await w.finish(), /href="\/results"/);
  await w.does("finish/not-posted", { was: "YouTube" });
  assert.deepEqual(all(), ["Instagram 2026-12-30"]);
});

// ---- carousels ----
test("a carousel has no voice, its caption is shown and not edited, and its slides are exported then packed", async () => {
  const w = setUp(), { ctx, memory, root } = w, says = "Slow <b>days</b> in Galle. #galle";
  const slide = (kind: string, what: string, words = `About the ${what}`) => ({ kind, alt: `The ${what} of the fort`, words: { a: words } });
  const carousel = (checked: string) => `export const carousel = ${JSON.stringify({ slug: "fort", title: "Galle", type: "tips", slides: [slide("cover", "gate"), slide("tip", "tower", "Rs 100 a seat"), slide("tip", "wall"), slide("tip", "well"), slide("summary", "lighthouse")], caption: says, facts: [{ url: "https://example.org/fare", checked, backs: ["Rs 100 a seat"] }] })};`;
  w.put({ "topics/fort/carousel.ts": carousel("2026-12-20"), "topics/fort/slides.tsx": "// a design" });
  const page = async () => (await finishStep.page(ctx, { slug: "fort", query: new URLSearchParams() })).body, make = () => finishStep.actions.make(ctx, { slug: "fort" });
  const approve = async () => {
    const { prints } = await stateOf(memory, root, "fort");
    for (const s of ["words", "look"] as const) memory.approve("fort", s, prints[s], ctx.now);
  };
  await assert.rejects(make(), /words have to be approved first/);
  await approve();
  const html = await page();
  assert.ok(html.includes("Slow &lt;b&gt;days&lt;/b&gt; in Galle."));
  assert.equal(shown(html, "finish/caption"), undefined);
  for (const does of ["caption", "write"]) await assert.rejects(finishStep.actions[does](ctx, { slug: "fort", caption: "x" }), /Words|words/);
  await assert.rejects(voiceStep.actions.record(ctx, { slug: "fort", words: "x", narrator: "x" }), /has no voice/);
  assert.match((await voiceStep.page(ctx, { slug: "fort", query: new URLSearchParams() })).body, /A carousel has no voice/);
  await make();
  const as = `as=${(await stateOf(memory, root, "fort")).prints.look}`;
  assert.deepEqual(w.asked.map((a) => a.run), [[["carousel", "fort", as], ["pack", "fort", as]]]);
  w.memory.changeJob(memory.jobs()[0].id, { state: "done" });
  w.put({ "topics/fort/carousel.ts": carousel("2026-10-01") });
  await approve();
  await assert.rejects(make(), /checked 90 days ago/);
});

test("a carousel with real photos is not made or packed while a slide has no description of its picture", async () => {
  const w = setUp(), { ctx, memory, root } = w, slide = (kind: string, what: string, alt?: string) => ({ kind, ...(alt === undefined ? {} : { alt }), words: { a: `About the ${what}` } });
  const all = (alt?: string) => [slide("cover", "gate", alt), slide("tip", "tower", alt), slide("tip", "wall", alt), slide("tip", "well", alt), slide("summary", "light", alt)];
  const write = (slides: object[]) => w.put({ "topics/fort/carousel.ts": `export const carousel = ${JSON.stringify({ slug: "fort", title: "Galle", type: "tips", slides, caption: "Slow days in Galle.", facts: [] })};` });
  write(all());
  w.put({ "topics/fort/slides.tsx": "// a design", "topics/fort/photos.json": "{}" });
  memory.keepPost({ slug: "fort", look: "photos", started: "2026-12-30" });
  const page = async () => (await finishStep.page(ctx, { slug: "fort", query: new URLSearchParams() })).body, make = () => finishStep.actions.make(ctx, { slug: "fort" });
  const approve = async () => {
    const { prints } = await stateOf(memory, root, "fort");
    for (const s of ["words", "photos", "look"] as const) memory.approve("fort", s, prints[s], ctx.now);
  }, told = (n: number) => w.put({ "topics/fort/alts.json": JSON.stringify(Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { text: `Stone ${"abcde"[i]}`, of: "x" }]))) });
  told(4);
  await approve();
  assert.match(await page(), /lide 5: no description of its picture yet[^]*Open Look/);
  await assert.rejects(make(), /lide 5: no description of its picture yet/);
  told(5);
  await approve();
  await make();
  assert.equal(w.asked.length, 1);
  // One made before there was such a file goes out with what stands in carousel.ts.
  memory.changeJob(memory.jobs()[0].id, { state: "done" });
  rmSync(join(root, "topics/fort/alts.json"));
  write(all("The fort"));
  await approve();
  await make();
  assert.equal(w.asked.length, 2);
});

// ---- a change while the files wait or are made ----
const run = (cwd: string, script: string, words: string[], more: Record<string, string> = {}) => {
  const r = spawnSync(resolve("node_modules/.bin/tsx"), [resolve(script), ...words], { cwd, encoding: "utf8", env: { ...process.env, ...more } });
  return { status: r.status, said: r.stdout + r.stderr };
};
const CHANGED = /changed after you said yes/;
test("packing holds the post against what was approved, and by hand it goes on as before", async () => {
  const w = await finished();
  filmed(w);
  await w.does("finish/pack");
  const words = w.runs()[0]![0].slice(1), good = run(w.root, "scripts/pack.ts", words);
  assert.equal(good.status, 0, good.said);
  w.put(12, { "topics/tide/scenes.tsx": "// one nobody looked at, with an older date" });
  const bad = run(w.root, "scripts/pack.ts", words);
  assert.equal(bad.status, 1);
  assert.match(bad.said, CHANGED);
  const byHand = run(w.root, "scripts/pack.ts", ["tide"]);
  assert.equal(byHand.status, 0, byHand.said);
  assert.match(run(w.root, "scripts/pack.ts", ["tide", "more"]).said, /usage/);
});
test("a carousel is held against it before anything is drawn", async () => {
  const w = setUp(), slides = (what: string) => w.put({ "topics/fort/slides.tsx": what });
  w.put({ "topics/fort/carousel.ts": 'export const carousel = { slug: "fort", title: "Fort", type: "tips", slides: [], caption: "x", facts: [] };' });
  slides("// one");
  const as = `as=${(await stateOf(w.memory, w.root, "fort")).prints.look}`, make = (...words: string[]) => run(w.root, "scripts/carousel.ts", ["fort", ...words]).said;
  assert.match(make(as), /has no slides yet/, "it gets past the check");
  slides("// two");
  assert.match(make(as), CHANGED);
  assert.match(make(), /has no slides yet/);
});
test("a video is held against it at the start and again before it is put in place", async () => {
  // render.sh itself, with the drawing, the copy and the last check played by files that only note that they ran.
  const w = await finished(), note = (name: string) => `echo ${name} >> did.txt\n`, tsx = resolve("node_modules/.bin/tsx");
  w.put(10, {
    "public/tide/pic.png": "one", "scripts/render.sh": readFileSync("scripts/render.sh", "utf8"), "scripts/strip-meta.sh": note("strip"), "scripts/export-ig.sh": note("copy"),
    "bin/npx": `#!/bin/sh\ncase "$*" in\n*approved.ts*) shift 2; exec "${tsx}" "${resolve("scripts/wizard/approved.ts")}" "$@";;\n*"remotion render"*) echo draw >> did.txt; echo film > out/tide.mp4; eval "$CHANGE";;\n*) echo "$2" >> did.txt;;\nesac\n`,
  });
  execFileSync("chmod", ["+x", join(w.root, "bin/npx")]);
  await w.approve("words", "look", "voice");
  const as = `as=${(await stateOf(w.memory, w.root, "tide")).prints.voice}`;
  const render = (words: string[], CHANGE = "") => {
    rmSync(join(w.root, "did.txt"), { force: true });
    const r = spawnSync("bash", [join(w.root, "scripts/render.sh"), "tide", ...words], { cwd: w.root, encoding: "utf8", env: { ...process.env, CHANGE, PATH: `${join(w.root, "bin")}:${process.env.PATH}` } });
    return { status: r.status, said: r.stdout + r.stderr, did: existsSync(join(w.root, "did.txt")) ? readFileSync(join(w.root, "did.txt"), "utf8").trim().split("\n") : [] };
  };
  const good = render([as]);
  assert.equal(good.status, 0, good.said);
  assert.ok(good.did.includes("draw") && good.did.includes("copy"), good.did.join());
  const refused = (change: string, why: RegExp) => {
    const during = render([as], change);
    assert.equal(during.status, 1, change);
    assert.match(during.said, why);
    assert.ok(during.did.includes("draw") && !during.did.includes("copy"), during.did.join());
    assert.equal(existsSync(join(w.root, "out/tide.mp4")), false, "what may show the change is not left");
  };
  refused("mv public/tide/pic.png kept; echo two > public/tide/pic.png; sleep 0.05; mv kept public/tide/pic.png; touch public/tide/pic.png", /changed while its files were made/);
  refused("cp -p public/tide/pic.png kept; echo two > public/tide/pic.png; sleep 0.05; cp -p kept public/tide/pic.png; rm kept", /changed while its files were made/); // with its old date
  assert.equal(render([as]).status, 0, "it is what was approved again, and stays so");
  refused("echo two > public/tide/pic.png", CHANGED);
  writeFileSync(join(w.root, "public/tide/pic.png"), "one");
  refused('echo "// changed" > topics/tide/scenes.tsx', CHANGED);
  const before = render([as]);
  assert.equal(before.status, 1);
  assert.ok(!before.did.includes("draw"), before.did.join());
  assert.equal(render([]).status, 0, "by hand nothing is asked");
});

test("what a design draws is part of what is approved, by what is in it", async () => {
  const w = world(), topic = "topics/tide", pub = "public/tide", approved = async () => (await stateOf(w.memory, w.root, "tide")).approved, all = ["words", "photos", "look", "voice"];
  w.put(10, { [`${topic}/photos.json`]: JSON.stringify({ "line-1": PHOTO }), [`${pub}/photos/line-1.jpg`]: "picture A", [`${pub}/photos/line-2.jpg`]: "not on the list", [`${topic}/map.json`]: "[1]", [`${topic}/part.tsx`]: "export const a = 1;" });
  w.record();
  // Files are really put there now, whatever day they say, so the stills are really drawn now too.
  const drawNow = async () => {
    await new Promise((ok) => setTimeout(ok, 5));
    w.draw();
    utimesSync(join(w.root, "out/stories/tide/checked.txt"), new Date(), new Date());
  };
  const again = async () => (await drawNow(), w.approve("words", "photos", "look", "voice"));
  await again();
  assert.deepEqual(await approved(), all);
  assert.equal((await w.shown("voice", "voice/rest")), undefined, "the stills are of it");
  for (const [file, body, left] of [
    [`${pub}/photos/line-1.jpg`, "picture B", ["words"]], [`${pub}/photos/line-2.jpg`, "NOT on the list", ["words", "photos"]],
    [`${topic}/map.json`, "[2]", ["words", "photos"]], [`${topic}/part.tsx`, "export const a = 2;", ["words", "photos"]], [`${pub}/new.png`, "more", ["words", "photos"]],
  ] as const) {
    w.put(9, { [file]: body }); // of the same size where it was there, and with an older date
    assert.deepEqual(await approved(), left, file);
    assert.ok(await w.shown("voice", "voice/rest"), `${file}: the stills were drawn before it`);
    await again();
  }
  w.put(9, { [`${topic}/post.ts`]: "export const post = {};", [`${topic}/takes/x.json`]: "{}", [`${topic}/notes.txt`]: "mine", [`${pub}/.DS_Store`]: "x" });
  assert.deepEqual(await approved(), all, "these are not drawn");
  rmSync(join(w.root, pub, "photos/line-1.jpg"));
  assert.deepEqual(await approved(), ["words"]);
});

test("a video from before a picture was replaced is not taken for the video of this post", async () => {
  const w = await finished(), says = /made and up to date/;
  filmed(w);
  assert.match(await w.finish(), says);
  w.put(9, { "public/tide/pic.png": "another" });
  await w.approve("words", "look", "voice");
  assert.doesNotMatch(await w.finish(), says);
  await assert.rejects(w.does("finish/pack"), /pictures have not passed|have to be made again first/);
});
test("a link in a post is never followed out of it, never passes for unchanged, and never breaks a page", async () => {
  const far = mkdtempSync(join(lab, "far-"));
  writeFileSync(join(far, "a.png"), "SECRET");
  const cases: [string, (w: ReturnType<typeof world>) => void][] = [
    ["a file elsewhere", (w) => symlinkSync(join(far, "a.png"), join(w.root, "public/tide/a.png"))],
    ["another post's file", (w) => (w.put(9, { "public/monk/a.png": "x" }), symlinkSync("../monk/a.png", join(w.root, "public/tide/a.png")))],
    ["a folder elsewhere", (w) => symlinkSync(far, join(w.root, "public/tide/more"))],
    ["its own folder, round and round", (w) => symlinkSync(join(w.root, "public/tide"), join(w.root, "public/tide/a.png"))],
    ["part of its design", (w) => symlinkSync(join(far, "a.png"), join(w.root, "topics/tide/part.tsx"))],
    ["its voice", (w) => (rmSync(join(w.root, "public/tide/voice.mp3")), symlinkSync(far, join(w.root, "public/tide/voice.mp3")))],
    ["all of its folder", (w) => (renameSync(join(w.root, "public/tide"), join(w.root, "public/moved")), symlinkSync(join(w.root, "public/moved"), join(w.root, "public/tide")))],
  ];
  for (const [name, link] of cases) {
    const w = world();
    w.record();
    w.draw();
    await w.approve("words", "look", "voice");
    link(w);
    const st = await stateOf(w.memory, w.root, "tide"), last = name === "its voice" ? ["words", "look"] : ["words"];
    assert.deepEqual(st.approved, last, name);
    assert.notEqual((await stateOf(w.memory, w.root, "tide")).prints.voice, st.prints.voice, `${name}: nobody can say that it is the same`);
    await assert.rejects(approve(w.memory, w.root, "tide", "look", st.prints.look, at(28)), /tide.*(leads out of this post or to a folder|not a folder of its own)\. Put the file itself there/, name);
    const files = everyFile(w.root);
    assert.doesNotMatch(await w.voice() + await w.finish(), /SECRET/);
    assert.deepEqual(everyFile(w.root), files, name);
  }
  // One that stays in the folder counts for what it leads to, and one that leads nowhere for that.
  const w = world(), approved = async () => (await stateOf(w.memory, w.root, "tide")).approved, all = ["words", "look", "voice"], ok = () => w.approve("words", "look", "voice");
  w.put(9, { "public/tide/kept.bin": "one" });
  w.record();
  symlinkSync("kept.bin", join(w.root, "public/tide/a.png"));
  symlinkSync("gone.bin", join(w.root, "public/tide/b.png"));
  await ok();
  assert.deepEqual(await approved(), all);
  w.put(9, { "public/tide/kept.bin": "two" });
  assert.deepEqual(await approved(), ["words"], "what it leads to changed");
  await ok();
  w.put(9, { "public/tide/gone.bin": "there" });
  assert.deepEqual(await approved(), ["words"], "it leads somewhere now");
});
test("looking at a post changes no file, whatever a killed recording left behind", async () => {
  const w = world(), s = service(w), takes = join(w.root, "topics/tide/takes");
  await w.approve("words", "look");
  assert.equal(s.voice(["tide"], { AT: "2", KILL: "yes" }).signal, "SIGKILL");
  assert.deepEqual(readdirSync(takes).map((f) => f.replace(/\d+/, "#")).sort(), ["recording-#.json", "room-#.part"]);
  const files = everyFile(w.root);
  assert.equal(shown(await w.voice(), "voice/kept")?.off, false, "the answer in the room is found");
  await w.finish();
  assert.deepEqual(everyFile(w.root), files);
  // Other words are recorded meanwhile: the one that is paid for is still kept.
  w.put(29, { "topics/tide/story.ts": w.tell({ ...STORY, voice: OTHER }) });
  assert.equal(s.voice(["tide"]).status, 0);
  w.put(29, { "topics/tide/story.ts": w.tell(STORY) });
  assert.equal(s.voice(["tide", "kept"]).status, 0);
  assert.equal(s.charges(), 2, "one for each narrator");
  assert.equal(s.pair().mp3, tone(1));
});

// ---- a connected app at work on the post ----
test("nothing is written into a post while a connected app works on it", async () => {
  const w = await finished(), read = (f: string) => readFileSync(join(w.root, "topics/tide", f), "utf8"), files = () => ["story.ts", "scenes.tsx", "post.ts"].map(read);
  await keepDesign(w.root, "tide", { why: "the first", now: at(20) });
  w.put(10, { "topics/tide/scenes.tsx": "// a second design" });
  await w.approve("words", "look", "voice");
  w.memory.choose({ narrators: { en: OTHER } });
  const narrator = (await w.shown("voice", "voice/narrator"))!.given, caption = { ...(await w.shown("finish", "finish/caption"))!.given, caption: "Another. #sea", title: "" };
  const does: [string, () => Promise<unknown>][] = [
    ["narrator", () => w.does("voice/narrator", narrator)], ["caption", () => w.does("finish/caption", caption)],
    ["back", () => lookStep.actions.back(w.ctx, { slug: "tide", version: 1 })],
  ];
  const before = files(), approved = (await stateOf(w.memory, w.root, "tide")).approved;
  assert.deepEqual(approved, ["words", "look", "voice"]);
  w.memory.useFor("tide", "npm run map tide");
  for (const [name, press] of does) {
    await assert.rejects(press(), /connected app is working on this post/, name);
    assert.deepEqual(files(), before, name);
    assert.deepEqual((await stateOf(w.memory, w.root, "tide")).approved, approved, name);
  }
  assert.equal(w.asked.length, 0);
  w.memory.doneWith();
  for (const [name, press] of does) {
    const now = files();
    await press();
    assert.notDeepEqual(files(), now, `${name}: and once it is done, each does its work`);
  }
});

// ---- another name ----
test("a post keeps its approvals under another name, and loses them when its design changes", async () => {
  const design = (slug: string) => `import { Pic } from "../${slug}/pic";\nexport const x = <Pic slug="${slug}" src={"${slug}/a.jpg"} />;\n`;
  for (const [kind, main] of [["carousel", "carousel.ts"], ["story", "story.ts"]] as const) {
    const code = kind === "story" ? `export const story = ${JSON.stringify(STORY)};\n` : 'export const carousel = { slug: "tide", title: "Tide", type: "tips", slides: [], caption: "The tide", facts: [] };\n', look = kind === "story" ? "scenes.tsx" : "slides.tsx";
    const drawn = { "topics/tide/pic.tsx": `export const at = "public/tide/a.jpg";\n`, "topics/tide/map.json": "[1]", "topics/tide/photos.json": JSON.stringify({ a: PHOTO }), "public/tide/photos/a.jpg": "a picture", "public/tide/b.png": "another" };
    const root = projectOf({ [`topics/tide/${main}`]: code, [`topics/tide/${look}`]: design("tide"), ...drawn }), memory = new Memory(root);
    try {
      for (const step of ["words", "photos", "look"] as const) await approve(memory, root, "tide", step, (await stateOf(memory, root, "tide")).prints[step], at(20));
      const r = spawnSync(resolve("node_modules/.bin/tsx"), ["scripts/rename-topic.ts", "tide", "ebb"], { cwd: root, encoding: "utf8" });
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.equal(readFileSync(join(root, "topics/ebb", look), "utf8"), design("ebb"), "the name in its design did change");
      assert.deepEqual((await stateOf(memory, root, "ebb")).approved, ["words", "photos", "look"], kind);
      writeFileSync(join(root, "topics/ebb", look), design("other"));
      assert.deepEqual((await stateOf(memory, root, "ebb")).approved, ["words", "photos"], `${kind}: another post's files are another design`);
    } finally {
      memory.close();
      rmSync(root, { recursive: true, force: true });
    }
  }
});
