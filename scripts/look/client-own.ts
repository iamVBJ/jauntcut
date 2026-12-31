// A photo from this Mac, chosen in the browser's own window (findHtml in wizard/look-view.ts). It is part of the script in app-client.ts and
// stands there before press(), which asks for it when the button has data-file. A request to the app may hold 1 MB, so the photo is made
// smaller here, but never below the size a slide needs. Its full size is used when its path is typed instead.
import { WIDTH } from "../../src/carousel/schema";

export const OWN = `
// ---- a photo from this Mac ----
const LEAST = ${WIDTH}, GOOD = 1620, LETTERS = 940000;
const chosenFile = () => new Promise((ok) => {
  const f = made("input", { type: "file", accept: "image/*" });
  f.onchange = () => ok(f.files[0]);
  f.oncancel = () => ok(undefined);
  f.click(); // at once, or the browser no longer sees that it was a person who asked
});
// Nothing when no photo was chosen. What it can't use it says beside the button.
const photoFor = async (b) => {
  const file = await chosenFile();
  if (!file) return;
  const image = await createImageBitmap(file).catch(() => undefined);
  if (!image) return wrong(b, "Your browser can’t open this photo. Paste its file path below instead");
  const least = Math.min(image.width, image.height);
  if (least < LEAST) return wrong(b, "This photo is too small: " + image.width + " by " + image.height + " pixels. Each side needs at least " + LEAST + " pixels");
  for (const [side, quality] of [[GOOD, 0.88], [GOOD, 0.75], [LEAST, 0.85], [LEAST, 0.7], [LEAST, 0.5]]) {
    const by = Math.min(1, side / least), c = made("canvas", { width: Math.round(image.width * by), height: Math.round(image.height * by) });
    c.getContext("2d").drawImage(image, 0, 0, c.width, c.height);
    const picture = c.toDataURL("image/jpeg", quality).split(",")[1];
    if (picture.length < LETTERS) return { picture };
  }
  wrong(b, "This photo is too large to send from here. Paste its file path below instead");
};
`;
