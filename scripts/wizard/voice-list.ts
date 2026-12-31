// The voices ElevenLabs has: those of the person's own account, and its public Voice Library, which has thousands for a language. What is
// taken from its answers, and which addresses count as its own. Nothing here is asked before a press (settings.ts).
import { NAMES } from "../../src/language";
import type { Spoken } from "../idea-languages";
import { reach } from "../voice-plan";
import { Refused } from "./types";

export type Voice = { id: string; name: string; about: string; samples: Partial<Record<Spoken | "any", string>> }; // samples: addresses at the voice service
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
const voiceOf = (v: Raw, about: unknown[]): Voice[] => {
  const id = word(v?.voice_id), name = word(v?.name);
  if (!VOICE_ID.test(id) || !name) return [];
  const tried = Array.isArray(v?.verified_languages) ? (v.verified_languages as Raw[]) : [];
  const samples: Voice["samples"] = typeof v?.preview_url === "string" ? { any: v.preview_url } : {};
  for (const t of tried) if (SPOKEN.includes(t?.language as Spoken) && typeof t?.preview_url === "string") samples[t.language as Spoken] ??= t.preview_url;
  return [{ id, name, about: about.map(word).filter(Boolean).join(", ").replaceAll("_", " "), samples }];
};
export const voicesIn = (answer: unknown): Voice[] => listIn(answer).flatMap((v) => {
  const labels = (v?.labels ?? {}) as Record<string, unknown>;
  return voiceOf(v, [labels.gender, labels.age, labels.accent, labels.description]);
});
// One whose owner asks more than the usual credits is left out: the price that is shown before a recording would be wrong for it.
const usualPrice = (v: Raw) => (v?.rate ?? 1) === 1 && !v?.fiat_rate;
export const libraryIn = (answer: unknown): Found => ({
  voices: listIn(answer).filter(usualPrice).flatMap((v) => voiceOf(v, [v?.gender, v?.age, v?.accent === "standard" ? "" : v?.accent, v?.descriptive, v?.use_case])),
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
export const sampleAt = async (url: string): Promise<Sound> => {
  if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site");
  const r = await reach(url), type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!r.ok || !/^audio\/[\w.-]+$/.test(type) || Number(r.headers.get("content-length") ?? 0) > MOST_SOUND) throw new Refused("ElevenLabs has no sample to play for this voice");
  const data = Buffer.from(await r.arrayBuffer());
  if (data.length > MOST_SOUND) throw new Refused("This sample is too long to play here");
  return { data, type };
};
