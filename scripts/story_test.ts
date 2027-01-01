// Checks the story timing maths against hand-worked cases. No voice service, no render.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Camera, cameraBetween, cameraTransform, clipRing, landFor, kmBetween, unwrap, view } from "../src/story/geo";
import type { Story } from "../src/story/schema";
import { cueTime, lineTimes, matchSound, sceneLines, spokenText } from "../src/story/timing";
import { checkScript, onlyDrawn, shownWrong } from "./script-rules";

// One character every 0.1 s, so expected times can be read off by counting.
const align = (text: string) => ({
  characters: [...text],
  character_start_times_seconds: [...text].map((_, i) => i / 10),
  character_end_times_seconds: [...text].map((_, i) => (i + 1) / 10),
});
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("lines are joined with one space, and `say` replaces the caption for the voice only", () => {
  assert.equal(spokenText([{ caption: "Said left." }, { caption: "Said died.", say: "Saeed died." }]), "Said left. Saeed died.");
});

test("each line gets the time its own first and last characters are spoken", () => {
  const lines = [{ caption: "Ab." }, { caption: "Cde." }];
  const t = lineTimes(lines, align("Ab. Cde."));
  near(t[0].from, 0);
  near(t[0].to, 0.3);
  near(t[1].from, 0.4);
  near(t[1].to, 0.8);
});

test("a delivery tag is not speech, so the line starts after it", () => {
  const lines = [{ caption: "Ab.", say: "[warm] Ab." }];
  near(lineTimes(lines, align("[warm] Ab."))[0].from, 0.7);
});

test("timings that belong to another script are refused, not guessed", () => {
  assert.throws(() => lineTimes([{ caption: "New line." }], align("Old line.")), /different script/);
});

test("a phrase starts when its sound starts, not when the letter timings say", () => {
  // "Ab. Cde, fg." at 0.1 s a letter: "Cde" is listed at 0.4 s and "fg" at 0.9 s.
  const a = matchSound(align("Ab. Cde, fg."), [[0.2, 0.3], [0.75, 0.8]]);
  near(a.character_start_times_seconds[0], 0); // the first letter has nothing to match
  near(a.character_start_times_seconds[4], 0.3);
  near(a.character_start_times_seconds[9], 0.8);
  assert.equal(a.characters.join(""), "Ab. Cde, fg.");
  const t = a.character_start_times_seconds;
  assert.ok(t.every((x, i) => !i || x >= t[i - 1]), "time never runs backwards");
  assert.ok(a.character_end_times_seconds.every((x, i) => x >= t[i]), "no letter ends before it starts");
});

test("a pause too far from any phrase is left alone", () => {
  const before = align("Ab. Cde, fg.");
  assert.deepEqual(matchSound(before, [[2.5, 2.9]]), before);
});

test("a delivery tag between two phrases does not hide where the sound starts", () => {
  const a = matchSound(align("Ab. [warm] Cde."), [[0.8, 0.9]]);
  near(a.character_start_times_seconds[11], 0.9);
});

test("the last word ends where its sound ends", () => {
  const a = matchSound(align("Ab. Cde."), [[0.2, 0.3], [0.65, 1]]);
  near(a.character_end_times_seconds[7], 0.65);
});

test("a view puts its centre in the middle of the frame, north up and east right", () => {
  const v = view({ lon: 50, lat: 0, pxPerDeg: 20 });
  const [x, y] = v([50, 0]);
  near(x, 540);
  near(y, 960);
  near(v([51, 0])[0], 560); // one degree east is 20 px right
  assert.ok(v([50, 10])[1] < 760, "ten degrees north is a little over 200 px up on this projection");
});

test("distance between two known cities", () => {
  // Muscat to Zanzibar, worked out separately: 3,924 km.
  assert.equal(Math.round(kmBetween([58.593, 23.614], [39.192, -6.162])), 3924);
});

test("clipping keeps the part of a shape inside the box and closes it along the edge", () => {
  const square: [number, number][] = [[-10, 2], [5, 2], [5, 8], [-10, 8]];
  const cut = clipRing(square, [0, 0, 10, 10]);
  assert.deepEqual([Math.min(...cut.map((p) => p[0])), Math.max(...cut.map((p) => p[0]))], [0, 5]);
  assert.deepEqual(clipRing(square, [20, 20, 30, 30]), []);
});

