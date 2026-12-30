// A print of all that decides what a recording costs and says: the words, who reads them, and in what language.
import type { Story } from "../src/story/schema";
import { spokenText } from "../src/story/timing";
import { versionOf } from "./mcp-files";

export const toRecord = (s: Pick<Story, "lines" | "voice" | "language">) => versionOf(JSON.stringify([spokenText(s.lines), s.voice.id, s.language ?? "en"]));
