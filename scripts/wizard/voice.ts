// The Voice step: the exact words, who says them and what it costs. Pressing Record is the yes. The sounds are mixed and
// the pictures checked with the real times in the same run, so what is missing after a failure is read from the files.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { NAMES } from "../../src/language";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { hasVoiceKey } from "../env-file";
import { dayOf } from "../next-step";
import { tooOld } from "../post-rules";
import { checkScript } from "../script-rules";
import { toRecord } from "../voice-print";
import { loadPost, loadStory, saveStory, topicDir, versionIn, wizardKind } from "./files";
import { free, inDays, losesNotes, notApproved, paidWhy, type Part, plain, refuseFor, said, stillRecording, stillsWrong, unfit, voiceStands, wentWrong, whys, type Why, working } from "./stands";
import { approve, stateOf } from "./state";
import { inPlace, setAside } from "./takes";
import { type Ctx, Refused, type StepModule, text } from "./types";
import { act, jobBox, note, safe, sound } from "./ui";

const RECORDING = "Recording the voice", REST = "Sounds and pictures for the voice";
const PAID = "A recording of these words is paid for and waits to be used, so nothing was recorded or charged. Load the page again";
const ABOVE = "Not yet: see what is missing above";
const PART: Record<Part, { todo: string; button: string; wrong: string }> = {
  sound: { todo: "mixing the sounds", button: "Mix the sounds", wrong: "The sounds could not be mixed" },
  frames: { todo: "checking the pictures with the real times", button: "Check the pictures", wrong: "The pictures did not pass with the real times" },
};
const LOST = "The file of the script was changed by hand. It is written afresh, so notes in it are lost; the old one is kept in .cache/mcp.";

const read = async (ctx: Ctx, slug: string) => {
  if (wizardKind(ctx.root, slug) !== "story") throw new Refused("A carousel has no voice");
  const s = await loadStory(ctx.root, slug), st = await stateOf(ctx.memory, ctx.root, slug), v = voiceStands(ctx.root, slug, s);
  const ready = [...notApproved(st, "words", "look"), ...stillRecording(ctx, slug)], language = s.language ?? "en", wanted = ctx.memory.choices().narrators[language];
  const settings = { to: "/settings", label: "Open Settings" };
  const shut: Why[] = [
    ...ready,
    ...(hasVoiceKey(ctx.root) ? [] : [{ says: "No ElevenLabs key is saved", ...settings }]),
    ...paidWhy(ctx.memory, ctx.now),
    ...(wanted ? [] : [{ says: `No narrator is chosen for ${NAMES[language]}`, ...settings }]),
    ...(/^[A-Za-z0-9]+$/.test(s.voice.id) ? [] : [{ says: "This post has no narrator yet: use the one from Settings" }]),
    ...(checkScript(s, dayOf(ctx.now)).problems.length ? [{ says: "The words no longer pass their check", to: `/create/${slug}/words`, label: "Open Words" }] : []),
    ...tooOld(await loadPost(ctx.root, slug), dayOf(ctx.now)).map((p) => ({ says: plain(p) })),
  ];
  return { s, st, v, ready, shut, wanted, credits: spokenText(s.lines).length };
};
const parts = (slug: string, all: Part[]) => all.map((p) => [p, slug]);
const same = (st: { prints: { words: string } }, s: Story, b: Record<string, unknown>) => {
  if (st.prints.words !== text(b, "words") || s.voice.id !== text(b, "narrator")) throw new Refused("The words or the narrator changed since this page was loaded, so nothing was recorded. Load the page again and look at them");
};
// What was said yes to. The recording can stand in line, so voice.ts holds it against the file again before any charge.
const agreed = (s: Story) => `as=${toRecord(s)}`;
const changeStory = async (ctx: Ctx, slug: string, was: string, change: (s: Story) => Story) => {
  if (wizardKind(ctx.root, slug) !== "story") throw new Refused("A carousel has no voice");
  const s = await loadStory(ctx.root, slug);
  if (versionIn(ctx.root, slug, "story.ts") !== was) throw new Refused("The script changed since this page was loaded. Load the page again");
  free(ctx, slug);
  saveStory(ctx.root, slug, change(s), was);
  return {};
};

