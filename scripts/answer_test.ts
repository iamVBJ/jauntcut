// Whether a page whose answer comes in late still counts as answered (answer.ts), with Remotion's own code and a
// made-up browser: nothing is drawn.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { waitForAnswer } from "./answer";
import { partOf } from "./walls";

type Watcher = { navigationResponse(): unknown; dispose(): void };
const { was: LifecycleWatcher } = partOf<new (...a: unknown[]) => Watcher>("browser/LifecycleWatcher", "LifecycleWatcher");
const { NetworkManagerEmittedEvents: { Request } } = partOf<never>("browser/NetworkManager", "NetworkManager").all as unknown as { NetworkManagerEmittedEvents: { Request: symbol } };
// A page that has loaded, and what the browser says of its answer, `after` ms later (undefined: it is there already).
const opened = (answer: object | null, after?: number) => {
  const net = new EventEmitter(), frame = { _lifecycleEvents: new Set(["load"]), childFrames: () => [] };
  const watcher = new LifecycleWatcher(Object.assign(new EventEmitter(), { _client: new EventEmitter(), networkManager: () => net }), frame, "load", 0);
  let now = after === undefined ? answer : null;
  net.emit(Request, { frame: () => frame, isNavigationRequest: () => true, response: () => now });
  if (after !== undefined) setTimeout(() => { now = answer; }, after);
  watcher.dispose();
  return watcher.navigationResponse();
};

test("an answer that comes in after the page has loaded is waited for, and is the browser's own", async () => {
  const answer = { status: () => 200 };
  assert.equal(await opened(answer, 60), null); // as Remotion does it: "got no response"
  waitForAnswer(300);
  waitForAnswer(300); // a second time changes nothing
  assert.equal(await opened(answer, 60), answer);
  const began = Date.now();
  assert.equal(await opened(answer), answer);
  assert.ok(Date.now() - began < 50, "one that is there already is not waited for");
});
test("if none ever comes, it still says so", async () => {
  const began = Date.now();
  assert.equal(await opened(null, 10), null);
  assert.ok(Date.now() - began >= 300);
});
test("the remotion command, which renders the videos, waits too", () => {
  const code = `import "./remotion.config"; import { partOf } from "./scripts/walls";
const ask = (partOf("browser/LifecycleWatcher", "LifecycleWatcher").was as any).prototype.navigationResponse;
console.log("WAITS " + (ask.constructor.name === "AsyncFunction"));`;
  const r = spawnSync("node_modules/.bin/tsx", ["-e", code], { encoding: "utf8" });
  assert.match(r.stdout, /WAITS true/, r.stdout + r.stderr);
});
