// For the `remotion` command: `remotion render` in scripts/render.sh, and `npm run studio`.
//
// What pressing `npm run studio` means: it opens every post, designs included, in your own browser. That is
// not the locked-in browser the pictures are drawn with. A design there can reach the internet and what
// else answers on this Mac, and the studio's own server, which can change files of this project and add
// packages. So open the studio only once you trust the designs in topics/. Until then look at the stills:
// npm run frames, npm run carousel. It answers this Mac only, not the network. Nothing opens it by itself.
import { resolve } from "node:path";
import { Config } from "@remotion/cli/config";
import { waitForAnswer } from "./scripts/answer";
import { BROWSER, ownFiles, shortEnv, wallRemotion } from "./scripts/walls";

Config.setVideoImageFormat("jpeg");
Config.setJpegQuality(100);
Config.setCodec("h264");
Config.setCrf(14);
Config.setPixelFormat("yuv420p");
Config.setColorSpace("bt709");
Config.setOverwriteOutput(true);

// The walls around what is drawn, as in scripts/drawing.ts. The page comes from one port, and the browser
// may reach that one only. If it is taken, Remotion says so and stops.
shortEnv();
const port = 41_000 + Math.floor(Math.random() * 8_000);
process.env.DRAW_PORT = String(port);
Config.setRendererPort(port);
Config.setBrowserExecutable(BROWSER);
Config.setDotEnvLocation("/dev/null"); // or it gives the page every key in .env
Config.overrideWebpackConfig(ownFiles(["topics"], resolve("src/index.ts")));
wallRemotion();
waitForAnswer();
