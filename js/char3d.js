// 3D character viewer for tarkraft.net: the player as the EFT mod draws them (Live), plus a client-only
// customizer with every item (Sim). Nothing here talks to the game or the API except loading the skin.
//
//   <script type="module" src="/js/char3d.js"></script>
//   const view = TarkChar.mount(container, player, { owner: true });   view.update(player); view.destroy();
//
// three.js and the models load only when a character is mounted (js/gear3d.js, models/, js/vendor/).
const NS = "http://www.w3.org/2000/svg";
const HERE = import.meta.url;
const MODELS = new URL("../models/", HERE).href;
const ICONS = new URL("../img/items/", HERE).href;
const CSS = new URL("../css/char3d.css?v=2", HERE).href;
const SAVE_KEY = "tarkraft.char.loadouts";
const MAX_SAVED = 10;
const HASH = "#sim=";

let libP = null, store = null, iconSet = null, iconsP = null;
const lib = () => (libP ||= import("./gear3d.js?v=1"));

function ensureCss() {
  if (document.querySelector("link[data-tkc]")) return;
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = CSS;
  l.dataset.tkc = "1";
  document.head.append(l);
}

function icons() {
  return (iconsP ||= fetch(ICONS + "index.json").then((r) => (r.ok ? r.json() : [])).then((a) => { iconSet = new Set(a); })
    .catch(() => { iconSet = new Set(); }));
}

// ------------------------------------------------------------------ small DOM helpers (text only, never HTML)

function h(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") n.className = v;
    else if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k.nodeType ? k : String(k));
  return n;
}

const ICON_PATHS = {
  left: ["M9 14 4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-3"],
  right: ["m15 14 5-5-5-5", "M20 9H9a5 5 0 0 0 0 10h3"],
  plus: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m20 20-4-4", "M11 8v6", "M8 11h6"],
  minus: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z", "m20 20-4-4", "M8 11h6"],
  camera: ["M4 8h3l2-3h6l2 3h3v11H4z", "M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"],
  shuffle: ["M3 7h4l10 10h4", "M3 17h4l3-3", "M14 10l3-3h4", "m18 4 3 3-3 3", "m18 14 3 3-3 3"],
  reset: ["M4 12a8 8 0 1 0 2.3-5.7", "M4 4v4h4"],
  link: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  close: ["M6 6l12 12", "M18 6 6 18"],
  wrench: ["M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-2.5z"],
  none: ["M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z", "M6.3 6.3l11.4 11.4"],
  box: ["M4 8l8-4 8 4v8l-8 4-8-4z", "M4 8l8 4 8-4", "M12 12v8"],
  back: ["M15 6l-6 6 6 6"],
};

function svg(name, size = 18) {
  const s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("width", size);
  s.setAttribute("height", size);
  s.setAttribute("aria-hidden", "true");
  s.setAttribute("focusable", "false");
  for (const d of ICON_PATHS[name] || []) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "2");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.append(p);
  }
  return s;
}

const iconBtn = (name, label, onclick, cls = "tkc-ib") =>
  h("button", { type: "button", class: cls, "aria-label": label, title: label, onclick }, svg(name));

// ------------------------------------------------------------------ loadouts

const SLOTS = [
  { k: "helmet", label: "Helmet", list: "head" },
  { k: "armor", label: "Body armor", list: "chest" },
  { k: "backpack", label: "Backpack", list: "pack" },
  { k: "hands", label: "In hands", list: "guns" },
  { k: "back1", label: "Back gun 1", list: "guns" },
  { k: "back2", label: "Back gun 2", list: "guns" },
  { k: "uniform", label: "Uniform", list: "uniform" },
  { k: "mask", label: "Mask", list: "mask" },
  { k: "hat", label: "Hat", list: "hat" },
];
const KEYS = SLOTS.map((s) => s.k);
const GUN_SLOTS = new Set(["hands", "back1", "back2"]);
const empty = () => Object.fromEntries(KEYS.map((k) => [k, null]));
const isGunAtt = (a) => typeof a === "string" && a.length < 600 && /^[a-z0-9_\-]+$/.test(a) && (a.split("_")[5] || "null") !== "null";

/** The look the game draws now, from the API's public player. */
function liveLoadout(player) {
  const lo = empty();
  const by = {};
  for (const s of (player && player.gear && Array.isArray(player.gear.slots)) ? player.gear.slots : []) {
    if (s && typeof s.slot === "string") by[s.slot] = s.item || null;
  }
  const worn = (it) => (it && typeof it.mat === "string" && Number.isFinite(Number(it.cmd)) ? `${it.mat}-${Number(it.cmd)}` : null);
  const gun = (it) => (it && isGunAtt(it.att) && (!it.mat || it.mat === "carrot_on_a_stick") ? it.att : null);
  const head = by.headwear || by.helmet || null;
  lo.helmet = worn(head);
  lo.headworn = !!head; // any head item hides the mask and hat in game, even one without a model
  lo.armor = worn(by.armor);
  lo.backpack = worn(by.backpack);
  lo.hands = gun(by.hands);
  lo.back1 = gun(by.back1);
  lo.back2 = gun(by.back2);
  const cos = (player && player.gear && player.gear.cosmetics) || {};
  const cid = (c) => (c && typeof (c.model || c.id) === "string" ? String(c.model || c.id) : null);
  lo.uniform = cid(cos.uniform);
  lo.mask = cid(cos.mask);
  lo.hat = cid(cos.hat);
  return lo;
}

const helmetOn = (lo) => !!(lo.helmet || lo.headworn);

