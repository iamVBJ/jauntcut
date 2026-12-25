// Checks the list of accounts and where keys are kept. No network.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkNick, readAccounts, type Saved, saveAccounts, setEnv, withAccount } from "./account-file";

const dir = () => mkdtempSync(join(tmpdir(), "acc-"));
const places = { service: "instagram" as const, id: "17", name: "places.daily" }, tube = { service: "youtube" as const, id: "UC1", name: "Places", refresh: "r1" };

test("accounts are kept by nickname, readable by you alone", () => {
  const file = join(dir(), "accounts.json");
  assert.deepEqual(readAccounts(file), {});
  saveAccounts({ "places-ig": places, "places-yt": tube }, file);
  assert.deepEqual(readAccounts(file), { "places-ig": places, "places-yt": tube });
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test("a nickname is short and used once", () => {
  assert.equal(checkNick("places-ig", {}), "places-ig");
  for (const bad of [undefined, "", "Places", "a b", "-a", "../x"]) assert.throws(() => checkNick(bad, {}), /nickname/, String(bad));
  assert.throws(() => checkNick("a", { a: places }), /already places\.daily/);
  assert.equal(checkNick("constructor", {}), "constructor");
});

test("adding again renews the key; another account can't slip in under the same nickname", () => {
  const all: Saved = { yt: tube };
  assert.equal(withAccount(all, "yt", { ...tube, refresh: "r2" }).yt.refresh, "r2");
  assert.equal(all.yt.refresh, "r1");
  assert.throws(() => withAccount(all, "yt", { ...tube, id: "UC2", name: "Other" }), /yt is Places on youtube, and this is Other/);
  assert.throws(() => withAccount(all, "second", tube), /already here as yt/);
});

test("a key is set in .env without touching the others", () => {
  const file = join(dir(), ".env");
  setEnv({ A: "1" }, file);
  assert.equal(readFileSync(file, "utf8"), "A=1\n");
  writeFileSync(file, "# mine\nVOICE=x=y\nA=1\n");
  setEnv({ A: "2", B: "3" }, file);
  assert.equal(readFileSync(file, "utf8"), "# mine\nVOICE=x=y\nA=2\nB=3\n");
  assert.equal(statSync(file).mode & 0o777, 0o600);
});
