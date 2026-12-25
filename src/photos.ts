// The photos of a story or a carousel: what is on file about each, its credit, and whether what was
// drawn is one of them. The file is topics/<slug>/photos.json, written by `npm run photos`.
import type { DrawnPhoto } from "./carousel/words";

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
