/* DJ Electronic's Satara – first-visit welcome sound.
   Browsers only allow sound after the visitor taps, so a welcome screen with an "Enter with sound" button is shown once.
   Sequence: DJ riser + bass drop → spoken welcome → mantra (default 15 s) with drone + temple bell → fade out.
   If the admin uploads recordings (welcome / mantra), those are played instead of the browser voice.
   Settings: Admin → Welcome Sound. Test any time with ?welcome=1 in the address. */
(function () {
  "use strict";
  const D = window.DJE;
  const C = window.SITE_CONTENT || {};
  const W = C.welcome || {};
  if (!D || W.enabled === false) return;

  const KEY = "dje-welcome-" + (W.version || 1);
  const force = /[?&]welcome=1\b/.test(location.search);
  const MANTRA_SECONDS = Math.min(120, Math.max(5, Number(W.mantraSeconds) || 15));
  const safeAudio = (p) => (typeof p === "string" && /^(assets\/|uploads\/)[\w\-./]+$/.test(p)) ? p : "";
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const hasTTS = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

  /* ---------------- voices ---------------- */
  let voices = [];
  const loadVoices = () => { if (hasTTS) voices = window.speechSynthesis.getVoices() || []; };
  if (hasTTS) { loadVoices(); window.speechSynthesis.addEventListener && window.speechSynthesis.addEventListener("voiceschanged", loadVoices); }
  const findVoice = (code) => voices.find((v) => v.lang.replace("_", "-").toLowerCase().startsWith(code));

  /* ---------------- audio engine ---------------- */
  let ctx = null, master = null, nodes = [], timers = [], mediaEls = [], playing = false, phaseTimer = null;
  const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };

  function ensureCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function noiseBuffer(sec) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // DJ intro: filtered-noise riser, laser zap and a sub-bass drop
  function djIntro() {
    const t = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(1.6);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 6;
    bp.frequency.setValueAtTime(250, t); bp.frequency.exponentialRampToValueAtTime(7000, t + 1.4);
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.0001, t); ng.gain.exponentialRampToValueAtTime(0.5, t + 1.35); ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);
    n.connect(bp).connect(ng).connect(master); n.start(t); n.stop(t + 1.6);

    const z = ctx.createOscillator(); z.type = "sawtooth";
    z.frequency.setValueAtTime(2400, t + 1.4); z.frequency.exponentialRampToValueAtTime(180, t + 1.75);
    const zg = ctx.createGain(); zg.gain.setValueAtTime(0.0001, t + 1.4); zg.gain.exponentialRampToValueAtTime(0.18, t + 1.42); zg.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    z.connect(zg).connect(master); z.start(t + 1.4); z.stop(t + 1.85);

    const b = ctx.createOscillator(); b.type = "sine";
    b.frequency.setValueAtTime(110, t + 1.5); b.frequency.exponentialRampToValueAtTime(38, t + 2.3);
    const bg = ctx.createGain(); bg.gain.setValueAtTime(0.0001, t + 1.5); bg.gain.exponentialRampToValueAtTime(0.9, t + 1.52); bg.gain.exponentialRampToValueAtTime(0.0001, t + 2.6);
    b.connect(bg).connect(master); b.start(t + 1.5); b.stop(t + 2.7);
    return 1600; // ms until the voice starts
  }

  // soft tanpura-like drone (Sa–Pa) with slow shimmer
  function startDrone() {
    const t = ctx.currentTime, f = 130.81;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 2);
    lp.connect(g).connect(master);
    [[f / 2, 0.5], [f, 0.35], [f * 1.5, 0.25], [f * 2, 0.18]].forEach(([fr, amp], i) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = fr; o.detune.value = (i - 1.5) * 4;
      const og = ctx.createGain(); og.gain.value = amp * 0.25;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.15 + i * 0.07;
      const lg = ctx.createGain(); lg.gain.value = amp * 0.08;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(lp); o.start(t); lfo.start(t);
      nodes.push(o, lfo);
    });
    nodes.push({ stop() {}, gain: g });
  }

  // temple bell (inharmonic partials, long decay)
  function bell(at) {
    const t = ctx.currentTime + (at || 0);
    [[1, 0.35, 3.5], [2.76, 0.18, 2.2], [5.4, 0.1, 1.4], [8.93, 0.05, 0.8]].forEach(([r, amp, dec]) => {
      const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = 660 * r;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(amp, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g).connect(master); o.start(t); o.stop(t + dec + 0.1);
    });
  }

  function speak(text, voice, langCode, opts, onEnd) {
    if (!hasTTS || !text) { onEnd && later(onEnd, 300); return; }
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice ? voice.lang : langCode;
    u.rate = opts.rate || 1; u.pitch = opts.pitch || 1; u.volume = 1;
    let done = false;
    const finish = () => { if (done) return; done = true; onEnd && onEnd(); };
    u.onend = finish; u.onerror = finish;
    // some browsers never fire onend – safety net based on text length
    later(finish, Math.max(3500, text.length * 140 / (opts.rate || 1)));
    window.speechSynthesis.speak(u);
  }

  function playMedia(src, opts) {
    const a = new Audio(src);
    a.loop = !!opts.loop; a.volume = opts.fadeIn ? 0 : 1;
    mediaEls.push(a);
    const p = a.play(); if (p && p.catch) p.catch(() => opts.onEnd && opts.onEnd());
    if (opts.fadeIn) { let v = 0; const iv = setInterval(() => { v = Math.min(1, v + 0.1); a.volume = v; if (v >= 1) clearInterval(iv); }, 100); timers.push(iv); }
    a.addEventListener("ended", () => opts.onEnd && opts.onEnd());
    return a;
  }

  /* ---------------- sequence ---------------- */
  function welcomePhase(next) {
    const lang = D.getLang();
    setPlayer(D.L(W.title), 0);
    const rec = safeAudio(W.welcomeAudio);
    const delay = (W.djEffect !== false && ctx) ? djIntro() : 200;
    later(() => {
      if (rec) { playMedia(rec, { onEnd: next }); later(next, 12000); return; }
      let text = D.L(W.speech) || D.L(W.title);
      let voice = lang === "en" ? (findVoice("en-in") || findVoice("en")) : lang === "hi" ? findVoice("hi") : (findVoice("mr") || findVoice("hi"));
      if (!voice && lang !== "en") { text = (W.speech && W.speech.en) || (W.title && W.title.en); voice = findVoice("en-in") || findVoice("en"); }
      speak(text, voice, lang === "en" ? "en-IN" : lang + "-IN", { rate: 0.95 }, next);
    }, delay);
  }

  let nextCalled = false;
  function mantraPhase() {
    if (nextCalled || !playing) return; nextCalled = true;
    const start = Date.now(), total = MANTRA_SECONDS * 1000;
    setPlayer("॥ " + (W.mantraText || "श्री स्वामी समर्थ") + " ॥", 0);
    const tick = setInterval(() => setProgress(Math.min(1, (Date.now() - start) / total)), 200); timers.push(tick);
    const rec = safeAudio(W.mantraAudio);
    if (rec) {
      const a = playMedia(rec, { loop: true, fadeIn: true });
      later(() => { let v = a.volume; const iv = setInterval(() => { v = Math.max(0, v - 0.07); a.volume = v; if (v <= 0) clearInterval(iv); }, 100); timers.push(iv); }, total - 1500);
    } else {
      if (ctx) {
        startDrone();
        for (let s = 0; s < MANTRA_SECONDS; s += 3.75) bell(s);
      }
      const mr = findVoice("mr") || findVoice("hi");
      const text = mr ? (W.mantraText || "श्री स्वामी समर्थ, जय जय स्वामी समर्थ") : (W.mantraLatin || "Shree Swami Samarth, Jai Jai Swami Samarth");
      const voice = mr || findVoice("en-in") || findVoice("en");
      const loop = () => {
        if (!playing || Date.now() - start > total - 2500) return;
        speak(text, voice, mr ? mr.lang : "en-IN", { rate: 0.82, pitch: 0.9 }, () => later(loop, 350));
      };
      loop();
    }
    phaseTimer = later(() => stopAll(true), total);
  }

  function startSequence() {
    stopAll(false);
    playing = true; nextCalled = false;
    if (ensureCtx()) {
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    }
    // unlock speech on iOS: the first speak() must happen inside the tap
    if (hasTTS) { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(" "); u.volume = 0; window.speechSynthesis.speak(u); loadVoices(); }
    showPlayer();
    welcomePhase(() => later(mantraPhase, 400));
  }

  function stopAll(fade) {
    const wasPlaying = playing;
    playing = false;
    timers.forEach((id) => { clearTimeout(id); clearInterval(id); }); timers = [];
    if (hasTTS) window.speechSynthesis.cancel();
    mediaEls.forEach((a) => { a.pause(); a.src = ""; }); mediaEls = [];
    const g = master, ns = nodes;
    nodes = []; master = null;
    if (g && ctx) {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + (fade ? 1.5 : 0.15));
      setTimeout(() => { ns.forEach((n) => { try { n.stop && n.stop(); } catch (e) { /* already stopped */ } }); try { g.disconnect(); } catch (e) { /* ignore */ } }, fade ? 1700 : 300);
    }
    if (wasPlaying || player) hidePlayer();
  }

  /* ---------------- mini player ---------------- */
  let player = null, playerLabel, playerBar;
  function showPlayer() {
    if (!player) {
      player = el("div", "welcome-player");
      player.setAttribute("role", "status");
      const icon = el("span", "wp-icon", "🔊"); icon.setAttribute("aria-hidden", "true");
      playerLabel = el("span", "wp-label");
      const stop = el("button", "wp-stop"); stop.type = "button"; stop.dataset.i18n = "welcome.stop"; stop.textContent = D.t("welcome.stop");
      stop.addEventListener("click", () => stopAll(false));
      const bar = el("span", "wp-bar"); playerBar = el("i"); bar.appendChild(playerBar);
      player.append(icon, playerLabel, stop, bar);
      document.body.appendChild(player);
    }
    requestAnimationFrame(() => player.classList.add("show"));
  }
  function hidePlayer() { if (player) player.classList.remove("show"); }
  function setPlayer(text, p) { if (playerLabel) playerLabel.textContent = text; setProgress(p); }
  function setProgress(p) { if (playerBar) playerBar.style.transform = "scaleX(" + p + ")"; }

  /* ---------------- welcome screen ---------------- */
  function markSeen() { try { localStorage.setItem(KEY, "1"); } catch (e) { /* ignore */ } }

  function showOverlay() {
    const ov = el("div", "welcome-overlay");
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-labelledby", "wTitle");
    const box = el("div", "welcome-box");
    const logo = el("img", "welcome-logo"); logo.alt = ""; logo.src = (C.settings && /^(assets|uploads)\//.test(C.settings.logo || "")) ? C.settings.logo : "assets/img/logo.png";
    const om = el("p", "welcome-om", "॥ " + (W.mantraText ? W.mantraText.split(",")[0] : "श्री स्वामी समर्थ") + " ॥");
    const title = el("h2", "welcome-title"); title.id = "wTitle";
    const sub = el("p", "welcome-sub"); sub.dataset.i18n = "footer.tag";
    const langs = el("div", "lang-switch welcome-langs");
    [["en", "EN"], ["hi", "हिं"], ["mr", "मरा"]].forEach(([l, label]) => {
      const b = el("button", null, label); b.type = "button"; b.dataset.lang = l;
      b.addEventListener("click", () => { D.applyLang(l); refresh(); });
      langs.appendChild(b);
    });
    const enter = el("button", "btn btn-primary welcome-enter"); enter.type = "button";
    const enterTxt = el("span"); enterTxt.dataset.i18n = "welcome.enter";
    enter.append(el("span", null, "🔊 "), enterTxt);
    const silent = el("button", "welcome-silent"); silent.type = "button"; silent.dataset.i18n = "welcome.silent";
    box.append(logo, om, title, sub, langs, enter, silent);
    ov.appendChild(box);
    document.body.appendChild(ov);
    document.body.classList.add("welcome-open");

    function refresh() {
      title.textContent = D.L(W.title);
      [sub, enterTxt, silent].forEach((e) => { e.textContent = D.t(e.dataset.i18n); });
      langs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === D.getLang())));
    }
    function close() {
      markSeen();
      ov.classList.add("hide");
      document.body.classList.remove("welcome-open");
      setTimeout(() => ov.remove(), 500);
    }
    enter.addEventListener("click", () => { startSequence(); close(); });
    silent.addEventListener("click", close);
    ov.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    refresh();
    requestAnimationFrame(() => { ov.classList.add("show"); enter.focus(); });
  }

  /* ---------------- replay link (footer) ---------------- */
  const replay = document.getElementById("replayWelcome");
  if (replay) { replay.hidden = false; replay.addEventListener("click", () => { if (playing) stopAll(false); else startSequence(); }); }

  let seen = false;
  try { seen = localStorage.getItem(KEY) === "1"; } catch (e) { /* storage blocked → show */ }
  if (!seen || force) showOverlay();
})();
