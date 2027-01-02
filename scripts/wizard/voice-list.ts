// The voices ElevenLabs has: those of the person's own account, and its public Voice Library, which has thousands for a language. What is
// taken from its answers, and which addresses count as its own. Nothing here is asked before a press (settings.ts).
import { NAMES } from "../../src/language";
import type { Spoken } from "../idea-languages";
import { reach } from "../voice-plan";
import { Refused } from "./types";

// samples: addresses at the voice service. speaks: the languages it is marked with, where ElevenLabs names any.
export type Voice = { id: string; name: string; about: string; samples: Partial<Record<Spoken | "any", string>>; speaks?: string[] };
export type Asked = { language: Spoken; search: string; page: number };
export type Found = { voices: Voice[]; more: boolean };
export type Sound = { data: Buffer; type: string };

export const SPOKEN = Object.keys(NAMES) as Spoken[];
export const VOICE_ID = /^[A-Za-z0-9]{8,64}$/; // it becomes part of an address when a voice is recorded
const VOICES = "https://api.elevenlabs.io/v1/voices", LIBRARY = "https://api.elevenlabs.io/v1/shared-voices", ON_A_PAGE = 30, MOST_SOUND = 10e6;

// Only from its own host names, and from its own shelf at the one other host it keeps samples on: an address in its answer could name any
// other, also one on this Mac.
export const isTheirs = (url: string) => {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port, username, password, pathname } = new URL(url);
  return protocol === "https:" && !port && !username && !password && (hostname === "elevenlabs.io" || hostname.endsWith(".elevenlabs.io") || (hostname === "storage.googleapis.com" && pathname.startsWith("/eleven-public-prod/")));
};

type Raw = Record<string, unknown> | null;
const word = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
const listIn = (answer: unknown): Raw[] => {
  const all = (answer as { voices?: unknown } | null)?.voices;
  if (!Array.isArray(all)) throw new Refused("ElevenLabs answered with something that is not a list of voices");
  return all;
};
// "Prince - Deep, Suspenseful Storyteller" is a name and what its owner says of it.
const AGES: Record<string, string> = { young: "Young", middle_aged: "Middle-aged", old: "Older" }, WHO: Record<string, string> = { male: "man", female: "woman" };
const personOf = (gender: unknown, age: unknown) => { const who = WHO[word(gender)], years = AGES[word(age)]; return !who ? "" : years ? `${years} ${who}` : who.replace(/^./, (c) => c.toUpperCase()); };
const voiceOf = (v: Raw, { gender, age, accent, more }: { gender: unknown; age: unknown; accent: unknown; more: unknown[] }): Voice[] => {
  const id = word(v?.voice_id), [, name, says = ""] = /^(.*?)(?:\s[-–—]\s(.*))?$/.exec(word(v?.name))!;
  if (!VOICE_ID.test(id) || !name) return [];
  const who = [personOf(gender, age), word(accent).replace(/^./, (c) => c.toUpperCase())], about = (says ? [says, who.filter(Boolean).join(", ")] : [[...who, ...more.map(word)].filter(Boolean).join(", ").replaceAll("_", " ")]).filter(Boolean).join(". ");
  const tried = Array.isArray(v?.verified_languages) ? (v.verified_languages as Raw[]) : [];
  const samples: Voice["samples"] = typeof v?.preview_url === "string" ? { any: v.preview_url } : {};
  for (const t of tried) if (SPOKEN.includes(t?.language as Spoken) && typeof t?.preview_url === "string") samples[t.language as Spoken] ??= t.preview_url;
  return [{ id, name, about, samples }];
};
// Those ElevenLabs put into every account ("premade") ended on 31 December 2026, and are still in its answer.
export const voicesIn = (answer: unknown): Voice[] => listIn(answer).filter((v) => v?.category !== "premade").flatMap((v) => {
  const labels = (v?.labels ?? {}) as Record<string, unknown>, tried = Array.isArray(v?.verified_languages) ? (v.verified_languages as Raw[]) : [];
  const speaks = [...new Set([labels.language, ...tried.map((t) => t?.language)].map(word).filter(Boolean))];
  return voiceOf(v, { gender: labels.gender, age: labels.age, accent: labels.accent, more: [labels.description] }).map((x) => ({ ...x, ...(speaks.length ? { speaks } : {}) }));
});
// Whether it is one for this language. Of one that is marked with none, nobody knows: it is the person's own, and not left out.
export const speaksIt = (l: Spoken) => ({ speaks }: Voice) => !speaks || speaks.some((x) => x === l || x.startsWith(`${l}-`));
// One whose owner asks more than the usual credits is left out: the price that is shown before a recording would be wrong for it.
const usualPrice = (v: Raw) => (v?.rate ?? 1) === 1 && !v?.fiat_rate;
export const libraryIn = (answer: unknown): Found => ({
  voices: listIn(answer).filter(usualPrice).flatMap((v) => voiceOf(v, { gender: v?.gender, age: v?.age, accent: v?.accent === "standard" ? "" : v?.accent, more: [v?.descriptive, v?.use_case] })),
  more: (answer as { has_more?: unknown }).has_more === true,
});

const answerOf = async (url: string, key: string) => {
  const r = await reach(url, { "xi-api-key": key });
  if (r.status === 401 || r.status === 403) throw new Refused("ElevenLabs rejected this key. Check the key, or enter a voice ID yourself");
  if (!r.ok) throw new Refused(`ElevenLabs could not list the voices (${r.status}). Try again later`);
  return r.json().catch(() => undefined) as Promise<unknown>;
};
export const accountVoices = async (key: string) => voicesIn(await answerOf(VOICES, key));
export const libraryVoices = async (key: string, { language, search, page }: Asked) =>
  libraryIn(await answerOf(`${LIBRARY}?${new URLSearchParams({ language, page_size: String(ON_A_PAGE), page: String(page), ...(search ? { search } : {}) })}`, key));
// What a sound is, from how the file begins. What ElevenLabs calls it can't be gone by: half of its MP3 samples come as "text/plain".
export const soundType = (b: Buffer): string | undefined => {
  const at = (from: number, to: number) => b.toString("latin1", from, to);
  if (at(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return "audio/mpeg";
  if (at(0, 4) === "RIFF" && at(8, 12) === "WAVE") return "audio/wav";
  return at(0, 4) === "OggS" ? "audio/ogg" : undefined;
};
export const NO_SAMPLE = "ElevenLabs has no sample to play for this voice"; // for good. Anything else that goes wrong may pass
export const sampleAt = async (url: string): Promise<Sound> => {
  if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site");
  const r = await reach(url);
  if (r.status === 408 || r.status === 429 || r.status >= 500) throw new Refused(`ElevenLabs could not send this sample (${r.status}). Try again later`);
  if (!r.ok || Number(r.headers.get("content-length") ?? 0) > MOST_SOUND) throw new Refused(NO_SAMPLE);
  const data = Buffer.from(await r.arrayBuffer()), type = soundType(data);
  if (!type) throw new Refused(NO_SAMPLE);
  if (data.length > MOST_SOUND) throw new Refused("This sample is too long to play here");
  return { data, type };
};
