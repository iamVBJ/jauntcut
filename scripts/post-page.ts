// The page a post is approved from: exactly what goes out, where and when. The pictures are inside it, so
// it shows them wherever it is opened, and goes on showing what was approved if a file changes later.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { type Accounts, type Ready, timeOf } from "./post-rules";

export const safe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// The day and time as they stand in post.ts, not in this Mac's zone.
export const says = (at: string) => {
  const day = new Date(`${at.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  return `${day}, ${at.slice(11, 16)} (${/(Z|[+-]\d\d:\d\d)$/.exec(at)![0].replace("Z", "UTC")})`;
};

const LARGE = 25e6; // a longer video is only linked to
export const inside = (data: Buffer, type: string) => `data:${type};base64,${data.toString("base64")}`;
export const still = (path: string, at: number) => inside(execFileSync("ffmpeg", ["-v", "error", "-ss", String(at), "-i", path, "-frames:v", "1", "-vf", "scale=540:-2", "-f", "mjpeg", "-"], { maxBuffer: 2e7 }), "image/jpeg");

export const postPage = ({ ready: r, problems, code, accounts, from, now }: { ready: Ready; problems: string[]; code?: string; accounts: Accounts; from: string; now: Date }): string => {
  const at = timeOf(r.at), hours = at ? Math.round((at.getTime() - now.getTime()) / 3_600_000) : 0;
  const film = r.media[0];
  const src = (path: string) => safe(encodeURI(relative(from, path)));
  const media = r.kind === "carousel"
    ? r.media.map((m, i) => `<figure><img src="${inside(readFileSync(m.path), m.type)}" alt="${safe(m.alt ?? "")}"><figcaption>${i + 1}. ${safe(m.alt ?? "no description")}</figcaption></figure>`).join("")
    : `<figure><video poster="${still(film.path, 0)}" controls playsinline preload="metadata"><source src="${src(film.path)}" type="video/mp4">${film.bytes < LARGE ? `<source src="${inside(readFileSync(film.path), film.type)}" type="video/mp4">` : ""}</video><figcaption>${r.video!.seconds.toFixed(1)} seconds, ${r.video!.audio ? "with sound" : "no sound"}</figcaption></figure>${[0.25, 0.5, 0.75, 0.97].map((x) => `<figure><img src="${still(film.path, r.video!.seconds * x)}" alt=""><figcaption>at ${(r.video!.seconds * x).toFixed(1)} seconds</figcaption></figure>`).join("")}`;
  const places = r.to.map((nick) => {
    const a = Object.hasOwn(accounts, nick) ? accounts[nick] : undefined;
    if (!a) return `<section class="bad"><h2>${safe(nick)}</h2><p>Not one of your accounts.</p></section>`;
    const yt = a.service === "youtube";
    return `<section><h2>${yt ? "YouTube" : "Instagram"}: ${safe(a.name)}</h2><p>${yt ? "Short" : r.kind === "carousel" ? `Carousel, ${r.media.length} slides` : "Reel, also in the feed"}. ${r.generated[a.service] ? "Labelled as computer-made." : "Not labelled as computer-made."}</p>
${yt && r.youtube ? `<h3>Title</h3><p class="words">${safe(r.youtube.title)}</p><h3>Description</h3><p class="words">${safe(r.youtube.description)}</p><p>Category: ${r.youtube.category === "travel" ? "Travel &amp; Events" : "Education"}. Not made for children.</p>` : `<h3>Caption</h3><p class="words">${safe(r.caption)}</p>`}</section>`;
  }).join("\n");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(r.slug)}: ready to post?</title>
<style>
:root{color-scheme:light dark}body{font:17px/1.5 -apple-system,system-ui,sans-serif;max-width:900px;margin:0 auto;padding:24px 20px 60px}
h1{font-size:30px;line-height:1.2;margin:0 0 4px}h2{font-size:21px;margin:0}h3{font-size:15px;margin:16px 0 2px}p{margin:4px 0}
.media{display:flex;gap:12px;overflow-x:auto;margin:22px 0;padding-bottom:8px}figure{margin:0;flex:0 0 260px}img,video{width:260px;display:block;background:#8883}
figcaption{font-size:14px;margin-top:6px}section{border-top:1px solid #8886;padding:20px 0}.words{white-space:pre-wrap;overflow-wrap:anywhere}
.bad{color:#b3261e}@media(prefers-color-scheme:dark){.bad{color:#ff8a80}}.code{font:600 24px ui-monospace,monospace}
</style>
<h1>${at ? safe(says(r.at)) : `Not a time: ${safe(r.at)}`}</h1><p>${safe(r.slug)}${at ? `, ${hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`} from now` : ""}. Nothing has been sent.</p>
${problems.length ? `<section class="bad"><h2>${problems.length} ${problems.length === 1 ? "problem" : "problems"}, so it can't be approved yet</h2><ul>${problems.map((p) => `<li>${safe(p)}</li>`).join("")}</ul></section>` : ""}
<div class="media">${media}</div>
${places}
${code ? `<section><h2>Approve exactly this</h2><p class="code">${code}</p><p>Any change to a file, a word, the time or an account gives another code.</p></section>` : ""}
</html>
`;
};
