// Finds real photos for a story or a carousel, and takes the ones you pick with their licence and credit.
//   npm run photos <slug> near ["Galle Fort"]       taken at that stop, or at every stop
//   npm run photos <slug> near 39.65,141.97         taken near a latitude,longitude
//   npm run photos <slug> category "Stilt fishing"  a category on Wikimedia Commons
//   npm run photos <slug> find "words"              Commons, and Pexels with PEXELS_API_KEY in .env
//   npm run photos <slug> take <id> <name>          downloads one; draw it with <Photo name="...">, from
//                                                   src/story/kit.tsx or src/carousel/Photo.tsx
//   npm run photos <slug> own <file> <name>         one of your own
// Searching saves no photo. It adds to a page of all that was found, photos.html in out/stories/<slug>/
// or out/carousels/<slug>/, to open in a browser that is online.
// Why Unsplash and Pixabay are left out: docs/carousels.md.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { Carousel } from "../src/carousel/schema";
import { pinsOf } from "../src/carousel/words";
import { type Found, fromCommons, fromPexels, type Photo, placeOf } from "./photo-rules";

const LONGEST = { carousel: 2700, story: 4000 }; // px kept: a wide photo has to fill a slide or a tall frame, with room to move in
const HEAVIEST = 40_000_000; // bytes
const NEAR = 1500; // m
const EACH = 30; // photos a search
const PAUSE = 1500; // ms between questions to one site
const SRGB = "/System/Library/ColorSync/Profiles/sRGB Profile.icc";

