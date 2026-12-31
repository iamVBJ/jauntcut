// The Voice step: the exact words, which voice says them and what it costs. Pressing Make the recording is the yes. ElevenLabs is asked
// right then which plan it is, as a voice from the free one may not be in a post (../voice-plan.ts). The sounds are mixed and the
// pictures checked with the real times in the same run, so what is missing after a failure is read from the files.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { NAMES } from "../../src/language";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { hasVoiceKey, voiceKey } from "../env-file";
import { dayOf } from "../next-step";
import { tooOld } from "../post-rules";
import { checkScript } from "../script-rules";
import { type Plan, planIs, planOf, planWhy, readPlan, hadPaid, paidOn, sayPaid, seen } from "../voice-plan";
import { toRecord } from "../voice-print";
import { loadPost, loadStory, saveStory, topicDir, versionIn, wizardKind } from "./files";
import { free, inDays, inPlain, losesNotes, notApproved, type Part, plain, planClosed, refuseFor, said, stillRecording, stillsWrong, unfit, voiceStands, wentWrong, whys, type Why, working } from "./stands";
import { LOST } from "./series-number";
import { approve, stateOf } from "./state";
import { inPlace, setAside } from "./takes";
import { type Ctx, Refused, STEP, type StepModule, text } from "./types";
import type { IconName } from "../look/icons";
import { act, bottomBar, facts, head, jobBox, more, note, safe, sound, split, toLink } from "./ui";

// A job is known again by its name. REST was called otherwise before, and such jobs are still in the memory.
const RECORDING = "Recording the voice", REST = "Adding sounds and checking pictures", RESTS = [REST, "Sounds and pictures for the voice"];
const PAID = "You already paid for a recording of this text. Reload the page to use it. Nothing new was recorded or charged";
const ABOVE = "First do what the yellow box says";
const PART: Record<Part, { todo: string; button: string; icon: IconName; wrong: string }> = {
  sound: { todo: "add the background sounds", button: "Add the background sounds", icon: "wave", wrong: "The background sounds could not be added" },
  frames: { todo: "check that the pictures fit", button: "Check pictures", icon: "photos", wrong: "Some pictures do not fit the recording" },
};

const read = async (ctx: Ctx, slug: string) => {
  if (wizardKind(ctx.root, slug) !== "story") throw new Refused("Carousels have no voice");
  const s = await loadStory(ctx.root, slug), st = await stateOf(ctx.memory, ctx.root, slug), v = voiceStands(ctx.root, slug, s);
  const ready = [...notApproved(st, "words", "look"), ...stillRecording(ctx, slug)], language = s.language ?? "en", wanted = ctx.memory.choices().narrators[language], plan = planClosed(ctx.memory);
  const settings = (part: string) => ({ to: `/settings?part=${part}`, label: "Open Settings" });
  const shut: Why[] = [
    ...ready,
    ...(hasVoiceKey(ctx.root) ? [] : [{ says: "Your ElevenLabs key is missing", ...settings("elevenlabs") }]),
    ...(/^[A-Za-z0-9]+$/.test(s.voice.id) ? [] : [{ says: "This post has no voice chosen yet" }]),
    ...(checkScript(s, dayOf(ctx.now)).problems.length ? [{ says: "The text has something to fix", to: `/create/${slug}/words`, label: `Open ${STEP.words}` }] : []),
    ...tooOld(await loadPost(ctx.root, slug), dayOf(ctx.now)).map((p) => ({ says: plain(p) })),
  ];
  return { s, st, v, ready, shut, plan, wanted, credits: spokenText(s.lines).length };
};
const parts = (slug: string, all: Part[]) => all.map((p) => [p, slug]);
const same = (st: { prints: { words: string } }, s: Story, b: Record<string, unknown>) => {
  if (st.prints.words !== text(b, "words") || s.voice.id !== text(b, "narrator")) throw new Refused("The text or the voice changed after you opened this page. Nothing was recorded. Reload the page and check them");
};
// The plan as ElevenLabs gives it at this moment, not as it was when the page was made. Where they don't say, the question that was
// answered with yes also asked whether it is paid (`paid`), and that counts for today.
const askPlan = async ({ root, memory, now }: Ctx, b: Record<string, unknown>, ask: (key: string) => Promise<Plan>) => {
  const key = voiceKey(root), today = dayOf(now), none = "Nothing was recorded or charged", see = { go: "/settings?part=elevenlabs", label: "Open Settings" };
  if (!key) throw new Refused("Your ElevenLabs key is missing", see);
  const plan = await ask(key).catch((e) => { throw e instanceof Refused ? new Refused(`${e.message}. ${none}`, see) : e; });
  memory.choose(seen(memory.choices(), plan, today));
  const why = planWhy(memory.choices());
  if (why) throw new Refused(`${why}. ${none}`, see);
  if (planIs(plan) === "paid") return;
  if (b.paid !== true) throw new Refused(`ElevenLabs no longer says whether your plan is paid. ${none}. Reload the page and try again`);
  memory.choose(sayPaid(memory.choices(), today));
};
// What was said yes to. The recording can stand in line, so voice.ts holds it against the file again before any charge.
const agreed = (s: Story) => `as=${toRecord(s)}`;
const changeStory = async (ctx: Ctx, slug: string, was: string, change: (s: Story) => Story) => {
  if (wizardKind(ctx.root, slug) !== "story") throw new Refused("Carousels have no voice");
  const s = await loadStory(ctx.root, slug);
  if (versionIn(ctx.root, slug, "story.ts") !== was) throw new Refused("The text changed after you opened this page. Reload the page");
  free(ctx, slug);
  saveStory(ctx.root, slug, change(s), was);
  return {};
};

