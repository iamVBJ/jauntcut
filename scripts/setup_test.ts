// The installer and the inbox sorter, run for real in a throwaway folder: neither may say all is well
// when it is not. The installer finds stand-ins for the tools it would download with.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";

const roots: string[] = [];
after(() => roots.forEach((d) => rmSync(d, { recursive: true, force: true })));
const folder = (files: Record<string, string>) => {
  const root = mkdtempSync(join(tmpdir(), "setup-"));
  roots.push(root);
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    writeFileSync(join(root, f), text);
    if (f.startsWith("bin/")) chmodSync(join(root, f), 0o755);
  }
  return root;
};

// ---- sorting ----
const tsx = resolve("node_modules/.bin/tsx"), sorter = resolve("scripts/sort.ts");
const sort = (files: Record<string, string>) => {
  const r = spawnSync(tsx, [sorter], { cwd: folder(files), encoding: "utf8" });
  return { code: r.status, said: r.stdout + r.stderr };
};
test("an empty inbox is said to be empty", () => {
  assert.deepEqual(sort({ "inbox/.keep": "" }), { code: 0, said: "inbox is empty\n" });
});
test("an inbox with only a folder it can't use is not called empty", () => {
  const r = sort({ "inbox/Night Market/a.mov": "x" });
  assert.match(r.said, /Night Market/);
  assert.doesNotMatch(r.said, /empty/);
  assert.equal(r.code, 1);
});
test("files it can't sort are named, also those inside a topic's folder", () => {
  const r = sort({ "inbox/notes.txt": "x", "inbox/tide/plan.pdf": "x", "inbox/tide/day one/a.mov": "x" });
  for (const f of [/notes\.txt/, /tide\/plan\.pdf/, /tide\/day one/]) assert.match(r.said, f);
  assert.doesNotMatch(r.said, /empty/);
});
test("footage from a place that was filed away starts a new topic, and is not put under the old name", () => {
  const root = folder({ "inbox/.keep": "", "posted/tide/filed.json": "{}", "places.json": JSON.stringify([{ slug: "tide", lat: 39, lon: 20, radiusM: 150 }]) });
  const film = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=64x64:d=0.2", "-metadata", "com.apple.quicktime.location.ISO6709=+39.0000+020.0000/", "-movflags", "use_metadata_tags", join(root, "inbox/a.mov")], { encoding: "utf8" });
  assert.equal(film.status, 0, film.stderr);
  const r = spawnSync(tsx, [sorter], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(root, "topics/tide")), r.stdout);
  const made = readdirSync(join(root, "topics"));
  assert.match(made.join(), /^new-\d{4}-\d\d-\d\d-1$/);
  assert.match(r.stdout, /tide, which was filed away/);
  assert.match(r.stdout, new RegExp(`npm run new ${made[0]}`));
});
test("a folder named after a topic that was filed away stays in the inbox, and says why", () => {
  const files = { "inbox/tide/a.mov": "x", "posted/tide/filed.json": "{}" }, root = folder(files);
  const r = spawnSync(tsx, [sorter], { cwd: root, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /inbox\/tide.*filed away.*npm run post-topic tide back/);
  assert.ok(existsSync(join(root, "inbox/tide/a.mov")) && !existsSync(join(root, "topics/tide")));
});

// ---- installing ----
const good = "#!/bin/sh\nexit 0\n";
const node = (version: string) => `#!/bin/sh\necho v${version}\n`;
// `managed`: a Node from nvm, whose folder goes before the others. `more`: options of the installer.
const install = (bin: Record<string, string>, { managed, more = ["--yes"] }: { managed?: string; more?: string[] } = {}) => {
  const root = folder({
    "bin/xcode-select": good, "bin/swiftc": "#!/bin/sh\necho Swift 6\n", "bin/brew": "#!/bin/sh\necho Homebrew 4\n", "bin/node": node("24.0.0"),
    "bin/ffmpeg": "#!/bin/sh\necho ffmpeg version 8\n", "bin/ffprobe": good, "bin/python3": good, "bin/npm": good,
    "bin/git": '#!/bin/sh\ncase "$*" in *get-url*) echo https://example.test/jauntcut.git;; *rev-parse*) echo abc1234;; esac\nexit 0\n',
    "app/.git/HEAD": "", "app/places.example.json": "[]", "app/scripts/saliency.swift": "",
    ...Object.fromEntries(Object.entries(bin).map(([k, v]) => [`bin/${k}`, v])),
    ...(managed ? { ".nvm/bin/node": node(managed) } : {}),
  });
  if (managed) chmodSync(join(root, ".nvm/bin/node"), 0o755);
  const before = managed ? `${join(root, ".nvm/bin")}:` : "", log = join(root, "brew.log");
  const r = spawnSync("bash", [resolve("install.sh"), "--dir", join(root, "app"), "--no-depth", ...more], { encoding: "utf8", env: { ...process.env, HOME: root, PATH: `${before}${join(root, "bin")}:${process.env.PATH}` } });
  return { code: r.status, said: r.stdout + r.stderr, root, brewed: existsSync(log) ? readFileSync(log, "utf8").trim() : "" };
};
test("an install whose checks all pass says it is ready", () => {
  const r = install({});
  assert.equal(r.code, 0, r.said);
  assert.match(r.said, /Jauntcut is ready/);
  assert.ok(existsSync(join(r.root, "app/places.json")));
});
test("an install whose code does not compile says so, with the error, and not that it is ready", () => {
  const r = install({ npm: '#!/bin/sh\ncase "$*" in *typecheck*) echo "src/a.ts(1,1): error TS1005"; exit 2;; esac\n' });
  assert.equal(r.code, 1);
  assert.match(r.said, /error TS1005/);
  assert.match(r.said, /Error: .*TypeScript/);
  assert.doesNotMatch(r.said, /is ready/);
});
test("Python modules that do not import stop it too", () => {
  // They import when looked for, and not any more in the last check.
  const r = install({ python3: '#!/bin/sh\nn="$(dirname "$0")/asked"; echo x >> "$n"\n[ $(wc -l < "$n") -lt 3 ]\n' });
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.said, /is ready/);
});
test("an update that could not be fetched is not passed over", () => {
  const r = install({ git: '#!/bin/sh\ncase "$*" in *get-url*) echo https://example.test/jauntcut.git;; *rev-parse*) echo abc1234;; *pull*) echo "could not resolve host" >&2; exit 1;; esac\n' });
  assert.match(r.said, /could not resolve host/);
  assert.match(r.said, /not updated/);
  assert.match(r.said, /is ready/);
});

