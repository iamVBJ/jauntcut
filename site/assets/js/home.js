// One example, made while you scroll: a card for each line of the script, five states. The scroll picks the state; a press on the list below goes to it.
(function () {
  var film = document.querySelector('.film'); if (!film) return;
  var $ = function (s) { return film.querySelector(s); }, all = function (s) { return [].slice.call(film.querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var stage = $('.stage7'), cards = all('.card'), voice = $('.voice'), said = $('.said'), head = $('.head'), done = $('.done'), clip = $('.done video'), rail = all('.rail button');
  // Where each line of the real recording starts and ends, in seconds; and its loudness, measured from the file.
  var LINES = [[.08, 4.83], [5.63, 11.79], [11.95, 14.52], [14.89, 20.45], [20.49, 25.19], [25.28, 32.18], [32.22, 36.37], [36.87, 40.48]], END = 40.64, N = LINES.length;
  var LOUD = [59,56,27,13,33,53,70,77,26,52,32,4,29,5,0,76,71,28,20,17,22,26,34,37,33,32,19,1,0,0,48,100,72,52,35,75,74,51,30,27,49,52,45,34,23,8,1,69,15,28,20,45,27,63,40,38,47,35,37,25,32,7,1,0,7,19,23,20,28,19,15,19,17,29,19,15,12,4,0,0,57,73,38,38,46,55,20,59,29,48,36,42,31,3,1,75,69,56,40,44,40,57,38,31,29,31,25,6,1,1,0,93,87,21,21,49,36,2,46,35,13,25,34,42,31,25,6,14,42,35,23,32,26,14,0,0,4,95,60,52,45,25,35,3,1,99,49,21,49,33,44,70,67,2,33,26,14,0,0,91,84,13,47,54,3,20,23,29,19,24,32,18,1,0,36,81,40,17,66,51,40,54,37,41,23,39,44,46,39,23,12,46,56,44,34,38,22,4,0,44,76,48,26,59,48,72,41,30,27,16,0,7,68,22,32,37,68,58,20,3];
  voice.innerHTML = '<svg viewBox="0 0 ' + LOUD.length * 4 + ' 100" preserveAspectRatio="none">' + LOUD.map(function (v, i) { var h = Math.max(3, v); return '<rect x="' + i * 4 + '" y="' + (50 - h / 2) + '" width="2.2" height="' + h + '"/>'; }).join('') + '</svg>';
  var at = -1, t0 = 0, box = {};
  var put = function (el, x, y, w, h, o) { el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px'; if (o !== undefined) el.style.opacity = o; };
  var place = function () {
    var W = stage.clientWidth, H = stage.clientHeight, g;
    if (at === 0) { var room = W - 42, w = Math.min(room, 620), h = Math.min(H * .74, w * .62); cards.forEach(function (c, i) { put(c, (room - w) / 2 + i * 7, (H - h) / 2 - i * 7, w, h, 1); c.style.zIndex = 9 - i; }); }
    if (at === 1) { g = 8; var rh = Math.min(84, (H - (N - 1) * g) / N), top = (H - rh * N - g * (N - 1)) / 2; cards.forEach(function (c, i) { put(c, 0, top + i * (rh + g), W, rh, 1); }); }
    if (at === 2) {
      g = 12; var ch = Math.min((H - g) / 2, (W - 3 * g) / 4 * 16 / 9), cw = ch * 9 / 16, l = (W - 4 * cw - 3 * g) / 2, tp = (H - 2 * ch - g) / 2;
      cards.forEach(function (c, i) { var low = i > 3; put(c, l + (low ? i - 4 : i) * (cw + g) + 0, tp + (low ? ch + g : 0), cw, ch, 1); });
    }
    if (at === 3) {
      var th = Math.min(170, H * .3), y = H * .2; box = { W: W };
      cards.forEach(function (c, i) { var a = i ? (LINES[i - 1][1] + LINES[i][0]) / 2 : 0, b = i < N - 1 ? (LINES[i][1] + LINES[i + 1][0]) / 2 : END; put(c, a / END * W + 1, y, (b - a) / END * W - 2, th, 1); });
      put(voice, 0, y + th + 16, W, H * .18); said.style.top = (y + th + 16 + H * .18 + 26) + 'px'; head.style.top = (y - 12) + 'px'; head.style.height = (th + H * .18 + 40) + 'px';
    }
    var ph = Math.min(H - 20, W * 16 / 9), pw = ph * 9 / 16; done.style.left = (W - pw) / 2 + 'px'; done.style.top = (H - ph) / 2 + 'px'; done.style.width = pw + 'px'; done.style.height = ph + 'px';
    if (at === 4) cards.forEach(function (c) { put(c, (W - pw) / 2 + 4, (H - ph) / 2 + 4, pw - 8, ph - 8, 0); });
  };
  var go = function (n) {
    if (n === at) return; at = n; film.dataset.at = n;
    rail.forEach(function (b, i) { if (i === n) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    place();
    if (n === 4) { clip.preload = 'auto'; if (!calm) { clip.currentTime = 0; var p = clip.play(); if (p && p.catch) p.catch(function () {}); } else clip.controls = true; } else clip.pause();
    if (n === 3) { t0 = performance.now(); requestAnimationFrame(run); }
  };
  // The line being said, at its real speed. Without motion the playhead rests on the first line.
  var run = function (now) {
    if (at !== 3) return;
    var t = calm ? 1 : ((now - t0 - 900) / 1000 + END) % END, i = 0;
    LINES.forEach(function (l, k) { if (t >= l[0] - .2) i = k; });
    head.style.transform = 'translateX(' + (t / END * box.W).toFixed(1) + 'px)';
    var words = cards[i].querySelector('span').textContent; if (said.textContent !== words) said.textContent = words;
    if (!calm) requestAnimationFrame(run);
  };
  var read = function () { var r = film.getBoundingClientRect(), span = r.height - innerHeight; go(Math.max(0, Math.min(4, Math.floor(-r.top / span * 4.999)))); };
  addEventListener('scroll', read, { passive: true }); addEventListener('resize', function () { place(); read(); });
  rail.forEach(function (b, i) { b.addEventListener('click', function () { var r = film.getBoundingClientRect(); scrollTo({ top: scrollY + r.top + (r.height - innerHeight) * (i + .35) / 5, behavior: calm ? 'auto' : 'smooth' }); }); });
  // The cards start in place: only a change of step moves them.
  film.classList.add('still'); read(); void film.offsetWidth; requestAnimationFrame(function () { film.classList.remove('still'); });

  // The whole drawing, with a frame round the part that shows
  var here = document.querySelector('.whole i'), slides = document.querySelector('.car .swipe-track');
  if (here && slides) {
    var follow = function () { here.style.transform = 'translateX(' + (slides.scrollLeft / (slides.clientWidth || 1)) * 100 + '%)'; };
    slides.addEventListener('scroll', follow, { passive: true }); follow();
  }
})();
