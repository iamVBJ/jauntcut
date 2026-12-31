// The ElevenLabs plan: what counts as paid, and for which days. A voice from the free plan must never get into a post, so
// every way a plan can go is tried here. No network: the service is a stand-in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { dropped, hadPaid, mayRecord, paidOn, type PlanChoices, planIs, planSays, planWhy, readPlan, sayPaid, seen, sinceFor } from "./voice-plan";
import { Refused } from "./wizard/types";

const KEY = "sk_0123456789abcdef0123456789abcdef";
const PAID = { tier: "creator", status: "active" }, FREE = { tier: "free", status: "free" }, UNSURE = { tier: "", status: "" };
// What is kept, after each of these in turn.
const after = (first: PlanChoices, ...all: ((c: PlanChoices) => PlanChoices)[]) => all.reduce((c, f) => ({ ...c, ...f(c) }), first);
const sees = (p: { tier: string; status: string }, day: string) => (c: PlanChoices) => seen(c, p, day);

test("a plan is paid only when it is active and of a name that is known as paid", () => {
  for (const tier of ["starter", "go", "creator", "pro", "growing_business", "scale", "scale_2025", "enterprise", " Creator "]) assert.equal(planIs({ tier, status: "active" }), "paid", tier);
  for (const p of [FREE, { tier: "free", status: "active" }, { tier: "creator", status: "free" }, { tier: "creator", status: "free_disabled" }, { tier: "creator", status: "trialing" }, { tier: "trial", status: "active" }]) assert.equal(planIs(p), "free", JSON.stringify(p));
  for (const p of [UNSURE, { tier: "creator", status: "past_due" }, { tier: "creator", status: "incomplete" }, { tier: "creator", status: "" }, { tier: "gold", status: "active" }, { tier: "scaled", status: "active" }, { tier: "creator2", status: "active" }, { tier: "constructor", status: "active" }]) assert.equal(planIs(p), "unsure", JSON.stringify(p));
});
test("paid: the first day it is seen is kept, and days between two such looks count", () => {
  const c = after({}, sees(PAID, "2026-12-20"));
  assert.deepEqual([c.paidVoiceSince, c.voicePlan], ["2026-12-20", { ...PAID, day: "2026-12-20" }]);
  assert.deepEqual(["2026-12-19", "2026-12-20", "2026-12-21"].map((d) => paidOn(c, d)), [false, true, false], "nothing is known of the days after the last look");
  const later = after(c, sees(PAID, "2026-12-31"));
  assert.equal(later.paidVoiceSince, "2026-12-20", "it does not move");
  assert.deepEqual(["2026-12-19", "2026-12-25", "2026-12-31", "2027-01-01"].map((d) => paidOn(later, d)), [false, true, true, false]);
  assert.equal(mayRecord(later, "2026-12-31"), true);
});
test("a free plan and a trial record nothing, and make no day a paid one", () => {
  for (const p of [FREE, { tier: "creator", status: "trialing" }]) {
    const c = after({}, sees(p, "2026-12-20"));
    assert.deepEqual([c.paidVoiceSince, paidOn(c, "2026-12-20"), mayRecord(c, "2026-12-20")], [undefined, false, false]);
    assert.throws(() => sayPaid(c, "2026-12-20"), Refused, "nor does saying so, while ElevenLabs says it is not");
  }
});
test("from paid to free: what was made while it was paid stays good, and nothing from the day it is seen as free", () => {
  const c = after({}, sees(PAID, "2026-12-01"), sees(PAID, "2026-12-10"), sees(FREE, "2026-12-20"));
  assert.deepEqual(["2026-12-05", "2026-12-10", "2026-12-15", "2026-12-20", "2026-12-25"].map((d) => paidOn(c, d)), [true, true, false, false, false]);
  assert.equal(mayRecord(c, "2026-12-20"), false);
  const again = after(c, sees(PAID, "2026-12-28"));
  assert.deepEqual(["2026-12-05", "2026-12-20", "2026-12-27", "2026-12-28"].map((d) => paidOn(again, d)), [true, false, false, true], "paying again does not reach back");
  assert.equal(again.paidVoiceSince, "2026-12-01");
  // Both on one day: which was first can't be told from a day, so that day does not count.
  const sameDay = after({}, sees(PAID, "2026-12-19"), sees(PAID, "2026-12-20"), sees(FREE, "2026-12-20"));
  assert.deepEqual([paidOn(sameDay, "2026-12-19"), paidOn(sameDay, "2026-12-20")], [true, false]);
  const only = after({}, sees(PAID, "2026-12-20"), sees(FREE, "2026-12-20"));
  assert.deepEqual([paidOn(only, "2026-12-20"), only.paidVoiceSince], [false, undefined]);
});
test("can't tell is not paid, until somebody says so, for that day alone", () => {
  for (const p of [UNSURE, { tier: "creator", status: "past_due" }, { tier: "gold", status: "active" }]) {
    const c = after({}, sees(p, "2026-12-20"));
    assert.deepEqual([paidOn(c, "2026-12-20"), mayRecord(c, "2026-12-20"), c.paidVoiceSince], [false, false, undefined]);
    const said = after(c, (x) => sayPaid(x, "2026-12-20"));
    assert.deepEqual([paidOn(said, "2026-12-20"), mayRecord(said, "2026-12-20"), said.voicePlan?.said, said.paidVoiceSince], [true, true, "2026-12-20", "2026-12-20"]);
    const next = after(said, sees(p, "2026-12-22"));
    assert.deepEqual([next.voicePlan?.said, mayRecord(next, "2026-12-22"), paidOn(next, "2026-12-22")], ["2026-12-20", false, false], "it is asked again on another day");
    const taken = after(said, (x) => sayPaid(x, "2026-12-20", false));
    assert.deepEqual([taken.voicePlan?.said, mayRecord(taken, "2026-12-20"), paidOn(taken, "2026-12-20"), taken.paidVoiceSince], [undefined, false, false, undefined]);
  }
  const other = after({}, sees(UNSURE, "2026-12-20"), (c) => sayPaid(c, "2026-12-20"), sees({ tier: "creator", status: "past_due" }, "2026-12-20"));
  assert.deepEqual([other.voicePlan?.said, mayRecord(other, "2026-12-20")], [undefined, false], "what ElevenLabs says has changed, so it is asked anew");
  assert.throws(() => sayPaid({}, "2026-12-20"), Refused, "only after it was asked");
});
test("what was paid stays paid when the plan can no longer be read, and nothing after it counts", () => {
  const c = after({}, sees(PAID, "2026-12-10"), sees(UNSURE, "2026-12-10"), sees(PAID, "2026-12-20"));
  assert.deepEqual(["2026-12-10", "2026-12-15", "2026-12-20"].map((d) => paidOn(c, d)), [true, false, true]);
});
test("another key: nothing that was seen or said of the one before counts for it", () => {
  const c = after({}, sees(PAID, "2026-12-10"), (x) => dropped(x, "2026-12-15"));
  assert.deepEqual([c.voicePlan, mayRecord(c, "2026-12-15"), paidOn(c, "2026-12-10"), paidOn(c, "2026-12-15")], [undefined, false, true, false]);
  const next = after(c, sees(PAID, "2026-12-20"));
  assert.deepEqual([paidOn(next, "2026-12-15"), paidOn(next, "2026-12-20")], [false, true], "the days between belong to neither");
  const said = after({}, sees(UNSURE, "2026-12-10"), (x) => sayPaid(x, "2026-12-10"), (x) => dropped(x, "2026-12-10"), sees(UNSURE, "2026-12-10"));
  assert.equal(mayRecord(said, "2026-12-10"), false);
});
test("an old recording: the owner's word counts for its own day and no other", () => {
  const none = after({}, (c) => hadPaid(c, "2026-12-25"));
  assert.deepEqual([none.paidVoiceSince, ...["2026-12-24", "2026-12-25", "2026-12-26"].map((d) => paidOn(none, d))], ["2026-12-25", false, true, false]);
  const c = after({}, sees(PAID, "2026-12-31"), (x) => hadPaid(x, "2026-12-25"));
  assert.deepEqual([c.paidVoiceSince, ...["2026-12-25", "2026-12-28", "2026-12-31"].map((d) => paidOn(c, d))], ["2026-12-25", true, false, true]);
  assert.deepEqual(c.voicePlan, { ...PAID, day: "2026-12-31" }, "what ElevenLabs said stays as it is");
  const free = after({}, sees(PAID, "2026-12-01"), sees(FREE, "2026-12-20"), (x) => hadPaid(x, "2026-12-10"));
  assert.deepEqual([paidOn(free, "2026-12-10"), mayRecord(free, "2026-12-20"), free.paidVoiceSince], [true, false, "2026-12-01"]);
  assert.deepEqual(after(c, sees(PAID, "2027-01-02")).paidVoiceSince, "2026-12-25");
  for (const odd of ["", "soon", "2026-02-30", "25 December"]) assert.throws(() => hadPaid({}, odd), Refused, odd);
});
test("the date that was typed by hand before still counts as it did, until ElevenLabs says something else", () => {
  const typed: PlanChoices = { paidVoiceSince: "2026-12-10" };
  assert.deepEqual(["2026-12-09", "2026-12-10", "2026-12-30"].map((d) => paidOn(typed, d)), [false, true, true]);
  assert.equal(mayRecord(typed, "2026-12-30"), false, "the plan is read before anything is recorded");
  const paid = after(typed, sees(PAID, "2026-12-31"));
  assert.deepEqual([paid.paidVoiceSince, paidOn(paid, "2026-12-15"), paidOn(paid, "2026-12-31"), paidOn(paid, "2027-01-01")], ["2026-12-10", true, true, false]);
  const free = after(typed, sees(FREE, "2026-12-20"));
  assert.deepEqual([paidOn(free, "2026-12-19"), paidOn(free, "2026-12-20"), paidOn(free, "2026-12-25"), free.paidVoiceSince], [true, false, false, "2026-12-10"]);
  const other = after(typed, (c) => dropped(c, "2026-12-20"));
  assert.deepEqual([paidOn(other, "2026-12-19"), paidOn(other, "2026-12-25")], [true, false]);
  for (const odd of ["soon", "2026-13-01", 5 as never]) assert.equal(paidOn({ paidVoiceSince: odd }, "2026-12-20"), false);
  for (const odd of ["soon", "2027-01-05"]) assert.equal(after({ paidVoiceSince: odd }, sees(PAID, "2026-12-31")).paidVoiceSince, "2026-12-31", `${odd} can't have been a start`);
});
test("which day a post says its plan was paid from: that of its own recording", () => {
  const c = after({}, sees(PAID, "2026-12-01"), sees(FREE, "2026-12-10"), sees(PAID, "2026-12-20"));
  assert.deepEqual(["2026-12-01", "2026-12-10", "2026-12-20", undefined].map((d) => sinceFor(c, d)), ["2026-12-01", undefined, "2026-12-20", undefined]);
  assert.equal(sinceFor({ paidVoiceSince: "2026-12-10" }, "2026-12-15"), "2026-12-10");
});
test("what can't be read in the memory counts as nothing", () => {
  for (const voicePaid of ["x", 5, [null], [{ from: 1, to: 2 }], [{ from: "2026-01-01" }], {}] as never[]) assert.equal(paidOn({ voicePaid, paidVoiceSince: "2026-01-01" }, "2026-12-20"), false, JSON.stringify(voicePaid));
  for (const voicePlan of ["x", 5, {}, { day: "2026-12-20" }, { tier: 1, status: 2, day: "2026-12-20" }] as never[]) assert.equal(mayRecord({ voicePlan }, "2026-12-20"), false, JSON.stringify(voicePlan));
});
test("in words: the plan as a person knows it", () => {
  assert.equal(planSays(PAID), "Creator, active");
  assert.equal(planSays({ tier: "growing_business", status: "past_due" }), "Growing business, payment is late");
  assert.equal(planSays(FREE), "Free");
  assert.equal(planSays({ tier: "creator", status: "trialing" }), "Creator, free trial");
  assert.equal(planSays({ tier: "creator", status: "free_disabled" }), "Creator, free");
  assert.equal(planSays(UNSURE), "");
});
test("why nothing can be recorded is said only where the plan is the reason", () => {
  assert.equal(planWhy({}), undefined);
  assert.equal(planWhy(after({}, sees(PAID, "2026-12-20"))), undefined);
  assert.equal(planWhy(after({}, sees(FREE, "2026-12-20"))), "Your ElevenLabs plan is not a paid one: Free. Voices from the free ElevenLabs plan are not allowed in posts");
  assert.equal(planWhy(after({}, sees(UNSURE, "2026-12-20"))), "Jauntcut can’t tell whether your ElevenLabs plan is paid. Voices from the free ElevenLabs plan are not allowed in posts");
  assert.match(planWhy(after({}, sees({ tier: "creator", status: "past_due" }, "2026-12-20")))!, /ElevenLabs says: Creator, payment is late\./);
  assert.equal(planWhy(after({}, sees(UNSURE, "2026-12-20"), (c) => sayPaid(c, "2026-12-20"))), undefined);
});

