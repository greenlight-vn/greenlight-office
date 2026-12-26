// Đánh dấu (highlight) và ký số PDF.
// Mọi thay đổi được GHI NỐI THÊM (incremental update) vào cuối tệp gốc: không viết lại tệp,
// nên các chữ ký số đã có trước đó vẫn hợp lệ, và nhiều người có thể ký lần lượt trên cùng một tệp.
import {
  PDFDocument, PDFName, PDFArray, PDFDict, PDFRef, PDFHexString, PDFString, PDFObject,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix, drawObject,
} from 'pdf-lib';
import { IS_LINUX } from './update';

const latin1 = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
const ascii = (s: string) => new TextEncoder().encode(s);
function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function objBytes(o: PDFObject) { const b = new Uint8Array(o.sizeInBytes()); o.copyBytesInto(b, 0); return b; }

/** Tệp PDF mở để sửa kiểu ghi nối thêm. */
class Incremental {
  readonly changed = new Set<PDFRef>();
  readonly orig: Uint8Array; readonly doc: PDFDocument; readonly firstNew: number;
  private prevXref: number; private classic: boolean; private size: number;
  private constructor(orig: Uint8Array, doc: PDFDocument, firstNew: number, prevXref: number, classic: boolean, size: number) {
    this.orig = orig; this.doc = doc; this.firstNew = firstNew; this.prevXref = prevXref; this.classic = classic; this.size = size;
  }

  static async open(data: ArrayBuffer | Uint8Array) {
    const orig = data instanceof Uint8Array ? data : new Uint8Array(data);
    const doc = await PDFDocument.load(orig, { updateMetadata: false });
    if (doc.context.trailerInfo.Encrypt) throw new Error('PDF_ENCRYPTED');
    const s = latin1(orig);
    const sx = s.lastIndexOf('startxref');
    const prev = sx >= 0 ? parseInt(s.slice(sx + 9, sx + 40).trim(), 10) : NaN;
    if (!Number.isFinite(prev)) throw new Error('PDF_NO_XREF');
    const classic = s.startsWith('xref', prev) || /^\s*xref/.test(s.slice(prev, prev + 20));
    // /Size của bảng xref cuối cùng (số đối tượng mới phải lớn hơn mọi số đã dùng)
    const area = classic ? s.slice(s.lastIndexOf('trailer', sx), sx) : s.slice(prev, prev + 4000);
    const m = /\/Size\s+(\d+)/.exec(area);
    const size = Math.max(m ? +m[1] : 0, doc.context.largestObjectNumber + 1);
    doc.context.largestObjectNumber = size - 1;
    return new Incremental(orig, doc, size, prev, classic, size);
  }

  get ctx() { return this.doc.context; }
  page(i: number) { const p = this.doc.getPage(i); return { page: p, ref: p.ref }; }

  /** Thêm chú thích (annotation) vào trang */
  addAnnot(pageIndex: number, annot: PDFRef) {
    const { page, ref } = this.page(pageIndex);
    const raw = page.node.get(PDFName.of('Annots'));
    if (raw instanceof PDFRef) {
      const arr = this.ctx.lookup(raw, PDFArray); arr.push(annot); this.changed.add(raw);
    } else {
      const arr = raw instanceof PDFArray ? raw : this.ctx.obj([]);
      arr.push(annot); page.node.set(PDFName.of('Annots'), arr); this.changed.add(ref);
    }
  }

  /** Thêm trường chữ ký vào AcroForm của tài liệu */
  addField(field: PDFRef) {
    const rootRef = this.ctx.trailerInfo.Root as PDFRef;
    const cat = this.doc.catalog;
    let formRaw = cat.get(PDFName.of('AcroForm'));
    let form: PDFDict;
    if (formRaw instanceof PDFRef) { form = this.ctx.lookup(formRaw, PDFDict); this.changed.add(formRaw); }
    else if (formRaw instanceof PDFDict) { form = formRaw; this.changed.add(rootRef); }
    else { form = this.ctx.obj({ Fields: [] }); formRaw = this.ctx.register(form); cat.set(PDFName.of('AcroForm'), formRaw); this.changed.add(rootRef); }
    form.set(PDFName.of('SigFlags'), this.ctx.obj(3));
    const fRaw = form.get(PDFName.of('Fields'));
    if (fRaw instanceof PDFRef) { this.ctx.lookup(fRaw, PDFArray).push(field); this.changed.add(fRaw); }
    else { const arr = fRaw instanceof PDFArray ? fRaw : this.ctx.obj([]); arr.push(field); form.set(PDFName.of('Fields'), arr); }
  }

