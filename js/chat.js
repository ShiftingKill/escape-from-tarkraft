// tarkraft.net/chat: live chat with the hub and hideouts through api.tarkraft.net (/v1/chat/ws).
// Every value from the server goes on the page with textContent (Portal.el), never as HTML.
(function () {
  "use strict";
  const { api, el, topbar, drawHead, who } = Portal;
  const WS_URL = Portal.API.replace(/^http/, "ws") + "/v1/chat/ws";
  const MAX = 200;
  const HIDDEN_CLOSE_MS = 5 * 60_000;
  const PING_MS = 45_000;
  const KEEP = 300;                       // lines kept on the page

  topbar("chat");
  const list = document.getElementById("chat-list");
  const jump = document.getElementById("chat-jump");
  const statusBox = document.getElementById("chat-status");
  const sendBox = document.getElementById("chat-send");

  let ws = null;
  let you = null;
  let attempt = 0;
  let retryTimer = 0;
  let pingTimer = 0;
  let hiddenTimer = 0;
  let pausedForHidden = false;
  let unseen = 0;
  let nonce = 0;
  let pending = null;                     // {c, text} waiting for "sent"
  let state = "connecting";
  let retryAt = 0;
  let people = null;
  let gameUp = null;
  const blocked = new Set();
  const rows = new Map();                 // id -> row element

  // ---------------------------------------------------------------- icons
  const SVG = "http://www.w3.org/2000/svg";
  function icon(d) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 16 16");
    s.setAttribute("width", "14");
    s.setAttribute("height", "14");
    s.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(SVG, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.6");
    p.setAttribute("stroke-linecap", "round");
    p.setAttribute("stroke-linejoin", "round");
    s.append(p);
    return s;
  }
  const FLAG = "M3.5 14V2.5M3.5 3h8l-1.6 2.8L11.5 8.5h-8";
  const BIN = "M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4";
  const DOWN = "M8 3v10M3.5 8.5 8 13l4.5-4.5";

  // ---------------------------------------------------------------- status line
  function renderStatus() {
    const dot = el("span", { class: `dot${state === "open" ? " on" : ""}` });
    let text;
    if (state === "open") text = "Live";
    else if (state === "connecting") text = "Connecting...";
    else if (state === "paused") text = "Paused while this tab was in the background";
    else if (state === "waiting") text = `Reconnecting in ${Math.max(1, Math.round((retryAt - Date.now()) / 1000))} s`;
    else text = "Offline";
    const parts = [el("span", { class: "chat-st" }, dot, text)];
    if (state === "waiting" || state === "paused") {
      parts.push(el("button", { type: "button", class: "linkish", onclick: () => connect() }, "Reconnect now"));
    }
    if (state === "open" && people !== null) parts.push(el("span", {}, `${people} on this page`));
    if (state === "open" && gameUp === false) parts.push(el("span", { class: "chat-warn" }, "Game server not linked right now"));
    statusBox.replaceChildren(...parts);
  }
  setInterval(() => { if (state === "waiting") renderStatus(); }, 1000);

  // ---------------------------------------------------------------- messages
  function nearBottom() {
    return list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  }

  function toBottom() {
    list.scrollTop = list.scrollHeight;
    unseen = 0;
    jump.hidden = true;
  }

  function timeLabel(ts) {
    const d = new Date(ts);
    const hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toDateString() === new Date().toDateString() ? hm : `${d.toLocaleDateString([], { month: "short", day: "numeric" })} ${hm}`;
  }

  function row(m) {
    const face = el("canvas", { class: "chat-face", "aria-hidden": "true" });
    drawHead(face, !m.hidden && m.uuid ? { skin: `/v1/skin/${m.uuid}.png` } : null);
    const name = m.hidden
      ? el("span", { class: "chat-name" }, m.name)
      : el("a", { class: "chat-name", href: `/players/?n=${encodeURIComponent(m.name)}` }, m.name);
    const tag = el("span", { class: `chat-tag ${m.src === "web" ? "web" : "game"}` }, m.src === "web" ? "Web" : "In game");
    const time = el("time", { class: "chat-time", datetime: new Date(m.ts).toISOString(), title: new Date(m.ts).toLocaleString() }, timeLabel(m.ts));
    const tools = el("span", { class: "chat-tools" });
    if (you && m.uuid !== you.uuid) {
      tools.append(el("button", { type: "button", class: "chat-tool", title: "Report", "aria-label": `Report message from ${m.name}`,
        onclick: () => confirmRow(r, "Report this message to staff?", "Report", () => report(m)) }, icon(FLAG)));
    }
    if (you && you.staff) {
      tools.append(el("button", { type: "button", class: "chat-tool", title: "Remove", "aria-label": `Remove message from ${m.name}`,
        onclick: () => confirmRow(r, "Remove this message for everyone on the site?", "Remove", () => removeMsg(m)) }, icon(BIN)));
    }
    const r = el("div", { class: "chat-row", "data-id": String(m.id) }, face,
      el("div", { class: "chat-body" },
        el("div", { class: "chat-meta" }, name, tag, time, tools),
        el("div", { class: "chat-text" }, m.text)));
    if (m.uuid && blocked.has(m.uuid)) r.hidden = true;
    r.dataset.uuid = m.uuid || "";
    return r;
  }

  function confirmRow(r, question, label, action) {
    r.querySelector(".chat-confirm")?.remove();
    const err = el("span", { class: "chat-err", role: "alert" });
    const yes = el("button", { type: "button", class: "btn small" }, label);
    const no = el("button", { type: "button", class: "btn alt small" }, "Cancel");
    const box = el("div", { class: "chat-confirm" }, el("span", {}, question), yes, no, err);
    no.addEventListener("click", () => box.remove());
    yes.addEventListener("click", async () => {
      yes.disabled = no.disabled = true;
      try {
        await action();
        box.replaceChildren(el("span", { class: "dim" }, label === "Report" ? "Reported. Thanks, staff will look at it." : "Removed."));
        setTimeout(() => box.remove(), 4000);
      } catch (e) {
        err.textContent = e.message;
        yes.disabled = no.disabled = false;
      }
    });
    r.querySelector(".chat-body").append(box);
    yes.focus();
  }

  const report = (m) => api("/v1/chat/report", { body: { id: m.id } });
  const removeMsg = (m) => api("/v1/chat/remove", { body: { id: m.id } });

  function add(m, fromHistory) {
    if (!m || rows.has(m.id)) return;
    const stick = fromHistory || nearBottom();
    const r = row(m);
    rows.set(m.id, r);
    list.append(r);
    while (rows.size > KEEP) {
      const [id, old] = rows.entries().next().value;
      old.remove();
      rows.delete(id);
    }
    if (stick) toBottom();
    else if (!r.hidden) {
      unseen++;
      jump.replaceChildren(icon(DOWN), ` ${unseen} new message${unseen === 1 ? "" : "s"}`);
      jump.hidden = false;
    }
  }

  function drop(id) {
    const r = rows.get(id);
    if (!r) return;
    r.remove();
    rows.delete(id);
  }

  function emptyState() {
    if (!rows.size) list.replaceChildren(el("p", { class: "dim chat-empty" }, "No messages in the last 2 days. Say hi."));
  }

  // Touch screens have no hover: a tap on a line shows its report / remove buttons.
  list.addEventListener("click", (e) => {
    if (e.target.closest("a, button, .chat-confirm")) return;
    const r = e.target.closest(".chat-row");
    for (const o of list.querySelectorAll(".chat-row.open")) if (o !== r) o.classList.remove("open");
    if (r) r.classList.toggle("open");
  });
  jump.addEventListener("click", toBottom);
  list.addEventListener("scroll", () => { if (nearBottom()) { unseen = 0; jump.hidden = true; } }, { passive: true });

  // ---------------------------------------------------------------- send box
  const input = el("input", { type: "text", id: "chat-input", maxlength: String(MAX * 2), autocomplete: "off",
    placeholder: "Say something to the hub", "aria-describedby": "chat-count chat-send-err" });
  const count = el("span", { class: "chat-count", id: "chat-count", "aria-live": "off" }, `0 / ${MAX}`);
  const sendBtn = el("button", { type: "submit", class: "btn" }, "Send");
  const sendErr = el("div", { class: "chat-err", id: "chat-send-err", role: "alert" });
  const form = el("form", { class: "chat-form", novalidate: true },
    el("label", { class: "sr-only", for: "chat-input" }, "Message"), input, count, sendBtn);

  function chars(s) { return [...s.trim()].length; }
  function updateCount() {
    const n = chars(input.value);
    count.textContent = `${n} / ${MAX}`;
    count.classList.toggle("over", n > MAX);
    sendBtn.disabled = !ws || ws.readyState !== 1 || n === 0 || n > MAX || !!pending;
  }
  input.addEventListener("input", () => { sendErr.textContent = ""; updateCount(); });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || chars(text) > MAX || !ws || ws.readyState !== 1 || pending) return;
    pending = { c: String(++nonce), text };
    ws.send(JSON.stringify({ t: "send", text, c: pending.c }));
    updateCount();
    setTimeout(() => { if (pending && pending.c === String(nonce)) { pending = null; updateCount(); } }, 8000);
  });

  function renderSendBox() {
    if (!you) {
      sendBox.replaceChildren(el("div", { class: "chat-login" },
        "You're reading as a guest. To chat, type ", el("code", {}, "/web"), " in game and open the link, or ",
        el("a", { href: "/login/" }, "log in"), "."));
      return;
    }
    sendBox.replaceChildren(form, sendErr);
    updateCount();
  }

  // ---------------------------------------------------------------- socket
  function connect() {
    clearTimeout(retryTimer);
    if (ws && ws.readyState <= 1) return;
    pausedForHidden = false;
    state = "connecting";
    renderStatus();
    let sock;
    try {
      sock = new WebSocket(WS_URL);
    } catch {
      return retry();
    }
    ws = sock;
    sock.addEventListener("open", () => {
      state = "open";
      renderStatus();
      clearInterval(pingTimer);
      pingTimer = setInterval(() => { if (sock.readyState === 1) sock.send("ping"); }, PING_MS);
      updateCount();
    });
    sock.addEventListener("message", (ev) => {
      if (ev.data === "pong" || typeof ev.data !== "string") return;
      let f;
      try { f = JSON.parse(ev.data); } catch { return; }
      onFrame(f);
    });
    sock.addEventListener("close", () => {
      clearInterval(pingTimer);
      if (ws !== sock) return;
      ws = null;
      pending = null;
      updateCount();
      if (pausedForHidden) { state = "paused"; renderStatus(); return; }
      retry();
    });
  }

  function retry() {
    attempt++;
    // 1 s doubling to 60 s, with jitter, so a restart doesn't bring every tab back at once
    const base = Math.min(60_000, 1000 * 2 ** Math.min(6, attempt - 1));
    const wait = base / 2 + Math.random() * base / 2;
    retryAt = Date.now() + wait;
    state = navigator.onLine === false ? "offline" : "waiting";
    renderStatus();
    retryTimer = setTimeout(() => connect(), wait);
  }

  function onFrame(f) {
    switch (f.t) {
      case "hello": {
        const first = you === null && !rows.size;
        attempt = 0;
        you = f.you || null;
        if ((you && you.name) !== (who.get() || null)) {   // the top bar's login hint was stale
          who.set(you ? you.name : null);
          topbar("chat");
        }
        people = f.n;
        gameUp = f.game;
        list.replaceChildren();
        rows.clear();
        for (const m of f.msgs || []) add(m, true);
        emptyState();
        renderSendBox();
        renderStatus();
        if (first && you) loadBlocks();
        break;
      }
      case "msg":
        list.querySelector(".chat-empty")?.remove();
        add(f.m, false);
        break;
      case "del":
        drop(f.id);
        break;
      case "n":
        people = f.n;
        gameUp = f.game;
        renderStatus();
        break;
      case "sent":
        if (pending && f.c === pending.c) {
          input.value = "";
          pending = null;
          updateCount();
          toBottom();
        }
        break;
      case "err":
        if (!f.c || (pending && f.c === pending.c)) pending = null;
        sendErr.textContent = f.m || "Couldn't send that.";
        updateCount();
        break;
      default:
        break;
    }
  }

  /** Lines from players you blocked stay hidden on this page. No list (or no endpoint yet) = nothing hidden. */
  async function loadBlocks() {
    try {
      const b = await api("/v1/blocks");
      const arr = Array.isArray(b) ? b : (b && (b.players || b.blocks || b.blocked)) || [];
      for (const x of arr) {
        const u = typeof x === "string" ? x : x && x.uuid;
        if (u) blocked.add(u);
      }
      for (const r of rows.values()) if (r.dataset.uuid && blocked.has(r.dataset.uuid)) r.hidden = true;
    } catch { /* not there or logged out */ }
  }

  // Background tabs: close after 5 minutes hidden, come back on return.
  document.addEventListener("visibilitychange", () => {
    clearTimeout(hiddenTimer);
    if (document.hidden) {
      hiddenTimer = setTimeout(() => {
        pausedForHidden = true;
        clearTimeout(retryTimer);
        if (ws) ws.close(1000, "tab hidden");
        else { state = "paused"; renderStatus(); }
      }, HIDDEN_CLOSE_MS);
    } else if (pausedForHidden || state === "paused") {
      connect();
    }
  });
  window.addEventListener("online", () => { if (!ws) connect(); });

  list.replaceChildren(el("p", { class: "dim chat-empty" }, "Loading chat..."));
  renderStatus();
  connect();
})();
