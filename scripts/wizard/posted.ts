// Noting where and when a post was posted by hand. It says what was done outside, so no approval bears on it: it is
// on the Finish step, and on the page of a post that is packed, however that was made.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { day } from "../../src/carousel/words";
import { dayOf } from "../next-step";
import { topicDir } from "./files";
import { inDays } from "./stands";
import { type Action, type Body, type Ctx, Refused, text } from "./types";
import { act, choose, field, group, more, note, safe } from "./ui";

const PLACES = ["Instagram", "YouTube"];
const plus = (d: string, days: number) => new Date((day(d)! + days) * 86_400_000).toISOString().slice(0, 10);
const alike = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
// `Seen`: the page of a post shows it too, and asks for no more than this.
type Seen = Pick<Ctx, "root" | "now" | "memory">;
const packedAs = (slug: string) => join("out", "packs", slug, "steps.html");
export const postedPart = (ctx: Seen, slug: string) => {
  const today = dayOf(ctx.now), all = ctx.memory.posted().filter((p) => p.post === slug), read = ctx.memory.results().filter((r) => r.post === slug);
  if (!all.length && !existsSync(join(ctx.root, packedAs(slug)))) return "";
  const rows = all.map((p) => `<li><b>${safe(p.where)}</b>, ${inDays(p.day)}${plus(p.day, 7) <= today && !read.some((r) => alike(r.where, p.where)) ? note(`It has been out for a week: <a href="/results">note how many views it had</a>`) : ""}
    ${more("Put it right", group(`${field("where", "Where", { value: p.where })}${field("day", "Day", { type: "date", value: p.day })}<div class="acts">${act("Save", "finish/put-right", { slug, was: p.where })}${act("It wasn’t posted there", "finish/not-posted", { slug, was: p.where }, { quiet: true })}</div>`, `posted-${p.where}`))}</li>`).join("");
  const next = PLACES.find((p) => !all.some((a) => alike(a.where, p))) ?? "other";
  return `<h2>Posted</h2>${rows ? `<ul class="rows">${rows}</ul>` : ""}${group(`${choose("where", [...PLACES.map((p) => ({ value: p, label: p })), { value: "other", label: "Somewhere else" }], next, "Where did you post it?")}${field("other", "Where, if somewhere else")}${field("day", "On which day", { type: "date", value: today })}${act("I posted it", "finish/posted", { slug }, { quiet: all.length > 0 })}`, "posted")}`;
};
const postedOf = (ctx: Ctx, slug: string) => ctx.memory.posted().filter((p) => p.post === slug);
const placeIn = (b: Body) => {
  const where = text(b, "where") === "other" && "other" in b ? (typeof b.other === "string" ? b.other.trim() : "") : text(b, "where");
  const name = PLACES.find((p) => alike(p, where)) ?? where.replace(/\s+/g, " ");
  if (!name) throw new Refused("Say where you posted it");
  if (name.length > 60) throw new Refused("Give the place a shorter name, 60 letters at most");
  return name;
};
const dayIn = (ctx: Ctx, b: Body) => {
  const d = text(b, "day");
  if (day(d) === undefined) throw new Refused("Choose the day it was posted");
  if (d > dayOf(ctx.now)) throw new Refused(`${inDays(d)} has not come yet`);
  return d;
};
const noted = (ctx: Ctx, b: Body) => {
  const slug = text(b, "slug"), was = text(b, "was");
  topicDir(ctx.root, slug);
  if (!postedOf(ctx, slug).some((p) => p.where === was)) throw new Refused("This was changed since the page was loaded. Load it again");
  return { slug, was };
};

export const postedActions: Record<string, Action> = {
  async posted(ctx, b) {
    const slug = text(b, "slug"), where = placeIn(b), on = dayIn(ctx, b);
    topicDir(ctx.root, slug);
    const all = postedOf(ctx, slug);
    if (!all.length && !existsSync(join(ctx.root, packedAs(slug)))) throw new Refused("Make the files first: nothing is packed for this post yet");
    if (all.some((p) => alike(p.where, where))) throw new Refused(`It is noted for ${where} already. Press Put it right there`);
    ctx.memory.addPosted({ post: slug, where, day: on });
    return {};
  },
  async "put-right"(ctx, b) {
    const { slug, was } = noted(ctx, b), where = placeIn(b), on = dayIn(ctx, b);
    if (postedOf(ctx, slug).some((p) => p.where !== was && alike(p.where, where))) throw new Refused(`It is noted for ${where} already`);
    ctx.memory.together(() => {
      ctx.memory.dropPosted(slug, was);
      ctx.memory.addPosted({ post: slug, where, day: on });
    });
    return {};
  },
  async "not-posted"(ctx, b) {
    const { slug, was } = noted(ctx, b);
    ctx.memory.dropPosted(slug, was);
    return {};
  },
};