test("an island on the date line stays one small island, not a line round the world", () => {
  const fiji: [number, number][] = [[179.8, -16], [-179.9, -16.1], [-179.9, -16.3], [179.8, -16.2]];
  const lons = unwrap(fiji).map((p) => p[0]);
  assert.ok(Math.max(...lons) - Math.min(...lons) < 0.5);
  assert.deepEqual(clipRing(unwrap(fiji), [22, -32, 88, 44]), []);
});

test("a line that stays plays in the scene of the line before it", () => {
  const line = (caption: string, stay?: true) => ({ caption, stay });
  assert.deepEqual(sceneLines([line("a"), line("b"), line("c", true), line("d", true), line("e")]), [[0], [1, 2, 3], [4]]);
  assert.deepEqual(sceneLines([line("a"), line("b")]), [[0], [1]]);
});

test("a first line has no scene to stay in", () => {
  assert.throws(() => sceneLines([{ caption: "a", stay: true }]), /first line/);
});

test("a phrase is timed from the voice, inside its own scene", () => {
  const lines = [{ caption: "Go on." }, { caption: "Go in 1861.", say: "[low] Go in sixty." }];
  const a = align("Go on. [low] Go in sixty.");
  near(cueTime(lines, a, [0], "on"), 0.3);
  near(cueTime(lines, a, [1], "Go"), 1.3); // the second line's own "Go", not the first line's
  near(cueTime(lines, a, [1], "sixty"), 1.9);
});

test("a scene of several lines finds a phrase in any of them", () => {
  const lines = [{ caption: "Ab." }, { caption: "Cde." }, { caption: "Fg hi." }];
  const a = align("Ab. Cde. Fg hi.");
  near(cueTime(lines, a, [1, 2], "Cde"), 0.4);
  near(cueTime(lines, a, [1, 2], "hi"), 1.2);
});

test("a phrase that is missing from a scene, or said twice in it, is refused", () => {
  const lines = [{ caption: "One got it. One did not." }, { caption: "Two." }, { caption: "Two more." }];
  const a = align("One got it. One did not. Two. Two more.");
  assert.throws(() => cueTime(lines, a, [0], "Two"), /not in line 1/);
  assert.throws(() => cueTime(lines, a, [0], "One"), /twice/);
  assert.throws(() => cueTime(lines, a, [1, 2], "Two"), /twice/);
});

test("a camera move starts and ends exactly on its two views, and zooms about one fixed point", () => {
  const a = { lon: 50, lat: 10, pxPerDeg: 30, x: 700, y: 400 }, b = { lon: 39, lat: -6, pxPerDeg: 1000, x: 400, y: 880 };
  const p: [number, number] = [45, 3];
  const same = (c: Camera, d: Camera) => view(c)(p).forEach((n, i) => assert.ok(Math.abs(n - view(d)(p)[i]) < 1e-6));
  same(cameraBetween(a, b, 0), a);
  same(cameraBetween(a, b, 1), b);
  // The place that sits on the same pixel in both views must not move on the way.
  const u = view(a), w = view(b);
  const lon = (w([0, 0])[0] - u([0, 0])[0]) / (30 - 1000);
  for (const t of [0.2, 0.5, 0.8]) near(Math.round(view(cameraBetween(a, b, t))([lon, 0])[0] * 1e4), Math.round(u([lon, 0])[0] * 1e4));
});

test("moving a finished drawing lands where drawing it again would", () => {
  const a = { lon: 0, lat: 0, pxPerDeg: 1000, x: 0, y: 0 }, b = { lon: 50, lat: 10, pxPerDeg: 30, x: 700, y: 400 };
  const { x, y, k } = cameraTransform(a, b);
  const [px, py] = view(a)([42, -7]), [qx, qy] = view(b)([42, -7]);
  assert.ok(Math.abs(x + k * px - qx) < 1e-6 && Math.abs(y + k * py - qy) < 1e-6);
});

