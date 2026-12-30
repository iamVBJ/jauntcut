// Checks that a footage reel's titles are measured, on a real page: throwaway reels of plain pictures,
// through the real command. Stills only. Shares .cache/bundle with frames, carousel, peek, render,
// gates-test and drawn-test: run it on its own.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { reelSchema } from "../src/schema";

// `picture`: what is behind the title. `clip`: more about the only clip.
type Case = { name: string; hook: string; titleStyle?: string; style?: string; closing?: string; hookBeats?: number; picture?: string; clip?: object; fails?: RegExp[]; notes?: RegExp };
const styles = reelSchema.shape.titleStyle.unwrap().options;
const CASES: Case[] = [
  ...styles.map((titleStyle) => ({ name: `style-${titleStyle}`, hook: titleStyle === "ink" ? "Old town" : "Old town, dawn", titleStyle, ...(["reveal", "palace"].includes(titleStyle) ? { closing: "Go early" } : {}) })),
  { name: "beat", hook: "Old town at dawn", style: "energetic" },
  { name: "long", hook: "Paramotoring over the endless northern coast", titleStyle: "lockup", fails: [/opening title.*off the screen/] },
  { name: "long-ink", hook: "Old town, dawn", titleStyle: "ink", fails: [/opening title.*TALLINN.*off the screen/] }, // its seal
  { name: "short-hold", hook: "Old town at dawn, before anyone", titleStyle: "breath", hookBeats: 2, fails: [/opening title.*not all there/] },
  { name: "long-race", hook: "Motorsportsweltmeisterschaft Nordschleife", titleStyle: "race", fails: [/opening title.*off the screen/] },
  { name: "long-closing", hook: "Dawn", titleStyle: "palace", closing: "A closing line that goes on for far too long to fit", fails: [/closing line.*off the screen/] },
  { name: "pale", hook: "Old town at dawn", closing: "Go early", picture: "white", fails: [/opening title.*stands out \d\.\d to 1/, /closing line.*stands out \d\.\d to 1/] },
  { name: "behind", hook: "", clip: { behind: { text: "PETRA", x: 0.5, y: 0.5, size: 200, riseAtBeat: 0 } }, notes: /PETRA/ },
  { name: "behind-edge", hook: "", clip: { behind: { text: "PETRA", x: 0.95, y: 0.5, size: 200, riseAtBeat: 0 } }, fails: [/PETRA.*off the screen/] },
  { name: "none", hook: "", notes: /no title/ },
];
const slugOf = (name: string) => `zz-title-${name}`;
const said = new Map<string, string>();
let mine = false, code: number | null = null, all = "";
const made = new Map<string, string>(), tmp = mkdtempSync(join(tmpdir(), "title-test-"));
// A plain picture, made once for all the reels that have it.
const plain = (what: string, kind: string) => {
  const file = made.get(what) ?? join(tmp, `${made.size}${kind}`);
  if (!made.has(what)) execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", what, "-frames:v", "1", file]);
  made.set(what, file);
  return file;
};
before(() => {
  for (const { name } of CASES) for (const d of ["topics", "public"]) assert.ok(!existsSync(join(d, slugOf(name))), `${d}/${slugOf(name)} already exists: move it away first`);
  mine = true;
  for (const { name, picture = "0x203040", clip, fails: _, notes: __, ...reel } of CASES) {
    const slug = slugOf(name);
    mkdirSync(join("topics", slug), { recursive: true });
    mkdirSync(join("public", slug, "derived"), { recursive: true });
    copyFileSync(plain(`color=${picture}:s=1200x2134`, ".jpg"), join("public", slug, "a.jpg"));
    copyFileSync(plain("color=black@0:s=1200x2134,format=rgba", ".png"), join("public", slug, "derived/a.mask.png"));
    writeFileSync(join("topics", slug, "reel.ts"), `export const reel = ${JSON.stringify({ slug, place: "Tallinn", hookBeats: 4, ...reel, clips: [{ src: "a.jpg", beats: 5 }, { src: "a.jpg", beats: 3, ...clip }] })} as any;\n`);
  }
  assert.equal(spawnSync("npx", ["tsx", "scripts/topics.ts"]).status, 0);
  const r = spawnSync("npx", ["tsx", "scripts/titles.ts", ...CASES.map((c) => slugOf(c.name))], { encoding: "utf8", maxBuffer: 1e8 });
  [code, all] = [r.status, r.stdout + r.stderr];
  for (const part of r.stdout.split(/^== /m).slice(1)) said.set(part.split("\n")[0], part);
});
after(() => {
  rmSync(tmp, { recursive: true, force: true });
  if (!mine) return;
  for (const { name } of CASES) for (const d of ["topics", "public"]) rmSync(join(d, slugOf(name)), { recursive: true, force: true });
  spawnSync("npx", ["tsx", "scripts/topics.ts"]);
});

for (const { name, fails = [], notes } of CASES)
  test(`${name}: ${fails.length ? "is stopped" : "passes"}`, () => {
    const out = said.get(slugOf(name)) ?? assert.fail(all), bad = out.split("\n").filter((l) => l.startsWith("FAIL"));
    for (const f of fails) assert.ok(bad.some((l) => f.test(l)), out);
    if (!fails.length) assert.deepEqual(bad, [], out);
    if (!fails.length && !notes) assert.doesNotMatch(out, /not measured/); // nothing it calls readable was left out
    if (notes) assert.match(out, notes);
  });
test("the command fails when any title does", () => assert.equal(code, 1));
