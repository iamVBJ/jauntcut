// Typefaces for Hindi and Marathi. They come with macOS or are fetched by it, so none is in public/fonts/.
// They are loaded only for a post in one of the two, and a word that would be drawn in anything else stops it.
import { useEffect, useLayoutEffect, useState } from "react";
import { continueRender, delayRender } from "remotion";
import { DEVANAGARI, type Language } from "./language";

export const mukta = "Mukta"; // plain and even: 400 to 800
export const baloo = "Baloo"; // round and friendly: 400 to 800. The Mac calls it Baloo 2, which a style only takes in quotes
export const tiroHindi = "Tiro Devanagari Hindi"; // a book face, with Hindi shapes: 400 only
export const tiroMarathi = "Tiro Devanagari Marathi"; // the same, with Marathi shapes
export const kohinoor = "Kohinoor Devanagari"; // on every Mac: 400 to 700
const NAMED = { 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold" };
const all = (family: string, weights: (keyof typeof NAMED)[]) => weights.map((w) => ({ family, weight: String(w), local: `${family === baloo ? "Baloo 2" : family} ${family === kohinoor && w === 600 ? "Semibold" : NAMED[w]}` }));
const FACES = [...all(mukta, [400, 500, 600, 700, 800]), ...all(baloo, [400, 500, 600, 700, 800]), ...[tiroHindi, tiroMarathi].map((family) => ({ family, weight: "400", local: family })), ...all(kohinoor, [400, 500, 600, 700])];

let loading: Promise<Set<string>> | undefined;
const load = () =>
  (loading ??= Promise.all(
    FACES.map(async (f) => {
      const face = new FontFace(f.family, `local("${f.local}")`, { weight: f.weight });
      document.fonts.add(await face.load());
      return `${f.family} ${f.weight}`;
    }).map((p) => p.catch(() => undefined)),
  ).then((got) => new Set(got.filter((f) => f !== undefined))));

// Loads them before anything is drawn. `ready` says which are on this Mac.
export const useDevanagari = (language: Language | undefined): Set<string> | undefined => {
  const [ready, setReady] = useState<Set<string>>();
  const [wait] = useState(() => (language ? delayRender("loading the Hindi and Marathi typefaces") : undefined));
  useEffect(() => {
    if (wait !== undefined) load().then(setReady);
  }, [wait]);
  // Only once the words are drawn in them, or a picture could be taken of an empty page.
  useLayoutEffect(() => {
    if (wait !== undefined && ready) continueRender(wait);
  }, [wait, ready]);
  return ready;
};

// What is wrong with how Hindi or Marathi words are set: a typeface that is not there, or letters pulled
// apart, which breaks the line that joins them.
export const letterProblems = (root: Element, ready: Set<string>): string[] => {
  const problems = new Set<string>();
  for (const e of root.querySelectorAll<HTMLElement | SVGElement>("*")) {
    if (e.closest("style, script, defs, title, desc, [data-halo]")) continue;
    const own = [...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent!).join(" ").trim();
    if (!DEVANAGARI.test(own)) continue;
    const style = getComputedStyle(e), family = style.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, ""), face = `${family} ${style.fontWeight}`;
    if (!FACES.some((f) => f.family === family)) problems.add(`"${own}" is set in ${family}, which has no Hindi or Marathi letters: use one from src/devanagari.ts`);
    else if (!FACES.some((f) => `${f.family} ${f.weight}` === face)) problems.add(`"${own}" asks for ${face}: ${family} comes in ${FACES.filter((f) => f.family === family).map((f) => f.weight).join(", ")}`);
    else if (!ready.has(face)) problems.add(`"${own}" is set in ${face}, which is not on this Mac: download ${family === baloo ? "Baloo 2" : family} in Font Book, or use Kohinoor Devanagari`);
    if (parseFloat(style.letterSpacing) > 0) problems.add(`"${own}" has space between its letters, which breaks the line that joins them: take letterSpacing off`);
    if (/^\p{M}/u.test(own)) problems.add(`"${own}" begins with a vowel sign cut off from its letter: keep whole words together`);
  }
  return [...problems];
};
