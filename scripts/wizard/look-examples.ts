// How a design file is built, for a Mac that has no finished post of that sort to read one from. They show how
// the parts fit, not how a post should look: a real design has a picture of its own for every line or slide.
// They are in pieces, as a design is handed in: first what all share, then one for each scene or slide.
import { assemble } from "./look-draft";
import type { Look } from "./types";

const STORY = {
  drawn: [`import React from "react";
import { Easing, useCurrentFrame } from "remotion";
import { jost } from "../../src/fonts";
import { Label, Say, Svg, Words as KitWords } from "../../src/story/kit";
import { between, go, sec } from "../../src/story/motion";
import { mix } from "../../src/story/path";

// One idea holds it together: the level of the water, which is where each scene left it.
const C = { night: "#0F2B32", water: "#1F6A78", foam: "#EAF3F1", mark: "#F0A83C" };
const Words: React.FC<Omit<React.ComponentProps<typeof KitWords>, "look"> & { size?: number }> = ({ size = 84, ...rest }) => (
  <KitWords look={{ fontFamily: jost, fontWeight: 500, fontSize: size, lineHeight: 1.08, color: C.foam }} {...rest} />
);
const sea = (level: number, f: number) => "M" + Array.from({ length: 28 }, (_, i) => \`\${i * 40},\${(level + 12 * Math.sin(i * 0.7 + f / 40)).toFixed(1)}\`).join("L") + "V1920H0Z";
`, `// The first line: the water rises as the words that say so are spoken.
const Scene1: Scene = ({ cue }) => {
  const f = useCurrentFrame(), up = go(f, cue("the sea") - sec(0.3), 2.4, Easing.bezier(0.3, 0.1, 0.25, 1));
  return (
    <>
      <Svg><rect width={1080} height={1920} fill={C.night} /><path d={sea(mix(1700, 1180, up), f)} fill={C.water} /></Svg>
      <Words y={280} w={820}>One night, <Say at={cue("the sea")}>the sea came in.</Say></Words>
    </>
  );
};
`, `// The second is another picture: the same water from the side, with a mark where it stood.
const Scene2: Scene = ({ cue, lines }) => {
  const f = useCurrentFrame(), share = between(f, cue("this high"), lines[0].frames * 0.8);
  return (
    <>
      <Svg>
        <rect width={1080} height={1920} fill={C.foam} />
        <rect x={620} y={mix(1920, 760, share)} width={460} height={1200} fill={C.water} />
        <Label at={[620, 760]} off={[-60, 0]} share={share} look={{ fontFamily: jost, fontSize: 52, fill: C.night }} leader={{ stroke: C.mark, strokeWidth: 6 }}>this high</Label>
      </Svg>
      <KitWords y={290} w={440} look={{ fontFamily: jost, fontWeight: 500, fontSize: 66, color: C.night }}>It stood this high.</KitWords>
    </>
  );
};
`],
  photos: [`import React from "react";
import { useCurrentFrame } from "remotion";
import { jost } from "../../src/fonts";
import { Photo, Say, Words } from "../../src/story/kit";

const PALE = "#F6F5F0", INK = "#14242B";
const type = (size: number, color: string): React.CSSProperties => ({ fontFamily: jost, fontWeight: 500, fontSize: size, lineHeight: 1.08, color });
`, `// Fills the frame and drifts along the shore. The words are in its open sky.
const Scene1: Scene = ({ cue, lines }) => {
  const share = useCurrentFrame() / lines[0].frames;
  return (
    <>
      <Photo name="line-1" from={{ at: [0.4, 0.5] }} to={{ at: [0.5, 0.5], zoom: 1.12 }} share={share} />
      <Words y={280} w={800} look={type(88, INK)}>A quiet bay, <Say at={cue("until")}>until one winter night.</Say></Words>
    </>
  );
};
`, `// Another cut: the photo only below, the words alone above it.
const Scene2: Scene = ({ lines }) => {
  const share = useCurrentFrame() / lines[0].frames;
  return (
    <>
      <div style={{ position: "absolute", inset: 0, background: INK }} />
      <Photo name="line-2" y={760} h={1160} from={{ at: [0.6, 0.3], zoom: 1.6 }} to={{ at: [0.62, 0.4], zoom: 1.2 }} share={share} />
      <Words y={290} w={780} look={type(76, PALE)}>Somebody wrote it down.</Words>
    </>
  );
};
`],
};
// Photos for some lines and drawings for the others, in the same colours.
const BOTH = [STORY.photos[0].replace("Photo, Say, Words", "Photo, Say, Svg, Words"), STORY.photos[1], `// Drawn, for what no photo shows: how high it came.
const Scene2: Scene = ({ lines }) => {
  const share = Math.min(1, useCurrentFrame() / (lines[0].frames * 0.7));
  return (
    <>
      <Svg>
        <rect width={1080} height={1920} fill={INK} />
        <path d={\`M0 \${1920 - 900 * share}C300 \${1860 - 900 * share} 700 \${1980 - 900 * share} 1080 \${1920 - 900 * share}V1920H0Z\`} fill="#1F6A78" />
      </Svg>
      <Words y={290} w={780} look={type(76, PALE)}>Somebody wrote it down.</Words>
    </>
  );
};
`];
// The parts that stay in one place through a video, for piece 0. It is shown only what its post needs of them.
export const steadyExample = ({ short, series, language }: { short: boolean; series?: object; language?: "hi" | "mr" }) => {
  const names = [...(short ? ["ShortWords"] : []), ...(series ? ["SeriesFrame"] : [])];
  const type = language ? "mukta" : "jost", height = language ? 1.3 : 1.15; // Devanagari has signs above and below its letters
  return `import React from "react";
import { ${type} } from "../../src/${language ? "devanagari" : "fonts"}";
${series ? 'import { Svg } from "../../src/story/kit";\n' : ""}import { ${names.join(", ")} } from "../../src/story/steady";
${short ? `
// What is said, always here. A scene gives the words that stand out: <Said keys={["the sea"]} />
const Said: React.FC<{ keys?: string[] }> = ({ keys }) => (
  <ShortWords y={1130} keys={keys} look={{ fontFamily: ${type}, fontWeight: 600, fontSize: 92, lineHeight: ${height}, color: "#F6F5F0" }} keyLook={{ color: "#F0A83C" }} halo="#14242B" />
);
` : ""}${series ? `
// The name, the number and how far it is, over every scene.
const Row: React.FC = () => <Svg><SeriesFrame look={{ fontFamily: ${type}, fontWeight: 500, fontSize: 32, fill: "#F6F5F0" }} line={{ done: "#F0A83C", rest: "#3B5560" }} /></Svg>;
` : ""}`;
};
const CAROUSEL = {
  drawn: [`import React from "react";
import { AbsoluteFill } from "remotion";
import { jost } from "../../src/fonts";

const C = { sand: "#F3E3C3", sea: "#12606B", ink: "#17323A", sun: "#E2603A" };
const T: React.FC<{ x?: number; y: number; w?: number; size: number; color?: string; children: React.ReactNode }> = ({ x = 80, y, w = 900, size, color = C.ink, children }) => (
  <div style={{ position: "absolute", left: x, top: y, width: w, textWrap: "balance", color, fontFamily: jost, fontWeight: 500, fontSize: size, lineHeight: 1.12 }}>{children}</div>
);
`, `// Each slide is a picture of its own, and its words go where that picture leaves room.
const Slide1: Slide = ({ slide: { words: w } }) => (
  <AbsoluteFill style={{ background: C.sand }}>
    <svg width={1080} height={1350} style={{ position: "absolute", inset: 0 }}>
      <circle cx={760} cy={760} r={210} fill={C.sun} />
      <path d="M0 860C260 800 420 930 640 870S960 800 1080 850V1350H0Z" fill={C.sea} />
    </svg>
    <T y={130} size={118}>{w.title}</T>
  </AbsoluteFill>
);
`, `const Slide2: Slide = ({ slide: { words: w }, checked }) => (
  <AbsoluteFill style={{ background: C.sea }}>
    <svg width={1080} height={1350} style={{ position: "absolute", inset: 0 }}><path d="M0 0H430C300 420 520 820 380 1350H0Z" fill={C.sand} /></svg>
    <T x={520} y={420} w={480} size={78} color={C.sand}>{w.title}</T>
    <T x={520} y={760} w={460} size={42} color={C.sand}>{w.how}</T>
    {checked && <T x={520} y={1190} w={460} size={34} color={C.sand}>{checked}</T>}
  </AbsoluteFill>
);
`],
  photos: [`import React from "react";
import { AbsoluteFill } from "remotion";
import { Photo } from "../../src/carousel/Photo";
import { anton, sans } from "../../src/fonts";

// Photos only. Each one fills its slide, and its open part decides where the words go.
const SLUG = "THE-POST"; // the short name of the post, as read_post gives it
const Shot: React.FC<{ name: string; wide: number; high: number; x?: number; y?: number }> = ({ name, wide, high, x = 0, y = 0 }) => (
  <div style={{ position: "absolute", left: -x, top: -y, width: wide, height: high }}><Photo slug={SLUG} name={name} /></div>
);
const T: React.FC<{ x?: number; y: number; w?: number; size: number; big?: boolean; color?: string; children: React.ReactNode }> = ({ x = 70, y, w = 940, size, big, color = "#FFFFFF", children }) => (
  <div style={{ position: "absolute", left: x, top: y, maxWidth: w, textWrap: "balance", color, font: big ? \`400 \${size}px/1.14 \${anton}\` : \`600 \${size}px/1.24 \${sans}\` }}>{children}</div>
);
`, `const Slide1: Slide = ({ slide: { words: w } }) => (
  <AbsoluteFill style={{ background: "#0B2733" }}>
    <Shot name="slide-1" wide={2025} high={1350} x={420} />
    <T y={110} size={120} big>{w.title}</T>
  </AbsoluteFill>
);
`, `const Slide2: Slide = ({ slide: { words: w }, checked }) => (
  <AbsoluteFill style={{ background: "#0B2733" }}>
    <Shot name="slide-2" wide={1080} high={1620} y={200} />
    <div style={{ position: "absolute", inset: 0, background: "linear-gradient(transparent 55%, #06141cd0 80%)" }} />
    <T y={1010} size={76} big>{w.title}</T>
    <T y={1130} w={760} size={38}>{w.how}</T>
    <T x={700} y={1240} w={320} size={32}>{checked}</T>
  </AbsoluteFill>
);
`],
};
export const sample = (kind: "story" | "carousel", look: Look) => (kind === "story" ? { ...STORY, both: BOTH }[look] : CAROUSEL[look === "drawn" ? "drawn" : "photos"]);
export const skeleton = (kind: "story" | "carousel", look: Look) => {
  const codes = sample(kind, look);
  return assemble(kind, codes.length - 1, { ...codes }).text;
};
