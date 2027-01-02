// Settings: the assistant, the voice service's key and plan with a voice for each language, who the ideas are for, and a copy of
// everything. One part is shown at a time (?part=voice), beside a menu of all.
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
import { endAllWaiting } from "./research-ahead";
import { inDays } from "./stands";
import { type Body, type Ctx, type Narrator, Refused, type StepModule, text } from "./types";
import { act, field, group, more, note, safe, sided, sideMenu, tick, toggle } from "./ui";
import { accountVoices, type Asked, type Found, isTheirs, libraryVoices, NO_SAMPLE, sampleAt, type Sound, SPOKEN, type Voice, VOICE_ID } from "./voice-list";
import { away, Heard, listFor, voicesPage } from "./voices-part";

// What reaches outside this Mac, or opens something on it. The tests put their own here.
export type Services = { voices(key: string): Promise<Voice[]>; library(key: string, asked: Asked): Promise<Found>; plan: typeof readPlan; sample(url: string): Promise<Sound>; signIn(): Promise<void>; sizeOf: typeof backupSize; copy: typeof backUp };
export type SettingsStep = StepModule & { sample(ctx: Ctx, language: string, id: string): Promise<Sound | undefined> };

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
const VOICE = "/settings?part=voice", PAID_ONLY = "Recordings need a paid ElevenLabs plan.";

