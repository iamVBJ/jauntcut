// What the page really drew: its words and its photos, in the pixels of a frame `across` wide.
import type { DrawnPhoto, DrawnText } from "./carousel/words";

// A piece of text is the outermost element with letters directly inside it. A line set letter by letter
// is marked data-line, to be one piece.
const piecesIn = (root: Element): Element[] =>
  [...root.children].flatMap((el) => {
    if (["STYLE", "SCRIPT", "DEFS", "defs", "title", "desc"].includes(el.tagName) || el.hasAttribute("data-halo")) return []; // a halo is the edge drawn round words, not words
    return el.hasAttribute("data-line") || [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()) ? [el] : piecesIn(el);
  });
const wordsOf = (node: Node): string => (node.nodeName === "BR" ? " " : node.nodeType === Node.TEXT_NODE ? node.textContent! : [...node.childNodes].map(wordsOf).join(""));
const stretch = (m: DOMMatrix | null) => (m ? Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) : 1);

const hasLetters = (e: Element) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim());
// Drawing the same picture again in part, to see what the words stand on and whether anything is over them.
export type Part = "ground" | "letters"; // all but the letters, or the letters alone
const NOT_HALO = ":not([data-halo], [data-halo] *)";
// Only the letters' own paint goes: `color` stays, as a shape may be filled with it.
export const PARTS = `[data-part=ground] *${NOT_HALO} { -webkit-text-fill-color: transparent !important; text-decoration-color: transparent !important; -webkit-text-stroke-color: transparent !important; }
[data-part=ground] :is(text, text *)${NOT_HALO} { fill: transparent !important; stroke: transparent !important; }
[data-part=ground] [data-edge]${NOT_HALO}${NOT_HALO} { -webkit-text-stroke-color: var(--edge) !important; stroke: var(--edge) !important; }
[data-part=ground] [data-bolder] { text-shadow: none !important; }
[data-part=letters], [data-part=letters] * { background: none !important; border-color: transparent !important; outline: none !important; box-shadow: none !important; text-shadow: none !important; }
[data-part=letters] :is(img, video, canvas, svg :not(svg, g, a, text, text *, foreignObject, foreignObject *, defs, defs *, mask, mask *, clipPath, clipPath *), [data-halo], [data-halo] *) { visibility: hidden !important; }
[data-part=letters] [data-edge] { -webkit-text-stroke-color: transparent !important; }
[data-part=letters] :is(text, text *)[data-edge] { stroke: transparent !important; }`;
// The colour of an edge painted under the letters: it is part of what they stand on. One in their own
// colour only makes them bolder, and is not. The colour is kept, as it may come from a box further out.
const edgeUnder = (e: Element): string | undefined => {
  const style = getComputedStyle(e), order = style.paintOrder.split(" "), svg = e instanceof SVGElement;
  if (!order.includes("stroke") || (order.includes("fill") && order.indexOf("fill") < order.indexOf("stroke"))) return undefined;
  const [width, edge, fill] = svg ? [style.strokeWidth, style.stroke, style.fill] : [style.webkitTextStrokeWidth, style.webkitTextStrokeColor, style.webkitTextFillColor];
  return parseFloat(width) > 0 && colourOf(edge)[3] > 0 && String(colourOf(edge)) !== String(colourOf(fill)) ? edge : undefined;
};
// A shadow right under the letters and as sharp as they are makes them bolder too: it is not behind them.
const boldened = (e: Element) => {
  const each = [...getComputedStyle(e).textShadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px/g)];
  return each.length > 0 && each.every((m) => m.slice(1).every((n) => Math.abs(Number(n)) < 1));
};
export const drawPart = (root: HTMLElement, part?: Part) => {
  root.removeAttribute("data-part"); // so the letters' real colours are read
  if (!part) return;
  for (const e of root.querySelectorAll<HTMLElement | SVGElement>("*")) {
    const edge = hasLetters(e) ? edgeUnder(e) : undefined;
    e.toggleAttribute("data-edge", Boolean(edge));
    e.toggleAttribute("data-bolder", hasLetters(e) && boldened(e));
    if (edge) e.style.setProperty("--edge", edge);
  }
  root.setAttribute("data-part", part);
};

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
        const style = getComputedStyle(e), svg = e instanceof SVGElement, [r, g, b, a] = colourOf(svg ? style.fill : style.webkitTextFillColor);
        let shown = style.visibility === "visible" ? seen : 0;
        for (let up = e; up !== el; up = up.parentElement!) shown *= Number(getComputedStyle(up).opacity);
        return { colour: [r, g, b, a * shown * (svg ? parseFloat(style.fillOpacity) : 1)] as [number, number, number, number], gone: shown < 0.02, size: sizeOf(e) * scale, boxes: boxesOf([...e.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE)) };
      }),
      loose: Boolean(el.closest("[data-loose]")),
      counting: Boolean(el.closest("[data-counting]")),
      hidden: !boxes.length || seen < 0.3 || getComputedStyle(el).visibility !== "visible",
    };
  });
};

// A photo is given its file after it is drawn. One that fails is complete too, with no size.
export const photosWaiting = (root: HTMLElement) => [...root.querySelectorAll("img")].some((img) => !img.currentSrc || !img.complete);
