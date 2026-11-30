(function () {
  'use strict';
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
    wash: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M12 2.5S5 10.2 5 15a7 7 0 0014 0c0-4.800-7-12.500-7-12.500z"/></svg>',
    off: '<svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path fill="currentColor" d="M21 12.8A9 9 0 1111.200 3a7 7 0 009.800 9.800z"/></svg>',
    open: '<svg viewBox="0 0 24 24" width="10" height="10" aria-hidden="true"><path fill="currentColor" d="M12 1.500l2.600 7.400 7.900.3-6.200 4.800 2.200 7.600L12 17l-6.500 4.600 2.200-7.600L1.500 9.200l7.900-.3z"/></svg>'
  };
  var MAX_AUDIO = 15 * 1024 * 1024;

  var app = document.getElementById("app"), bgEl = document.getElementById("bgimg"), playerEl = document.getElementById("player");
  var noticeEl = document.getElementById("notice"), dockEl = document.getElementById("dock"), modalEl = document.getElementById("modal");
  var canEdit = false;
  var ADMIN = document.body.getAttribute("data-admin") === "1";
  var now = new Date();
  var state = {
    chars: [], queue: {}, loaded: false, timedOut: false, sel: null, y: now.getFullYear(), m: now.getMonth(),
    editMode: false, brush: "busy", form: null, saving: false, saveMsg: "", pick: null, tab: "char",
    bgId: null, music: null, setMsg: "", busy: false, notice: "", contact: { links: [] }, user: null,
    modal: null, mEdit: null, mMsg: "", lg: { err: "", busy: false, changing: false }
  };
  var dirty = {};
  var painting = false, touchedDoc = null;

  /* ---------- helpers ---------- */
  function api(method, url, body, raw) {
    var opt = { method: method, headers: { "X-Requested-With": "yuzang" }, credentials: "same-origin" };
    if (raw) { opt.body = raw.blob; opt.headers["Content-Type"] = raw.type; }
    else if (body !== undefined) { opt.body = JSON.stringify(body); opt.headers["Content-Type"] = "application/json"; }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          if (r.status === 401 && canEdit) { canEdit = false; state.editMode = false; state.user = null; if (canRender()) render(); }
          var e = new Error(j.error || "error"); e.status = r.status; e.code = j.error; e.wait = j.wait; throw e;
        }
        return j;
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
  function avatar(c) {
    if (c.imageId) return '<div class="avatar"><img src="/uploads/' + esc(c.imageId) + '" alt="" loading="lazy"></div>';
    return '<div class="avatar" aria-hidden="true">' + esc((c.name || "?").trim().charAt(0)) + "</div>";
  }
  function todayStatus(cid) { return stat(qdoc(cid, now.getFullYear(), now.getMonth()).days, pad(now.getDate())); }
  function pill(s) { return s ? '<span class="pill ' + ST[s].cls + '">' + ST[s].label + "</span>" : '<span class="pill open">ว่าง ลงคิวได้</span>'; }
  function typing() { var a = document.activeElement; return !!(a && (a.id === "note-in" || a.id === "notice-in")); }
  function canRender() { return !painting && !state.form && !typing() && !state.busy; }
  function val(id) { var el = document.getElementById(id); return el ? el.value : ""; }

  /* ---------- render ---------- */
  function render() {
    if (ADMIN && !state.loaded) { app.innerHTML = '<p class="note">' + (state.timedOut ? "ยังเชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชอีกครั้ง" : "กำลังโหลด…") + "</p>"; dockEl.hidden = true; return; }
    if (ADMIN && !canEdit) { app.innerHTML = loginView(); dockEl.hidden = true; return; }
    var det = !!(state.sel && charById(state.sel));
    if (det) state.tab = charById(state.sel).kind;
    if (state.sel && state.loaded && !det) state.sel = null;
    app.innerHTML = det ? detailView() : listView();
    dockEl.hidden = det;
  }

  function loginView() {
    var lg = state.lg || {};
    return '<div class="login-card"><div><h1>หลังบ้าน <span class="shop">Yuzang Shop</span></h1><p class="sub">เข้าสู่ระบบเพื่อจัดการตัวละคร พร๊อบเสริม คิว รูป และเพลง</p></div>' +
      '<form id="login-form" class="panel">' +
      '<label for="l-user">ชื่อผู้ใช้<input type="text" id="l-user" maxlength="40" autocomplete="username" required value="' + esc(lg.user || "") + '"></label>' +
      '<label for="l-pass">รหัสผ่าน<input type="password" id="l-pass" maxlength="100" autocomplete="current-password" required></label>' +
      '<div class="row"><button class="btn primary" type="submit"' + (lg.busy ? " disabled" : "") + ">" + (lg.busy ? "กำลังตรวจสอบ…" : "เข้าสู่ระบบ") + "</button></div>" +
      (lg.err ? '<p class="note" style="color:var(--busy-fg)" role="alert">' + esc(lg.err) + "</p>" : "") + "</form>" +
      '<p style="text-align:center;margin:0"><a class="linkbtn" href="./">← กลับไปหน้าร้าน</a></p></div>';
  }
  function listView() {
    var h = '<div class="top"><div><h1>' + (ADMIN ? "หลังบ้าน" : "เช็คคิวเช่าร้าน") + ' <span class="shop">Yuzang Shop</span></h1><p class="sub">' + (ADMIN ? "เพิ่ม แก้ไข ลบตัวละครและพร๊อบเสริม รูป ลงคิว เพลง และหมายเหตุ" : "เลือกตัวละครหรือพร๊อบเสริมเพื่อดูปฏิทินคิวของเดือนนี้") + "</p></div>";
    if (ADMIN) h += '<div class="row"><a class="btn" href="./">ไปหน้าร้าน</a><button class="btn" data-act="open-login">บัญชี / ออกจากระบบ</button></div>';
    h += "</div>";
    if (editing()) h += settingsView();
    h += '<div class="tabs" role="tablist" aria-label="ประเภท">' + ["char", "prop"].map(function (k) {
      var n = state.chars.filter(function (c) { return c.kind === k; }).length;
      return '<button role="tab" class="tab" data-act="tab" data-k="' + k + '" aria-selected="' + (state.tab === k) + '">' + KIND[k] + ' <span class="cnt">' + n + "</span></button>";
    }).join("") + "</div>";
    if (state.form) h += formView();
    var items = state.chars.filter(function (c) { return c.kind === state.tab; });
    if (!state.loaded) {
      h += '<p class="note">' + (state.timedOut ? "ยังเชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองรีเฟรชอีกครั้ง" : "กำลังโหลดรายการ…") + "</p>";
    } else if (!items.length && !editing()) {
      h += '<div class="empty"><strong>ยังไม่มี' + KIND[state.tab] + 'ให้เลือก</strong><br>' + (canEdit ? "กด “จัดการร้าน” แล้วเพิ่มรายการแรก" : "ร้านยังไม่ได้เพิ่มรายการ กลับมาดูใหม่ภายหลัง") + "</div>";
    } else {
      h += '<div class="grid">';
      items.forEach(function (c) {
        h += '<div class="char"><button class="open-btn" data-act="open" data-id="' + esc(c.id) + '" aria-label="ดูคิวของ ' + esc(c.name) + '">' +
          avatar(c) + '<span class="name">' + esc(c.name) + "</span>" + pill(todayStatus(c.id)) + "</button>";
        if (editing()) h += '<button class="btn edit-char" data-act="edit-char" data-id="' + esc(c.id) + '">แก้ไข</button>';
        h += "</div>";
      });
      if (editing()) h += '<button class="char add-card" data-act="new-char"><span style="font-size:2rem;line-height:1">+</span>เพิ่ม' + KIND[state.tab] + "</button>";
      h += "</div>";
      if (items.length) h += '<p class="note" style="margin-top:14px">สถานะใต้ชื่อคือของวันนี้ (' + now.getDate() + " " + MS[now.getMonth()] + ")</p>";
    }
    if (!ADMIN) h += '<p style="text-align:center;margin:22px 0 0"><a class="linkbtn" href="admin">เข้าสู่ระบบหลังบ้าน</a></p>';
    return h;
  }

  function settingsView() {
    var h = '<div class="panel"><h2>ตั้งค่าหน้าเว็บ</h2>';
    h += '<div class="row"><button class="btn" data-act="edit-contact">แก้ไขช่องทางติดต่อร้าน</button></div>';
    h += '<label for="bg-in">ภาพพื้นหลัง<input type="file" id="bg-in" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
    if (state.bgId) h += '<div class="row"><button class="btn danger" data-act="del-bg">ลบภาพพื้นหลัง</button></div>';
    h += '<label for="mu-in">เพลงประกอบ (ไฟล์ mp3, m4a, ogg, wav ไม่เกิน 15 MB)<input type="file" id="mu-in" accept="audio/*"></label>';
    if (state.music) h += '<div class="row"><span class="note">เพลงตอนนี้: ' + esc(state.music.name) + '</span><button class="btn danger" data-act="del-music">ลบเพลง</button></div>';
    h += '<label for="notice-in">หมายเหตุแถบด้านบนสุด (เว้นว่างเพื่อซ่อนแถบ)<textarea id="notice-in" maxlength="300" rows="2" style="font:inherit;padding:9px 12px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--fg);width:100%">' + esc(state.notice) + '</textarea></label><div class="row"><button class="btn primary" data-act="save-notice">บันทึกหมายเหตุ</button></div>';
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
      '<label for="f-img">รูป' + (ed && f.imageId ? " (เลือกไฟล์ใหม่เพื่อเปลี่ยน)" : "") + '<input type="file" id="f-img" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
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
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(c.name + " · " + ST[b.s].label) +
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
    var h = '<button class="btn back" data-act="back">← ' + KIND[c.kind] + 'ทั้งหมด</button>';
    h += '<div class="head">' + avatar(c) + "<div><h1>" + esc(c.name) + '</h1><p class="sub">ปฏิทินคิวเช่า · Yuzang Shop</p></div></div>';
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

  /* ---------- navigation & clicks ---------- */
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
    else if (a === "toggle-edit") { state.editMode = !state.editMode; state.form = null; state.saveMsg = ""; state.setMsg = ""; render(); }
    else if (a === "brush") { state.brush = t.dataset.k; render(); }
    else if (a === "tab") { state.tab = t.dataset.k; state.form = null; render(); }
    else if (a === "new-char") { state.form = { id: null, name: "", imageId: null, kind: state.tab }; render(); }
    else if (a === "edit-char") { var c = charById(t.dataset.id); state.form = { id: c.id, name: c.name, imageId: c.imageId || null, kind: c.kind }; render(); }
    else if (a === "cancel-form") { state.form = null; render(); }
    else if (a === "del-char") deleteChar();
    else if (a === "save-note") saveNote();
    else if (a === "del-bg") removeBg();
    else if (a === "del-music") removeMusic();
    else if (a === "save-notice") saveNotice();
    else if (a === "edit-contact") { openModal("contact"); state.mEdit = { links: state.contact.links.map(function (l) { return { label: l.label, value: l.value }; }) }; renderModal(); }
    else if (a === "open-login") { state.lg = { err: "", busy: false, changing: false }; openModal("login"); }
  });
  app.addEventListener("keydown", function (e) {
    if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("day") && e.target.dataset.d) { e.preventDefault(); setPick(e.target.dataset.d); }
  });

  /* ---------- paint days ---------- */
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
    setSaved("กำลังบันทึก…");
    saveChain = saveChain.then(function () {
      var q = state.queue[id] || { days: {}, notes: {} };
      return api("PUT", "/api/queue/" + id, { days: q.days || {}, notes: q.notes || {} }).then(function () { delete dirty[id]; setSaved("บันทึกแล้ว"); });
    }).catch(function (err) { setSaved(err.status === 401 ? "หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่" : "บันทึกไม่สำเร็จ ลองอีกครั้ง"); });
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
  app.addEventListener("change", function (e) {
    var t = e.target;
    if (t.id === "note-in") saveNote();
    else if (t.id === "bg-in" && t.files[0]) uploadBg(t.files[0]);
    else if (t.id === "mu-in" && t.files[0]) uploadMusic(t.files[0]);
  });

  /* ---------- characters / props ---------- */
  function upload(type, blob, mime) { return api("POST", "/api/upload?type=" + type, undefined, { blob: blob, type: mime }).then(function (j) { return j.file; }); }
  app.addEventListener("submit", function (e) {
    if (e.target.id === "login-form" && !state.modal) { e.preventDefault(); doLogin(); return; }
    if (e.target.id !== "char-form") return;
    e.preventDefault(); if (state.saving) return;
    var f = state.form, name = val("f-name").trim();
    if (!name) return;
    var fi = document.getElementById("f-img"), file = fi && fi.files[0];
    var kEl = document.querySelector('input[name="f-kind"]:checked'), kind = kEl ? kEl.value : "char";
    state.saving = true; f.name = name; f.kind = kind; f.err = ""; render();
    (file ? shrink(file, 480, true).then(function (blob) { return upload("image", blob, "image/jpeg"); }) : Promise.resolve(f.imageId))
      .then(function (imageId) { return api("POST", "/api/chars", { id: f.id || undefined, name: name, kind: kind, imageId: imageId || null }); })
      .then(function () { state.saving = false; state.form = null; state.tab = kind; return refresh(); })
      .catch(function (err) { state.saving = false; f.err = "บันทึกไม่สำเร็จ" + (err && err.code ? " (" + err.code + ")" : "") + " ลองอีกครั้ง"; render(); });
  });
  function shrink(file, size, square) {
    return createImageBitmap(file).then(function (bmp) {
      var c = document.createElement("canvas"), sx = 0, sy = 0, sw = bmp.width, sh = bmp.height;
      if (square) { var side = Math.min(bmp.width, bmp.height); sx = (bmp.width - side) / 2; sy = (bmp.height - side) / 2; sw = sh = side; c.width = c.height = size; }
      else { var r = Math.min(1, size / Math.max(bmp.width, bmp.height)); c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r); }
      c.getContext("2d").drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
      return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej({ code: "invalid_request" }); }, "image/jpeg", 0.85); });
    });
  }
  function deleteChar() {
    var f = state.form; if (!f || !f.id) return;
    if (!f.confirm) { f.confirm = true; f.err = "กด “ลบรายการนี้” อีกครั้งเพื่อยืนยัน (ปฏิทินของรายการนี้จะหายไปด้วย)"; render(); return; }
    api("DELETE", "/api/chars/" + f.id).then(function () { state.form = null; return refresh(); }).catch(function () { f.err = "ลบไม่สำเร็จ ลองอีกครั้ง"; render(); });
  }

  /* ---------- background ---------- */
  function applyBg() {
    bgEl.style.backgroundImage = state.bgId ? "linear-gradient(rgba(10,6,12,.70), rgba(10,6,12,.82)), url(/uploads/" + encodeURIComponent(state.bgId) + ")" : "";
  }
  function setMsgLine(t) { state.setMsg = t; var el = document.getElementById("set-msg"); if (el) el.textContent = t; }
  function putSettings(obj) { return api("PUT", "/api/settings", obj); }
  function uploadBg(file) {
    state.busy = true; setMsgLine("กำลังอัปโหลดภาพพื้นหลัง…");
    shrink(file, 1600, false).then(function (b) { return upload("image", b, "image/jpeg"); })
      .then(function (f) { return putSettings({ bg: f }); })
      .then(function () { state.busy = false; setMsgLine("เปลี่ยนภาพพื้นหลังแล้ว"); return refresh(); })
      .catch(function (err) { state.busy = false; setMsgLine("อัปโหลดไม่สำเร็จ" + (err && err.code ? " (" + err.code + ")" : "")); });
  }
  function removeBg() {
    state.busy = true;
    putSettings({ bg: null }).then(function () { state.busy = false; setMsgLine("ลบภาพพื้นหลังแล้ว"); return refresh(); }).catch(function () { state.busy = false; setMsgLine("ลบไม่สำเร็จ"); });
  }
  function saveNotice() {
    var ta = document.getElementById("notice-in"); if (!ta) return;
    setMsgLine("กำลังบันทึกหมายเหตุ…");
    putSettings({ notice: ta.value.trim() }).then(function () { state.notice = ta.value.trim(); renderNotice(); setMsgLine("บันทึกหมายเหตุแล้ว"); }).catch(function () { setMsgLine("บันทึกหมายเหตุไม่สำเร็จ"); });
  }
  function renderNotice() {
    var t = (state.notice || "").trim(); noticeEl.hidden = !t;
    noticeEl.innerHTML = t ? '<span class="nt">หมายเหตุ</span><span>' + esc(t) + "</span>" : "";
  }

  /* ---------- music (vinyl) ---------- */
  var audio = new Audio(); audio.loop = true;
  var loadedFile = null, playing = false, plErr = false;
  function renderPlayer() {
    document.body.classList.toggle("has-music", !!state.music);
    if (!state.music) { playerEl.hidden = true; return; }
    playerEl.hidden = false;
    playerEl.innerHTML = '<button id="pl-btn" class="disc' + (playing ? " on" : "") + (plErr ? " err" : "") + '" aria-label="' + (plErr ? "เล่นเพลงไม่ได้ ลองอีกครั้ง" : playing ? "หยุดเพลง" : "เล่นเพลง") + '"><span class="vinyl"></span><span class="glyph" aria-hidden="true">' + (playing ? "❚❚" : "▶") + "</span></button>";
  }
  playerEl.addEventListener("click", function (e) { if (e.target.closest("#pl-btn")) togglePlay(); });
  audio.addEventListener("play", function () { playing = true; plErr = false; renderPlayer(); });
  audio.addEventListener("pause", function () { playing = false; renderPlayer(); });
  function resetAudio() { audio.pause(); audio.removeAttribute("src"); audio.load(); loadedFile = null; playing = false; }
  function togglePlay() {
    var mu = state.music; if (!mu) return;
    if (playing) { audio.pause(); return; }
    if (loadedFile !== mu.file) { audio.src = "/uploads/" + mu.file; loadedFile = mu.file; }
    audio.play().catch(function () { plErr = true; renderPlayer(); });
  }
  function mimeOf(file) {
    if (file.type && /^audio\//.test(file.type)) return file.type;
    var n = file.name.toLowerCase();
    return /\.mp3$/.test(n) ? "audio/mpeg" : /\.m4a$/.test(n) ? "audio/mp4" : /\.ogg$/.test(n) ? "audio/ogg" : /\.wav$/.test(n) ? "audio/wav" : "audio/mpeg";
  }
  function uploadMusic(file) {
    if (file.size > MAX_AUDIO) { setMsgLine("ไฟล์ใหญ่เกิน 15 MB ลองใช้ไฟล์ที่เล็กลง"); return; }
    state.busy = true; setMsgLine("กำลังอัปโหลดเพลง…");
    upload("audio", file, mimeOf(file))
      .then(function (f) { return putSettings({ music: { file: f, name: file.name.replace(/\.[^.]+$/, "") } }); })
      .then(function () { state.busy = false; setMsgLine("ใส่เพลงแล้ว กดแผ่นเสียงมุมขวาบนเพื่อลองฟัง"); return refresh(); })
      .catch(function (err) { state.busy = false; setMsgLine("อัปโหลดเพลงไม่สำเร็จ" + (err && err.code ? " (" + err.code + ")" : "")); });
  }
  function removeMusic() {
    state.busy = true;
    putSettings({ music: null }).then(function () { state.busy = false; setMsgLine("ลบเพลงแล้ว"); return refresh(); }).catch(function () { state.busy = false; setMsgLine("ลบไม่สำเร็จ"); });
  }

  /* ---------- contact / back office modal ---------- */
  var MODALS = { contact: "คอนแทคร้าน", login: "หลังบ้าน" };
  function linkHref(v) {
    v = (v || "").trim();
    if (/^https?:\/\//i.test(v)) return v;
    if (!/\s/.test(v) && /^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$))/i.test(v)) return "https://" + v;
    return null;
  }
  function lockScroll(on) { try { document.body.style.overflow = on ? "hidden" : ""; } catch (e) {} }
  function contactBody() {
    var c = state.contact, d = state.mEdit, h = "";
    if (d) {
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
    modalEl.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="m-title"><div class="sheet-head"><h2 id="m-title">' + MODALS[state.modal] + '</h2><button class="btn" data-m-act="close">ปิด</button></div>' +
      (state.modal === "login" ? loginBody() : contactBody()) + (state.mMsg ? '<p class="note" role="status">' + esc(state.mMsg) + "</p>" : "") + "</div>";
  }
  function openModal(k) { state.modal = k; state.mEdit = null; state.mMsg = ""; renderModal(); var b = modalEl.querySelector("input,[data-m-act=close]"); if (b) b.focus(); }
  function closeModal() { state.modal = null; state.mEdit = null; state.mMsg = ""; renderModal(); }
  function syncDraft() {
    var d = state.mEdit; if (!d) return;
    d.links.forEach(function (l, i) { var a = document.getElementById("c-l" + i), b = document.getElementById("c-v" + i); if (a) l.label = a.value; if (b) l.value = b.value; });
  }
  function saveContact() {
    syncDraft(); var d = state.mEdit; if (!d) return;
    state.mMsg = "กำลังบันทึก…"; renderModal();
    var links = d.links.filter(function (l) { return (l.value || "").trim(); }).map(function (l) { return { label: ((l.label || "").trim() || "ลิงก์").slice(0, 40), value: l.value.trim().slice(0, 300) }; });
    putSettings({ contact: { links: links } })
      .then(function () { state.contact = { links: links }; state.mEdit = null; state.mMsg = "บันทึกแล้ว"; renderModal(); })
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
    api("POST", "/api/login", { user: u, pass: pw }).then(function () {
      state.lg.busy = false; state.editMode = true; closeModal(); return refresh();
    }).catch(function (err) {
      lgErr(err.status === 429 ? "ลองผิดหลายครั้ง รออีก " + (err.wait || 60) + " วินาที" : "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
    });
  }
  function doSetup() {
    if (state.lg.busy) return;
    var u = val("l-user").trim(), pw = val("l-pass"), pw2 = val("l-pass2");
    state.lg.user = u;
    if (!u) return lgErr("กรอกชื่อผู้ใช้");
    if (pw.length < 6) return lgErr("รหัสผ่านต้องยาวอย่างน้อย 6 ตัวอักษร");
    if (pw !== pw2) return lgErr("รหัสผ่านสองช่องไม่ตรงกัน");
    state.lg.busy = true;
    api("POST", "/api/credentials", { user: u, pass: pw }).then(function (j) {
      state.user = j.user; state.lg = { err: "", busy: false, changing: false, ok: "เปลี่ยนชื่อผู้ใช้และรหัสผ่านแล้ว" }; renderModal();
    }).catch(function () { lgErr("บันทึกไม่สำเร็จ ลองอีกครั้ง"); });
  }
  function logout() {
    api("POST", "/api/logout").catch(function () {}).then(function () { canEdit = false; state.editMode = false; state.user = null; closeModal(); return refresh(); });
  }

  dockEl.addEventListener("click", function (e) { var b = e.target.closest("[data-m]"); if (b) openModal(b.dataset.m); });
  modalEl.addEventListener("click", function (e) {
    if (e.target === modalEl) { if (!state.mEdit) closeModal(); return; }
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
  });
  modalEl.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target.id === "login-form") doLogin(); else if (e.target.id === "setup-form") doSetup();
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && state.modal && !state.mEdit) closeModal(); });

  /* ---------- data ---------- */
  function applyState(j) {
    state.chars = (j.chars || []).map(function (c) { return { id: c.id, name: c.name || "", imageId: c.imageId || null, order: c.order || 0, kind: c.kind === "prop" ? "prop" : "char" }; });
    var q = {};
    Object.keys(j.queue || {}).forEach(function (k) {
      q[k] = (dirty[k] && state.queue[k]) ? state.queue[k] : { days: j.queue[k].days || {}, notes: j.queue[k].notes || {} };
    });
    Object.keys(dirty).forEach(function (k) { if (!(k in q) && state.queue[k]) q[k] = state.queue[k]; });
    state.queue = q;
    var s = j.settings || {};
    state.notice = s.notice || ""; state.bgId = s.bg || null; state.contact = { links: (s.contact && s.contact.links) || [] };
    var next = s.music && s.music.file ? { file: s.music.file, name: s.music.name || "เพลงประกอบ" } : null;
    if (!next || (state.music && state.music.file !== next.file)) resetAudio();
    state.music = next;
    var wasAdmin = canEdit;
    canEdit = ADMIN && !!(j.me && j.me.admin); state.user = canEdit ? j.me.user : null;
    state.editMode = canEdit;
    state.loaded = true; state.timedOut = false;
    renderNotice(); applyBg(); renderPlayer();
    if (state.modal === "contact" && !state.mEdit) renderModal();
    if (state.modal === "login" && wasAdmin !== canEdit) renderModal();
    if (canRender()) render();
  }
  function refresh() {
    return fetch("/api/state", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("state"); return r.json(); })
      .then(applyState)
      .catch(function (e) { if (window.console) console.error("refresh failed", e && e.stack || e); if (!state.loaded) { state.timedOut = true; render(); } });
  }
  setInterval(function () {
    if (document.hidden || !canRender() || state.modal || Object.keys(dirty).length) return;
    refresh();
  }, 15000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && canRender() && !state.modal && !Object.keys(dirty).length) refresh(); });

  function readHash() { var h = ""; try { h = location.hash.replace("#", ""); } catch (e) {} state.sel = h || null; state.pick = defaultPick(); }
  window.addEventListener("hashchange", function () { readHash(); render(); });
  readHash();
  render();
  refresh();
})();