test("only land near the frame is drawn, and never more than half a pixel off", () => {
  const cam = { lon: 50, lat: 0, pxPerDeg: 20 };
  const coast: [number, number][] = Array.from({ length: 2000 }, (_, i) => [45 + i / 200, Math.sin(i / 50)]);
  const near0: [number, number][] = [...coast, [55, 5], [45, 5]];
  const far: [number, number][] = [[150, 0], [151, 0], [151, 1]];
  const speck: [number, number][] = [[50, -3], [50.001, -3], [50.001, -3.001]];
  const drawn = landFor([near0, far, speck])(cam);
  assert.equal(drawn.length, 2, "the far island is left out, the tiny near one is kept");
  assert.ok(drawn[0].length < near0.length / 3, `${drawn[0].length} points for ${near0.length}`);
  const v = view(cam);
  const toLine = (p: number[], a: number[], b: number[]) => {
    const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2;
    const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l)) : 0;
    return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
  };
  const line = drawn[0].map(v);
  const worst = Math.max(...near0.map(v).map((p) => Math.min(...line.map((a, i) => toLine(p, a, line[(i + 1) % line.length])))));
  assert.ok(worst <= 0.5, `${worst} px off`);
});

// ---- the script check ----
const filler = (words: number) => Array(words).fill("word").join(" ");
const script = (change: Partial<Story> = {}): Story => ({
  slug: "x", title: "X", voice: { id: "v", name: "V" }, map: [0, 0, 1, 1],
  lines: [{ caption: "A short hook." }, { caption: "The sea fell in 1700." }, { caption: `Because of a, b, c and d. ${filler(200)}.` }],
  questions: [{ ask: "When?", answer: "in 1700" }, ...["a", "b", "c", "d"].map((x) => ({ ask: `Why ${x}?`, answer: { a: "of a", b: "b,", c: "c and", d: "and d" }[x]! }))],
  sources: [{ claim: "the year", url: "https://example.org", backs: ["in 1700"] }],
  ...change,
});
const wrong = (change: Partial<Story>) => checkScript(script(change)).problems;

test("a script that explains itself passes", () => assert.deepEqual(wrong({}), []));

test("a script with no viewer questions, or only a few, is refused", () => {
  assert.match(wrong({ questions: undefined })[0], /0 viewer questions answered, needs 5/);
  assert.match(wrong({ questions: script().questions!.slice(0, 3) })[0], /3 viewer questions answered, needs 5/);
});

test("an answer has to be words the script really says", () => {
  const questions = [...script().questions!, { ask: "Again?", answer: "every 500 years" }];
  assert.deepEqual(wrong({ questions }), ['"Again?" points to "every 500 years", which the script does not say']);
});

test("two questions cannot lean on the same words", () => {
  const questions = [...script().questions!, { ask: "Which year?", answer: "in 1700" }];
  assert.match(wrong({ questions })[0], /same words/);
});

test("a question left open needs a reason, is listed, and does not count as answered", () => {
  const left = { ask: "Again?", leftOpen: "nobody can say when" };
  const all = checkScript(script({ questions: [...script().questions!, left] }));
  assert.deepEqual(all.problems, []);
  assert.deepEqual(all.open, [left]);
  assert.match(wrong({ questions: [...script().questions!.slice(1), left] })[0], /4 viewer questions/);
  assert.match(wrong({ questions: [...script().questions!, { ask: "Again?", leftOpen: " " }] })[0], /no answer and no reason/);
});

test("a line with a number needs a source; other lines without one are listed", () => {
  const { problems } = checkScript(script({ sources: [] }));
  assert.deepEqual(problems, ['line 2 gives a number without a source: "The sea fell in 1700."']);
  assert.deepEqual(checkScript(script()).unsourced, [1, 3]);
});

test("a number written as a word is a number too", () => {
  const lines = [...script().lines, { caption: "About ten hours passed." }];
  assert.match(wrong({ lines })[0], /line 4 gives a number/);
});

test("a source has to back words the script really says", () => {
  const sources = [...script().sources, { claim: "gone", url: "https://example.org", backs: ["cut line"] }];
  assert.deepEqual(wrong({ sources }), ['a source backs "cut line", which the script does not say']);
});

test("a script too short to explain, or too long to hold, is refused with its length", () => {
  const long = (n: number) => wrong({ lines: [...script().lines, { caption: filler(n) }] });
  const [a, b, c] = script().lines;
  assert.match(wrong({ lines: [a, b, { caption: "Because of a, b, c and d." }] })[0], /about \d+ s, needs 60 to 120/);
  assert.match(long(200)[0], /about \d+ s, needs 60 to 120/);
  assert.deepEqual(long(10), []);
  assert.ok(c);
});

test("a first line too long to say in about four seconds is refused", () => {
  const [, ...rest] = script().lines;
  assert.match(wrong({ lines: [{ caption: filler(13) }, ...rest] })[0], /first line is 13 words/);
});

