// The screen: every post, where it stands and what is next, in your browser. For looking only.
//   npm run app           opens http://127.0.0.1:4321; Ctrl+C stops it
//   npm run app 5000      at another number, if that one is taken
// It answers only this Mac, changes no file, sends nothing and starts no other command. The pages are
// worked out from the files each time, and load again by themselves when you come back to them.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { cards, detail, filedIn, ideaList, ideasOrWhy, learnedFrom, picturesOf, slugsIn, videoOf } from "./app-data";
import { detailPage, ideasPage, postsPage, resultsPage, sorryPage } from "./app-pages";
import { dayOf, kindIn } from "./next-step";
import { standings } from "./result-rules";
import { readResults } from "./results";

const PORT = 4321;
const MINE = /^(localhost|127\.0\.0\.1)(:\d+)?$/; // another website that points its own name here is refused

type Found = { html: string } | { file: string; type: string } | { steps: string };
const find = async (root: string, url: URL, now: Date): Promise<Found | undefined> => {
  const [what = "", slug = "", n, ...more] = url.pathname.split("/").slice(1);
  if (more.length) return undefined;
  if (!slug && n === undefined) {
    if (what === "") return { html: postsPage(await cards(root, now), ideasOrWhy(root, now), filedIn(root), dayOf(now)) };
    if (what === "ideas") {
      const day = url.searchParams.get("list") ?? undefined, list = ideaList(root, day, now);
      return day && !list ? undefined : { html: ideasPage(list, url.searchParams.get("kind") ?? undefined) };
    }
    if (what === "results") return { html: resultsPage(standings(readResults(root, now)), learnedFrom(root, now)) };
    return undefined;
  }
  if (!slugsIn(root).includes(slug)) return undefined; // so a name is always one folder in topics/
  if (what === "picture" && n && /^[1-9]\d*$/.test(n)) {
    const file = picturesOf(root, slug, kindIn(join(root, "topics", slug))).find((p) => p.n === Number(n))?.file;
    return file ? { file: join(root, file), type: file.endsWith(".png") ? "image/png" : "image/jpeg" } : undefined;
  }
  if (n !== undefined) return undefined;
  if (what === "post") return { html: detailPage(await detail(slug, root, now)) };
  if (what === "video" && existsSync(join(root, videoOf(slug)))) return { file: join(root, videoOf(slug)), type: "video/mp4" };
  const steps = join(root, "out", "packs", slug, "steps.html");
  return what === "steps" && existsSync(steps) ? { steps } : undefined;
};

const PLAIN = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin", "Cache-Control": "no-cache" };
const sendPage = (res: ServerResponse, status: number, html: string) => {
  const tag = `"${createHash("sha256").update(html).digest("hex").slice(0, 16)}"`, nonce = randomBytes(16).toString("base64");
  const body = html.replace("@TAG@", () => tag.replaceAll('"', "&quot;")).replace("@NONCE@", () => nonce);
  res.writeHead(status, { ...PLAIN, "Content-Type": "text/html; charset=utf-8", ETag: tag, "Content-Security-Policy": `default-src 'none'; img-src 'self' data:; media-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
  res.end(body);
};
// A file, or the part of it a player asks for.
const sendFile = (req: IncomingMessage, res: ServerResponse, file: string, type: string) => {
  const { size } = statSync(file), [, a, b] = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "") ?? [];
  const part = a !== undefined && (a || b);
  const from = part ? (a ? Number(a) : Math.max(0, size - Number(b))) : 0, to = part && a && b ? Math.min(Number(b), size - 1) : size - 1;
  if (part && from > to) return void res.writeHead(416, { ...PLAIN, "Content-Range": `bytes */${size}` }).end();
  res.writeHead(part ? 206 : 200, { ...PLAIN, "Content-Type": type, "Content-Length": to - from + 1, "Accept-Ranges": "bytes", ...(part ? { "Content-Range": `bytes ${from}-${to}/${size}` } : {}) });
  if (req.method === "HEAD" || !size) return void res.end();
  createReadStream(file, { start: from, end: to }).on("error", () => res.destroy()).pipe(res);
};

export const appServer = (root: string, clock = () => new Date()): Server =>
  createServer(async (req, res) => {
    if (!MINE.test(req.headers.host ?? "")) return void res.writeHead(403, PLAIN).end("only for this Mac");
    if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405, { ...PLAIN, Allow: "GET, HEAD" }).end("for looking only");
    try {
      const found = URL.canParse(req.url ?? "", "http://localhost") ? await find(root, new URL(req.url!, "http://localhost"), clock()) : undefined;
      if (!found) return sendPage(res, 404, sorryPage("Nothing here", "This post or page isn’t there, or it was filed away."));
      if ("html" in found) return sendPage(res, 200, found.html);
      if ("file" in found) return sendFile(req, res, found.file, found.type);
      // Made by `npm run pack`, with its pictures and its copy buttons inside it.
      res.writeHead(200, { ...PLAIN, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'" });
      res.end(readFileSync(found.steps));
    } catch (e) {
      console.error(e);
      if (res.headersSent) return void res.destroy();
      sendPage(res, 500, sorryPage("This page can’t be shown", (e as Error).message));
    }
  });

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [given, ...more] = process.argv.slice(2), port = given === undefined ? PORT : Number(given);
  if (more.length || !Number.isInteger(port) || port < 1024 || port > 65535) {
    console.error("usage: npm run app [a number from 1024 to 65535]");
    process.exit(1);
  }
  const at = `http://127.0.0.1:${port}`; // not localhost, which can be another program with the same number
  appServer(".")
    .on("error", (e: NodeJS.ErrnoException) => {
      console.error(e.code === "EADDRINUSE" ? `${port} is taken, perhaps by this screen in another window: open ${at}, or npm run app ${port + 1}` : e.message);
      process.exit(1);
    })
    .listen(port, "127.0.0.1", () => {
      console.log(`${at}\nFor looking only. Ctrl+C stops it.`);
      if (process.stdout.isTTY) spawn("open", [at], { stdio: "ignore" }).on("error", () => undefined);
    });
}
