// Which photos a story or a carousel may use, how each is credited, and whether words over one can be read.
// No network here; see photos.ts. Whether a photo really shows the place is for a person to judge.
import { HEIGHT, WIDTH } from "../src/carousel/schema";
import type { Photo } from "../src/photos";

export { creditLines, LONGEST_CAPTION, type Photo, photoProblems, withCredits } from "../src/photos";

export type Found = Photo & { file: string; thumb: string };
type Answer = { found: Found[]; left: Record<string, number> };

// A place written as "latitude,longitude", the way map sites give it.
export const placeOf = (s: string): [lon: number, lat: number] | undefined => {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s);
  if (!m) return undefined;
  const lat = Number(m[1]), lon = Number(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error(`${s} is not a place: give latitude,longitude, as in 39.65,141.97`);
  return [lon, lat];
};

const SMALLEST = WIDTH; // px, either way
// Share-alike licences are left out: they may ask for the whole post to be given away on the same terms.
const ALLOWED = /^(CC BY \d\.\d( [a-z]{2,})?|CC0( \d\.\d)?|Public domain)$/i;
const GENERATED = /\bAI[- ]generated|generated (by|with|using) (AI|artificial)|artificial intelligence|midjourney|stable diffusion|dall[-· ]?e\b|text-to-image/i;

