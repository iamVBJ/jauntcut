// Opens what a command draws with: the page, the server it comes from, and the browser, inside the walls
// of browser.sb and walls.ts. Every command that draws goes through here, but for `remotion render` in
// render.sh, which gets the same walls from remotion.config.ts.
//   const drawing = await startDrawing(slug)   a post with a design: the page holds that one alone
//   const drawing = await startDrawing()       footage reels: no design is in the page
// Give drawing.on to renderStill() and the others, or open one browser for many pictures with drawing.open().
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ensureBrowser, openBrowser } from "@remotion/renderer";
import { waitForAnswer } from "./answer";
import { makeBundle, type STORY_GL } from "./bundle";
import { BROWSER, partOf, shortEnv, wallRemotion } from "./walls";

type Serve = (asked: unknown, answer: unknown, of: { public: string }) => Promise<void>;

// The page of a design gets a server of its own. Remotion's would do, but it opens a new one on a new port
// for every picture, and the browser may reach one port only. This one also has no /proxy, where Remotion's
// fetches a video from any address for the page.
const serve = async (dir: string): Promise<number> => {
  const { was: answer } = partOf<Serve>("serve-handler/index", "serveHandler");
  const server = createServer((req, res) => {
    answer(req, res, { public: dir }).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((ok, no) => server.once("error", no).listen(0, "127.0.0.1", () => ok()));
  server.unref(); // it does not keep a finished command waiting
  return (server.address() as AddressInfo).port;
};

export const startDrawing = async (slug?: string) => {
  shortEnv();
  wallRemotion();
  waitForAnswer();
  await ensureBrowser(); // the first time it is fetched, by Remotion and not by the page
  const dir = await makeBundle(slug), port = slug === undefined ? undefined : await serve(dir);
  process.env.DRAW_PORT = port === undefined ? "*" : String(port); // for browser.sh, and walls.ts
  const on = { serveUrl: port === undefined ? dir : `http://localhost:${port}/`, browserExecutable: BROWSER };
  return { on, open: (gl?: typeof STORY_GL) => openBrowser("chrome", { browserExecutable: BROWSER, ...(gl ? { chromiumOptions: { gl } } : {}) }) };
};
