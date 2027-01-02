// The Voice step: the exact words, which voice says them and what it costs. Pressing Make the recording is the yes. ElevenLabs is asked
// right then which plan it is, as a voice from the free one may not be in a post (../voice-plan.ts). The sounds are mixed and the
// pictures checked with the real times in the same run, so what is missing after a failure is read from the files.
// Where some lines were recorded on their own (line-voices.ts), only the others are left to record, and then all are joined.
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { NAMES } from "../../src/language";
import type { Story } from "../../src/story/schema";
import { spokenText } from "../../src/story/timing";
import { hasVoiceKey, voiceKey } from "../env-file";
import { dayOf } from "../next-step";
import { tooOld } from "../post-rules";
import { checkScript } from "../script-rules";
import { type Plan, planIs, planOf, readPlan, hadPaid, paidOn, seen } from "../voice-plan";
import { toRecord } from "../voice-print";
import { loadPost, loadStory, saveStory, topicDir, versionIn, wizardKind } from "./files";
import { gathered, lineActions, linesGoing } from "./line-voices";
import { askPlan, saysPaid } from "./plan-ask";
import { free, inDays, inPlain, losesNotes, notApproved, type Part, plain, planClosed, refuseFor, said, stillRecording, stillsWrong, unfit, voiceStands, wentWrong, whys, type Why, working } from "./stands";
import { cantSay } from "./line-takes";
import { LOST } from "./series-number";
import { approve, stateOf } from "./state";
import { inPlace, recordedAt, setAside } from "./takes";
import { type Ctx, LINE_VOICE, Refused, STEP, stepName, type StepModule, text } from "./types";
import type { IconName } from "../look/icons";
import { act, bottomBar, facts, head, jobBox, more, NEXT, note, safe, sound, split, toLink } from "./ui";

