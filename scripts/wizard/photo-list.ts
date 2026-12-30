// One at a time at the lists of photos, whichever program it is: the app, a command in a window, another assistant.
// The list is read again once it is one's turn, and written in one step, so nobody writes over what another added.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Photo } from "../photo-rules";
import { openFile } from "../memory";

const WAIT = 30_000; // ms. A turn takes far less: nothing is fetched or drawn in it
// SQLite holds the lock, and the Mac lets go of it when a program ends, also when it breaks off. So none can be left behind.
export const inTurn = <T>(root: string, what: () => T): T => {
  const file = join(root, ".cache", "photos.lock");
  mkdirSync(dirname(file), { recursive: true });
  const db = openFile(file);
  try {
    db.exec(`pragma busy_timeout = ${WAIT}; begin immediate`);
    return what();
  } finally {
    db.close();
  }
};
export const writeWhole = (file: string, body: string | Buffer) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.${process.pid}.new`, body);
  renameSync(`${file}.${process.pid}.new`, file);
};
// Only in turn. `change` gets the list as it is now, and may refuse by throwing: then nothing is written.
export const changeList = (root: string, slug: string, change: (now: Record<string, Photo>) => Record<string, Photo>) =>
  inTurn(root, () => {
    const file = join(root, "topics", slug, "photos.json");
    writeWhole(file, `${JSON.stringify(change(existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Record<string, Photo>) : {}), null, 1)}\n`);
  });
