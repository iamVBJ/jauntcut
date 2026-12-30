// Drives the real server over stdin and stdout, as an app does. The commands it runs are stand-ins
// that write down what they were asked, so nothing is paid for, rendered or posted.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, test } from "node:test";
import { type CallToolResult, Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Jobs, outputOf } from "./mcp-jobs";
import { Memory } from "./memory";
import { toRecord } from "./voice-print";
import { printOf } from "./wizard/state";
import { inPlace, keepPaid } from "./wizard/takes";

const repo = resolve(__dirname, ".."), tsx = join(repo, "node_modules/tsx/dist/cli.mjs");
type Answer = { action: "accept"; content: { yes: boolean } } | { action: "decline" | "cancel" };

const LONG = 600_000; // ms. Only so that a test ends at all: a busy Mac takes its time
// What each command is swapped for. `slow` goes on until the file go-slow is there. `long` starts a helper in a process group of its own, as render.sh does.
const STAND_IN = `
const { appendFileSync, existsSync, mkdirSync, copyFileSync, writeFileSync } = require("node:fs");
const { spawn } = require("node:child_process");
const [name, slug, ...rest] = process.argv.slice(2);
appendFileSync("calls.log", JSON.stringify([name, slug, ...rest].filter((x) => x !== undefined)) + "\\n");
if (name === "script") {
  if (slug === "unready") { console.error("FAIL  2 viewer questions answered, needs 5"); process.exit(1); }
  console.log("90 spoken words, about 40 s, 6 scenes, about 512 voice credits");
}
if (name === "carousel" && slug === "wrong") { console.log("carousel check: 1 problems"); console.error("FAIL  no source for \\"40 minutes\\""); process.exit(1); }
if (name === "carousel" && rest[0] !== "check" && slug !== "undrawn") { mkdirSync("out/carousels/" + slug, { recursive: true }); copyFileSync("red.jpg", "out/carousels/" + slug + "/look.jpg"); writeFileSync("out/carousels/" + slug + "/1.jpg", String(Date.now())); }
if (name === "frames") {
  const count = 3, asked = rest[0] === "first" ? [1, 2, 3].slice(0, Number(rest[1])) : rest.map(Number);
  console.log(slug + ": " + count + " lines, about 30 s. ESTIMATED TIMES: no voice is recorded yet.");
  mkdirSync("out/stories/" + slug, { recursive: true });
  for (const n of asked) if (n <= count) { copyFileSync("red.jpg", "out/stories/" + slug + "/" + n + ".png"); console.log(n + ". 1.0s  Words"); }
}
if (name === "photos" && rest[1] === "found") {
  const photo = (n) => ({ id: "commons-" + n, title: "Tower", by: "Ana", licence: "CC BY 4.0", people: true, page: "https://example.org/" + n });
  mkdirSync(".cache/photos", { recursive: true });
  writeFileSync(".cache/photos/coast.json", JSON.stringify({ 'Commons, "found"': [photo(7)], 'Commons, "earlier"': [photo(8)] }));
  console.log('Commons, "found": 1 usable');
}
if (name === "pack") {
  if (slug === "unfit") { console.error("FAIL  Instagram: 9 hashtags, the app takes 5"); process.exit(1); }
  mkdirSync("out/packs/" + slug, { recursive: true });
  for (const f of ["steps.html", "caption.txt", "slide-01.jpg"]) writeFileSync("out/packs/" + slug + "/" + f, f);
  console.log("out/packs/" + slug);
}
if (name === "render" && slug === "long") {
  const helper = spawn("sleep", ["60"], { detached: true, stdio: "ignore" });
  writeFileSync("helper.pid", String(helper.pid));
  console.log("rendering");
  setTimeout(() => {}, 60000);
}
const slow = () => (existsSync("go-slow") ? console.log("rendered") : setTimeout(slow, 20));
if ((name === "render" || name === "voice" || name === "map") && slug === "slow") slow();
`;
const STORY = { slug: "x", title: "Tide", voice: { id: "Voice1", name: "Ana" }, lines: [{ caption: "The sea goes out" }, { caption: "and it comes back" }] };
const story = (more: object = {}) => `export const story = ${JSON.stringify({ ...STORY, ...more })};\n`;
const AS = `as=${toRecord(STORY as unknown as Parameters<typeof toRecord>[0])}`;
const COMMANDS = ["new", "media", "review", "check", "peek", "script", "voice", "map", "frames", "sound", "carousel", "photos", "ideas", "render", "pack", "typecheck", "status"];

const open: Client[] = [], roots: string[] = [];
after(async () => {
  for (const c of open) await c.close();
  for (const r of roots) rmSync(r, { recursive: true, force: true });
});