test("the service is asked at one address, and the key is in no error", async (t) => {
  const asked: { url: string; init: RequestInit }[] = [];
  let answer = async () => new Response(JSON.stringify({ tier: "Creator", status: "active", character_count: 5 }));
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => (asked.push({ url, init }), answer()));
  assert.deepEqual(await readPlan(KEY), PAID);
  assert.deepEqual([asked[0].url, (asked[0].init.headers as Record<string, string>)["xi-api-key"], asked[0].init.redirect, asked[0].init.method ?? "GET"], ["https://api.elevenlabs.io/v1/user/subscription", KEY, "error", "GET"]);
  const says = async (r: () => Promise<Response>) => { answer = r; return readPlan(KEY); };
  // A key that may not read the plan, and answers that are not what they should be: can't tell.
  for (const r of [() => new Response('{"detail":{"status":"missing_permissions"}}', { status: 401 }), () => new Response("no", { status: 403 }), () => new Response("<html>"), () => new Response("[]"), () => new Response("null"), () => new Response(JSON.stringify({ tier: 5, status: { a: 1 } }))]) assert.deepEqual(await says(async () => r()), UNSURE);
  assert.deepEqual(await says(async () => new Response(JSON.stringify({ tier: `<b>${"x".repeat(99)}`, status: "active" }))), { tier: "", status: "active" });
  const refuses = (r: () => Promise<Response>, why: RegExp) => assert.rejects(says(r), (e: Error) => e instanceof Refused && why.test(e.message) && !e.message.includes(KEY));
  await refuses(async () => new Response('{"detail":{"status":"invalid_api_key"}}', { status: 401 }), /does not accept your key/);
  await refuses(async () => new Response(KEY, { status: 500 }), /could not say which plan you have \(500\)/);
  await refuses(async () => new Response(KEY, { status: 429 }), /\(429\)/);
  await refuses(async () => { throw new Error(`getaddrinfo ${KEY}`); }, /could not be reached/);
});
