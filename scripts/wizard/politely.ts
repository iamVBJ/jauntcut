// Asks the photo sites for something from inside a job. A site that asks to slow down is waited for here, where the
// page can say it: again every few seconds, or it would only say that the step is busy.
import { slowIn, waitText } from "../photo-rules";
import type { ToolCtx } from "./types";

export const WAITS = 3; // how often one call waits, for all it fetches
const SAID = 15; // s
// `most`: the longest it waits at once, in seconds. Asked for more, it gives up instead.
export const politely = async (ctx: ToolCtx, left: { waits: number; most?: number }, ...words: string[]) => {
  const r = await ctx.command("photos", ...words, "--no-wait"), slow = slowIn(r);
  if (!slow) return r;
  if (!left.waits || slow.seconds > (left.most ?? Infinity)) return { ...r, tooBusy: slow.why, seconds: slow.seconds };
  left.waits--;
  for (let s = slow.seconds; s > 0; s -= SAID) {
    ctx.say(waitText(slow.why, s));
    await new Promise((ok) => setTimeout(ok, Math.min(s, SAID) * 1000));
  }
  return { ...r, again: true };
};