export const voiceStep: StepModule = {
  async page(ctx, { slug = "" }) {
    if (wizardKind(ctx.root, slug) !== "story") return { title: "Voice", body: note(`A carousel has no voice. <a href="/create/${safe(slug)}/finish">Open Finish</a>`) };
    const { s, st, v, ready, shut, wanted, credits } = await read(ctx, slug), job = working(ctx, slug), about = `about ${credits.toLocaleString("en-US")} credits`;
    const lost = losesNotes(ctx.root, slug, "story.ts") ? LOST : "", was = versionIn(ctx.root, slug, "story.ts"), given = { slug, words: st.prints.words, narrator: s.voice.id };
    const base = `/create/${slug}/voice/file`, wrong = wentWrong(ctx, slug, [RECORDING, REST]), faults = unfit(ctx.memory, ctx.now, v), approved = st.approved.includes("voice");
    const off = shut.length ? ABOVE : undefined;

    const narrator = `<h2>Narrator</h2><p>${safe(s.voice.name || "None yet")}, in ${NAMES[s.language ?? "en"]}</p>${wanted && wanted.id !== s.voice.id
      ? `${note(`Settings has ${safe(wanted.name)} for ${NAMES[s.language ?? "en"]}.${v.recorded ? ` The recording is by ${safe(s.voice.name)}: with another narrator it has to be recorded again, ${about}.` : ""}`)}${job ? "" : act(`Use ${wanted.name}`, "voice/narrator", { slug, was, narrator: wanted.id }, { quiet: true, ask: [v.recorded ? `The recording by ${s.voice.name} no longer counts then. Recording again takes ${about}.` : "", lost].filter(Boolean).join(" ") || undefined })}` : ""}`;
    const spoken = s.lines.map((l) => l.say ?? l.caption);
    const words = `<h2>What will be said</h2><ol class="rows"${s.language ? ` lang="${s.language}"` : ""}>${spoken.map((l) => `<li>${safe(l)}</li>`).join("")}</ol>${spoken.some((l) => /\[[^\]]*\]/.test(l)) ? '<p class="soft">What stands in [brackets] says how to speak, and is not said.</p>' : ""}`;

    const listen = v.recorded ? `<h2>Listen</h2>${v.mixed && existsSync(mixOf(ctx.root, slug))
      ? `<p>The voice with its sounds</p>${sound(`${base}/mix.m4a?made=${statSync(mixOf(ctx.root, slug)).mtimeMs}`, "The voice with its sounds")}<p>The voice alone</p>` : ""}${sound(`${base}/voice.mp3?made=${v.take}`, "The voice")}
      <p class="soft">${Math.round(v.seconds)} seconds, by ${safe(s.voice.name)}, recorded on ${inDays(v.recordedOn!)}</p>` : "";

    // Of this post's last run, whether it is the recording itself that did not work, or what came after it.
    const did = (wrong?.result as { did?: number } | undefined)?.did ?? 0, unrecorded = wrong?.what === RECORDING && !did && !(v.placed && v.placed >= Date.parse(wrong.began)); // one that was closed under it may still have finished
    const day = v.paid && inDays(dayOf(v.paid.recorded)), use = v.paid && !v.paid.wrong ? `${note(`These words were recorded on ${day} and paid for${v.recorded ? ", as a new take" : ""}, but that recording is not in place yet. It is kept, and using it costs nothing.${v.recorded ? ` It then replaces the one you have${approved ? ", and has to be approved" : ""}; that one is kept too.` : ""}`, "warn")}
        <div class="acts">${act("Use the recording you paid for", "voice/kept", given, { off: ready[0]?.says })}</div>`
      : v.paid ? `${note(`A recording from ${day} was paid for and is kept, but it can’t be used: ${safe(v.paid.wrong!)}`, "wrong")}
        <div class="acts">${act("Set it aside", "voice/aside", given, { quiet: true, off: ready[0]?.says, ask: `It stays in the post’s own folder, under takes, but is not used any more. Recording ${v.recorded ? "a new take" : "these words"} is charged again then: ${about}.` })}</div>` : "";
    const again = v.paid ? use : act("Record again", "voice/again", { ...given, take: v.take }, { quiet: true, off, ask: `Record it all again with ${s.voice.name}? It is charged again: ${about}. The new one replaces the recording you have, which is kept in the post’s folder${approved ? ", and has to be approved" : ""}.` });
    const missing = v.missing.length ? `${wrong?.state === "failed" && !unrecorded ? note(`${PART[v.missing[0]].wrong}. The voice is recorded and kept`, "wrong") : note(`The voice is recorded and kept. Still to do: ${v.missing.map((m) => PART[m].todo).join(", then ")}`, "warn")}${v.failed.length ? stillsWrong(slug, v.failed) : wrong && !unrecorded ? said(wrong) : ""}
      <div class="acts">${act(v.missing.length > 1 ? "Do what is missing" : PART[v.missing[0]].button, "voice/rest", { slug }, { off: ready[0]?.says })}${v.missing.includes("sound") ? act("Leave the sounds out", "voice/quiet", { slug, was }, { quiet: true, ask: `The video then has only the voice. ${lost}`.trim() }) : ""}</div><p class="soft">This costs no credits.</p>` : "";
    const first = `${v.other ? note("There is a recording, of other words or by another narrator. A new one replaces it.") : ""}${v.paid && wrong ? `${note(`The recording arrived and is kept, but ${wrong.state === "stopped" ? "it was stopped" : "something went wrong"} before it was in place`, "wrong")}${said(wrong)}` : wrong ? `${note(wrong.state === "stopped" ? "The recording was stopped, and nothing was kept. If ElevenLabs had begun, it may still have charged for it" : "The recording did not work, and nothing was kept", "wrong")}${said(wrong)}` : ""}
        ${v.paid ? use : `<div class="acts">${act("Record", "voice/record", given, { off, ask: `Record this with ${s.voice.name}? It takes ${about} from your ElevenLabs plan.` })}</div>`}<p class="soft">Then ${s.sound ? "the sounds are mixed, and " : ""}the pictures are checked with the real times. Your Mac works hard for some minutes.</p>`;
    const record = v.recorded
      ? `${note("These words are already recorded by this narrator. They are not charged again unless you press Record again.")}${unrecorded ? `${note(`${v.paid ? "The new recording arrived and is kept, but is not in place yet" : wrong!.state === "stopped" ? "The new recording was stopped. If ElevenLabs had begun, it may still have charged for it" : "The new recording did not work"}. The one you have is as it was`, "wrong")}${said(wrong!)}` : ""}${missing}` : first;
    const end = !v.recorded || job ? "" : `${approved ? note(`You approved this voice. <a href="/create/${safe(slug)}/finish">Go on to Finish</a>`)
        : `${v.missing.length ? "" : whys(faults)}<div class="acts">${act("Approve the voice", "voice/approve", { slug, print: st.prints.voice }, { off: v.missing.length || ready.length ? [...ready, ...faults][0].says : faults.length ? ABOVE : undefined })}</div>`}<div class="acts">${again}</div>`;
    return { title: "Voice", body: `<div class="two"><div><section class="side">${words}</section></div><div><section class="side">${narrator}</section><section class="side"><h2>Recording</h2>${v.paid && !v.paid.wrong ? "" : `<p>${safe(about[0].toUpperCase() + about.slice(1))}</p>`}${whys(shut)}${job ? jobBox(job) : record}</section>${listen && !(job && v.missing.length) ? `<section class="side">${listen}</section>` : ""}${end ? `<section class="side">${end}</section>` : ""}</div></div>` };
  },

  actions: {
    async record(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (v.paid) throw new Refused(PAID);
      if (v.recorded) throw new Refused("These words are already recorded by this narrator. Nothing was recorded or charged");
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, agreed(s)], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async again(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (!v.recorded || v.take !== text(b, "take")) throw new Refused("The recording changed since this page was loaded, so nothing was recorded or charged. Load the page again and listen to it");
      if (v.paid) throw new Refused(PAID);
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, "again", agreed(s), `over=${inPlace(ctx.root, slug)}`], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    // Puts in place what was paid for. With `kept` the command never asks the service for anything.
    async kept(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(ready);
      if (!v.paid || v.paid.wrong) throw new Refused("There is no recording that waits to be used any more. Load the page again");
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, "kept", agreed(s)], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async aside(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(ready);
      if (!v.paid?.wrong) throw new Refused("There is no recording to set aside any more. Load the page again");
      free(ctx, slug);
      setAside(ctx.root, slug, toRecord(s));
      return {};
    },
    // Only what comes after the recording, so it can't be charged.
    async rest(ctx, b) {
      const slug = text(b, "slug"), { v, ready } = await read(ctx, slug);
      refuseFor(ready);
      if (!v.recorded) throw new Refused("Nothing is recorded for these words yet");
      if (!v.missing.length) throw new Refused("Nothing is missing any more. Load the page again");
      free(ctx, slug);
      return { job: ctx.runner.run(parts(slug, v.missing), { slug, what: REST, heavy: true }) };
    },
    async narrator(ctx, b) {
      const slug = text(b, "slug"), id = text(b, "narrator");
      return changeStory(ctx, slug, text(b, "was"), (s) => {
        const wanted = ctx.memory.choices().narrators[s.language ?? "en"];
        if (wanted?.id !== id) throw new Refused("The narrator in Settings changed since this page was loaded. Load the page again");
        return { ...s, voice: { id: wanted.id, name: wanted.name } };
      });
    },
    quiet: (ctx, b) => changeStory(ctx, text(b, "slug"), text(b, "was"), ({ sound: _, ...s }) => s),
    async approve(ctx, b) {
      const slug = text(b, "slug"), { v, ready } = await read(ctx, slug);
      refuseFor([...ready, ...unfit(ctx.memory, ctx.now, v)]);
      free(ctx, slug);
      await approve(ctx.memory, ctx.root, slug, "voice", text(b, "print"), ctx.now);
      return { go: `/create/${slug}/finish` };
    },
  },

  async file({ root }, slug, name) {
    topicDir(root, slug);
    const v = voiceStands(root, slug, await loadStory(root, slug));
    if (name === "voice.mp3" && v.recorded) return { file: join(root, "public", slug, "voice.mp3"), type: "audio/mpeg" };
    if (name === "mix.m4a" && v.mixed && existsSync(mixOf(root, slug))) return { file: mixOf(root, slug), type: "audio/mp4" };
    return undefined;
  },
};
const mixOf = (root: string, slug: string) => join(root, "out", "stories", slug, "sound.m4a");
const after = (s: Story): Part[] => (s.sound ? ["sound", "frames"] : ["frames"]);