// `ask`: reads the plan. The tests put their own there.
export const voiceWith = (ask: (key: string) => Promise<Plan>): StepModule => ({
  async page(ctx, { slug = "" }) {
    const at = `/create/${safe(slug)}`;
    if (wizardKind(ctx.root, slug) !== "story") return { title: "Voice", body: note(`Carousels have no voice. <a href="${at}/preview">Open the preview</a>`) };
    const { s, st, v, ready, shut: others, plan, wanted, credits } = await read(ctx, slug), job = working(ctx, slug), about = `about ${credits.toLocaleString("en-US")}`, language = NAMES[s.language ?? "en"], who = s.voice.name;
    const lost = losesNotes(ctx.root, slug, "story.ts") ? LOST : "", was = versionIn(ctx.root, slug, "story.ts"), shut = [...others, ...plan];
    // Where ElevenLabs does not say whether the plan is paid, each yes to a recording says so for its day.
    const kept = planOf(ctx.memory.choices()), own = !!kept?.said && planIs(kept) === "unsure", given = { slug, words: st.prints.words, narrator: s.voice.id };
    const pays = own ? " ElevenLabs does not tell Jauntcut your plan, so say yes only if you have a paid ElevenLabs plan today." : "", charged = { ...given, ...(own ? { paid: true } : {}) };
    const base = `${at}/voice/file`, wrong = wentWrong(ctx, slug, [RECORDING, ...RESTS]), faults = unfit(ctx.memory, ctx.now, v), approved = st.approved.includes("voice");
    const off = shut.length ? ABOVE : undefined, unready = ready.length ? ABOVE : undefined;

    const speaker = `<h2 class="hid">Voice</h2><div class="speaker"><p class="soft">Voice for ${language}</p><p class="who">${safe(who || "Not chosen yet")}</p></div>${wanted.id !== s.voice.id
      ? `${note(`Your ${language} voice in Settings is now ${safe(wanted.name)}, but this post ${who ? `uses ${safe(who)}` : "has none"}.${v.recorded ? ` To change it you need to make a new recording, ${about} ElevenLabs credits.` : ""}`)}${job ? "" : act(`Change to ${wanted.name}`, "voice/narrator", { slug, was, narrator: wanted.id }, { quiet: true, ask: v.recorded || lost ? [`Change the voice to ${wanted.name}?`, v.recorded ? `The recording by ${who} can no longer be used, and a new one costs ${about} ElevenLabs credits.` : "", lost].filter(Boolean).join(" ") : undefined })}` : ""}`;
    const spoken = s.lines.map((l) => l.say ?? l.caption), marked = (l: string) => safe(l).replace(/\[[^\]]*\]/g, (m) => `<span class="how">${m}</span>`);
    const words = `${head(STEP.voice, { lead: "A computer voice reads your text." })}<h2>${v.recorded ? "Recorded text" : "Text to record"}</h2><ol class="spoken-text"${s.language ? ` lang="${s.language}"` : ""}>${spoken.map((l) => `<li>${marked(l)}</li>`).join("")}</ol>${spoken.some((l) => /\[[^\]]*\]/.test(l)) ? '<p class="soft">Words in [brackets] tell the voice how to speak. They are not read aloud.</p>' : ""}`;

    const listen = v.recorded ? `<h2>Listen</h2>${v.mixed && existsSync(mixOf(ctx.root, slug))
      ? `<h3>With background sounds</h3>${sound(`${base}/mix.m4a?made=${statSync(mixOf(ctx.root, slug)).mtimeMs}`, "Voice with background sounds", true)}<h3>Voice only</h3>` : ""}${sound(`${base}/voice.mp3?made=${v.take}`, "Voice only", true)}
      ${facts([{ icon: "clock", text: `${Math.floor(v.seconds)} seconds` }, { icon: "calendar", text: `Recorded on ${inDays(v.recordedOn!)}` }])}` : "";

    // An old recording whose day nobody vouched for: its owner can, for that day alone.
    const day0 = v.recordedOn, vouch = v.recorded && day0 && !paidOn(ctx.memory.choices(), day0)
      ? act(`I had a paid plan on ${inDays(day0)}`, "voice/had", { slug, take: v.take, day: day0 }, { quiet: true, ask: `Did you pay for an ElevenLabs plan on ${inDays(day0)}? Your invoices in ElevenLabs show it.${kept && planIs(kept) === "free" && kept.day === day0 ? " On that day ElevenLabs told Jauntcut that your plan was not a paid one." : ""} A voice made on the free plan is never allowed in a post, also not if you paid later.`, no: "No, I did not" }) : "";
    const check = plan.length ? act("Check the plan again", "voice/plan", { slug }, { quiet: true, icon: "same" }) : "";

    // Of this post's last run, whether it is the recording itself that did not work, or what came after it.
    const did = (wrong?.result as { did?: number } | undefined)?.did ?? 0, unrecorded = wrong?.what === RECORDING && !did && !(v.placed && v.placed >= Date.parse(wrong.began)); // one that was closed under it may still have finished
    const waits = !!v.paid && !v.paid.wrong, day = v.paid && inDays(dayOf(v.paid.recorded));
    const use = act("Use the recording you paid for", "voice/kept", given, { off: unready });
    const paid = waits ? note(`You paid for a recording of this text on ${day}, but this post does not use it yet. Using it costs nothing.${v.recorded ? " It replaces the recording you have now, which stays in the post’s folder. You then approve the new one." : ""}`, "warn")
      : v.paid ? `${note(`The recording from ${day} was paid for and can’t be used: ${safe(inPlain(v.paid.wrong!))}.`, "wrong")}
        <div class="acts">${act("Don’t use this recording", "voice/aside", given, { quiet: true, off: unready, ask: `Stop using this recording? The file stays in the post’s folder. A new recording costs ${about} ElevenLabs credits.` })}</div>` : "";
    const cost = `${about.replace(/^a/, "A")} ElevenLabs credits`;

    // Nothing recorded yet, or not of this text: it is recorded here.
    const first = () => ({
      html: `<h2>Recording</h2>${!waits && v.other ? note("The recording you have is of an older text or another voice. A new one replaces it.") : ""}
      ${wrong ? `${note(v.paid ? `The recording is safe, but the last step ${wrong.state === "stopped" ? "was stopped" : "did not work"}.` : wrong.state === "stopped" ? "The recording was stopped and nothing was saved. ElevenLabs may still have charged you." : "The recording did not work and nothing was saved.", "wrong")}${said(wrong)}` : ""}
      ${v.paid ? `${whys(ready)}${paid}` : `${whys(shut)}${check}${shut.length ? facts([{ icon: "voice", text: cost }]) : ""}`}
      <p class="soft">After the recording, Jauntcut ${s.sound ? "adds the background sounds and " : ""}checks that the pictures fit. This takes a few minutes, and your Mac may get warm.</p>`,
      bar: v.paid ? (waits ? bottomBar("Your recording is waiting. Using it costs nothing.", use, "voice") : "") : bottomBar(shut.length ? ABOVE : cost, act("Make the recording", "voice/record", charged, { off, icon: "voice", ask: `Make the recording with the voice ${who}? This uses ${about} ElevenLabs credits.${pays}` }), "voice"),
    });

    // With a recording there is one next step: what is still missing, the yes to it, or Preview. What keeps the
    // recording from being used at all is said with each, or its pictures would be checked for nothing.
    const useless = unfit(ctx.memory, ctx.now, { ...v, missing: [] }), closed = v.paid ? [] : ready;
    const next = () => {
      const failed = v.missing.length && wrong?.state === "failed" && !unrecorded, blocked = v.missing.length ? useless : faults;
      const todo = v.missing.length ? `${failed ? note(`${PART[v.missing[0]].wrong}. The voice recording is safe.`, "wrong") : `<p>The voice is recorded. Next, ${v.missing.map((m) => PART[m].todo).join(" and ")}.</p>`}${v.failed.length ? stillsWrong(slug, v.failed) : wrong && !unrecorded ? said(wrong) : ""}${whys([...closed, ...useless])}${vouch}${v.missing.includes("sound") ? act("Remove the background sounds", "voice/quiet", { slug, was }, { quiet: true, ask: `Remove the background sounds? The video will have only the voice. ${lost}`.trim() }) : ""}`
        : approved ? `${whys(blocked)}${vouch}` : `${blocked.length || closed.length ? "" : "<p>Listen to the voice to the end. If you like it, approve it.</p>"}${whys([...closed, ...blocked])}${vouch}`;
      const button = v.missing.length ? act(v.missing.length > 1 ? "Do both now" : PART[v.missing[0]].button, "voice/rest", { slug }, { quiet: waits, icon: v.missing.length > 1 ? undefined : PART[v.missing[0]].icon, off: unready })
        : approved ? toLink(`/create/${slug}/preview`, `Go to ${STEP.preview}`, { look: waits ? "tint" : "main", icon: "next" })
        : act("Approve the voice", "voice/approve", { slug, print: st.prints.voice }, { quiet: waits, icon: "tick", off: ready.length || faults.length ? ABOVE : undefined });
      return {
        html: `<h2>${approved && !v.missing.length && !faults.length && !v.paid ? "Recording" : "What to do next"}</h2>${unrecorded ? `${note(`${v.paid ? "The new recording is safe but not used yet" : wrong!.state === "stopped" ? "The new recording was stopped. ElevenLabs may still have charged you" : "The new recording did not work"}. Your current recording has not changed.`, "wrong")}${said(wrong!)}` : ""}${v.paid ? `${whys(ready)}${paid}` : ""}${todo}
      ${v.paid ? "" : more("Make a new recording", `<p>This uses ${about} ElevenLabs credits. You then listen to it and approve it.</p>${whys(shut)}${check}<div class="acts">${act("Make a new recording", "voice/again", { ...charged, take: v.take }, { quiet: true, off, ask: `Make a new recording with the voice ${who}? This costs ${about} ElevenLabs credits. It replaces the current one, which stays in the post’s folder. You then approve the new one.${pays}` })}</div>`)}`,
        bar: bottomBar(waits ? "A recording you paid for is waiting" : v.missing.length ? "This uses no ElevenLabs credits" : approved && !faults.length ? "You approved this voice" : approved || blocked.length || closed.length ? "This voice can’t be used yet" : "Ready to approve", `${waits ? use : ""}${button}`, approved && !v.missing.length && !faults.length ? "tick" : "voice"),
      };
    };
    const now = job ? { html: `<h2>Recording</h2>${jobBox(job)}`, bar: "" } : v.recorded ? next() : first();
    const side = [speaker, job && v.missing.length ? "" : listen, now.html];
    return { title: "Voice", body: `${split(words, side.filter(Boolean).map((h) => `<section class="side">${h}</section>`).join(""), "The voice and what to do next")}${now.bar}` };
  },

  actions: {
    async record(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (v.paid) throw new Refused(PAID);
      if (v.recorded) throw new Refused("This text is already recorded. Nothing was charged");
      free(ctx, slug);
      await askPlan(ctx, b, ask);
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, agreed(s)], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async again(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (!v.recorded || v.take !== text(b, "take")) throw new Refused("The recording changed after you opened this page. Nothing was charged. Reload the page");
      if (v.paid) throw new Refused(PAID);
      free(ctx, slug);
      await askPlan(ctx, b, ask);
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, "again", agreed(s), `over=${inPlace(ctx.root, slug)}`], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async plan({ root, memory, now }) {
      const key = voiceKey(root);
      if (!key) throw new Refused("Your ElevenLabs key is missing", { go: "/settings?part=elevenlabs", label: "Open Settings" });
      memory.choose(seen(memory.choices(), await ask(key), dayOf(now)));
      return {};
    },
    // Its owner says that the plan was paid on the day of the recording that is there.
    async had(ctx, b) {
      const slug = text(b, "slug"), { v } = await read(ctx, slug);
      if (!v.recorded || v.take !== text(b, "take") || v.recordedOn !== text(b, "day")) throw new Refused("The recording changed after you opened this page. Reload the page");
      ctx.memory.choose(hadPaid(ctx.memory.choices(), v.recordedOn!));
      return {};
    },
    // Puts in place what was paid for. With `kept` the command never asks the service for anything.
    async kept(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(ready);
      if (!v.paid || v.paid.wrong) throw new Refused("No recording is waiting any more. Reload the page");
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, "kept", agreed(s)], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async aside(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(ready);
      if (!v.paid?.wrong) throw new Refused("This was already done. Reload the page");
      free(ctx, slug);
      try {
        setAside(ctx.root, slug, toRecord(s));
      } catch (e) {
        throw new Refused(plain((e as Error).message));
      }
      return {};
    },
    // Only what comes after the recording, so it can't be charged.
    async rest(ctx, b) {
      const slug = text(b, "slug"), { v, ready } = await read(ctx, slug);
      refuseFor(ready);
      if (!v.recorded) throw new Refused("This text is not recorded yet");
      if (!v.missing.length) throw new Refused("This is already done. Reload the page");
      free(ctx, slug);
      return { job: ctx.runner.run(parts(slug, v.missing), { slug, what: REST, heavy: true }) };
    },
    async narrator(ctx, b) {
      const slug = text(b, "slug"), id = text(b, "narrator");
      return changeStory(ctx, slug, text(b, "was"), (s) => {
        const wanted = ctx.memory.choices().narrators[s.language ?? "en"];
        if (wanted.id !== id) throw new Refused("The voice in Settings changed after you opened this page. Reload the page");
        return { ...s, voice: { id: wanted.id, name: wanted.name } };
      });
    },
    quiet: (ctx, b) => changeStory(ctx, text(b, "slug"), text(b, "was"), ({ sound: _, ...s }) => s),
    async approve(ctx, b) {
      const slug = text(b, "slug"), { v, ready } = await read(ctx, slug);
      refuseFor([...ready, ...unfit(ctx.memory, ctx.now, v)]);
      free(ctx, slug);
      await approve(ctx.memory, ctx.root, slug, "voice", text(b, "print"), ctx.now);
      return { go: `/create/${slug}/preview` };
    },
  },

  async file({ root }, slug, name) {
    topicDir(root, slug);
    const v = voiceStands(root, slug, await loadStory(root, slug));
    if (name === "voice.mp3" && v.recorded) return { file: join(root, "public", slug, "voice.mp3"), type: "audio/mpeg" };
    if (name === "mix.m4a" && v.mixed && existsSync(mixOf(root, slug))) return { file: mixOf(root, slug), type: "audio/mp4" };
    return undefined;
  },
});
export const voiceStep = voiceWith(readPlan);
const mixOf = (root: string, slug: string) => join(root, "out", "stories", slug, "sound.m4a");
const after = (s: Story): Part[] => (s.sound ? ["sound", "frames"] : ["frames"]);
