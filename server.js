'use strict';
/*
 * Yuzang Shop - ระบบเช็คคิวเช่าร้าน (Node.js ไม่ต้องติดตั้งแพ็กเกจเพิ่ม)
 * รัน: node server.js   แล้วเปิด http://localhost:3000
 * ข้อมูลทั้งหมดเก็บใน data.json และรูป/เพลงเก็บในโฟลเดอร์ uploads/
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const UPLOADS = path.join(ROOT, 'uploads');
const DATA_FILE = path.join(ROOT, 'data.json');
const SESSION_MS = 7 * 24 * 3600 * 1000;
const TRUST_PROXY = process.env.TRUST_PROXY === '1';

fs.mkdirSync(UPLOADS, { recursive: true });

/* ---------- data ---------- */
const EMPTY = {
  admin: null,
  chars: [],
  queue: {},
  settings: { notice: '', bg: null, music: null, contact: { links: [] } }
};

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      admin: d.admin || null,
      chars: Array.isArray(d.chars) ? d.chars : [],
      queue: d.queue && typeof d.queue === 'object' ? d.queue : {},
      settings: Object.assign({}, EMPTY.settings, d.settings || {})
    };
  } catch (e) {
    return JSON.parse(JSON.stringify(EMPTY));
  }
}
let data = load();

let writing = false, again = false;
function save() {
  if (writing) { again = true; return; }
  writing = true;
  const tmp = DATA_FILE + '.tmp';
  fs.writeFile(tmp, JSON.stringify(data, null, 2), (err) => {
    if (err) { writing = false; console.error('save failed', err); return; }
    fs.rename(tmp, DATA_FILE, (err2) => {
      writing = false;
      if (err2) console.error('save failed', err2);
      if (again) { again = false; save(); }
    });
  });
}

/* ---------- admin & sessions ---------- */
function hashPw(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }
function setAdmin(user, pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  data.admin = { user, userKey: user.toLowerCase(), salt, hash: hashPw(pw, salt) };
}
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
if (!data.admin) {
  const u = process.env.ADMIN_USER || 'admin';
  const p = process.env.ADMIN_PASS || 'yuzang1234';
  setAdmin(u, p);
  save();
  console.log('สร้างบัญชีหลังบ้านครั้งแรกแล้ว  ชื่อผู้ใช้: ' + u + '  รหัสผ่าน: ' + p);
  console.log('กรุณาเข้าสู่ระบบแล้วเปลี่ยนรหัสผ่านทันที (ปุ่ม "บัญชีหลังบ้าน")');
}

const sessions = new Map(); // token -> expiry
function newSession() {
  const t = crypto.randomBytes(32).toString('hex');
  sessions.set(t, Date.now() + SESSION_MS);
  return t;
}
function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return out;
}
function sessionOf(req) {
  const t = parseCookies(req).sid;
  if (!t) return null;
  const exp = sessions.get(t);
  if (!exp) return null;
  if (exp < Date.now()) { sessions.delete(t); return null; }
  return t;
}
function isAdmin(req) { return !!sessionOf(req); }
function cookieHeader(req, token, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === '1';
  return 'sid=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + maxAge + (secure ? '; Secure' : '');
}
setInterval(() => { const n = Date.now(); sessions.forEach((e, t) => { if (e < n) sessions.delete(t); }); }, 3600 * 1000).unref();

const attempts = new Map(); // ip -> {n, until}
function ipOf(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return req.socket.remoteAddress || 'x';
}

/* ---------- helpers ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'audio/webm'
};
const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
const AUDIO_TYPES = {
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'm4a',
  'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm'
};
const RE_IMG = /^[a-f0-9]{24}\.(jpg|png|webp|gif)$/;
const RE_AUDIO = /^[a-f0-9]{24}\.(mp3|m4a|ogg|wav|webm)$/;
const RE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const RE_DOC = /^([A-Za-z0-9_-]{1,64})__(\d{4}-\d{2})$/;
const STATUSES = ['busy', 'wait', 'wash', 'off'];

function send(res, code, obj, headers) {
  const body = JSON.stringify(obj);
  res.writeHead(code, Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, headers || {}));
  res.end(body);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('too_large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
function readJson(req, limit) {
  return readBody(req, limit || 1024 * 1024).then((b) => {
    try { const j = JSON.parse(b.toString('utf8') || '{}'); return j && typeof j === 'object' ? j : {}; }
    catch (e) { throw Object.assign(new Error('bad_json'), { status: 400 }); }
  });
}
function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

function referenced(file) {
  const s = data.settings;
  return data.chars.some((c) => c.imageId === file) || s.bg === file || (s.music && s.music.file === file);
}
function removeFile(file) {
  if (!file || !(RE_IMG.test(file) || RE_AUDIO.test(file))) return;
  if (referenced(file)) return;
  fs.unlink(path.join(UPLOADS, file), () => {});
}
function cleanOrphans() {
  fs.readdir(UPLOADS, (err, files) => {
    if (err) return;
    files.forEach((f) => {
      if (referenced(f)) return;
      const p = path.join(UPLOADS, f);
      fs.stat(p, (e, st) => { if (!e && Date.now() - st.mtimeMs > 3600 * 1000) fs.unlink(p, () => {}); });
    });
  });
}
cleanOrphans();
setInterval(cleanOrphans, 6 * 3600 * 1000).unref();

function sniffImage(buf, ext) {
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === 'png') return buf.slice(0, 4).toString('hex') === '89504e47';
  if (ext === 'gif') return buf.slice(0, 3).toString() === 'GIF';
  if (ext === 'webp') return buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
  return false;
}

/* ---------- API ---------- */
function publicState(req) {
  return {
    chars: data.chars.slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    queue: data.queue,
    settings: data.settings,
    me: { admin: isAdmin(req), user: isAdmin(req) && data.admin ? data.admin.user : null }
  };
}

