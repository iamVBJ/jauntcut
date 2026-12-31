// Jauntcut site. No dependencies.
// - the reel in the editor drives its timeline: playhead, shot, time and beat, at the song's 128 BPM
// - the layer scenes separate in 3D as you scroll through them
// - the four readings follow each other; the steps of Create post and the reels answer a press
(function () {
  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var play = function (v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); };
  var BPM = 128, BEAT = 60 / BPM;

  // ---------- Copy buttons ----------
  $$('.copy').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var code = btn.parentNode.querySelector('code');
      var text = code ? code.textContent : '';
      var done = function () {
        btn.textContent = 'Copied'; btn.classList.add('done');
        setTimeout(function () { btn.textContent = 'Copy'; btn.classList.remove('done'); }, 1800);
      };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { select(code); });
      else select(code);
    });
  });
  function select(node) { var r = document.createRange(); r.selectNodeContents(node); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }

  // ---------- Posters below the hero load as they come near, so the first screen fetches only what it shows ----------
  var lazyPosters = $$('video[data-poster]');
  var setPoster = function (v) { v.poster = v.dataset.poster; v.removeAttribute('data-poster'); };
  if ('IntersectionObserver' in window) {
    var pio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { setPoster(e.target); pio.unobserve(e.target); } });
    }, { rootMargin: '900px 0px' });
    lazyPosters.forEach(function (v) { pio.observe(v); });
  } else lazyPosters.forEach(setPoster);

  // ---------- Clips play only while on screen (muted). Reduced motion: posters only. ----------
  var reel = $('#hero-reel');
  if (!calm && 'IntersectionObserver' in window) {
    var vio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) { if (v.preload === 'none') v.preload = 'auto'; play(v); } else v.pause();
      });
    }, { threshold: 0.3 });
    $$('video[data-autoplay]').forEach(function (v) {
      if (v === reel) {
        new IntersectionObserver(function (es) {
          es.forEach(function (e) { if (e.isIntersecting) play(v); else v.pause(); });
        }, { threshold: 0.02 }).observe(v.closest('#edit'));
      } else vio.observe(v);
    });
  }

  // ---------- The timeline, driven by the reel above it ----------
  var head = $('#playhead'), tl = $('.timeline');
  var segs = $$('#track .seg');
  var files = $$('.bin .file');
  files.forEach(function (f, n) { f.style.setProperty('--n', n); });
  var tc = $('#hero-tc'), beatEl = $('#beat'), pulse = $('#pulse');
  var meters = $$('#meters i');
  var DUR = 21.1, NBEATS = Math.round(DUR / BEAT);

  // Beat grid over V1, a bar line every 4 beats.
  var beats = $('#beats');
  if (beats) for (var b = 1; b < NBEATS; b++) {
    var m = document.createElement('i'); m.style.left = (b * BEAT / DUR * 100) + '%';
    if (b % 4 === 0) m.className = 'bar'; beats.appendChild(m);
  }
  // A1: a waveform that peaks on every beat (illustrative, seeded so it's stable).
  var wave = $('#wave');
  if (wave) {
    var seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    var N = 360, top = [], bot = [];
    for (var k = 0; k <= N; k++) {
      var t = k / N * DUR, ph = (t % BEAT) / BEAT;
      var env = Math.exp(-ph * 5) * .75 + .18 + rnd() * .22;
      if (Math.floor(t / BEAT) % 4 === 0) env *= 1.12;
      var a = Math.min(.96, env) * 50, x = (k / N * 1000).toFixed(1);
      top.push(x + ',' + (50 - a).toFixed(1)); bot.unshift(x + ',' + (50 + a * .9).toFixed(1));
    }
    wave.innerHTML = '<svg viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="M' + top.join('L') + 'L' + bot.join('L') + 'Z"/></svg>';
  }

  if (reel && head) {
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    var lastBeat = -1, level = 0;
    var tick = function () {
      var t = reel.currentTime || 0, d = reel.duration || DUR;
      tl.style.setProperty('--t', Math.min(1, t / d).toFixed(4));
      var src = null;
      segs.forEach(function (s) { var on = t >= +s.dataset.from && t < +s.dataset.to; s.classList.toggle('on', on); if (on) src = s.dataset.file; });
      files.forEach(function (f) { f.classList.toggle('on', f.dataset.file === src); });
      if (tc) tc.textContent = '00:' + pad(Math.floor(t)) + ':' + pad(Math.floor((t % 1) * 60));
      var bi = Math.floor(t / BEAT);
      if (bi !== lastBeat) {
        lastBeat = bi; level = 1;
        if (beatEl) beatEl.textContent = pad(bi % 4 + 1);
        if (pulse) { pulse.classList.add('hit'); setTimeout(function () { pulse.classList.remove('hit'); }, 110); }
      }
      level *= 0.9;
      meters.forEach(function (mt, j) {
        var l = Math.max(.08, Math.min(1, level * (1 - j * .07) + Math.random() * .25));
        mt.style.setProperty('--l', l.toFixed(2));
      });
      if (!reel.paused) requestAnimationFrame(tick);
    };
    reel.addEventListener('play', function () { requestAnimationFrame(tick); });
    reel.addEventListener('seeked', tick);
    tick();
    segs.forEach(function (s) {
      s.addEventListener('click', function () { reel.currentTime = +s.dataset.from + 0.05; play(reel); });
    });
  }

  // ---------- Scroll-driven bits ----------
  var smooth = function (x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
  var pins = $$('[data-pin]').map(function (sec) {
    return { sec: sec, inner: $('.pin-inner', sec), stage: $('.stage', sec), stack: $('[data-stack]', sec), notes: $$('[data-notes] li', sec), btn: $('[data-toggle]', sec), pinned: null };
  });
  var setStack = function (pin, p) {
    pin.stack.style.setProperty('--p', p.toFixed(3));
    var idx = Math.min(pin.notes.length - 1, Math.floor(p * pin.notes.length * 0.999));
    pin.notes.forEach(function (n, i) { n.classList.toggle('on', i === Math.max(0, idx)); });
    if (pin.pinned === null) setBtn(pin, p > 0.5); // while scroll drives it, the button offers the opposite
  };
  var setBtn = function (pin, apart) {
    if (!pin.btn || pin.btn.getAttribute('aria-pressed') === String(apart)) return;
    pin.btn.setAttribute('aria-pressed', String(apart));
    pin.btn.textContent = apart ? 'Put them back' : 'Separate layers';
  };
  // Small screens lock the scenes too (see the CSS); the result clip then moves out of the locked
  // screen to just below it, and back beside the notes when the screen is wide or short again.
  var lockMQ = window.matchMedia ? window.matchMedia('(max-width: 900px) and (min-height: 600px)') : null;
  pins.forEach(function (pin) {
    pin.clip = $('.side .clip', pin.sec); pin.notesEl = $('[data-notes]', pin.sec);
    if (!pin.clip || !pin.notesEl) return;
    pin.after = document.createElement('div'); pin.after.className = 'wrap pin-after';
    pin.sec.parentNode.insertBefore(pin.after, pin.sec.nextSibling);
  });
  var placeClips = function () {
    var below = !!(lockMQ && lockMQ.matches);
    pins.forEach(function (pin) {
      if (!pin.after) return;
      if (below && pin.clip.parentNode !== pin.after) pin.after.appendChild(pin.clip);
      else if (!below && pin.clip.parentNode === pin.after) pin.notesEl.parentNode.insertBefore(pin.clip, pin.notesEl);
    });
  };
  placeClips();
  if (lockMQ) { if (lockMQ.addEventListener) lockMQ.addEventListener('change', placeClips); else if (lockMQ.addListener) lockMQ.addListener(placeClips); }

  pins.forEach(function (pin) {
    if (!pin.btn) return;
    pin.btn.addEventListener('click', function () {
      var apart = pin.btn.getAttribute('aria-pressed') !== 'true';
      pin.pinned = apart ? 1 : 0;
      setBtn(pin, apart);
      setStack(pin, pin.pinned);
    });
  });

  var pipe = $('#pipeline'), steps = $$('#pipeline .step');
  var ticking = false;
  var onScroll = function () {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      var vh = window.innerHeight;
      pins.forEach(function (pin) {
        if (pin.pinned !== null) return;
        var r = pin.sec.getBoundingClientRect();
        var span = r.height - vh;
        // Pinned only while the CSS makes the scene sticky; on small screens it is a tall, ordinary block.
        var sticky = pin.inner && getComputedStyle(pin.inner).position === 'sticky';
        if (sticky && span > vh * 0.3) { setStack(pin, smooth((-r.top) / span * 1.15 - 0.05)); return; } // pinned: progress through the sticky run
        // Not pinned (small screens): follow the image itself. Starts as its top comes up past 90% of the
        // screen, fully apart once its top reaches 30%, so the whole move plays while it is in view.
        var st = (pin.stage || pin.sec).getBoundingClientRect().top;
        setStack(pin, smooth((vh * 0.9 - st) / (vh * 0.6)));
      });
      if (pipe) {
        var pr = pipe.getBoundingClientRect();
        // Starts as the steps come on screen (top at 85% of the height), full once the top reaches 5%.
        var pp = Math.max(0, Math.min(1, (vh * 0.85 - pr.top) / (vh * 0.8)));
        pipe.style.setProperty('--p', pp.toFixed(3));
        steps.forEach(function (s, i) { s.classList.toggle('lit', pp > 0 && pp >= i / steps.length); });
      }
    });
  };
  if (!calm) { window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll); onScroll(); }
  else { pins.forEach(function (p) { setStack(p, 0); }); steps.forEach(function (s) { s.classList.add('lit'); }); if (pipe) pipe.style.setProperty('--p', 1); }

  // ---------- Vision readings ----------
  var viewer = $('#viewer'), readings = $$('.reading'), slog = $('#sci-log');
  if (viewer && readings.length) {
    // Each reading: the measurement for ANALYSE ms, then the effect it enables wipes in; next after DWELL.
    var rds = $$('.rd', viewer), cur = 0, timer = null, fxTimer = null, visible = false, picked = false;
    var ANALYSE = 1800, DWELL = 6500;
    viewer.parentNode.style.setProperty('--dur', DWELL + 'ms');
    var show = function (i) {
      cur = i;
      clearTimeout(timer); clearTimeout(fxTimer);
      rds.forEach(function (r, j) { r.classList.toggle('on', j === i); r.classList.remove('fx-on'); });
      readings.forEach(function (r, j) {
        r.classList.remove('on'); r.setAttribute('aria-selected', String(j === i));
        if (j === i) { void r.offsetWidth; r.classList.add('on'); }
      });
      viewer.dataset.k = rds[i].dataset.an;
      if (slog) { slog.textContent = rds[i].dataset.say || ''; slog.style.setProperty('--n', slog.textContent.length); }
      viewer.classList.remove('analysing'); void viewer.offsetWidth; viewer.classList.add('analysing');
      var hasFx = !!rds[i].dataset.fx, dwell = hasFx ? DWELL : 3000;
      viewer.parentNode.style.setProperty('--dur', (picked ? 1 : dwell) + 'ms');
      if (calm) { if (hasFx) { rds[i].classList.add('fx-on'); viewer.classList.remove('analysing'); } return; }
      viewer.classList.remove('scanning'); void viewer.offsetWidth; viewer.classList.add('scanning');
      if (hasFx) fxTimer = setTimeout(function () { rds[i].classList.add('fx-on'); viewer.classList.remove('analysing'); }, ANALYSE);
      if (!picked && visible) timer = setTimeout(function () { show((cur + 1) % rds.length); }, dwell);
    };
    // A click stops the auto-cycle and holds that reading with its bar full.
    readings.forEach(function (r, i) {
      r.addEventListener('click', function () { picked = true; show(i); });
    });
    if ('IntersectionObserver' in window && !calm) {
      new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting && !visible) { visible = true; if (!picked) show(cur); }
          else if (!e.isIntersecting) { visible = false; clearTimeout(timer); }
        });
      }, { threshold: 0.4 }).observe(viewer);
    }
  }

  // ---------- Reels: glare, tap to play, one at a time ----------
  var tiles = $$('.reel-btn');
  tiles.forEach(function (tile) {
    var v = $('video', tile);
    tile.addEventListener('click', function () {
      if (v.paused) {
        tiles.forEach(function (t) { if (t !== tile) { $('video', t).pause(); t.classList.remove('is-playing'); t.setAttribute('aria-pressed', 'false'); } });
        v.preload = 'auto'; play(v); tile.classList.add('is-playing'); tile.setAttribute('aria-pressed', 'true');
      } else { v.pause(); tile.classList.remove('is-playing'); tile.setAttribute('aria-pressed', 'false'); }
    });
    if (calm) return;
    tile.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      var r = tile.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      tile.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
      tile.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    });
  });

  // ---------- Carousel: one slide at a time; swipe, arrows, dots and arrow keys ----------
  $$('[data-swipe]').forEach(function (box) {
    var track = $('.swipe-track', box), n = track.children.length, at = -1, goal = -1, rest; // goal: where an arrow is taking it, until it comes to rest
    var count = $('.swipe-count', box), prev = $('.prev', box), next = $('.next', box), dots = $('.swipe-dots', box);
    for (var k = 0; k < n; k++) dots.appendChild(document.createElement('i'));
    var show = function () {
      var i = Math.max(0, Math.min(n - 1, Math.round(track.scrollLeft / (track.clientWidth || 1))));
      if (i === at) return;
      at = i; count.hidden = false; count.textContent = (i + 1) + '/' + n;
      if ((i === 0 && document.activeElement === prev) || (i === n - 1 && document.activeElement === next)) track.focus({ preventScroll: true });
      prev.hidden = i === 0; next.hidden = i === n - 1;
      $$('i', dots).forEach(function (d, j) { d.classList.toggle('on', j === i); });
    };
    var go = function (by) {
      goal = Math.max(0, Math.min(n - 1, (goal < 0 ? at : goal) + by)); settle();
      track.scrollTo({ left: goal * track.clientWidth, behavior: calm ? 'auto' : 'smooth' });
    };
    var settle = function () { clearTimeout(rest); rest = setTimeout(function () { goal = -1; }, 160); };
    prev.addEventListener('click', function () { go(-1); });
    next.addEventListener('click', function () { go(1); });
    track.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault(); go(e.key === 'ArrowRight' ? 1 : -1);
    });
    track.addEventListener('scroll', function () { settle(); show(); }, { passive: true });
    window.addEventListener('resize', function () { track.scrollLeft = at * track.clientWidth; });
    show();
  });

  // ---------- Create post: one step at a time, by press or arrow key ----------
  var walk = $('[data-walk]');
  if (walk) {
    var tabs = $$('[role=tab]', walk), shots = $$('.screen > *', walk);
    var pick = function (i, focus) {
      tabs.forEach(function (t, j) { t.setAttribute('aria-selected', String(j === i)); t.tabIndex = j === i ? 0 : -1; });
      shots.forEach(function (s, j) { s.hidden = j !== i; });
      if (focus) tabs[i].focus();
    };
    // On a phone the list has no room for the explanations, so each stands above its picture there.
    tabs.forEach(function (t, i) {
      var p = document.createElement('p'); p.className = 'says'; p.textContent = $('small', t).textContent; shots[i].insertBefore(p, shots[i].firstChild);
      t.addEventListener('click', function () { pick(i); });
      t.addEventListener('keydown', function (e) {
        var to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to === undefined) return;
        e.preventDefault(); pick((to + tabs.length) % tabs.length, true);
      });
    });
  }
})();
