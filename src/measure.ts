// What the page really drew: its words and its photos, in the pixels of a frame `across` wide.
import type { DrawnPhoto, DrawnText } from "./carousel/words";

// A piece of text is the outermost element with letters directly inside it.
const piecesIn = (root: Element): Element[] =>
  [...root.children].flatMap((el) => {
    if (["STYLE", "SCRIPT", "DEFS", "defs", "title", "desc"].includes(el.tagName) || el.hasAttribute("data-halo")) return []; // a halo is the edge drawn round words, not words
    return [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) ? [el] : piecesIn(el);
  });
const wordsOf = (node: Node): string => (node.nodeName === "BR" ? " " : node.nodeType === Node.TEXT_NODE ? node.textContent! : [...node.childNodes].map(wordsOf).join(""));
const stretch = (m: DOMMatrix | null) => (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1);

const hasLetters = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
// Any way of writing a colour, as numbers: painted on one pixel and read back.
let paint: CanvasRenderingContext2D | undefined;
const colourOf = (css: string): [number, number, number, number] => {
  paint ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  paint.clearRect(0, 0, 1, 1);
  paint.fillStyle = "transparent"; // stays, if the colour is one it does not know
  paint.fillStyle = css;
  paint.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
};

export const photosIn = (root: HTMLElement, across: number): DrawnPhoto[] => {
  const k = root.getBoundingClientRect().width / across;
  return [root, ...root.querySelectorAll("*")].flatMap((el) => {
    const box = el.getBoundingClientRect(), size = { width: box.width / k, height: box.height / k };
    if (el instanceof HTMLImageElement) return [{ src: el.currentSrc || el.src, ...size, natural: [el.naturalWidth, el.naturalHeight] as [number, number] }];
    const other = el instanceof SVGImageElement ? new URL(el.href.baseVal, location.href).href : /url\("([^"]+)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1];
    return other ? [{ src: other, ...size, natural: [0, 0] as [number, number] }] : [];
  });
};

export const textsIn = (root: HTMLElement, across: number): DrawnText[] => {
  const frame = root.getBoundingClientRect(), k = frame.width / across; // the preview may be scaled
  return piecesIn(root).map((el) => {
    const boxesOf = (nodes: Node[]) =>
      nodes.flatMap((node) => {
        const inside = document.createRange();
        inside.selectNodeContents(node);
        return [...inside.getClientRects()]
          .filter((b) => b.width && b.height)
          .map((b) => ({ left: (b.left - frame.left) / k, top: (b.top - frame.top) / k, right: (b.right - frame.left) / k, bottom: (b.bottom - frame.top) / k }));
      });
    const boxes = boxesOf([el]);
    // The smallest letters in it count, with every scaling between them and the slide.
    const letters = [el, ...el.querySelectorAll("*")].filter(hasLetters);
    const sizeOf = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
    let scale = 1, seen = 1;
    if (el instanceof SVGGraphicsElement) scale *= stretch(el.getCTM() as DOMMatrix | null);
    for (let up: Element | null = el; up && up !== root; up = up.parentElement) {
      const style = getComputedStyle(up);
      seen *= Number(style.opacity);
      if (!(up instanceof SVGElement) && style.transform !== "none") scale *= stretch(new DOMMatrix(style.transform));
    }
    return {
      text: wordsOf(el),
      boxes,
      size: Math.min(...letters.map(sizeOf)) * scale,
      inks: letters.map((e) => {
        const style = getComputedStyle(e), [r, g, b, a] = colourOf(e instanceof SVGElement ? style.fill : style.color);
        return { colour: [r, g, b, a * seen * (e === el ? 1 : Number(style.opacity))] as [number, number, number, number], size: sizeOf(e) * scale, boxes: boxesOf([...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE)) };
      }),
      loose: Boolean(el.closest("[data-loose]")),
      hidden: !boxes.length || seen < 0.3 || getComputedStyle(el).visibility !== "visible",
    };
  });
};

// A photo is given its file after it is drawn. One that fails is complete too, with no size.
export const photosWaiting = (root: HTMLElement) => [...root.querySelectorAll("img")].some((img) => !img.currentSrc || !img.complete);
