/* DJ Electronic's Satara – public site.
   All business content comes from window.SITE_CONTENT (data/content.js), managed in the Admin Portal (/admin). */
(function () {
  "use strict";

  const C = window.SITE_CONTENT || {};
  const S = C.settings || {};
  const LANGS = ["en", "hi", "mr"];
  const STORE_KEY = "dje-lang";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const digits = (v) => String(v || "").replace(/\D/g, "").slice(-10);
  const WA_NUMBER = "91" + digits(S.whatsapp || S.phone);
  const fmtPhone = (v) => { const d = digits(v); return d.length === 10 ? "+91 " + d.slice(0, 5) + " " + d.slice(5) : v || ""; };

  /* ---------------- Language helpers ---------------- */
  let lang = "en";
  const texts = C.texts || {};
  const t = (key, vars) => {
    let s = (texts[lang] && texts[lang][key]) || (I18N[lang] && I18N[lang][key]) ||
            (texts.en && texts.en[key]) || I18N.en[key] || "";
    if (vars) for (const k in vars) s = s.split("{" + k + "}").join(vars[k]);
    return s;
  };
  // pick the current language from a multilingual value {en,hi,mr} (or return a plain string)
  const L = (v) => (v && typeof v === "object") ? (v[lang] || v.en || "") : (v == null ? "" : String(v));
  const getPath = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), C);
  // only allow site images (assets/, uploads/) or https URLs
  const safeImg = (src) => (typeof src === "string" && /^(assets\/|uploads\/|https:\/\/)[^"'<>\s]*$/.test(src)) ? src : "";
  const waLink = (text) => "https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent(text);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function detectLang() {
    const q = new URLSearchParams(location.search).get("lang");
    if (LANGS.includes(q)) return q;
    try { const s = localStorage.getItem(STORE_KEY); if (LANGS.includes(s)) return s; } catch (e) { /* storage blocked */ }
    const nav = (navigator.language || "en").slice(0, 2).toLowerCase();
    if (LANGS.includes(nav) && nav !== "en") return nav;
    return LANGS.includes(S.defaultLang) ? S.defaultLang : "en";
  }

  /* ---------------- Reveal on scroll ---------------- */
  let revealObs = null, firstRenderDone = false;
  if ("IntersectionObserver" in window && !reduceMotion) {
    revealObs = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add("in"); revealObs.unobserve(en.target); } });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
  }
  function revealize(root) {
    $$(".reveal:not(.in)", root || document).forEach((e, i) => {
      if (!revealObs || firstRenderDone) { e.classList.add("in"); return; }
      e.style.transitionDelay = (i % 4) * 70 + "ms";
      revealObs.observe(e);
    });
  }

  /* ---------------- Rendering from content ---------------- */
  const ICONS = {
    grid: '<svg viewBox="0 0 48 48"><g fill="currentColor"><circle cx="10" cy="10" r="3"/><circle cx="24" cy="10" r="3"/><circle cx="38" cy="10" r="3"/><circle cx="10" cy="24" r="3"/><circle cx="24" cy="24" r="4"/><circle cx="38" cy="24" r="3"/><circle cx="10" cy="38" r="3"/><circle cx="24" cy="38" r="3"/><circle cx="38" cy="38" r="3"/></g></svg>',
    code: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="32" height="32" rx="4"/><path d="M18 20l-5 4 5 4M30 20l5 4-5 4M26 17l-4 14"/></svg>',
    amp: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><rect x="6" y="14" width="36" height="20" rx="3"/><circle cx="16" cy="24" r="4"/><path d="M26 20h10M26 24h10M26 28h6"/></svg>',
    gate: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M8 42V22a16 16 0 0 1 32 0v20"/><path d="M16 42V24a8 8 0 0 1 16 0v18"/></svg>',
    speaker: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3"><rect x="12" y="4" width="24" height="40" rx="4"/><circle cx="24" cy="30" r="7"/><circle cx="24" cy="14" r="3"/></svg>',
    bolt: '<svg viewBox="0 0 48 48" fill="currentColor"><path d="M27 4L10 27h12l-3 17 19-25H26z"/></svg>',
    star: '<svg viewBox="0 0 48 48" fill="currentColor"><path d="M24 4l6 13 14 1.5-10.5 9.5 3 14L24 35l-12.5 7 3-14L4 18.5 18 17z"/></svg>',
    tools: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M30 6a10 10 0 0 0-9 14L6 35l7 7 15-15A10 10 0 0 0 42 18l-6 6-6-6 6-6a10 10 0 0 0-6-6z"/></svg>'
  };

  const sections = (C.sections || []).filter((s) => document.getElementById(s.id));
  const visibleSection = (id) => { const s = sections.find((x) => x.id === id); return !s || s.visible !== false; };

  function renderSections() {
    // order + visibility + alternating backgrounds
    const wrap = $("#main-sections");
    let alt = false;
    sections.forEach((s) => {
      const node = document.getElementById(s.id);
      wrap.appendChild(node);
      node.hidden = s.visible === false || isEmptySection(s.id);
      if (!node.hidden) { node.classList.toggle("section-alt", alt); alt = !alt; }
    });
    // nav + footer nav
    const nav = $("#mainNav"), fnav = $("#footerNav");
    nav.textContent = ""; fnav.textContent = "";
    const home = el("a", null, t("nav.home")); home.href = "#home"; nav.appendChild(home);
    sections.filter((s) => s.visible !== false && s.inNav !== false && !isEmptySection(s.id)).forEach((s) => {
      const a = el("a", null, L(s.nav)); a.href = "#" + s.id; nav.appendChild(a);
      const b = a.cloneNode(true); fnav.appendChild(b);
    });
    $("#heroStudioBtn").hidden = !visibleSection("studio");
    observeActiveNav();
  }

  function renderBindings() {
    $$("[data-c]").forEach((e) => { e.textContent = L(getPath(e.dataset.c)); });
    $$("[data-img]").forEach((e) => { const s = safeImg(getPath(e.dataset.img)); if (s) e.src = s; });
    $$("[data-tel]").forEach((a) => { a.href = "tel:+91" + digits(S.phone); });
    $$("[data-tel-text]").forEach((a) => { a.textContent = fmtPhone(S.phone); });
    $$("[data-wa='general']").forEach((a) => { a.href = waLink(t("msg.general")); });
    $$("[data-wa-text]").forEach((a) => { a.textContent = fmtPhone(S.whatsapp); });
    $$("[data-mail]").forEach((a) => { a.href = "mailto:" + (S.email || ""); a.textContent = S.email || ""; });
    $("#emailRow").hidden = !S.email;
    $("#qrCard").hidden = !safeImg(S.qr);
    const q = encodeURIComponent(S.mapQuery || L(S.address));
    const frame = $("#mapFrame");
    const src = "https://www.google.com/maps?q=" + q + "&output=embed";
    if (frame.getAttribute("src") !== src) frame.src = src;
    $("#directionsBtn").href = "https://www.google.com/maps/search/?api=1&query=" + q;
    const favicon = safeImg(S.logo);
    if (favicon) $$("link[rel='icon'],link[rel='apple-touch-icon']").forEach((l) => { l.href = favicon; });

    // hero tags
    const tags = $("#heroTags"); tags.textContent = "";
    ((C.hero && C.hero.tags) || []).forEach((tg) => tags.appendChild(el("li", null, L(tg))));

    // structured data for search engines
    $("#ldjson").textContent = JSON.stringify({
      "@context": "https://schema.org", "@type": "ElectronicsStore",
      name: (S.businessName || "") + " " + (S.tagline || ""),
      telephone: ["+91" + digits(S.phone), "+91" + digits(S.whatsapp)], email: S.email,
      address: { "@type": "PostalAddress", streetAddress: L(S.address), addressCountry: "IN" },
      founder: L(S.owner)
    });
  }

  const products = () => (C.products || []).filter((p) => p.visible !== false);

  function renderProducts() {
    // marquee
    const track = $("#marqueeTrack"); track.textContent = "";
    const names = products().map((p) => L(p.name));
    for (let r = 0; r < 2; r++) names.forEach((n) => { track.appendChild(el("span", null, n)); track.appendChild(el("i", null, "✦")); });

    // filters (only categories that have visible products)
    const used = new Set(products().map((p) => p.category));
    const cats = (C.categories || []).filter((c) => used.has(c.id));
    const filters = $("#filters"); filters.textContent = "";
    const active = filters.dataset.active || "all";
    const mk = (id, label) => {
      const b = el("button", "chip" + (id === active ? " is-active" : ""), label);
      b.type = "button"; b.dataset.filter = id; b.setAttribute("role", "tab"); b.setAttribute("aria-selected", String(id === active));
      filters.appendChild(b);
    };
    mk("all", t("filter.all"));
    cats.forEach((c) => mk(c.id, L(c.name)));
    filters.hidden = cats.length < 2;

    const grid = $("#productGrid"); grid.textContent = "";
    products().forEach((p, i) => {
      const card = el("article", "product-card reveal");
      card.dataset.cat = p.category || "";
      if (active !== "all" && p.category !== active) card.classList.add("is-hidden");
      const media = el("div", "pc-media");
      const img = el("img", p.fit === "contain" ? "contain" : "");
      img.src = safeImg(p.image); img.alt = L(p.name); img.loading = "lazy";
      media.appendChild(img);
      const body = el("div", "pc-body");
      body.appendChild(el("h3", null, L(p.name)));
      body.appendChild(el("p", null, L(p.desc)));
      const btn = el("button", "pc-cta", t("cta.enquire") + " →");
      btn.type = "button"; btn.dataset.idx = i;
      body.appendChild(btn);
      card.append(media, body);
      grid.appendChild(card);
    });
  }

  function renderServices() {
    const grid = $("#serviceGrid"); grid.textContent = "";
    (C.services || []).forEach((s) => {
      const card = el("article", "service-card reveal");
      const ic = el("div", "svc-icon"); ic.setAttribute("aria-hidden", "true");
      ic.innerHTML = ICONS[s.icon] || ICONS.star; // fixed, trusted SVG strings only
      card.append(ic, el("h3", null, L(s.title)), el("p", null, L(s.desc)));
      grid.appendChild(card);
    });
    const steps = $("#steps"); steps.textContent = "";
    (C.process || []).forEach((p, i) => {
      const li = el("li");
      li.append(el("span", "step-no", String(i + 1)), el("strong", null, L(p.title)), el("small", null, L(p.desc)));
      steps.appendChild(li);
    });
    steps.style.setProperty("--n", Math.max(1, Math.min(4, (C.process || []).length)));
    $("#processBox").hidden = !(C.process || []).length;
  }

  function renderGallery() {
    const g = $("#galleryGrid"); g.textContent = "";
    (C.gallery || []).forEach((item, i) => {
      const src = safeImg(item.image); if (!src) return;
      const b = el("button", "g-item reveal" + (item.size === "tall" ? " g-tall" : item.size === "wide" ? " g-wide" : ""));
      b.type = "button"; b.dataset.idx = i;
      const img = el("img"); img.src = src; img.alt = L(item.caption); img.loading = "lazy";
      b.appendChild(img); g.appendChild(b);
    });
  }

  function renderEnquiry() {
    const occ = $("#occasions"); occ.textContent = "";
    (C.occasions || []).forEach((o) => occ.appendChild(el("li", null, L(o))));
    const sel = $("#fProduct"); const prev = sel.value; sel.textContent = "";
    products().forEach((p, i) => { const o = el("option", null, L(p.name)); o.value = "p" + i; sel.appendChild(o); });
    (C.services || []).forEach((s, i) => { const o = el("option", null, L(s.title)); o.value = "s" + i; sel.appendChild(o); });
    if (prev && $("option[value='" + prev + "']", sel)) sel.value = prev;
  }

  /* ---------- Videos (YouTube / Instagram, loaded only when tapped) ---------- */
  function parseVideo(url) {
    if (typeof url !== "string") return null;
    let m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url.trim());
    if (m) return { type: "youtube", id: m[1], shorts: /\/shorts\//.test(url), thumb: "https://i.ytimg.com/vi/" + m[1] + "/hqdefault.jpg", embed: "https://www.youtube-nocookie.com/embed/" + m[1] + "?autoplay=1&rel=0", link: "https://www.youtube.com/watch?v=" + m[1] };
    m = /^https:\/\/(?:www\.)?instagram\.com\/(reel|reels|p|tv)\/([\w-]+)/.exec(url.trim());
    if (m) { const kind = m[1] === "p" ? "p" : "reel"; return { type: "instagram", id: m[2], shorts: true, embed: "https://www.instagram.com/" + kind + "/" + m[2] + "/embed", link: "https://www.instagram.com/" + kind + "/" + m[2] + "/" }; }
    return null;
  }
  const videosList = () => (C.videos || []).filter((v) => v.visible !== false && parseVideo(v.url));
  const reviewsList = () => (C.reviews || []).filter((r) => r.visible !== false && (L(r.text) || r.name));
  function isEmptySection(id) {
    if (id === "videos") return !videosList().length;
    if (id === "reviews") return !reviewsList().length && !/^https:\/\//.test(S.googleReviewUrl || "");
    return false;
  }

  function renderVideos() {
    const grid = $("#videoGrid"); grid.textContent = "";
    videosList().forEach((v, i) => {
      const info = parseVideo(v.url);
      const card = el("article", "video-card reveal" + (info.shorts ? " is-vertical" : ""));
      const btn = el("button", "video-play"); btn.type = "button"; btn.dataset.idx = i;
      btn.setAttribute("aria-label", t("videos.play") + ": " + (L(v.title) || ""));
      if (info.thumb) { const img = el("img"); img.src = info.thumb; img.alt = ""; img.loading = "lazy"; btn.appendChild(img); }
      else btn.classList.add("insta-bg");
      btn.appendChild(el("span", "play-ico", "▶"));
      if (info.type === "instagram") btn.appendChild(el("span", "video-tag", "Instagram"));
      card.appendChild(btn);
      if (L(v.title)) card.appendChild(el("h3", null, L(v.title)));
      grid.appendChild(card);
    });
  }
  $("#videoGrid").addEventListener("click", (e) => {
    const btn = e.target.closest(".video-play"); if (!btn) return;
    const v = videosList()[+btn.dataset.idx]; const info = v && parseVideo(v.url); if (!info) return;
    const frame = document.createElement("iframe");
    frame.src = info.embed; frame.title = L(v.title) || "Video";
    frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; frame.allowFullscreen = true;
    frame.loading = "lazy"; frame.referrerPolicy = "strict-origin-when-cross-origin";
    btn.replaceWith(frame);
  });

  /* ---------- Reviews ---------- */
  function renderReviews() {
    const list = reviewsList();
    const grid = $("#reviewGrid"); grid.textContent = "";
    list.forEach((r) => {
      const card = el("article", "review-card reveal");
      const n = Math.max(1, Math.min(5, Math.round(+r.rating || 5)));
      const stars = el("div", "stars", "★".repeat(n) + "☆".repeat(5 - n)); stars.setAttribute("aria-label", n + "/5");
      const quote = el("p", "review-text", L(r.text));
      const who = el("div", "review-who");
      who.append(el("span", "avatar", (r.name || "?").trim().charAt(0).toUpperCase()));
      const meta = el("div"); meta.append(el("strong", null, r.name || ""));
      const sub = [L(r.place), r.date ? new Date(r.date + "T00:00:00").toLocaleDateString(lang === "en" ? "en-IN" : lang + "-IN", { month: "short", year: "numeric" }) : ""].filter(Boolean).join(" · ");
      if (sub) meta.append(el("small", null, sub));
      who.append(meta);
      card.append(stars, quote, who);
      grid.appendChild(card);
    });
    const sum = $("#reviewSummary");
    if (list.length) {
      const avg = list.reduce((s, r) => s + Math.max(1, Math.min(5, +r.rating || 5)), 0) / list.length;
      sum.textContent = "★ " + t("reviews.summary", { rating: avg.toFixed(1), count: list.length });
    } else sum.textContent = "";
    const g = S.googleReviewUrl || "";
    $("#reviewCta").hidden = !/^https:\/\//.test(g);
    $("#googleReviewBtn").href = /^https:\/\//.test(g) ? g : "#";
  }

  /* ---------- Booking calendar ---------- */
  const cal = { y: new Date().getFullYear(), m: new Date().getMonth(), picked: null };
  const ymd = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const locale = () => (lang === "en" ? "en-IN" : lang + "-IN");
  const dateStatus = (key) => ((C.calendar && C.calendar.dates) || {})[key] || "free";
  const fmtLong = (key) => new Date(key + "T00:00:00").toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  function renderCalendar() {
    const first = new Date(cal.y, cal.m, 1);
    $("#calMonth").textContent = first.toLocaleDateString(locale(), { month: "long", year: "numeric" });
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const minMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    $("#calPrev").disabled = first <= minMonth;
    $("#calNext").disabled = first >= new Date(today.getFullYear(), today.getMonth() + 18, 1);
    const dow = $("#calDow"); dow.textContent = "";
    for (let i = 0; i < 7; i++) { // Monday first
      const d = new Date(2024, 0, 1 + i); // 1 Jan 2024 is a Monday
      dow.appendChild(el("span", null, d.toLocaleDateString(locale(), { weekday: "short" })));
    }
    const days = $("#calDays"); days.textContent = "";
    const lead = (first.getDay() + 6) % 7;
    for (let i = 0; i < lead; i++) days.appendChild(el("span", "cal-empty"));
    const count = new Date(cal.y, cal.m + 1, 0).getDate();
    for (let d = 1; d <= count; d++) {
      const date = new Date(cal.y, cal.m, d), key = ymd(date);
      const past = date < today, st = past ? "past" : dateStatus(key);
      const b = el("button", "cal-day st-" + st + (key === ymd(today) ? " is-today" : "") + (cal.picked === key ? " is-picked" : ""), String(d));
      b.type = "button"; b.dataset.date = key;
      b.setAttribute("aria-label", fmtLong(key) + " – " + t(past ? "cal.past" : "cal." + st));
      if (past) b.disabled = true;
      days.appendChild(b);
    }
    updatePicked();
  }
  function updatePicked() {
    const box = $("#calPicked");
    if (!cal.picked) { box.hidden = true; $("#calHint").hidden = false; return; }
    const st = dateStatus(cal.picked);
    box.hidden = false; $("#calHint").hidden = true;
    $("#calPickedDate").textContent = fmtLong(cal.picked);
    const stEl = $("#calPickedStatus");
    stEl.className = "cal-picked-status st-" + st;
    stEl.textContent = st === "booked" ? t("cal.bookedMsg") : t("cal." + st);
    $("#calUseForm").hidden = st === "booked"; $("#calAskWa").hidden = st === "booked";
  }
  $("#calDays").addEventListener("click", (e) => {
    const b = e.target.closest(".cal-day"); if (!b || b.disabled) return;
    cal.picked = b.dataset.date;
    $$("#calDays .cal-day").forEach((x) => x.classList.toggle("is-picked", x === b));
    updatePicked();
  });
  $("#calPrev").addEventListener("click", () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } renderCalendar(); });
  $("#calNext").addEventListener("click", () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } renderCalendar(); });
  $("#calUseForm").addEventListener("click", () => {
    if (!cal.picked) return;
    $("#fDate").value = cal.picked;
    const enq = $("#enquiry");
    if (enq && !enq.hidden) { enq.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" }); setTimeout(() => $("#fName").focus({ preventScroll: true }), 600); toast(t("toast.dateSet")); }
    else openWhatsApp(t("msg.date", { date: fmtLong(cal.picked) }));
  });
  $("#calAskWa").addEventListener("click", () => { if (cal.picked) openWhatsApp(t("msg.date", { date: fmtLong(cal.picked) })); });

  function renderAll() {
    renderSections(); renderBindings(); renderProducts(); renderServices(); renderGallery(); renderEnquiry();
    renderVideos(); renderReviews(); renderCalendar();
    revealize();
  }

  function applyLang(next) {
    lang = LANGS.includes(next) ? next : "en";
    document.documentElement.lang = lang;
    document.title = t("doc.title");
    $$("[data-i18n]").forEach((e) => { e.textContent = t(e.dataset.i18n); });
    $$("[data-i18n-ph]").forEach((e) => { e.placeholder = t(e.dataset.i18nPh); });
    $$(".lang-switch button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
    renderAll();
    firstRenderDone = true;
    try { localStorage.setItem(STORE_KEY, lang); } catch (e) { /* ignore */ }
    if (location.protocol !== "file:") {
      const url = new URL(location.href); url.searchParams.set("lang", lang); history.replaceState(null, "", url);
    }
    if (window.__studio) window.__studio.updateLabel();
  }

  /* ---------------- Toast & WhatsApp ---------------- */
  const toastEl = $("#toast");
  let toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add("show");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }
  function openWhatsApp(text) { toast(navigator.onLine === false ? t("pwa.needNet") : t("toast.opening")); window.open(waLink(text), "_blank", "noopener"); }

  /* ---------------- Header / nav ---------------- */
  const header = $(".site-header"), toTop = $("#toTop");
  const onScroll = () => { const y = window.scrollY; header.classList.toggle("scrolled", y > 20); toTop.classList.toggle("show", y > 700); };
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));

  const navToggle = $("#navToggle");
  const setNav = (open) => {
    document.body.classList.toggle("nav-open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  };
  navToggle.addEventListener("click", () => setNav(!document.body.classList.contains("nav-open")));
  $("#mainNav").addEventListener("click", (e) => { if (e.target.closest("a")) setNav(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setNav(false); });

  let navObs = null;
  function observeActiveNav() {
    if (!("IntersectionObserver" in window)) return;
    if (navObs) navObs.disconnect();
    const links = $$("#mainNav a");
    navObs = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) links.forEach((a) => a.classList.toggle("active", a.getAttribute("href") === "#" + en.target.id));
      });
    }, { rootMargin: "-45% 0px -50% 0px" });
    links.forEach((a) => { const s = document.querySelector(a.getAttribute("href")); if (s) navObs.observe(s); });
  }

  /* ---------------- Products: filter + enquire (delegated) ---------------- */
  $("#filters").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip"); if (!chip) return;
    const f = chip.dataset.filter;
    $("#filters").dataset.active = f;
    $$("#filters .chip").forEach((c) => { const on = c === chip; c.classList.toggle("is-active", on); c.setAttribute("aria-selected", String(on)); });
    $$(".product-card").forEach((card) => card.classList.toggle("is-hidden", f !== "all" && card.dataset.cat !== f));
  });
  $("#productGrid").addEventListener("click", (e) => {
    const btn = e.target.closest(".pc-cta"); if (!btn) return;
    const p = products()[+btn.dataset.idx];
    if (p) openWhatsApp(t("msg.enquire", { p: L(p.name) }));
  });

  /* ---------------- Enquiry form ---------------- */
  const form = $("#enquiryForm"), formError = $("#formError"), dateInput = $("#fDate");
  dateInput.min = new Date().toISOString().slice(0, 10);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#fName"), phone = $("#fPhone");
    name.removeAttribute("aria-invalid"); phone.removeAttribute("aria-invalid");
    const num = phone.value.replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, "");
    let err = "";
    if (!name.value.trim()) { err = t("err.name"); name.setAttribute("aria-invalid", "true"); name.focus(); }
    else if (!/^[6-9]\d{9}$/.test(num)) { err = t("err.phone"); phone.setAttribute("aria-invalid", "true"); phone.focus(); }
    else if (!$("#fConsent").checked) { err = t("err.consent"); $("#fConsent").focus(); }
    if (err) { formError.textContent = err; formError.hidden = false; return; }
    formError.hidden = true;
    let dateStr = t("msg.na");
    if (dateInput.value) {
      const d = new Date(dateInput.value + "T00:00:00");
      dateStr = d.toLocaleDateString(lang === "en" ? "en-IN" : lang + "-IN", { day: "numeric", month: "long", year: "numeric" });
    }
    const sel = $("#fProduct");
    const product = sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : "-";
    const message = $("#fMsg").value.trim();
    // Save to the admin Enquiry Inbox (only when running on the website server). WhatsApp opens either way.
    if (location.protocol.startsWith("http")) {
      try {
        fetch("api/enquiry", {
          method: "POST", keepalive: true,
          headers: { "Content-Type": "application/json", "X-Requested-With": "dje-site" },
          body: JSON.stringify({ name: name.value.trim(), phone: num, product, date: dateInput.value || "", message, lang, consent: true, website: $("#fWebsite").value })
        }).catch(() => {});
      } catch (ex) { /* ignore – WhatsApp still works */ }
    }
    openWhatsApp(t("msg.form", { name: name.value.trim(), phone: num, product, date: dateStr, msg: message || "-" }));
  });

  /* ---------------- Lightbox ---------------- */
  const lb = $("#lightbox"), lbImg = $("#lbImg"), lbCap = $("#lbCap");
  $("#galleryGrid").addEventListener("click", (e) => {
    const b = e.target.closest(".g-item"); if (!b) return;
    const item = (C.gallery || [])[+b.dataset.idx]; if (!item) return;
    lbImg.src = safeImg(item.image); lbImg.alt = L(item.caption); lbCap.textContent = L(item.caption);
    if (typeof lb.showModal === "function") lb.showModal(); else lb.setAttribute("open", "");
  });
  const closeLb = () => { if (lb.open) { if (lb.close) lb.close(); else lb.removeAttribute("open"); } };
  $("#lbClose").addEventListener("click", closeLb);
  lb.addEventListener("click", (e) => { if (e.target === lb) closeLb(); });

  /* ---------------- Save contact / share ---------------- */
  const vEsc = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => "\\" + m).replace(/\r?\n/g, " ");
  $("#saveContact").addEventListener("click", () => {
    const owner = (S.owner && S.owner.en) || "";
    const lines = [
      "BEGIN:VCARD", "VERSION:3.0",
      "FN:" + vEsc(owner.replace(/^Shri\.?\s*/i, "")),
      "ORG:" + vEsc((S.businessName || "") + " " + (S.tagline || "")),
      "TEL;TYPE=CELL,VOICE:+91" + digits(S.phone)
    ];
    if (digits(S.whatsapp) && digits(S.whatsapp) !== digits(S.phone)) lines.push("TEL;TYPE=CELL:+91" + digits(S.whatsapp));
    if (S.email) lines.push("EMAIL;TYPE=INTERNET:" + vEsc(S.email));
    lines.push("ADR;TYPE=WORK:;;" + vEsc(S.address && S.address.en) + ";;;;India");
    if (location.protocol.startsWith("http")) lines.push("URL:" + location.origin + location.pathname);
    lines.push("END:VCARD");
    const blob = new Blob([lines.join("\r\n")], { type: "text/vcard" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "DJ-Electronics-Satara.vcf";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t("toast.saved"));
  });
  $("#shareBtn").addEventListener("click", async () => {
    const data = { title: (S.businessName || "") + " " + (S.tagline || ""), text: t("footer.tag"), url: location.href };
    if (navigator.share) { try { await navigator.share(data); } catch (e) { /* cancelled */ } }
    else if (navigator.clipboard) { try { await navigator.clipboard.writeText(location.href); toast(t("toast.copied")); } catch (e) { /* ignore */ } }
  });
  $("#year").textContent = new Date().getFullYear();

  /* ---------------- Language switch ---------------- */
  $$(".lang-switch button").forEach((b) => b.addEventListener("click", () => applyLang(b.dataset.lang)));

  /* ---------------- Canvas helpers ---------------- */
  function whenVisible(node, cb) {
    if (!("IntersectionObserver" in window)) { cb(true); return; }
    new IntersectionObserver((ents) => ents.forEach((en) => cb(en.isIntersecting))).observe(node);
  }

  /* ---------------- Hero pixel matrix ---------------- */
  (function heroCanvas() {
    const cv = $("#heroCanvas");
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext("2d");
    let w, h, dpr, dots = [], visible = true, last = 0;
    const pointer = { x: -9999, y: -9999 };
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gap = w < 640 ? 22 : 28;
      dots = [];
      for (let y = gap / 2; y < h; y += gap) for (let x = gap / 2; x < w; x += gap) dots.push(x, y);
    }
    function draw(time) {
      const T = time / 1000;
      ctx.clearRect(0, 0, w, h);
      const cx = w * (0.5 + 0.3 * Math.sin(T * 0.3)), cy = h * (0.5 + 0.25 * Math.cos(T * 0.23));
      for (let i = 0; i < dots.length; i += 2) {
        const x = dots[i], y = dots[i + 1];
        let b = 0.5 + 0.5 * Math.sin(Math.hypot(x - cx, y - cy) * 0.022 - T * 2.2);
        b = b * b * b;
        const pd = Math.hypot(x - pointer.x, y - pointer.y);
        if (pd < 140) b = Math.max(b, 1 - pd / 140);
        const hue = 15 + 40 * Math.sin(x * 0.002 + T * 0.4) + (y / h) * -40;
        ctx.fillStyle = "hsla(" + hue.toFixed(0) + ",100%," + (45 + b * 25).toFixed(0) + "%," + (0.08 + b * 0.8).toFixed(2) + ")";
        ctx.beginPath(); ctx.arc(x, y, 1.4 + b * 2, 0, 6.283); ctx.fill();
      }
    }
    function loop(time) {
      requestAnimationFrame(loop);
      if (!visible || time - last < 33) return;
      last = time; draw(time);
    }
    resize();
    window.addEventListener("resize", resize);
    const hero = $(".hero");
    hero.addEventListener("pointermove", (e) => { const r = cv.getBoundingClientRect(); pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top; });
    hero.addEventListener("pointerleave", () => { pointer.x = pointer.y = -9999; });
    if (reduceMotion) { draw(0); return; }
    whenVisible(cv, (v) => { visible = v && !document.hidden; });
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; });
    requestAnimationFrame(loop);
  })();

  /* ---------------- Pixel LED Studio ---------------- */
  (function studio() {
    const cv = $("#studioCanvas");
    if (!cv || !cv.getContext) return;
    const ctx = cv.getContext("2d");
    const label = $("#stageLabel");
    const state = { shape: "gate", effect: "rainbow", color: "multi", speed: 5 };
    let pts = [], w, h, dpr, scale, ledR, visible = true;

    const add = (arr, x, y) => arr.push({ x, y });
    const shapes = {
      gate() {
        const a = [];
        for (let layer = 0; layer < 3; layer++) {
          const R = 0.78 - layer * 0.11, bottom = 0.95, top = -0.05, step = 0.045;
          for (let y = bottom; y > top; y -= step) add(a, -R, y);
          const arcN = Math.round((Math.PI * R) / step);
          for (let i = 0; i <= arcN; i++) { const th = Math.PI + (i / arcN) * Math.PI; add(a, R * Math.cos(th), top + R * Math.sin(th)); }
          for (let y = top; y < bottom; y += step) add(a, R, y);
        }
        [[-0.67, 0.2], [-0.67, 0.55], [0.67, 0.2], [0.67, 0.55], [0, -0.92]].forEach(([cx, cy]) => {
          for (let ring = 1; ring <= 2; ring++) {
            const rr = ring * 0.045, n = ring * 7;
            for (let i = 0; i < n; i++) add(a, cx + rr * Math.cos((i / n) * 6.283), cy + rr * Math.sin((i / n) * 6.283));
          }
          add(a, cx, cy);
        });
        return a;
      },
      chakri() {
        const a = [], arms = 8, n = 16;
        for (let k = 0; k < arms; k++) for (let i = 1; i <= n; i++) {
          const r = (i / n) * 0.92, th = (k / arms) * 6.283 + r * 2.4;
          add(a, r * Math.cos(th), r * Math.sin(th));
        }
        for (let i = 0; i < 64; i++) add(a, 0.97 * Math.cos((i / 64) * 6.283), 0.97 * Math.sin((i / 64) * 6.283));
        return a;
      },
      round() {
        const a = [], spokes = 36, n = 12;
        for (let k = 0; k < spokes; k++) for (let i = 2; i <= n + 1; i++) {
          const r = (i / (n + 1)) * 0.95, th = (k / spokes) * 6.283;
          add(a, r * Math.cos(th), r * Math.sin(th));
        }
        return a;
      },
      thoran() {
        const a = [], step = 0.05;
        for (let row = 0; row < 2; row++) for (let x = -1.25; x <= 1.25; x += step) add(a, x, -0.7 + row * step);
        const count = 7, span = 2.5 / count;
        for (let k = 0; k < count; k++) {
          const cx = -1.25 + span * (k + 0.5), depth = k % 2 ? 0.9 : 1.25, half = span * 0.42;
          for (let y = -0.6; y < -0.6 + depth; y += step) {
            const hw = half * (1 - (y + 0.6) / depth);
            for (let x = cx - hw; x <= cx + hw + 1e-6; x += step) add(a, x, y);
          }
        }
        return a;
      },
      belt() {
        const a = [], cols = 46, rows = 6, step = 2.6 / cols;
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) add(a, -1.3 + c * step + step / 2, (r - (rows - 1) / 2) * step);
        return a;
      }
    };

    /* --- Name Board: a pixel matrix that scrolls the visitor's text --- */
    const ROWS = 26, COLS = 80, STEP = 2.7 / COLS;
    shapes.text = function () {
      const a = [];
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) a.push({ x: -1.35 + (c + 0.5) * STEP, y: (r - (ROWS - 1) / 2) * STEP, col: c, row: r });
      return a;
    };
    const textInput = $("#boardText");
    let mask = null; // { w, data } – alpha of the text rendered at LED resolution
    function boardText() { return (textInput.value || "").trim() || t("studio.textDefault"); }
    function buildMask() {
      const txt = boardText();
      const m = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const font = "700 " + Math.round(ROWS * 0.8) + "px 'Baloo 2', 'Mukta', 'Nirmala UI', 'Noto Sans Devanagari', sans-serif";
      m.font = font;
      const tw = Math.ceil(m.measureText(txt).width);
      const wdt = tw + COLS; // blank gap between repeats
      m.canvas.width = wdt; m.canvas.height = ROWS;
      m.font = font; m.textBaseline = "middle"; m.fillStyle = "#fff";
      m.fillText(txt, COLS / 2, ROWS / 2 + 2);
      const img = m.getImageData(0, 0, wdt, ROWS).data;
      const data = new Uint8Array(wdt * ROWS);
      for (let i = 0; i < data.length; i++) data[i] = img[i * 4 + 3];
      mask = { w: wdt, data };
    }
    textInput.addEventListener("input", () => { if (state.shape === "text") buildMask(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (state.shape === "text") buildMask(); });

    function build() {
      pts = shapes[state.shape]();
      $("#textCtrl").hidden = state.shape !== "text";
      if (state.shape === "text") buildMask();
      const n = pts.length;
      pts.forEach((p, i) => {
        p.t = i / n; p.r = Math.hypot(p.x, p.y);
        p.a = (Math.atan2(p.y, p.x) / 6.283 + 1) % 1;
        p.ph = Math.random() * 6.283; p.rate = 1.5 + Math.random() * 3;
      });
      if (state.shape === "belt" || state.shape === "thoran") pts.forEach((p) => { p.t = (p.x + 1.3) / 2.6; });
      if (state.shape === "round" || state.shape === "chakri") pts.forEach((p) => { p.t = p.a; });
      if (state.shape === "text") pts.forEach((p) => { p.t = p.col / COLS; });
    }
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth; h = cv.clientHeight;
      cv.width = w * dpr; cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scale = Math.min(w / 2.9, h / 2.25);
      ledR = Math.max(1.6, scale * 0.016);
    }
    const hexToRgb = (hex) => { const v = parseInt(hex.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

    function frame(time) {
      const T = (time / 1000) * (state.speed / 5);
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#050309"; ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const single = state.color !== "multi" ? hexToRgb(state.color) : null;
      ctx.globalCompositeOperation = "lighter";
      const textMode = state.shape === "text" && mask;
      const offset = textMode ? Math.floor(time / 1000 * (4 + state.speed * 2.4)) % mask.w : 0; // scroll speed follows the slider
      const r0 = textMode ? Math.max(1, STEP * scale * 0.4) : ledR;
      const glow = textMode ? 2 : 3;
      for (const p of pts) {
        if (textMode && mask.data[p.row * mask.w + ((p.col + offset) % mask.w)] < 90) {
          ctx.fillStyle = "rgba(255,255,255,0.05)"; // unlit pixel
          ctx.beginPath(); ctx.arc(cx + p.x * scale, cy + p.y * scale, r0, 0, 6.283); ctx.fill();
          continue;
        }
        let b;
        switch (state.effect) {
          case "chase": { const f = ((p.t * 4 - T * 0.6) % 1 + 1) % 1; b = f < 0.3 ? 1 - f / 0.3 : 0.06; break; }
          case "wave": b = 0.08 + 0.92 * Math.pow(0.5 + 0.5 * Math.sin(p.r * 10 - T * 3.2), 2); break;
          case "sparkle": b = 0.05 + 0.95 * Math.pow(Math.max(0, Math.sin(T * p.rate + p.ph)), 10); break;
          case "breathe": b = 0.12 + 0.88 * (0.5 + 0.5 * Math.sin(T * 1.6)); break;
          default: b = 1;
        }
        if (textMode) b = Math.max(b, 0.4); // keep letters readable in every effect
        const x = cx + p.x * scale, y = cy + p.y * scale;
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.beginPath(); ctx.arc(x, y, r0, 0, 6.283); ctx.fill();
        let col;
        if (state.effect === "rainbow" || !single) {
          const hue = state.effect === "rainbow" ? (p.t * 540 - T * 90) : (p.t * 360 + T * 25);
          col = "hsla(" + (((hue % 360) + 360) % 360).toFixed(0) + ",100%,58%,";
        } else {
          col = "rgba(" + single[0] + "," + single[1] + "," + single[2] + ",";
        }
        ctx.fillStyle = col + (b * 0.22).toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(x, y, r0 * glow, 0, 6.283); ctx.fill();
        ctx.fillStyle = col + b.toFixed(3) + ")";
        ctx.beginPath(); ctx.arc(x, y, r0, 0, 6.283); ctx.fill();
        if (b > 0.7) {
          ctx.fillStyle = "rgba(255,255,255," + ((b - 0.7) * 1.4).toFixed(3) + ")";
          ctx.beginPath(); ctx.arc(x, y, r0 * 0.45, 0, 6.283); ctx.fill();
        }
      }
    }
    function loop(time) { requestAnimationFrame(loop); if (visible) frame(time); }

    function colorName() {
      if (state.color === "multi") return t("studio.multi");
      const sw = $(".sw[data-color='" + state.color + "']");
      return sw ? sw.getAttribute("aria-label") + " (" + state.color + ")" : state.color;
    }
    function updateLabel() {
      label.textContent = t("shape." + state.shape) + " · " + t("fx." + state.effect);
      // the default board text follows the visitor's language
      if (state.shape === "text" && !textInput.value.trim()) buildMask();
    }

    function segment(id, key, after) {
      $$("#" + id + " button").forEach((b) => b.addEventListener("click", () => {
        $$("#" + id + " button").forEach((x) => { x.classList.toggle("is-active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
        state[key] = b.dataset[key];
        if (after) after();
        updateLabel();
      }));
    }
    segment("shapeSeg", "shape", build);
    segment("effectSeg", "effect");

    const swatches = $$("#swatches .sw");
    const pickColor = (node, value) => {
      swatches.forEach((s) => s.classList.toggle("is-active", s === node));
      state.color = value;
      if (state.effect === "rainbow" && value !== "multi") $("#effectSeg [data-effect='chase']").click();
    };
    swatches.forEach((s) => { if (!s.classList.contains("sw-custom")) s.addEventListener("click", () => pickColor(s, s.dataset.color)); });
    const custom = $("#customColor"), customLabel = $(".sw-custom");
    custom.addEventListener("input", () => {
      customLabel.style.setProperty("--c", custom.value);
      customLabel.style.background = custom.value;
      customLabel.dataset.color = custom.value;
      pickColor(customLabel, custom.value);
    });
    const speed = $("#speed"), speedOut = $("#speedOut");
    speed.addEventListener("input", () => { state.speed = +speed.value; speedOut.textContent = speed.value; });

    const designMessage = () => {
      let msg = t("msg.design", { shape: t("shape." + state.shape), effect: t("fx." + state.effect), color: colorName(), speed: state.speed });
      if (state.shape === "text") msg = msg.replace(/(\n[^\n]*\/10)/, "$1\n" + t("msg.textLine", { text: boardText() }));
      return msg;
    };
    $("#sendDesign").addEventListener("click", () => openWhatsApp(designMessage()));

    /* --- Download & share the design --- */
    function designUrl() {
      const u = new URL(location.href);
      u.search = ""; u.hash = "studio";
      u.searchParams.set("lang", lang);
      u.searchParams.set("shape", state.shape); u.searchParams.set("fx", state.effect);
      u.searchParams.set("color", state.color); u.searchParams.set("speed", state.speed);
      if (state.shape === "text") u.searchParams.set("text", boardText());
      return u.toString();
    }
    function designImage() {
      return new Promise((resolve) => {
        const W = 1200, H = 900, out = document.createElement("canvas");
        out.width = W; out.height = H;
        const o = out.getContext("2d");
        o.fillStyle = "#050309"; o.fillRect(0, 0, W, H);
        const sc = Math.min(W / cv.width, (H - 130) / cv.height);
        o.drawImage(cv, (W - cv.width * sc) / 2, 10, cv.width * sc, cv.height * sc);
        const g = o.createLinearGradient(0, 0, W, 0); g.addColorStop(0, "#ffd54a"); g.addColorStop(0.5, "#ff8a00"); g.addColorStop(1, "#ff2d55");
        o.fillStyle = "rgba(11,7,20,.92)"; o.fillRect(0, H - 120, W, 120);
        o.fillStyle = g; o.fillRect(0, H - 120, W, 4);
        o.fillStyle = g; o.font = "800 44px 'Baloo 2', 'Mukta', sans-serif"; o.textBaseline = "middle";
        o.fillText(((S.businessName || "") + " " + (S.tagline || "")).trim(), 36, H - 72);
        o.fillStyle = "#cdbfe0"; o.font = "600 26px 'Mukta', 'Baloo 2', sans-serif";
        const sub = t("shape." + state.shape) + " · " + t("fx." + state.effect) + (state.shape === "text" ? " · " + boardText() : "");
        o.fillText(sub, 36, H - 30);
        o.textAlign = "right"; o.fillStyle = "#25d366"; o.font = "700 30px 'Mukta', sans-serif";
        o.fillText("WhatsApp " + fmtPhone(S.whatsapp), W - 36, H - 50);
        out.toBlob((blob) => resolve(blob), "image/png");
      });
    }
    $("#downloadDesign").addEventListener("click", async () => {
      const blob = await designImage(); if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "led-design-" + state.shape + ".png";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1500);
      toast(t("toast.imageSaved"));
    });
    $("#shareDesign").addEventListener("click", async () => {
      const url = designUrl(), text = t("msg.shareText");
      try {
        if (navigator.share) {
          const blob = await designImage();
          const file = blob && typeof File === "function" ? new File([blob], "led-design.png", { type: "image/png" }) : null;
          if (file && navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: text + " " + url });
          else await navigator.share({ title: text, text, url });
          return;
        }
      } catch (e) { if (e && e.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); toast(t("toast.copied")); }
      catch (e) { window.prompt("Copy this link:", url); }
    });

    /* --- Open a shared design link (?shape=…&fx=…&color=…&speed=…&text=…) --- */
    (function applySharedDesign() {
      const q = new URLSearchParams(location.search);
      if (!q.has("shape") && !q.has("fx")) return;
      if (q.get("text")) textInput.value = q.get("text").slice(0, 40);
      const sh = $("#shapeSeg [data-shape='" + (q.get("shape") || "").replace(/[^a-z]/g, "") + "']"); if (sh) sh.click();
      const fx = $("#effectSeg [data-effect='" + (q.get("fx") || "").replace(/[^a-z]/g, "") + "']"); if (fx) fx.click();
      const col = q.get("color") || "";
      if (col === "multi") swatches[0].click();
      else if (/^#[0-9a-f]{6}$/i.test(col)) {
        const sw = $(".sw[data-color='" + col.toLowerCase() + "']");
        if (sw) sw.click(); else { custom.value = col; custom.dispatchEvent(new Event("input")); }
        if (fx) fx.click(); // keep the shared effect (choosing a colour may switch Rainbow → Chase)
      }
      const sp = Math.round(+q.get("speed"));
      if (sp >= 1 && sp <= 10) { speed.value = sp; speed.dispatchEvent(new Event("input")); }
    })();

    build(); resize();
    window.addEventListener("resize", resize);
    whenVisible(cv, (v) => { visible = v; });
    document.addEventListener("visibilitychange", () => { visible = !document.hidden; });
    requestAnimationFrame(loop);
    window.__studio = { updateLabel };
  })();

  /* ---------------- Start ---------------- */
  applyLang(detectLang());

  // Hosts like GitHub Pages cache data/content.js for a few minutes – fetch the newest content and re-render if it changed
  if (/^https?:$/.test(location.protocol)) {
    fetch("data/content.json?t=" + Date.now(), { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((fresh) => {
        if (!fresh || !fresh.settings || !Array.isArray(fresh.products) || fresh.updatedAt === C.updatedAt) return;
        Object.keys(C).forEach((k) => { if (k !== "settings") delete C[k]; });
        Object.keys(fresh).forEach((k) => { if (k !== "settings") C[k] = fresh[k]; });
        Object.keys(S).forEach((k) => delete S[k]); Object.assign(S, fresh.settings);
        applyLang(lang);
      })
      .catch(() => { /* offline or no JSON – keep what we have */ });
  }
  /* ---------------- Install as app (PWA) + offline ---------------- */
  (function pwa() {
    const secure = window.isSecureContext && /^https?:$/.test(location.protocol);
    if (secure && "serviceWorker" in navigator) {
      window.addEventListener("load", () => { navigator.serviceWorker.register("sw.js").catch(() => { /* offline mode unavailable */ }); });
    }
    const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const banner = $("#installBanner"), footerBtn = $("#installFooter"), iosDlg = $("#iosInstall");
    const DISMISS_KEY = "dje-install-later";
    let deferred = null;
    const recentlyDismissed = () => { try { return Date.now() - (+localStorage.getItem(DISMISS_KEY) || 0) < 14 * 864e5; } catch (e) { return false; } };
    const canOffer = () => !standalone && (deferred || (isIOS && secure));
    function offer() {
      if (!canOffer()) return;
      footerBtn.hidden = false;
      if (recentlyDismissed()) return;
      // wait until the visitor has looked around (and the welcome screen is closed)
      setTimeout(function show() {
        if (document.querySelector(".welcome-overlay:not([hidden])")) return setTimeout(show, 4000);
        if (canOffer()) banner.hidden = false;
      }, 20000);
    }
    async function install() {
      banner.hidden = true;
      if (deferred) {
        deferred.prompt();
        const choice = await deferred.userChoice.catch(() => null);
        deferred = null;
        if (choice && choice.outcome === "accepted") footerBtn.hidden = true;
      } else if (isIOS) {
        if (iosDlg.showModal) iosDlg.showModal(); else iosDlg.setAttribute("open", "");
      }
    }
    window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e; offer(); });
    window.addEventListener("appinstalled", () => { banner.hidden = true; footerBtn.hidden = true; deferred = null; toast(t("pwa.installed")); });
    if (isIOS) offer();
    $("#installYes").addEventListener("click", install);
    footerBtn.addEventListener("click", install);
    $("#installLater").addEventListener("click", () => { banner.hidden = true; try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (e) { /* ignore */ } });

    // offline notice
    const pill = $("#offlinePill");
    const net = (first) => {
      const off = navigator.onLine === false;
      pill.hidden = !off;
      document.body.classList.toggle("is-offline", off);
      if (!off && !first) toast(t("pwa.online"));
    };
    window.addEventListener("online", () => net(false));
    window.addEventListener("offline", () => net(false));
    net(true);

    // home-screen shortcut "Call"
    if (new URLSearchParams(location.search).get("action") === "call" && S.phone) location.href = "tel:+91" + String(S.phone).replace(/\D/g, "").slice(-10);
  })();

  // shared helpers for welcome.js
  window.DJE = { t, L, applyLang, getLang: () => lang };
  document.documentElement.classList.remove("no-js");
})();
