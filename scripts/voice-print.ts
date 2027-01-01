// A print of all that decides what a recording costs and says: the words, who reads them, and in what language.
import type { Story } from "../src/story/schema";
import { spokenText, type StoryLine } from "../src/story/timing";
import { versionOf } from "./mcp-files";

export const MODEL = "eleven_v4"; // the service's, for every recording
export const toRecord = (s: Pick<Story, "lines" | "voice" | "language">) => versionOf(JSON.stringify([spokenText(s.lines), s.voice.id, s.language ?? "en"]));
// The same of one line that is recorded on its own. Never the same print as a whole text has, also where that is one line.
export const lineToRecord = (l: StoryLine, s: Pick<Story, "voice" | "language">) => versionOf(JSON.stringify(["line", spokenText([l]), s.voice.id, s.language ?? "en", MODEL]));