  /** Ghi phần nối thêm: các đối tượng mới/đã đổi + bảng xref mới trỏ về bảng cũ (/Prev). */
  save(): Uint8Array {
    const objs = new Map<number, PDFObject>();
    for (const [ref, obj] of this.ctx.enumerateIndirectObjects())
      if (ref.objectNumber >= this.firstNew || this.changed.has(ref)) objs.set(ref.objectNumber, obj);
    const parts: Uint8Array[] = [this.orig];
    let pos = this.orig.length;
    const last = this.orig[this.orig.length - 1];
    if (last !== 0x0a && last !== 0x0d) { parts.push(ascii('\n')); pos++; }
    const offsets = new Map<number, number>();
    for (const [num, obj] of [...objs].sort((a, b) => a[0] - b[0])) {
      const b = concat([ascii(`${num} 0 obj\n`), objBytes(obj), ascii('\nendobj\n')]);
      offsets.set(num, pos); parts.push(b); pos += b.length;
    }
    const { Root, Info, ID } = this.ctx.trailerInfo;
    const extra = `/Root ${Root}${Info ? ` /Info ${Info}` : ''}${ID ? ` /ID ${ID.toString()}` : ''} /Prev ${this.prevXref}`;
    const runs = (nums: number[]) => {
      const r: [number, number[]][] = [];
      for (const n of nums) { const l = r[r.length - 1]; if (l && l[0] + l[1].length === n) l[1].push(n); else r.push([n, [n]]); }
      return r;
    };
    const xrefAt = pos;
    if (this.classic) {
      const size = Math.max(this.size, this.ctx.largestObjectNumber + 1);
      let x = 'xref\n';
      for (const [start, nums] of runs([...offsets.keys()].sort((a, b) => a - b))) {
        x += `${start} ${nums.length}\n`;
        for (const n of nums) x += `${String(offsets.get(n)).padStart(10, '0')} 00000 n\r\n`;
      }
      x += `trailer\n<< /Size ${size} ${extra} >>\nstartxref\n${xrefAt}\n%%EOF\n`;
      parts.push(ascii(x));
    } else {
      // Tệp gốc dùng xref dạng stream: phần nối thêm cũng dùng xref stream
      const xnum = this.ctx.largestObjectNumber + 1;
      offsets.set(xnum, xrefAt);
      const nums = [...offsets.keys()].sort((a, b) => a - b);
      const rows = new Uint8Array(nums.length * 7);
      nums.forEach((n, i) => {
        const o = offsets.get(n)!;
        rows.set([1, (o >>> 24) & 255, (o >>> 16) & 255, (o >>> 8) & 255, o & 255, 0, 0], i * 7);
      });
      const index = runs(nums).map(([s, l]) => `${s} ${l.length}`).join(' ');
      parts.push(ascii(`${xnum} 0 obj\n<< /Type /XRef /Size ${xnum + 1} /Index [${index}] /W [1 4 2] ${extra} /Length ${rows.length} >>\nstream\n`),
        rows, ascii(`\nendstream\nendobj\nstartxref\n${xrefAt}\n%%EOF\n`));
    }
    return concat(parts);
  }
}

/* ======================= Đánh dấu ======================= */
export type Rect = [number, number, number, number]; // x1, y1, x2, y2 (đơn vị PDF, gốc dưới trái)
export interface Highlight { id: string; page: number; rects: Rect[]; color: string }

const hexRgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
/** Trắng / đen: tô che kín (phủ trắng, bôi đen) thay vì đánh dấu trong suốt */
export const isCoverColor = (c: string) => /^#(ffffff|000000)$/i.test(c);
const n2 = (v: number) => +v.toFixed(2);

