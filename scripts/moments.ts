// Draws the same moments of a video in one go: whole, saying what is on the page, or only a part of it.
import { mkdtempSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type openBrowser, renderFrames, type selectComposition } from "@remotion/renderer";
import type { DrawnText } from "../src/carousel/words";
import type { Part } from "../src/measure";
import { STEP } from "./legible";

type On = { composition: Awaited<ReturnType<typeof selectComposition>>; serveUrl: string; browser: Awaited<ReturnType<typeof openBrowser>>; inputProps: Record<string, unknown>; report: string };
// `frames`: STEP apart. `report`: what the page starts its console line with. The pictures go in `tmp`.
export const drawMoments = async ({ composition, serveUrl, browser, inputProps: own, report }: On, frames: number[], tmp: string, part?: Part) => {
  const texts = new Map<number, DrawnText[]>(), inputProps = { ...own, part, report: !part }, outputDir = mkdtempSync(join(tmp, "pass-"));
  await renderFrames({
    composition: { ...composition, props: { ...composition.props, ...inputProps } }, serveUrl, puppeteerInstance: browser, outputDir, inputProps, imageFormat: "png", concurrency: 1, muted: true,
    frameRange: [frames[0], frames.at(-1)!], everyNthFrame: STEP, onStart: () => undefined, onFrameUpdate: () => undefined,
    onBrowserLog: ({ text }) => {
      if (!text.startsWith(report)) return;
      const seen = JSON.parse(text.slice(report.length)) as { f: number; texts: DrawnText[] };
      texts.set(seen.f, seen.texts);
    },
  });
  const files = readdirSync(outputDir).sort();
  if (files.length !== frames.length) throw new Error(`${files.length} moments were drawn instead of ${frames.length}`);
  if (!part && frames.some((f) => !texts.has(f))) throw new Error("the page did not say what it drew");
  return { texts, files: files.map((f) => join(outputDir, f)) };
};
