// Parts every story needs: words, routes, timelines, counters and labels. They know how to move
// and where words may sit. They have no look of their own: each story passes its own type,
// colours and lines, so two stories built from them need not resemble each other.
// `look` takes any style React takes; what a part draws is moved by `share`, from 0 to 1.
import React, { createContext, useContext } from "react";
import { Easing, Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { HEIGHT, WIDTH } from "../lib";
import type { Photo as OnFile } from "../photos";
import { go, sec } from "./motion";
import { along, axis, type Axis, type CountStyle, countTo, curve, svgPath, type XY } from "./path";
import { type Look, movePicture } from "./picture";
import { useSafeWords } from "./safe";

type Line = React.SVGProps<SVGPathElement>;
type Type = React.CSSProperties;

export const Svg: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} width={WIDTH} height={HEIGHT} style={{ position: "absolute", inset: 0 }}>{children}</svg>
);

// ---- photos ----
// A real photo or an old picture, taken with `npm run photos <slug> take`. It fills its box, the
// whole frame unless told, and moves from one view to another by `share`: { at: [0.5, 0.3], zoom: 1.2 }
// keeps the point half-way across and a third down in the middle, a little closer. The story stops
// if it has no licence on file or is drawn larger than it is.
export const Photos = createContext<{ slug: string; onFile: Record<string, OnFile> }>({ slug: "", onFile: {} });
export const Photo: React.FC<{ name: string; from: Look; to?: Look; share?: number; x?: number; y?: number; w?: number; h?: number; look?: Type }> = ({ name, from, to = from, share = 0, x = 0, y = 0, w = WIDTH, h = HEIGHT, look }) => {
  const { slug, onFile } = useContext(Photos);
  const file = Object.hasOwn(onFile, name) ? onFile[name] : undefined;
  if (!file) throw new Error(`no photo "${name}" on file for ${slug}: npm run photos ${slug} take <id> ${name}`);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, overflow: "hidden", ...look }}>
      <Img src={staticFile(`${slug}/photos/${name}.jpg`)} style={{ position: "absolute", maxWidth: "none", ...movePicture([file.width, file.height], [w, h], from, to, share) }} />
    </div>
  );
};

// ---- sentences ----
// What the narrator says, in a box. It clears before the scene ends unless it is told to stay.
// `halo` is a thick edge in the background's colour, `spread` px wide, for words over a drawing.
export const Words: React.FC<{ x?: number; y: number; w: number; look: Type; halo?: string; spread?: number; stay?: boolean; children: React.ReactNode }> = ({ x = 90, y, w, look, halo, spread = 34, stay, children }) => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const ref = useSafeWords<HTMLDivElement>();
  const opacity = stay ? 1 : 1 - go(f, durationInFrames - sec(0.2), 0.18, Easing.linear);
  const box: Type = { position: "absolute", left: x, top: y, width: w, opacity, textWrap: "balance", ...look };
  return (
    <>
      {halo && <div data-halo style={{ ...box, color: halo, WebkitTextStroke: `${spread}px ${halo}`, strokeLinejoin: "round" }}>{children}</div>}
      <div ref={ref} style={box}>{children}</div>
    </>
  );
};
// A phrase that appears as it is spoken: <Say at={cue("the shore")}>.
export const Say: React.FC<{ at: number; children: React.ReactNode }> = ({ at, children }) => <span style={{ opacity: at <= 0 ? 1 : go(useCurrentFrame(), at - 4, 0.2, Easing.linear) }}>{children}</span>;

// ---- words inside a drawing ----
type Anchor = "start" | "middle" | "end";
type TextProps = { at: XY; look: Type; anchor?: Anchor; halo?: string; spread?: number; opacity?: number; loose?: boolean; counting?: boolean };
const Text: React.FC<TextProps & { children: string }> = ({ at: [x, y], look, anchor = "start", halo, spread = 14, opacity = 1, loose, counting, children }) => {
  const ref = useSafeWords<SVGTextElement>([Math.round(x), Math.round(y), children], loose);
  const text = (style: Type, own?: React.Ref<SVGTextElement>) => <text ref={own} data-halo={own ? undefined : true} x={x} y={y} textAnchor={anchor} dominantBaseline="central" style={style}>{children}</text>;
  return (
    <g opacity={opacity} data-counting={counting || undefined}>
      {halo && text({ ...look, fill: halo, stroke: halo, strokeWidth: spread, strokeLinejoin: "round" })}
      {text(look, ref)}
    </g>
  );
};

