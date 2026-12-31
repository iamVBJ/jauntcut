// What keeps a design where it belongs, on the side of Node. A design (scenes.tsx, slides.tsx) is code that
// nobody may have read. It runs in the browser that draws and nowhere else, and that browser is locked in
// (browser.sb). But Remotion and webpack work outside it, for the page, and trust what they are told:
// - Remotion fetches whatever address the page names, and writes files under names the page gives them.
//   wallRemotion() lets it fetch only from the drawing's own server, and write nothing for the page
// - webpack runs the loaders an import names, and puts any file an import names into the page.
//   OwnFiles lets a design bring in only src/, packages and its own folder, and no loader
// drawing.ts and remotion.config.ts put these up. If Remotion changes so that one no longer fits, it stops
// here with the reason, and nothing is drawn. sandbox_test.ts checks that each of them holds.
import { realpathSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { RenderInternals } from "@remotion/renderer";
import type { WebpackOverrideFn } from "@remotion/bundler";
import type { Compiler } from "webpack";

export const BROWSER = resolve("scripts/browser.sh"); // in place of the browser, wherever Remotion opens one
const RENDERER = dirname(require.resolve("@remotion/renderer"));
// A part of Remotion that it does not offer by name.
export const partOf = <T>(file: string, name: string): { all: Record<string, T>; was: T } => {
  const all = require(join(RENDERER, file)) as Record<string, T>;
  if (typeof all[name] !== "function") throw new Error(`Remotion has no ${name} in ${file} any more, which scripts/walls.ts holds back: nothing is drawn until that is looked at again`);
  return { all, was: all[name] };
};

// ---- the environment ----
// All that the commands that draw need of it, for themselves and what they start. No keys. The proxy is for
// fetching the browser the first time; the browser itself gets next to nothing (browser.sh).
const KEEP = /^(PATH|HOME|USER|LOGNAME|SHELL|TMPDIR|LANG|LC_\w+|TERM|COLORTERM|NO_COLOR|FORCE_COLOR|CI|PWD|TZ|NODE_OPTIONS|NODE_ENV|NODE_TEST_CONTEXT|ESBUILD_\w+|npm_config_\w+|(HTTPS?|NO|ALL)_PROXY|(https?|no|all)_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_(FILE|DIR)|PART_OF_RUN|DRAW_PORT)$/;
export const shortEnv = () => {
  for (const name of Object.keys(process.env)) if (!KEEP.test(name)) delete process.env[name];
};

// ---- Remotion ----
// Whether an address is one of the drawing's own server. DRAW_PORT is its port, or * for a page with no design.
const own = (url: string, folder = "/"): boolean => {
  if (!URL.canParse(url)) return false;
  const u = new URL(url), port = process.env.DRAW_PORT;
  return u.protocol === "http:" && u.hostname === "localhost" && !!port && (port === "*" || u.port === port) && u.pathname.startsWith(folder);
};
const short = (what: unknown) => JSON.stringify(String(what).slice(0, 120));
type Asked = { src: string };
type Told = Record<string, unknown>;
let up = false;
export const wallRemotion = () => {
  if (up) return;
  up = true;
  // Every address it reads for the page: a video, a sound, the code behind an error.
  const read = partOf<(url: string, ...more: unknown[]) => Promise<unknown>>("assets/read-file", "readFile");
  read.all.readFile = async (url, ...more) => {
    if (!own(url)) throw new Error(`the page asked for ${short(url)}, which is not its own`);
    return read.was(url, ...more);
  };
  // The same for what it hands to ffmpeg, which may also come as text in the address itself (data:).
  const fetched = partOf<(asked: Asked) => Promise<string>>("assets/download-and-map-assets-to-file", "downloadAsset");
  fetched.all.downloadAsset = async (asked) => {
    if (!asked.src.startsWith("same-as-") && !own(asked.src, "/public/")) throw new Error(`the page asked for ${short(asked.src)}, which is not in its public folder`);
    return fetched.was(asked);
  };
  // What a page says is in a frame. Two kinds are written to disk under a name of the page's choosing
  // ("artifact" and "inline-audio"), and words end up in a command for ffmpeg. So only sounds and videos
  // are let through, and of those only an address and numbers.
  const told = partOf<(...a: unknown[]) => Promise<Told[]>>("collect-assets", "collectAssets");
  told.all.collectAssets = async (...a) => {
    const all = await told.was(...a);
    if (!Array.isArray(all)) throw new Error("the page did not say what is in the frame");
    for (const asset of all) {
      if (asset.type !== "audio" && asset.type !== "video") throw new Error(`the page wants to hand over a file (${short(asset.type)}), which no post may do`);
      // Remotion itself writes "same-as-..." for one it had before, but later. From a page it would pass for the name of a file.
      if (!own(String(asset.src), "/public/")) throw new Error(`the page wants the sound of ${short(asset.src)}, which is not in its public folder`);
      for (const [name, value] of Object.entries(asset)) if (typeof value === "string" ? !["type", "id", "src"].includes(name) : value !== null && !["number", "boolean", "undefined"].includes(typeof value)) throw new Error(`the page says something odd about a sound or video: ${short(name)}`);
    }
    return all;
  };
  // Whoever opens a browser gets the locked-in one. Remotion opens another by itself when one crashes half
  // way, and would take its own for that.
  const opened = partOf<(o: Told) => Promise<unknown>>("open-browser", "internalOpenBrowser");
  opened.all.internalOpenBrowser = (o) => opened.was({ ...o, browserExecutable: BROWSER });
  // Its servers, the studio's too, answer this Mac only. By default they answer the whole network.
  const ports = RenderInternals.getPortConfig(false);
  ports.host = "127.0.0.1";
  ports.hostsToTry = ["::1", "127.0.0.1", "::", "0.0.0.0"]; // where a port has to be free. The last two find a program that has it on all addresses
  if (RenderInternals.getPortConfig(false).host !== "127.0.0.1") throw new Error("Remotion's servers can't be kept to this Mac any more (scripts/walls.ts): nothing is drawn until that is looked at again");
};

// ---- webpack ----
// `posts`: the folders whose designs may be in the page. `entry`: where the page begins.
export class OwnFiles {
  constructor(private posts: string[], private entry: string) {}
  apply(compiler: Compiler) {
    const real = (p: string) => {
      try {
        return realpathSync(p);
      } catch {
        return resolve(p);
      }
    };
    const packages = real("node_modules"), ours = [packages, real("src"), ...this.posts.map(real)], entry = real(this.entry);
    const inside = (dir: string, p: string) => p === dir || p.startsWith(dir + sep);
    const refuse = (what: string, from?: string): never => {
      throw new Error(`${short(what)}${from ? `, asked for in ${from},` : ""} is not for a page: it holds src/, packages and the post's own folder, and nothing that runs while it is put together`);
    };
    const check = (path: string | undefined, from?: string) => {
      const file = path?.split("?")[0];
      if (file && file !== entry && !ours.some((d) => inside(d, real(file)))) refuse(file, from);
    };
    compiler.hooks.normalModuleFactory.tap("OwnFiles", (made) => {
      // An import can name a loader, "!!./loader!./file", and webpack then runs it here in Node.
      made.hooks.beforeResolve.tap("OwnFiles", (asked) => {
        const from = asked.contextInfo.issuer;
        if (asked.request.includes("!") && !(from && inside(packages, real(from)))) refuse(asked.request, from);
      });
      made.hooks.afterResolve.tap("OwnFiles", (asked) => {
        const { resource, loaders = [] } = asked.createData as { resource?: string; loaders?: { loader: string }[] };
        check(resource, asked.contextInfo.issuer);
        for (const { loader } of loaders) if (!inside(packages, real(loader))) refuse(loader, asked.contextInfo.issuer);
      });
    });
    // A folder brought in whole: import(`./${name}`), require.context().
    compiler.hooks.contextModuleFactory.tap("OwnFiles", (made) => {
      made.hooks.afterResolve.tap("OwnFiles", (asked) => {
        const { resource } = asked as { resource?: string | string[] };
        for (const r of [resource ?? []].flat()) check(r);
        return asked;
      });
    });
    // A piece of the page can be given a name, and with it a place.
    compiler.hooks.emit.tap("OwnFiles", ({ assets, outputOptions }) => {
      for (const name of Object.keys(assets)) if (!inside(resolve(outputOptions.path!), resolve(outputOptions.path!, name))) refuse(name);
    });
  }
}
export const ownFiles = (posts: string[], entry: string): WebpackOverrideFn => (config) => ({ ...config, plugins: [...(config.plugins ?? []), new OwnFiles(posts, entry)] });
