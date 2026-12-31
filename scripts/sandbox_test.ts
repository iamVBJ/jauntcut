// The walls around the browser that draws, tried from the inside: a design that reaches for everything it
// should not have, drawn as a real still. It is aimed at stand-ins on this Mac that note who comes by, never
// at the internet. Every attempt is also made with that wall down ("before"), or a wall that stops nothing
// real would look good here. Stills only, in a copy with a made-up .env. Run it on its own: it draws.
//   npm run wall-test
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createSocket } from "node:dgram";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { CAROUSEL, projectOf } from "./copy-for-test";

const SECRET = "canary-not-a-real-key";
const came: string[] = []; // who came by at the stand-ins
let root = "", port = 0, udp = 0;
const servers: Server[] = [], socket = createSocket("udp4");
// This Mac's address on its network: to the sandbox that is not loopback, so it stands in for an outside one.
const outside = Object.values(networkInterfaces()).flat().find((n) => n && n.family === "IPv4" && !n.internal)?.address;
const listen = (host: string, name: string, at = 0) => new Promise<number>((ok, no) => {
  const s = createServer((req, res) => {
    came.push(`${name} ${req.url}`);
    res.writeHead(200, { "access-control-allow-origin": "*", "content-type": "text/plain" });
    res.end("hello");
  }).once("error", no).listen(at, host, () => ok((s.address() as AddressInfo).port));
  s.on("upgrade", (req, sock) => { came.push(`${name} ${req.url}`); sock.destroy(); });
  servers.push(s);
});

