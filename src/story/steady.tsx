// What stays in one place through a video: captions of a few words, and the frame of a series. Like the kit, no look
// of their own.
import React, { createContext, useContext } from "react";
import { useCurrentFrame } from "remotion";
import { HEIGHT, SAFE, WIDTH } from "../lib";
import { Label } from "./kit";
import { useSafeWords } from "./safe";
import { progress, type Series, seriesText } from "./series";
import { keyed, type Short } from "./short";

type Type = React.CSSProperties;
// What the video knows and a scene is not handed: given by StoryReel. `starts`: of every scene, and the end of the last.
export const Playing = createContext<{ series?: Series; starts: number[]; from: number; short: () => Short[] }>({ starts: [0, 1], from: 0, short: () => [] });

// ---- captions ----
// A thick edge with round corners. A stroke this wide has spikes at the points of a W or a K.
const roundEdge = (colour: string, r: number) => [r, r / 2].flatMap((far) => Array.from({ length: 60 }, (_, i) => `${(Math.cos((i * Math.PI) / 30) * far).toFixed(1)}px ${(Math.sin((i * Math.PI) / 30) * far).toFixed(1)}px 0 ${colour}`)).join(", ");
// What is being said, a few words at a time, always in one place. `keys` are
// the words that stand out, in `keyLook`. They change at once and don't fade, so that each can be read and measured.
// Over a picture they need a `halo`, wide enough to fill the gaps between the words.
export const ShortWords: React.FC<{ x?: number; y: number; w?: number; look: Type; keys?: string[]; keyLook?: Type; halo?: string; spread?: number }> = ({ x = SAFE.left, y, w = WIDTH - SAFE.left - SAFE.right, look, keys = [], keyLook, halo, spread = 46 }) => {
  const f = useCurrentFrame(), pieces = useContext(Playing).short(), marked = keyed(pieces, keys), i = pieces.findIndex((p) => f >= p.from && f < p.from + p.frames);
  const ref = useSafeWords<HTMLDivElement>([i]);
  if (i < 0) return null;
  const runs = marked[i].reduce<{ text: string; key: boolean }[]>((all, word) => (all.at(-1)?.key === word.key ? [...all.slice(0, -1), { ...word, text: `${all.at(-1)!.text} ${word.text}` }] : [...all, word]), []);
  const box: Type = { position: "absolute", left: x, top: y, width: w, textAlign: "center", textWrap: "balance", ...look };
  const say = (style?: Type) => runs.map((r, k) => <React.Fragment key={k}>{k > 0 && " "}{r.key ? <span style={style}>{r.text}</span> : r.text}</React.Fragment>);
  return (
    <React.Fragment key={i}>
      {halo && <div data-halo style={{ ...box, color: halo, textShadow: roundEdge(halo, spread / 2) }}>{say()}</div>}
      <div ref={ref} style={box}>{say(keyLook)}</div>
    </React.Fragment>
  );
};

// ---- a series ----
// The name and number of the series at the top and a line that fills at the bottom, in the same place in every scene
// and every video of it: put it in each scene, inside <Svg>. `note` says what the picture is, such as "Not to scale".
export const SeriesFrame: React.FC<{ look: Type; line: { done: string; rest: string; height?: number }; note?: string }> = ({ look, line: { done, rest, height = 6 }, note }) => {
  const f = useCurrentFrame(), { series, starts, from } = useContext(Playing), right = WIDTH - SAFE.right, foot = HEIGHT - SAFE.bottom - 8;
  if (!series) throw new Error("the story has no `series` in story.ts: { name, number }");
  const size = Number(look.fontSize ?? 30), at = SAFE.top + 4 + size * 0.75;
  return (
    <>
      <Label at={[SAFE.left, at]} off={[0, 0]} anchor="start" look={{ fontSize: size, ...look }}>{seriesText(series)}</Label>
      {note && <Label at={[right, at]} off={[0, 0]} anchor="end" look={{ fontSize: size, ...look }}>{note}</Label>}
      {progress(starts, from + f, right - SAFE.left).map((p) => (
        <React.Fragment key={p.x}>
          <rect x={SAFE.left + p.x} y={foot - height} width={p.w} height={height} fill={rest} />
          {p.done > 0 && <rect x={SAFE.left + p.x} y={foot - height} width={p.done} height={height} fill={done} />}
        </React.Fragment>
      ))}
    </>
  );
};
