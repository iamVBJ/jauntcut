// Settings: the assistant, the voice service's key, a narrator for each language, what a new post starts with, who
// the ideas are for, what you prefer, and a copy of everything. The key goes into .env and is never shown again.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { NAMES } from "../../src/language";
import { ASSISTANT, openSignIn } from "../assistant";
import { NOT_IN_IT, type Backup, backUp, backupSize } from "../backup";
import { anywhere, type Choice, codesIn, isChoice, kindsOf, nameOf } from "../country-rules";
import { dropVoiceKey, hasVoiceKey, saveVoiceKey, voiceKey } from "../env-file";
import { languagesIn, languagesOf, type Spoken } from "../idea-languages";
import { KINDS, kindsIn, nameOfKind } from "../kinds";
import { dayOf } from "../next-step";
import { type Body, type Ctx, type Narrator, number, Refused, type StepModule, text } from "./types";
import { act, choose, field, filterBox, group, link, more, note, panels, picks, safe, sound, tick } from "./ui";

export type Voice = { id: string; name: string; about: string; samples: Partial<Record<Spoken | "any", string>> }; // samples: addresses at the voice service
export type Sound = { data: Buffer; type: string };
// What reaches outside this Mac, or opens something on it. The tests put their own here.
export type Services = { voices(key: string): Promise<Voice[]>; sample(url: string): Promise<Sound>; signIn(): Promise<void>; sizeOf: typeof backupSize; copy: typeof backUp };
export type SettingsStep = StepModule & { sample(ctx: Ctx, language: string, id: string): Promise<Sound | undefined> };

const SPOKEN = Object.keys(NAMES) as Spoken[];
const SERVICE = "https://api.elevenlabs.io/v1/voices";
const VOICE_ID = /^[A-Za-z0-9]{8,64}$/; // it becomes part of an address when a voice is recorded
const LONGEST = 300;
const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- the voice service ----
// Only from its own host names: an address in its answer could name any other, also one on this Mac.
export const isTheirs = (url: string) => {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port, username, password } = new URL(url);
  return protocol === "https:" && !port && !username && !password && (hostname === "elevenlabs.io" || hostname.endsWith(".elevenlabs.io"));
};
export const voicesIn = (answer: unknown): Voice[] => {
  const all = (answer as { voices?: unknown } | null)?.voices;
  if (!Array.isArray(all)) throw new Refused("ElevenLabs answered with something that is not a list of voices");
  const word = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
  return all.flatMap((v: Record<string, unknown> | null) => {
    const id = word(v?.voice_id), name = word(v?.name), labels = (v?.labels ?? {}) as Record<string, unknown>;
    if (!VOICE_ID.test(id) || !name) return [];
    const tried = Array.isArray(v?.verified_languages) ? (v.verified_languages as Record<string, unknown>[]) : [];
    const samples: Voice["samples"] = typeof v?.preview_url === "string" ? { any: v.preview_url } : {};
    for (const t of tried) if (SPOKEN.includes(t?.language as Spoken) && typeof t.preview_url === "string") samples[t.language as Spoken] ??= t.preview_url;
    return [{ id, name, about: [labels.gender, labels.age, labels.accent, labels.description].map(word).filter(Boolean).join(", ").replaceAll("_", " "), samples }];
  });
};
const reach = async (url: string, headers: Record<string, string> = {}) => {
  try {
    return await fetch(url, { headers, redirect: "error", signal: AbortSignal.timeout(20_000) });
  } catch { // its reason could hold the address, and says nothing to a person
    throw new Refused("ElevenLabs could not be reached. Is this Mac online?");
  }
};
const MOST_SOUND = 10e6;
export const SERVICES: Services = {
  async voices(key) {
    const r = await reach(SERVICE, { "xi-api-key": key });
    if (r.status === 401 || r.status === 403) throw new Refused("ElevenLabs does not accept this key, or the key may not list voices. Replace it, or type the narrator by hand");
    if (!r.ok) throw new Refused(`ElevenLabs could not list the voices (${r.status}). Try again later`);
    return voicesIn(await r.json().catch(() => undefined));
  },
  async sample(url) {
    if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site");
    const r = await reach(url), type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok || !/^audio\/[\w.-]+$/.test(type) || Number(r.headers.get("content-length") ?? 0) > MOST_SOUND) throw new Refused("ElevenLabs has no sample to play for this voice");
    const data = Buffer.from(await r.arrayBuffer());
    if (data.length > MOST_SOUND) throw new Refused("This sample is too long to play here");
    return { data, type };
  },
  signIn: openSignIn, sizeOf: backupSize, copy: backUp,
};

