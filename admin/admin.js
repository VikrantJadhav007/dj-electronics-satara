/* DJ Electronic's Satara – Admin Portal */
(function () {
  "use strict";

  const LANGS = [["en", "English"], ["hi", "हिंदी"], ["mr", "मराठी"]];
  const ICON_CHOICES = [["grid", "Pixel grid"], ["code", "Programming"], ["amp", "Amplifier"], ["gate", "Gate / arch"], ["speaker", "Speaker"], ["bolt", "Power"], ["star", "Star"], ["tools", "Tools / repair"]];
  const SECTION_INFO = {
    products: "Products grid with category filters",
    services: "Services cards + “How it works” steps",
    studio: "Interactive Pixel LED Studio",
    gallery: "Photo gallery",
    enquiry: "Enquiry form (opens WhatsApp)",
    contact: "Contact details, QR code and map",
    videos: "YouTube / Instagram video wall (hidden while empty)",
    reviews: "Customer reviews + Google review button (hidden while empty)",
    calendar: "Booking calendar – free / few slots / booked dates"
  };
  const ENQ_LABELS = { new: "🆕 New", contacted: "📞 Contacted", quoted: "💬 Quoted", booked: "✅ Booked", done: "🏁 Done", lost: "✖ Lost" };
  const CAL_CYCLE = { free: "limited", limited: "booked", booked: "free" };
  const LANG_NAMES = { en: "English", hi: "हिंदी", mr: "मराठी" };

  function parseVideo(url) {
    let m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec((url || "").trim());
    if (m) return { type: "YouTube", thumb: "https://i.ytimg.com/vi/" + m[1] + "/mqdefault.jpg" };
    m = /^https:\/\/(?:www\.)?instagram\.com\/(reel|reels|p|tv)\/([\w-]+)/.exec((url || "").trim());
    if (m) return { type: "Instagram", thumb: "" };
    return null;
  }
  const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const niceDate = (key) => key ? new Date(key + "T00:00:00").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—";

  async function refreshEnquiryBadge() {
    if (GH.on) return [];
    try {
      const r = await api("/api/enquiries");
      state.enquiries = r.enquiries;
      const n = r.enquiries.filter((e) => e.status === "new").length;
      const b = $("#enqBadge"); b.hidden = !n; b.textContent = n;
      return r.enquiries;
    } catch (e) { return state.enquiries || []; }
  }
  const TEXT_GROUPS = {
    doc: "Browser tab", skip: "Accessibility", nav: "Menu", cta: "Buttons", products: "Products section", filter: "Products section",
    services: "Services section", process: "Services section", shape: "LED Studio", studio: "LED Studio", fx: "LED Studio",
    gallery: "Gallery section", enq: "Enquiry section", form: "Enquiry form", err: "Enquiry form", contact: "Contact section",
    footer: "Footer", pwa: "Install app / offline", toast: "Pop-up messages", msg: "WhatsApp messages", welcome: "Welcome screen"
  };

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const state = { content: null, dirty: false, tab: "dashboard" };
  const openItems = new WeakSet();

  /* ---------------- GitHub mode (site hosted on GitHub Pages, no Node server) ----------------
     The admin logs in with a fine-grained GitHub token (this repository only, Contents: read & write).
     The token stays in this browser and is sent only to api.github.com. Every Save = one commit. */
  const GH = { mode: false, on: false, pwMode: false, keyFile: undefined, owner: "", repo: "", branch: "main", token: "", pending: {}, previews: {} };
  const GH_KEY = "dje-gh";
  function ghGuessRepo() {
    try { const s = JSON.parse(localStorage.getItem(GH_KEY + "-repo") || "null"); if (s) return s; } catch (e) { /* ignore */ }
    const meta = document.querySelector('meta[name="dje-github-repo"]');
    if (meta && /^[\w.-]+\/[\w.-]+$/.test(meta.content)) return meta.content;
    if (/\.github\.io$/i.test(location.hostname)) {
      const owner = location.hostname.split(".")[0];
      const first = location.pathname.split("/")[1] || "";
      return owner + "/" + (first && first !== "admin" ? first : owner + ".github.io");
    }
    return "";
  }
  function ghSaved() {
    for (const st of [sessionStorage, localStorage]) {
      try { const v = JSON.parse(st.getItem(GH_KEY) || "null"); if (v && v.token && v.repo) return v; } catch (e) { /* ignore */ }
    }
    return null;
  }
  function ghForget() { try { sessionStorage.removeItem(GH_KEY); localStorage.removeItem(GH_KEY); } catch (e) { /* ignore */ } GH.token = ""; GH.on = false; }
  async function gh(path, opts = {}) {
    const res = await fetch("https://api.github.com" + path, {
      method: opts.method || "GET", cache: "no-store",
      headers: Object.assign({ Authorization: "Bearer " + GH.token, Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
        opts.body ? { "Content-Type": "application/json" } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    if (opts.raw && res.ok) return res.text();
    let data = {}; try { data = await res.json(); } catch (e) { /* empty */ }
    if (res.status === 401) { ghForget(); throw new Error("GitHub token is not valid or has expired. Please log in again with a new token."); }
    if (!res.ok) { const err = new Error((data && data.message) || "GitHub request failed (" + res.status + ")"); err.status = res.status; throw err; }
    return data;
  }
  const ghRepoPath = () => "/repos/" + encodeURIComponent(GH.owner) + "/" + encodeURIComponent(GH.repo);
  const ghFile = (file, ref) => gh(ghRepoPath() + "/contents/" + file + "?ref=" + encodeURIComponent(ref || GH.branch), { raw: true });

  /** Commit content.json + content.js + newly uploaded files as ONE commit on the branch. */
  async function ghCommit(content, message) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const ref = await gh(ghRepoPath() + "/git/ref/heads/" + encodeURIComponent(GH.branch));
      const head = await gh(ghRepoPath() + "/git/commits/" + ref.object.sha);
      const tree = [
        { path: "data/content.json", mode: "100644", type: "blob", content: JSON.stringify(content, null, 2) },
        { path: "data/content.js", mode: "100644", type: "blob", content: "window.SITE_CONTENT = " + JSON.stringify(content).replace(/</g, "\\u003c") + ";\n" }
      ];
      // only upload files that the content still uses
      const used = JSON.stringify(content);
      for (const [p, b64] of Object.entries(GH.pending)) {
        if (!used.includes('"' + p + '"')) continue;
        const blob = await gh(ghRepoPath() + "/git/blobs", { method: "POST", body: { content: b64, encoding: "base64" } });
        tree.push({ path: p, mode: "100644", type: "blob", sha: blob.sha });
      }
      const newTree = await gh(ghRepoPath() + "/git/trees", { method: "POST", body: { base_tree: head.tree.sha, tree } });
      const commit = await gh(ghRepoPath() + "/git/commits", { method: "POST", body: { message, tree: newTree.sha, parents: [ref.object.sha] } });
      try {
        await gh(ghRepoPath() + "/git/refs/heads/" + encodeURIComponent(GH.branch), { method: "PATCH", body: { sha: commit.sha, force: false } });
        GH.pending = {};
        return commit;
      } catch (e) { if (e.status !== 422 || attempt) throw e; /* branch moved meanwhile – rebuild on top and retry once */ }
    }
  }
  /** Keep an uploaded file in memory until Save (GitHub mode) or send it to the server. */
  async function uploadFile(dataUrl) {
    if (!GH.on) return api("/api/upload", { method: "POST", body: { dataUrl } });
    const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(dataUrl);
    const ext = m && { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "audio/mpeg": "mp3", "audio/mp4": "m4a", "audio/ogg": "ogg", "audio/wav": "wav" }[m[1]];
    if (!ext) throw new Error("Unsupported file type.");
    const p = "uploads/" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
    GH.pending[p] = m[2]; GH.previews[p] = dataUrl;
    return { path: p };
  }
  /** After a save, watch the live site until GitHub Pages serves the new version. */
  async function ghWatchLive(stamp) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 8000));
      try {
        const live = await (await fetch("../data/content.json?t=" + Date.now(), { cache: "no-store" })).json();
        if (live.updatedAt === stamp) { toast("🌐 Live now – the website shows your changes."); return; }
      } catch (e) { /* keep waiting */ }
    }
  }

  /* ---------------- tiny DOM helper ---------------- */
  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    if (attrs) for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k in e && k !== "list") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid.nodeType ? kid : String(kid));
    return e;
  }

  /* ---------------- API ---------------- */
  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: Object.assign({ "X-Requested-With": "dje-admin" }, opts.body ? { "Content-Type": "application/json" } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    });
    let data = {};
    try { data = await res.json(); } catch (e) { /* empty */ }
    if (res.status === 401 && path !== "/api/login") { showLogin(); throw new Error(data.error || "Please log in again."); }
    if (!res.ok) throw new Error(data.error || "Request failed (" + res.status + ")");
    return data;
  }

  /* ---------------- toast ---------------- */
  let toastT;
  function toast(msg, isErr) {
    const t = $("#toast");
    t.textContent = msg; t.classList.toggle("error", !!isErr); t.classList.add("show");
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), isErr ? 5000 : 2500);
  }

  /* ---------------- dirty state ---------------- */
  function markDirty() {
    state.dirty = true;
    $("#dirtyBadge").hidden = false;
    $("#saveBtn").disabled = false;
  }
  function clearDirty() {
    state.dirty = false;
    $("#dirtyBadge").hidden = true;
    $("#saveBtn").disabled = true;
  }
  window.addEventListener("beforeunload", (e) => { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------------- field builders ---------------- */
  const ensureMl = (obj, key) => { if (!obj[key] || typeof obj[key] !== "object") obj[key] = { en: obj[key] || "", hi: "", mr: "" }; return obj[key]; };

  function mlField(label, obj, key, opt = {}) {
    const val = ensureMl(obj, key);
    return h("div", { class: "ml" },
      h("div", { class: "fld-label", text: label }),
      opt.help ? h("p", { class: "help", text: opt.help }) : null,
      h("div", { class: "ml-grid" }, LANGS.map(([l, name]) => {
        const input = h(opt.area ? "textarea" : "input", {
          value: val[l] || "", lang: l, rows: opt.area ? 3 : null, "aria-label": label + " – " + name,
          oninput: (e) => { val[l] = e.target.value; markDirty(); opt.onInput && opt.onInput(); }
        });
        return h("label", { class: "ml-row" }, h("em", { text: name }), input);
      }))
    );
  }

  function textField(label, obj, key, opt = {}) {
    return h("label", { class: "fld" },
      h("span", { text: label }),
      h("input", {
        type: opt.type || "text", value: obj[key] == null ? "" : obj[key], placeholder: opt.placeholder || "",
        inputMode: opt.inputMode || null, maxLength: opt.maxLength || null,
        oninput: (e) => { obj[key] = opt.clean ? opt.clean(e.target.value) : e.target.value; markDirty(); opt.onInput && opt.onInput(); }
      }),
      opt.help ? h("p", { class: "help", text: opt.help }) : null
    );
  }

  function selectField(label, obj, key, options, opt = {}) {
    return h("label", { class: "fld" },
      h("span", { text: label }),
      h("select", { onchange: (e) => { obj[key] = e.target.value; markDirty(); opt.onInput && opt.onInput(); } },
        options.map(([v, t]) => h("option", { value: v, text: t, selected: obj[key] === v })))
    );
  }

  function toggleField(label, obj, key, opt = {}) {
    return h("label", { class: "toggle" },
      h("input", { type: "checkbox", checked: obj[key] !== false, onchange: (e) => { obj[key] = e.target.checked; markDirty(); opt.onInput && opt.onInput(); } }),
      label);
  }

  /* resize an image in the browser before upload (keeps uploads small & fast) */
  function resizeImage(file, maxDim, keepPng) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) return reject(new Error("Please choose a JPG, PNG or WebP image."));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.round(img.naturalWidth * scale), hgt = Math.round(img.naturalHeight * scale);
        const cv = document.createElement("canvas"); cv.width = w; cv.height = hgt;
        const ctx = cv.getContext("2d");
        const png = keepPng && file.type === "image/png";
        if (!png) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, hgt); }
        ctx.drawImage(img, 0, 0, w, hgt);
        URL.revokeObjectURL(url);
        resolve(cv.toDataURL(png ? "image/png" : "image/jpeg", 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read this image.")); };
      img.src = url;
    });
  }

  const imgSrc = (p) => (GH.previews[p] || (p && !/^https?:/.test(p) ? (GH.on ? "../" : "/") + p : p || ""));

  function imageField(label, obj, key, opt = {}) {
    const thumb = h("div", { class: "thumb" });
    const pathEl = h("span", { class: "path" });
    const refresh = () => {
      thumb.textContent = "";
      if (obj[key]) thumb.append(h("img", { src: imgSrc(obj[key]), alt: "" })); else thumb.textContent = "No image";
      pathEl.textContent = obj[key] || "";
    };
    const fileInput = h("input", {
      type: "file", accept: "image/png,image/jpeg,image/webp", "aria-label": "Upload " + label,
      onchange: async (e) => {
        const f = e.target.files[0]; e.target.value = "";
        if (!f) return;
        try {
          thumb.textContent = "Uploading…";
          const dataUrl = await resizeImage(f, opt.max || 1600, opt.png);
          const r = await uploadFile(dataUrl);
          obj[key] = r.path; markDirty(); refresh(); opt.onInput && opt.onInput();
          toast("Image uploaded – remember to Save changes.");
        } catch (err) { refresh(); toast(err.message, true); }
      }
    });
    refresh();
    return h("div", { class: "fld" },
      h("span", { text: label }),
      h("div", { class: "imgf" }, thumb,
        h("div", { class: "meta" },
          h("div", { class: "btns" },
            h("span", { class: "btn btn-ghost btn-sm upl" }, "⬆ Upload new", fileInput),
            opt.removable ? h("button", { type: "button", class: "btn btn-danger btn-sm", text: "Remove", onclick: () => { obj[key] = ""; markDirty(); refresh(); } }) : null),
          pathEl,
          opt.help ? h("p", { class: "help", text: opt.help }) : null))
    );
  }

  const readDataUrl = (file) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result); r.onerror = () => reject(new Error("Could not read this file."));
    r.readAsDataURL(file);
  });

  function audioField(label, obj, key, opt = {}) {
    const player = h("audio", { controls: true, preload: "none", style: "width:100%;max-width:420px" });
    const info = h("span", { class: "path" });
    const refresh = () => {
      player.hidden = !obj[key];
      if (obj[key]) player.src = imgSrc(obj[key]); else player.removeAttribute("src");
      info.textContent = obj[key] ? obj[key] : (opt.none || "No recording – the browser voice is used.");
    };
    const fileInput = h("input", {
      type: "file", accept: "audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/ogg,audio/wav,.mp3,.m4a,.ogg,.wav", "aria-label": "Upload " + label,
      onchange: async (e) => {
        const f = e.target.files[0]; e.target.value = "";
        if (!f) return;
        if (f.size > 8 * 1024 * 1024) { toast("Audio file is too large (max 8 MB). Please use a shorter MP3.", true); return; }
        try {
          info.textContent = "Uploading…";
          let dataUrl = await readDataUrl(f);
          // some systems report no / odd type for .mp3 or .m4a – normalise it; the server checks the real file content
          dataUrl = dataUrl.replace(/^data:[^;]*;/, "data:" + (/\.m4a$/i.test(f.name) ? "audio/mp4" : /\.ogg$/i.test(f.name) ? "audio/ogg" : /\.wav$/i.test(f.name) ? "audio/wav" : "audio/mpeg") + ";");
          const r = await uploadFile(dataUrl);
          obj[key] = r.path; markDirty(); refresh();
          toast("Audio uploaded – remember to Save changes.");
        } catch (err) { refresh(); toast(err.message, true); }
      }
    });
    refresh();
    return h("div", { class: "fld" },
      h("span", { text: label }),
      opt.help ? h("p", { class: "help", text: opt.help }) : null,
      player,
      h("div", { class: "btns", style: "display:flex;gap:.4rem;flex-wrap:wrap;align-items:center" },
        h("span", { class: "btn btn-ghost btn-sm upl" }, "⬆ Upload MP3 / M4A", fileInput),
        h("button", { type: "button", class: "btn btn-danger btn-sm", text: "Remove", onclick: () => { obj[key] = ""; markDirty(); refresh(); } }),
        info));
  }

  /* ---------------- generic list editor ---------------- */
  function listEditor(arr, opt) {
    const wrap = h("div");
    const list = h("div", { class: "list" });
    wrap.append(list);
    const render = () => {
      list.textContent = "";
      if (!arr.length) list.append(h("p", { class: "muted", text: opt.empty || "Nothing here yet." }));
      arr.forEach((item, i) => {
        const info = () => opt.head(item, i);
        const titleEl = h("div", { class: "title" });
        const mini = h("img", { class: "mini", alt: "" });
        const paintHead = () => {
          const t = info();
          titleEl.textContent = t.text || "(untitled)";
          if (t.sub) titleEl.append(h("small", { text: t.sub }));
          if (opt.toggleKey && item[opt.toggleKey] === false) titleEl.append(h("span", { class: "badge hidden-b", text: "Hidden" }));
          mini.hidden = !t.img; if (t.img) mini.src = imgSrc(t.img);
        };
        const body = h("div", { class: "item-body", oninput: paintHead, onchange: paintHead });
        const box = h("div", { class: "item" + (opt.toggleKey && item[opt.toggleKey] === false ? " off" : "") });
        const isOpen = () => openItems.has(item);
        const toggleOpen = () => {
          if (isOpen()) { openItems.delete(item); body.hidden = true; body.textContent = ""; }
          else { openItems.add(item); body.hidden = false; body.textContent = ""; opt.body(item, body, i); }
          editBtn.textContent = isOpen() ? "▴" : "✎";
        };
        const move = (d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; markDirty(); render(); opt.onChange && opt.onChange(); };
        const editBtn = h("button", { type: "button", class: "icon-btn", title: "Edit", "aria-label": "Edit", onclick: toggleOpen });
        const tools = h("div", { class: "tools" },
          opt.toggleKey ? h("button", {
            type: "button", class: "icon-btn", title: item[opt.toggleKey] === false ? "Show on website" : "Hide from website",
            "aria-label": "Show or hide", text: item[opt.toggleKey] === false ? "🚫" : "👁",
            onclick: () => { item[opt.toggleKey] = item[opt.toggleKey] === false; markDirty(); render(); opt.onChange && opt.onChange(); }
          }) : null,
          opt.noMove ? null : h("button", { type: "button", class: "icon-btn", title: "Move up", "aria-label": "Move up", text: "↑", disabled: i === 0, onclick: () => move(-1) }),
          opt.noMove ? null : h("button", { type: "button", class: "icon-btn", title: "Move down", "aria-label": "Move down", text: "↓", disabled: i === arr.length - 1, onclick: () => move(1) }),
          editBtn,
          opt.noDelete ? null : h("button", {
            type: "button", class: "icon-btn danger", title: "Delete", "aria-label": "Delete", text: "🗑",
            onclick: () => {
              if (opt.beforeDelete && !opt.beforeDelete(item)) return;
              if (!confirm("Delete “" + (info().text || "this item") + "”?")) return;
              arr.splice(i, 1); markDirty(); render(); opt.onChange && opt.onChange();
            }
          }));
        titleEl.addEventListener("click", toggleOpen);
        box.append(h("div", { class: "item-head" }, mini, titleEl, tools), body);
        paintHead();
        body.hidden = !isOpen();
        if (isOpen()) opt.body(item, body, i);
        editBtn.textContent = isOpen() ? "▴" : "✎";
        list.append(box);
      });
    };
    render();
    if (opt.create) {
      wrap.append(h("div", { class: "add-row" }, h("button", {
        type: "button", class: "btn btn-ghost", text: "＋ " + (opt.addLabel || "Add"),
        onclick: () => { const it = opt.create(); arr.push(it); openItems.add(it); markDirty(); render(); opt.onChange && opt.onChange(); }
      })));
    }
    wrap.refresh = render;
    return wrap;
  }

  const newMl = () => ({ en: "", hi: "", mr: "" });
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const en = (v) => (v && typeof v === "object" ? v.en : v) || "";

  function panelHead(title, desc, ...extra) {
    return h("div", { class: "ph" }, h("div", null, h("h2", { text: title }), desc ? h("p", { text: desc }) : null), ...extra);
  }

  /* ---------------- panels ---------------- */
  const panels = {
    dashboard() {
      const c = state.content;
      const stat = (n, label, tab) => h("button", { type: "button", class: "stat", onclick: () => go(tab) }, h("b", { text: String(n) }), h("span", { text: label }));
      return [
        panelHead("Welcome 👋", "Manage everything on the DJ Electronic's Satara website from here."),
        h("div", { class: "stats" },
          GH.on ? null : (() => {
            const s = stat("…", "New enquiries", "enquiries");
            refreshEnquiryBadge().then((list) => { $("b", s).textContent = list.filter((e) => e.status === "new").length + " / " + list.length; });
            return s;
          })(),
          stat(Object.values((c.calendar && c.calendar.dates) || {}).filter((v) => v === "booked").length, "Booked dates", "calendar"),
          stat(c.products.filter((p) => p.visible !== false).length + "/" + c.products.length, "Products shown", "products"),
          stat(c.gallery.length, "Gallery photos", "gallery"),
          stat(c.services.length, "Services", "services"),
          stat(c.sections.filter((s) => s.visible !== false).length + "/" + c.sections.length, "Sections shown", "sections"),
          stat(Object.values(c.texts || {}).reduce((n, o) => n + Object.keys(o || {}).length, 0), "Edited texts", "texts")),
        h("div", { class: "card" },
          h("h3", { text: "How to use the admin portal" }),
          h("div", { class: "help-box" },
            h("ol", null,
              h("li", { text: "Pick a section on the left (Business Info, Products, Gallery…)." }),
              h("li", { text: "Edit text in English, हिंदी and मराठी. Leave Hindi/Marathi empty to show the English text." }),
              h("li", { text: "Use 👁 to show/hide an item, ↑ ↓ to change order, ✎ to edit and 🗑 to delete." }),
              h("li", { text: "Upload photos with “Upload new” – they are resized automatically." }),
              h("li", { text: "Click “Save changes” at the top. The website updates immediately." })))),
        h("div", { class: "card" },
          h("h3", { text: "Last saved" }),
          h("p", { class: "muted", text: c.updatedAt ? new Date(c.updatedAt).toLocaleString() : "Not saved from the admin portal yet." }))
      ];
    },

    business() {
      const s = state.content.settings;
      const digitsOnly = (v) => v.replace(/\D/g, "").slice(-10);
      return [
        panelHead("Business Info", "Name, owner, contact numbers, address, logo and QR code."),
        h("div", { class: "card" }, h("h3", { text: "Business" }),
          h("div", { class: "grid-2" },
            textField("Business name", s, "businessName"),
            textField("Second line (city / tagline)", s, "tagline")),
          mlField("Owner name", s, "owner"),
          mlField("Owner title / role", s, "role"),
          selectField("Default language for new visitors", s, "defaultLang", LANGS.map(([v, n]) => [v, n]))),
        h("div", { class: "card" }, h("h3", { text: "Contact" }),
          h("div", { class: "grid-3" },
            textField("Phone (calls)", s, "phone", { inputMode: "numeric", clean: digitsOnly, help: "10-digit mobile number" }),
            textField("WhatsApp number", s, "whatsapp", { inputMode: "numeric", clean: digitsOnly, help: "10-digit, used for all WhatsApp buttons" }),
            textField("Email", s, "email", { type: "email" })),
          mlField("Address", s, "address", { area: true }),
          textField("Map search text", s, "mapQuery", { help: "What Google Maps should search for (e.g. full address or shop name with city)." })),
        h("div", { class: "card" }, h("h3", { text: "Logo & QR code" }),
          h("div", { class: "grid-2" },
            imageField("Logo (round, square image works best)", s, "logo", { max: 512, png: true }),
            imageField("WhatsApp QR code", s, "qr", { max: 900, removable: true, help: "Remove to hide the QR card." })))
      ];
    },

    sections() {
      const c = state.content;
      return [
        panelHead("Tabs & Sections", "Choose which sections (tabs) show on the website, their order and their menu names."),
        h("div", { class: "card" },
          h("p", { class: "help", text: "The order here is the order on the page and in the top menu. Hidden sections disappear from the page and the menu." }),
          listEditor(c.sections, {
            noDelete: true, toggleKey: "visible",
            head: (s) => ({ text: en(s.nav) || s.id, sub: SECTION_INFO[s.id] || s.id }),
            body: (s, b) => {
              b.append(mlField("Menu name", s, "nav"));
              b.append(toggleField("Show in the top menu", s, "inNav"));
              b.append(h("p", { class: "help", text: "Section headings (title, small heading, intro) are edited in “Website Texts”." }));
            }
          }))
      ];
    },

    hero() {
      const hero = state.content.hero;
      hero.orbit = hero.orbit || ["", "", ""];
      const orbitObj = { get 0() { return hero.orbit[0]; }, set 0(v) { hero.orbit[0] = v; }, get 1() { return hero.orbit[1]; }, set 1(v) { hero.orbit[1] = v; }, get 2() { return hero.orbit[2]; }, set 2(v) { hero.orbit[2] = v; } };
      return [
        panelHead("Home Banner", "The first screen visitors see."),
        h("div", { class: "card" }, h("h3", { text: "Text" }),
          mlField("Small line above the title", hero, "eyebrow"),
          mlField("Introduction", hero, "lead", { area: true }),
          textField("Badge under the main photo", hero, "badge")),
        h("div", { class: "card" }, h("h3", { text: "Photos" }),
          imageField("Main photo", hero, "image", { max: 1400 }),
          h("div", { class: "grid-3" },
            imageField("Small round photo 1", orbitObj, 0, { max: 400, removable: true }),
            imageField("Small round photo 2", orbitObj, 1, { max: 400, removable: true }),
            imageField("Small photo 3", orbitObj, 2, { max: 400, removable: true }))),
        h("div", { class: "card" }, h("h3", { text: "Highlight tags" }),
          listEditor(hero.tags = hero.tags || [], {
            head: (t) => ({ text: en(t) }),
            body: (t, b) => { const holder = { v: t }; b.append(mlField("Tag", holder, "v")); },
            create: newMl, addLabel: "Add tag"
          }))
      ];
    },

    /* ---------- 📥 Enquiry Inbox ---------- */
    enquiries() {
      if (GH.on) return [panelHead("Enquiry Inbox", "Not available on GitHub Pages."),
        h("div", { class: "card help-box", text: "GitHub Pages only hosts files, so website enquiries cannot be stored here. Visitors' enquiries still reach you on WhatsApp. The Enquiry Inbox works when the website runs on a Node.js host (npm start)." })];
      const view = { status: "all", q: "" };
      const listBox = h("div", { class: "enq-list" }, h("p", { class: "muted", text: "Loading enquiries…" }));
      const chips = h("div", { class: "enq-chips" });
      const search = h("input", { class: "search", type: "search", placeholder: "Search name, phone, product, message…", oninput: (e) => { view.q = e.target.value.trim().toLowerCase(); draw(); } });
      let all = [];

      const patch = async (e, body) => {
        try { const r = await api("/api/enquiries/" + e.id, { method: "PATCH", body }); Object.assign(e, r.enquiry); refreshEnquiryBadge(); return true; }
        catch (err) { toast(err.message, true); return false; }
      };

      function draw() {
        chips.textContent = "";
        const counts = { all: all.length };
        all.forEach((e) => { counts[e.status] = (counts[e.status] || 0) + 1; });
        ["all"].concat(Object.keys(ENQ_LABELS)).forEach((s) => {
          if (s !== "all" && !counts[s]) return;
          chips.append(h("button", { type: "button", class: "chip-a" + (view.status === s ? " on" : ""), text: (s === "all" ? "All" : ENQ_LABELS[s]) + " (" + (counts[s] || 0) + ")", onclick: () => { view.status = s; draw(); } }));
        });
        const rows = all.filter((e) => (view.status === "all" || e.status === view.status) &&
          (!view.q || [e.name, e.phone, e.product, e.message, e.note].join(" ").toLowerCase().includes(view.q)));
        listBox.textContent = "";
        if (!all.length) { listBox.append(h("div", { class: "help-box", text: "No enquiries yet. When visitors send the enquiry form on the website, they appear here (and WhatsApp still opens for them as before)." })); return; }
        if (!rows.length) { listBox.append(h("p", { class: "muted", text: "No enquiries match." })); return; }
        rows.forEach((e) => listBox.append(card(e)));
      }

      function card(e) {
        const when = new Date(e.created);
        const statusSel = h("select", { class: "enq-status st-" + e.status, "aria-label": "Status",
          onchange: async (ev) => {
            const prev = e.status;
            if (await patch(e, { status: ev.target.value })) {
              ev.target.className = "enq-status st-" + e.status; draw(); toast("Status updated.");
              if (e.status === "booked" && e.date && prev !== "booked") offerBook(e);
            } else ev.target.value = prev;
          } }, Object.entries(ENQ_LABELS).map(([v, t]) => h("option", { value: v, text: t, selected: e.status === v })));
        const noteState = h("span", { class: "muted small" });
        const note = h("textarea", { class: "enq-note", rows: 2, placeholder: "Private note (e.g. quoted ₹…, call back on…)", value: e.note || "",
          onchange: async (ev) => { noteState.textContent = "Saving…"; noteState.textContent = (await patch(e, { note: ev.target.value })) ? "✔ Note saved" : ""; } });
        const waText = "Namaskar " + e.name + ", DJ Electronic's Satara here – regarding your enquiry for " + (e.product || "our products") + (e.date ? " on " + niceDate(e.date) : "") + ".";
        return h("article", { class: "enq-card" + (e.status === "new" ? " is-new" : "") },
          h("div", { class: "enq-top" },
            h("div", { class: "enq-who" }, h("strong", { text: e.name }), h("small", { text: when.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " · " + (LANG_NAMES[e.lang] || e.lang) })),
            statusSel),
          h("dl", { class: "enq-facts" },
            h("dt", { text: "Mobile" }), h("dd", null, h("a", { href: "tel:+91" + e.phone, text: "+91 " + e.phone })),
            h("dt", { text: "Product" }), h("dd", { text: e.product || "—" }),
            h("dt", { text: "Event date" }), h("dd", { text: niceDate(e.date) }),
            h("dt", { text: "Message" }), h("dd", { class: "enq-msg", text: e.message || "—" })),
          note, noteState,
          h("div", { class: "enq-actions" },
            h("a", { class: "btn btn-ghost btn-sm", href: "tel:+91" + e.phone, text: "📞 Call" }),
            h("a", { class: "btn btn-sm btn-wa-a", href: "https://wa.me/91" + e.phone + "?text=" + encodeURIComponent(waText), target: "_blank", rel: "noopener", text: "💬 WhatsApp" }),
            e.date ? h("button", { type: "button", class: "btn btn-ghost btn-sm", text: "📅 Mark date booked", onclick: () => offerBook(e, true) }) : null,
            h("button", { type: "button", class: "btn btn-danger btn-sm", text: "🗑 Delete",
              onclick: async () => {
                if (!confirm("Delete the enquiry from " + e.name + "? This cannot be undone.")) return;
                try { await api("/api/enquiries/" + e.id, { method: "DELETE" }); all = all.filter((x) => x !== e); draw(); refreshEnquiryBadge(); toast("Deleted."); }
                catch (err) { toast(err.message, true); }
              } })));
      }

      function offerBook(e, direct) {
        const dates = (state.content.calendar = state.content.calendar || { dates: {} }).dates;
        if (dates[e.date] === "booked") { if (direct) toast(niceDate(e.date) + " is already marked booked."); return; }
        if (!confirm("Mark " + niceDate(e.date) + " as BOOKED on the website calendar?")) return;
        dates[e.date] = "booked"; markDirty();
        toast("Date marked – click “Save changes” to update the website.");
      }

      function toCsv() {
        const cols = ["created", "name", "phone", "product", "date", "message", "status", "note", "lang"];
        const esc = (v) => { let s = String(v == null ? "" : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
        const lines = [cols.join(",")].concat(all.map((e) => cols.map((k) => esc(e[k])).join(",")));
        const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
        const a = h("a", { href: URL.createObjectURL(blob), download: "enquiries-" + new Date().toISOString().slice(0, 10) + ".csv" });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }

      const purgeDays = h("input", { type: "number", min: 1, max: 3650, value: 365, style: "width:90px", "aria-label": "Days" });
      (async () => { all = await refreshEnquiryBadge(); draw(); })();
      return [
        panelHead("Enquiry Inbox", "Every enquiry sent from the website form. Update the status as you follow up.",
          h("div", { style: "display:flex;gap:.5rem;flex-wrap:wrap" },
            h("button", { type: "button", class: "btn btn-ghost btn-sm", text: "↻ Refresh", onclick: async () => { all = await refreshEnquiryBadge(); draw(); } }),
            h("button", { type: "button", class: "btn btn-ghost btn-sm", text: "⬇ Export to Excel (CSV)", onclick: toCsv }))),
        h("div", { class: "card" }, search, chips, listBox),
        h("div", { class: "card" },
          h("h3", { text: "🧹 Clean up old enquiries" }),
          h("p", { class: "help", text: "Customer details are personal data – keep them only as long as you need them. Export first if you want a copy." }),
          h("div", { style: "display:flex;gap:.6rem;align-items:center;flex-wrap:wrap" },
            h("span", { text: "Delete enquiries older than" }), purgeDays, h("span", { text: "days" }),
            h("button", { type: "button", class: "btn btn-danger btn-sm", text: "Delete old enquiries",
              onclick: async () => {
                const d = Math.round(+purgeDays.value);
                if (!confirm("Permanently delete all enquiries older than " + d + " days?")) return;
                try { const r = await api("/api/enquiries/purge", { method: "POST", body: { days: d } }); toast(r.removed + " enquiries deleted."); all = await refreshEnquiryBadge(); draw(); }
                catch (err) { toast(err.message, true); }
              } })))
      ];
    },

    /* ---------- 📅 Booking Calendar ---------- */
    calendar() {
      const c = state.content;
      const cal = c.calendar = c.calendar || { dates: {} };
      cal.dates = cal.dates || {};
      const now = new Date(); const view = { y: now.getFullYear(), m: now.getMonth() };
      const title = h("h3", { class: "acal-title" });
      const grid = h("div", { class: "acal-grid" });
      const enqByDate = {};
      (async () => { (await refreshEnquiryBadge()).forEach((e) => { if (e.date) enqByDate[e.date] = (enqByDate[e.date] || 0) + 1; }); draw(); })();

      function draw() {
        const first = new Date(view.y, view.m, 1);
        title.textContent = first.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
        grid.textContent = "";
        ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].forEach((d) => grid.append(h("span", { class: "acal-dow", text: d })));
        for (let i = 0; i < (first.getDay() + 6) % 7; i++) grid.append(h("span"));
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const n = new Date(view.y, view.m + 1, 0).getDate();
        for (let d = 1; d <= n; d++) {
          const date = new Date(view.y, view.m, d), key = ymd(date), st = cal.dates[key] || "free";
          const past = date < today;
          grid.append(h("button", {
            type: "button", class: "acal-day st-" + st + (past ? " past" : ""), disabled: past,
            title: niceDate(key) + " – " + { free: "Available", limited: "Few slots left", booked: "Booked" }[st] + " (click to change)",
            onclick: () => { const next = CAL_CYCLE[st]; if (next === "free") delete cal.dates[key]; else cal.dates[key] = next; markDirty(); draw(); }
          }, h("b", { text: String(d) }), enqByDate[key] ? h("small", { text: "📥 " + enqByDate[key] }) : null));
        }
      }
      draw();
      const move = (k) => { view.m += k; if (view.m < 0) { view.m = 11; view.y--; } if (view.m > 11) { view.m = 0; view.y++; } draw(); };
      return [
        panelHead("Booking Calendar", "Click a date to change it: Available → Few slots left → Booked → Available. Then Save changes."),
        h("div", { class: "card acal" },
          h("div", { class: "acal-head" },
            h("button", { type: "button", class: "icon-btn", text: "‹", "aria-label": "Previous month", onclick: () => move(-1) }),
            title,
            h("button", { type: "button", class: "icon-btn", text: "›", "aria-label": "Next month", onclick: () => move(1) })),
          grid,
          h("div", { class: "acal-legend" },
            h("span", { class: "lg st-free", text: "Available" }), h("span", { class: "lg st-limited", text: "Few slots left" }),
            h("span", { class: "lg st-booked", text: "Booked" }), h("span", { class: "muted", text: "📥 = enquiries for that date" }))),
        h("div", { class: "card" },
          h("h3", { text: "🧹 Tidy up" }),
          h("button", { type: "button", class: "btn btn-ghost btn-sm", text: "Remove past dates from the calendar",
            onclick: () => { const t0 = ymd(new Date()); let n = 0; Object.keys(cal.dates).forEach((k) => { if (k < t0) { delete cal.dates[k]; n++; } }); markDirty(); draw(); toast(n + " past dates removed – Save changes to apply."); } }))
      ];
    },

    /* ---------- 🎬 Videos ---------- */
    videos() {
      const c = state.content;
      c.videos = c.videos || [];
      return [
        panelHead("Videos", "Paste YouTube or Instagram Reel links. Videos load only when a visitor taps them, so the site stays fast."),
        h("div", { class: "card" },
          h("div", { class: "help-box" }, "Supported links: ",
            h("code", { text: "youtube.com/watch?v=…" }), ", ", h("code", { text: "youtu.be/…" }), ", ", h("code", { text: "youtube.com/shorts/…" }), ", ",
            h("code", { text: "instagram.com/reel/…" }), ". The Videos section stays hidden on the website until you add one."),
          h("div", { style: "height:.8rem" }),
          listEditor(c.videos, {
            toggleKey: "visible",
            head: (v) => { const p = parseVideo(v.url); return { text: en(v.title) || (p ? p.type + " video" : "(paste a link)"), sub: p ? p.type : (v.url ? "⚠ Not a YouTube / Instagram link" : "No link yet"), img: p && p.thumb }; },
            body: (v, b) => {
              const status = h("p", { class: "help" });
              const check = () => { const p = parseVideo(v.url); status.textContent = !v.url ? "" : p ? "✔ " + p.type + " link recognised" : "✖ This is not a YouTube or Instagram link – it won't be shown."; status.style.color = p ? "#6ff0a0" : "#ff8aa0"; };
              b.append(textField("Video link", v, "url", { placeholder: "https://www.youtube.com/watch?v=…", onInput: check }), status, mlField("Title (optional)", v, "title"));
              check();
            },
            create: () => ({ url: "", title: newMl(), visible: true }),
            addLabel: "Add video"
          }))
      ];
    },

    /* ---------- ⭐ Reviews ---------- */
    reviews() {
      const c = state.content;
      c.reviews = c.reviews || [];
      return [
        panelHead("Reviews", "Customer reviews shown on the website, plus a button for visitors to review you on Google."),
        h("div", { class: "card" },
          h("h3", { text: "Google reviews link" }),
          textField("Your Google review link", c.settings, "googleReviewUrl", { placeholder: "https://g.page/r/…/review", help: "In your Google Business Profile, choose “Ask for reviews” and copy the link. Leave empty to hide the button." })),
        h("div", { class: "card" },
          h("h3", { text: "Customer reviews" }),
          h("div", { class: "help-box", text: "Only add genuine reviews from real customers, with their permission. Made-up reviews mislead customers and can break consumer-protection and platform rules." }),
          h("div", { style: "height:.8rem" }),
          listEditor(c.reviews, {
            toggleKey: "visible",
            head: (r) => ({ text: (r.name || "(new review)") + "  " + "★".repeat(Math.round(+r.rating || 5)), sub: (en(r.text) || "").slice(0, 80) }),
            body: (r, b) => b.append(
              h("div", { class: "grid-3" },
                textField("Customer name", r, "name", { placeholder: "e.g. Ganesh Mitra Mandal" }),
                selectField("Rating", r, "rating", [["5", "★★★★★ 5"], ["4", "★★★★ 4"], ["3", "★★★ 3"], ["2", "★★ 2"], ["1", "★ 1"]]),
                textField("Date", r, "date", { type: "date" })),
              mlField("Place / event (optional)", r, "place"),
              mlField("Review text", r, "text", { area: true, help: "Write it in the language the customer used; other languages are optional." })),
            create: () => ({ name: "", rating: "5", date: ymd(new Date()), place: newMl(), text: newMl(), visible: true }),
            addLabel: "Add review"
          }))
      ];
    },

    welcome() {
      const c = state.content;
      const w = c.welcome = c.welcome || { enabled: true, version: 1, djEffect: true, mantraSeconds: 15, welcomeAudio: "", mantraAudio: "" };
      const secs = h("input", {
        type: "number", min: 5, max: 120, step: 1, value: w.mantraSeconds || 15,
        oninput: (e) => { const v = Math.round(Number(e.target.value)); if (v >= 5 && v <= 120) { w.mantraSeconds = v; markDirty(); } }
      });
      const versionNote = h("span", { class: "muted", text: "Current round: " + (w.version || 1) });
      return [
        panelHead("Welcome Sound", "The welcome screen and sound new visitors get on their first visit."),
        h("div", { class: "card" },
          h("h3", { text: "On / off" }),
          toggleField("Show the welcome screen & sound to first-time visitors", w, "enabled"),
          h("div", { class: "help-box", style: "margin-top:.8rem" },
            "Browsers do not allow websites to play sound by themselves. So first-time visitors see a welcome screen; the sound starts when they tap “Enter with sound”. ",
            "Each visitor sees it once. You can test it any time: ",
            h("a", { href: "../index.html?welcome=1", target: "_blank", rel: "noopener", text: "open website with welcome ↗" }))),
        h("div", { class: "card" },
          h("h3", { text: "1 · Welcome" }),
          mlField("Welcome heading (on screen)", w, "title"),
          mlField("Spoken welcome (read by the browser voice)", w, "speech", { help: "Used only when no welcome recording is uploaded." }),
          toggleField("Play DJ intro effect (riser + bass drop) before the welcome", w, "djEffect"),
          h("div", { style: "height:.8rem" }),
          audioField("Welcome recording (optional)", w, "welcomeAudio", { help: "Upload your own “Welcome to DJ Electronic's Satara” voice/jingle (MP3, a few seconds). It replaces the browser voice." })),
        h("div", { class: "card" },
          h("h3", { text: "2 · Mantra" }),
          textField("Mantra text (Marathi / Hindi)", w, "mantraText", { help: "Shown on screen and read by the Marathi/Hindi browser voice." }),
          textField("Mantra in English letters", w, "mantraLatin", { help: "Used on devices that have no Marathi/Hindi voice." }),
          h("label", { class: "fld", style: "max-width:220px" }, h("span", { text: "Mantra duration (seconds)" }), secs, h("p", { class: "help", text: "5 – 120 seconds. Default 15." })),
          audioField("Mantra recording (optional, recommended)", w, "mantraAudio", { help: "Upload a recording of “Shree Swami Samarth, Jay Jay Swami Samarth” (MP3, max 8 MB). It plays for the duration above and fades out. Only use recordings you own or have permission to use." })),
        h("div", { class: "card" },
          h("h3", { text: "Play again for everyone" }),
          h("p", { class: "help", text: "Visitors who already heard the welcome won't hear it again. Click below (then Save) to show it once more to everyone – e.g. after uploading a new recording or on a festival." }),
          h("div", { style: "display:flex;gap:.8rem;align-items:center;flex-wrap:wrap" },
            h("button", { type: "button", class: "btn btn-ghost", text: "🔁 Show again to all visitors", onclick: () => { w.version = (w.version || 1) + 1; versionNote.textContent = "Current round: " + w.version + " (save to apply)"; markDirty(); } }),
            versionNote))
      ];
    },

    products() {
      const c = state.content;
      const catOptions = () => c.categories.map((k) => [k.id, en(k.name) || k.id]);
      let prodList;
      const catList = listEditor(c.categories, {
        head: (k) => ({ text: en(k.name) || "(new category)", sub: c.products.filter((p) => p.category === k.id).length + " products" }),
        body: (k, b) => b.append(mlField("Category name", k, "name")),
        create: () => ({ id: uid("c"), name: newMl() }),
        addLabel: "Add category",
        beforeDelete: (k) => { const n = c.products.filter((p) => p.category === k.id).length; return !n || confirm(n + " product(s) use this category. They will stay on the site but won't be in any filter. Continue?"); },
        onChange: () => prodList && prodList.refresh()
      });
      prodList = listEditor(c.products, {
        toggleKey: "visible",
        head: (p) => ({ text: en(p.name) || "(new product)", sub: (c.categories.find((k) => k.id === p.category) || {}).name ? en(c.categories.find((k) => k.id === p.category).name) : "No category", img: p.image }),
        body: (p, b) => {
          b.append(
            mlField("Product name", p, "name"),
            mlField("Description", p, "desc", { area: true }),
            h("div", { class: "grid-2" },
              selectField("Category", p, "category", [["", "— none —"]].concat(catOptions())),
              selectField("Photo fit", p, "fit", [["cover", "Fill the box (crop edges)"], ["contain", "Show whole photo"]])),
            imageField("Photo", p, "image", { max: 1200 }));
        },
        create: () => ({ id: uid("p"), visible: true, category: (c.categories[0] || {}).id || "", image: "", fit: "cover", name: newMl(), desc: newMl() }),
        addLabel: "Add product"
      });
      return [
        panelHead("Products", "Add, edit, hide or re-order products. Each product gets an “Enquire” button that opens WhatsApp."),
        h("div", { class: "card" }, h("h3", { text: "💡 Products" }), prodList),
        h("div", { class: "card" }, h("h3", { text: "🏷️ Categories (filter buttons)" }), catList)
      ];
    },

    services() {
      const c = state.content;
      return [
        panelHead("Services & Steps", "Service cards and the “How it works” steps."),
        h("div", { class: "card" }, h("h3", { text: "🛠️ Services" }),
          listEditor(c.services, {
            head: (s) => ({ text: en(s.title) || "(new service)" }),
            body: (s, b) => b.append(
              mlField("Title", s, "title"),
              mlField("Description", s, "desc", { area: true }),
              selectField("Icon", s, "icon", ICON_CHOICES)),
            create: () => ({ icon: "star", title: newMl(), desc: newMl() }),
            addLabel: "Add service"
          })),
        h("div", { class: "card" }, h("h3", { text: "🔢 How it works – steps" }),
          h("p", { class: "help", text: "Up to 4 steps look best. Remove all steps to hide this box." }),
          listEditor(c.process, {
            head: (s, i) => ({ text: (i + 1) + ". " + (en(s.title) || "(new step)") }),
            body: (s, b) => b.append(mlField("Step title", s, "title"), mlField("Short description", s, "desc")),
            create: () => ({ title: newMl(), desc: newMl() }),
            addLabel: "Add step"
          }))
      ];
    },

    gallery() {
      const c = state.content;
      return [
        panelHead("Gallery", "Photos of your work. Visitors can tap a photo to see it large."),
        h("div", { class: "card" },
          h("p", { class: "help", text: "Tip: “Tall” and “Wide” tiles make the grid more interesting. Use them for portrait / landscape photos." }),
          listEditor(c.gallery, {
            head: (g) => ({ text: en(g.caption) || "(no caption)", sub: { normal: "Normal tile", tall: "Tall tile", wide: "Wide tile" }[g.size || "normal"], img: g.image }),
            body: (g, b) => b.append(
              imageField("Photo", g, "image", { max: 1800 }),
              mlField("Caption", g, "caption"),
              selectField("Tile size", g, "size", [["normal", "Normal"], ["tall", "Tall (2 rows)"], ["wide", "Wide (2 columns)"]])),
            create: () => ({ image: "", caption: newMl(), size: "normal" }),
            addLabel: "Add photo"
          }))
      ];
    },

    occasions() {
      const c = state.content;
      return [
        panelHead("Festivals & Occasions", "Shown as tags next to the enquiry form."),
        h("div", { class: "card" },
          listEditor(c.occasions, {
            head: (o) => ({ text: en(o) || "(new)" }),
            body: (o, b) => { const holder = { v: o }; b.append(mlField("Name", holder, "v")); },
            create: newMl, addLabel: "Add festival / occasion"
          }))
      ];
    },

    texts() {
      const c = state.content;
      c.texts = c.texts || {};
      LANGS.forEach(([l]) => { c.texts[l] = c.texts[l] || {}; });
      const keys = Object.keys(window.I18N.en);
      const search = h("input", { class: "search", type: "search", placeholder: "Search texts… (e.g. “Call”, “contact”, “WhatsApp”)" });
      const container = h("div");
      const groups = {};
      keys.forEach((k) => { const g = TEXT_GROUPS[k.split(".")[0]] || "Other"; (groups[g] = groups[g] || []).push(k); });
      const rows = [];
      Object.entries(groups).forEach(([g, ks]) => {
        const box = h("div", { class: "tgroup" }, h("h4", { text: g }));
        ks.forEach((k) => {
          const changed = () => LANGS.some(([l]) => c.texts[l][k]);
          const row = h("div", { class: "trow" + (changed() ? " changed" : "") }, h("code", { text: k }));
          const long = (window.I18N.en[k] || "").length > 70 || /\n/.test(window.I18N.en[k]);
          row.append(h("div", { class: "ml-grid" }, LANGS.map(([l, name]) => h("label", { class: "ml-row" },
            h("em", { text: name }),
            h(long ? "textarea" : "input", {
              value: c.texts[l][k] || "", placeholder: (window.I18N[l] || {})[k] || "", lang: l, rows: long ? 3 : null,
              oninput: (e) => {
                const v = e.target.value;
                if (v.trim() && v !== (window.I18N[l] || {})[k]) c.texts[l][k] = v; else delete c.texts[l][k];
                row.classList.toggle("changed", changed()); markDirty();
              }
            })))));
          row.dataset.search = (k + " " + LANGS.map(([l]) => (window.I18N[l] || {})[k] + " " + (c.texts[l][k] || "")).join(" ")).toLowerCase();
          rows.push(row); box.append(row);
        });
        container.append(box);
      });
      search.addEventListener("input", () => {
        const q = search.value.trim().toLowerCase();
        rows.forEach((r) => { r.hidden = q && !r.dataset.search.includes(q); });
        $$(".tgroup", container).forEach((g) => { g.hidden = !$$(".trow", g).some((r) => !r.hidden); });
      });
      return [
        panelHead("Website Texts", "Every heading, button and message on the website. The grey text is the current default – type to replace it, clear the box to go back to the default."),
        h("div", { class: "card" },
          h("p", { class: "help", text: "In WhatsApp messages keep the words in {curly brackets} – they are filled in automatically (e.g. {name}, {p})." }),
          search, container)
      ];
    },

    account() {
      const pw = { current: "", next: "", again: "" };
      const backupBox = h("div", { class: "backup-list" }, h("p", { class: "muted", text: "Loading…" }));
      const loadBackups = async () => {
        if (GH.on) return loadHistory();
        try {
          const r = await api("/api/backups");
          backupBox.textContent = "";
          if (!r.backups.length) backupBox.append(h("p", { class: "muted", text: "No backups yet – one is made automatically every time you save." }));
          r.backups.forEach((f) => {
            const m = /content-(\d{4})-(\d\d)-(\d\d)T(\d\d)-(\d\d)-(\d\d)/.exec(f);
            const when = m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6])).toLocaleString() : f;
            backupBox.append(h("div", null, h("span", { text: when }), h("button", {
              type: "button", class: "btn btn-ghost btn-sm", text: "Restore",
              onclick: async () => {
                if (!confirm("Restore the website to the version from " + when + "?" + (state.dirty ? "\nYour unsaved changes will be lost." : ""))) return;
                try { await api("/api/restore", { method: "POST", body: { file: f } }); await loadContent(); toast("Restored."); go("dashboard"); }
                catch (e) { toast(e.message, true); }
              }
            })));
          });
        } catch (e) { backupBox.textContent = e.message; }
      };
      async function loadHistory() {
        try {
          const list = await gh(ghRepoPath() + "/commits?path=data/content.json&per_page=25&sha=" + encodeURIComponent(GH.branch));
          backupBox.textContent = "";
          list.forEach((c, i) => {
            const when = new Date(c.commit.committer.date).toLocaleString("en-IN");
            backupBox.append(h("div", null, h("span", { text: when + (i === 0 ? "  (current)" : "") }), i === 0 ? null : h("button", {
              type: "button", class: "btn btn-ghost btn-sm", text: "Load this version",
              onclick: async () => {
                if (!confirm("Load the website content from " + when + "?" + (state.dirty ? "\nYour unsaved changes will be lost." : "") + "\nIt goes live only after you click Save changes.")) return;
                try { state.content = JSON.parse(await ghFile("data/content.json", c.sha)); markDirty(); toast("Old version loaded – check it, then Save changes to publish."); go("dashboard"); }
                catch (e) { toast(e.message, true); }
              }
            })));
          });
        } catch (e) { backupBox.textContent = e.message; }
      }
      loadBackups();
      const pwErr = h("p", { class: "err", hidden: true });
      const pwForm = h("form", {
        onsubmit: async (e) => {
          e.preventDefault(); pwErr.hidden = true;
          if (pw.next.length < 8) { pwErr.textContent = "New password must be at least 8 characters."; pwErr.hidden = false; return; }
          if (pw.next !== pw.again) { pwErr.textContent = "New passwords do not match."; pwErr.hidden = false; return; }
          try { await api("/api/password", { method: "POST", body: { current: pw.current, next: pw.next } }); pwForm.reset(); toast("Password changed."); }
          catch (err) { pwErr.textContent = err.message; pwErr.hidden = false; }
        }
      },
        h("div", { class: "grid-3" },
          h("label", { class: "fld" }, h("span", { text: "Current password" }), h("input", { type: "password", autocomplete: "current-password", required: true, oninput: (e) => { pw.current = e.target.value; } })),
          h("label", { class: "fld" }, h("span", { text: "New password" }), h("input", { type: "password", autocomplete: "new-password", required: true, minLength: 8, oninput: (e) => { pw.next = e.target.value; } })),
          h("label", { class: "fld" }, h("span", { text: "Repeat new password" }), h("input", { type: "password", autocomplete: "new-password", required: true, oninput: (e) => { pw.again = e.target.value; } }))),
        pwErr,
        h("button", { class: "btn btn-primary", type: "submit", text: "Change password" }));

      const importInput = h("input", {
        type: "file", accept: "application/json,.json", "aria-label": "Import content file",
        onchange: async (e) => {
          const f = e.target.files[0]; e.target.value = ""; if (!f) return;
          try {
            const data = JSON.parse(await f.text());
            if (!data.settings || !Array.isArray(data.products)) throw new Error("This doesn't look like a website content file.");
            if (!confirm("Replace all website content with this file? (You still need to click Save changes.)")) return;
            state.content = data; markDirty(); toast("Imported – check it, then Save changes."); go("dashboard");
          } catch (err) { toast(err.message, true); }
        }
      });
      return [
        panelHead("Account & Backup", GH.on ? "GitHub connection, version history and export / import." : "Password, automatic backups and export / import."),
        GH.on
          ? h("div", { class: "card" }, h("h3", { text: "🔗 GitHub connection" }),
              h("p", null, "Saving to ", h("a", { href: "https://github.com/" + GH.owner + "/" + GH.repo, target: "_blank", rel: "noopener", text: GH.owner + "/" + GH.repo }), " (branch " + GH.branch + ")."),
              h("p", { class: "help", text: "Your access token is kept only in this browser. On a shared computer, use Log out when you finish. To block access completely, delete the token on GitHub (Settings → Developer settings → Fine-grained tokens)." }))
          : h("div", { class: "card" }, h("h3", { text: "🔐 Change password" }), pwForm),
        GH.on ? ghPasswordCard() : null,
        h("div", { class: "card" }, h("h3", { text: GH.on ? "🕒 Version history" : "🕒 Automatic backups" }),
          h("p", { class: "help", text: GH.on ? "Every Save is kept on GitHub. Load an older version if something goes wrong, then Save to publish it." : "A copy is saved before every change (last 30 kept). Restore one if something goes wrong." }), backupBox),
        h("div", { class: "card" }, h("h3", { text: "📦 Export / import" }),
          h("p", { class: "help", text: "Download all website content as a file (keep it safe), or load a previously exported file." }),
          h("div", { class: "btns", style: "display:flex;gap:.5rem;flex-wrap:wrap" },
            h("button", {
              type: "button", class: "btn btn-ghost", text: "⬇ Export content",
              onclick: () => {
                const blob = new Blob([JSON.stringify(state.content, null, 2)], { type: "application/json" });
                const a = h("a", { href: URL.createObjectURL(blob), download: "dj-electronics-content-" + new Date().toISOString().slice(0, 10) + ".json" });
                document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }
            }),
            h("span", { class: "btn btn-ghost upl" }, "⬆ Import content", importInput)))
      ];
    }
  };

  /* ---------------- navigation ---------------- */
  function go(tab) {
    state.tab = panels[tab] ? tab : "dashboard";
    $$("#sidebar button").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
    const panel = $("#panel");
    panel.textContent = "";
    panel.append(...[].concat(panels[state.tab]()).filter(Boolean));
    document.body.classList.remove("menu-open");
    window.scrollTo(0, 0);
    if (location.hash !== "#" + state.tab) history.replaceState(null, "", "#" + state.tab);
  }
  $("#sidebar").addEventListener("click", (e) => { const b = e.target.closest("button[data-tab]"); if (b) go(b.dataset.tab); });
  $("#menuBtn").addEventListener("click", () => document.body.classList.toggle("menu-open"));

  /* ---------------- save / logout ---------------- */
  $("#saveBtn").addEventListener("click", async () => {
    const btn = $("#saveBtn");
    btn.disabled = true; btn.textContent = "Saving…";
    try {
      if (GH.on) {
        const err = ghValidate(state.content); if (err) throw new Error(err);
        const stamp = new Date().toISOString();
        const c = Object.assign({}, state.content, { updatedAt: stamp });
        await ghCommit(c, "Admin: update website content (" + stamp.slice(0, 16).replace("T", " ") + " UTC)");
        state.content.updatedAt = stamp;
        clearDirty(); toast("✔ Saved to GitHub – the live website updates in about 1–2 minutes.");
        ghWatchLive(stamp);
      } else {
        const r = await api("/api/content", { method: "PUT", body: state.content });
        state.content.updatedAt = r.updatedAt;
        clearDirty(); toast("✔ Saved – the website is updated.");
      }
    } catch (e) { toast(e.message, true); btn.disabled = false; }
    btn.textContent = "Save changes";
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); if (state.dirty) $("#saveBtn").click(); }
  });
  $("#logoutBtn").addEventListener("click", async () => {
    if (state.dirty && !confirm("You have unsaved changes. Log out anyway?")) return;
    if (GH.mode) { ghForget(); clearDirty(); showGithubLogin(""); return; }
    try { await api("/api/logout", { method: "POST" }); } catch (e) { /* ignore */ }
    clearDirty(); showLogin();
  });

  /* ---------------- login / boot ---------------- */
  function showLogin(configured = true) {
    $("#appView").hidden = true; $("#authView").hidden = false;
    $("#setupNote").hidden = configured;
    $("#pwField").hidden = !configured; $("#loginBtn").hidden = !configured;
    if (configured) $("#loginPw").focus();
  }
  async function loadContent() {
    if (GH.on) { state.content = JSON.parse(await ghFile("data/content.json")); GH.pending = {}; clearDirty(); return; }
    const res = await fetch("/api/content", { credentials: "same-origin", cache: "no-store" });
    state.content = await res.json();
    clearDirty();
  }
  async function showApp() {
    await loadContent();
    $("#authView").hidden = true; $("#appView").hidden = false;
    $$('#sidebar [data-tab="enquiries"]').forEach((b) => { b.hidden = GH.on; });
    refreshEnquiryBadge();
    go((location.hash || "").slice(1) || "dashboard");
  }
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (GH.mode) return ghLoginSubmit();
    const err = $("#loginErr"); err.hidden = true;
    try {
      await api("/api/login", { method: "POST", body: { password: $("#loginPw").value } });
      $("#loginPw").value = "";
      await showApp();
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
  });

  // Shown when the page is opened without the website server (double-clicked file, Live Server, plain hosting…)
  function showServerNeeded() {
    $("#appView").hidden = true; $("#authView").hidden = false;
    $("#pwField").hidden = true; $("#loginBtn").hidden = true; $("#loginErr").hidden = true;
    const note = $("#setupNote");
    note.hidden = false; note.textContent = "";
    note.append(
      h("strong", { text: "The website server is not running." }),
      h("p", { text: "The admin portal only works when the website is started with its own server. On the computer with the website folder:" }),
      h("ol", null,
        h("li", { text: "Open a terminal in the website folder." }),
        h("li", null, "Run: ", h("code", { text: "npm start" })),
        h("li", null, "Open: ", h("a", { href: "http://localhost:8080/admin/", text: "http://localhost:8080/admin/" }))),
      h("p", { class: "muted", text: "On the live website (hosted with Node.js) the Admin Portal link works directly." }));
  }

  function ghValidate(c) {
    if (!c || !c.settings || !Array.isArray(c.products) || !Array.isArray(c.sections)) return "Content looks damaged – nothing was saved.";
    const VIDEO_RE = /^https:\/\/((www\.|m\.)?youtube\.com\/|youtu\.be\/|(www\.)?instagram\.com\/)[^\s"'<>]*$/;
    for (const [i, v] of (c.videos || []).entries()) if (v && v.url && !VIDEO_RE.test(v.url)) return "Video " + (i + 1) + ": only YouTube or Instagram links are allowed.";
    const g = c.settings.googleReviewUrl; if (g && !/^https:\/\/[^\s"'<>]+$/.test(g)) return "Google review link must start with https://";
    return "";
  }

  /* ---- Password lock: the GitHub token encrypted with the admin password (AES-GCM, PBKDF2 600k) ---- */
  const KEY_FILE = "data/admin-key.json";
  const MIN_PW = 12;
  const te = new TextEncoder();
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function pwKey(pw, salt, iter) {
    const base = await crypto.subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  async function lockToken(pw, payload) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 600000;
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await pwKey(pw, salt, iter), te.encode(JSON.stringify(payload))));
    return { v: 1, kdf: "PBKDF2-SHA256", iter, salt: b64(salt), iv: b64(iv), data: b64(data), created: new Date().toISOString() };
  }
  async function unlockToken(pw, f) {
    const key = await pwKey(pw, unb64(f.salt), f.iter);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(f.iv) }, key, unb64(f.data));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async function fetchKeyFile() {
    try {
      const r = await fetch("../" + KEY_FILE + "?t=" + Date.now(), { cache: "no-store" });
      const j = r.ok ? await r.json() : null;
      return j && j.v === 1 && j.data ? j : null;
    } catch (e) { return null; }
  }
  /** Create, update or delete one file in the repository (used for the password lock). */
  async function ghPutFile(file, text, message) {
    let sha;
    try { sha = (await gh(ghRepoPath() + "/contents/" + file + "?ref=" + encodeURIComponent(GH.branch))).sha; } catch (e) { if (e.status !== 404) throw e; }
    if (text == null) {
      if (!sha) return;
      return gh(ghRepoPath() + "/contents/" + file, { method: "DELETE", body: { message, sha, branch: GH.branch } });
    }
    const content = btoa(String.fromCharCode(...te.encode(text)));
    return gh(ghRepoPath() + "/contents/" + file, { method: "PUT", body: Object.assign({ message, content, branch: GH.branch }, sha ? { sha } : {}) });
  }

  function showGithubLogin(msg, forceToken) {
    GH.mode = true;
    $("#appView").hidden = true; $("#authView").hidden = false;
    const btn = $("#loginBtn"); btn.hidden = false;
    let box = $("#ghFields");
    if (!box) {
      box = h("div", { id: "ghFields" },
        h("div", { id: "ghTokenFields" },
          h("label", { class: "fld" }, h("span", { text: "GitHub repository (owner/name)" }), h("input", { id: "ghRepo", placeholder: "username/repository", autocomplete: "off", spellcheck: false })),
          h("label", { class: "fld" }, h("span", { text: "Access token" }), h("input", { id: "ghToken", type: "password", autocomplete: "off", spellcheck: false, placeholder: "github_pat_…" }))),
        h("label", { class: "chk" }, h("input", { id: "ghRemember", type: "checkbox" }), " Keep me logged in on this device (don't tick on shared computers)"),
        h("button", { type: "button", class: "linkish", id: "ghSwitch" }));
      $("#loginErr").before(box);
      $("#ghSwitch").addEventListener("click", () => showGithubLogin("", !GH.pwMode ? false : true));
    }
    $("#ghRepo").value = $("#ghRepo").value || ghGuessRepo();
    $("#ghToken").value = ""; $("#loginPw").value = "";
    const err = $("#loginErr"); err.hidden = !msg; err.textContent = msg || "";
    const note = $("#setupNote"); note.hidden = false; note.textContent = "";
    const apply = (keyFile) => {
      GH.keyFile = keyFile;
      GH.pwMode = !!keyFile && !forceToken;
      $("#pwField").hidden = !GH.pwMode; $("#loginPw").required = GH.pwMode;
      $("#ghTokenFields").hidden = GH.pwMode;
      $("#ghRepo").required = !GH.pwMode; $("#ghToken").required = !GH.pwMode;
      btn.textContent = GH.pwMode ? "Log in" : "Connect & log in";
      $("#ghSwitch").hidden = !keyFile;
      $("#ghSwitch").textContent = GH.pwMode ? "Log in with a GitHub token instead" : "← Log in with the admin password";
      note.textContent = "";
      if (GH.pwMode) {
        note.append(h("strong", { text: "Admin login" }), h("p", { text: "Every Save publishes your change; the live site updates in about 1–2 minutes." }));
        $("#loginPw").focus();
      } else {
        note.append(
          h("strong", { text: "Log in with GitHub" }),
          h("p", { text: "This website is hosted on GitHub Pages. Every Save publishes your change to GitHub, and the live site updates in about 1–2 minutes." }),
          keyFile ? null : h("p", { class: "muted", text: "Tip: after logging in, set an admin password in Account & Backup – next time you only need the password." }),
          h("details", null, h("summary", { text: "How do I get an access token? (one time)" }),
            h("ol", null,
              h("li", null, "Open ", h("a", { href: "https://github.com/settings/personal-access-tokens/new", target: "_blank", rel: "noopener", text: "GitHub → New fine-grained token" }), " (sign in to GitHub)."),
              h("li", { text: "Token name: DJ website admin. Expiration: e.g. 90 days." }),
              h("li", { text: "Repository access: Only select repositories → choose this website's repository." }),
              h("li", { text: "Permissions → Repository permissions → Contents: Read and write." }),
              h("li", { text: "Generate token, copy it and paste it below. Never share it in chat, email or WhatsApp." }))));
      }
    };
    apply(GH.keyFile);              // show immediately with what we know
    fetchKeyFile().then(apply);     // then refresh from the live site
  }

  /** Check the token, then open the admin. store = { remember } to keep it in this browser. */
  async function ghConnect(creds, store) {
    const repoIn = String(creds.repo || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$|\/+$/g, "");
    const m = /^([\w.-]+)\/([\w.-]+)$/.exec(repoIn);
    if (!m) throw new Error("Repository must look like username/repository.");
    if (!creds.token) throw new Error("Please paste your access token.");
    Object.assign(GH, { owner: m[1], repo: m[2], token: creds.token });
    let info;
    try { info = await gh(ghRepoPath()); }
    catch (e) { GH.on = false; if (e.status === 404) throw new Error("Repository not found, or this token has no access to it."); throw e; }
    if (!info.permissions || !info.permissions.push) { GH.on = false; throw new Error("This token can read but not change the repository. Give it Contents: Read and write."); }
    GH.branch = info.default_branch || "main"; GH.on = true;
    if (store) {
      try {
        (store.remember ? localStorage : sessionStorage).setItem(GH_KEY, JSON.stringify({ repo: repoIn, token: creds.token }));
        (store.remember ? sessionStorage : localStorage).removeItem(GH_KEY);
        localStorage.setItem(GH_KEY + "-repo", JSON.stringify(repoIn));
      } catch (e) { /* storage blocked – stays logged in for this page only */ }
    }
    await showApp();
  }

  async function ghLoginSubmit() {
    const err = $("#loginErr"); err.hidden = true;
    const btn = $("#loginBtn"); const label = btn.textContent;
    btn.disabled = true; btn.textContent = "Checking…";
    try {
      let creds;
      if (GH.pwMode) {
        try { creds = await unlockToken($("#loginPw").value, GH.keyFile); }
        catch (e) { throw new Error("Wrong password."); }
        try { await ghConnect(creds, { remember: $("#ghRemember").checked }); }
        catch (e) {
          if (/not valid or has expired/.test(e.message)) throw new Error("The GitHub token saved with this password has expired. Log in with a new token (link below), then set the password again in Account & Backup.");
          throw e;
        }
      } else {
        await ghConnect({ repo: $("#ghRepo").value, token: $("#ghToken").value.trim() }, { remember: $("#ghRemember").checked });
      }
      $("#ghToken").value = ""; $("#loginPw").value = "";
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    btn.disabled = false; btn.textContent = label;
  }

  /** Account tab card: set / change / remove the admin password (GitHub mode). */
  function ghPasswordCard() {
    const status = h("p", { class: "help", text: "Checking…" });
    const p1 = h("input", { type: "password", autocomplete: "new-password", minLength: MIN_PW, required: true });
    const p2 = h("input", { type: "password", autocomplete: "new-password", required: true });
    const perr = h("p", { class: "err", hidden: true });
    const off = h("button", { type: "button", class: "btn btn-danger btn-sm", text: "Turn off password login", hidden: true,
      onclick: async () => {
        if (!confirm("Turn off password login? You will need the GitHub token to log in.")) return;
        try { await ghPutFile(KEY_FILE, null, "Admin: turn off password login"); GH.keyFile = null; refresh(); toast("Password login turned off."); }
        catch (e) { toast(e.message, true); }
      } });
    const refresh = async () => {
      const k = GH.keyFile !== undefined ? GH.keyFile : (GH.keyFile = await fetchKeyFile());
      status.textContent = k ? "✔ Password login is ON (set " + new Date(k.created).toLocaleDateString("en-IN") + "). Setting a new password replaces the old one." : "Password login is OFF – you log in with the GitHub token.";
      off.hidden = !k;
    };
    refresh();
    const form = h("form", {
      onsubmit: async (e) => {
        e.preventDefault(); perr.hidden = true;
        const pw = p1.value;
        const fail = (m) => { perr.textContent = m; perr.hidden = false; };
        if (pw.length < MIN_PW) return fail("Use at least " + MIN_PW + " characters – a short sentence is easiest to remember.");
        if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|password|qwerty)/i.test(pw)) return fail("This password is too easy to guess.");
        if (pw !== p2.value) return fail("The two passwords do not match.");
        const b = form.querySelector("button[type=submit]"); b.disabled = true; b.textContent = "Saving…";
        try {
          const file = await lockToken(pw, { repo: GH.owner + "/" + GH.repo, token: GH.token });
          await ghPutFile(KEY_FILE, JSON.stringify(file, null, 2), "Admin: set admin password");
          GH.keyFile = file; form.reset(); refresh();
          toast("✔ Password set – it works on the login page in about 1–2 minutes.");
        } catch (err) { fail(err.message); }
        b.disabled = false; b.textContent = "Save password";
      }
    },
      h("div", { class: "grid-3" },
        h("label", { class: "fld" }, h("span", { text: "New admin password" }), p1),
        h("label", { class: "fld" }, h("span", { text: "Repeat password" }), p2)),
      perr,
      h("div", { style: "display:flex;gap:.5rem;flex-wrap:wrap" }, h("button", { class: "btn btn-primary", type: "submit", text: "Save password" }), off));
    return h("div", { class: "card" }, h("h3", { text: "🔑 Admin password" }), status,
      h("p", { class: "help", text: "Log in with a password instead of the token. The token is locked with this password and stored in the website files, so the password must be long and unique (at least " + MIN_PW + " characters, e.g. a short sentence). If the token expires, log in with a new token and set the password again." }),
      form);
  }

  (async function boot() {
    if (location.protocol === "file:") { showServerNeeded(); return; }
    let s;
    try {
      const res = await fetch("/api/session", { credentials: "same-origin", cache: "no-store" });
      s = res.ok && (res.headers.get("content-type") || "").includes("application/json") ? await res.json() : null;
    } catch (e) { s = null; }
    if (!s || typeof s.configured !== "boolean") {
      // no website server → GitHub Pages (or other static hosting): log in with GitHub
      GH.mode = true;
      const saved = ghSaved();
      if (saved) { try { await ghConnect(saved, null); return; } catch (e) { /* fall through to the login form */ } }
      showGithubLogin(); return;
    }
    try {
      if (!s.configured) showLogin(false);
      else if (!s.loggedIn) showLogin(true);
      else await showApp();
    } catch (e) { showLogin(true); toast(e.message, true); }
  })();
})();