// `patience`: how long the server waits before it says that a command is still going. Short only where that is tested.
const setup = async (o: { answer?: Answer | (() => Answer); modern?: boolean; patience?: number } = {}) => {
  const root = mkdtempSync(join(tmpdir(), "mcp-"));
  roots.push(root);
  writeFileSync(join(root, "stand-in.js"), STAND_IN);
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: Object.fromEntries(COMMANDS.map((c) => [c, `node stand-in.js ${c}`])) }));
  writeFileSync(join(root, "start.ts"), `import { serve } from ${JSON.stringify(join(repo, "scripts/mcp"))};\nserve(${JSON.stringify(root)}, ${o.patience ?? LONG});\n`);
  writeFileSync(join(root, ".env"), "ELEVENLABS_API_KEY=not-for-anyone\n");
  writeFileSync(join(root, "accounts.json"), "{}");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=2400x1200", "-frames:v", "1", "-update", "1", join(root, "red.jpg")]);
  const topic = (slug: string, files: Record<string, string>) => {
    mkdirSync(join(root, "topics", slug), { recursive: true });
    for (const [f, body] of Object.entries(files)) writeFileSync(join(root, "topics", slug, f), body);
  };
  topic("tide", { "story.ts": story() });
  topic("coast", { "carousel.ts": "export const carousel = 1;\n" });
  const asked: string[] = [];
  const client = new Client({ name: "test", version: "1" }, { capabilities: o.answer ? { elicitation: { form: {} } } : {}, versionNegotiation: { mode: o.modern ? { pin: "2026-07-28" } : "legacy" } });
  if (o.answer) client.setRequestHandler("elicitation/create", async (r) => {
    asked.push(r.params.message);
    return typeof o.answer === "function" ? o.answer() : o.answer!;
  });
  const transport = new StdioClientTransport({ command: process.execPath, args: [tsx, join(root, "start.ts")], cwd: root, stderr: "pipe" });
  await client.connect(transport, { timeout: LONG });
  open.push(client);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args }, { timeout: LONG })) as CallToolResult;
    return { failed: r.isError === true, said: r.content.map((c) => (c.type === "text" ? c.text : `<${c.type}>`)).join("\n"), images: r.content.filter((c) => c.type === "image") };
  };
  const calls = () => (existsSync(join(root, "calls.log")) ? readFileSync(join(root, "calls.log"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as string[]) : []);
  // Asks until the command has ended, however long that takes.
  const whole = async (name: string, args: Record<string, unknown> = {}) => {
    let r = await call(name, args);
    for (let id; (id = /^Job (\d+) is still going/.exec(r.said)?.[1]); ) r = await call("job", { id: Number(id) });
    return r;
  };
  // The app goes away without a word, and doesn't kill the server when it takes long.
  const leave = () => void (transport as unknown as { _process: ChildProcess })._process.stdin!.end();
  return { root, topic, client, call, whole, leave, calls, asked, file: (...p: string[]) => readFileSync(join(root, ...p), "utf8") };
};
const alive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};
const until = async (what: () => boolean, ms = 120_000) => {
  for (const t = Date.now(); Date.now() - t < ms; await new Promise((ok) => setTimeout(ok, 50))) if (what()) return true;
  return what();
};

test("starts the way an app starts it: from the printed settings, another folder, and hardly any PATH", async () => {
  const { mcpServers: { jauntcut: s } } = JSON.parse(execFileSync(process.execPath, [tsx, join(repo, "scripts/mcp.ts"), "setup"], { encoding: "utf8", cwd: repo }));
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StdioClientTransport({ command: s.command, args: s.args, cwd: tmpdir(), env: { PATH: "/usr/bin:/bin", HOME: process.env.HOME! }, stderr: "pipe" }), { timeout: LONG });
  open.push(client);
  const { tools } = await client.listTools();
  assert.ok(tools.length > 15, `${tools.length} tools`);
  assert.match(client.getInstructions() ?? "", /You can't send a post/);
  for (const name of (tools.find((t) => t.name === "read_guide")!.inputSchema.properties!.name as { enum: string[] }).enum) {
    const r = (await client.callTool({ name: "read_guide", arguments: { name } })) as CallToolResult;
    assert.ok(!r.isError && r.content.length, `guide ${name}: ${JSON.stringify(r.content).slice(0, 200)}`);
  }
  // The Hindi and Marathi typefaces that the instructions send it to.
  const fonts = JSON.stringify(((await client.callTool({ name: "read_guide", arguments: { name: "fonts" } })) as CallToolResult).content);
  for (const name of ["mukta", "baloo", "tiroHindi", "tiroMarathi", "kohinoor"]) assert.match(fonts, new RegExp(`export const ${name} `));
  // A real command, which needs npm, found without the PATH of a Terminal.
  const r = (await client.callTool({ name: "check", arguments: { slug: "no-such-topic" } }, { timeout: LONG })) as CallToolResult;
  assert.equal(r.isError, true);
  const types = (await client.callTool({ name: "check_types", arguments: {} }, { timeout: LONG })) as CallToolResult;
  assert.ok(!types.isError, JSON.stringify(types.content));
});

test("no tool can send a post", async () => {
  const { client } = await setup();
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).filter((n) => /send|cancel|account|publish|prepare_post|list_posts/.test(n)), []);
});

test("a tool that runs a topic's files never says it is harmless", async () => {
  const { client } = await setup();
  const { tools } = await client.listTools();
  const harmless = tools.filter((t) => t.annotations?.readOnlyHint !== false || t.annotations.destructiveHint !== true || t.annotations.openWorldHint !== true).map((t) => t.name).sort();
  // None of these loads a topic's code. A new tool has to be looked at before it joins them.
  assert.deepEqual(harmless, ["check_types", "edit_topic_file", "find_ideas", "job", "list_topics", "look_at_clip", "new_topic", "read_guide", "read_topic_file", "stop_job", "write_topic_file"]);
});