/* ---------- galaxy & 3D earth background ---------- */
(function () {
  var cv = document.getElementById("stars"); if (!cv) return;
  var cx = cv.getContext("2d"); if (!cx) return;
  var reduce = false; try { reduce = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) {}
  var W = 0, H = 0, stars = [], shoot = null, nextShoot = 3000;

  var img = new Image();
  var imgReady = false;
  img.onload = function () { imgReady = true; };
  img.src = "/earth.png"; // โหลดภาพโลกที่คุณแต่งสีเรียบร้อยแล้วจากโฟลเดอร์ public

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

    // 1. แสงบรรยากาศสีชมพูฟุ้งรอบนอกขอบโลก (เหมือนภาพต้นแบบทางซ้าย)
    var outerGlow = cx.createRadialGradient(ex, ey, R * 0.96, ex, ey, R * 1.12);
    outerGlow.addColorStop(0, "rgba(255, 115, 190, 0.55)");
    outerGlow.addColorStop(0.35, "rgba(255, 79, 163, 0.22)");
    outerGlow.addColorStop(1, "rgba(255, 79, 163, 0)");
    cx.fillStyle = outerGlow;
    cx.beginPath();
    cx.arc(ex, ey, R * 1.12, 0, 6.2832);
    cx.fill();

    // 2. ตัดขอบทรงกลมของลูกโลก
    cx.beginPath();
    cx.arc(ex, ey, R, 0, 6.2832);
    cx.clip();

    // 3. วาดภาพโลกของคุณแบบทึบ 100% (ไม่จางเทา) พร้อมปรับคอนทราสและอิ่มสีให้เข้มลึกเหมือนภาพทางซ้าย
    cx.save();
    cx.globalAlpha = 1;
    cx.filter = "brightness(0.78) contrast(1.00) saturate(1.05)";
    cx.translate(ex, ey);
    var angle = reduce ? 0 : (t * 0.0000035) % 6.2832;
    cx.rotate(angle);
    var drawR = R * 1.11;
    cx.drawImage(img, -drawR, -drawR, drawR * 2, drawR * 2);
    cx.restore();

    // 4. ไล่เงามืดด้านซ้ายของโลกให้ดำสนิทเหมือนภาพทางซ้าย (ช่วยให้ตัวหนังสือด้านบนซ้ายอ่านง่ายขึ้นด้วย)
    var shadowGrad = cx.createRadialGradient(ex + R * 0.55, ey - R * 0.05, R * 0.12, ex - R * 0.12, ey, R * 1.06);
    shadowGrad.addColorStop(0, "rgba(4, 1, 6, 0)");
    shadowGrad.addColorStop(0.55, "rgba(4, 1, 6, 0.45)");
    shadowGrad.addColorStop(0.86, "rgba(3, 1, 5, 0.92)");
    shadowGrad.addColorStop(1, "rgba(3, 1, 5, 0.98)");
    cx.fillStyle = shadowGrad;
    cx.fillRect(ex - R, ey - R, R * 2, R * 2);

    // 5. เส้นขอบบรรยากาศสีชมพูเรืองแสงคมชัดที่ขอบขวา (Rim Light เหมือนภาพทางซ้ายเป๊ะ)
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
  var rt; window.addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { size(); draw(1000); }, 150); });
})();
