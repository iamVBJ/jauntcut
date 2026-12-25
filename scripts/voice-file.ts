// A story's recorded voice timings, refused if its words have changed since.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../src/story/schema";
import { type Alignment, lineTimes, type LineTime } from "../src/story/timing";

export const readVoice = (story: Story): { lines: LineTime[]; alignment: Alignment } => {
  const voice = JSON.parse(readFileSync(join("topics", story.slug, "voice.json"), "utf8"));
  lineTimes(story.lines, voice.alignment);
  return voice;
};
