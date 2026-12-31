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
import { FIRST_VOICES } from "./first-voices";
import { KIND_GROUPS, KINDS, nameOfKind } from "./kinds";
import { AWAY, type Plan } from "./voice-plan";
import { SERVICES, type Services, settingsWith } from "./wizard/settings";
import { isTheirs, libraryIn, voicesIn } from "./wizard/voice-list";
import { setUp } from "./wizard/testing";
import { type Body, type Connected, Refused } from "./wizard/types";

const KEY = "sk_0123456789abcdef0123456789abcdef", OTHER = "sk_fedcba9876543210fedcba9876543210", ID = "abcDEF1234567890wxyz";
const roots: string[] = [];
after(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })));
const outside = () => {
  const to = mkdtempSync(join(tmpdir(), "copies-"));
  roots.push(to);
  return to;
};
const PAID: Plan = { tier: "creator", status: "active" };
const made = ({ assistant = "ready" as Connected, ...services }: Partial<Services> & { assistant?: Connected } = {}) => {
  const w = setUp({ assistant }), asked: string[] = [];
  const s = settingsWith({
    voices: async () => (asked.push("voices"), voicesIn({ voices: [
      { voice_id: ID, name: "<b>Asha</b>", labels: { gender: "female", accent: "Indian" }, preview_url: "https://api.elevenlabs.io/a.mp3", verified_languages: [{ language: "hi", preview_url: "https://api.elevenlabs.io/hi.mp3" }] },
      { voice_id: "faraway1234567890abc", name: "Far", preview_url: "https://evil.example/a.mp3" },
    ] })),
    library: async (_key, { language, search, page }) => (asked.push(`library ${language} ${page} ${search}`), page
      ? { voices: [{ id: "ravi1234567890abcdef", name: "Ravi", about: "", samples: {} }, { id: "mina1234567890abcdef", name: "Mina", about: "", samples: {} }], more: false }
      : { voices: search === "Talia" ? [] : [{ id: "ravi1234567890abcdef", name: "Ravi", about: "male", samples: { any: "https://api.elevenlabs.io/ravi.mp3" } }], more: true }),
    sample: async (url) => (asked.push(url), { data: Buffer.from("sound"), type: "audio/mpeg" }),
    plan: async () => (asked.push("plan"), PAID), signIn: async () => void asked.push("signIn"), sizeOf: async () => (asked.push("size"), 2_345_000_000),
    copy: async (_m, root, to) => (asked.push(`copy ${root === w.root} ${to}`), { dir: join(to, "jauntcut-copy"), copied: [], bytes: 2_345_000_000, left: ["topics/tide/<b>.env</b>: it can hold keys"] }), ...services,
  });
  const does = (name: string, body: Body = {}) => s.actions[name](w.ctx, body);
  const refused = (name: string, body: Body, why: RegExp) => assert.rejects(does(name, body), (e: Error) => e instanceof Refused && why.test(e.message) && !e.message.includes(KEY), `${name} ${JSON.stringify(body)}`);
  const page = async (part = "", more: Record<string, string> = {}) => (await s.page(w.ctx, { query: new URLSearchParams({ ...(part ? { part } : {}), ...more }) })).body;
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
  const why = (f: () => void) => { try { f(); } catch (e) { return (e as Error).message; } return ""; };
  // Whoever would repair the file for you has to read it, and other keys can be in it.
  assert.match(why(() => saveVoiceKey(root, KEY)), /^The key can’t be saved from here.* Open \.env .*write the key there yourself, on a line of its own: ELEVENLABS_API_KEY=your key$/);
  assert.match(why(() => dropVoiceKey(root)), /^The key can’t be removed from here.* Open \.env .*delete the line with your key yourself$/);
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
    const answers = [await send("key", { key: KEY }), await get("/settings?part=elevenlabs"), await send("voices", { language: "en" }), await send("key", { key: `${KEY}\nA=1` }), await send("key", { key: `${KEY}!` }), await get("/"), await get("/settings/.env"), await get("/.env"), await send("key", { key: OTHER }), await send("size", { to: root }), await get("/settings?part=elevenlabs")];
    assert.equal(answers[0], '200 {"say":"Key saved. Your plan is paid: Creator, active"}');
    assert.match(answers[2], /^500 .*The list broke/);
    assert.equal(said.length, 1); // the one that was not expected
    assert.equal(voiceKey(root), OTHER);
    assert.match(answers.at(-1)!, /Key saved/);
    assert.match(answers[1], /Key saved/);
    for (const text of [...answers, ...said, JSON.stringify(memory.choices())]) for (const k of [KEY, OTHER]) assert.ok(!text.includes(k) && !text.includes(k.slice(0, 12)), text.slice(0, 80));
    assert.match(await send("key-off", {}), /^200/);
    assert.match(await get("/settings?part=elevenlabs"), /Save the key/);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("one part at a time, each at its own address, with the menu of all beside it", async () => {
  const { page, memory, root } = made(), parts = ["assistant", "elevenlabs", "voices", "new", "ideas", "rules", "backup"];
  const menu = (html: string) => /<nav class="smenu" aria-label="Settings">.*?<\/nav>/s.exec(html)![0];
  for (const part of parts) {
    const html = await page(part);
    assert.deepEqual([...html.matchAll(/<section class="setting" id="part-(\w+)"/g)].map((m) => m[1]), [part]);
    assert.deepEqual([...menu(html).matchAll(/href="\/settings\?part=(\w+)"( aria-current="page")?/g)].map((m) => m[1] + (m[2] ? "*" : "")), parts.map((p) => (p === part ? `${p}*` : p)));
    assert.equal(html.match(/<h1>/g)!.length, 1);
  }
  for (const odd of ["", "none", "__proto__", "<b>"]) assert.match(await page(odd), /id="part-assistant"/);
  const said = async () => [...menu(await page()).matchAll(/<small>([^<]*)<\/small>/g)].map((m) => m[1]);
  assert.deepEqual(await said(), ["Connected", "No key"]);
  saveVoiceKey(root, KEY);
  memory.addPreference("One");
  memory.addPreference("Two");
  assert.deepEqual(await said(), ["Connected", "Key saved", "2"]);
});

test("the assistant: each of its three states says what to do next", async () => {
  const says = async (assistant: Connected) => (await made({ assistant }).page()).split("<section")[1];
  const missing = await says("missing"), out = await says("signedout"), ready = await says("ready");
  assert.ok(missing.includes(ASSISTANT.installPage) && !missing.includes("settings/signin"));
  assert.ok(out.includes('data-do="settings/signin"') && !out.includes(ASSISTANT.installPage));
  assert.ok(!ready.includes("settings/signin") && !ready.includes(ASSISTANT.installPage) && /Connected/.test(ready));
  for (const part of [missing, out]) assert.ok(!/>Connected</.test(part));
  for (const part of [missing, out, ready]) assert.ok(part.includes('data-do="settings/check"') && !/type="password"/.test(part)); // its sign-in is its own
  const { does, asked } = made({ assistant: "signedout" });
  await does("signin");
  assert.deepEqual(asked, ["signIn"]);
});

test("the plan is read when a key is saved and when asked, and no date is typed", async () => {
  let plan: Plan = PAID;
  const { memory, page, does, refused, root, ctx } = made({ plan: async (key) => { assert.equal(key, voiceKey(root)); return plan; } }), here = () => page("elevenlabs"), choices = () => memory.choices(), menu = async () => /ElevenLabs<\/span><small>([^<]*)/.exec(await here())?.[1];
  await refused("plan", {}, /^Save your ElevenLabs key first$/);
  assert.doesNotMatch(await here(), /Check the plan/); // no key, no plan
  assert.deepEqual(await does("key", { key: KEY }), { say: "Key saved. Your plan is paid: Creator, active" });
  assert.deepEqual([choices().voicePlan, choices().paidVoiceSince], [{ ...PAID, day: "2026-12-30" }, "2026-12-30"]);
  assert.match(await here(), /<h3>Creator, active<\/h3><p class="soft">Checked on 30 December 2026\./);
  assert.doesNotMatch(await here(), /type="date"|settings\/paid|since/);
  assert.equal(await menu(), "Connected");

  plan = { tier: "free", status: "free" };
  assert.deepEqual(await does("plan"), { say: "Your plan is not a paid one: Free" });
  assert.match(await here(), /<h3>Free<\/h3><p class="soft">This is not a paid plan, so Jauntcut makes no recordings with it\./);
  assert.match(await here(), /A recording made before that can’t be used, also not later\./);
  assert.doesNotMatch(await here(), /settings\/paid/); // where they say it is free, nobody can say otherwise
  await refused("paid", { paid: true }, /./);
  assert.equal(await menu(), "Free plan");

  plan = { tier: "<b>gold</b>", status: "active" };
  await does("plan");
  assert.doesNotMatch(await here(), /<b>gold|<b><b>/i);
  plan = { tier: "", status: "" };
  assert.deepEqual(await does("plan"), { say: "ElevenLabs does not say whether your plan is paid" });
  assert.match(await here(), /ElevenLabs did not say which plan you have\. The key may not be allowed to read your account\./);
  assert.match(await here(), /<b>I have a paid ElevenLabs plan<\/b><small>Jauntcut asks you because ElevenLabs did not tell\./);
  assert.equal(await menu(), "Check plan");
  for (const paid of [undefined, "true", 1]) await refused("paid", { paid }, /^Something is missing/);
  assert.deepEqual(await does("paid", { paid: true }), { say: "Saved for today, 30 December 2026" });
  assert.equal(choices().voicePlan!.said, "2026-12-30");
  assert.match(await here(), /class="sw" checked[^>]*data-switch="settings\/paid"/);
  assert.match(await here(), /You said so on 30 December 2026\. Before a recording on another day you are asked again\./);
  await does("paid", { paid: false });
  assert.equal(choices().voicePlan!.said, undefined);
  assert.equal(ctx.memory, memory);
});

test("what is kept of the plan and makes no sense breaks no page, and counts for nothing", async () => {
  for (const odd of [null, 5, "creator", {}, { tier: 5, status: null, day: "2026-12-30" }, { tier: "creator", status: "active", day: "soon" }]) {
    const { memory, page, root } = made();
    saveVoiceKey(root, KEY);
    memory.choose({ voicePlan: odd as never, voicePaid: odd as never });
    assert.match(await page("elevenlabs"), /Jauntcut has not looked at your plan yet\./);
    assert.match(await page(), /ElevenLabs<\/span><small>Key saved</);
  }
});

test("a key is saved also when its plan can't be read, and another key begins with no plan", async () => {
  let away = false;
  const { memory, does, refused, root, page } = made({ plan: async () => { if (away) throw new Refused("ElevenLabs could not be reached. Is this Mac online?"); return PAID; } });
  await does("key", { key: KEY });
  away = true;
  await refused("plan", {}, /could not be reached/);
  assert.equal(memory.choices().voicePlan!.tier, "creator"); // what was seen stays seen
  assert.deepEqual(await does("key", { key: KEY }), { say: "Key saved. ElevenLabs could not be reached. Is this Mac online?" });
  assert.equal(memory.choices().voicePlan!.tier, "creator"); // the same key
  await does("key", { key: OTHER });
  assert.deepEqual([voiceKey(root), memory.choices().voicePlan], [OTHER, undefined]);
  assert.match(await page("elevenlabs"), /Jauntcut has not looked at your plan yet\./);
  away = false;
  await does("plan");
  await does("key-off");
  assert.equal(memory.choices().voicePlan, undefined);
  await refused("paid", { paid: true }, /^Save your ElevenLabs key first$/);
  const broken = made({ plan: async () => { throw new Error("odd"); } });
  await assert.rejects(broken.does("key", { key: KEY }), /odd/); // what nobody expected is not said as if all was well
});

const boxOf = (html: string, l: string) => new RegExp(`<section class="speaks[^"]*" id="voice-${l}">(.*?)</section>`, "s").exec(html)![1];

test("voices: every language starts with one, keeps its own, and can go back to the first", async () => {
  const { memory, page, does, refused } = made(), FIRST = Object.fromEntries(Object.entries(FIRST_VOICES).map(([l, { id, name }]) => [l, { id, name }]));
  assert.deepEqual([memory.choices().narrators, Object.keys(FIRST)], [FIRST, ["en", "hi", "mr"]]);
  const first = await page("voices");
  for (const [l, name] of [["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"]] as const) {
    assert.match(boxOf(first, l), new RegExp(`<h3>${name}</h3><p class="who">${FIRST_VOICES[l].name}</p><p class="soft">${FIRST_VOICES[l].about}</p>`));
    assert.match(boxOf(first, l), new RegExp(`href="/settings\\?part=voices&amp;language=${l}#voice-${l}"[^>]*aria-label="Change voice: ${name}"`));
  }
  assert.doesNotMatch(first, /No voice|no voice|data-panel|settings\/narrator-off|Use for/); // all three at once, with nothing to choose first
  for (const id of ["", "../v1", "abc", "a b c d e f g", `${ID}/x`, `${ID}?a=1`, "é".repeat(20), undefined, 5]) await refused("narrator", { language: "hi", name: "Asha", id }, /^This is not a voice ID\. A voice ID has about 20 letters and numbers$/);
  await refused("narrator", { language: "hi", name: " ", id: ID }, /^Enter a name for the voice first$/);
  await refused("narrator", { language: "hi", name: "x".repeat(81), id: ID }, /^Use 80 characters or fewer$/);
  for (const language of ["fr", "__proto__", "EN"]) await refused("narrator", { language, name: "Asha", id: ID }, /language/);
  for (const language of [undefined, ""]) await refused("narrator", { language, name: "Asha", id: ID }, /^Choose the language this voice will speak$/);
  assert.deepEqual(memory.choices().narrators, FIRST);
  assert.deepEqual(await does("narrator", { language: "hi", name: "<i>Asha</i>", id: ID }), { say: "<i>Asha</i> is now the voice for Hindi", go: "/settings?part=voices" });
  await does("narrator", { language: "mr", name: "Ila", id: `${ID}2` });
  assert.deepEqual(memory.choices().narrators, { ...FIRST, hi: { id: ID, name: "<i>Asha</i>" }, mr: { id: `${ID}2`, name: "Ila" } });
  assert.doesNotMatch(await page("voices"), /<i>Asha/);
  assert.match(boxOf(await page("voices", { language: "hi" }), "hi"), /settings\/narrator-off.*<span>Go back to Pratham<\/span>/s);
  await does("narrator-off", { language: "hi" });
  assert.deepEqual(memory.choices().narrators, { ...FIRST, mr: { id: `${ID}2`, name: "Ila" } });
  assert.doesNotMatch(boxOf(await page("voices", { language: "hi" }), "hi"), /narrator-off/);
});

test("a voice is added with its ID in one place, for the language that is chosen there", async () => {
  const { page } = made(), html = await page("voices"), form = /<section class="by-id">(.*?)<\/section>/s.exec(html)![1];
  assert.equal(html.match(/name="id"/g)!.length, 1);
  assert.deepEqual([...form.matchAll(/name="language" value="(\w+)"( checked)?/g)].map((m) => [m[1], !!m[2]]), [["en", false], ["hi", false], ["mr", false]], "nobody replaces a voice without having said which");
  assert.match(form, /<span>Add and use voice<\/span>/);
  assert.match(form, /<h4>Where do I find a voice ID\?<\/h4><ol class="steps"><li>Open My Voices in ElevenLabs\.<\/li><li>Press the three dots \(More actions\) at the voice you want\.<\/li><li>Press <b>Copy voice ID<\/b>\.<\/li><li>Come back and paste it here/);
  assert.match(form, /<a class="b q" href="https:\/\/elevenlabs\.io\/app\/voice-lab" target="_blank" rel="noreferrer">.*?Open My Voices/);
  assert.match(form, /Only for you, so you know the voice in Jauntcut\. For example Asha\./);
  assert.match(form, /The code ElevenLabs gives each voice\. About 20 letters and numbers, for example <span class="code">21m00Tcm4TlvDq8ikWAM</);
  for (const language of ["fr", "", "__proto__"]) assert.doesNotMatch(await page("voices", { language }), /class="speaks open"/);
  assert.match(await page("elevenlabs"), /href="https:\/\/elevenlabs\.io\/app\/developers\/api-keys"[^>]*>.*?Get your API key/);
});

test("voices are listed only when asked for, and only their own site's samples are played", async () => {
  const { root, ctx, s, page, does, refused, asked } = made(), hindi = async () => boxOf(await page("voices", { language: "hi" }), "hi");
  await refused("voices", { language: "hi" }, /^Save your ElevenLabs key first$/);
  await refused("library", { language: "hi" }, /^Save your ElevenLabs key first$/);
  assert.match(await hindi(), /href="\/settings\?part=elevenlabs".*href="https:\/\/elevenlabs\.io\/app\/voice-library"/s);
  saveVoiceKey(root, KEY);
  assert.match(await hindi(), /<span>Show Hindi voices<\/span>/);
  assert.deepEqual(asked, []); // looking at the page asks nobody
  assert.equal(await s.sample(ctx, "en", ID), undefined); // not listed yet
  await does("voices", { language: "hi" });
  assert.deepEqual(asked, ["voices", "library hi 0 "]);
  const html = await hindi();
  assert.doesNotMatch(html, /<b>Asha|evil\.example|api\.elevenlabs/);
  assert.match(html, /In your account.*&lt;b&gt;Asha.*In ElevenLabs’ Voice Library.*Ravi/s);
  assert.match(html, new RegExp(`src="/settings/sample/hi/${ID}"`));
  assert.doesNotMatch(html, /sample\/hi\/faraway/);
  assert.equal(html.match(/>Use this voice</g)!.length, 3);
  await s.sample(ctx, "hi", ID);
  await s.sample(ctx, "mr", ID);
  assert.deepEqual(asked.slice(2), ["https://api.elevenlabs.io/hi.mp3", "https://api.elevenlabs.io/a.mp3"]);
  await assert.rejects(s.sample(ctx, "en", "faraway1234567890abc"), /own site/);
  for (const [l, id] of [["fr", ID], ["any", ID], ["hi", "none"]]) assert.equal(await s.sample(ctx, l, id), undefined);
  assert.equal(asked.length, 4);
});

test("the library is searched, more of it is added below, and a voice is never there twice", async () => {
  const { root, page, does, asked } = made(), names = async () => [...boxOf(await page("voices", { language: "hi" }), "hi").matchAll(/<b>(Ravi|Mina|Tara)[^<]*<\/b>/g)].map((m) => m[1]);
  saveVoiceKey(root, KEY);
  await does("voices", { language: "hi" });
  assert.deepEqual(await names(), ["Ravi"]);
  assert.match(await page("voices", { language: "hi" }), /<span>Show more voices<\/span>/);
  await does("library", { language: "hi", more: true });
  assert.deepEqual(await names(), ["Ravi", "Mina"]);
  assert.doesNotMatch(await page("voices", { language: "hi" }), /<span>Show more voices<\/span>/);
  await does("library", { language: "hi", search: "  calm   teacher " });
  assert.match(await page("voices", { language: "hi" }), /name="search"[^>]* value="calm teacher"/);
  assert.deepEqual(asked, ["voices", "library hi 0 ", "library hi 1 ", "library hi 0 calm teacher"]);
  assert.doesNotMatch(boxOf(await page("voices", { language: "mr" }), "mr"), /Ravi/); // each language its own
});

test("each language is asked for by itself, the lists can be asked for again, and a page of dear voices only is no end", async () => {
  let mine: object[] = [], dear = false, broken = true;
  const { root, page, does, refused, s, ctx, memory } = made({ voices: async () => voicesIn({ voices: mine }), library: async (_key, { language }) => { if (broken) throw new Refused("ElevenLabs could not list the voices (500). Try again later"); return dear ? { voices: [], more: true } : { voices: [{ id: `${language}voice12345678`, name: `One for ${language}`, about: "", samples: {} }], more: false }; } });
  const box = async (l: string) => boxOf(await page("voices", { language: l }), l);
  saveVoiceKey(root, KEY);
  await refused("voices", { language: "hi" }, /could not list the voices/);
  assert.match(await box("hi"), /In your account.*In ElevenLabs’ Voice Library.*Show Hindi voices/s, "the library did not answer, and can be asked again");
  broken = false;
  await does("voices", { language: "hi" });
  assert.match(await box("hi"), /One for hi/);
  for (const [l, name] of [["en", "English"], ["mr", "Marathi"]]) assert.match(await box(l), new RegExp(`Show ${name} voices`), "nobody has to guess that an empty search shows them");
  assert.match(await box("hi"), /has no voices yet\./);
  mine = [{ voice_id: ID, name: "Asha" }];
  assert.match(await box("hi"), /data-do="settings\/voices"[^>]*aria-label="Refresh: your ElevenLabs account"/);
  await does("voices", { language: "hi" });
  assert.match(await box("hi"), /<b>Asha<\/b>/);
  dear = true;
  await does("library", { language: "hi", search: "x" });
  assert.match(await box("hi"), /The voices found so far cost extra credits\..*Show more voices/s);
  assert.equal(await s.sample(ctx, "en", memory.choices().narrators.en.id), undefined);
});

test("Sarah, whom ElevenLabs has ended, is nobody's choice any more, and can't be chosen again", async () => {
  const { memory, refused } = made(), SARAH = { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah" };
  memory.choose({ narrators: { en: SARAH, hi: { id: ID, name: "Asha" } } }); // as the version before kept it
  assert.deepEqual([memory.choices().narrators.en.name, memory.choices().narrators.hi.name], ["Talia", "Asha"]);
  await refused("narrator", { language: "en", ...SARAH }, /^ElevenLabs ended this voice on 31 December 2026\. Choose another one$/);
});

test("being offline takes no sample away", async () => {
  let away = true;
  const { ctx, s, page } = made({ sample: async () => { if (away) throw new Refused(AWAY); return { data: Buffer.from("x"), type: "audio/mpeg" }; } }), { id } = FIRST_VOICES.hi;
  await assert.rejects(s.sample(ctx, "hi", id), /could not be reached/);
  assert.match(boxOf(await page("voices"), "hi"), /<audio/);
  away = false;
  assert.ok(await s.sample(ctx, "hi", id));
});

test("the voice in use can be heard before any list was asked for, the first ones also without a key", async () => {
  const { root, ctx, s, does, page, asked } = made(), bare = await page("voices");
  for (const l of ["hi", "mr"] as const) {
    assert.match(boxOf(bare, l), new RegExp(`src="/settings/sample/${l}/${FIRST_VOICES[l].id}"`));
    assert.ok(await s.sample(ctx, l, FIRST_VOICES[l].id));
  }
  assert.deepEqual(asked.splice(0), [FIRST_VOICES.hi.sample, FIRST_VOICES.mr.sample]);
  assert.doesNotMatch(boxOf(bare, "en"), /<audio/);
  assert.match(boxOf(bare, "en"), new RegExp(`href="https://elevenlabs\\.io/app/voice-library\\?voiceId=${FIRST_VOICES.en.id}"[^>]*>.*Listen on ElevenLabs`, "s"));
  await does("narrator", { language: "hi", name: "Asha", id: ID });
  assert.doesNotMatch(boxOf(await page("voices"), "hi"), /<audio/); // no key, and nothing known of it
  assert.equal(await s.sample(ctx, "hi", ID), undefined);
  assert.deepEqual(asked, []);
  saveVoiceKey(root, KEY);
  assert.match(boxOf(await page("voices"), "hi"), new RegExp(`src="/settings/sample/hi/${ID}"`));
  assert.ok(await s.sample(ctx, "hi", ID));
  assert.deepEqual(asked.splice(0), ["voices", "https://api.elevenlabs.io/hi.mp3"]);
  // Not in the account: it is looked for in the library by its name, and what is not there either is said once.
  assert.match(boxOf(await page("voices"), "en"), /<audio/);
  assert.equal(await s.sample(ctx, "en", FIRST_VOICES.en.id), undefined);
  assert.deepEqual(asked, [`library en 0 ${FIRST_VOICES.en.name}`]);
  assert.match(boxOf(await page("voices"), "en"), /Jauntcut found no sample of this voice\./);
});

test("a kept sample that is gone is asked for anew with a key, and without one leads to ElevenLabs", async () => {
  const { root, ctx, s, page } = made({ sample: async (url) => { if (url === FIRST_VOICES.hi.sample) throw new Refused("gone"); return { data: Buffer.from("new"), type: "audio/mpeg" }; }, library: async () => ({ voices: [{ id: FIRST_VOICES.hi.id, name: "Pratham", about: "", samples: { hi: "https://api.elevenlabs.io/new.mp3" } }], more: false }) });
  await assert.rejects(s.sample(ctx, "hi", FIRST_VOICES.hi.id), /gone/);
  assert.match(boxOf(await page("voices"), "hi"), /Listen on ElevenLabs/);
  saveVoiceKey(root, KEY);
  assert.equal((await s.sample(ctx, "hi", FIRST_VOICES.hi.id))!.data.toString(), "new");
  assert.match(boxOf(await page("voices"), "hi"), /<audio/);
});

test("a sample is handed on through this screen, in parts, and never as a page", async () => {
  for (const [type, status] of [["audio/mpeg", 206], ["text/html", 404]] as const) {
    const { root, ctx, memory, s, does } = made({ sample: async () => ({ data: Buffer.from("0123456789"), type }) });
    saveVoiceKey(root, KEY);
    await does("voices", { language: "en" });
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
  for (const url of ["https://elevenlabs.io/a.mp3", "https://api.elevenlabs.io/a.mp3", "https://api.us.elevenlabs.io/a.mp3", "https://storage.googleapis.com/eleven-public-prod/a/b.mp3", FIRST_VOICES.hi.sample!, FIRST_VOICES.mr.sample!]) assert.ok(isTheirs(url), url);
  const far = ["http://api.elevenlabs.io/a.mp3", "https://evilelevenlabs.io/a", "https://elevenlabs.io.evil.example/a", "https://api.elevenlabs.io@evil.example/a", "https://user:x@api.elevenlabs.io/a", "https://api.elevenlabs.io:8443/a", "https://storage.googleapis.com/another/a.mp3", "https://storage.googleapis.com/eleven-public-prod-2/a.mp3", "https://storage.googleapis.com/eleven-public-prod/../another/a.mp3", "https://storage.googleapis.com/eleven-public-prod/%2e%2e/another/a.mp3", "http://storage.googleapis.com/eleven-public-prod/a.mp3", "https://127.0.0.1/a", "http://localhost:4321/", "file:///etc/passwd", "data:audio/mpeg,x", "/a.mp3", ""];
  for (const url of far) {
    assert.ok(!isTheirs(url), url);
    await assert.rejects(SERVICES.sample(url), /own site/, url); // refused before anything is asked
  }
});

test("the library: what it is asked, what is taken from its answer, and that voices with a price of their own are left out", async (t) => {
  const asked: string[] = [], v = (more: object) => ({ voice_id: ID, name: "Asha", gender: "female", age: "young", accent: "standard", descriptive: "calm", use_case: "informative_educational", language: "hi", preview_url: "https://api.elevenlabs.io/a.mp3", rate: 1, fiat_rate: null, verified_languages: [{ language: "hi", preview_url: "https://api.elevenlabs.io/hi.mp3" }], ...more });
  let answer: unknown = { voices: [v({}), v({ voice_id: "dear1234567890abcdef", rate: 2 }), v({ voice_id: "fiat1234567890abcdef", fiat_rate: 0.1 }), v({ voice_id: "../x" }), null], has_more: true };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => (asked.push(url), assert.equal(init.redirect, "error"), new Response(JSON.stringify(answer))));
  assert.deepEqual(await SERVICES.library(KEY, { language: "hi", search: "calm & kind", page: 2 }), { voices: [{ id: ID, name: "Asha", about: "female, young, calm, informative educational", samples: { any: "https://api.elevenlabs.io/a.mp3", hi: "https://api.elevenlabs.io/hi.mp3" } }], more: true });
  const { origin, pathname, searchParams } = new URL(asked[0]);
  assert.deepEqual([origin + pathname, Object.fromEntries(searchParams)], ["https://api.elevenlabs.io/v1/shared-voices", { language: "hi", page_size: "30", page: "2", search: "calm & kind" }]);
  await SERVICES.library(KEY, { language: "en", search: "", page: 0 });
  assert.ok(!new URL(asked[1]).searchParams.has("search"));
  for (answer of [null, {}, { voices: {} }]) await assert.rejects(SERVICES.library(KEY, { language: "hi", search: "", page: 0 }), /not a list of voices/);
  assert.deepEqual(libraryIn({ voices: [] }), { voices: [], more: false });
});

test("the voice service: what it is asked, and answers that are not what they should be", async (t) => {
  const asked: { url: string; init: RequestInit }[] = [];
  let answer = async () => new Response(JSON.stringify({ voices: [{ voice_id: ID, name: "Asha" }] }));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => (asked.push({ url, init }), answer()));
  assert.deepEqual((await SERVICES.voices(KEY)).map((v) => v.name), ["Asha"]);
  assert.deepEqual([asked[0].url, (asked[0].init.headers as Record<string, string>)["xi-api-key"], asked[0].init.redirect], ["https://api.elevenlabs.io/v1/voices", KEY, "error"]);
  for (const [status, why] of [[401, /ElevenLabs rejected this key/], [500, /could not list the voices \(500\)/]] as const) {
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
  await refused("start", { language: "hi", look: "both" }, /^Choose drawings or real photos$/);
  assert.deepEqual([memory.choices().language, memory.choices().look], ["mr", "photos"]);
});

test("who the ideas are for: what the commands accept, and their own words for what they don't", async () => {
  const { memory, page, does, refused } = made(), all = { for: "India, UK", about: "Japan", kinds: ["what if", "facts"], languages: ["English", "Marathi"] };
  await does("ideas", all);
  assert.deepEqual(memory.choices().ideas, { for: ["IN", "GB"], about: ["JP"], kinds: ["whatif", "fact"], languages: ["en", "mr"] });
  const html = await page("ideas");
  assert.match(html, /name="for" type="text" value="India, UK"/);
  assert.match(html, /<h3>Topics <span class="n" data-count>2 of \d+</);
  // Named, grouped and in the order of the menu on the Ideas page.
  assert.deepEqual([...html.matchAll(/<legend>(Knowledge|Travel)<\/legend>/g)].map((m) => m[1]), KIND_GROUPS.map((g) => g.name));
  assert.deepEqual([...html.matchAll(/name="kinds" value="([^"]+)"/g)].map((m) => m[1]), KIND_GROUPS.flatMap((g) => g.kinds).map(nameOfKind));
  assert.equal(html.match(/name="kinds"[^>]* checked/g)!.length, 2);
  for (const [change, why] of [[{ for: "Narnia" }, /^Unknown country: “Narnia”\. Use English names/], [{ for: "" }, /^Enter at least one country/], [{ about: "Japan, Narnia" }, /Narnia/], [{ kinds: [] }, /^Choose at least one topic/], [{ kinds: ["gossip"] }, /^Not a kind of idea: "gossip"/], [{ kinds: "facts" }, /^Choose at least one topic/], [{ languages: [] }, /^Choose at least one language/], [{ languages: ["French"] }, /French/], [{ for: 5 }, /at least one country/]] as [object, RegExp][])
    await refused("ideas", { ...all, ...change }, why);
  assert.deepEqual(memory.choices().ideas.for, ["IN", "GB"]);
  await does("ideas", { ...all, about: " Anywhere ", kinds: [...KINDS] });
  assert.deepEqual(memory.choices().ideas, { for: ["IN", "GB"], about: [], languages: ["en", "mr"] }); // all kinds: also those added later
  assert.match(await page("ideas"), /value="Anywhere"/);
  const n = KINDS.length;
  assert.match(await page("ideas"), new RegExp(`data-count>${n} of ${n}<`));
});

test("rules are added, changed and deleted, and never twice", async () => {
  const { memory, page, does, refused } = made(), all = () => memory.preferences().map((p) => p.text);
  await does("preference-new", { text: "  Shorter\nopening   lines " });
  await does("preference-new", { text: "<script>x</script>" });
  assert.deepEqual(all(), ["Shorter opening lines", "<script>x</script>"]);
  assert.doesNotMatch(await page("rules"), /<script>/);
  const [one, two] = memory.preferences();
  await refused("preference-new", { text: "Shorter opening lines" }, /already/);
  await refused("preference", { id: two.id, text: "Shorter opening lines" }, /already/);
  await refused("preference-new", { text: " " }, /^Enter a rule first$/);
  await refused("preference-new", { text: "x".repeat(301) }, /^Use 300 characters or fewer$/);
  await refused("preference", { id: 99, text: "x" }, /^This rule was already deleted\. Reload the page$/);
  await refused("preference-off", { id: 99 }, /^This rule was already deleted\. Reload the page$/);
  await does("preference", { id: one.id, text: one.text }); // the same words are no second one
  await does("preference", { id: String(one.id), text: "छोटी शुरुआत" });
  await does("preference-off", { id: two.id });
  assert.deepEqual(all(), ["छोटी शुरुआत"]);
});

test("a copy shows its size first, and goes only to a folder that is there and outside Jauntcut's own", async () => {
  const { root, page, does, refused, asked } = made(), to = outside(), next = outside();
  mkdirSync(join(root, "topics"));
  await refused("size", { to: "" }, /^Enter a folder$/);
  await refused("size", { to: "Documents" }, /^Enter the full folder path, starting with \/ or ~$/);
  await refused("size", { to: join(to, "none") }, /^This folder does not exist\. Create it in Finder first$/);
  for (const inside of [root, join(root, "topics"), `${to}/../${root.split("/").at(-1)}`]) await refused("size", { to: inside }, /^Choose a folder outside the Jauntcut folder$/);
  await refused("backup", { to }, /^Check the size first$/);
  assert.doesNotMatch(await page("backup"), /settings\/backup"/);
  assert.match(await page("backup"), /name="to" type="text" value="~\/Documents"[^]*data-do="settings\/size"[^>]*>Check the size</);
  assert.match(await page("backup"), /How to get your posts back from a copy.*<li>Stop Jauntcut:.*jauntcut\.db<.*\.cache<.*save your ElevenLabs key once more/s);
  assert.match(readFileSync(join(__dirname, "../README.md"), "utf8"), /To bring a copy back:/); // so they are there
  assert.deepEqual(asked, []);
  await does("size", { to: ` ${to} ` });
  const html = await page("backup");
  assert.match(html, /The copy is <b>2\.3 GB<\/b> and will be saved in a new folder in </);
  assert.match(html, /data-do="settings\/backup"[^>]*><svg[^>]*>(?:<path[^>]*>)+<\/svg><span>Copy it now</);
  await refused("backup", { to: next }, /^Check the size first$/); // that was the size for another
  await does("backup", { to });
  assert.deepEqual(asked, ["size", `copy true ${to}`]);
  assert.match(await page("backup"), /jauntcut-copy.*Not copied:<br>topics\/tide\/&lt;b&gt;\.env.*Not included: .*files Jauntcut can make or download again, and your key/); // what is not in it is said
  await refused("backup", { to }, /^Check the size first$/);
  await does("size", { to: "~" });
  assert.match(await page("backup"), new RegExp(`saved in a new folder in <b>${homedir()}</b>`));
});