test("only a topic's own files can be read or written", async () => {
  const { root, call, file } = await setup();
  const before = readdirSync(root, { recursive: true }).sort();
  for (const [slug, f] of [["..", "accounts.json"], ["../..", "story.ts"], ["tide/..", "story.ts"], ["_template", "reel.ts"], ["/etc", "story.ts"], ["tide", "../../.env"], ["tide", ".env"], ["tide", "package.json"], ["tide", "voice.json"]]) {
    assert.ok((await call("read_topic_file", { slug, file: f })).failed, `read ${slug} ${f}`);
    assert.ok((await call("write_topic_file", { slug, file: f, content: "x" })).failed, `write ${slug} ${f}`);
  }
  assert.ok((await call("write_topic_file", { slug: "tide", file: "photos.json", content: "{}" })).failed);
  assert.deepEqual(readdirSync(root, { recursive: true }).sort(), before);
  assert.equal(file(".env"), "ELEVENLABS_API_KEY=not-for-anyone\n");
});

test("a file is never replaced unread, and the old one is kept", async () => {
  const { root, call, file } = await setup();
  assert.ok(!(await call("write_topic_file", { slug: "fresh", file: "carousel.ts", content: "one" })).failed);
  assert.equal(file("topics/fresh/carousel.ts"), "one");
  assert.match((await call("write_topic_file", { slug: "fresh", file: "carousel.ts", content: "two" })).said, /already there: read it first/);
  const version = /version (\w+)/.exec((await call("read_topic_file", { slug: "fresh", file: "carousel.ts" })).said)![1];
  writeFileSync(join(root, "topics/fresh/carousel.ts"), "the person's own change");
  const late = await call("write_topic_file", { slug: "fresh", file: "carousel.ts", content: "two", version });
  assert.ok(late.failed);
  assert.match(late.said, /has changed since/);
  assert.equal(file("topics/fresh/carousel.ts"), "the person's own change");
  assert.ok(!(await call("edit_topic_file", { slug: "fresh", file: "carousel.ts", find: "own", replace: "$& $1" })).failed);
  assert.equal(file("topics/fresh/carousel.ts"), "the person's $& $1 change");
  const kept = readdirSync(join(root, ".cache/mcp/fresh"));
  assert.equal(kept.length, 1);
  assert.equal(file(".cache/mcp/fresh", kept[0]), "the person's own change");
  assert.match((await call("edit_topic_file", { slug: "fresh", file: "carousel.ts", find: "e", replace: "" })).said, /times, and has to be there once/);
});

for (const modern of [false, true]) {
  const about = modern ? "a 2026 app" : "an older app";
  test(`${about}: a voice or a render starts only on the person's yes`, async () => {
    const yes = await setup({ modern, answer: { action: "accept", content: { yes: true } } });
    assert.ok(!(await yes.call("record_voice", { slug: "tide" })).failed);
    mkdirSync(join(yes.root, "public/tide"), { recursive: true });
    writeFileSync(join(yes.root, "public/tide/voice.mp3"), "the take in place");
    assert.ok(!(await yes.call("record_voice", { slug: "tide", again: true })).failed);
    assert.ok(!(await yes.call("render_video", { slug: "tide" })).failed);
    assert.deepEqual(yes.calls().filter(([c]) => c !== "script"), [["voice", "tide", AS], ["voice", "tide", "again", AS, `over=${inPlace(yes.root, "tide")}`], ["render", "tide", `as=${await printOf(yes.root, "tide")}`]]);
    assert.equal(yes.asked.length, 3);
    assert.match(yes.asked[0], /512 ElevenLabs credits/);
    assert.match(yes.asked[1], /charged even if the words are the same/);
    for (const answer of [{ action: "accept", content: { yes: false } }, { action: "decline" }, { action: "cancel" }] as Answer[]) {
      const no = await setup({ modern, answer });
      for (const tool of ["record_voice", "render_video"]) assert.ok((await no.call(tool, { slug: "tide" })).failed, `${tool} ${JSON.stringify(answer)}`);
      assert.deepEqual(no.calls().filter(([c]) => c !== "script"), []);
      assert.equal(no.asked.length, 2);
    }
  });

  test(`${about} that can't ask: nothing starts, and the command to run by hand is given`, async () => {
    const { call, calls } = await setup({ modern });
    for (const [tool, command] of [["record_voice", "npm run voice tide"], ["render_video", "npm run render tide"]]) {
      const r = await call(tool, { slug: "tide" });
      assert.ok(r.failed);
      assert.ok(r.said.includes(command), r.said);
    }
    assert.deepEqual(calls().filter(([c]) => c !== "script"), []);
  });

  test(`${about}: a yes to one script is not a yes to another`, async () => {
    let times = 0;
    const s: Awaited<ReturnType<typeof setup>> = await setup({ modern, answer: () => {
      if (++times === 1) writeFileSync(join(s.root, "topics/tide/story.ts"), story({ title: "Another" })); // changed while the question is open
      return times === 1 ? { action: "accept", content: { yes: true } } : { action: "decline" };
    } });
    assert.ok((await s.call("record_voice", { slug: "tide" })).failed);
    assert.deepEqual(s.calls().filter(([c]) => c === "voice"), []);
    assert.equal(times, 2);
  });

  test(`${about}: a yes to a video is not a yes to one with another voice or other photos`, async () => {
    for (const file of ["topics/tide/voice.json", "topics/tide/photos.json"]) {
      let times = 0;
      const s: Awaited<ReturnType<typeof setup>> = await setup({ modern, answer: () => {
        if (++times === 1) writeFileSync(join(s.root, file), "{}"); // as the screen may do while the question is open
        return times === 1 ? { action: "accept", content: { yes: true } } : { action: "decline" };
      } });
      assert.ok((await s.call("render_video", { slug: "tide" })).failed);
      assert.deepEqual([s.calls(), times], [[], 2], file);
    }
  });
}

