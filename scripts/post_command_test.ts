// Checks the whole way from a finished video to both services, with stand-ins for them. No network.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Saved } from "./account-file";
import type { Held } from "./instagram";
import { cancel, follow, type Links, look, send } from "./post-steps";
import { passed } from "./post-files";
import type { State, Upload } from "./youtube";

const now = new Date("2026-12-25T12:00:00Z");
const accounts: Saved = {
  "places-ig": { service: "instagram", id: "17", name: "places.daily" }, "places-yt": { service: "youtube", id: "UC1", name: "Places", refresh: "r" }, "old-yt": { service: "youtube", id: "UC2", name: "Old", refresh: "r" },
};
const film = join(mkdtempSync(join(tmpdir(), "film-")), "a.mp4");
execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=navy:s=1080x1920:r=30:d=4", "-c:v", "libx264", "-preset", "ultrafast", "-movflags", "+faststart", film]);

const setup = (to = ["places-ig", "places-yt"]) => {
  const root = mkdtempSync(join(tmpdir(), "way-"));
  let tick = 0;
  const write = (caption: string) => {
    mkdirSync(join(root, "topics/tide"), { recursive: true });
    writeFileSync(join(root, "topics/tide/reel.ts"), `export const reel = { slug: "tide" };`);
    writeFileSync(join(root, "topics/tide/post.ts"), `export const post = { at: "2027-01-10T18:30:00+05:30", to: ${JSON.stringify(to)}, caption: ${JSON.stringify(caption)}, youtube: { title: "Tide", description: "A tide", category: "travel" }, generated: { instagram: false, youtube: false } };`);
    const t = new Date(1.7e12 + ++tick * 1000);
    utimesSync(join(root, "topics/tide/post.ts"), t, t);
    mkdirSync(join(root, "out/instagram"), { recursive: true });
    writeFileSync(join(root, "out/instagram/tide.mp4"), readFileSync(film));
    passed(root, "tide");
  };
  write("A <b>tide</b> & more. #sea");
  const s = { held: [] as Held[], videos: {} as Record<string, State>, sent: [] as string[], down: "", breakYouTube: 0, igAccounts: ["17"] };
  const links: Links = {
    instagram: () => ({
      list: async () => { if (s.down === "instagram") throw new Error("the posting service said 500"); return { accounts: s.igAccounts.map((id) => ({ id, name: "places.daily" })), posts: s.held }; },
      send: async (r, account, code) => { s.sent.push(`ig ${account} ${code}`); const id = `${r.slug}-${account}-${code}`; s.held = [...s.held.filter((h) => h.id !== id), { id, slug: r.slug, code, account, at: Date.parse(r.at), state: "waiting" }]; return id; },
      cancel: async (id) => {
        const h = s.held.find((x) => x.id === id)!;
        if (["posted", "cancelled"].includes(h.state)) throw new Error(`already ${h.state}`); // as poster.ts does
        h.state = "cancelled";
      },
    }),
    youtube: (a) => ({
      works: async () => { if (s.down === a.name) throw new Error("This channel has to sign in again"); },
      upload: async (_r, from: Upload, save) => {
        if (from.id) return from.id;
        s.sent.push(`yt ${a.id} ${from.session ?? "new"}`);
        save({ session: "s1" });
        if (s.breakYouTube-- > 0) throw new Error("the connection to YouTube broke");
        const id = `v${Object.keys(s.videos).length + 1}`;
        s.videos[id] = { state: "waiting" };
        save({ session: "s1", last: true, id });
        return id;
      },
      state: async (id) => s.videos[id] ?? { state: "gone", why: "the video is not on YouTube any more" },
      cancel: async (id) => { s.videos[id] = { state: "stopped" }; },
    }),
  };
  const o = { root, now, accounts, links };
  return { s, o, root, write, page: () => readFileSync(join(root, "out/posts/tide/look.html"), "utf8") };
};

