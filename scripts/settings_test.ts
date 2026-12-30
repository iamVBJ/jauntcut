// Settings: that the key goes into .env and nowhere else, that nothing half right is saved, and that the
// voice service is asked only at its own address. No network: what reaches outside is a stand-in.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { appServer } from "./app";
import { ASSISTANT } from "./assistant";
import { dropVoiceKey, hasVoiceKey, saveVoiceKey, voiceKey } from "./env-file";
import { KINDS } from "./kinds";
import { isTheirs, SERVICES, type Services, settingsWith, voicesIn } from "./wizard/settings";
import { setUp } from "./wizard/testing";
import { type Body, type Connected, Refused } from "./wizard/types";

const KEY = "sk_0123456789abcdef0123456789abcdef", OTHER = "sk_fedcba9876543210fedcba9876543210", ID = "abcDEF1234567890wxyz";
const query = new URLSearchParams();
const roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const outside = () => {
  const to = mkdtempSync(join(tmpdir(), "copies-"));
  roots.push(to);
  return to;
};
const made = ({ assistant = "ready" as Connected, ...services }: Partial<Services> & { assistant?: Connected } = {}) => {
  const w = setUp({ assistant }), asked: string[] = [];
  const s = settingsWith({
    voices: async () => (asked.push("voices"), voicesIn({ voices: [
      { voice_id: ID, name: "<b>Asha</b>", labels: { gender: "female", accent: "Indian" }, preview_url: "https://api.elevenlabs.io/a.mp3", verified_languages: [{ language: "hi", preview_url: "https://api.elevenlabs.io/hi.mp3" }] },
      { voice_id: "faraway1234567890abc", name: "Far", preview_url: "https://evil.example/a.mp3" },
    ] })),
    sample: async (url) => (asked.push(url), { data: Buffer.from("sound"), type: "audio/mpeg" }),
    signIn: async () => void asked.push("signIn"), sizeOf: async () => (asked.push("size"), 2_345_000_000),
    copy: async (_m, root, to) => (asked.push(`copy ${root === w.root} ${to}`), { dir: join(to, "jauntcut-copy"), copied: [], bytes: 2_345_000_000, left: ["topics/tide/<b>.env</b>: it can hold keys"] }), ...services,
  });
  const does = (name: string, body: Body = {}) => s.actions[name](w.ctx, body);
  const refused = (name: string, body: Body, why: RegExp) => assert.rejects(does(name, body), (e: Error) => e instanceof Refused && why.test(e.message) && !e.message.includes(KEY), `${name} ${JSON.stringify(body)}`);
  const page = async () => (await s.page(w.ctx, { query })).body;
  const env = () => readFileSync(join(w.root, ".env"), "latin1");
  return { ...w, s, does, refused, page, env, asked };
};

test("the key is written into .env, every other line stays byte for byte, and only you can read the file", () => {
  const { root, env } = made(), file = join(root, ".env"), mode = () => (statSync(file).mode & 0o777).toString(8);
  assert.deepEqual([hasVoiceKey(root), voiceKey(root)], [false, undefined]);
  dropVoiceKey(root); // nothing to take out, and no file is made for it
  assert.deepEqual(readdirSync(root).filter((f) => f.startsWith(".env")), []);
  saveVoiceKey(root, KEY);
  assert.deepEqual([env(), mode(), voiceKey(root)], [`ELEVENLABS_API_KEY=${KEY}\n`, "600", KEY]);
  for (const [was, now] of [
    ["A=1\r\n# a note\r\n\r\n  B = 'two' \r\n", `A=1\r\n# a note\r\n\r\n  B = 'two' \r\nELEVENLABS_API_KEY=${KEY}\r\n`],
    ["A=1\nB=2", `A=1\nB=2\nELEVENLABS_API_KEY=${KEY}\n`], // no line break at its end
    [`A=1\nexport ELEVENLABS_API_KEY="old"\n\n\nB=2\n`, `A=1\nELEVENLABS_API_KEY=${KEY}\n\n\nB=2\n`],
    ["ELEVENLABS_API_KEY=one\nA=1\nELEVENLABS_API_KEY=two\n", `ELEVENLABS_API_KEY=${KEY}\nA=1\n`],
    ["#ELEVENLABS_API_KEY=note\nMY_ELEVENLABS_API_KEY=mine\nELEVENLABS_API_KEY_2=x\n", `#ELEVENLABS_API_KEY=note\nMY_ELEVENLABS_API_KEY=mine\nELEVENLABS_API_KEY_2=x\nELEVENLABS_API_KEY=${KEY}\n`],
    ["A=caf\xe9 \xff\x00\t\n", `A=caf\xe9 \xff\x00\t\nELEVENLABS_API_KEY=${KEY}\n`], // bytes that are no text
    ['PEM="one\ntwo"\n', `PEM="one\ntwo"\nELEVENLABS_API_KEY=${KEY}\n`],
  ]) {
    writeFileSync(file, Buffer.from(was, "latin1"), { mode: 0o644 });
    saveVoiceKey(root, KEY);
    assert.equal(env(), now);
    assert.equal(mode(), "600");
  }
  writeFileSync(file, `A=1\nELEVENLABS_API_KEY=${KEY}\nB=2`);
  dropVoiceKey(root);
  assert.deepEqual([env(), hasVoiceKey(root)], ["A=1\nB=2", false]);
  assert.deepEqual(readdirSync(root).filter((f) => f.startsWith(".env")), [".env"]); // nothing half written left behind
});

