// The voice service's key in .env: put in, replaced and taken out from Settings. Every other line stays as it
// is, byte for byte, and only you can read the file. The key goes into no message, page or log.
import { chmodSync, existsSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { Refused } from "./wizard/types";

export const VOICE_KEY = "ELEVENLABS_API_KEY";
const at = (root: string) => (existsSync(join(root, ".env")) ? realpathSync(join(root, ".env")) : join(root, ".env"));
const read = (root: string) => (existsSync(join(root, ".env")) ? readFileSync(at(root)) : Buffer.alloc(0));
const OURS = new RegExp(`^\\s*(export\\s+)?${VOICE_KEY}\\s*=`);
const rest = ({ [VOICE_KEY]: _, ...others }: NodeJS.Dict<string>) => JSON.stringify(Object.entries(others).sort());

// For asking the service itself. Never for a page.
export const voiceKey = (root: string): string | undefined => parseEnv(read(root).toString("utf8"))[VOICE_KEY]?.trim() || undefined;
export const hasVoiceKey = (root: string) => voiceKey(root) !== undefined;

const change = (root: string, key: string | undefined) => {
  // One letter for each byte, so that what is not our line is written back as it was, whatever it holds.
  const was = read(root).toString("latin1"), lines = was.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const first = lines.findIndex((l) => OURS.test(l)), kept = lines.filter((l) => !OURS.test(l));
  if (key !== undefined) {
    const end = /\r\n$/.test(lines[0] ?? "") ? "\r\n" : "\n", place = first < 0 ? kept.length : first;
    if (place > 0 && !kept[place - 1].endsWith("\n")) kept[place - 1] += end;
    kept.splice(place, 0, `${VOICE_KEY}=${key}${end}`);
  }
  const now = kept.join(""), before = parseEnv(was), after = parseEnv(now);
  // A value over several lines can hold one that looks like ours. Then nothing is touched.
  if (rest(before) !== rest(after) || after[VOICE_KEY] !== key) throw new Refused(`The key can’t be ${key === undefined ? "removed" : "saved"} from here, because of how the file .env is written. Open .env in the Jauntcut folder with a text editor (press Command + Shift + Period to see it in Finder) and ${key === undefined ? "delete the line with your key yourself" : `write the key there yourself, on a line of its own: ${VOICE_KEY}=your key`}`);
  const file = at(root), next = `${file}.new`; // .env.new is kept out of git too
  rmSync(next, { force: true });
  try {
    writeFileSync(next, Buffer.from(now, "latin1"), { mode: 0o600, flag: "wx" });
    chmodSync(next, 0o600);
    renameSync(next, file);
  } finally {
    rmSync(next, { force: true });
  }
};
export const saveVoiceKey = (root: string, given: string) => {
  const key = given.replace(/^ +| +$/g, "");
  if (!key) throw new Refused("Paste the key first");
  if (/[\r\n\u0085\u2028\u2029]/.test(key)) throw new Refused("A key is one line. Copy it again, without the line break");
  if (!/^[\w.-]{10,300}$/.test(key)) throw new Refused("This doesn’t look like a key: it has only letters, numbers, _ and -. Copy it again");
  change(root, key);
};
export const dropVoiceKey = (root: string) => {
  if (existsSync(join(root, ".env"))) change(root, undefined);
};
