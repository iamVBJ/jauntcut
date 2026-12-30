// A design (scenes.tsx, slides.tsx) is code that nobody may have read, so no command may run it here, in
// Node, where it could do all that you can. It belongs in the locked-in browser: sandbox_test.ts is about that.
// Checked in two ways: by what the commands import, and by running them on designs that leave a mark when run.
// Nothing is drawn: in the copy used here the browser is replaced by a script that says no.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { CAROUSEL, projectOf, REEL, STORY } from "./copy-for-test";

let root = "", mark = "";
const run = (...args: string[]) => {
  const r = spawnSync(join(root, "node_modules/.bin/tsx"), args, { cwd: root, encoding: "utf8", timeout: 100_000 });
  return { exit: r.status, said: r.stdout + r.stderr };
};
before(() => {
  root = projectOf({ "topics/tide/story.ts": STORY, "topics/coast/carousel.ts": CAROUSEL, "topics/market/reel.ts": REEL, "scripts/browser.sh": "#!/bin/sh\necho no browser in this test >&2\nexit 1\n" });
  mark = join(root, "a-design-was-run");
  // Without an import, so that it says nothing about files to webpack and does nothing in a page.
  const trap = (name: string) => `(globalThis as any).process?.getBuiltinModule?.("node:fs").appendFileSync(${JSON.stringify(mark)}, "${name} ");\nexport const ${name} = () => null;\n`;
  writeFileSync(join(root, "topics/tide/scenes.tsx"), trap("Scene"));
  writeFileSync(join(root, "topics/coast/slides.tsx"), trap("Slide"));
  assert.equal(run("scripts/topics.ts").exit, 0);
});
after(() => rmSync(root, { recursive: true, force: true }));

// ---- by running them ----
test("the designs in this test do leave a mark when they are run", () => {
  for (const f of ["topics/tide/scenes.tsx", "topics/coast/slides.tsx"]) assert.equal(run(f).exit, 0);
  assert.equal(readFileSync(mark, "utf8"), "Scene Slide ");
  rmSync(mark);
});
// `says`: what shows that it got as far as working with the post, so that stopping early is no pass.
const NO_BROWSER = /no browser in this test/;
const COMMANDS: [string, string[], RegExp][] = [
  ["topics", [], /stories: tide\ncarousels: coast/],
  ["status", [], /coast \(carousel\)[\s\S]*market \(reel\)[\s\S]*tide \(story\)/],
  ["status", ["tide"], /tide \(story\)/],
  ["check", ["market"], /5 checked, 3 failed/],
  ["script", ["tide"], /12 spoken words/],
  ["sound", ["tide"], /asks for no sound but the voice/],
  ["plan", ["market"], /"src":"market\/a\.mp4"/],
  ["reel-info", ["ready"], /^market$/m],
  ["story-qa", ["tide"], /tide: no voice is recorded yet/],
  ["pack", ["tide"], /write topics\/tide\/post\.ts first/],
  ["pack", ["coast"], /no slides yet/],
  ["derive", ["market"], /market: 0 derived file\(s\) ready/],
  ["bundle", ["tide"], /\.cache\/bundle$/m],
  ["bundle", ["coast"], /\.cache\/bundle$/m],
  ["bundle", [], /\.cache\/bundle$/m],
  ["frames", ["tide"], NO_BROWSER],
  ["carousel", ["coast", "look"], NO_BROWSER],
  ["peek", ["market", "1"], NO_BROWSER],
  ["titles", ["market"], NO_BROWSER],
  ["layout", ["market"], NO_BROWSER],
  ["qa-frames", ["market"], NO_BROWSER],
  ["regress", ["compare", "market"], NO_BROWSER],
  ["photos", ["tide"], /usage/],
  ["rename-topic", ["tide", "low-water"], /low-water/],
  ["rename-topic", ["low-water", "tide"], /tide/],
];
for (const [name, args, says] of COMMANDS)
  test(`${[name, ...args].join(" ")} runs no design`, () => {
    const { said } = run(`scripts/${name}.ts`, ...args);
    assert.match(said, says);
    assert.doesNotMatch(said, /Cannot find (module|package)|ERR_MODULE_NOT_FOUND/);
    assert.ok(!existsSync(mark), said);
  });

