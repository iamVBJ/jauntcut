// Voices in Settings: the voice of each language in a box of its own, with a sample to play. "Change voice" opens the voices ElevenLabs has
// for that language in the same box (?language=hi). Below them, a voice is added with its ID. What ElevenLabs answers is in voice-list.ts.
import { NAMES } from "../../src/language";
import { FIRST_VOICES, isFirst } from "../first-voices";
import type { Spoken } from "../idea-languages";
import { icon } from "../look/icons";
import { act, field, filterBox, group, safe, segments, sound, tag, toLink } from "./ui";
import type { Narrator } from "./types";
import { type Asked, type Found, isTheirs, SPOKEN, type Voice } from "./voice-list";

const MY_VOICES = "https://elevenlabs.io/app/voice-lab", LIBRARY = "https://elevenlabs.io/app/voice-library";
export const away = (url: string, label: string, how = "b q", drawn: Parameters<typeof icon>[0] = "out") => `<a class="${how}" href="${url}" target="_blank" rel="noreferrer">${icon(drawn)}<span>${label}</span></a>`;

// What was asked for and is kept until the screen is closed. `gone`: voices whose sample was looked for and is not there.
export class Heard {
  account?: Voice[];
  library = new Map<Spoken, Found & Asked>();
  apart: Voice[] = []; // one in use that was looked for by its name
  gone = new Set<string>();
  stale = new Set<string>(); // the address that came with Jauntcut no longer works
  find = (l: Spoken, id: string) => [...(this.account ?? []), ...(this.library.get(l)?.voices ?? []), ...this.apart].find((v) => v.id === id);
  sample = (l: Spoken, id: string) => {
    const v = this.find(l, id);
    return v?.samples[l] ?? v?.samples.any ?? (isFirst(l, id) && !this.gone.has(id) && !this.stale.has(id) ? FIRST_VOICES[l].sample : undefined);
  };
}

