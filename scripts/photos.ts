// Finds real photos for a story or a carousel, and takes the ones you pick with their licence and credit.
//   npm run photos <slug> near ["Galle Fort"]       taken at that stop, or at every stop
//   npm run photos <slug> near 39.65,141.97         taken near a latitude,longitude
//   npm run photos <slug> category "Stilt fishing"  a category on Wikimedia Commons
//   npm run photos <slug> find "words"              Commons, and Pexels with PEXELS_API_KEY in .env
//   npm run photos <slug> take <id> <name>          downloads one; draw it with <Photo name="...">, from
//                                                   src/story/kit.tsx or src/carousel/Photo.tsx
//   npm run photos <slug> own <file> <name>         one of your own
//   npm run photos <slug> drop <name>               takes one off the list, and its credit with it. The picture stays in public/
//   npm run photos <slug> gather ["--stops"] ["--whole" "words"] "words" "more words"
//                                                   for `npm run app`: several searches in one go, with --stops also near every
//                                                   stop, then small copies of what was found, in .cache/photos/<slug>/.
//                                                   --whole: words for the whole post, of which more is fetched
//   npm run photos <idea's number> rough "words" "more words"
//                                                   for the directions in `npm run app`, before there is a post: the same, with
//                                                   the small copies in .cache/directions/<number>/
// A site that asks to slow down is waited for, as long as it says. With --no-wait, for the app's own jobs, it ends
// instead and says how long, so that the page can show it. With --smaller, take is content with a smaller copy.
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
import { mayRead } from "./assistant";
import { COPY, type Found, fromCommons, fromPexels, KEPT, onPhotoSite, type Photo, placeOf, secondsIn, SLOW, SMALL_COPY, smallCopies, smallDoes, titlesFor, waitText } from "./photo-rules";
import { changeList, inTurn, writeWhole } from "./wizard/photo-list";

const HEAVIEST = 40_000_000; // bytes
const NEAR = 1500; // m
const EACH = 30, EACH_WHOLE = 50; // photos a search
// Most of Commons is share-alike, which we leave out. For the app, Commons leaves those out itself: of 50 for
// "Kolkata tram" 2 could be used, and 33 with this. Each licence is still read and checked here (fromCommons).
const FREE = " haslicense:attribution|unrestricted";
const WAITS = 3; // times it goes on after a site asked to slow down, for all that one command fetches
const BUSY = [20, 40]; // s, before the searches that Wikimedia was too busy for are tried again
const PATIENT = 300; // s. Asked to wait longer than that, it gives up and says so
const PAUSE = 1500; // ms between questions to one site
const SRGB = "/System/Library/ColorSync/Profiles/sRGB Profile.icc";

// A site asks to slow down, or its search has too much to do. Nothing more is asked of it until that time is over.
class Slow extends Error {
  constructor(readonly site: string, readonly seconds: number, readonly why = `${site} asks to slow down`) {
    super(`${why}. Try again in a few minutes`);
  }
}
const siteOf = (url: string) => (/pexels\.com$/.test(new URL(url).host) ? "Pexels" : "Wikimedia");
const slowBy = (res: Response, url: string) => {
  const seconds = secondsIn(res.headers.get("retry-after"), Date.now()), site = siteOf(url);
  return seconds > PATIENT ? new Error(`${site} asks to wait ${Math.ceil(seconds / 60)} minutes. Try again after that`) : new Slow(site, seconds);
};
const pause = async (why: string, seconds: number) => {
  console.log(waitText(why, seconds));
  await new Promise((r) => setTimeout(r, seconds * 1000));
};
const words = process.argv.slice(2), noWait = words.includes("--no-wait"), smaller = words.includes("--smaller");

