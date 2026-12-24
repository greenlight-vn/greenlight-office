// Phím tắt chung giống Microsoft Office.
// - combo(): tên chuẩn của tổ hợp phím ("Ctrl+Shift+S", "F12"...)
// - APP_KEYS: các phím do app xử lý (mở, mới, đóng tab, chuyển tab, Lưu Như, In...). Khi bấm trong khung
//   trình soạn (ONLYOFFICE, Trình chiếu) các phím này được chuyển ra app (xem onlyoffice/gl/shim.js và forwardKeys).
// - shortcutGroups(): danh sách hiển thị ở Tệp > Trợ giúp.
import { t } from './i18n';
import { HAS_WINDOWS } from './windows';

export function combo(e: KeyboardEvent): string {
  let k = e.key;
  if (k === ' ') k = 'Space';
  else if (k.length === 1) k = k.toUpperCase();
  return [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '', k].filter(Boolean).join('+');
}

/** Phím của app: khi bấm trong khung trình soạn thì chuyển ra app. Giữ trùng với danh sách trong onlyoffice/gl/shim.js. */
export const APP_KEYS = new Set([
  'Ctrl+S', 'Ctrl+P', 'Ctrl+O', 'Ctrl+N', 'Ctrl+W', 'Ctrl+F4', 'Ctrl+F12', 'F12', 'Ctrl+Shift+S', 'Ctrl+F2',
  'Ctrl+Tab', 'Ctrl+Shift+Tab', 'F1', 'Alt+F',
]);
/** Phím làm trình duyệt tải lại trang (mất tài liệu đang mở): luôn chặn trong app. */
export const RELOAD_KEYS = new Set(['F5', 'Ctrl+R', 'Ctrl+Shift+R', 'Ctrl+F5', 'Shift+F5']);
/**
 * Phím In của trình duyệt (Ctrl+Shift+P mở thẳng hộp thoại in của hệ thống): luôn chặn hành vi mặc định.
 * In luôn đi qua trang In của app (Tệp > In); Ctrl+P do từng cửa sổ tài liệu xử lý.
 */
export const PRINT_KEYS = new Set(['Ctrl+P', 'Ctrl+Shift+P']);

/**
 * Khung trình soạn cùng nguồn (Trình chiếu): chuyển các phím của app ra cửa sổ app.
 * skip: các phím khung tự xử lý (ví dụ Trình chiếu tự xử lý Ctrl+S, Ctrl+O, Ctrl+P, F5).
 */
export function forwardKeys(doc: Document, skip: string[] = []) {
  const h = (e: KeyboardEvent) => {
    const c = combo(e);
    // Không để trình duyệt tự in khung này (kể cả phím khung tự xử lý): xem PRINT_KEYS
    if (PRINT_KEYS.has(c)) e.preventDefault();
    if (skip.includes(c)) return;
    if (RELOAD_KEYS.has(c)) { e.preventDefault(); return; }
    if (!APP_KEYS.has(c)) return;
    e.preventDefault();
    e.stopPropagation();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, code: e.code, ctrlKey: e.ctrlKey || e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey, bubbles: true, cancelable: true }));
  };
  doc.addEventListener('keydown', h, true);
  return () => doc.removeEventListener('keydown', h, true);
}

export interface ShortcutGroup { title: string; keys: [string, string][] }

export function shortcutGroups(): ShortcutGroup[] {
  return [
    { title: t('All files'), keys: [
      ['Ctrl+N', t('New file (same type as the current one)')], ['Ctrl+O / Ctrl+F12', t('Open file')],
      ['Ctrl+S', t('Save')], ['F12 / Ctrl+Shift+S', t('Save As')], ['Ctrl+P / Ctrl+F2', t('Print (opens the Print page)')],
      ['Ctrl+W / Ctrl+F4', t('Close tab')], ['Ctrl+Tab / Ctrl+Shift+Tab', t('Next / previous tab')],
      ['Alt+F', t('Open the File tab')], ['F1', t('Help and keyboard shortcuts')], ['Esc', t('Back to document / close dialog')],
      ['Ctrl+Z / Ctrl+Y', `${t('Undo')} / ${t('Redo')}`], ['Ctrl+X / C / V', t('Cut / Copy / Paste')],
      ['Ctrl+' + t('mouse wheel'), t('Zoom in / out')],
      // Thẻ tài liệu trên thanh tiêu đề (chuột)
      [t('drag the tab sideways'), t('Move a tab to another position')],
      ...(HAS_WINDOWS ? [[t('drag the tab out of the title bar'), t('Move a tab to its own window, or into another window')] as [string, string]] : []),
      [t('middle-click the tab'), t('Close a tab')],
    ] },
    { title: t('Document (Word)'), keys: [
      ['Ctrl+B / I / U', t('Bold / Italic / Underline')], ['Ctrl+E / L / R / J', t('Center / Left / Right / Justify')],
      ['Ctrl+F', t('Find')], ['Ctrl+H', t('Replace')], ['Ctrl+A', t('Select all')], ['Ctrl+Enter', t('Page Break')],
      ['Ctrl+K', t('Insert link')], ['Ctrl+] / Ctrl+[', t('Increase / decrease font size')],
      ['Ctrl+Alt+M', t('New Comment')],
    ] },
    { title: t('Spreadsheet (Excel)'), keys: [
      ['Ctrl+B / I / U', t('Bold / Italic / Underline')], ['Ctrl+F / Ctrl+H', `${t('Find')} / ${t('Replace')}`],
      ['F2', t('Edit the active cell')], ['Alt+Enter', t('New line in a cell')], ['Ctrl+Arrow', t('Jump to the edge of the data')],
      ['Delete', t('Clear cell contents')], ['Ctrl+Shift+V', t('Paste values')], ['Ctrl+Alt+V', t('Paste Special')],
      ['Ctrl+9 / Ctrl+Shift+9', t('Hide / unhide rows')], ['Ctrl+0 / Ctrl+Shift+0', t('Hide / unhide columns')],
    ] },
    { title: t('Presentation (PowerPoint)'), keys: [
      ['F5', t('Start slide show from the beginning')], ['Shift+F5', t('Start slide show from the current slide')],
      ['Ctrl+M', t('New slide')], ['Ctrl+D', t('Duplicate slide or object')], ['Ctrl+F / Ctrl+H', t('Find and replace')],
      ['Ctrl+B / I / U', t('Bold / Italic / Underline')], ['→ ↓ Space / ← ↑', t('Next / previous slide (in slide show)')],
      ['Ctrl+L', t('Laser pointer on or off (in slide show)')], ['Esc', t('End slide show')],
    ] },
    { title: 'PDF', keys: [
      ['Ctrl+S', t('Save the edited PDF')], ['Ctrl+Z / Ctrl+Y', `${t('Undo')} / ${t('Redo')}`], ['Ctrl+P', t('Print (opens the Print page)')],
    ] },
  ];
}
