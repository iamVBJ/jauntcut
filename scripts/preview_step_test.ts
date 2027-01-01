// The Preview step, and words a person types themself. Nothing is drawn, recorded or asked of the assistant: the
// runner only notes what it was asked, and the address of the player is made up. The player has its own live_test.ts.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { spokenText } from "../src/story/timing";
import { VOICE_RATE, writeVoiceSound } from "./audio";
import { lineToRecord, MODEL, toRecord } from "./voice-print";
import { loadCarousel, loadStory } from "./wizard/files";
import { changing, credits } from "./wizard/line-costs";
import type { LineVoice, LineVoices } from "./wizard/line-voices";
import { previewStep } from "./wizard/preview";
import { approve, stateOf } from "./wizard/state";
import { lineFile, putWhole } from "./wizard/takes";
import { setUp } from "./wizard/testing";
import { type Approvable, type Connected, Refused } from "./wizard/types";
import { wordsStep } from "./wizard/words";
import { sweptOf, toldOf } from "./wizard/words-keep";
import { judge, printOf, type Words } from "./wizard/words-shape";
import { leansOn, typed } from "./wizard/words-type";

const TODAY = "2026-12-30", A = "https://www.example.org/wave", B = "https://museum.example.com/trees";
const STORY: Story = {
  slug: "tide", title: "The wave", voice: { id: "abc", name: "Sarah" },
  lines: [
    { caption: "In January 1700 the sea ran into villages in Japan.", say: "[softly] In January seventeen hundred the sea ran into villages in Japan." },
    { caption: "Whole forests of dead cedars stood across the ocean." },
    { caption: "Together they gave the wave its date." },
  ],
  sources: [{ claim: "The wave in Japan", url: A, backs: ["In January 1700 the sea ran into villages"], checked: TODAY }, { claim: "The dead trees", url: B, backs: ["forests of dead cedars"], checked: TODAY }],
  questions: [{ ask: "What was found in America?", answer: "Whole forests of dead cedars" }],
  sound: { places: [{ on: "the sea ran", play: "waves", until: "dead cedars" }] },
};
const CAROUSEL: Carousel = {
  slug: "tide", title: "The coast", type: "tips", caption: "Two tips for the coast.\n\n#coast", facts: [{ url: A, backs: ["The train takes two hours"], checked: TODAY }],
  slides: [{ kind: "cover", alt: "a bay", words: { title: "The south coast" } }, { kind: "tip", alt: "a train", words: { title: "Take the train", how: "The train takes two hours" } }],
};
// Posts that pass the whole check, for what goes on only then.
const filler = "The water moved slowly over the flat land and the people watched it from the hill above the harbour.";
const WHOLE: Story = {
  slug: "tide", title: "The wave", voice: { id: "abc", name: "Sarah" },
  lines: ["In 1700 the sea rose at midnight.", "Nobody had felt the ground shake.", "The wave came from another shore.", "Trees there had drowned that winter.", "Old books kept the exact night.", ...Array.from({ length: 8 }, () => filler)].map((caption) => ({ caption })),
  questions: [["When?", "In 1700"], ["Was it felt?", "Nobody had felt"], ["From where?", "another shore"], ["What was left?", "Trees there had drowned"], ["How do we know?", "Old books"]].map(([ask, answer]) => ({ ask, answer })),
  sources: [{ claim: "The day", url: A, backs: ["In 1700 the sea rose", "Nobody had felt the ground shake", "came from another shore", "Trees there had drowned that winter", "Old books kept the exact night"], checked: TODAY }],
};
const SLIDES: Carousel = {
  ...CAROUSEL, slides: [CAROUSEL.slides[0], ...["Take the train", "Bring a hat", "Go early", "Eat by the sea"].map((title) => ({ kind: title === "Eat by the sea" ? ("summary" as const) : ("tip" as const), alt: `for ${title}`, words: { title, how: `${title}, and the day goes well` } }))], facts: [],
};
const world = ({ kind = "story" as "story" | "carousel", look = "drawn" as "drawn" | "photos", assistant = "ready" as Connected, story = STORY, carousel = CAROUSEL, design = true } = {}) => {
  const w = setUp({ assistant, now: new Date(Date.now() + 60_000) }), { root, memory } = w, film = kind === "story", asked: [string, string][] = [];
  const ctx = { ...w.ctx, live: { at: async (slug: string, v: string) => (asked.push([slug, v]), `http://127.0.0.1:65000/TOKEN/${slug}/?v=${v}`) } };
  w.put({ [`topics/tide/${kind}.ts`]: `export const ${kind} = ${JSON.stringify(film ? story : carousel)};\n`, ...(design ? { [film ? "topics/tide/scenes.tsx" : "topics/tide/slides.tsx"]: "// a design" } : {}) });
  memory.keepPost({ slug: "tide", look, started: TODAY });
  const ok = async (...steps: Approvable[]) => { for (const s of steps) await approve(memory, root, "tide", s, (await stateOf(memory, root, "tide")).prints[s], ctx.now); };
  const put = (f: string, body: string | Buffer, late = 30) => {
    const at = new Date(Date.now() + late * 1000);
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
    utimesSync(join(root, f), at, at);
  };
  const state = () => stateOf(memory, root, "tide"), page = async () => (await previewStep.page(ctx, { slug: "tide", query: new URLSearchParams() })).body;
  const words = async (): Promise<Words> => (film ? { kind: "story", it: await loadStory(root, "tide") } : { kind: "carousel", it: await loadCarousel(root, "tide") });
  // As the page sends it: with what was read when it was loaded.
  const type = async (n: number, given: object, from = "preview") => {
    const html = from === "preview" ? await page() : (await wordsStep.page(ctx, { slug: "tide", query: new URLSearchParams() })).body, version = /&quot;version&quot;:&quot;([^&]+)&quot;/.exec(html)?.[1];
    return wordsStep.actions.type(ctx, { slug: "tide", n, version, print: printOf(await words(), n), from, still: [], ...given });
  };
  // Every yes that Words asks for, as if pressed there.
  const agreeAll = async () => {
    const j = judge(await words(), TODAY), lines = [...toldOf(memory, "tide", j.alone).map(({ text, why }) => ({ text, why })), ...sweptOf(memory, "tide", j.sweeping).map(({ key: text, why }) => ({ text, why }))];
    if (lines.length) await wordsStep.actions.agree(ctx, { slug: "tide", lines });
  };
  return { ...w, ctx, asked, agreeAll, runs: w.asked, ok, put, state, page, words, type };
};
const STORY_W: Words = { kind: "story", it: STORY }, CAROUSEL_W: Words = { kind: "carousel", it: CAROUSEL };
// What the bar at the foot says, and its buttons. There is one bar, and one button in the colour of the next step.
const barOf = (html: string) => {
  const all = html.split('<div class="bar">');
  assert.equal(all.length, 2, "one bar");
  assert.ok((html.match(/<(?:button|a)[^>]*class="b"/g) ?? []).length <= 1, "one main button on the page");
  return [/<span>([^<]*)<\/span><\/p>/.exec(all[1])![1], ...[...all[1].matchAll(/<(?:button|a)[^>]*class="([^"]*)"[^>]*>(?:<svg.*?<\/svg>)?(?:<span>)?([^<]+)/g)].map((m) => `${m[1] === "b" ? "main" : "quiet"}: ${m[2]}`)].join(" | ");
};
const refused = (f: () => unknown, says: RegExp) => assert.throws(f, (e: Error) => (assert.ok(e instanceof Refused, String(e)), assert.match(e.message, says), true));

// ---- where the step stands ----
test("Preview opens as soon as there is a design, whatever is approved, and is no approval of its own", async () => {
  const w = world(), at = async () => { const s = await w.state(); return [s.at, s.open.includes("preview")]; };
  assert.deepEqual((await w.state()).steps, ["words", "look", "voice", "preview", "finish"]);
  assert.deepEqual(await at(), ["words", true]);
  assert.match(await w.page(), /Approve the text in Research before you change anything else\..*Open Research/s); // only to be watched, and its words changed
  assert.doesNotMatch(await w.page(), /data-do="(look|preview)\//);
  assert.deepEqual([await w.type(3, { caption: "Together they gave it a date." }), (await w.state()).approved], [{ say: "Line 3 is saved. The preview shows your new text." }, []]);
  await w.ok("words");
  assert.deepEqual(await at(), ["look", true]);
  await w.ok("look");
  assert.deepEqual(await at(), ["voice", true]);
  await w.ok("voice");
  assert.deepEqual(await at(), ["finish", true]);
  rmSync(join(w.root, "topics/tide/scenes.tsx"));
  assert.equal((await w.state()).open.includes("preview"), false);
  assert.deepEqual((await world({ kind: "carousel" }).state()).steps, ["words", "look", "preview", "finish"]);
});

test("the page shows the player sealed off, and what belongs to each line beside it", async () => {
  const w = world();
  await w.ok("words");
  const html = await w.page(), frame = /<iframe[^>]*>/.exec(html)![0];
  assert.match(frame, /src="http:\/\/127\.0\.0\.1:65000\/TOKEN\/tide\/\?v=/);
  assert.match(frame, /sandbox="allow-scripts allow-same-origin"/); // no way to open windows, send forms or lead the app's page away
  assert.equal(html.match(/data-panel[ >]/g)?.length, 3);
  assert.match(html, /There is no sound yet, and the timing is estimated\. Make the recording in the Voice step/);
  assert.match(barOf(html), /^Something changed, so the pictures need a new check \| main: Make the pictures again$/);
  assert.match(html, /<div class="film"/);
  assert.match(html, /<div class="split" data-live="3" data-spots="spot">/, "it listens for all of the page, and shows the line it is at in the pane");
  assert.equal(html.match(/<details class="more"><summary>Edit the text<\/summary>/g)?.length, 3, "closed at first");
  // Changed, it has another address, so the browser loads it anew.
  await w.type(3, { caption: "Together they gave it a date." });
  await w.page();
  assert.notEqual(w.asked[0][1], w.asked.at(-1)![1]);
  await assert.rejects(previewStep.page({ ...w.ctx, live: undefined }, { slug: "tide", query: new URLSearchParams() }), /nothing here that could play it/);
});

test("nothing in a post becomes part of the page", async () => {
  const bad = '<img src=x onerror="alert(1)">', w = world({ story: { ...STORY, lines: [{ caption: bad }, ...STORY.lines.slice(1)] } });
  await w.ok("words");
  assert.doesNotMatch(await w.page(), /<img src=x/);
});

// ---- typing the words ----
test("a line that is typed is saved as it stands, and the voice says it with the same feeling", () => {
  const { next, left, lost } = typed(STORY_W, 1, { caption: "  In January 1700 the sea ran into villages\nall along Japan. " }, [], TODAY), line = (next.it as Story).lines[0];
  assert.deepEqual(line, { caption: "In January 1700 the sea ran into villages all along Japan.", say: "[softly] In January seventeen hundred the sea ran into villages all along Japan." }); // 1700 is still there, and still spoken as a year
  assert.deepEqual([left, lost], [[], []]);
  assert.deepEqual((next.it as Story).lines.slice(1), STORY.lines.slice(1));
});

test("only the screen can change, and then the recording still stands", () => {
  const { next } = typed(STORY_W, 1, { caption: "In January 1700 the sea ran into villages of Japan.", "voice-1": "keep" }, [], TODAY);
  assert.equal(spokenText((next.it as Story).lines), spokenText(STORY.lines));
  assert.deepEqual(toRecord(next.it as Story), toRecord(STORY));
  // A line whose voice said what the screen said keeps saying the old words.
  assert.equal((typed(STORY_W, 3, { caption: "They gave it a date.", "voice-3": "keep" }, [], TODAY).next.it as Story).lines[2].say, "Together they gave the wave its date.");
  // Words for the voice alone, with a feeling of their own or the one it had.
  assert.equal((typed(STORY_W, 1, { caption: STORY.lines[0].caption, "voice-1": "own", say: "That January the sea ran into villages in Japan." }, [], TODAY).next.it as Story).lines[0].say, "[softly] That January the sea ran into villages in Japan.");
  assert.equal((typed(STORY_W, 3, { caption: STORY.lines[2].caption, "voice-3": "own", say: "[warmly] And so it had a date." }, [], TODAY).next.it as Story).lines[2].say, "[warmly] And so it had a date.");
});

test("what is empty, unchanged or far too long is not saved", () => {
  refused(() => typed(STORY_W, 1, { caption: " \n " }, [], TODAY), /can’t be empty/);
  refused(() => typed(STORY_W, 2, { caption: STORY.lines[1].caption }, [], TODAY), /You have not changed anything/);
  refused(() => typed(STORY_W, 3, { caption: "a ".repeat(4000) }, [], TODAY), /Your text is too long\. The limit is [\d,]+ characters/);
  refused(() => typed(STORY_W, 9, { caption: "x" }, [], TODAY), /This line was removed\. Reload the page/);
  refused(() => typed(CAROUSEL_W, 2, { "w-title": "" }, [], TODAY), /“Title” can’t be empty/);
  refused(() => typed(CAROUSEL_W, 0, { caption: "" }, [], TODAY), /can’t be empty/);
});

test("a page stands behind the new words only where the person says so", () => {
  assert.deepEqual(leansOn(STORY_W, 2).map((l) => [l.sort, l.was]), [["source", "forests of dead cedars"], ["answer", "Whole forests of dead cedars"]]);
  const caption = "Dead trees stood upright across the ocean.";
  const kept = typed(STORY_W, 2, { caption }, [0, 1], TODAY).next.it as Story;
  assert.deepEqual(kept.sources[1].backs, [caption]);
  assert.deepEqual(kept.questions, [{ ask: "What was found in America?", answer: caption }]);
  // Not ticked: the page goes, by name, and the line is then asked about like any other without a source.
  const without = typed(STORY_W, 2, { caption }, [1], TODAY);
  assert.deepEqual([(without.next.it as Story).sources.map((s) => s.url), without.lost], [[A], ["museum.example.com"]]);
  assert.ok(judge(without.next, TODAY).alone.some((a) => a.text.includes("Dead trees")));
  refused(() => typed(STORY_W, 2, { caption }, [0], TODAY), /answers a viewer question: “What was found in America\?”/);
});

test("a tick never puts a page behind a number it was not read for", () => {
  refused(() => typed(STORY_W, 1, { caption: "In January 1701 the sea came to Japan." }, [0], TODAY), /The notes from example\.org do not mention 1701/);
  refused(() => typed(CAROUSEL_W, 2, { "w-title": "Take the train", "w-how": "The train takes 3 hours" }, [0], TODAY), /do not mention 3/);
  // The number it gave already may be said another way.
  assert.deepEqual((typed(STORY_W, 1, { caption: "The sea came to Japan in January 1700." }, [0], TODAY).next.it as Story).sources[0].backs, ["The sea came to Japan in January 1700."]);
});

test("a sound whose words are gone goes with them, and is named", () => {
  const { next, left } = typed(STORY_W, 1, { caption: "In January 1700 the water ran into villages in Japan." }, [0], TODAY);
  assert.deepEqual([(next.it as Story).sound?.places, left], [[], ["waves"]]);
  const end = typed(STORY_W, 2, { caption: "Dead trees stood across the ocean." }, [0, 1], TODAY);
  assert.deepEqual([(end.next.it as Story).sound?.places, end.left], [[{ on: "the sea ran", play: "waves" }], ["the end of waves"]]);
});

test("the words of a slide and the caption are typed one by one, and nothing else on it moves", () => {
  const slide = typed(CAROUSEL_W, 2, { "w-title": "Go by train", "w-evil": "x" }, [], TODAY).next.it as Carousel;
  assert.deepEqual(slide.slides[1], { ...CAROUSEL.slides[1], words: { title: "Go by train", how: "The train takes two hours" } });
  assert.deepEqual(slide.facts, CAROUSEL.facts);
  assert.equal((typed(CAROUSEL_W, 0, { caption: "Two tips.\r\n\r\n#coast" }, [], TODAY).next.it as Carousel).caption, "Two tips.\n\n#coast");
});

// A take of a line as the voice service gives it: a tone, with a time for every letter. ffmpeg makes it, and nobody is asked for one.
const recordLine = (root: string, it: Story, n: number) => {
  const said = spokenText([it.lines[n - 1]]), c = [...said], x = new Float32Array(Math.round((0.5 + c.length * 0.05) * VOICE_RATE)).map((_, i) => (i > 0.2 * VOICE_RATE && i < (0.2 + c.length * 0.05) * VOICE_RATE ? 0.2 * Math.sin(i / 20) : 0)), file = join(root, `line-${n}.mp3`), print = lineToRecord(it.lines[n - 1], it);
  writeVoiceSound(x, file);
  const answer = JSON.stringify({ audio_base64: readFileSync(file).toString("base64"), alignment: { characters: c, character_start_times_seconds: c.map((_, i) => 0.2 + i * 0.05), character_end_times_seconds: c.map((_, i) => 0.25 + i * 0.05) } });
  putWhole(lineFile(root, "tide", print), JSON.stringify({ print, slug: "tide", model: MODEL, recorded: "2026-12-30T10:00:00.000Z", line: true, answer }));
};
test("what a new text costs is said before it is saved: only its line, as joining the lines is free", async () => {
  const w = world(), notes = async () => [...(await w.page()).matchAll(/<b>The new text<\/b>[^]*?<small[^>]*>([^<]*)<\/small>|The new text(?:<[^>]*>)+([^<]*)</g)].map((m) => m[1] ?? m[2]);
  assert.deepEqual(await notes(), Array(3).fill("Nothing is recorded yet, so this is free"));
  recordLine(w.root, STORY, 1);
  const cost = spokenText([STORY.lines[0]]).length, free = "This line is not recorded yet, so this is free";
  assert.deepEqual([await notes(), cost < 100], [[`Only this line has to be recorded again in the Voice step, for about ${cost} ElevenLabs credits`, free, free], true]);
  // A recording of the whole text from before its times were kept: no line can be cut from it.
  const old = world();
  old.put("topics/tide/voice.json", JSON.stringify({ text: spokenText(STORY.lines), voice: "abc", lines: [] }));
  old.put("public/tide/voice.mp3", "x");
  assert.match(await old.page(), new RegExp(`All lines have to be recorded again in the Voice step, for about ${credits(spokenText(STORY.lines).length)} ElevenLabs credits`));
  // With what the Research page knows of the lines: another one can only be cut beside this one.
  const line = (n: number, more = {}) => ({ n, print: `p${n}`, state: "ready", src: "x", cost: 40, days: [], ...more }) as LineVoice, all = (needs: object) => ({ lines: [line(1), line(2, needs), line(3), line(4)] }) as LineVoices;
  assert.equal(changing(all({ needs: { lines: [1, 3], cost: 80 } }), 2, true, "Voice"), "This line has to be recorded again in the Voice step, for about 40 ElevenLabs credits. So have lines 1 and 3, for about 80 more");
  assert.equal(changing(all({}), 2, true, "Voice"), "Only this line has to be recorded again in the Voice step, for about 40 ElevenLabs credits");
});

// ---- saving it from the page ----
test("typed in Preview, approved words stay approved, and the pictures are checked again at once", async () => {
  const w = world({ story: WHOLE });
  assert.deepEqual(judge({ kind: "story", it: WHOLE }, TODAY).problems, []);
  await w.agreeAll();
  await w.ok("words", "look");
  const r = await w.type(6, { caption: "The water moved slowly over the flat land and the people watched it from the hill.", still: ["nofact"] });
  assert.deepEqual([(await w.state()).approved, r.go, typeof r.job], [["words"], undefined, "number"]);
  assert.match(r.say!, /^Line 6 is saved\. The preview shows your new text\. Jauntcut is checking the pictures again/);
  assert.equal((await loadStory(w.root, "tide")).lines[5].caption, "The water moved slowly over the flat land and the people watched it from the hill.");
  assert.equal(w.runs.filter((a) => a.think).length, 0);
});

test("saying that words state no fact is a yes to those words alone, and never to a number", async () => {
  for (const [caption, still, goes] of [
    ["They watched it from the hill above the harbour, and nobody there said a word about the water.", [], true], // not ticked
    ["The water moved slowly over the flat land and the people looked at it from the hill above the harbour.", ["nofact"], false],
  ] as const) {
    const w = world({ story: WHOLE });
    await w.agreeAll();
    await w.ok("words", "look");
    assert.equal((await w.type(6, { caption, still })).go, goes ? "/create/tide/words" : undefined, caption);
    assert.equal((await w.state()).approved.includes("words"), !goes, caption);
  }
  await assert.rejects(async () => { const w = world({ story: WHOLE }); await w.type(6, { caption: "The water moved slowly for 3 hours over the flat land.", still: ["nofact"] }); }, /has a number without a source/);
  // What was never agreed to in Words is not agreed to by a word typed elsewhere.
  const w = world({ story: WHOLE });
  await w.ok("words", "look");
  assert.equal((await w.type(6, { caption: "The water moved slowly over the flat land and the people looked at it from the hill.", still: ["nofact"] })).go, "/create/tide/words");
});

test("words that lost their page are saved, and asked about in Words before anything goes on", async () => {
  const w = world();
  await w.ok("words", "look");
  const r = await w.type(2, { caption: "Dead trees stood upright across the ocean.", still: ["1"] });
  assert.equal(r.go, "/create/tide/words");
  assert.match(r.say!, /Sources removed: museum\.example\.com/);
  assert.deepEqual([(await w.state()).approved, w.runs], [[], []]);
});

test("typed in Words, it is saved and nothing is approved or drawn", async () => {
  const w = world();
  const r = await w.type(3, { caption: "Together they gave it a date." }, "words");
  assert.deepEqual([r, (await w.state()).approved, w.runs], [{ say: "Line 3 is saved." }, [], []]);
});

test("a source left unticked in Preview is a No: its new words are open, and the text is not approved by itself", async () => {
  const two: Story = { ...WHOLE, lines: WHOLE.lines.map((l, i) => (i === 3 ? { caption: "Trees there had drowned that winter. Then the shore sank." } : l)), sources: [WHOLE.sources[0], { claim: "The shore sank", url: B, backs: ["the shore sank"], checked: TODAY }] };
  const cards: Carousel = { ...SLIDES, slides: SLIDES.slides.map((s, i) => (i === 1 ? { ...s, words: { title: "Take the train", how: "Trains leave each hour, and you pay in cash." } } : s)), facts: [{ url: A, backs: ["Trains leave each hour"], checked: TODAY }, { url: B, backs: ["you pay in cash"], checked: TODAY }] };
  const ready = async (kind: "story" | "carousel") => { const w = world(kind === "story" ? { story: two } : { kind, carousel: cards }); assert.deepEqual(judge(await w.words(), TODAY).problems, []); await w.agreeAll(); await w.ok("words", "look"); return w; };
  const open = async (w: Awaited<ReturnType<typeof ready>>) => toldOf(w.memory, "tide", judge(await w.words(), TODAY).alone).filter((t) => !t.agreed).map((t) => t.text);
  for (const [kind, n, given, words] of [
    ["story", 4, { caption: "Trees there had drowned that winter. Then the king was murdered." }, "the king was murdered"],
    ["story", 4, { caption: "The king was murdered that day. Trees there had drowned that winter." }, "The king was murdered that day"],
    ["carousel", 2, { "w-title": "Take the train", "w-how": "Trains leave each hour, and clerks check a card." }, "clerks check a card"],
  ] as ["story" | "carousel", number, object, string][]) {
    const w = await ready(kind), r = await w.type(n, given);
    assert.deepEqual([r.go, (await w.state()).approved.includes("words"), await open(w)], ["/create/tide/words", false, [words]]);
    // Ticked, nothing is asked and the text stays approved.
    const yes = await ready(kind), at = leansOn(await yes.words(), n).findIndex((l) => l.url === B);
    assert.equal((await yes.type(n, { ...given, still: [String(at)] })).go, undefined);
    assert.deepEqual([(await yes.state()).approved.includes("words"), await open(yes)], [true, []]);
    // "No facts in it" answers for them, and a number needs its source here too.
    const none = await ready(kind);
    assert.equal((await none.type(n, { ...given, still: ["nofact"] })).go, undefined);
    assert.deepEqual([(await none.state()).approved.includes("words"), await open(none)], [true, []]);
  }
  const w = await ready("story");
  await assert.rejects(w.type(4, { caption: "Trees there had drowned that winter. Then the land fell two metres.", still: ["nofact"] }), /“two metres” has no source/);
  // One ticked and one not: the ticked page does not take the words of the other.
  const both = await ready("story");
  assert.equal((await both.type(4, { caption: "The king was murdered, but trees drowned that winter.", still: [String(leansOn(await both.words(), 4).findIndex((l) => l.url === A)), String(leansOn(await both.words(), 4).findIndex((l) => l.sort === "answer"))] })).go, "/create/tide/words");
  assert.deepEqual(await open(both), ["The king was murdered"]);
});

test("words changed meanwhile, or a job at work on the post, are never written over", async () => {
  const w = world();
  await w.ok("words");
  await assert.rejects(w.type(3, { caption: "New.", version: "older" }), /This page is out of date\. Copy your text, then reload the page/);
  await assert.rejects(w.type(3, { caption: "New.", print: "older" }), /This page is out of date\. Copy your text, then reload the page/);
  await assert.rejects(w.type(8, { caption: "New.", print: "x" }), Refused);
  w.memory.changeJob(w.memory.addJob({ kind: "run", what: "Drawing", slug: "tide", input: {} }, w.ctx.now), { state: "going" });
  await assert.rejects(w.type(3, { caption: "New words." }), Refused);
  assert.deepEqual(await loadStory(w.root, "tide"), STORY);
});

// ---- one yes ----
test("one yes is for the look and the voice, never past what is not right yet", async () => {
  const w = world({ kind: "carousel", carousel: SLIDES }), yes = async () => previewStep.actions.right(w.ctx, { slug: "tide", look: (await w.state()).prints.look });
  await assert.rejects(yes(), Refused); // the words first
  await w.ok("words");
  await assert.rejects(yes(), Refused); // never drawn
  assert.deepEqual((await w.state()).approved, ["words"]);
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, n]));
  assert.match(await w.page(), /data-do="preview\/right"/);
  await assert.rejects(async () => previewStep.actions.right(w.ctx, { slug: "tide", look: "older" }), Refused); // of a page from before a change
  assert.deepEqual([await yes(), (await w.state()).next], [{ go: "/create/tide/finish" }, undefined]);
  assert.match(await w.page(), /<a class="b" href="[^"]+\/finish">/);
  assert.equal(barOf(await w.page()), "You approved these slides | main: Next");
});

