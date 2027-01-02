// Asks public sources politely: one request a second to each site, answers kept for the day,
// and everything that could not be read listed in `unread`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PAUSE = 1000;
const LONGEST_WAIT = 60;

const now = new Date();
export const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, "0")).join("-"); // here, as a person would write it
export const wikiToday = now.toISOString().slice(0, 10); // Wikipedia's days begin and end in London
export const unread: string[] = [];

// A file is there whole or not at all: this may be stopped at any moment, and half an answer would be taken for the answer all day.
export const putWhole = (file: string, text: string) => {
  const part = `${file}.${process.pid}.part`;
  writeFileSync(part, text);
  renameSync(part, file);
};
// The answers of a day are of no use after it. Two weeks of them are left.
const KEEP_DAYS = 14;
export const forgetOld = () => {
  const dir = join(".cache", "ideas"), since = new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  for (const d of existsSync(dir) ? readdirSync(dir) : []) if (/^\d{4}-\d\d-\d\d$/.test(d) && d < since) rmSync(join(dir, d), { recursive: true, force: true });
};

// A long round says how far it is, every 25 answers it had to ask for.
const EVERY = 25;
let tells = false, asked = 0;
export const tellHowFar = () => void (tells = true);

const turns = new Map<string, Promise<unknown>>();
const inTurn = (url: string) => {
  const { host } = new URL(url), turn = (turns.get(host) ?? Promise.resolve()).then(() => new Promise((r) => setTimeout(r, PAUSE)));
  turns.set(host, turn);
  return turn;
};

// `keep`: for answers that do not change from week to week, such as 25-year climate averages.
export const get = async (what: string, url: string, { keep = false, seconds = 20 } = {}): Promise<string | null> => {
  const cache = join(".cache", "ideas", keep ? "kept" : today);
  const file = join(cache, createHash("sha1").update(url).digest("hex"));
  if (existsSync(file)) return readFileSync(file, "utf8");
  let said = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    await inTurn(url);
    let wait = 5;
    try {
      const res = await fetch(url, { headers: { "User-Agent": "topic-research/0.1" }, signal: AbortSignal.timeout(seconds * 1000) });
      const body = await res.text();
      // Wikipedia's query API reports some failures inside a normal answer.
      if (res.ok && !body.startsWith('{"error"')) {
        mkdirSync(cache, { recursive: true });
        putWhole(file, body);
        if (++asked % EVERY === 0 && tells) console.log(`${asked} pages read`);
        return body;
      }
      said = res.ok ? body.slice(0, 120) : `HTTP ${res.status}`;
      wait = Number(res.headers.get("retry-after")) || 5;
      if (res.status === 404 || wait > LONGEST_WAIT) break;
    } catch (e) {
      said = (e as Error).message;
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, wait * 1000));
  }
  unread.push(`${what} (${said})`);
  return null;
};
