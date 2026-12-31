// Copies what can't be made again to a folder of your choice: what is remembered (jauntcut.db), the posts and all
// that belongs to them. Never a key. The copy is an ordinary folder, and nothing in it is needed by Jauntcut.
import { copyFile, lstat, mkdir, readdir, rename, rm, statfs, utimes } from "node:fs/promises";
import { constants, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, sep } from "node:path";
import { DB, type Memory, openFile } from "./memory";
import { Refused } from "./wizard/types";

const PARTS = ["topics", "ideas", "public", "posted", "out/packs", ".cache/designs", ".cache/mcp", ".cache/wizard", ".cache/styles"]; // the designs and files a post had before, the photo searches written with its words, and the thumbnails of learned styles, are nowhere else
const ALONE = ["places.json"]; // files of their own beside these folders
// What is never copied, for who reads what was.
export const NOT_IN_IT = "Not included: clips in inbox, songs in music, finished videos in out, files Jauntcut can make or download again, and your key. Copy the clips, songs and videos yourself if you want to keep them.";
const KEYS = /^(\.env(\..*)?|accounts\.json.*)$/i; // .env itself is beside these folders, but a copy of it may be in one
const OFF = /^\.DS_Store$/;
const ROOM = 50e6; // to spare on the disk

type File = { file: string; bytes: number };
export type Copied = { what: string; files: number; bytes: number };
export type Backup = { dir: string; copied: Copied[]; bytes: number; left: string[] }; // left: what is there and was not copied, and why

const filesIn = async (root: string, dir: string, left: string[]): Promise<File[]> => {
  const all: File[] = [], names = await readdir(join(root, dir)).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  for (const name of names.sort()) {
    const file = join(dir, name), is = await lstat(join(root, file));
    if (KEYS.test(name)) left.push(`${file}: it can hold keys`);
    else if (is.isSymbolicLink()) left.push(`${file}: it only points to something kept elsewhere`);
    else if (is.isDirectory()) all.push(...(await filesIn(root, file, left)));
    else if (is.isFile() && !OFF.test(name)) all.push({ file, bytes: is.size });
  }
  return all;
};
const everything = async (root: string) => {
  const left: string[] = [], parts: { what: string; files: File[] }[] = [];
  for (const what of PARTS) parts.push({ what, files: await filesIn(root, what, left) });
  for (const what of ALONE) {
    const is = await lstat(join(root, what)).catch(() => undefined);
    if (is?.isSymbolicLink()) left.push(`${what}: it only points to something kept elsewhere`);
    else if (is?.isFile()) parts.push({ what, files: [{ file: what, bytes: is.size }] });
  }
  return { parts: parts.filter((p) => p.files.length), left };
};
const sum = (files: File[]) => files.reduce((n, f) => n + f.bytes, 0);
const sizeOfMemory = (root: string) => [DB, `${DB}-wal`].reduce((n, f) => n + (statSync(join(root, f), { throwIfNoEntry: false })?.size ?? 0), 0);
// About how many bytes a backup takes.
export const backupSize = async (root: string): Promise<number> => (await everything(root)).parts.reduce((n, p) => n + sum(p.files), sizeOfMemory(root));

// The real address of a folder, whatever links or small letters it was given with.
const folderAt = (root: string, to: string) => {
  if (!isAbsolute(to)) throw new Refused("Enter the full folder path, starting with / or ~");
  if (!statSync(to, { throwIfNoEntry: false })?.isDirectory()) throw new Refused("This folder does not exist. Create it in Finder first");
  const real = realpathSync.native(to), mine = realpathSync.native(root);
  if (real === mine || real.startsWith(mine + sep)) throw new Refused("Choose a folder outside the Jauntcut folder");
  return real;
};
const two = (n: number) => String(n).padStart(2, "0");
const named = (d: Date) => `jauntcut-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
const isThere = (path: string) => lstat(path).then(() => true, () => false);

export const backUp = async (memory: Memory, root: string, to: string, now: Date): Promise<Backup> => {
  const place = folderAt(root, to), { parts, left } = await everything(root), needed = parts.reduce((n, p) => n + sum(p.files), sizeOfMemory(root));
  const disk = await statfs(place), room = disk.bavail * disk.bsize;
  if (room < needed + ROOM) throw new Refused(`Not enough space in ${to}. The copy needs ${Math.ceil((needed + ROOM) / 1e6)} MB and ${Math.floor(room / 1e6)} MB are free`);
  let dir = join(place, named(now));
  for (let n = 2; (await isThere(dir)) || (await isThere(`${dir}-unfinished`)); n++) dir = join(place, `${named(now)}-${n}`);
  // It has its name only once all of it is there.
  const making = `${dir}-unfinished`;
  await mkdir(making); // refuses one that is there
  try {
    const db = join(making, DB);
    memory.db.prepare("vacuum into ?").run(db); // as it is at this moment, also while others write in it
    const copy = openFile(db, true);
    try {
      const said = Object.values(copy.prepare("pragma quick_check").get() ?? {})[0];
      if (said !== "ok") throw new Error(`the copy of ${DB} is not right: ${said}`);
    } finally {
      copy.close();
    }
    const copied: Copied[] = [{ what: DB, files: 1, bytes: statSync(db).size }];
    for (const { what, files } of parts) {
      let bytes = 0;
      for (const { file } of files) {
        const from = join(root, file), at = join(making, file), before = await lstat(from);
        await mkdir(dirname(at), { recursive: true });
        await copyFile(from, at, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
        await utimes(at, before.atime, before.mtime); // a finished post older than its own files would count as out of date
        const now = await lstat(at);
        if (now.size !== before.size) throw new Error(`${file} changed while it was copied`);
        bytes += now.size;
      }
      copied.push({ what, files: files.length, bytes });
    }
    await rename(making, dir);
    return { dir, copied, bytes: copied.reduce((n, c) => n + c.bytes, 0), left };
  } catch (e) {
    await rm(making, { recursive: true, force: true });
    throw new Refused(`Nothing was backed up: ${(e as Error).message}`);
  }
};
