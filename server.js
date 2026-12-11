/* DJ Electronic's Satara – website + admin portal server.
   Zero dependencies: uses only Node.js built-in modules.

   Start:          node server.js            (or: npm start)
   Set password:   node tools/set-password.js (or: npm run set-password)
   Options (env):  PORT (default 8080), HOST (default 0.0.0.0)
*/
"use strict";
const http = require("http");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || "0.0.0.0";
const DATA = path.join(ROOT, "data");
const CONTENT_JSON = path.join(DATA, "content.json");
const CONTENT_JS = path.join(DATA, "content.js");
const AUTH_FILE = path.join(DATA, "admin.json");
const BACKUPS = path.join(DATA, "backups");
const UPLOADS = path.join(ROOT, "uploads");
const MAX_BACKUPS = 30;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const COOKIE = "dje_admin";
const ENQ_FILE = path.join(DATA, "enquiries.json"); // private – never served
const MAX_ENQUIRIES = 5000;
const ENQ_STATUSES = ["new", "contacted", "quoted", "booked", "done", "lost"];
const enquiryHits = new Map(); // ip -> [timestamps]

function readEnquiries() {
  try { const a = JSON.parse(fs.readFileSync(ENQ_FILE, "utf8")); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
const writeEnquiries = (list) => writeAtomic(ENQ_FILE, JSON.stringify(list, null, 2));
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max);

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8",
  ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg", ".wav": "audio/wav"
};

// Only these paths are ever served as files. Everything else (server.js, data/admin.json, backups, tools…) is private.
const PUBLIC_FILES = new Set(["/index.html", "/manifest.webmanifest", "/sw.js", "/robots.txt", "/sitemap.xml", "/data/content.js", "/data/content.json"]);
const PUBLIC_DIRS = ["/assets/", "/admin/", "/uploads/"];

fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(BACKUPS, { recursive: true });

/* ---------------- helpers ---------------- */
const sessions = new Map(); // token -> expiry
const loginAttempts = new Map(); // ip -> {count, until}

function send(res, status, body, headers = {}) {
  const isObj = typeof body === "object" && !Buffer.isBuffer(body);
  const payload = isObj ? JSON.stringify(body) : body;
  res.writeHead(status, Object.assign({
    "Content-Type": isObj ? "application/json; charset=utf-8" : "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": "no-store"
  }, headers));
  res.end(payload);
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || "").split(";").forEach((p) => {
    const i = p.indexOf("=");
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

function isAuthed(req) {
  const tok = parseCookies(req)[COOKIE];
  if (!tok) return false;
  const exp = sessions.get(tok);
  if (!exp || exp < Date.now()) { sessions.delete(tok); return false; }
  sessions.set(tok, Date.now() + SESSION_TTL_MS); // sliding expiry
  return true;
}

function clientIp(req) { return (req.socket && req.socket.remoteAddress) || "?"; }

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error("Payload too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch (e) { reject(Object.assign(new Error("Invalid JSON"), { status: 400 })); }
    });
    req.on("error", reject);
  });
}

