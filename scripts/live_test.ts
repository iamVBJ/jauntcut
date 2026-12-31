// A post that plays without being made: who may open its address, what it hands over, and what a design can't bring in.
import assert from "node:assert/strict";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { CAROUSEL, projectOf, STORY } from "./copy-for-test";
import { makeLive } from "./live";

const SCENE = (top = "", says = "MARK-TIDE") => `import React from "react";\n${top}\nexport const Scene: React.FC = () => <b>${says}</b>;\n`;
const SLIDES = `import React from "react";\nexport const Slide: React.FC = () => <b>MARK-COAST</b>;\n`;
const root = projectOf({
  "topics/tide/story.ts": STORY, "topics/tide/scenes.tsx": SCENE(), "topics/tide/map.json": "{}",
  "topics/coast/carousel.ts": CAROUSEL, "topics/coast/slides.tsx": SLIDES, "topics/coast/secret.ts": `export const secret = "MARK-OTHER-POST";\n`,
  "topics/bare/story.ts": STORY.replaceAll('"tide"', '"bare"'), "private.ts": `export const key = "MARK-PRIVATE";\n`, "secret.jpg": "MARK-OUTSIDE",
});
for (const [f, body] of Object.entries({ "tide/photos/line-1.jpg": "0123456789", "tide/voice.mp3": "abcdefghij", "tide/voice.json": "{}", "coast/photos/slide-1.jpg": "other" })) {
  mkdirSync(join(root, "public", f, ".."), { recursive: true });
  writeFileSync(join(root, "public", f), body);
}
symlinkSync(join(root, "secret.jpg"), join(root, "public/tide/photos/out.jpg"));
const home = process.cwd();
process.chdir(root);
const live = makeLive(root, () => 4321);
after(async () => {
  await live.close();
  process.chdir(home);
  rmSync(root, { recursive: true, force: true });
});
const ask = (url: string, { method = "GET", headers = {} }: { method?: string; headers?: Record<string, string> } = {}) => new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((ok, no) => {
  const u = new URL(url), r = request({ host: u.hostname, port: u.port, path: url.slice(u.origin.length), method, headers }, (res) => { // the path as it is given, with its dots
    let body = "";
    res.setEncoding("utf8").on("data", (d) => (body += d)).on("end", () => ok({ status: res.statusCode!, headers: res.headers, body }));
  });
  r.on("error", no).end();
});
const base = async (slug = "tide") => (await live.at(slug, "v1")).replace(/\?.*/, "");

test("a post plays at an address of its own, which only the app may show", async () => {
  const url = await live.at("tide", "a b&c"), r = await ask(url), csp = String(r.headers["content-security-policy"]), own = (await base());
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[\w-]{32}\/tide\/\?v=a%20b%26c$/);
  assert.equal(live.origin(), new URL(url).origin);
  assert.equal(r.status, 200);
  assert.match(r.body, /<style>[^<]*background:transparent/); // a ground of its own shows as a thin line where the picture ends on part of a pixel
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /frame-ancestors http:\/\/127\.0\.0\.1:4321 http:\/\/localhost:4321$/);
  // Nothing but its own folder: no other website, not the app, and no code written into the page.
  for (const part of csp.split("; ").filter((p) => !p.startsWith("frame-ancestors"))) for (const from of part.split(" ").slice(1)) assert.ok(["'none'", "'unsafe-inline'", "data:", "blob:"].includes(from) || from.startsWith(own), part);
  assert.match(csp, new RegExp(`script-src ${own.replaceAll(".", "\\.")}live\\.js;`));
  assert.equal(r.headers["access-control-allow-origin"], undefined);
});

test("the address can't be guessed, borrowed by another name, or written to", async () => {
  const own = await base(), at = new URL(own);
  for (const path of ["/", "/tide/", `/${"x".repeat(32)}/tide/`, `${at.pathname.split("/").slice(0, 2).join("/")}/`]) assert.equal((await ask(at.origin + path)).status, 404, path);
  for (const host of ["evil.example", `evil.example:${at.port}`, `localhost:${at.port}`, "127.0.0.1"]) assert.equal((await ask(own, { headers: { host } })).status, 403, host);
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS"]) assert.equal((await ask(own, { method })).status, 405, method);
  for (const slug of ["none", "..", "Tide", "tide%2f.."]) assert.equal((await ask(`${own.replace(/tide\/$/, "")}${slug}/`)).status, 404, slug);
});

