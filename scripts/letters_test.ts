// Checks how Hindi and Marathi words are drawn, on a real page: throwaway pictures through the real
// commands. Stills only, no voice and no video. Shares .cache/bundle with drawn-test: run it on its own.
//   npm run letters-test                  checks
//   LOOK=<folder> npm run letters-test    also keeps the pictures there, to look at
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { baloo, kohinoor, mukta, tiroHindi } from "../src/devanagari";

const HI = "zz-letters-hindi", MR = "zz-letters-marathi";
const dirs = [HI, MR].flatMap((s) => [join("topics", s), join("out/stories", s), join("out/carousels", s)]);
const TEXT = "पृथ्वी पर हर साल लाखों ट्रक धूल उड़ती है";
const SLIDES: { font: string; weight: number; more?: string; wrong?: RegExp }[] = [
  { font: mukta, weight: 800 },
  { font: baloo, weight: 700 },
  { font: tiroHindi, weight: 400 },
  { font: kohinoor, weight: 600 },
  { font: mukta, weight: 500, more: "letterSpacing: 6", wrong: /space between its letters/ },
  { font: "Jost", weight: 700, wrong: /Jost, which has no Hindi or Marathi letters/ },
  { font: tiroHindi, weight: 700, wrong: /Tiro Devanagari Hindi comes in 400/ },
];
const LINES = ["ही लाट जपानहून आली होती, आणि कोणालाही भूकंप जाणवला नाही.", "तीनशे वर्षांपूर्वी, चौऱ्याहत्तर गावं पाण्याखाली गेली."];
let hindi = { status: null as number | null, out: "" }, marathi = hindi, mine = false;
const run = (...args: string[]) => {
  const r = spawnSync("npx", ["tsx", ...args], { encoding: "utf8" });
  return { status: r.status, out: r.stdout + r.stderr };
};
before(() => {
  for (const d of dirs) assert.ok(!existsSync(d), `${d} already exists: move it away first`);
  mine = true;
  const put = (slug: string, file: string, words: string) => {
    mkdirSync(join("topics", slug), { recursive: true });
    writeFileSync(join("topics", slug, file), words);
  };
  put(HI, "carousel.ts", `export const carousel = ${JSON.stringify({ slug: HI, title: "Test", type: "tips", language: "hi", slides: SLIDES.map((_, i) => ({ kind: i === 0 ? "cover" : i === SLIDES.length - 1 ? "summary" : "tip", alt: "एक तस्वीर", words: { a: TEXT } })), caption: "यह एक जाँच है", facts: [], own: ["लाखों"] })} as any;\n`);
  put(HI, "slides.tsx", `import React from "react";\nconst LOOKS: React.CSSProperties[] = [${SLIDES.map((s) => `{ fontFamily: "${s.font}", fontWeight: ${s.weight}, ${s.more ?? ""} }`).join(", ")}];\nexport const Slide: React.FC<{ n: number }> = ({ n }) => <div style={{ position: "absolute", inset: 0, background: "#143a36" }}><p style={{ position: "absolute", left: 100, top: 380, width: 880, margin: 0, fontSize: 120, lineHeight: 1.3, color: "#fff", ...LOOKS[n - 1] }}>${TEXT}</p></div>;\n`);
  put(MR, "story.ts", `export const story = ${JSON.stringify({ slug: MR, title: "Test", language: "mr", voice: { id: "none", name: "none" }, lines: LINES.map((caption) => ({ caption })), questions: [], sources: [] })} as any;\n`);
  put(MR, "scenes.tsx", `import React from "react";\nimport { mukta, tiroMarathi } from "../../src/devanagari";\nimport { Label, Svg, Words } from "../../src/story/kit";\nexport const Scene: React.FC<{ scene: number; lines: { caption: string }[] }> = ({ scene, lines }) => <div style={{ position: "absolute", inset: 0, background: "#f2c14e" }}><Words y={420} w={840} halo="#f2c14e" look={{ fontFamily: scene ? mukta : tiroMarathi, fontWeight: scene ? 700 : 400, fontSize: 84, lineHeight: 1.35, color: "#20242c" }}>{lines[0].caption}</Words><Svg><Label at={[300, 1100]} look={{ fontFamily: mukta, fontWeight: 600, fontSize: 60, fill: "#20242c" }}>{scene ? "७४ गावं" : "जपान"}</Label></Svg></div>;\n`);
  assert.equal(run("scripts/topics.ts").status, 0);
  hindi = run("scripts/carousel.ts", HI, "look");
  marathi = run("scripts/frames.ts", MR);
  if (process.env.LOOK) for (const [from, to] of [[join("out/carousels", HI, "look.jpg"), "hindi.jpg"], ...[1, 2].map((n) => [join("out/stories", MR, `${n}.png`), `marathi-${n}.png`])]) if (existsSync(from)) cpSync(from, join(process.env.LOOK, to));
});
after(() => {
  if (!mine) return;
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  assert.equal(run("scripts/topics.ts").status, 0);
});

for (const [i, { font, weight, more, wrong }] of SLIDES.entries())
  test(`a Hindi slide in ${font} ${weight}${more ? `, ${more},` : ""} ${wrong ? "is refused" : "has no problems"}`, () => {
    const got = hindi.out.split("\n").filter((l) => l.startsWith(`FAIL  slide ${i + 1}:`));
    if (!wrong) return assert.deepEqual(got, [], hindi.out);
    assert.equal(got.length, 1, hindi.out);
    assert.match(got[0], wrong);
  });
test("nothing else is wrong with the Hindi slides, and their letters are not called foreign", () => {
  assert.equal(hindi.out.split("\n").filter((l) => l.startsWith("FAIL")).length, SLIDES.filter((s) => s.wrong).length, hindi.out);
  assert.doesNotMatch(hindi.out, /Letters our fonts don't have/);
  assert.equal(hindi.status, 1);
});
test("a Marathi narrated video is drawn and read, and 74 on the screen is the चौऱ्याहत्तर it says", () => {
  assert.equal(marathi.status, 0, marathi.out);
  assert.match(marathi.out, /ESTIMATED TIMES/);
});
