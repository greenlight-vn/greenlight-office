// Hộp nhập một dòng thay cho window.prompt (Electron không có)
const { ipcRenderer } = require('electron');
const init = ipcRenderer.sendSync('gl-prompt-init');
window.addEventListener('DOMContentLoaded', () => {
  const $ = (s) => document.querySelector(s);
  $('label').textContent = init.text; $('#v').value = init.value; $('#o').textContent = init.ok; $('#c').textContent = init.cancel;
  $('#v').select();
  $('form').addEventListener('submit', (e) => { e.preventDefault(); ipcRenderer.send('gl-prompt-done', $('#v').value); });
  $('#c').addEventListener('click', () => ipcRenderer.send('gl-prompt-done', null));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') ipcRenderer.send('gl-prompt-done', null); });
});