test("it hands over the photos and sounds of its own post, the typefaces, and nothing else", async () => {
  const own = await base();
  assert.deepEqual([(await ask(`${own}public/tide/photos/line-1.jpg`)).body, (await ask(`${own}public/tide/voice.mp3`)).body], ["0123456789", "abcdefghij"]);
  for (const path of ["public/coast/photos/slide-1.jpg", "public/tide/voice.json", "public/tide/photos/none.jpg", "public/tide/photos/out.jpg", "public/tide/photos/", "public/tide/photos/../../coast/photos/slide-1.jpg", "public/tide/photos/%2e%2e/voice.json", "public/fonts/../tide/voice.json", "topics/tide/story.ts", "../../private.ts", "private.ts", "package.json", ".env"])
    assert.equal((await ask(own + path)).status, 404, path);
});

test("a sound is handed over in parts, or a player can't jump in it", async () => {
  const url = `${await base()}public/tide/voice.mp3`, part = async (range: string) => { const r = await ask(url, { headers: { range } }); return [r.status, r.body, r.headers["content-range"], r.headers["content-length"]]; };
  assert.deepEqual(await part("bytes=2-4"), [206, "cde", "bytes 2-4/10", "3"]);
  assert.deepEqual(await part("bytes=7-"), [206, "hij", "bytes 7-9/10", "3"]);
  assert.deepEqual(await part("bytes=7-99"), [206, "hij", "bytes 7-9/10", "3"]);
  assert.deepEqual((await part("bytes=10-")).slice(0, 3), [416, "", "bytes */10"]);
  const head = await ask(url, { method: "HEAD" });
  assert.deepEqual([head.status, head.body, head.headers["content-length"], head.headers["accept-ranges"]], [200, "", "10", "bytes"]);
});

test("the page holds this post as its files are now, and no other", async () => {
  const own = await base(), code = async () => (await ask(`${own}live.js`)).body;
  const first = await code();
  assert.match(first, /MARK-TIDE/);
  assert.doesNotMatch(first, /MARK-COAST/);
  // For the player: the space key is left to the page until it was played once, and the row of slides has a role for its name.
  assert.match(first, /spaceKeyToPlayOrPause:[a-z_$][\w$]*[,}]/i);
  assert.match(first, /role:"group","aria-label":"Slides"/);
  writeFileSync(join(root, "topics/tide/scenes.tsx"), SCENE("", "MARK-CHANGED"));
  assert.match(await code(), /MARK-CHANGED/);
  writeFileSync(join(root, "topics/tide/scenes.tsx"), SCENE());
  assert.match((await ask(`${await base("coast")}live.js`)).body, /MARK-COAST/);
});

test("a design can't bring in what is not its own, and the page says why it can't play", async () => {
  const own = await base(), file = join(root, "topics/tide/scenes.tsx");
  assert.match((await ask(`${own}live.js`)).body, /MARK-TIDE/); // or all below would be refused for some other reason
  for (const [what, top] of Object.entries({
    "a file of the project": `import { key } from "../../private"; console.log(key);`, "another post": `import { secret } from "../coast/secret"; console.log(secret);`,
    "a script": `import * as all from "../../scripts/env-file"; console.log(all);`, "a file by its whole path": `import all from ${JSON.stringify(join(root, "package.json"))}; console.log(all);`,
    "a part of Node": `import { readFileSync } from "node:fs"; console.log(readFileSync);`, "one asked for later": `console.log(import("../../private"));`, "one with require": `console.log(require("../../private"));`,
    "no code at all": "const = ;",
  })) {
    writeFileSync(file, SCENE(top));
    const { status, body } = await ask(`${own}live.js`);
    assert.equal(status, 200, what);
    assert.match(body, /^parent\.postMessage\(\{live:\{wrong:".+"\}\},"\*"\)$/, what);
    assert.doesNotMatch(body, /MARK-/, what);
  }
  // Through a link in its own folder, too.
  symlinkSync(join(root, "private.ts"), join(root, "topics/tide/mine.ts"));
  writeFileSync(file, SCENE(`import { key } from "./mine"; console.log(key);`));
  assert.match((await ask(`${own}live.js`)).body, /^parent\.postMessage\(\{live:\{wrong:/);
  rmSync(join(root, "topics/tide/mine.ts"));
  writeFileSync(file, SCENE());
  assert.match((await ask(`${await base("bare")}live.js`)).body, /^parent\.postMessage\(\{live:\{wrong:/); // no design yet
});

test("without an app beside it nobody may show it, and elsewhere it doesn't play", async () => {
  const alone = makeLive(root, () => undefined), url = await alone.at("tide", "v");
  assert.match(String((await ask(url)).headers["content-security-policy"]), /frame-ancestors 'none'$/);
  await alone.close();
  await assert.rejects(ask(url));
  await assert.rejects(makeLive(home, () => 1).at("tide", "v"), /only where Jauntcut was started/);
});