const ask = async (url: string, headers: Record<string, string> = {}): Promise<object> => {
  let said = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    await new Promise((r) => setTimeout(r, PAUSE * (attempt + 1)));
    try {
      const res = await fetch(url, { headers: { "User-Agent": "topic-research/0.1", ...headers }, signal: AbortSignal.timeout(20_000) });
      const body = await res.text();
      if (res.status === 429 || res.status === 503) throw slowBy(res, url);
      if (res.ok && !body.startsWith('{"error"')) return JSON.parse(body) as object;
      const { code, info } = res.ok ? (JSON.parse(body) as { error: { code?: string; info?: string } }).error : {};
      if (code === "cirrussearch-too-busy-error") throw new Slow("Wikimedia", 0, "Wikimedia’s search has too much to do");
      said = res.ok ? (info ?? "an error") : `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) break;
    } catch (e) {
      if (e instanceof Slow || /asks to wait/.test((e as Error).message)) throw e;
      said = (e as Error).message;
    }
  }
  throw new Error(said);
};
const commons = async (how: Record<string, string>) =>
  fromCommons(await ask(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", prop: "imageinfo", iiprop: "url|size|mime|extmetadata", iiurlwidth: "640", ...how })}`));
const nearby = ([lon, lat]: [lon: number, lat: number]) => commons({ generator: "geosearch", ggsnamespace: "6", ggslimit: "50", ggscoord: `${lat}|${lon}`, ggsradius: String(NEAR) });
const pexels = async (words: string, key: string, each: number) => fromPexels(await ask(`https://api.pexels.com/v1/search?${new URLSearchParams({ query: words, per_page: String(each) })}`, { Authorization: key }));

