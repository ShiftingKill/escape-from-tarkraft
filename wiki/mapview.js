/* Tarkraft Wiki interactive map viewer.
   Shows a tile pyramid rendered from the game's world files (maps/tools/render3d.py) and covers everything
   outside the play area with drifting fog, drawn live by a WebGL shader. No markers, no external libraries.
   Markup: <div class="mapview" data-tiles="../img/maps/tiles/<key>/" data-name="Map name"></div> */
(function () {
  'use strict';
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }

  var FOG_VS = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  var FOG_FS = [
    'precision highp float;',
    'uniform vec2 res; uniform float scl; uniform vec3 view;',      // view: tx, ty (css px), k (css px per map px)
    'uniform vec4 proj; uniform vec4 proj2;',                        // cp sp st ct | umin vmin s groundY*vex
    'uniform vec4 play; uniform float pad; uniform float feat; uniform float t;',
    'float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }',
    'float n(vec2 q){ vec2 i = floor(q), f = fract(q); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y); }',
    'float fbm(vec2 q){ float a = 0.5, s = 0.0; for (int k = 0; k < 5; k++){ s += a * n(q); q = q * 2.02 + vec2(11.3, 7.7); a *= 0.5; } return s; }',
    'void main(){',
    '  vec2 css = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y) / scl;',
    '  vec2 m = (css - view.xy) / view.z;',                           // map pixels at full zoom
    '  float u = proj2.x + m.x / proj2.z, v = proj2.y + m.y / proj2.z;',
    '  float w = (v + proj2.w * proj.w) / proj.z;',
    '  vec2 xz = vec2(u * proj.x - w * proj.y, u * proj.y + w * proj.x);',
    '  float d = min(min(xz.x - play.x, play.y - xz.x), min(xz.y - play.z, play.w - xz.y));',
    '  vec2 q = xz / feat;',
    '  vec2 drift = vec2(t * 0.020, t * 0.008);',
    '  vec2 warp = vec2(fbm(q * 0.7 + drift), fbm(q * 0.7 - drift + 5.2));',
    '  float c = fbm(q + warp * 1.6 + drift * 1.5);',
    '  float edge = d + (c - 0.5) * pad * 1.1;',          // d > 0 inside the play area, in blocks
    '  float mask = 1.0 - smoothstep(-pad * 0.95, pad * 0.12, edge);',
    '  float dens = clamp(mask * (0.75 + c * 0.6), 0.0, 1.0);',
    '  float lit = clamp(0.5 + (c - fbm(q + warp * 1.6 + drift * 1.5 + vec2(0.06, 0.09))) * 3.0, 0.0, 1.0);',
    '  vec3 dark = vec3(0.085, 0.082, 0.072), light = vec3(0.44, 0.43, 0.39);',
    '  vec3 col = mix(dark, light, clamp(c * 0.85 + lit * 0.35 - 0.12, 0.0, 1.0));',
    '  gl_FragColor = vec4(col * dens, dens);',
    '}'].join('\n');

  function Fog(canvas) {
    var gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var pr = gl.createProgram();
    try {
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, FOG_VS));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FOG_FS));
    } catch (e) { return null; }
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
    gl.useProgram(pr);
    var b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = {};
    ['res', 'scl', 'view', 'proj', 'proj2', 'play', 'pad', 'feat', 't'].forEach(function (k) { U[k] = gl.getUniformLocation(pr, k); });
    return {
      draw: function (w, h, scl, view, meta, time) {
        var P = meta.proj;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform2f(U.res, canvas.width, canvas.height);
        gl.uniform1f(U.scl, scl);
        gl.uniform3f(U.view, view.tx, view.ty, view.k);
        gl.uniform4f(U.proj, P.cp, P.sp, P.st, P.ct);
        gl.uniform4f(U.proj2, P.umin, P.vmin, meta.ppb, meta.groundY * P.vex);
        gl.uniform4f(U.play, meta.play[0], meta.play[1], meta.play[2], meta.play[3]);
        gl.uniform1f(U.pad, meta.padFog);
        gl.uniform1f(U.feat, meta.feature);
        gl.uniform1f(U.t, time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  function niceMeters(target) {
    var opts = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000];
    for (var i = 0; i < opts.length; i++) if (opts[i] >= target) return opts[i];
    return opts[opts.length - 1];
  }

  function Viewer(root) {
    var base = root.getAttribute('data-tiles');
    var name = root.getAttribute('data-name') || 'Map';
    var still = root.querySelector('img');
    var self = this;
    fetch(base + 'meta.json').then(function (r) { return r.json(); }).then(function (meta) {
      self.init(root, base, name, meta, still);
    }).catch(function () { root.classList.add('mapview-failed'); });
  }

  Viewer.prototype.init = function (root, base, name, meta, still) {
    var Z = meta.z, TS = meta.ts;
    var have = {};
    Object.keys(meta.tiles).forEach(function (z) {
      var s = {};
      meta.tiles[z].forEach(function (k) { s[k] = 1; });
      have[z] = s;
    });
    var span = Math.min(meta.play[1] - meta.play[0], meta.play[3] - meta.play[2]);
    meta.padFog = Math.max(meta.fade ? meta.play[0] - meta.fade[0] : 30, span * 0.02);
    meta.feature = Math.max(28, span / 14);
    meta.groundY = (meta.proj.ylo + meta.proj.yhi) / 2 * 0.35 + meta.proj.ylo * 0.65;

    root.innerHTML = '';
    root.classList.add('mapview-on');
    root.tabIndex = 0;
    root.setAttribute('role', 'application');
    root.setAttribute('aria-label', name + ' map. Drag to move, scroll or use plus and minus to zoom.');
    var stage = el('div', 'mv-stage', root);
    var layer = el('div', 'mv-layer', stage);
    var canvas = el('canvas', 'mv-fog', stage);
    var fog = null;
    try { fog = Fog(canvas); } catch (e) { fog = null; }
    if (!fog) { canvas.remove(); root.classList.add('mv-nofog'); }

    var ui = el('div', 'mv-ui', root);
    var title = el('div', 'mv-title', ui);
    title.textContent = name;
    var compass = el('div', 'mv-compass', ui);
    compass.innerHTML = '<svg viewBox="-22 -22 44 44" width="60" height="60" role="img" aria-label="North points to the top left">' +
      '<circle r="17" fill="rgba(20,19,15,.72)" stroke="#4a463c" stroke-width="1"/>' +
      '<g transform="rotate(-45)"><path d="M0,-14 L4.5,2 L0,0 L-4.5,2 Z" fill="#e0a526"/><path d="M0,14 L4.5,-2 L0,0 L-4.5,-2 Z" fill="#8a8373"/></g>' +
      '<text x="-14.5" y="-11" font-size="8" font-weight="700" fill="#e0a526" text-anchor="middle" dominant-baseline="middle" ' +
      'font-family="Bahnschrift,Segoe UI,sans-serif">N</text></svg>';
    var scale = el('div', 'mv-scale', ui);
    var bar = el('i', null, scale);
    var lab = el('span', null, scale);
    var btns = el('div', 'mv-btns', ui);
    function button(txt, label, fn) {
      var b = el('button', null, btns);
      b.type = 'button';
      b.innerHTML = txt;
      b.title = label;
      b.setAttribute('aria-label', label);
      b.addEventListener('click', function (e) { e.stopPropagation(); fn(); });
      return b;
    }
    button('+', 'Zoom in', function () { zoomAt(view.w / 2, view.h / 2, 2); });
    button('&minus;', 'Zoom out', function () { zoomAt(view.w / 2, view.h / 2, 0.5); });
    button('&#8634;', 'Show the whole map', function () { fit(); });
    var fsb = button('&#x26F6;', 'Full screen', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (root.requestFullscreen) root.requestFullscreen();
    });
    if (!root.requestFullscreen) fsb.remove();
    var hint = el('div', 'mv-hint', root);
    hint.textContent = 'Drag to move · scroll or pinch to zoom';

    var view = { tx: 0, ty: 0, k: 1, w: 1, h: 1, kmin: 0.01, kmax: 2 };
    var tiles = {};

    function fit() {
      var m = 0.92;
      view.k = Math.min(view.w * m / meta.w, view.h * m / meta.h);
      view.kmin = view.k * 0.6;
      view.tx = (view.w - meta.w * view.k) / 2;
      view.ty = (view.h - meta.h * view.k) / 2;
      draw();
    }
    function clamp() {
      view.k = Math.max(view.kmin, Math.min(view.kmax, view.k));
      var mw = meta.w * view.k, mh = meta.h * view.k;
      view.tx = Math.min(view.w * 0.8, Math.max(view.w * 0.2 - mw, view.tx));
      view.ty = Math.min(view.h * 0.8, Math.max(view.h * 0.2 - mh, view.ty));
    }
    function zoomAt(cx, cy, f) {
      var k0 = view.k;
      view.k = Math.max(view.kmin, Math.min(view.kmax, view.k * f));
      var r = view.k / k0;
      view.tx = cx - (cx - view.tx) * r;
      view.ty = cy - (cy - view.ty) * r;
      draw();
    }

    function want(z, out) {
      var size = TS * Math.pow(2, Z - z);
      var x0 = Math.max(0, Math.floor(-view.tx / view.k / size)), x1 = Math.floor((view.w - view.tx) / view.k / size);
      var y0 = Math.max(0, Math.floor(-view.ty / view.k / size)), y1 = Math.floor((view.h - view.ty) / view.k / size);
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
        var key = x + '_' + y;
        if (have[z][key]) out[z + '/' + key] = [z, x, y, size];
      }
    }
    var baseZ = 0;
    while (baseZ < Z && TS * Math.pow(2, baseZ) < 900) baseZ++;
    baseZ = Math.max(0, baseZ - 1);

    function draw() {
      clamp();
      layer.style.transform = 'translate(' + view.tx + 'px,' + view.ty + 'px) scale(' + view.k + ')';
      var dpr = window.devicePixelRatio || 1;
      var z = Math.max(0, Math.min(Z, Z + Math.ceil(Math.log(view.k * dpr) / Math.LN2 - 0.25)));
      var need = {};
      want(Math.min(baseZ, z), need);
      if (z > baseZ) want(z, need);
      Object.keys(need).forEach(function (id) {
        if (tiles[id]) return;
        var t = need[id];
        var img = el('img', 'mv-t z' + t[0]);
        img.alt = '';
        img.decoding = 'async';
        img.draggable = false;
        img.style.left = t[1] * t[3] + 'px';
        img.style.top = t[2] * t[3] + 'px';
        img.style.width = img.style.height = (t[3] + (t[0] === Z ? 0 : 0.5)) + 'px';
        img.style.zIndex = t[0];
        img.onload = function () { img.classList.add('ok'); };
        img.src = base + t[0] + '/' + t[1] + '_' + t[2] + '.webp';
        layer.appendChild(img);
        tiles[id] = img;
      });
      Object.keys(tiles).forEach(function (id) {
        if (!need[id]) { tiles[id].remove(); delete tiles[id]; }
      });
      // scale bar: screen x is a world axis, 1 block = 1 m
      var pxPerM = meta.ppb * view.k;
      var mtrs = niceMeters(110 / pxPerM);
      bar.style.width = Math.round(mtrs * pxPerM) + 'px';
      lab.textContent = mtrs >= 1000 ? (mtrs / 1000) + ' km' : mtrs + ' m';
      fogDraw();
    }

    var t0 = performance.now(), fogScale = 0.5, visible = true, raf = 0, lastFog = 0;
    function size() {
      var r = stage.getBoundingClientRect();
      var first = view.w === 1;
      view.w = Math.max(1, r.width);
      view.h = Math.max(1, r.height);
      if (fog) {
        canvas.width = Math.round(view.w * fogScale);
        canvas.height = Math.round(view.h * fogScale);
      }
      if (first) fit(); else draw();
    }
    function fogDraw() {
      if (!fog) return;
      fog.draw(view.w, view.h, fogScale, view, meta, REDUCED ? 0 : (performance.now() - t0) / 1000);
    }
    function loop(ts) {
      raf = 0;
      if (!visible || REDUCED || !fog) return;
      if (ts - lastFog > 45) { lastFog = ts; fogDraw(); }
      raf = requestAnimationFrame(loop);
    }
    function wake() { if (!raf && visible && !REDUCED && fog) raf = requestAnimationFrame(loop); }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (e) { visible = e[0].isIntersecting; wake(); }).observe(root);
    }
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; wake(); });

    // pointer: drag to pan, two fingers to pinch
    var pts = {}, pinch = null, moved = false;
    stage.addEventListener('pointerdown', function (e) {
      stage.setPointerCapture(e.pointerId);
      pts[e.pointerId] = [e.clientX, e.clientY];
      moved = false;
      hint.classList.add('gone');
      root.classList.add('mv-grab');
      if (Object.keys(pts).length === 2) {
        var p = Object.keys(pts).map(function (k) { return pts[k]; });
        pinch = { d: Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) };
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      var prev = pts[e.pointerId];
      pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2 && pinch) {
        var a = pts[ids[0]], b = pts[ids[1]];
        var d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        var r = stage.getBoundingClientRect();
        zoomAt((a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, d / pinch.d);
        pinch.d = d;
      } else if (ids.length === 1) {
        view.tx += e.clientX - prev[0];
        view.ty += e.clientY - prev[1];
        if (Math.abs(e.clientX - prev[0]) + Math.abs(e.clientY - prev[1]) > 0) moved = true;
        draw();
      }
    });
    function up(e) {
      delete pts[e.pointerId];
      if (Object.keys(pts).length < 2) pinch = null;
      if (!Object.keys(pts).length) root.classList.remove('mv-grab');
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      hint.classList.add('gone');
      var r = stage.getBoundingClientRect();
      var dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.pow(2, -dy / 300));
    }, { passive: false });
    stage.addEventListener('dblclick', function (e) {
      var r = stage.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, e.shiftKey ? 0.5 : 2);
    });
    root.addEventListener('keydown', function (e) {
      var s = 80, used = true;
      if (e.key === '+' || e.key === '=') zoomAt(view.w / 2, view.h / 2, 1.5);
      else if (e.key === '-' || e.key === '_') zoomAt(view.w / 2, view.h / 2, 1 / 1.5);
      else if (e.key === 'ArrowLeft') { view.tx += s; draw(); }
      else if (e.key === 'ArrowRight') { view.tx -= s; draw(); }
      else if (e.key === 'ArrowUp') { view.ty += s; draw(); }
      else if (e.key === 'ArrowDown') { view.ty -= s; draw(); }
      else if (e.key === '0') fit();
      else used = false;
      if (used) e.preventDefault();
    });
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(stage);
    else window.addEventListener('resize', size);
    size();
    wake();
  };

  function start() {
    var list = document.querySelectorAll('.mapview[data-tiles]');
    for (var i = 0; i < list.length; i++) new Viewer(list[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
