// A post's recordings, so that none that was paid for is lost or paid for twice. In topics/<slug>/takes/:
//   paid-<print>.json    the voice service's answer as it came, kept until the recording is in place
//   <hash>.mp3, .json    every take that was in place, with its times. None is written over
//   recording-<pid>.json who is recording now
//   room-<pid>.part      room on the disk, taken before anything is charged, for the answer to go into
// voice.json holds the hash of its sound (`mp3`). One without it was recorded before there were hashes, and
// counts as it is. voice.json goes into place first, so a sound that does not follow is seen, and brought after.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { closeSync, existsSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Story } from "../../src/story/schema";
import { type Alignment, lineTimes } from "../../src/story/timing";
import { readJson } from "../topic-files";
import { toRecord } from "../voice-print";

export type Paid = { print: string; slug?: string; model: string; recorded: string; answer: string }; // recorded: when, as an ISO time
export const soundPrint = (sound: Buffer) => createHash("sha256").update(sound).digest("hex").slice(0, 12);
export const takesDir = (root: string, slug: string) => join(root, "topics", slug, "takes");
const mp3Of = (root: string, slug: string) => join(root, "public", slug, "voice.mp3");
const jsonOf = (root: string, slug: string) => join(root, "topics", slug, "voice.json");
const paidFile = (root: string, slug: string, print: string) => join(takesDir(root, slug), `paid-${print}.json`);

// All of it is there under its name, or nothing is.
export const putWhole = (file: string, body: string | Buffer, on?: Date) => {
  mkdirSync(dirname(file), { recursive: true });
  const part = `${file}.${process.pid}.part`, to = openSync(part, "w");
  try {
    writeFileSync(to, body);
    fsyncSync(to);
  } catch (e) {
    rmSync(part, { force: true }); // a full disk is not left fuller
    throw e;
  } finally {
    closeSync(to);
  }
  if (on) utimesSync(part, on, on);
  renameSync(part, file);
};
const copyWhole = (from: string, to: string) => putWhole(to, readFileSync(from), statSync(from).mtime);

