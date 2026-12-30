// A story's recorded voice timings, refused if its words have changed since.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Story } from "../src/story/schema";
import { lineTimes, type Voice } from "../src/story/timing";
import { mend } from "./wizard/takes";

export const readVoice = (story: Story): Voice => {
  mend(".", story.slug); // a stop between the times and the sound: the sound is brought after them first
  const file = join("topics", story.slug, "voice.json");
  if (!existsSync(file)) throw new Error(`no voice is recorded yet: npm run voice ${story.slug}`);
  const voice = JSON.parse(readFileSync(file, "utf8")) as Voice;
  lineTimes(story.lines, voice.alignment);
  return voice;
};
