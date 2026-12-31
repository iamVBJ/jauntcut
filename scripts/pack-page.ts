// The page that goes through posting something by hand. The pictures on it are inside it, small, so that
// it shows the same wherever the folder is opened. The apps move their buttons about: the page says so.
import { execFileSync } from "node:child_process";
import { ASSISTANT } from "./assistant";
import { LATER } from "./later";
import { inside, safe, still } from "./post-page";
import type { Media, Ready } from "./post-rules";
import { undatedSays } from "./script-rules";

export type Filed = Media & { name: string };
const WRITTEN = "December 2026"; // when the steps were last held against the apps' own help pages

const small = (path: string) => inside(execFileSync("ffmpeg", ["-v", "error", "-i", path, "-frames:v", "1", "-vf", "scale=270:-2", "-f", "mjpeg", "-"], { maxBuffer: 2e7 }), "image/jpeg");
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const copy = (words: string) => `<div class="copy"><p class="words">${safe(words)}</p><button type="button">Copy</button></div>`;
const list = (steps: (string | false | undefined)[]) => `<ol>${steps.filter(Boolean).map((s) => `<li>${s}</li>`).join("\n")}</ol>`;

// `title`: what the post is called. Without one its short name stands there. `views`: whether it asks for them (later.ts).
export const stepsPage = ({ ready: r, files, song, freshUntil, undated, title }: { ready: Ready; files: Filed[]; song?: string; freshUntil?: string; undated?: number; title?: string }, views = LATER.views): string => {
  const name = `“${title?.trim() || r.slug}”`, slides = r.kind === "carousel", y = r.youtube;
  const pictures = slides
    ? files.map((f, i) => `<figure><img src="${small(f.path)}" alt="${safe(f.alt ?? "")}"><figcaption>${i + 1}. ${f.name}</figcaption></figure>`).join("")
    : `<figure><img src="${still(files[0].path, r.video!.seconds / 2)}" alt="A moment from the video"><figcaption>${files[0].name}, ${r.video!.seconds.toFixed(1)} seconds</figcaption></figure>`;

  const across = " Words copied here on a Mac can be pasted on an iPhone with the same Apple account. For another phone, send the text files along.";
  const instagram = list([
    slides ? `Send the ${files.length} slides to your phone, with AirDrop for example.${across}` : `Send <b>${files[0].name}</b> to your phone, with AirDrop for example.${across}`,
    slides
      ? `In Instagram, start a new post, choose to select several, and tap the slides in the order shown above. The app numbers them as you tap.`
      : `In Instagram, start a new reel and choose the video.`,
    slides && `Check that each slide shows whole. If the app cuts them square, change the shape to 4:5 or the original.`,
    song ? `Add the song and line it up:<p class="words">${safe(song)}</p>` : !slides && r.video!.audio && "Leave its own sound on, and add no song over it.",
    `Paste the caption:${copy(r.caption)}`,
    slides && `Give each slide its description, for people who can't see it. Look for alt text, under Accessibility or Advanced settings:${files.map((f, i) => `<h3>Slide ${i + 1}</h3>${copy(f.alt ?? "")}`).join("")}`,
    r.generated.instagram && `Turn on the AI label, before you share. ${r.kind === "story" ? "The voice is made by a computer. " : ""}The app calls it "Label as made with AI" or "Add AI label", sometimes under Advanced settings.`,
    `Share it.`,
  ]);
  const youtube = y && list([
    `On this Mac, open YouTube Studio (studio.youtube.com), choose Create, then Upload videos, and pick <b>${files[0].name}</b>.`,
    `Paste the title:${copy(y.title)}`,
    `Paste the description:${copy(y.description)}`,
    `Say that it is not made for children.`,
    `Under Show more, for AI use, ${r.generated.youtube ? "choose Yes." : "choose No, unless it shows a real person, event or place in a way that never happened: then Yes."} Set the category to ${y.category === "travel" ? "Travel &amp; Events" : "Education"}.`,
    song && "The song is not in this file: add one in the YouTube app, or it goes up without.",
    `Under Visibility, choose Public.`,
  ]);

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>How to post ${safe(name)}</title>
<style>
:root{color-scheme:light;--ink:#16232C;--slate:#51636F;--pane:#E3F0F4;--green:#0F6B4C;--greent:#DCEEE6;--line:#D5E2E7}
*{box-sizing:border-box}body{font:400 17px/1.5 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;color:var(--ink);background:#fff;margin:0}
main+.pictures+main>h2:first-child{margin-top:0;padding-top:0;border:0}main{max-width:800px;margin:0 auto;padding:32px 24px 64px}h1,h2,h3{font-weight:600;overflow-wrap:anywhere}h1{font-size:31px;line-height:1.2;margin:0 0 6px}h2{font-size:25px;line-height:1.25;margin:44px 0 16px;padding-top:32px;border-top:1px solid var(--line)}h3{font-size:16px;margin:18px 0 4px}p{margin:4px 0}.soft{color:var(--slate)}
.pictures{background:var(--pane)}.pictures>div{display:flex;gap:14px;overflow-x:auto;max-width:800px;margin:0 auto;padding:20px 24px}figure{margin:0;flex:0 0 135px}img{width:135px;display:block;border-radius:6px}figcaption{font-size:13px;color:var(--slate);margin-top:6px;overflow-wrap:anywhere}
.warn{background:#FFF0C2;border-radius:8px;padding:10px 14px;margin:14px 0 0}
ol{list-style:none;counter-reset:n;padding:0;margin:0}li{counter-increment:n;position:relative;padding:3px 0 22px 48px}li::before{content:counter(n);position:absolute;left:0;top:0;width:32px;height:32px;border-radius:50%;background:var(--greent);color:var(--green);font:600 16px/32px "Avenir Next",Avenir,system-ui,sans-serif;text-align:center}
.words{white-space:pre-wrap;overflow-wrap:anywhere}.copy{background:var(--pane);border-radius:8px;padding:14px 16px;margin:8px 0}
button{font:500 16px/24px "Avenir Next",Avenir,system-ui,sans-serif;color:var(--green);background:#fff;border:0;border-radius:8px;min-height:44px;padding:8px 16px;margin-top:10px;cursor:pointer}button:hover{background:var(--greent)}button:focus-visible{outline:3px solid #FFCF4A;outline-offset:2px;box-shadow:0 0 0 2px var(--ink)}
</style>
<main style="padding-bottom:24px"><h1>How to post ${safe(name)}</h1>
<p class="soft">Everything you need is in this folder. Nothing is posted yet.</p>
${freshUntil ? `<p class="warn">If you post after <b>${day(freshUntil)}</b>, check the facts again first.</p>` : ""}
${undated ? `<p class="warn">${undatedSays(undated)}. Check them again before posting.</p>` : ""}</main>
<div class="pictures"><div>${pictures}</div></div>
<main>
<h2>Instagram</h2>
${instagram}
${youtube ? `<h2>YouTube</h2>\n${youtube}` : ""}
<h2>Afterwards</h2>
${list([
    views && `After a week, open this post in Jauntcut and add its views.`,
    `Once it is posted everywhere${views ? " and you have added its views" : ""}, archive it. Copy these instructions for ${safe(ASSISTANT.name)}:${copy(`Archive the post ${name} (${r.slug}): run npm run post-topic ${r.slug}.`)}`,
  ])}
<p class="soft">The apps rename and move their buttons. These steps are from ${WRITTEN}.</p>
</main>
<script>
// Selecting and copying works in a page opened from a folder, where the newer way may not.
for (const b of document.querySelectorAll(".copy button")) b.onclick = () => {
  getSelection().selectAllChildren(b.previousElementSibling);
  const done = document.execCommand("copy");
  b.textContent = done ? "Copied" : "Selected: press Cmd+C";
  if (done) getSelection().removeAllRanges();
};
</script>
</html>
`;
};