// A job is known again by its name. REST was called otherwise before, and such jobs are still in the memory.
const RECORDING = "Recording the voice", REST = "Adding sounds and checking pictures", RESTS = [REST, "Sounds and pictures for the voice"], LINES = "Recording the missing lines", JOINING = "Joining the lines";
const VOICED: Record<string, number> = { [RECORDING]: 1, [LINES]: 2, [JOINING]: 1 }; // how many of its commands make the recording. What comes after them is said apart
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
  // Lines are recorded beside all else. Only another recording has to wait for them.
  const speaking: Why[] = linesGoing(ctx, slug) ? [{ says: "A line is being recorded. Wait until it is done, then reload the page" }] : [];
  return { s, st, v, ready, speaking, shut: [...shut, ...speaking], plan, wanted, credits: spokenText(s.lines).length, lines: gathered(ctx, slug, s, { recorded: recordedAt(ctx.root, slug), joined: v.joined }) };
};
const parts = (slug: string, all: Part[]) => all.map((p) => [p, slug]);
const same = (st: { prints: { words: string } }, s: Story, b: Record<string, unknown>) => {
  if (st.prints.words !== text(b, "words") || s.voice.id !== text(b, "narrator")) throw new Refused("The text or the voice changed after you opened this page. Nothing was recorded. Reload the page and check them");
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
    if (wizardKind(ctx.root, slug) !== "story") return { title: "Voice", body: note(`Carousels have no voice. <a href="${at}/look">Open ${stepName("look", "carousel")}</a>`) };
    const { s, st, v, ready, speaking, shut: others, plan, wanted, credits, lines } = await read(ctx, slug), job = working(ctx, slug), about = `about ${credits.toLocaleString("en-US")}`, language = NAMES[s.language ?? "en"], who = s.voice.name;
    const lost = losesNotes(ctx.root, slug, "story.ts") ? LOST : "", was = versionIn(ctx.root, slug, "story.ts"), shut = [...others, ...plan];
    const kept = planOf(ctx.memory.choices()), own = saysPaid(ctx.memory.choices()), given = { slug, words: st.prints.words, narrator: s.voice.id };
    const pays = own ? ` ${own}` : "", charged = { ...given, ...(own ? { paid: true } : {}) };
    const base = `${at}/voice/file`, wrong = wentWrong(ctx, slug, [RECORDING, LINES, JOINING, ...RESTS]), faults = unfit(ctx.memory, ctx.now, v), approved = st.approved.includes("voice");
    const off = shut.length ? ABOVE : undefined, unready = ready.length ? ABOVE : undefined;

    const speaker = `<h2 class="hid">Voice</h2><div class="speaker"><p class="soft">Voice for ${language}</p><p class="who">${safe(who || "Not chosen yet")}</p></div>${wanted.id !== s.voice.id
      ? `${note(`Your ${language} voice in Settings is now ${safe(wanted.name)}, but this post ${who ? `uses ${safe(who)}` : "has none"}.${v.recorded ? ` To change it you need to make a new recording, ${about} ElevenLabs credits.` : ""}`)}${job ? "" : act(`Change to ${wanted.name}`, "voice/narrator", { slug, was, narrator: wanted.id }, { quiet: true, ask: v.recorded || lost ? [`Change the voice to ${wanted.name}?`, v.recorded ? `The recording by ${who} can no longer be used, and a new one costs ${about} ElevenLabs credits.` : "", lost].filter(Boolean).join(" ") : undefined })}` : ""}`;
    const spoken = s.lines.map((l) => l.say ?? l.caption), marked = (l: string) => safe(l).replace(/\[[^\]]*\]/g, (m) => `<span class="how">${m}</span>`);
    const words = `${head(STEP.voice, { lead: "A computer voice reads your text." })}<h2>${v.recorded ? "Recorded text" : "Text to record"}</h2><ol class="spoken-text"${s.language ? ` lang="${s.language}"` : ""}>${spoken.map((l) => `<li>${marked(l)}</li>`).join("")}</ol>${spoken.some((l) => /\[[^\]]*\]/.test(l)) ? '<p class="soft">Words in [brackets] tell the voice how to speak. They are not read aloud.</p>' : ""}`;

    const listen = v.recorded ? `<h2>Listen</h2>${v.mixed && existsSync(mixOf(ctx.root, slug))
      ? `<h3>With background sounds</h3>${sound(`${base}/mix.m4a?made=${statSync(mixOf(ctx.root, slug)).mtimeMs}`, "Voice with background sounds", true)}<h3>Voice only</h3>` : ""}${sound(`${base}/voice.mp3?made=${v.take}`, "Voice only", true)}
      ${facts([{ icon: "clock", text: `${Math.floor(v.seconds)} seconds` }, { icon: "calendar", text: `Recorded on ${v.days.map(inDays).join(" and ")}` }, ...(v.joined.length ? [{ icon: "voice" as const, text: `Joined from ${v.joined.length} ${v.joined.length === 1 ? "line" : "lines"}` }] : [])])}` : "";

    // An old recording whose day nobody vouched for: its owner can, for that day alone.
    const vouch = (v.recorded ? v.days : []).filter((d) => !paidOn(ctx.memory.choices(), d)).map((day0) =>
      act(`I had a paid plan on ${inDays(day0)}`, "voice/had", { slug, take: v.take, day: day0 }, { quiet: true, ask: `Did you pay for an ElevenLabs plan on ${inDays(day0)}? Your invoices in ElevenLabs show it.${kept && planIs(kept) === "free" && kept.day === day0 ? " On that day ElevenLabs told Jauntcut that your plan was not a paid one." : ""} A voice made on the free plan is never allowed in a post, also not if you paid later.`, no: "No, I did not" })).join("");
    const check = plan.length ? act("Check the plan again", "voice/plan", { slug }, { quiet: true, icon: "same" }) : "";

    // Of this post's last run, whether it is the recording itself that did not work, or what came after it.
    const did = (wrong?.result as { did?: number } | undefined)?.did ?? 0, unrecorded = !!wrong && did < (VOICED[wrong.what] ?? 0) && !(v.placed && v.placed >= Date.parse(wrong.began)); // one that was closed under it may still have finished
    const waits = !!v.paid && !v.paid.wrong, day = v.paid && inDays(dayOf(v.paid.recorded));
    const held = [...ready, ...speaking].length ? ABOVE : undefined, use = act("Use the recording you paid for", "voice/kept", given, { off: held });
    const paid = waits ? note(`You paid for a recording of this text on ${day}, but this post does not use it yet. Using it costs nothing.${v.recorded ? " It replaces the recording you have now, which stays in the post’s folder. You then approve the new one." : ""}`, "warn")
      : v.paid ? `${note(`The recording from ${day} was paid for and can’t be used: ${safe(inPlain(v.paid.wrong!))}.`, "wrong")}
        <div class="acts">${act("Don’t use this recording", "voice/aside", given, { quiet: true, off: held, ask: `Stop using this recording? The file stays in the post’s folder. A new recording costs ${about} ElevenLabs credits.` })}</div>` : "";
    const cost = `${about.replace(/^a/, "A")} ElevenLabs credits`;

    // Lines that have a recording of their own, or stand unchanged in an older one: only the others are recorded, and joining costs nothing.
    const some = lines.done > 0 && !v.paid, left = lines.missing.length, few = left === 1 ? "1 line" : `${left} lines`, join = (quiet = false) => act("Join the lines", "voice/join", given, { quiet, off: held, icon: "voice" });
    const lineWrong = !!wrong && wrong.what !== RECORDING;
    const inParts = () => {
      const fewer = `about ${lines.cost.toLocaleString("en-US")} ElevenLabs credits`;
      return {
        html: `<h2>Recording</h2>${wrong && unrecorded ? `${note(lineWrong ? (wrong.what === JOINING || did ? "The lines could not be joined. All of them are safe." : wrong.state === "stopped" ? "This was stopped. The lines that were recorded are safe. ElevenLabs may have charged you for one more." : "Not all lines could be recorded. The ones that were recorded are safe.") : wrong.state === "stopped" ? "The recording was stopped and nothing was saved. ElevenLabs may still have charged you." : "The recording did not work and nothing was saved.", "wrong")}${said(wrong)}` : ""}
      <p><b>${left ? `${lines.done} of ${lines.all} lines are recorded.` : `All ${lines.all} lines are recorded.`}</b> ${left ? `Record the other ${left === 1 ? "one" : left}, and Jauntcut joins all of them.` : "Join them to one recording, then listen to it."}</p>${left ? `${whys(shut)}${check}` : whys([...ready, ...speaking])}
      <p class="soft">After that, Jauntcut ${s.sound ? "adds the background sounds and " : ""}checks that the pictures fit. This takes a few minutes, and your Mac may get warm.</p>
      ${more(`Record in one go, ${about} credits`, `<p>A recording of the whole text can sound smoother. It costs ${about} ElevenLabs credits.</p>${left ? "" : `${whys(shut)}${check}`}<div class="acts">${act("Record in one go", "voice/record", charged, { quiet: true, off, ask: `Record the whole text in one go with the voice ${who}? This uses ${about} ElevenLabs credits.${pays}` })}</div>`, !!left)}`,
        bar: left ? bottomBar(shut.length ? ABOVE : `A${fewer.slice(1)}`, act(`Record ${few}`, "voice/lines", charged, { off, icon: "voice", ask: `Record ${few} with the voice ${who}? This uses ${fewer}.${pays}` }), "voice") : bottomBar("This uses no ElevenLabs credits", join(), "voice"),
      };
    };

    // The text is recorded, and some of its lines once more after that. They are always named, with what the video needs to use them.
    const named = (all: number[]) => (all.length === 1 ? `line ${all[0]}` : `lines ${all.slice(0, -1).join(", ")} and ${all.at(-1)}`), cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    const newer = () => {
      if (!lines.newer.length) return "";
      const fewer = `about ${lines.cost.toLocaleString("en-US")}`, others = lines.missing.map((l) => l.n), old = lines.back.length ? ` ${cap(named(lines.back))} ${lines.back.length === 1 ? "goes" : "go"} back to an older recording, because Jauntcut can’t cut ${lines.back.length === 1 ? "it" : "them"} out of the one you have now.` : "";
      const own = lines.newer.filter((n) => !lines.whole.includes(n)), many = lines.whole.length > 3, these = many ? "these lines" : named(lines.newer);
      const alone = own.length ? `You recorded ${named(own)} on ${own.length === 1 ? "its" : "their"} own` : "", out = lines.whole.length ? `here is a newer recording of ${many ? `${lines.whole.length} ${own.length ? "other " : ""}lines` : named(lines.whole)}` : "";
      const which = `${alone}${out ? (alone ? `, and t${out}` : `T${out}`) : ""}. The video still has the older ${!out ? "recording" : alone ? "ones" : "one"}.`;
      const stays = "The recording you have now stays in the post’s folder.";
      return `<p>${which}</p>${left
        ? more(`Record ${left} more ${left === 1 ? "line" : "lines"}, ${fewer} credits`, `<p>To use ${these}, ${named(others)} ${left === 1 ? "needs a recording of its own too" : "need recordings of their own too"}. Jauntcut can’t cut ${left === 1 ? "it" : "them"} out of the recording you have now. Then all lines are joined.${old} ${stays}</p>${whys(shut)}${check}<div class="acts">${act(`Record ${few}`, "voice/lines", charged, { quiet: true, off, icon: "voice", ask: `Record ${few} with the voice ${who}? This uses ${fewer} ElevenLabs credits.${pays}` })}</div>`)
        : more("Join the lines again", `<p>The video then gets the new recording of ${these}.${old} This uses no ElevenLabs credits. ${stays}</p>${whys(speaking)}<div class="acts">${join(true)}</div>`)}`;
    };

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
        : approved ? `${whys(blocked)}${vouch}` : `${blocked.length || closed.length ? "" : "<p>Listen to the voice to the end. If you like it, press Next.</p>"}${whys([...closed, ...blocked])}${vouch}`;
      const button = v.missing.length ? act(v.missing.length > 1 ? "Do both now" : PART[v.missing[0]].button, "voice/rest", { slug }, { quiet: waits, icon: v.missing.length > 1 ? undefined : PART[v.missing[0]].icon, off: unready })
        : approved ? toLink(`/create/${slug}/preview`, NEXT, { look: waits ? "tint" : "main", icon: "next" })
        : act(NEXT, "voice/approve", { slug, print: st.prints.voice }, { quiet: waits, icon: "next", off: ready.length || faults.length ? ABOVE : undefined });
      return {
        html: `<h2>${approved && !v.missing.length && !faults.length && !v.paid ? "Recording" : "What to do next"}</h2>${unrecorded ? `${note(lineWrong ? `${wrong!.what === JOINING || did ? "The lines could not be joined" : "Not all lines could be recorded. The ones that were recorded are safe"}. Your current recording has not changed.` : `${v.paid ? "The new recording is safe but not used yet" : wrong!.state === "stopped" ? "The new recording was stopped. ElevenLabs may still have charged you" : "The new recording did not work"}. Your current recording has not changed.`, "wrong")}${said(wrong!)}` : ""}${v.paid ? `${whys(ready)}${paid}` : ""}${todo}
      ${v.paid ? "" : newer()}
      ${v.paid ? "" : more("Make a new recording", `<p>This uses ${about} ElevenLabs credits. You then listen to it and approve it.</p>${whys(shut)}${check}<div class="acts">${act("Make a new recording", "voice/again", { ...charged, take: v.take }, { quiet: true, off, ask: `Make a new recording with the voice ${who}? This costs ${about} ElevenLabs credits. It replaces the current one, which stays in the post’s folder. You then approve the new one.${pays}` })}</div>`)}`,
        bar: bottomBar(waits ? "A recording you paid for is waiting" : v.missing.length ? "This uses no ElevenLabs credits" : approved && !faults.length ? "You approved this voice" : approved || blocked.length || closed.length ? "This voice can’t be used yet" : "Ready to approve", `${waits ? use : ""}${button}`, approved && !v.missing.length && !faults.length ? "tick" : "voice"),
      };
    };
    const now = job ? { html: `<h2>Recording</h2>${jobBox(job)}`, bar: "" } : v.recorded ? next() : some ? inParts() : first();
    const side = [speaker, job && v.missing.length ? "" : listen, now.html];
    return { title: "Voice", body: `${split(words, side.filter(Boolean).map((h) => `<section class="side">${h}</section>`).join(""), "The voice and what to do next")}${now.bar}` };
  },

  actions: {
    async record(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut, lines } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (v.paid) throw new Refused(PAID);
      if (v.recorded) throw new Refused("This text is already recorded. Nothing was charged");
      free(ctx, slug);
      await askPlan(ctx, b, ask);
      free(ctx, slug);
      // The yes is to a new recording and its cost, so what is kept of these words is not used in its place. That is what “Join the lines” is for.
      const anew = lines.done ? ["again", `over=${inPlace(ctx.root, slug) ?? "none"}`] : [];
      return { job: ctx.runner.run([["voice", slug, agreed(s), ...anew], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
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
    // One yes for all lines that have no recording. Each is kept as it arrives, and at the end they are joined.
    async lines(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, shut, lines } = await read(ctx, slug);
      same(st, s, b);
      refuseFor(shut);
      if (v.paid) throw new Refused(PAID);
      if (v.recorded && !lines.newer.length) throw new Refused("This text is already recorded. Nothing was charged");
      if (!lines.missing.length) throw new Refused("All lines are recorded already. Nothing was charged. Reload the page and join them");
      const wrong = lines.missing.map((l) => [l.n, cantSay(l.line, s.language)] as const).find(([, w]) => w);
      if (wrong) throw new Refused(`Line ${wrong[0]}: ${wrong[1]}. Nothing was recorded or charged`);
      free(ctx, slug);
      await askPlan(ctx, b, ask);
      free(ctx, slug);
      refuseFor((await read(ctx, slug)).speaking);
      free(ctx, slug);
      const prints = [...new Set(lines.missing.map((l) => l.print))].join(",");
      return { job: ctx.runner.run([[LINE_VOICE, slug, `as=${prints}`], [LINE_VOICE, slug, "join", agreed(s)], ...parts(slug, after(s))], { slug, what: LINES, heavy: true }) };
    },
    async join(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready, speaking, lines } = await read(ctx, slug);
      same(st, s, b);
      refuseFor([...ready, ...speaking]);
      if (v.paid) throw new Refused("You already paid for a recording of this text. Use it, or set it aside first. Reload the page");
      if (lines.missing.length) throw new Refused("Not all lines are recorded yet. Reload the page");
      free(ctx, slug);
      return { job: ctx.runner.run([[LINE_VOICE, slug, "join", agreed(s)], ...parts(slug, after(s))], { slug, what: JOINING, heavy: true }) };
    },
    ...lineActions(ask),
    async plan({ root, memory, now }) {
      const key = voiceKey(root);
      if (!key) throw new Refused("Your ElevenLabs key is missing", { go: "/settings?part=elevenlabs", label: "Open Settings" });
      memory.choose(seen(memory.choices(), await ask(key), dayOf(now)));
      return {};
    },
    // Its owner says that the plan was paid on the day of the recording that is there.
    async had(ctx, b) {
      const slug = text(b, "slug"), { v } = await read(ctx, slug);
      if (!v.recorded || v.take !== text(b, "take") || !v.days.includes(text(b, "day"))) throw new Refused("The recording changed after you opened this page. Reload the page");
      ctx.memory.choose(hadPaid(ctx.memory.choices(), text(b, "day")));
      return {};
    },
    // Puts in place what was paid for. With `kept` the command never asks the service for anything.
    async kept(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready, speaking } = await read(ctx, slug);
      same(st, s, b);
      refuseFor([...ready, ...speaking]);
      if (!v.paid || v.paid.wrong) throw new Refused("No recording is waiting any more. Reload the page");
      free(ctx, slug);
      return { job: ctx.runner.run([["voice", slug, "kept", agreed(s)], ...parts(slug, after(s))], { slug, what: RECORDING, heavy: true }) };
    },
    async aside(ctx, b) {
      const slug = text(b, "slug"), { s, st, v, ready, speaking } = await read(ctx, slug);
      same(st, s, b);
      refuseFor([...ready, ...speaking]);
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
