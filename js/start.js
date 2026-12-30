// Opening view of the home page: the loops behind it, ENTER, and the way back to it.
// index.html holds the text and decides in <head> whether the view is there (class start-off on <html> = not there);
// css/start.css holds the look and all movement. Without this file the view is a still picture with two links.
(function () {
  var root = document.documentElement, box = document.getElementById('start'), site = document.getElementById('site');
  if (!box || !site || !window.matchMedia || !window.IntersectionObserver) return;

  // File name in media/start/, the spot of the picture that stays in view when the window has another shape (wide, tall),
  // and how strong the veil over it is: the dark ones need less.
  var SHOTS = [
    ['dawn-squad', '45% 60%', '50% 55%'],
    ['night-woods', '40% 70%', '65% 57%', 0.65],
    ['helicopter', '65% 40%', '50% 63%'],
    ['fog', '55% 45%', '60% 45%'],
    ['firefight', '60% 60%', '60% 50%'],
    ['sniper', '40% 55%', '60% 60%'],
    ['red-corridor', '45% 45%', '50% 18%', 0.7]
  ];
  var FADE = 1.2;   // seconds one picture takes to fade into the next (the same in start.css)
  var AHEAD = 4.5;  // seconds before the end of a loop at which the next one is loaded
  var WAIT = 5;     // seconds a loop may wait on a slow line until it can run through without a stop
  var STILL = 8;    // seconds a still picture stays
  var AWAY = 0.7;   // seconds from ENTER to the site (the same in start.css)

  var film = box.querySelector('.start-film'), enter = box.querySelector('.start-enter');
  var tall = matchMedia('(max-aspect-ratio:4/5)'), calm = matchMedia('(prefers-reduced-motion:reduce)');
  var mode = '';            // 'film' = loops, 'stills' = pictures that change slowly, 'still' = one picture, '' = nothing is set up
  var layers = [], front = 0, shot = 0, top = 1, fading = 0, timer = 0, frame = 0, marks = null;
  var seen = false, awake = false, leaving = 0;

  function here() { return !root.classList.contains('start-off'); }
  function file(i, end) { return 'media/start/' + SHOTS[i][0] + (tall.matches ? '-tall.' : '.') + end; }
  function spot(i) { return SHOTS[i][tall.matches ? 2 : 1]; }

  // ---- the pictures: two layers take turns, each holds one loop or one still picture ----

  // el: the layer; video: its film; shot: what it holds, -1 = nothing; high: in the tall version; ready: since when the film
  // stands on its first picture (ms), 0 = not yet; runs: it has started.
  function build() {
    layers = [].map.call(film.children, function (el) { return { el: el, video: null, shot: -1, high: tall.matches, ready: 0, runs: false }; });
    front = shot = layers[0].shot = 0;
    var data = navigator.connection && navigator.connection.saveData;
    mode = data ? 'still' : calm.matches ? 'stills' : 'film';
    box.classList.toggle('calm', mode !== 'film');
    if (mode === 'still') return;
    marks = document.createElement('div');
    marks.className = 'start-marks';
    marks.setAttribute('aria-hidden', 'true');
    marks.innerHTML = SHOTS.map(function () { return '<i></i>'; }).join('');
    box.appendChild(marks);
    turn(0);
  }

  // Everything as it was before build().
  function clear() {
    if (!mode) return;
    clearTimeout(fading); clearTimeout(timer); cancelAnimationFrame(frame);
    fading = timer = frame = 0;
    layers.forEach(drop);
    film.innerHTML = '<div class="start-shot on run"></div><div class="start-shot"></div>';
    film.classList.remove('soft');
    box.classList.remove('calm');
    if (marks) box.removeChild(marks);
    marks = null;
    mode = '';
    awake = false;
  }

  // The row of lines: which loop is on, and how far it is (0 to 1).
  function turn(i) {
    box.style.setProperty('--veil', SHOTS[i][3] || 1);
    if (marks) { marks.children[shot].className = ''; marks.children[i].className = 'on'; }
    shot = i;
    mark(0);
  }
  function mark(p) {
    if (marks) marks.children[shot].style.setProperty('--p', mode === 'film' ? Math.min(1, p).toFixed(4) : 1);
  }

  // The other layer fades in over the front one and becomes the front one.
  function cross() {
    var a = layers[front], b = layers[1 - front];
    b.el.style.zIndex = ++top;
    b.el.style.transformOrigin = spot(b.shot);
    b.el.classList.add('on', 'run');
    film.classList.add('soft');
    front = 1 - front;
    turn(b.shot);
    fading = setTimeout(function () {
      fading = 0;
      film.classList.remove('soft');
      a.el.classList.remove('on', 'run', 'live');
      a.el.style.backgroundImage = 'none';
      a.shot = -1;
      a.ready = 0;
      a.runs = false;
      if (mode === 'film') a.video.pause(); else drop(a);
      if (b.high !== tall.matches) turned(); // that happened during the change
    }, FADE * 1000);
  }

  // ---- loops ----

  function load(l, i) {
    var v = l.video;
    if (!v) {
      v = l.video = document.createElement('video');
      v.muted = v.defaultMuted = v.playsInline = true;
      v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
      v.preload = 'auto'; v.disablePictureInPicture = v.disableRemotePlayback = true; v.tabIndex = -1;
      v.addEventListener('error', stills);
      l.el.appendChild(v);
    }
    l.shot = i;
    l.high = tall.matches;
    l.ready = 0;
    l.runs = false;
    l.el.classList.remove('live');
    v.style.objectPosition = spot(i);
    v.src = file(i, 'mp4');
    play(l);
  }

  // Phones load a film only when it is played: so every film starts here at once and then waits on its first picture.
  function play(l) {
    var v = l.video, i = l.shot, p = v.play();
    function on() {
      if (l.video !== v || l.shot !== i || l.runs) return;
      v.pause();
      v.currentTime = 0;
      l.ready = performance.now();
    }
    // AbortError: a newer load or a pause came first, that is no failure.
    if (p && p.then) p.then(on, function (e) { if (l.video === v && !(e && e.name === 'AbortError')) stills(); });
    else on();
  }

  function ripe(l) { return l.ready && (l.video.readyState > 3 || performance.now() - l.ready > WAIT * 1000); }

  function run(l) {
    l.runs = true;
    l.el.classList.add('live');
    play(l);
  }

  function drop(l) {
    var v = l.video;
    if (!v) return;
    v.removeEventListener('error', stills);
    v.pause();
    v.removeAttribute('src');
    v.load();
    if (v.parentNode) v.parentNode.removeChild(v);
    l.video = null;
    l.ready = 0;
    l.runs = false;
  }

  function tick() {
    frame = 0;
    if (!awake || mode !== 'film') return;
    frame = requestAnimationFrame(tick);
    var a = layers[front], b = layers[1 - front], v = a.video;
    if (!a.runs) { if (ripe(a)) run(a); return; }
    var d = v.duration, left = d - v.currentTime, all = v.buffered.length && v.buffered.end(v.buffered.length - 1) > d - 0.2;
    mark(v.currentTime / (d - FADE));
    if (fading) return;
    if (b.shot < 0 && left < AHEAD && (all || left < FADE)) load(b, (shot + 1) % SHOTS.length);
    if (ripe(b) && (left <= FADE || b.shot === shot)) { run(b); cross(); }
  }

  // ---- still pictures: less motion wanted, data saver on, or the browser does not play the loops ----

  function stills() {
    if (mode !== 'film') return;
    mode = 'stills';
    box.classList.add('calm');
    if (!fading) { drop(layers[1 - front]); layers[1 - front].shot = -1; }
    mark(0);
    if (awake) later();
  }

  function later() {
    clearTimeout(timer);
    if (mode === 'stills' && awake) timer = setTimeout(function () { still((shot + 1) % SHOTS.length); }, STILL * 1000);
  }

  function still(i) {
    var img = new Image(), b = layers[1 - front], high = tall.matches;
    img.onerror = later;
    img.onload = function () {
      if (mode !== 'stills' || !awake) return;
      if (fading || b !== layers[1 - front]) return later();
      b.shot = i;
      b.high = high;
      b.el.style.backgroundImage = 'url("' + img.src + '")';
      b.el.style.backgroundPosition = spot(i);
      cross();
      later();
    };
    img.src = file(i, 'jpg');
  }

  // ---- runs only while it can be seen ----

  function wake() {
    var on = here() && seen && !document.hidden && !leaving;
    if (on && !mode) build();
    if (on === awake) return;
    awake = on;
    box.classList.toggle('hold', !on);
    clearTimeout(timer);
    if (mode === 'stills' && on) later();
    if (mode !== 'film') return;
    layers.forEach(function (l, i) {
      if (!l.video || l.shot < 0) return;
      if (on) { if (l.runs || !l.ready) play(l); return; }
      l.video.pause();
      if (i !== front && !l.ready) l.shot = -1; // was still loading: once more when its turn comes
    });
    if (!on) return;
    if (!layers[front].video) first();
    if (!frame) frame = requestAnimationFrame(tick);
  }

  // The first loop waits for its own still picture, which is on screen at once.
  function first() {
    var img = new Image(), l = layers[0];
    img.onload = img.onerror = function () { if (mode === 'film' && l === layers[0] && !l.video) load(l, 0); };
    img.src = file(0, 'jpg');
  }

  new IntersectionObserver(function (list) {
    seen = list[list.length - 1].intersectionRatio > 0.04;
    wake();
  }, { threshold: [0, 0.05, 0.1] }).observe(box);
  document.addEventListener('visibilitychange', wake);
  addEventListener('pageshow', function (e) { if (e.persisted) { awake = false; wake(); } });

  // The window was turned or got another shape: the same shot once more, cut for it.
  function turned() {
    if (mode === 'film' && !fading && layers[front].video) load(layers[1 - front], shot);
    if (mode === 'stills' && awake) still(shot);
  }
  function motion() { if (mode) { clear(); wake(); } }
  if (tall.addEventListener) { tall.addEventListener('change', turned); calm.addEventListener('change', motion); }

  // ---- ENTER, the link beside it, and the way back ----

  function note(on, url) { try { history.replaceState({ start: on ? 1 : 0 }, '', url); } catch (e) {} }

  // Leaves for the top of the site, or for the part of it with this id.
  function go(id) {
    if (leaving || !here()) return;
    var r = box.getBoundingClientRect(), part = id && document.getElementById(id);
    var aim = part ? part.querySelector('h2,h3') || part : site.querySelector('h1');
    // From here on the site stands at its place; the opening only lies over it until it is gone.
    box.style.top = r.top + 'px';
    box.style.height = r.height + 'px';
    root.classList.add('start-out');
    if (part) { try { history.pushState({ start: 0 }, '', '#' + id); } catch (e) {} part.scrollIntoView(); }
    else { note(0, location.pathname + location.search); scrollTo(0, 0); }
    if (aim) { aim.tabIndex = -1; aim.focus({ preventScroll: true }); }
    box.inert = true;
    leaving = setTimeout(gone, calm.matches ? 0 : AWAY * 1000);
    wake();
  }

  function gone() {
    clearTimeout(leaving);
    leaving = 0;
    root.classList.add('start-off');
    root.classList.remove('start-out');
    box.removeAttribute('style');
    clear();
  }

  function back() {
    if (leaving) gone();
    box.inert = false;
    root.classList.remove('start-off');
    scrollTo(0, 0);
    wake();
  }

  function plain(e) { return !(e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey); }

  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || !plain(e)) return;
    var to = a.getAttribute('href').slice(1);
    if (to === 'start') {
      e.preventDefault();
      try { history.pushState({ start: 1 }, '', '#start'); } catch (x) {}
      back();
      enter.focus({ preventScroll: true });
    } else if (box.contains(a)) {
      e.preventDefault();
      go(to === 'site' ? '' : to);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (!plain(e) || e.repeat || leaving || !here()) return;
    var at = document.activeElement, taken = at && at.closest && at.closest('a,button,input,select,textarea,summary,iframe,[contenteditable]');
    if (e.key === ' ' && at === enter || e.key === 'Enter' && !taken && box.getBoundingClientRect().bottom > innerHeight / 2) {
      e.preventDefault();
      go('');
    }
  });

  // ENTER was pressed before this file was there: the link has jumped to #site.
  if (here() && location.hash === '#site') { note(0, location.pathname + location.search); gone(); scrollTo(0, 0); }

  // Every entry of the history remembers whether the opening was there, so back, forward and reload find the same page.
  addEventListener('hashchange', function () { note(here()); });
  addEventListener('popstate', function (e) {
    if (!e.state || !('start' in e.state) || !!e.state.start === here() && !leaving) return;
    if (e.state.start) back(); else gone();
  });
})();
