// Which photos a carousel may use, how each is credited, and whether words over one can be read.
// No network here; see photos.ts. Whether a photo really shows the place is for a person to judge.
import { WIDTH } from "../src/carousel/schema";
import type { DrawnPhoto } from "../src/carousel/words";

export type Photo = {
  id: string;
  title: string;
  by: string;
  from: "Wikimedia Commons" | "Pexels" | "own";
  page: string; // where it was found
  licence: string;
  licenceUrl: string;
  width: number;
  height: number;
  people: boolean; // shows someone who can be recognised
};
export type Found = Photo & { file: string; thumb: string };
type Answer = { found: Found[]; left: Record<string, number> };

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

// Goes under the caption. Pexels asks for a credit where possible, the others need one or are glad of it.
export const creditLine = (p: Photo): string | undefined =>
  p.from === "own" ? undefined
  : p.from === "Pexels" ? `Photo by ${p.by} on Pexels. ${p.page}`
  : `"${p.title}" by ${p.by || "an unnamed photographer"}, ${p.licence}${p.licenceUrl ? ` (${p.licenceUrl})` : ""}, cropped. ${p.page}`;

// What was drawn against what is on file.
export const photoProblems = (slug: string, drawn: DrawnPhoto[], onFile: Record<string, Photo>) => {
  const problems: string[] = [], used: string[] = [];
  for (const { src, width, height, natural } of drawn) {
    const url = URL.canParse(src) ? new URL(src) : undefined;
    const name = url && ["localhost", "127.0.0.1"].includes(url.hostname) ? new RegExp(`/${slug}/photos/([^/]+)\\.jpg$`).exec(decodeURIComponent(url.pathname))?.[1] : undefined;
    if (!name || !Object.hasOwn(onFile, name)) {
      problems.push(`a picture has no licence on file: ${src.slice(0, 90)}`);
      continue;
    }
    if (!used.includes(name)) used.push(name);
    const [w, h] = natural;
    if (!w || !h) problems.push(`photo ${name} did not load, or is not drawn with <Photo>`);
    else if (Math.max(width / w, height / h) > 1.0001) problems.push(`photo ${name} is ${w}x${h} and covers ${Math.round(width)}x${Math.round(height)}, so it is enlarged`);
  }
  return { problems, used };
};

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
