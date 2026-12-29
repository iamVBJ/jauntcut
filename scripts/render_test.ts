// Checks what render.sh asks for, by running it with stand-ins for the programs it calls. Nothing is drawn.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { STORY_GL } from "./bundle";

const roots: string[] = [];
after(() => roots.forEach((d) => rmSync(d, { recursive: true, force: true })));

// What it asks npx for, in order, until the video itself; the stand-in then fails, so the script stops
// there. `fails`: a check that says no.
const asked = (main: string, fails = "nothing", what = "tide", ready = "tide") => {
  const root = mkdtempSync(join(tmpdir(), "render-")), log = join(root, "asked.txt");
  roots.push(root);
  const write = (f: string, body: string) => {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), body);
  };
  write(`topics/tide/${main}`, "");
  write("bin/npx", `#!/bin/sh\necho "$@" >> "${log}"\ncase "$*" in *"reel-info.ts ready"*) echo "${ready}";; remotion*|*${fails}*) exit 1;; esac\n`);
  write("bin/python3", "#!/bin/sh\nexit 0\n");
  for (const f of ["npx", "python3"]) chmodSync(join(root, "bin", f), 0o755);
  mkdirSync(join(root, "scripts"));
  cpSync("scripts/render.sh", join(root, "scripts/render.sh"));
  const { status } = spawnSync("bash", ["scripts/render.sh", what], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` } });
  assert.equal(status, 1);
  return readFileSync(log, "utf8").trim().split("\n");
};
test("rendering every reel leaves out one with no clips yet, and says when there is none to render", () => {
  assert.deepEqual(asked("reel.ts", "nothing", "all").filter((a) => /derive|reel-info/.test(a)), ["tsx scripts/reel-info.ts ready", "tsx scripts/derive.ts tide"]);
  assert.deepEqual(asked("reel.ts", "nothing", "all", "").filter((a) => /derive|remotion/.test(a)), []);
});
const videoIn = (all: string[]) => all.find((a) => a.startsWith("remotion render ")) ?? "";

test("a narrated video is drawn by the graphics chip, as its stills are", () => {
  assert.equal(STORY_GL, "angle");
  assert.match(videoIn(asked("story.ts")), new RegExp(`^remotion render .*--gl=${STORY_GL}( |$)`));
});
test("a footage reel is drawn as before", () => {
  const args = videoIn(asked("reel.ts"));
  assert.match(args, /^remotion render /);
  assert.doesNotMatch(args, /--gl/);
});
for (const [kind, main, check] of [["narrated video", "story.ts", "scripts/frames.ts"], ["footage reel", "reel.ts", "scripts/titles.ts"]] as const) {
  test(`the words of a ${kind} are checked before it is drawn`, () => {
    const all = asked(main), at = all.indexOf(`tsx ${check} tide`);
    assert.ok(at >= 0 && at < all.indexOf(videoIn(all)), all.join("\n"));
  });
  test(`a ${kind} with words that can't be read is not drawn`, () => {
    assert.equal(videoIn(asked(main, check)), "");
  });
}

test("a finished video ends with what comes next for that post", () => {
  const root = mkdtempSync(join(tmpdir(), "render-")), log = join(root, "asked.txt");
  roots.push(root);
  for (const d of ["bin", "scripts", "topics/tide"]) mkdirSync(join(root, d), { recursive: true });
  writeFileSync(join(root, "topics/tide/story.ts"), "");
  for (const f of ["npx", "python3"]) writeFileSync(join(root, "bin", f), `#!/bin/sh\necho "$@" >> "${log}"\n`, { mode: 0o755 });
  for (const f of ["strip-meta.sh", "export-ig.sh"]) writeFileSync(join(root, "scripts", f), "exit 0\n");
  cpSync("scripts/render.sh", join(root, "scripts/render.sh"));
  const { status } = spawnSync("bash", ["scripts/render.sh", "tide"], { cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}` } });
  assert.equal(status, 0);
  assert.equal(readFileSync(log, "utf8").trim().split("\n").at(-1), "tsx scripts/status.ts tide");
});