// ---- by what they import ----
const DESIGN = /(^|\/)(scenes|slides)\.tsx$|^src\/(designs\.generated|index)\.ts$/;
// Every file that comes along with one, in the way `tsx` would load it.
const comesWith = async (code: { entryPoints: string[] } | { stdin: { contents: string; resolveDir: string; loader: "ts" } }) =>
  Object.keys((await build({ ...code, bundle: true, write: false, metafile: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", absWorkingDir: root, outdir: "none" })).metafile.inputs);
const all = (dir: string, ext: RegExp): string[] => readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => ext.test(f)).map((f) => join(dir, f)).sort();

test("this check does see a design that is imported", async () => {
  const got = await comesWith({ stdin: { contents: `import { stories } from "./src/designs.generated"; console.log(stories);`, resolveDir: root, loader: "ts" } });
  assert.deepEqual(got.filter((f) => DESIGN.test(f)).sort(), ["src/designs.generated.ts", "topics/coast/slides.tsx", "topics/tide/scenes.tsx"]);
});
test("no script imports a design, itself or through another file", async () => {
  const scripts = all("scripts", /\.m?tsx?$/);
  assert.ok(scripts.length > 90, `only ${scripts.length} scripts found`);
  const wrong: string[] = [];
  for (const f of scripts) for (const i of await comesWith({ entryPoints: [join(root, f)] })) if (DESIGN.test(i)) wrong.push(`${f} brings in ${i}`);
  assert.deepEqual(wrong, []);
});
test("nor does the TypeScript inside the Python scripts", async () => {
  const wrong: string[] = [];
  let seen = 0;
  for (const f of all("scripts", /\.py$/)) {
    const lines = readFileSync(f, "utf8").match(/import \{\{? [^;\n]+ from "\.\/[^"]+";/g) ?? [];
    if (!lines.length) continue;
    seen++;
    for (const i of await comesWith({ stdin: { contents: `${lines.join("\n").replace(/\{\{/g, "{").replace(/\}\}/g, "}").replace(/import \{ ([^}]+) \}/g, "export { $1 }")}`, resolveDir: root, loader: "ts" } })) if (DESIGN.test(i)) wrong.push(`${f} brings in ${i}`);
  }
  assert.equal(seen, 2, "grade_match.py and timing_test.py have some");
  assert.deepEqual(wrong, []);
});
// An import worked out while running can't be followed, so each is on this list with what it loads.
const WORKED_OUT: Record<string, string> = {
  "scripts/app-data.ts": "what the caller names: story.ts, carousel.ts, reel.ts, post.ts",
  "scripts/carousel.ts": "carousel.ts", "scripts/map.ts": "story.ts and carousel.ts", "scripts/next-step.ts": "story.ts, carousel.ts, reel.ts and post.ts",
  "scripts/photos.ts": "carousel.ts", "scripts/post-files.ts": "story.ts, carousel.ts and post.ts", "scripts/script.ts": "story.ts", "scripts/sound.ts": "story.ts",
  "scripts/start-topic.ts": "topics.ts of this project", "scripts/voice.ts": "story.ts and post.ts", "scripts/wizard/files.ts": "what the caller names: story.ts, carousel.ts, post.ts",
};
test("every import that is worked out while running is a known one", () => {
  const found = all("scripts", /\.m?ts$/).filter((f) => !/_test\.ts$/.test(f) && /await import\((?!")/.test(readFileSync(f, "utf8")));
  assert.deepEqual(found.map((f) => relative(resolve("."), resolve(f))), Object.keys(WORKED_OUT).sort());
});