async function api(req, res, url) {
  const m = req.method, p = url.pathname;

  if (m === 'GET' && p === '/api/state') return send(res, 200, publicState(req));

  if (m !== 'GET' && req.headers['x-requested-with'] !== 'yuzang') return send(res, 403, { error: 'forbidden' });

  if (m === 'POST' && p === '/api/login') {
    const ip = ipOf(req), a = attempts.get(ip) || { n: 0, until: 0 };
    if (a.until > Date.now()) return send(res, 429, { error: 'locked', wait: Math.ceil((a.until - Date.now()) / 1000) });
    const j = await readJson(req, 4096);
    const user = str(j.user, 40).toLowerCase(), pass = typeof j.pass === 'string' ? j.pass.slice(0, 200) : '';
    const ad = data.admin;
    const okPass = safeEq(hashPw(pass, ad.salt), ad.hash);
    const okUser = safeEq(user, ad.userKey);
    if (okPass && okUser) {
      attempts.delete(ip);
      const t = newSession();
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, t, SESSION_MS / 1000) });
    }
    a.n += 1;
    if (a.n >= 5) { a.until = Date.now() + 60 * 1000; a.n = 0; }
    attempts.set(ip, a);
    return send(res, 401, { error: 'bad_credentials' });
  }

  if (m === 'POST' && p === '/api/logout') {
    const t = sessionOf(req); if (t) sessions.delete(t);
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', 0) });
  }

  if (!isAdmin(req)) return send(res, 401, { error: 'unauthorized' });

  if (m === 'POST' && p === '/api/credentials') {
    const j = await readJson(req, 4096);
    const user = str(j.user, 40), pass = typeof j.pass === 'string' ? j.pass.slice(0, 200) : '';
    if (!user) return send(res, 400, { error: 'user_required' });
    if (pass.length < 6) return send(res, 400, { error: 'pass_short' });
    setAdmin(user, pass); save();
    const keep = sessionOf(req);
    sessions.forEach((e, t) => { if (t !== keep) sessions.delete(t); });
    return send(res, 200, { ok: true, user });
  }

  if (m === 'POST' && p === '/api/chars') {
    const j = await readJson(req);
    const name = str(j.name, 60);
    if (!name) return send(res, 400, { error: 'name_required' });
    const kind = j.kind === 'prop' ? 'prop' : 'char';
    const image = typeof j.imageId === 'string' && RE_IMG.test(j.imageId) && fs.existsSync(path.join(UPLOADS, j.imageId)) ? j.imageId : null;
    let c = null;
    if (j.id) {
      if (!RE_ID.test(j.id)) return send(res, 400, { error: 'bad_id' });
      c = data.chars.find((x) => x.id === j.id);
      if (!c) return send(res, 404, { error: 'not_found' });
      const old = c.imageId;
      c.name = name; c.kind = kind; c.imageId = image;
      if (old && old !== image) removeFile(old);
    } else {
      if (data.chars.length >= 300) return send(res, 400, { error: 'limit' });
      c = { id: crypto.randomBytes(6).toString('hex'), name, kind, imageId: image, order: Date.now() };
      data.chars.push(c);
    }
    save();
    return send(res, 200, { ok: true, char: c });
  }

  let mm = /^\/api\/chars\/([A-Za-z0-9_-]{1,64})$/.exec(p);
  if (m === 'DELETE' && mm) {
    const i = data.chars.findIndex((x) => x.id === mm[1]);
    if (i < 0) return send(res, 404, { error: 'not_found' });
    const old = data.chars[i].imageId;
    data.chars.splice(i, 1);
    Object.keys(data.queue).forEach((k) => { if (k.indexOf(mm[1] + '__') === 0) delete data.queue[k]; });
    removeFile(old); save();
    return send(res, 200, { ok: true });
  }

  mm = /^\/api\/queue\/([A-Za-z0-9_-]{1,64}__\d{4}-\d{2})$/.exec(p);
  if (m === 'PUT' && mm) {
    const dm = RE_DOC.exec(mm[1]);
    if (!data.chars.some((x) => x.id === dm[1])) return send(res, 404, { error: 'not_found' });
    const j = await readJson(req, 64 * 1024);
    const days = {}, notes = {};
    Object.keys(j.days || {}).forEach((k) => { if (/^(0[1-9]|[12]\d|3[01])$/.test(k) && STATUSES.indexOf(j.days[k]) >= 0) days[k] = j.days[k]; });
    Object.keys(j.notes || {}).forEach((k) => { const t = str(j.notes[k], 400); if (/^(0[1-9]|[12]\d|3[01])$/.test(k) && t) notes[k] = t; });
    if (Object.keys(days).length || Object.keys(notes).length) data.queue[mm[1]] = { days, notes };
    else delete data.queue[mm[1]];
    save();
    return send(res, 200, { ok: true });
  }

  if (m === 'PUT' && p === '/api/settings') {
    const j = await readJson(req);
    const s = data.settings;
    if ('notice' in j) s.notice = str(j.notice, 300);
    if ('contact' in j) {
      const links = (j.contact && Array.isArray(j.contact.links) ? j.contact.links : []).slice(0, 12)
        .map((l) => ({ label: str(l && l.label, 40) || 'ลิงก์', value: str(l && l.value, 300) })).filter((l) => l.value);
      s.contact = { links };
    }
    if ('bg' in j) {
      const old = s.bg;
      s.bg = typeof j.bg === 'string' && RE_IMG.test(j.bg) && fs.existsSync(path.join(UPLOADS, j.bg)) ? j.bg : null;
      if (old && old !== s.bg) removeFile(old);
    }
    if ('music' in j) {
      const old = s.music && s.music.file;
      const mu = j.music;
      s.music = mu && typeof mu.file === 'string' && RE_AUDIO.test(mu.file) && fs.existsSync(path.join(UPLOADS, mu.file))
        ? { file: mu.file, name: str(mu.name, 80) || 'เพลงประกอบ' } : null;
      if (old && (!s.music || old !== s.music.file)) removeFile(old);
    }
    save();
    return send(res, 200, { ok: true });
  }

  if (m === 'POST' && p === '/api/upload') {
    const type = url.searchParams.get('type');
    const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    const table = type === 'audio' ? AUDIO_TYPES : type === 'image' ? IMG_TYPES : null;
    if (!table || !table[ct]) return send(res, 415, { error: 'unsupported_type' });
    const buf = await readBody(req, type === 'audio' ? 15 * 1024 * 1024 : 8 * 1024 * 1024);
    if (!buf.length) return send(res, 400, { error: 'empty' });
    const ext = table[ct];
    if (type === 'image' && !sniffImage(buf, ext)) return send(res, 415, { error: 'bad_image' });
    const file = crypto.randomBytes(12).toString('hex') + '.' + ext;
    await fs.promises.writeFile(path.join(UPLOADS, file), buf);
    return send(res, 200, { ok: true, file });
  }

  return send(res, 404, { error: 'not_found' });
}

