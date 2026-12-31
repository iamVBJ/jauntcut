// When an idea is worth posting, in plain words: only what goes out of date gets a last day, and nothing gets a day it did not come with.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Idea } from "./idea-rules";
import { gotOld, sayDay, shortDay, timing, whenShort } from "./idea-timing";

const TODAY = "2026-12-31";
const base = { title: "T", hook: "H", questions: ["a?", "b?", "c?", "d?"], sources: [{ claim: "c", url: "https://a.org/1" }], turn: "t", scores: {} };
const idea = (more: Record<string, unknown>) => ({ ...base, now: { why: "people ask about it" }, ...more }) as unknown as Idea;
const page = (checked: string) => ({ url: "https://www.kln.gov.my/web", checked });

test("news has a last day, and says why", () => {
  const t = timing(idea({ kind: "news", now: { why: "the vote is on 9 January", date: "2027-01-08" }, happened: "2026-12-28", read: "2026-12-30" }), TODAY);
  assert.deepEqual(t.expires, { by: "2027-01-08", says: "Good to post by 8 January, because the vote is on 9 January." });
  assert.equal(t.best, undefined);
  assert.deepEqual(t.fresh, { checked: "2026-12-30", old: [] });
  assert.equal(whenShort(t, TODAY), "Good to post by 8 January");
});

test("a rule with an official page and a day has a last day too", () => {
  const t = timing(idea({ kind: "tip", now: { why: "the rule changes on 1 January 2027", date: "2027-01-08" }, official: page("2026-12-25") }), TODAY);
  assert.deepEqual(t.expires, { by: "2027-01-08", says: "Good to post by 8 January, because the rule changes on 1 January 2027." });
  assert.deepEqual(t.fresh, { checked: "2026-12-25", old: [] });
  assert.ok(timing(idea({ kind: "space", now: { why: "the launch is planned for 20 January 2027", date: "2027-01-20" }, official: page("2026-12-25") }), TODAY).expires, "a launch");
});

test("an anniversary can be posted on any day, and one fits well", () => {
  const t = timing(idea({ now: { why: "the storm flood was on 15 or 16 January 1362", date: "2027-01-16" } }), TODAY);
  assert.deepEqual(t, { best: { day: "2027-01-16", says: "Any day is fine. Around 16 January fits well: the storm flood was on 15 or 16 January 1362." } });
  assert.equal(whenShort(t, TODAY), "Good to post around 16 January");
  // The first steps on the Moon need an official page as a launch does, and still do not go out of date.
  for (const why of ["the landing was on 20 January 1969", "60 years since the landing", "the 60th anniversary of the landing"]) {
    const moon = timing(idea({ kind: "space", now: { why, date: "2027-01-20" }, official: page("2026-12-25") }), TODAY);
    assert.equal(moon.expires, undefined, why);
    assert.equal(moon.best?.day, "2027-01-20", why);
  }
});

test("a season has no last day, also with an official page and a day", () => {
  for (const kind of ["seasonal", "offbeat", "trip"]) {
    const t = timing(idea({ kind, now: { why: "the battle is on 7 February 2027", date: "2027-02-01" }, official: page("2026-12-25") }), TODAY);
    assert.equal(t.expires, undefined, kind);
    assert.equal(t.best?.day, "2027-02-01", kind);
  }
});

test("no day is made up", () => {
  const nothing = [idea({}), idea({ now: { why: "the battle is on 7, 8 and 9 February 2027" }, kind: "seasonal", months: [2] }), idea({ now: { why: "x", date: "soon" } }), idea({ now: { why: "x", date: "2027-02-31" } }), idea({ now: undefined }), idea({ now: { why: "x", date: 7 } })];
  for (const i of nothing) assert.deepEqual(timing(i, TODAY), {}, JSON.stringify(i.now));
  const t = timing(idea({ kind: "news", now: { why: "it is news" }, happened: "2026-12-28", read: "2026-12-30" }), TODAY);
  assert.equal(t.expires, undefined, "news that does not say its last day gets none");
  assert.equal(whenShort({}, TODAY), undefined);
  assert.equal(timing(idea({ kind: "tip", official: page("2027-03-01") }), TODAY).fresh, undefined, "a page can't have been read tomorrow");
  assert.equal(timing(idea({ kind: "tip", official: page("yesterday") }), TODAY).fresh, undefined);
});

test("a last day that has passed is said as that", () => {
  const news = idea({ kind: "news", now: { why: "the vote is on 9 January", date: "2027-01-08" }, happened: "2026-12-28", read: "2026-12-30" });
  assert.match(timing(news, "2027-01-08").expires!.says, /^Good to post by 8 January/, "the last day itself is in time");
  const late = timing(news, "2027-01-09");
  assert.deepEqual(late.expires, { by: "2027-01-08", late: true, says: "This was good to post until 8 January." });
  assert.equal(whenShort(late, "2027-01-09"), "Too late since 8 January");
  assert.ok(late.fresh!.old.some((s) => /too late to post/.test(s)));
});

test("the day an anniversary fits best is not named once it has passed", () => {
  const t = timing(idea({ now: { why: "the fortress was taken on 8 January 1297", date: "2027-01-08" } }), "2027-01-20");
  assert.equal(t.best, undefined);
  assert.equal(t.expires, undefined);
  assert.deepEqual([whenShort(t, "2027-01-20"), t.fresh], [undefined, undefined], "an anniversary is as good on any other day");
  const battle = timing(idea({ kind: "seasonal", now: { why: "the battle is on 7 February 2027", date: "2027-02-01" } }), "2027-02-09");
  assert.deepEqual(battle, { fresh: { old: ["The day this idea was for, 1 February 2027, has passed. Check that it is still right"] } });
});

test("what was read long ago is said, and the older of two days counts", () => {
  const t = timing(idea({ kind: "tip", official: page("2026-12-01") }), TODAY);
  assert.deepEqual(t.fresh, { checked: "2026-12-01", old: ["The official source was last checked 30 days ago. It needs a new check"] });
  assert.deepEqual(gotOld(idea({ kind: "tip", official: page("2026-12-17") }), TODAY), [], "14 days are still fine");
  const both = timing(idea({ kind: "news", now: { why: "x", date: "2027-01-08" }, happened: "2026-12-28", read: "2026-12-30", official: page("2026-12-20") }), TODAY);
  assert.equal(both.fresh!.checked, "2026-12-20");
});

test("days are said short, with the year where it could be another one", () => {
  assert.equal(shortDay("2027-01-08", TODAY), "8 January");
  assert.equal(shortDay("2026-12-25", TODAY), "25 December");
  assert.equal(shortDay("2027-12-25", TODAY), "25 December 2027");
  assert.equal(shortDay("no day", TODAY), "no day");
  assert.equal(sayDay("2027-01-08"), "8 January 2027");
});

test("the reason is a sentence of ours: a small letter after “because”, one full stop, and names keep theirs", () => {
  const says = (why: string) => timing(idea({ kind: "news", now: { why, date: "2027-01-08" } }), TODAY).expires!.says;
  assert.match(says("The rule changes on 1 January."), /because the rule changes on 1 January\.$/);
  assert.match(says("India votes on 9 January!"), /because India votes on 9 January!$/);
  assert.equal(says("  "), "Good to post by 8 January.");
  assert.equal(timing(idea({ now: { why: "", date: "2027-01-08" } }), TODAY).best!.says, "Any day is fine. Around 8 January fits well.");
});