test("a voice that is not recorded is where it goes on to, and nothing is recorded by the yes", async () => {
  const w = world();
  await w.ok("words", "look");
  assert.deepEqual(await previewStep.actions.right(w.ctx, { slug: "tide", look: (await w.state()).prints.look, voice: (await w.state()).prints.voice }), { go: "/create/tide/voice" });
  assert.deepEqual([(await w.state()).approved, w.runs], [["words", "look"], []]);
});

test("a drawn post offers no photos, and none can be put in", async () => {
  const w = world();
  await w.ok("words");
  assert.doesNotMatch(await w.page(), /Replace the photo|Find a photo/);
  await assert.rejects(async () => previewStep.actions.put(w.ctx, { slug: "tide", print: "x" }), /uses drawings, so it has no photos/);
});

test("a photo that was swapped is put in with one press, which agrees to that photo and has it drawn", async () => {
  const w = world({ kind: "carousel", look: "photos", carousel: SLIDES }), photo = { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false };
  const design = `const NAME = "slide-1";\n`;
  for (const [f, body] of [["topics/tide/slides.tsx", design], ["topics/tide/photos.json", JSON.stringify({ "slide-1": photo })], ["public/tide/photos/slide-1.jpg", "x"]]) w.put(f, body);
  await w.ok("words", "photos");
  assert.doesNotMatch(await w.page(), /Update the preview/);
  // As photos.ts leaves it: the new one under a name of its own, and the old one off the list.
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-1a": { ...photo, id: "commons-2" } }));
  w.put("public/tide/photos/slide-1a.jpg", "y");
  assert.match(await w.page(), /Your new photo is saved but not in the preview yet.*data-do="preview\/put"/s);
  await assert.rejects(async () => previewStep.actions.put(w.ctx, { slug: "tide", print: "older" }), Refused);
  const r = await previewStep.actions.put(w.ctx, { slug: "tide", print: (await w.state()).prints.photos });
  assert.deepEqual([typeof r.job, r.go, (await w.state()).approved], ["number", undefined, ["words", "photos"]]);
  assert.match(readFileSync(join(w.root, "topics/tide/slides.tsx"), "utf8"), /"slide-1a"/);
});

