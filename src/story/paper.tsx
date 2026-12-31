// Cut paper for a playful story: strips with words, eyes, hands, speech bubbles and a date card, all inside <Svg>. Like
// the kit they have no look of their own: the story gives every colour, the type and, in `sheet`, any edge or shadow.
// They suit a light subject. For deaths, war or a disaster people still mourn, use the kit alone.
import React from "react";
import { Label } from "./kit";
import { type XY, svgPath } from "./path";
import { gaze, tail, torn } from "./torn";

type Type = React.CSSProperties;
type Sheet = React.SVGProps<SVGPathElement>; // fill, stroke, style: { filter: "drop-shadow(...)" }
const closed = (pts: XY[]) => `${svgPath(pts)}Z`;
// Arrives a little too large and settles, as if put down by hand.
const landed = (share: number, [x, y]: XY, turn = 0) => {
  const p = Math.min(1, Math.max(0, share)), k = p + Math.sin(p * Math.PI) * 0.12;
  return `translate(${x} ${y}) rotate(${turn}) scale(${k})`;
};

// A torn strip with a few words on it, its middle at `at`. It is as large as you say: the words don't stretch it.
export const Strip: React.FC<{ at: XY; w: number; h: number; sheet: Sheet; look: Type; seed: string; turn?: number; rough?: number; share?: number; children: string }> = ({ at, w, h, sheet, look, seed, turn = 0, rough, share = 1, children }) =>
  share <= 0 ? null : (
    <g transform={landed(share, at, turn)}>
      <path {...sheet} transform={`translate(${-w / 2} ${-h / 2})`} d={closed(torn(w, h, seed, rough))} />
      <Label at={[0, 0]} off={[0, 0]} look={look}>{children}</Label>
    </g>
  );

// A pair of eyes that look at a place in the frame. `shut` closes them, from 0 to 1, under lids of the colour `lid`.
export const Eyes: React.FC<{ at: XY; r: number; lookAt: XY; white: Sheet; pupil: string; glint?: string; lid?: string; shut?: number; share?: number }> = ({ at, r, lookAt, white, pupil, glint, lid, shut = 0, share = 1 }) => {
  const id = React.useId();
  if (share <= 0) return null;
  const small = r * 0.5;
  return (
    <g transform={landed(share, at)}>
      {[-1, 1].map((side) => {
        const x = side * r * 1.12, [px, py] = gaze([at[0] + x, at[1]], r, lookAt, small), [u, v] = [px - at[0], py - at[1]];
        return (
          <React.Fragment key={side}>
            <path {...white} d={`M${x - r} 0a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`} />
            <circle cx={u} cy={v} r={small} fill={pupil} />
            {glint && <circle cx={u + small * 0.32} cy={v - small * 0.36} r={small * 0.28} fill={glint} />}
            {lid && shut > 0 && (
              <>
                <clipPath id={`${id}${side}`}><circle cx={x} cy={0} r={r + 1} /></clipPath>
                <rect clipPath={`url(#${id}${side})`} x={x - r - 1} y={-r - 1} width={2 * r + 2} height={(2 * r + 2) * Math.min(1, shut)} fill={lid} />
              </>
            )}
          </React.Fragment>
        );
      })}
    </g>
  );
};

// What somebody says, in a bubble with its middle at `at` and its tail at `tip`.
export const Bubble: React.FC<{ at: XY; w: number; h: number; tip: XY; sheet: Sheet; look: Type; share?: number; children: string }> = ({ at, w, h, tip, sheet, look, share = 1, children }) => {
  if (share <= 0) return null;
  const [a, b, c] = tail([0, 0], w, h, [tip[0] - at[0], tip[1] - at[1]]);
  // One outline: round the ellipse the long way from one corner of the tail to the other, and out to its tip.
  const d = `M${a.join(" ")}A${w * 0.46} ${h * 0.46} 0 1 0 ${c.join(" ")}L${b.join(" ")}Z`;
  return (
    <g transform={landed(share, at)}>
      <path strokeLinejoin="round" {...sheet} d={d} />
      <Label at={[0, 0]} off={[0, 0]} look={look}>{children}</Label>
    </g>
  );
};

// A hand on a sleeve, seen from above. Its fingertips are at `at`, and it reaches in from the side `turn` says: 0 from
// above, 90 from the right, 180 from below. `grip` closes it, from 0 to 1.
export const Hand: React.FC<{ at: XY; turn?: number; size?: number; arm?: number; skin: Sheet; sleeve: Sheet; line?: string; grip?: number }> = ({ at, turn = 0, size = 200, arm = 900, skin, sleeve, line, grip = 0 }) => {
  const k = size / 200, g = Math.min(1, Math.max(0, grip)) * 16;
  return (
    <g transform={`translate(${at[0]} ${at[1]}) rotate(${turn}) scale(${k})`} strokeLinejoin="round">
      <path {...skin} d={`M-40 -196C-52 -150 -62 -118 -58 -92C-56 -66 ${-48 + g} -30 ${-30 + g} -14C${-20 + g} -4 ${-6 + g} -12 ${-10 + g} -28C${-14 + g} -48 -22 -62 -18 -82C-12 -52 -8 -24 ${2 - g / 4} -2C${6 - g / 4} 12 ${26 - g / 4} 8 ${24 - g / 4} -10C24 -34 20 -58 24 -78C30 -58 34 -42 ${42 - g / 2} -28C${50 - g / 2} -16 ${64 - g / 2} -26 ${60 - g / 2} -40C54 -66 56 -92 52 -120C50 -150 44 -176 42 -196Z`} />
      {line && <path d="M-18 -82C-16 -96 -12 -106 -4 -114M24 -78C24 -92 22 -102 16 -110" fill="none" stroke={line} strokeWidth={4} strokeLinecap="round" />}
      <path {...sleeve} d={`M-62 -186L-72 ${-arm / k}H72L64 -186Q0 -168 -62 -186Z`} />
    </g>
  );
};

// A leaf from a calendar: a band with a short word, and the date under it. Its middle is at `at`.
export const DateCard: React.FC<{ at: XY; w: number; h: number; sheet: Sheet; band: string; top: string; topLook: Type; date: string; look: Type; pin?: string; turn?: number; share?: number }> = ({ at, w, h, sheet, band, top, topLook, date, look, pin, turn = 0, share = 1 }) => {
  if (share <= 0) return null;
  const strip = h * 0.27;
  return (
    <g transform={landed(share, at, turn)}>
      <path {...sheet} d={`M${-w / 2} ${-h / 2}h${w}v${h}h${-w}Z`} />
      <rect x={-w / 2} y={-h / 2} width={w} height={strip} fill={band} />
      {pin && [-0.26, 0.26].map((x) => <circle key={x} cx={w * x} cy={-h / 2} r={h * 0.045} fill={pin} />)}
      <Label at={[0, -h / 2 + strip * 0.54]} off={[0, 0]} look={topLook}>{top}</Label>
      <Label at={[0, strip / 2]} off={[0, 0]} look={look}>{date}</Label>
    </g>
  );
};
