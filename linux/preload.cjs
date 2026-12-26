// Cầu nối giữa giao diện và vỏ Linux. Giao diện (app/) viết cho WebView2 của Windows: nó gửi lệnh bằng
// window.chrome.webview.postMessage(chuỗi JSON) và nghe sự kiện "message" (e.data là đối tượng). Ở đây dựng lại đúng hai
// thứ đó và các biến window.__GL_*, nên giao diện dùng chung một mã cho cả hai hệ điều hành.
const { contextBridge, ipcRenderer } = require('electron');

// null: trang này không phải giao diện của app (vỏ kiểm tra nguồn), không mở cầu nối
const init = ipcRenderer.sendSync('gl-init');
if (init) {
  contextBridge.executeInMainWorld({
    func: (globals, send, listen, ask) => {
      for (const k of Object.keys(globals)) window[k] = globals[k];
      const handlers = new Set();
      const webview = {
        postMessage: (m) => send(String(m)),
        addEventListener: (type, h) => { if (type === 'message') handlers.add(h); },
        removeEventListener: (type, h) => { if (type === 'message') handlers.delete(h); },
      };
      const chrome = window.chrome || {};
      Object.defineProperty(chrome, 'webview', { value: webview });
      if (!window.chrome) Object.defineProperty(window, 'chrome', { value: chrome });
      listen((json) => { const e = { data: JSON.parse(json) }; for (const h of [...handlers]) try { h(e); } catch (err) { console.error(err); } });
      // Electron không có window.prompt (đổi tên trang tính, văn bản thay thế của ảnh dùng tới)
      window.prompt = (text, value) => ask(String(text ?? ''), String(value ?? ''));
    },
    args: [
      init,
      (m) => ipcRenderer.send('gl-msg', m),
      (cb) => { ipcRenderer.on('gl-post', (_e, json) => cb(json)); },
      (text, value) => ipcRenderer.sendSync('gl-prompt', text, value),
    ],
  });
}
