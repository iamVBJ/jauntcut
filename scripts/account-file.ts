// Your accounts by nickname, in accounts.json, and the keys in .env. Both stay on this Mac, out of git.
import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { Service } from "./instagram";
import type { Accounts } from "./post-rules";
import { YouTube } from "./youtube";

// refresh: YouTube's key to that one channel. Instagram's keys are kept by the posting service alone.
export type Saved = Record<string, Accounts[string] & { refresh?: string }>;

// Written beside and moved into place, so a stop can't leave half a file. Only you can read it.
export const writePrivate = (file: string, text: string) => {
  writeFileSync(`${file}.new`, text, { mode: 0o600 });
  chmodSync(`${file}.new`, 0o600);
  renameSync(`${file}.new`, file);
};
export const readAccounts = (file = "accounts.json"): Saved => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Saved) : {});
export const saveAccounts = (all: Saved, file = "accounts.json") => writePrivate(file, `${JSON.stringify(all, null, 2)}\n`);

export const checkNick = (nick: string | undefined, all: Saved): string => {
  if (!nick || !/^[a-z0-9][a-z0-9-]*$/.test(nick)) throw new Error("give the account a nickname of small letters, numbers and dashes, like places-ig");
  if (Object.hasOwn(all, nick)) throw new Error(`${nick} is already ${all[nick].name} on ${all[nick].service}: remove it first, or pick another nickname`);
  return nick;
};
// Adding an account again gives it a new key and keeps its nickname; two nicknames for one account are refused.
export const withAccount = (all: Saved, nick: string, a: Saved[string]): Saved => {
  const twin = Object.entries(all).find(([n, b]) => n !== nick && b.service === a.service && b.id === a.id);
  if (twin) throw new Error(`${a.name} is already here as ${twin[0]}`);
  const old = Object.hasOwn(all, nick) ? all[nick] : undefined;
  if (old && (old.service !== a.service || old.id !== a.id)) throw new Error(`${nick} is ${old.name} on ${old.service}, and this is ${a.name}: remove it first, or pick another nickname`);
  return { ...all, [nick]: a };
};

export const setEnv = (values: Record<string, string>, file = ".env") => {
  const lines = existsSync(file) ? readFileSync(file, "utf8").replace(/\n+$/, "").split("\n") : [];
  for (const [k, v] of Object.entries(values)) {
    const at = lines.findIndex((l) => l.startsWith(`${k}=`));
    if (at < 0) lines.push(`${k}=${v}`);
    else lines[at] = `${k}=${v}`;
  }
  writePrivate(file, `${lines.join("\n")}\n`);
};

export const googleApp = () => {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) throw new Error("no Google app yet: npm run accounts google (docs/posting.md, YouTube)");
  return { id, secret };
};
export const postingService = () => {
  const { POSTER_URL: url, POSTER_KEY: key } = process.env;
  if (!url || !key) throw new Error("no posting service yet: npm run accounts service (docs/posting.md, Instagram)");
  return new Service(url, key);
};
export const channel = (a: Saved[string]) => {
  if (!a.refresh) throw new Error(`${a.name} has no key: add it again`);
  return new YouTube(googleApp(), a.refresh);
};