test("looking sends nothing, and shows the exact words, accounts, time and file", async () => {
  const { s, o, page } = setup();
  const { code, problems } = await look("tide", o);
  assert.deepEqual(problems, []);
  assert.deepEqual(s.sent, []);
  const html = page();
  for (const words of ["A &lt;b&gt;tide&lt;/b&gt; &amp; more. #sea", "places.daily", "Places", "10 January 2027", "18:30", "+05:30", "../../instagram/tide.mp4", code!]) assert.ok(html.includes(words), words);
  assert.ok(!html.includes("<b>tide"));
  assert.ok(html.includes(readFileSync(film).toString("base64")), "the film itself is in the page");
  assert.equal(html.match(/src="data:image\/jpeg;base64,[^"]{100,}"/g)?.length, 4, "with stills from through it");
});

test("with anything wrong there is no code to approve", async () => {
  const { o, write, page } = setup(["places-ig", "nobody"]);
  write("");
  const { code, problems } = await look("tide", o);
  assert.equal(code, undefined);
  assert.match(problems.join(), /"nobody" is not one of your accounts/);
  assert.match(problems.join(), /no caption/);
  assert.match(page(), /not one of your accounts/);
  await assert.rejects(send("tide", "0123456789", o), /problems/);
});

test("only the approved post is sent; a changed one is not", async () => {
  const { s, o, write } = setup(), { code } = await look("tide", o);
  await assert.rejects(send("tide", "", o), /code/);
  await assert.rejects(send("tide", "0000000000", o), /not the post that was approved/);
  write("Another caption");
  await assert.rejects(send("tide", code!, o), /not the post that was approved/);
  assert.deepEqual(s.sent, []);
  write("A <b>tide</b> & more. #sea");
  assert.deepEqual((await send("tide", code!, o)).map((x) => x.state), ["waiting", "waiting"]);
  assert.deepEqual(s.sent, [`ig 17 ${code}`, "yt UC1 new"]);
});

test("a key that stopped working is found before anything is sent", async () => {
  for (const down of ["instagram", "Places"]) {
    const { s, o } = setup(), { code } = await look("tide", o);
    s.down = down;
    await assert.rejects(send("tide", code!, o), /500|sign in again/);
    assert.deepEqual(s.sent, [], down);
  }
  const { s, o } = setup(), { code } = await look("tide", o);
  s.igAccounts = [];
  await assert.rejects(send("tide", code!, o), /no key for places-ig/);
  assert.deepEqual(s.sent, []);
});

test("after a stop halfway, sending again finishes it without doubling anything", async () => {
  const { s, o } = setup(), { code } = await look("tide", o);
  s.breakYouTube = 1;
  await assert.rejects(send("tide", code!, o), /places-yt.*broke/);
  await send("tide", code!, o);
  assert.deepEqual(s.sent, [`ig 17 ${code}`, "yt UC1 new", "yt UC1 s1"]);
  await send("tide", code!, o);
  assert.equal(s.sent.length, 3);
});

test("a changed post needs the old one cancelled first; a posted one stays posted", async () => {
  const { s, o, write } = setup(), first = await look("tide", o);
  await send("tide", first.code!, o);
  write("Better words");
  const second = await look("tide", o);
  await assert.rejects(send("tide", second.code!, o), /npm run post tide cancel/);
  await cancel("tide", o);
  assert.deepEqual([s.held[0].state, s.videos.v1.state], ["cancelled", "stopped"]);
  await send("tide", second.code!, o);
  assert.equal(s.videos.v2.state, "waiting");
  s.videos.v2 = { state: "posted", link: "https://www.youtube.com/shorts/v2" };
  write("Third words");
  await assert.rejects(send("tide", (await look("tide", o)).code!, o), /already posted.*shorts\/v2/);
});

test("the list says what each service says now, and fails if something is wrong", async () => {
  const { s, o, root } = setup(), { code } = await look("tide", o);
  assert.deepEqual(await follow(o), { rows: [], wrong: 0 });
  await send("tide", code!, o);
  assert.deepEqual((await follow(o)).rows.map((r) => [r.slug, r.nick, r.state]), [["tide", "places-ig", "waiting"], ["tide", "places-yt", "waiting"]]);
  s.held[0].state = "unsure"; s.held[0].why = "Look on Instagram";
  s.videos = {};
  const bad = await follow(o);
  assert.equal(bad.wrong, 2);
  assert.match(bad.rows[0].why!, /Look on Instagram/);
  assert.equal(bad.rows[1].state, "gone");
  s.held[0].state = "posted"; s.videos.v1 = { state: "posted", link: "x" };
  assert.equal((await follow(o)).wrong, 0);
  s.down = "instagram";
  assert.equal((await follow(o)).wrong, 1, "not being able to ask is not a pass");
  assert.ok(existsSync(join(root, "posts/tide.json")));
  assert.ok(!readFileSync(join(root, "posts/tide.json"), "utf8").includes('"refresh"'));
});

test("a post that should be out by now and is not counts as wrong", async () => {
  const { o } = setup(), { code } = await look("tide", o);
  await send("tide", code!, o);
  const late = await follow({ ...o, now: new Date("2027-01-10T14:31:00Z") });
  assert.equal(late.wrong, 2);
  assert.match(late.rows[1].why!, /should be out by now/);
});

test("an account removed later is still listed, as unknown", async () => {
  const { o } = setup(["old-yt"]), { code } = await look("tide", o);
  await send("tide", code!, o);
  const { "old-yt": _, ...rest } = accounts;
  const { rows, wrong } = await follow({ ...o, accounts: rest });
  assert.deepEqual([rows[0].state, wrong], ["unknown", 1]);
  rmSync(o.root, { recursive: true });
});

// A topic renamed after it was sent: the service still has the post under the old name.
const renamed = (root: string) => renameSync(join(root, "posts/tide.json"), join(root, "posts/coast.json"));
test("cancelling after a rename reaches the post that was sent", async () => {
  const { s, o, root } = setup(), { code } = await look("tide", o);
  await send("tide", code!, o);
  renamed(root);
  await cancel("coast", o);
  assert.deepEqual([s.held[0].state, s.videos.v1.state], ["cancelled", "stopped"]);
});
test("cancelling a new topic with the old name leaves the renamed one alone", async () => {
  const { s, o, root, write } = setup(["places-ig"]);
  await send("tide", (await look("tide", o)).code!, o);
  renamed(root);
  write("Another tide");
  await send("tide", (await look("tide", o)).code!, o);
  await cancel("tide", o);
  assert.deepEqual(s.held.map((h) => h.state), ["waiting", "cancelled"]);
});
test("a post the service does not know, or that is out already, is never said to be cancelled", async () => {
  for (const [spoil, says] of [[(h: Held[]) => void h.splice(0), /NOT cancelled.*does not know/], [(h: Held[]) => void (h[0].state = "posted"), /NOT cancelled.*already posted/]] as const) {
    const { s, o } = setup(["places-ig"]);
    await send("tide", (await look("tide", o)).code!, o);
    spoil(s.held);
    await assert.rejects(cancel("tide", o), says);
    await assert.rejects(cancel("tide", o), says, "and not the second time either");
  }
});
test("a video that did not pass its last check can't be approved", async () => {
  const { o, root } = setup();
  rmSync(join(root, "out/instagram/tide-checked.txt"));
  const { code, problems } = await look("tide", o);
  assert.equal(code, undefined);
  assert.match(problems.join(), /has not passed its last check/);
});
