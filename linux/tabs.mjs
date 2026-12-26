// Nhiều cửa sổ và việc chuyển thẻ tài liệu giữa các cửa sổ, cùng cách làm và cùng tin nhắn với desktop/Windows.cs
// (giải thích ở đầu app/src/windows.ts). Toạ độ giao diện gửi là điểm ảnh thật tính từ góc vùng trang; Electron dùng điểm ảnh
// logic (DIP) của màn hình, nên chia và nhân theo tỉ lệ của màn hình chứa cửa sổ.
import { BrowserWindow, screen } from 'electron';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export function createTabs({ wins, Win, commands, from64, isId, log, FILE_ORIGIN, CORS, here }) {
  const transfers = new Map();
  const liveKeys = new Map();          // khoá tự động lưu -> cửa sổ đang dùng
  const offered = new Set();           // các bản bỏ lại đã đem ra hỏi khôi phục trong lần chạy này
  let ghost = null, hover = null;

  const scaleOf = (w) => screen.getDisplayMatching(w.bw.getBounds()).scaleFactor || 1;
  const toScreen = (w, m) => { const b = w.bw.getContentBounds(), s = scaleOf(w); return { x: Math.round(b.x + Number(m.cx || 0) / s), y: Math.round(b.y + Number(m.cy || 0) / s) }; };
  const toClient = (w, p) => { const b = w.bw.getContentBounds(), s = scaleOf(w); return { x: Math.round((p.x - b.x) * s), y: Math.round((p.y - b.y) * s) }; };
  const contains = (b, p) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  /** Cửa sổ GreenLight nằm trên cùng tại một điểm (wins xếp theo lần dùng gần nhất, cửa sổ cuối nằm trên) */
  const windowAt = (p) => wins.findLast((w) => w.alive && w.bw.isVisible() && !w.bw.isMinimized() && contains(w.bw.getBounds(), p)) ?? null;
  const url = (ref) => `${FILE_ORIGIN}/tab/${ref}`;
  const drop = (tr) => { transfers.delete(tr.ref); tr.data = null; };
  const done = (tr, ok, error = '') => tr.source?.post({ type: 'tab-done', ref: tr.ref, ok, error });
  const releaseKeys = (w) => { for (const [k, v] of liveKeys) if (v === w) liveKeys.delete(k); };

  function broadcast() {
    const total = wins.reduce((n, w) => n + w.dirty, 0);
    for (const w of wins) if (w.appReady) w.post({ type: 'win-info', wins: wins.length, otherDirty: total - w.dirty });
  }
  function newTransfer(source, target, name = '') {
    const tr = { ref: randomUUID().replaceAll('-', ''), source, target, name, data: null, given: false, sent: false };
    transfers.set(tr.ref, tr);
    return tr;
  }
  function sendTake(tr) {
    const w = tr.target;
    if (!w.appReady || tr.sent) return;
    tr.sent = true;
    w.post({ type: 'tab-take', ref: tr.ref, name: tr.name, path: tr.path, mode: tr.mode, direct: tr.direct, dirty: tr.dirty, key: tr.key, ...(tr.empty ? { empty: true } : { url: url(tr.ref) }) });
  }

  /* ---------- Hình thẻ đi theo chuột ---------- */
  const BADGE = { writer: ['W', '#2b6cb0'], sheets: ['E', '#1e7a3c'], slides: ['P', '#c2551f'], pdf: ['PDF', '#b42318'], image: ['IMG', '#0d7a6f'], archive: ['ZIP', '#8a5314'] };
  function showGhost(p, name, kind) {
    if (!ghost || ghost.isDestroyed()) {
      ghost = new BrowserWindow({ width: 260, height: 34, frame: false, transparent: true, resizable: false, focusable: false, skipTaskbar: true, alwaysOnTop: true, show: false, hasShadow: false,
        type: 'notification', webPreferences: { sandbox: true, contextIsolation: true } });
      ghost.setIgnoreMouseEvents(true);
      ghost.loadFile(path.join(here, 'ghost.html'));
    }
    if (name != null) {
      const [badge, color] = BADGE[kind] ?? ['', '#808080'];
      const set = () => ghost.webContents.executeJavaScript(`setTab(${JSON.stringify({ name, badge, color })})`).catch(() => {});
      if (ghost.webContents.isLoading()) ghost.webContents.once('did-finish-load', set); else set();
    }
    ghost.setPosition(p.x + 12, p.y + 16);
    if (!ghost.isVisible()) ghost.showInactive();
  }
  const hideGhost = () => { if (ghost && !ghost.isDestroyed()) ghost.hide(); };
  const clearHover = () => { const w = hover; hover = null; w?.post({ type: 'tab-hover', off: true }); };

  /** Cửa sổ kia che chính chỗ này của cửa sổ nguồn, hoặc con trỏ nằm trên hàng thẻ của nó (khoảng giống stripDropIndex trong DocTabs.tsx) */
  const coversStrip = (w, over, p) => { const y = p.y - over.bw.getContentBounds().y; return contains(w.bw.getContentBounds(), p) || (y >= -4 && y <= 46); };

  /** Đặt cửa sổ sao cho chỗ thẻ bị nắm nằm đúng dưới con trỏ, luôn chừa thanh tiêu đề trong vùng làm việc */
  function boundsUnder(p, m, w, size) {
    const s = scaleOf(w), wa = screen.getDisplayNearestPoint(p).workArea;
    const width = Math.min(size.width, wa.width), height = Math.min(size.height, wa.height);
    const x = Math.round(p.x - Number(m.tx || 0) / s), y = Math.round(p.y - Number(m.ty || 0) / s);
    return { x: Math.max(wa.x - width + 220, Math.min(x, wa.x + wa.width - 220)), y: Math.max(wa.y, Math.min(y, wa.y + wa.height - 60)), width, height };
  }
  function cascade(w) {
    const b = w.normal, wa = screen.getDisplayMatching(w.bw.getBounds()).workArea;
    const width = Math.min(b.width, wa.width), height = Math.min(b.height, wa.height);
    let x = b.x + 32, y = b.y + 32;
    if (x + width > wa.x + wa.width) x = wa.x;
    if (y + height > wa.y + wa.height) y = wa.y;
    return { x: Math.max(wa.x, x), y: Math.max(wa.y, y), width, height };
  }

  Object.assign(commands, {
    'win-docs'(w, m) {
      w.dirty = Number(m.dirty) || 0;
      w.docPaths = new Set(from64(m.paths64).split('\n').filter(Boolean));
      broadcast();
    },
    'tab-drag'(w, m) {
      if (!['out', 'move', 'over'].includes(m.state)) { hideGhost(); clearHover(); return; }
      const p = toScreen(w, m);
      let over = windowAt(p);
      if (over === w || !over?.appReady) over = null;
      w.post({ type: 'tab-over', on: !!over && coversStrip(w, over, p) });
      if (m.state === 'over') return;
      showGhost(p, m.state === 'out' ? from64(m.name64) : null, m.kind);
      if (hover !== over) { clearHover(); hover = over; }
      if (over) over.post({ type: 'tab-hover', ...toClient(over, p) });
    },
    async 'tab-drop'(w, m) {
      if (!isId(m.id)) return;
      hideGhost(); clearHover();
      let how = 'none', tr = null;
      try {
        const menu = m.menu === '1', name = from64(m.name64), p = toScreen(w, m);
        const target = menu ? null : windowAt(p);
        const c = target && toClient(target, p);
        const index = target?.appReady ? await target.js(`window.greenLightTabProbe ? window.greenLightTabProbe(${c.x}, ${c.y}) : -1`).catch(() => -1) : -1;
        if (!w.alive) return;
        if (target === w && index >= 0) { /* quay về hàng thẻ của chính mình: thẻ về chỗ cũ */ }
        else if (index >= 0 && target.alive) {
          tr = newTransfer(w, target);
          target.post({ type: 'tab-take-start', ref: tr.ref, name, index });
          target.bringUp();
          how = 'merge';
        } else if (m.single === '1') {
          // Cửa sổ chỉ có một thẻ: dời cả cửa sổ tới chỗ thả
          if (!menu) {
            const size = w.normal;
            if (w.bw.isMaximized()) w.bw.unmaximize();
            w.bw.setBounds(boundsUnder(p, m, w, size));
            how = 'moved';
          }
        } else {
          tr = newTransfer(w, null, name);
          tr.target = new Win([], tr, menu ? cascade(w) : boundsUnder(p, m, w, w.normal));
          how = 'new';
        }
      } catch (e) {
        log(`Không tách được thẻ: ${e.message}`);
        if (tr) { drop(tr); if (tr.target && how === 'new') tr.target.close(); }
        tr = null; how = 'none';
      }
      w.post({ type: 'tab-reply', id: m.id, how, ...(tr ? { ref: tr.ref, put: url(tr.ref) } : {}) });
    },
    'tab-give'(w, m) {
      const tr = transfers.get(m.ref);
      if (!tr || tr.source !== w || tr.given) return;
      Object.assign(tr, { name: from64(m.name64), path: from64(m.path64), mode: m.mode === 'edit' ? 'edit' : 'view', direct: m.direct === '1', dirty: m.dirty === '1', empty: m.empty === '1', key: isId(m.key) ? m.key : '' });
      if (!tr.empty && !tr.data && m.data) tr.data = Buffer.from(m.data, 'base64');
      if ((!tr.empty && !tr.data) || !tr.target?.alive) { const closed = !tr.target?.alive; drop(tr); done(tr, false, closed ? 'closed' : 'no data'); return; }
      tr.given = true;
      sendTake(tr);
    },
    'tab-taken'(w, m) {
      const tr = transfers.get(m.ref);
      if (!tr || tr.target !== w) return;
      drop(tr);
      const ok = m.ok === '1';
      if (ok && tr.key) liveKeys.set(tr.key, w);     // bản tự động lưu của tài liệu từ nay do cửa sổ này dùng tiếp
      done(tr, ok, ok ? '' : from64(m.error64));
    },
    'tab-cancel'(w, m) {
      const tr = transfers.get(m.ref);
      if (!tr || tr.source !== w) return;
      drop(tr);
      tr.target?.post({ type: 'tab-take-fail', ref: tr.ref });
    },
  });

  return {
    liveKeys,
    /** Mỗi bản tự động lưu bỏ lại chỉ hỏi khôi phục một lần, và không hỏi bản đang được một cửa sổ dùng */
    offerLeftover(file) { if (liveKeys.has(file.slice(0, file.indexOf('~'))) || offered.has(file)) return false; offered.add(file); return true; },
    /** Trang vừa sẵn sàng (cửa sổ mới, hoặc nạp lại sau khi đổi ngôn ngữ) */
    ready(w, reloaded) {
      if (reloaded) { releaseKeys(w); w.docPaths = new Set(); w.dirty = 0; }
      for (const tr of transfers.values()) if (tr.target === w && tr.given) sendTake(tr);
      broadcast();
    },
    closed(w) {
      if (hover === w) hover = null;
      for (const tr of [...transfers.values()]) {
        if (tr.target === w) { drop(tr); done(tr, false, 'closed'); }
        else if (tr.source === w && !tr.given) { drop(tr); tr.target?.post({ type: 'tab-take-fail', ref: tr.ref }); }
      }
      releaseKeys(w);
      if (!wins.length) { if (ghost && !ghost.isDestroyed()) ghost.destroy(); } else broadcast();
    },
    /** Nội dung của thẻ đang chuyển: cửa sổ nguồn gửi lên (POST), cửa sổ đích tải về (GET) */
    async serve(ref, req) {
      const tr = transfers.get(ref), reply = (status, body = null) => new Response(body, { status, headers: CORS });
      if (!tr) return reply(404);
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': '*' } });
      if (req.method === 'POST' && !tr.given) { tr.data = Buffer.from(await req.arrayBuffer()); return reply(tr.data.length ? 200 : 400); }
      if (req.method === 'GET' && tr.given && tr.data) return reply(200, tr.data);
      return reply(403);
    },
  };
}