// ---- what was paid for and is not in place ----
const roomFile = (root: string, slug: string) => join(takesDir(root, slug), `room-${process.pid}.part`);
// Takes the room the answer needs, with some to spare: about a twelfth of a second of sound a letter, and its times.
// Really written, and not of zeros, or a disk may only promise it. Gives back how it is let go.
export const takeRoom = (root: string, slug: string, letters: number) => {
  const dir = takesDir(root, slug), mine = roomFile(root, slug), size = (4 << 20) + letters * 4096, part = randomBytes(1 << 20);
  for (const f of readdirSync(dir)) if (/^room-\d+\.part$/.test(f)) rmSync(join(dir, f)); // of one that was killed: only one records at a time
  const free = () => rmSync(mine, { force: true });
  try {
    const to = openSync(mine, "w");
    try {
      for (let at = 0; at < size; ) at += writeSync(to, part);
      fsyncSync(to);
    } finally {
      closeSync(to);
    }
  } catch (e) {
    free();
    throw new Error(`there is not enough room on the disk to keep a recording, so nothing was recorded or charged. Make at least ${Math.ceil((size * 3) / (1 << 20))} MB free (${(e as Error).message})`);
  }
  return free;
};
// Into the room that was taken; if the disk won't have it there, afresh; and if not that either, outside the project.
const outside = (root: string) => `jauntcut-paid-${createHash("sha256").update(realpathSync(root)).digest("hex").slice(0, 12)}-`;
export const keepPaid = (root: string, slug: string, p: Paid): "here" | "elsewhere" => {
  const room = roomFile(root, slug), file = paidFile(root, slug, p.print), body = JSON.stringify(p), failed: string[] = [];
  const ways: [() => void, "here" | "elsewhere"][] = [
    [() => {
      const to = openSync(room, "r+"), all = Buffer.from(body);
      try {
        for (let at = 0; at < all.length; ) at += writeSync(to, all, at, all.length - at, at);
        ftruncateSync(to, all.length);
        fsyncSync(to);
      } finally {
        closeSync(to);
      }
      renameSync(room, file);
    }, "here"],
    [() => (rmSync(room, { force: true }), putWhole(file, body)), "here"],
    [() => putWhole(join(tmpdir(), `${outside(root)}${p.print}-${slug}.json`), body), "elsewhere"],
  ];
  for (const [way, where] of ways) try {
    way();
    return where;
  } catch (e) {
    failed.push((e as Error).message);
  }
  throw new Error(failed.at(-1));
};
// All that is paid for and kept for this post, wherever that had to be: under its name; in the room it was written
// into, by one that was killed before it had its name; or outside. Only looks, as a page that is opened asks this too.
// Outside it counts for a post that was renamed since, if it is what is asked for.
type Kept = { file: string; p: Paid };
const keptAll = (root: string, slug: string, wanted?: string): Kept[] => {
  const dir = takesDir(root, slug), start = outside(root), gone = (s: string) => !existsSync(join(root, "topics", s)) && !existsSync(join(root, "posted", s));
  const away = readdirSync(tmpdir()).filter((f) => {
    const [, print, of] = f.startsWith(start) ? (/^([0-9a-f]+)-(.+)\.json$/.exec(f.slice(start.length)) ?? []) : [];
    return of && (of === slug || (print === wanted && gone(of)));
  });
  const files = [...(existsSync(dir) ? readdirSync(dir) : []).filter((f) => /^(paid-[0-9a-f]+\.json|room-\d+\.part)$/.test(f)).sort().map((f) => join(dir, f)), ...away.map((f) => join(tmpdir(), f))];
  return files.flatMap((file) => {
    try {
      const p = readJson<Paid>(file);
      return /^[0-9a-f]+$/.test(p.print) ? [{ file, p }] : [];
    } catch {
      return []; // room that was never used, or used up in this very moment
    }
  });
};
export const paidFor = (root: string, slug: string, print: string): Paid | undefined => keptAll(root, slug, print).find((k) => k.p.print === print)?.p;
// Gives each its name among the takes, once there is room. Only for who records, with nobody else recording.
export const bringHome = (root: string, slug: string, print: string) => {
  for (const { file, p } of keptAll(root, slug, print)) {
    const home = paidFile(root, slug, p.print);
    if (file === home) continue;
    try {
      if (!existsSync(home)) putWhole(home, JSON.stringify(p));
      rmSync(file);
    } catch {
      // still no room: it is used from where it is
    }
  }
};
export const heardIn = (p: Paid): { sound: Buffer; heard: Alignment } => {
  try {
    const { audio_base64, alignment: a } = JSON.parse(p.answer) as { audio_base64: string; alignment: Alignment };
    const sound = Buffer.from(audio_base64, "base64"), times = [a.character_start_times_seconds, a.character_end_times_seconds];
    if (sound.length && Array.isArray(a.characters) && times.every((t) => t.length === a.characters.length && t.every(Number.isFinite))) return { sound, heard: a };
  } catch {
    // said below
  }
  throw new Error("what the voice service sent can’t be read");
};
// Kept aside and not used any more, so that recording again is possible, and charged.
export const setAside = (root: string, slug: string, print: string) => {
  bringHome(root, slug, print);
  if (!existsSync(paidFile(root, slug, print))) throw new Error("There is not enough room on the disk to keep it aside. Make some free first");
  renameSync(paidFile(root, slug, print), join(takesDir(root, slug), `unused-${print}-${Date.now()}.json`));
};

