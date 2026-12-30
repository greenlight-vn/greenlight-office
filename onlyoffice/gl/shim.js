/*
 * GreenLight Office: chạy trình soạn ONLYOFFICE ngay trong app, không cần Document Server.
 *
 * Tệp này được chèn vào <head> của web-apps/apps/<editor>/main/index.html (xem onlyoffice/fetch.mjs).
 * Nó thay thư viện socket.io bằng một "máy chủ giả" trong trình duyệt: trả lời đăng nhập, cấp quyền khoá,
 * nhận thay đổi (chỉ báo đã lưu) và trả về Editor.bin đã được x2t chuyển sẵn trên máy
 * (qua các địa chỉ /onlyoffice/gl/... do vỏ Windows hoặc máy chủ phát triển phục vụ).
 * Lưu / Tải về / In: trình soạn gửi nội dung tới /onlyoffice/downloadas/<id>, x2t đổi sang .docx, .pdf...
 * rồi tệp kết quả được báo lại qua ổ cắm giả (app nhận địa chỉ tệp ở sự kiện onDownloadAs của DocsAPI).
 * Khung trình soạn có thể khác nguồn (origin) với app, nên hai bên chỉ nói chuyện bằng postMessage.
 *
 * Giao thức tương ứng với sdkjs/common/docscoapi.js của ONLYOFFICE (AGPL-3.0).
 */
