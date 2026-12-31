// The voice each language starts with, until another one is chosen in Settings. All three are from ElevenLabs' public Voice Library, as it
// was on 31 December 2026. `sample`: the address of their own recording, so that it can be heard before a key is saved.
//   en   the one ElevenLabs names in place of Sarah: its built-in voices, of which she is one, end on that day
//   hi   a teacher who explains a subject through stories, listed for teaching
//   mr   listed for podcasts, films and conversation
import type { Language } from "../src/language";

export type FirstVoice = { id: string; name: string; about: string; sample?: string };
export const FIRST_VOICES: Record<Language | "en", FirstVoice> = {
  en: { id: "OZ0L6eISlOejga3XjDFt", name: "Talia", about: "Warm, soft guide" },
  hi: { id: "PHCa8i8p7161Q1CIcc84", name: "Pratham", about: "Young man, teacher and storyteller", sample: "https://api.us.elevenlabs.io/v1/voices/PHCa8i8p7161Q1CIcc84/previews/audio?payload=eyJ2b2ljZV9zb3VyY2UiOiJjdXN0b20iLCJ3b3Jrc3BhY2VfaWQiOiJkN2ZlNjVmMTQxMTk0YTYzYWFhODRhOWM2ZDdlNjU5YSIsImZpbGVuYW1lIjoiMjQwMjRhYmYtMzgzZS00OWEzLTg5NzAtZDE5MjA4ZjlhYjYzLm1wMyIsInRpbWVzdGFtcCI6MTc5ODcyMjAwMDAwMDAwMH0%3D" },
  mr: { id: "BZJTXoq3UKstPy8WZSsT", name: "Devaki M", about: "Young woman, natural and expressive", sample: "https://api.us.elevenlabs.io/v1/voices/BZJTXoq3UKstPy8WZSsT/previews/audio?payload=eyJ2b2ljZV9zb3VyY2UiOiJjdXN0b20iLCJ3b3Jrc3BhY2VfaWQiOiI1MTRkOTRlOTI0MWM0OGU4Yjc5MDUzNzU3MjljNDM2ZiIsImZpbGVuYW1lIjoiU2dvaFhIWjlGMU1ETzRZTk91MjUubXAzIiwidGltZXN0YW1wIjoxNzk4NzIyMDAwMDAwMDAwfQ%3D%3D" },
};
// Chosen by nobody any more: the voice every version before had for English. It was kept beside a voice chosen for another language.
export const ENDED = "EXAVITQu4vr4xnSDxMaL";
export const isFirst = (l: Language | "en", id: string) => FIRST_VOICES[l].id === id;