const ask = async (url: string, headers: Record<string, string> = {}): Promise<object> => {
  let said = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    await new Promise((r) => setTimeout(r, PAUSE * (attempt + 1)));
    try {
      const res = await fetch(url, { headers: { "User-Agent": "topic-research/0.1", ...headers }, signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      if (res.ok && !body.startsWith('{"error"')) return JSON.parse(body) as object;
      said = res.ok ? ((JSON.parse(body) as { error: { info?: string } }).error.info ?? "an error") : `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) break;
    } catch (e) {
      said = (e as Error).message;
    }
  }
  throw new Error(said);
};
const commons = async (how: Record<string, string>) =>
  fromCommons(await ask(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "640", ...how })}`));
const nearby = ([lon, lat]: [lon: number, lat: number]) => commons({ generator: "geosearch", ggsnamespace: "6", ggslimit: "50", ggscoord: `${lat}|${lon}`, ggsradius: String(NEAR) });
const pexels = async (words: string, key: string) => fromPexels(await ask(`https://api.pexels.com/v1/search?${new URLSearchParams({ query: words, per_page: String(EACH) })}`, { Authorization: key }));

const html = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const safeLink = (s: string) => (/^https:\/\//.test(s) ? html(s) : "#");
const sheet = (slug: string, searches: { title: string; found: Found[] }[]) => `<!doctype html><meta charset="utf-8"><title>Photos for ${html(slug)}</title>
<style>body{font:15px/1.4 system-ui;margin:24px;background:#fff;color:#111}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:18px}img{width:100%;height:230px;object-fit:contain;background:#eee}code{user-select:all;font-weight:600}h2{margin:32px 0 12px}p{margin:4px 0;overflow-wrap:anywhere}</style>
${searches.map(({ title, found }) => `<h2>${html(title)}</h2><section>${found.map((p) => `<div><a href="${safeLink(p.page)}"><img loading="lazy" src="${safeLink(p.thumb)}" alt=""></a><p><code>${html(p.id)}</code></p><p>${html(p.title)}</p><p>${html(p.by)}, ${html(p.licence)}, ${p.width}x${p.height}${p.people ? "<br><b>shows people who can be recognised</b>" : ""}</p></div>`).join("")}</section>`).join("\n")}\n`;

(async () => {
  const [slug, mode, ...rest] = process.argv.slice(2);
  const usage = 'usage: npm run photos <slug> near ["stop" or latitude,longitude] | category "name" | find "words" | take <id> <name> | own <file> <name>';
  const has = (file: string) => existsSync(join("topics", slug, file));
  if (!slug || !/^[a-z0-9-]+$/.test(slug) || !(has("carousel.ts") || has("story.ts"))) throw new Error(`${usage}\n(topics/<slug>/story.ts or carousel.ts has to exist)`);
  const kind = has("story.ts") ? "story" : "carousel", longest = LONGEST[kind];
  const seenFile = join(".cache", "photos", `${slug}.json`), creditFile = join("topics", slug, "photos.json");
  const read = <T,>(file: string, none: T) => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : none);

  if (mode === "take" || mode === "own") {
    const [what, name] = rest;
    if (!what || !name || !/^[a-z0-9-]+$/.test(name)) throw new Error(`${usage}\n(a name is small letters, numbers and dashes)`);
    const onFile = read<Record<string, Photo>>(creditFile, {});
    if (onFile[name]) throw new Error(`${name} is already a photo of this ${kind} (${onFile[name].id}): pick another name`);
    const picked = mode === "take" ? Object.values(read<Record<string, Found[]>>(seenFile, {})).flat().find((p) => p.id === what) : undefined;
    if (mode === "take" && !picked) throw new Error(`no ${what} in the searches made so far for ${slug}`);
    if (mode === "own" && !existsSync(what)) throw new Error(`no file ${what}`);
    const tmp = mkdtempSync(join(tmpdir(), "photo-"));
    try {
      let from = resolve(what);
      if (picked) {
        const get = () => fetch(picked.file, { headers: { "User-Agent": "topic-research/0.1" }, signal: AbortSignal.timeout(120_000) });
        let res = await get();
        for (let again = 1; again <= 3 && (res.status === 429 || res.status === 503); again++) {
          const wait = Math.min(60, Number(res.headers.get("retry-after")) || again * 10);
          console.log(`photos: asked to slow down, trying again in ${wait} s`);
          await new Promise((r) => setTimeout(r, wait * 1000));
          res = await get();
        }
        if (!res.ok) throw new Error(`${picked.file}: HTTP ${res.status}`);
        if (!/^image\//.test(res.headers.get("content-type") ?? "")) throw new Error(`${picked.file} is not a picture`);
        if (Number(res.headers.get("content-length")) > HEAVIEST) throw new Error(`${picked.file} is over ${HEAVIEST / 1e6} MB`);
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length > HEAVIEST) throw new Error(`${picked.file} is over ${HEAVIEST / 1e6} MB`);
        from = join(tmp, "taken");
        writeFileSync(from, bytes);
      }
      const sizeOf = (file: string) => {
        const said = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", file], { encoding: "utf8" });
        const [w, h] = ["Width", "Height"].map((side) => Number(new RegExp(`pixel${side}: (\\d+)`).exec(said)?.[1]));
        if (!w || !h) throw new Error(`${file} can't be read as a picture`);
        return [w, h];
      };
      const kept = join(tmp, "kept.jpg");
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "92", "--matchTo", SRGB, ...(Math.max(...sizeOf(from)) > longest ? ["-Z", String(longest)] : []), from, "--out", kept], { stdio: "ignore" });
      const [width, height] = sizeOf(kept);
      const dir = join("public", slug, "photos");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${name}.jpg`), readFileSync(kept));
      const { file: _f, thumb: _t, ...facts } = picked ?? { file: "", thumb: "", id: "own", title: "", by: "", from: "own" as const, page: "", licence: "own", licenceUrl: "", people: false };
      onFile[name] = { ...facts, width, height };
      writeFileSync(creditFile, JSON.stringify(onFile, null, 1) + "\n");
      console.log(`photos: ${join(dir, `${name}.jpg`)}, ${width}x${height}${picked ? `, ${picked.licence}, by ${picked.by}` : ", your own"}${picked?.people ? "\n  shows people who can be recognised: think twice before it promotes anything" : ""}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    return;
  }

  const searches: { title: string; found: Found[] }[] = [], failed: string[] = [];
  const look = async (title: string, search: () => ReturnType<typeof commons>) => {
    try {
      const { found, left } = await search();
      searches.push({ title, found });
      const out = Object.entries(left).map(([why, n]) => `${n} ${why}`);
      console.log(`${title}: ${found.length} usable${out.length ? `; left out: ${out.join(", ")}` : ""}`);
    } catch (e) {
      failed.push(`${title}: ${(e as Error).message}`);
    }
  };
  if (mode === "near") {
    const place = placeOf(rest[0] ?? "");
    if (!place && !has("carousel.ts")) throw new Error("a story has no stops: give a place as latitude,longitude, as in: near 39.65,141.97");
    if (place) await look(`Near ${rest[0]}`, () => nearby(place));
    else {
      const { carousel } = (await import(pathToFileURL(resolve("topics", slug, "carousel.ts")).href)) as { carousel: Carousel };
      const all = new Map(carousel.slides.flatMap(pinsOf).map((p) => [p.name, p.at]));
      const stops = rest[0] ? [...all].filter(([name]) => name === rest[0]) : [...all];
      if (!stops.length) throw new Error(`no stop ${rest[0] ?? ""}; there are: ${[...all.keys()].join(", ") || "none"}`);
      for (const [name, at] of stops) await look(`Near ${name}`, () => nearby(at));
    }
  } else if (mode === "category" && rest[0]) {
    await look(`Category ${rest[0]}`, () => commons({ generator: "categorymembers", gcmtitle: `Category:${rest[0]}`, gcmtype: "file", gcmlimit: "50" }));
  } else if (mode === "find" && rest[0]) {
    const key = process.env.PEXELS_API_KEY;
    await Promise.all([
      look(`Commons, "${rest[0]}"`, () => commons({ generator: "search", gsrnamespace: "6", gsrlimit: String(EACH), gsrsearch: `${rest[0]} filetype:bitmap` })),
      key ? look(`Pexels, "${rest[0]}"`, () => pexels(rest[0], key)) : console.log("Pexels: not searched, as there is no PEXELS_API_KEY in .env"),
    ]);
  } else throw new Error(usage);

  mkdirSync(join(".cache", "photos"), { recursive: true });
  const seen: Record<string, Found[]> = Object.fromEntries(searches.map((s) => [s.title, s.found]));
  for (const [title, found] of Object.entries(read<Record<string, Found[]>>(seenFile, {}))) seen[title] ??= found; // the newest first
  writeFileSync(seenFile, JSON.stringify(seen));
  const dir = join("out", kind === "story" ? "stories" : "carousels", slug), page = join(dir, "photos.html");
  mkdirSync(dir, { recursive: true });
  writeFileSync(page, sheet(slug, Object.entries(seen).map(([title, found]) => ({ title, found }))));
  console.log(`photos: ${searches.reduce((n, s) => n + s.found.length, 0)} found, ${new Set(Object.values(seen).flat().map((p) => p.id)).size} to look at in ${page}`);
  for (const f of failed) console.error(`FAIL  ${f}`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