export const voicesPage = ({ narrators, key, heard, open }: { narrators: Record<Spoken, Narrator>; key: boolean; heard: Heard; open?: Spoken }) => {
  const hear = (l: Spoken, v: Narrator) => sound(`/settings/sample/${l}/${v.id}`, `A sample of ${v.name}`);
  const player = (l: Spoken, n: Narrator) => {
    const url = heard.sample(l, n.id);
    const there = url ? isTheirs(url) : key && !heard.gone.has(n.id), says = there ? "The sample can’t be played now." : key ? "Jauntcut found no sample of this voice." : "To play a sample here, add your ElevenLabs key.";
    return `${there ? hear(l, n) : ""}<div${there ? " data-instead hidden" : ""}><p class="soft">${says}</p>${away(`${LIBRARY}?voiceId=${encodeURIComponent(n.id)}`, "Listen on ElevenLabs", "b q text")}</div>`;
  };
  const one = (l: Spoken, v: Voice) => {
    const url = v.samples[l] ?? v.samples.any;
    return `<li data-find="${safe(`${v.name} ${v.about}`)}"><div><b>${safe(v.name)}</b>${v.about ? `<small>${safe(v.about)}</small>` : ""}</div>${url && isTheirs(url) ? `<div>${hear(l, v)}<span class="soft" data-instead hidden>The sample can’t be played now</span></div>` : '<span class="soft">No sample</span>'}${narrators[l].id === v.id ? tag("In use", "green", "tick") : act("Use this voice", "settings/narrator", { language: l, id: v.id, name: v.name }, { quiet: true, about: `${v.name} for ${NAMES[l]}` })}</li>`;
  };
  const rows = (l: Spoken, id: string, label: string, voices: Voice[]) => `<ul class="rows voices" id="${id}" tabindex="0" aria-label="${label}">${voices.map((v) => one(l, v)).join("")}</ul>`;
  const choice = (l: Spoken) => {
    const name = NAMES[l], first = FIRST_VOICES[l], back = isFirst(l, narrators[l].id) ? "" : act(`Go back to ${first.name}`, "settings/narrator-off", { language: l }, { look: "text", icon: "undo", about: `the voice ${name} starts with` });
    if (!key) return `<p>To see and hear ElevenLabs’ voices here, add your ElevenLabs key first. Or find a voice on their website and add it below with its ID.</p><div class="acts">${toLink("/settings?part=elevenlabs", "Add your key", { icon: "key" })}${away(LIBRARY, "Voices on ElevenLabs")}${back}</div>`;
    const found = heard.library.get(l), mine = heard.account && [...heard.account].sort((a, b) => Number(l in b.samples) - Number(l in a.samples));
    const show = (label: string, how: Parameters<typeof act>[3]) => act(label, "settings/voices", { language: l }, how);
    if (!mine) return `<p>Jauntcut asks ElevenLabs for the voices in your account and in its Voice Library. This costs nothing.</p><div class="acts">${show(`Show ${name} voices`, { icon: "speaker" })}${back}</div>`;
    const search = group(`<div class="pair">${field("search", `Search ${name} voices`, { value: found?.search, hint: "Name or style, for example: calm" })}${act("Search", "settings/library", { language: l }, { quiet: true, icon: "find", about: `${name} voices` })}</div>`, `library-${l}`);
    const list = !found ? "" : `${found.voices.length ? rows(l, `library-${l}`, `${name} voices in the Voice Library`, found.voices) : `<p class="soft">${found.more ? "The voices found so far cost extra credits." : "No voices found."}</p>`}${found.more ? act("Show more voices", "settings/library", { language: l, more: true }, { quiet: true, icon: "down" }) : ""}`;
    return `${back ? `<div class="acts">${back}</div>` : ""}<div class="with"><h4>In your account</h4>${show("Refresh", { look: "text", icon: "same", about: "your ElevenLabs account" })}</div>${mine.length ? `${mine.length > 8 ? filterBox(`voices-${l}`, "Find a voice", { hint: "Name, accent or age" }) : ""}${rows(l, `voices-${l}`, `Voices in your account for ${name}`, mine)}<p class="soft" data-none hidden>No voices found.</p>` : '<p class="soft">Your ElevenLabs account has no voices yet.</p>'}
<h4>In ElevenLabs’ Voice Library</h4><p class="soft">${name} voices that anyone with a paid plan can use. Voices that cost extra credits are left out.</p>${found ? `${search}${list}` : show(`Show ${name} voices`, { quiet: true, icon: "speaker" })}`;
  };
  const box = (l: Spoken) => {
    const n = narrators[l], is = open === l, about = isFirst(l, n.id) ? FIRST_VOICES[l].about : (heard.find(l, n.id)?.about ?? "");
    return `<section class="speaks${is ? " open" : ""}" id="voice-${l}"><div class="speaker-now"><div><h3>${NAMES[l]}</h3><p class="who">${safe(n.name)}</p>${about ? `<p class="soft">${safe(about)}</p>` : ""}</div><div>${player(l, n)}</div>${toLink(`/settings?part=voices${is ? "" : `&language=${l}`}#voice-${l}`, is ? "Close" : "Change voice", { look: "tint", icon: is ? "close" : "same", about: NAMES[l] })}</div>${is ? `<div class="change">${choice(l)}</div>` : ""}</section>`;
  };
  const help = `<aside class="find-id" aria-label="Where do I find a voice ID?"><h4>Where do I find a voice ID?</h4><ol class="steps"><li>Open My Voices in ElevenLabs.</li><li>Press the three dots (More actions) at the voice you want.</li><li>Press <b>Copy voice ID</b>.</li><li>Come back and paste it here, in Voice ID.</li></ol>${away(MY_VOICES, "Open My Voices")}</aside>`;
  const byId = group(`<div><h4>Language</h4><p class="soft">What this voice will speak.</p>${segments("Language", SPOKEN.map((l) => ({ value: l, label: NAMES[l] })), { name: "language" })}</div>
<div><h4>Name</h4><p class="soft">Only for you, so you know the voice in Jauntcut. For example Asha.</p>${field("name", "Name")}</div>
<div><h4>Voice ID</h4><p class="soft">The code ElevenLabs gives each voice. About 20 letters and numbers, for example <span class="code">21m00Tcm4TlvDq8ikWAM</span>.</p>${field("id", "Voice ID")}</div>${act("Add and use voice", "settings/narrator", {}, { icon: "plus" })}`, "voice-by-id");
  return `${SPOKEN.map(box).join("")}<p class="soft under-voices">The samples are ElevenLabs’ own recordings. Playing them costs nothing.</p>
<section class="by-id"><h3>Add a voice with its ID</h3><p class="soft">For a voice you found on the ElevenLabs website. It replaces the voice of the language you choose.</p><div class="two">${byId}${help}</div></section>`;
};
