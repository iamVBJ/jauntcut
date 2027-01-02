// A design while it is being made: a plan, one piece that all share and one for each scene or slide, kept in a file
// of the job, .cache/designs/<post>/draft-<job>.json, as soon as each is handed in. What is broken off costs one
// piece. A draft is only text: nothing runs it, and it reaches topics/ as one ordinary file, once all of it passed.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { cueTime, estimateVoice, sceneLines } from "../../src/story/timing";
import { versionOf } from "../mcp-files";
import { checkDesign, type Extra } from "./design-check";
import { BORDERS, FILE, type Post } from "./look-keep";
import { writeWhole } from "./photo-list";
import type { Look } from "./types";

const dB = z.number().min(-30).max(6).optional().describe("louder or quieter than usual");
export const BOX = z.tuple([z.number(), z.number(), z.number(), z.number()]).refine(([w, s, e, n]) => w < e && s < n && e - w <= 360 && w >= -360 && e <= 540 && s >= -90 && n <= 90, "a box is west, south, east, north in degrees");
export const SOUNDS = z.strictObject({
  places: z.array(z.strictObject({ on: z.string().min(1), until: z.string().min(1).optional(), play: z.enum(["waves", "wind"]), db: dB })).max(8).default([]),
  effects: z.array(z.strictObject({ on: z.string().min(1), play: z.enum(["rumble", "thud", "whoosh", "surf", "tick", "bell"]), db: dB })).max(12).default([]),
});
const DRAFT = z.object({
  about: z.string(), // which post the pieces are for: its sort, look, language and number of scenes
  from: z.string().optional(), // the version of the design file it takes the place of
  open: z.boolean(), // there is something in it that the design file does not have yet
  plan: z.object({ idea: z.string(), colours: z.array(z.string()), typefaces: z.array(z.string()), pictures: z.array(z.string()), hook: z.string().optional(), lines: z.array(z.string()).optional() }).optional(),
  pieces: z.record(z.string(), z.object({ code: z.string(), words: z.string() })), // by number, 0 is what all share. words: a print of those it was made for
  bad: z.record(z.string(), z.object({ code: z.string(), why: z.array(z.string()) })), // handed in and not right yet
  whole: z.string().optional(), // for a change to a design there is: all of the file, with the changes so far
  changed: z.array(z.number()).optional(), // the pieces handed in since the last drawing
  clean: z.object({ pieces: z.record(z.string(), z.object({ code: z.string(), words: z.string() })), whole: z.string().optional(), map: BOX.nullable(), borders: BORDERS.optional() }).optional(), // as it last passed every check
  done: z.unknown().optional(), // what the job had handed in, for when its conversation is gone
  map: BOX.nullable().optional(), borders: BORDERS.nullable().optional(), sounds: SOUNDS.optional(), // as handed in, until they are in the post
});
export type Draft = z.infer<typeof DRAFT>;

// ---- the post in pieces ----
export const wordFor = (p: Post) => (p.kind === "story" ? "scene" : "slide");
export const piecesOf = (p: Post) => (p.kind === "story" ? sceneLines(p.it.lines).length : p.count);
// The numbers of the lines a scene holds.
export const linesOf = (p: Post, n: number) => (p.kind === "story" ? (sceneLines(p.it.lines)[n - 1] ?? []).map((i) => i + 1) : [n]);
export const sceneOf = (p: Post, line: number) => (p.kind === "story" ? sceneLines(p.it.lines).findIndex((s) => s.includes(line - 1)) + 1 : line);
export const nameOf = (p: Post, n: number) => (n ? `${wordFor(p)} ${n}` : "the shared piece");
const wordsOf = (p: Post, n: number) => versionOf(JSON.stringify(!n ? "" : p.kind === "carousel" ? p.it.slides[n - 1] : linesOf(p, n).map((i) => [p.it.lines[i - 1].caption, p.it.lines[i - 1].say])));
const aboutOf = (p: Post, look: Look) => JSON.stringify([p.kind, look, p.it.language ?? "en", piecesOf(p)]);
// 1, 2, 3 and 7 are "1 to 3 and 7".
export const numbered = (ns: number[]) => {
  const runs: number[][] = [];
  for (const n of ns) if (runs.at(-1)?.at(-1) === n - 1) runs.at(-1)!.push(n);
  else runs.push([n]);
  const said = runs.flatMap((r) => (r.length > 2 ? [`${r[0]} to ${r.at(-1)}`] : r.map(String)));
  return said.length < 2 ? said.join("") : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
};
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