test("a value over several lines that holds what looks like the key is left alone, and a linked file stays linked", () => {
  const { root, env } = made(), odd = `NOTE="first\nELEVENLABS_API_KEY=inside\nlast"\n`;
  writeFileSync(join(root, ".env"), odd);
  assert.throws(() => saveVoiceKey(root, KEY), (e: Error) => e instanceof Refused && !e.message.includes(KEY));
  assert.equal(env(), odd);
  rmSync(join(root, ".env"));
  const kept = join(outside(), "keys");
  writeFileSync(kept, "A=1\n");
  symlinkSync(kept, join(root, ".env"));
  saveVoiceKey(root, KEY);
  assert.equal(readFileSync(kept, "utf8"), `A=1\nELEVENLABS_API_KEY=${KEY}\n`);
});

test("a key with a line break or anything else that is not a key is refused, and what was there stays", async () => {
  const { root, env, refused } = made();
  saveVoiceKey(root, KEY);
  const was = env();
  for (const key of [`${OTHER}\nEVIL=1`, `${OTHER}\n`, `${OTHER}\r`, `${OTHER}\u2028`, `\n${OTHER}`]) await refused("key", { key }, /one line/);
  for (const key of ["short", `${OTHER} x`, `"${OTHER}"`, `${OTHER}#`, `${OTHER}\0`, "x".repeat(301), "$(whoami)12345"]) await refused("key", { key }, /look like a key/);
  for (const key of ["", "  ", 5, null, undefined, [OTHER]]) await refused("key", { key }, /Paste the key/);
  assert.equal(env(), was);
});

