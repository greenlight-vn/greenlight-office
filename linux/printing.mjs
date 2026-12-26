// In trên Linux: mọi lệnh in là một tệp PDF gửi thẳng cho CUPS bằng lệnh lp (chữ và đường kẻ giữ dạng nét vẽ, không chụp ảnh trang).
// Không có CUPS thì danh sách máy in rỗng, giao diện tự chuyển sang hộp thoại in của hệ thống.
import { execFile, spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// LC_ALL=C: đọc kết quả của lpstat, lpoptions theo tiếng Anh dù máy đặt ngôn ngữ nào
const env = () => ({ ...process.env, LC_ALL: 'C' });
const run = (cmd, args, timeout = 8000) => new Promise((resolve, reject) => {
  execFile(cmd, args, { env: env(), timeout, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
    if (err) reject(new Error((stderr || err.message).trim())); else resolve(stdout);
  });
});
const quiet = (cmd, args) => run(cmd, args).catch(() => '');

const names = async () => (await quiet('lpstat', ['-e'])).split('\n').map((s) => s.trim()).filter(Boolean);

/* Khổ giấy (mm) theo tên trong tệp mô tả máy in (PPD) hoặc theo chuẩn IPP */
const SIZES = { a3: [297, 420], a4: [210, 297], a5: [148, 210], a6: [105, 148], b4: [257, 364], b5: [182, 257], isob5: [176, 250], jisb5: [182, 257],
  letter: [216, 279], legal: [216, 356], executive: [184, 267], tabloid: [279, 432], ledger: [279, 432], statement: [140, 216], folio: [210, 330], foolscap: [216, 330] };
export function sizeOf(key) {
  const k = key.replace(/\..*$/, '').toLowerCase();
  if (SIZES[k]) return SIZES[k];
  let m = /^w(\d+)h(\d+)$/.exec(k);                                  // w595h842: đơn vị 1/72 inch
  if (m) return [Math.round(m[1] * 25.4 / 72), Math.round(m[2] * 25.4 / 72)];
  m = /_(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)(mm|in)$/.exec(key.toLowerCase());   // iso_a4_210x297mm, na_letter_8.5x11in
  if (m) { const u = m[3] === 'in' ? 25.4 : 1; return [Math.round(m[1] * u), Math.round(m[2] * u)]; }
  return null;
}
/** Đọc kết quả của "lpoptions -p máy -l": mỗi dòng "Tên/Nhãn: giá trị *giá trị mặc định ..." */
export function parseOptions(text) {
  const o = {};
  for (const line of text.split('\n')) {
    const m = /^([^/:]+)(?:\/[^:]*)?:\s*(.*)$/.exec(line);
    if (!m) continue;
    const vals = m[2].split(/\s+/).filter(Boolean);
    o[m[1]] = { values: vals.map((v) => v.replace(/^\*/, '')), def: vals.find((v) => v.startsWith('*'))?.slice(1) };
  }
  return o;
}

async function detail(name) {
  const o = parseOptions(await quiet('lpoptions', ['-p', name, '-l']));
  const page = o.PageSize || o.media;
  const sizes = [];
  for (const v of page?.values ?? []) { const s = sizeOf(v); if (s && !sizes.some((x) => x[0] === s[0] && x[1] === s[1])) sizes.push(s); }
  const paper = page?.def ? sizeOf(page.def) : null;
  const dpi = Number(/^(\d+)/.exec(o.Resolution?.def || '')?.[1]) || 0;
  return {
    duplex: !!(o.Duplex || o.sides)?.values.some((v) => /tumble|two-sided/i.test(v)),
    ...(dpi ? { dpi } : {}), ...(paper ? { paper } : {}), ...(sizes.length ? { sizes: sizes.slice(0, 80) } : {}),
  };
}

export async function listPrinters() {
  const [all, defText, states, uris] = await Promise.all([names(), quiet('lpstat', ['-d']), quiet('lpstat', ['-p']), quiet('lpstat', ['-v'])]);
  const def = /destination:\s*(\S+)/.exec(defText)?.[1];
  return Promise.all(all.map(async (name) => {
    const st = states.split('\n').find((l) => l.startsWith(`printer ${name} `)) || '';
    const uri = uris.split('\n').find((l) => l.startsWith(`device for ${name}:`)) || '';
    return {
      name, isDefault: name === def, network: /:\s*(ipps?|https?|socket|lpd|smb|dnssd|implicitclass):/.test(uri),
      status: /disabled/.test(st) ? 'offline' : /now printing/.test(st) ? 'busy' : 'ready', ...await detail(name),
    };
  }));
}

/** Đặt máy in mặc định cho tài khoản đang dùng */
export async function setDefault(name) {
  if (!(await names()).includes(name)) throw new Error('Printer not found');
  await run('lpoptions', ['-d', name]);
}

/** Mở phần cài đặt máy in của môi trường đang dùng; xong khi người dùng đóng nó. */
export async function openPrinterSettings() {
  for (const [cmd, ...args] of [['system-config-printer'], ['gnome-control-center', 'printers'], ['kcmshell6', 'kcm_printer_manager'], ['kcmshell5', 'kcm_printer_manager']]) {
    const ok = await new Promise((resolve) => {
      const p = spawn(cmd, args, { stdio: 'ignore' });
      p.on('error', () => resolve(false));
      p.on('exit', () => resolve(true));
    });
    if (ok) return;
  }
  throw new Error('No printer settings program was found. Open http://localhost:631 to manage printers.');
}

/** Khổ trang đầu của tệp PDF (mm), đọc nhanh từ MediaBox; null khi không thấy (nằm trong phần nén) */
function pdfSize(pdf) {
  const m = /\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/.exec(pdf.toString('latin1'));
  return m ? [(m[3] - m[1]) * 25.4 / 72, (m[4] - m[2]) * 25.4 / 72] : null;
}

const SIDES = { one: 'one-sided', long: 'two-sided-long-edge', short: 'two-sided-short-edge' };
/** Gửi một tệp PDF tới máy in. size: khổ giấy (mm) nếu đã biết. pages: "1,2,5" hoặc "all". */
export async function printPdf(pdf, { printer, title = 'GreenLight Office', copies = 1, sides = '', collate = true, perSheet = 1, pages = 'all', size = pdfSize(pdf) }) {
  if (!(await names()).includes(printer)) throw new Error('Printer not found: ' + printer);
  const args = ['-d', printer, '-n', String(Math.max(1, Math.min(99, copies | 0))), '-t', title.replace(/[\u0000-\u001f]/g, ' ').slice(0, 120) || 'GreenLight Office',
    '-o', `collate=${collate}`];
  if (SIDES[sides]) args.push('-o', `sides=${SIDES[sides]}`);
  if ([2, 4, 6, 9, 16].includes(perSheet)) args.push('-o', `number-up=${perSheet}`);
  if (/^\d+(,\d+)*$/.test(pages)) args.push('-P', pages);
  // Máy in có đúng khổ của tài liệu thì chọn khổ đó (giấy ngang vẫn là cùng một khổ); không có thì để khổ mặc định của máy in
  if (size) {
    const o = parseOptions(await quiet('lpoptions', ['-p', printer, '-l']));
    const near = (a, b) => Math.abs(a - b) <= 2;
    const key = (o.PageSize || o.media)?.values.find((v) => { const s = sizeOf(v); return s && ((near(s[0], size[0]) && near(s[1], size[1])) || (near(s[0], size[1]) && near(s[1], size[0]))); });
    if (key) args.push('-o', `media=${key}`);
  }
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'greenlight-print-'));
  try {
    const file = path.join(dir, 'in.pdf');
    await fs.writeFile(file, pdf, { mode: 0o600 });
    await run('lp', [...args, '--', file], 120000);   // lp chép tệp vào hàng đợi rồi mới xong, nên xoá tệp tạm được ngay
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
}