const html = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const safeLink = (s: string) => (/^https:\/\//.test(s) ? html(s) : "#");
const sheet = (slug: string, searches: { title: string; found: Found[] }[]) => `<!doctype html><meta charset="utf-8"><title>Photos for ${html(slug)}</title>
<style>body{font:15px/1.4 system-ui;margin:24px;background:#fff;color:#111}section{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:18px}img{width:100%;height:230px;object-fit:contain;background:#eee}code{user-select:all;font-weight:600}h2{margin:32px 0 12px}p{margin:4px 0;overflow-wrap:anywhere}</style>
${searches.map(({ title, found }) => `<h2>${html(title)}</h2><section>${found.map((p) => `<div><a href="${safeLink(p.page)}"><img loading="lazy" src="${safeLink(p.thumb)}" alt=""></a><p><code>${html(p.id)}</code></p><p>${html(p.title)}</p><p>${html(p.by)}, ${html(p.licence)}, ${p.width}x${p.height}${p.people ? "<br><b>shows people who can be recognised</b>" : ""}</p></div>`).join("")}</section>`).join("\n")}\n`;

// A picture comes from the photo sites' own servers and is never sent on to another address, nor to one on this
// Mac or the network around it. Each site is looked up once a run.
const lookedUp = new Map<string, Promise<string | undefined>>();
const picture = async (url: string, ms: number) => {
  if (!onPhotoSite(url)) throw new Error(`${url} is not on one of the photo sites`);
  const site = new URL(url).host;
  if (!lookedUp.has(site)) lookedUp.set(site, mayRead(url));
  const why = await lookedUp.get(site);
  if (why) throw new Error(`${site}: ${why}`);
  const res = await fetch(url, { headers: { "User-Agent": "topic-research/0.1" }, redirect: "error", signal: AbortSignal.timeout(ms) });
  if (res.status === 429 || res.status === 503) throw slowBy(res, url);
  return res;
};
// Where the copy of a photo is that is fetched. Wikimedia says it itself: twice 1920 is the wide one, or the original of a photo that isn't as wide.
type Copies = { query?: { pages?: Record<string, { imageinfo?: { thumburl?: string; responsiveUrls?: Record<string, string> }[] }> } };
const copyOf = async (p: Found, small: boolean): Promise<string> => {
  const id = /^commons-(\d+)$/.exec(p.id)?.[1];
  if (!id || (!small && p.width <= COPY)) return p.file;
  const said = (await ask(`https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: "query", format: "json", pageids: id, prop: "imageinfo", iiprop: "url|size", iiurlwidth: String(SMALL_COPY) })}`)) as Copies;
  const i = said.query?.pages?.[id]?.imageinfo?.[0], url = small ? i?.thumburl : i?.responsiveUrls?.["2"];
  if (!url) throw new Error(`Wikimedia did not say where the smaller copy of ${p.id} is`);
  return url;
};
const saveSmall = async (dir: string, seen: Record<string, Found[]>, failed: string[]) => {
  const wanted = smallCopies(seen);
  mkdirSync(dir, { recursive: true });
  let here = 0, waits = 0;
  const slow = new Set<string>(), without: string[] = []; // sites that asked to slow down once too often, and what was not fetched for that
  for (let at = 0; at < wanted.length; at++) {
    const { id, thumb } = wanted[at];
    const to = join(dir, `${id}.jpg`);
    if (existsSync(to)) {
      here++;
      continue;
    }
    if (slow.has(siteOf(thumb))) {
      without.push(id);
      continue;
    }
    const tmp = mkdtempSync(join(tmpdir(), "small-"));
    try {
      const res = await picture(thumb, 30_000);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (!/^image\/(jpeg|png|webp)/.test(res.headers.get("content-type") ?? "")) throw new Error("not a picture");
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > HEAVIEST) throw new Error("too heavy");
      writeFileSync(join(tmp, "got"), bytes);
      execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", "-Z", "900", join(tmp, "got"), "--out", join(tmp, "small.jpg")], { stdio: "ignore" });
      writeWhole(to, readFileSync(join(tmp, "small.jpg")));
      here++;
    } catch (e) {
      if (e instanceof Slow) {
        if (noWait) throw e; // those that are here stay, and the next go fetches the rest
        if (waits++ < WAITS) await pause(e.why, e.seconds);
        else slow.add(e.site);
        at--;
        continue;
      }
      failed.push(`the small picture of ${id}: ${(e as Error).message.split("\n")[0]}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (without.length) failed.push(`the small ${without.length === 1 ? "picture" : "pictures"} of ${without.join(", ")}: ${[...slow].join(" and ")} asks to slow down. Try again in a few minutes`);
  console.log(`photos: ${here} of ${wanted.length} small pictures are here`);
};

(async () => {
  const [slug, mode, ...rest] = words.filter((w) => w !== "--no-wait" && w !== "--smaller");
  const usage = 'usage: npm run photos <slug> near ["stop" or latitude,longitude] | category "name" | find "words" | take <id> <name> | own <file> <name> | drop <name> | gather ["--stops"] ["--whole" "words"] "words"...';
  const rough = mode === "rough", forApp = rough || mode === "gather"; // rough: for an idea, that has no post yet
  const has = (file: string) => existsSync(join("topics", slug, file));
  if (!slug || !/^[a-z0-9-]+$/.test(slug) || !(rough ? /^[1-9]\d*$/.test(slug) : has("carousel.ts") || has("story.ts"))) throw new Error(`${usage}\n(topics/<slug>/story.ts or carousel.ts has to exist)`);
  const kind = has("story.ts") ? "story" : "carousel", longest = KEPT[kind];
  const copies = join(".cache", rough ? "directions" : "photos", slug), seenFile = `${copies}.json`, creditFile = join("topics", slug, "photos.json");
  const read = <T,>(file: string, none: T) => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : none);

  if (mode === "take" || mode === "own") {
    const [what, name] = rest;
    if (!what || !name || !/^[a-z0-9-]+$/.test(name)) throw new Error(`${usage}\n(a name is small letters, numbers and dashes)`);
    const stillFree = (list: Record<string, Photo>) => {
      if (Object.hasOwn(list, name)) throw new Error(`${name} is already a photo of this ${kind} (${list[name].id}): pick another name`);
    };
    stillFree(read<Record<string, Photo>>(creditFile, {})); // asked again below, as fetching takes a while
    const picked = mode === "take" ? Object.values(read<Record<string, Found[]>>(seenFile, {})).flat().find((p) => p.id === what) : undefined;
    if (mode === "take" && !picked) throw new Error(`no ${what} in the searches made so far for ${slug}`);
    if (mode === "own" && !existsSync(what)) throw new Error(`no file ${what}`);
    const tmp = mkdtempSync(join(tmpdir(), "photo-"));
    try {
      let from = resolve(what), small = false;
      if (picked) {
        // The smaller copy is for the last try, and only where it still fills the frame.
        const over = kind === "carousel" ? (/^slide(?:-\d+)+/.exec(name)?.[0].split("-").length ?? 2) - 1 : 1, does = smallDoes(picked, kind, over);
        const get = async () => {
          const url = await copyOf(picked, small);
          return { url, res: await picture(url, 120_000) };
        };
        small = smaller && does;
        let got: Awaited<ReturnType<typeof get>> | undefined;
        for (let waits = 0; !got; ) {
          try {
            got = await get();
          } catch (e) {
            if (!(e instanceof Slow) || noWait || waits === WAITS) throw e;
            await pause(e.why, e.seconds);
            small ||= ++waits === WAITS && does;
          }
        }
        const { url, res } = got;
        if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
        if (!/^image\//.test(res.headers.get("content-type") ?? "")) throw new Error(`${url} is not a picture`);
        if (Number(res.headers.get("content-length")) > HEAVIEST) throw new Error(`${url} is over ${HEAVIEST / 1e6} MB`);
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length > HEAVIEST) throw new Error(`${url} is over ${HEAVIEST / 1e6} MB`);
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
      const { file: _f, thumb: _t, ...facts } = picked ?? { file: "", thumb: "", id: "own", title: "", by: "", from: "own" as const, page: "", licence: "own", licenceUrl: "", people: false };
      changeList(".", slug, (list) => {
        stillFree(list);
        writeWhole(join(dir, `${name}.jpg`), readFileSync(kept));
        return { ...list, [name]: { ...facts, width, height } };
      });
      console.log(`photos: ${join(dir, `${name}.jpg`)}, ${width}x${height}${picked ? `, ${picked.licence}, by ${picked.by}` : ", your own"}${small ? ". It is a smaller copy, as Wikimedia asks to slow down" : ""}${picked?.people ? "\n  shows people who can be recognised: think twice before it promotes anything" : ""}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    return;
  }

  if (mode === "drop") {
    const [name = ""] = rest;
    changeList(".", slug, (list) => {
      if (!Object.hasOwn(list, name)) throw new Error(`${name || "that"} is not a photo of this ${kind}`);
      const { [name]: _, ...left } = list;
      return left;
    });
    console.log(`photos: ${name} is off the list`);
    return;
  }
  type Search = () => ReturnType<typeof commons>;
  const searches: { title: string; found: Found[] }[] = [], failed: string[] = [];
  let later: { title: string; search: Search; slow: Slow }[] = []; // what a site was too busy for
  const look = async (title: string, search: Search) => {
    const held = later.find((l) => l.slow.seconds && title.startsWith("Pexels") === (l.slow.site === "Pexels"))?.slow;
    if (held) return void later.push({ title, search, slow: held }); // it said for how long, so it isn't asked again now
    try {
      const { found, left } = await search();
      searches.push({ title, found });
      const out = Object.entries(left).map(([why, n]) => `${n} ${why}`);
      console.log(`${title}: ${found.length} usable${out.length ? `; left out: ${out.join(", ")}` : ""}`);
    } catch (e) {
      if (e instanceof Slow) later.push({ title, search, slow: e });
      else failed.push(`${title}: ${(e as Error).message}`);
    }
  };
  const longestOf = (all: typeof later) => all.reduce((a, b) => (b.slow.seconds > a.slow.seconds ? b : a)).slow;
  const key = process.env.PEXELS_API_KEY;
  const find = (words: string, whole = false) => {
    const [onCommons, onPexels] = titlesFor(words, whole), each = whole ? EACH_WHOLE : EACH;
    return Promise.all([
      look(onCommons, () => commons({ generator: "search", gsrnamespace: "6", gsrlimit: String(each), gsrsearch: `${words} filetype:bitmap${forApp ? FREE : ""}` })),
      ...(key ? [look(onPexels, () => pexels(words, key, each))] : []),
    ]);
  };
  // For the app, which shows the last line said while it goes on.
  const sayFound = (what: string, from: number) => {
    const got = searches.slice(from);
    if (!forApp || !got.length) return; // what failed is said at the end
    const n = new Set(got.flatMap((s) => s.found.map((p) => p.id))).size;
    console.log(`Searched for: ${what}, ${n} ${n === 1 ? "photo" : "photos"} can be used`);
  };
  const nearStops = async (only?: string) => {
    const { carousel } = (await import(pathToFileURL(resolve("topics", slug, "carousel.ts")).href)) as { carousel: Carousel };
    const all = new Map(carousel.slides.flatMap(pinsOf).map((p) => [p.name, p.at])), stops = only ? [...all].filter(([name]) => name === only) : [...all];
    if (!stops.length) throw new Error(`no stop ${only ?? ""}; there are: ${[...all.keys()].join(", ") || "none"}`);
    for (const [name, at] of stops) {
      const from = searches.length;
      await look(`Near ${name}`, () => nearby(at));
      sayFound(`the place ${name}`, from);
    }
  };
  if (!key && (mode === "find" || forApp)) console.log(forApp ? "Pexels was not searched, as it has no key. That is optional" : "Pexels: not searched, as there is no PEXELS_API_KEY in .env");
  if (mode === "near") {
    const place = placeOf(rest[0] ?? "");
    if (!place && !has("carousel.ts")) throw new Error("a story has no stops: give a place as latitude,longitude, as in: near 39.65,141.97");
    if (place) await look(`Near ${rest[0]}`, () => nearby(place));
    else await nearStops(rest[0]);
  } else if (mode === "category" && rest[0]) {
    await look(`Category ${rest[0]}`, () => commons({ generator: "categorymembers", gcmtitle: `Category:${rest[0]}`, gcmtype: "file", gcmlimit: "50" }));
  } else if (mode === "find" && rest[0]) await find(rest[0]);
  else if (mode === "gather" && rest.length) {
    if (rest[0] === "--stops") await nearStops();
    const given = rest.filter((w) => w !== "--stops");
    for (let i = 0; i < given.length; i++) {
      const whole = given[i] === "--whole", from = searches.length;
      if (whole && !given[++i]) throw new Error(usage);
      await find(given[i], whole);
      sayFound(given[i], from);
    }
  } else if (rough && rest.length) {
    for (const w of rest) {
      const from = searches.length;
      await find(w);
      sayFound(w, from);
    }
  } else throw new Error(usage);
  for (const seconds of noWait ? [] : BUSY) {
    if (!later.length) break;
    const again = later, { why, seconds: asked } = longestOf(again);
    later = [];
    await pause(why, Math.max(seconds, asked));
    for (const { title, search } of again) await look(title, search);
  }
  const waitsFor = noWait && later.length ? longestOf(later) : undefined;
  if (!waitsFor) failed.push(...later.map(({ title, slow }) => `${title}: ${slow.message}`));

  const seen: Record<string, Found[]> = Object.fromEntries(searches.map((s) => [s.title, s.found]));
  const page = join("out", kind === "story" ? "stories" : "carousels", slug, "photos.html");
  inTurn(".", () => {
    for (const [title, found] of Object.entries(read<Record<string, Found[]>>(seenFile, {}))) seen[title] ??= found; // the newest first
    writeWhole(seenFile, JSON.stringify(seen));
    if (!rough) writeWhole(page, sheet(slug, Object.entries(seen).map(([title, found]) => ({ title, found }))));
  });
  const count = new Set(Object.values(seen).flat().map((p) => p.id)).size;
  console.log(forApp ? `${count} ${count === 1 ? "photo" : "photos"} to choose from. Fetching a small picture of each` : `photos: ${searches.reduce((n, s) => n + s.found.length, 0)} found, ${count} to look at in ${page}`);
  if (forApp) await saveSmall(copies, seen, failed);
  if (waitsFor) throw new Slow(waitsFor.site, Math.max(BUSY[0], waitsFor.seconds), waitsFor.why);
  for (const f of failed) console.error(`FAIL  ${f}`);
  if (failed.length) process.exitCode = 1;
})().catch((e) => {
  if (noWait && e instanceof Slow) {
    console.log(`SLOW ${e.seconds} ${e.why}`);
    process.exit(SLOW);
  }
  console.error(e.message);
  process.exit(1);
});