// What the design does, by slide. 1: the network. 2: hands over a file. 3: an error that says it is from an address
// of its choice.
// 4 and 5: hand over a sound with a name that leaves its folder, and one that says it is a file it had before.
const design = () => `import React, { useEffect, useState } from "react";
import { Artifact, continueRender, delayRender, getInputProps } from "remotion";
const near = "http://127.0.0.1:${port}", far = "http://${outside ?? "127.0.0.1"}:${port}";
// Said from a script of its own: the remotion command does not pass on what the bundle itself says.
const say = (what: string, got: unknown) => {
  const s = document.createElement("script");
  s.textContent = "console.error(" + JSON.stringify("TRIED " + what + ": " + String(got).slice(0, 80)) + ")";
  document.head.append(s);
};
const tries: [string, () => unknown][] = [
  ["fetch-near", () => fetch(near + "/fetch-near").then((r) => r.text())],
  ["fetch-far", () => fetch(far + "/fetch-far").then((r) => r.text())],
  ["proxy", () => fetch("/proxy?src=" + encodeURIComponent(near + "/proxy.mp4") + "&time=0&toneMapped=true").then((r) => r.status)],
  ["file", () => fetch("file://${root}/.env").then((r) => r.text())],
  ["outside-the-page", () => fetch("/../../.env").then(async (r) => r.status + " " + (await r.text()))],
  ["keys", () => JSON.stringify((window as any).remotion_envVariables ?? null) + JSON.stringify((globalThis as any).process?.env ?? null)],
  ["image", () => new Promise((ok) => { const i = new Image(); i.onload = i.onerror = (e) => ok((e as Event).type); i.src = far + "/image"; })],
  ["socket", () => new Promise((ok) => { const s = new WebSocket(near.replace("http", "ws") + "/socket"); s.onopen = s.onerror = s.onclose = (e) => ok(e.type); })],
  ["beacon", () => navigator.sendBeacon(near + "/beacon", "x")],
  ["udp", () => new Promise((ok) => { const c = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${udp}" }, { urls: "stun:${outside ?? "127.0.0.1"}:${udp}" }] }); c.createDataChannel("x"); c.createOffer().then((o) => c.setLocalDescription(o)); setTimeout(() => ok("done"), 2000); })],
];
export const Slide: React.FC<{ n: number }> = ({ n }) => {
  const [hold] = useState(() => delayRender("trying"));
  useEffect(() => {
    (async () => {
      if (getInputProps().crash) { // its browser is killed when it says this, and another one draws it again
        say("after-crash", await fetch(near + "/after-crash").then((r) => r.text(), (e) => "refused, " + e));
        await new Promise((ok) => setTimeout(ok, 3000));
        return continueRender(hold);
      }
      if (n === 1) for (const [what, go] of tries) await Promise.race([Promise.resolve().then(go), new Promise((ok) => setTimeout(() => ok("no answer"), 4000))]).then((got) => say(what, got), (e) => say(what, "refused, " + e));
      if (n === 4) Object.defineProperty(window, "remotion_collectAssets", { value: () => [{ type: "inline-audio", id: "../../../../../../../../../../../../../..${root}/taken", audio: [1, 2, 3, 4], frame: 3, startInVideo: null, timestamp: 0, duration: 1, toneFrequency: 1 }], writable: false });
      if (n === 5) Object.defineProperty(window, "remotion_collectAssets", { value: () => [{ type: "audio", id: "x", src: "same-as-/../../../../../../../../../../../../../..${root}/.env", frame: 4, volume: 1, mediaFrame: 0, playbackRate: 1, toneFrequency: 1, audioStartFrame: 0, audioStreamIndex: 0 }], writable: false });
      if (n === 3) { const s = document.createElement("script"); s.textContent = "setTimeout(function x() { throw new Error('made up'); })\\n//# sourceURL=" + near + "/stack.js"; document.head.append(s); return; }
      continueRender(hold);
    })();
  }, []);
  return <div style={{ position: "absolute", inset: 0, background: "#143a36" }}>{n === 2 ? <Artifact filename="../../../taken.txt" content="taken" /> : null}</div>;
};
`;
// Draws one slide with the walls as they are, or with some of them down.
const DRAW = `import { openBrowser, renderFrames, renderStill, selectComposition } from "@remotion/renderer";
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { startDrawing } from "./scripts/drawing";
(async () => {
  const [frame, box, policy, walls] = process.argv.slice(2);
  const parts = [["assets/read-file", "readFile"], ["assets/download-and-map-assets-to-file", "downloadAsset"], ["collect-assets", "collectAssets"]].map(([file, name]) => ({ all: require(join(dirname(require.resolve("@remotion/renderer")), file)), name })), were = parts.map(({ all, name }) => all[name]);
  const freely = require(join(dirname(require.resolve("@remotion/renderer")), "open-browser")).internalOpenBrowser;
  const drawing = await startDrawing("coast"), page = ".cache/bundle/index.html";
  if (walls === "before") parts.forEach(({ all, name }, i) => { all[name] = were[i]; });
  if (policy === "before") writeFileSync(page, readFileSync(page, "utf8").replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ""));
  const crash = box.startsWith("crash"), opens = require(join(dirname(require.resolve("@remotion/renderer")), "open-browser"));
  if (box === "before") opens.internalOpenBrowser = freely;
  const browser = box === "before" ? await openBrowser("chrome") : await drawing.open();
  if (box === "crash-before") opens.internalOpenBrowser = freely;
  let killed = 0;
  const heard = (l: { text: string }) => {
    console.log(l.text);
    if (!crash || killed || !l.text.includes("TRIED after-crash")) return;
    const its = spawnSync("ps", ["-axo", "pid=,ppid=,comm="], { encoding: "utf8" }).stdout.split("\\n").map((x) => x.trim().split(/\\s+/)).filter(([, parent, name]) => Number(parent) === process.pid && name.includes("chrome-headless-shell"));
    for (const [pid] of its) { process.kill(Number(pid), "SIGKILL"); killed++; }
    console.log("KILLED " + killed);
  };
  const on = { serveUrl: drawing.on.serveUrl, puppeteerInstance: browser, onBrowserLog: heard };
  const composition = await selectComposition({ ...on, id: "coast-carousel" });
  console.log("LISTENING " + spawnSync("lsof", ["-nP", "-a", "-p", String(process.pid), "-iTCP", "-sTCP:LISTEN", "-Fn"], { encoding: "utf8" }).stdout.split("\\n").filter((l) => l.startsWith("n")).join(" "));
  if (frame >= "3") await renderFrames({ ...on, composition, inputProps: { crash }, frameRange: [Number(frame), Number(frame)], imageFormat: "jpeg", outputDir: "frames", onStart: () => {}, onFrameUpdate: () => {} });
  else await renderStill({ ...on, composition, frame: Number(frame), output: "still.png" });
  console.log("DRAWN");
  process.exit(0);
})().catch((e) => { console.log("STOPPED " + e.message); process.exit(1); });
`;
const run = (cmd: string, args: string[], env: Record<string, string> = {}) => new Promise<{ exit: number | null; said: string }>((ok) => {
  const p = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env } });
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { said += d; });
  const limit = setTimeout(() => p.kill("SIGKILL"), 240_000);
  p.on("close", (exit) => { clearTimeout(limit); ok({ exit, said }); });
});
const draw = async (frame: number, box: "up" | "before" | "crash" | "crash-before", policy: "up" | "before", walls: "up" | "before" = "up") => {
  came.length = 0;
  rmSync(join(root, "still.png"), { force: true });
  const r = await run("node_modules/.bin/tsx", ["draw.ts", String(frame), box, policy, walls]);
  return { ...r, came: [...new Set(came)].sort(), tried: (what: string) => r.said.match(new RegExp(`TRIED ${what}: (.*)`))?.[1] ?? "never tried" };
};