const plain = (html: string) =>
  html.replace(/<[^>]+>/g, "").replace(/&(lt|gt|quot|#0?39|nbsp);/g, (_, e: string) => ({ lt: "<", gt: ">", quot: '"', nbsp: " " })[e] ?? "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const sift = <T,>(items: T[], look: (item: T) => Found | string): Answer => {
  const found: Found[] = [], left: Record<string, number> = {};
  for (const item of items) {
    const p = look(item);
    if (typeof p === "string") left[p] = (left[p] ?? 0) + 1;
    else found.push(p);
  }
  return { found, left };
};

type CommonsPage = { pageid: number; title: string; imageinfo?: { width: number; height: number; mime: string; url: string; thumburl?: string; descriptionurl: string; extmetadata?: Record<string, { value: unknown }> }[] };
export const fromCommons = (answer: object): Answer => {
  const { error, query } = answer as { error?: { code: string; info: string }; query?: { pages?: Record<string, CommonsPage> } };
  if (error) throw new Error(`Wikimedia Commons: ${error.info}`);
  return sift(Object.values(query?.pages ?? {}), (p) => {
    const i = p.imageinfo?.[0];
    if (!i || !/^image\/(jpeg|png|webp|tiff)$/.test(i.mime)) return "not a photo file";
    const say = (key: string) => plain(String(i.extmetadata?.[key]?.value ?? ""));
    const licence = say("LicenseShortName"), by = say("Artist");
    if (GENERATED.test(`${say("Categories")} ${say("ImageDescription")}`)) return "made by a generator";
    if (!licence) return "no licence given";
    if (!ALLOWED.test(licence)) return `licence ${licence}`;
    if (/^CC BY/i.test(licence) && !by) return "no name to credit";
    if (Math.min(i.width, i.height) < SMALLEST) return `under ${SMALLEST} px`;
    return {
      id: `commons-${p.pageid}`, title: p.title.replace(/^File:/, "").replace(/\.\w+$/, ""), by, from: "Wikimedia Commons", page: i.descriptionurl, licence, licenceUrl: say("LicenseUrl"),
      width: i.width, height: i.height, people: /personality/i.test(say("Restrictions")), file: i.url, thumb: i.thumburl ?? i.url,
    };
  });
};

type PexelsPhoto = { id: number; width: number; height: number; url: string; photographer: string; alt?: string; src: { original: string; medium: string } };
export const fromPexels = (answer: object): Answer => {
  const { photos, code } = answer as { photos?: PexelsPhoto[]; code?: string };
  if (!photos) throw new Error(`Pexels: ${code ?? "an answer without photos"}`);
  return sift(photos, (p) =>
    Math.min(p.width, p.height) < SMALLEST
      ? `under ${SMALLEST} px`
      : { id: `pexels-${p.id}`, title: p.alt ?? "", by: p.photographer, from: "Pexels", page: p.url, licence: "Pexels licence", licenceUrl: "https://www.pexels.com/license/", width: p.width, height: p.height, people: false, file: p.src.original, thumb: p.src.medium },
  );
};

// ---- which copy is fetched ----
// Wikimedia scales down what is wider than this by itself, and asks to slow down far sooner for the originals.
export const COPY = 3840, SMALL_COPY = 1920; // px wide
export const KEPT = { story: 4000, carousel: 2700 }; // px kept of the longer side: it has to fill the frame with room to move in
const TALL = { story: 1920, carousel: HEIGHT };
type Size = { width: number; height: number };
type Kind = keyof typeof KEPT;
// How a photo that was found comes in: as it is, or as the copy.
export const cameAs = ({ width, height, from }: Size & { from: Photo["from"] }, widest = COPY): Size => {
  const s = from === "Wikimedia Commons" ? Math.min(1, widest / width) : 1;
  return { width: Math.round(width * s), height: Math.round(height * s) };
};
// How much closer a photo may be shown than just filling the frame. Under 1 it can't fill it.
export const roomIn = ({ width: w, height: h }: Size, kind: Kind) => Math.min(1, KEPT[kind] / Math.max(w, h)) * Math.min(w / WIDTH, h / TALL[kind]);
// Whether the smallest copy still fills where it goes. `over`: how many slides it runs across.
export const smallDoes = (p: Size & { from: Photo["from"] }, kind: Kind, over = 1): boolean => {
  const { width, height } = cameAs(p, SMALL_COPY);
  return width < p.width && width >= WIDTH * over && height >= TALL[kind];
};

// ---- when a site is busy ----
export const SLOW = 75; // what photos.ts ends with when it was told not to wait itself, after a line "SLOW <seconds> <why>"
export const slowIn = (r: { code: number; said: string }) => {
  const m = r.code === SLOW ? /^SLOW (\d+) (.+)$/m.exec(r.said) : null;
  return m ? { seconds: Number(m[1]), why: m[2] } : undefined;
};
export const waitText = (why: string, seconds: number) => `${why}. Trying again in ${seconds} ${seconds === 1 ? "second" : "seconds"}`;
// What a site says in Retry-After, a number of seconds or a time. Nothing it said is 30.
export const secondsIn = (said: string | null, now: number): number => {
  const n = said?.trim() ? (/^\d+$/.test(said.trim()) ? Number(said) : Math.ceil((Date.parse(said) - now) / 1000)) : NaN;
  return Number.isFinite(n) ? Math.max(0, n) : 30;
};

// The finds shown small on the screen: the first of each search, each once, and only from the two sites' own servers.
// More of a search for the whole post, as it is there for every line or slide.
export const SHOWN = 12, SHOWN_WHOLE = 36;
const WHOLE = ", for the whole post: ";
export const titlesFor = (words: string, whole = false) => ["Commons", "Pexels"].map((site) => `${site}${whole ? WHOLE : ", "}"${words}"`);
export const shownOf = (title: string, found: Found[]) => found.slice(0, /^(Commons|Pexels), for the whole post: "/.test(title) ? SHOWN_WHOLE : SHOWN);
const SITES = /^https:\/\/(upload\.wikimedia\.org|thumb\.wikimedia\.org|images\.pexels\.com)\//;
export const onPhotoSite = (url: string): boolean => SITES.test(url); // small copies and full-size ones alike
export const smallCopies = (seen: Record<string, Found[]>): Found[] => [
  ...new Map(Object.entries(seen).flatMap(([title, found]) => shownOf(title, found)).filter((p) => /^(commons|pexels)-\d+$/.test(p.id) && onPhotoSite(p.thumb)).map((p) => [p.id, p])).values(),
];

// ---- can the words be read ----
export type RGB = [number, number, number];
const LARGE = (24 * WIDTH) / 390; // px on the slide that are 24 on a phone, large text in WCAG 2
const light = (c: RGB) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: RGB, b: RGB) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
// `behind`: the slide's pixels where the words are, drawn without the words. All but the worst
// tenth have to be clear of the ink, so a speck is let through and a bright patch is not.
export const readable = (ink: RGB, behind: RGB[], size: number, alpha = 1, spare = 0.1): string | undefined => {
  if (!behind.length) return "nothing behind it could be measured";
  const each = behind.map((b) => contrast(ink.map((v, i) => v * alpha + b[i] * (1 - alpha)) as RGB, b)).sort((a, b) => a - b);
  const got = each[Math.floor(each.length * spare)], needs = size >= LARGE ? 3 : 4.5;
  return got < needs ? `stands out ${(Math.floor(got * 10) / 10).toFixed(1)} to 1 from what is behind it, needs ${needs}` : undefined;
};
// A line that can be read as a whole can still lose a letter. `stretches`: what is behind each part of
// it about a letter wide. More than half of every one has to be clear.
export const lostPart = (ink: RGB, stretches: RGB[][], size: number, alpha = 1): string | undefined => {
  for (const s of stretches) {
    const hard = readable(ink, s, size, alpha, 0.5);
    if (hard) return `in part ${hard}`;
  }
  return undefined;
};
