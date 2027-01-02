// The ElevenLabs plan, and for which days it is known to be a paid one. Their free plan has no licence for posts, and what was
// made on it can't be used later either, whatever is paid then. So a recording counts only if the plan was paid on its own day:
// because ElevenLabs said so then, or because its owner said so for that very day.
//   voicePlan        what ElevenLabs last said, and when. `said`: the day its owner said it is paid, where ElevenLabs can't be asked
//   voicePaid        the days that count, from and to, both included. Two looks that both find it paid, by one key, count the days between
//   paidVoiceSince   the first of them. On its own it is a date that was typed by hand before the plan could be read, and counts from there on
// The plan is read when a key is saved, each time Settings is opened, and right before anything is recorded (voice.ts, wizard/voice.ts).
import { day } from "../src/carousel/words";
import { type Choices, Refused } from "./wizard/types";

export type Plan = { tier: string; status: string }; // in their own small words. Both empty: they did not say
export type VoicePlan = Plan & { day: string; said?: string };
export type Span = { from: string; to: string };
export type PlanChoices = Pick<Choices, "paidVoiceSince" | "voicePlan" | "voicePaid">;

// ---- asking ----
export const AWAY = "ElevenLabs could not be reached. Is this Mac online?";
export const reach = async (url: string, headers: Record<string, string> = {}) => {
  try {
    return await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(20_000) });
  } catch { // its reason could hold the address, and says nothing to a person
    throw new Refused(AWAY);
  }
};
const word = (v: unknown) => (typeof v === "string" && /^[\w -]{1,40}$/.test(v.trim()) ? v.trim().toLowerCase() : "");
// `status` in what they answer to a key they don't know. Any other refusal can be a key that may not read the plan.
const isNoKey = (answer: unknown) => (answer as { detail?: { status?: unknown } } | null)?.detail?.status === "invalid_api_key";
export const readPlan = async (key: string): Promise<Plan> => {
  const r = await reach("https://api.elevenlabs.io/v1/user/subscription", { "xi-api-key": key });
  const answer = (await r.json().catch(() => undefined)) as Record<string, unknown> | null | undefined;
  if (r.status === 401 || r.status === 403) {
    if (isNoKey(answer)) throw new Refused("ElevenLabs does not accept your key. Copy it again from ElevenLabs and save it in Settings");
    return { tier: "", status: "" };
  }
  if (!r.ok) throw new Refused(`ElevenLabs could not say which plan you have (${r.status}). Try again later`);
  return { tier: word(answer?.tier), status: word(answer?.status) };
};

// ---- what it means ----
const PAID = ["starter", "go", "creator", "pro", "growing_business", "scale", "enterprise"], NOT_PAID = ["free", "free_disabled", "trial", "trialing"];
export const planIs = ({ tier, status }: Plan): "paid" | "free" | "unsure" => {
  const t = word(tier), s = word(status);
  if (NOT_PAID.includes(t) || NOT_PAID.includes(s)) return "free";
  return s === "active" && (PAID.includes(t) || /^scale_\w+$/.test(t)) ? "paid" : "unsure"; // a name that is new here is never taken for paid
};
const SAID: Record<string, string> = { active: "active", trialing: "free trial", trial: "free trial", free: "free", free_disabled: "free", past_due: "payment is late", incomplete: "payment is not complete" };
export const planSays = ({ tier, status }: Plan) => {
  const t = tier.replaceAll("_", " "), s = SAID[status] ?? status.replaceAll("_", " ");
  return [t, ...(s === t ? [] : [s])].filter(Boolean).join(", ").replace(/^./, (c) => c.toUpperCase());
};

// ---- what is kept ----
const END = "9999-12-31";
const isDay = (d: unknown): d is string => typeof d === "string" && day(d) !== undefined;
const isSpan = (s: Span | null) => isDay(s?.from) && isDay(s?.to) && s!.from <= s!.to;
const before = (d: string) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);
const spansOf = ({ voicePaid, paidVoiceSince: since }: PlanChoices): Span[] =>
  voicePaid !== undefined ? (Array.isArray(voicePaid) ? voicePaid.filter(isSpan) : []) : isDay(since) ? [{ from: since, to: END }] : [];