test("the key is in no page, answer, log or error", async (t) => {
  const said: string[] = [];
  for (const how of ["log", "error", "warn", "info"] as const) t.mock.method(console, how, (...all: unknown[]) => void said.push(all.map((a) => (a instanceof Error ? `${a.message}${a.stack}` : String(a))).join(" ")));
  const { root, memory, ctx, s } = made({ voices: async () => { throw new Error("The list broke"); } });
  mkdirSync(join(root, "topics"));
  const server = appServer(root, () => ctx.now, { memory, runner: ctx.runner, connected: async () => "ready", settings: s });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  try {
    const { port } = server.address() as AddressInfo, at = `http://127.0.0.1:${port}`;
    const get = async (path: string) => (await fetch(at + path)).text(), secret = /name="jauntcut" content="([^"]+)"/.exec(await get("/"))![1];
    const send = async (does: string, body: object) => {
      const r = await fetch(`${at}/do/settings/${does}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Jauntcut": secret, Origin: at }, body: JSON.stringify(body) });
      return `${r.status} ${await r.text()}`;
    };
    const answers = [await send("key", { key: KEY }), await get("/settings"), await send("voices", {}), await send("key", { key: `${KEY}\nA=1` }), await send("key", { key: `${KEY}!` }), await get("/"), await get("/settings/.env"), await get("/.env"), await send("key", { key: OTHER }), await send("size", { to: root }), await get("/settings")];
    assert.equal(answers[0], '200 {"say":"Key saved"}');
    assert.match(answers[2], /^500 .*The list broke/);
    assert.equal(said.length, 1); // the one that was not expected
    assert.equal(voiceKey(root), OTHER);
    assert.match(answers.at(-1)!, /The ElevenLabs key is saved/);
    for (const text of [...answers, ...said, JSON.stringify(memory.choices())]) for (const k of [KEY, OTHER]) assert.ok(!text.includes(k) && !text.includes(k.slice(0, 12)), text.slice(0, 80));
    assert.match(await send("key-off", {}), /^200/);
    assert.match(await get("/settings"), /Save the key/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("the assistant: each of its three states says what to do next", async () => {
  const says = async (assistant: Connected) => (await made({ assistant }).page()).split("<section")[1];
  const missing = await says("missing"), out = await says("signedout"), ready = await says("ready");
  assert.ok(missing.includes(ASSISTANT.installPage) && !missing.includes("settings/signin"));
  assert.ok(out.includes('data-do="settings/signin"') && !out.includes(ASSISTANT.installPage));
  assert.ok(!ready.includes("settings/signin") && !ready.includes(ASSISTANT.installPage) && /is ready/.test(ready));
  for (const part of [missing, out, ready]) assert.ok(part.includes('data-do="settings/check"') && !/type="password"/.test(part)); // its sign-in is its own
  const { does, asked } = made({ assistant: "signedout" });
  await does("signin");
  assert.deepEqual(asked, ["signIn"]);
});

test("the day the paid plan started is never guessed, and has to be a day that was", async () => {
  const { memory, page, does, refused } = made();
  assert.match(await page(), /Not given yet/);
  assert.match(await page(), /name="since" type="date" value=""/);
  for (const since of ["", "yesterday", "2026-02-30", "2026-13-01", "30-12-2026", undefined, 5]) await refused("since", { since }, /Give the day/);
  await refused("since", { since: "2026-12-31" }, /not come yet/);
  assert.equal(memory.choices().paidVoiceSince, undefined);
  await does("since", { since: "2026-12-30" });
  assert.equal(memory.choices().paidVoiceSince, "2026-12-30");
  assert.match(await page(), /You gave 30 December 2026/);
  await does("since-off");
  assert.equal(memory.choices().paidVoiceSince, undefined);
});

test("narrators: English has one, Hindi and Marathi have none until one is chosen, and each keeps its own", async () => {
  const { memory, page, does, refused } = made();
  assert.deepEqual(memory.choices().narrators, { en: { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" } });
  const first = await page();
  assert.match(first, /No narrator is chosen for Hindi/);
  assert.match(first, /No narrator is chosen for Marathi/);
  for (const id of ["", "../v1", "abc", "a b c d e f g", `${ID}/x`, `${ID}?a=1`, "é".repeat(20), undefined, 5]) await refused("narrator", { language: "hi", name: "Asha", id }, /voice ID/);
  await refused("narrator", { language: "hi", name: " ", id: ID }, /name first/);
  await refused("narrator", { language: "hi", name: "x".repeat(81), id: ID }, /too long/);
  for (const language of ["fr", "__proto__", "EN"]) await refused("narrator", { language, name: "Asha", id: ID }, /language/);
  assert.deepEqual(Object.keys(memory.choices().narrators), ["en"]);
  await does("narrator", { language: "hi", name: "<i>Asha</i>", id: ID });
  await does("narrator", { language: "mr", name: "Ila", id: `${ID}2` });
  assert.deepEqual(memory.choices().narrators, { en: { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" }, hi: { id: ID, name: "<i>Asha</i>" }, mr: { id: `${ID}2`, name: "Ila" } });
  assert.doesNotMatch(await page(), /<i>Asha/);
  await does("narrator-off", { language: "hi" });
  assert.deepEqual(Object.keys(memory.choices().narrators).sort(), ["en", "mr"]);
  await refused("narrator-off", { language: "en" }, /always has a narrator/);
});

test("voices are listed only when asked for, and only their own site's samples are played", async () => {
  const { root, ctx, s, page, does, refused, asked } = made();
  await refused("voices", {}, /Save the ElevenLabs key/);
  saveVoiceKey(root, KEY);
  assert.match(await page(), /Show the voices of my account/);
  assert.deepEqual(asked, []); // looking at the page asks nobody
  assert.equal(await s.sample(ctx, "en", ID), undefined); // not listed yet
  await does("voices");
  const html = await page();
  assert.doesNotMatch(html, /<b>Asha|evil\.example|api\.elevenlabs/);
  assert.match(html, /&lt;b&gt;Asha/);
  assert.match(html, new RegExp(`src="/settings/sample/hi/${ID}"`));
  assert.doesNotMatch(html, /sample\/en\/faraway/);
  await s.sample(ctx, "hi", ID);
  await s.sample(ctx, "mr", ID);
  assert.deepEqual(asked, ["voices", "https://api.elevenlabs.io/hi.mp3", "https://api.elevenlabs.io/a.mp3"]);
  await assert.rejects(s.sample(ctx, "en", "faraway1234567890abc"), /own site/);
  for (const [l, id] of [["fr", ID], ["any", ID], ["hi", "none"]]) assert.equal(await s.sample(ctx, l, id), undefined);
  assert.equal(asked.length, 3);
});

test("a sample is handed on through this screen, in parts, and never as a page", async () => {
  for (const [type, status] of [["audio/mpeg", 206], ["text/html", 404]] as const) {
    const { root, ctx, memory, s, does } = made({ sample: async () => ({ data: Buffer.from("0123456789"), type }) });
    saveVoiceKey(root, KEY);
    await does("voices");
    const server = appServer(root, () => ctx.now, { memory, runner: ctx.runner, connected: async () => "ready", settings: s });
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    const { port } = server.address() as AddressInfo;
    const got = await new Promise<{ status?: number; body: string }>((ok, no) => request({ port, host: "127.0.0.1", path: `/settings/sample/en/${ID}`, headers: { range: "bytes=2-4", connection: "close" } }, (r) => {
      let body = "";
      r.on("data", (d) => (body += d)).on("end", () => ok({ status: r.statusCode, body }));
    }).on("error", no).end());
    server.close();
    assert.equal(got.status, status, type);
    if (status === 206) assert.equal(got.body, "234");
  }
});

test("only the voice service's own host names count as its own", async () => {
  for (const url of ["https://elevenlabs.io/a.mp3", "https://api.elevenlabs.io/a.mp3", "https://api.us.elevenlabs.io/a.mp3"]) assert.ok(isTheirs(url), url);
  const far = ["http://api.elevenlabs.io/a.mp3", "https://evilelevenlabs.io/a", "https://elevenlabs.io.evil.example/a", "https://api.elevenlabs.io@evil.example/a", "https://user:x@api.elevenlabs.io/a", "https://api.elevenlabs.io:8443/a", "https://127.0.0.1/a", "http://localhost:4321/", "file:///etc/passwd", "data:audio/mpeg,x", "/a.mp3", ""];
  for (const url of far) {
    assert.ok(!isTheirs(url), url);
    await assert.rejects(SERVICES.sample(url), /own site/, url); // refused before anything is asked
  }
});

test("the voice service: what it is asked, and answers that are not what they should be", async (t) => {
  const asked: { url: string; init: RequestInit }[] = [];
  let answer = async () => new Response(JSON.stringify({ voices: [{ voice_id: ID, name: "Asha" }] }));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => (asked.push({ url, init }), answer()));
  assert.deepEqual((await SERVICES.voices(KEY)).map((v) => v.name), ["Asha"]);
  assert.deepEqual([asked[0].url, (asked[0].init.headers as Record<string, string>)["xi-api-key"], asked[0].init.redirect], ["https://api.elevenlabs.io/v1/voices", KEY, "error"]);
  for (const [status, why] of [[401, /does not accept this key/], [500, /could not list the voices \(500\)/]] as const) {
    answer = async () => new Response(KEY, { status });
    await assert.rejects(SERVICES.voices(KEY), (e: Error) => why.test(e.message) && !e.message.includes(KEY));
  }
  answer = async () => { throw new Error(`getaddrinfo ${KEY}`); };
  await assert.rejects(SERVICES.voices(KEY), (e: Error) => /could not be reached/.test(e.message) && !e.message.includes(KEY));
  answer = async () => new Response("<html>");
  await assert.rejects(SERVICES.voices(KEY), /not a list of voices/);
  await assert.rejects(SERVICES.sample("https://api.elevenlabs.io/a.mp3"), /no sample/); // a page, not a sound
  assert.equal((asked.at(-1)!.init.headers as Record<string, string>)["xi-api-key"], undefined); // the key goes only where it is needed
  answer = async () => new Response("sound", { headers: { "content-type": "audio/mpeg; x=1" } });
  assert.deepEqual(await SERVICES.sample("https://api.elevenlabs.io/a.mp3"), { data: Buffer.from("sound"), type: "audio/mpeg" });

  for (const odd of [null, [], {}, { voices: "x" }]) assert.throws(() => voicesIn(odd), Refused);
  assert.deepEqual(voicesIn({ voices: [null, 5, {}, { voice_id: "../x", name: "A" }, { voice_id: ID }, { voice_id: ID, name: "Asha", labels: null, preview_url: 5, verified_languages: [null, { language: "xx", preview_url: "x" }, { language: "mr" }] }] }), [{ id: ID, name: "Asha", about: "", samples: {} }]);
});

test("what a new post starts with", async () => {
  const { memory, does, refused } = made();
  await does("start", { language: "mr", look: "photos" });
  assert.deepEqual([memory.choices().language, memory.choices().look], ["mr", "photos"]);
  await refused("start", { language: "fr", look: "drawn" }, /language/);
  await refused("start", { language: "hi", look: "both" }, /Choose drawn or real photos/);
  assert.deepEqual([memory.choices().language, memory.choices().look], ["mr", "photos"]);
});

test("who the ideas are for: what the commands accept, and their own words for what they don't", async () => {
  const { memory, page, does, refused } = made(), all = { for: "India, UK", about: "Japan", kinds: ["what if", "facts"], languages: ["English", "Marathi"] };
  await does("ideas", all);
  assert.deepEqual(memory.choices().ideas, { for: ["IN", "GB"], about: ["JP"], kinds: ["whatif", "fact"], languages: ["en", "mr"] });
  const html = await page();
  assert.match(html, /name="for" type="text" value="India, UK"/);
  assert.equal(html.match(/name="kinds"[^>]* checked/g)!.length, 2);
  for (const [change, why] of [[{ for: "Narnia" }, /^Not a country I know: "Narnia"/], [{ for: "" }, /^Name at least one country/], [{ about: "Japan, Narnia" }, /Narnia/], [{ kinds: [] }, /^Name at least one kind/], [{ kinds: ["gossip"] }, /^Not a kind of idea: "gossip"/], [{ kinds: "facts" }, /at least one kind/], [{ languages: [] }, /at least one language/], [{ languages: ["French"] }, /French/], [{ for: 5 }, /at least one country/]] as [object, RegExp][])
    await refused("ideas", { ...all, ...change }, why);
  assert.deepEqual(memory.choices().ideas.for, ["IN", "GB"]);
  await does("ideas", { ...all, about: " Anywhere ", kinds: [...KINDS] });
  assert.deepEqual(memory.choices().ideas, { for: ["IN", "GB"], about: [], languages: ["en", "mr"] }); // all kinds: also those added later
  assert.match(await page(), /value="anywhere"/);
});

test("preferences are added, changed and deleted, and never twice", async () => {
  const { memory, page, does, refused } = made(), all = () => memory.preferences().map((p) => p.text);
  await does("preference-new", { text: "  Shorter\nopening   lines " });
  await does("preference-new", { text: "<script>x</script>" });
  assert.deepEqual(all(), ["Shorter opening lines", "<script>x</script>"]);
  assert.doesNotMatch(await page(), /<script>/);
  const [one, two] = memory.preferences();
  await refused("preference-new", { text: "Shorter opening lines" }, /already/);
  await refused("preference", { id: two.id, text: "Shorter opening lines" }, /already/);
  await refused("preference-new", { text: " " }, /first/);
  await refused("preference-new", { text: "x".repeat(301) }, /too long/);
  await refused("preference", { id: 99, text: "x" }, /isn’t there/);
  await refused("preference-off", { id: 99 }, /isn’t there/);
  await does("preference", { id: one.id, text: one.text }); // the same words are no second one
  await does("preference", { id: String(one.id), text: "छोटी शुरुआत" });
  await does("preference-off", { id: two.id });
  assert.deepEqual(all(), ["छोटी शुरुआत"]);
});

test("a back up shows its size first, and goes only to a folder that is there and outside Jauntcut's own", async () => {
  const { root, page, does, refused, asked } = made(), to = outside(), next = outside();
  mkdirSync(join(root, "topics"));
  await refused("size", { to: "" }, /which folder/);
  await refused("size", { to: "Documents" }, /whole way/);
  await refused("size", { to: join(to, "none") }, /no such folder/);
  for (const inside of [root, join(root, "topics"), `${to}/../${root.split("/").at(-1)}`]) await refused("size", { to: inside }, /outside Jauntcut/);
  await refused("backup", { to }, /size first/);
  assert.doesNotMatch(await page(), /settings\/backup"/);
  assert.deepEqual(asked, []);
  await does("size", { to: ` ${to} ` });
  const html = await page();
  assert.match(html, /<b>2\.3 GB<\/b> goes to/);
  assert.match(html, /data-do="settings\/backup"/);
  await refused("backup", { to: next }, /size first/); // that was the size for another
  await does("backup", { to });
  assert.deepEqual(asked, ["size", `copy true ${to}`]);
  assert.match(await page(), /jauntcut-copy.*Left out:<br>topics\/tide\/&lt;b&gt;\.env/); // what is not in it is said
  await refused("backup", { to }, /size first/);
  await does("size", { to: "~" });
  assert.match(await page(), new RegExp(`goes to <b>${homedir()}</b>`));
});