async function writeAtomic(file, data) {
  const tmp = file + "." + crypto.randomBytes(4).toString("hex") + ".tmp";
  await fsp.writeFile(tmp, data);
  // On Windows a rename can fail briefly while the target is being read (EPERM/EBUSY/EACCES) – retry, then fall back.
  for (let i = 0; i < 20; i++) {
    try { await fsp.rename(tmp, file); return; }
    catch (e) {
      if (!["EPERM", "EBUSY", "EACCES"].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  await fsp.writeFile(file, data);
  await fsp.unlink(tmp).catch(() => {});
}

function readAuth() {
  try { return JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")); } catch (e) { return null; }
}

function verifyPassword(pw, auth) {
  if (!auth || typeof pw !== "string") return false;
  const hash = crypto.scryptSync(pw, Buffer.from(auth.salt, "hex"), 64);
  const expected = Buffer.from(auth.hash, "hex");
  return expected.length === hash.length && crypto.timingSafeEqual(hash, expected);
}

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return { salt: salt.toString("hex"), hash: crypto.scryptSync(pw, salt, 64).toString("hex"), updated: new Date().toISOString() };
}

/* ---------------- content validation ---------------- */
const IMG_RE = /^(assets\/img\/[\w\-.]+|uploads\/[\w\-.]+|https:\/\/[^\s"'<>]+)$/;
const AUDIO_RE = /^(assets\/audio\/[\w\-.]+|uploads\/[\w\-.]+\.(mp3|m4a|ogg|wav))$/;

function validateContent(c) {
  if (!c || typeof c !== "object" || Array.isArray(c)) return "Content must be an object";
  for (const k of ["settings", "hero", "texts"]) if (!c[k] || typeof c[k] !== "object") return "Missing " + k;
  for (const k of ["sections", "categories", "products", "services", "process", "gallery", "occasions"]) if (!Array.isArray(c[k])) return k + " must be a list";
  // every image field must point to our own images or https
  const bad = [];
  const walk = (o, p) => {
    if (Array.isArray(o)) return o.forEach((v, i) => walk(v, p + "." + i));
    if (o && typeof o === "object") return Object.entries(o).forEach(([k, v]) => {
      if (["image", "logo", "qr"].includes(k) && v !== "" && !(typeof v === "string" && IMG_RE.test(v))) bad.push(p + "." + k);
      if (["welcomeAudio", "mantraAudio"].includes(k) && v !== "" && !(typeof v === "string" && AUDIO_RE.test(v))) bad.push(p + "." + k);
      walk(v, p + "." + k);
    });
  };
  walk(c, "content");
  ((c.hero && c.hero.orbit) || []).forEach((v, i) => { if (v && !IMG_RE.test(v)) bad.push("hero.orbit." + i); });
  if (bad.length) return "Invalid image path: " + bad.join(", ");
  // videos: only YouTube / Instagram https links
  const VIDEO_RE = /^https:\/\/((www\.|m\.)?youtube\.com\/|youtu\.be\/|(www\.)?instagram\.com\/)[^\s"'<>]*$/;
  if (c.videos != null && !Array.isArray(c.videos)) return "videos must be a list";
  for (const [i, v] of (c.videos || []).entries()) if (!v || (v.url && !VIDEO_RE.test(v.url))) return "Video " + (i + 1) + ": only YouTube or Instagram links are allowed.";
  if (c.reviews != null && !Array.isArray(c.reviews)) return "reviews must be a list";
  const g = c.settings && c.settings.googleReviewUrl;
  if (g && !/^https:\/\/[^\s"'<>]+$/.test(g)) return "Google review link must start with https://";
  const dates = (c.calendar && c.calendar.dates) || {};
  for (const [k, v] of Object.entries(dates)) if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !["limited", "booked"].includes(v)) return "Invalid calendar entry: " + k;
  return null;
}

async function saveContent(c) {
  // back up the current version first
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    await fsp.copyFile(CONTENT_JSON, path.join(BACKUPS, "content-" + stamp + ".json"));
    const files = (await fsp.readdir(BACKUPS)).filter((f) => f.endsWith(".json")).sort();
    for (const f of files.slice(0, Math.max(0, files.length - MAX_BACKUPS))) await fsp.unlink(path.join(BACKUPS, f));
  } catch (e) { /* first save: nothing to back up */ }
  c.updatedAt = new Date().toISOString();
  await writeAtomic(CONTENT_JSON, JSON.stringify(c, null, 2));
  await writeAtomic(CONTENT_JS, "window.SITE_CONTENT = " + JSON.stringify(c).replace(/</g, "\\u003c") + ";\n");
}

/* ---------------- API ---------------- */
function sameOrigin(req) {
  // State-changing calls must come from our own admin page.
  if (req.headers["x-requested-with"] !== "dje-admin") return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch (e) { return false; }
}

async function handleApi(req, res, pathname) {
  const method = req.method;

  if (pathname === "/api/session" && method === "GET") {
    return send(res, 200, { configured: !!readAuth(), loggedIn: isAuthed(req) });
  }

  if (pathname === "/api/content" && method === "GET") {
    const raw = await fsp.readFile(CONTENT_JSON, "utf8");
    return send(res, 200, raw, { "Content-Type": "application/json; charset=utf-8" });
  }

  // Public: website enquiry form → admin Enquiry Inbox
  if (pathname === "/api/enquiry" && method === "POST") {
    const origin = req.headers.origin;
    if (req.headers["x-requested-with"] !== "dje-site" || (origin && (() => { try { return new URL(origin).host !== req.headers.host; } catch (e) { return true; } })())) {
      return send(res, 403, { error: "Forbidden" });
    }
    const ip = clientIp(req), now = Date.now();
    const hits = (enquiryHits.get(ip) || []).filter((tm) => now - tm < 10 * 60 * 1000);
    if (hits.length >= 5) return send(res, 429, { error: "Too many enquiries. Please try again later." });
    const b = await readBody(req, 16 * 1024);
    if (b.website) return send(res, 200, { ok: true }); // spam trap filled → pretend success, store nothing
    const phone = clean(b.phone, 20).replace(/\D/g, "").slice(-10);
    const entry = {
      id: crypto.randomBytes(8).toString("hex"),
      created: new Date().toISOString(),
      name: clean(b.name, 80), phone,
      product: clean(b.product, 120),
      date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : "",
      message: clean(b.message, 1000),
      lang: ["en", "hi", "mr"].includes(b.lang) ? b.lang : "en",
      status: "new", note: "", consent: b.consent === true
    };
    if (!entry.name || !/^[6-9]\d{9}$/.test(phone) || !entry.consent) return send(res, 400, { error: "Please fill name, a valid mobile number and tick the consent box." });
    hits.push(now); enquiryHits.set(ip, hits);
    const list = readEnquiries();
    list.unshift(entry);
    await writeEnquiries(list.slice(0, MAX_ENQUIRIES));
    return send(res, 200, { ok: true });
  }

  if (method !== "GET" && !sameOrigin(req)) return send(res, 403, { error: "Forbidden" });

  if (pathname === "/api/login" && method === "POST") {
    const ip = clientIp(req);
    const a = loginAttempts.get(ip) || { count: 0, until: 0 };
    if (a.until > Date.now()) return send(res, 429, { error: "Too many attempts. Try again in a few minutes." });
    const body = await readBody(req, 10 * 1024);
    const auth = readAuth();
    if (!auth) return send(res, 409, { error: "Admin password is not set up yet." });
    if (!verifyPassword(body.password, auth)) {
      a.count += 1;
      if (a.count >= 8) { a.until = Date.now() + 15 * 60 * 1000; a.count = 0; }
      loginAttempts.set(ip, a);
      return send(res, 401, { error: "Wrong password." });
    }
    loginAttempts.delete(ip);
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, Date.now() + SESSION_TTL_MS);
    const secure = (req.headers["x-forwarded-proto"] === "https" || req.socket.encrypted) ? "; Secure" : "";
    return send(res, 200, { ok: true }, {
      "Set-Cookie": COOKIE + "=" + token + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + SESSION_TTL_MS / 1000 + secure
    });
  }

  if (pathname === "/api/logout" && method === "POST") {
    const tok = parseCookies(req)[COOKIE];
    if (tok) sessions.delete(tok);
    return send(res, 200, { ok: true }, { "Set-Cookie": COOKIE + "=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }

  // everything below needs a logged-in admin
  if (!isAuthed(req)) return send(res, 401, { error: "Please log in again." });

  if (pathname === "/api/content" && method === "PUT") {
    const c = await readBody(req, 5 * 1024 * 1024);
    const err = validateContent(c);
    if (err) return send(res, 400, { error: err });
    await saveContent(c);
    return send(res, 200, { ok: true, updatedAt: c.updatedAt });
  }

  if (pathname === "/api/upload" && method === "POST") {
    const body = await readBody(req, 12 * 1024 * 1024);
    const m = /^data:(image|audio)\/(png|jpeg|webp|mpeg|mp3|mp4|x-m4a|m4a|ogg|wav|x-wav|wave);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl || "");
    if (!m) return send(res, 400, { error: "Only images (PNG, JPEG, WebP) or audio (MP3, M4A, OGG, WAV) are allowed." });
    const buf = Buffer.from(m[3], "base64");
    if (buf.length > 8 * 1024 * 1024) return send(res, 413, { error: "File is too large (max 8 MB)." });
    // detect the real type from the file's first bytes – never trust the declared type
    const head4 = buf.slice(0, 4).toString("latin1");
    let ext = null;
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = "png";
    else if (buf[0] === 0xff && buf[1] === 0xd8) ext = "jpg";
    else if (head4 === "RIFF" && buf.slice(8, 12).toString("latin1") === "WEBP") ext = "webp";
    else if (head4 === "RIFF" && buf.slice(8, 12).toString("latin1") === "WAVE") ext = "wav";
    else if (head4 === "OggS") ext = "ogg";
    else if (buf.slice(4, 8).toString("latin1") === "ftyp") ext = "m4a";
    else if (buf.slice(0, 3).toString("latin1") === "ID3" || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) ext = "mp3";
    const isImage = ["png", "jpg", "webp"].includes(ext);
    if (!ext || (m[1] === "image") !== isImage) return send(res, 400, { error: "File is not a valid " + m[1] + "." });
    const name = Date.now() + "-" + crypto.randomBytes(5).toString("hex") + "." + ext;
    await fsp.writeFile(path.join(UPLOADS, name), buf);
    return send(res, 200, { ok: true, path: "uploads/" + name });
  }

  if (pathname === "/api/backups" && method === "GET") {
    const files = (await fsp.readdir(BACKUPS)).filter((f) => /^content-[\w-]+\.json$/.test(f)).sort().reverse();
    return send(res, 200, { backups: files });
  }

  if (pathname === "/api/restore" && method === "POST") {
    const body = await readBody(req, 10 * 1024);
    if (!/^content-[\w-]+\.json$/.test(body.file || "")) return send(res, 400, { error: "Invalid backup name." });
    const c = JSON.parse(await fsp.readFile(path.join(BACKUPS, body.file), "utf8"));
    const err = validateContent(c);
    if (err) return send(res, 400, { error: err });
    await saveContent(c);
    return send(res, 200, { ok: true });
  }

  /* ---- Enquiry Inbox (admin) ---- */
  if (pathname === "/api/enquiries" && method === "GET") {
    return send(res, 200, { enquiries: readEnquiries(), statuses: ENQ_STATUSES });
  }
  const em = /^\/api\/enquiries\/([a-f0-9]{16})$/.exec(pathname);
  if (em && method === "PATCH") {
    const b = await readBody(req, 16 * 1024);
    const list = readEnquiries();
    const e = list.find((x) => x.id === em[1]);
    if (!e) return send(res, 404, { error: "Enquiry not found." });
    if (b.status != null) { if (!ENQ_STATUSES.includes(b.status)) return send(res, 400, { error: "Invalid status." }); e.status = b.status; }
    if (b.note != null) e.note = clean(b.note, 2000);
    e.updated = new Date().toISOString();
    await writeEnquiries(list);
    return send(res, 200, { ok: true, enquiry: e });
  }
  if (em && method === "DELETE") {
    const list = readEnquiries();
    const next = list.filter((x) => x.id !== em[1]);
    if (next.length === list.length) return send(res, 404, { error: "Enquiry not found." });
    await writeEnquiries(next);
    return send(res, 200, { ok: true });
  }
  if (pathname === "/api/enquiries/purge" && method === "POST") {
    const b = await readBody(req, 1024);
    const days = Math.round(Number(b.days));
    if (!(days >= 1 && days <= 3650)) return send(res, 400, { error: "Choose between 1 and 3650 days." });
    const cutoff = Date.now() - days * 86400000;
    const list = readEnquiries();
    const next = list.filter((x) => new Date(x.created).getTime() >= cutoff);
    await writeEnquiries(next);
    return send(res, 200, { ok: true, removed: list.length - next.length });
  }

  if (pathname === "/api/password" && method === "POST") {
    const body = await readBody(req, 10 * 1024);
    if (!verifyPassword(body.current, readAuth())) return send(res, 401, { error: "Current password is wrong." });
    if (typeof body.next !== "string" || body.next.length < 8) return send(res, 400, { error: "New password must be at least 8 characters." });
    await writeAtomic(AUTH_FILE, JSON.stringify(hashPassword(body.next), null, 2));
    // sign out every other session
    const keep = parseCookies(req)[COOKIE];
    for (const tok of sessions.keys()) if (tok !== keep) sessions.delete(tok);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: "Not found" });
}

/* ---------------- static files ---------------- */
async function serveStatic(req, res, pathname) {
  if (pathname === "/") pathname = "/index.html";
  if (pathname === "/admin" ) { res.writeHead(301, { Location: "/admin/" }); return res.end(); }
  if (pathname.endsWith("/")) pathname += "index.html";

  const allowed = PUBLIC_FILES.has(pathname) || PUBLIC_DIRS.some((d) => pathname.startsWith(d));
  const file = path.normalize(path.join(ROOT, pathname));
  if (!allowed || !file.startsWith(ROOT + path.sep) || pathname.split("/").some((seg) => seg.startsWith("."))) {
    return send(res, 404, "Not found");
  }
  let stat;
  try { stat = await fsp.stat(file); } catch (e) { return send(res, 404, "Not found"); }
  if (!stat.isFile()) return send(res, 404, "Not found");

  const ext = path.extname(file).toLowerCase();
  const headers = {
    "Content-Type": MIME[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Cache-Control": pathname.startsWith("/data/") || ext === ".html" || pathname.startsWith("/admin/") || ext === ".js" || ext === ".css" ? "no-cache" : "public, max-age=86400"
  };
  if (pathname.startsWith("/admin/")) {
    headers["X-Frame-Options"] = "DENY";
    headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data: blob: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'";
  }
  headers["Accept-Ranges"] = "bytes";
  // byte ranges – Safari/iPhone needs these to play audio
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    let end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
    if (start > end || start >= stat.size) {
      res.writeHead(416, { "Content-Range": "bytes */" + stat.size }); return res.end();
    }
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + stat.size;
    headers["Content-Length"] = end - start + 1;
    res.writeHead(206, headers);
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  if (req.method === "HEAD") { res.writeHead(200, headers); return res.end(); }
  // small files are read into memory so no file handle stays open (keeps saves on Windows reliable)
  if (stat.size < 2 * 1024 * 1024) {
    const buf = await fsp.readFile(file);
    headers["Content-Length"] = buf.length;
    res.writeHead(200, headers);
    return res.end(buf);
  }
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

/* ---------------- server ---------------- */
const server = http.createServer(async (req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, "http://x").pathname); }
  catch (e) { return send(res, 400, "Bad request"); }
  try {
    if (pathname.startsWith("/api/")) return await handleApi(req, res, pathname);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    return await serveStatic(req, res, pathname);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : "Server error" });
  }
});

// keep content.js in step with content.json on start
try {
  const c = JSON.parse(fs.readFileSync(CONTENT_JSON, "utf8"));
  fs.writeFileSync(CONTENT_JS, "window.SITE_CONTENT = " + JSON.stringify(c).replace(/</g, "\\u003c") + ";\n");
} catch (e) { console.error("Could not read data/content.json:", e.message); process.exit(1); }

server.listen(PORT, HOST, () => {
  console.log("DJ Electronic's Satara is running:");
  console.log("  Website:      http://localhost:" + PORT + "/");
  console.log("  Admin portal: http://localhost:" + PORT + "/admin/");
  if (!readAuth()) console.log("\n  ! No admin password yet. Run:  npm run set-password");
});