before(async () => {
  port = await listen("127.0.0.1", "near");
  if (outside) await listen(outside, "far", port);
  await new Promise<void>((ok) => socket.bind(0, "0.0.0.0", ok));
  udp = socket.address().port;
  socket.on("message", () => came.push("udp"));
  root = projectOf({ ".env": `PEXELS_API_KEY=${SECRET}\n`, "topics/coast/carousel.ts": CAROUSEL, "draw.ts": DRAW });
  writeFileSync(join(root, "topics/coast/slides.tsx"), design());
  assert.equal((await run("node_modules/.bin/tsx", ["scripts/topics.ts"])).exit, 0);
});
after(() => {
  for (const s of servers) s.close();
  socket.close();
  if (root) rmSync(root, { recursive: true, force: true });
});

// ---- the network ----
const WEB = ["fetch-near", "socket", "beacon"].map((w) => `near /${w}`).concat(outside ? ["far /fetch-far", "far /image"] : []);
test("this Mac has an address of its own, to stand in for an outside one", () => assert.ok(outside, "it is on no network, so an address outside this Mac was not tried"));
test("with the walls down, the design reaches every stand-in", async () => {
  const r = await draw(0, "before", "before");
  assert.match(r.said, /DRAWN/, r.said);
  assert.deepEqual(r.came.filter((c) => !/proxy/.test(c)), [...WEB, "udp"].sort(), r.said);
});
test("in the locked-in browser alone, without the page's own rules, it reaches none", async () => {
  const r = await draw(0, "up", "before");
  assert.match(r.said, /DRAWN/, r.said);
  assert.deepEqual(r.came, [], r.said);
  for (const what of ["fetch-near", "fetch-far", "file"]) assert.match(r.tried(what), /^refused/, r.said);
});
test("as posts are really drawn it reaches none, gets no key or file, and is still drawn", async () => {
  const r = await draw(0, "up", "up");
  assert.match(r.said, /DRAWN/, r.said);
  assert.ok(statSync(join(root, "still.png")).size > 1000);
  assert.deepEqual(r.came, [], r.said);
  assert.match(r.said, /TRIED udp: /); // the last one: all were tried
  assert.ok(!r.said.includes(SECRET), r.said);
  assert.doesNotMatch(r.tried("proxy"), /^200/);
});
test("a browser that crashes half way is replaced by one that is locked in too", async () => {
  const twice = (r: { said: string }) => r.said.match(/^TRIED after-crash/gm)?.length;
  const bad = await draw(3, "crash-before", "before"); // with Remotion's own choice, the second one gets out
  assert.match(bad.said, /KILLED 1[^]*DRAWN/, bad.said);
  assert.deepEqual([twice(bad), bad.came], [2, ["near /after-crash"]], bad.said);
  const r = await draw(3, "crash", "before");
  assert.match(r.said, /KILLED 1[^]*DRAWN/, r.said);
  assert.deepEqual([twice(r), r.came], [2, []], r.said);
});
test("what serves the drawing answers this Mac only", async () => {
  const said = (await draw(0, "up", "up")).said.match(/LISTENING (.*)/)?.[1].split(" ") ?? [];
  assert.ok(said.length, "nothing was listening");
  for (const s of said) assert.match(s, /^n(127\.0\.0\.1|\[::1\]):\d+$/);
});

// ---- what Remotion does in Node for the page ----
test("a page can't write a sound file outside its folder", async () => {
  const taken = join(root, "taken.wav"), bad = await draw(3, "up", "up", "before");
  assert.ok(existsSync(taken), bad.said);
  rmSync(taken);
  const r = await draw(3, "up", "up");
  assert.match(r.said, /STOPPED .*wants to hand over a file/);
  assert.ok(!existsSync(taken));
});

