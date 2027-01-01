// Asking ElevenLabs for a recording: of a whole text (voice.ts) or of one line (line-voice.ts), in the same way, with the same care.
// Right before it is charged they are asked which plan it is, and what they answer is kept before anything else is done with it.
import type { Story } from "../src/story/schema";
import { Memory } from "./memory";
import { mayRecord, type PlanChoices, planWhy, readPlan, seen } from "./voice-plan";
import { MODEL } from "./voice-print";
import { keepPaid, type Paid } from "./wizard/takes";

export const inOneLine = (e: unknown) => (e as Error).message.trim().replace(/\s*\n\s*/g, "; "); // the screen shows the last line of what a command said
// The free plan has no licence for posts, and the plan can have changed since somebody said yes.
export const askPlan = async (key: string, today: string) => {
  const none = "Nothing was recorded or charged", plan = await readPlan(key).catch((e) => { throw new Error(`${(e as Error).message}. ${none}`); });
  let now: PlanChoices;
  try {
    const memory = new Memory(".");
    try {
      memory.choose(seen(memory.choices(), plan, today)); // unsaved, the recording would count as one from no paid plan
      now = memory.choices();
    } finally {
      memory.close();
    }
  } catch (e) {
    throw new Error(`Your ElevenLabs plan could not be saved: ${inOneLine(e)}. ${none}`);
  }
  if (!mayRecord(now, today)) throw new Error(`${planWhy(now) ?? "You did not say today that your ElevenLabs plan is paid"}. ${none}. Open Settings in Jauntcut, under ElevenLabs`);
};
// From the moment it is asked for it is charged for, so a Stop waits for the answer and for it to be saved. Not for
// ever: whoever sent the signal (mcp-jobs.ts) waits a little longer than this before it ends it by force.
const HOLDS = 120_000;
const holdingStop = async <T>(what: () => Promise<T>): Promise<T> => {
  let stopped = false;
  const hold = () => {
    if (stopped) return;
    stopped = true;
    console.log("Stopping once the recording that is being paid for has arrived");
    setTimeout(() => {
      console.error("the recording did not arrive in time, so there is nothing to use. ElevenLabs may have charged for it");
      process.exit(143);
    }, HOLDS).unref();
  };
  const signals = ["SIGTERM", "SIGINT", "SIGHUP"] as const;
  signals.forEach((s) => process.on(s, hold));
  try {
    return await what();
  } catch (e) {
    if (stopped) console.error((e as Error).message);
    throw e;
  } finally {
    signals.forEach((s) => process.off(s, hold));
    if (stopped) process.exit(143);
  }
};
// Charged for from here on. The words of one line go out just as a whole text does, and nothing of the lines around it goes with them:
// ElevenLabs has previous_text, next_text and request ids for that, but doesn't say that eleven_v4 takes them, and it can't be tried
// without paying for it.
export const record = (key: string, slug: string, s: Pick<Story, "voice" | "language">, text: string, about: Pick<Paid, "print" | "line" | "lines">) => holdingStop(async (): Promise<Paid> => {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${s.voice.id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    redirect: "error", // the key goes to no other address
    headers: { "xi-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({ text, model_id: MODEL, ...(s.language ? { language_code: s.language } : {}), voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
  }).catch(() => {
    throw new Error("the connection broke before the recording arrived, so there is nothing to use. ElevenLabs may have charged for it"); // it can't be told whether they had begun
  });
  if (!res.ok) throw new Error(`voice service said ${res.status}: ${await res.text()}`);
  const answer = await res.text().catch(() => {
    throw new Error("the recording did not arrive whole, so there is nothing to use. ElevenLabs may have charged for it");
  });
  const p = { ...about, slug, model: MODEL, recorded: new Date().toISOString(), answer };
  console.log(`voice: ${res.headers.get("character-cost")} credits`);
  try {
    if (keepPaid(".", slug, p) === "elsewhere") console.log("The disk is full, so the recording is kept in the temporary folder. Make room soon and use it: the next try finds it there, and is not charged");
  } catch (e) {
    throw new Error(`the recording arrived and was charged, but could not be saved: ${inOneLine(e)}`);
  }
  return p;
});
