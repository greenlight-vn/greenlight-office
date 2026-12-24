// Vẽ biểu đồ đơn giản (cột, thanh ngang, đường, tròn) thành chuỗi SVG.
// Dùng chung cho Trình chiếu (đối tượng biểu đồ) và Bảng tính (chèn biểu đồ dạng ảnh).
import { say } from './lang.js';

export const CHART_TYPES = [
  { id: 'column', label: say('Cột') },
  { id: 'bar', label: say('Thanh ngang') },
  { id: 'line', label: say('Đường') },
  { id: 'pie', label: say('Tròn') },
];
export const CHART_COLORS = ['#1b8976', '#2563eb', '#ea580c', '#7c3aed', '#eab308', '#dc2626', '#0891b2', '#65a30d'];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : 0);
const fmt = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return +(v / 1e9).toFixed(1) + say(' tỷ');
  if (a >= 1e6) return +(v / 1e6).toFixed(1) + say(' tr');
  if (a >= 1e4) return +(v / 1e3).toFixed(1) + 'k';
  return String(+v.toFixed(2));
};
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, Math.max(1, n - 1)) + '…' : String(s));

/** Thang trục "đẹp": trả về { min, max, step } bao trọn [lo, hi] và luôn chứa 0 */
function niceScale(lo, hi) {
  lo = Math.min(0, lo);
  hi = Math.max(0, hi);
  if (hi === lo) hi = lo + 1;
  const raw = (hi - lo) / 5, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag;
  return { min: Math.floor(lo / step) * step, max: Math.ceil(hi / step) * step, step };
}

/**
 * @param {{type?: string, title?: string, categories?: string[], series?: {name?: string, values: number[]}[]}} chart
 * @param {{w?: number, h?: number, colors?: string[], text?: string, bg?: string, font?: string}} [opt]
 */
