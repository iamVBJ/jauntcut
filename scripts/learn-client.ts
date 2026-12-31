// What the pages that learn a style do in the browser. It is part of the script in app-client.ts and uses its helpers.
// The post plays in a frame of its own site, which can't be read from here. So the browser is asked, once, whether this tab
// may be seen, and that is cut to the frame before the first picture is taken. Nothing of the site's own script runs in our page.
// Of a recording the person drops, the pictures are taken here too. The recording itself is never sent.
export const LEARN = `
// ---- learning from a post ----
// A picture as small as a stamp, in grey: enough to tell whether two are the same.
const WIDE = 32, HIGH = 48;
const grey = (d) => { const g = new Uint8Array(d.length / 4); for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; return g; };
const far = (a, b, by) => { let n = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > by) n++; return n / a.length; }; // how much of it is another, 0 to 1
const CUT = 0.4, OTHER = 0.02, STILL = 0.005, JUMP = 0.25;
const watching = (box) => {
  const o = JSON.parse(box.dataset.watch), screen = one("[data-screen]", box), frame = one("iframe", box), film = one("[data-film]", box), bad = one("[data-bad]", box), out = (name) => one("[data-" + name + "]", box);
  const presses = all("[data-watch-do]", box), buttons = Object.fromEntries(presses.map((b) => [b.dataset.watchDo, b])), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  let going = false;
  // Also while pictures are missing the page must not load again: what is there is known only here.
  const show = (when) => { going = when === "going"; for (const e of all("[data-when]", box)) e.hidden = e.dataset.when !== when; if (going || when === "holes") document.body.dataset.learning = "1"; else delete document.body.dataset.learning; };
  const say = (why) => { bad.textContent = why ?? ""; bad.hidden = !why; };
  // Back to where it began, with the reason. Of a recording the place to drop one is there again.
  const back = (why) => { if (film) { film.hidden = true; out("film-drop").hidden = false; } show("before"); say(why); };
  const sign = (words, on) => { if (out("sign").textContent !== words) out("sign").textContent = words; out("sign").parentElement.classList.toggle("on", on); };
  const big = made("canvas"), small = made("canvas", { width: WIDE, height: HIGH }), stamp = small.getContext("2d", { willReadFrequently: true });
  let stream, seen, run = 0, kind, paused = false, taken = new Set(), last, first, lost = "";

  // ---- pictures ----
  const picture = (from, tall, qualities, most) => {
    const w = from.videoWidth, h = from.videoHeight, by = Math.min(1, tall / h);
    if (!w || !h) return undefined;
    big.width = Math.round(w * by); big.height = Math.round(h * by);
    big.getContext("2d").drawImage(from, 0, 0, big.width, big.height);
    for (const q of qualities) { const b = big.toDataURL("image/jpeg", q).split(",")[1]; if (b.length * 0.75 <= most) return b; }
  };
  const stampOf = (from) => { stamp.drawImage(from, 0, 0, WIDE, HIGH); return grey(stamp.getImageData(0, 0, WIDE, HIGH).data); };
  const sending = new Set();
  const keepStill = async (from, n) => {
    const s = stampOf(from), cut = !last || far(s, last, 20) > CUT, jpeg = picture(from, 540, [0.8, 0.6, 0.4], 290000);
    last = s;
    if (!jpeg) return;
    taken.add(n);
    const going = send("learn/still", { draft: o.draft, n, cut, jpeg }).catch((e) => { taken.delete(n); lost = e.message; }).finally(() => sending.delete(going));
    sending.add(going);
    if (sending.size > 4) await Promise.race(sending);
  };

  // ---- seeing this tab ----
  const allowed = async () => {
    if (stream?.getVideoTracks()[0]?.readyState === "live") return true;
    if (!navigator.mediaDevices?.getDisplayMedia || !window.CropTarget) { say("This browser can’t take pictures of one part of a page. Open this page in Chrome or Edge, or use a recording."); return false; }
    let s;
    try {
      s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 10 }, audio: false, preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude", monitorTypeSurfaces: "exclude" });
    } catch (e) {
      say(/system/i.test(e.message) ? "Your Mac doesn’t let this browser see the screen. Allow it in System Settings, Privacy & Security, Screen Recording. Then press the button again." : "Nothing was taken, as the browser was not allowed to see this tab. Press the button to be asked again.");
      return false;
    }
    const [track] = s.getVideoTracks();
    try {
      await track.cropTo(await CropTarget.fromElement(screen)); // fails for anything but this tab
    } catch {
      for (const t of s.getTracks()) t.stop();
      say("That was another tab or window. Press the button again, and choose this tab.");
      return false;
    }
    seen = made("video", { muted: true, srcObject: s });
    await seen.play();
    await wait(400); // what was seen before it was cut to the post has gone by
    track.addEventListener("ended", () => { if (stream === s) { stream = undefined; if (run) finish("The browser stopped seeing this tab."); } });
    stream = s;
    return true;
  };
  const blind = () => { const s = stream; stream = undefined; for (const t of s?.getTracks() ?? []) t.stop(); };

  // ---- the clock of the video ----
  // YouTube tells it. Of Instagram nothing is told: there it begins when the picture first moves.
  const tube = { time: 0, at: 0, state: -1, length: 0, by: "", bad: 0, heard: false };
  const ask = (func, ...args) => frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), o.origin);
  if (o.site === "youtube") {
    addEventListener("message", (e) => {
      if (e.source !== frame.contentWindow || e.origin !== o.origin) return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      tube.heard = true;
      if (m?.event === "onError") tube.bad = Number(m.info) || 1;
      const i = m?.info;
      if (!i || typeof i !== "object") return;
      if (Number.isFinite(i.currentTime)) { tube.time = i.currentTime; tube.at = performance.now(); }
      if (Number.isFinite(i.duration) && i.duration > 0) tube.length = i.duration;
      if (Number.isInteger(i.playerState)) { tube.time = clock(); tube.at = performance.now(); tube.state = i.playerState; if (Number.isFinite(i.currentTime)) tube.time = i.currentTime; }
      if (typeof i.videoData?.author === "string") tube.by = i.videoData.author;
    });
    const greet = async () => { for (let i = 0; i < 40 && !tube.heard; i++) { frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), o.origin); await wait(250); } };
    frame.addEventListener("load", greet);
    greet();
  }
  const clock = () => tube.time + (tube.state === 1 ? Math.min(1.5, (performance.now() - tube.at) / 1000) : 0);
  const time = { from: 0, was: 0 }; // for Instagram: when it began, and what had gone by before a pause
  const gone = () => (time.from ? time.was + (performance.now() - time.from) / 1000 : time.was);
  const length = () => (o.site === "youtube" ? tube.length : Math.min(o.most, gone()));
  const inAll = () => Math.max(1, Math.floor(length() * o.second));

  const hole = () => { let n = 0; while (taken.has(n)) n++; return n; }; // the first that is missing: played again, it begins there
  const tellVideo = (at) => {
    const all = length();
    out("bar").hidden = o.site === "instagram";
    out("bar").value = o.site === "instagram" ? 0 : Math.min(1, at / (all || 1));
    out("clock").textContent = o.site === "instagram" ? Math.floor(at) + " seconds" : Math.floor(Math.min(at, all)) + " of " + Math.round(all) + " seconds";
    out("count").textContent = taken.size === 1 ? "1 picture taken" : taken.size + " pictures taken";
  };
  const watch = async () => {
    const me = ++run, yt = o.site === "youtube";
    let stuck = performance.now();
    kind = "video"; paused = false; last = first = undefined; lost = "";
    time.from = 0; time.was = 0;
    show("going");
    buttons.pause.textContent = "Pause";
    buttons.done.hidden = yt;
    buttons.done.textContent = yt ? "Go on" : "That was all of it";
    out("todo").textContent = yt ? "" : "Press play on the post. When it has ended, press “That was all of it”.";
    if (yt) { ask("mute"); if (buttons.mute) buttons.mute.textContent = "Unmute"; const from = hole() / o.second; ask("seekTo", from, true); ask("playVideo"); tube.time = from; tube.at = performance.now(); if (tube.state === 0) tube.state = -1; }
    while (run === me) {
      const away = document.hidden;
      if (yt) {
        if (tube.bad) return stop("YouTube doesn’t let this video play outside YouTube. Record your screen while it plays there, and use the recording.");
        if (tooLong()) return stop(tooLong()); // some lengths are told only once it plays
        const at = clock(), plays = tube.state === 1 && !away;
        if (tube.state === 0 || (tube.length && at >= tube.length - 0.15)) return finish();
        if (away && tube.state === 1) ask("pauseVideo");
        if (plays || paused || away) stuck = performance.now();
        sign(paused || away ? "Paused, not learning" : plays ? "Learning" : "Waiting for the video", plays);
        const stands = performance.now() - stuck > 10000;
        buttons.done.hidden = !stands || !taken.size;
        out("todo").textContent = !stands ? "" : taken.size ? "The video stopped. Press play on it, or go on with what is there." : "It doesn’t play yet. If the post asks for something, do that. If it can’t play here, use a recording.";
        const n = Math.floor(at * o.second);
        if (plays && stream && !taken.has(n) && n < inAll()) await keepStill(seen, n);
        tellVideo(at);
      } else {
        const s = !away && !paused && stream ? stampOf(seen) : undefined;
        if (s && !time.from) { first ??= s; if (far(s, first, 12) > OTHER) { time.from = performance.now(); out("todo").textContent = "When it has ended, press “That was all of it”."; } }
        sign(paused || away ? "Paused, not learning" : time.from ? "Learning" : "Waiting for you to press play", !!(s && time.from));
        const at = gone(), n = Math.floor(at * o.second);
        if (at >= o.most) return finish();
        if (s && time.from && !taken.has(n)) await keepStill(seen, n);
        tellVideo(at);
      }
      await wait(100);
    }
  };
  // The arrow in the post is the person's to press. A picture that stands still and wasn't there before is the next slide.
  const slides = async () => {
    const me = ++run, had = [], kept = []; // had: every picture that was taken, also those that were taken out again
    let before, moved = 0, stirred = true, jumped = true;
    kind = "carousel"; paused = false; lost = "";
    show("going");
    buttons.done.hidden = false;
    buttons.done.textContent = "These are all its slides";
    out("bar").hidden = true;
    out("clock").textContent = "";
    out("todo").textContent = "Press the arrow on the post, one slide after another, to the last.";
    const strip = made("div", { className: "taken" });
    out("count").after(strip);
    const number = () => { for (const [i, b] of kept.entries()) b.ariaLabel = "Take out picture " + (i + 1); taken = new Set(kept.keys()); };
    const keep = (jpeg) => {
      const b = made("button", { type: "button", title: "Take it out" });
      b.append(made("img", { src: "data:image/jpeg;base64," + jpeg, alt: "" }));
      b.onclick = async () => {
        if (!kept.includes(b) || b.disabled) return;
        b.disabled = true;
        try { await send("study/out", { draft: o.draft, n: kept.indexOf(b) + 1 }); } catch (e) { b.disabled = false; return say(e.message + "."); }
        kept.splice(kept.indexOf(b), 1);
        b.remove();
        number();
        say();
      };
      kept.push(b);
      strip.append(b);
      number();
    };
    while (run === me) {
      const away = document.hidden || paused;
      sign(away ? "Paused, not learning" : "Learning", !away);
      if (!away && stream && kept.length < 20) {
        const s = stampOf(seen), step = before ? far(s, before, 12) : 1;
        if (step > JUMP) jumped = true;
        moved = step > STILL ? moved + 1 : 0;
        if (moved) stirred = true;
        before = s;
        // One that changes too slowly to see is no new one. One with a film in it never stands still: it is taken after two seconds.
        // A cut in that film looks like the next slide, so each picture can be taken out again.
        if (((!moved && stirred) || (moved > 8 && jumped)) && had.every((h) => far(s, h, 12) > OTHER)) {
          const jpeg = picture(seen, 1400, [0.85, 0.65, 0.45], o.bytes);
          if (jpeg) {
            try {
              await send("study/slide", { draft: o.draft, jpeg });
              had.push(s); jumped = stirred = false; moved = 0;
              keep(jpeg);
              say();
            } catch (e) { say("A slide was not taken: " + e.message + "."); await wait(1500); }
          }
        }
      }
      out("count").textContent = (kept.length === 1 ? "1 slide" : kept.length + " slides") + (kept.length ? ". Press one that is wrong to take it out." : "");
      await wait(250);
    }
  };
  const stop = (why) => { run++; blind(); if (o.site === "youtube") ask("pauseVideo"); one(".taken", box)?.remove(); back(why); };
  const tooLong = () => (o.site === "youtube" && tube.length > o.most + 1 ? "This video is " + Math.round(tube.length / 6) / 10 + " minutes long. " + o.most / 60 + " are possible." : "");
  const hand = async () => {
    show("");
    say();
    try { follow(await send("learn/done", { draft: o.draft, seconds: length() || taken.size / o.second, by: tube.by })); }
    catch (e) { back(e.message + "."); }
  };
  const finish = async (why) => {
    run++;
    if (o.site === "youtube") ask("pauseVideo");
    if (o.site === "instagram") { time.was = gone(); time.from = 0; }
    await Promise.all(sending);
    if (kind === "carousel") {
      if (taken.size < o.slides) { stop((why ? why + " " : "") + "Only " + (taken.size === 1 ? "1 slide was" : taken.size + " slides were") + " taken, and " + o.slides + " are needed. If it has more, press the button and go through them again."); return; }
      blind();
      return follow({ go: "/styles/learn/carousel?draft=" + o.draft });
    }
    const all = length() ? inAll() : taken.size, missing = Math.max(0, all - [...taken].filter((n) => n < all).length);
    if (all < o.least) return stop((why ? why + " " : "") + "Only " + Math.floor(length()) + " seconds of video were seen, which is too short to learn from. " + Math.ceil(o.least / o.second) + " are needed.");
    if (missing / all <= 0.1 && taken.size >= o.least) { blind(); return hand(); }
    show("holes");
    say(why);
    out("holes").textContent = missing + " of " + all + " pictures are missing" + (lost ? ": " + lost + "." : ", where this tab was away or the video stood still.") + (o.site === "youtube" ? " Played again from there, only those are taken." : " Played once more, only those are taken.");
    buttons.anyway.hidden = taken.size < o.least;
  };

  // ---- a recording ----
  const recording = async (file) => {
    const me = ++run, url = URL.createObjectURL(file), on = (name) => new Promise((ok, no) => { film.addEventListener(name, ok, { once: true }); film.addEventListener("error", () => no(new Error("This recording can’t be opened in this browser. Save it as MP4 and try again.")), { once: true }); });
    say();
    kind = "video"; taken = new Set(); last = undefined; lost = "";
    try {
      const ready = on("loadeddata");
      film.src = url;
      await ready;
      if (!Number.isFinite(film.duration)) { const there = on("seeked"); film.currentTime = 1e7; await there; }
      const long = Number.isFinite(film.duration) ? film.duration : film.currentTime;
      if (long > o.most + 1) throw new Error("This recording is " + Math.round(long) + " seconds long. " + o.most + " are possible: cut it to the video first.");
      if (long * o.second < o.least) throw new Error("This recording is too short to learn from.");
      await Promise.all(sending);
      await send("learn/afresh", { draft: o.draft }).catch((e) => { throw new Error(e.message + "."); });
      if (run !== me) return;
      tube.length = long;
      film.hidden = false;
      out("film-drop").hidden = true;
      show("going");
      buttons.done.hidden = buttons.pause.hidden = true;
      out("todo").textContent = "Each picture is looked up in the recording. This tab may stay in the background.";
      const n = Math.floor(long * o.second);
      for (let i = 0; i < n && run === me; i++) {
        const there = on("seeked");
        film.currentTime = Math.min(long - 0.05, i / o.second + 0.02);
        await there;
        await keepStill(film, i);
        sign("Learning", true);
        out("bar").value = (i + 1) / n;
        out("clock").textContent = Math.floor(i / o.second) + " of " + Math.round(long) + " seconds";
        out("count").textContent = taken.size === 1 ? "1 picture taken" : taken.size + " pictures taken";
      }
      if (run !== me) return;
      await Promise.all(sending);
      if (lost && taken.size < n) throw new Error("Not all pictures could be kept: " + lost + ".");
      await hand();
    } catch (e) {
      if (run !== me) return;
      back(e.message);
    } finally { film.removeAttribute("src"); URL.revokeObjectURL(url); }
  };
  if (film) {
    const drop = out("film-drop"), input = one("input", drop), take = (files) => { if (files[0] && !input.disabled) recording(files[0]); input.value = ""; };
    input.addEventListener("change", () => take([...input.files]));
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); take([...e.dataTransfer.files]); });
    for (const t of ["dragover", "drop"]) addEventListener(t, (e) => e.preventDefault());
  }

  // ---- the buttons ----
  const begin = async (does) => {
    say();
    if (o.site === "youtube") {
      if (tube.bad) return say("YouTube doesn’t let this video play outside YouTube. Record your screen while it plays there, and use the recording.");
      if (tooLong()) return say(tooLong());
    }
    if (!(await allowed())) return;
    if (o.site === "youtube" && !tube.heard) { blind(); return say("The video didn’t load. Are you online? Load this page again."); }
    await does();
  };
  // What an earlier try left is thrown out first: else its pictures would stand among the new ones.
  const fresh = (does) => begin(async () => { await Promise.all(sending); await send("learn/afresh", { draft: o.draft }); taken = new Set(); return does(); });
  const pressed = {
    video: () => fresh(watch), carousel: () => fresh(slides), again: () => begin(watch), anyway: () => { blind(); return hand(); }, done: () => finish(),
    mute: (b) => { const on = b.textContent === "Unmute"; ask(on ? "unMute" : "mute"); b.textContent = on ? "Mute" : "Unmute"; },
    pause: (b) => {
      paused = !paused;
      b.textContent = paused ? "Go on" : "Pause";
      if (o.site === "youtube") ask(paused ? "pauseVideo" : "playVideo");
      else if (kind === "video") { if (paused) { time.was = gone(); time.from = 0; first = undefined; } out("todo").textContent = paused ? "Pause the post too. Play it again when you go on." : "When it has ended, press “That was all of it”."; }
    },
    stop: async () => {
      run++;
      blind();
      if (o.site === "youtube") ask("pauseVideo");
      show("");
      await Promise.all(sending);
      try { follow(await send("learn/throw", { draft: o.draft })); } catch (e) { one(".taken", box)?.remove(); back(e.message + "."); }
    },
  };
  let busy = false;
  for (const b of presses) b.onclick = async () => {
    if (busy) return;
    busy = true;
    // Watching goes on for minutes: only the question before it holds the buttons.
    const over = pressed[b.dataset.watchDo](b)?.catch?.((e) => say(e.message + "."));
    await Promise.race([over, (async () => { while (busy && !going) await wait(100); })()]);
    busy = false;
  };
  addEventListener("visibilitychange", () => { if (!document.hidden && run && !paused && o.site === "youtube" && kind === "video" && going) ask("playVideo"); });
  addEventListener("pagehide", blind);
};
for (const box of all("[data-watch]")) watching(box);
`;
