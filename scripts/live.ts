// Plays a post in the app without making it: the page of src/live.tsx, put together in a moment from the files as
// they are now. A design is code that nobody may have read, and here it runs in the person's own browser. So:
// - it gets an address of its own, another port, and the app shows it in a sandboxed frame. To the browser that is
//   another website: it can't read the app's pages, or the secret in them that every button needs
// - it may load only its own folder here, and send nothing anywhere: the policy below. The app's page lets that
//   frame show this address alone (sendPage in app.ts), so it can't leave with what it knows either
// - only what the post plays is handed over: its photos, its voice and sounds, and the typefaces
// - what is put together holds src/, packages and the post's own folder, as in walls.ts
// Nothing is run here in Node, and nothing is written.
import { randomBytes } from "node:crypto";
import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join, resolve, sep } from "node:path";
import { build, type Plugin } from "esbuild";
import { listCode, postsIn } from "./topic-list";
import type { Live } from "./wizard/types";

const inside = (dir: string, p: string) => p === dir || p.startsWith(dir + sep);
const ownOnly = (slug: string): Plugin => ({
  name: "own files",
  setup(b) {
    const ours = ["node_modules", "src", join("topics", slug)].filter((d) => existsSync(d)).map((d) => realpathSync(d));
    b.onLoad({ filter: /.*/ }, ({ path }) => (ours.some((d) => inside(d, realpathSync(path))) ? undefined : { errors: [{ text: `${JSON.stringify(path.slice(0, 120))} is not for a page: it holds src/, packages and the post's own folder` }] }));
  },
});
// The code of the page of one post. `base`: where its files are.
export const liveCode = async (slug: string, base: string): Promise<Buffer> => {
  const posts = postsIn(slug);
  if (!posts.stories.length && !posts.carousels.length) throw new Error(posts.left[0] ?? "There is no design yet");
  const made = await build({
    stdin: { contents: `${listCode({ ...posts, reels: [] }, ".", true)}\nimport { play } from "./src/live";\nplay(stories, carousels);`, resolveDir: resolve("."), loader: "tsx" },
    banner: { js: `window.remotion_staticBase=${JSON.stringify(`${base}/public`)};` },
    bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic", minify: true, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "silent", plugins: [ownOnly(slug)],
  });
  return Buffer.from(made.outputFiles[0].contents);
};
const says = (e: unknown) => String((e as { errors?: { text: string }[] }).errors?.[0]?.text ?? (e as Error).message);
const TYPES: Record<string, string> = { jpg: "image/jpeg", mp3: "audio/mpeg", wav: "audio/wav", woff2: "font/woff2" };
const HTML = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Preview</title><style>html,body,#live{margin:0;height:100%;overflow:hidden;background:transparent}</style><div id="live"></div><script src="live.js"></script></html>';

// `appPort`: the app's own, the only one that may show the frame.
export const makeLive = (root: string, appPort: () => number | undefined): Live & { origin(): string | undefined; close(): Promise<void> } => {
  const token = randomBytes(24).toString("base64url"); // so that no other website can guess the address
  let server: Server | undefined, up: Promise<string> | undefined, origin: string | undefined;
  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const plain = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "no-store" };
    const none = (status = 404) => void res.writeHead(status, plain).end();
    if (`http://${req.headers.host}` !== origin) return none(403);
    if (req.method !== "GET" && req.method !== "HEAD") return none(405);
    const [, given, slug = "", ...rest] = new URL(req.url ?? "", origin).pathname.split("/"), what = rest.join("/");
    if (given !== token || !/^[a-z0-9-]+$/.test(slug) || !existsSync(join("topics", slug))) return none();
    const base = `/${token}/${slug}`, own = `${origin}${base}/`;
    if (what === "") {
      const app = appPort(), by = app === undefined ? "'none'" : `http://127.0.0.1:${app} http://localhost:${app}`;
      return void res.writeHead(200, { ...plain, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `default-src 'none'; script-src ${own}live.js; style-src 'unsafe-inline'; img-src ${own} data: blob:; media-src ${own} data:; font-src ${own}; connect-src ${own}; base-uri 'none'; form-action 'none'; frame-ancestors ${by}` }).end(HTML);
    }
    if (what === "live.js") {
      const code = await liveCode(slug, base).catch((e) => `parent.postMessage({live:{wrong:${JSON.stringify(says(e).slice(0, 300))}}},"*")`);
      return void res.writeHead(200, { ...plain, "Content-Type": "text/javascript; charset=utf-8" }).end(code);
    }
    const file = /^public\/fonts\/[a-z0-9-]+\.woff2$/.test(what) || (what.startsWith(`public/${slug}/`) && /^(photos\/[a-z0-9-]+\.jpg|voice\.mp3|bed\.wav)$/.test(what.slice(`public/${slug}/`.length))) ? what : undefined;
    const real = file && existsSync(file) ? realpathSync(file) : undefined;
    if (!real || !inside(realpathSync("public"), real) || !statSync(real).isFile()) return none();
    const size = statSync(real).size, [, a, b] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? "") ?? [], from = Number(a ?? 0), to = b ? Math.min(Number(b), size - 1) : size - 1; // a player jumps about in a sound
    if (from > to) return void res.writeHead(416, { ...plain, "Content-Range": `bytes */${size}` }).end();
    res.writeHead(a === undefined ? 200 : 206, { ...plain, "Content-Type": TYPES[file!.split(".").at(-1)!], "Content-Length": to - from + 1, "Accept-Ranges": "bytes", ...(a === undefined ? {} : { "Content-Range": `bytes ${from}-${to}/${size}` }) });
    if (req.method === "HEAD") return void res.end();
    createReadStream(real, { start: from, end: to }).on("error", () => res.destroy()).pipe(res);
  };
  const start = () => (up ??= new Promise<string>((ok, no) => {
    // The list of posts and the packages are found from where the app was started.
    if (realpathSync(root) !== realpathSync(".")) return no(new Error("A post plays only where Jauntcut was started"));
    server = createServer((req, res) => void answer(req, res).catch((e) => (console.error(e), res.headersSent ? res.destroy() : res.writeHead(500).end())));
    server.once("error", no).listen(0, "127.0.0.1", () => ok((origin = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`)));
  }).catch((e) => ((up = undefined), Promise.reject(e))));
  return {
    origin: () => origin,
    at: async (slug, version) => `${await start()}/${token}/${slug}/?v=${encodeURIComponent(version)}`,
    close: () => new Promise((ok) => (server ? (server.close(() => ok()), server.closeAllConnections()) : ok())),
  };
};