// A name for something at `at`. `off` is how far from it the words stand; they read away from it.
// `leader` draws a line back to the thing. `loose` is for a name the camera may carry out of the
// safe area; anything the viewer has to read should not need it.
export const Label: React.FC<Omit<TextProps, "at" | "opacity" | "counting"> & { at: XY; off?: XY; share?: number; leader?: Line; children: string }> = ({ at, off = [28, 0], share = 1, leader, anchor, ...text }) => {
  if (share <= 0) return null;
  const end: XY = [at[0] + off[0], at[1] + off[1]];
  const side = anchor ?? (off[0] > 0 ? "start" : off[0] < 0 ? "end" : "middle");
  // The line stops short of the words: beside them, or above or below their letters.
  const gap = side === "middle" ? 0 : -12 * Math.sign(off[0]), rise = side === "middle" ? -Math.sign(off[1]) * Number(text.look.fontSize ?? 40) * 0.7 : 0;
  const reach = Math.min(1, share * 2); // the line first, then the words
  return (
    <>
      {leader && <path fill="none" {...leader} d={svgPath([at, [at[0] + (off[0] + gap) * reach, at[1] + (off[1] + rise) * reach]])} />}
      <Text at={end} anchor={side} opacity={leader ? Math.max(0, share * 2 - 1) : share} {...text} />
    </>
  );
};

// A number that runs to its real value and only shows it at the end. Until then it is marked as counting,
// so `npm run frames` asks for a source for the last number and not for those on the way.
export const Counter: React.FC<Omit<TextProps, "opacity" | "counting"> & CountStyle & { from?: number; to: number; share: number; before?: string; after?: string }> = ({ from = 0, to, share, before = "", after = "", year, decimals, look, ...text }) => (
  <Text look={{ fontVariantNumeric: "tabular-nums", ...look }} counting={share < 1} {...text}>{`${before}${countTo(from, to, share, { year, decimals })}${after}`}</Text>
);

// ---- routes ----
// A journey through `places` (pixels: use a map's view), drawn as far as `share`. `ahead` shows the
// rest of the way. Children draw the traveller, with [0, 0] where it is; `face` turns it to the way it goes.
export const Route: React.FC<{ places: XY[]; share: number; look: Line; edge?: Line; ahead?: Line; straight?: boolean; face?: boolean; children?: React.ReactNode }> = ({ places, share, look, edge, ahead, straight, face, children }) => {
  const line = straight ? places : curve(places);
  const { track, at, turn } = along(line, share);
  const d = svgPath(track);
  const draw = (own: Line, path = d) => <path fill="none" strokeLinecap="round" strokeLinejoin="round" {...own} d={path} />;
  return (
    <>
      {ahead && draw(ahead, svgPath(line))}
      {share > 0 && edge && draw(edge)}
      {share > 0 && draw(look)}
      {children && <g transform={`translate(${at[0]} ${at[1]})${face ? ` rotate(${turn})` : ""}`}>{children}</g>}
    </>
  );
};

// ---- timelines ----
// Years along a line in any direction, filled up to `now`. A mark shows once `now` reaches it.
// Marks stand `off` from the line: give two that are close together different sides.
export type Mark = { year: number; text: string; off?: XY; look?: Type; leader?: Line };
export const Timeline: React.FC<Axis & { now: number; look: Line; past?: Line; every?: number; tick?: Line & { long?: number }; marks: Mark[]; type: Type; leader?: Line; halo?: string; dot?: React.ReactNode }> = ({ now, look, past, every, tick, marks, type, leader, halo, dot, ...span }) => {
  const place = axis(span);
  const { from, to, start, end } = span;
  const here = place(Math.min(Math.max(now, Math.min(from, to)), Math.max(from, to)));
  const long = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const across: XY = [-(end[1] - start[1]) / long, (end[0] - start[0]) / long];
  const { long: reach = 14, ...tickLine } = tick ?? {};
  const years: number[] = [];
  if (every) for (let y = Math.ceil(Math.min(from, to) / every) * every; y <= Math.max(from, to); y += every) years.push(y);
  const forward = Math.sign(to - from), tenth = Math.abs(to - from) / 10; // a mark takes a tenth of the span to arrive, at most
  return (
    <>
      <path fill="none" strokeLinecap="round" {...look} d={svgPath([start, end])} />
      {years.map((y) => {
        const [x, v] = place(y);
        return <path key={y} fill="none" stroke={look.stroke} strokeWidth={look.strokeWidth} {...tickLine} d={svgPath([[x - across[0] * reach, v - across[1] * reach], [x + across[0] * reach, v + across[1] * reach]])} />;
      })}
      {past && now !== from && <path fill="none" strokeLinecap="round" {...past} d={svgPath([start, here])} />}
      {marks.map((m) => {
        const since = (now - m.year) * forward, rest = Math.min(tenth, Math.abs(to - m.year));
        const share = since < 0 ? 0 : rest ? Math.min(1, since / rest) : 1;
        return (
          <React.Fragment key={`${m.year}${m.text}`}>
            <Label at={place(m.year)} off={m.off ?? [across[0] * -60, across[1] * -60]} share={share} look={{ ...type, ...m.look }} leader={m.leader ?? leader} halo={halo}>{m.text}</Label>
            {share > 0 && dot && <g transform={`translate(${place(m.year).join(" ")})`}>{dot}</g>}
          </React.Fragment>
        );
      })}
    </>
  );
};