export function chartSvg(chart, opt = {}) {
  const W = Math.max(120, opt.w || 640), H = Math.max(90, opt.h || 400);
  const colors = opt.colors?.length ? opt.colors : CHART_COLORS;
  const ink = opt.text || '#1f2937', font = opt.font || 'Arial';
  const type = CHART_TYPES.some((x) => x.id === chart.type) ? chart.type : 'column';
  const series = (chart.series || []).map((s, i) => ({ name: s.name || say('Chuỗi {n}', { n: i + 1 }), values: (s.values || []).map(num) }));
  const n = Math.max(0, ...series.map((s) => s.values.length), (chart.categories || []).length);
  const cats = Array.from({ length: n }, (_, i) => String(chart.categories?.[i] ?? i + 1));
  const fs = Math.max(9, Math.min(16, Math.round(Math.min(W, H) / 28)));
  const out = [];
  const T = (x, y, s, a = 'middle', extra = '') => out.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${a}" font-size="${fs}" fill="${ink}" ${extra}>${esc(s)}</text>`);
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${esc(font)}, sans-serif">`);
  if (opt.bg) out.push(`<rect width="${W}" height="${H}" fill="${esc(opt.bg)}"/>`);
  let top = 8;
  if (chart.title) {
    const ts = Math.round(fs * 1.35);
    out.push(`<text x="${W / 2}" y="${top + ts}" text-anchor="middle" font-size="${ts}" font-weight="bold" fill="${ink}">${esc(cut(chart.title, Math.floor(W / (ts * 0.55))))}</text>`);
    top += ts + 12;
  }
  if (!series.length || !n) {
    T(W / 2, H / 2, say('Chưa có dữ liệu'));
    out.push('</svg>');
    return out.join('');
  }
  // Chú giải ở dưới: tên chuỗi (hoặc tên mục với biểu đồ tròn)
  const legend = type === 'pie' ? cats : series.length > 1 ? series.map((s) => s.name) : [];
  let bottom = H - 8;
  if (legend.length) {
    const itemW = Math.min(170, Math.max(60, ...legend.map((s) => cut(s, 22).length * fs * 0.58 + 26)));
    const perRow = Math.max(1, Math.floor((W - 16) / itemW)), rows = Math.min(3, Math.ceil(legend.length / perRow));
    const shown = legend.slice(0, rows * perRow);
    bottom -= rows * (fs + 8);
    shown.forEach((s, i) => {
      const r = Math.floor(i / perRow), c = i % perRow, inRow = Math.min(perRow, shown.length - r * perRow);
      const x = (W - inRow * itemW) / 2 + c * itemW, y = bottom + 8 + r * (fs + 8);
      out.push(`<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${fs}" height="${fs}" rx="2" fill="${colors[i % colors.length]}"/>`);
      T(x + fs + 5, y + fs - 1.5, cut(s, 22), 'start');
    });
  }

  if (type === 'pie') {
    const vals = series[0].values.map((v) => Math.max(0, v)), sum = vals.reduce((a, b) => a + b, 0) || 1;
    const cx = W / 2, cy = (top + bottom) / 2, R = Math.max(10, Math.min(W / 2 - 16, (bottom - top) / 2 - 4));
    let a0 = -Math.PI / 2;
    vals.forEach((v, i) => {
      const a1 = a0 + (v / sum) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0, col = colors[i % colors.length];
      if (v >= sum) out.push(`<circle cx="${cx}" cy="${cy}" r="${R}" fill="${col}"/>`);
      else if (v > 0) out.push(`<path d="M${cx} ${cy}L${(cx + R * Math.cos(a0)).toFixed(2)} ${(cy + R * Math.sin(a0)).toFixed(2)}A${R} ${R} 0 ${big} 1 ${(cx + R * Math.cos(a1)).toFixed(2)} ${(cy + R * Math.sin(a1)).toFixed(2)}Z" fill="${col}" stroke="#ffffff" stroke-width="1.5"/>`);
      if (v / sum >= 0.05) {
        const am = (a0 + a1) / 2;
        out.push(`<text x="${(cx + R * 0.64 * Math.cos(am)).toFixed(1)}" y="${(cy + R * 0.64 * Math.sin(am) + fs * 0.35).toFixed(1)}" text-anchor="middle" font-size="${fs}" font-weight="bold" fill="#ffffff">${Math.round((v / sum) * 100)}%</text>`);
      }
      a0 = a1;
    });
    out.push('</svg>');
    return out.join('');
  }

  const all = series.flatMap((s) => s.values);
  const sc = niceScale(Math.min(...all), Math.max(...all));
  const ticks = [];
  for (let v = sc.min; v <= sc.max + sc.step / 1e6; v += sc.step) ticks.push(+v.toPrecision(12));
  const horiz = type === 'bar';
  const tickW = Math.max(...ticks.map((v) => fmt(v).length)) * fs * 0.6 + 8;
  const catW = Math.min(W * 0.3, Math.max(...cats.map((c) => cut(c, 18).length)) * fs * 0.58 + 10);
  const L = horiz ? catW : tickW, Rr = W - 14, Tt = top + 6, B = bottom - (fs + 10);
  const pw = Math.max(10, Rr - L), ph = Math.max(10, B - Tt);
  const val = (v) => (v - sc.min) / (sc.max - sc.min);
  const grid = '#d1d5db';
  for (const v of ticks) {
    if (horiz) {
      const x = L + val(v) * pw;
      out.push(`<line x1="${x.toFixed(1)}" y1="${Tt}" x2="${x.toFixed(1)}" y2="${B}" stroke="${v === 0 ? ink : grid}" stroke-width="${v === 0 ? 1.2 : 0.7}"/>`);
      T(x, B + fs + 3, fmt(v));
    } else {
      const y = B - val(v) * ph;
      out.push(`<line x1="${L}" y1="${y.toFixed(1)}" x2="${Rr}" y2="${y.toFixed(1)}" stroke="${v === 0 ? ink : grid}" stroke-width="${v === 0 ? 1.2 : 0.7}"/>`);
      T(L - 5, y + fs * 0.35, fmt(v), 'end');
    }
  }
  const band = (horiz ? ph : pw) / n;
  const maxChars = Math.max(2, Math.floor(band / (fs * 0.58)));
  const every = horiz ? Math.ceil((fs + 2) / band) : 1;
  cats.forEach((c, i) => {
    if (i % every) return;
    if (horiz) T(L - 5, Tt + (i + 0.5) * band + fs * 0.35, cut(c, 18), 'end');
    else T(L + (i + 0.5) * band, B + fs + 3, cut(c, maxChars));
  });
  if (type === 'line') {
    series.forEach((s, k) => {
      const col = colors[k % colors.length];
      const pts = s.values.map((v, i) => [L + (i + 0.5) * band, B - val(v) * ph]);
      out.push(`<polyline points="${pts.map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`);
      for (const [x, y] of pts) out.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${col}" stroke="#ffffff" stroke-width="1"/>`);
    });
  } else {
    const inner = band * 0.72, bw = inner / series.length;
    series.forEach((s, k) => {
      const col = colors[k % colors.length];
      s.values.forEach((v, i) => {
        const a = val(0), b = val(v), lo = Math.min(a, b), len = Math.abs(b - a);
        const off = (i + 0.5) * band - inner / 2 + k * bw;
        if (horiz) out.push(`<rect x="${(L + lo * pw).toFixed(1)}" y="${(Tt + off).toFixed(1)}" width="${Math.max(0.5, len * pw).toFixed(1)}" height="${Math.max(1, bw - 1).toFixed(1)}" fill="${col}"/>`);
        else out.push(`<rect x="${(L + off).toFixed(1)}" y="${(B - (lo + len) * ph).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(0.5, len * ph).toFixed(1)}" fill="${col}"/>`);
      });
    });
  }
  out.push('</svg>');
  return out.join('');
}

/** Chuyển SVG thành ảnh PNG (data URL) với độ phân giải gấp `ratio` lần */
export async function svgToPng(svg, w, h, ratio = 2) {
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * ratio);
  cv.height = Math.round(h * ratio);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/png');
}

/** Đọc bảng chữ (Tab hoặc dấu phẩy/chấm phẩy) thành dữ liệu biểu đồ: hàng đầu = tên chuỗi, cột đầu = tên mục */
export function parseChartText(text) {
  const lines = String(text || '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { categories: [], series: [] };
  const delim = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const rows = lines.map((l) => l.split(delim).map((x) => x.trim()));
  const toNum = (s) => Number(String(s).replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, ''));
  const isNum = (s) => s !== '' && Number.isFinite(toNum(s));
  const hasHead = rows[0].slice(1).some((x) => !isNum(x)) || rows.length === 1;
  const head = hasHead ? rows[0] : null, body = hasHead ? rows.slice(1) : rows;
  const cols = Math.max(2, ...rows.map((r) => r.length));
  return {
    categories: body.map((r) => r[0] ?? ''),
    series: Array.from({ length: cols - 1 }, (_, k) => ({ name: head?.[k + 1] || say('Chuỗi {n}', { n: k + 1 }), values: body.map((r) => (isNum(r[k + 1] ?? '') ? toNum(r[k + 1]) : 0)) })),
  };
}
export function chartToText(chart) {
  const s = chart.series || [];
  return [['', ...s.map((x) => x.name || '')].join('\t'), ...(chart.categories || []).map((c, i) => [c, ...s.map((x) => x.values?.[i] ?? 0)].join('\t'))].join('\n');
}
