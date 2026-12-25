// The accounts posts can go to. The guide is docs/posting.md.
//   npm run accounts                             lists them, and whether their keys still work
//   npm run accounts add youtube <nickname>      opens Google's sign-in, once for each channel
//   npm run accounts add instagram <nickname>    asks for the key from Meta's dashboard, unseen
//   npm run accounts remove <nickname>
//   npm run accounts google                      saves your Google app's ID and secret, needed once
//   npm run accounts service                     puts the Instagram service in your Cloudflare account, needed once
// Adding an account again gives it a new key. No key is ever shown.
import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { channel, checkNick, googleApp, postingService, readAccounts, saveAccounts, setEnv, withAccount } from "./account-file";
import { Service } from "./instagram";
import { signIn } from "./youtube";

// Reads a line without showing it, typed or piped in.
const askUnseen = (question: string): Promise<string> => new Promise((ok, no) => {
  const { stdin, stdout } = process;
  let text = "";
  stdout.write(question);
  if (stdin.isTTY) stdin.setRawMode(true);
  const done = () => { if (stdin.isTTY) stdin.setRawMode(false); stdin.pause(); stdin.removeAllListeners(); stdout.write("\n"); };
  stdin.setEncoding("utf8").on("data", (d: string) => {
    for (const c of d) {
      if (c === "\u0003") return done(), no(new Error("stopped, nothing saved"));
      if (c === "\r" || c === "\n") return done(), text.trim() ? ok(text.trim()) : no(new Error("nothing was given, nothing saved"));
      text = c === "\u007f" ? text.slice(0, -1) : text + c;
    }
  }).on("end", () => { done(); text.trim() ? ok(text.trim()) : no(new Error("nothing was given, nothing saved")); });
});

const wrangler = (args: string[], input?: string) => {
  const r = spawnSync("npx", ["wrangler@4", ...args, "--config", "poster/wrangler.jsonc"], { encoding: "utf8", input, stdio: [input === undefined ? "inherit" : "pipe", "pipe", "inherit"] });
  if (r.status !== 0) throw new Error(`Cloudflare's tool stopped:\n${r.stdout}`);
  return r.stdout;
};

(async () => {
  const [what, service, nick] = process.argv.slice(2), all = readAccounts();
  if (!what) {
    let wrong = 0;
    const held = Object.values(all).some((a) => a.service === "instagram") ? await postingService().list().catch((e: Error) => e) : undefined;
    for (const [n, a] of Object.entries(all)) {
      let state = "works";
      try {
        if (a.service === "youtube") await channel(a).json("/channels?part=id&mine=true");
        else {
          if (held instanceof Error) throw held;
          const there = held!.accounts.find((x) => x.id === a.id);
          if (!there) throw new Error("the posting service has no key for it: add it again");
          if (there.trouble) throw new Error(there.trouble);
          state = there.until ? `key good until ${new Date(there.until).toLocaleDateString("en-GB", { dateStyle: "medium" })}, renewed by itself` : "key new, renewed by itself from tomorrow";
        }
      } catch (e) { state = `FAIL  ${(e as Error).message}`; wrong++; }
      console.log(`${n.padEnd(18)} ${a.service.padEnd(10)} ${a.name.padEnd(24)} ${state}`);
    }
    console.log(`${Object.keys(all).length} accounts, ${wrong} with a problem`);
    process.exit(wrong ? 1 : 0);
  }
  if (what === "add" && (service === "youtube" || service === "instagram")) {
    if (!Object.hasOwn(all, nick ?? "")) checkNick(nick, all);
    if (service === "youtube") {
      const app = googleApp();
      console.log("Sign in on the Google page that opens, and pick the channel.");
      const a = await signIn(app, (url) => execFileSync("open", [url]));
      saveAccounts(withAccount(all, nick, { service, ...a }));
      console.log(`${nick} is ${a.name} on YouTube`);
    } else {
      const holder = postingService(), a = await holder.addAccount(await askUnseen("Paste the key from Meta's dashboard (it stays hidden), then press Return: "));
      saveAccounts(withAccount(all, nick, { service, ...a }));
      console.log(`${nick} is ${a.name} on Instagram`);
    }
  } else if (what === "remove") {
    const a = Object.hasOwn(all, service ?? "") ? all[service] : undefined;
    if (!a) throw new Error(`no account called ${service}`);
    if (a.service === "instagram") await postingService().removeAccount(a.id).catch((e: Error) => { if (!/no Instagram account/.test(e.message)) throw e; });
    delete all[service];
    saveAccounts(all);
    console.log(`${service} (${a.name}) is removed here. To take the permission itself away: ${a.service === "youtube" ? "myaccount.google.com/permissions" : "Instagram, Settings, Website permissions, Apps and websites"}`);
  } else if (what === "google") {
    const id = await askUnseen("Paste the client ID (it stays hidden): "), secret = await askUnseen("Paste the client secret (it stays hidden): ");
    if (!id.endsWith(".apps.googleusercontent.com")) throw new Error("a client ID ends in .apps.googleusercontent.com: nothing saved");
    setEnv({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret });
    console.log("saved in .env. Next: npm run accounts add youtube <nickname>");
  } else if (what === "service") {
    const url = /https:\/\/[^\s]+\.workers\.dev/.exec(wrangler(["deploy"]))?.[0];
    if (!url) throw new Error("it was put in place, but Cloudflare did not say its address: look under Workers in the Cloudflare dashboard, and set POSTER_URL in .env");
    const key = process.env.POSTER_KEY ?? randomBytes(32).toString("base64url"); // run again to update it: the key stays
    wrangler(["secret", "put", "POSTER_KEY"], key);
    setEnv({ POSTER_URL: url, POSTER_KEY: key });
    // A new key takes a moment to reach it.
    for (let n = 0; ; n++) {
      try { await new Service(url, key).list(); break; } catch (e) { if (n === 10) throw e; await new Promise((ok) => setTimeout(ok, 3000)); }
    }
    console.log(`the posting service runs at ${url}. Next: npm run accounts add instagram <nickname>`);
  } else throw new Error("usage: npm run accounts [add youtube|instagram <nickname>] [remove <nickname>] [google] [service]");
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
