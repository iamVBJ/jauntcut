// The question about the ElevenLabs plan at the moment somebody says yes to a recording, of a whole text or of a line.
import { voiceKey } from "../env-file";
import { dayOf } from "../next-step";
import { type Plan, planIs, planOf, planWhy, type PlanChoices, sayPaid, seen } from "../voice-plan";
import { type Ctx, Refused } from "./types";

// The plan as ElevenLabs gives it at this moment, not as it was when the page was made. Where they don't say, the question that was
// answered with yes also asked whether it is paid (`paid`), and that counts for today.
export const askPlan = async ({ root, memory, now }: Ctx, b: Record<string, unknown>, ask: (key: string) => Promise<Plan>) => {
  const key = voiceKey(root), today = dayOf(now), none = "Nothing was recorded or charged", see = { go: "/settings?part=elevenlabs", label: "Open Settings" };
  if (!key) throw new Refused("Your ElevenLabs key is missing", see);
  const plan = await ask(key).catch((e) => { throw e instanceof Refused ? new Refused(`${e.message}. ${none}`, see) : e; });
  memory.choose(seen(memory.choices(), plan, today));
  const why = planWhy(memory.choices());
  if (why) throw new Refused(`${why}. ${none}`, see);
  if (planIs(plan) === "paid") return;
  if (b.paid !== true) throw new Refused(`ElevenLabs no longer says whether your plan is paid. ${none}. Reload the page and try again`);
  memory.choose(sayPaid(memory.choices(), today));
};
// Where ElevenLabs does not say whether the plan is paid, each yes to a recording says so for its day.
export const saysPaid = (c: PlanChoices): string | undefined => {
  const kept = planOf(c);
  return kept?.said && planIs(kept) === "unsure" ? "ElevenLabs does not tell Jauntcut your plan, so say yes only if you have a paid ElevenLabs plan today." : undefined;
};