/* ---------- static ---------- */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://googleapis.com; font-src https://gstatic.com; img-src 'self' data: blob: https:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'";

function serveFile(req, res, file, extra) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    const ext = path.extname(file).toLowerCase();
    const headers = Object.assign({
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff'
    }, extra || {});
    let start = 0, end = st.size - 1, code = 200;
    const rg = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
    if (rg && (rg[1] || rg[2])) {
      if (rg[1]) { start = Number(rg[1]); if (rg[2]) end = Math.min(Number(rg[2]), end); }
      else { start = Math.max(0, st.size - Number(rg[2])); }
      if (start > end || start >= st.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + st.size }); return res.end(); }
      code = 206; headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + st.size;
    }
    headers['Content-Length'] = end - start + 1;
    res.writeHead(code, headers);
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file, { start, end }).pipe(res);
  });
}
function within(dir, rel) {
  const full = path.normalize(path.join(dir, rel));
  return full.startsWith(dir + path.sep) ? full : null;
}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { res.writeHead(400); return res.end(); }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end(); }

  if (rel.startsWith('/api/')) {
    api(req, res, url).catch((err) => {
      if (res.headersSent) return;
      send(res, err.status || 500, { error: err.message || 'server_error' });
      if (!err.status) console.error(err);
    });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }

  if (rel.startsWith('/uploads/')) {
    const f = within(UPLOADS, rel.slice('/uploads/'.length));
    if (!f) { res.writeHead(404); return res.end(); }
    return serveFile(req, res, f, { 'Cache-Control': 'public, max-age=31536000, immutable' });
  }
  if (rel === '/') rel = '/index.html';
  if (rel === '/admin' || rel === '/admin/') rel = '/admin.html';
  const f = within(PUBLIC, rel.slice(1));
  if (!f) { res.writeHead(404); return res.end(); }
  serveFile(req, res, f, { 'Cache-Control': 'no-cache', 'Content-Security-Policy': CSP, 'X-Robots-Tag': rel === '/admin.html' ? 'noindex, nofollow' : 'all' });
});

server.listen(PORT, HOST, () => console.log('Yuzang Shop พร้อมใช้งานที่ http://localhost:' + PORT));
