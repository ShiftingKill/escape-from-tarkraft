// Player portal shared code (/login/, /me/, /players/). Talks to api.tarkraft.net.
// Every value from the API is put on the page with textContent, never as HTML.
(function () {
  "use strict";
  const LOCAL = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  const API = LOCAL ? `http://${location.hostname}:8787` : "https://api.tarkraft.net";

  async function api(path, opts = {}) {
    const init = { credentials: "include", headers: {}, ...opts };
    if (opts.body !== undefined) {
      init.method = opts.method || "POST";
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }
    let res;
    try {
      res = await fetch(API + path, init);
    } catch (e) {
      throw Object.assign(new Error("Can't reach the Tarkraft web service right now. Try again in a minute."), { status: 0 });
    }
    let data = null;
    try { data = await res.json(); } catch { /* empty */ }
    if (!res.ok) throw Object.assign(new Error((data && data.error) || `Error ${res.status}`), { status: res.status });
    return data;
  }

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "style" && typeof v === "object") Object.assign(n.style, v);
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  }

  function ago(ms) {
    if (!ms) return "never";
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 90) return "just now";
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400 * 2) return `${Math.round(s / 3600)} h ago`;
    if (s < 86400 * 60) return `${Math.round(s / 86400)} days ago`;
    return new Date(ms).toLocaleDateString();
  }

  const fmt = (n) => (typeof n === "number" ? n.toLocaleString() : String(n));

  // ---- login state (just a hint for the top bar; the cookie is the real thing)
  const who = {
    get: () => localStorage.getItem("tk_name"),
    set: (n) => (n ? localStorage.setItem("tk_name", n) : localStorage.removeItem("tk_name")),
  };

  function topbar(active) {
    const host = document.getElementById("topbar");
    if (!host) return;
    const name = who.get();
    host.replaceChildren(
      el("a", { class: "brand", href: "/" }, el("img", { src: "/img/icon.png", alt: "" }),
        el("span", {}, "Tarkraft")),
      el("nav", {},
        el("a", { href: "/players/", class: active === "players" ? "on" : null }, "Players"),
        el("a", { href: "/me/", class: active === "me" ? "on" : null }, "My character"),
        el("a", { href: "/wiki/" }, "Wiki")),
      el("span", { class: "who" }, name ? `Logged in as ${name}` : el("a", { href: "/login/" }, "Log in")));
  }

  // ---- skins
  function defaultSkin() {
    // Plain placeholder: grey-blue clothes, tan face. Used when we have no skin yet.
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#c9a27e"; g.fillRect(0, 0, 32, 16);           // head
    g.fillStyle = "#4b5a68"; g.fillRect(16, 16, 40, 16);          // body + right arm
    g.fillStyle = "#33404c"; g.fillRect(0, 16, 16, 16);           // right leg
    g.fillStyle = "#33404c"; g.fillRect(16, 48, 16, 16);          // left leg
    g.fillStyle = "#4b5a68"; g.fillRect(32, 48, 16, 16);          // left arm
    g.fillStyle = "#3b2f25"; g.fillRect(8, 8, 8, 2);              // hair line
    g.fillStyle = "#222"; g.fillRect(9, 12, 2, 1); g.fillRect(13, 12, 2, 1); // eyes
    return c;
  }

  const skinUrl = (p) => (p && p.skin ? API + p.skin : null);

  function skinViewer(canvas, player) {
    if (!window.skinview3d) return null;
    const v = new skinview3d.SkinViewer({ canvas, width: 270, height: 380 });
    v.zoom = 0.85;
    v.fov = 45;
    v.controls.enableZoom = false;
    v.animation = new skinview3d.IdleAnimation();
    v.playerObject.rotation.y = -0.45;
    const url = skinUrl(player);
    const model = player && player.slim ? "slim" : "default";
    if (url) v.loadSkin(url, { model }).catch(() => v.loadSkin(defaultSkin(), { model }));
    else v.loadSkin(defaultSkin(), { model });
    return v;
  }

  function drawHead(canvas, player) {
    const g = canvas.getContext("2d");
    canvas.width = canvas.height = 8;
    g.imageSmoothingEnabled = false;
    const paint = (img) => { g.clearRect(0, 0, 8, 8); g.drawImage(img, 8, 8, 8, 8, 0, 0, 8, 8); g.drawImage(img, 40, 8, 8, 8, 0, 0, 8, 8); };
    const url = skinUrl(player);
    if (!url) return paint(defaultSkin());
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => paint(img);
    img.onerror = () => paint(defaultSkin());
    img.src = url;
  }

  // ---- profile
  const STAT_LABELS = [
    ["raids", "Raids"], ["survived", "Survived"], ["kia", "Killed in action"], ["mia", "Missing in action"],
    ["kills", "Kills"], ["playerKills", "Player kills"], ["aiKills", "AI kills"], ["pmcKills", "PMC kills"],
    ["bossKills", "Boss kills"], ["deaths", "Deaths"], ["playtimeMin", "Play time"],
  ];

  // ---- item icons (rendered from the mod's models by TAV: AssetWorkbench/awb/web_icons.py)
  // File names: <mat>-<cmd>, <mat>, g-<fnv1a32(att)> for a gun build / loose part, r-<receiver> as the
  // fallback for a build that was never rendered. index.json lists every file, so nothing 404s.
  let ICONS = new Set();
  const iconsReady = fetch("/img/items/index.json", { cache: "default" })
    .then((r) => (r.ok ? r.json() : []))
    .then((a) => { ICONS = new Set(a); })
    .catch(() => {});

  function fnv1a32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, "0");
  }

  function iconName(item) {
    if (!item || !item.mat) return null;
    const want = [];
    if (item.att) {
      want.push(`g-${fnv1a32(item.att)}`);
      const rc = item.att.split("_")[5];
      if (rc && rc !== "null") want.push(`r-${rc}`);
    } else {
      if (item.cmd !== undefined && item.cmd !== null) want.push(`${item.mat}-${item.cmd}`);
      want.push(item.mat);
    }
    return want.find((n) => ICONS.has(n)) || null;
  }

  function itemIcon(item, cls = "icon") {
    const n = iconName(item);
    return n ? el("img", { class: cls, src: `/img/items/${n}.webp`, alt: "", loading: "lazy", decoding: "async" }) : null;
  }

  function slotTile(s) {
    const it = s.item;
    const kids = [el("div", { class: "lab" }, s.label || s.slot)];
    if (!it) {
      return el("div", { class: "slot empty" }, kids, el("div", { class: "pic" }), el("div", { class: "it" }, "Empty"));
    }
    kids.push(el("div", { class: "pic" }, itemIcon(it)));
    kids.push(el("div", { class: "it" }, it.name || it.id || "?"));
    if (it.ammo) kids.push(el("div", { class: "sub" }, `Ammo: ${it.ammo}`));
    if (Array.isArray(it.attachments) && it.attachments.length) {
      kids.push(el("div", { class: "sub" }, it.attachments.map((a) => a.name || a).join(" · ")));
    }
    if (it.count > 1) kids.push(el("div", { class: "sub" }, `x${fmt(it.count)}`));
    if (Array.isArray(it.dur) && it.dur[1] > 0) {
      const pct = Math.max(0, Math.min(100, (100 * it.dur[0]) / it.dur[1]));
      kids.push(el("div", { class: "sub" }, `Durability ${fmt(it.dur[0])} / ${fmt(it.dur[1])}`),
        el("div", { class: "bar" }, el("i", { style: { width: `${pct}%` } })));
    }
    return el("div", { class: "slot", title: it.name || "" }, kids);
  }

  function statsBlock(st) {
    if (!st) return null;
    const tiles = [];
    for (const [k, label] of STAT_LABELS) {
      if (typeof st[k] !== "number") continue;
      const v = k === "playtimeMin" ? `${fmt(Math.round(st[k] / 60))} h` : fmt(st[k]);
      tiles.push(el("div", { class: "stat" }, el("b", {}, v), el("span", {}, label)));
    }
    if (st.raids > 0 && typeof st.survived === "number") {
      tiles.splice(2, 0, el("div", { class: "stat" }, el("b", {}, `${Math.round((100 * st.survived) / st.raids)}%`), el("span", {}, "Survival rate")));
    }
    const deaths = typeof st.deaths === "number" ? st.deaths : (st.kia || 0) + (st.mia || 0);
    if (typeof st.kills === "number" && deaths > 0) {
      tiles.push(el("div", { class: "stat" }, el("b", {}, (st.kills / deaths).toFixed(2)), el("span", {}, "K/D")));
    }
    return tiles.length ? el("div", { class: "box" }, el("h2", {}, "Stats"), el("div", { class: "stats" }, tiles)) : null;
  }

  function stashBlock(stash, title) {
    if (!stash || !Array.isArray(stash.items)) return null;
    const box = el("div", { class: "box" }, el("h2", {}, `${title} `, el("span", { class: "dim" }, `(${stash.items.length} items)`)));
    if (stash.cols > 0 && stash.items.every((i) => typeof i.x === "number")) {
      const CELL = 46;
      const rows = Math.max(stash.rows || 0, ...stash.items.map((i) => i.y + (i.h || 1)));
      const grid = el("div", { class: "stash", style: {
        width: `${stash.cols * CELL + 1}px`, height: `${rows * CELL + 1}px`, backgroundSize: `${CELL}px ${CELL}px` } });
      for (const i of stash.items) {
        const cell = el("div", { class: "cell", title: `${i.name || i.id}${i.count > 1 ? ` x${i.count}` : ""}`, style: {
          left: `${i.x * CELL + 1}px`, top: `${i.y * CELL + 1}px`,
          width: `${(i.w || 1) * CELL - 1}px`, height: `${(i.h || 1) * CELL - 1}px` } });
        const icon = itemIcon(i);
        if (icon) cell.append(icon);
        else cell.append(el("span", { class: "n" }, i.short || i.name || i.id || "?"));
        if (i.count > 1) cell.append(el("span", { class: "c" }, fmt(i.count)));
        grid.append(cell);
      }
      box.append(el("div", { class: "stash-wrap" }, grid));
    } else {
      box.append(el("div", { class: "stash-list" },
        stash.items.map((i) => el("div", {}, `${i.name || i.id}${i.count > 1 ? ` x${fmt(i.count)}` : ""}`))));
    }
    return box;
  }

  function raidsBlock(extra) {
    const raids = extra && Array.isArray(extra.raids) ? extra.raids : [];
    if (!raids.length) return null;
    const rows = raids.map((r) => {
      const mins = Math.max(1, Math.round((r.seconds || 0) / 60));
      const out = r.outcome === "Survived" ? "Survived" : r.outcome === "MIA" ? "Missing in action" : "Killed in action";
      return el("tr", {},
        el("td", {}, ago(r.endMs)),
        el("td", {}, `${r.map || "?"}${r.scav ? " (Scav)" : ""}`),
        el("td", { class: r.outcome === "Survived" ? "ok" : "bad" }, out),
        el("td", {}, r.outcome !== "Survived" && r.detail ? r.detail : ""),
        el("td", { class: "num" }, String(r.kills || 0)),
        el("td", { class: "num" }, `${mins} min`));
    });
    return el("div", { class: "box" }, el("h2", {}, "Recent raids"),
      el("div", { class: "tbl" }, el("table", { class: "raids" },
        el("thead", {}, el("tr", {}, ["When", "Map", "Result", "By", "Kills", "Time"].map((h) => el("th", {}, h)))),
        el("tbody", {}, rows))));
  }

  function moneyBlock(m) {
    if (!m) return null;
    const names = { roubles: "Roubles", dollars: "Dollars", euros: "Euros", tarkcoins: "TarkCoins" };
    const items = Object.entries(m).filter(([, v]) => typeof v === "number")
      .map(([k, v]) => el("span", {}, `${names[k] || k}: `, el("b", {}, fmt(v))));
    return items.length ? el("div", { class: "box" }, el("h2", {}, "Money ", el("span", { class: "dim" }, "(only you see this)")),
      el("div", { class: "money" }, items)) : null;
  }

  async function renderProfile(root, data, opts = {}) {
    await iconsReady;
    const p = data.player;
    const canvas = el("canvas", { "aria-label": `${p.name}'s character` });
    const status = p.online ? [el("span", { class: "dot on" }), "Online now"]
      : [el("span", { class: "dot" }), `Last seen ${ago(p.lastSeen)}`];
    const char = el("div", { class: "char" }, canvas,
      el("div", { class: "name" }, p.name),
      el("div", { class: "meta" }, el("span", { class: "lvl" }, `${p.level || 0}`), " ", p.faction || ""),
      el("div", { class: "meta" }, status),
      p.updated ? el("div", { class: "meta" }, `Updated ${ago(p.updated)}`) : el("div", { class: "meta" }, "No game data yet: join the server once."));

    const right = el("div", { class: "cols" });
    const slots = p.gear && Array.isArray(p.gear.slots) ? p.gear.slots : [];
    if (slots.length) {
      const gearBox = el("div", { class: "box" }, el("h2", {}, "Gear"), el("div", { class: "slots" }, slots.map(slotTile)));
      const cos = p.gear.cosmetics;
      if (cos && typeof cos === "object") {
        const worn = [["uniform", "Uniform"], ["mask", "Mask"], ["hat", "Hat"]].filter(([k]) => cos[k])
          .map(([k, l]) => el("span", { class: "chip" }, el("b", {}, `${l}: `), cos[k].name || cos[k].id));
        if (worn.length) gearBox.append(el("div", { class: "cosm" }, el("span", { class: "dim" }, "Cosmetics "), worn));
      }
      right.append(gearBox);
    }
    const st = statsBlock(p.stats);
    if (st) right.append(st);
    const rb = raidsBlock(p.extra);
    if (rb) right.append(rb);
    if (opts.owner) {
      const mb = moneyBlock(data.money);
      if (mb) right.append(mb);
    }
    const sb = stashBlock(data.stash, opts.owner ? "Your stash" : "Stash");
    if (sb) right.append(sb);
    else if (!opts.owner && !p.stashPublic) right.append(el("p", { class: "dim" }, `${p.name} keeps their stash private.`));
    if (opts.extra) right.append(opts.extra);

    root.replaceChildren(el("div", { class: "profile" }, char, right));
    skinViewer(canvas, p);
  }

  window.Portal = { API, api, el, ago, fmt, who, topbar, renderProfile, drawHead, itemIcon, iconsReady };
})();