// Notes what it was asked to install. The first puts a new Node in place, the second changes nothing.
const brew = (then: string) => `#!/bin/sh\n[ "$1" = install ] || { echo Homebrew 4; exit 0; }\necho "$*" >> "$(dirname "$0")/../brew.log"\n${then}\n`;
const brings = brew(`printf '#!/bin/sh\\necho v26.15.1\\n' > "$(dirname "$0")/node"`), bringsNothing = brew(":");
test("a Node too old for some commands is replaced, and one that is new enough is left alone", () => {
  for (const old of ["18.18.0", "20.11.0", "21.6.2", "22.8.0", "22.15.1", "23.0.0", "23.11.0"]) {
    const r = install({ node: node(old), brew: brings });
    assert.equal(r.brewed, "install node", `${old}: ${r.said}`);
    assert.match(r.said, new RegExp(`Node v${old.replaceAll(".", "\\.")} does not fit.*22\\.16 or newer, but not 23`));
    assert.match(r.said, /is ready/);
  }
  for (const fine of ["22.16.0", "22.21.1", "24.0.0", "26.15.1"]) {
    const r = install({ node: node(fine), brew: brings });
    assert.equal(r.brewed, "", `${fine}: ${r.said}`);
    assert.match(r.said, /is ready/);
  }
});
test("a Node that is still too old after installing one stops the install, and says which it is", () => {
  const r = install({ node: node("20.11.0"), brew: bringsNothing });
  assert.equal(r.code, 1, r.said);
  assert.match(r.said, /still v20\.11\.0.*bin\/node/);
  assert.doesNotMatch(r.said, /is ready/);
});
test("a Node that is there but does not start is not called old", () => {
  const broken = "#!/bin/sh\necho 'dyld: Library not loaded' >&2\nexit 134\n";
  const r = install({ node: broken, brew: bringsNothing });
  assert.equal(r.code, 1, r.said);
  assert.match(r.said, /Node does not start \(.*bin\/node\)/);
  assert.doesNotMatch(r.said, /does not fit|not found/);
  assert.match(install({ node: broken, brew: brings }).said, /is ready/);
});
test("an old Node from a version manager is not covered up with another one, and the way to update it is given", () => {
  const r = install({ brew: brings }, { managed: "20.11.0" });
  assert.equal(r.code, 1, r.said);
  assert.equal(r.brewed, "");
  assert.match(r.said, /nvm install/);
  assert.doesNotMatch(r.said, /is ready/);
  assert.match(install({ brew: brings }, { managed: "24.21.0" }).said, /is ready/);
});
test("only checking says an old Node is too old, and changes nothing", () => {
  for (const o of [{}, { managed: "21.6.2" }]) {
    const r = install({ node: node("21.6.2"), brew: brings }, { ...o, more: ["--check"] });
    assert.match(r.said, /Node v21\.6\.2 does not fit.*22\.16 or newer, but not 23/);
    assert.doesNotMatch(r.said, /everything is in place/);
    assert.equal(r.brewed, "");
  }
});
test("the installer, npm and the guides ask for the same Node", () => {
  const { engines } = JSON.parse(readFileSync("package.json", "utf8")) as { engines?: { node: string } };
  assert.equal(/^NODE_MIN=(\S+)$/m.exec(readFileSync("install.sh", "utf8"))?.[1], "22.16");
  assert.equal(engines?.node, "^22.16 || >=24");
  for (const f of ["README.md", "site/start.html"]) {
    const said = [...readFileSync(f, "utf8").matchAll(/\bNode (\d[\d.]*\d) or newer/g)].map((m) => m[1]);
    assert.ok(said.length > 0 && said.every((v) => v === "22.16"), `${f}: ${said.join(", ")}`);
  }
});
