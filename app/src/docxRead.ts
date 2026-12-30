// Đọc .docx trực tiếp từ XML của Word -> HTML cho GreenLight Văn bản (TipTap), giữ định dạng như bản Xem:
// phông/cỡ/màu chữ (kể cả phông theo theme), kiểu đoạn, căn lề, khoảng cách, thụt lề, giãn dòng,
// danh sách (giữ ký hiệu gạch đầu dòng), bảng (lưới cột, gộp ô, viền, lề ô, nền, căn dọc theo kiểu bảng),
// ảnh (cả ảnh trôi nổi), hộp văn bản, liên kết, trường (số trang...), ngắt trang. Không cần máy chủ.
import { safeFont, safeHex, safeHref } from './safeHtml';
import { orderAnchored, readAnchor } from './imgWrap';
import type { ParaMarkStyle } from './paraMark';
import JSZip from 'jszip';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const V = 'urn:schemas-microsoft-com:vml';
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const WPS = 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape';

export interface DocDefaults { font: string; size: number; after: number; line: number }

/* ---------------- Tiện ích XML ---------------- */
type El = Element | null | undefined;
const kids = (el: El, name?: string, ns = W) => (el ? Array.from(el.children).filter((c) => (!name || c.localName === name) && c.namespaceURI === ns) : []);
const kid = (el: El, name: string, ns = W) => kids(el, name, ns)[0];
const at = (el: El, name: string) => (el ? el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`) : null);
const num = (v: string | null | undefined) => (v == null || v === '' ? undefined : parseFloat(v));
const onOff = (el: El) => (el ? !['0', 'false', 'off', 'none'].includes(at(el, 'val') ?? '') : undefined);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const def = <T extends object>(o: T) => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };
const merge = <T extends object>(...xs: (T | undefined)[]): T => Object.assign({}, ...xs.filter(Boolean)) as T;
const twPx = (tw: number) => tw / 15;   // twip -> px (96 dpi)

/** Hệ số "single" của Word theo phông (CSS line-height: normal ≈ chiều cao dòng đơn của Word) */
export function lineFactor(font: string) {
  const f = font.toLowerCase();
  if (f.includes('calibri') || f.includes('verdana') || f.includes('segoe')) return 1.22;
  if (f.includes('cambria')) return 1.17;
  if (f.includes('tahoma')) return 1.21;
  if (f.includes('courier')) return 1.13;
  return 1.15; // Times New Roman, Arial, ...
}

/* ---------------- Thuộc tính đoạn / ký tự ---------------- */
interface PP {
  jc?: string; before?: number; after?: number; line?: number; lineRule?: string;
  left?: number; right?: number; firstLine?: number; hanging?: number;
  numId?: string; ilvl?: number; contextual?: boolean; pageBreakBefore?: boolean; tabs?: number[];
  /** Cấp đề cương (0-8; 9 = văn bản thường): đoạn hiện trong Ngăn Dẫn hướng */
  outline?: number;
  /** Đường kẻ trên / dưới đoạn (pBdr), dạng CSS */
  ruleTop?: string; ruleBottom?: string;
}
interface RP {
  b?: boolean; i?: boolean; u?: boolean; strike?: boolean; color?: string; hl?: string; shd?: string;
  size?: number; font?: string; vert?: string; caps?: boolean; vanish?: boolean; scale?: number; spacing?: number;
}

/** Một cạnh của khung đoạn -> CSS; undefined = không ghi, '' = không kẻ */
function readRule(e: El) {
  if (!e) return undefined;
  const v = at(e, 'val'), color = at(e, 'color');
  if (!v || v === 'none' || v === 'nil') return '';
  const style = v === 'double' ? 'double' : /dot/i.test(v) ? 'dotted' : /dash/i.test(v) ? 'dashed' : 'solid';
  return `${Math.max(1, Math.round((num(at(e, 'sz')) ?? 4) / 6))}px ${style} ${color && /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : '#000000'}`;
}

function readPP(pPr: El): PP {
  if (!pPr) return {};
  const sp = kid(pPr, 'spacing'), ind = kid(pPr, 'ind'), np = kid(pPr, 'numPr');
  return def({
    jc: at(kid(pPr, 'jc'), 'val') ?? undefined,
    before: num(at(sp, 'before')), after: num(at(sp, 'after')),
    line: num(at(sp, 'line')), lineRule: at(sp, 'line') ? at(sp, 'lineRule') ?? 'auto' : undefined,
    left: num(at(ind, 'left') ?? at(ind, 'start')), right: num(at(ind, 'right') ?? at(ind, 'end')),
    firstLine: num(at(ind, 'firstLine')), hanging: num(at(ind, 'hanging')),
    numId: at(kid(np, 'numId'), 'val') ?? undefined, ilvl: num(at(kid(np, 'ilvl'), 'val')),
    outline: num(at(kid(pPr, 'outlineLvl'), 'val')), ruleTop: readRule(kid(kid(pPr, 'pBdr'), 'top')), ruleBottom: readRule(kid(kid(pPr, 'pBdr'), 'bottom')),
    contextual: onOff(kid(pPr, 'contextualSpacing')), pageBreakBefore: onOff(kid(pPr, 'pageBreakBefore')),
    // Điểm dừng tab riêng (twip, tính từ lề trái của đoạn/ô)
    tabs: kid(pPr, 'tabs') ? kids(kid(pPr, 'tabs'), 'tab').filter((t) => at(t, 'val') !== 'clear').map((t) => num(at(t, 'pos')) ?? 0).filter((x) => x > 0).sort((a, b) => a - b) : undefined,
  });
}

function readRP(rPr: El, theme: { minor: string; major: string }): RP {
  if (!rPr) return {};
  const fonts = kid(rPr, 'rFonts');
  const themeFont = at(fonts, 'asciiTheme') ?? at(fonts, 'hAnsiTheme');
  const font = at(fonts, 'ascii') ?? at(fonts, 'hAnsi') ?? (themeFont ? (themeFont.startsWith('major') ? theme.major : theme.minor) : null);
  // Tên phông và màu trong tệp đi thẳng vào HTML/CSS (kể cả lúc in): chỉ nhận giá trị hợp lệ
  const color = safeHex(at(kid(rPr, 'color'), 'val'));
  const shd = safeHex(at(kid(rPr, 'shd'), 'fill'));
  const u = kid(rPr, 'u');
  return def({
    b: onOff(kid(rPr, 'b')), i: onOff(kid(rPr, 'i')),
    u: u ? at(u, 'val') !== 'none' : undefined,
    strike: onOff(kid(rPr, 'strike')) ?? onOff(kid(rPr, 'dstrike')),
    color: color ? `#${color}` : undefined,
    hl: at(kid(rPr, 'highlight'), 'val') ?? undefined,
    shd: shd && shd !== 'auto' ? `#${shd}` : undefined,
    size: num(at(kid(rPr, 'sz'), 'val')) !== undefined ? num(at(kid(rPr, 'sz'), 'val'))! / 2 : undefined,
    font: (font && safeFont(font)) || undefined,
    vert: at(kid(rPr, 'vertAlign'), 'val') ?? undefined,
    caps: onOff(kid(rPr, 'caps')), vanish: onOff(kid(rPr, 'vanish')),
    scale: num(at(kid(rPr, 'w'), 'val')), spacing: num(at(kid(rPr, 'spacing'), 'val')),
  });
}

