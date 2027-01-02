// Voices in Settings: a card for each language with its voice, a button to hear it, and "Change voice", which opens a window with the voices for
// that language alone (?language=hi). One is chosen there, or added with its ID. What ElevenLabs answers is in voice-list.ts.
import { NAMES } from "../../src/language";
import { FIRST_VOICES, isFirst } from "../first-voices";
import type { Spoken } from "../idea-languages";
import { icon } from "../look/icons";
import { act, field, group, more, safe } from "./ui";
import type { Narrator } from "./types";
import { type Found, isTheirs, SPOKEN, speaksIt, type Voice } from "./voice-list";

export const away = (url: string, label: string, how = "b q", drawn: Parameters<typeof icon>[0] = "out") => `<a class="${how}" href="${url}" target="_blank" rel="noreferrer">${icon(drawn)}<span>${label}</span></a>`;

// What was asked for and is kept until the screen is closed. `gone`: voices whose sample was looked for and is not there.
export class Heard {
  account?: Voice[];
  library = new Map<Spoken, Found & { page: number; why?: string }>(); // why: what ElevenLabs could not list
  apart: Voice[] = []; // one in use that was looked for by its ID
  gone = new Set<string>();
  mute = new Set<string>(); // addresses ElevenLabs sent no sound from
  stale = new Set<string>(); // the address that came with Jauntcut no longer works
  find = (l: Spoken, id: string) => [...(this.account ?? []), ...(this.library.get(l)?.voices ?? []), ...this.apart].find((v) => v.id === id);
  sample = (l: Spoken, id: string) => {
    const v = this.find(l, id);
    return v?.samples[l] ?? v?.samples.any ?? (isFirst(l, id) && !this.gone.has(id) && !this.stale.has(id) ? FIRST_VOICES[l].sample : undefined);
  };
  about = (l: Spoken, id: string) => (isFirst(l, id) ? FIRST_VOICES[l].about : (this.find(l, id)?.about ?? ""));
}
// What can be chosen for a language: the voice in use, the one it starts with, those of the account that speak it, then the library's. Each once.
// One that can't be heard is left out, but for the first two. `every`: with those, as one may have gone quiet while the window was open.
type Listed = Pick<Voice, "id" | "name" | "about">;
export const listFor = (l: Spoken, now: Narrator, heard: Heard, every = false): Listed[] => {
  const plays = (v: Voice) => { const url = v.samples[l] ?? v.samples.any; return every || (!!url && isTheirs(url) && !heard.mute.has(url)); };
  const first = FIRST_VOICES[l], all: Listed[] = [{ ...now, about: heard.about(l, now.id) }, { id: first.id, name: first.name, about: first.about }, ...(heard.account ?? []).filter(speaksIt(l)).filter(plays), ...(heard.library.get(l)?.voices ?? []).filter(plays)];
  return all.filter((v, i) => all.findIndex((x) => x.id === v.id) === i);
};

export const voicesPage = ({ narrators, heard, open }: { narrators: Record<Spoken, Narrator>; heard: Heard; open?: Spoken }) => {
  // A sample is fetched when it is played. Of the voice in use and the first one it may still have to be looked for.
  const play = (l: Spoken, { id, name }: Listed) => {
    const url = heard.sample(l, id), there = url ? isTheirs(url) : !heard.gone.has(id) && (id === narrators[l].id || isFirst(l, id));
    return there ? `<button type="button" class="hear" data-play aria-pressed="false" aria-label="${safe(`Play a sample of ${name}`)}">${icon("play")}${icon("pause")}</button><audio preload="none" src="${safe(`/settings/sample/${l}/${id}`)}"></audio>` : '<span class="hear off" aria-hidden="true"></span>';
  };
  const CANT = "<small data-instead hidden>This sample did not arrive from ElevenLabs. Is this Mac online?</small>";
  const row = (l: Spoken, v: Listed) => `<li data-voice>${play(l, v)}<label><span><b>${safe(v.name)}</b>${v.about ? `<small>${safe(v.about)}</small>` : ""}${CANT}</span><input type="radio" name="id" value="${safe(v.id)}"${v.id === narrators[l].id ? " checked autofocus" : ""}></label></li>`;
  const byId = (l: Spoken, shown: boolean) => more("Use a voice ID", group(`${field("name", "Name", { hint: "For example Asha" })}${field("id", "Voice ID", { hint: "21m00Tcm4TlvDq8ikWAM" })}<span data-needs>${act("Add", "settings/narrator", { language: l }, { about: `a voice for ${NAMES[l]} with its ID` })}</span>`, `voice-id-${l}`), shown);
  const pop = (l: Spoken) => {
    const found = heard.library.get(l);
    if (!found) return "";
    const says = found.why ?? (found.voices.length || !found.more ? "" : "The voices found so far cost extra credits.");
    return `<dialog class="voices-pop" data-opens="${l}" aria-labelledby="voices-h">${group(`<div class="vtop"><h2 id="voices-h">${NAMES[l]} voices</h2><button type="button" class="b q text" data-shut aria-label="Close">${icon("close")}</button></div>
<div class="vmid"><ul class="vlist">${listFor(l, narrators[l], heard).map((v) => row(l, v)).join("")}</ul>${says ? `<p class="soft">${safe(says)}</p>` : ""}${found.more ? group(act("Show more", "settings/library", { language: l }, { quiet: true, about: `${NAMES[l]} voices` })) : ""}${byId(l, !!found.why)}</div>
<div class="vend"><button type="button" class="b q text" data-shut>Cancel</button>${act("Use voice", "settings/pick", { language: l })}</div>`, `voices-${l}`)}</dialog>`;
  };
  const card = (l: Spoken) => {
    const n = narrators[l], about = heard.about(l, n.id);
    return `<section class="speaks" id="voice-${l}" data-voice><div><h4>${NAMES[l]}</h4><p class="who">${safe(n.name)}</p>${about ? `<p class="soft">${safe(about)}</p>` : ""}${CANT}</div>${play(l, { ...n, about })}${act("Change voice", "settings/voices", { language: l }, { quiet: true, about: NAMES[l] })}</section>`;
  };
  return `<div class="vcards">${SPOKEN.map(card).join("")}</div>${open ? pop(open) : ""}`;
};