/** Ghi các vùng đánh dấu thành chú thích Highlight chuẩn (mở được trong Adobe, Foxit, trình duyệt...). */
export async function saveHighlights(data: ArrayBuffer, hls: Highlight[], author: string): Promise<Uint8Array> {
  const inc = await Incremental.open(data);
  const ctx = inc.ctx;
  for (const h of hls) {
    const [r, g, b] = hexRgb(h.color);
    const cover = isCoverColor(h.color);
    const xs = h.rects.flatMap((q) => [q[0], q[2]]), ys = h.rects.flatMap((q) => [q[1], q[3]]);
    const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map(n2);
    const content = `/GS0 gs ${n2(r)} ${n2(g)} ${n2(b)} rg\n` + h.rects.map((q) => `${n2(q[0])} ${n2(q[1])} ${n2(q[2] - q[0])} ${n2(q[3] - q[1])} re f`).join('\n');
    const ap = ctx.register(ctx.stream(content, {
      Type: 'XObject', Subtype: 'Form', BBox: bbox,
      Resources: { ExtGState: { GS0: { Type: 'ExtGState', BM: cover ? 'Normal' : 'Multiply', ca: 1, CA: 1 } } },
    }));
    // Trắng/đen là ô tô che (Square có nền), không phải Highlight: trình xem nào cũng trộn Highlight kiểu nhân màu nên trắng sẽ không thấy
    const kind = cover
      ? { Subtype: 'Square', IC: [r, g, b], BS: { W: 0 } }
      : { Subtype: 'Highlight', QuadPoints: h.rects.flatMap((q) => [q[0], q[3], q[2], q[3], q[0], q[1], q[2], q[1]].map(n2)) };
    const annot = ctx.register(ctx.obj({
      Type: 'Annot', ...kind, Rect: bbox, F: 4, C: [r, g, b], CA: 1,
      P: inc.page(h.page).ref, T: PDFHexString.fromText(author), NM: PDFString.of(h.id),
      M: PDFString.fromDate(new Date()), AP: { N: ap },
    }));
    inc.addAnnot(h.page, annot);
  }
  return inc.save();
}

/* ======================= Ký số ======================= */
const SIG_BYTES = 16384; // chỗ dành cho chữ ký CMS (đủ cho cả chuỗi chứng thư của CA Việt Nam)
const PLACEHOLDER = '9999999999';

export interface SignOptions {
  page: number; rect: Rect; appearance: Uint8Array; name: string; reason?: string; location?: string;
  /** Ký dữ liệu (các đoạn ByteRange), trả về chữ ký CMS/PKCS#7 dạng DER */
  sign: (data: Uint8Array) => Promise<Uint8Array>;
}

