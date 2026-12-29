// Checks that words over a drawing are measured, on a real page: the same ten throwaway pictures as a
// narrated video and as a carousel, through the real commands. Stills only, no voice and no video.
// Shares .cache/bundle with frames, carousel, peek, render and gates-test: run it on its own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";

const SLUG = "zz-drawn-test", topic = join("topics", SLUG);
const outs = [join("out/stories", SLUG), join("out/carousels", SLUG)];

// What each picture says, and what is wrong with it, if anything is.
const CASES: { words: string; draw: string; wrong?: RegExp; slide?: RegExp }[] = [
  { words: "Clear on the dark", draw: `<Dark /><p style={{ ...type, WebkitTextStroke: "2px #fff" }}>Clear on the dark</p>` },
  { words: "Lost on the pale", draw: `<Dark /><Shape fill="#E8E8E8" /><p style={type}>Lost on the pale</p>`, wrong: /stands out 1\.\d to 1/ },
  { words: "Held by its edge", draw: `<Dark /><Stripes /><p style={{ ...type, WebkitTextStroke: "26px #0A1B40", paintOrder: "stroke fill", strokeLinejoin: "round" }}><span>Held by its edge</span></p>` },
  { words: "Drawn with an edge", draw: `<Dark /><Stripes /><svg width={1080} height={1350} style={at}><text x={150} y={680} fontSize={90} fontWeight={700} fill="#fff" stroke="#0A1B40" strokeWidth={26} strokeLinejoin="round" style={{ paintOrder: "stroke" }}>Drawn with an edge</text></svg>` },
  { words: "Same as its panel", draw: `<Dark /><div style={{ color: "#fff" }}><Shape fill="currentColor" /><p style={type}>Same as its panel</p></div>`, wrong: /stands out 1\.\d to 1/ },
  { words: "Hidden at the side", draw: `<Dark /><p style={type}>Hidden at the side</p><Shape fill="#0A1B40" x={560} />`, wrong: /covered/ },
  { words: "Sunk to the waist", draw: `<Dark /><p style={type}>Sunk to the waist</p><Shape fill="#0A1B40" y={650} />`, wrong: /covered/ },
  { words: "Here not yet said", draw: `<Dark /><p style={type}>Here <span style={{ opacity: 0 }}><b>not yet said</b></span></p>` },
  { words: "Far too faint", draw: `<Dark /><p style={{ ...type, opacity: 0.2 }}>Far too faint</p>`, slide: /not on the slide/ },
  { words: "Only for looks", draw: `<Dark /><Shape fill="#E8E8E8" /><p data-loose style={type}>Only for looks</p>` },
];
// Only a video has these. Their stills are fine, and so is the end of each line: what is wrong, if anything
// is, comes and goes between. `t` is how much of the line has passed, `f` its frame.
const MOVING: { words: string; draw: string; wrong?: RegExp; brief?: true }[] = [
  { words: "A pale shape stays behind these words", draw: `{t > 0.2 && t < 0.65 && <Shape fill="#E8E8E8" />}<p style={small}>A pale shape stays behind these words</p>`, wrong: /stands out 1\.\d to 1.*\(\d+\.\d to \d+\.\d s\)/ },
  { words: "A pale shape is over in half a second", draw: `{f >= 40 && f < 70 && <Shape fill="#E8E8E8" />}<p style={small}>A pale shape is over in half a second</p>`, brief: true },
  { words: "These words drift on to a pale shape and back", draw: `<Shape fill="#E8E8E8" y={900} /><p style={{ ...small, top: t > 0.2 && t < 0.65 ? 1000 : 600 }}>These words drift on to a pale shape and back</p>`, wrong: /stands out 1\.\d to 1/ },
  { words: "These come slowly and leave slowly and that is fine", draw: `<p style={{ ...small, opacity: Math.min(1, f / 80, Math.max(0, (0.75 - t) * 5)) }}>These come slowly and leave slowly and that is fine</p>` },
];
// Numbers that are only drawn. The first is in the line, the second has a source, a running counter is judged by where it ends.
const NUMBERS: { words: string; draw: string; wrong?: RegExp }[] = [
  { words: "It was 1700 when the sea came", draw: `<p style={small}>It was 1700 when the sea came</p>` },
  { words: "The trees tell their own story", draw: `<p style={small}>Dated to 1885</p>` },
  { words: "Nobody wrote this one down", draw: `{t > 0.2 && t < 0.6 && <p style={small}>Seen in 1937</p>}`, wrong: /"1937".*only drawn/ },
  { words: "The number climbs to 500", draw: `<svg width={1080} height={1920} style={at}><Counter at={[200, 700]} to={500} share={Math.min(1, t * 1.5)} look={{ fontSize: 90, fontWeight: 700, fill: "#fff" }} /></svg>` },
  { words: "This number climbs too", draw: `<svg width={1080} height={1920} style={at}><Counter at={[200, 700]} to={640} share={Math.min(1, t * 1.5)} look={{ fontSize: 90, fontWeight: 700, fill: "#fff" }} /></svg>`, wrong: /"640".*only drawn/ },
];
const PICTURES = `import React from "react";
import { Counter } from "../../src/story/kit";
const at: React.CSSProperties = { position: "absolute", left: 0, top: 0 };
const type: React.CSSProperties = { ...at, left: 150, top: 600, margin: 0, width: 850, fontFamily: "Helvetica", fontWeight: 700, fontSize: 90, lineHeight: 1.1, color: "#fff", whiteSpace: "nowrap" };
const Dark = () => <div style={{ ...at, right: 0, bottom: 0, background: "#0A1B40" }} />;
const Shape: React.FC<{ fill: string; x?: number; y?: number }> = ({ fill, x = 100, y = 500 }) => <svg width={1080} height={1350} style={at}><rect x={x} y={y} width={900} height={300} fill={fill} /></svg>;
const Stripes = () => <svg width={1080} height={1350} style={at}>{Array.from({ length: 60 }, (_, i) => <rect key={i} x={i * 18} y={500} width={9} height={300} fill="#fff" />)}</svg>;
export const PICTURES: React.ReactNode[] = [
${CASES.map((c) => `  <>${c.draw}</>,`).join("\n")}
];
const small: React.CSSProperties = { ...type, fontSize: 70, whiteSpace: "normal" };
export const MOVING: ((f: number, t: number) => React.ReactNode)[] = [
${[...MOVING, ...NUMBERS].map((c) => `  (f, t) => <><Dark />${c.draw}</>,`).join("\n")}
];
`;

