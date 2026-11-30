(function () {
  'use strict';
    var GAS_URL = "https://script.google.com/macros/s/AKfycby-hU2d62kG1kGOECYPkDoHiEj_dDkVzpcYjg_Bye3KG_kX6NQcglmGHufoxBfc72ld/exec";

  var MONTHS = ["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"];
  var MS = ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."];
  var DOW = ["อา","จ","อ","พ","พฤ","ศ","ส"];
  var ST = {
    busy: { label: "ติดคิว", short: "ติดคิว", cls: "busy" },
    wait: { label: "ส่งของ คืนของ", short: "ส่ง/คืน", cls: "wait" },
    wash: { label: "ซักผ้า", short: "ซักผ้า", cls: "wash" },
    off: { label: "หยุดไม่ส่งของ ไม่รับคิว", short: "หยุด", cls: "off" }
  };
  var ORDER = ["busy", "wait", "wash", "off"];
  var KIND = { char: "ตัวละคร", prop: "พร๊อบเสริม" };
  var PRESETS = ["Facebook", "LINE", "Instagram", "TikTok", "เบอร์โทร", "อื่น ๆ"];
  var ICONS = {
    busy: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
    wait: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M5 8h13l-3.5-3.5M19 16H6l3.5 3.5"/></svg>',
    wash: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12 2.5S5 10.2 5 15a7 7 0 0014 0c0-4.8-7-12.5-7-12.5z"/></svg>',
    off: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>',
    open: '<svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path fill="currentColor" d="M12 1.5l2.6 7.4 7.9.3-6.2 4.8 2.2 7.6L12 17l-6.5 4.6 2.2-7.6L1.5 9.2l7.9-.3z"/></svg>'
  };

  var app = document.getElementById("app"), bgEl = document.getElementById("bgimg"), playerEl = document.getElementById("player");
  if (playerEl) playerEl.hidden = true;
  var noticeEl = document.getElementById("notice"), dockEl = document.getElementById("dock"), modalEl = document.getElementById("modal");

  var ADMIN = document.body.getAttribute("data-admin") === "1" || /admin\.html$/i.test(location.pathname);
  var AUTH_KEY = "yuzang_admin_auth";
  function getSavedAuth() { try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { return null; } }
  function setSavedAuth(u, p) { try { localStorage.setItem(AUTH_KEY, JSON.stringify({ user: u, pass: p })); } catch (e) {} }
  function clearSavedAuth() { try { localStorage.removeItem(AUTH_KEY); } catch (e) {} }

  var canEdit = false;
  var now = new Date();
  var state = {
    chars: [], queue: {}, albums: {}, loaded: false, timedOut: false, sel: null, y: now.getFullYear(), m: now.getMonth(),
    editMode: false, brush: "busy", form: null, saving: false, saveMsg: "", pick: null, tab: "char",
    bgUrl: null, setMsg: "", busy: false, notice: "", contact: { links: [] }, user: null,
    albumNameInput: "", zoomImg: null,
    modal: null, mEdit: null, mMsg: "", lg: { err: "", busy: false, changing: false }
  };
  var dirty = {};
  var painting = false, touchedDoc = null;

    function gasPost(payload) {
    var auth = getSavedAuth() || {};
    var body = Object.assign({ user: auth.user || "", pass: auth.pass || "" }, payload);
    return fetch(GAS_URL, {
      method: "POST",
      redirect: "follow",
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) {
        if (j.error === "unauthorized" && canEdit) {
          clearSavedAuth(); canEdit = false; state.editMode = false; state.user = null;
          if (canRender()) render();
        }
        var e = new Error(j.error || "error"); e.code = j.error; throw e;
      }
      return j;
    });
  }


  function persistAllState() {
    return gasPost({
      action: "saveState",
      state: {
        chars: state.chars,
        queue: state.queue,
        albums: state.albums,
        settings: { notice: state.notice, bg: state.bgUrl, contact: state.contact }
      }
    });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var res = String(reader.result || "");
        var idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function uploadToDrive(blob, mime, folderName, fileName, addToAlbum) {
    return blobToBase64(blob).then(function (b64) {
      return gasPost({
        action: "uploadImage",
        base64: b64,
        mimeType: mime || "image/jpeg",
        folderName: folderName,
        fileName: fileName || ("img_" + Date.now() + ".jpg"),
        addToAlbum: !!addToAlbum
      });
    });
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function stat(days, k) { var v = days[k]; return v && v !== "free" && ST[v] ? v : null; }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function docId(cid, y, m) { return cid + "__" + y + "-" + pad(m + 1); }
  function qdoc(cid, y, m) { return state.queue[docId(cid, y, m)] || { days: {}, notes: {} }; }
  function charById(id) { return state.chars.filter(function (c) { return c.id === id; })[0]; }
  function be(y) { return y + 543; }
  function isCurMonth() { return state.y === now.getFullYear() && state.m === now.getMonth(); }
  function editing() { return canEdit && state.editMode; }
  function imgSrcOf(c) {
    if (c.imageUrl) return c.imageUrl;
    if (c.imageId) return "https://googleusercontent.com" + c.imageId;
    return null;
  }
  function avatar(c) {
    var src = imgSrcOf(c);
    if (src) return '<div class="avatar"><img src="' + esc(src) + '" alt="" loading="lazy"></div>';
    return '<div class="avatar" aria-hidden="true">' + esc((c.name || "?").trim().charAt(0)) + "</div>";
  }
  function todayStatus(cid) { return stat(qdoc(cid, now.getFullYear(), now.getMonth()).days, pad(now.getDate())); }
  function pill(s) { return s ? '<span class="pill ' + ST[s].cls + '">' + ST[s].label + "</span>" : '<span class="pill open">ว่าง ลงคิวได้</span>'; }
  function typing() { var a = document.activeElement; return !!(a && (a.id === "note-in" || a.id === "notice-in" || a.id === "album-name-in")); }
  function canRender() { return !painting && !state.form && !typing() && !state.busy; }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ""; }
  function albumPhotosFor(name) {
    var key = (name || "").trim();
    if (!key) return [];
    if (state.albums[key]) return state.albums[key];
    var found = [];
    Object.keys(state.albums).forEach(function (k) {
      if (k.toLowerCase() === key.toLowerCase()) found = state.albums[k];
    });
    return found;
  }

  function render() {
    if (ADMIN && !state.loaded) { app.innerHTML = '<p class="note">' + (state.timedOut ? "เชื่อมต่อ Google Drive ไม่ได้ ลองรีเฟรชอีกครั้ง" : "กำลังโหลดข้อมูลจาก Google Drive…") + "</p>"; dockEl.hidden = true; return; }
    if (ADMIN && !canEdit) { app.innerHTML = loginView(); dockEl.hidden = true; return; }
    var det = !!(state.sel && charById(state.sel));
    if (det) state.tab = charById(state.sel).kind;
    if (state.sel && state.loaded && !det) state.sel = null;
    app.innerHTML = det ? detailView() : listView();
    dockEl.hidden = det;
  }

  function loginView() {
    var lg = state.lg || {};
    return '<div class="login-card"><div><h1>หลังบ้าน <span class="shop">Yuzang Shop</span></h1><p class="sub">เข้าสู่ระบบเพื่อจัดการตัวละคร พร๊อบเสริม คิว อัลบั้มรูป และหมายเหตุ</p></div>' +
      '<form id="login-form" class="panel">' +
      '<label for="l-user">ชื่อผู้ใช้<input type="text" id="l-user" maxlength="40" autocomplete="username" required value="' + esc(lg.user || "") + '"></label>' +
      '<label for="l-pass">รหัสผ่าน<input type="password" id="l-pass" maxlength="100" autocomplete="current-password" required></label>' +
      '<div class="row"><button class="btn primary" type="submit"' + (lg.busy ? " disabled" : "") + ">" + (lg.busy ? "กำลังตรวจสอบ…" : "เข้าสู่ระบบ") + "</button></div>" +
      (lg.err ? '<p class="note" style="color:var(--busy-fg)" role="alert">' + esc(lg.err) + "</p>" : "") + "</form>" +
      '<p style="text-align:center;margin:0"><a class="linkbtn" href="./index.html">← กลับไปหน้าร้าน</a></p></div>';
  }

  function listView() {
    var h = '<div class="top"><div><h1>' + (ADMIN ? "หลังบ้าน" : "เช็คคิวเช่าร้าน") + ' <span class="shop">Yuzang Shop</span></h1><p class="sub">' + (ADMIN ? "เพิ่ม แก้ไข ลบตัวละครและพร๊อบเสริม ลงคิว อัปโหลดภาพประกอบแยกโฟลเดอร์ Drive และหมายเหตุ" : "เลือกตัวละครหรือพร๊อบเสริมเพื่อดูรายละเอียดชุด ราคา และปฏิทินคิว") + "</p></div>";
    if (ADMIN) h += '<div class="row"><a class="btn" href="./index.html">ไปหน้าร้าน</a><button class="btn" data-act="open-login">บัญชี / ออกจากระบบ</button></div>';
    h += "</div>";
    if (editing()) h += settingsView();
    h += '<div class="tabs" role="tablist" aria-label="ประเภท">' + ["char", "prop"].map(function (k) {
      var n = state.chars.filter(function (c) { return c.kind === k; }).length;
      return '<button role="tab" class="tab" data-act="tab" data-k="' + k + '" aria-selected="' + (state.tab === k) + '">' + KIND[k] + ' <span class="cnt">' + n + "</span></button>";
    }).join("") + "</div>";
    if (state.form) h += formView();
    var items = state.chars.filter(function (c) { return c.kind === state.tab; });
        if (!state.loaded) {
      h += '<p class="note">' + (state.timedOut ? "เชื่อมต่อข้อมูลไม่ได้ ลองรีเฟรชอีกครั้ง" : "กำลังโหลดรายการ…") + "</p>";
    } else if (!items.length && !editing()) {
      h += '<div class="empty"><strong>ยังไม่มี' + KIND[state.tab] + 'ให้เลือก</strong><br>' + (canEdit ? "กด “+ เพิ่มรายการ” เพื่อเริ่มต้น" : "ร้านยังไม่ได้เพิ่มรายการ กลับมาดูใหม่ภายหลัง") + "</div>";
    } else {
      h += '<div class="grid">';
      items.forEach(function (c) {
        var photos = albumPhotosFor(c.name);
        h += '<div class="char"><button class="open-btn" data-act="open" data-id="' + esc(c.id) + '" aria-label="ดูคิวและรายละเอียดของ ' + esc(c.name) + '">' +
          avatar(c) + '<span class="name">' + esc(c.name) + "</span>" + pill(todayStatus(c.id)) +
          (photos.length ? '<span class="note" style="font-size:11px;color:var(--accent)">✦ มีภาพรายละเอียด ' + photos.length + ' รูป</span>' : "") +
          "</button>";
        if (editing()) h += '<button class="btn edit-char" data-act="edit-char" data-id="' + esc(c.id) + '">แก้ไข</button>';
        h += "</div>";
      });
      if (editing()) h += '<button class="char add-card" data-act="new-char"><span style="font-size:2rem;line-height:1">+</span>เพิ่ม' + KIND[state.tab] + "</button>";
      h += "</div>";
      if (items.length) h += '<p class="note" style="margin-top:14px">สถานะใต้ชื่อคือของวันนี้ (' + now.getDate() + " " + MS[now.getMonth()] + ")</p>";
    }
    if (!ADMIN) h += '<p style="text-align:center;margin:22px 0 0"><a class="linkbtn" href="./admin.html">เข้าสู่ระบบหลังบ้าน</a></p>';
    return h;
  }

  function settingsView() {
    var albumKeys = Object.keys(state.albums || {}).filter(function (k) { return (state.albums[k] || []).length > 0; });
    var h = '<div class="panel"><h2>ตั้งค่าหน้าเว็บ & อัลบั้มภาพประกอบ (Google Drive)</h2>';
    h += '<div class="row"><button class="btn" data-act="edit-contact">แก้ไขช่องทางติดต่อร้าน</button></div>';
    h += '<label for="bg-in">ภาพพื้นหลัง (เว้นว่างเพื่อใช้พื้นหลังลูกโลกอวกาศ)<input type="file" id="bg-in" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
    if (state.bgUrl) h += '<div class="row"><button class="btn danger" data-act="del-bg">ลบภาพพื้นหลัง</button></div>';
    h += '<div style="border-top:1px solid var(--line);padding-top:12px;display:grid;gap:8px">';
    h += '<strong>อัปโหลดภาพประกอบรายละเอียดชุด & ราคา (เก็บแยกโฟลเดอร์ใน Google Drive)</strong>';
    h += '<label for="album-name-in">ชื่อตัวละคร / ชื่อโฟลเดอร์อัลบั้ม (ตั้งให้ตรงกับชื่อตัวละครหน้าร้าน)<input type="text" id="album-name-in" list="char-name-list" maxlength="60" placeholder="พิมพ์ชื่อตัวละคร เช่น Furina, Raiden..." value="' + esc(state.albumNameInput) + '"></label>';
    h += '<datalist id="char-name-list">' + state.chars.map(function (c) { return '<option value="' + esc(c.name) + '">'; }).join("") + '</datalist>';
    h += '<label for="album-files-in">เลือกภาพประกอบ (เลือกได้หลายรูปพร้อมกัน)<input type="file" id="album-files-in" accept="image/png,image/jpeg,image/webp,image/gif" multiple></label>';
    if (albumKeys.length) {
      h += '<div style="display:grid;gap:6px;margin-top:4px"><span class="note">โฟลเดอร์อัลบั้มที่มีในระบบตอนนี้:</span>';
      albumKeys.forEach(function (k) {
        var list = state.albums[k] || [];
        h += '<div class="row" style="justify-content:space-between;background:var(--bg);padding:6px 10px;border-radius:8px;border:1px solid var(--line)">' +
          '<span>📁 <strong>' + esc(k) + '</strong> (' + list.length + ' รูป)</span>' +
          '<div class="row"><button class="btn" type="button" style="min-height:32px;padding:4px 10px;font-size:13px" data-act="view-album" data-name="' + esc(k) + '">ดู/ลบรูป</button>' +
          '<button class="btn" type="button" style="min-height:32px;padding:4px 10px;font-size:13px" data-act="pick-album-name" data-name="' + esc(k) + '">+ เพิ่มรูป</button></div></div>';
      });
      h += '</div>';
    }
    h += '</div>';
    h += '<label for="notice-in" style="border-top:1px solid var(--line);padding-top:12px">หมายเหตุแถบด้านบนสุด (เว้นว่างเพื่อซ่อนแถบ)<textarea id="notice-in" maxlength="300" rows="2" style="font:inherit;padding:9px 12px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);width:100%">' + esc(state.notice) + '</textarea></label><div class="row"><button class="btn primary" data-act="save-notice">บันทึกหมายเหตุ</button></div>';
    h += '<p class="note" id="set-msg" role="status">' + esc(state.setMsg) + "</p></div>";
    return h;
  }

  function formView() {
    var f = state.form, ed = !!f.id;
    var h = '<form class="panel" id="char-form"><h2>' + (ed ? "แก้ไขรายการ" : "เพิ่มรายการ") + "</h2>" +
      '<fieldset class="kinds"><legend>ประเภท</legend>' + ["char", "prop"].map(function (k) {
        return '<label><input type="radio" name="f-kind" value="' + k + '"' + (f.kind === k ? " checked" : "") + "> " + KIND[k] + "</label>";
      }).join("") + "</fieldset>" +
      '<label for="f-name">ชื่อ<input type="text" id="f-name" maxlength="60" required value="' + esc(f.name) + '"></label>' +
      '<label for="f-img">รูปโปรไฟล์' + (ed && (f.imageUrl || f.imageId) ? " (เลือกไฟล์ใหม่เพื่อเปลี่ยน)" : "") + '<input type="file" id="f-img" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
    h += '<div class="row"><button class="btn primary" type="submit"' + (state.saving ? " disabled" : "") + ">" + (state.saving ? "กำลังบันทึก…" : "บันทึก") + '</button><button class="btn" type="button" data-act="cancel-form">ยกเลิก</button>';
    if (ed) h += '<button class="btn danger" type="button" data-act="del-char">ลบรายการนี้</button>';
    h += "</div>" + (f.err ? '<p class="note" style="color:var(--busy-fg)">' + esc(f.err) + "</p>" : "") + "</form>";
    return h;
  }

  function dimOf() { return new Date(state.y, state.m + 1, 0).getDate(); }
  function blockOf(days, k) {
    var s = stat(days, k); if (!s) return null;
    var d = parseInt(k, 10), a = d, b = d, dim = dimOf();
    while (a > 1 && stat(days, pad(a - 1)) === s) a--;
    while (b < dim && stat(days, pad(b + 1)) === s) b++;
    return { s: s, a: a, b: b };
  }
  function blocksOf(q) { var out = [], d = 1, dim = dimOf(); while (d <= dim) { var b = blockOf(q.days, pad(d)); if (b) { out.push(b); d = b.b + 1; } else d++; } return out; }
  function rangeText(b) { return b.a === b.b ? b.a + " " + MS[state.m] : b.a + "–" + b.b + " " + MS[state.m]; }
  function ymd(y, m, d) { var t = new Date(y, m, d); return t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate()); }
  function gcalUrl(c, q, b) {
    var det = [];
    for (var d = b.a; d <= b.b; d++) { var n = q.notes[pad(d)]; if (n) det.push(d + " " + MS[state.m] + ": " + n); }
    det.push("Yuzang Shop");
    return "https://google.com" + encodeURIComponent(c.name + " · " + ST[b.s].label) +
      "&dates=" + ymd(state.y, state.m, b.a) + "/" + ymd(state.y, state.m, b.b + 1) + "&details=" + encodeURIComponent(det.join("\n"));
  }
  function gcalHtml() {
    var c = charById(state.sel); if (!c) return "";
    var q = qdoc(c.id, state.y, state.m), bl = blocksOf(q);
    if (!bl.length) return '<p class="note">เดือนนี้ยังไม่มีคิวที่จะส่งไปปฏิทิน</p>';
    return '<ul class="gl">' + bl.map(function (b) {
      return '<li><span class="pill ' + ST[b.s].cls + '">' + ST[b.s].label + "</span> " + esc(rangeText(b)) +
        ' <a class="btn" href="' + esc(gcalUrl(c, q, b)) + '" target="_blank" rel="noopener">เพิ่มลง Google Calendar</a></li>';
    }).join("") + "</ul>";
  }
  function dayCard() {
    var k = state.pick;
    if (!k) return '<p class="note">แตะที่วันที่ในปฏิทินเพื่อดูรายละเอียดของวันนั้น</p>';
    var q = qdoc(state.sel, state.y, state.m), d = parseInt(k, 10), s = stat(q.days, k), note = q.notes[k] || "";
    var isT = isCurMonth() && d === now.getDate(), blk = blockOf(q.days, k);
    var h = '<div class="dc-head"><strong>' + (isT ? "วันนี้ " : "") + d + " " + MONTHS[state.m] + "</strong>" + pill(s) + "</div>";
    if (blk && blk.b > blk.a) h += '<p class="note">คิวต่อเนื่อง <strong>' + esc(rangeText(blk)) + " (" + (blk.b - blk.a + 1) + " วัน)</strong> นับเป็นคิวเดียวกัน</p>";
    if (editing()) {
      h += '<label for="note-in">' + (isT ? "วันนี้ติดอะไรบ้าง" : "ติดอะไรบ้าง") + '<textarea id="note-in" maxlength="400" placeholder="เช่น ลูกค้า A รับของ 14:00 / ซักชุด B">' + esc(note) + '</textarea></label>' +
        '<div class="row"><button class="btn primary" data-act="save-note">บันทึกรายละเอียด</button></div>';
    } else {
      h += note ? '<p class="dc-note">' + esc(note) + "</p>" : '<p class="note">' + (isT ? "วันนี้ยังไม่มีรายละเอียดเพิ่มเติม" : "ไม่มีรายละเอียดของวันนี้") + "</p>";
    }
    if (isCurMonth()) {
      var nf = null;
      for (var x = now.getDate(); x <= dimOf(); x++) { if (!stat(q.days, pad(x))) { nf = x; break; } }
      h += '<p class="note">' + (nf ? "วันว่างถัดไปในเดือนนี้: <strong>" + nf + " " + MS[state.m] + "</strong>" : "เดือนนี้ไม่มีวันว่างแล้ว") + "</p>";
    }
    return h;
  }
  function paintDayCard() {
    var el = document.getElementById("daycard"); if (el) el.innerHTML = dayCard();
    var g = document.getElementById("gcal-body"); if (g) g.innerHTML = gcalHtml();
  }
  function cellInfo(q, dd) {
    var k = pad(dd), s = stat(q.days, k), y = state.y, m = state.m, dw = new Date(y, m, dd).getDay(), dim = dimOf(), c = "day", jl = false;
    if (s) {
      c += " " + ST[s].cls;
      if (dw !== 0 && dd > 1 && stat(q.days, pad(dd - 1)) === s) { c += " join-l"; jl = true; }
      if (dw !== 6 && dd < dim && stat(q.days, pad(dd + 1)) === s) c += " join-r";
    } else c += " open";
    if (isCurMonth() && dd === now.getDate()) c += " today-cell";
    if (q.notes[k]) c += " has-note";
    if (state.pick === k) c += " picked";
    return { cls: c, t: s && !jl ? ST[s].short : "", ic: s ? (jl ? "" : s) : "open", aria: dd + " " + MONTHS[m] + " " + (s ? ST[s].label : "ว่าง ลงคิวได้") };
  }
  function refreshCells() {
    var q = qdoc(state.sel, state.y, state.m), els = app.querySelectorAll(".day[data-d]");
    for (var i = 0; i < els.length; i++) {
      var info = cellInfo(q, parseInt(els[i].dataset.d, 10));
      els[i].className = info.cls; els[i].querySelector(".t").textContent = info.t; els[i].querySelector(".ic").innerHTML = info.ic ? ICONS[info.ic] : ""; els[i].setAttribute("aria-label", info.aria);
    }
  }

function detailView() {
    var c = charById(state.sel), y = state.y, m = state.m, q = qdoc(c.id, y, m);
    var photos = albumPhotosFor(c.name);
    var h = '<button class="btn back" data-act="back">← ' + KIND[c.kind] + 'ทั้งหมด</button>';
    h += '<div class="head" style="justify-content:space-between;flex-wrap:wrap"><div style="display:flex;align-items:center;gap:14px">' + avatar(c) + "<div><h1>" + esc(c.name) + '</h1><p class="sub">ปฏิทินคิวเช่า · Yuzang Shop</p></div></div>';
    if (photos.length || editing()) {
      h += '<button class="btn primary" data-act="view-album" data-name="' + esc(c.name) + '">✦ รายละเอียดชุด & ราคา (' + photos.length + ' รูป)</button>';
    }
    h += '</div>';

    h += '<div class="cal' + (editing() ? " editing" : "") + '"><div class="cal-nav"><button class="btn" data-act="prev" aria-label="เดือนก่อนหน้า">‹</button>' +
      "<h2>" + MONTHS[m] + " " + be(y) + '</h2><button class="btn" data-act="next" aria-label="เดือนถัดไป">›</button></div>';
    h += '<div class="dow">' + DOW.map(function (d) { return "<div>" + d + "</div>"; }).join("") + "</div>";
    var first = new Date(y, m, 1).getDay(), dim = dimOf();
    h += '<div class="days" id="days">';
    for (var i = 0; i < first; i++) h += '<div class="day blank"></div>';
    for (var dd = 1; dd <= dim; dd++) {
      var info = cellInfo(q, dd);
      h += '<div class="' + info.cls + '" data-d="' + pad(dd) + '" role="button" tabindex="0" aria-label="' + info.aria + '">' +
        '<span class="ic">' + (info.ic ? ICONS[info.ic] : "") + '</span><span class="n">' + dd + '</span><span class="t">' + info.t + "</span></div>";
    }
    h += "</div>";
    h += '<div class="legend">' + ORDER.map(function (k2) { return '<span class="lg ' + k2 + '">' + ICONS[k2] + ST[k2].label + "</span>"; }).join("") + '<span class="lg free">' + ICONS.open + "ว่าง (ลงคิวได้)</span></div>" +
      '<p class="note" style="margin-top:8px">ติดคิวหลายวันติดกันจะเป็นแถบยาวและนับเป็นคิวเดียวกัน</p></div>';
    h += '<div class="daycard" id="daycard">' + dayCard() + "</div>";
    h += '<details class="daycard"><summary>ส่งคิวเดือนนี้ไปที่ Google Calendar</summary><div id="gcal-body">' + gcalHtml() + '</div><p class="note">กดแล้วจะเปิด Google Calendar พร้อมกรอกข้อมูลให้ ต้องกดบันทึกเอง ปฏิทินกูเกิลจะไม่อัปเดตตามเองเมื่อคิวในหน้านี้เปลี่ยน</p></details>';
    if (canEdit) {
      h += '<div style="margin-top:14px"><span class="saved" role="status">' + esc(state.saveMsg) + "</span></div>";
      if (state.editMode) {
        h += '<div class="brush"><p>วันที่ไม่ได้ระบายสีถือว่าว่างและลงคิวได้ เลือกสถานะแล้วกดหรือลากนิ้วบนวันที่เพื่อระบาย ลากยาวหลายวันจะเป็นคิวเดียวกัน แตะวันเดียวเพื่อเลือกวันและเขียนรายละเอียด</p>';
        ORDER.forEach(function (k3) { h += '<button class="btn ' + k3 + '" data-act="brush" data-k="' + k3 + '" aria-pressed="' + (state.brush === k3) + '">' + ICONS[k3] + ST[k3].label + "</button>"; });
        h += '<button class="btn" data-act="brush" data-k="clear" aria-pressed="' + (state.brush === "clear") + '">ว่าง (ลบสถานะ)</button></div>';
      }
    }
    return h;
  }

  function defaultPick() { return isCurMonth() ? pad(now.getDate()) : null; }
  function go(id) {
    var ci = id && charById(id); if (ci) state.tab = ci.kind;
    state.sel = id; state.form = null; state.y = now.getFullYear(); state.m = now.getMonth(); state.pick = defaultPick();
    try { location.hash = id || ""; } catch (e) {} render(); window.scrollTo(0, 0);
  }
  function shift(n) { var d = new Date(state.y, state.m + n, 1); state.y = d.getFullYear(); state.m = d.getMonth(); state.pick = defaultPick(); render(); }
  function setPick(k) { state.pick = k; refreshCells(); paintDayCard(); }

  app.addEventListener("click", function (e) {
    var t = e.target.closest("[data-act]");
    if (!t) {
      var cell = e.target.closest(".day[data-d]");
      if (cell && !editing()) setPick(cell.dataset.d);
      return;
    }
    var a = t.dataset.act;
    if (a === "open") go(t.dataset.id);
    else if (a === "back") go(null);
    else if (a === "prev") shift(-1);
    else if (a === "next") shift(1);
    else if (a === "brush") { state.brush = t.dataset.k; render(); }
    else if (a === "tab") { state.tab = t.dataset.k; state.form = null; render(); }
    else if (a === "new-char") { state.form = { id: null, name: "", imageUrl: null, kind: state.tab }; render(); }
    else if (a === "edit-char") { var c = charById(t.dataset.id); state.form = { id: c.id, name: c.name, imageUrl: imgSrcOf(c), kind: c.kind }; render(); }
    else if (a === "cancel-form") { state.form = null; render(); }
    else if (a === "del-char") deleteChar();
    else if (a === "save-note") saveNote();
    else if (a === "del-bg") removeBg();
    else if (a === "save-notice") saveNotice();
    else if (a === "edit-contact") { openModal("contact"); state.mEdit = { links: state.contact.links.map(function (l) { return { label: l.label, value: l.value }; }) }; renderModal(); }
    else if (a === "open-login") { state.lg = { err: "", busy: false, changing: false }; openModal("login"); }
    else if (a === "view-album") { state.zoomImg = null; state.mEdit = { albumName: t.dataset.name }; openModal("album"); }
    else if (a === "pick-album-name") {
      state.albumNameInput = t.dataset.name;
      var inp = document.getElementById("album-name-in");
      if (inp) { inp.value = t.dataset.name; inp.focus(); }
      var fi = document.getElementById("album-files-in");
      if (fi) fi.click();
    }
  });
  app.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("day") && e.target.dataset.d) { e.preventDefault(); setPick(e.target.dataset.d); }
  });

  function paint(el) {
    if (!el || !el.dataset || !el.dataset.d) return;
    var id = docId(state.sel, state.y, state.m), cur = state.queue[id] || { days: {}, notes: {} };
    var days = Object.assign({}, cur.days || {}), k = el.dataset.d;
    if (state.brush === "clear") { if (!days[k]) return; delete days[k]; }
    else { if (days[k] === state.brush) return; days[k] = state.brush; }
    state.queue[id] = { days: days, notes: cur.notes || {} };
    dirty[id] = true; touchedDoc = id;
    refreshCells();
  }
  app.addEventListener("pointerdown", function (e) {
    if (!editing()) return;
    var el = e.target.closest(".day[data-d]"); if (!el) return;
    painting = true; e.preventDefault();
    paint(el); setPick(el.dataset.d);
  });
  app.addEventListener("pointermove", function (e) {
    if (!painting) return;
    var under = document.elementFromPoint(e.clientX, e.clientY);
    paint(under && under.closest(".day[data-d]"));
  });
  function endPaint() {
    if (!painting) return; painting = false;
    if (touchedDoc) { var id = touchedDoc; touchedDoc = null; saveDoc(id); paintDayCard(); }
  }
  window.addEventListener("pointerup", endPaint);
  window.addEventListener("pointercancel", endPaint);

  var saveChain = Promise.resolve();
  function setSaved(msg) { state.saveMsg = msg; var s = app.querySelector(".saved"); if (s) s.textContent = msg; }
  function saveDoc(id) {
    setSaved("กำลังบันทึกขึ้น Google Drive…");
    saveChain = saveChain.then(function () {
      var q = state.queue[id] || { days: {}, notes: {} };
      if (!Object.keys(q.days || {}).length && !Object.keys(q.notes || {}).length) delete state.queue[id];
      return persistAllState().then(function () { delete dirty[id]; setSaved("บันทึกขึ้น Google Drive แล้ว ✓"); });
    }).catch(function (err) { setSaved(err.code === "unauthorized" ? "หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่" : "บันทึกไม่สำเร็จ ลองอีกครั้ง"); });
    return saveChain;
  }
  function saveNote() {
    var ta = document.getElementById("note-in"); if (!ta || !state.pick) return;
    var id = docId(state.sel, state.y, state.m), cur = state.queue[id] || { days: {}, notes: {} }, k = state.pick;
    var notes = Object.assign({}, cur.notes || {}), v = ta.value.trim();
    if ((notes[k] || "") === v) return;
    if (v) notes[k] = v; else delete notes[k];
    state.queue[id] = { days: cur.days || {}, notes: notes }; dirty[id] = true;
    refreshCells();
    saveDoc(id);
  }
  app.addEventListener("input", function (e) {
    if (e.target.id === "album-name-in") state.albumNameInput = e.target.value;
  });
  app.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "note-in") saveNote();
    else if (t.id === "bg-in" && t.files[0]) uploadBg(t.files[0]);
    else if (t.id === "album-files-in" && t.files.length) uploadAlbumPhotos(t.files, t);
  });

  function uploadAlbumPhotos(fileList, inputEl) {
    var folderName = (val("album-name-in") || state.albumNameInput || "").trim();
    if (!folderName) {
      setMsgLine("⚠️ กรุณากรอกชื่อตัวละคร / ชื่อโฟลเดอร์ก่อนเลือกรูปภาพครับ");
      inputEl.value = "";
      var inp = document.getElementById("album-name-in");
      if (inp) inp.focus();
      return;
    }
    var files = Array.prototype.slice.call(fileList);
    state.busy = true;
    var idx = 0;
    function next() {
      if (idx >= files.length) {
        state.busy = false;
        inputEl.value = "";
        setMsgLine("อัปโหลดครบ " + files.length + " รูปเข้าโฟลเดอร์ \"" + folderName + "\" ใน Google Drive เรียบร้อยแล้ว ✓");
        render();
        return;
      }
      var f = files[idx++];
      setMsgLine("กำลังอัปโหลดรูปที่ " + idx + "/" + files.length + " เข้าโฟลเดอร์ \"" + folderName + "\"…");
      shrink(f, 1400, false)
        .then(function (blob) { return uploadToDrive(blob, "image/jpeg", folderName, f.name.replace(/\.[^.]+$/, "") + ".jpg", true); })
        .then(function (res) {
          if (!state.albums[folderName]) state.albums[folderName] = [];
          state.albums[folderName].push({ id: res.fileId, url: res.url, name: f.name });
          next();
        })
                .catch(function (err) {
          state.busy = false;
          inputEl.value = "";
          setMsgLine("อัปโหลดรูปไม่สำเร็จ (" + (err && err.message || "error") + ")");
        });
    }
    next();
  }

  app.addEventListener("submit", function (e) {
    if (e.target.id === "login-form" && !state.modal) { e.preventDefault(); doLogin(); return; }
    if (e.target.id !== "char-form") return;
    e.preventDefault(); if (state.saving) return;
    var f = state.form, name = val("f-name").trim();
    if (!name) return;
    var fi = document.getElementById("f-img"), file = fi && fi.files.item(0);
    var kEl = document.querySelector('input[name="f-kind"]:checked'), kind = kEl ? kEl.value : "char";
    state.saving = true; f.name = name; f.kind = kind; f.err = ""; render();
    (file
      ? shrink(file, 480, true).then(function (blob) { return uploadToDrive(blob, "image/jpeg", "_รูปโปรไฟล์ร้าน", name + ".jpg", false).then(function (r) { return r.url; }); })
      : Promise.resolve(f.imageUrl))
      .then(function (imageUrl) {
        if (f.id) {
          var c = charById(f.id);
          if (c) { c.name = name; c.kind = kind; c.imageUrl = imageUrl || null; }
        } else {
          state.chars.push({ id: "c_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, kind: kind, imageUrl: imageUrl || null, order: Date.now() });
        }
        return persistAllState();
      })
      .then(function () { state.saving = false; state.form = null; state.tab = kind; render(); })
      .catch(function (err) { state.saving = false; f.err = "บันทึกไม่สำเร็จ (" + (err && err.message || "error") + ") ลองอีกครั้ง"; render(); });
  });
  function shrink(file, size, square) {
    return createImageBitmap(file).then(function (bmp) {
      var c = document.createElement("canvas"), sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
      if (square) { var side = Math.min(bmp.width, bmp.height); sx = (bmp.width - side) / 2; sy = (bmp.height - side) / 2; sw = sh = side; c.width = c.height = size; }
      else { var r = Math.min(1, size / Math.max(bmp.width, bmp.height)); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r); }
      c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error("blob_err")); }, "image/jpeg", 0.86); });
    });
  }
  function deleteChar() {
    var f = state.form; if (!f || !f.id) return;
    if (!f.confirm) { f.confirm = true; f.err = "กด “ลบรายการนี้” อีกครั้งเพื่อยืนยัน (ปฏิทินของรายการนี้จะหายไปด้วย)"; render(); return; }
    state.chars = state.chars.filter(function (x) { return x.id !== f.id; });
    Object.keys(state.queue).forEach(function (k) { if (k.indexOf(f.id + "__") === 0) delete state.queue[k]; });
    persistAllState().then(function () { state.form = null; render(); }).catch(function () { f.err = "ลบไม่สำเร็จ ลองอีกครั้ง"; render(); });
  }

  function applyBg() {
    bgEl.style.backgroundImage = state.bgUrl ? "linear-gradient(rgba(10,6,12,.70), rgba(10,6,12,.82)), url(" + state.bgUrl + ")" : "";
  }
  function setMsgLine(t) { state.setMsg = t; var el = document.getElementById("set-msg"); if (el) el.textContent = t; }
  function uploadBg(file) {
    state.busy = true; setMsgLine("กำลังอัปโหลดภาพพื้นหลังขึ้น Google Drive…");
    shrink(file, 1600, false)
      .then(function (b) { return uploadToDrive(b, "image/jpeg", "_พื้นหลังร้าน", "bg_" + Date.now() + ".jpg", false); })
      .then(function (r) { state.bgUrl = r.url; return persistAllState(); })
      .then(function () { state.busy = false; applyBg(); setMsgLine("เปลี่ยนภาพพื้นหลังแล้ว ✓"); render(); })
      .catch(function (err) { state.busy = false; setMsgLine("อัปโหลดไม่สำเร็จ (" + (err && err.message || "error") + ")"); });
  }
  function removeBg() {
    state.busy = true; state.bgUrl = null;
    persistAllState().then(function () { state.busy = false; applyBg(); setMsgLine("ลบภาพพื้นหลังแล้ว ✓"); render(); }).catch(function () { state.busy = false; setMsgLine("ลบไม่สำเร็จ"); });
  }
  function saveNotice() {
    var ta = document.getElementById("notice-in"); if (!ta) return;
    setMsgLine("กำลังบันทึกหมายเหตุ…");
    state.notice = ta.value.trim();
    persistAllState().then(function () { renderNotice(); setMsgLine("บันทึกหมายเหตุแล้ว ✓"); }).catch(function () { setMsgLine("บันทึกหมายเหตุไม่สำเร็จ"); });
  }
  function renderNotice() {
    var t = (state.notice || "").trim(); noticeEl.hidden = !t;
    noticeEl.innerHTML = t ? '<span class="nt">หมายเหตุ</span><span>' + esc(t) + "</span>" : "";
  }

  var MODALS = { contact: "คอนแทคร้าน", login: "หลังบ้าน", album: "รายละเอียดชุด & ราคา" };
  function linkHref(v) {
    v = (v || "").trim();
    if (/^https?:\/\//i.test(v)) return v;
    if (!/\s/.test(v) && /^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$))/i.test(v)) return "https://" + v;
    return null;
  }
  function lockScroll(on) { try { document.body.style.overflow = on ? "hidden" : ""; } catch (e) {} }
  function albumBody() {
    var name = (state.mEdit && state.mEdit.albumName) || "";
    var photos = albumPhotosFor(name);
    var h = '<p class="note" style="margin:0">อัลบั้ม: <strong>' + esc(name) + '</strong></p>';
    if (state.zoomImg) {
      h += '<div style="display:grid;gap:8px"><img src="' + esc(state.zoomImg) + '" alt="" style="width:100%;border-radius:10px;border:1px solid var(--accent)"><button class="btn" data-m-act="unzoom">← กลับไปดูรูปทั้งหมด</button></div>';
      return h;
    }
    if (!photos.length) {
      h += '<p class="note">ยังไม่มีภาพรายละเอียดชุดและราคาสำหรับรายการนี้</p>';
    } else {
      h += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px">';
      photos.forEach(function (p, i) {
        h += '<div style="display:grid;gap:6px;background:var(--bg);padding:6px;border-radius:10px;border:1px solid var(--line)">' +
          '<img src="' + esc(p.url) + '" alt="" loading="lazy" data-m-act="zoom" data-url="' + esc(p.url) + '" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:6px;cursor:zoom-in">' +
          '<button class="btn" style="min-height:32px;padding:4px 8px;font-size:12px" data-m-act="zoom" data-url="' + esc(p.url) + '">ขยายดูรูป</button>' +
          (canEdit ? '<button class="btn danger" style="min-height:32px;padding:4px 8px;font-size:12px" data-m-act="rm-photo" data-i="' + i + '">ลบรูปนี้</button>' : "") +
          '</div>';
      });
      h += '</div>';
    }
    return h;
  }

  function contactBody() {
    var c = state.contact, d = state.mEdit, h = "";
    if (d && d.links) {
      h += d.links.map(function (l, i) {
        return '<div class="crow"><input type="text" id="c-l' + i + '" value="' + esc(l.label) + '" maxlength="40" placeholder="ชื่อช่องทาง เช่น Facebook" aria-label="ชื่อช่องทาง"><input type="text" id="c-v' + i + '" value="' + esc(l.value) + '" maxlength="300" placeholder="ลิงก์ หรือ ID เช่น @yuzang" aria-label="ลิงก์หรือ ID"><button class="btn danger" data-m-act="rm-link" data-i="' + i + '">ลบ</button></div>';
      }).join("");
      h += '<div class="row"><span class="note">เพิ่ม:</span>' + PRESETS.map(function (p) { return '<button class="btn" data-m-act="add-link" data-p="' + (p === "อื่น ๆ" ? "" : esc(p)) + '">' + esc(p) + "</button>"; }).join("") + "</div>";
      h += '<div class="row"><button class="btn primary" data-m-act="save">บันทึก</button><button class="btn" data-m-act="cancel">ยกเลิก</button></div>';
    } else {
      if (!c.links.length) h += '<p class="note">ร้านยังไม่ได้เพิ่มช่องทางติดต่อ</p>';
      else h += '<ul class="cl">' + c.links.map(function (l) {
        var href = linkHref(l.value);
        return "<li><strong>" + esc(l.label) + "</strong>" + (href
          ? '<a class="btn" href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(l.value) + "</a>"
          : '<span class="cv">' + esc(l.value) + '</span><button class="btn" data-m-act="copy" data-v="' + esc(l.value) + '">คัดลอก</button>') + "</li>";
      }).join("") + "</ul>";
      if (canEdit) h += '<div class="row"><button class="btn" data-m-act="edit">แก้ไข</button></div>';
    }
    return h;
  }
  function loginBody() {
    var lg = state.lg || {}, h = "";
    if (canEdit && !lg.changing) {
      return '<p style="margin:0">เข้าสู่ระบบแล้วในชื่อ <strong>' + esc(state.user || "") + '</strong></p><div class="row"><button class="btn" data-m-act="change-cred">เปลี่ยนชื่อผู้ใช้หรือรหัสผ่าน</button><button class="btn danger" data-m-act="logout">ออกจากระบบ</button></div>' +
        (lg.ok ? '<p class="note" role="status">' + esc(lg.ok) + "</p>" : "");
    }
    if (canEdit) {
      h += '<form id="setup-form"><p class="note">ตั้งชื่อผู้ใช้และรหัสผ่านใหม่</p>' +
        '<label class="fl" for="l-user">ชื่อผู้ใช้<input type="text" id="l-user" maxlength="40" autocomplete="username" required value="' + esc(lg.user != null ? lg.user : (state.user || "")) + '"></label>' +
        '<label class="fl" for="l-pass">รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)<input type="password" id="l-pass" maxlength="100" autocomplete="new-password" required></label>' +
        '<label class="fl" for="l-pass2">ยืนยันรหัสผ่าน<input type="password" id="l-pass2" maxlength="100" autocomplete="new-password" required></label>' +
        '<div class="row"><button class="btn primary" type="submit"' + (lg.busy ? " disabled" : "") + '>' + (lg.busy ? "กำลังบันทึก…" : "บันทึก") + '</button><button class="btn" type="button" data-m-act="cancel-change">ยกเลิก</button></div></form>';
    } else {
      h += '<form id="login-form">' +
        '<label class="fl" for="l-user">ชื่อผู้ใช้<input type="text" id="l-user" maxlength="40" autocomplete="username" required value="' + esc(lg.user || "") + '"></label>' +
        '<label class="fl" for="l-pass">รหัสผ่าน<input type="password" id="l-pass" maxlength="100" autocomplete="current-password" required></label>' +
        '<div class="row"><button class="btn primary" type="submit"' + (lg.busy ? " disabled" : "") + '>' + (lg.busy ? "กำลังตรวจสอบ…" : "เข้าสู่ระบบ") + "</button></div></form>";
    }
    if (lg.err) h += '<p class="note" style="color:var(--busy-fg)" role="alert">' + esc(lg.err) + "</p>";
    return h;
  }
  function renderModal() {
    if (!state.modal) { modalEl.hidden = true; modalEl.innerHTML = ""; lockScroll(false); return; }
    modalEl.hidden = false; lockScroll(true);
    var body = state.modal === "login" ? loginBody() : state.modal === "album" ? albumBody() : contactBody();
    modalEl.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="m-title"><div class="sheet-head"><h2 id="m-title">' + MODALS[state.modal] + '</h2><button class="btn" data-m-act="close">ปิด</button></div>' +
      body + (state.mMsg ? '<p class="note" role="status">' + esc(state.mMsg) + "</p>" : "") + "</div>";
  }
  function openModal(k) { state.modal = k; if (k !== "album") state.mEdit = null; state.mMsg = ""; renderModal(); var b = modalEl.querySelector("input,[data-m-act=close]"); if (b) b.focus(); }
  function closeModal() { state.modal = null; state.mEdit = null; state.mMsg = ""; state.zoomImg = null; renderModal(); }
  function syncDraft() {
    var d = state.mEdit; if (!d || !d.links) return;
    d.links.forEach(function (l, i) { var a = document.getElementById("c-l" + i), b = document.getElementById("c-v" + i); if (a) l.label = a.value; if (b) l.value = b.value; });
  }
  function saveContact() {
    syncDraft(); var d = state.mEdit; if (!d) return;
    state.mMsg = "กำลังบันทึก…"; renderModal();
    var links = d.links.filter(function (l) { return (l.value || "").trim(); }).map(function (l) { return { label: ((l.label || "").trim() || "ลิงก์").slice(0, 40), value: l.value.trim().slice(0, 300) }; });
    state.contact = { links: links };
    persistAllState()
      .then(function () { state.mEdit = null; state.mMsg = "บันทึกแล้ว ✓"; renderModal(); })
      .catch(function () { state.mMsg = "บันทึกไม่สำเร็จ ลองอีกครั้ง"; renderModal(); });
  }
  function copyText(v) {
    var ok = function () { state.mMsg = "คัดลอกแล้ว"; renderModal(); }, fail = function () { state.mMsg = "คัดลอกไม่ได้ ลองกดค้างที่ข้อความเพื่อคัดลอกเอง"; renderModal(); };
    try { navigator.clipboard.writeText(v).then(ok, fail); } catch (e) { fail(); }
  }
  function lgErr(t) { state.lg.err = t; state.lg.busy = false; renderModal(); if (ADMIN && !canEdit) render(); }
    function doLogin() {
    if (state.lg.busy) return;
    var u = val("l-user").trim(), pw = val("l-pass");
    state.lg.user = u; state.lg.busy = true; state.lg.err = ""; if (ADMIN && !canEdit) render();
    fetch(GAS_URL, {
      method: "POST",
      redirect: "follow",
      body: JSON.stringify({ action: "login", user: u, pass: pw })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error || "bad_credentials");
      setSavedAuth(j.user || u, pw);
      state.lg.busy = false; canEdit = true; state.editMode = true; state.user = j.user || u;
      closeModal(); render();
    }).catch(function (err) {
      lgErr(err.message || "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
    });
  }

  function doSetup() {
    if (state.lg.busy) return;
    var u = val("l-user").trim(), pw = val("l-pass"), pw2 = val("l-pass2");
    state.lg.user = u;
    if (!u) return lgErr("กรอกชื่อผู้ใช้");
    if (pw.length < 6) return lgErr("รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร");
    if (pw !== pw2) return lgErr("รหัสผ่านสองช่องไม่ตรงกัน");
    state.lg.busy = true; renderModal();
    gasPost({ action: "changeAuth", newUser: u, newPass: pw }).then(function (j) {
      setSavedAuth(j.user || u, pw);
      state.user = j.user || u;
      state.lg = { err: "", busy: false, changing: false, ok: "เปลี่ยนชื่อผู้ใช้และรหัสผ่านแล้ว ✓" };
      renderModal();
    }).catch(function () { lgErr("บันทึกไม่สำเร็จ ลองอีกครั้ง"); });
  }
  function logout() {
    clearSavedAuth(); canEdit = false; state.editMode = false; state.user = null; closeModal(); render();
  }

  dockEl.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (b) openModal(b.dataset.m); });
  modalEl.addEventListener("click", function (e) {
    if (e.target === modalEl) { if (!state.mEdit || state.modal === "album") closeModal(); return; }
    var t = e.target.closest("[data-m-act]"); if (!t) return;
    var a = t.dataset.mAct;
    if (a === "close") closeModal();
    else if (a === "edit") { state.mMsg = ""; state.mEdit = { links: state.contact.links.map(function (l) { return { label: l.label, value: l.value }; }) }; renderModal(); }
    else if (a === "cancel") { state.mEdit = null; state.mMsg = ""; renderModal(); }
    else if (a === "save") saveContact();
        else if (a === "add-link") { syncDraft(); if (state.mEdit.links.length < 12) state.mEdit.links.push({ label: t.dataset.p || "", value: "" }); renderModal(); }
    else if (a === "rm-link") { syncDraft(); state.mEdit.links.splice(+t.dataset.i, 1); renderModal(); }
    else if (a === "copy") copyText(t.dataset.v);
    else if (a === "logout") logout();
    else if (a === "change-cred") { state.lg.changing = true; state.lg.err = ""; state.lg.ok = ""; renderModal(); }
    else if (a === "cancel-change") { state.lg.changing = false; state.lg.err = ""; renderModal(); }
    else if (a === "zoom") { state.zoomImg = t.dataset.url; renderModal(); }
    else if (a === "unzoom") { state.zoomImg = null; renderModal(); }
    else if (a === "rm-photo") {
      var name = state.mEdit && state.mEdit.albumName;
      if (name && state.albums[name]) {
        state.albums[name].splice(+t.dataset.i, 1);
        if (!state.albums[name].length) delete state.albums[name];
        state.mMsg = "กำลังลบรูป…"; renderModal();
        persistAllState().then(function () { state.mMsg = "ลบรูปออกจากรายการแล้ว ✓"; renderModal(); if (canRender()) render(); });
      }
    }
  });
  modalEl.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target.id === "login-form") doLogin(); else if (e.target.id === "setup-form") doSetup();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.modal && (!state.mEdit || state.modal === "album")) closeModal(); });

  function applyState(j) {
    var st = j.state || j || {};
    state.chars = (st.chars || []).map(function (c) {
      return { id: c.id, name: c.name || "", imageUrl: c.imageUrl || null, imageId: c.imageId || null, order: c.order || 0, kind: c.kind === "prop" ? "prop" : "char" };
    });
    var q = {};
    Object.keys(st.queue || {}).forEach(function (k) {
      q[k] = (dirty[k] && state.queue[k]) ? state.queue[k] : { days: st.queue[k].days || {}, notes: st.queue[k].notes || {} };
    });
    Object.keys(dirty).forEach(function (k) { if (!(k in q) && state.queue[k]) q[k] = state.queue[k]; });
    state.queue = q;
    state.albums = st.albums && typeof st.albums === "object" ? st.albums : {};
    var s = st.settings || {};
    state.notice = s.notice || "";
    state.bgUrl = s.bg || null;
    state.contact = { links: (s.contact && s.contact.links) || [] };

    var savedAuth = getSavedAuth();
    if (ADMIN && savedAuth && savedAuth.user && savedAuth.pass) {
      canEdit = true; state.user = savedAuth.user; state.editMode = true;
    } else {
      canEdit = false; state.user = null; state.editMode = false;
    }
    state.loaded = true; state.timedOut = false;
    renderNotice(); applyBg();
    if (state.modal === "contact" && !state.mEdit) renderModal();
    if (canRender()) render();
  }

    function refresh() {
    return fetch(GAS_URL + "?t=" + Date.now(), { redirect: "follow" })
      .then(function (r) { if (!r.ok) throw new Error("state"); return r.json(); })
      .then(applyState)
      .catch(function (e) {
        if (window.console) console.error("refresh failed", e);
        if (!state.loaded) { state.timedOut = true; render(); }
      });
  }


  setInterval(function () {
    if (document.hidden || !canRender() || state.modal || Object.keys(dirty).length) return;
    refresh();
  }, 20000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && canRender() && !state.modal && !Object.keys(dirty).length) refresh(); });

  function readHash() { var h = ""; try { h = location.hash.replace("#", ""); } catch (e) {} state.sel = h || null; state.pick = defaultPick(); }
  window.addEventListener("hashchange", function () { readHash(); render(); });
  readHash();
  render();
  refresh();
}    )();