test("a recording that is paid for and waits is used without a question, and one that can't be used is said to be", async () => {
  const letters = [..."The sea goes out and it comes back"], at = letters.map((_, i) => i * 0.1);
  const answer = (characters: string[]) => JSON.stringify({ audio_base64: Buffer.from("sound").toString("base64"), alignment: { characters, character_start_times_seconds: at.slice(0, characters.length), character_end_times_seconds: at.slice(0, characters.length) } });
  const s = await setup({ answer: { action: "accept", content: { yes: true } } }), paid = (a: string) => keepPaid(s.root, "tide", { print: AS.slice(3), model: "m", recorded: new Date().toISOString(), answer: a });
  paid(answer(letters));
  for (const again of [false, true]) {
    const r = await s.call("record_voice", { slug: "tide", again });
    assert.ok(!r.failed, r.said);
    assert.match(r.said, /It costs nothing, and nothing new is recorded/);
  }
  assert.deepEqual([s.calls(), s.asked], [[["voice", "tide", "kept", AS], ["voice", "tide", "kept", AS]], []]);
  paid("not what the service sends");
  const r = await s.call("record_voice", { slug: "tide" });
  assert.ok(r.failed);
  assert.match(r.said, /paid for and kept, but can't be used: .*Nothing was recorded or charged/);
  assert.deepEqual([s.calls().length, s.asked], [2, []]);
});

test("a script that is not ready is not even asked about", async () => {
  const s = await setup({ answer: { action: "accept", content: { yes: true } } });
  s.topic("unready", { "story.ts": story() });
  const r = await s.call("record_voice", { slug: "unready" });
  assert.ok(r.failed);
  assert.match(r.said, /needs 5/);
  assert.equal(s.asked.length, 0);
  assert.deepEqual(s.calls(), [["script", "unready"]]);
});

test("a check that fails is a failure, with its own words", async () => {
  const s = await setup();
  s.topic("wrong", { "carousel.ts": "" });
  const r = await s.call("check", { slug: "wrong" });
  assert.ok(r.failed);
  assert.match(r.said, /FAILED \(exit 1\)/);
  assert.match(r.said, /no source for "40 minutes"/);
  assert.ok(!(await s.call("check", { slug: "coast" })).failed);
});

test("words reach a command as they are, never through a shell", async () => {
  const s = await setup();
  const what = `a "b" $(touch gone) \`touch gone\` ; touch gone 'c'`;
  await s.call("find_photos", { slug: "coast", by: "words", what });
  assert.deepEqual(s.calls(), [["photos", "coast", "find", what]]);
  assert.ok(!existsSync(join(s.root, "gone")));
});

test("photos that were found are listed with their id, maker and licence", async () => {
  const s = await setup();
  const r = await s.call("find_photos", { slug: "coast", by: "words", what: "found" });
  assert.match(r.said, /1 found\. /);
  assert.match(r.said, /commons-7 \| Tower \| Ana \| CC BY 4\.0 \| shows people who can be recognised \| https:\/\/example\.org\/7/);
  assert.ok(!r.said.includes("commons-8"), "from an earlier search");
});

test("the picture is the new one, made smaller, or said to be missing", async () => {
  const s = await setup();
  const r = await s.call("look", { slug: "coast" });
  assert.equal(r.images.length, 1);
  const file = join(s.root, "seen.jpg");
  writeFileSync(file, Buffer.from((r.images[0] as { data: string }).data, "base64"));
  assert.equal(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" }).trim(), "1800,900");
  s.topic("undrawn", { "carousel.ts": "" });
  mkdirSync(join(s.root, "out/carousels/undrawn"), { recursive: true });
  writeFileSync(join(s.root, "out/carousels/undrawn/look.jpg"), readFileSync(join(s.root, "red.jpg")));
  utimesSync(join(s.root, "out/carousels/undrawn/look.jpg"), new Date("2026-12-01"), new Date("2026-12-01"));
  const old = await s.call("look", { slug: "undrawn" });
  assert.equal(old.images.length, 0);
  assert.match(old.said, /was not made this time/);
});

test("a story is shown before its voice is recorded, and the times are said to be estimated", async () => {
  const s = await setup();
  const all = await s.call("look", { slug: "tide" });
  assert.ok(!all.failed, all.said);
  assert.equal(all.images.length, 3);
  assert.match(all.said, /ESTIMATED TIMES: no voice is recorded yet/);
  const one = await s.call("look", { slug: "tide", lines: [2] });
  assert.equal(one.images.length, 1);
  assert.deepEqual(s.calls(), [["frames", "tide", "first", "6"], ["frames", "tide", "2"]]);
});

const SLIDES = `import React from "react";
import { AbsoluteFill } from "remotion";
import type { SlideProps } from "../../src/carousel/schema";

export const Slide: React.FC<SlideProps> = ({ n }) => <AbsoluteFill style={{ background: "#123456" }}>{n}</AbsoluteFill>;
`;
test("a design is written only if all it does is draw, and one that is refused leaves the file as it was", async () => {
  const s = await setup();
  const put = (content: string, more = {}) => s.call("write_topic_file", { slug: "coast", file: "slides.tsx", content, ...more });
  const bad: [string, RegExp][] = [
    [`import { readFileSync } from "node:fs";\n${SLIDES}`, /it may not bring in "node:fs"/], [`${SLIDES}fetch("https://example.org/");\n`, /fetch is not for a design/],
    [`${SLIDES}process.exit(0);\n`, /process is not for a design/], [SLIDES.replace("{n}</", "{n.nothing}</"), /line 5: .*nothing/], ["export const Slide = (", /line 1: /],
  ];
  for (const [content, why] of bad) {
    const r = await put(content);
    assert.ok(r.failed, content);
    assert.match(r.said, /Not written/);
    assert.match(r.said, why);
    assert.ok(!existsSync(join(s.root, "topics/coast/slides.tsx")));
  }
  const good = await put(SLIDES);
  assert.ok(!good.failed, good.said);
  assert.equal(s.file("topics/coast/slides.tsx"), SLIDES);
  const edit = (find: string, replace: string) => s.call("edit_topic_file", { slug: "coast", file: "slides.tsx", find, replace });
  const worse = await edit(">{n}<", `>{eval("1")}<`);
  assert.ok(worse.failed);
  assert.match(worse.said, /eval is not for a design/);
  assert.equal(s.file("topics/coast/slides.tsx"), SLIDES);
  assert.match((await edit("no such words", "x")).said, /there once/);
  assert.ok(!(await edit("#123456", "#654321")).failed);
  assert.match(s.file("topics/coast/slides.tsx"), /#654321/);
});

test("the designs that are in the project already can be written as they are", async (t) => {
  const s = await setup(), had: string[] = [];
  for (const slug of readdirSync(join(repo, "topics"))) for (const file of ["scenes.tsx", "slides.tsx"]) {
    const path = join(repo, "topics", slug, file);
    if (slug.startsWith("_") || !existsSync(path)) continue;
    const r = await s.call("write_topic_file", { slug, file, content: readFileSync(path, "utf8") });
    assert.ok(!r.failed, `${slug}/${file}: ${r.said}`);
    had.push(`${slug}/${file}`);
  }
  if (had.length) t.diagnostic(`checked: ${had.join(", ")}`);
  else t.skip("there are no posts here, so nothing was checked");
});

test("any kind of post can be started, and the kind has to be said", async () => {
  const s = await setup();
  for (const kind of ["reel", "story", "carousel"]) assert.ok(!(await s.call("new_topic", { slug: `new-${kind}`, kind })).failed);
  assert.deepEqual(s.calls(), [["new", "new-reel", "reel"], ["new", "new-story", "story"], ["new", "new-carousel", "carousel"]]);
  assert.ok((await s.call("new_topic", { slug: "unsaid" })).failed);
  assert.equal(s.calls().length, 3);
});

test("a post is packed for posting by hand, and the person is told where it is", async () => {
  const s = await setup();
  const r = await s.call("pack_post", { slug: "coast", what: "send" });
  assert.ok(!r.failed, r.said);
  assert.deepEqual(s.calls(), [["pack", "coast"]]);
  // The whole path: the app and its assistant don't know which folder Jauntcut is in.
  assert.ok(r.said.includes(join(s.root, "out/packs/coast/steps.html")), r.said);
  for (const f of ["caption.txt", "slide-01.jpg"]) assert.ok(r.said.includes(f), r.said);
  assert.match(r.said, /Nothing has been sent/);
  assert.match((await s.call("list_topics")).said, /out\/packs\/coast\/steps\.html \(20/);
});

test("an app can ask where every post stands, or one, and what comes next", async () => {
  const s = await setup();
  for (const args of [{}, { slug: "coast" }]) assert.ok(!(await s.call("post_status", args)).failed);
  assert.deepEqual(s.calls(), [["status"], ["status", "coast"]]);
  for (const slug of ["coast send", "--help", "../coast", ""]) assert.ok((await s.call("post_status", { slug })).failed, slug);
  assert.equal(s.calls().length, 2);
});

test("a pack that is gone by the time it is asked about is said to be gone", async () => {
  const s = await setup();
  await s.call("pack_post", { slug: "coast" });
  rmSync(join(s.root, "out/packs/coast"), { recursive: true });
  const r = await s.call("job", { id: 1 });
  assert.match(r.said, /Job 1 went well/);
  assert.match(r.said, /not there any more/);
  assert.doesNotMatch(r.said, /ENOENT|steps\.html/);
});

test("a post that can't be packed says why, and names no folder to open", async () => {
  const s = await setup();
  s.topic("unfit", { "carousel.ts": "" });
  const r = await s.call("pack_post", { slug: "unfit" });
  assert.ok(r.failed);
  assert.match(r.said, /9 hashtags/);
  assert.doesNotMatch(r.said, /steps\.html/);
  for (const slug of ["coast send", "coast;touch gone", "--help", "../coast", ""]) assert.ok((await s.call("pack_post", { slug })).failed, slug);
  assert.deepEqual(s.calls(), [["pack", "unfit"]]);
});

test("an export keeps the one before it", async () => {
  const s = await setup();
  await s.call("export_carousel", { slug: "coast" });
  const first = s.file("out/carousels/coast/1.jpg");
  const r = await s.call("export_carousel", { slug: "coast" });
  assert.notEqual(s.file("out/carousels/coast/1.jpg"), first);
  assert.equal(s.file(/The export before is in (\S+)/.exec(r.said)![1], "1.jpg"), first);
});

test("a long command goes on, is asked about again, and keeps others waiting", async () => {
  const s = await setup({ answer: { action: "accept", content: { yes: true } }, patience: 1200 });
  s.topic("slow", { "story.ts": story() });
  const first = await s.call("render_video", { slug: "slow" });
  assert.match(first.said, /Job 1 is still going/);
  assert.match((await s.call("check", { slug: "coast" })).said, /still busy with job 1/);
  assert.match((await s.call("write_topic_file", { slug: "slow", file: "scenes.tsx", content: "x" })).said, /is using slow/);
  assert.match((await s.call("job", { id: 1 })).said, /Job 1 is still going/);
  writeFileSync(join(s.root, "go-slow"), "");
  assert.match((await s.whole("job", { id: 1 })).said, /Job 1 went well[\s\S]*rendered/);
  assert.ok(!(await s.whole("check", { slug: "coast" })).failed);
});

const helperOf = async (s: Awaited<ReturnType<typeof setup>>) => {
  assert.ok(await until(() => existsSync(join(s.root, "helper.pid")) && !!s.file("helper.pid")), "the helper never started");
  return Number(s.file("helper.pid"));
};
test("stopping a render, or closing the app, ends everything it started", async () => {
  for (const how of ["stop", "close"]) {
    const s = await setup({ answer: { action: "accept", content: { yes: true } }, patience: 1200 });
    s.topic("long", { "story.ts": story() });
    assert.match((await s.call("render_video", { slug: "long" })).said, /still going/);
    const helper = await helperOf(s);
    assert.ok(alive(helper));
    if (how === "stop") assert.match((await s.call("stop_job")).said, /Job 1 stopped/);
    else s.leave();
    assert.ok(await until(() => !alive(helper)), `${how}: the helper is still running`);
  }
});

test("what works the computer hard waits its turn with the screen's, and says what is using it", async () => {
  const s = await setup({ answer: { action: "accept", content: { yes: true } } }), memory = new Memory(s.root);
  after(() => memory.close());
  s.topic("clips", { "reel.ts": "" });
  assert.ok(memory.takeHeavy("Make the video of tide", new Date()));
  const heavy: [string, Record<string, unknown>][] = [["render_video", { slug: "tide" }], ["record_voice", { slug: "tide" }], ["mix_sound", { slug: "tide" }], ["look", { slug: "tide" }], ["look", { slug: "coast" }], ["look", { slug: "clips", at: ["clip:1"] }], ["export_carousel", { slug: "coast" }], ["pack_post", { slug: "coast" }], ["prepare_reel", { slug: "clips" }]];
  for (const [tool, args] of heavy) {
    const r = await s.call(tool, args);
    assert.ok(r.failed, tool);
    assert.match(r.said, /busy with "Make the video of tide"/, tool);
  }
  assert.deepEqual([s.calls(), s.asked], [[], []], "something was started, or the person was asked for nothing");
  for (const [tool, args] of [["check", { slug: "coast" }], ["check", { slug: "tide" }], ["find_photos", { slug: "coast", by: "words", what: "x" }], ["find_ideas", {}], ["check_types", {}], ["post_status", {}], ["read_topic_file", { slug: "tide", file: "story.ts" }]] as [string, Record<string, unknown>][]) assert.ok(!(await s.call(tool, args)).failed, tool);
  assert.equal(memory.heavy()?.what, "Make the video of tide");
  memory.freeHeavy();
  assert.ok(!(await s.call("look", { slug: "coast" })).failed);
});

test("a heavy command holds the place while it runs, and lets go when it ends, fails or is stopped", async () => {
  const s = await setup({ answer: { action: "accept", content: { yes: true } }, patience: 1200 }), memory = new Memory(s.root);
  after(() => memory.close());
  for (const slug of ["slow", "long"]) s.topic(slug, { "story.ts": story() });
  s.topic("unfit", { "carousel.ts": "" });
  assert.match((await s.call("render_video", { slug: "slow" })).said, /still going/);
  assert.match(memory.heavy()?.what ?? "", /^npm run render slow as=\w+$/);
  assert.equal(memory.takeHeavy("the screen", new Date()), false);
  writeFileSync(join(s.root, "go-slow"), "");
  assert.ok(await until(() => !memory.heavy()));
  await s.whole("job", { id: 1 });
  assert.ok((await s.whole("pack_post", { slug: "unfit" })).failed);
  assert.equal(memory.heavy(), undefined);
  await s.call("render_video", { slug: "long" });
  assert.ok(memory.heavy());
  await s.call("stop_job");
  assert.equal(memory.heavy(), undefined);
});

// ---- what else is there ----
const YES: Answer = { action: "accept", content: { yes: true } };
test("a post the screen works on, or has a job in line for, is neither changed nor made, and the job is named", async () => {
  const s = await setup({ answer: YES }), memory = new Memory(s.root);
  after(() => memory.close());
  s.topic("clips", { "reel.ts": "export const reel = 1;\n" });
  s.topic("shore", { "story.ts": "" });
  const jobs = Object.fromEntries((["tide", "coast", "clips"] as const).map((slug) => [slug, memory.addJob({ kind: "run", what: "Make the files", slug }, new Date())]));
  memory.changeJob(jobs.coast, { state: "going" });
  const version = (await s.call("read_topic_file", { slug: "tide", file: "story.ts" })).said.match(/version (\w+)/)![1];
  const tools: [string, Record<string, unknown>][] = [
    ["write_topic_file", { slug: "tide", file: "story.ts", content: "changed", version }], ["write_topic_file", { slug: "tide", file: "scenes.tsx", content: "x" }], ["edit_topic_file", { slug: "tide", file: "story.ts", find: "out", replace: "away" }],
    ["edit_topic_file", { slug: "coast", file: "carousel.ts", find: "1", replace: "2" }], ["new_topic", { slug: "tide", kind: "carousel" }], ["take_photo", { slug: "tide", id: "commons-7", name: "tower" }], ["make_map", { slug: "tide" }],
    ["prepare_reel", { slug: "clips" }], ["mix_sound", { slug: "tide" }], ["look", { slug: "tide" }], ["look", { slug: "coast" }], ["look", { slug: "clips", at: ["clip:1"] }], ["record_voice", { slug: "tide" }], ["render_video", { slug: "tide" }], ["export_carousel", { slug: "coast" }], ["pack_post", { slug: "coast" }],
  ];
  for (const [tool, args] of tools) {
    const r = await s.call(tool, args);
    assert.ok(r.failed, `${tool} ${args.slug}`);
    assert.match(r.said, args.slug === "coast" ? /is using coast for "Make the files"/ : /has "Make the files" standing in line for (tide|clips)/, tool);
  }
  assert.deepEqual([s.calls(), s.asked, s.file("topics/tide/story.ts"), s.file("topics/coast/carousel.ts")], [[], [], story(), "export const carousel = 1;\n"]);
  // Looking is no harm, and another post is free.
  for (const [tool, args] of [["check", { slug: "tide" }], ["post_status", { slug: "tide" }], ["look", { slug: "shore" }]] as const) assert.ok(!(await s.call(tool, args)).failed, tool);
  memory.changeJob(jobs.tide, { state: "done" });
  assert.ok(!(await s.call("edit_topic_file", { slug: "tide", file: "story.ts", find: "out", replace: "away" })).failed);
  assert.equal(s.file("topics/tide/story.ts"), story().replace("out", "away"));
});

test("a job of a screen that is gone keeps no post, and without a database none is asked or made", async () => {
  const s = await setup(), edit = () => s.call("edit_topic_file", { slug: "tide", file: "story.ts", find: "Tide", replace: "Tide" });
  assert.ok(!(await edit()).failed);
  assert.ok(!(await s.call("make_map", { slug: "tide" })).failed);
  assert.ok(!existsSync(join(s.root, "jauntcut.db")));
  const gone = spawn("true"), memory = new Memory(s.root);
  after(() => memory.close());
  await new Promise((ok) => gone.on("close", ok));
  const id = memory.addJob({ kind: "run", what: "Left", slug: "tide", pid: gone.pid }, new Date());
  assert.ok(!(await edit()).failed);
  assert.equal(memory.job(id)!.state, "stopped");
});

test("the screen can see which post a command works on, a light one too, and no longer once it has ended", async () => {
  const s = await setup({ patience: 1200 }), memory = new Memory(s.root);
  after(() => memory.close());
  s.topic("slow", { "story.ts": story() });
  assert.match((await s.call("make_map", { slug: "slow" })).said, /still going/);
  assert.deepEqual([memory.usedBy("slow"), memory.usedBy("tide")], [{ what: "npm run map slow" }, undefined]);
  writeFileSync(join(s.root, "go-slow"), "");
  assert.ok(!(await s.whole("job", { id: 1 })).failed);
  assert.deepEqual([memory.usedBy("slow"), memory.children()], [undefined, []]);
});

test("killed outright: a render ends with its helper at the next start, a recording goes on and keeps its post and the place", async () => {
  const s = await setup({ answer: YES, patience: 1200 }), memory = new Memory(s.root);
  after(() => memory.close());
  const next = async () => {
    const client = new Client({ name: "test", version: "1" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [tsx, join(s.root, "start.ts")], cwd: s.root, stderr: "pipe" }), { timeout: LONG });
    open.push(client);
    return async (name: string, args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args }, { timeout: LONG })) as CallToolResult).content.map((c) => (c.type === "text" ? c.text : "")).join("\n");
  };
  s.topic("long", { "story.ts": story() });
  s.topic("slow", { "story.ts": story() });
  assert.match((await s.call("render_video", { slug: "long" })).said, /still going/);
  const helper = await helperOf(s), kill = async (pid: number) => {
    process.kill(pid, "SIGKILL");
    assert.ok(await until(() => !alive(pid)));
  };
  await kill(Number(memory.db.prepare("select owner from children").get()!.owner)); // the server itself, and not tsx around it
  assert.ok(alive(helper), "it ended by itself, so this showed nothing");
  const render = `npm run render long as=${await printOf(s.root, "long")}`;
  assert.deepEqual([memory.heavy()?.what, memory.takeHeavy("x", new Date()), memory.usedBy("long")], [render, false, { what: render }]);
  const call = await next();
  assert.ok(await until(() => !alive(helper)), "the helper goes on");
  assert.ok(await until(() => !memory.heavy()));
  assert.equal(memory.usedBy("long"), undefined);
  // The recording, whose server is a child of its own here so that it can be killed as well.
  const server = spawn(process.execPath, ["-e", `require(${JSON.stringify(join(repo, "node_modules/tsx/dist/cjs/index.cjs"))}); const { Jobs } = require(${JSON.stringify(join(repo, "scripts/mcp-jobs.ts"))}); new Jobs(${JSON.stringify(s.root)}).start([["voice", "slow"]], "slow"); setInterval(() => {}, 1000);`], { stdio: "inherit" });
  const voices = () => s.calls().filter(([c]) => c === "voice").length;
  assert.ok(await until(() => voices() === 1), "the recording never began");
  await kill(server.pid!);
  const [child] = memory.children();
  assert.deepEqual([child.paid, child.left], [true, true]);
  after(() => rmSync(outputOf(child.pid), { force: true }));
  assert.match(await call("mix_sound", { slug: "tide" }), /busy with "npm run voice slow"/);
  assert.match(await call("edit_topic_file", { slug: "slow", file: "story.ts", find: "a", replace: "b" }), /another connected app is using slow/);
  await next();
  assert.ok(alive(child.pid), "the recording was ended, though it is paid for");
  writeFileSync(join(s.root, "go-slow"), "");
  assert.ok(await until(() => !memory.heavy()));
  assert.deepEqual([alive(child.pid), memory.usedBy("slow"), voices()], [false, undefined, 1]);
});