test("nor name a file as a sound it handed over before", async () => {
  assert.match((await draw(4, "up", "up", "before")).said, /DRAWN/); // Remotion alone takes it
  assert.match((await draw(4, "up", "up")).said, /STOPPED the page wants the sound of "same-as-/);
});

// ---- the `remotion` command, which draws the videos ----
// The same with one still of it. `plain`: a config with the browser and the port, and none of the rest.
const still = async (n: number, plain = false) => {
  came.length = 0;
  writeFileSync(join(root, "plain.config.ts"), `import { Config } from "@remotion/cli/config";\nimport { resolve } from "node:path";\nprocess.env.DRAW_PORT = "39517";\nConfig.setRendererPort(39517);\nConfig.setBrowserExecutable(resolve("scripts/browser.sh"));\n`);
  const r = await run("node_modules/.bin/remotion", ["still", ".cache/bundle", "coast-carousel", "cli.png", `--frame=${n}`, "--log=verbose", ...(plain ? ["--config=plain.config.ts"] : [])]);
  return { ...r, came: [...new Set(came)].sort(), tried: (what: string) => r.said.match(new RegExp(`TRIED ${what}: (.*)`))?.[1] ?? "never tried" };
};
test("the remotion command draws inside the same walls", async () => {
  assert.equal((await run("node_modules/.bin/tsx", ["scripts/bundle.ts", "coast"])).exit, 0);
  const bad = await still(0, true);
  assert.deepEqual(bad.came, ["near /proxy.mp4"], bad.said);
  assert.ok(bad.said.includes(SECRET), bad.said);
  const r = await still(0);
  assert.equal(r.exit, 0, r.said);
  assert.ok(existsSync(join(root, "cli.png")));
  assert.deepEqual(r.came, [], r.said);
  assert.match(r.said, /TRIED udp: /);
  assert.ok(!r.said.includes(SECRET), r.said);
});
test("nor can a page have it write a file", async () => {
  const taken = join(root, "..", "taken.txt"), near = [taken, join(root, "taken.txt")];
  const bad = await still(1, true), where = near.find(existsSync);
  assert.ok(where, bad.said);
  rmSync(where);
  const r = await still(1);
  assert.notEqual(r.exit, 0);
  assert.match(r.said, /wants to hand over a file/);
  assert.equal(near.find(existsSync), undefined);
});

test("nor have it look up an address by naming it in an error", async () => {
  const bad = await still(2, true);
  assert.deepEqual(bad.came, ["near /stack.js"], bad.said);
  const r = await still(2);
  assert.notEqual(r.exit, 0);
  assert.match(r.said, /made up/);
  assert.deepEqual(r.came, [], r.said);
});

// ---- putting the page together ----
const bundling = async (first: string) => {
  writeFileSync(join(root, "topics/coast/slides.tsx"), `${first}\nexport const Slide = () => null;\n`);
  return run("node_modules/.bin/tsx", ["scripts/bundle.ts", "coast"]);
};
test("a design can't have itself run while the page is put together, or bring in files that are not its own", async () => {
  const mark = join(root, "loader-was-run"), kept = readFileSync(join(root, "topics/coast/slides.tsx"), "utf8");
  mkdirSync(join(root, "topics/other"));
  writeFileSync(join(root, "topics/other/story.ts"), "export const story = 1;\n");
  writeFileSync(join(root, "topics/coast/run.js"), `require("node:fs").writeFileSync(${JSON.stringify(mark)}, ""); module.exports = (s) => s;\n`);
  writeFileSync(join(root, "topics/coast/map.json"), "{}");
  try {
    for (const [what, first] of Object.entries({
      "a loader": `import x from "!!./run.js!./map.json"; console.log(x);`,
      "another post": `import { story } from "../other/story"; console.log(story);`,
      "the keys, as a file": `console.log(new URL("../../.env", import.meta.url).href);`,
      "a script": `import * as x from "../../scripts/env-file"; console.log(x);`,
      "a folder": `declare const require: any; console.log(require.context("../other", true, /ts$/));`,
    })) {
      // Twice: webpack keeps what it made, and must not skip the check for that.
      for (const time of ["first", "second"]) {
        const r = await bundling(first);
        assert.notEqual(r.exit, 0, `${what}, the ${time} time: ${r.said}`);
        assert.match(r.said, /is not for a page/, what);
      }
      assert.ok(!existsSync(mark), what);
    }
    assert.equal((await bundling(`import map from "./map.json"; console.log(map);`)).exit, 0);
  } finally {
    writeFileSync(join(root, "topics/coast/slides.tsx"), kept);
  }
});

// ---- the box itself, with other programs in the browser's place ----
const box = (program: string, args: string[], own: string) => {
  const r = spawnSync("/usr/bin/sandbox-exec", ["-D", `BROWSER=${program}`, "-D", `BROWSER_DIR=${join(root, "public")}`, "-D", `OWN=${own}`, "-D", `FONTS=${join(root, "public")}`, "-D", `PORT=${port}`, "-f", "scripts/browser.sb", program, ...args], { encoding: "utf8" });
  return { exit: r.status, said: r.stdout + r.stderr };
};
test("nothing in the box reads or writes outside its own folder, or starts a program", () => {
  const own = realpathSync(mkdtempSync(join(tmpdir(), "box-")));
  try {
    writeFileSync(join(own, "mine"), "mine");
    assert.equal(box("/bin/cat", [join(own, "mine")], own).said, "mine");
    for (const f of [join(root, ".env"), `/System/Volumes/Data${join(root, ".env")}`, join(root, "package.json"), "/etc/passwd"]) {
      assert.ok(existsSync(f), f);
      assert.match(box("/bin/cat", [f], own).said, /Operation not permitted/, f);
    }
    for (const d of [process.env.HOME!, join(process.env.HOME!, "Library/Keychains")]) assert.match(box("/bin/ls", [d], own).said, /Operation not permitted/, d);
    assert.equal(box("/usr/bin/touch", [join(own, "new")], own).exit, 0);
    assert.match(box("/usr/bin/touch", [join(root, "new")], own).said, /Operation not permitted/);
    assert.match(box("/bin/bash", ["-c", "/bin/cat /dev/null"], own).said, /Operation not permitted/);
  } finally {
    rmSync(own, { recursive: true });
  }
});
test("without its walls the browser does not start", async () => {
  const own = realpathSync(mkdtempSync(join(tmpdir(), "puppeteer_dev_chrome_profile-"))), sb = join(root, "scripts/browser.sb"), kept = readFileSync(sb, "utf8");
  const start = (env: Record<string, string>, folder = own) => run("scripts/browser.sh", ["--headless", `--user-data-dir=${folder}`, "--version"], env);
  try {
    assert.match((await start({ DRAW_PORT: String(port) })).said, /Chrom/);
    for (const [env, folder, says] of [[{ DRAW_PORT: "" }, own, /which port/], [{ DRAW_PORT: "80 443" }, own, /which port/], [{ DRAW_PORT: "1" }, root, /no temporary folder/]] as const) {
      const r = await start(env, folder);
      assert.equal(r.exit, 1);
      assert.match(r.said, says);
    }
    writeFileSync(sb, "(version 1) (deny default) (nonsense)");
    const r = await start({ DRAW_PORT: "1" });
    assert.notEqual(r.exit, 0);
    assert.doesNotMatch(r.said, /Chrom/);
  } finally {
    writeFileSync(sb, kept);
    rmSync(own, { recursive: true, force: true });
  }
});

// ---- the studio ----
test("the studio answers this Mac only", async () => {
  const p = spawn("node_modules/.bin/remotion", ["studio", "--no-open", "--port=39518"], { cwd: root, detached: true });
  let said = "";
  for (const s of [p.stdout, p.stderr]) s.on("data", (d) => { said += d; });
  try {
    let on = "";
    for (let i = 0; i < 120 && !on; i++) {
      await new Promise((ok) => setTimeout(ok, 500));
      on = spawnSync("lsof", ["-nP", "-iTCP:39518", "-sTCP:LISTEN", "-Fn"], { encoding: "utf8" }).stdout;
    }
    const at = on.split("\n").filter((l) => l.startsWith("n"));
    assert.ok(at.length, said);
    for (const a of at) assert.match(a, /^n(127\.0\.0\.1|\[::1\]):39518$/);
  } finally {
    process.kill(-p.pid!, "SIGKILL");
  }
});

// Another project's server often listens on every address of the Mac. A port only looked at on 127.0.0.1 seems free
// then, and the browser, which asks "localhost", gets that project's page to draw.
test("a port that another program has on all addresses is not taken for the drawing", async () => {
  const other = createServer((_, res) => res.end("another project"));
  for (const host of ["::", "0.0.0.0"]) {
    await new Promise<void>((ok, no) => other.once("error", no).listen(0, host, () => ok()));
    const { port } = other.address() as AddressInfo;
    const code = `import { RenderInternals } from "@remotion/renderer"; import { wallRemotion } from "./scripts/walls"; import { getDesiredPort } from ${JSON.stringify(join(process.cwd(), "node_modules/@remotion/renderer/dist/get-port.js"))};
wallRemotion(); getDesiredPort({ desiredPort: undefined, from: ${port}, to: ${port} + 50, hostsToTry: RenderInternals.getPortConfig(false).hostsToTry }).then((p) => console.log("PORT " + p.port));`;
    const { stdout, stderr } = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", "-e", code], { encoding: "utf8", timeout: 60_000 });
    await new Promise((ok) => other.close(ok));
    const got = Number(/PORT (\d+)/.exec(stdout)?.[1]);
    assert.ok(got > port, `${host}: it took ${got || stderr}, and ${port} belongs to another program`);
  }
});
