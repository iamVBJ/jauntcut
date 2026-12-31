// Settings: the assistant, the voice service's key and plan, a voice for each language, what a new post starts with, who
// the ideas are for, your rules, and a copy of everything. One part is shown at a time (?part=voices), beside a menu of all.
// The key goes into .env and is never shown again. Which plan it belongs to is read, never typed (../voice-plan.ts).
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { NAMES } from "../../src/language";
import { ASSISTANT, openSignIn } from "../assistant";
import { NOT_IN_IT, type Backup, backUp, backupSize } from "../backup";
import { anywhere, type Choice, codesIn, isChoice, kindsOf, nameOf } from "../country-rules";
import { dropVoiceKey, hasVoiceKey, saveVoiceKey, voiceKey } from "../env-file";
import { languagesIn, languagesOf, type Spoken } from "../idea-languages";
import { type IdeaKind, KIND_GROUPS, KINDS, kindsIn, nameOfKind } from "../kinds";
import { ENDED, FIRST_VOICES, isFirst } from "../first-voices";
import { icon, type IconName } from "../look/icons";
import { dayOf } from "../next-step";
import { AWAY, dropped, planIs, planOf, planSays, readPlan, sayPaid, seen } from "../voice-plan";
import { inDays } from "./stands";
import { type Body, type Ctx, type Narrator, number, Refused, type StepModule, text } from "./types";
import { act, field, group, more, moreMenu, note, safe, segments, sided, sideMenu, tick, toggle } from "./ui";
import { accountVoices, type Asked, type Found, isTheirs, libraryVoices, sampleAt, type Sound, SPOKEN, type Voice, VOICE_ID } from "./voice-list";
import { away, Heard, voicesPage } from "./voices-part";

// What reaches outside this Mac, or opens something on it. The tests put their own here.
export type Services = { voices(key: string): Promise<Voice[]>; library(key: string, asked: Asked): Promise<Found>; plan: typeof readPlan; sample(url: string): Promise<Sound>; signIn(): Promise<void>; sizeOf: typeof backupSize; copy: typeof backUp };
export type SettingsStep = StepModule & { sample(ctx: Ctx, language: string, id: string): Promise<Sound | undefined> };

const LONGEST = 300;
const big = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const SERVICES: Services = { voices: accountVoices, library: libraryVoices, sample: sampleAt, plan: readPlan, signIn: openSignIn, sizeOf: backupSize, copy: backUp };

// ---- what is typed ----
const inOneLine = (b: Body, name: string, what: string, most: number) => {
  const said = typeof b[name] === "string" ? (b[name] as string).replace(/\s+/g, " ").trim() : "";
  if (!said) throw new Refused(`Enter ${what} first`);
  if ([...said].length > most) throw new Refused(`Use ${most} characters or fewer`);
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
  if (!said) throw new Refused("Enter a folder");
  const to = said === "~" || said.startsWith("~/") ? join(homedir(), said.slice(1)) : said;
  if (!isAbsolute(to)) throw new Refused("Enter the full folder path, starting with / or ~");
  if (!statSync(to, { throwIfNoEntry: false })?.isDirectory()) throw new Refused("This folder does not exist. Create it in Finder first");
  if (`${realpathSync.native(to)}/`.startsWith(`${realpathSync.native(root)}/`)) throw new Refused("Choose a folder outside the Jauntcut folder");
  return resolve(to);
};
const sized = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);

// ---- how a part is laid out ----
// What it is and what goes in at the left, the control at the right.
const row = (name: string, help: string, control: string) => `<div class="srow"><div><h3>${name}</h3>${help ? `<p class="soft">${help}</p>` : ""}</div><div class="ctl">${control}</div></div>`;
// How a connection stands: its sign and name, what is good to know, and what can be done at the right.
const status = (drawn: IconName, name: string, says: string, does: string) => `<div class="status ${drawn}"><span class="sign">${icon(drawn)}</span><div><h3>${name}</h3><p class="soft">${says}</p></div><div class="acts">${does}</div></div>`;
// Says what was changed and not saved yet. Pressing it with nothing changed does no harm (../look/client-settings.ts).
const saveBar = (does: string, about: string) => `<div class="save"><p class="soft" data-unsaved></p>${act("Save", does, {}, { about })}</div>`;
const KEYS = "https://elevenlabs.io/app/developers/api-keys", PLANS = "https://elevenlabs.io/pricing";
const LOOKS = [{ value: "drawn", label: "Drawings", icon: "drawings" }, { value: "photos", label: "Real photos", icon: "photos" }] as const;