(function () {
  'use strict';
  var cfg = window.GL_OO || {};
  var BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/gl\/shim\.js(\?.*)?$/, '') : '../../../../';
  })();
  var LICENSE = {
    type: 3, // Success (bản mã nguồn mở, không giới hạn kết nối vì chỉ có một người dùng trên máy)
    light: false,
    mode: 0,
    rights: 1,
    buildVersion: cfg.version || '10.0.0',
    buildNumber: cfg.build || 0,
    branding: false,
    customization: false,
    liveViewerSupport: false,
    protectionSupport: true,
    isAnonymousSupport: true,
  };
  var SETTINGS = {
    maxChangesSize: 0,
    binaryChanges: false,
    reconnection: { attempts: 50, delay: 2000 },
    websocketMaxPayloadSize: 64 * 1024 * 1024,
    limits_image_size: 50 * 1024 * 1024,
    limits_image_types_upload: 'jpg;jpeg;jpe;png;gif;bmp;svg;tiff;tif;webp;emf;wmf',
  };

  function log() {
    if (cfg.debug && window.console) console.log.apply(console, ['[gl-oo]'].concat([].slice.call(arguments)));
  }
  function getJson(url, init) {
    return fetch(url, init).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.json();
    });
  }
  function count(changes) {
    if (Array.isArray(changes)) return changes.length;
    if (typeof changes === 'string') {
      try { var a = JSON.parse(changes); return Array.isArray(a) ? a.length : 0; } catch (e) { return 0; }
    }
    return 0;
  }

  function Emitter() { this._h = {}; }
  Emitter.prototype.on = function (ev, fn) { (this._h[ev] = this._h[ev] || []).push(fn); return this; };
  Emitter.prototype.off = function (ev, fn) {
    if (!fn) delete this._h[ev];
    else if (this._h[ev]) this._h[ev] = this._h[ev].filter(function (f) { return f !== fn; });
    return this;
  };
  Emitter.prototype.fire = function (ev) {
    var args = [].slice.call(arguments, 1), hs = (this._h[ev] || []).slice();
    for (var i = 0; i < hs.length; i++) {
      try { hs[i].apply(this, args); } catch (e) { console.error('[gl-oo]', ev, e); }
    }
  };

  function Manager() {
    Emitter.call(this);
    this.opts = { transports: ['websocket'] };
  }
  Manager.prototype = Object.create(Emitter.prototype);
  Manager.prototype.reconnectionAttempts = function () { return this; };
  Manager.prototype.reconnectionDelay = function () { return this; };
  Manager.prototype.reconnectionDelayMax = function () { return this; };

  var current = null;

  // Câu trả lời của "máy chủ" tới trình soạn ở một lượt sau, như mạng thật, nhưng KHÔNG dùng setTimeout: khung trình soạn khác nguồn
  // với app, nên lúc bị ẩn (đang mở trang Tệp / trang In, hoặc tài liệu ở thẻ khác) trình duyệt chỉ cho hẹn giờ chạy mỗi giây một lần.
  // Câu trả lời tới chậm cả giây thì lệnh Lưu / In của app dễ chen vào giữa một lượt ghi thay đổi của trình soạn.
  var soonQueue = [], soonPort = null;
  try {
    var mc = new MessageChannel();
    mc.port1.onmessage = function () { var f = soonQueue.shift(); if (f) f(); };
    soonPort = mc.port2;
  } catch (e) { /* không có MessageChannel: dùng hẹn giờ như trước */ }
  function soon(fn) {
    if (soonPort) { soonQueue.push(fn); soonPort.postMessage(0); } else setTimeout(fn, 0);
  }

  /** Ổ cắm giả: mọi "máy chủ" chạy ngay trong khung trình soạn. */
  function Socket(opts) {
    Emitter.call(this);
    current = this;
    this.opts = opts || {};
    this.auth = this.opts.auth || {};
    this.io = new Manager();
    this.connected = false;
    this.st = { docId: null, uid: 'gl', indexUser: 1, changes: 0, opened: false, saving: false };
    var self = this;
    setTimeout(function () { self.connect(); }, 0);
  }
  Socket.prototype = Object.create(Emitter.prototype);
  Socket.prototype.reply = function (msg) {
    var self = this;
    soon(function () {
      if (!self.connected) return;
      log('<=', msg.type, msg);
      self.fire('message', msg);
      // Trình soạn vừa xử lý xong câu "đã ghi xong" của một lượt ghi thay đổi: báo cho lệnh flush đang chờ (xem flush bên dưới)
      if (msg.type === 'unSaveLock') { self.st.saving = false; flushed(); }
    });
  };
  Socket.prototype.connect = function () {
    if (this.connected) return this;
    this.connected = true;
    this.fire('connect');
    this.reply({ type: 'license', license: LICENSE, aiPluginSettings: null });
    var a = this.auth && this.auth.data;
    if (a && a.type === 'auth') this.onAuth(a);
    return this;
  };
  Socket.prototype.open = Socket.prototype.connect;
  Socket.prototype.disconnect = function () {
    if (!this.connected) return this;
    this.connected = false;
    this.fire('disconnect', 'io client disconnect');
    return this;
  };
  Socket.prototype.close = Socket.prototype.disconnect;
  Socket.prototype.send = function (m) { return this.emit('message', m); };
  Socket.prototype.emit = function (ev, msg) {
    if (ev !== 'message') return this;
    if (typeof msg === 'string') { try { msg = JSON.parse(msg); } catch (e) { return this; } }
    if (msg && msg.type) { log('=>', msg.type, msg); this.onMessage(msg); }
    return this;
  };

  Socket.prototype.onAuth = function (a) {
    var st = this.st, now = Date.now();
    st.docId = a.docid || st.docId;
    if (a.user && a.user.id) st.uid = String(a.user.id);
    var name = (a.user && (a.user.username || [a.user.firstname, a.user.lastname].filter(Boolean).join(' '))) || 'GreenLight';
    this.reply({
      type: 'auth', result: 1, sessionId: 'gl-' + now, sessionTimeConnect: now,
      participants: [{
        id: st.uid + st.indexUser, idOriginal: st.uid, username: name, indexUser: st.indexUser,
        connectionId: 'gl-' + now, isCloseCoAuthoring: false, view: a.mode === 'view',
      }],
      messages: [], locks: {}, indexUser: st.indexUser, hasForgotten: false,
      buildVersion: LICENSE.buildVersion, buildNumber: LICENSE.buildNumber, licenseType: LICENSE.type,
      settings: SETTINGS, openedAt: now,
    });
    if (a.openCmd && !st.opened) { st.opened = true; this.openDocument(); }
  };

  Socket.prototype.openDocument = function () {
    var self = this, id = this.st.docId;
    hookPaste();
    notifyHost('opening', { id: id }); // app biết khung dựng sẵn đã nhận tài liệu nào
    getJson(BASE + 'gl/doc/' + encodeURIComponent(id) + '/files').then(function (files) {
      self.reply({ type: 'documentOpen', data: { type: 'open', status: 'ok', data: files, openedAt: Date.now() } });
    }, function (e) {
      console.error('[gl-oo] open', e);
      self.reply({ type: 'documentOpen', data: { type: 'open', status: 'err', data: -80 } });
    });
  };

  Socket.prototype.onCommand = function (cmd) {
    var self = this, id = this.st.docId;
    if (cmd && cmd.c === 'imgurls') {
      getJson(BASE + 'gl/imgurls/' + encodeURIComponent(id), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cmd.data || []),
      }).then(function (urls) {
        self.reply({ type: 'documentOpen', data: { type: 'imgurls', status: 'ok', data: { urls: urls, error: 0 } } });
      }, function (e) {
        console.error('[gl-oo] imgurls', e);
        self.reply({ type: 'documentOpen', data: { type: 'imgurls', status: 'err', data: -1 } });
      });
      return;
    }
    if (cmd && (cmd.c === 'pathurl' || cmd.c === 'pathurls')) {
      // Địa chỉ của ảnh trong tài liệu (lưu ảnh ra tệp, sao chép ảnh)
      var one = function (p) { return new URL(BASE + 'gl/doc/' + encodeURIComponent(id) + '/' + String(p).split('/').map(encodeURIComponent).join('/'), location.href).href; };
      this.reply({ type: 'documentOpen', data: { type: cmd.c, status: 'ok', data: cmd.c === 'pathurl' ? one(cmd.data) : (cmd.data || []).map(one) } });
      return;
    }
    // Các lệnh còn lại (đổi tên, đặt mật khẩu, tải bản khác...) chưa hỗ trợ khi chạy trên máy
    this.reply({ type: 'documentOpen', data: { type: cmd && cmd.c, status: 'err', data: -1 } });
  };

  Socket.prototype.onMessage = function (m) {
    var st = this.st;
    switch (m.type) {
      case 'auth':
        this.onAuth(m);
        break;
      case 'isSaveLock':
        // Một lượt ghi thay đổi của trình soạn bắt đầu ở đây và kết thúc khi trình soạn nhận câu 'unSaveLock'
        st.saving = true;
        this.reply({ type: 'saveLock', saveLock: false });
        break;
      case 'saveChanges':
        st.changes += count(m.changes);
        if (m.endSaveChanges) this.reply({ type: 'unSaveLock', index: st.changes, syncChangesIndex: st.changes, time: Date.now() });
        else this.reply({ type: 'savePartChanges', changesIndex: st.changes });
        notifyHost('changes');
        break;
      case 'unLockDocument':
      // 'unSaveLock': trình soạn xin thôi ghi vì lúc được phép ghi thì nó đang bận việc khác (app vừa gọi xuất tệp để Lưu / In).
      // Phải trả lời như Document Server thật. Không trả lời thì trình soạn chờ mãi: từ đó không tự ghi thay đổi nữa và luôn báo
      // "đang có thay đổi", nên app không còn biết người dùng sửa thêm (không dấu chưa lưu, không tự động lưu, đóng không hỏi).
      case 'unSaveLock':
        this.reply({ type: 'unSaveLock', index: -1, syncChangesIndex: -1, time: -1 });
        break;
      case 'getLock': {
        var locks = {}, now = Date.now(), blocks = m.block || [];
        for (var i = 0; i < blocks.length; i++) {
          var b = blocks[i], key = b && typeof b === 'object' ? b.guid : b;
          locks[key] = { time: now, user: st.uid + st.indexUser, block: b };
        }
        this.reply({ type: 'getLock', locks: locks });
        break;
      }
      case 'openDocument':
        this.onCommand(m.message);
        break;
      case 'forceSaveStart': {
        // Nút Lưu của trình soạn: báo app lưu tệp (app gọi downloadAs rồi ghi ra máy), và báo trình soạn là đã xong
        var ft = Date.now();
        this.reply({ type: 'forceSaveStart', messages: { code: 0, time: ft } });
        this.reply({ type: 'forceSave', messages: { type: 1, time: ft, success: true } });
        notifyHost('save');
        break;
      }
      default:
        // cursor, message, meta, releaseLock, close, extendSession, authChangesAck, clientLog...: không cần trả lời
        break;
    }
  };

  window.io = function (a, b) { return new Socket(typeof a === 'object' ? a : b); };

  /* ---------- Phông chữ ---------- */
  // Giữ bản sao danh sách phông (sdkjs xoá window.__fonts_infos sau khi đọc) để vẽ ảnh xem trước tên phông
  var fontInfos = null;
  try {
    Object.defineProperty(window, '__fonts_infos', {
      configurable: true, enumerable: true,
      get: function () { return fontInfos; },
      set: function (v) { fontInfos = v; },
    });
  } catch (e) { /* bỏ qua */ }

  // Ảnh xem trước tên phông (fonts_thumbnail*.png.bin): mỗi phông một hàng 300x28 điểm ảnh (nhân theo tỉ lệ màn hình),
  // định dạng "mặt nạ alpha nén RLE" như web-apps/apps/common/main/lib/component/ComboBoxFonts.js đọc.
  // Document Server lập sẵn bằng allfontsgen; ở đây vẽ bằng canvas với phông đã cài trên máy.
  var thumbs = {};
  function thumbnailUrl(scale) {
    var ratio = parseFloat(scale || '1') || 1;
    if (thumbs[ratio]) return thumbs[ratio];
    var infos = fontInfos || [];
    var w = Math.round(300 * ratio), h = Math.round(28 * ratio), n = infos.length;
    if (!n) return null;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d', { willReadFrequently: true });
    var out = new Uint8Array(12 + w * h * n * 2), o = 12;
    var head = [w, h, n];
    for (var k = 0; k < 3; k++) { out[k * 4] = head[k] >>> 24 & 255; out[k * 4 + 1] = head[k] >>> 16 & 255; out[k * 4 + 2] = head[k] >>> 8 & 255; out[k * 4 + 3] = head[k] & 255; }
    for (var i = 0; i < n; i++) {
      var name = String(infos[i][0]);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#000';
      ctx.textBaseline = 'middle';
      ctx.font = Math.round(15 * ratio) + 'px "' + name.replace(/"/g, '') + '", "Segoe UI", Arial, sans-serif';
      ctx.fillText(name, Math.round(2 * ratio), Math.round(h / 2), w - 4 * ratio);
      var px = ctx.getImageData(0, 0, w, h).data, run = 0;
      for (var p = 3; p < px.length; p += 4) {
        var a = px[p];
        if (a === 0) { run++; if (run === 255) { out[o++] = 0; out[o++] = 255; run = 0; } continue; }
        if (run) { out[o++] = 0; out[o++] = run; run = 0; }
        out[o++] = a;
      }
      if (run) { out[o++] = 0; out[o++] = run; }
    }
    thumbs[ratio] = URL.createObjectURL(new Blob([out.subarray(0, o)], { type: 'application/octet-stream' }));
    return thumbs[ratio];
  }

  var xhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url) {
    var args = [].slice.call(arguments);
    if (typeof url === 'string') {
      var m = /fonts_thumbnail(?:_ea)?(?:@([\d.]+)x)?\.png\.bin(\?.*)?$/.exec(url);
      if (m) { var u = thumbnailUrl(m[1]); if (u) args[1] = u; }
      this.__glUrl = url;
    }
    return xhrOpen.apply(this, args);
  };

  /* ---------- Tải về / Lưu / In ---------- */
  var xhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (body) {
    var xhr = this, url = xhr.__glUrl || '';
    if (/\/downloadas\//.test(url)) {
      // Phần cuối: máy chủ trên máy đã đổi xong, kèm địa chỉ tệp kết quả. Document Server thật báo việc này qua ổ cắm.
      xhr.addEventListener('load', function () {
        var r = null;
        try { r = JSON.parse(xhr.responseText); } catch (e) { /* bỏ qua */ }
        if (r && r.gl && current) {
          current.reply({ type: 'documentOpen', data: { type: 'save', status: 'ok', data: new URL(r.gl.url, location.href).href, filetype: r.gl.filetype } });
        }
      });
    }
    // WebView2 không đọc được thân yêu cầu dạng Blob/File (ảnh chèn từ máy): đổi sang ArrayBuffer trước khi gửi
    if (typeof Blob !== 'undefined' && body instanceof Blob && body.arrayBuffer) {
      body.arrayBuffer().then(function (buf) { xhrSend.call(xhr, buf); }, function () { xhrSend.call(xhr, body); });
      return;
    }
    return xhrSend.apply(this, arguments);
  };

  /* ---------- Cầu nối với app GreenLight (khung cha, có thể khác nguồn) ---------- */
  function notifyHost(kind, extra) {
    try {
      var msg = { glOnlyoffice: kind, frame: window.name || null };
      if (extra) for (var k in extra) msg[k] = extra[k];
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, '*');
    } catch (e) { /* bỏ qua */ }
  }
  // Phím tắt của app (giống MS Office) bấm trong trình soạn: chuyển ra app GreenLight xử lý
  // (Lưu, Lưu Như, In, Mở, Mới, Đóng tab, Chuyển tab, Trợ giúp, thẻ Tệp). Giữ trùng APP_KEYS trong app/src/shortcuts.ts.
  // Ctrl+B/I/U, Ctrl+Z/Y, Ctrl+F/H... vẫn do trình soạn tự xử lý.
  var APP_KEYS = ['Ctrl+S', 'Ctrl+P', 'Ctrl+O', 'Ctrl+N', 'Ctrl+W', 'Ctrl+F4', 'Ctrl+F12', 'F12', 'Ctrl+Shift+S', 'Ctrl+F2',
    'Ctrl+Tab', 'Ctrl+Shift+Tab', 'F1', 'Alt+F'];
  // F5 / Ctrl+R làm tải lại khung trình soạn (mất văn bản đang mở): chặn
  var RELOAD_KEYS = ['F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+F5', 'Shift+F5'];
  function combo(e) {
    var k = e.key || '';
    if (k.length === 1) k = k.toUpperCase();
    return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+');
  }
  window.addEventListener('keydown', function (e) {
    var c = combo(e);
    if (RELOAD_KEYS.indexOf(c) >= 0) { e.preventDefault(); return; }
    // Ctrl+Shift+P của WebView2 mở thẳng hộp thoại in của hệ thống: chặn hành vi đó. Không chặn lan truyền: trình soạn vẫn nhận
    // phím này như trước (với ONLYOFFICE là chèn số trang tại con trỏ).
    if (c === 'Ctrl+Shift+P') { e.preventDefault(); return; }
    if (APP_KEYS.indexOf(c) < 0) return;
    e.preventDefault();
    e.stopPropagation();
    notifyHost('key', { key: e.key.length === 1 ? e.key.toLowerCase() : e.key, code: e.code, ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey, alt: e.altKey });
  }, true);

  /* ---------- Nút Dán và chuột phải > Dán ---------- */
  // Trang http không đọc được bảng tạm, nên hai lệnh này của ONLYOFFICE chỉ dán được thứ vừa chép trong chính khung này, và lần nào cũng
  // hiện hộp thoại "hãy dùng Ctrl+C, Ctrl+V". Mỗi tài liệu là một khung riêng, vì vậy app giữ nội dung vừa chép (Văn bản hoặc Bảng tính,
  // app/src/appClip.ts): khung báo cho app lúc chép, hỏi lại app lúc dán, rồi dán y như người dùng bấm Ctrl+V.
  // Trang đọc được bảng tạm (https, localhost) thì ONLYOFFICE tự làm đúng, không cần can thiệp.
  var ownPaste = !navigator.clipboard;
  if (ownPaste) {
    ['copy', 'cut'].forEach(function (type) {
      // Nghe ở window, sau khi trình soạn (nghe ở document) đã ghi nội dung vào sự kiện
      window.addEventListener(type, function (e) {
        var c = e.clipboardData, clip = c && { html: c.getData('text/html'), text: c.getData('text/plain') };
        if (clip && (clip.html || clip.text)) notifyHost('copied', { clip: clip });
      });
    });
    window.addEventListener('blur', function () { notifyHost('blur'); });
  }
  function hookPaste() {
    var a = api();
    if (!ownPaste || !a || a.glPaste) return;
    a.glPaste = true;
    // true: đã xử lý, giao diện không hiện hộp thoại nữa
    a.Paste = function () { notifyHost('paste'); return true; };
  }
  function pasteClip(clip) {
    var data = new DataTransfer();
    if (clip.html) data.setData('text/html', clip.html);
    if (clip.text) data.setData('text/plain', clip.text);
    window.focus();
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }

  /* ---------- In: mọi lệnh In của trình soạn mở trang In của GreenLight ---------- */
  // Nút In trên thanh công cụ và "In vùng chọn" ở menu chuột phải: trình soạn dựng tệp PDF rồi nạp nó vào khung ẩn
  // #id-print-frame để gọi hộp thoại in của trình duyệt (web-apps/apps/documenteditor/main/app/controller/Main.js, onPrintUrl).
  // Chặn đúng lúc khung ẩn nhận địa chỉ tệp PDF: không nạp, chỉ báo địa chỉ cho app. App mở trang In của mình với đúng tệp đó
  // (xem trước, chọn máy in...), nên "In vùng chọn" vẫn chỉ in vùng chọn. Ctrl+P đã được chuyển ra app ở trên.
  (function () {
    var src = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'src');
    if (src && src.get && src.set) {
      Object.defineProperty(HTMLIFrameElement.prototype, 'src', {
        configurable: true,
        enumerable: src.enumerable,
        get: function () { return src.get.call(this); },
        set: function (v) {
          if (this.id === 'id-print-frame') { notifyHost('print', { url: String(v) }); return; }
          src.set.call(this, v);
        },
      });
    }
    // Phòng khi có chỗ khác trong trình soạn gọi thẳng window.print(): cũng mở trang In của app (in cả tài liệu)
    window.print = function () { notifyHost('print'); };
  })();

  function api() { return window.Asc && window.Asc.editor ? window.Asc.editor : window.editor; }

  /* ---------- Ghi hết thay đổi trước khi app xuất tệp ---------- */
  // Trình soạn gom thay đổi rồi mới "ghi lên máy chủ" (khoảng 1-3 giây sau lần sửa cuối, lâu hơn khi khung đang bị ẩn), và chỉ báo
  // "tài liệu đã thay đổi" ở lần sửa đầu tiên sau mỗi lượt ghi. App xuất tệp để Lưu trong lúc còn thay đổi chưa ghi thì: lượt ghi
  // tới sau khi đã lưu xong làm thẻ hiện lại dấu chưa lưu dù tệp đã đủ, còn lần sửa ngay sau đó lại không được báo riêng.
  // Vì vậy trước mỗi lần xuất tệp app gửi lệnh 'flush': ghi hết thay đổi đang chờ rồi mới trả lời, để mọi tin báo thay đổi tới
  // sau đó đều là thay đổi thật sau lúc xuất tệp.
  //   state 'clean': không có gì chờ ghi; 'sent': vừa ghi xong; 'busy': lúc này trình soạn không ghi được (app cứ xuất tệp như cũ).
  var flushWaiters = [];
  function flushed() {
    var ws = flushWaiters; flushWaiters = [];
    for (var i = 0; i < ws.length; i++) { try { ws[i]('sent'); } catch (e) { console.error('[gl-oo]', e); } }
  }
  function flush(done) {
    var a = api(), modified = false;
    try { modified = !!(a && a.isDocumentModified()); } catch (e) { /* trình soạn chưa sẵn sàng */ }
    if (!modified) { done('clean'); return; }
    var started = false;
    try { started = a.asc_Save(true) === true; } catch (e) { console.error('[gl-oo] flush', e); }
    // Không bắt đầu được lượt mới mà cũng không có lượt nào đang chạy: trình soạn đang bận (đang tải ảnh, đang dán...), không chờ
    if (!started && !(current && current.st.saving)) { done('busy'); return; }
    flushWaiters.push(done);
  }
  // Phòng xa: bình thường trình soạn ghi thay đổi sau 1-3 giây. Nó báo "đang có thay đổi chưa ghi" suốt 6-9 giây liền (gõ không nghỉ,
  // đang mở khung sửa biểu đồ, hoặc bị kẹt vì một lý do chưa biết) thì cứ báo app là tài liệu đã thay đổi, rồi nhắc lại mỗi 9 giây.
  // Thà thẻ hiện dấu chưa lưu thừa còn hơn một lần sửa không được báo: không tự động lưu, đóng app không hỏi lưu.
  var modifiedChecks = 0;
  setInterval(function () {
    var a = api(), modified = false;
    try { modified = !!(a && a.isDocumentModified()); } catch (e) { /* trình soạn chưa sẵn sàng */ }
    modifiedChecks = modified ? modifiedChecks + 1 : 0;
    if (modifiedChecks && modifiedChecks % 3 === 0) notifyHost('changes');
  }, 3000);

  /* ---------- Giao diện: ẩn logo ONLYOFFICE trên thanh thẻ và thẻ Tệp của trình soạn ---------- */
  (function () {
    var css = document.createElement('style');
    // Logo trên thanh thẻ: LICENSE.txt của ONLYOFFICE 10.0.0 không đòi giữ logo ở đây, chỉ đòi giao diện có chỗ dễ thấy nêu nguồn gốc,
    // bản đã sửa đổi và giấy phép. Chỗ đó là Tệp > Tùy chọn > Thông tin ứng dụng (AboutBox trong app/src/App.tsx): đừng bỏ.
    // Đổi phiên bản ONLYOFFICE thì đọc lại phần Additional Terms ở cuối licenses/LICENSE.txt.
    css.textContent = 'section.logo,#header-logo{display:none!important}' +
      // Thẻ Tệp của trình soạn trùng với trang Tệp của GreenLight (Lưu, Lưu Như, In, Thông tin...): ẩn đi
      'li.ribtab[data-layout-name="toolbar-file"]{display:none!important}' +
      // Nút Giới thiệu (chữ i) ở thanh trái: logo, phiên bản và thông tin Ascensio System SIA đã nằm trong
      // Tệp > Tùy chọn > Thông tin ứng dụng của GreenLight
      '#left-btn-about{display:none!important}' +
      // Macro đã tắt (bộ cài không kèm trình soạn mã Monaco)
      '#slot-btn-macros,[data-layout-name="toolbar-view-macros"]{display:none!important}';
    (document.head || document.documentElement).appendChild(css);
  })();

  /* ---------- Danh sách ngôn ngữ của chữ (thanh trạng thái, thẻ Cộng tác, menu chuột phải): chỉ tiếng Việt và tiếng Anh ---------- */
  // web-apps dựng danh sách từ Common.util.LanguageInfo.getLanguages() (hơn 200 ngôn ngữ). Bọc hàm này để chỉ trả về
  // các mã trong GL_LANGS; tên của ngôn ngữ khác (tài liệu sẵn có chữ tiếng Pháp...) vẫn hiện đúng qua getLocalLanguageName.
  var GL_LANGS = { 'vi-VN': 1, 'en-US': 1, 'en-GB': 1 };
  (function () {
    var tries = 0;
    var timer = setInterval(function () {
      var li = window.Common && window.Common.util && window.Common.util.LanguageInfo;
      if (li && typeof li.getLanguages === 'function') {
        clearInterval(timer);
        var all = li.getLanguages, kept = null;
        li.getLanguages = function () {
          if (kept) return kept;
          var src = all.call(li), out = {};
          for (var code in src) {
            if (Object.prototype.hasOwnProperty.call(src, code) && src[code] && GL_LANGS[src[code][0]]) out[code] = src[code];
          }
          return (kept = out);
        };
      } else if (++tries > 3000) clearInterval(timer);
    }, 20);
  })();

  /* ---------- Tên kiểu (style) trong thư viện kiểu khi kiểu dùng phông tiếng Việt đời cũ ---------- */
  // Phông TCVN3 (.VnTime, .VnArial...) và VNI vẽ chữ có dấu ở các mã khác Unicode, nên tên kiểu như "Tiêu đề"
  // bị vẽ thành "Tiờu đề". fetch.mjs chèn lời gọi hàm này vào chỗ sdkjs vẽ ảnh xem trước của kiểu.
  var TCVN3 = 'àµ ả¶ ã· á¸ ạ¹ ằ» ẳ¼ ẵ½ ắ¾ ặÆ ầÇ ẩÈ ẫÉ ấÊ ậË èÌ ẻÎ ẽÏ éÐ ẹÑ ềÒ ểÓ ễÔ ếÕ ệÖ ì× ỉØ ĩÜ íÝ ịÞ òß ỏá õâ óã ọä ồå ổæ ỗç ốè ộé ờê ởë ỡì ớí ợî ùï ủñ ũò úó ụô ừõ ửö ữ÷ ứø ựù ỳú ỷû ỹü ýý ỵþ ă¨ â© êª ô« ơ¬ ư­ đ® Ă¡ Â¢ Ê£ Ô¤ Ơ¥ Ư¦ Đ§';
  var tcvn3 = null;
  // pr: định dạng chữ của kiểu (đối tượng nội bộ của sdkjs, tên thuộc tính đã bị nén): dò các chuỗi bên trong để tìm tên phông
  function legacyFont(pr) {
    var found = '', seen = [], budget = 300;
    (function walk(o, depth) {
      if (found || !o || typeof o !== 'object' || depth > 3 || seen.indexOf(o) >= 0 || --budget < 0) return;
      seen.push(o);
      for (var k in o) {
        var v;
        try { v = o[k]; } catch (e) { continue; }
        if (typeof v === 'string') { if (/^(\.Vn|VNI[- ]|VNtimes|Vn[A-Z])/.test(v)) { found = v; return; } }
        else if (v && typeof v === 'object') walk(v, depth + 1);
        if (found) return;
      }
    })(pr, 0);
    return found;
  }
  window.GL_OO_styleName = function (text, pr) {
    try {
      if (typeof text !== 'string' || !/[^\x00-\x7f]/.test(text)) return text;
      var font = typeof pr === 'string' ? pr : legacyFont(pr);
      if (!font) return text;
      if (/^\.Vn/i.test(font)) {
        if (!tcvn3) { tcvn3 = {}; TCVN3.split(' ').forEach(function (p) { tcvn3[p.charAt(0)] = p.charAt(1); }); }
        return text.normalize('NFC').replace(/[^\x00-\x7f]/g, function (c) {
          // Phông TCVN3 không có chữ hoa mang dấu thanh: dùng chữ thường tương ứng
          return tcvn3[c] || tcvn3[c.toLowerCase()] || c;
        });
      }
      // VNI và các bảng mã cũ khác: viết không dấu để không ra ký tự sai
      return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
    } catch (e) { /* giữ nguyên tên */ }
    return text;
  };

  /* ---------- Bảng thường đứng sau bảng nổi: không đè lên nhau (vá trong fetch.mjs, SDK_PATCHES) ----------
   * Như Word: bảng nổi còn chừa đủ chỗ bên cạnh thì bảng thường nằm cạnh nó, không đủ thì xuống dưới (hết trang thì sang trang sau).
   * Đơn vị mm. o: x, right = mép vùng chữ; y = chỗ định đặt; width = độ rộng khai báo (0 = tự động); grid = tổng các cột; row = chiều cao dòng đầu;
   * shrink = bảng tự co trong tài liệu kiểu Word 2010 trở về trước (trình soạn tự thu bảng vào chỗ còn lại);
   * floats = các bảng nổi đứng trước, đã đặt trên trang này, kèm khoảng cách tới chữ (l, t, r, b). */
  var MIN_ROW = 6, MIN_WIDTH = 25.4;
  window.GL_OO_tablePlace = function (o) {
    var res = { x: o.x, y: o.y, right: o.right };
    try {
      var need = (o.width || o.grid || o.right - o.x) + Math.max(0, o.indent);
      if (o.shrink) need = Math.min(need, MIN_WIDTH);
      var row = Math.max(o.row || 0, MIN_ROW);
      var boxes = o.floats.map(function (f) { return { left: f.x - f.l, top: f.y - f.t, right: f.x + f.w + f.r, bottom: f.y + f.h + f.b }; })
        .sort(function (p, q) { return p.top - q.top; });
      // Mỗi lần đẩy xuống là qua hẳn ít nhất một bảng nổi, nên số vòng không vượt số bảng nổi
      for (var turn = 0; turn <= boxes.length; turn++) {
        var x = o.x, right = o.right, below = 0;
        for (var i = 0; i < boxes.length && !below; i++) {
          var b = boxes[i];
          if (b.top >= res.y + row || b.bottom <= res.y + 0.01 || b.left >= right || b.right <= x) continue;
          var before = b.left - x, after = right - b.right;
          if (Math.max(before, after) < need - 0.1) below = b.bottom;
          else if (after >= before) x = b.right;
          else right = b.left;
        }
        if (!below) { res.x = x; res.right = right; break; }
        res.y = below + 0.02;
      }
    } catch (e) { /* giữ chỗ cũ */ }
    return res;
  };

  /* ---------- Trợ lý AI của GreenLight: đọc và sửa tài liệu theo lệnh từ app ---------- */
  function cleanHtml(h) {
    return String(h || '')
      .replace(/ class="docData;[^"]*"/g, '')
      .replace(/ style="([^"]*)"/g, function (_m, st) {
        var keep = st.split(';').map(function (x) { return x.trim(); }).filter(function (x) {
          return x && !/^mso-/i.test(x) && !/^border(-\w+)*:\s*none$/i.test(x) && !/^(margin-(top|bottom):0pt|color:#000000|font-size:1em)$/i.test(x)
            && !/\.\d{6,}/.test(x) || /^(text-align|font-weight|font-style|text-decoration|background)/i.test(x);
        });
        return keep.length ? ' style="' + keep.join(';') + '"' : '';
      });
  }
  function plain(h) {
    var d = document.implementation.createHTMLDocument('');
    d.body.innerHTML = String(h || '').replace(/<\/(p|h\d|li|tr|div)>/gi, '$&\n');
    return d.body.textContent || '';
  }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function paste(a, html) {
    a.pluginMethod_PasteHtml(String(html));
    // Dán HTML chạy không đồng bộ (ảnh phải nạp xong): chờ một nhịp rồi mới làm bước kế
    return wait(/<img/i.test(html) ? 1500 : 450);
  }
  var PAPER = { A4: [210, 297], A5: [148, 210], A3: [297, 420], Letter: [215.9, 279.4], Legal: [215.9, 355.6] };
  function pageInfo(a) {
    var p = a.asc_GetSectionProps(), w = p.get_W(), h = p.get_H(), land = w > h, name = 'custom';
    for (var k in PAPER) if (Math.abs(Math.min(w, h) - PAPER[k][0]) < 1 && Math.abs(Math.max(w, h) - PAPER[k][1]) < 1) name = k;
    var cm = function (v) { return Math.round(v) / 10; };
    return { paper: name, width_cm: cm(w), height_cm: cm(h), landscape: land,
      margins_cm: { top: cm(p.get_TopMargin()), bottom: cm(p.get_BottomMargin()), left: cm(p.get_LeftMargin()), right: cm(p.get_RightMargin()) } };
  }
  var aiOps = {
    read: function (a) {
      var sel = '';
      try { sel = String(a.pluginMethod_GetSelectedText({ Numbering: false, Math: false, NewLineSeparator: '\n', TableCellSeparator: '\t', TableRowSeparator: '\n', ParaSeparator: '\n', TabSymbol: '\t' }) || ''); } catch (e) { /* không có vùng chọn */ }
      return { html: cleanHtml(a.pluginMethod_GetFileHTML()), selection: sel, page: pageInfo(a) };
    },
    insert: function (a, x) {
      if (x.position === 'start') a.pluginMethod_MoveCursorToStart(true);
      else if (x.position === 'end') {
        a.pluginMethod_MoveCursorToEnd(true);
        // Dán vào cuối tài liệu: xuống dòng trước, nếu không khối đầu tiên (tiêu đề...) sẽ nhập vào đoạn cuối và đổi kiểu của đoạn đó
        if (/^\s*<(p|h\d|ul|ol|table|div|blockquote)\b/i.test(String(x.html))) {
          a.pluginMethod_PasteText('\n');
          return wait(300).then(function () { return paste(a, x.html); }).then(function () { return 'ok'; });
        }
      }
      return paste(a, x.html).then(function () { return 'ok'; });
    },
    replaceSelection: function (a, x) { return paste(a, x.html).then(function () { return 'ok'; }); },
    replaceAll: function (a, x) {
      a.asc_EditSelectAll();
      return paste(a, x.html).then(function () { return 'ok'; });
    },
    findReplace: function (a, x) {
      var find = String(x.find || ''), cs = x.matchCase === true;
      if (!find) throw new Error('"find" is empty');
      var text = plain(a.pluginMethod_GetFileHTML()), f = find, n = 0;
      if (!cs) { text = text.toLocaleLowerCase('vi'); f = f.toLocaleLowerCase('vi'); }
      for (var i = text.indexOf(f); i >= 0; i = text.indexOf(f, i + f.length)) n++;
      if (!n) return 'No matches found.';
      a.pluginMethod_SearchAndReplace({ searchString: find, replaceString: String(x.replace == null ? '' : x.replace), matchCase: cs });
      return wait(200).then(function () { return 'Replaced ' + n + ' occurrence(s).'; });
    },
    pageGet: function (a) { return pageInfo(a); },
    pageSet: function (a, x) {
      var cur = a.asc_GetSectionProps(), land = cur.get_W() > cur.get_H();
      if (x.paper && PAPER[x.paper]) {
        var s = PAPER[x.paper];
        a.change_DocSize(land ? s[1] : s[0], land ? s[0] : s[1]);
      }
      if (typeof x.landscape === 'boolean' && x.landscape !== land) a.change_PageOrient(!x.landscape);
      var p = new window.Asc.CDocumentSectionProps(), any = false;
      [['margin_top', 'put_TopMargin'], ['margin_bottom', 'put_BottomMargin'], ['margin_left', 'put_LeftMargin'], ['margin_right', 'put_RightMargin']].forEach(function (m) {
        var v = Number(x[m[0]]);
        if (v >= 0 && x[m[0]] != null && isFinite(v)) { p[m[1]](v * 10); any = true; }
      });
      if (any) a.asc_SetSectionProps(p);
      return wait(150).then(function () { return pageInfo(a); });
    },
  };

  /* ---------- Trợ lý AI: thao tác trên nội dung có sẵn (định dạng chữ tìm được, bảng, hình ảnh) ----------
     Chạy bằng callCommand của trình soạn (cùng đường với plugin/macro): hàm dưới đây được đổi thành chuỗi và chạy trong
     phạm vi của sdk, nơi có đối tượng Api của ONLYOFFICE Document Builder. Vì vậy hàm KHÔNG được dùng biến nào bên ngoài;
     dữ liệu vào nằm ở Asc.scope. Mỗi lệnh là một bước Hoàn tác (Ctrl+Z). */
  function glCommand() {
    var s = Asc.scope, x = s.x || {}, doc = Api.GetDocument();
    function has(v) { return v !== undefined && v !== null; }
    function clip(t, n) { t = String(t || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+$/, ''); return t.length > n ? t.slice(0, n) + '…' : t; }
    function ranges() {
      var rs;
      if (x.find) rs = doc.Search(String(x.find), x.matchCase === true) || [];
      else {
        var r = doc.GetRangeBySelect();
        rs = r && String(r.GetText() || '').replace(/[\r\n]/g, '') ? [r] : [];
        if (!rs.length) throw new Error('Nothing is selected: give "find" or ask the user to select the text first.');
      }
      if (x.occurrence > 0) rs = rs.slice(x.occurrence - 1, x.occurrence);
      return rs;
    }
    // Thuộc tính chữ dùng chung cho vùng chữ (ApiRange) và ô bảng (qua ApiTextPr)
    function textProps(o) {
      if (typeof x.bold === 'boolean') o.SetBold(x.bold);
      if (typeof x.italic === 'boolean') o.SetItalic(x.italic);
      if (typeof x.underline === 'boolean') o.SetUnderline(x.underline);
      if (typeof x.strikeout === 'boolean') o.SetStrikeout(x.strikeout);
      if (x.color) o.SetColor(x.color[0], x.color[1], x.color[2], false);
      if (x.fontSize > 0) o.SetFontSize(Math.round(x.fontSize * 2));
      if (x.fontFamily) o.SetFontFamily(String(x.fontFamily));
      if (x.highlightName) { o.SetHighlight(x.highlightName); if (x.highlightName === 'none') o.SetShd('nil', 255, 255, 255); }
      else if (x.highlight) o.SetShd('clear', x.highlight[0], x.highlight[1], x.highlight[2]);
    }
    function table() {
      var all = doc.GetAllTables(), n = Number(x.table) || 1;
      if (!all.length) throw new Error('The document has no table.');
      if (n < 1 || n > all.length) throw new Error('No table ' + n + ': the document has ' + all.length + ' table(s).');
      return all[n - 1];
    }
    function cellOf(t, r, c) {
      var rows = t.GetRowsCount();
      if (!(r >= 1 && r <= rows)) throw new Error('Row ' + r + ' is outside the table (' + rows + ' rows).');
      var row = t.GetRow(r - 1), n = row.GetCellsCount();
      if (!(c >= 1 && c <= n)) throw new Error('Column ' + c + ' is outside row ' + r + ' (' + n + ' cells).');
      return row.GetCell(c - 1);
    }
    function tableInfo(t, i, full) {
      var rows = t.GetRowsCount(), o = { table: i + 1, rows: rows, columns: rows ? t.GetRow(0).GetCellsCount() : 0 };
      if (full) {
        o.cells = [];
        for (var r = 0; r < rows && r < 40; r++) {
          var row = t.GetRow(r), line = [];
          for (var c = 0; c < row.GetCellsCount(); c++) line.push(clip(row.GetCell(c).GetText(), 40));
          o.cells.push(line);
        }
        if (rows > 40) o.note = 'Only the first 40 rows are listed.';
      }
      return o;
    }
    function drawings() { return doc.GetAllDrawingObjects() || []; }
    function drawingInfo(d, i) {
      var near = '';
      try { var p = d.GetParentParagraph(); near = clip(p.GetText(), 60); if (!near && p.GetPrevious()) near = 'after: ' + clip(p.GetPrevious().GetText(), 60); } catch (e) { /* hình trong khung chữ */ }
      var o = { image: i + 1, type: d.GetClassType(), width_px: Math.round(d.GetWidth() / 9525), height_px: Math.round(d.GetHeight() / 9525), paragraph: near };
      try { if (d.GetParentTable()) o.in_table = true; } catch (e) { /* bỏ qua */ }
      return o;
    }
    function border(set) {
      var b = x.border, on = b.style !== 'none', k = b.color || [0, 0, 0];
      set(on ? (b.style || 'single') : 'none', on ? Math.max(2, Math.round((b.size > 0 ? b.size : 0.5) * 8)) : 0, 0, k[0], k[1], k[2]);
    }
    try {
      switch (s.op) {
        case 'formatText': {
          var rs = ranges();
          rs.forEach(textProps);
          return { count: rs.length, sample: rs.slice(0, 3).map(function (r) { return clip(r.GetText(), 60); }) };
        }
        case 'formatParagraphs': {
          var ps = [], seen = {};
          if (x.all) ps = doc.GetAllParagraphs();
          else ranges().forEach(function (r) { (r.GetAllParagraphs() || []).forEach(function (p) { var id = p.GetInternalId(); if (!seen[id]) { seen[id] = 1; ps.push(p); } }); });
          var style = null;
          if (x.style) {
            style = doc.GetStyle(String(x.style));
            if (!style) throw new Error('No paragraph style named "' + x.style + '". Styles: ' + doc.GetAllStyles().filter(function (st) { return st.GetType() === 'paragraph'; }).map(function (st) { return st.GetName(); }).slice(0, 40).join(', '));
          }
          ps.forEach(function (p) {
            if (style) p.SetStyle(style);
            if (x.align) p.SetJc(x.align);
            if (x.lineSpacing > 0) p.SetSpacingLine(Math.round(x.lineSpacing * 240), 'auto');
            if (has(x.spaceBefore)) p.SetSpacingBefore(Math.round(x.spaceBefore * 20));
            if (has(x.spaceAfter)) p.SetSpacingAfter(Math.round(x.spaceAfter * 20));
            if (has(x.indentFirstLine)) p.SetIndFirstLine(Math.round(x.indentFirstLine * 567));
            if (has(x.indentLeft)) p.SetIndLeft(Math.round(x.indentLeft * 567));
          });
          return { count: ps.length };
        }
        case 'tables': return doc.GetAllTables().map(function (t, i) { return tableInfo(t, i, true); });
        case 'tableEdit': {
          var t = table(), n = Math.max(1, Math.round(Number(x.count) || 1)), i, r, c;
          var row = Math.round(Number(x.row) || 0), col = Math.round(Number(x.column) || 0);
          switch (x.action) {
            case 'insert_rows': cellOf(t, row || t.GetRowsCount(), 1).AddRows(n, x.before === true); break;
            case 'delete_rows':
              if (!row) throw new Error('"row" is required.');
              if (row + n - 1 > t.GetRowsCount()) throw new Error('The table has only ' + t.GetRowsCount() + ' rows.');
              if (n >= t.GetRowsCount()) throw new Error('That would delete every row: use action "delete_table" instead.');
              for (i = 0; i < n; i++) t.RemoveRow(cellOf(t, row, 1));
              break;
            case 'insert_columns': cellOf(t, 1, col || t.GetRow(0).GetCellsCount()).AddColumns(n, x.before === true); break;
            case 'delete_columns':
              if (!col) throw new Error('"column" is required.');
              if (col + n - 1 >= t.GetRow(0).GetCellsCount() && col === 1) throw new Error('That would delete every column: use action "delete_table" instead.');
              for (i = 0; i < n; i++) t.RemoveColumn(cellOf(t, 1, col));
              break;
            case 'set_cells':
              if (!x.values || !x.values.length) throw new Error('"values" must be rows of cell texts.');
              for (r = 0; r < x.values.length; r++) for (c = 0; c < (x.values[r] || []).length; c++) {
                if (has(x.values[r][c])) cellOf(t, (row || 1) + r, (col || 1) + c).SetText(String(x.values[r][c]));
              }
              break;
            case 'merge_cells': {
              var list = [], r2 = Math.round(Number(x.row2) || row), c2 = Math.round(Number(x.column2) || col);
              if (!row || !col) throw new Error('"row" and "column" are required.');
              for (r = row; r <= r2; r++) for (c = col; c <= c2; c++) list.push(cellOf(t, r, c));
              if (list.length < 2) throw new Error('Give row2/column2 to merge at least two cells.');
              if (!t.MergeCells(list)) throw new Error('These cells cannot be merged.');
              break;
            }
            case 'delete_table': t.Delete(); return { deleted: true, tables_left: doc.GetAllTables().length };
            default: throw new Error('Unknown action ' + x.action);
          }
          return tableInfo(t, (Number(x.table) || 1) - 1, false);
        }
        case 'tableFormat': {
          var tb = table(), rows = tb.GetRowsCount(), whole = !x.row && !x.column && !x.row2 && !x.column2;
          var r0 = Math.round(Number(x.row) || 1), r1 = Math.round(Number(x.row2) || (x.row ? x.row : rows)), count = 0;
          var pr = null;
          if (typeof x.bold === 'boolean' || typeof x.italic === 'boolean' || typeof x.underline === 'boolean' || typeof x.strikeout === 'boolean' || x.color || x.fontSize > 0 || x.fontFamily) {
            pr = Api.CreateTextPr();
            var hl = x.highlight, hn = x.highlightName; x.highlight = null; x.highlightName = null; textProps(pr); x.highlight = hl; x.highlightName = hn;
          }
          if (r0 < 1 || r1 > rows || r1 < r0) throw new Error('Rows ' + r0 + '-' + r1 + ' are outside the table (' + rows + ' rows).');
          for (var rr = r0; rr <= r1; rr++) {
            var line = tb.GetRow(rr - 1), nc = line.GetCellsCount();
            var c0 = Math.round(Number(x.column) || 1), c1 = Math.min(nc, Math.round(Number(x.column2) || (x.column ? x.column : nc)));
            if (has(x.rowHeight)) line.SetHeight('atLeast', Math.round(x.rowHeight * 56.7));
            for (var cc = c0; cc <= c1; cc++) {
              var cell = line.GetCell(cc - 1); count++;
              if (x.backgroundNone) cell.SetShd('nil', 255, 255, 255);
              else if (x.background) cell.SetShd('clear', x.background[0], x.background[1], x.background[2]);
              if (pr) cell.SetTextPr(pr);
              if (x.align) (cell.GetContent().GetAllParagraphs() || []).forEach(function (p) { p.SetJc(x.align); });
              if (x.verticalAlign) cell.SetVerticalAlign(x.verticalAlign);
              if (has(x.width)) cell.SetWidth('twips', Math.round(x.width * 56.7));
              if (x.border) {
                border(function (a1, a2, a3, a4, a5, a6) { cell.SetCellBorderTop(a1, a2, a3, a4, a5, a6); cell.SetCellBorderBottom(a1, a2, a3, a4, a5, a6); cell.SetCellBorderLeft(a1, a2, a3, a4, a5, a6); cell.SetCellBorderRight(a1, a2, a3, a4, a5, a6); });
              }
            }
          }
          if (whole && x.border) border(function (a1, a2, a3, a4, a5, a6) { tb.SetTableBorderAll(a1, a2, a3, a4, a5, a6); });
          if (whole && x.tableAlign) tb.SetJc(x.tableAlign);
          return { cells: count };
        }
        case 'images': return drawings().map(drawingInfo);
        case 'imageEdit': {
          var ds = drawings(), k = Math.round(Number(x.image) || 1);
          if (!ds.length) throw new Error('The document has no picture.');
          if (k < 1 || k > ds.length) throw new Error('No picture ' + k + ': the document has ' + ds.length + ' picture(s)/drawing(s).');
          var d = ds[k - 1];
          if (x.remove) { d.Delete(); return { deleted: true, images_left: drawings().length }; }
          var w = d.GetWidth(), h = d.GetHeight();
          if (x.width > 0 || x.height > 0) {
            var nw = x.width > 0 ? x.width * 9525 : (x.height * 9525 * w) / h, nh = x.height > 0 ? x.height * 9525 : (x.width * 9525 * h) / w;
            d.SetSize(Math.round(nw), Math.round(nh));
          }
          if (x.wrap) d.SetWrappingStyle(x.wrap);
          if (x.align) {
            // Không có hàm đọc kiểu bao chữ hiện tại: hình nổi (wrap khác inline) căn theo cột chữ, còn lại căn cả đoạn chứa hình
            if (x.wrap && x.wrap !== 'inline') d.SetHorAlign('column', x.align);
            else { var pp = d.GetParentParagraph(); if (pp) pp.SetJc(x.align); }
          }
          if (has(x.x)) d.SetHorPosition('column', Math.round(x.x * 36000));
          if (has(x.y)) d.SetVerPosition('paragraph', Math.round(x.y * 36000));
          if (has(x.rotation)) d.SetRotation(Number(x.rotation));
          if (typeof x.flipH === 'boolean') d.SetHorFlip(x.flipH);
          if (typeof x.flipV === 'boolean') d.SetVertFlip(x.flipV);
          return drawingInfo(d, k - 1);
        }
        case 'cursorAfter': {
          // Đặt con trỏ vào cuối đoạn chứa chữ tìm được (để chèn nội dung / hình ngay sau đó)
          var found = doc.Search(String(x.find), x.matchCase === true) || [];
          if (!found.length) return { count: 0 };
          var para = found[Math.max(0, (x.occurrence || 1) - 1)] || found[0];
          para = para.GetAllParagraphs()[0];
          var pr2 = para.GetRange();
          pr2.MoveCursorToPos(pr2.GetEndPos() - pr2.GetStartPos()); // vị trí tính trong vùng: đây là cuối đoạn
          return { count: found.length };
        }
      }
      throw new Error('Unknown command ' + s.op);
    } catch (e) { return { error: String((e && e.message) || e) }; }
  }
  var HIGHLIGHTS = ['black', 'blue', 'cyan', 'green', 'magenta', 'red', 'yellow', 'white', 'darkBlue', 'darkCyan', 'darkGreen', 'darkMagenta', 'darkRed', 'darkYellow', 'darkGray', 'lightGray', 'none'];
  var COLOR_NAMES = { black: '000000', white: 'ffffff', red: 'ff0000', green: '00b050', blue: '0070c0', yellow: 'ffff00', orange: 'ffc000', purple: '7030a0', gray: '808080', grey: '808080', pink: 'ff99cc', brown: '7b3f00', cyan: '00ffff', magenta: 'ff00ff' };
  /** '#RRGGBB' / '#RGB' / 'rgb(r,g,b)' / tên màu -> [r, g, b] */
  function rgbOf(v, key) {
    var t = String(v).trim().toLowerCase(), m;
    if (COLOR_NAMES[t]) t = '#' + COLOR_NAMES[t];
    if ((m = /^#?([0-9a-f]{6})$/.exec(t))) { var n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
    if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(t))) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
    if ((m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(t))) return [+m[1], +m[2], +m[3]];
    throw new Error('"' + key + '" must be a color like #RRGGBB (got "' + v + '")');
  }
  /** Đổi tham số màu của AI sang dạng hàm lệnh dùng được (hàm lệnh không gọi được mã ở đây) */
  function colorArgs(x) {
    var o = {}, k;
    for (k in x) o[k] = x[k];
    if (o.color != null && o.color !== '') o.color = rgbOf(o.color, 'color'); else delete o.color;
    if (o.highlight != null && o.highlight !== '') {
      var h = String(o.highlight).trim(), name = HIGHLIGHTS.filter(function (n) { return n.toLowerCase() === h.toLowerCase(); })[0];
      if (name) { o.highlightName = name; delete o.highlight; } else o.highlight = rgbOf(h, 'highlight');
    } else delete o.highlight;
    if (o.background != null && o.background !== '') {
      if (/^(none|transparent)$/i.test(String(o.background).trim())) { o.backgroundNone = true; delete o.background; } else o.background = rgbOf(o.background, 'background');
    } else delete o.background;
    if (o.border && typeof o.border === 'object') {
      o.border = { style: o.border.style, size: Number(o.border.size) || 0, color: o.border.color ? rgbOf(o.border.color, 'border.color') : null };
    } else delete o.border;
    return o;
  }
  function command(a, op, x) {
    return new Promise(function (resolve, reject) {
      if (typeof a.callCommand !== 'function') { reject(new Error('This editor build cannot run document commands.')); return; }
      var timer = setTimeout(function () { reject(new Error('The editor did not answer (is the document read-only?).')); }, 15000);
      window.Asc.scope = { op: op, x: x || {} };
      a.callCommand(glCommand, true, function (r) {
        clearTimeout(timer);
        if (r && r.onlyoffice_id_error_message) reject(new Error('The editor refused the change (the document or this part of it is locked or read-only).'));
        else if (r && r.error) reject(new Error(r.error));
        else resolve(r);
      });
    });
  }
  aiOps.formatText = function (a, x) { return command(a, 'formatText', colorArgs(x)); };
  aiOps.formatParagraphs = function (a, x) { return command(a, 'formatParagraphs', x); };
  aiOps.tables = function (a) { return command(a, 'tables'); };
  aiOps.tableEdit = function (a, x) { return command(a, 'tableEdit', x); };
  aiOps.tableFormat = function (a, x) { return command(a, 'tableFormat', colorArgs(x)); };
  aiOps.images = function (a) { return command(a, 'images'); };
  aiOps.imageEdit = function (a, x) { return command(a, 'imageEdit', x); };
  // Chèn nội dung (thường là hình) ngay sau đoạn chứa chữ tìm được
  aiOps.insertAfter = function (a, x) {
    return command(a, 'cursorAfter', x).then(function (r) {
      if (!r || !r.count) return 'No matches found for "' + x.find + '": nothing was inserted.';
      a.pluginMethod_PasteText('\n');
      return wait(300).then(function () { return paste(a, x.html); }).then(function () { return 'ok'; });
    });
  };

  /* ---------- Thay trang trắng của khung dựng sẵn bằng tài liệu thật ---------- */
  // Khung dựng sẵn (app/src/ooFrames.ts) đã mở một trang trắng nên thanh công cụ, phông chữ... đều sẵn sàng. Tài liệu thật thay vào bằng
  // đúng hàm mà ONLYOFFICE dùng khi tệp trên máy chủ có bản mới (refreshFile, từ bản 9.0): giữ giao diện, đóng tài liệu cũ, mở ổ cắm
  // mới. Hàm đó giữ định dạng và quyền của tài liệu trước, nên đổi hai thứ này trước khi gọi. Nó cũng không báo lại onDocumentReady
  // (giao diện chỉ báo một lần), nên tự báo 'swapped' khi nội dung đã hiện.
  function swap(doc) {
    var tries = 0;
    (function start() {
      var ui = window.DE && window.DE.getController('Toolbar');
      // Trang trắng vừa hiện: giao diện còn tạo nốt các nút trong khoảng 50 ms (sự kiện document:ready), chờ xong mới thay
      if (!(ui && ui._isDocReady) && ++tries < 250) { setTimeout(start, 20); return; }
      try {
        var a = api(), main = window.DE.getController('Main');
        var shown = function () {
          if (!current || current.st.docId !== doc.key) return;
          a.asc_unregisterCallback('asc_onDocumentContentReady', shown);
          perDocument(a, main);
          notifyHost('swapped', { id: doc.key });
        };
        a.asc_registerCallback('asc_onDocumentContentReady', shown);
        main.document = doc;
        main.onRefreshFile({ document: doc });
      } catch (err) {
        console.error('[gl-oo] swap', err);
        notifyHost('swapfail', { id: doc && doc.key, error: String((err && err.message) || err) });
      }
    })();
  }
  // Những thứ giao diện chỉ đọc một lần lúc tài liệu đầu tiên hiện ra (app:ready, document:ready): đọc lại cho tài liệu vừa thay vào
  function perDocument(a, main) {
    var each = [
      // Tài liệu được bảo vệ (chỉ đọc, chỉ nhận xét, chỉ điền biểu mẫu...): khoá nút và báo cho người dùng
      function () {
        var protection = window.DE.getController('DocProtection');
        protection.onChangeProtectDocument();
        protection.onAppReady(main.appOptions);
      },
      // Theo dõi thay đổi đang bật, tài liệu có sẵn các thay đổi chưa duyệt
      function () {
        var review = window.DE.getController('Common.Controllers.ReviewChanges');
        review.onApiTrackRevisionsChange(a.asc_GetLocalTrackRevisions(), a.asc_GetGlobalTrackRevisions());
        review.view.markChanges(!!a.asc_HaveRevisionsChanges());
        var bar = window.DE.getController('Statusbar');
        if (a.asc_IsTrackRevisions() && !window.Common.localStorage.getBool('de-hidden-status') && !window.Common.localStorage.getBool('de-track-changes-tip')) {
          bar.changesTooltip = bar.changesTooltip || bar.createChangesTip(bar.textTrackChanges, 'de-track-changes-tip');
          bar.hideTips();
          bar.changesTooltip.show();
        }
      },
      // Nhận xét có sẵn trong tệp không phải nhận xét người khác vừa thêm: bỏ chấm "có nhận xét mới" ở thanh trái
      function () { window.DE.getController('LeftMenu').leftMenu.btnComments.$el.removeClass('notify'); },
      // Chữ ký số trong tệp
      function () { var s = window.DE.getController('RightMenu').rightmenu.signatureSettings; if (s) s.onDocumentReady(); },
    ];
    for (var i = 0; i < each.length; i++) { try { each[i](); } catch (err) { console.error('[gl-oo] swap', i, err); } }
  }

  // Lệnh từ app: Hoàn tác / Làm lại trên thanh Truy nhập Nhanh, và các lệnh của Trợ lý AI (có trả lời)
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || typeof e.data.glHost !== 'string') return;
    var a = api(), d = e.data;
    if (d.glHost === 'ai') {
      var done = function (result, error) { notifyHost('ai', { id: d.id, result: result, error: error }); };
      try {
        if (!a) throw new Error('The document is still loading.');
        var op = aiOps[d.op];
        if (!op) throw new Error('Unknown command ' + d.op);
        Promise.resolve(op(a, d.args || {})).then(function (r) { done(r); }, function (err) { done(undefined, String((err && err.message) || err)); });
      } catch (err) { done(undefined, String((err && err.message) || err)); }
      return;
    }
    if (d.glHost === 'flush') { flush(function (state) { notifyHost('flushed', { id: d.id, state: state }); }); return; }
    if (d.glHost === 'swap') { swap(d.doc); return; }
    if (d.glHost === 'paste') { if (a && d.clip) pasteClip(d.clip); return; }
    if (!a) return;
    try {
      if (d.glHost === 'undo') a.Undo();
      else if (d.glHost === 'redo') a.Redo();
    } catch (err) { console.error('[gl-oo]', err); }
  });
  // app.js nạp hơn 160 tệp cùng lúc và để chúng chạy theo thứ tự về tới. Nhiều tệp trong đó dùng năm thứ dưới đây mà không khai báo
  // với RequireJS: tệp nền về chậm (ổ đĩa chậm, phần mềm diệt vi-rút quét lần đầu...) thì tệp dùng nó báo lỗi, khung dừng giữa chừng
  // và tài liệu không bao giờ mở xong. Nạp xong tệp nền rồi mới nạp phần còn lại. fetch.mjs đổi lời gọi require trong app.js sang hàm này.
  // Kiểm lại bằng onlyoffice/test/load-order.mjs khi đổi phiên bản ONLYOFFICE.
  var FIRST = ['common/main/lib/util/utils', 'common/main/lib/component/BaseView', 'common/main/lib/mods/tooltip', 'common/main/lib/controller/Desktop', 'common/main/lib/component/Window'];
  window.GL_OO_require = function (mods, done) {
    window.require(FIRST, function () { window.require(mods, done); });
  };

  window.GLOO = { api: api };
})();
