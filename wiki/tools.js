// Tarkraft Wiki tools: table filters, checklists, craft finder, gun comparison. No libraries.
(function () {
  var root = document.documentElement.getAttribute('data-root') || '';
  function all(q, el) { return Array.prototype.slice.call((el || document).querySelectorAll(q)); }
  var KEY = 'tarkraft-wiki-ticks', ticks = {};
  try { ticks = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { ticks = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(ticks)); } catch (e) { /* private window */ } }

  // ---- filters: a .filters bar with data-for="<table id>"
  all('.filters[data-for]').forEach(function (bar) {
    var t = document.getElementById(bar.getAttribute('data-for'));
    if (!t) return;
    var rows = all('tbody tr', t), count = bar.querySelector('.count');
    function run() {
      var n = 0, hide = bar.querySelector('[data-hide-done]'), q = bar.querySelector('[data-q]');
      var text = q ? q.value.trim().toLowerCase() : '';
      rows.forEach(function (r) {
        var ok = true;
        all('select', bar).forEach(function (s) {
          var v = s.value, k;
          if ((k = s.getAttribute('data-f')) && v && r.getAttribute('data-f-' + k) !== v) ok = false;
          if ((k = s.getAttribute('data-has')) && v && (r.getAttribute('data-f-' + k) || '').indexOf(v) < 0) ok = false;
          if ((k = s.getAttribute('data-min')) && +r.getAttribute('data-min-' + k) < +v) ok = false;
          if ((k = s.getAttribute('data-max')) && +r.getAttribute('data-max-' + k) > +v) ok = false;
        });
        if (hide && hide.checked && ticks[r.getAttribute('data-key')]) ok = false;
        if (text && r.textContent.toLowerCase().indexOf(text) < 0) ok = false;
        r.hidden = !ok;
        if (ok) n++;
      });
      if (count) count.textContent = n + ' of ' + rows.length;
    }
    bar.addEventListener('input', run);
    bar.addEventListener('change', run);
    all('.tick', t).forEach(function (c) {
      var r = c.closest('tr'), k = r.getAttribute('data-key');
      c.checked = !!ticks[k];
      r.classList.toggle('done', c.checked);
      c.addEventListener('change', function () {
        if (c.checked) ticks[k] = 1; else delete ticks[k];
        r.classList.toggle('done', c.checked);
        save(); run();
      });
    });
    run();
  });

  // ---- crafting: click what you have
  var chips = document.getElementById('have-chips'), ct = document.getElementById('ct');
  if (chips && ct) {
    var body = ct.tBodies[0], order = all('tr', body), have = {};
    var apply = function () {
      var any = Object.keys(have).length > 0;
      var scored = order.map(function (r, i) {
        var need = r.getAttribute('data-in').split(' ');
        var got = need.filter(function (x) { return have[x]; }).length;
        r.classList.toggle('can', any && got === need.length);
        r.classList.toggle('part', any && got > 0 && got < need.length);
        return { r: r, i: i, s: any ? got / need.length : 0 };
      });
      scored.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
      scored.forEach(function (x) { body.appendChild(x.r); });
    };
    chips.addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      var k = b.getAttribute('data-i');
      if (have[k]) delete have[k]; else have[k] = 1;
      b.setAttribute('aria-pressed', have[k] ? 'true' : 'false');
      apply();
    });
    var clear = document.querySelector('[data-clear]');
    if (clear) clear.addEventListener('click', function () {
      have = {};
      all('.chip', chips).forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      apply();
    });
  }

  // ---- gun comparison
  var box = document.getElementById('cmpg');
  if (box) {
    var guns = JSON.parse(document.getElementById('guns').textContent), out = box.querySelector('.cmpg-out'), sels = all('select', box);
    var want = (location.hash.match(/^#g=([\d,]+)$/) || [])[1];
    want = want ? want.split(',') : [];
    sels.forEach(function (s, i) {
      s.value = guns[want[i]] ? want[i] : s.getAttribute('data-start');
      s.addEventListener('change', function () { history.replaceState(null, '', '#g=' + sels.map(function (x) { return x.value; }).join(',')); draw(); });
    });
    // label, key, unit, better: 1 = higher, -1 = lower, 0 = no better
    var F = [['Class', 'c', '', 0], ['Caliber', 'k', '', 0], ['Action', 'a', '', 0], ['Fire rate', 'r', ' rpm', 1], ['Ergonomics', 'e', '', 1],
      ['Vertical recoil', 'v', '', -1], ['Horizontal recoil', 'h', '', -1], ['Accuracy', 'm', ' MOA', -1], ['Weight', 'w', ' kg', -1],
      ['Muzzle velocity', 's', ' m/s', 1], ['Biggest magazine', 'g', ' rounds', 1], ['First sold by', 'b', '', 0]];
    var el = function (tag, cls, text) { var x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
    var draw = function () {
      var pick = sels.map(function (s) { return guns[+s.value]; }), t = el('table', 'wt cmpt'), hr = el('tr');
      hr.appendChild(el('th'));
      pick.forEach(function (g) {
        var th = el('th'), a = el('a', '', g.n);
        a.href = root + g.u;
        if (g.i) {
          var im = el('img');
          im.src = root + '../img/items/' + g.i[0] + '.webp'; im.width = g.i[1]; im.height = g.i[2]; im.alt = g.n;
          th.appendChild(im);
        }
        th.appendChild(a); hr.appendChild(th);
      });
      var hd = el('thead'); hd.appendChild(hr); t.appendChild(hd);
      var tb = el('tbody');
      F.forEach(function (f) {
        var tr = el('tr'), vals = pick.map(function (g) { return g[f[1]]; });
        var nums = vals.filter(function (v) { return typeof v === 'number'; }), max = Math.max.apply(null, nums.concat(0));
        var best = f[3] && nums.length > 1 ? (f[3] > 0 ? max : Math.min.apply(null, nums)) : null;
        if (best !== null && nums.every(function (v) { return v === best; })) best = null;
        tr.appendChild(el('th', '', f[0]));
        vals.forEach(function (v) {
          var td = el('td'), has = v !== null && v !== undefined;
          td.appendChild(el('span', 'bv', has ? v + f[2] : '-'));
          if (has && v === best) { td.className = 'best'; td.appendChild(el('small', '', ' best')); }
          if (f[3] && has && max > 0) { var i = el('i', 'bar'), b = el('b'); b.style.width = Math.max(0, 100 * v / max) + '%'; i.appendChild(b); td.appendChild(i); }
          tr.appendChild(td);
        });
        tb.appendChild(tr);
      });
      t.appendChild(tb); out.textContent = '';
      var w = el('div', 'tablewrap'); w.appendChild(t); out.appendChild(w);
    };
    draw();
  }
})();