// ---- putting it in place ----
export const inPlace = (root: string, slug: string): string | undefined => (statSync(mp3Of(root, slug), { throwIfNoEntry: false })?.isFile() ? soundPrint(readFileSync(mp3Of(root, slug))) : undefined);
// The hash of the sound that these times are of, if they say so.
export const saidIn = (json: string): string | undefined => {
  try {
    return (JSON.parse(json) as { mp3?: string } | null)?.mp3;
  } catch {
    return undefined;
  }
};
// Brings the sound after its times. Done as often as you like, by whoever finds it undone.
const follow = (root: string, slug: string, p: Paid, mp3: string) => {
  if (inPlace(root, slug) !== mp3) copyWhole(join(takesDir(root, slug), `${mp3}.mp3`), mp3Of(root, slug));
  for (const k of keptAll(root, slug, p.print)) if (k.p.print === p.print) rmSync(k.file, { force: true });
};
export const putInPlace = (root: string, slug: string, p: Paid, mp3: string, times: string) => {
  const was = inPlace(root, slug), json = jsonOf(root, slug), kept = (name: string) => join(takesDir(root, slug), name);
  if (was) {
    if (!existsSync(kept(`${was}.mp3`))) copyWhole(mp3Of(root, slug), kept(`${was}.mp3`));
    if (existsSync(json) && !existsSync(kept(`${was}.json`))) copyWhole(json, kept(`${was}.json`));
  }
  putWhole(kept(`${mp3}.json`), times);
  putWhole(json, times); // from here on it is the new one
  follow(root, slug, p, mp3);
};
// What a stop left between the two files: the times are of a sound that is paid for, and it is not there yet. A sound
// that was changed by hand is none of these.
const halfWay = (root: string, slug: string): { p: Paid; mp3: string }[] => {
  const json = jsonOf(root, slug), said = existsSync(json) ? saidIn(readFileSync(json, "utf8")) : undefined;
  return said === undefined ? [] : keptAll(root, slug).flatMap(({ p }) => {
    try {
      const mp3 = soundPrint(heardIn(p).sound);
      return said === mp3 && existsSync(join(takesDir(root, slug), `${mp3}.mp3`)) ? [{ p, mp3 }] : [];
    } catch {
      return []; // it can't be read, so it never went into place
    }
  });
};
export const isHalfWay = (root: string, slug: string) => halfWay(root, slug).some(({ mp3 }) => inPlace(root, slug) !== mp3);
// Finishes that, and says of which prints. For commands only: a page that is opened changes no file.
export const mend = (root: string, slug: string): string[] => halfWay(root, slug).map(({ p, mp3 }) => (follow(root, slug, p, mp3), p.print));
// What is paid for and waits to be used for these words by this narrator, and why it can't be.
export const waiting = (root: string, slug: string, s: Story): { recorded: Date; wrong?: string } | undefined => {
  const p = paidFor(root, slug, toRecord(s));
  if (!p) return undefined;
  try {
    lineTimes(s.lines, heardIn(p).heard);
    return { recorded: new Date(p.recorded) };
  } catch (e) {
    return { recorded: new Date(p.recorded), wrong: (e as Error).message };
  }
};

// ---- one recording at a time ----
// When a process began, by which one with a number used again is told apart. In one time zone, or the same process
// would be another to a program started with its own. Undefined: it is not there.
const beganAt = (pid: number): string | undefined => {
  try {
    process.kill(pid, 0);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EPERM") return undefined;
  }
  try {
    return execFileSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" }, stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch (e) {
    return (e as { status?: number }).status ? undefined : "unknown"; // ended in between, or ps itself can't run
  }
};
const marks = (root: string, slug: string) => {
  const dir = takesDir(root, slug);
  return (existsSync(dir) ? readdirSync(dir) : []).flatMap((f) => {
    const pid = Number(/^recording-(\d+)\.json$/.exec(f)?.[1]);
    if (!pid || pid === process.pid) return [];
    const began = beganAt(pid);
    try {
      const was = (JSON.parse(readFileSync(join(dir, f), "utf8")) as { began: string }).began;
      return [{ file: join(dir, f), alive: !!began && (began === was || began === "unknown" || was === "unknown") }];
    } catch {
      return []; // it ended just now
    }
  });
};
export const recordingNow = (root: string, slug: string) => marks(root, slug).some((m) => m.alive);
// Each says that it is there before it looks for others, so of two at once at least one sees the other.
export const recordAlone = (root: string, slug: string) => {
  const mine = join(takesDir(root, slug), `recording-${process.pid}.json`);
  process.on("exit", () => rmSync(mine, { force: true }));
  putWhole(mine, JSON.stringify({ began: beganAt(process.pid) }));
  if (recordingNow(root, slug)) throw new Error("a recording of this post is still running, so nothing was recorded or charged. Try again when it has ended");
  for (const m of marks(root, slug)) rmSync(m.file, { force: true }); // of those that were killed
};
