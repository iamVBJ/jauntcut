// When an idea is worth posting, and how fresh its facts are. Most ideas are good on any day, and then nothing is said. Only what goes
// out of date has a last day: news, and a rule or a fact with an official page and a day. A day is never made up. No network here.
import { day as dayNumber } from "../src/carousel/words";
import { type Idea, NEWS_FROM, NEWS_READ, STALE } from "./idea-rules";

// `by`, `day` and `checked` are days as 2027-01-08; `says` and `old` are for people. `late`: the last day has passed.
export type Timing = { expires?: { by: string; says: string; late?: true }; best?: { day: string; says: string }; fresh?: { checked?: string; old: string[] } };

const numberOf = (d: unknown) => (typeof d === "string" ? dayNumber(d) : undefined);
const inWords = (d: string, year: boolean) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
export const sayDay = (d: string) => (numberOf(d) === undefined ? d : inWords(d, true));
const NEAR = 180; // days: further away the year is said too
export const shortDay = (d: string, today: string) => (numberOf(d) === undefined ? d : inWords(d, Math.abs(numberOf(d)! - (numberOf(today) ?? -Infinity)) > NEAR));

// As idea-rules.ts has them for a new idea. One that has been in the list for a while gets old there.
const ago = (n: number) => `${n} day${n === 1 ? "" : "s"} ago`;
export const gotOld = (i: Idea, today: string): string[] => {
  const now = numberOf(today)!, since = (d: unknown) => (numberOf(d) === undefined ? undefined : now - numberOf(d)!), says: string[] = [];
  const isNews = i.kind === "news", date = i.now?.date, past = since(date), happened = isNews && "happened" in i ? since(i.happened) : undefined, read = isNews && "read" in i ? since(i.read) : undefined, checked = since(i.official?.checked);
  if (past !== undefined && past > 0) {
    if (goesOff(i)) says.push(isNews ? `This news was only current until ${sayDay(date!)}. It is too late to post it` : `This was only right until ${sayDay(date!)}. It may be too late to post it`);
    else if (!looksBack(i.now.why ?? "", date!)) says.push(`The day this idea was for, ${sayDay(date!)}, has passed. Check that it is still right`); // an anniversary is as good on any other day
  }
  if (happened !== undefined && happened > NEWS_FROM) says.push(`This happened ${ago(happened)}. That is old for news`);
  if (read !== undefined && read > NEWS_READ) says.push(`The sources were last checked ${ago(read)}. Something may have changed`);
  if (checked !== undefined && checked > STALE) says.push(`The official source was last checked ${ago(checked)}. It needs a new check`);
  return says;
};

// Its day is that of something long ago: "the landing was on 20 July 1969", "60 years since …".
const MONTH = "January|February|March|April|May|June|July|August|September|October|November|December";
const looksBack = (why: string, date: string) =>
  /\banniversary\b|\byears (since|ago)\b/i.test(why) || [...why.matchAll(new RegExp(`(\\d{1,2}) (${MONTH}) (\\d{3,4})\\b`, "g"))].some(([, d, m, y]) => Number(y) < Number(date.slice(0, 4)) - 1 && m === inWords(date, false).split(" ")[1] && Math.abs(Number(d) - Number(date.slice(8))) <= 3);
const SEASONS: readonly unknown[] = ["seasonal", "offbeat", "trip"];
const goesOff = (i: Idea) => i.kind === "news" || (!!i.official?.url && !SEASONS.includes(i.kind) && !looksBack(i.now?.why ?? "", i.now!.date!));

const ended = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);
const small = (s: string) => s.replace(/^(The|A|An|It|Its|This|That|These|There|In|On|From|People|Many)\b/, (w) => w.toLowerCase());
export const timing = (i: Idea, today: string): Timing => {
  const date = i.now?.date, at = numberOf(date), now = numberOf(today)!, why = small((i.now?.why ?? "").trim()), t: Timing = {};
  if (at !== undefined && goesOff(i)) t.expires = at < now ? { by: date!, late: true, says: `This was good to post until ${shortDay(date!, today)}.` } : { by: date!, says: ended(`Good to post by ${shortDay(date!, today)}${why ? `, because ${why}` : ""}`) };
  else if (at !== undefined && at >= now) t.best = { day: date!, says: ended(`Any day is fine. Around ${shortDay(date!, today)} fits well${why ? `: ${why}` : ""}`) };
  // Of two days the older one: the facts are as fresh as the one that was read first.
  const read = [i.official?.checked, i.kind === "news" && "read" in i ? i.read : undefined].filter((d): d is string => numberOf(d) !== undefined && numberOf(d)! <= now).sort()[0], old = gotOld(i, today);
  if (read || old.length) t.fresh = { ...(read ? { checked: read } : {}), old };
  return t;
};
// The same in a few words, for a list. Nothing for an idea that is good on any day.
export const whenShort = ({ expires, best }: Timing, today: string) =>
  expires ? `${expires.late ? "Too late since" : "Good to post by"} ${shortDay(expires.by, today)}` : best ? `Good to post around ${shortDay(best.day, today)}` : undefined;