/* ---------- galaxy & 3D earth background ---------- */
(function () {
  var cv = document.getElementById("stars"); if (!cv) return;
  var cx = cv.getContext("2d"); if (!cx) return;
  var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var W = 0, H = 0, stars = [], shoot = null, nextShoot = 3000;

  var img = new Image();
  var imgReady = false;
  img.onload = function () { imgReady = true; };
  img.src = "./earth.png";

  function size() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.min(240, Math.round(W * H / 6000)); stars = [];
    for (var i = 0; i < n; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.3 + 0.35, p: Math.random() * 6.28, sp: 0.5 + Math.random() * 1.8, vy: 0.01 + Math.random() * 0.05, pink: Math.random() < 0.32 });
  }

  function nebula(t) {
    var g, a = t / 40000;
    g = cx.createRadialGradient(W * (0.25 + 0.06 * Math.sin(a)), H * 0.2, 0, W * 0.25, H * 0.2, Math.max(W, H) * 0.55);
    g.addColorStop(0, "rgba(255,79,163,0.12)"); g.addColorStop(1, "rgba(255,79,163,0)"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
    g = cx.createRadialGradient(W * (0.8 + 0.05 * Math.cos(a * 1.3)), H * 0.75, 0, W * 0.8, H * 0.75, Math.max(W, H) * 0.5);
    g.addColorStop(0, "rgba(160,60,255,0.09)"); g.addColorStop(1, "rgba(160,60,255,0)"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  }

  function drawEarth(t) {
    if (!imgReady) return;

    var R = Math.max(H * 0.62, Math.min(W * 0.55, 650));
    var ex = -R * 0.18;
    var ey = H * 0.52;

    cx.save();

    var outerGlow = cx.createRadialGradient(ex, ey, R * 0.96, ex, ey, R * 1.12);
    outerGlow.addColorStop(0, "rgba(255, 115, 190, 0.55)");
    outerGlow.addColorStop(0.35, "rgba(255, 79, 163, 0.22)");
    outerGlow.addColorStop(1, "rgba(255, 79, 163, 0)");
    cx.fillStyle = outerGlow;
    cx.beginPath();
    cx.arc(ex, ey, R * 1.12, 0, 6.2832);
    cx.fill();

    cx.beginPath();
    cx.arc(ex, ey, R, 0, 6.2832);
    cx.clip();

    cx.save();
    cx.globalAlpha = 1;
    cx.filter = "brightness(0.78) contrast(1.00) saturate(1.05)";
    cx.translate(ex, ey);
    var angle = reduce ? 0 : (t * 0.0000035) % 6.2832;
    cx.rotate(angle);
    var drawR = R * 1.11;
    cx.drawImage(img, -drawR, -drawR, drawR * 2, drawR * 2);
    cx.restore();

    var shadowGrad = cx.createRadialGradient(ex + R * 0.55, ey - R * 0.05, R * 0.12, ex - R * 0.12, ey, R * 1.06);
    shadowGrad.addColorStop(0, "rgba(4, 1, 6, 0)");
    shadowGrad.addColorStop(0.55, "rgba(4, 1, 6, 0.45)");
    shadowGrad.addColorStop(0.86, "rgba(3, 1, 5, 0.92)");
    shadowGrad.addColorStop(1, "rgba(3, 1, 5, 0.98)");
    cx.fillStyle = shadowGrad;
    cx.fillRect(ex - R, ey - R, R * 2, R * 2);

    var rimGrad = cx.createRadialGradient(ex - R * 0.03, ey, R * 0.91, ex, ey, R);
    rimGrad.addColorStop(0, "rgba(255, 79, 163, 0)");
    rimGrad.addColorStop(0.75, "rgba(255, 90, 175, 0.25)");
    rimGrad.addColorStop(0.95, "rgba(255, 165, 215, 0.78)");
    rimGrad.addColorStop(1, "rgba(255, 225, 242, 0.95)");
    cx.fillStyle = rimGrad;
    cx.beginPath();
    cx.arc(ex, ey, R, 0, 6.2832);
    cx.fill();

    cx.restore();
  }

  function draw(t) {
    cx.clearRect(0, 0, W, H);
    nebula(t);

    for (var i = 0; i < stars.length; i++) {
      var s = stars[i], a = reduce ? 0.6 : 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t / 1000 * s.sp + s.p));
      cx.fillStyle = "rgba(" + (s.pink ? "255,160,210" : "255,248,252") + "," + a.toFixed(3) + ")";
      cx.beginPath(); cx.arc(s.x, s.y, s.r, 0, 6.2832); cx.fill();
      if (s.r > 1.2 && a > 0.82) {
        cx.strokeStyle = "rgba(255,200,230," + ((a - 0.8) * 2).toFixed(3) + ")"; cx.lineWidth = 0.6;
        cx.beginPath(); cx.moveTo(s.x - 5, s.y); cx.lineTo(s.x + 5, s.y); cx.moveTo(s.x, s.y - 5); cx.lineTo(s.x, s.y + 5); cx.stroke();
      }
      if (!reduce) { s.y += s.vy; if (s.y > H + 4) { s.y = -4; s.x = Math.random() * W; } }
    }

    drawEarth(t);

    if (!reduce) {
      if (!shoot && t > nextShoot) { shoot = { x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, life: 0 }; nextShoot = t + 6000 + Math.random() * 7000; }
      if (shoot) {
        shoot.life += 1; var k = shoot.life / 40, x = shoot.x + k * 260, y = shoot.y + k * 130;
        var g = cx.createLinearGradient(x, y, x - 70, y - 35); g.addColorStop(0, "rgba(255,220,240," + (1 - k).toFixed(2) + ")"); g.addColorStop(1, "rgba(255,79,163,0)");
        cx.strokeStyle = g; cx.lineWidth = 1.6; cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - 70, y - 35); cx.stroke();
        if (shoot.life >= 40) shoot = null;
      }
    }
  }

  function loop(t) { draw(t); requestAnimationFrame(loop); }
  size(); draw(1000);
  if (!reduce) requestAnimationFrame(loop);
      var rt;
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { size(); draw(1000); }, 150);
  });
})();