const HL: Record<string, string> = {
  yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000',
  darkBlue: '#000080', darkCyan: '#008080', darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000',
  darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff',
};

/* ---------------- Viền ---------------- */
type Edge = 'top' | 'left' | 'bottom' | 'right' | 'insideH' | 'insideV';
type Borders = Partial<Record<Edge, string>>;
function readBorders(el: El): Borders {
  const b: Borders = {};
  for (const e of kids(el)) {
    const name = (e.localName === 'start' ? 'left' : e.localName === 'end' ? 'right' : e.localName) as Edge;
    if (!['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].includes(name)) continue;
    const val = at(e, 'val') ?? 'single';
    if (val === 'nil' || val === 'none') { b[name] = 'none'; continue; }
    const px = Math.max(1, Math.round(((num(at(e, 'sz')) ?? 4) / 8) * 1.333));
    const c = safeHex(at(e, 'color'));
    const color = c ? `#${c}` : '#000000';
    b[name] = val === 'double' ? `${Math.max(3, px * 3)}px double ${color}` : `${px}px ${val === 'dotted' ? 'dotted' : val.startsWith('dash') ? 'dashed' : 'solid'} ${color}`;
  }
  return b;
}
function readMargins(el: El) {
  const m: { top?: number; left?: number; bottom?: number; right?: number } = {};
  for (const e of kids(el)) {
    const k = e.localName === 'start' ? 'left' : e.localName === 'end' ? 'right' : e.localName;
    if (['top', 'left', 'bottom', 'right'].includes(k)) m[k as 'top'] = twPx(num(at(e, 'w')) ?? 0);
  }
  return m;
}

/* ---------------- Kiểu, theme, đánh số ---------------- */
interface Style { type: string; based?: string; pp: PP; rp: RP; borders?: Borders; cellMar?: ReturnType<typeof readMargins> }
interface Level { fmt: string; text: string; start: number; pp: PP; rp: RP }

export interface DocxComment { id: string; author: string; date: string; text: string }
export interface DocxRead {
  html: string; defaults: DocDefaults; comments: DocxComment[];
  /** Chiều cao (px) Word dành cho nội dung đầu / chân trang mặc định, kể cả khi chỉ có đoạn trống (0 = không có phần đó) */
  hf: { header: number; footer: number };
}

export async function docxToHtml(data: ArrayBuffer, contentPx: number): Promise<DocxRead> {
  const zip = await JSZip.loadAsync(data);
  const xml = async (p: string) => {
    const s = await zip.file(p)?.async('string');
    return s ? new DOMParser().parseFromString(s, 'application/xml') : null;
  };
  const doc = await xml('word/document.xml');
  if (!doc) throw new Error('Not a Word document');
  const [stylesX, themeX, numX, relsX, cmtX] = await Promise.all([xml('word/styles.xml'), xml('word/theme/theme1.xml'), xml('word/numbering.xml'), xml('word/_rels/document.xml.rels'), xml('word/comments.xml')]);
  // Bình luận (comments.xml): mã -> tác giả, ngày, nội dung
  const comments: DocxComment[] = [];
  for (const c of Array.from(cmtX?.getElementsByTagNameNS(W, 'comment') ?? [])) {
    const text = Array.from(c.getElementsByTagNameNS(W, 'p')).map((p) => Array.from(p.getElementsByTagNameNS(W, 't')).map((x) => x.textContent).join('')).join('\n').trim();
    comments.push({ id: 'w' + (at(c, 'id') ?? ''), author: at(c, 'author') ?? '', date: at(c, 'date') ?? '', text });
  }
  const openCmt = new Set<string>();
  const revAttr = (c: Element) => ` data-author="${esc(at(c, 'author') ?? '')}" data-date="${esc(at(c, 'date') ?? '')}"`;
  const wrapCmt = (h: string) => { if (!h) return h; for (const id of openCmt) h = `<span data-cid="${id}">${h}</span>`; return h; };

  const theme = { minor: 'Calibri', major: 'Calibri Light' };
  if (themeX) {
    const face = (n: string) => themeX.getElementsByTagNameNS(A, n)[0]?.getElementsByTagNameNS(A, 'latin')[0]?.getAttribute('typeface');
    theme.minor = safeFont(face('minorFont') || '') || theme.minor; theme.major = safeFont(face('majorFont') || '') || theme.major;
  }

  // ----- Kiểu -----
  const styles = new Map<string, Style>();
  let defPP: PP = {}, defRP: RP = {};
  let defaultPStyle = 'Normal', defaultTStyle = '';
  if (stylesX) {
    const dd = stylesX.getElementsByTagNameNS(W, 'docDefaults')[0];
    defPP = readPP(kid(kid(dd, 'pPrDefault'), 'pPr'));
    defRP = readRP(kid(kid(dd, 'rPrDefault'), 'rPr'), theme);
    for (const s of Array.from(stylesX.getElementsByTagNameNS(W, 'style'))) {
      const id = at(s, 'styleId'); if (!id) continue;
      const type = at(s, 'type') ?? 'paragraph';
      if (at(s, 'default') === '1' || at(s, 'default') === 'true') { if (type === 'paragraph') defaultPStyle = id; if (type === 'table') defaultTStyle = id; }
      const tblPr = kid(s, 'tblPr');
      styles.set(id, {
        type, based: at(kid(s, 'basedOn'), 'val') ?? undefined, pp: readPP(kid(s, 'pPr')), rp: readRP(kid(s, 'rPr'), theme),
        borders: tblPr ? readBorders(kid(tblPr, 'tblBorders')) : undefined, cellMar: tblPr ? readMargins(kid(tblPr, 'tblCellMar')) : undefined,
      });
    }
  }
  const chain = (id: string | undefined) => {
    const out: Style[] = [];
    for (let s = id ? styles.get(id) : undefined, i = 0; s && i < 20; s = s.based ? styles.get(s.based) : undefined, i++) out.unshift(s);
    return out;
  };
  const stylePP = (id?: string) => merge<PP>(...chain(id).map((s) => s.pp));
  const styleRP = (id?: string) => merge<RP>(...chain(id).map((s) => s.rp));

  // ----- Đánh số -----
  const abstract = new Map<string, Map<number, Level>>();
  const nums = new Map<string, { abs: string; starts: Map<number, number> }>();
  if (numX) {
    for (const an of Array.from(numX.getElementsByTagNameNS(W, 'abstractNum'))) {
      const lv = new Map<number, Level>();
      for (const l of kids(an, 'lvl')) {
        lv.set(num(at(l, 'ilvl')) ?? 0, {
          fmt: at(kid(l, 'numFmt'), 'val') ?? 'bullet', text: at(kid(l, 'lvlText'), 'val') ?? '', start: num(at(kid(l, 'start'), 'val')) ?? 1,
          pp: readPP(kid(l, 'pPr')), rp: readRP(kid(l, 'rPr'), theme),
        });
      }
      abstract.set(at(an, 'abstractNumId') ?? '', lv);
    }
    for (const n of Array.from(numX.getElementsByTagNameNS(W, 'num'))) {
      const starts = new Map<number, number>();
      for (const o of kids(n, 'lvlOverride')) { const s = num(at(kid(o, 'startOverride'), 'val')); if (s != null) starts.set(num(at(o, 'ilvl')) ?? 0, s); }
      nums.set(at(n, 'numId') ?? '', { abs: at(kid(n, 'abstractNumId'), 'val') ?? '', starts });
    }
  }
  // Số đoạn dùng mỗi danh sách (numId)
  const numUse = new Map<string, number>();
  for (const n of Array.from(doc.getElementsByTagNameNS(W, 'numId'))) {
    if (n.parentElement?.localName !== 'numPr' || n.parentElement.parentElement?.parentElement?.localName !== 'p') continue;
    const v = at(n, 'val'); if (v) numUse.set(v, (numUse.get(v) ?? 0) + 1);
  }
  const levelOf = (numId?: string, ilvl = 0) => {
    if (!numId || numId === '0') return undefined;
    const n = nums.get(numId); const l = n && abstract.get(n.abs)?.get(ilvl);
    return l && n ? { ...l, start: n.starts.get(ilvl) ?? l.start } : undefined;
  };

  // ----- Quan hệ & ảnh -----
  const rels = new Map<string, { target: string; external: boolean; type: string }>();
  for (const r of Array.from(relsX?.getElementsByTagName('Relationship') ?? [])) {
    rels.set(r.getAttribute('Id') ?? '', { target: r.getAttribute('Target') ?? '', external: r.getAttribute('TargetMode') === 'External', type: r.getAttribute('Type') ?? '' });
  }
  const media = new Map<string, string>();
  const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', webp: 'image/webp' };
  await Promise.all([...rels].filter(([, r]) => r.type.endsWith('/image') && !r.external).map(async ([id, r]) => {
    const path = r.target.startsWith('/') ? r.target.slice(1) : `word/${r.target}`;
    const ext = path.split('.').pop()!.toLowerCase();
    const f = zip.file(path);
    if (f && MIME[ext]) media.set(id, `data:${MIME[ext]};base64,${await f.async('base64')}`);
  }));
  // Ảnh bị cắt / kéo giãn trong khung (a:srcRect, a:stretch > a:fillRect - vd. logo chỉ hiện nửa dưới ảnh):
  // cắt sẵn thành ảnh mới đúng phần Word hiển thị, đúng tỉ lệ khung
  const cropped = new Map<Element, string>();
  await Promise.all(Array.from(doc.getElementsByTagNameNS(A, 'blip')).map(async (blip) => {
    try {
      const bf = blip.parentElement;
      if (!bf) return;
      const pct = (el: Element | undefined, k: string) => (+(el?.getAttribute(k) ?? 0) || 0) / 100000;
      const sr = kid(bf, 'srcRect', A), fr = kid(kid(bf, 'stretch', A), 'fillRect', A);
      const s = ['l', 't', 'r', 'b'].map((k) => pct(sr, k)), f = ['l', 't', 'r', 'b'].map((k) => pct(fr, k));
      if (s.every((v) => Math.abs(v) < 0.001) && f.every((v) => Math.abs(v) < 0.001)) return;
      const id = blip.getAttributeNS(R, 'embed') ?? blip.getAttribute('r:embed');
      const url = id ? media.get(id) : undefined;
      if (!url || url.startsWith('data:image/svg')) return;
      let frame: Element | null = bf;
      while (frame && !(frame.namespaceURI === WP && (frame.localName === 'anchor' || frame.localName === 'inline'))) frame = frame.parentElement;
      const ext = frame ? kid(frame, 'extent', WP) : undefined;
      const cx = +(ext?.getAttribute('cx') ?? 0), cy = +(ext?.getAttribute('cy') ?? 0);
      if (!cx || !cy) return;
      const im = new Image();
      im.src = url;
      await im.decode();
      const nw = im.naturalWidth, nh = im.naturalHeight;
      const sw = nw * (1 - s[0] - s[2]), sh = nh * (1 - s[1] - s[3]), fw = 1 - f[0] - f[2], fh = 1 - f[1] - f[3];
      if (sw <= 0 || sh <= 0 || fw <= 0 || fh <= 0) return;
      const CW = Math.max(1, Math.round(Math.min(2400, sw / fw))), CH = Math.max(1, Math.round((CW * cy) / cx));
      const c = document.createElement('canvas');
      c.width = CW; c.height = CH;
      c.getContext('2d')!.drawImage(im, s[0] * nw, s[1] * nh, sw, sh, f[0] * CW, f[1] * CH, fw * CW, fh * CH);
      cropped.set(blip, /^data:image\/(png|gif)/.test(url) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92));
    } catch { /* giữ ảnh gốc */ }
  }));

  // ----- Mặc định tài liệu (Normal) -----
  const normPP = merge<PP>(defPP, stylePP(defaultPStyle));
  const normRP = merge<RP>(defRP, styleRP(defaultPStyle));
  const baseFont = normRP.font ?? theme.minor;
  const baseSize = normRP.size ?? 11;
  const lineMul = (pp: PP) => (pp.lineRule === 'auto' && pp.line ? pp.line / 240 : 1);
  const defaults: DocDefaults = {
    font: baseFont, size: baseSize, after: (normPP.after ?? 0) / 20,
    line: Math.round(lineMul(normPP) * lineFactor(baseFont) * 100) / 100,
  };

  /* ================= Duyệt nội dung ================= */
  /** after: hộp chữ cùng dòng (đưa ra thành đoạn sau đoạn chứa nó); anchors: ảnh nổi của đoạn; frames: hộp chữ nổi (đứng trước đoạn) */
  interface Ctx { tablePP?: PP; tableRP?: RP; width: number; after: string[]; anchors: Anch[]; frames: string[] }
  interface Anch { html: string; key: { y0: number; y1: number; x: number; free: boolean } }
  const newCtx = (c: Omit<Ctx, 'after' | 'anchors' | 'frames'>): Ctx => ({ ...c, after: [], anchors: [], frames: [] });
  const PB = '\u0000PB\u0000';
  const counters = new Map<string, number>();

  // Lề trang (đổi toạ độ ảnh nổi tính theo trang / lề sang theo cột / đoạn)
  const pageMar = (() => {
    const ss = doc.getElementsByTagNameNS(W, 'sectPr'), mar = kid(ss[ss.length - 1], 'pgMar');
    return { left: twPx(num(at(mar, 'left')) ?? 1440), top: twPx(num(at(mar, 'top')) ?? 1440) };
  })();
  /** Toạ độ ảnh nổi theo mốc của GreenLight: x từ mép trái cột, y từ đầu đoạn neo (mốc khác của Word: quy đổi gần đúng) */
  function placeOf(an: NonNullable<ReturnType<typeof readAnchor>>) {
    let x = an.x, y = an.y;
    if (an.side === 'none') {
      if (['page', 'leftMargin', 'insideMargin', 'outsideMargin'].includes(an.relH)) x -= pageMar.left;
      else if (an.relH === 'rightMargin') x += contentPx;
    }
    if (an.alignV) y = 0;
    else if (an.relV === 'page' || an.relV === 'topMargin') y -= pageMar.top;
    return { side: an.side, x: Math.round(x), y: Math.round(y) };
  }
  const keyX = (side: string, x: number, w: number) => (side === 'none' ? x : side === 'right' ? 1e5 - w : side === 'center' ? 5e4 : -1e5);
  const escA = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  /** Phần tử đầu tiên (theo tên) của hình, bỏ qua phần nằm trong hộp chữ của hình */
  const own = (container: Element, ns: string, name: string) => Array.from(container.getElementsByTagNameNS(ns, name)).find((e) => {
    for (let p = e.parentElement; p && p !== container; p = p.parentElement) if (p.localName === 'txbxContent') return false;
    return true;
  });

  function imageHtml(container: Element, ctx: Ctx): string {
    const blip = own(container, A, 'blip');
    const vimg = own(container, V, 'imagedata');
    const id = blip?.getAttributeNS(R, 'embed') ?? blip?.getAttribute('r:embed') ?? vimg?.getAttributeNS(R, 'id') ?? vimg?.getAttribute('r:id');
    const src = (blip && cropped.get(blip)) || (id ? media.get(id) : undefined);
    if (!src) return '';
    const ext = own(container, WP, 'extent');
    let w = ext ? +(ext.getAttribute('cx') ?? 0) / 9525 : 0, h = ext ? +(ext.getAttribute('cy') ?? 0) / 9525 : 0;
    if (!w && vimg) {
      const st = vimg.parentElement?.getAttribute('style') ?? '';
      const mw = /width:\s*([\d.]+)pt/.exec(st), mh = /height:\s*([\d.]+)pt/.exec(st);
      if (mw) w = +mw[1] * 4 / 3;
      if (mh) h = +mh[1] * 4 / 3;
    }
    const alt = own(container, WP, 'docPr')?.getAttribute('descr') ?? '';
    const size = `${w ? ` width="${Math.round(w)}"` : ''}${w && h ? ` height="${Math.round(h)}"` : ''}${alt ? ` alt="${escA(alt)}"` : ''}`;
    const anc = own(container, WP, 'anchor');
    const an = anc ? readAnchor(new XMLSerializer().serializeToString(anc)) : null;
    if (!an) return `<img src="${src}"${size}>`;
    // Ảnh nổi: gom lại, đặt ở đầu đoạn (xem paragraph)
    const pos = placeOf(an);
    const html = `<img src="${src}" data-wrap="${an.wrap}" data-side="${pos.side}" data-ox="${pos.x}" data-oy="${pos.y}" data-dist="${an.dist.join(' ')}"${size}>`;
    ctx.anchors.push({ html, key: { y0: pos.y - an.dist[0], y1: pos.y + (h || w) + an.dist[2], x: keyX(pos.side, pos.x, w), free: an.wrap === 'behind' || an.wrap === 'front' } });
    return '';
  }

  /** Màu tô / màu viền của hình (srgbClr hoặc màu theme cơ bản); null = không có */
  const shapeColor = (el: El): string | null | undefined => {
    if (!el) return undefined;
    if (kid(el, 'noFill', A)) return null;
    const sf = kid(el, 'solidFill', A);
    if (!sf) return undefined;
    const rgb = safeHex(kid(sf, 'srgbClr', A)?.getAttribute('val'));
    if (rgb) return `#${rgb}`;
    const sc = kid(sf, 'schemeClr', A)?.getAttribute('val');
    return sc === 'bg1' || sc === 'lt1' ? '#ffffff' : sc === 'tx1' || sc === 'dk1' ? '#000000' : undefined;
  };
  /** Nội dung hộp văn bản: hộp nổi -> khối hộp chữ đặt theo toạ độ; còn lại đưa ra thành đoạn ngay sau đoạn chứa nó */
  function textboxes(container: Element, ctx: Ctx) {
    for (const tx of Array.from(container.getElementsByTagNameNS(W, 'txbxContent'))) {
      if (tx.parentElement?.closest?.('txbxContent')) continue;
      if (!tx.textContent?.trim()) continue; // khung trống (vd. hình chỉ có nền ảnh)
      const inner = blocks(tx, newCtx({ tablePP: ctx.tablePP, tableRP: ctx.tableRP, width: ctx.width }));
      let anc: Element | null = tx.parentElement, wsp: Element | null = null;
      for (; anc && anc !== container.parentElement; anc = anc.parentElement) {
        if (anc.namespaceURI === WPS && anc.localName === 'wsp') wsp = anc;
        if (anc.namespaceURI === WP && (anc.localName === 'anchor' || anc.localName === 'inline')) break;
      }
      const an = anc?.localName === 'anchor' ? readAnchor(new XMLSerializer().serializeToString(anc)) : null;
      const ext = an && anc ? kid(anc, 'extent', WP) : undefined;
      if (!an || !ext) { ctx.after.push(inner); continue; }
      const w = Math.round(+(ext.getAttribute('cx') ?? 0) / 9525), h = Math.round(+(ext.getAttribute('cy') ?? 0) / 9525);
      const spPr = wsp ? kid(wsp, 'spPr', WPS) : undefined, bodyPr = wsp ? kid(wsp, 'bodyPr', WPS) : undefined;
      const fill = shapeColor(spPr), line = shapeColor(kid(spPr, 'ln', A));
      const ins = [['tIns', 45720], ['rIns', 91440], ['bIns', 45720], ['lIns', 91440]].map(([k, d]) => Math.round((+(bodyPr?.getAttribute(k as string) ?? d) || 0) / 9525 * 10) / 10);
      const va = bodyPr?.getAttribute('anchor') ?? 't';
      const auto = !!kid(bodyPr, 'spAutoFit', A);
      const pos = placeOf(an);
      ctx.frames.push(`<div data-textframe data-wrap="${an.wrap}" data-side="${pos.side}" data-ox="${pos.x}" data-oy="${pos.y}" data-dist="${an.dist.join(' ')}" data-w="${w}" data-h="${h}"`
        + ` data-inset="${ins.join(' ')}"${fill ? ` data-fill="${fill}"` : ''}${line ? ` data-line="${line}"` : ''}${va !== 't' ? ` data-valign="${escA(va)}"` : ''}${auto ? ' data-autofit' : ''}>${inner || '<p></p>'}</div>`);
    }
  }

  function runHtml(r: Element, base: RP, ctx: Ctx, field: string[], stats: { sizes: number[]; fonts: Map<string, number> }) {
    const rPr = kid(r, 'rPr');
    const rp = merge<RP>(base, styleRP(at(kid(rPr, 'rStyle'), 'val') ?? undefined), readRP(rPr, theme));
    let text = '';
    const flushText = (s: string) => { text += s; };
    for (const c of Array.from(r.children)) {
      if (c.namespaceURI === MC && c.localName === 'AlternateContent') {
        const choice = kid(c, 'Choice', MC) ?? kid(c, 'Fallback', MC);
        if (choice) { text += imageHtml(choice, ctx); textboxes(choice, ctx); }
        continue;
      }
      if (c.namespaceURI !== W) continue;
      switch (c.localName) {
        case 'fldChar': {
          const t = at(c, 'fldCharType');
          if (t === 'begin') field.push('instr'); else if (t === 'separate') field[field.length - 1] = 'result'; else if (t === 'end') field.pop();
          break;
        }
        case 't': case 'delText': if (!field.length || field[field.length - 1] === 'result') flushText(esc(rp.caps ? (c.textContent ?? '').toUpperCase() : c.textContent ?? '')); break;
        case 'tab': flushText('\t'); break;
        case 'br': flushText(at(c, 'type') === 'page' ? PB : '<br>'); break;
        case 'cr': flushText('<br>'); break;
        case 'noBreakHyphen': flushText('‑'); break;
        case 'sym': { const code = parseInt(at(c, 'char') ?? '', 16); if (code && code < 0xf000) flushText(String.fromCharCode(code)); break; }
        case 'drawing': case 'pict': case 'object': text += imageHtml(c, ctx); textboxes(c, ctx); break;
      }
    }
    if (!text || rp.vanish) return '';
    const plain = text.replace(/<[^>]+>|\u0000PB\u0000/g, '');
    const size = rp.size ?? baseSize, font = rp.font ?? baseFont;
    if (plain.trim()) { stats.sizes.push(size); stats.fonts.set(font, (stats.fonts.get(font) ?? 0) + plain.length); }
    const css: string[] = [];
    if (font !== baseFont) css.push(`font-family: ${/^[A-Za-z][\w-]*$/.test(font) ? font : `'${font}'`}`);
    if (size !== baseSize) css.push(`font-size: ${size}pt`);
    if (rp.color && rp.color.toLowerCase() !== '#000000') css.push(`color: ${rp.color}`);
    if (rp.shd && !rp.hl) css.push(`background-color: ${rp.shd}`);
    // Giãn chữ (w:w %) và khoảng cách ký tự (w:spacing) -> letter-spacing gần đúng
    const ls = ((rp.scale ?? 100) - 100) / 100 * 0.5 * size + (rp.spacing ?? 0) / 20;
    if (Math.abs(ls) >= 0.05) css.push(`letter-spacing: ${Math.round(ls * 100) / 100}pt`);
    // Ký tự đặc biệt PB phải nằm ngoài thẻ định dạng
    return text.split(PB).map((part) => {
      if (!part) return part;
      let h = css.length ? `<span style="${css.join('; ')}">${part}</span>` : part;
      if (rp.hl && HL[rp.hl]) h = `<mark data-color="${HL[rp.hl]}" style="background-color: ${HL[rp.hl]}">${h}</mark>`;
      if (rp.vert === 'superscript') h = `<sup>${h}</sup>`;
      if (rp.vert === 'subscript') h = `<sub>${h}</sub>`;
      if (rp.strike) h = `<s>${h}</s>`;
      if (rp.u) h = `<u>${h}</u>`;
      if (rp.i) h = `<em>${h}</em>`;
      if (rp.b) h = `<strong>${h}</strong>`;
      return h;
    }).join(PB);
  }

  function inlines(el: Element, base: RP, ctx: Ctx, field: string[], stats: { sizes: number[]; fonts: Map<string, number> }): string {
    let out = '';
    for (const c of Array.from(el.children)) {
      if (c.namespaceURI !== W) continue;
      switch (c.localName) {
        case 'r': out += wrapCmt(runHtml(c, base, ctx, field, stats)); break;
        case 'commentRangeStart': openCmt.add('w' + (at(c, 'id') ?? '')); break;
        case 'commentRangeEnd': openCmt.delete('w' + (at(c, 'id') ?? '')); break;
        case 'ins': case 'moveTo': { const h = inlines(c, base, ctx, field, stats); if (h) out += `<ins class="gl-ins"${revAttr(c)}>${h}</ins>`; break; }
        case 'del': case 'moveFrom': { const h = inlines(c, base, ctx, field, stats); if (h) out += `<del class="gl-del"${revAttr(c)}>${h}</del>`; break; }
        case 'hyperlink': {
          const id = c.getAttributeNS(R, 'id') ?? c.getAttribute('r:id');
          const href = id ? safeHref(rels.get(id)?.target ?? '') : '';
          const inner = inlines(c, base, ctx, field, stats);
          out += href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${inner}</a>` : inner;
          break;
        }
        case 'sdt': out += inlines(kid(c, 'sdtContent') ?? c, base, ctx, field, stats); break;
        case 'fldSimple': case 'smartTag': case 'customXml': case 'dir': case 'bdo':
          out += inlines(c, base, ctx, field, stats); break;
      }
    }
    return out;
  }

  interface Item { html: string; frame?: boolean; list?: { numId: string; ilvl: number; tag: 'ul' | 'ol'; style: string; start: number } }

  function paragraph(p: Element, ctx: Ctx): Item[] {
    const pPr = kid(p, 'pPr');
    const sId = at(kid(pPr, 'pStyle'), 'val') ?? defaultPStyle;
    const direct = readPP(pPr);
    const sPP = stylePP(sId), sRP = styleRP(sId);
    // Kiểu bảng đè kiểu Normal (giống Word: bảng "Table Grid" bỏ khoảng cách sau đoạn)
    const isDefault = sId === defaultPStyle;
    const basePP = isDefault ? merge<PP>(defPP, sPP, ctx.tablePP) : merge<PP>(defPP, ctx.tablePP, sPP);
    const numId = direct.numId ?? sPP.numId, ilvl = direct.ilvl ?? sPP.ilvl ?? 0;
    // Mục đánh số đứng lẻ (cả tài liệu chỉ một mục, bắt đầu > 1 - thường do tự đánh số khi gõ "10. "):
    // hiện như chữ gõ tay "10. " để khớp các mục gõ tay xung quanh
    const lv0 = levelOf(numId, ilvl);
    const lone = !!lv0 && !!numId && numUse.get(numId) === 1 && lv0.fmt === 'decimal' && lv0.start > 1;
    const lvl = lone ? undefined : lv0;
    const pp = merge<PP>(basePP, lvl?.pp, direct);
    const rBase = isDefault ? merge<RP>(defRP, sRP, ctx.tableRP) : merge<RP>(defRP, ctx.tableRP, sRP);
    const stats = { sizes: [] as number[], fonts: new Map<string, number>() };
    let inner = inlines(p, rBase, ctx, [], stats);
    if (lone) inner = /^<span[^>]*>/.test(inner) ? inner.replace(/^(<span[^>]*>)/, `$1${lv0!.start}. `) : `${lv0!.start}. ${inner}`;
    // Ảnh nổi đứng đầu đoạn, theo hàng trên -> dưới, trái -> phải (xem imgWrap.tsx)
    const anchors = orderAnchored(ctx.anchors.splice(0), (a) => a.key).map((a) => a.html).join('');
    const markRP = merge<RP>(rBase, readRP(kid(pPr, 'rPr'), theme));

    // Chiều cao dòng: theo cỡ chữ lớn nhất trong đoạn (đoạn trống: theo dấu đoạn)
    const maxSize = stats.sizes.length ? Math.max(...stats.sizes) : markRP.size ?? rBase.size ?? baseSize;
    const domFont = [...stats.fonts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? markRP.font ?? rBase.font ?? baseFont;
    const single = lineFactor(domFont) * maxSize;
    const lh = pp.lineRule === 'exact' ? (pp.line ?? 240) / 20
      : pp.lineRule === 'atLeast' ? Math.max((pp.line ?? 0) / 20, single)
      : lineMul(pp) * single;

    const css: string[] = [];
    const jc = pp.jc === 'both' || pp.jc === 'distribute' ? 'justify' : pp.jc === 'end' ? 'right' : pp.jc === 'start' ? 'left' : pp.jc;
    if (jc && jc !== 'left') css.push(`text-align: ${jc}`);
    css.push(`line-height: ${Math.round(lh * 100) / 100}pt`);
    const isList = !!lvl && !!inner.replace(/<[^>]+>/g, '').trim();
    inner = anchors + inner;
    // "Không thêm khoảng cách giữa các đoạn cùng kiểu" (contextualSpacing): bỏ khoảng cách trước khi đoạn liền trước
    // cùng kiểu, bỏ khoảng cách sau khi đoạn liền sau cùng kiểu; đoạn đầu / cuối nhóm vẫn giữ khoảng cách với bên ngoài
    const sameStyle = (q: Element | null) => !!q && q.localName === 'p' && q.namespaceURI === W && (at(kid(kid(q, 'pPr'), 'pStyle'), 'val') ?? defaultPStyle) === sId;
    const ctxBefore = !!pp.contextual && sameStyle(p.previousElementSibling);
    const ctxAfter = !!pp.contextual && sameStyle(p.nextElementSibling);
    if (pp.before && !ctxBefore) css.push(`padding-top: ${pp.before / 20}pt`);
    css.push(`margin-bottom: ${ctxAfter ? 0 : (pp.after ?? 0) / 20}pt`);
    if (!isList) {
      if (pp.left) css.push(`margin-left: ${Math.round(twPx(pp.left))}px`);
      const ti = pp.hanging ? -pp.hanging : pp.firstLine;
      if (ti) css.push(`text-indent: ${Math.round(twPx(ti))}px`);
    }
    // Các đoạn liền nhau có khung giống hệt: Word chỉ kẻ mép ngoài của cả nhóm
    const sameRule = (q: Element | null) => !!q && q.localName === 'p' && (['top', 'bottom'] as const).every((e) => readRule(kid(kid(kid(q, 'pPr'), 'pBdr'), e)) === readRule(kid(kid(pPr, 'pBdr'), e)));
    if (pp.ruleTop && !sameRule(p.previousElementSibling)) css.push(`border-top: ${pp.ruleTop}`);
    if (pp.ruleBottom && !sameRule(p.nextElementSibling)) css.push(`border-bottom: ${pp.ruleBottom}`);
    if (pp.right) css.push(`margin-right: ${Math.round(twPx(pp.right))}px`);
    // CSS chỉ có bước tab đều: lấy điểm dừng đầu tiên (trừ thụt lề) làm bước tab
    if (pp.tabs?.length && inner.includes('\t')) {
      const first = pp.tabs.find((x) => x > (isList ? 0 : pp.left ?? 0)) ?? pp.tabs[0];
      const ts = Math.round(twPx(first - (isList ? 0 : pp.left ?? 0)));
      if (ts > 4) css.push(`tab-size: ${ts}px`);
    }
    const ol = pp.outline != null && pp.outline < 9 ? ` data-outline="${pp.outline + 1}"` : '';
    // Đoạn trống: giữ định dạng của dấu đoạn để chữ gõ vào sau này đúng phông (paraMark.ts)
    let mk = '';
    if (!inner) {
      const m: ParaMarkStyle = {
        ...(markRP.font && markRP.font !== baseFont ? { font: markRP.font } : {}), ...(markRP.size && markRP.size !== baseSize ? { size: markRP.size } : {}),
        ...(markRP.b ? { b: 1 } : {}), ...(markRP.i ? { i: 1 } : {}), ...(markRP.u ? { u: 1 } : {}), ...(markRP.color ? { color: markRP.color } : {}),
      };
      if (Object.keys(m).length) mk = ` data-para-mark="${esc(JSON.stringify(m))}"`;
    }
    const open = `<p${ol}${mk} style="${css.join('; ')}">`;

    const items: Item[] = [];
    if (pp.pageBreakBefore) items.push({ html: '<div data-page-break="true"></div>' });
    for (const f of ctx.frames.splice(0)) items.push({ html: f, frame: true });
    const parts = inner.split(PB);
    parts.forEach((part, i) => {
      if (i > 0) items.push({ html: '<div data-page-break="true"></div>' });
      if (i > 0 && !part && i === parts.length - 1) return; // ngắt trang cuối đoạn: không thêm đoạn trống
      const html = `${open}${part}</p>`;
      if (isList && i === 0) {
        const tag = lvl!.fmt === 'bullet' ? 'ul' : 'ol';
        const lst: string[] = [];
        if (tag === 'ul') {
          const ch = lvl!.text;
          lst.push(`list-style-type: ${!ch || '•·'.includes(ch) ? 'disc' : ch === 'o' ? 'circle' : '§▪■'.includes(ch) ? 'square' : `"${ch.replace(/"/g, '')} "`}`);
        } else {
          lst.push(`list-style-type: ${({ decimal: 'decimal', lowerLetter: 'lower-alpha', upperLetter: 'upper-alpha', lowerRoman: 'lower-roman', upperRoman: 'upper-roman' } as Record<string, string>)[lvl!.fmt] ?? 'decimal'}`);
        }
        const left = pp.left ?? (ilvl + 1) * 720;
        lst.push(`padding-left: ${Math.round(twPx(left))}px`);
        const key = `${numId}:${ilvl}`;
        const n = counters.get(key) ?? lvl!.start;
        counters.set(key, n + 1);
        for (const k of [...counters.keys()]) { const [id, l] = k.split(':'); if (id === numId && +l > ilvl) counters.delete(k); }
        items.push({ html, list: { numId: numId!, ilvl, tag, style: lst.join('; '), start: n } });
      } else items.push({ html });
    });
    for (const a of ctx.after.splice(0)) items.push({ html: a });
    return items;
  }

  /** Ghép các đoạn có đánh số thành danh sách lồng nhau (ul/ol > li > p) */
  function emit(items: Item[]): string {
    let out = '';
    const stack: { tag: string; ilvl: number; numId: string; li: boolean }[] = [];
    const closeTop = () => { const s = stack.pop()!; out += `${s.li ? '</li>' : ''}</${s.tag}>`; };
    for (const it of items) {
      const l = it.list;
      // Hộp chữ nổi: không cắt ngang danh sách (nằm cuối mục trước, ngay trên đoạn neo)
      if (it.frame) { out += it.html; continue; }
      if (!l) { while (stack.length) closeTop(); out += it.html; continue; }
      while (stack.length && (stack[stack.length - 1].ilvl > l.ilvl || (stack[stack.length - 1].ilvl === l.ilvl && (stack[stack.length - 1].tag !== l.tag || stack[stack.length - 1].numId !== l.numId)))) closeTop();
      const top = stack[stack.length - 1];
      if (top && top.ilvl === l.ilvl) { if (top.li) out += '</li>'; }
      else {
        out += `<${l.tag} data-list-style="${esc(l.style)}" style="${esc(l.style)}"${l.tag === 'ol' && l.start !== 1 ? ` start="${l.start}"` : ''}>`;
        stack.push({ tag: l.tag, ilvl: l.ilvl, numId: l.numId, li: false });
      }
      out += `<li>${it.html}`;
      stack[stack.length - 1].li = true;
    }
    while (stack.length) closeTop();
    return out;
  }

  // Chiều cao vùng chữ của trang (px): hàng "tối thiểu" cao hơn mức này là dữ liệu lỗi, bỏ qua
  const bodyHpx = (() => {
    const ss = doc.getElementsByTagNameNS(W, 'sectPr'), sp = ss[ss.length - 1];
    const h = num(at(kid(sp, 'pgSz'), 'h')) ?? 16838, mar = kid(sp, 'pgMar');
    return twPx(h - Math.abs(num(at(mar, 'top')) ?? 1440) - Math.abs(num(at(mar, 'bottom')) ?? 1440));
  })();
  function table(tbl: Element, ctx: Ctx): string {
    const tblPr = kid(tbl, 'tblPr');
    const tsId = at(kid(tblPr, 'tblStyle'), 'val') ?? defaultTStyle;
    const tChain = chain(tsId);
    const borders = merge<Borders>(...tChain.map((s) => s.borders), readBorders(kid(tblPr, 'tblBorders')));
    const mar = merge<ReturnType<typeof readMargins>>({ left: twPx(108), right: twPx(108), top: 0, bottom: 0 }, ...tChain.map((s) => s.cellMar), readMargins(kid(tblPr, 'tblCellMar')));
    const tablePP = merge<PP>(...tChain.map((s) => s.pp)), tableRP = merge<RP>(...tChain.map((s) => s.rp));

    let grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map((g) => twPx(num(at(g, 'w')) ?? 0));
    const total = grid.reduce((a, b) => a + b, 0);
    if (total > ctx.width && total > 0) grid = grid.map((w) => (w * ctx.width) / total);

    // Lưới ô: tính rowspan từ vMerge
    const rows = kids(tbl, 'tr');
    type Cell = { tc: Element; start: number; span: number; cont: boolean; rowspan: number };
    const matrix: Cell[][] = rows.map((tr) => {
      let col = num(at(kid(kid(tr, 'trPr'), 'gridBefore'), 'val')) ?? 0;
      return kids(tr, 'tc').map((tc) => {
        const tcPr = kid(tc, 'tcPr');
        const span = num(at(kid(tcPr, 'gridSpan'), 'val')) ?? 1;
        const vm = kid(tcPr, 'vMerge');
        const c = { tc, start: col, span, cont: !!vm && at(vm, 'val') !== 'restart', rowspan: 1 };
        col += span;
        return c;
      });
    });
    matrix.forEach((row, ri) => row.forEach((c) => {
      if (c.cont) return;
      for (let r = ri + 1; r < matrix.length; r++) {
        const below = matrix[r].find((x) => x.start === c.start);
        if (below?.cont) c.rowspan++; else break;
      }
    }));

    const nCols = grid.length;
    // Thụt lề bảng (tblInd, có thể âm: bảng lấn ra lề trái)
    const tInd = Math.round(twPx(num(at(kid(tblPr, 'tblInd'), 'w')) ?? 0));
    let html = tInd ? `<table data-indent="${tInd}"><tbody>` : '<table><tbody>';
    matrix.forEach((row, ri) => {
      const trH = kid(kid(rows[ri], 'trPr'), 'trHeight');
      let hpx = trH ? Math.round((num(at(trH, 'val')) ?? 0) / 15) : 0;
      if (hpx > bodyHpx && at(trH, 'hRule') !== 'exact') hpx = 0;
      html += hpx > 0 ? `<tr data-h="${hpx}" style="height: ${hpx}px">` : '<tr>';
      for (const c of row) {
        if (c.cont) continue;
        const tcPr = kid(c.tc, 'tcPr');
        const cb = readBorders(kid(tcPr, 'tcBorders'));
        const lastRow = ri + c.rowspan >= matrix.length;
        const edge = {
          top: cb.top ?? (ri === 0 ? borders.top : borders.insideH) ?? 'none',
          bottom: cb.bottom ?? (lastRow ? borders.bottom : borders.insideH) ?? 'none',
          left: cb.left ?? (c.start === 0 ? borders.left : borders.insideV) ?? 'none',
          right: cb.right ?? (c.start + c.span >= nCols ? borders.right : borders.insideV) ?? 'none',
        };
        const cm = merge<ReturnType<typeof readMargins>>(mar, readMargins(kid(tcPr, 'tcMar')));
        const cs = `border-top: ${edge.top}; border-right: ${edge.right}; border-bottom: ${edge.bottom}; border-left: ${edge.left}; padding: ${Math.round(cm.top ?? 0)}px ${Math.round(cm.right ?? 0)}px ${Math.round(cm.bottom ?? 0)}px ${Math.round(cm.left ?? 0)}px`;
        const ws = grid.slice(c.start, c.start + c.span).map((w) => Math.max(10, Math.round(w)));
        const style = [cs];
        const va = at(kid(tcPr, 'vAlign'), 'val');
        if (va === 'center' || va === 'top' || va === 'bottom') style.push(`vertical-align: ${va === 'center' ? 'middle' : va}`);
        const fill = safeHex(at(kid(tcPr, 'shd'), 'fill'));
        if (fill) style.push(`background-color: #${fill}`);
        const noBorder = Object.values(edge).every((e) => e === 'none');
        const tdir = at(kid(tcPr, 'textDirection'), 'val');
        const dirAttr = tdir === 'tbRl' || tdir === 'btLr' || tdir === 'tbRlV' ? ` data-dir="${tdir === 'btLr' ? 'btLr' : 'tbRl'}"` : '';
        const cellW = ws.reduce((a, b) => a + b, 0) || ctx.width;
        const content = blocks(c.tc, newCtx({ tablePP, tableRP, width: cellW })) || '<p></p>';
        html += `<td${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.rowspan > 1 ? ` rowspan="${c.rowspan}"` : ''}${ws.length === c.span ? ` colwidth="${ws.join(',')}"` : ''}`
          + ` data-cell-style="${esc(cs)}"${noBorder ? ' data-nb="1"' : ''}${dirAttr} style="${esc(style.join('; '))}">${content}</td>`;
      }
      html += '</tr>';
    });
    return `${html}</tbody></table>`;
  }

  function blocks(container: Element, ctx: Ctx): string {
    const items: Item[] = [];
    const walk = (el: Element) => {
      for (const c of kids(el)) {
        if (c.localName === 'p') items.push(...paragraph(c, ctx));
        else if (c.localName === 'tbl') items.push({ html: table(c, ctx) });
        else if (c.localName === 'sdt') walk(kid(c, 'sdtContent') ?? c);
        else if (c.localName === 'customXml' || c.localName === 'ins') walk(c);
      }
    };
    walk(container);
    return emit(items);
  }

  /* ----- Chiều cao Word dành cho đầu / chân trang (kể cả khi chỉ có một đoạn trống): khi "khoảng cách tới mép giấy +
     chiều cao này" lớn hơn lề trên / dưới, Word đẩy phần thân lùi vào cho khỏi đè lên (xem chỗ mở file ở editors.tsx) ----- */
  /** Một đoạn: khoảng cách trước + các dòng (cỡ chữ lớn nhất; đoạn trống theo dấu đoạn; ảnh cùng dòng cao hơn thì theo ảnh) + khoảng cách sau (pt) */
  const hfParaPt = (p: Element): number => {
    const pPr = kid(p, 'pPr');
    const sId = at(kid(pPr, 'pStyle'), 'val') ?? defaultPStyle;
    const pp = merge<PP>(defPP, stylePP(sId), readPP(pPr));
    const rBase = merge<RP>(defRP, styleRP(sId));
    const mark = merge<RP>(rBase, readRP(kid(pPr, 'rPr'), theme));
    const runs: Element[] = [];
    const collect = (el: Element) => {
      for (const c of kids(el)) {
        if (c.localName === 'r') runs.push(c);
        else if (['hyperlink', 'fldSimple', 'smartTag', 'ins', 'sdt', 'sdtContent', 'customXml'].includes(c.localName)) collect(c);
      }
    };
    collect(p);
    let size = 0, lines = 1, imgPt = 0;
    for (const r of runs) {
      if (kids(r, 't').some((t) => t.textContent) || kid(r, 'fldChar') || kid(r, 'instrText') || kid(r, 'tab')) size = Math.max(size, merge<RP>(rBase, readRP(kid(r, 'rPr'), theme)).size ?? baseSize);
      lines += kids(r, 'br').filter((b) => (at(b, 'type') ?? 'textWrapping') === 'textWrapping').length;
      for (const inl of Array.from(r.getElementsByTagNameNS(WP, 'inline'))) imgPt = Math.max(imgPt, (+(kid(inl, 'extent', WP)?.getAttribute('cy') ?? 0) || 0) / 12700);
    }
    const single = lineFactor(mark.font ?? rBase.font ?? baseFont) * (size || mark.size || rBase.size || baseSize);
    const lh = pp.lineRule === 'exact' ? (pp.line ?? 240) / 20 : pp.lineRule === 'atLeast' ? Math.max((pp.line ?? 0) / 20, single) : lineMul(pp) * single;
    return ((pp.before ?? 0) + (pp.after ?? 0)) / 20 + Math.max(lh, imgPt) + lh * (lines - 1);
  };
  const hfBlocksPt = (el: Element): number => {
    let h = 0;
    for (const c of kids(el)) {
      if (c.localName === 'p') h += hfParaPt(c);
      else if (c.localName === 'tbl') {
        for (const tr of kids(c, 'tr')) {
          const trH = kid(kid(tr, 'trPr'), 'trHeight');
          const min = (num(at(trH, 'val')) ?? 0) / 20;
          h += at(trH, 'hRule') === 'exact' ? min : Math.max(min, ...kids(tr, 'tc').map((tc) => hfBlocksPt(tc)));
        }
      } else if (c.localName === 'sdt') h += hfBlocksPt(kid(c, 'sdtContent') ?? c);
      else if (c.localName === 'customXml' || c.localName === 'ins') h += hfBlocksPt(c);
    }
    return h;
  };
  const hfHeightPx = async (kind: 'header' | 'footer') => {
    try {
      const ss = doc.getElementsByTagNameNS(W, 'sectPr'), sp = ss[ss.length - 1];
      const ref = kids(sp, `${kind}Reference`).find((r) => (at(r, 'type') ?? 'default') === 'default');
      const rid = ref ? ref.getAttributeNS(R, 'id') ?? ref.getAttribute('r:id') : null;
      const target = rid ? rels.get(rid)?.target : undefined;
      const root = target ? (await xml(target.startsWith('/') ? target.slice(1) : `word/${target}`))?.documentElement : undefined;
      return root ? Math.round(hfBlocksPt(root) * (96 / 72) * 100) / 100 : 0;
    } catch { return 0; }
  };

  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const html = blocks(body, newCtx({ width: contentPx })) || '<p></p>';
  return {
    html, defaults, comments: comments.filter((c) => html.includes(`data-cid="${c.id}"`)),
    hf: { header: await hfHeightPx('header'), footer: await hfHeightPx('footer') },
  };
}