// ---- keeping it ----
export const draftFile = (root: string, slug: string, job: number) => join(root, ".cache", "designs", slug, `draft-${job}.json`);
export const keepDraft = (root: string, slug: string, job: number, d: Draft) => writeWhole(draftFile(root, slug, job), JSON.stringify(d));
// As it stands for the words of now. A piece whose words were changed since is put aside with the reason; if the post
// is another sort of post by now, or has another number of scenes, no piece can stay, and `lost` says so.
export const draftOf = (root: string, slug: string, job: number, p: Post, look: Look): Draft & { lost: boolean } => {
  const file = draftFile(root, slug, job), about = aboutOf(p, look), there = existsSync(file);
  let had: Draft | undefined;
  try {
    had = there ? DRAFT.safeParse(JSON.parse(readFileSync(file, "utf8"))).data : undefined;
  } catch { /* not one this app wrote: it begins again, and says so */ }
  if (!had) return { about, open: false, pieces: {}, bad: {}, lost: there };
  if (had.about !== about) return { about, from: had.from, open: had.whole !== undefined && had.open, pieces: {}, bad: {}, whole: had.whole, map: had.map, borders: had.borders, sounds: had.sounds, ...(had.whole === undefined ? {} : { clean: had.clean, done: had.done }), lost: !!had.plan || Object.keys(had.pieces).length > 0 };
  const pieces = { ...had.pieces }, bad = { ...had.bad };
  for (const [n, { code, words }] of Object.entries(had.pieces)) if (words !== wordsOf(p, Number(n))) {
    delete pieces[n];
    bad[n] ??= { code, why: [`the words of ${nameOf(p, Number(n))} were changed after it was written: make it say and show the new ones`] };
  }
  return { ...had, pieces, bad, lost: false };
};
export const missingIn = (d: Draft, p: Post) => Array.from({ length: piecesOf(p) + 1 }, (_, n) => n).filter((n) => !d.pieces[n] && !d.bad[n]);
export const wrongIn = (d: Draft) => Object.keys(d.bad).map(Number).sort((a, b) => a - b);
// What it still waits for, in words for the person too. Nothing if it can be drawn.
export const waitsFor = (d: Draft, p: Post): string | undefined => {
  if (d.whole !== undefined) return undefined;
  if (!d.plan) return "The idea is not decided yet";
  const missing = missingIn(d, p), wrong = wrongIn(d), some = (ns: number[], what: string) => {
    const of = ns.filter((n) => n), many = of.length > 1;
    return [...(ns.includes(0) ? [`the shared parts are ${what}`] : []), ...(of.length ? [`${wordFor(p)}${many ? "s" : ""} ${numbered(of)} ${many ? "are" : "is"} ${what}`] : [])];
  };
  const all = [...some(wrong, "not right yet"), ...some(missing, "not written yet")];
  return all.length ? capital(all.join(", and ")) : undefined;
};
export const nextIn = (d: Draft, p: Post) => wrongIn(d)[0] ?? missingIn(d, p)[0];
// What was written last for a piece, right or not.
export const codeOf = (d: Draft, n: number) => d.bad[n]?.code ?? d.pieces[n]?.code;
export const writtenIn = (d: Draft) => [...new Set([...Object.keys(d.pieces), ...Object.keys(d.bad)])].map(Number).sort((a, b) => a - b);