test("an app that goes away during a recording leaves it going, and anything else ends", async () => {
  const s = await setup({ patience: 200 }), memory = new Memory(s.root);
  after(() => memory.close());
  const until = async (what: () => boolean) => {
    for (const t = Date.now(); Date.now() - t < 60_000; await new Promise((ok) => setTimeout(ok, 50))) if (what()) return true;
    return false;
  };
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const server = spawn(process.execPath, ["--require", join(repo, "node_modules/tsx/dist/cjs/index.cjs"), "-e", `const { Jobs, GOES_ON } = require(${JSON.stringify(join(repo, "scripts/mcp-jobs.ts"))}); const jobs = new Jobs(${JSON.stringify(s.root)}); jobs.start([["voice", "slow"]], "slow"); process.on("SIGTERM", async () => { if (await jobs.leave()) console.error(GOES_ON); process.exit(0); }); setInterval(() => {}, 1000);`], { stdio: ["ignore", "ignore", "pipe"] });
  let said = "";
  server.stderr!.setEncoding("utf8").on("data", (d: string) => (said += d));
  assert.ok(await until(() => s.calls().some(([c]) => c === "voice")));
  const [child] = memory.children(), ended = new Promise((ok) => server.on("close", ok));
  after(() => rmSync(outputOf(child.pid), { force: true }));
  server.kill("SIGTERM");
  await ended;
  assert.match(said, /^A recording that is paid for goes on by itself/);
  assert.ok(alive(child.pid), "it was ended, though it is paid for");
  assert.match(await s.call("edit_topic_file", { slug: "slow", file: "story.ts", find: "a", replace: "b" }).then((r) => r.said), /another connected app is using slow/);
  writeFileSync(join(s.root, "go-slow"), "");
  assert.ok(await until(() => !memory.children().length));
  assert.equal(s.calls().filter(([c]) => c === "voice").length, 1);
  // The real server, whose app is gone, with a command that costs nothing.
  s.topic("long", { "story.ts": story() });
  const t = new Jobs(s.root), job = t.start([["render", "long"]], "long");
  assert.ok(await until(() => existsSync(join(s.root, "helper.pid"))));
  assert.equal(await t.leave(), false);
  assert.deepEqual([job.exit, memory.children(), memory.heavy()], [130, [], undefined]);
});

test("what begins between the two looks at a post is seen by the second one", () => {
  const root = mkdtempSync(join(tmpdir(), "looks-")), memory = new Memory(root), other = new Memory(root), jobs = new Jobs(root);
  after(() => (memory.close(), other.close(), rmSync(root, { recursive: true, force: true })));
  let wrote = 0;
  assert.equal(jobs.whileFree("tide", () => ++wrote), 1);
  const its = jobs as unknown as { ask(memory: Memory, slug: string): void }, ask = its.ask.bind(jobs);
  let looks = 0;
  its.ask = (...a) => {
    ask(...a);
    if (++looks === 1) other.changeJob(other.addJob({ kind: "a", what: "Write the words", slug: "tide" }, new Date()), { state: "going" });
  };
  assert.throws(() => jobs.whileFree("tide", () => ++wrote), /is using tide for "Write the words"/);
  assert.deepEqual([looks, wrote], [1, 1], "it was written all the same");
});
