// What a fact check has to answer for in each line, and what is kept of it. Whoever writes a text checks it in the same go, against the pages
// that were just read, and names the lines that stay doubtful: those are marked, and nothing is checked a second time.
import type { z } from "zod";
import { dayOf } from "../next-step";
import type { Ctx } from "./types";
import { CHECK, CHECKED, keyOf, type Line, linesChecked, unitsOf } from "./words-check";
import { openOf, sweptOf, toldOf, type Told } from "./words-keep";
import { type DOUBTS, judge, leansOn, type Words } from "./words-shape";

type About = Pick<Ctx, "memory" | "now">;
const WEB = /^https?:\/\//;
// The words with a web page behind them, and the texts without one that were called no fact. What a person said no to, our own counts and what
// was worked out are no question for a page, and what a picture shows can't be read: all of those stay with the person.
export const askedOf = (ctx: About, slug: string, w: Words) => {
  const j = judge(w, dayOf(ctx.now)), denied = new Set(openOf(ctx.memory, slug).map((r) => r.text)), alone = new Set(j.alone.map((a) => a.text)), swept = sweptOf(ctx.memory, slug, j.sweeping);
  const pictures = new Set(w.kind === "carousel" ? w.it.slides.map((s) => s.alt) : []), told = toldOf(ctx.memory, slug, j.alone).filter((t) => t.sort === "nofact" && alone.has(t.text) && !t.heard && !denied.has(t.text) && !pictures.has(t.text));
  return (n: number) => ({ backed: leansOn(w, n).filter((l) => l.sort === "source" && WEB.test(l.url ?? "")), told: told.filter((t) => t.n === n), swept: swept.filter((s) => s.n === n) });
};
export const clears = (told: Told[], swept: { key: string; why: string }[]): Line["cleared"] => [...told.map(({ text, why }) => ({ text, why })), ...swept.map(({ key, why }) => ({ text: key, why }))];

// Once a text stands in the post, what its writer found is kept as a check that is done. `was`: the text it took the place of. Its writer did not
// open the pages of the lines that stayed, so what was known of those stays as it is.
export const noteWritten = (ctx: About, slug: string, w: Words, doubts: z.infer<typeof DOUBTS>, was?: Words) => {
  const of = askedOf(ctx, slug, w), stood = new Set(was ? unitsOf(was).map((n) => keyOf(was, n)) : []), had = linesChecked(ctx.memory, slug), no = openOf(ctx.memory, slug).some((r) => r.said); // what a person once said no to may be said again in other words, so then texts without a page are left to them
  const lines = unitsOf(w).flatMap((n): Line[] => {
    const key = keyOf(w, n), why = doubts.filter((d) => d.n === n).map((d) => d.why).join(" "), { told, swept } = of(n);
    if (stood.has(key) && (!why || had.get(key)?.kept)) return [];
    return [why ? { key, cleared: [], why } : { key, cleared: clears(no ? [] : told, swept) }];
  });
  if (!lines.length) return;
  const id = ctx.memory.addJob({ kind: CHECK, slug, what: "Checked while it was written", input: was ? { part: true } : {} }, ctx.now);
  ctx.memory.changeJob(id, { state: "done", settled: true, result: CHECKED.parse({ lines, left: [] }), ended: ctx.now.toISOString() });
};