test("what each slide of photos shows is asked for beside it, once it is drawn", async () => {
  const w = world({ kind: "carousel", look: "photos", carousel: SLIDES });
  w.put("topics/tide/photos.json", JSON.stringify({ "slide-1": { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false } }));
  w.put("public/tide/photos/slide-1.jpg", "x");
  await w.ok("words", "photos");
  assert.doesNotMatch(await w.page(), /look\/describe|look\/tell/);
  for (const n of [1, 2, 3, 4, 5]) w.put(`out/carousels/tide/${n}.jpg`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, n]));
  const html = await w.page();
  assert.equal(html.match(/data-do="look\/describe"/g)?.length, 5);
  assert.match(html, /data-do="look\/tell"/);
  assert.doesNotMatch(html, /data-do="preview\/right"/);
});

test("photos named by hand can't be tied to a slide, so swapping them is not offered", async () => {
  const photo = { id: "commons-1", title: "Bay", by: "Ann", from: "Wikimedia Commons", page: "https://commons.wikimedia.org/x", licence: "CC BY 4.0", licenceUrl: "https://creativecommons.org/licenses/by/4.0", width: 3000, height: 4000, people: false };
  const by = async (name: string) => {
    const w = world({ kind: "carousel", look: "photos" });
    w.put("topics/tide/photos.json", JSON.stringify({ [name]: photo }));
    w.put(`public/tide/photos/${name}.jpg`, "x");
    await w.ok("words");
    return w.page();
  };
  const hand = await by("norway"), ours = await by("slide-1");
  assert.match(hand, /can’t tell which photo is on this slide: norway/);
  assert.doesNotMatch(hand, /look\/own|look\/swap/);
  assert.match(ours, /look\/own/);
  assert.doesNotMatch(ours, /can’t tell which photo/);
});
