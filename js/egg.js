// Easter eggs: a small pixel sprite hidden on one page of the site. Clicking it shows a redeem
// code that players type in game (/redeem <code>, or the code box on the STORE screen).
//
// The game server's RedeemCodes (MiniCraftServer Store/RedeemCodes.java) gives the reward and
// lets each player use a code once, so it does not matter that the code ships in this file.
// It is scrambled only so a plain-text search of the page does not turn it up.
// Before an egg goes live, create its code on the server, e.g.
//   /redeem create <CODE> 50 0 17      (50 TarkCoins, no use cap, 17 days)
// Never write a live code in plain text in this file.
//
// To hide a new egg: add an entry to EGGS with its page, the element to hide it in, a new code
// (scramble it with egg.scramble('CODE') in the browser console) and its end time.
// Loaded by index.html and, through wiki.js, by every wiki page. No libraries.
(function () {
  var EGGS = [
    {
      id: 'snowman-2026',
      sprite: 'snowman',
      title: 'You found the snowman!',
      pages: ['/'],                                 // site paths, without .html / index
      target: '#maps .card:nth-child(6) img.shot',  // the "Your hideout" picture
      spot: { left: '24%', bottom: '5%', width: 'max(24px, 6.5%)' }, // on the floor left of the desk
      code: [85, 64, 37, 82, 58, 78, 67, 68, 88, 69, 81],
      coins: 50,
      until: 'January 2',
      ends: '2027-01-03T08:00:00Z'                  // end of January 2, Pacific time
    }
  ];

  var SPRITES = {
    snowman: {
      w: 24,
      pal: { W: '#f3f6fb', S: '#c3cfdf', K: '#1b1a17', O: '#ef8a2f', o: '#c4621b', R: '#d6452f', r: '#9e2f20',
             H: '#ffffff', h: '#dfe6ef', G: '#e0a526', B: '#6b4a2b' },
      rows: [
        '.................HHH....',
        '.............rRRRHHH....',
        '...........rRRRr........',
        '..........rRRRRr........',
        '.........rRRRRRr........',
        '........rRRRRRRr........',
        '......HHHHHHHHHHHH......',
        '......hHHHHHHHHHHh......',
        '........WWWWWWWS........',
        '.......WWWWWWWWWS.......',
        '.......WWKWWWWKWS.......',
        '.......WWKWWWWKWS.......',
        '.......WWWWWOOOOOoo.....',
        '.......WWKWWWWKWS.......',
        '.......WWWKKKKWWS.......',
        '........WWWWWWSS........',
        '.B....RRRRRRRRRRRR....B.',
        'BB....rRGRRGRRGRRr....BB',
        '..B....WWWWWWWRrS....B..',
        '...B..WWWWWWWWRrWS..B...',
        '....BWWWWWWKWWRrWWSB....',
        '.....WWWWWWWWWGGWWS.....',
        '.....WWWWWWKWWWWWWS.....',
        '......WWWWWWWWWWWS......',
        '.......WWWWWWWWWS.......',
        '.....WWWWWWWWWWWWWS.....',
        '....WWWWWWWKWWWWWWWS....',
        '....WWWWWWWWWWWWWWWS....',
        '....WWWWWWWWWWWWWWWS....',
        '.....WWWWWWWWWWWWWS.....',
        '......SSSSSSSSSSSS......'
      ]
    }
  };

  function unscramble(a) { var s = ''; for (var i = a.length - 1; i >= 0; i--) s += String.fromCharCode(a[i] ^ 23); return s; }
  function scramble(s) { var a = []; for (var i = s.length - 1; i >= 0; i--) a.push(s.charCodeAt(i) ^ 23); return JSON.stringify(a); }
  window.egg = { scramble: scramble };

  function path(p) {
    p = p.replace(/\.html$/, '').replace(/\/index$/, '/');
    return p.length > 1 ? p.replace(/\/$/, '') : '/';
  }

  function svg(name) {
    var sp = SPRITES[name], out = '';
    for (var y = 0; y < sp.rows.length; y++) {
      var row = sp.rows[y];
      for (var x = 0; x < row.length;) {
        var c = row.charAt(x), x2 = x;
        if (c === '.') { x++; continue; }
        while (row.charAt(x2 + 1) === c) x2++;
        out += '<rect x="' + x + '" y="' + y + '" width="' + (x2 - x + 1) + '" height="1" fill="' + sp.pal[c] + '"/>';
        x = x2 + 1;
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + sp.w + ' ' + sp.rows.length +
      '" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' + out + '</svg>';
  }

  var CSS =
    '.egg-host{position:relative;display:block}' +
    '.egg{position:absolute;padding:0;margin:0;border:0;background:none;cursor:pointer;line-height:0;' +
      'filter:brightness(.88) drop-shadow(0 2px 2px rgba(0,0,0,.55));transform-origin:50% 100%;' +
      'animation:egg-wobble 7s ease-in-out 3s infinite;transition:transform .15s,filter .15s}' +
    '.egg svg{display:block;width:100%;height:auto}' +
    '.egg::after{content:"";position:absolute;inset:-10px}' +  // bigger tap area on phones

    '.egg:hover,.egg:focus-visible{transform:scale(1.18);filter:brightness(1) drop-shadow(0 0 6px rgba(255,255,255,.7));animation:none}' +
    '.egg:focus-visible{outline:2px solid #e0a526;outline-offset:3px}' +
    '@keyframes egg-wobble{0%,88%,100%{transform:rotate(0)}91%{transform:rotate(-7deg)}94%{transform:rotate(6deg)}97%{transform:rotate(-3deg)}}' +
    '.egg-flake{position:fixed;z-index:1001;width:6px;height:6px;background:#fff;pointer-events:none;' +
      'transition:transform .9s cubic-bezier(.15,.6,.3,1),opacity .9s ease-in}' +
    '.egg-modal{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'background:rgba(8,8,6,.72);opacity:0;transition:opacity .2s}' +
    '.egg-modal.on{opacity:1}' +
    '.egg-box{position:relative;max-width:420px;width:100%;box-sizing:border-box;padding:26px 24px 20px;text-align:center;' +
      'background:#1d1b16;color:#ece6da;border:1px solid #34302a;border-radius:12px;box-shadow:0 18px 60px rgba(0,0,0,.6);' +
      'font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
    '.egg-box .egg-pic{width:64px;margin:0 auto 8px}' +
    '.egg-box .egg-pic svg{display:block;width:100%;height:auto}' +
    '.egg-box h2{margin:0 0 6px;font-size:22px;color:#fff}' +
    '.egg-box p{margin:8px 0;color:#a8a093}' +
    '.egg-box p b{color:#ece6da}' +
    '.egg-box a{color:#e0a526}' +
    '.egg-box code{font-family:ui-monospace,Consolas,monospace;color:#ece6da}' +
    '.egg-code{display:flex;gap:8px;align-items:center;justify-content:center;margin:12px 0}' +
    '.egg-code code{font-size:24px;letter-spacing:2px;padding:6px 14px;background:#14130f;border:1px dashed #e0a526;border-radius:8px;user-select:all}' +
    '.egg-btn{font:inherit;font-weight:600;cursor:pointer;padding:9px 14px;border:0;border-radius:8px;background:#e0a526;color:#14130f}' +
    '.egg-btn:hover{filter:brightness(1.1)}' +
    '.egg-x{position:absolute;top:8px;right:10px;width:32px;height:32px;padding:0;font-size:24px;line-height:32px;cursor:pointer;' +
      'border:0;background:none;color:#a8a093}' +
    '.egg-x:hover{color:#fff}' +
    '@media (prefers-reduced-motion:reduce){.egg{animation:none}.egg-modal{transition:none}}';

  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function burst(x, y) {
    if (still) return;
    for (var i = 0; i < 26; i++) {
      var f = document.createElement('div'), a = Math.random() * Math.PI * 2, d = 50 + Math.random() * 110, s = 3 + Math.random() * 6;
      f.className = 'egg-flake';
      f.style.left = (x - s / 2) + 'px'; f.style.top = (y - s / 2) + 'px'; f.style.width = f.style.height = s + 'px';
      document.body.appendChild(f);
      (function (f, dx, dy) {
        requestAnimationFrame(function () { requestAnimationFrame(function () {
          f.style.transform = 'translate(' + dx + 'px,' + dy + 'px) rotate(' + (Math.random() * 180) + 'deg)';
          f.style.opacity = '0';
        }); });
        setTimeout(function () { if (f.parentNode) f.parentNode.removeChild(f); }, 1000);
      })(f, Math.cos(a) * d, Math.sin(a) * d + 30);
    }
  }

  function open(egg) {
    var code = unscramble(egg.code), last = document.activeElement;
    var m = document.createElement('div');
    m.className = 'egg-modal';
    m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-labelledby', 'egg-title');
    m.innerHTML =
      '<div class="egg-box">' +
        '<button class="egg-x" type="button" aria-label="Close">&times;</button>' +
        '<div class="egg-pic">' + svg(egg.sprite) + '</div>' +
        '<h2 id="egg-title">' + egg.title + '</h2>' +
        '<p>Here is a code for <b>' + egg.coins + ' TarkCoins</b>:</p>' +
        '<div class="egg-code"><code>' + code + '</code><button class="egg-btn" type="button">Copy</button></div>' +
        '<p>In game, type <code>/redeem ' + code + '</code> in chat, or enter it in the code box on the STORE screen. ' +
          'One use per player, until ' + egg.until + '.</p>' +
        '<p>Not playing yet? <a href="/#launcher">Get the free launcher</a> and join <code>play.tarkraft.net</code>.</p>' +
      '</div>';
    document.body.appendChild(m);
    requestAnimationFrame(function () { m.classList.add('on'); });
    var copy = m.querySelector('.egg-btn'), x = m.querySelector('.egg-x');
    function close() {
      document.removeEventListener('keydown', key);
      if (m.parentNode) m.parentNode.removeChild(m);
      if (last && last.focus) last.focus();
    }
    function key(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', key);
    x.addEventListener('click', close);
    m.addEventListener('click', function (e) { if (e.target === m || e.target.tagName === 'A') close(); });
    copy.addEventListener('click', function () {
      function done() { copy.textContent = 'Copied!'; setTimeout(function () { copy.textContent = 'Copy'; }, 1600); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(done, function () { select(); });
      } else select();
      function select() {
        var r = document.createRange(); r.selectNodeContents(m.querySelector('.egg-code code'));
        var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        try { if (document.execCommand('copy')) done(); } catch (e) {}
      }
    });
    copy.focus();
    try { localStorage.setItem('egg-found-' + egg.id, '1'); } catch (e) {}
  }

  function place(egg) {
    var t = document.querySelector(egg.target);
    if (!t) return;
    var host = t;
    if (t.tagName === 'IMG') {
      host = document.createElement('div');
      host.className = 'egg-host';
      t.parentNode.insertBefore(host, t);
      host.appendChild(t);
    } else if (getComputedStyle(t).position === 'static') {
      t.style.position = 'relative';
    }
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'egg';
    b.setAttribute('aria-label', 'A hidden ' + egg.sprite + '. Open it');
    b.innerHTML = svg(egg.sprite);
    for (var k in egg.spot) b.style[k] = egg.spot[k];
    b.addEventListener('click', function (e) {
      var r = b.getBoundingClientRect();
      burst(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2);
      open(egg);
    });
    host.appendChild(b);
  }

  function start() {
    var here = path(location.pathname), now = Date.now(), eggs = [];
    for (var i = 0; i < EGGS.length; i++) {
      var e = EGGS[i];
      if (e.ends && now > Date.parse(e.ends)) continue;
      if (e.starts && now < Date.parse(e.starts)) continue;
      for (var j = 0; j < e.pages.length; j++) if (path(e.pages[j]) === here) { eggs.push(e); break; }
    }
    if (!eggs.length) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);
    for (var n = 0; n < eggs.length; n++) place(eggs[n]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