const said: Record<"frames" | "carousel", { status: number | null; out: string; fails: string[] }> = {} as never;
// A story with nothing wrong, for the note that its stills passed. It has two lines, so one alone is not all.
const CLEAN = "zz-drawn-clean", clean = join("topics", CLEAN), note = join("out/stories", CLEAN, "checked.txt"), failedNote = join(outs[0], "checked.txt");
const noted: Record<"one" | "all", { status: number | null; out: string; there: boolean; began: number; at: number }> = {} as never;
let mine = false;
before(() => {
  for (const d of [topic, ...outs, clean, join("out/stories", CLEAN)]) assert.ok(!existsSync(d), `${d} already exists: move it away first`);
  mine = true;
  mkdirSync(topic, { recursive: true });
  writeFileSync(join(topic, "pictures.tsx"), PICTURES);
  writeFileSync(join(topic, "story.ts"), `export const story = ${JSON.stringify({ slug: SLUG, title: "Test", voice: { id: "none", name: "none" }, map: [0, 0, 1, 1], lines: [...CASES, ...MOVING, ...NUMBERS].map((c) => ({ caption: `${c.words}.` })), questions: [], sources: [{ claim: "the trees", url: "https://example.org", shows: ["Dated to 1885"] }, { claim: "gone", url: "https://example.org", shows: ["Dated to 1066"] }] })} as any;\n`);
  writeFileSync(join(topic, "scenes.tsx"), `import React from "react";\nimport { useCurrentFrame } from "remotion";\nimport { MOVING, PICTURES } from "./pictures";\nexport const Scene: React.FC<{ scene: number; lines: { frames: number }[] }> = ({ scene, lines }) => {\n  const f = useCurrentFrame();\n  return <>{PICTURES[scene] ?? MOVING[scene - PICTURES.length](f, f / lines[0].frames)}</>;\n};\n`);
  writeFileSync(join(topic, "carousel.ts"), `export const carousel = ${JSON.stringify({ slug: SLUG, title: "Test", type: "tips", slides: CASES.map((c, i) => ({ kind: i === 0 ? "cover" : i === CASES.length - 1 ? "summary" : "tip", alt: c.words, words: { a: c.words } })), caption: "Test", facts: [] })} as any;\n`);
  writeFileSync(join(topic, "slides.tsx"), `import React from "react";\nimport { PICTURES } from "./pictures";\nexport const Slide: React.FC<{ n: number }> = ({ n }) => <>{PICTURES[n - 1]}</>;\n`);
  mkdirSync(clean, { recursive: true });
  writeFileSync(join(clean, "story.ts"), `export const story = ${JSON.stringify({ slug: CLEAN, title: "Test", voice: { id: "none", name: "none" }, map: [0, 0, 1, 1], lines: [{ caption: "Clear on the dark." }, { caption: "And clear again." }], questions: [], sources: [] })} as any;\n`);
  writeFileSync(join(clean, "scenes.tsx"), `import React from "react";\nexport const Scene: React.FC<{ scene: number }> = ({ scene }) => <div style={{ position: "absolute", inset: 0, background: "#0A1B40" }}><p style={{ position: "absolute", left: 150, top: 700, margin: 0, width: 780, fontFamily: "Helvetica", fontWeight: 700, fontSize: 80, color: "#fff" }}>{["Clear on the dark", "And clear again"][scene]}</p></div>;\n`);
  assert.equal(spawnSync("npx", ["tsx", "scripts/topics.ts"]).status, 0);
  // Left by an earlier check that passed: it may not outlive one that fails.
  mkdirSync(outs[0], { recursive: true });
  writeFileSync(failedNote, "");
  for (const [name, args] of [["one", ["1"]], ["all", []]] as const) {
    const began = Date.now(), r = spawnSync("npx", ["tsx", "scripts/frames.ts", CLEAN, ...args], { encoding: "utf8" }), there = existsSync(note);
    noted[name] = { status: r.status, out: r.stdout + r.stderr, there, began, at: there ? statSync(note).mtimeMs : 0 };
  }
  for (const [name, args] of [["frames", ["scripts/frames.ts", SLUG]], ["carousel", ["scripts/carousel.ts", SLUG, "look"]]] as const) {
    const r = spawnSync("npx", ["tsx", ...args], { encoding: "utf8" }), out = r.stdout + r.stderr;
    said[name] = { status: r.status, out, fails: out.split("\n").filter((l) => l.startsWith("FAIL")) };
  }
});
after(() => {
  if (!mine) return;
  for (const d of [topic, ...outs, clean, join("out/stories", CLEAN)]) rmSync(d, { recursive: true, force: true });
  assert.equal(spawnSync("npx", ["tsx", "scripts/topics.ts"]).status, 0);
});

