// The page that goes through posting something by hand. The pictures on it are inside it, small, so that
// it shows the same wherever the folder is opened. The apps move their buttons about: the page says so.
import { execFileSync } from "node:child_process";
import { inside, safe, says, still } from "./post-page";
import type { Media, Ready } from "./post-rules";

export type Filed = Media & { name: string };
const WRITTEN = "December 2026"; // when the steps were last held against the apps' own help pages

const small = (path: string) => inside(execFileSync("ffmpeg", ["-v", "error", "-i", path, "-frames:v", "1", "-vf", "scale=270:-2", "-f", "mjpeg", "-"], { maxBuffer: 2e7 }), "image/jpeg");
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const copy = (words: string) => `<div class="copy"><p class="words">${safe(words)}</p><button type="button">Copy</button></div>`;
const list = (steps: (string | false | undefined)[]) => `<ol>${steps.filter(Boolean).map((s) => `<li>${s}</li>`).join("\n")}</ol>`;

export const stepsPage = ({ ready: r, files, notes, song, freshUntil, planned }: { ready: Ready; files: Filed[]; notes: string[]; song?: string; freshUntil?: string; planned?: string }): string => {
  const slides = r.kind === "carousel", y = r.youtube, post = slides ? "post" : "reel";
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
    planned
      ? `It is planned for <b>${safe(says(planned))}</b>. Post it then, or let the app do it: More options, then Schedule this ${post}. That needs a professional account, and works up to 75 days ahead.`
      : `Share it.`,
  ]);
  const youtube = y && list([
    `On this Mac, open YouTube Studio (studio.youtube.com), choose Create, then Upload videos, and pick <b>${files[0].name}</b>.`,
    `Paste the title:${copy(y.title)}`,
    `Paste the description:${copy(y.description)}`,
    `Say that it is not made for children.`,
    `Under Show more, for AI use, ${r.generated.youtube ? "choose Yes." : "choose No, unless it shows a real person, event or place in a way that never was: then Yes."} Set the category to ${y.category === "travel" ? "Travel &amp; Events" : "Education"}.`,
    song && "The song is not in this file: add one in the YouTube app, or it goes up without.",
    planned ? `Under Visibility, choose Schedule, for <b>${safe(says(planned))}</b>, or Public to post it at once.` : `Under Visibility, choose Public.`,
  ]);

  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(r.slug)}: post it by hand</title>
<style>
:root{color-scheme:light dark}body{font:17px/1.5 -apple-system,system-ui,sans-serif;max-width:760px;margin:0 auto;padding:24px 20px 60px}
h1{font-size:30px;line-height:1.2;margin:0 0 8px}h2{font-size:23px;margin:36px 0 8px}h3{font-size:15px;margin:14px 0 4px}p{margin:4px 0}
.pictures{display:flex;gap:12px;overflow-x:auto;margin:20px 0;padding-bottom:8px}figure{margin:0;flex:0 0 135px}img{width:135px;display:block}
figcaption{font-size:14px;margin-top:6px;overflow-wrap:anywhere}ol{padding-left:26px;margin:0}li{margin:0 0 16px}
.words{white-space:pre-wrap;overflow-wrap:anywhere}.copy{background:#8882;border-radius:8px;padding:12px 14px;margin:8px 0}
button{font:inherit;padding:6px 16px;margin-top:8px;cursor:pointer}.note{border-left:4px solid #c77700;padding:4px 14px;margin:12px 0}
</style>
<h1>Post ${safe(r.slug)} by hand</h1>
<p>Every file and word is in this folder. Nothing has been sent.</p>
${freshUntil ? `<p>Its facts count as fresh until <b>${day(freshUntil)}</b>. After that, check them again before posting.</p>` : ""}
${notes.map((n) => `<p class="note">${safe(n)}</p>`).join("\n")}
<div class="pictures">${pictures}</div>
<h2>Instagram</h2>
${instagram}
${youtube ? `<h2>YouTube</h2>\n${youtube}` : ""}
<h2>Afterwards</h2>
${list([
    `A week later, note how it did, with what the app shows and the day it went up, like 2027-01-26:${copy(`npm run results ${r.slug} <account> views=<views> saves=<saves> posted=<day>`)}`,
    `Once it is up everywhere, file it away:${copy(`npm run post-topic ${r.slug}`)}`,
  ])}
<p>The apps rename and move their buttons. These steps are from ${WRITTEN}.</p>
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
