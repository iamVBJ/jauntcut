// Whether the words over a footage reel can be read: its opening title, its closing line, and words
// that stand in a scene. Draws stills only.
//   npm run titles <slug> [slug ...]
//   npm run titles all
// Fails when a word runs off the screen once the title is whole, or can't be read where it stands: at the
// last moment it is whole, or for half a second before. Measured every half second. `render` runs it first.
// Words in a scene may be partly behind something on purpose, so for those only the edges are checked.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectComposition } from "@remotion/renderer";
import type { DrawnText } from "../src/carousel/words";
import { beatFrame, clipStarts, FPS, HEIGHT, totalFrames, WIDTH } from "../src/lib";
import { hookWholeUntil, REPORT } from "../src/Reel";
import type { Reel } from "../src/schema";
import { startDrawing } from "./drawing";
import { hardIn, momentsIn, overTime, partsOf } from "./legible";
import { drawMoments } from "./moments";
import { NO_CLIPS, reelsOf } from "./reels";

// Letters of one colour in a line are judged together, as the word they make: no more solid than the
// faintest of them, so a line that comes letter by letter is judged once it is all there.
const joined = (t: DrawnText): DrawnText => {
  const inks = new Map<string, NonNullable<DrawnText["inks"]>[number]>();
  for (const ink of t.inks ?? []) {
    const [r, g, b, solid] = ink.colour, key = JSON.stringify([r, g, b, ink.size]), same = inks.get(key), least = Math.min(solid, same?.colour[3] ?? 1);
    inks.set(key, { colour: [r, g, b, least], gone: least < 0.02, size: ink.size, boxes: [...(same?.boxes ?? []), ...ink.boxes] });
  }
  return { ...t, inks: [...inks.values()] };
};
const said = (t: DrawnText) => `"${t.text.trim()}"`;
const offScreen = (t: DrawnText) => {
  const past = Math.max(...t.boxes.flatMap((b) => [-b.left, -b.top, b.right - WIDTH, b.bottom - HEIGHT]));
  return past > 0 ? `${said(t)} runs ${Math.ceil(past)} px off the screen` : undefined;
};

(async () => {
  const asked = process.argv.slice(2);
  if (!asked.length) throw new Error("usage: npm run titles <slug> [slug ...] | all");
  const { reels, empty, wrong } = reelsOf(asked[0] === "all" ? [] : asked);
  const drawing = await startDrawing(), { serveUrl } = drawing.on, browser = await drawing.open();
  let failed = empty.length + wrong.length;
  for (const s of empty) console.log(`FAIL ${s}: ${NO_CLIPS}`);
  for (const w of wrong) console.log(`FAIL ${w}`);
  const check = async (reel: Reel) => {
    const composition = await selectComposition({ serveUrl, id: reel.slug, inputProps: reel, puppeteerInstance: browser });
    const on = { composition, serveUrl, browser, inputProps: reel as Record<string, unknown>, report: REPORT };
    const tmp = mkdtempSync(join(tmpdir(), "titles-")), fail = (what: string) => (bad++, console.log(`FAIL ${what}`));
    let bad = 0;
    const starts = clipStarts(reel), last = starts.at(-1)!;
    const titles = [
      ...(reel.hook.trim() ? [{ name: "opening title", from: 0, whole: hookWholeUntil(reel) }] : []),
      ...(reel.closing ? [{ name: "closing line", from: last.from, whole: totalFrames(reel) - 1 }] : []),
    ];
    try {
      for (const { name, from, whole } of titles) {
        const frames = momentsIn(from, whole);
        const [all, ground, letters] = await Promise.all([drawMoments(on, frames, tmp), drawMoments(on, frames, tmp, "ground"), drawMoments(on, frames, tmp, "letters")]);
        const moments = frames.map((f) => ({ f, must: f === whole, texts: all.texts.get(f)!.filter((t) => !t.loose).map(joined) }));
        const shown = moments.at(-1)!.texts, before = bad;
        if (!shown.length) fail(`${name}: there are no words of it on the screen`);
        for (const t of shown) {
          if (t.hidden || t.inks!.some((ink) => ink.colour[3] < 0.5)) fail(`${name}: ${said(t)} is not all there by ${(whole / FPS).toFixed(1)} s, when it has to be${name === "opening title" ? ": hold it longer (hookBeats)" : ""}`);
          const off = offScreen(t);
          if (off) fail(`${name}: ${off}`);
        }
        const { fails, brief, skipped } = overTime(moments, (texts, i) => hardIn(texts, partsOf(all.files[i], ground.files[i], letters.files[i], WIDTH, HEIGHT)));
        for (const f of fails) fail(`${name}: ${f}. Move it (hookPosition, closingPosition), or use a darker moment behind it`);
        for (const b of brief) console.log(`note ${name}: for a moment, ${b}`);
        for (const s of skipped) console.log(`note ${name}, not measured: ${s}`);
        if (bad === before && !skipped.length) console.log(`ok   ${name}: on the screen and readable, ${frames.length} moments`);
      }
      for (const [i, c] of reel.clips.entries()) {
        const words = c.scene ?? c.behind;
        if (!words) continue;
        // Once its last letter is up (see RisingText), if the clip lasts that long.
        const up = starts[i].from + Math.min(starts[i].frames - 1, beatFrame(reel, words.riseAtBeat) + Math.ceil(words.text.length * 1.6) + 16);
        const there = (await drawMoments(on, [up], tmp)).texts.get(up)!.filter((t) => t.loose);
        if (!there.length) fail(`words in the scene of clip ${i + 1}: "${words.text}" is not on the screen`);
        for (const o of there.flatMap((t) => offScreen(t) ?? [])) fail(`words in the scene of clip ${i + 1}: ${o}`);
        console.log(`note words in the scene of clip ${i + 1}, not measured for reading: "${words.text}" may be partly behind something. Look at them: npm run peek ${reel.slug} clip:${i + 1}`);
      }
      if (!titles.length) console.log("ok   no title and no closing line to check");
    } finally {
      rmSync(tmp, { recursive: true });
    }
    return bad;
  };
  for (const reel of reels) {
    console.log(`== ${reel.slug}`);
    try {
      failed += await check(reel);
    } catch (e) {
      failed++;
      console.log(`FAIL ${(e as Error).message.split("\n")[0]}`);
    }
  }
  await browser.close({ silent: true });
  console.log(`\n${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
