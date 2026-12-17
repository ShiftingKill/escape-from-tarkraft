// Social pages for tarkraft.net: feed, posts, threads, notifications, profiles, staff. Load after portal.js.
// window.TarkSocial: postCard(post), mountProfile(el, player, {owner}), profileButtons(player),
// feedPage(el), postPage(el), staffPage(el). User text only ever goes in with textContent (Portal.el).
(function () {
  "use strict";
  const { api, el, fmt } = Portal;
  const MAX = 300;
  const BIO = 160;
  const NS = "http://www.w3.org/2000/svg";

  // ---------------------------------------------------------------- small helpers
  const PATHS = {
    reply: "M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 20.5l1.6-5.2A8.4 8.4 0 1 1 21 11.5z",
    repost: "M17 2.5l3.5 3.5L17 9.5M3.5 11V9.5a3.5 3.5 0 0 1 3.5-3.5h13.5M7 21.5L3.5 18 7 14.5M20.5 13v1.5a3.5 3.5 0 0 1-3.5 3.5H3.5",
    like: "M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z",
    bookmark: "M18.5 21L12 16.5 5.5 21V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2z",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    quote: "M4 20.5h9M4 4h16v10H4zM8 9h8",
    pin: "M12 16.5V22M7 3h10M8.5 3v6l-3 4.5h13l-3-4.5V3",
    trash: "M3.5 6h17M9 6V3.5h6V6M6 6l1 15h10l1-15",
    flag: "M5 21.5V4M5 4h11l-2 4 2 4H5",
    block: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18zM5.6 5.6l12.8 12.8",
    link: "M10 13.5a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10.5a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1",
    follow: "M15.5 21v-1.5a4 4 0 0 0-4-4h-5a4 4 0 0 0-4 4V21M9 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19.5 8v6M22.5 11h-6",
    at: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8",
    close: "M18 6L6 18M6 6l12 12",
    edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
    back: "M19 12H5M12 19l-7-7 7-7",
  };

  function icon(name, size = 18) {
    const s = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor",
      "stroke-width": name === "more" ? 3.2 : 1.9, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
      class: `sc-ico sc-ico-${name}` })) s.setAttribute(k, String(v));
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", PATHS[name]);
    s.append(p);
    return s;
  }

  function shortTime(ms) {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return "now";
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
    const d = new Date(ms);
    const opts = { month: "short", day: "numeric" };
    if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString(undefined, opts);
  }
  const fullTime = (ms) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const timeEl = (ms, long) => el("time", { datetime: new Date(ms).toISOString(), title: fullTime(ms) }, long ? fullTime(ms) : shortTime(ms));
  const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;
  const profileUrl = (name) => `/players/?n=${encodeURIComponent(name)}`;
  const postUrl = (id) => `/post/?id=${id}`;

  function head(player, size = 40) {
    const c = el("canvas", { class: "sc-head", width: 8, height: 8, style: { width: `${size}px`, height: `${size}px` }, "aria-hidden": "true" });
    Portal.drawHead(c, player || {});
    return c;
  }

  // ---------------------------------------------------------------- who is looking
  let meP = null;
  /** {uuid, name, staff, banned} or null when logged out. Asked once per page. */
  function me() {
    if (!meP) {
      meP = Portal.who.get() ? api("/v1/social/me").catch((e) => {
        if (e.status === 401) Portal.who.set(null);
        return null;
      }) : Promise.resolve(null);
    }
    return meP;
  }
  let ME = null;
  const ready = me().then((m) => { ME = m; return m; });

  // ---------------------------------------------------------------- toast, dialogs, menus
  let toastBox = null;
  function toast(msg, isErr) {
    if (!toastBox) {
      toastBox = el("div", { class: "sc-toasts", role: "status", "aria-live": "polite" });
      document.body.append(toastBox);
    }
    const t = el("div", { class: `sc-toast${isErr ? " err" : ""}` }, msg);
    toastBox.append(t);
    setTimeout(() => t.classList.add("out"), 3600);
    setTimeout(() => t.remove(), 4000);
  }

  function needLogin(what) {
    toast(`Log in to ${what}: type /web in game and open the link.`);
  }

  let dlgN = 0;
  /** Modal dialog (native <dialog>: inert page behind it, Escape closes, focus goes back where it was). */
  function dialog(title, body, { wide } = {}) {
    const id = `sc-dlg-${++dlgN}`;
    const close = el("button", { type: "button", class: "sc-iconbtn", "aria-label": "Close" }, icon("close"));
    const d = el("dialog", { class: `sc-dlg${wide ? " wide" : ""}`, "aria-labelledby": id },
      el("div", { class: "sc-dlg-head" }, el("h2", { id }, title), close), body);
    const prev = document.activeElement;
    // Clean up right away instead of waiting for the "close" event (it can lag in a background tab).
    const after = [];
    let done = false;
    d.close = () => {
      if (done) return;
      done = true;
      if (d.open) HTMLDialogElement.prototype.close.call(d);
      d.remove();
      if (prev && prev.isConnected && prev.focus) prev.focus();
      after.forEach((f) => f());
    };
    d.whenClosed = (f) => after.push(f);
    d.addEventListener("cancel", (e) => { e.preventDefault(); d.close(); });
    d.addEventListener("close", () => d.close());
    close.addEventListener("click", () => d.close());
    d.addEventListener("click", (e) => {   // backdrop only, not the dialog's own padding
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
    // Keep Tab inside the dialog (showModal already makes the page inert; this stops tabbing out to the browser UI).
    d.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const f = [...d.querySelectorAll("button, [href], textarea, input, select, [tabindex]:not([tabindex='-1'])")]
        .filter((n) => !n.disabled && n.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    document.body.append(d);
    d.showModal();
    const first = d.querySelector("textarea, input:not([type=radio]), input[type=radio]:checked, .sc-dlg-foot .btn:not(.alt)");
    if (first) first.focus();
    return d;
  }

  function confirmDialog(title, text, okLabel, danger) {
    return new Promise((resolve) => {
      let ok = false;
      const yes = el("button", { type: "button", class: `btn${danger ? " sc-danger" : ""}` }, okLabel);
      const no = el("button", { type: "button", class: "btn alt" }, "Cancel");
      const d = dialog(title, el("div", {}, el("p", { class: "sc-dlg-text" }, text), el("div", { class: "sc-dlg-foot" }, no, yes)));
      yes.addEventListener("click", () => { ok = true; d.close(); });
      no.addEventListener("click", () => d.close());
      d.whenClosed(() => resolve(ok));
      yes.focus();
    });
  }

  let openMenu = null;
  function closeMenu(refocus) {
    if (!openMenu) return;
    const { box, btn } = openMenu;
    openMenu = null;
    box.remove();
    btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }
  document.addEventListener("click", (e) => {
    if (openMenu && !openMenu.box.contains(e.target) && !openMenu.btn.contains(e.target)) closeMenu(false);
  });
  window.addEventListener("resize", () => closeMenu(false));
  // A fixed menu would drift from its button on scroll; ignore the scroll a click itself may cause.
  window.addEventListener("scroll", () => { if (openMenu && Date.now() - openMenu.at > 400) closeMenu(false); }, { passive: true });

  /** Menu button: items() -> [{label, icon, run, danger}] built when it opens. */
  function menuButton(label, items, { iconName = "more", text } = {}) {
    const btn = el("button", { type: "button", class: text ? "btn alt sc-menubtn" : "sc-iconbtn", "aria-label": label,
      "aria-haspopup": "menu", "aria-expanded": "false" }, icon(iconName), text ? el("span", {}, text) : null);
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (openMenu && openMenu.btn === btn) return closeMenu(true);
      closeMenu(false);
      const list = items().filter(Boolean);
      if (!list.length) return;
      const box = el("div", { class: "sc-menu", role: "menu", "aria-label": label });
      const buttons = list.map((it) => {
        const b = el("button", { type: "button", role: "menuitem", tabindex: "-1", class: it.danger ? "danger" : null },
          it.icon ? icon(it.icon, 16) : null, el("span", {}, it.label));
        b.addEventListener("click", (ev) => { ev.stopPropagation(); closeMenu(true); it.run(); });
        box.append(b);
        return b;
      });
      box.addEventListener("keydown", (ev) => {
        const i = buttons.indexOf(document.activeElement);
        if (ev.key === "ArrowDown") { ev.preventDefault(); buttons[(i + 1) % buttons.length].focus(); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); buttons[(i - 1 + buttons.length) % buttons.length].focus(); }
        else if (ev.key === "Home") { ev.preventDefault(); buttons[0].focus(); }
        else if (ev.key === "End") { ev.preventDefault(); buttons[buttons.length - 1].focus(); }
        else if (ev.key === "Escape") { ev.preventDefault(); closeMenu(true); }
        else if (ev.key === "Tab") closeMenu(false);
      });
      document.body.append(box);
      const r = btn.getBoundingClientRect();
      const w = box.offsetWidth;
      const h = box.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w));
      const top = r.bottom + h + 8 > window.innerHeight && r.top - h - 4 > 0 ? r.top - h - 4 : r.bottom + 4;
      box.style.left = `${left}px`;
      box.style.top = `${top}px`;
      btn.setAttribute("aria-expanded", "true");
      openMenu = { box, btn, at: Date.now() };
      buttons[0].focus({ preventScroll: true });
    });
    return btn;
  }

  // ---------------------------------------------------------------- post text
  const LINK_HOSTS = ["tarkraft.net", "youtube.com", "youtu.be", "modrinth.com", "curseforge.com", "planetminecraft.com", "discord.gg", "discord.com"];
  // Same mention / tag rules as the API (social.js), written with lookbehind.
  const TOKEN_RE = /(https:\/\/[^\s<>"]+)|(?<![A-Za-z0-9_.@])@([A-Za-z0-9_.]{1,20})|(?<![A-Za-z0-9_&#])#([A-Za-z0-9_]{1,32})/g;

  function safeUrl(raw) {
    let u;
    try { u = new URL(raw); } catch { return null; }
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const h = u.hostname.toLowerCase();
    return LINK_HOSTS.some((d) => h === d || h.endsWith(`.${d}`)) ? u : null;
  }

  /** Post text with allowed links, mentions of real players and #tags as links. plain: no links (inside a quote card link). */
  function richText(text, mentions, plain) {
    const frag = document.createDocumentFragment();
    if (plain) { frag.append(text || ""); return frag; }
    const known = new Set(mentions || []);
    let last = 0;
    for (const m of (text || "").matchAll(TOKEN_RE)) {
      let start = m.index;
      let end = start + m[0].length;
      let node = null;
      let tail = "";
      if (m[1]) {
        let raw = m[1];
        const trim = /[.,!?;:'")\]]+$/.exec(raw);
        if (trim) { tail = trim[0]; raw = raw.slice(0, -tail.length); }
        const u = safeUrl(raw);
        if (u) {
          const shown = raw.replace(/^https:\/\/(www\.)?/, "");
          node = el("a", { href: u.href, rel: "noopener nofollow ugc", target: "_blank", class: "sc-link" },
            shown.length > 42 ? `${shown.slice(0, 40)}...` : shown);
        }
      } else if (m[2]) {
        let name = m[2];
        if (!known.has(name.toLowerCase())) {
          const t = name.replace(/\.+$/, "");
          if (t && known.has(t.toLowerCase())) { tail = name.slice(t.length); name = t; }
          else name = null;
        }
        if (name) node = el("a", { href: profileUrl(name), class: "sc-mention" }, `@${name}`);
      } else if (m[3] && /[A-Za-z]/.test(m[3])) {
        node = el("a", { href: `/feed/?tag=${encodeURIComponent(m[3].toLowerCase())}`, class: "sc-tag" }, `#${m[3]}`);
      }
      if (!node) continue;
      frag.append(text.slice(last, start), node, tail);
      last = end;
    }
    frag.append((text || "").slice(last));
    return frag;
  }

  // ---------------------------------------------------------------- composer
  let cmpN = 0;
  /** opts: {replyTo: post, quote: post, onPosted(post), autofocus, placeholder} */
  function composer(opts = {}) {
    const wrap = el("div", { class: "sc-compose-wrap" });
    ready.then((m) => {
      if (!m) {
        wrap.replaceChildren(loginBox(opts.replyTo ? "reply" : "post"));
        return;
      }
      if (m.banned) {
        wrap.replaceChildren(el("div", { class: "msg" }, "You can't post on tarkraft.net right now. Ask staff on Discord."));
        return;
      }
      wrap.replaceChildren(buildComposer(m, opts));
    });
    return wrap;
  }

  function loginBox(verb) {
    return el("div", { class: "sc-login" }, el("span", {}, `Log in to ${verb}: type `, el("code", {}, "/web"), " in game and open the link."),
      el("a", { class: "btn alt", href: "/login/" }, "Log in"));
  }

  function buildComposer(m, opts) {
    const id = `sc-cmp-${++cmpN}`;
    const ta = el("textarea", { id, rows: opts.replyTo ? 2 : 3, maxlength: 600, class: "sc-ta",
      placeholder: opts.placeholder || (opts.replyTo ? "Post your reply" : opts.quote ? "Add a comment" : "What's happening in Tarkov?") });
    const label = el("label", { for: id, class: "sr" }, opts.replyTo ? "Reply" : "New post");
    const count = el("span", { class: "sc-count", "aria-live": "polite" });
    const err = el("div", { class: "sc-err", role: "alert" });
    const btn = el("button", { type: "submit", class: "btn", disabled: true }, opts.replyTo ? "Reply" : "Post");
    const form = el("form", { class: "sc-compose" },
      el("div", { class: "sc-row" }, head(null, 40), el("div", { class: "sc-main" }, label, ta,
        opts.quote ? quoteCard(opts.quote) : null, err,
        el("div", { class: "sc-compose-foot" }, el("span", { class: "sc-hint" }, "Ctrl+Enter to post"), count, btn))));
    // Draw our own face once we know the skin; the API gives skins by uuid.
    const faceCanvas = form.querySelector(".sc-head");
    Portal.drawHead(faceCanvas, { skin: `/v1/skin/${m.uuid}.png` });

    const update = () => {
      const n = [...ta.value.trim()].length;
      const left = MAX - [...ta.value].length;
      count.textContent = left <= 40 ? String(left) : "";
      count.className = `sc-count${left < 0 ? " over" : left <= 20 ? " warn" : ""}`;
      btn.disabled = n === 0 || left < 0 || form.busy;
      ta.style.height = "auto";
      ta.style.height = `${Math.min(320, ta.scrollHeight + 2)}px`;
    };
    ta.addEventListener("input", () => { err.textContent = ""; update(); });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!btn.disabled) form.requestSubmit(); }
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (btn.disabled) return;
      form.busy = true;
      update();
      btn.textContent = "Posting...";
      try {
        const body = { text: ta.value };
        if (opts.replyTo) body.replyTo = opts.replyTo.id;
        if (opts.quote) body.quote = opts.quote.id;
        const r = await api("/v1/posts", { body });
        ta.value = "";
        toast(opts.replyTo ? "Reply posted." : "Posted.");
        if (opts.onPosted) opts.onPosted(r.post);
        // Feeds and the owner's profile pick new top-level posts up from here, wherever they were written.
        if (r.post.kind === "post") document.dispatchEvent(new CustomEvent("tarksocial:posted", { detail: r.post }));
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        form.busy = false;
        btn.textContent = opts.replyTo ? "Reply" : "Post";
        update();
      }
    });
    if (opts.autofocus) setTimeout(() => ta.focus(), 0);
    form.focusInput = () => ta.focus();
    return form;
  }

  function composeDialog(opts) {
    const title = opts.replyTo ? "Reply" : opts.quote ? "Quote post" : "New post";
    let d;
    const body = el("div", { class: "sc-dlg-body" });
    if (opts.replyTo) body.append(el("div", { class: "sc-dlg-parent" }, postCard(opts.replyTo, { compact: true, noActions: true })));
    body.append(composer({ ...opts, autofocus: true, onPosted: (p) => { d.close(); if (opts.onPosted) opts.onPosted(p); } }));
    d = dialog(title, body, { wide: true });
  }

  function reportDialog(title, path, extra) {
    if (!ME) return needLogin("report");
    const reasons = ["Spam", "Harassment or bullying", "Hate or slurs", "Sexual content", "Cheating or scamming", "Something else"];
    const name = `sc-r-${++dlgN}`;
    const radios = reasons.map((r, i) => el("label", { class: "sc-radio" },
      el("input", { type: "radio", name, value: r, checked: i === 0 }), el("span", {}, r)));
    const details = el("textarea", { class: "sc-ta", rows: 3, maxlength: 250, placeholder: "Anything staff should know (optional)", "aria-label": "Details" });
    const err = el("div", { class: "sc-err", role: "alert" });
    const send = el("button", { type: "button", class: "btn" }, "Send report");
    const cancel = el("button", { type: "button", class: "btn alt" }, "Cancel");
    const d = dialog(title, el("div", {},
      el("fieldset", { class: "sc-fieldset" }, el("legend", { class: "dim" }, "What's wrong?"), radios),
      details, err, el("p", { class: "dim sc-small" }, "Staff see a copy of what you report and who reported it. The player is not told."),
      el("div", { class: "sc-dlg-foot" }, cancel, send)));
    cancel.addEventListener("click", () => d.close());
    send.addEventListener("click", async () => {
      const pick = d.querySelector(`input[name="${name}"]:checked`);
      const reason = `${pick ? pick.value : "Other"}${details.value.trim() ? `: ${details.value.trim()}` : ""}`;
      send.disabled = true;
      try {
        await api(path, { body: { reason, ...(extra || {}) } });
        d.close();
        toast("Thanks. Staff will take a look.");
      } catch (e) {
        err.textContent = e.message;
        send.disabled = false;
      }
    });
  }

  // ---------------------------------------------------------------- post card
  function quoteCard(q) {
    if (!q) return null;
    if (q.unavailable || q.deleted) return el("div", { class: "sc-quote gone" }, "This post is unavailable.");
    return el("a", { class: "sc-quote", href: postUrl(q.id) },
      el("div", { class: "sc-quote-head" }, head(q.author, 20), el("b", {}, q.author.name),
        el("span", { class: "dim" }, " · "), timeEl(q.at)),
      el("div", { class: "sc-quote-text" }, richText(q.text, q.mentions, true)));
  }

  function goneCard(post, opts) {
    const msg = post.deleted ? "This post was deleted." : "This post is unavailable.";
    const n = post.counts && post.counts.replies;
    return el("article", { class: `sc-post sc-gone${opts.threadUp ? " sc-up" : ""}` },
      el("p", {}, msg, n && !opts.focus ? [" ", el("a", { href: postUrl(post.id) }, plural(n, "reply", "replies"))] : null));
  }

  /**
   * One post. opts: {by: reposter {uuid,name}, focus (thread main post), compact, noActions, threadUp (has a line down
   * to the next post), pinned, onRemoved(), onReplied(post)}
   */
  function postCard(post, opts = {}) {
    if (!post) return null;
    if (post.deleted || post.unavailable) return goneCard(post, opts);
    const a = post.author;
    const card = el("article", { class: `sc-post${opts.focus ? " sc-focus" : ""}${opts.compact ? " sc-compact" : ""}${opts.threadUp ? " sc-up" : ""}`,
      "data-id": String(post.id), "aria-label": `Post by ${a.name}` });
    if (opts.pinned) card.append(el("div", { class: "sc-ctx" }, icon("pin", 14), "Pinned"));
    if (opts.by) card.append(el("div", { class: "sc-ctx" }, icon("repost", 14),
      el("a", { href: profileUrl(opts.by.name) }, ME && opts.by.uuid === ME.uuid ? "You" : opts.by.name), " reposted"));

    const nameRow = el("div", { class: "sc-head-row" },
      el("a", { class: "sc-name", href: profileUrl(a.name) }, a.name),
      a.level ? el("span", { class: "lvl sc-lvl", title: `Level ${a.level}` }, String(a.level)) : null,
      opts.focus ? null : [el("span", { class: "dim sc-dot", "aria-hidden": "true" }, "·"),
        el("a", { class: "sc-time", href: postUrl(post.id) }, timeEl(post.at))]);
    if (!opts.noActions) nameRow.append(moreMenu(post, card, opts));

    const main = el("div", { class: "sc-main" }, nameRow);
    if (post.replyTo && post.replyTo.name && !opts.threadChild) {
      main.append(el("div", { class: "sc-replyto dim" }, "Replying to ",
        el("a", { href: profileUrl(post.replyTo.name) }, `@${post.replyTo.name}`)));
    }
    main.append(el("div", { class: "sc-text" }, richText(post.text, post.mentions, false)));
    if (post.quote) main.append(quoteCard(post.quote));
    if (opts.focus) {
      main.append(el("div", { class: "sc-when dim" }, timeEl(post.at, true)));
      const c = post.counts;
      const stats = [[c.reposts, "Repost", "Reposts"], [c.quotes, "Quote", "Quotes"], [c.likes, "Like", "Likes"]]
        .filter(([n]) => n > 0).map(([n, one, many]) => el("span", {}, el("b", {}, fmt(n)), ` ${n === 1 ? one : many}`));
      if (stats.length) main.append(el("div", { class: "sc-stats" }, stats));
    }
    if (!opts.noActions) main.append(actions(post, card, opts));

    card.append(el("div", { class: "sc-row" },
      el("a", { class: "sc-av", href: profileUrl(a.name), tabindex: "-1", "aria-hidden": "true" }, head(a, opts.compact ? 32 : 42)), main));

    // Clicking the card body opens the thread (links, buttons and selected text keep working).
    if (!opts.focus && !opts.compact) {
      card.classList.add("sc-click");
      card.addEventListener("click", (e) => {
        if (e.target.closest("a, button, input, textarea, .sc-menu") || String(window.getSelection() || "")) return;
        location.href = postUrl(post.id);
      });
    }
    return card;
  }

  function actBtn(name) {
    return el("button", { type: "button", class: `sc-act sc-${name}` }, icon(name), el("span", { class: "sc-n" }));
  }

  function actions(post, card, opts) {
    const c = post.counts;
    const st = post.me || { liked: false, reposted: false, bookmarked: false };
    const reply = actBtn("reply");
    const like = actBtn("like");
    const mark = actBtn("bookmark");
    const repost = menuButton("Repost", () => [
      { label: st.reposted ? "Undo repost" : "Repost", icon: "repost", run: () => toggle("repost", "reposted", "reposts", repost, "repost") },
      { label: "Quote", icon: "quote", run: () => {
        if (!ME) return needLogin("quote posts");
        composeDialog({ quote: post, onPosted: () => { c.quotes++; } });
      } },
    ], { iconName: "repost" });
    repost.className = "sc-act sc-repost";
    repost.append(el("span", { class: "sc-n" }));

    const paint = () => {
      const set = (b, n, label) => {
        b.querySelector(".sc-n").textContent = n > 0 ? fmt(n) : "";
        b.setAttribute("aria-label", `${label}${n > 0 ? ` (${fmt(n)})` : ""}`);
      };
      set(reply, c.replies, "Reply");
      set(repost, c.reposts, st.reposted ? "Reposted, options" : "Repost, options");
      set(like, c.likes, st.liked ? "Liked" : "Like");
      repost.classList.toggle("on", !!st.reposted);
      like.setAttribute("aria-pressed", st.liked ? "true" : "false");
      mark.setAttribute("aria-label", st.bookmarked ? "Bookmarked" : "Bookmark");
      mark.setAttribute("aria-pressed", st.bookmarked ? "true" : "false");
    };

    // Optimistic: flip now, roll back if the API says no. One request at a time per button.
    async function toggle(kind, field, countKey, btn, verb) {
      if (!ME) return needLogin(verb);
      if (btn.busy) return;
      btn.busy = true;
      const was = st[field];
      const before = countKey ? c[countKey] : 0;
      st[field] = !was;
      if (countKey) c[countKey] = Math.max(0, before + (was ? -1 : 1));
      paint();
      if (!was) { btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop"); }
      try {
        const r = await api(`/v1/posts/${post.id}/${kind}`, { body: { on: !was } });
        if (countKey && typeof r.count === "number") c[countKey] = r.count;
        st[field] = r.on;
        if (kind === "bookmark") toast(r.on ? "Added to bookmarks." : "Removed from bookmarks.");
        if (kind === "repost") toast(r.on ? "Reposted." : "Repost removed.");
      } catch (e) {
        st[field] = was;
        if (countKey) c[countKey] = before;
        toast(e.message, true);
      } finally {
        btn.busy = false;
        paint();
      }
    }

    reply.addEventListener("click", () => {
      if (!ME) return needLogin("reply");
      if (opts.onReplyClick) return opts.onReplyClick();
      composeDialog({ replyTo: post, onPosted: (p) => {
        c.replies++;
        paint();
        if (opts.onReplied) opts.onReplied(p);
        else location.href = postUrl(p.id);
      } });
    });
    like.addEventListener("click", () => toggle("like", "liked", "likes", like, "like posts"));
    mark.addEventListener("click", () => toggle("bookmark", "bookmarked", null, mark, "bookmark posts"));
    paint();
    return el("div", { class: "sc-acts" }, reply, repost, like, mark);
  }

  function moreMenu(post, card, opts) {
    return menuButton("More options", () => {
      const items = [{ label: "Copy link", icon: "link", run: async () => {
        try { await navigator.clipboard.writeText(new URL(postUrl(post.id), location.origin).href); toast("Link copied."); }
        catch { toast("Couldn't copy the link.", true); }
      } }];
      if (!ME) return items;
      if (post.mine && post.kind === "post") {
        items.push({ label: opts.pinned ? "Unpin from profile" : "Pin to profile", icon: "pin", run: async () => {
          try {
            await api(`/v1/posts/${post.id}/pin`, { body: { on: !opts.pinned } });
            toast(opts.pinned ? "Unpinned." : "Pinned to your profile.");
            document.dispatchEvent(new CustomEvent("tarksocial:pin"));
          } catch (e) { toast(e.message, true); }
        } });
      }
      if (post.mine || ME.staff) {
        items.push({ label: post.mine ? "Delete" : "Delete (staff)", icon: "trash", danger: true, run: async () => {
          const ok = await confirmDialog("Delete post?", post.mine ? "This can't be undone. Replies stay, under \"This post was deleted\"."
            : `Remove ${post.author.name}'s post for everyone. This is logged.`, "Delete", true);
          if (!ok) return;
          try {
            await api(`/v1/posts/${post.id}/delete`, { body: {} });
            toast("Post deleted.");
            if (opts.onRemoved) opts.onRemoved();
            else card.replaceWith(goneCard({ id: post.id, deleted: true, counts: post.counts }, opts));
          } catch (e) { toast(e.message, true); }
        } });
      }
      if (!post.mine) {
        items.push({ label: "Report post", icon: "flag", run: () => reportDialog("Report post", `/v1/posts/${post.id}/report`) });
        items.push({ label: `Block ${post.author.name}`, icon: "block", danger: true, run: () => blockFlow(post.author, true) });
      }
      return items;
    });
  }

  async function blockFlow(player, on, after) {
    if (!ME) return needLogin("block players");
    if (on) {
      const ok = await confirmDialog(`Block ${player.name}?`,
        "You won't see each other's posts or be able to interact, and you'll both stop following each other. They aren't told.", "Block", true);
      if (!ok) return;
    }
    try {
      await api("/v1/blocks", { body: { uuid: player.uuid, on } });
      toast(on ? `${player.name} is blocked.` : `${player.name} is unblocked.`);
      profileCache.delete(player.uuid);
      if (after) after(on);
      else if (on) document.querySelectorAll(".sc-post").forEach((n) => {
        if (n.getAttribute("aria-label") === `Post by ${player.name}`) n.remove();
      });
    } catch (e) { toast(e.message, true); }
  }

  // ---------------------------------------------------------------- lists
  /**
   * Paged list. load(next) -> {items, next}. render(item) -> node. Short pages with `next` keep loading (the
   * Following feed returns short pages by design) up to 4 times per click.
   */
  function pagedList(load, render, { empty, cls = "sc-list", label } = {}) {
    const list = el("div", { class: cls, role: "feed", "aria-busy": "true", "aria-label": label || "Posts" });
    const more = el("button", { type: "button", class: "btn alt sc-more", hidden: true }, "Show more");
    const status = el("div", { class: "sc-status" });
    const box = el("div", {}, list, status, more);
    let next = null;
    let count = 0;
    let busy = false;
    box.topKey = null;

    async function run(first) {
      if (busy) return;
      busy = true;
      more.hidden = true;
      status.replaceChildren(el("div", { class: "sc-loading" }, el("span", { class: "sc-spin", "aria-hidden": "true" }), "Loading..."));
      try {
        let got = 0;
        for (let hop = 0; hop < 5; hop++) {
          const r = await load(first && hop === 0 ? null : next);
          if (first && hop === 0 && r.items.length) box.topKey = r.items[0].key ?? r.items[0].id;
          for (const it of r.items) {
            const n = render(it);
            if (n) { list.append(n); got++; count++; }
          }
          next = r.next;
          if (!next || got >= 8) break;
        }
        status.replaceChildren();
        if (!count) status.append(el("div", { class: "sc-empty" }, empty || "Nothing here yet."));
        more.hidden = !next;
      } catch (e) {
        status.replaceChildren(el("div", { class: "msg err" }, e.message, " ",
          el("button", { type: "button", class: "btn alt sc-retry", onclick: () => run(first) }, "Try again")));
        more.hidden = true;
      } finally {
        busy = false;
        list.setAttribute("aria-busy", "false");
      }
    }
    more.addEventListener("click", () => run(false));
    box.prepend = (node) => { list.prepend(node); count++; status.replaceChildren(); };
    run(true);
    return box;
  }

  const feedItem = (it) => postCard(it.post, { by: it.by });

  // ---------------------------------------------------------------- notifications
  const VERB = { like: "liked your post", repost: "reposted your post", follow: "followed you", reply: "replied to your post",
    mention: "mentioned you", quote: "quoted your post" };
  const NICON = { like: "like", repost: "repost", follow: "follow", reply: "reply", mention: "at", quote: "quote" };

  function notifRow(n) {
    const who = n.actors[0];
    const text = el("p", { class: "sc-ntext" }, el("a", { href: profileUrl(who.name), class: "sc-name" }, who.name));
    if (n.count === 2 && n.actors[1]) text.append(" and ", el("a", { href: profileUrl(n.actors[1].name), class: "sc-name" }, n.actors[1].name));
    else if (n.count > 2) text.append(` and ${plural(n.count - 1, "other", "others")}`);
    text.append(` ${VERB[n.kind]} `, el("span", { class: "dim" }, "· "), timeEl(n.at));
    const row = el("div", { class: `sc-notif k-${n.kind}${n.unseen ? " unseen" : ""}` },
      el("div", { class: "sc-nicon" }, icon(NICON[n.kind], 20)), el("div", { class: "sc-nmain" },
        el("div", { class: "sc-nheads" }, n.actors.map((p) => el("a", { href: profileUrl(p.name), "aria-label": p.name }, head(p, 30)))), text));
    const main = row.querySelector(".sc-nmain");
    if (n.kind === "like" || n.kind === "repost") {
      if (n.post) main.append(el("a", { class: "sc-nsnip", href: postUrl(n.post.id) }, n.post.text));
    } else if (n.post) {
      main.append(postCard(n.post, { compact: false }));
    }
    if (n.unseen) row.append(el("span", { class: "sr" }, "New"));
    return row;
  }

  function notificationsList() {
    let first = true;
    return pagedList(async (next) => {
      const r = await api(`/v1/notifications${next ? `?before=${next}` : ""}`);
      if (first) {
        first = false;
        api("/v1/notifications/seen", { body: {} }).then(() => Portal.refreshBadges && Portal.refreshBadges(), () => {});
      }
      return r;
    }, notifRow, { empty: "No notifications yet. Likes, reposts, replies, mentions and new followers show up here.", label: "Notifications" });
  }

  // ---------------------------------------------------------------- profile
  const profileCache = new Map();
  function loadProfile(uuid) {
    if (!profileCache.has(uuid)) {
      profileCache.set(uuid, ready.then(() => api(`/v1/social/profile?uuid=${encodeURIComponent(uuid)}`)));
    }
    return profileCache.get(uuid);
  }

  function followList(player, type) {
    const body = el("div", { class: "sc-plist" });
    const d = dialog(type === "followers" ? `${player.name}'s followers` : `${player.name} follows`, body);
    const list = pagedList(async (next) => {
      const r = await api(`/v1/follows?uuid=${player.uuid}&type=${type}${next ? `&after=${next}` : ""}`);
      return { items: r.players.map((p) => ({ ...p, key: p.uuid })), next: r.next };
    }, (p) => el("a", { class: "sc-prow", href: profileUrl(p.name) }, head(p, 32), el("b", {}, p.name),
      p.level ? el("span", { class: "lvl sc-lvl" }, String(p.level)) : null),
    { empty: type === "followers" ? "No followers yet." : "Not following anyone yet.", cls: "sc-plist-in", label: "Players" });
    body.append(list);
    return d;
  }

  /** Bio, follow counts, pinned post and the player's posts + reposts. The owner also gets a composer and bio editor. */
  function mountProfile(container, player, { owner } = {}) {
    const root = el("div", { class: "sc-profile" });
    container.replaceChildren(root);
    const render = async () => {
      root.replaceChildren(el("div", { class: "sc-loading" }, el("span", { class: "sc-spin", "aria-hidden": "true" }), "Loading posts..."));
      let prof;
      try {
        prof = await loadProfile(player.uuid);
      } catch (e) {
        root.replaceChildren(el("div", { class: "msg err" }, e.message));
        return;
      }
      const mine = ME && ME.uuid === prof.uuid;
      const followersBtn = el("button", { type: "button", class: "sc-count-btn" }, el("b", {}, fmt(prof.followers)), " ", prof.followers === 1 ? "Follower" : "Followers");
      const followingBtn = el("button", { type: "button", class: "sc-count-btn" }, el("b", {}, fmt(prof.following)), " Following");
      followersBtn.addEventListener("click", () => followList(prof, "followers"));
      followingBtn.addEventListener("click", () => followList(prof, "following"));
      root.followersEl = followersBtn;
      const bio = el("p", { class: "sc-bio" }, prof.bio || "");
      if (!prof.bio) bio.hidden = !(owner || mine);
      if (!prof.bio && (owner || mine)) { bio.textContent = "No bio yet."; bio.classList.add("dim"); }
      const top = el("div", { class: "sc-ptop box" }, bio.hidden ? null : el("div", { class: "sc-bio-row" }, bio),
        el("div", { class: "sc-counts" }, followingBtn, followersBtn));
      if (prof.me && prof.me.followsYou) top.querySelector(".sc-counts").append(el("span", { class: "chip sc-chip" }, "Follows you"));
      if ((owner || mine) && ME && !ME.banned) {
        const edit = el("button", { type: "button", class: "btn alt sc-small-btn" }, icon("edit", 15), el("span", {}, "Edit bio"));
        top.querySelector(".sc-bio-row").append(edit);
        edit.addEventListener("click", () => editBio(top, prof, () => { profileCache.delete(player.uuid); render(); }));
      }
      root.replaceChildren(top);
      if (prof.me && (prof.me.blocked || prof.me.blockedYou)) {
        root.append(el("div", { class: "sc-empty box" }, prof.me.blocked
          ? [`You blocked ${prof.name}. `, el("button", { type: "button", class: "btn alt", onclick: () => blockFlow(prof, false, () => render()) }, "Unblock")]
          : `You can't see ${prof.name}'s posts.`));
        return;
      }
      if (owner || mine) {
        root.append(el("div", { class: "sc-box" }, composer({})));
      }
      if (prof.pinned) root.append(postCard(prof.pinned, { pinned: true }));
      root.append(el("h2", { class: "sc-h2" }, mine ? "Your posts" : "Posts"));
      const timeline = pagedList(async (next) => {
        const r = await api(`/v1/feed/user?uuid=${prof.uuid}${next ? `&before=${next}` : ""}`);
        return r;
      }, feedItem, { empty: mine ? "You haven't posted yet." : `${prof.name} hasn't posted yet.` });
      root.append(timeline);
      root.timeline = mine || owner ? timeline : null;
    };
    document.addEventListener("tarksocial:posted", (e) => { if (root.timeline) root.timeline.prepend(postCard(e.detail)); });
    document.addEventListener("tarksocial:pin", () => { profileCache.delete(player.uuid); render(); });
    document.addEventListener("tarksocial:follow", (e) => {
      if (e.detail.uuid === player.uuid && root.followersEl) {
        const n = e.detail.followers;
        root.followersEl.replaceChildren(el("b", {}, fmt(n)), " ", n === 1 ? "Follower" : "Followers");
      }
    });
    ready.then(render);
    return root;
  }

  function editBio(top, prof, done) {
    const ta = el("textarea", { class: "sc-ta", rows: 3, maxlength: 400, "aria-label": "Bio" });
    ta.value = prof.bio || "";
    const count = el("span", { class: "sc-count" });
    const err = el("div", { class: "sc-err", role: "alert" });
    const save = el("button", { type: "button", class: "btn" }, "Save");
    const cancel = el("button", { type: "button", class: "btn alt" }, "Cancel");
    const upd = () => {
      const left = BIO - [...ta.value.replace(/\s+/g, " ").trim()].length;
      count.textContent = String(left);
      count.className = `sc-count${left < 0 ? " over" : left <= 20 ? " warn" : ""}`;
      save.disabled = left < 0;
    };
    ta.addEventListener("input", upd);
    upd();
    const row = top.querySelector(".sc-bio-row");
    const editor = el("div", { class: "sc-bio-edit" }, ta, err, el("div", { class: "sc-compose-foot" }, count, cancel, save));
    row.replaceWith(editor);
    ta.focus();
    cancel.addEventListener("click", done);
    ta.addEventListener("keydown", (e) => { if (e.key === "Escape") done(); });
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        await api("/v1/social/profile", { body: { bio: ta.value } });
        toast("Bio saved.");
        done();
      } catch (e) {
        err.textContent = e.message;
        save.disabled = false;
      }
    });
  }

  /** Follow / Following button plus a "more" menu (Block, Report player). Empty for your own profile. */
  function profileButtons(player) {
    const box = el("span", { class: "sc-pbtns" });
    ready.then(async (m) => {
      if (m && m.uuid === player.uuid) return;
      let prof = null;
      try { prof = await loadProfile(player.uuid); } catch { return; }
      const rel = prof.me || { following: false, blocked: false, blockedYou: false };
      const fbtn = el("button", { type: "button", class: "btn sc-follow" });
      const paint = () => {
        fbtn.classList.toggle("on", rel.following);
        fbtn.classList.toggle("alt", rel.following);
        fbtn.setAttribute("aria-pressed", rel.following ? "true" : "false");
        fbtn.replaceChildren(el("span", { class: "sc-f-a" }, rel.following ? "Following" : "Follow"),
          rel.following ? el("span", { class: "sc-f-b" }, "Unfollow") : "");
        fbtn.setAttribute("aria-label", rel.following ? `Following ${player.name}. Unfollow` : `Follow ${player.name}`);
        fbtn.hidden = rel.blocked || rel.blockedYou;
      };
      paint();
      fbtn.addEventListener("click", async () => {
        if (!ME) return needLogin("follow players");
        if (fbtn.busy) return;
        fbtn.busy = true;
        const was = rel.following;
        rel.following = !was;
        paint();
        try {
          const r = await api("/v1/follow", { body: { uuid: player.uuid, on: !was } });
          rel.following = r.on;
          document.dispatchEvent(new CustomEvent("tarksocial:follow", { detail: { uuid: player.uuid, followers: r.followers } }));
        } catch (e) {
          rel.following = was;
          toast(e.message, true);
        } finally {
          fbtn.busy = false;
          paint();
        }
      });
      const more = menuButton(`More options for ${player.name}`, () => {
        if (!ME) return [{ label: "Log in to block or report", icon: "flag", run: () => needLogin("block or report players") }];
        return [
          { label: rel.blocked ? `Unblock ${player.name}` : `Block ${player.name}`, icon: "block", danger: !rel.blocked,
            run: () => blockFlow(player, !rel.blocked, (on) => { rel.blocked = on; if (on) rel.following = false; paint(); location.reload(); }) },
          { label: "Report player", icon: "flag", run: () => reportDialog(`Report ${player.name}`, "/v1/social/report", { uuid: player.uuid }) },
        ];
      });
      box.replaceChildren(fbtn, more);
    });
    return box;
  }

  // ---------------------------------------------------------------- pages
  function tabs(defs, current, onPick) {
    const bar = el("div", { class: "sc-tabs", role: "tablist", "aria-label": "Feed" });
    const btns = defs.map(([k, label]) => {
      const b = el("button", { type: "button", role: "tab", id: `tab-${k}`, "aria-controls": "sc-panel",
        "aria-selected": k === current ? "true" : "false", tabindex: k === current ? "0" : "-1" }, el("span", {}, label));
      b.dataset.k = k;
      b.addEventListener("click", () => onPick(k));
      return b;
    });
    bar.addEventListener("keydown", (e) => {
      const i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      let j = null;
      if (e.key === "ArrowRight") j = (i + 1) % btns.length;
      if (e.key === "ArrowLeft") j = (i - 1 + btns.length) % btns.length;
      if (e.key === "Home") j = 0;
      if (e.key === "End") j = btns.length - 1;
      if (j === null) return;
      e.preventDefault();
      btns[j].focus();
      onPick(btns[j].dataset.k);
    });
    bar.append(...btns);
    bar.select = (k) => btns.forEach((b) => {
      const on = b.dataset.k === k;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    });
    bar.badge = (k, n) => {
      const b = btns.find((x) => x.dataset.k === k);
      if (!b) return;
      b.querySelector(".badge")?.remove();
      if (n > 0) b.append(el("span", { class: "badge", "aria-label": `${n} new` }, n > 99 ? "99+" : String(n)));
    };
    return bar;
  }

  async function feedPage(main) {
    const params = new URLSearchParams(location.search);
    const tag = (params.get("tag") || "").replace(/^#/, "").toLowerCase();
    await ready;
    if (tag && /^[a-z0-9_]{1,32}$/.test(tag)) return tagPage(main, tag);

    const defs = [["latest", "Latest"]];
    if (ME) defs.push(["following", "Following"], ["bookmarks", "Bookmarks"], ["notifications", "Notifications"]);
    let tab = params.get("tab");
    if (!defs.some(([k]) => k === tab)) tab = "latest";
    const panel = el("div", { id: "sc-panel", role: "tabpanel" });
    const bar = tabs(defs, tab, (k) => show(k));
    const pill = el("button", { type: "button", class: "sc-newpill", hidden: true });
    main.replaceChildren(el("div", { class: "sc-page" },
      el("div", { class: "sc-pagehead" }, el("h1", {}, "Feed"),
        el("p", { class: "dim" }, "Posts from Tarkraft players. Text only, no ads.")),
      bar, el("div", { class: "sc-pillbar" }, pill), panel));
    document.title = "Feed - Escape From Tarkraft";

    let list = null;
    let lastCheck = Date.now();
    function show(k) {
      tab = k;
      bar.select(k);
      pill.hidden = true;
      const u = new URL(location.href);
      if (k === "latest") u.searchParams.delete("tab"); else u.searchParams.set("tab", k);
      history.replaceState(null, "", u);
      panel.setAttribute("aria-labelledby", `tab-${k}`);
      if (k === "notifications") {
        bar.badge("notifications", 0);
        panel.replaceChildren(notificationsList());
        return;
      }
      const parts = [];
      if (k === "latest" || k === "following") {
        parts.push(el("div", { class: "sc-box" }, composer({})));
      }
      const empty = k === "following" ? "Nothing here yet. Follow players from their profile (Players page) to see their posts and reposts."
        : k === "bookmarks" ? "No bookmarks yet. Tap the bookmark on any post to save it here. Only you can see them."
          : "No posts yet. Be the first.";
      list = pagedList((next) => api(`/v1/feed?tab=${k}${next ? `&before=${next}` : ""}`), feedItem, { empty });
      parts.push(list);
      panel.replaceChildren(...parts);
      lastCheck = Date.now();
    }

    // "Show N new posts": checked at most once a minute while the tab is visible; never inserted on its own.
    async function checkNew() {
      if (document.visibilityState !== "visible" || !list || !list.topKey) return;
      if (tab !== "latest" && tab !== "following") return;
      if (Date.now() - lastCheck < 59000) return;
      lastCheck = Date.now();
      try {
        const r = await api(`/v1/feed/new?tab=${tab}&since=${list.topKey}`);
        if (r.n > 0) {
          pill.textContent = r.n >= 20 ? "Show 20+ new posts" : `Show ${plural(r.n, "new post", "new posts")}`;
          pill.hidden = false;
        }
      } catch { /* offline: try next minute */ }
    }
    document.addEventListener("tarksocial:posted", (e) => {
      if (list && (tab === "latest" || tab === "following")) list.prepend(postCard(e.detail));
    });
    pill.addEventListener("click", () => {
      show(tab);
      bar.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    setInterval(checkNew, 60000);
    document.addEventListener("visibilitychange", checkNew);

    if (ME) Portal.refreshBadges(true).then((b) => { if (b) bar.badge("notifications", tab === "notifications" ? 0 : b.notifications); });
    show(tab);
  }

  function tagPage(main, tag) {
    document.title = `#${tag} - Escape From Tarkraft`;
    main.replaceChildren(el("div", { class: "sc-page" },
      el("div", { class: "sc-pagehead" }, el("a", { class: "sc-backlink", href: "/feed/" }, icon("back", 16), "Feed"),
        el("h1", {}, `#${tag}`), el("p", { class: "dim" }, "Posts with this tag, newest first.")),
      pagedList((next) => api(`/v1/feed/tag?tag=${encodeURIComponent(tag)}${next ? `&before=${next}` : ""}`), feedItem,
        { empty: `No posts with #${tag} yet.` })));
  }

  async function postPage(main) {
    const id = new URLSearchParams(location.search).get("id") || "";
    const back = el("a", { class: "sc-backlink", href: "/feed/" }, icon("back", 16), "Feed");
    const page = el("div", { class: "sc-page" }, el("div", { class: "sc-pagehead" }, back, el("h1", {}, "Post")));
    main.replaceChildren(page);
    if (!/^\d{1,15}$/.test(id)) {
      page.append(el("div", { class: "msg err" }, "That post link looks broken."));
      return;
    }
    const body = el("div", {}, el("div", { class: "sc-loading" }, el("span", { class: "sc-spin", "aria-hidden": "true" }), "Loading..."));
    page.append(body);
    await ready;
    let data;
    try {
      data = await api(`/v1/posts/${id}`);
    } catch (e) {
      body.replaceChildren(el("div", { class: "msg err" }, e.status === 404 ? "This post doesn't exist, was deleted, or you can't see it." : e.message));
      return;
    }
    const post = data.post;
    if (post.author) document.title = `${post.author.name} on Tarkraft: "${[...post.text].slice(0, 60).join("")}"`;
    if (String(post.id) !== id) history.replaceState(null, "", postUrl(post.id));
    const thread = el("div", { class: "sc-thread" });
    data.ancestors.forEach((a) => thread.append(postCard(a, { threadUp: true, threadChild: true })));
    let replyBox = null;
    const focusCard = postCard(post, { focus: true, onReplyClick: () => replyBox && replyBox.querySelector("textarea") && replyBox.querySelector("textarea").focus(),
      onRemoved: () => location.reload() });
    thread.append(focusCard);
    body.replaceChildren(thread);
    if (!post.deleted) {
      replyBox = el("div", { class: "sc-box sc-replybox" }, composer({ replyTo: post, onPosted: (p) => {
        replies.prepend(postCard(p, { threadChild: true }));
      } }));
      body.append(replyBox);
    }
    body.append(el("h2", { class: "sc-h2" }, "Replies"));
    let first = true;
    const replies = pagedList(async (next) => {
      if (first) { first = false; return { items: data.replies, next: data.next }; }
      const r = await api(`/v1/posts/${post.id}?after=${next}`);
      return { items: r.replies, next: r.next };
    }, (p) => postCard(p, { threadChild: true }), { empty: "No replies yet.", label: "Replies" });
    body.append(replies);
    // new replies should read top-down after the existing ones
    replies.prepend = (n) => { replies.querySelector(".sc-list").append(n); replies.querySelector(".sc-status").replaceChildren(); };
  }

  // ---------------------------------------------------------------- staff
  async function staffPage(main) {
    await ready;
    try {
      await api("/v1/staff/me");
    } catch {
      document.title = "Page not found | Escape From Tarkraft";
      main.replaceChildren(el("div", { class: "sc-404" }, el("p", { class: "dim" }, "ERROR 404"),
        el("h1", {}, "No ", el("span", {}, "extract"), " here"),
        el("p", {}, "This page does not exist or has moved."), el("a", { class: "btn", href: "/" }, "Home")));
      return;
    }
    document.title = "Staff - Escape From Tarkraft";
    const panel = el("div", { id: "sc-panel", role: "tabpanel" });
    const bar = tabs([["reports", "Reports"], ["players", "Ban or unban"], ["log", "Log"]], "reports", (k) => show(k));
    bar.setAttribute("aria-label", "Staff");
    main.replaceChildren(el("div", { class: "sc-page sc-staff" },
      el("div", { class: "sc-pagehead" }, el("h1", {}, "Staff"), el("p", { class: "dim" }, "Open reports from posts, DMs, chat and profiles. Everything here is logged.")),
      bar, panel));
    function show(k) {
      bar.select(k);
      panel.setAttribute("aria-labelledby", `tab-${k}`);
      if (k === "reports") panel.replaceChildren(pagedList(async (next) => {
        const r = await api(`/v1/staff/reports${next ? `?before=${next}` : ""}`);
        return { items: r.reports, next: r.next };
      }, reportCard, { empty: "No open reports. Nice.", label: "Reports" }));
      else if (k === "log") panel.replaceChildren(pagedList(async (next) => {
        const r = await api(`/v1/staff/log${next ? `?before=${next}` : ""}`);
        return { items: r.log, next: r.next };
      }, logRow, { empty: "No staff actions yet.", label: "Staff log" }));
      else panel.replaceChildren(banForm());
    }
    show("reports");
  }

  const KIND = { post: "Post", dm: "Direct message", chat: "Chat", player: "Player" };
  function reportCard(r) {
    const card = el("article", { class: "sc-report box" });
    const done = (msg) => { card.replaceChildren(el("p", { class: "dim" }, msg)); card.classList.add("done"); };
    const acts = el("div", { class: "sc-report-acts" });
    if (r.kind === "post") {
      acts.append(el("a", { class: "btn alt", href: postUrl(r.ref), target: "_blank", rel: "noopener" }, "Open post"));
      if (!r.postGone) {
        const rm = el("button", { type: "button", class: "btn sc-danger" }, "Remove post");
        rm.addEventListener("click", async () => {
          if (!(await confirmDialog("Remove post?", `Remove ${r.author.name}'s post for everyone and close its reports.`, "Remove", true))) return;
          try { await api("/v1/staff/remove", { body: { post: Number(r.ref) } }); done("Post removed."); }
          catch (e) { toast(e.message, true); }
        });
        acts.append(rm);
      } else {
        const close = el("button", { type: "button", class: "btn alt" }, "Close (already deleted)");
        close.addEventListener("click", async () => {
          try { await api("/v1/staff/remove", { body: { post: Number(r.ref) } }); done("Closed."); } catch (e) { toast(e.message, true); }
        });
        acts.append(close);
      }
    }
    if (r.kind === "chat") {
      const rm = el("button", { type: "button", class: "btn sc-danger" }, "Remove message");
      rm.addEventListener("click", async () => {
        if (!(await confirmDialog("Remove chat message?", `Remove ${r.author.name}'s message from the site chat and close its reports.`, "Remove", true))) return;
        try { await api("/v1/chat/remove", { body: { id: Number(r.ref) } }); done("Message removed."); }
        catch (e) { toast(e.message, true); }
      });
      acts.append(rm);
    }
    const ban = el("button", { type: "button", class: "btn alt" }, r.author.banned ? "Unban from posting" : "Ban from posting");
    ban.addEventListener("click", async () => {
      const on = !r.author.banned;
      if (!(await confirmDialog(on ? `Ban ${r.author.name}?` : `Unban ${r.author.name}?`,
        on ? "They can still log in and read, but can't post, reply, like, follow, message or chat on the site." : "They can post again.",
        on ? "Ban" : "Unban", on))) return;
      try {
        await api("/v1/staff/ban", { body: { uuid: r.author.uuid, banned: on, reason: `${KIND[r.kind]} report ${r.id}`, report: on ? r.id : undefined } });
        if (on) done(`${r.author.name} is banned from posting. Report closed.`);
        else { r.author.banned = false; ban.textContent = "Ban from posting"; toast("Unbanned."); }
      } catch (e) { toast(e.message, true); }
    });
    const dismiss = el("button", { type: "button", class: "btn alt" }, "Dismiss");
    dismiss.addEventListener("click", async () => {
      try { await api("/v1/staff/dismiss", { body: { report: r.id } }); done("Dismissed."); } catch (e) { toast(e.message, true); }
    });
    acts.append(ban, dismiss);
    card.append(
      el("div", { class: "sc-report-head" }, el("span", { class: `chip sc-kind k-${r.kind}` }, KIND[r.kind] || r.kind),
        el("a", { href: profileUrl(r.author.name), class: "sc-name" }, r.author.name),
        r.author.banned ? el("span", { class: "chip sc-banned" }, "Banned") : null,
        el("span", { class: "dim" }, "· reported ", timeEl(r.at), " by ", el("a", { href: profileUrl(r.reporter.name) }, r.reporter.name))),
      el("blockquote", { class: "sc-report-text" }, r.text || "(no text)"),
      r.reason ? el("p", { class: "sc-report-reason" }, el("b", {}, "Reason: "), r.reason) : "",
      acts);
    return card;
  }

  const ACTION = { remove_post: "removed post", remove_chat: "removed a chat message by", dismiss: "dismissed", ban: "banned", unban: "unbanned" };
  function logRow(l) {
    const target = l.action === "remove_post" ? el("a", { href: postUrl(l.target) }, `post ${l.target}`)
      : l.targetName ? el("a", { href: profileUrl(l.targetName) }, l.targetName) : l.target;
    return el("div", { class: "sc-logrow" }, el("span", { class: "dim" }, timeEl(l.at)), " ",
      el("b", {}, l.staff), ` ${ACTION[l.action] || l.action} `, target,
      l.detail ? el("div", { class: "dim sc-small" }, l.detail) : null);
  }

  function banForm() {
    const name = el("input", { type: "text", id: "sc-ban-name", autocomplete: "off", maxlength: 20, placeholder: "Player name" });
    const reason = el("input", { type: "text", id: "sc-ban-why", maxlength: 200, placeholder: "Reason (for the log)" });
    const out = el("div", { role: "status", class: "sc-status" });
    const go = async (banned) => {
      out.textContent = "";
      try {
        const r = await api("/v1/staff/ban", { body: { name: name.value.trim(), banned, reason: reason.value.trim() } });
        out.replaceChildren(el("div", { class: "msg" }, r.changed ? `${name.value.trim()} is ${banned ? "banned from posting" : "unbanned"}.`
          : `${name.value.trim()} was already ${banned ? "banned" : "not banned"}.`));
      } catch (e) {
        out.replaceChildren(el("div", { class: "msg err" }, e.message));
      }
    };
    return el("div", { class: "box sc-banform" },
      el("p", { class: "dim" }, "A ban stops posting, replies, likes, follows, DMs and chat on the site. The player can still log in and read. In game: the game server can also ban through /v1/game/webban."),
      el("label", { for: "sc-ban-name" }, "Player"), name,
      el("label", { for: "sc-ban-why" }, "Reason"), reason,
      el("div", { class: "sc-dlg-foot" }, el("button", { type: "button", class: "btn alt", onclick: () => go(false) }, "Unban"),
        el("button", { type: "button", class: "btn sc-danger", onclick: () => go(true) }, "Ban from posting")),
      out);
  }

  window.TarkSocial = { postCard, mountProfile, profileButtons, composer, feedPage, postPage, staffPage, richText, ready };
})();
