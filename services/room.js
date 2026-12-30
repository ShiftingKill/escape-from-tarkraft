// The room behind the services pages: the hideout desk with its three screens, blurred, moving with the mouse.
// One picture plus a depth map: each spot shifts by how near it is. The Tarkraft app scrolls on the right screen and Snake
// plays itself on the middle one. Without WebGL 2, on a slow graphics card or with data saver the still picture in
// services.css stays; with "less motion" the room is drawn once and does not move.
(function () {
  var room = document.querySelector('.room');
  if (!room) return;
  var base = document.currentScript.src.replace(/[^\/]*$/, 'media/');
  var calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  var root = document.documentElement, down = 0;
  function scrolled() { down = Math.min(1, scrollY / (innerHeight * .75)); root.style.setProperty('--down', document.querySelector('.hero') ? down.toFixed(3) : 1); wake(); }
  var wake = function () {};
  addEventListener('scroll', scrolled, { passive: true });
  scrolled();
  if (navigator.connection && navigator.connection.saveData) return;

  var cv = document.createElement('canvas');
  var gl = cv.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) return;

  // Corners of the two screens in the 1920 x 1080 picture: top left, top right, bottom right, bottom left.
  var SNAKE = [722, 459, 1184, 461, 1179, 717, 728, 712], APP = [1212, 243, 1715, 235, 1688, 517, 1207, 499];

  // The 3x3 matrix that takes a spot of the picture to a spot (0..1) on the screen with these corners.
  function onto(q) {
    var p = q.map(function (v, i) { return v / (i % 2 ? 1080 : 1920); });
    var x0 = p[0], y0 = p[1], x1 = p[2], y1 = p[3], x2 = p[4], y2 = p[5], x3 = p[6], y3 = p[7];
    var dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    var k = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / k, h = (dx1 * sy - sx * dy1) / k;
    var a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
    return new Float32Array([e - f * h, f * g - d, d * h - e * g, c * h - b, a - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d]);
  }

  var VS = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
  var FS = '#version 300 es\nprecision highp float;out vec4 o;' +
    'uniform sampler2D desk,depth,app,snake;uniform vec2 size,move,focus;uniform float t,down;uniform mat3 toApp,toSnake;' +
    'const float PIC=1.77778;' +
    'vec3 at(vec2 p,float l){' +
    ' vec3 c=textureLod(desk,p,l).rgb;' +
    ' vec3 q=toApp*vec3(p,1.);vec2 s=q.xy/q.z;' +
    ' if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.){' +
    '  float n=t/7.;float roll=(floor(n)+smoothstep(.62,1.,fract(n)))*.1606;' +          // one post up every seven seconds
    '  if(s.x>.215&&s.x<.95&&s.y>.296)s.y=.296+mod(s.y-.296+roll,.4818);' +
    '  c=textureLod(app,s,l+.75).rgb*1.25+vec3(.012,.013,.014);}' +
    ' q=toSnake*vec3(p,1.);s=q.xy/q.z;' +
    ' if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.)c=textureLod(snake,s,l+.1).rgb;' +
    ' return c;}' +
    'float rnd(float n){return fract(sin(n*91.345)*47453.5453);}' +
    'void main(){' +
    ' vec2 f=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size;float shape=size.x/size.y;' +
    ' vec2 fit=shape>PIC?vec2(1.,PIC/shape):vec2(shape/PIC,1.);' +
    ' vec2 room=(1.-fit*.93)*.5;vec2 mid=clamp(focus,fit*.465+.03,1.-fit*.465-.03);' +
    ' vec2 p=(f-.5)*fit*.93+mid;' +
    ' vec2 sh=move*vec2(.034,.03);float d=texture(depth,p).r;' +
    ' for(int i=0;i<4;i++)d=mix(d,texture(depth,p+sh*(d-.42)).r,.7);' +
    ' vec2 u=p+sh*(d-.42);' +
    ' float r=mix(.0062,.0030,smoothstep(.2,.8,d))+down*.0085;float l=log2(max(r*1600./2.6,1.));' +
    ' vec3 c=vec3(0.);float w=0.;' +
    ' for(int i=0;i<18;i++){float k=float(i)+.5;float a=k*2.39996;vec2 g=vec2(cos(a),sin(a))*sqrt(k/18.)*r*vec2(1.,PIC);' +
    '  vec3 s=at(u+g,l);float h=1.+2.5*dot(s*s,vec3(.33));c+=s*h;w+=h;}' +
    ' c/=w;' +
    ' float fl=.5+.5*sin(t*1.7+sin(t*3.1)*1.3);' +                                          // the bulbs breathe a little
    ' vec2 b=(u-vec2(.932,.262))*vec2(PIC,1.);c+=vec3(1.,.56,.22)*exp(-dot(b,b)*38.)*(.46+.07*fl);' +
    ' b=(u-vec2(.72,.075))*vec2(PIC,1.);c+=vec3(1.,.56,.22)*exp(-dot(b,b)*60.)*(.24+.04*fl);' +
    ' c*=.97+.03*fl;' +
    ' for(int i=0;i<16;i++){float n=float(i)+1.;float z=.5+rnd(n)*1.1;' +                   // dust in the lamp light
    '  vec2 m=vec2(rnd(n+20.)+sin(t*.11*z+n)*.05,fract(rnd(n+40.)-t*.0075*z))+move*.03*z;' +
    '  vec2 e=(f-m)*vec2(shape,1.);float q=.0035*z+.0018*sin(t*.6+n);' +
    '  c+=vec3(1.,.72,.42)*smoothstep(q*1.5,q*.5,length(e))*.34*(.5+.5*sin(t*.35*z+n*2.))*(1.-down*.6);}' +
    ' o=vec4(c+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/200.,1.);}';

  function part(type, text) { var s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; }
  var prog = gl.createProgram();
  gl.attachShader(prog, part(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, part(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('room:', gl.getProgramInfoLog(prog), gl.getShaderInfoLog(gl.getAttachedShaders(prog)[1])); return; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  var spot = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(spot);
  gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
  var U = {};
  ['desk', 'depth', 'app', 'snake', 'size', 'move', 'focus', 't', 'down', 'toApp', 'toSnake'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
  gl.uniformMatrix3fv(U.toApp, false, onto(APP));
  gl.uniformMatrix3fv(U.toSnake, false, onto(SNAKE));

  function fill(unit, from) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  function texture(unit, name) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.uniform1i(U[name], unit);
  }
  ['desk', 'depth', 'app', 'snake'].forEach(function (n, i) { texture(i, n); });

  // ---- Snake: goes for the food, but only over a field from which it still has room ----
  var W = 24, H = 14, body, way, food, sc = document.createElement('canvas'), g2 = sc.getContext('2d');
  sc.width = 512; sc.height = 284;
  function taken(x, y) { return x < 0 || y < 0 || x >= W || y >= H || body.some(function (b) { return b[0] === x && b[1] === y; }); }
  function feed() { do { food = [Math.random() * W | 0, Math.random() * H | 0]; } while (taken(food[0], food[1])); }
  function start() { body = [[8, 7], [7, 7], [6, 7], [5, 7]]; way = [1, 0]; feed(); }
  function space(x, y) {
    var seen = {}, list = [[x, y]], n = 0;
    while (list.length && n < body.length + 6) {
      var c = list.pop(), k = c[0] + '_' + c[1];
      if (seen[k] || taken(c[0], c[1])) continue;
      seen[k] = 1; n++;
      list.push([c[0] + 1, c[1]], [c[0] - 1, c[1]], [c[0], c[1] + 1], [c[0], c[1] - 1]);
    }
    return n;
  }
  function step() {
    var h = body[0], best = null, top = -1e9;
    [way, [way[1], way[0]], [-way[1], -way[0]]].forEach(function (d, i) {
      var x = h[0] + d[0], y = h[1] + d[1];
      if (taken(x, y)) return;
      var v = Math.min(space(x, y), body.length + 5) * 50 - Math.abs(food[0] - x) - Math.abs(food[1] - y) + (i ? 0 : .5);
      if (v > top) { top = v; best = d; }
    });
    if (!best || body.length > 60) { start(); return; }
    way = best;
    var n = [h[0] + way[0], h[1] + way[1]];
    body.unshift(n);
    if (n[0] === food[0] && n[1] === food[1]) feed(); else body.pop();
  }
  function paint() {
    var s = 15, ox = 76, oy = 34;
    g2.fillStyle = '#080b09'; g2.fillRect(0, 0, 512, 284);
    g2.fillStyle = '#15181a'; g2.fillRect(0, 0, 512, 12); g2.fillRect(0, 268, 512, 16);
    g2.strokeStyle = '#4c6b45'; g2.lineWidth = 2; g2.strokeRect(ox - 2, oy - 2, W * s + 4, H * s + 4);
    body.forEach(function (b, i) { g2.fillStyle = i ? '#9cc46a' : '#dcefa8'; g2.fillRect(ox + b[0] * s + 1, oy + b[1] * s + 1, s - 2, s - 2); });
    g2.fillStyle = '#f0b244'; g2.fillRect(ox + food[0] * s + 2, oy + food[1] * s + 2, s - 4, s - 4);
    fill(3, sc);
  }
  start();

  // ---- drawing ----
  var goal = [0, 0], now = [0, 0], tall = false, small = 1, last = 0, tick = 0, frame = 0, ready = false, touched = 0, slow = 0, count = 0, off = false;
  function fit() {
    var k = Math.min(1, 1280 / innerWidth, 800 / innerHeight) * small;   // it is blurred: more dots would not be seen
    cv.width = Math.max(1, Math.round(innerWidth * k)); cv.height = Math.max(1, Math.round(innerHeight * k));
    gl.viewport(0, 0, cv.width, cv.height);
    tall = innerWidth < innerHeight;
    wake();
  }
  function draw(ms) {
    frame = 0;
    if (!ready || off || document.hidden) return;
    var gap = ms - last, busy = Math.abs(goal[0] - now[0]) + Math.abs(goal[1] - now[1]) > .004;
    if (!calm) frame = requestAnimationFrame(draw);
    if (!calm && gap < (busy ? 12 : 30)) return;
    last = ms;
    // a graphics card that cannot keep up gets fewer dots, then the still picture
    if (!calm && gap < 400) { slow += gap; if (++count === 45) { if (slow / count > 60) { if (small < .5) { off = true; room.classList.remove('live'); return; } small *= .6; fit(); } slow = count = 0; } }
    var f = 1 - Math.exp(-Math.min(gap, 100) / 170), t = calm ? 4 : ms / 1000;
    if (!calm && ms - touched > 3500) { goal[0] = Math.sin(t * .23) * .45; goal[1] = Math.sin(t * .17 + 1) * .3; }   // nobody at the mouse: it drifts
    now[0] += (goal[0] - now[0]) * f; now[1] += (goal[1] - now[1]) * f;
    if (ms - tick > 130 && !calm) { tick = ms; step(); paint(); }
    gl.uniform2f(U.size, cv.width, cv.height);
    gl.uniform2f(U.move, -now[0], -now[1]);
    gl.uniform2f(U.focus, tall ? .5 : .47, .5);
    gl.uniform1f(U.t, t);
    gl.uniform1f(U.down, document.querySelector('.hero') ? down : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    room.classList.add('live');
  }
  wake = function () { if (ready && !frame && !off) frame = requestAnimationFrame(draw); };
  addEventListener('pointermove', function (e) {
    if (calm || e.pointerType === 'touch') return;
    touched = performance.now();
    goal[0] = e.clientX / innerWidth * 2 - 1; goal[1] = e.clientY / innerHeight * 2 - 1;
  }, { passive: true });
  addEventListener('resize', fit);
  document.addEventListener('visibilitychange', wake);
  cv.addEventListener('webglcontextlost', function () { off = true; room.classList.remove('live'); });

  Promise.all(['desk.webp', 'desk-depth.png', 'feed.webp'].map(function (n) {
    return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = no; i.src = base + n; });
  })).then(function (pics) {
    pics.forEach(function (p, i) { fill(i, p); });
    for (var i = 0; i < 40; i++) step();
    paint();
    room.appendChild(cv);
    ready = true;
    fit();
  }, function () {});
})();

// The film cards: the loop runs while the card is in view (with a mouse: also nothing to click first). No sound in the files.
(function () {
  var cards = document.querySelectorAll('.film[data-loop]');
  if (!cards.length || !window.IntersectionObserver || matchMedia('(prefers-reduced-motion:reduce)').matches || (navigator.connection && navigator.connection.saveData)) return;
  var eye = new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      var a = e.target, v = a.querySelector('video');
      if (e.isIntersecting) {
        if (!v) {
          v = document.createElement('video');
          v.muted = v.loop = v.playsInline = true; v.setAttribute('aria-hidden', 'true');
          v.src = a.getAttribute('data-loop');
          v.addEventListener('playing', function () { a.classList.add('on'); });
          a.insertBefore(v, a.querySelector('b'));
        }
        v.play().catch(function () {});
      } else if (v) v.pause();
    });
  }, { threshold: .35 });
  cards.forEach(function (c) { eye.observe(c); });
})();