test("length is counted from what the voice says, without its delivery tags", () => {
  const lines = script().lines;
  const said = checkScript(script({ lines: [{ caption: "A short hook.", say: "[warm and low] A very short hook." }, ...lines.slice(1)] }));
  assert.equal(said.words, checkScript(script()).words + 1);
});

// ---- numbers that are only drawn ----
const shows = (...said: string[]) => script({ sources: [...script().sources, { claim: "the trees", url: "https://example.org", shows: said }] });
test("a number on the screen that the script does not say needs a source", () => {
  assert.deepEqual(onlyDrawn("The sea fell in 1700.", script()), []);
  assert.deepEqual(onlyDrawn("Trees dated, 1885", script()), ["1885"]);
  assert.deepEqual(onlyDrawn("1700 to 1885", script()), ["1885"]);
  assert.deepEqual(onlyDrawn("About ten hours", script()), ["ten"]);
  assert.deepEqual(onlyDrawn("No number here", script()), []);
});
test("a number is only the same when it is the whole of it", () => {
  assert.deepEqual(onlyDrawn("17000 people", script()), ["17000"]);
  assert.deepEqual(onlyDrawn("In 170", script()), ["170"]);
});
test("a number is the same in words and in digits", () => {
  const says = (caption: string) => script({ lines: [{ caption }] });
  assert.deepEqual(onlyDrawn("10 hours", says("It took about ten hours.")), []);
  assert.deepEqual(onlyDrawn("300 years, 1,200 km, 45 boats", says("Three hundred years, twelve hundred km and forty-five boats.")), []);
  assert.deepEqual(onlyDrawn("2,500,000 people", says("Two million five hundred thousand people.")), []);
  assert.deepEqual(onlyDrawn("Ten hours", says("It took 10 hours.")), []);
  assert.deepEqual(onlyDrawn("100 years", says("Three hundred years.")), ["100"]);
  assert.deepEqual(onlyDrawn("40 boats", says("Forty-five boats.")), ["40"]);
  assert.deepEqual(onlyDrawn("Three hundred boats", says("Three boats, a hundred men.")), ["Three hundred"]);
});
test("a year said in words is that year, and not its parts added up", () => {
  const says = (caption: string) => script({ lines: [{ caption }] });
  for (const [said, year] of [["nineteen eighty", "1980"], ["twenty twenty-four", "2024"], ["nineteen forty-five", "1945"], ["seventeen hundred", "1700"], ["twenty ten", "2010"], ["nineteen zero five", "1905"], ["two thousand and five", "2005"], ["nine eleven", "911"]])
    assert.deepEqual(onlyDrawn(`${year} it says`, says(`In ${said} the wall fell.`)), [], said);
  assert.deepEqual(onlyDrawn("99 dead", says("In nineteen eighty the wall fell.")), ["99"]);
  assert.deepEqual(onlyDrawn("44 boats", says("In twenty twenty-four it came back.")), ["44"]);
  assert.deepEqual(onlyDrawn("125 boats, 25 men", says("One hundred twenty-five boats and twenty five men.")), []);
});
test("a source stands behind the words it shows, and no more", () => {
  const story = shows("1885", "7 km wide");
  assert.deepEqual(onlyDrawn("Trees dated, 1885", story), []);
  assert.deepEqual(onlyDrawn("A rift  7 km\nwide", story), []);
  assert.deepEqual(onlyDrawn("7 people", story), ["7"]);
});
test("a number shown alone stands behind a label that is only that number", () => {
  assert.deepEqual(onlyDrawn("7", shows("7")), []);
  assert.deepEqual(onlyDrawn("7 people", shows("7")), ["7"]);
  assert.deepEqual(onlyDrawn("17 km wide", shows("7 km wide")), ["17"]);
  assert.match(shownWrong(shows("7"), ["7 people"])[0], /"7".*no line draws/);
  assert.deepEqual(shownWrong(shows("7"), ["7"]), []);
});
test("shows that name nothing on the screen are refused", () => {
  assert.deepEqual(shownWrong(shows("1885"), ["Trees dated, 1885"]), []);
  assert.match(shownWrong(shows("1886"), ["Trees dated, 1885"])[0], /"1886".*no line draws/);
  assert.match(shownWrong(shows(" "), [""])[0], /empty/);
});
