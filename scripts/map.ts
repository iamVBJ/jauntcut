// Cuts the coastline a story or carousel needs out of the world map.
//   npm run map <slug>
// Reads `map` (west, south, east, north) from topics/<slug>/story.ts or carousel.ts (one map
// for both, if both ask for the same) and writes
// topics/<slug>/map.json. Source: Natural Earth 1:10m land, public domain, kept at
// .cache/geo/land-10m.json (from the world-atlas package, version 2.0.2).
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { type Box, clipRing, type Point, unwrap } from "../src/story/geo";
import type { Carousel } from "../src/carousel/schema";
import type { Story } from "../src/story/schema";
import { sayNext } from "./next-step";
import { writeChanged } from "./topic-files";

const SOURCE = ".cache/geo/land-10m.json";
const URL_ = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-10m.json";

(async () => {
  const slug = process.argv[2];
  if (!slug) throw new Error("usage: npm run map <slug>");
  if (!existsSync(SOURCE)) throw new Error(`no world map yet: save ${URL_} as ${SOURCE}`);
  const read = async <T,>(file: string) => (existsSync(join("topics", slug, file)) ? ((await import(pathToFileURL(resolve("topics", slug, file)).href)) as T) : undefined);
  const wanted = [(await read<{ story: Story }>("story.ts"))?.story.map, (await read<{ carousel: Carousel }>("carousel.ts"))?.carousel.map].filter((b) => b !== undefined);
  if (!wanted.length) throw new Error(`no \`map\` in topics/${slug}/story.ts or carousel.ts`);
  if (wanted.some((b) => String(b) !== String(wanted[0]))) throw new Error(`story.ts and carousel.ts ask for different maps, and share one map.json: ${wanted.join(" and ")}`);
  const box: Box = wanted[0];
  const world = JSON.parse(readFileSync(SOURCE, "utf8"));
  const { scale, translate } = world.transform;
  // TopoJSON stores each line as steps from the last point, on a grid.
  const arcs: Point[][] = world.arcs.map((arc: number[][]) => {
    let x = 0, y = 0;
    return arc.map(([dx, dy]): Point => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  });
  const ring = (ids: number[]) => ids.flatMap((id, i) => (id < 0 ? [...arcs[~id]].reverse() : arcs[id]).slice(i ? 1 : 0));
  const shapes = world.objects.land.geometries.flatMap((g: { type: string; arcs: number[][][] | number[][] }) =>
    (g.type === "Polygon" ? [g.arcs] : g.arcs) as number[][][],
  );
  const rings: Point[][] = shapes
    .flatMap((polygon: number[][]) => polygon.map(ring))
    // A shape across the date line can fall on either side of the map, so try each turn.
    .flatMap((r: Point[]) => [-360, 0, 360].map((turn) => clipRing(unwrap(r).map(([x, y]): Point => [x + turn, y]), box)))
    .filter((r: Point[]) => r.length > 2)
    .map((r: Point[]) => r.map(([x, y]): Point => [Number(x.toFixed(3)), Number(y.toFixed(3))]));
  if (!rings.length) throw new Error(`no land inside ${box}`);
  writeChanged(join("topics", slug, "map.json"), JSON.stringify(rings) + "\n");
  console.log(`map: ${rings.length} pieces of land, ${rings.reduce((n, r) => n + r.length, 0)} points`);
  await sayNext(slug);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
