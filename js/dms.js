// Direct messages: the /inbox/ page and the "Message" button on profiles (window.TarkDms).
// All text from the API goes on the page through Portal.el / textContent.
(function () {
  "use strict";
  const { api, el, who } = Portal;
  const MAX = 1000;
  const POLL_MS = 60_000;
  const GROUP_GAP = 5 * 60_000;
  const touch = matchMedia("(pointer: coarse)").matches;
  const narrow = matchMedia("(max-width: 760px)");

  // ---------------------------------------------------------------- small helpers
  const SVG = "http://www.w3.org/2000/svg";
  const ICONS = {
    compose: ["M4 20h4L19 9l-4-4L4 16v4z", "M13.5 6.5l4 4"],
    gear: ["M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
      "M19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L4.6 9.3l2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.4a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z"],
    back: ["M15 5l-7 7 7 7"],
    refresh: ["M20 11a8 8 0 1 0-2.3 5.7", "M20 5v6h-6"],
    more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
    send: ["M4 12l16-8-6 16-2.5-6.5L4 12z", "M11.5 13.5L20 4"],
    close: ["M6 6l12 12", "M18 6L6 18"],
    mail: ["M3 6h18v12H3z", "M3 7l9 6 9-6"],
  };

  function icon(name, size = 20) {
    const s = document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("width", size);
    s.setAttribute("height", size);
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", name === "more" ? "3.2" : "1.9");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true");
    s.setAttribute("focusable", "false");
    for (const d of ICONS[name]) {
      const p = document.createElementNS(SVG, "path");
      p.setAttribute("d", d);
      s.append(p);
    }
    return s;
  }

  const iconBtn = (name, label, onclick, cls = "") =>
    el("button", { type: "button", class: `dm-ib ${cls}`, "aria-label": label, title: label, onclick }, icon(name));

  function head(player, cls = "dm-head") {
    const c = el("canvas", { class: cls, "aria-hidden": "true" });
    Portal.drawHead(c, player || {});
    return c;
  }

  const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  function shortWhen(ms) {
    const now = Date.now();
    const s = (now - ms) / 1000;
    if (s < 60) return "now";
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (sameDay(ms, now)) return `${Math.floor(s / 3600)}h`;
    if (s < 6 * 86400) return new Date(ms).toLocaleDateString([], { weekday: "short" });
    const d = new Date(ms);
    return d.toLocaleDateString([], d.getFullYear() === new Date().getFullYear()
      ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
  }

  function dayLabel(ms) {
    const now = Date.now();
    if (sameDay(ms, now)) return "Today";
    if (sameDay(ms, now - 86_400_000)) return "Yesterday";
    const d = new Date(ms);
    const opts = { weekday: "long", month: "long", day: "numeric" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString([], opts);
  }

  const chars = (s) => [...s.trim()].length;

  /** A modal question. Resolves to true / the picked value, or null when cancelled. */
  function ask({ title, text, ok, danger, choices }) {
    return new Promise((resolve) => {
      let pick = null;
      const body = [el("h2", {}, title)];
      if (text) body.push(el("p", { class: "dim" }, text));
      if (choices) {
        const fs = el("fieldset", { class: "dm-choices" }, el("legend", { class: "sr" }, title));
        choices.forEach(([v, label], i) => {
          const r = el("input", { type: "radio", name: "dm-choice", value: v, checked: i === 0 });
          r.addEventListener("change", () => { pick = v; });
          fs.append(el("label", {}, r, label));
        });
        pick = choices[0][0];
        body.push(fs);
      }
      const d = el("dialog", { class: "dm-dialog", "aria-label": title });
      const done = (v) => { d.close(); d.remove(); resolve(v); };
      d.append(...body, el("div", { class: "dm-dialog-btns" },
        el("button", { type: "button", class: "btn alt", onclick: () => done(null) }, "Cancel"),
        el("button", { type: "button", class: danger ? "btn danger" : "btn", onclick: () => done(choices ? pick : true) }, ok)));
      d.addEventListener("cancel", (e) => { e.preventDefault(); done(null); });
      document.body.append(d);
      d.showModal();
    });
  }

  let toastTimer = 0;
  function toast(text, err) {
    let t = document.querySelector(".dm-toast");
    if (!t) { t = el("div", { class: "dm-toast", role: "status" }); document.body.append(t); }
    t.textContent = text;
    t.classList.toggle("err", !!err);
    t.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("on"), 3500);
  }

  // ---------------------------------------------------------------- inbox page
  function mountInbox(root) {
    if (!who.get()) return loggedOut(root);

    const S = {
      box: "inbox", convos: [], next: null, requests: 0, dmFrom: "everyone",
      cur: null,        // {id|null, peer, request, peerAccepted, seen, iBlocked, left}
      msgs: [], more: false, loadingOlder: false,
      drafts: new Map(), sending: false, pending: null, pollT: 0, lastFetch: 0,
    };

    // left: list
    const tabInbox = el("button", { type: "button", role: "tab", class: "on", "aria-selected": "true", onclick: () => setBox("inbox") }, "Inbox");
    const reqCount = el("span", { class: "dm-count", hidden: true });
    const tabReq = el("button", { type: "button", role: "tab", "aria-selected": "false", onclick: () => setBox("requests") }, "Requests", reqCount);
    const listEl = el("ul", { class: "dm-list", "aria-label": "Conversations" });
    const moreBtn = el("button", { type: "button", class: "btn alt dm-more", hidden: true, onclick: () => loadList(true) }, "Load more");
    const newName = el("input", { type: "text", id: "dm-new-name", maxlength: "20", autocomplete: "off", spellcheck: "false", placeholder: "Player name" });
    const newErr = el("p", { class: "dm-err", role: "alert" });
    const newForm = el("form", { class: "dm-panel", hidden: true },
      el("label", { for: "dm-new-name" }, "New message to"),
      el("div", { class: "dm-row-in" }, newName, el("button", { type: "submit", class: "btn" }, "Next")), newErr);
    newForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const n = newName.value.trim();
      if (!n) return newName.focus();
      startWith(n, newErr).then((ok) => { if (ok) { newForm.hidden = true; newName.value = ""; } });
    });
    const setPanel = el("div", { class: "dm-panel", hidden: true });
    const sideEl = el("section", { class: "dm-side", "aria-label": "Conversations" },
      el("div", { class: "dm-side-head" }, el("h1", {}, "Messages"),
        iconBtn("gear", "Message settings", () => toggle(setPanel)),
        iconBtn("compose", "New message", () => { toggle(newForm); if (!newForm.hidden) newName.focus(); })),
      newForm, setPanel,
      el("div", { class: "dm-tabs", role: "tablist" }, tabInbox, tabReq),
      listEl, moreBtn);

    // right: thread
    const threadEl = el("section", { class: "dm-thread", "aria-label": "Conversation" });
    const shell = el("div", { class: "dm" }, sideEl, threadEl);
    root.replaceChildren(shell);
    emptyThread();

    function toggle(panel) {
      const open = panel.hidden;
      newForm.hidden = true; setPanel.hidden = true;
      panel.hidden = !open;
      if (panel === setPanel && open) renderSettings();
    }

    function renderSettings() {
      const opts = [["everyone", "Everyone"], ["following", "People I follow"], ["none", "Nobody"]];
      const status = el("p", { class: "dm-err", role: "status" });
      const fs = el("fieldset", {}, el("legend", {}, "Who can message you"));
      for (const [v, label] of opts) {
        const r = el("input", { type: "radio", name: "dm-from", value: v, checked: S.dmFrom === v });
        r.addEventListener("change", async () => {
          status.textContent = "Saving...";
          try {
            const res = await api("/v1/dms/settings", { body: { dmFrom: v } });
            S.dmFrom = res.dmFrom;
            status.textContent = "Saved.";
          } catch (e) {
            status.textContent = e.message;
            renderSettings();
          }
        });
        fs.append(el("label", {}, r, label));
      }
      setPanel.replaceChildren(fs,
        el("p", { class: "dim small" }, "People you already talk with can keep messaging you. New messages from people you don't follow go to Requests."),
        status);
    }

    function setBox(box) {
      if (S.box === box) return;
      S.box = box;
      tabInbox.classList.toggle("on", box === "inbox");
      tabReq.classList.toggle("on", box === "requests");
      tabInbox.setAttribute("aria-selected", String(box === "inbox"));
      tabReq.setAttribute("aria-selected", String(box === "requests"));
      loadList();
    }

    async function loadList(more) {
      const qs = new URLSearchParams({ box: S.box });
      if (more && S.next) qs.set("before", S.next);
      if (!more && !S.convos.length) listEl.replaceChildren(el("li", { class: "dm-note" }, "Loading..."));
      try {
        const d = await api(`/v1/dms?${qs}`);
        S.convos = more ? S.convos.concat(d.convos) : d.convos;
        S.next = d.next;
        if (!more) {
          S.requests = d.requests;
          S.dmFrom = d.dmFrom || S.dmFrom;
          if (d.me) who.set(d.me.name);
        }
        renderList();
        moreBtn.hidden = !d.more;
      } catch (e) {
        if (e.status === 401) { who.set(null); return loggedOut(root); }
        listEl.replaceChildren(el("li", { class: "dm-note err" }, e.message,
          el("button", { type: "button", class: "btn alt", onclick: () => loadList() }, "Try again")));
      }
    }

    function renderList() {
      reqCount.hidden = !S.requests;
      reqCount.textContent = S.requests > 99 ? "99+" : String(S.requests);
      if (!S.convos.length) {
        listEl.replaceChildren(S.box === "inbox"
          ? el("li", { class: "dm-empty" }, el("b", {}, "No messages yet"),
            el("span", {}, "Message any player by name. Only the two of you can read it."),
            el("button", { type: "button", class: "btn", onclick: () => { toggle(newForm); newName.focus(); } }, "New message"))
          : el("li", { class: "dm-empty" }, el("b", {}, "No message requests"),
            el("span", {}, "The first message from someone you don't follow lands here. They can't see that you read it until you accept.")));
        return;
      }
      listEl.replaceChildren(...S.convos.map((c) => {
        const active = S.cur && S.cur.id === c.id;
        const prev = c.last ? `${c.last.mine ? "You: " : ""}${c.last.text}` : "No messages";
        const unread = c.unread > 0 && !active;
        return el("li", {}, el("button", {
          type: "button", class: `dm-item${active ? " on" : ""}${unread ? " unread" : ""}`,
          "aria-current": active ? "true" : null, onclick: () => openConvo(c.id, c.peer, true),
        }, head(c.peer),
        el("span", { class: "dm-item-main" },
          el("span", { class: "dm-item-top" }, el("span", { class: "dm-item-name" }, c.peer.name),
            c.last ? el("time", { datetime: new Date(c.last.at).toISOString(), title: new Date(c.last.at).toLocaleString() }, shortWhen(c.last.at)) : null),
          el("span", { class: "dm-item-prev" }, prev)),
        unread ? el("span", { class: "dm-dot", "aria-label": "Unread" }) : null));
      }));
    }

    // ---- thread
    function emptyThread() {
      stopPoll();
      S.cur = null;
      shell.classList.remove("open");
      threadEl.replaceChildren(el("div", { class: "dm-empty dm-pick" }, icon("mail", 40), el("b", {}, "Your messages"),
        el("span", {}, "Pick a conversation, or start a new one."),
        el("button", { type: "button", class: "btn", onclick: () => { newForm.hidden = false; setPanel.hidden = true; newName.focus(); } }, "New message")));
    }

    function setUrl(id, push) {
      const url = id ? `/inbox/?c=${id}` : "/inbox/";
      if (location.pathname + location.search === url) return;
      history[push ? "pushState" : "replaceState"]({ c: id || null, pushed: !!push || !!(history.state && history.state.pushed) }, "", url);
    }

    async function startWith(name, errEl) {
      if (errEl) errEl.textContent = "";
      try {
        const d = await api(`/v1/dms/with/${encodeURIComponent(name)}`);
        if (d.convo) await openConvo(d.convo, d.peer, true);
        else openDraft(d.peer);
        return true;
      } catch (e) {
        if (errEl) errEl.textContent = e.message;
        else threadError(e.message);
        return false;
      }
    }

    function threadError(text) {
      stopPoll();
      shell.classList.add("open");
      threadEl.replaceChildren(el("div", { class: "dm-thread-head" }, iconBtn("back", "Back to conversations", backToList, "dm-back")),
        el("div", { class: "dm-empty dm-pick" }, el("b", {}, text), el("a", { href: "/inbox/" }, "Back to your inbox")));
    }

    function openDraft(peer) {
      saveDraft();
      S.cur = { id: null, peer, request: false, peerAccepted: false, seen: 0, iBlocked: false, left: 3 };
      S.msgs = []; S.more = false;
      history.replaceState({ c: null }, "", `/inbox/?to=${encodeURIComponent(peer.name)}`);
      renderThread(true);
      renderList();
    }

    async function openConvo(id, peer, push) {
      saveDraft();
      const wasUnread = S.convos.some((c) => c.id === id && c.unread > 0);
      S.cur = { id, peer: peer || { name: "" }, request: false, peerAccepted: true, seen: 0, iBlocked: false, left: null };
      S.msgs = []; S.more = false;
      setUrl(id, push);
      renderThread(true, true);
      const ok = await fetchThread(true);
      if (!ok) return;
      // opened from a link: show the list it lives in
      if (S.cur.request && S.box === "inbox" && !S.convos.some((c) => c.id === id)) setBox("requests");
      for (const c of S.convos) if (c.id === id) c.unread = 0;
      renderList();
      if (wasUnread) Portal.refreshBadges();
      startPoll();
    }

    /** Newest page; merges into what's loaded so older pages stay. Returns false if the thread is gone. */
    async function fetchThread(first) {
      const id = S.cur && S.cur.id;
      if (!id) return false;
      try {
        const d = await api(`/v1/dms/${id}`);
        if (!S.cur || S.cur.id !== id) return false;
        S.lastFetch = Date.now();
        const before = S.msgs.length ? S.msgs[S.msgs.length - 1].id : 0;
        Object.assign(S.cur, d.convo);
        const page = d.messages;
        if (first) { S.msgs = page; S.more = d.more; }
        else {
          const oldest = page.length ? page[0].id : Infinity;
          S.msgs = (d.more ? S.msgs.filter((m) => m.id < oldest) : []).concat(page);
          if (!d.more) S.more = false;
        }
        const newest = S.msgs[S.msgs.length - 1];
        const item = S.convos.find((c) => c.id === id);
        if (item && newest && newest.id !== before) {
          item.last = { text: newest.text.replace(/\s+/g, " ").slice(0, 140), at: newest.at, mine: newest.mine };
          item.unread = 0;
          renderList();
        }
        renderThread(first);
        return true;
      } catch (e) {
        if (e.status === 401) { who.set(null); loggedOut(root); return false; }
        if (e.status === 404) { threadError("This conversation isn't available."); return false; }
        if (first) threadError(e.message);
        else toast(e.message, true);
        return false;
      }
    }

    async function loadOlder(btn) {
      if (S.loadingOlder || !S.msgs.length) return;
      S.loadingOlder = true;
      btn.disabled = true;
      btn.textContent = "Loading...";
      const id = S.cur.id;
      const scroller = threadEl.querySelector(".dm-msgs");
      const fromBottom = scroller.scrollHeight - scroller.scrollTop;
      try {
        const d = await api(`/v1/dms/${id}?before=${S.msgs[0].id}`);
        if (S.cur.id !== id) return;
        S.msgs = d.messages.concat(S.msgs);
        S.more = d.more;
        renderMessages();
        scroller.scrollTop = scroller.scrollHeight - fromBottom;
      } catch (e) {
        toast(e.message, true);
      } finally {
        S.loadingOlder = false;
        btn.disabled = false;
        btn.textContent = "Load older messages";
      }
    }

    let ta = null;   // the composer of the open thread

    function saveDraft() {
      if (!S.cur || !ta) return;
      const key = S.cur.id || `to:${S.cur.peer.name}`;
      if (ta.value.trim()) S.drafts.set(key, ta.value); else S.drafts.delete(key);
    }

    function backToList() {
      saveDraft();
      if (history.state && history.state.pushed && history.state.c) { history.back(); return; }
      emptyThread();
      setUrl(null, false);
      renderList();
    }

    function renderThread(scrollBottom, loading) {
      const cur = S.cur;
      if (!shell.classList.contains("open")) {
        shell.classList.add("open");
        // phones: the thread takes the whole screen, so bring all of it into view
        if (narrow.matches) shell.scrollIntoView({ block: "end" });
      }
      const scroller = threadEl.querySelector(".dm-msgs");
      const nearBottom = !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
      const wantsTa = !cur.iBlocked && !(cur.id && !cur.peerAccepted && cur.left === 0);
      const keepTa = wantsTa && ta && threadEl.contains(ta) && ta.dataset.key === String(cur.id || `to:${cur.peer.name}`);

      const menuBtn = cur.id ? iconBtn("more", "Conversation options", (e) => convoMenu(e.currentTarget)) : null;
      const headEl = el("div", { class: "dm-thread-head" },
        iconBtn("back", "Back to conversations", backToList, "dm-back"),
        el("a", { class: "dm-peer", href: `/players/?n=${encodeURIComponent(cur.peer.name)}` }, head(cur.peer), el("b", {}, cur.peer.name)),
        cur.id ? iconBtn("refresh", "Check for new messages", () => fetchThread(false)) : null, menuBtn);

      const banners = [];
      if (cur.iBlocked) {
        banners.push(el("div", { class: "dm-banner" }, el("span", {}, `You blocked ${cur.peer.name}. Neither of you can send messages here.`),
          el("button", { type: "button", class: "btn alt", onclick: () => setBlock(false) }, "Unblock")));
      } else if (cur.request) {
        banners.push(el("div", { class: "dm-banner" },
          el("span", {}, `${cur.peer.name} wants to message you. They won't see that you read this until you accept or reply.`),
          el("span", { class: "dm-banner-btns" },
            el("button", { type: "button", class: "btn", onclick: acceptReq }, "Accept"),
            el("button", { type: "button", class: "btn alt", onclick: () => deleteConvo(true) }, "Delete"),
            el("button", { type: "button", class: "btn alt danger-text", onclick: () => setBlock(true, true) }, "Block"))));
      } else if (cur.id && !cur.peerAccepted && cur.left !== null && S.msgs.some((m) => m.mine)) {
        banners.push(el("div", { class: "dm-banner quiet" }, el("span", {},
          cur.left > 0 ? `Sent as a message request. You can send ${cur.left} more until ${cur.peer.name} accepts.`
            : `Sent as a message request. You can send more once ${cur.peer.name} accepts.`)));
      }

      const msgs = el("div", { class: "dm-msgs", role: "log", "aria-live": "polite", "aria-label": `Messages with ${cur.peer.name}`, tabindex: "0" });
      if (keepTa) {
        // keep the composer node itself so typing and focus aren't interrupted by a refresh
        const form = ta.closest(".dm-compose");
        ta.placeholder = cur.request ? "Reply to accept" : "Write a message";
        for (const ch of [...threadEl.children]) if (ch !== form) ch.remove();
        form.before(headEl, ...banners, msgs);
      } else {
        threadEl.replaceChildren(headEl, ...banners, msgs, composer());
      }
      if (loading) msgs.append(el("p", { class: "dm-note" }, "Loading..."));
      else renderMessages();
      if (scrollBottom || nearBottom) msgs.scrollTop = msgs.scrollHeight;
      else if (scroller) msgs.scrollTop = scroller.scrollTop;
    }

    function renderMessages() {
      const box = threadEl.querySelector(".dm-msgs");
      if (!box) return;
      const cur = S.cur;
      const out = [];
      if (S.more) out.push(el("button", { type: "button", class: "btn alt dm-older", onclick: (e) => loadOlder(e.currentTarget) }, "Load older messages"));
      const all = S.pending ? S.msgs.concat([S.pending]) : S.msgs;
      if (!all.length) {
        out.push(el("div", { class: "dm-empty dm-start" }, head(cur.peer, "dm-head big"), el("b", {}, cur.peer.name),
          el("span", {}, cur.id ? "No messages here yet." : `Say hi to ${cur.peer.name}. If they don't follow you, it goes to their message requests first.`)));
      }
      const lastMine = [...S.msgs].reverse().find((m) => m.mine);
      let group = null;
      all.forEach((m, i) => {
        const prev = all[i - 1];
        const next = all[i + 1];
        if (!prev || !sameDay(prev.at, m.at)) out.push(el("div", { class: "dm-day" }, el("span", {}, dayLabel(m.at))));
        const startsGroup = !prev || prev.mine !== m.mine || m.at - prev.at > GROUP_GAP || !sameDay(prev.at, m.at);
        const endsGroup = !next || next.mine !== m.mine || next.at - m.at > GROUP_GAP || !sameDay(next.at, m.at);
        if (startsGroup) { group = el("div", { class: `dm-group ${m.mine ? "mine" : "theirs"}` }); out.push(group); }
        const bubble = el("div", { class: `dm-bubble${startsGroup ? " first" : ""}${endsGroup ? " last" : ""}${m.pending ? " pending" : ""}`,
          title: new Date(m.at).toLocaleString() }, m.text);
        const row = el("div", { class: "dm-msg" }, bubble,
          m.pending ? null : el("button", { type: "button", class: "dm-act", "aria-label": m.mine ? "Message options" : `Options for ${cur.peer.name}'s message`,
            onclick: (e) => msgMenu(e.currentTarget, m) }, icon("more", 16)));
        group.append(row);
        if (endsGroup) {
          const meta = [m.pending ? "Sending..." : clock(m.at)];
          if (!m.pending && lastMine && m.id === lastMine.id && cur.seen >= m.id) meta.push("Seen");
          group.append(el("div", { class: "dm-meta" }, meta.join(" · ")));
        } else if (!m.pending && lastMine && m.id === lastMine.id && cur.seen >= m.id) {
          group.append(el("div", { class: "dm-meta" }, "Seen"));
        }
      });
      box.replaceChildren(...out);
    }

    function composer() {
      const cur = S.cur;
      if (cur.iBlocked) return el("div", { class: "dm-compose off" }, el("span", { class: "dim" }, "Unblock to send messages."));
      if (cur.id && !cur.peerAccepted && cur.left === 0) {
        return el("div", { class: "dm-compose off" }, el("span", { class: "dim" }, `Waiting for ${cur.peer.name} to accept your request.`));
      }
      const key = String(cur.id || `to:${cur.peer.name}`);
      ta = el("textarea", { rows: "1", maxlength: String(MAX + 200), placeholder: cur.request ? "Reply to accept" : "Write a message",
        "aria-label": `Message ${cur.peer.name}`, "data-key": key });
      ta.value = S.drafts.get(cur.id || `to:${cur.peer.name}`) || "";
      const count = el("span", { class: "dm-chars", "aria-live": "polite" });
      const err = el("p", { class: "dm-err", role: "alert" });
      const sendBtn = el("button", { type: "submit", class: "btn dm-send", "aria-label": "Send" }, icon("send", 18), el("span", {}, "Send"));
      const form = el("form", { class: "dm-compose" }, el("div", { class: "dm-compose-row" }, ta, sendBtn), el("div", { class: "dm-compose-foot" }, err, count));
      const grow = () => {
        ta.style.height = "auto";
        const h = ta.scrollHeight + 2;   // + borders (border-box)
        ta.style.height = `${Math.min(h, 180)}px`;
        ta.style.overflowY = h > 180 ? "auto" : "hidden";
        const n = chars(ta.value);
        count.textContent = n > MAX - 150 ? `${n} / ${MAX}` : "";
        count.classList.toggle("over", n > MAX);
        sendBtn.disabled = S.sending || n === 0 || n > MAX;
      };
      ta.addEventListener("input", () => { err.textContent = ""; grow(); });
      ta.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
      });
      form.addEventListener("submit", (e) => { e.preventDefault(); send(err, grow); });
      requestAnimationFrame(() => { grow(); if (!touch) ta.focus(); });
      return form;
    }

    async function send(err, grow) {
      const cur = S.cur;
      const text = ta.value;
      const n = chars(text);
      if (!n || n > MAX || S.sending) return;
      S.sending = true;
      S.pending = { id: Infinity, mine: true, text: text.trim(), at: Date.now(), pending: true };
      grow();
      renderMessages();
      scrollBottom();
      try {
        const body = cur.id ? { convo: cur.id, text } : { to: cur.peer.uuid, text };
        const d = await api("/v1/dms/send", { body });
        S.pending = null;
        if (ta.value === text) ta.value = "";
        S.drafts.delete(cur.id || `to:${cur.peer.name}`);
        const wasNew = !cur.id;
        if (wasNew) { cur.id = d.convo; ta.dataset.key = String(d.convo); setUrl(d.convo, false); }
        S.msgs.push(d.message);
        cur.request = false;
        bumpList(cur, d.message, wasNew);
        renderThread(false);
        scrollBottom();
        fetchThread(false);
        startPoll();
      } catch (e) {
        S.pending = null;
        renderMessages();
        err.textContent = e.message;   // the draft stays in the box
      } finally {
        S.sending = false;
        grow();
      }
    }

    function scrollBottom() {
      const box = threadEl.querySelector(".dm-msgs");
      if (box) box.scrollTop = box.scrollHeight;
    }

    function bumpList(cur, m, wasNew) {
      const i = S.convos.findIndex((c) => c.id === cur.id);
      if (i < 0) { if (S.box === "inbox" || wasNew) { setBox("inbox"); loadList(); } return; }
      const c = S.convos.splice(i, 1)[0];
      c.last = { text: m.text.replace(/\s+/g, " ").slice(0, 140), at: m.at, mine: true };
      c.request = false;
      if (S.box === "requests") { S.requests = Math.max(0, S.requests - 1); setBox("inbox"); return; }
      S.convos.unshift(c);
      renderList();
    }

    // ---- menus and actions
    let openMenu = null;
    function closeMenu() { if (openMenu) { openMenu.remove(); openMenu = null; } }
    document.addEventListener("click", (e) => { if (openMenu && !openMenu.contains(e.target)) closeMenu(); }, true);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeMenu(); });

    function menu(anchor, items) {
      closeMenu();
      const m = el("div", { class: "dm-menu", role: "menu" }, items.map(([label, fn, danger]) =>
        el("button", { type: "button", role: "menuitem", class: danger ? "danger-text" : null, onclick: () => { closeMenu(); fn(); } }, label)));
      m.style.top = "0px";
      document.body.append(m);
      const r = anchor.getBoundingClientRect();
      const w = m.offsetWidth;
      const h = m.offsetHeight;
      const above = r.bottom + h + 8 > window.innerHeight && r.top - h - 4 > 0;
      m.style.top = `${window.scrollY + (above ? r.top - h - 4 : r.bottom + 4)}px`;
      m.style.left = `${Math.max(8, Math.min(window.scrollX + r.right - w, window.scrollX + document.documentElement.clientWidth - w - 8))}px`;
      openMenu = m;
      m.querySelector("button").focus({ preventScroll: true });
    }

    function convoMenu(anchor) {
      const cur = S.cur;
      menu(anchor, [
        [`View ${cur.peer.name}'s profile`, () => { location.href = `/players/?n=${encodeURIComponent(cur.peer.name)}`; }],
        cur.iBlocked ? [`Unblock ${cur.peer.name}`, () => setBlock(false)] : [`Block ${cur.peer.name}`, () => setBlock(true), true],
        ["Delete conversation", () => deleteConvo(false), true],
      ]);
    }

    function msgMenu(anchor, m) {
      menu(anchor, m.mine
        ? [["Copy text", () => copy(m.text)], ["Delete for everyone", () => deleteMsg(m), true]]
        : [["Copy text", () => copy(m.text)], ["Report message", () => reportMsg(m), true]]);
    }

    function copy(text) {
      navigator.clipboard.writeText(text).then(() => toast("Copied."), () => toast("Couldn't copy.", true));
    }

    async function acceptReq() {
      try {
        await api(`/v1/dms/${S.cur.id}/accept`, { body: {} });
        S.cur.request = false;
        toast(`You can now message ${S.cur.peer.name}.`);
        S.box = "requests"; setBox("inbox");
        renderThread(false);
        Portal.refreshBadges();
      } catch (e) { toast(e.message, true); }
    }

    async function deleteConvo(isRequest) {
      const cur = S.cur;
      const ok = await ask({
        title: isRequest ? "Delete this request?" : "Delete conversation?",
        text: `This removes the messages from your inbox only. ${cur.peer.name} still has their copy.${isRequest ? "" : " If they write again, you'll only see new messages."}`,
        ok: "Delete", danger: true,
      });
      if (!ok) return;
      try {
        await api(`/v1/dms/${cur.id}/delete`, { body: {} });
        S.drafts.delete(cur.id);
        toast("Conversation deleted.");
        emptyThread();
        setUrl(null, false);
        loadList();
      } catch (e) { toast(e.message, true); }
    }

    async function setBlock(on, alsoDelete) {
      const cur = S.cur;
      if (on) {
        const ok = await ask({
          title: `Block ${cur.peer.name}?`,
          text: "Neither of you will be able to message the other, and they won't see your posts. They won't be told.",
          ok: "Block", danger: true,
        });
        if (!ok) return;
      }
      try {
        await api("/v1/blocks", { body: { uuid: cur.peer.uuid, on } });
      } catch (e) {
        return toast(e.status === 404 ? "Blocking isn't available yet. Try again later." : e.message, true);
      }
      if (alsoDelete) {
        try { await api(`/v1/dms/${cur.id}/delete`, { body: {} }); } catch { /* blocked anyway */ }
        toast(`${cur.peer.name} is blocked.`);
        emptyThread(); setUrl(null, false); loadList();
        return;
      }
      toast(on ? `${cur.peer.name} is blocked.` : `${cur.peer.name} is unblocked.`);
      fetchThread(false);
    }

    async function deleteMsg(m) {
      const ok = await ask({ title: "Delete message?", text: "It will be removed for both of you.", ok: "Delete", danger: true });
      if (!ok) return;
      try {
        await api(`/v1/dms/msg/${m.id}/delete`, { body: {} });
        S.msgs = S.msgs.filter((x) => x.id !== m.id);
        renderMessages();
        loadList();
      } catch (e) { toast(e.message, true); }
    }

    async function reportMsg(m) {
      const reason = await ask({
        title: "Report this message",
        text: "Staff will see only this message, not the rest of the conversation.",
        choices: [["spam", "Spam or scam"], ["harassment", "Harassment or bullying"], ["inappropriate", "Inappropriate or sexual"],
          ["threat", "Threats or self-harm"], ["other", "Something else"]],
        ok: "Send report", danger: true,
      });
      if (!reason) return;
      try {
        await api(`/v1/dms/msg/${m.id}/report`, { body: { reason } });
        toast("Thanks. Staff will take a look.");
      } catch (e) { toast(e.message, true); }
    }

    // ---- polling: only while a conversation is open and the tab is visible
    function startPoll() {
      stopPoll();
      if (!S.cur || !S.cur.id || document.hidden) return;
      S.pollT = setInterval(() => { if (!document.hidden) fetchThread(false); }, POLL_MS);
    }
    function stopPoll() { clearInterval(S.pollT); S.pollT = 0; }
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) return stopPoll();
      onFocus();
    });
    window.addEventListener("focus", onFocus);
    function onFocus() {
      if (Date.now() - S.lastFetch < 15_000) return;   // focus + visibilitychange fire together
      S.lastFetch = Date.now();
      if (S.cur && S.cur.id) { fetchThread(false); startPoll(); }
      loadList();
    }

    window.addEventListener("popstate", () => route(false));

    function route(first) {
      const sp = new URLSearchParams(location.search);
      const c = Number(sp.get("c"));
      const to = sp.get("to");
      if (Number.isSafeInteger(c) && c > 0) {
        const known = S.convos.find((x) => x.id === c);
        if (!S.cur || S.cur.id !== c) openConvo(c, known ? known.peer : null, false);
      } else if (to) {
        startWith(to, null);
      } else if (!first) {
        emptyThread();
        renderList();
      }
    }

    loadList().then(() => route(true));
  }

  function loggedOut(root) {
    root.replaceChildren(el("div", { class: "dm-out box" }, icon("mail", 40), el("h1", {}, "Messages"),
      el("p", {}, "Log in to read and send private messages to other players."),
      el("p", { class: "dim" }, "Type ", el("code", {}, "/web"), " in game to get a one-time login link."),
      el("a", { class: "btn", href: "/login/" }, "Log in")));
  }

  /** "Message" button for a profile; null for yourself or when logged out. */
  function profileButton(player) {
    const me = who.get();
    if (!me || !player || !player.name || player.name.toLowerCase() === me.toLowerCase()) return null;
    return el("a", { class: "btn alt dm-btn", href: `/inbox/?to=${encodeURIComponent(player.name)}`,
      style: { display: "inline-flex", alignItems: "center", gap: "8px" } }, icon("mail", 18), "Message");
  }

  window.TarkDms = { mountInbox, profileButton };
})();