// The plan as it was last seen, or nothing if what is kept makes no sense.
export const planOf = ({ voicePlan: p }: PlanChoices): VoicePlan | undefined => (p && typeof p.tier === "string" && typeof p.status === "string" && isDay(p.day) ? p : undefined);
const kept = (all: Span[], voicePlan: VoicePlan | undefined): PlanChoices => {
  const voicePaid = all.filter(isSpan).sort((a, b) => a.from.localeCompare(b.from));
  return { voicePlan, voicePaid, paidVoiceSince: voicePaid[0]?.from };
};
const covers = (d: string) => (s: Span) => s.from <= d && d <= s.to;
const withDay = (all: Span[], d: string) => (all.some(covers(d)) ? all : [...all, { from: d, to: d }]);
const without = (all: Span[], d: string) => all.flatMap((s) => (covers(d)(s) ? [{ from: s.from, to: before(d) }, { from: new Date(Date.parse(d) + 86_400_000).toISOString().slice(0, 10), to: s.to }] : [s])).filter(isSpan);
const until = (all: Span[], d: string) => all.map((s) => (s.to > d ? { ...s, to: d } : s)); // a date typed by hand counts no further than the first look

// What ElevenLabs said, today.
export const seen = (c: PlanChoices, { tier, status }: Plan, today: string): PlanChoices => {
  const was = planOf(c), typed = c.voicePaid === undefined, is = planIs({ tier, status }), all = until(spansOf(c), is === "free" ? before(today) : today), plan = { tier: word(tier), status: word(status), day: today };
  if (is === "free") return kept(all, plan);
  if (is === "unsure") return kept(all, was?.said && was.tier === plan.tier && was.status === plan.status ? { ...plan, said: was.said } : plan);
  const on = was && planIs(was) === "paid" ? was.day : undefined;
  return kept(withDay(typed || on === undefined ? all : all.map((s) => (covers(on)(s) ? { ...s, to: today } : s)), today), plan);
};
// Its owner says it is paid today, or takes that back. Only where ElevenLabs did not say what it is.
export const sayPaid = (c: PlanChoices, today: string, on = true): PlanChoices => {
  const was = planOf(c);
  if (!was) throw new Refused("Your plan was not checked yet. Reload the page");
  if (planIs(was) !== "unsure") throw new Refused(planIs(was) === "free" ? "ElevenLabs says that your plan is not a paid one. After you upgrade, reload the page" : "ElevenLabs says already that your plan is paid. Reload the page");
  const { said, ...plan } = was;
  return on ? kept(withDay(spansOf(c), today), { ...plan, said: today }) : kept([said, today].filter(isDay).reduce(without, spansOf(c)), plan);
};
// The key was changed or removed: what is known was of the one before.
export const dropped = (c: PlanChoices, today: string): PlanChoices => (planOf(c) || c.paidVoiceSince !== undefined ? kept(until(spansOf(c), today), undefined) : {});
// Its owner says it was paid on the day of an old recording. That day alone counts.
export const hadPaid = (c: PlanChoices, on: string): PlanChoices => {
  if (!isDay(on)) throw new Refused("The day of this recording is not known. Reload the page");
  return kept(withDay(spansOf(c), on), planOf(c));
};

// ---- what follows ----
export const paidOn = (c: PlanChoices, on: string) => spansOf(c).some(covers(on));
// Whether a recording can be made now. The plan has to have been read today.
export const mayRecord = (c: PlanChoices, today: string) => {
  const p = planOf(c), is = p && planIs(p);
  return p?.day === today && (is === "paid" || (is === "unsure" && p.said === today));
};
// Why it can't, as far as the plan goes. Before it was ever read there is nothing to say: it is read when somebody asks for a recording.
export const NOT_FREE = "Voices from the free ElevenLabs plan are not allowed in posts";
export const planWhy = (c: PlanChoices): string | undefined => {
  const p = planOf(c), is = p && planIs(p), says = p && planSays(p);
  if (is === "free") return `Your ElevenLabs plan is not a paid one: ${says}. ${NOT_FREE}`;
  return is === "unsure" && !p!.said ? `Jauntcut can’t tell whether your ElevenLabs plan is paid${says ? `. ElevenLabs says: ${says}` : ""}. ${NOT_FREE}` : undefined;
};
// What a post says of its voice (paidVoiceSince in post.ts): the first of the paid days that its recording is among.
export const sinceFor = (c: PlanChoices, recorded: string | undefined) => (recorded ? spansOf(c).find(covers(recorded))?.from : undefined);
