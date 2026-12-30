// How long what a page said counts as fresh. One rule for videos and carousels.
import { day, goesStale } from "../src/carousel/words";

export const STALE = 30; // days
type Read = { url: string; checked?: string; lasting?: boolean };
export const ageProblem = ({ url, checked = "", lasting }: Read, now: number): string | undefined => {
  const at = day(checked);
  if (at === undefined || at > now) return `${url}: "${checked}" is not a day it can have been checked`;
  return !lasting && now - at > STALE ? `${url}: checked ${now - at} days ago, ${STALE} at most: read it again` : undefined;
};
export const lastingProblem = (words: string): string | undefined => (goesStale(words) ? `"${words}" is a price or visa rule, so it can't be lasting` : undefined);
// The last day these are fresh enough to post, if any of them can get old.
export const freshUntilOf = (read: Read[]): string | undefined => {
  const days = read.flatMap((f) => (f.lasting ? [] : (day(f.checked ?? "") ?? [])));
  return days.length ? new Date((Math.min(...days) + STALE) * 86_400_000).toISOString().slice(0, 10) : undefined;
};
export const dayHere = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