export const settingsWith = (outside: Services): SettingsStep => {
  // Asked for by a press, and kept until the screen is closed: by folder, as the tests have several.
  const heard = new Map<string, Heard>(), weighed = new Map<string, { to: string; bytes: number }>(), copied = new Map<string, Backup>();
  const heardIn = (root: string) => heard.get(root) ?? heard.set(root, new Heard()).get(root)!;
  // Only what was chosen is kept: a language that has its first voice gets another one with a new version of Jauntcut.
  const setNarrator = ({ memory }: Ctx, l: Spoken, n: Narrator) => {
    const all = Object.entries({ ...memory.choices().narrators, [l]: n }) as [Spoken, Narrator][];
    memory.choose({ narrators: Object.fromEntries(all.filter(([x, v]) => !(isFirst(x, v.id) && v.name === FIRST_VOICES[x].name))) });
  };
  const OPEN_AGAIN = "This list is out of date. Close it and press Change voice again";
  const use = (ctx: Ctx, l: Spoken, { id, name }: Narrator) => {
    if (id === ENDED) throw new Refused("ElevenLabs ended this voice on 31 December 2026. Choose another one");
    setNarrator(ctx, l, { id, name });
    return { say: `${name} is now the voice for ${NAMES[l]}`, go: VOICE };
  };
  const keyFor = (root: string) => {
    const key = voiceKey(root);
    if (!key) throw new Refused("Save your ElevenLabs key first");
    return key;
  };
  // What could not be listed is said in the window, where a voice can still be added with its ID.
  const orWhy = async <T,>(asked: Promise<T>): Promise<{ got?: T; why?: string }> => asked.then((got) => ({ got }), (e) => { if (e instanceof Refused) return { why: `${e.message.replace(/\.$/, "")}.` }; throw e; });
  const lookAtPlan = async ({ root, memory, now }: Ctx) => {
    const key = voiceKey(root);
    if (!key) throw new Refused("Save your ElevenLabs key first");
    const plan = await outside.plan(key);
    if (voiceKey(root) !== key) throw new Refused("The key was changed meanwhile. Reload the page");
    memory.choose(seen(memory.choices(), plan, dayOf(now)));
    const says = planSays(plan);
    return { paid: "Your plan is paid", free: "Your plan is not a paid one", unsure: "ElevenLabs does not say whether your plan is paid" }[planIs(plan)] + (says ? `: ${says}` : "");
  };

  // ---- the assistant ----
  const assistantPart = ({ assistant, memory }: Ctx) => {
    const name = safe(ASSISTANT.name), program = safe(ASSISTANT.program), again = (look: "tint" | "text" = "tint") => act("Check again", "settings/check", {}, { look, icon: "same", about: `the connection to ${ASSISTANT.name}` });
    if (assistant === "ready") return status("tick", "Connected", `Uses your own ${name} plan, through ${program} on this Mac.`, again()) + toggle("ahead", "Work ahead", !!memory.choices().ahead, "settings/ahead", {}, { note: `While you choose an outline, ${ASSISTANT.name} already reads the sources, so the text is ready sooner. This uses your plan, also if you drop the idea.` });
    if (assistant === "signedout") return status("warn", "Not signed in", `${program} is installed, but you are not signed in. Sign-in opens in the Terminal app, and Jauntcut never sees your password. Come back here when you are done.`, `${act("Sign in", "settings/signin")}${again("text")}`);
    return status("warn", "Not installed", `${name} works through ${program}, which is not on this Mac. Without it you can still open your posts, make recordings and make videos.`, `${away(ASSISTANT.installPage, `How to install ${program}`, "b")}${again("text")}`);
  };

  // ---- the voice service ----
  const keyRow = (ctx: Ctx) => {
    const about = `<details class="menu keytip" data-menu><summary aria-label="About the API key">${icon("info")}</summary><div class="pop"><p>Make a key there and copy it. If you limit what the key may do, it must still be allowed to make speech and to read your voices and your account.</p>${away(KEYS, "Get your API key", "b q text")}</div></details>`;
    const form = (remove = "") => group(`<div class="keylab"><label for="voice-key">ElevenLabs API key</label>${about}</div><div class="keyed"><input id="voice-key" name="key" type="password" placeholder="Paste the key here" autocomplete="new-password" spellcheck="false"><span data-needs>${act("Save", "settings/key", {}, { about: "the ElevenLabs API key" })}</span></div>${remove}`, "key");
    if (!hasVoiceKey(ctx.root)) return `${status("key", "Add your key", "It is saved only on this Mac and is not shown again.", "")}<div class="key-in">${form()}</div>`;
    const remove = act("Remove the key", "settings/key-off", {}, { look: "text", icon: "bin", bad: true, ask: "Remove the ElevenLabs key? You can’t make recordings until you add one again." });
    return `${status("tick", "Key saved", "It is saved only on this Mac and is not shown again.", '<button type="button" class="b q text" data-folds="key-form" aria-expanded="false" aria-controls="key-form">Change</button>')}<div class="key-in" id="key-form" hidden>${form(remove)}</div>`;
  };
  // Asked anew by the page itself each time it is opened (data-asks-plan, ../look/client-settings.ts), so it has no button.
  const planRow = (ctx: Ctx) => {
    const c = ctx.memory.choices(), p = planOf(c);
    if (!p) return status("question", "<span data-checking>Checking your plan</span>", PAID_ONLY, "");
    const is = planIs(p), says = safe(planSays(p)), on = `Checked on ${inDays(p.day)}.`;
    if (is === "paid") return status("tick", says, on, "");
    if (is === "free") return status("warn", says === "Free" ? "Free plan" : says, `${PAID_ONLY} ${on}`, away(PLANS, "See plans", "b q text"));
    return `${status("question", says || "Plan not known", `${says ? "Jauntcut can’t tell from this whether your plan is paid." : "ElevenLabs did not say which plan you have. The key may not be allowed to read your account."} ${on}`, "")}
<div class="own-word">${toggle("paid", "I have a paid ElevenLabs plan", !!p.said, "settings/paid", {}, { note: p.said ? `You said so on ${inDays(p.said)}. Before a recording on another day you are asked again.` : "Jauntcut asks you because ElevenLabs did not tell. Turn this on only if you pay for your plan now. It is saved with today’s date." })}</div>`;
  };
  // The account comes first: until its key is saved there is no voice to choose.
  const voicePart = (ctx: Ctx, query: URLSearchParams) => {
    const key = hasVoiceKey(ctx.root), account = `<h3 class="sect">ElevenLabs account</h3><div class="account">${keyRow(ctx)}</div>${key ? `<div class="plan" data-plan>${planRow(ctx)}</div>` : ""}`;
    return key ? `${account}<h3 class="sect">Voices</h3><p class="soft">One voice for each language. Videos you already recorded do not change.</p>${voicesPage({ narrators: ctx.memory.choices().narrators, heard: heardIn(ctx.root), open: SPOKEN.find((l) => l === query.get("language")) })}` : account;
  };

  // ---- the rest ----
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
    { id: "voice", name: "Voice", icon: "voice", lead: "ElevenLabs makes the voice for your videos.", html: voicePart, note: ({ root, memory }) => {
      const p = planOf(memory.choices());
      return !hasVoiceKey(root) ? "No key" : !p ? "Key saved" : { paid: "Connected", free: "Free plan", unsure: p.said ? "Connected" : "Check plan" }[planIs(p)];
    } },
    { id: "ideas", name: "Ideas you get", icon: "ideas", lead: "Used the next time you press Get ideas.", html: ideasPart },
    { id: "backup", name: "Backup", icon: "folder", lead: "Saves a copy of your posts, ideas, photos, sounds and settings. Your ElevenLabs key is not in it.", html: backupPart },
  ];
  const BEFORE: Record<string, string> = { elevenlabs: "voice", voices: "voice" }; // two parts that became one, where links still lead to them

  return {
    page: async (ctx, { query }) => {
      const asked = query.get("part") ?? "", on = PARTS.find((p) => p.id === (Object.hasOwn(BEFORE, asked) ? BEFORE[asked] : asked)) ?? PARTS[0];
      const menu = sideMenu("Settings", [{ items: PARTS.map((p) => ({ label: p.name, icon: p.icon, to: `/settings?part=${p.id}`, on: p === on, note: p.note?.(ctx) })) }], { title: "Settings" });
      return { title: on.name, body: sided(menu, `<section class="setting" id="part-${on.id}"${hasVoiceKey(ctx.root) ? " data-asks-plan" : ""}><h2>${safe(on.name)}</h2><p class="lead">${safe(on.lead)}</p>${on.html(ctx, query)}</section>`) };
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
      ahead: async (ctx, b) => {
        if (typeof b.ahead !== "boolean") throw new Refused("Something is missing. Reload the page and try again");
        ctx.memory.choose({ ahead: b.ahead ? true : undefined });
        if (!b.ahead) await endAllWaiting(ctx);
        return { say: "Saved" };
      },
      plan: async (ctx) => {
        const had = JSON.stringify(planOf(ctx.memory.choices())), say = await lookAtPlan(ctx);
        return { say, changed: JSON.stringify(planOf(ctx.memory.choices())) !== had };
      },
      paid: async ({ root, memory, now }, b) => {
        if (typeof b.paid !== "boolean") throw new Refused("Something is missing. Reload the page and try again");
        if (!hasVoiceKey(root)) throw new Refused("Save your ElevenLabs key first");
        memory.choose(sayPaid(memory.choices(), dayOf(now), b.paid));
        return { say: b.paid ? `Saved for today, ${inDays(dayOf(now))}` : "Saved. Jauntcut makes no recordings until this is on" };
      },
      // Asked anew at every press, so that a voice that was just added there is in it.
      voices: async ({ root }, b) => {
        const l = language(b), key = keyFor(root), h = heardIn(root);
        const [mine, its] = await Promise.all([orWhy(outside.voices(key)), orWhy(outside.library(key, { language: l, search: "", page: 0 }))]), why = its.why ?? mine.why;
        h.account = mine.got ?? h.account;
        h.library.set(l, { voices: [], more: false, ...its.got, page: 0, ...(why ? { why } : {}) });
        return { go: `${VOICE}&language=${l}` };
      },
      library: async ({ root }, b) => {
        const l = language(b), key = keyFor(root), h = heardIn(root), was = h.library.get(l);
        if (!was) throw new Refused(OPEN_AGAIN);
        const page = was.page + 1, got = await outside.library(key, { language: l, search: "", page });
        h.library.set(l, { page, more: got.more, voices: [...was.voices, ...got.voices.filter((v) => !was.voices.some((w) => w.id === v.id))] });
        return {};
      },
      pick: async (ctx, b) => {
        const l = language(b), v = listFor(l, ctx.memory.choices().narrators[l], heardIn(ctx.root), true).find((x) => x.id === b.id);
        keyFor(ctx.root);
        if (!v) throw new Refused(OPEN_AGAIN);
        return use(ctx, l, v);
      },
      narrator: async (ctx, b) => {
        const l = language(b), name = inOneLine(b, "name", "a name for the voice", 80), id = typeof b.id === "string" ? b.id.trim() : "";
        keyFor(ctx.root);
        if (!VOICE_ID.test(id)) throw new Refused("This is not a voice ID. A voice ID has about 20 letters and numbers");
        return use(ctx, l, { id, name });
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
      // A voice in use, and the first of its language, have a player before any list was asked for. Pressing it looks for it: in the account, then in the library by its ID.
      const n = memory.choices().narrators[l], look = async () => {
        if ((n.id !== id && !isFirst(l, id)) || !key || h.gone.has(id)) return undefined;
        h.account ??= await outside.voices(key);
        if (!h.sample(l, id)) h.apart.push(...(await outside.library(key, { language: l, search: id, page: 0 })).voices.filter((v) => v.id === id));
        if (!h.sample(l, id)) h.gone.add(id);
        return h.sample(l, id);
      };
      const play = async (url: string) => {
        if (!isTheirs(url)) throw new Refused("This sample is not on ElevenLabs’ own site"); // whoever fetches it
        const { data, type } = await outside.sample(url);
        if (!/^audio\/[\w.-]+$/.test(type)) throw new Refused(NO_SAMPLE);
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
      // One with no sound at its address is not listed again.
      return url ? play(url).catch((e) => { if (e instanceof Refused && e.message === NO_SAMPLE) h.mute.add(url); throw e; }) : undefined;
    },
  };
};
export const settings = settingsWith(SERVICES);