function encodeLoadout(lo) {
  const f = KEYS.map((k) => {
    const v = lo[k] || "";
    return GUN_SLOTS.has(k) ? v.split("_").map((p) => (p === "null" ? "" : p)).join("_") : v;
  });
  return "v1." + f.join(".");
}

/** Strict parse of a share code: shape only (existence is checked against the index by validate()). */
function decodeLoadout(code) {
  if (typeof code !== "string" || code.length > 3000) return null;
  const f = code.split(".");
  if (f.length !== KEYS.length + 1 || f[0] !== "v1") return null;
  const lo = empty();
  for (let i = 0; i < KEYS.length; i++) {
    const v = f[i + 1];
    if (!/^[a-z0-9_\-]{0,600}$/.test(v)) return null;
    if (!v) continue;
    if (GUN_SLOTS.has(KEYS[i])) {
      const parts = v.split("_");
      if (parts.length !== 15) return null;
      const att = parts.map((p) => p || "null").join("_");
      if (!isGunAtt(att)) return null;
      lo[KEYS[i]] = att;
    } else {
      lo[KEYS[i]] = v;
    }
  }
  return lo;
}

// ------------------------------------------------------------------ mount

function mount(container, player, opts = {}) {
  ensureCss();
  icons();
  const owner = !!opts.owner;
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const apiBase = String(opts.api || (window.Portal && window.Portal.API) || "https://api.tarkraft.net").replace(/\/$/, "");

  const S = {
    player, mode: "live", live: liveLoadout(player), sim: null, idx: null, G: null,
    yaw: -0.45, yawGoal: null, pitch: 0.08, dist: 5.4, destroyed: false, idleT0: performance.now(),
  };
  S.sim = { ...S.live };

  // ---- DOM
  const canvas = h("canvas", { class: "tkc-canvas", tabindex: "0", role: "img",
    "aria-label": `${player && player.name ? player.name : "Player"}'s character in 3D` });
  const help = h("p", { class: "tkc-sr", id: `tkc-h-${Math.random().toString(36).slice(2)}` },
    "Drag or use the arrow keys to turn, plus and minus to zoom, Home to face front.");
  canvas.setAttribute("aria-describedby", help.id);
  const status = h("div", { class: "tkc-status", role: "status", "aria-live": "polite" });
  const tools = h("div", { class: "tkc-tools" },
    h("button", { type: "button", class: "tkc-tb", onclick: () => turnTo(0) }, "Front"),
    h("button", { type: "button", class: "tkc-tb", onclick: () => turnTo(Math.PI) }, "Back"),
    iconBtn("plus", "Zoom in", () => zoom(-0.6)),
    iconBtn("minus", "Zoom out", () => zoom(0.6)),
    iconBtn("camera", "Save a picture", () => picture()));
  const stage = h("div", { class: "tkc-stage" }, canvas, tools, status, help);
  const tabLive = h("button", { type: "button", role: "tab", class: "tkc-tab", "aria-selected": "true", onclick: () => setMode("live") }, "Live");
  const tabSim = h("button", { type: "button", role: "tab", class: "tkc-tab", "aria-selected": "false", onclick: () => setMode("sim") }, "Sim");
  const modes = h("div", { class: "tkc-modes", role: "tablist", "aria-label": "View" }, tabLive, tabSim);
  const liveNote = h("p", { class: "tkc-dim tkc-live" }, owner ? "Live: how you look in game right now." : "Live: how they look in game right now.");
  const slotsBox = h("div", { class: "tkc-slots" });
  const note = h("p", { class: "tkc-note", "aria-live": "polite", hidden: true });
  const saveName = h("input", { type: "text", maxlength: "40", placeholder: "Loadout name", "aria-label": "Loadout name", class: "tkc-in" });
  const savedList = h("ul", { class: "tkc-saved" });
  const simPanel = h("div", { class: "tkc-sim", role: "tabpanel", hidden: true },
    h("p", { class: "tkc-dim" }, "Try any item. Nothing here changes the game."),
    slotsBox,
    h("div", { class: "tkc-actions" },
      h("button", { type: "button", class: "tkc-btn", onclick: () => randomize() }, svg("shuffle", 16), "Randomize"),
      h("button", { type: "button", class: "tkc-btn", onclick: () => { S.sim = { ...S.live }; refreshSim(); } }, svg("reset", 16), "Reset to Live"),
      h("button", { type: "button", class: "tkc-btn", onclick: () => copyLink() }, svg("link", 16), "Copy link")),
    h("form", { class: "tkc-saverow", onsubmit: (e) => { e.preventDefault(); saveLoadout(); } },
      saveName, h("button", { type: "submit", class: "tkc-btn" }, "Save")),
    savedList);
  const credit = h("p", { class: "tkc-credit" }, "Gun models by maxinablender (modified), ",
    h("a", { href: "https://creativecommons.org/licenses/by/4.0/", rel: "license noopener", target: "_blank" }, "CC BY 4.0"), ".");
  const root = h("div", { class: "tkc" }, stage, modes, note, liveNote, simPanel, credit);
  container.replaceChildren(root);
  tabSim.addEventListener("keydown", tabKeys);
  tabLive.addEventListener("keydown", tabKeys);
  function tabKeys(e) {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const next = S.mode === "live" ? "sim" : "live";
      setMode(next);
      (next === "live" ? tabLive : tabSim).focus();
    }
  }

  // ---- 3D state
  let T = null, renderer = null, scene, camera, turn, ent, shadow, skinMat = null, skinTex = null, uniformMat = null;
  const partMeshes = {}, uniMeshes = {};
  let geoKey = "", uniKey = "", geos = null, uniGeos = null, uniHeld = null;
  const gear = {}; // slot -> { key, holder, items: [{obj, release}], token }
  let raf = 0, visible = true, lastFrame = 0, pending = 0, ro = null, io = null, onVis = null;

  setStatus("Loading 3D view...");
  const boot = lib().then(async (G) => {
    if (S.destroyed) return;
    S.G = G;
    T = G.THREE;
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      renderer = null;
    }
    if (!renderer || !renderer.getContext()) return flatFallback();
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.LinearSRGBColorSpace;
    store ||= new G.GearStore(MODELS);
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(28, 1, 0.05, 60);
    turn = new T.Group();
    ent = new T.Group();
    ent.matrixAutoUpdate = false;
    ent.matrix.copy(G.entityPose().m);
    turn.add(ent);
    scene.add(turn);
    shadow = groundShadow(T);
    scene.add(shadow);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);
    bindControls();
    ro = new ResizeObserver(() => { resize(); invalidate(); });
    ro.observe(stage);
    io = new IntersectionObserver((es) => { visible = es.some((e) => e.isIntersecting) && !document.hidden; if (visible) invalidate(); });
    io.observe(stage);
    onVis = () => { visible = !document.hidden; if (visible) invalidate(); };
    document.addEventListener("visibilitychange", onVis);
    resize();
    await loadSkin();
    S.idx = await store.index();
    if (!S.idx) setStatus("Gear models could not be loaded.");
    const fromHash = await readHash();
    if (fromHash) { S.sim = fromHash; setMode("sim"); } else apply();
    if (S.idx) showPending();
    invalidate();
  }).catch((e) => {
    console.warn("char3d", e);
    if (!S.destroyed) flatFallback();
  });

  function setStatus(t) { status.textContent = t || ""; status.hidden = !t; }

  // ---- skin
  async function loadSkin() {
    const G = S.G;
    let img = null;
    const src = S.player && typeof S.player.skin === "string" ? S.player.skin : null;
    const url = !src ? null : src.startsWith("/") ? apiBase + src : /^https:\/\//.test(src) ? src : null;
    if (url) { try { img = await G.loadImage(url); } catch { img = null; } }
    const c = img ? G.normalizeSkin(img) : G.defaultSkin();
    if (S.destroyed) return;
    if (skinTex) skinTex.dispose();
    if (skinMat) skinMat.dispose();
    skinTex = G.pixelTexture(c);
    skinMat = G.makeMaterial(skinTex);
    for (const n of Object.keys(partMeshes)) partMeshes[n].material = skinMat;
    S.flatSkin = c;
  }

  // ---- what is drawn
  const cur = () => (S.mode === "live" ? S.live : S.sim);
  const row = (list, key) => (S.idx && key ? S.idx[list].find((r) => r.i === key) : null);
  function wornRow(list, key) {
    if (!S.idx || !key) return null;
    const m = { head: S.idx.byHead, chest: S.idx.byChest, pack: S.idx.byPack }[list];
    let r = m.get(key);
    if (!r && list === "pack") { // the client picks backpacks by cmd alone
      const cmd = key.split("-").pop();
      r = S.idx.pack.find((x) => x.i.split("-").pop() === cmd) || null;
    }
    return r || null;
  }

  function apply() {
    if (!renderer || !S.G) return;
    const lo = cur();
    const gun = !!lo.hands;
    const slim = !!(S.player && S.player.slim);
    // body + uniform geometry (rebuilt only when the bend or arm width changes)
    const P = S.G.standingPose(gun, 0, S.player && S.player.uuid);
    const key = `${slim}|${P.elbow}|${P.knee}`;
    if (key !== geoKey) {
      geoKey = key;
      if (geos) Object.values(geos).forEach((g) => g.dispose());
      geos = S.G.playerGeometries(slim, 0, P.elbow, P.knee);
      for (const n of S.G.PARTS) {
        if (!partMeshes[n]) { partMeshes[n] = new T.Mesh(geos[n], skinMat); partMeshes[n].matrixAutoUpdate = false; ent.add(partMeshes[n]); }
        partMeshes[n].geometry = geos[n];
      }
    }
    setUniform(lo.uniform, slim, P);
    const hidden = helmetOn(lo);
    // worn models
    const h1 = wornRow("head", lo.helmet), c1 = wornRow("chest", lo.armor), p1 = wornRow("pack", lo.backpack);
    setGear("helmet", h1 ? h1.i : null, () => h1 ? [h1.m] : [], { kind: "head", obj: !!(h1 && h1.o) });
    setGear("armor", c1 ? c1.i : null, () => c1 ? [c1.m] : [], { kind: "torso", obj: !!(c1 && c1.o) });
    setGear("backpack", p1 ? p1.i : null, () => p1 ? [p1.m] : [], { kind: "torso", obj: false });
    // mask and hat: one head model, only without a helmet (CosmeticsClient.mask, isObj = true)
    const mk = !hidden && S.idx ? S.idx.byMask.get(lo.mask) : null;
    const ht = !hidden && S.idx ? S.idx.byHat.get(lo.hat) : null;
    const headCos = [mk, ht].filter(Boolean);
    setGear("headcos", headCos.length ? headCos.map((r) => r.i).join("+") : null, () => headCos.map((r) => r.m), { kind: "head", obj: true });
    // guns
    for (const [slot, kind] of [["hands", "hand"], ["back1", "back1"], ["back2", "back2"]]) {
      const att = lo[slot];
      setGear(slot, att, async () => {
        const g = await store.gun(att);
        if (!g) return [];
        return { list: g.placements, extra: { hand: S.idx.hand[g.receiver] || S.G.DEFAULT_HAND } };
      }, { kind });
    }
    S.gun = gun;
    updateNote();
    invalidate();
  }

  function setUniform(id, slim, P) {
    const r = id && S.idx ? S.idx.byUniform.get(id) : null;
    const key = r ? `${r.x}|${slim}|${P.elbow}|${P.knee}` : "";
    if (key === uniKey) return;
    uniKey = key;
    if (uniGeos) { Object.values(uniGeos).forEach((g) => g.dispose()); uniGeos = null; }
    if (!r) {
      setUniform.tok = (setUniform.tok || 0) + 1;
      for (const n of Object.keys(uniMeshes)) { ent.remove(uniMeshes[n]); delete uniMeshes[n]; }
      if (uniHeld) store._put(store.textures, uniHeld);
      uniHeld = null;
      uniformMat = null;
      invalidate();
      return;
    }
    uniGeos = S.G.playerGeometries(slim, 0.3, P.elbow, P.knee);
    const tok = (setUniform.tok = (setUniform.tok || 0) + 1);
    pending++; showPending();
    store.texture(r.x).then((t) => {
      pending--; showPending();
      if (tok !== setUniform.tok || S.destroyed || !uniGeos) { store._put(store.textures, r.x); return; }
      if (uniHeld) store._put(store.textures, uniHeld);
      uniHeld = r.x;
      uniformMat = t ? t.mat : null;
      for (const n of Object.keys(uniGeos)) {
        if (!uniMeshes[n]) { uniMeshes[n] = new T.Mesh(uniGeos[n], uniformMat); uniMeshes[n].matrixAutoUpdate = false; ent.add(uniMeshes[n]); }
        uniMeshes[n].geometry = uniGeos[n];
        uniMeshes[n].material = uniformMat;
        uniMeshes[n].visible = !!uniformMat;
      }
      invalidate();
    });
  }

  /** Swaps a slot's drawables once the new ones have loaded (no flicker), releasing the old ones. */
  function setGear(slot, key, entries, place) {
    let g = gear[slot];
    if (!g) {
      g = gear[slot] = { key: undefined, holder: new T.Group(), items: [], token: 0 };
      g.holder.matrixAutoUpdate = false;
      ent.add(g.holder);
    }
    g.place = place;
    if (g.key === key) return;
    g.key = key;
    const tok = ++g.token;
    if (!key || !store) { clearGear(g); invalidate(); return; }
    pending++; showPending();
    let extra = null;
    (async () => {
      let list = await entries();
      if (!Array.isArray(list)) { extra = list.extra; list = list.list; }
      return (await Promise.all(list.map((e) => store.instance(e)))).filter(Boolean);
    })().catch(() => []).then((made) => {
      pending--; showPending();
      if (tok !== g.token || S.destroyed) { made.forEach((m) => m.release()); return; }
      clearGear(g);
      if (extra) Object.assign(g, extra);
      for (const m of made) g.holder.add(m.obj);
      g.items = made;
      invalidate();
    });
  }

  function clearGear(g) {
    for (const m of g.items) { g.holder.remove(m.obj); m.release(); }
    g.items = [];
  }

  function showPending() { setStatus(pending > 0 ? "Loading gear..." : ""); }

  // ---- pose: every frame the idle motion runs (cheap: a few matrices)
  function pose(age) {
    const G = S.G;
    const P = G.standingPose(!!S.gun, age, S.player && S.player.uuid);
    const root = new G.Pose();
    for (const n of G.PARTS) {
      const m = root.clone().part(P[n]).scale(1 / 16).m;
      if (partMeshes[n]) partMeshes[n].matrix.copy(m);
      if (uniMeshes[n]) uniMeshes[n].matrix.copy(m);
    }
    for (const [slot, g] of Object.entries(gear)) {
      const pl = g.place || {};
      let p;
      if (pl.kind === "head") p = G.headPose(root, P.head, pl.obj);
      else if (pl.kind === "torso") p = G.torsoPose(root, P.body, pl.obj);
      else if (pl.kind === "back1") p = G.backGunPose(root, P.body, 1);
      else if (pl.kind === "back2") p = G.backGunPose(root, P.body, 2);
      else if (pl.kind === "hand") p = G.handPose(root, P.rightArm, g.hand);
      else continue;
      g.holder.matrix.copy(p.m);
    }
  }

  // ---- camera, render loop
  function resize() {
    if (!renderer) return;
    const w = Math.max(1, stage.clientWidth), hgt = Math.max(1, canvas.clientHeight || Math.round(w * 1.35));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, hgt, false);
    camera.aspect = w / hgt;
    camera.updateProjectionMatrix();
  }

  function invalidate() {
    if (!raf && visible && renderer && !S.destroyed) raf = requestAnimationFrame(frame);
  }

  const idleOn = () => !reduced;
  function frame(t) {
    raf = 0;
    if (!visible || S.destroyed || !renderer) return;
    const tweening = S.yawGoal !== null;
    if (idleOn() && !tweening && !S.dragging && t - lastFrame < 33) { raf = requestAnimationFrame(frame); return; } // idle at ~30 fps
    lastFrame = t;
    if (tweening) {
      const d = S.yawGoal - S.yaw;
      if (Math.abs(d) < 0.002 || reduced) { S.yaw = S.yawGoal; S.yawGoal = null; } else S.yaw += d * 0.18;
    }
    draw(idleOn() ? t / 50 : 0, t);
    if (idleOn() || S.yawGoal !== null) raf = requestAnimationFrame(frame);
  }

  function draw(age, t) {
    let sway = 0;
    if (idleOn() && !S.dragging && t - S.idleT0 > 5000) sway = Math.sin((t - S.idleT0 - 5000) / 4200) * 0.18; // drifts back and forth after 5 s untouched
    turn.rotation.y = S.yaw + sway;
    const target = new T.Vector3(0, 0.98, 0);
    camera.position.set(0, target.y + Math.sin(S.pitch) * S.dist, Math.cos(S.pitch) * S.dist);
    camera.lookAt(target);
    pose(age);
    renderer.render(scene, camera);
  }

  function turnTo(y) {
    S.idleT0 = performance.now();
    const twoPi = Math.PI * 2;
    let cur0 = ((S.yaw % twoPi) + twoPi) % twoPi;
    S.yaw = cur0;
    let goal = y;
    if (goal - cur0 > Math.PI) goal -= twoPi;
    if (cur0 - goal > Math.PI) goal += twoPi;
    S.yawGoal = goal;
    invalidate();
  }

  function zoom(d) {
    S.dist = Math.min(8, Math.max(1.8, S.dist + d));
    S.idleT0 = performance.now();
    invalidate();
  }

  function bindControls() {
    const ptrs = new Map();
    let pinch0 = 0, dist0 = 0;
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      S.dragging = true;
      S.yawGoal = null;
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dist0 = S.dist; }
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p[0], dy = e.clientY - p[1];
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch0 > 0) S.dist = Math.min(8, Math.max(1.8, dist0 * pinch0 / Math.max(20, d)));
      } else {
        S.yaw += dx * 0.012;
        S.pitch = Math.min(0.6, Math.max(-0.35, S.pitch + dy * 0.006));
      }
      S.idleT0 = performance.now();
      invalidate();
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (!ptrs.size) { S.dragging = false; S.idleT0 = performance.now(); }
      pinch0 = 0;
      invalidate();
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.sign(e.deltaY) * 0.4); }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === "ArrowLeft") S.yaw -= 0.26;
      else if (k === "ArrowRight") S.yaw += 0.26;
      else if (k === "ArrowUp") S.pitch = Math.min(0.6, S.pitch + 0.1);
      else if (k === "ArrowDown") S.pitch = Math.max(-0.35, S.pitch - 0.1);
      else if (k === "+" || k === "=") return zoom(-0.4), e.preventDefault();
      else if (k === "-" || k === "_") return zoom(0.4), e.preventDefault();
      else if (k === "Home") return turnTo(0), e.preventDefault();
      else if (k === "End") return turnTo(Math.PI), e.preventDefault();
      else return;
      e.preventDefault();
      S.yawGoal = null;
      S.idleT0 = performance.now();
      invalidate();
    });
  }

  function onLost(e) { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; setStatus("3D view paused (graphics reset)."); }
  function onRestored() { setStatus(""); resize(); invalidate(); }

  function picture() {
    if (!renderer) return;
    draw(idleOn() ? performance.now() / 50 : 0, performance.now());
    const url = canvas.toDataURL("image/png"); // same task as the render, so the buffer is still there
    const name = (S.player && S.player.name ? S.player.name : "character").replace(/[^A-Za-z0-9_]/g, "");
    const a = h("a", { href: url, download: `${name || "character"}-tarkraft.png` });
    document.body.append(a);
    a.click();
    a.remove();
  }

  // ---- no WebGL: the flat skin, front view
  function flatFallback() {
    if (renderer) { try { renderer.dispose(); } catch { /* gone */ } renderer = null; }
    const G = S.G;
    const draw2d = (skin) => {
      const c = h("canvas", { class: "tkc-flat", width: "16", height: "32", role: "img",
        "aria-label": `${S.player && S.player.name ? S.player.name : "Player"}'s skin` });
      const g = c.getContext("2d");
      g.imageSmoothingEnabled = false;
      const slim = !!(S.player && S.player.slim), aw = slim ? 3 : 4;
      const blit = (sx, sy, w, hh, dx, dy) => g.drawImage(skin, sx, sy, w, hh, dx, dy, w, hh);
      blit(8, 8, 8, 8, 4, 0); blit(40, 8, 8, 8, 4, 0);                  // head + hat
      blit(20, 20, 8, 12, 4, 8); blit(20, 36, 8, 12, 4, 8);             // body + jacket
      blit(44, 20, aw, 12, 4 - aw, 8); blit(44, 36, aw, 12, 4 - aw, 8); // right arm
      blit(36, 52, aw, 12, 12, 8); blit(52, 52, aw, 12, 12, 8);         // left arm
      blit(4, 20, 4, 12, 4, 20); blit(4, 36, 4, 12, 4, 20);             // right leg
      blit(20, 52, 4, 12, 8, 20); blit(4, 52, 4, 12, 8, 20);            // left leg
      return c;
    };
    const show = (skin) => {
      if (S.destroyed) return;
      root.replaceChildren(h("div", { class: "tkc-stage tkc-flatwrap" }, draw2d(skin)),
        h("p", { class: "tkc-dim" }, "The 3D view needs WebGL, which this browser has turned off."));
    };
    const src = S.player && typeof S.player.skin === "string" ? S.player.skin : null;
    const url = src && src.startsWith("/") ? apiBase + src : null;
    if (G && url) G.loadImage(url).then((i) => show(G.normalizeSkin(i))).catch(() => show(G.defaultSkin()));
    else if (G) show(G.defaultSkin());
    else root.replaceChildren(h("p", { class: "tkc-dim" }, "The 3D view could not be loaded."));
  }

  // ---- Live / Sim
  function setMode(m) {
    S.mode = m;
    tabLive.setAttribute("aria-selected", String(m === "live"));
    tabSim.setAttribute("aria-selected", String(m === "sim"));
    simPanel.hidden = m !== "sim";
    liveNote.hidden = m !== "live";
    if (m === "sim") refreshSim(); else apply();
  }

  function refreshSim() {
    renderSlots();
    renderSaved();
    apply();
  }

  function itemName(slot, key) {
    if (!key) return "None";
    const s = SLOTS.find((x) => x.k === slot);
    if (!S.idx) return key;
    if (s.list === "guns") {
      const g = S.idx.byGun.get(key);
      return g ? g.t + (gunTag(key) ? ` (${gunTag(key)})` : "") : "Custom build";
    }
    const r = s.list === "head" || s.list === "chest" || s.list === "pack" ? wornRow(s.list, key) : row(s.list, key);
    return r ? r.t || "Unnamed" : "Not in game";
  }

  let sharedParts = null;
  function gunTag(att) {
    // tells builds with the same name apart: the optic on them
    const g = S.idx && S.idx.byGun.get(att);
    if (!g || !sharedParts) return "";
    const dup = S.idx.guns.filter((x) => x.t === g.t);
    if (dup.length < 2) return "";
    const o = att.split("_")[4];
    return o && o !== "null" ? (sharedParts[o] ? sharedParts[o].t : "") || "" : "Iron sights";
  }

  function iconFor(slot, key) {
    if (!key || !iconSet) return null;
    let n = null;
    if (GUN_SLOTS.has(slot)) {
      const g = S.idx && S.idx.byGun.get(key);
      const cand = [g ? g.i : null, `r-${key.split("_")[5]}`];
      n = cand.find((x) => x && iconSet.has(x)) || null;
    } else if (iconSet.has(key)) n = key;
    return n ? h("img", { src: `${ICONS}${n}.webp`, alt: "", loading: "lazy", decoding: "async" }) : null;
  }

  function renderSlots() {
    const lo = S.sim;
    const hidden = helmetOn(lo);
    slotsBox.replaceChildren(...SLOTS.map((s) => {
      const key = lo[s.k];
      const off = hidden && (s.k === "mask" || s.k === "hat") && key;
      const pic = iconFor(s.k, key) || svg(key ? "box" : "none", 22);
      return h("button", { type: "button", class: `tkc-slot${key ? "" : " is-empty"}${off ? " is-off" : ""}`,
        onclick: (e) => openPicker(s, e.currentTarget), "aria-label": `${s.label}: ${itemName(s.k, key)}${off ? ", hidden by the helmet" : ""}. Change` },
      h("span", { class: "tkc-pic" }, pic),
      h("span", { class: "tkc-lab" }, s.label),
      h("span", { class: "tkc-it" }, itemName(s.k, key)),
      off ? h("span", { class: "tkc-off" }, "Hidden by helmet") : null);
    }));
  }

  function updateNote() {
    const lo = cur();
    const hide = helmetOn(lo) && (lo.mask || lo.hat);
    note.textContent = S.mode === "sim" && hide ? "A helmet hides the mask and hat, same as in game. Take the helmet off to see them." : "";
    note.hidden = !note.textContent;
  }

  function randomize() {
    const idx = S.idx;
    if (!idx) return;
    const pick = (a, p) => (a.length && Math.random() < p ? a[Math.floor(Math.random() * a.length)] : null);
    const named = (a) => a.filter((r) => r.t);
    const lo = empty();
    lo.helmet = (pick(named(idx.head), 0.8) || {}).i || null;
    lo.armor = (pick(named(idx.chest), 0.9) || {}).i || null;
    lo.backpack = (pick(named(idx.pack), 0.8) || {}).i || null;
    lo.hands = (pick(idx.guns, 0.9) || {}).a || null;
    lo.back1 = (pick(idx.guns, 0.6) || {}).a || null;
    lo.back2 = lo.back1 ? (pick(idx.guns, 0.5) || {}).a || null : null;
    lo.uniform = (pick(idx.uniform, 0.6) || {}).i || null;
    if (!lo.helmet) { lo.mask = (pick(idx.mask, 0.4) || {}).i || null; lo.hat = (pick(idx.hat, 0.2) || {}).i || null; }
    S.sim = lo;
    refreshSim();
  }

  async function copyLink() {
    // Always the public page: /me/ only opens for its owner.
    const page = S.player && S.player.name ? `/players/?n=${encodeURIComponent(S.player.name)}` : location.pathname + location.search;
    const url = location.origin + page + HASH + encodeLoadout(S.sim);
    try {
      history.replaceState(null, "", HASH + encodeLoadout(S.sim));
      await navigator.clipboard.writeText(url);
      flash("Link copied.");
    } catch {
      flash("Copy failed. The link is in the address bar now.");
    }
  }

  function flash(t) {
    note.textContent = t;
    note.hidden = false;
    clearTimeout(flash.t);
    flash.t = setTimeout(updateNote, 3000);
  }

  /** Only items that exist in the index survive; a gun's every part must exist for its receiver. */
  async function validate(lo) {
    const idx = S.idx;
    if (!idx || !lo) return null;
    const out = empty();
    let dropped = 0;
    const keep = (k, ok) => { if (lo[k]) { if (ok) out[k] = lo[k]; else dropped++; } };
    keep("helmet", idx.byHead.has(lo.helmet));
    keep("armor", idx.byChest.has(lo.armor));
    keep("backpack", idx.byPack.has(lo.backpack));
    keep("uniform", idx.byUniform.has(lo.uniform));
    keep("mask", idx.byMask.has(lo.mask));
    keep("hat", idx.byHat.has(lo.hat));
    const shared = await store.shared();
    for (const k of GUN_SLOTS) {
      const att = lo[k];
      if (!att) continue;
      const gi = idx.recv[att.split("_")[5]];
      let ok = gi !== undefined;
      if (ok) {
        const own = await store.folder(gi);
        ok = att.split("_").slice(0, 12).every((p) => p === "null" || own[p] || shared[p]);
      }
      keep(k, ok);
    }
    out.dropped = dropped;
    return out;
  }

  async function readHash() {
    if (!location.hash.startsWith(HASH)) return null;
    let raw = null;
    try { raw = decodeURIComponent(location.hash.slice(HASH.length)); } catch { raw = null; }
    const lo = decodeLoadout(raw);
    if (!lo) { setTimeout(() => flash("That loadout link is not valid."), 0); return null; }
    const v = await validate(lo);
    if (v && v.dropped) setTimeout(() => flash("Some items in the link are not in the game and were left out."), 0);
    if (v) delete v.dropped;
    return v;
  }

  // ---- saved loadouts (this browser only)
  function readSaved() {
    try {
      const a = JSON.parse(localStorage.getItem(SAVE_KEY) || "[]");
      return Array.isArray(a) ? a.filter((x) => x && typeof x.n === "string" && typeof x.c === "string").slice(0, MAX_SAVED) : [];
    } catch { return []; }
  }

  function writeSaved(a) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(a.slice(0, MAX_SAVED))); return true; } catch { return false; }
  }

  function saveLoadout() {
    const n = saveName.value.trim().slice(0, 40) || `Loadout ${readSaved().length + 1}`;
    const a = readSaved().filter((x) => x.n !== n);
    if (a.length >= MAX_SAVED) { flash(`You can keep ${MAX_SAVED} loadouts. Delete one first.`); return; }
    a.unshift({ n, c: encodeLoadout(S.sim) });
    if (writeSaved(a)) { saveName.value = ""; flash(`Saved "${n}".`); } else flash("This browser would not save it.");
    renderSaved();
  }

  function renderSaved() {
    const a = readSaved();
    savedList.replaceChildren(...a.map((x) => h("li", {},
      h("span", { class: "tkc-sn" }, x.n),
      h("button", { type: "button", class: "tkc-btn tkc-sm", onclick: async () => {
        const v = await validate(decodeLoadout(x.c));
        if (!v) return flash("That saved loadout could not be read.");
        if (v.dropped) flash("Some items are no longer in the game and were left out.");
        delete v.dropped;
        S.sim = v;
        refreshSim();
      } }, "Load"),
      h("button", { type: "button", class: "tkc-btn tkc-sm", "aria-label": `Delete ${x.n}`, onclick: () => {
        writeSaved(readSaved().filter((y) => y.n !== x.n));
        renderSaved();
      } }, "Delete"))));
    savedList.hidden = !a.length;
  }

  // ---- picker (modal on desktop, bottom sheet on phones)
  let sheet = null;
  async function openPicker(slot, from) {
    closePicker();
    if (!S.idx) return;
    await icons();
    if (GUN_SLOTS.has(slot.k)) sharedParts = await store.shared();
    const titleId = `tkc-t-${slot.k}`;
    const search = h("input", { type: "search", class: "tkc-in", placeholder: "Search", "aria-label": `Search ${slot.label.toLowerCase()}` });
    const list = h("ul", { class: "tkc-list", role: "listbox", "aria-label": slot.label });
    const body = h("div", { class: "tkc-sheetbody" }, search, list);
    const head = h("div", { class: "tkc-sheethead" }, h("h3", { id: titleId }, slot.label), iconBtn("close", "Close", closePicker));
    const tabs = h("div", { class: "tkc-subtabs" });
    const panel = h("div", { class: "tkc-sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": titleId }, head, tabs, body);
    const back = h("div", { class: "tkc-backdrop", onclick: (e) => { if (e.target === back) closePicker(); } }, panel);
    document.body.append(back);
    sheet = { back, from, keys: null };
    sheet.keys = (e) => {
      if (e.key === "Escape") { e.preventDefault(); closePicker(); }
      if (e.key === "Tab") { // keep focus in the dialog
        const f = [...panel.querySelectorAll("button, input, select")].filter((x) => !x.disabled && x.offsetParent !== null);
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener("keydown", sheet.keys);

    const options = () => {
      const idx = S.idx;
      if (slot.list === "guns") {
        const seen = new Map();
        return idx.guns.map((g) => {
          const n = (seen.get(g.t) || 0) + 1;
          seen.set(g.t, n);
          const tag = gunTag(g.a);
          return { key: g.a, name: g.t, sub: tag || (n > 1 ? `Build ${n}` : "") };
        });
      }
      return idx[slot.list].filter((r) => r.t).map((r) => ({ key: r.i, name: r.t, sub: "" }))
        .sort((a, b) => a.name.localeCompare(b.name));
    };
    const all = options();
    const fill = () => {
      const q = search.value.trim().toLowerCase();
      const curKey = S.sim[slot.k];
      const rows = [{ key: null, name: "None", sub: "" }, ...all.filter((o) => !q || o.name.toLowerCase().includes(q) || o.sub.toLowerCase().includes(q))];
      list.replaceChildren(...rows.slice(0, 400).map((o) => {
        const pic = o.key ? iconFor(slot.k, o.key) || svg("box", 22) : svg("none", 22);
        const b = h("button", { type: "button", role: "option", class: "tkc-opt", "aria-selected": String(o.key === curKey),
          onclick: () => {
            S.sim[slot.k] = o.key;
            // the live "something is on the head" flag no longer says anything once a helmet is chosen here
            if (slot.k === "helmet") S.sim.headworn = false;
            closePicker(); refreshSim();
          } },
        h("span", { class: "tkc-pic" }, pic), h("span", { class: "tkc-on" }, o.name), o.sub ? h("span", { class: "tkc-sub" }, o.sub) : null);
        return h("li", {}, b);
      }));
      if (rows.length === 1 && q) list.append(h("li", { class: "tkc-dim tkc-empty" }, "Nothing matches."));
    };
    search.addEventListener("input", fill);
    fill();
    if (GUN_SLOTS.has(slot.k)) {
      const tItems = h("button", { type: "button", class: "tkc-subtab", "aria-pressed": "true" }, "Guns");
      const tParts = h("button", { type: "button", class: "tkc-subtab", "aria-pressed": "false", disabled: !S.sim[slot.k] }, svg("wrench", 15), "Edit parts");
      tItems.addEventListener("click", () => { tItems.setAttribute("aria-pressed", "true"); tParts.setAttribute("aria-pressed", "false"); body.replaceChildren(search, list); fill(); });
      tParts.addEventListener("click", async () => {
        tItems.setAttribute("aria-pressed", "false"); tParts.setAttribute("aria-pressed", "true");
        body.replaceChildren(await partsEditor(slot));
      });
      tabs.append(tItems, tParts);
    } else tabs.remove();
    search.focus();
  }

  async function partsEditor(slot) {
    const G = S.G;
    const att = S.sim[slot.k];
    const box = h("div", { class: "tkc-parts" });
    if (!att) return box;
    const gi = S.idx.recv[att.split("_")[5]];
    if (gi === undefined) { box.append(h("p", { class: "tkc-dim" }, "This gun has no parts to change.")); return box; }
    const [own, shared] = await Promise.all([store.folder(gi), store.shared()]);
    const cur0 = att.split("_");
    box.append(h("p", { class: "tkc-dim" }, "Parts for this gun. Optics and mounts snap onto its rails."));
    for (let c = 1; c <= 12; c++) {
      const opts = new Map();
      for (const p of Object.values(own)) if (p.c === c) opts.set(p.n, p.t || p.n);
      for (const p of Object.values(shared)) if (p.c === c && !opts.has(p.n)) opts.set(p.n, p.t || p.n);
      if (!opts.size) continue;
      const id = `tkc-p-${slot.k}-${c}`;
      const sel = h("select", { id, class: "tkc-sel" });
      if (c !== 6) sel.append(h("option", { value: "null" }, "None"));
      [...opts.entries()].sort((a, b) => a[1].localeCompare(b[1])).forEach(([n, t]) => sel.append(h("option", { value: n }, t)));
      sel.value = opts.has(cur0[c - 1]) ? cur0[c - 1] : c === 6 ? [...opts.keys()][0] : "null";
      sel.addEventListener("change", () => {
        const s = S.sim[slot.k].split("_");
        s[c - 1] = sel.value;
        S.sim[slot.k] = s.join("_");
        renderSlots();
        apply();
      });
      box.append(h("div", { class: "tkc-prow" }, h("label", { for: id }, G.CATEGORIES[c - 1]), sel));
    }
    return box;
  }

  function closePicker() {
    if (!sheet) return;
    document.removeEventListener("keydown", sheet.keys);
    sheet.back.remove();
    const f = sheet.from;
    sheet = null;
    if (f && f.isConnected) f.focus();
    else { const b = slotsBox.querySelector("button"); if (b) b.focus(); }
  }

  // ---- public
  return {
    update(p) {
      S.player = p;
      S.live = liveLoadout(p);
      boot.then(() => { if (!S.destroyed && renderer) { loadSkin().then(() => apply()); } });
    },
    destroy() {
      S.destroyed = true;
      closePicker();
      cancelAnimationFrame(raf);
      raf = 0;
      if (ro) ro.disconnect();
      if (io) io.disconnect();
      if (onVis) document.removeEventListener("visibilitychange", onVis);
      for (const g of Object.values(gear)) clearGear(g);
      if (geos) Object.values(geos).forEach((g) => g.dispose());
      if (uniGeos) Object.values(uniGeos).forEach((g) => g.dispose());
      if (uniHeld && store) store._put(store.textures, uniHeld);
      if (skinTex) skinTex.dispose();
      if (skinMat) skinMat.dispose();
      if (shadow) { shadow.geometry.dispose(); shadow.material.map.dispose(); shadow.material.dispose(); }
      if (renderer) { renderer.dispose(); renderer.forceContextLoss(); renderer = null; }
      root.remove();
    },
    // for tests and the dev page
    _debug: () => ({ S, renderer, store, gear, scene, camera, invalidate, T }),
  };
}

function groundShadow(T) {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, "rgba(0,0,0,0.55)");
  grd.addColorStop(0.55, "rgba(0,0,0,0.22)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const tex = new T.CanvasTexture(c);
  const m = new T.Mesh(new T.PlaneGeometry(1.5, 1.1), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.002;
  return m;
}

const api = { mount, liveLoadout, encodeLoadout, decodeLoadout };
if (typeof window !== "undefined") {
  window.TarkChar = api;
  window.dispatchEvent(new Event("tarkchar:ready"));
}
export default api;