export const settingsWith = (outside: Services): SettingsStep => {
  // Asked for by a press, and kept until the screen is closed: by folder, as the tests have several.
  const heard = new Map<string, Heard>(), weighed = new Map<string, { to: string; bytes: number }>(), copied = new Map<string, Backup>();
  const heardIn = (root: string) => heard.get(root) ?? heard.set(root, new Heard()).get(root)!;
  // Only what was chosen is kept: a language that has its first voice gets another one with a new version of Jauntcut.
  const setNarrator = ({ memory }: Ctx, l: Spoken, n: Narrator) => {
    const all = Object.entries({ ...memory.choices().narrators, [l]: n }) as [Spoken, Narrator][];
    memory.choose({ narrators: Object.fromEntries(all.filter(([x, v]) => !(isFirst(x, v.id) && v.name === FIRST_VOICES[x].name))) });
  };
  const keyFor = (root: string) => {
    const key = voiceKey(root);
    if (!key) throw new Refused("Save your ElevenLabs key first");
    return key;
  };
  const askLibrary = async (root: string, asked: Asked) => {
    const h = heardIn(root), was = asked.page ? (h.library.get(asked.language)?.voices ?? []) : [], got = await outside.library(keyFor(root), asked);
    h.library.set(asked.language, { ...asked, more: got.more, voices: [...was, ...got.voices.filter((v) => !was.some((w) => w.id === v.id))] });
  };
  const lookAtPlan = async ({ root, memory, now }: Ctx) => {
    const key = voiceKey(root);
    if (!key) throw new Refused("Save your ElevenLabs key first");
    const plan = await outside.plan(key);
    if (voiceKey(root) !== key) throw new Refused("The key was changed meanwhile. Check your plan again");
    memory.choose(seen(memory.choices(), plan, dayOf(now)));
    const says = planSays(plan);
    return { paid: "Your plan is paid", free: "Your plan is not a paid one", unsure: "ElevenLabs does not say whether your plan is paid" }[planIs(plan)] + (says ? `: ${says}` : "");
  };

  // ---- the assistant ----
  const assistantPart = ({ assistant }: Ctx) => {
    const name = safe(ASSISTANT.name), program = safe(ASSISTANT.program), again = (look: "tint" | "text" = "tint") => act("Check again", "settings/check", {}, { look, icon: "same", about: `the connection to ${ASSISTANT.name}` });
    if (assistant === "ready") return status("tick", "Connected", `Uses your own ${name} plan, through ${program} on this Mac.`, again());
    if (assistant === "signedout") return status("warn", "Not signed in", `${program} is installed, but you are not signed in. Sign-in opens in the Terminal app, and Jauntcut never sees your password. Come back here when you are done.`, `${act("Sign in", "settings/signin")}${again("text")}`);
    return status("warn", "Not installed", `${name} works through ${program}, which is not on this Mac. Without it you can still open your posts, make recordings and make videos.`, `${away(ASSISTANT.installPage, `How to install ${program}`, "b")}${again("text")}`);
  };

  // ---- the voice service ----
  const keyRow = (ctx: Ctx) => {
    const put = (label: string, quiet: boolean) => group(`<div class="pair">${field("key", "ElevenLabs API key", { type: "password", hint: "Paste the key here" })}${act(label, "settings/key", {}, { quiet })}</div>`, "key");
    const get = `<div class="acts">${away(KEYS, "Get your API key")}</div><p class="soft">Make a key there and copy it. If you limit what the key may do, it must still be allowed to make speech and to read your voices and your account.</p>`;
    if (hasVoiceKey(ctx.root)) return `${status("tick", "Key saved", "It is saved only on this Mac and is not shown again.", moreMenu("the ElevenLabs key", [{ label: "Remove the key", icon: "bin", bad: true, does: "settings/key-off", ask: "Remove the ElevenLabs key? You can’t make recordings until you add one again." }]))}${more("Use another key", `${put("Save the new key", true)}${get}`)}`;
    return row("API key", "A long code that lets Jauntcut use your ElevenLabs account. It is saved only on this Mac and is not shown again.", `${put("Save the key", false)}${get}`);
  };
  const planRow = (ctx: Ctx) => {
    if (!hasVoiceKey(ctx.root)) return "";
    const c = ctx.memory.choices(), p = planOf(c), check = (label = "Check again", quiet = true) => act(label, "settings/plan", {}, { quiet, icon: "same", about: "your ElevenLabs plan" });
    const why = "Voices from the free ElevenLabs plan are not allowed in posts. So Jauntcut looks at your plan here, and again before every recording.";
    if (!p) return status("question", "Plan not checked yet", `Jauntcut has not looked at your plan yet. ${why}`, check("Check the plan", false));
    const is = planIs(p), says = safe(planSays(p)), on = `Checked on ${inDays(p.day)}.`;
    if (is === "paid") return status("tick", says, `${on} ${why}`, check());
    if (is === "free") return status("warn", says, `This is not a paid plan, so Jauntcut makes no recordings with it. ${on} After you upgrade, press Check again. A recording made before that can’t be used, also not later.`, `${check("Check again", false)}${away(PLANS, "See ElevenLabs’ plans", "b q text")}`);
    return `${status("question", says || "Plan not known", `${says ? "Jauntcut can’t tell from this whether your plan is paid." : "ElevenLabs did not say which plan you have. The key may not be allowed to read your account."} ${on}`, check())}
<div class="own-word">${toggle("paid", "I have a paid ElevenLabs plan", !!p.said, "settings/paid", {}, { note: p.said ? `You said so on ${inDays(p.said)}. Before a recording on another day you are asked again.` : "Jauntcut asks you because ElevenLabs did not tell. Turn this on only if you pay for your plan now. It is saved with today’s date." })}</div>`;
  };
  const servicePart = (ctx: Ctx) => keyRow(ctx) + planRow(ctx);

  // ---- voices ----
  const voicesPart = (ctx: Ctx, query: URLSearchParams) => voicesPage({ narrators: ctx.memory.choices().narrators, key: hasVoiceKey(ctx.root), heard: heardIn(ctx.root), open: SPOKEN.find((l) => l === query.get("language")) });

  // ---- the rest ----
  const startPart = ({ memory }: Ctx) => {
    const c = memory.choices();
    return group(`${row("Language", "What the text is written in, and what the voice speaks.", segments("Language", SPOKEN.map((l) => ({ value: l, label: NAMES[l], on: l === c.language })), { name: "language" }))}
${row("Pictures", "Drawings are made by Jauntcut. Real photos are found on the web, with their photographers named.", segments("Pictures", LOOKS.map((o) => ({ ...o, on: o.value === c.look })), { name: "look" }))}${saveBar("settings/start", "new posts")}`, "start");
  };
  type Box = { value: string; label: string };
  // `groups`: the same boxes under names of their own, where there are many.
  const all = (name: string, title: string, options: Box[], on: string[], groups?: { name: string; options: Box[] }[]) =>
    `<div class="srow whole" data-all-of="${name}"><div class="shead"><h3>${title} <span class="n" data-count>${on.length} of ${options.length}</span></h3><button type="button" class="b q text" data-tick="all" aria-label="Tick all: ${title}">All</button><button type="button" class="b q text" data-tick="none" aria-label="Tick none: ${title}">None</button></div>${groups ? groups.map((g) => tick(name, g.options, on, g.name)).join("") : tick(name, options, on, title)}</div>`;
  const ideasPart = ({ memory }: Ctx) => {
    const c = memory.choices().ideas, box = (k: IdeaKind) => ({ value: nameOfKind(k), label: big(nameOfKind(k)) });
    return group(`${row("Where your viewers live", "Countries, with commas between them", field("for", "Where your viewers live", { value: c.for.map(nameOf).join(", "), hint: "For example: India, United Kingdom" }))}
${row("Countries the ideas are about", "Countries, with commas between them. Or write Anywhere", field("about", "Countries the ideas are about", { value: c.about.length ? c.about.map(nameOf).join(", ") : "Anywhere", hint: "For example: Japan, Sri Lanka" }))}
${all("kinds", "Topics", KINDS.map(box), kindsOf(c).map(nameOfKind), KIND_GROUPS.map((g) => ({ name: g.name, options: g.kinds.map(box) })))}${all("languages", "Languages to search in", SPOKEN.map((l) => ({ value: NAMES[l], label: NAMES[l] })), languagesOf(c).map((l) => NAMES[l]))}${saveBar("settings/ideas", "ideas you get")}`, "ideas");
  };
  const rulesPart = ({ memory }: Ctx) => {
    const rules = memory.preferences();
    return `${group(`<div class="pair">${field("text", "New rule", { hint: "For example: use short opening lines" })}${act("Add", "settings/preference-new", {}, { about: "new rule", icon: "plus" })}</div>`, "preference-new")}
${rules.length ? `<ul class="rows rules">${rules.map((p) => `<li>${group(`${field("text", "Rule", { value: p.text })}<span data-when-changed>${act("Save", "settings/preference", { id: p.id }, { quiet: true, about: p.text })}</span>${moreMenu(p.text, [{ label: "Delete this rule", icon: "bin", bad: true, does: "settings/preference-off", given: { id: p.id }, ask: `Delete this rule?\n\n${p.text}` }])}`, `preference-${p.id}`)}</li>`).join("")}</ul>` : '<p class="soft">No rules yet. If you often ask for the same change, write it here once.</p>'}`;
  };
  const backupPart = ({ root }: Ctx) => {
    const w = weighed.get(root), drives = existsSync("/Volumes") ? readdirSync("/Volumes").map((v) => join("/Volumes", v)) : [];
    const c = copied.get(root), last = c ? note(`Copied to <b>${safe(c.dir)}</b>, ${sized(c.bytes)}.${c.left.length ? ` Not copied:<br>${c.left.map(safe).join("<br>")}` : ""}<br>${safe(NOT_IN_IT)}`) : "";
    const where = group(`<div class="pair">${field("to", "Save the copy in", { value: w?.to ?? "~/Documents", list: ["~/Documents", "~/Desktop", ...drives] })}${act("Check the size", "settings/size", {}, { quiet: !!w })}</div>`, "backup");
    const ready = w ? row("Ready to copy", "Your Mac keeps working while it copies.", `<p>The copy is <b>${sized(w.bytes)}</b> and will be saved in a new folder in <b>${safe(w.to)}</b>.</p>${act("Copy it now", "settings/backup", { to: w.to }, { icon: "save" })}`) : "";
    const back = `<ol class="steps"><li>Stop Jauntcut: press Control + C in the Terminal.</li><li>In the Jauntcut folder, move the file <span class="code">jauntcut.db</span> out, and also <span class="code">jauntcut.db-wal</span> and <span class="code">jauntcut.db-shm</span> if they are there.</li><li>Copy everything inside the copy into the Jauntcut folder, also the hidden folder <span class="code">.cache</span>. Press Command + Shift + Period in Finder to see it.</li><li>Start Jauntcut again and save your ElevenLabs key once more.</li></ol>`;
    return `${last}${row("Save the copy in", "A folder on this Mac or on another disk. You see the size first and can still cancel.", where)}${ready}${more("How to get your posts back from a copy", back)}`;
  };

  type Part = { id: string; name: string; icon: IconName; lead: string; html(ctx: Ctx, query: URLSearchParams): string; note?(ctx: Ctx): string | number | undefined };
  const PARTS: Part[] = [
    { id: "assistant", name: ASSISTANT.name, icon: "assistant", lead: `${ASSISTANT.name} finds ideas, writes the text and makes the design.`, html: assistantPart, note: ({ assistant }) => ({ ready: "Connected", signedout: "Not signed in", missing: "Not installed" })[assistant] },
    { id: "elevenlabs", name: "ElevenLabs", icon: "speaker", lead: "ElevenLabs makes the voice for your videos.", html: servicePart, note: ({ root, memory }) => {
      const p = planOf(memory.choices());
      return !hasVoiceKey(root) ? "No key" : !p ? "Key saved" : { paid: "Connected", free: "Free plan", unsure: p.said ? "Connected" : "Check plan" }[planIs(p)];
    } },
    { id: "voices", name: "Voices", icon: "voice", lead: "One voice for each language. A new video uses the voice of its language. Videos you already recorded do not change.", html: voicesPart },
    { id: "new", name: "New posts", icon: "design", lead: "What a new post starts with. You can change both for each post.", html: startPart },
    { id: "ideas", name: "Ideas you get", icon: "ideas", lead: "Used the next time you press Find new ideas.", html: ideasPart },
    { id: "rules", name: "Your rules", icon: "rule", lead: `${ASSISTANT.name} gets these with every text and design it makes. Write one short sentence for each.`, html: rulesPart, note: ({ memory }) => memory.preferences().length || undefined },
    { id: "backup", name: "Backup", icon: "folder", lead: "Saves a copy of your posts, ideas, photos, sounds and settings. Your ElevenLabs key is not in it.", html: backupPart },
  ];
  const has = ({ memory }: Ctx, id: number) => {
    if (!memory.preferences().some((p) => p.id === id)) throw new Refused("This rule was already deleted. Reload the page");
    return id;
  };
  const isNew = ({ memory }: Ctx, said: string, id?: number) => {
    if (memory.preferences().some((p) => p.text === said && p.id !== id)) throw new Refused("You already have this rule");
    return said;
  };

  return {
    page: async (ctx, { query }) => {
      const on = PARTS.find((p) => p.id === query.get("part")) ?? PARTS[0];
      const menu = sideMenu("Settings", [{ items: PARTS.map((p) => ({ label: p.name, icon: p.icon, to: `/settings?part=${p.id}`, on: p === on, note: p.note?.(ctx) })) }], { title: "Settings" });
      return { title: on.name, body: sided(menu, `<section class="setting" id="part-${on.id}"><h2>${safe(on.name)}</h2><p class="lead">${safe(on.lead)}</p>${on.html(ctx, query)}</section>`) };
    },
    actions: {
      check: async ({ assistant }) => ({ say: assistant === "ready" ? `${ASSISTANT.name} is ready` : assistant === "signedout" ? "You are not signed in yet" : `${ASSISTANT.program} is not installed` }),
      signin: async () => {
        await outside.signIn();
        return { say: "The sign-in is open in the Terminal" };
      },
      key: async (ctx, b) => {
        const { root, memory, now } = ctx, was = voiceKey(root);
        saveVoiceKey(root, typeof b.key === "string" ? b.key : "");
        heard.delete(root); // another key can be another account
        if (voiceKey(root) !== was) memory.choose(dropped(memory.choices(), dayOf(now)));
        // It is saved, whatever comes of the plan.
        return { say: `Key saved. ${await lookAtPlan(ctx).catch((e) => { if (e instanceof Refused) return e.message; throw e; })}` };
      },
      "key-off": async ({ root, memory, now }) => {
        dropVoiceKey(root);
        heard.delete(root);
        memory.choose(dropped(memory.choices(), dayOf(now)));
        return { say: "Key removed" };
      },
      plan: async (ctx) => ({ say: await lookAtPlan(ctx) }),
      paid: async ({ root, memory, now }, b) => {
        if (typeof b.paid !== "boolean") throw new Refused("Something is missing. Reload the page and try again");
        if (!hasVoiceKey(root)) throw new Refused("Save your ElevenLabs key first");
        memory.choose(sayPaid(memory.choices(), dayOf(now), b.paid));
        return { say: b.paid ? `Saved for today, ${inDays(dayOf(now))}` : "Saved. Jauntcut makes no recordings until this is on" };
      },
      voices: async ({ root }, b) => {
        const l = language(b), key = keyFor(root);
        heardIn(root).account = await outside.voices(key);
        await askLibrary(root, { language: l, search: "", page: 0 });
        return {};
      },
      library: async ({ root }, b) => {
        const l = language(b), was = heardIn(root).library.get(l), search = typeof b.search === "string" ? b.search.replace(/\s+/g, " ").trim().slice(0, 80) : "";
        await askLibrary(root, b.more === true && was ? { language: l, search: was.search, page: was.page + 1 } : { language: l, search, page: 0 });
        return {};
      },
      narrator: async (ctx, b) => {
        if (!b.language) throw new Refused("Choose the language this voice will speak");
        const l = language(b), name = inOneLine(b, "name", "a name for the voice", 80), id = typeof b.id === "string" ? b.id.trim() : "";
        if (!VOICE_ID.test(id)) throw new Refused("This is not a voice ID. A voice ID has about 20 letters and numbers");
        if (id === ENDED) throw new Refused("ElevenLabs ended this voice on 31 December 2026. Choose another one");
        setNarrator(ctx, l, { id, name });
        return { say: `${name} is now the voice for ${NAMES[l]}`, go: "/settings?part=voices" };
      },
      "narrator-off": async (ctx, b) => {
        const l = language(b), { id, name } = FIRST_VOICES[l];
        setNarrator(ctx, l, { id, name });
        return { say: `${name} is now the voice for ${NAMES[l]}`, go: "/settings?part=voices" };
      },
      start: async ({ memory }, b) => {
        const l = language(b), look = text(b, "look");
        if (look !== "drawn" && look !== "photos") throw new Refused("Choose drawings or real photos");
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
        if (!isChoice(ideas)) throw new Refused("Check the fields and try again");
        memory.choose({ ideas });
        return { say: "Saved" };
      },
      "preference-new": async (ctx, b) => {
        ctx.memory.addPreference(isNew(ctx, inOneLine(b, "text", "a rule", LONGEST)));
        return { say: "Added" };
      },
      preference: async (ctx, b) => {
        const id = has(ctx, number(b, "id"));
        ctx.memory.changePreference(id, isNew(ctx, inOneLine(b, "text", "a rule", LONGEST), id));
        return { say: "Saved" };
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
        if (weighed.get(root)?.to !== to) throw new Refused("Check the size first");
        copied.delete(root);
        copied.set(root, await outside.copy(memory, root, to, now));
        weighed.delete(root);
        return { say: "Backed up" };
      },
    },
    async sample({ root, memory }, spoken, id) {
      const l = SPOKEN.find((x) => x === spoken), h = heardIn(root), key = voiceKey(root);
      if (!l) return undefined;
      // A voice in use has a player before any list was asked for. Pressing it looks for it: in the account, then in the library by its name.
      const n = memory.choices().narrators[l], look = async () => {
        if (n.id !== id || !key || h.gone.has(id)) return undefined;
        h.account ??= await outside.voices(key);
        if (!h.sample(l, id)) h.apart.push(...(await outside.library(key, { language: l, search: n.name, page: 0 })).voices.filter((v) => v.id === id));
        if (!h.sample(l, id)) h.gone.add(id);
        return h.sample(l, id);
      };
      const play = async (url: string) => {
        if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site"); // whoever fetches it
        const { data, type } = await outside.sample(url);
        if (!/^audio\/[\w.-]+$/.test(type)) throw new Refused("ElevenLabs has no sample to play for this voice");
        return { data, type };
      };
      const kept = h.sample(l, id);
      if (kept && kept === FIRST_VOICES[l].sample && isFirst(l, id)) {
        // The address that came with Jauntcut can stop working. Then it is looked for like any other.
        try {
          return await play(kept);
        } catch (e) {
          if ((e as Error).message === AWAY) throw e; // the Mac is offline, and the address may well be good
          h.stale.add(id);
          if (!key) throw e;
        }
      }
      const url = h.sample(l, id) ?? (await look());
      return url ? play(url) : undefined;
    },
  };
};
export const settings = settingsWith(SERVICES);