for (const [name, what] of [["frames", "a narrated video"], ["carousel", "a carousel"]] as const) {
  const about = (words: string) => said[name].fails.filter((l) => l.includes(`"${words}"`));
  // A carousel also refuses words too faint to see, as not being on the slide.
  const cases = [...CASES.map((c) => ({ words: c.words, wrong: c.wrong ?? (name === "carousel" ? c.slide : undefined) })), ...(name === "frames" ? MOVING : [])];
  for (const { words, wrong } of cases)
    test(`${what}: "${words}" ${wrong ? `fails, ${wrong.source}` : "is not failed"}`, () => {
      const got = about(words);
      if (!wrong) return assert.deepEqual(got, [], said[name].out);
      assert.equal(got.length, 1, said[name].out);
      assert.match(got[0], wrong);
    });
  test(`${what}: it exits 1, and nothing else went wrong with the drawing`, () => {
    assert.equal(said[name].status, 1);
    assert.equal(said[name].fails.length, cases.filter((c) => c.wrong).length + (name === "frames" ? NUMBERS.filter((c) => c.wrong).length + 1 : 0), said[name].out); // and the source that shows nothing
  });
  test(`${what}: words it does not measure are listed, not passed over`, () => {
    const listed = said[name].out.slice(said[name].out.indexOf("Not measured"));
    assert.match(said[name].out, /Not measured/);
    for (const words of ["Far too faint", "Only for looks"]) assert.ok(listed.includes(words), `${words} is not listed`);
  });
}

test("a narrated video: words hard to read for a moment are listed, and do not fail", () => {
  const listed = /For a moment.*\n(?:  .*\n)*/.exec(said.frames.out)?.[0] ?? ""; // its own lines only: the failures come after
  for (const { words, brief } of MOVING) assert.equal(listed.includes(`"${words}`), Boolean(brief), `${words}\n${said.frames.out}`);
});

for (const [i, { words, wrong }] of NUMBERS.entries())
  test(`a narrated video, numbers: "${words}" ${wrong ? "fails" : "is not failed"}`, () => {
    const n = CASES.length + MOVING.length + i + 1, got = said.frames.fails.filter((l) => l.startsWith(`FAIL ${n}. `));
    if (!wrong) return assert.deepEqual(got, [], said.frames.out);
    assert.equal(got.length, 1, said.frames.out);
    assert.match(got[0], wrong);
  });
test("a source for something no line draws is refused", () => assert.ok(said.frames.fails.some((l) => /"Dated to 1066".*no line draws/.test(l)), said.frames.out));

// `npm run status` goes by the note, so it may be there only when every line was drawn and passed.
test("stills that all pass are noted, one line alone is not, and a failure takes the note away", () => {
  assert.equal(noted.one.status, 0, noted.one.out);
  assert.equal(noted.one.there, false);
  assert.equal(noted.all.status, 0, noted.all.out);
  assert.equal(noted.all.there, true);
  assert.ok(noted.all.at >= noted.all.began && noted.all.at < statSync(join("out/stories", CLEAN, "1.png")).mtimeMs, "it is from when the drawing began, so a file changed since is not covered");
  assert.match(noted.all.out, /^next  npm run script zz-drawn-clean /m); // its two lines are too short a script, so not the voice yet
  assert.equal(existsSync(failedNote), false);
  // What failed is kept for the screen, a line each.
  assert.equal(existsSync(join("out/stories", CLEAN, "failed.txt")), false);
  assert.deepEqual(readFileSync(join(outs[0], "failed.txt"), "utf8").trimEnd().split("\n").map((l) => `FAIL ${l}`), said.frames.fails);
  assert.doesNotMatch(said.frames.out, /^next /m);
});
