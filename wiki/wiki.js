// Tarkraft Wiki: sortable tables, search box, mobile menu, row highlight. No libraries.
(function () {
  var root = document.documentElement.getAttribute('data-root') || '';

  // ---- sortable tables: <table class="wt sortable">
  function cellVal(td) {
    var v = td.getAttribute('data-v');
    if (v === null) v = td.textContent.trim();
    var s = String(v).replace(/^[₽$€]\s*/, '');
    if (/^[-+]?[\d,]*\.?\d+/.test(s)) return parseFloat(s.replace(/,/g, ''));
    return String(v).toLowerCase();
  }
  document.querySelectorAll('table.sortable').forEach(function (t) {
    var head = t.tHead ? t.tHead.rows[0] : t.rows[0];
    Array.prototype.forEach.call(head.cells, function (th, i) {
      th.classList.add('sort');
      th.addEventListener('click', function () {
        var asc = !th.classList.contains('asc');
        Array.prototype.forEach.call(head.cells, function (c) { c.classList.remove('asc', 'desc'); });
        th.classList.add(asc ? 'asc' : 'desc');
        var body = t.tBodies[0], rows = Array.prototype.slice.call(body.rows);
        rows.sort(function (a, b) {
          var x = cellVal(a.cells[i]), y = cellVal(b.cells[i]);
          if (typeof x === 'number' && typeof y === 'number') return asc ? x - y : y - x;
          x = String(x); y = String(y);
          return asc ? x.localeCompare(y) : y.localeCompare(x);
        });
        rows.forEach(function (r) { body.appendChild(r); });
      });
    });
  });

  // ---- mobile menu
  var mb = document.querySelector('.menu-btn');
  if (mb) mb.addEventListener('click', function () { document.body.classList.toggle('nav-open'); });

  // ---- search over search.json
  var box = document.getElementById('wsearch'), out = document.getElementById('wresults'), idx = null, sel = -1;
  function load(cb) {
    if (idx) return cb();
    fetch(root + 'search.json').then(function (r) { return r.json(); }).then(function (j) { idx = j; cb(); }).catch(function () {});
  }
  function render(q) {
    q = q.trim().toLowerCase();
    if (!q) { out.style.display = 'none'; return; }
    var words = q.split(/\s+/), hits = [];
    idx.forEach(function (e) {
      var t = e.t.toLowerCase(), k = (e.k || '').toLowerCase(), score = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (t.indexOf(w) === 0) score += 3; else if (t.indexOf(w) > -1) score += 2; else if (k.indexOf(w) > -1) score += 1; else return;
      }
      hits.push([score - t.length / 100, e]);
    });
    hits.sort(function (a, b) { return b[0] - a[0]; });
    out.innerHTML = '';
    hits.slice(0, 14).forEach(function (h) {
      var a = document.createElement('a');
      a.href = (root + h[1].u) || './'; a.textContent = h[1].t;
      var s = document.createElement('small'); s.textContent = h[1].c; a.appendChild(s);
      out.appendChild(a);
    });
    if (!hits.length) out.innerHTML = '<a class="muted">No results</a>';
    sel = -1; out.style.display = 'block';
  }
  if (box) {
    box.addEventListener('input', function () { load(function () { render(box.value); }); });
    box.addEventListener('focus', function () { load(function () {}); });
    box.addEventListener('keydown', function (e) {
      var as = out.querySelectorAll('a[href]');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        sel = Math.max(0, Math.min(as.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
        as.forEach(function (a, i) { a.classList.toggle('on', i === sel); });
      } else if (e.key === 'Enter') {
        var a = as[sel >= 0 ? sel : 0]; if (a) location.href = a.href;
      } else if (e.key === 'Escape') { out.style.display = 'none'; box.blur(); }
    });
    document.addEventListener('click', function (e) { if (!out.contains(e.target) && e.target !== box) out.style.display = 'none'; });
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement !== box && !/input|textarea/i.test(document.activeElement.tagName)) { e.preventDefault(); box.focus(); }
    });
  }

  // ---- highlight a table row reached by #anchor
  function hl() {
    document.querySelectorAll('tr.hl').forEach(function (r) { r.classList.remove('hl'); });
    if (!location.hash) return;
    var el = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (el && el.tagName === 'TR') el.classList.add('hl');
  }
  window.addEventListener('hashchange', hl); hl();
})();

// Easter eggs: /js/egg.js decides whether this page hides one.
(function () {
  var s = document.createElement('script');
  s.src = '/js/egg.js';
  s.defer = true;
  document.head.appendChild(s);
})();
