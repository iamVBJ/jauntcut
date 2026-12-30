// Whether a job really read a page. An assistant can name an address it never opened; the program that runs
// it notes every page it did read, and a source has to be one of those.
import type { Memory } from "../memory";

// One page has many spellings: http or https, with www or without, a part of the page, a slash at the end.
export const samePage = (url: string): string => {
  if (!URL.canParse(url)) return url;
  const u = new URL(url), q = [...u.searchParams].filter(([k]) => !/^(utm_\w+|fbclid|gclid)$/.test(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const own = /^#!?\//.test(u.hash) ? u.hash : ""; // on some sites that is which page it is, not a place in one
  return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${q.length ? `?${new URLSearchParams(q)}` : ""}${own}`;
};
// The day it was read: a job that was paused may go on days later. Nothing if it was not.
export const openedBy = (memory: Memory, job: number) => (url: string): string | undefined => memory.opened(job).filter((o) => samePage(o.url) === samePage(url)).map((o) => o.day).sort().at(-1);