// ---- what is typed ----
const inOneLine = (b: Body, name: string, what: string, most: number) => {
  const said = typeof b[name] === "string" ? (b[name] as string).replace(/\s+/g, " ").trim() : "";
  if (!said) throw new Refused(`Write ${what} first`);
  if ([...said].length > most) throw new Refused(`That is too long: ${most} letters at most`);
  return said;
};
const language = (b: Body, name = "language"): Spoken => {
  const l = text(b, name);
  if (!SPOKEN.includes(l as Spoken)) throw new Refused("This language isn’t one Jauntcut speaks");
  return l as Spoken;
};
const names = (b: Body, name: string) => (Array.isArray(b[name]) ? (b[name] as unknown[]).filter((x) => typeof x === "string").join(",") : "");
// The rules for ideas say what is wrong in words for a person.
const orRefuse = <T,>(what: () => T): T => {
  try {
    return what();
  } catch (e) {
    throw new Refused(big((e as Error).message));
  }
};
const folderFrom = (b: Body, root: string) => {
  const said = typeof b.to === "string" ? b.to.trim() : "";
  if (!said) throw new Refused("Write which folder it goes to");
  const to = said === "~" || said.startsWith("~/") ? join(homedir(), said.slice(1)) : said;
  if (!isAbsolute(to)) throw new Refused("Write the whole way to the folder, starting with / or ~");
  if (!statSync(to, { throwIfNoEntry: false })?.isDirectory()) throw new Refused("There is no such folder. Make it in Finder first");
  if (`${realpathSync.native(to)}/`.startsWith(`${realpathSync.native(root)}/`)) throw new Refused("Choose a folder outside Jauntcut’s own, so that the copy is still there if this one is lost");
  return resolve(to);
};
const sized = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
const longDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const settingsWith = (outside: Services): SettingsStep => {
  // Asked for by a press, and kept until the screen is closed: by folder, as the tests have several.
  const listed = new Map<string, Voice[]>(), weighed = new Map<string, { to: string; bytes: number }>(), copied = new Map<string, Backup>();
  const setNarrator = ({ memory }: Ctx, l: Spoken, n: Narrator | undefined) => {
    const { [l]: _, ...others } = memory.choices().narrators;
    memory.choose({ narrators: n ? { ...others, [l]: n } : others });
  };

  const assistantPart = ({ assistant }: Ctx) => {
    const name = safe(ASSISTANT.name), again = act("Check again", "settings/check", {}, { quiet: true });
    if (assistant === "ready") return `<p>${name} is ready. It works on your own plan, through ${safe(ASSISTANT.program)} on this Mac.</p>${again}`;
    if (assistant === "signedout") return `${note(`${safe(ASSISTANT.program)} is on this Mac, but nobody is signed in to it.`, "warn")}<p class="soft">The sign-in opens in the Terminal and is ${safe(ASSISTANT.program)}’s own. Jauntcut never sees it. Come back here when it is done.</p><div class="acts">${act("Open sign-in", "settings/signin")}${again}</div>`;
    return `${note(`${safe(ASSISTANT.program)} is not on this Mac yet. ${name} finds ideas, writes and designs through it, on your own plan.`, "warn")}<p>${link(ASSISTANT.installPage, `How to install ${ASSISTANT.program}`)}</p><p class="soft">Without it you can still read everything already made, record a voice and make the files.</p>${again}`;
  };
  const keyPart = (ctx: Ctx) => {
    const { paidVoiceSince: since } = ctx.memory.choices();
    const put = (label: string) => group(`${field("key", "ElevenLabs key", { type: "password", hint: "Paste it here" })}${act(label, "settings/key")}`, "key");
    const key = hasVoiceKey(ctx.root)
      ? `<p>The ElevenLabs key is saved.</p>${more("Replace the key", put("Replace"))}${act("Remove", "settings/key-off", {}, { quiet: true, ask: "Remove the ElevenLabs key from this Mac? No voice can be recorded until there is one again." })}`
      : `<p class="soft">It records the narrator of a video. The key is written to the file .env, which only you can read, and is not shown again.</p>${put("Save the key")}`;
    return `${key}<h3>The day your paid plan started</h3><p class="soft">${since ? `You gave ${longDay(since)}.` : "Not given yet, so nothing can be recorded."} The free plan allows no commercial use, so a voice recorded before this day can’t go out.</p>
${group(`${field("since", "Day", { type: "date", value: since ?? "" })}<div class="acts">${act("Save the day", "settings/since", {}, { quiet: true })}${since ? act("Take it away", "settings/since-off", {}, { quiet: true }) : ""}</div>`, "since")}`;
  };
  const narratorPart = (ctx: Ctx) => {
    const { narrators } = ctx.memory.choices(), voices = listed.get(ctx.root), key = hasVoiceKey(ctx.root);
    const row = (l: Spoken, v: Voice) => {
      const mine = narrators[l]?.id === v.id, sample = v.samples[l] ?? v.samples.any, own = l in v.samples;
      return `<li data-find="${safe(`${v.name} ${v.about}`)}"><div><b>${safe(v.name)}</b>${v.about ? `<br><span class="soft">${safe(v.about)}</span>` : ""}${l !== "en" ? `<br><span class="soft">${own ? `Tried in ${NAMES[l]}` : `Not listed as tried in ${NAMES[l]}`}</span>` : ""}</div>${sample && isTheirs(sample) ? sound(`/settings/sample/${l}/${v.id}`, `A sample of ${v.name}`) : '<span class="soft">No sample to play here</span>'}${mine ? "<b>Chosen</b>" : act("Choose", "settings/narrator", { language: l, id: v.id, name: v.name }, { quiet: true })}</li>`;
    };
    const panel = (l: Spoken) => {
      const n = narrators[l], sorted = [...(voices ?? [])].sort((a, b) => Number(l in b.samples) - Number(l in a.samples));
      const list = !voices ? (key ? act("Show the voices of my account", "settings/voices", {}, { quiet: true }) : '<p class="soft">Save the ElevenLabs key above to choose from the voices of your account, or type one below.</p>')
        : !voices.length ? '<p class="soft">There are no voices in this account.</p>'
        : `${voices.length > 8 ? filterBox(`voices-${l}`, "Find a voice") : ""}<ul class="rows voices" id="voices-${l}" tabindex="0" aria-label="Voices for ${NAMES[l]}">${sorted.map((v) => row(l, v)).join("")}</ul><p class="soft" data-none hidden>No voice fits what you typed.</p>`;
      return `<p>${n ? `<b>${safe(n.name)}</b> speaks in ${NAMES[l]}.` : `No narrator is chosen for ${NAMES[l]}, so nothing can be recorded in it yet.`}</p>${list}
${more("Type one by hand", group(`<p class="soft">ElevenLabs shows a voice’s ID in its menu, under My Voices.</p>${field("name", "Name")}${field("id", "Voice ID")}${act(`Use for ${NAMES[l]}`, "settings/narrator", { language: l }, { quiet: true })}`, `hand-${l}`))}
${n && l !== "en" ? act(`Choose nobody for ${NAMES[l]}`, "settings/narrator-off", { language: l }, { quiet: true }) : ""}`;
    };
    return `<p class="soft">This is who speaks in new posts. A post that is recorded keeps its voice.</p>${picks("speaker", SPOKEN.map((l) => ({ key: l, html: `<b>${NAMES[l]}</b><br><span class="soft">${safe(narrators[l]?.name ?? "Nobody yet")}</span>` })))}${panels("speaker", SPOKEN.map((l) => ({ key: l, html: panel(l) })))}`;
  };
  const startPart = ({ memory }: Ctx) => {
    const c = memory.choices();
    return `<p class="soft">You can still choose differently for each post.</p>${group(`${choose("language", SPOKEN.map((l) => ({ value: l, label: NAMES[l] })), c.language, "Language")}${choose("look", [{ value: "drawn", label: "Drawn" }, { value: "photos", label: "Real photos" }], c.look, "Look")}${act("Save", "settings/start", {}, { quiet: true })}`, "start")}`;
  };
  const ideasPart = ({ memory }: Ctx) => {
    const c = memory.choices().ideas;
    return `<p class="soft">What is looked for the next time you press Find new ideas.</p>${group(`${field("for", "Who they are for", { value: c.for.map(nameOf).join(", "), hint: "India, United Kingdom" })}${field("about", "Countries they are about", { value: c.about.length ? c.about.map(nameOf).join(", ") : "anywhere", hint: "Japan, Sri Lanka, or anywhere" })}
${tick("kinds", KINDS.map((k) => ({ value: nameOfKind(k), label: big(nameOfKind(k)) })), kindsOf(c).map(nameOfKind), "Kinds")}${tick("languages", SPOKEN.map((l) => ({ value: NAMES[l], label: NAMES[l] })), languagesOf(c).map((l) => NAMES[l]), "Languages to look in")}${act("Save", "settings/ideas", {}, { quiet: true })}`, "ideas")}`;
  };
  const preferencePart = ({ memory }: Ctx) => {
    const all = memory.preferences();
    return `<p class="soft">One sentence each. They are given to every writing and design job.</p>${all.length ? `<div class="rows">${all.map((p) => group(`<div class="pair">${field("text", "Preference", { value: p.text })}<div class="acts">${act("Change", "settings/preference", { id: p.id }, { quiet: true })}${act("Delete", "settings/preference-off", { id: p.id }, { quiet: true, ask: `Delete this preference?\n\n${p.text}` })}</div></div>`, `preference-${p.id}`)).join("")}</div>` : ""}
${group(`<div class="pair">${field("text", all.length ? "Another one" : "The first one", { hint: "Shorter opening lines" })}<div class="acts">${act("Add", "settings/preference-new")}</div></div>`, "preference-new")}`;
  };
  const backupPart = ({ root }: Ctx) => {
    const w = weighed.get(root), drives = existsSync("/Volumes") ? readdirSync("/Volumes").map((v) => join("/Volumes", v)) : [];
    const what = '<p class="soft">Copies what Jauntcut remembers, your posts, ideas, photos and sounds, and the packed files. The key is never in it. How to bring a copy back is in the guide.</p>';
    const where = (label: string, quiet: boolean) => group(`${field("to", "Folder it goes to", { value: w?.to ?? "", hint: "~/Documents", list: ["~/Documents", "~/Desktop", ...drives] })}${act(label, "settings/size", {}, { quiet })}`, "backup");
    const c = copied.get(root), last = c ? note(`Copied to <b>${safe(c.dir)}</b>, ${sized(c.bytes)}.${c.left.length ? ` Left out:<br>${c.left.map(safe).join("<br>")}` : ""}<br>${safe(NOT_IN_IT)}`) : "";
    return last + (w ? `${what}<p><b>${sized(w.bytes)}</b> goes to <b>${safe(w.to)}</b>, in a folder of its own.</p>${act("Back up", "settings/backup", { to: w.to })}${more("Another folder, or work out the size again", where("Work out the size", true))}` : `${what}${where("Work out the size", true)}`);
  };
  const PARTS: [string, string, (ctx: Ctx) => string][] = [
    ["assistant", `Connect ${ASSISTANT.name}`, assistantPart], ["voice", "Voice service", keyPart], ["narrators", "Narrators", narratorPart], ["start", "What a new post starts with", startPart],
    ["ideas", "Ideas", ideasPart], ["preferences", "Preferences", preferencePart], ["backup", "Back up", backupPart],
  ];
  const has = ({ memory }: Ctx, id: number) => {
    if (!memory.preferences().some((p) => p.id === id)) throw new Refused("This preference isn’t there any more. Load the page again");
    return id;
  };
  const isNew = ({ memory }: Ctx, said: string, id?: number) => {
    if (memory.preferences().some((p) => p.text === said && p.id !== id)) throw new Refused("You have this preference already");
    return said;
  };

  return {
    page: async (ctx) => ({
      title: "Settings",
      body: `<div class="set"><nav aria-label="Settings">${PARTS.map(([id, name]) => `<a href="#${id}">${safe(name)}</a>`).join("")}</nav><div>${PARTS.map(([id, name, part]) => `<section id="${id}"><h2>${safe(name)}</h2>${part(ctx)}</section>`).join("")}</div></div>`,
    }),
    actions: {
      check: async ({ assistant }) => ({ say: assistant === "ready" ? `${ASSISTANT.name} is ready` : assistant === "signedout" ? "Nobody is signed in yet" : `${ASSISTANT.program} was not found on this Mac` }),
      signin: async () => {
        await outside.signIn();
        return { say: "The sign-in is open in the Terminal" };
      },
      key: async ({ root }, b) => {
        saveVoiceKey(root, typeof b.key === "string" ? b.key : "");
        listed.delete(root); // another key can be another account
        return { say: "Key saved" };
      },
      "key-off": async ({ root }) => {
        dropVoiceKey(root);
        listed.delete(root);
        return { say: "Key removed" };
      },
      since: async ({ memory, now }, b) => {
        const day = typeof b.since === "string" ? b.since.trim() : "", at = new Date(`${day}T00:00:00Z`);
        if (!/^\d{4}-\d\d-\d\d$/.test(day) || isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) throw new Refused("Give the day the paid plan started. ElevenLabs shows it on your first invoice");
        if (day > dayOf(now)) throw new Refused("This day has not come yet");
        memory.choose({ paidVoiceSince: day });
        return { say: "Day saved" };
      },
      "since-off": async ({ memory }) => {
        memory.choose({ paidVoiceSince: undefined });
        return { say: "Day taken away" };
      },
      voices: async ({ root }) => {
        const key = voiceKey(root);
        if (!key) throw new Refused("Save the ElevenLabs key first");
        listed.set(root, await outside.voices(key));
        return {};
      },
      narrator: async (ctx, b) => {
        const l = language(b), name = inOneLine(b, "name", "the narrator’s name", 80), id = typeof b.id === "string" ? b.id.trim() : "";
        if (!VOICE_ID.test(id)) throw new Refused("This isn’t a voice ID: it has only letters and numbers, about 20 of them");
        setNarrator(ctx, l, { id, name });
        return { say: `${name} speaks in ${NAMES[l]} from now on` };
      },
      "narrator-off": async (ctx, b) => {
        const l = language(b);
        if (l === "en") throw new Refused("English always has a narrator. Choose another one instead");
        setNarrator(ctx, l, undefined);
        return {};
      },
      start: async ({ memory }, b) => {
        const l = language(b), look = text(b, "look");
        if (look !== "drawn" && look !== "photos") throw new Refused("Choose drawn or real photos");
        memory.choose({ language: l, look });
        return { say: "Saved" };
      },
      ideas: async ({ memory }, b) => {
        const said = (name: string) => (typeof b[name] === "string" ? (b[name] as string) : "");
        const ideas = orRefuse((): Choice => {
          const kinds = kindsIn(names(b, "kinds")), about = said("about").trim();
          // All of them is said by leaving them out, so that a kind that is added later is in it too.
          return { for: codesIn(said("for")), about: !about || anywhere(about) ? [] : codesIn(about), ...(kinds.length === KINDS.length ? {} : { kinds }), languages: languagesIn(names(b, "languages")) };
        });
        if (!isChoice(ideas)) throw new Refused("That can’t be saved as it is");
        memory.choose({ ideas });
        return { say: "Saved" };
      },
      "preference-new": async (ctx, b) => {
        ctx.memory.addPreference(isNew(ctx, inOneLine(b, "text", "what you prefer", LONGEST)));
        return { say: "Added" };
      },
      preference: async (ctx, b) => {
        const id = has(ctx, number(b, "id"));
        ctx.memory.changePreference(id, isNew(ctx, inOneLine(b, "text", "what you prefer", LONGEST), id));
        return { say: "Changed" };
      },
      "preference-off": async (ctx, b) => {
        ctx.memory.dropPreference(has(ctx, number(b, "id")));
        return { say: "Deleted" };
      },
      size: async ({ root }, b) => {
        const to = folderFrom(b, root);
        weighed.set(root, { to, bytes: await outside.sizeOf(root) });
        return {};
      },
      backup: async ({ root, memory, now }, b) => {
        const to = folderFrom(b, root);
        if (weighed.get(root)?.to !== to) throw new Refused("Work out the size first");
        copied.delete(root);
        copied.set(root, await outside.copy(memory, root, to, now));
        weighed.delete(root);
        return { say: "Backed up" };
      },
    },
    async sample({ root }, l, id) {
      const v = listed.get(root)?.find((x) => x.id === id), url = SPOKEN.includes(l as Spoken) ? (v?.samples[l as Spoken] ?? v?.samples.any) : undefined;
      if (!url) return undefined;
      if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site"); // whoever fetches it
      const { data, type } = await outside.sample(url);
      if (!/^audio\/[\w.-]+$/.test(type)) throw new Refused("ElevenLabs has no sample to play for this voice");
      return { data, type };
    },
  };
};
export const settings = settingsWith(SERVICES);