export async function signPdf(data: ArrayBuffer, o: SignOptions): Promise<Uint8Array> {
  const inc = await Incremental.open(data);
  const ctx = inc.ctx;
  const [x1, y1, x2, y2] = o.rect, w = x2 - x1, h = y2 - y1;
  const img = await inc.doc.embedPng(o.appearance);
  await img.embed();
  const ap = ctx.register(ctx.formXObject(
    [pushGraphicsState(), concatTransformationMatrix(w, 0, 0, h, 0, 0), drawObject('Im0'), popGraphicsState()],
    { BBox: [0, 0, w, h], Resources: { XObject: { Im0: img.ref } } }));
  const sig = ctx.register(ctx.obj({
    Type: 'Sig', Filter: 'Adobe.PPKLite', SubFilter: 'adbe.pkcs7.detached',
    ByteRange: [0, +PLACEHOLDER, +PLACEHOLDER, +PLACEHOLDER],
    Contents: PDFHexString.of('0'.repeat(SIG_BYTES * 2)),
    M: PDFString.fromDate(new Date()), Name: PDFHexString.fromText(o.name),
    ...(o.reason ? { Reason: PDFHexString.fromText(o.reason) } : {}),
    ...(o.location ? { Location: PDFHexString.fromText(o.location) } : {}),
  }));
  const n = (await listSignatures(data).catch(() => [])).length + 1;
  const widget = ctx.register(ctx.obj({
    Type: 'Annot', Subtype: 'Widget', FT: 'Sig', T: PDFHexString.fromText(`GreenLight_Signature_${n}_${Date.now()}`),
    V: sig, Rect: [x1, y1, x2, y2].map(n2), F: 132, P: inc.page(o.page).ref, AP: { N: ap },
  }));
  inc.addAnnot(o.page, widget);
  inc.addField(widget);
  const out = inc.save();

  // Tìm chỗ giữ chỗ trong phần nối thêm rồi điền ByteRange
  const s = latin1(out);
  const br = s.indexOf(`${PLACEHOLDER} ${PLACEHOLDER} ${PLACEHOLDER}`, inc.orig.length);
  const cStart = s.indexOf('<' + '0'.repeat(SIG_BYTES * 2) + '>', inc.orig.length);
  if (br < 0 || cStart < 0) throw new Error('Signature placeholder not found');
  const cEnd = cStart + SIG_BYTES * 2 + 2;
  const range = [0, cStart, cEnd, out.length - cEnd];
  out.set(ascii(range.slice(1).map((v) => String(v).padEnd(10, ' ')).join(' ')), br);

  const cms = await o.sign(concat([out.subarray(0, cStart), out.subarray(cEnd)]));
  if (cms.length > SIG_BYTES) throw new Error('Signature is too large');
  out.set(ascii(Array.from(cms, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase()), cStart + 1);
  return out;
}

export interface SigInfo {
  name: string; date: Date | null; reason: string; location: string;
  /** Chữ ký bao trùm đến hết tệp (sau khi ký không có thay đổi nào khác) */
  wholeFile: boolean;
  signed: Uint8Array; cms: Uint8Array;
}

/** Liệt kê các chữ ký số có trong tệp PDF. */
export async function listSignatures(data: ArrayBuffer): Promise<SigInfo[]> {
  const bytes = new Uint8Array(data);
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  const form = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (!form) return [];
  const out: SigInfo[] = [];
  const text = (d: PDFDict, k: string) => {
    const v = d.lookup(PDFName.of(k));
    return v instanceof PDFString || v instanceof PDFHexString ? v.decodeText() : '';
  };
  const walk = (arr: PDFArray | undefined, depth = 0) => {
    if (!arr || depth > 10) return;
    for (let i = 0; i < arr.size(); i++) {
      const f = arr.lookup(i);
      if (!(f instanceof PDFDict)) continue;
      walk(f.lookupMaybe(PDFName.of('Kids'), PDFArray), depth + 1);
      const v = f.lookup(PDFName.of('V'));
      if (!(v instanceof PDFDict)) continue;
      const brA = v.lookupMaybe(PDFName.of('ByteRange'), PDFArray);
      const contents = v.lookup(PDFName.of('Contents'));
      if (!brA || !(contents instanceof PDFHexString || contents instanceof PDFString)) continue;
      const br = brA.asArray().map((x) => Number(x.toString()));
      if (br.length !== 4) continue;
      let cms = contents.asBytes();
      cms = cms.subarray(0, derLength(cms) || cms.length);
      const mRaw = text(v, 'M');
      let date: Date | null = null;
      const m = /D:(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?(\d\d)?([Z+-])?(\d\d)?'?(\d\d)?/.exec(mRaw);
      if (m) {
        const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
        const off = m[7] && m[7] !== 'Z' ? (m[7] === '-' ? -1 : 1) * ((+(m[8] || 0)) * 60 + +(m[9] || 0)) : 0;
        date = new Date(utc - off * 60000);
      }
      out.push({
        name: text(v, 'Name'), date, reason: text(v, 'Reason'), location: text(v, 'Location'),
        wholeFile: br[2] + br[3] === bytes.length,
        signed: concat([bytes.subarray(br[0], br[0] + br[1]), bytes.subarray(br[2], br[2] + br[3])]), cms,
      });
    }
  };
  walk(form.lookupMaybe(PDFName.of('Fields'), PDFArray));
  return out;
}

/** Độ dài thật của cấu trúc DER (bỏ các số 0 đệm phía sau) */
function derLength(b: Uint8Array) {
  if (b[0] !== 0x30) return 0;
  const l = b[1];
  if (l < 0x80) return 2 + l;
  const n = l & 0x7f;
  let len = 0;
  for (let i = 0; i < n; i++) len = len * 256 + b[2 + i];
  return 2 + n + len;
}

/* ======================= Hình chữ ký hiển thị ======================= */
/** Vẽ ô chữ ký (tên người ký, thời gian) thành ảnh PNG, dùng phông của hệ thống nên hiện đủ tiếng Việt. */
export async function drawSignatureStamp(wPt: number, hPt: number, lines: { title: string; rows: string[] }): Promise<Uint8Array> {
  const k = 4, W = Math.round(wPt * k), H = Math.round(hPt * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  // Nền trong suốt, không viền: chỉ còn chữ, phóng to cho vừa khung người dùng đã vẽ
  const rows = [lines.title, ...lines.rows];
  const pad = Math.min(3 * k, W * 0.03, H * 0.05);
  const font = (size: number, bold: boolean) => `${bold ? 'bold ' : ''}${size}px "Segoe UI", Arial, sans-serif`;
  /** Ngắt dòng theo từ cho vừa bề ngang (từ quá dài thì cắt theo ký tự) */
  const wrap = (text: string, size: number, bold: boolean): string[] => {
    g.font = font(size, bold);
    const maxW = W - 2 * pad, out: string[] = [];
    let cur = '';
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const tryLine = cur ? `${cur} ${word}` : word;
      if (g.measureText(tryLine).width <= maxW) { cur = tryLine; continue; }
      if (cur) out.push(cur);
      cur = word;
      while (g.measureText(cur).width > maxW && cur.length > 1) {
        let n = cur.length - 1;
        while (n > 1 && g.measureText(cur.slice(0, n)).width > maxW) n--;
        out.push(cur.slice(0, n)); cur = cur.slice(n);
      }
    }
    if (cur) out.push(cur);
    return out.length ? out : [''];
  };
  const layout = (size: number) => rows.flatMap((r, i) => wrap(r, size, i === 0).map((t) => ({ t, title: i === 0 })));
  // Tìm cỡ chữ lớn nhất mà toàn bộ nội dung (đã ngắt dòng) vừa khung
  let lo = 2 * k, hi = Math.max(lo, H - 2 * pad);
  for (let it = 0; it < 24; it++) {
    const mid = (lo + hi) / 2;
    if (layout(mid).length * mid * 1.25 <= H - 2 * pad) lo = mid; else hi = mid;
  }
  const size = lo, lh = size * 1.25, out = layout(size);
  const top = (H - out.length * lh) / 2;
  g.textBaseline = 'middle';
  out.forEach((r, i) => {
    g.font = font(size, r.title);
    g.fillStyle = r.title ? '#c0392b' : '#14532d';
    g.fillText(r.t, pad, top + lh * i + lh / 2);
  });
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* ======================= Cầu nối ứng dụng máy tính (USB token) ======================= */
type Webview = { postMessage(m: unknown): void; addEventListener(t: 'message', f: (e: { data: unknown }) => void): void; removeEventListener(t: 'message', f: (e: { data: unknown }) => void): void };
const webview = () => (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
/** Vỏ máy tính kiểm tra được chữ ký có sẵn trong tệp */
export const canVerifySign = () => !!webview() && /GreenLightOffice\/(\d+)\.(\d+)\.(\d+)/.test(navigator.userAgent);
/** Ký bằng USB token: chỉ vỏ Windows (dùng kho chứng thư của Windows) */
export const canTokenSign = () => canVerifySign() && !IS_LINUX;

const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function call<T extends Record<string, unknown>>(msg: Record<string, unknown>, reply: string, timeoutMs = 0): Promise<T> {
  const wv = webview();
  if (!wv) return Promise.reject(new Error('NO_SHELL'));
  const id = Math.random().toString(36).slice(2, 12);
  return new Promise<T>((resolve, reject) => {
    let timer = 0;
    const h = (e: { data: unknown }) => {
      const d = (typeof e.data === 'string' ? (() => { try { return JSON.parse(e.data as string); } catch { return null; } })() : e.data) as T & { type?: string; id?: string; error?: string };
      if (!d || d.type !== reply || d.id !== id) return;
      wv.removeEventListener('message', h); clearTimeout(timer);
      if (d.error) reject(new Error(d.error)); else resolve(d);
    };
    wv.addEventListener('message', h);
    if (timeoutMs) timer = window.setTimeout(() => { wv.removeEventListener('message', h); reject(new Error('OLD_SHELL')); }, timeoutMs);
    wv.postMessage(JSON.stringify({ ...msg, id }));
  });
}

export interface CertInfo {
  thumb: string; name: string; org: string; issuer: string; validFrom: string; validTo: string;
  serial: string; provider: string; token: boolean;
}

/** Các chứng thư số dùng để ký được trên máy (chứng thư trong USB token do phần mềm của CA nạp vào Windows). */
export async function listCertificates(): Promise<CertInfo[]> {
  const r = await call<{ certs: CertInfo[] }>({ type: 'sign-list-certs' }, 'sign-certs', 20000);
  return r.certs;
}
/** Ký dữ liệu bằng khoá trong USB token. Có mã PIN: app nạp PIN vào token; để trống: phần mềm token tự hỏi PIN. */
export async function tokenSign(thumb: string, data: Uint8Array, pin: string) {
  const r = await call<{ cms: string }>({ type: 'sign-data', thumb, data: b64(data), pin: pin ? b64(new TextEncoder().encode(pin)) : '' }, 'sign-result');
  return unb64(r.cms);
}
export interface VerifyResult { valid: boolean; trusted: boolean; signer: string; issuer: string; time: string; chainError?: string }
export function verifySignature(s: SigInfo) {
  return call<VerifyResult & Record<string, unknown>>({ type: 'sign-verify', data: b64(s.signed), cms: b64(s.cms) }, 'sign-verified', 30000);
}