// ---- putting it together ----
type Line = { text: string; n?: number; at?: number }; // n, at: the piece, and the line in it
const IMPORT = /^[ \t]*import\s+(type\s+)?([\w$\s{},]+?)\s+from\s*(["'])([^"'\n]+)\3[ \t]*;?[ \t]*$/gm;
const importsIn = (code: string) => {
  const found: { from: string; whole?: string; names: { name: string; as: string; type: boolean }[] }[] = [], gone = new Set<number>();
  for (const m of code.matchAll(IMPORT)) {
    const parts = /^([\w$]+)?\s*,?\s*(?:\{([^}]*)\})?$/.exec(m[2].trim());
    if (!parts || (m[1] && parts[1])) continue; // it stays where it is, and the check judges it
    found.push({ from: m[4], whole: parts[1], names: (parts[2] ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => {
      const [name, as = name] = s.replace(/^type\s+/, "").split(/\s+as\s+/);
      return { name, as, type: !!m[1] || /^type\s/.test(s) };
    }) });
    const first = code.slice(0, m.index).split("\n").length;
    m[0].split("\n").forEach((_, i) => gone.add(first + i));
  }
  const lines = code.split("\n").map((text, i): Line => ({ text, at: i + 1 })).filter((l) => !gone.has(l.at!));
  while (lines.length && !lines[0].text.trim()) lines.shift();
  while (lines.length && !lines.at(-1)!.text.trim()) lines.pop();
  return { found, lines };
};
const declared = (code: string) => [...code.matchAll(/^(?:export\s+)?(?:const|let|var|function|type|interface)\s+([\w$]+)/gm)].map((m) => ({ name: m[1], type: /^(?:export\s+)?(?:type|interface)\s/.test(m[0]) }));
const HOLDS = { story: { all: "SCENES", one: "Scene", props: "SceneProps", from: "../../src/story/StoryReel", which: "props.scene" }, carousel: { all: "SLIDES", one: "Slide", props: "SlideProps", from: "../../src/carousel/schema", which: "props.n - 1" } } as const;
// One ordinary design file: the imports of all of them, what they share, each scene, and the part that chooses one.
// A piece that is not there draws nothing, so that the others can be read by the compiler before it is.
// `arts`: slides that were moved go by the number of the design before, so the pieces, which are by place, are looked up by it.
export const assemble = (kind: Post["kind"], count: number, codes: Record<number, string>, arts: number[] = []): { text: string; where: (line: number) => { n?: number; said: string } } => {
  const { all, one, props, from, which } = HOLDS[kind], numbers = Array.from({ length: count }, (_, i) => i + 1);
  const taken = [0, ...numbers].flatMap((n) => (codes[n] === undefined ? [] : [{ n, ...importsIn(codes[n]) }]));
  const modules = new Map<string, { whole: Set<string>; names: Map<string, { name: string; as: string; type: boolean }> }>();
  for (const { from: at, whole, names } of [{ from: "react", whole: "React", names: [] }, ...taken.flatMap((t) => t.found), { from, whole: undefined, names: [{ name: props, as: props, type: true }] }]) {
    const has = modules.get(at) ?? { whole: new Set<string>(), names: new Map() };
    modules.set(at, has);
    if (whole) has.whole.add(whole);
    for (const x of names) has.names.set(`${x.name} ${x.as}`, { ...x, type: x.type && (has.names.get(`${x.name} ${x.as}`)?.type ?? true) });
  }
  const heads = [...modules].flatMap(([at, { whole, names }]) => {
    const [first, ...more] = whole, types = !first && [...names.values()].every((x) => x.type);
    const list = [...names.values()].map((x) => `${x.type && !types ? "type " : ""}${x.name}${x.as === x.name ? "" : ` as ${x.as}`}`);
    return [`import ${types ? "type " : ""}${[...(first ? [first] : []), ...(list.length ? [`{ ${list.join(", ")} }`] : [])].join(", ")} from "${at}";`, ...more.map((m) => `import ${m} from "${at}";`)];
  });
  const own = taken.some((t) => declared(codes[t.n]).some((x) => x.name === one && x.type)), blank: Line = { text: "" };
  const lines: Line[] = [
    ...heads.map((text) => ({ text })), blank, ...(own ? [] : [{ text: `type ${one} = React.FC<${props}>;` }]),
    ...[0, ...numbers].flatMap((n): Line[] => {
      const t = taken.find((x) => x.n === n);
      return t ? [...t.lines.map((l) => ({ ...l, n })), blank] : n ? [{ text: `const ${one}${n}: ${one} = () => null;` }] : [];
    }),
    { text: `const ${all}: ${one}[] = [${numbers.map((n) => `${one}${n}`).join(", ")}];` },
    { text: arts.every((a, i) => a === i + 1) ? `export const ${one}: ${one} = (props) => React.createElement(${all}[${which}], props);` : `export const ${one}: ${one} = (props) => { const n = [${Array.from({ length: Math.max(...arts) }, (_, i) => arts.indexOf(i + 1) + 1).join(", ")}][${which}]; return React.createElement(${all}[n - 1], { ...props, n }); };` }, blank,
  ];
  return {
    text: lines.map((l) => l.text).join("\n"),
    where: (line) => {
      const l = lines[line - 1];
      return l?.n === undefined ? { said: l?.text.trim() ? `where the app puts it together (${l.text.trim().slice(0, 120)})` : "the end of a piece" } : { n: l.n, said: `${l.n ? `${one.toLowerCase()} ${l.n}` : "the shared piece"}, line ${l.at} (${l.text.trim().slice(0, 120)})` };
    },
  };
};
export type Fault = { n?: number; said: string };
export const placed = (wrong: string[], where: ReturnType<typeof assemble>["where"]): Fault[] => wrong.map((w) => {
  const m = /^line (\d+): ([^]*)$/.exec(w), at = m && where(Number(m[1]));
  return at ? { n: at.n, said: `${at.said}: ${m[2]}` } : { said: w };
});

// ---- reading one piece ----
// What can be seen in it by itself: that it is one scene, under its own name, that no name is there twice, and that
// the voice says the words it waits for. The rest is for checkDesign.
export const pieceFaults = (d: Draft, p: Post, n: number, code: string): string[] => {
  const { one, all } = HOLDS[p.kind], names = declared(code), own = `${one}${n}`, wrong: string[] = [];
  if (n && !names.some((x) => x.name === own && !x.type)) wrong.push(`it has no const ${own}: that is the name under which the app takes ${nameOf(p, n)}`);
  for (const { name, type } of names) {
    if (name === all || (name === one && !type)) wrong.push(`leave ${name} out: the app writes it when it puts the pieces together`);
    else if (new RegExp(`^${one}\\d+$`).test(name) && name !== own) wrong.push(`it holds ${name} too: hand that in as a piece of its own`);
    else for (const m of writtenIn(d)) if (m !== n && declared(codeOf(d, m)!).some((x) => x.name === name)) wrong.push(`${nameOf(p, m)} has a ${name} too, and all pieces come into one file: take another name, such as ${name}${n || "s"}`);
  }
  if (n && p.kind === "story") {
    const held = linesOf(p, n).map((i) => i - 1), { alignment } = estimateVoice(p.it.lines, p.it.language);
    for (const [, said] of code.replace(/^\s*\/\/.*$/gm, "").matchAll(/\bcue\(\s*("(?:[^"\\\n]|\\["\\])*"|'[^'\\\n]*'|`[^`$\\]*`)\s*\)/g)) try {
      cueTime(p.it.lines, alignment, held, said[0] === '"' ? (JSON.parse(said) as string) : said.slice(1, -1));
    } catch (e) {
      wrong.push(`cue(${said}): ${(e as Error).message}`);
    }
  }
  return [...new Set(wrong)];
};
// The pieces given here, with nothing drawn for the others.
export const readPieces = async (slug: string, p: Post, codes: Record<number, string>, more: Extra[] = []) => {
  const { text, where } = assemble(p.kind, piecesOf(p), codes, p.kind === "carousel" ? p.arts : []);
  return { text, where, wrong: placed(await checkDesign(text, FILE[p.kind], slug, more), where) };
};
export const keepPiece = (d: Draft, p: Post, n: number, code: string): Draft => {
  const { [n]: _, ...bad } = d.bad;
  return { ...d, open: true, changed: [...new Set([...(d.changed ?? []), n])], pieces: { ...d.pieces, [n]: { code, words: wordsOf(p, n) } }, bad };
};
