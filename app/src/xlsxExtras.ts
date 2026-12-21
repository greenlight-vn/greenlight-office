// Bổ sung cho SheetJS (bản miễn phí không đọc/ghi ảnh và tiêu đề trang):
// - Ảnh nổi trên trang tính (xl/drawings + xl/media)
// - Tiêu đề / chân trang, đánh số trang, hướng giấy, vừa 1 trang ngang (in & xuất PDF)
// - Bố trí Trang: lề, khổ giấy, tỉ lệ, vùng in, in tiêu đề, ngắt trang, in tiêu đề hàng/cột
// - Tên vùng (definedNames trong workbook.xml)
import JSZip from 'jszip';

export type SheetPic = {
  src: string; // data URL
  col: number; row: number; colOff: number; rowOff: number; // px
  w: number; h: number; // px (với twoCellAnchor khi đọc: tính sau theo độ rộng cột)
  to?: { col: number; row: number; colOff: number; rowOff: number };
  name?: string; descr?: string;
};
export type PageSetup = {
  header?: { l?: string; c?: string; r?: string };
  footer?: { l?: string; c?: string; r?: string };
  differentFirst?: boolean;
  landscape?: boolean;
  fitWidth?: boolean; // vừa 1 trang theo chiều ngang
  fit?: 'none' | 'sheet' | 'cols' | 'rows' | 'custom'; // khi In: Không co / Vừa trang tính trên 1 trang / Vừa mọi cột / Vừa mọi hàng / Tùy chỉnh (fitW × fitH)
  gridlines?: boolean; // in đường lưới
  centerH?: boolean;
  centerV?: boolean;
  headings?: boolean; // in tiêu đề hàng (1, 2, 3…) và cột (A, B, C…)
  margins?: PageMargins; // inch, như Excel
  paper?: number; // mã khổ giấy OOXML (9 = A4)
  scale?: number; // tỉ lệ in % (khi không co cho vừa trang)
  fitW?: number; fitH?: number; // fit = 'custom': số trang ngang / dọc (0 = tự động)
  printArea?: string; // vd "A1:F40" (nhiều vùng cách nhau bằng dấu phẩy)
  titleRows?: string; // hàng lặp lại đầu mỗi trang, vd "1:2"
  titleCols?: string; // cột lặp lại bên trái mỗi trang, vd "A:B"
  rowBreaks?: number[]; // chỉ số (0) của hàng bắt đầu trang mới
  colBreaks?: number[]; // chỉ số (0) của cột bắt đầu trang mới
  hideHeadings?: boolean; // (xem trên màn hình) ẩn đầu đề hàng 1, 2, 3… và cột A, B, C…
};
export type PageMargins = { l: number; r: number; t: number; b: number; h: number; f: number };
/** Tên vùng (Name Manager): ref như trong Excel, vd "Sheet1!$A$1:$B$5" hoặc công thức "=SUM(...)" */
export type DefinedNameEntry = { name: string; ref: string; local?: number; comment?: string };
/** Tùy chọn khi In / xuất PDF bảng tính (luôn khổ A4) */
export type SheetPrintOpts = { fit: 'keep' | 'none' | 'sheet' | 'cols' | 'rows'; orient: 'keep' | 'portrait' | 'landscape' };
export type SheetExtras = { pics: SheetPic[]; page?: PageSetup };
/** Kết quả đọc: ảnh + thiết lập trang theo từng trang tính, kèm tên vùng của cả sổ */
export type XlsxExtras = SheetExtras[] & { names?: DefinedNameEntry[] };

const EMU = 9525; // 1px = 9525 EMU
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const dir = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
const relsOf = (p: string) => `${dir(p)}_rels/${p.slice(p.lastIndexOf('/') + 1)}.rels`;
function resolve(base: string, target: string) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = (dir(base) + target).split('/');
  const out: string[] = [];
  for (const x of parts) { if (x === '..') out.pop(); else if (x !== '.') out.push(x); }
  return out.join('/');
}
function parseRels(xml: string | undefined) {
  const m = new Map<string, { type: string; target: string }>();
  if (!xml) return m;
  for (const r of xml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const a = r[1];
    const id = /\bId="([^"]+)"/.exec(a)?.[1], type = /\bType="([^"]+)"/.exec(a)?.[1], target = /\bTarget="([^"]+)"/.exec(a)?.[1];
    if (id && target) m.set(id, { type: type ?? '', target: unesc(target) });
  }
  return m;
}
/** Danh sách đường dẫn các trang tính theo thứ tự trong workbook */
async function sheetPaths(zip: JSZip) {
  const wb = await zip.file('xl/workbook.xml')?.async('string');
  const rels = parseRels(await zip.file('xl/_rels/workbook.xml.rels')?.async('string'));
  const out: string[] = [];
  for (const s of (wb ?? '').matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const rid = /\br:id="([^"]+)"/.exec(s[1])?.[1] ?? /\bid="([^"]+)"/.exec(s[1])?.[1];
    const r = rid ? rels.get(rid) : undefined;
    if (r) out.push(resolve('xl/workbook.xml', r.target));
  }
  return out;
}
/** Tên các trang tính theo thứ tự trong workbook */
function sheetNamesOf(wbXml: string) {
  return [...wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)].map((s) => unesc(/\bname="([^"]*)"/.exec(s[1])?.[1] ?? ''));
}
const quoteSheet = (n: string) => `'${n.replace(/'/g, "''")}'`;
/** "A1:F30,H1:H5" -> "'Trang 1'!$A$1:$F$30,'Trang 1'!$H$1:$H$5" */
function absRef(sheet: string, a1: string) {
  return a1.split(',').map((p) => p.trim()).filter(Boolean)
    .map((p) => `${quoteSheet(sheet)}!${p.replace(/\$/g, '').replace(/([A-Za-z]{1,3})?(\d+)?/g, (m, c, r) => (m ? `${c ? '$' + c.toUpperCase() : ''}${r ? '$' + r : ''}` : ''))}`)
    .join(',');
}
/** Bỏ tên trang tính và dấu $: "'Trang 1'!$A$1:$F$30" -> "A1:F30" */
const plainRef = (ref: string) => ref.split(',').map((p) => p.replace(/^.*!/, '').replace(/\$/g, '').trim()).filter(Boolean).join(',');
/** Ghi definedNames vào workbook.xml (giữ các tên có sẵn, ví dụ _xlnm._FilterDatabase) */
function patchDefinedNames(xml: string, entries: { name: string; local?: number; ref: string; comment?: string }[]) {
  if (!entries.length) return xml;
  const old = /<definedNames>([\s\S]*?)<\/definedNames>/.exec(xml)?.[1] ?? '';
  const key = (n: string, l?: number | string) => `${n.toLowerCase()}|${l ?? ''}`;
  const mine = new Set(entries.map((e) => key(e.name, e.local)));
  const items = [...old.matchAll(/<definedName\b[^>]*\/>|<definedName\b[^>]*>[\s\S]*?<\/definedName>/g)].map((m) => m[0])
    .filter((x) => !mine.has(key(unesc(/\bname="([^"]*)"/.exec(x)?.[1] ?? ''), /\blocalSheetId="(\d+)"/.exec(x)?.[1])));
  for (const e of entries) items.push(`<definedName name="${esc(e.name)}"${e.comment ? ` comment="${esc(e.comment)}"` : ''}${e.local != null ? ` localSheetId="${e.local}"` : ''}>${esc(e.ref)}</definedName>`);
  const block = `<definedNames>${items.join('')}</definedNames>`;
  if (/<definedNames>[\s\S]*?<\/definedNames>/.test(xml)) return xml.replace(/<definedNames>[\s\S]*?<\/definedNames>/, block);
  if (/<definedNames\s*\/>/.test(xml)) return xml.replace(/<definedNames\s*\/>/, block);
  for (const after of ['</externalReferences>', '</functionGroups>', '</sheets>']) {
    const i = xml.indexOf(after);
    if (i >= 0) return xml.slice(0, i + after.length) + block + xml.slice(i + after.length);
  }
  return xml;
}
const inch = (v: number) => Math.round(v * 1000) / 1000;

/* ---------------- Ghi ---------------- */
function hfXml(p: PageSetup) {
  const part = (x?: { l?: string; c?: string; r?: string }) =>
    !x ? '' : `${x.l ? '&L' + x.l : ''}${x.c ? '&C' + x.c : ''}${x.r ? '&R' + x.r : ''}`;
  const h = part(p.header), f = part(p.footer);
  if (!h && !f) return '';
  return `<headerFooter${p.differentFirst ? ' differentFirst="1"' : ''}>${h ? `<oddHeader>${esc(h)}</oddHeader>` : ''}${f ? `<oddFooter>${esc(f)}</oddFooter>` : ''}${p.differentFirst ? '<firstHeader></firstHeader><firstFooter></firstFooter>' : ''}</headerFooter>`;
}
function setSheetPr(xml: string, fit: boolean) {
  if (!fit) return xml;
  const pso = '<pageSetUpPr fitToPage="1"/>';
  if (/<sheetPr\b[^>]*\/>/.test(xml)) return xml.replace(/<sheetPr\b([^>]*)\/>/, `<sheetPr$1>${pso}</sheetPr>`);
  if (/<sheetPr\b[^>]*>/.test(xml)) return xml.replace(/<pageSetUpPr\b[^>]*\/>/, '').replace('</sheetPr>', `${pso}</sheetPr>`); // sau tabColor/outlinePr
  return xml.replace(/(<worksheet\b[^>]*>)/, `$1<sheetPr>${pso}</sheetPr>`);
}
/** Chèn phần tử theo đúng thứ tự lược đồ CT_Worksheet */
function insertBefore(xml: string, el: string, before: string[]) {
  for (const b of before) {
    const i = xml.search(new RegExp(`<${b}\\b`));
    if (i >= 0) return xml.slice(0, i) + el + xml.slice(i);
  }
  return xml.replace('</worksheet>', el + '</worksheet>');
}
const AFTER_HF = ['rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];
const AFTER_DRAWING = ['legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst'];

function picXml(p: SheetPic, i: number, rid: string) {
  const off = (v: number) => Math.round(v * EMU);
  return `<xdr:oneCellAnchor><xdr:from><xdr:col>${p.col}</xdr:col><xdr:colOff>${off(p.colOff)}</xdr:colOff><xdr:row>${p.row}</xdr:row><xdr:rowOff>${off(p.rowOff)}</xdr:rowOff></xdr:from>`
    + `<xdr:ext cx="${off(p.w)}" cy="${off(p.h)}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${i + 2}" name="${esc(p.name || `Picture ${i + 1}`)}"${p.descr ? ` descr="${esc(p.descr)}"` : ''}/>`
    + `<xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>`
    + `<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${off(p.w)}" cy="${off(p.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
}
function dataUrlBytes(src: string): { bytes: Uint8Array; ext: string } | null {
  const m = /^data:image\/([\w+.-]+);base64,(.*)$/s.exec(src);
  if (!m) return null;
  const ext = m[1] === 'jpeg' ? 'jpeg' : m[1] === 'svg+xml' ? 'svg' : m[1];
  const bin = atob(m[2]); const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, ext };
}

function breaksXml(tag: 'rowBreaks' | 'colBreaks', ids: number[] | undefined) {
  const list = [...new Set((ids ?? []).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
  if (!list.length) return '';
  const max = tag === 'rowBreaks' ? 16383 : 1048575;
  return `<${tag} count="${list.length}" manualBreakCount="${list.length}">${list.map((id) => `<brk id="${id}" max="${max}" man="1"/>`).join('')}</${tag}>`;
}

/** Thêm ảnh + thiết lập trang (+ tên vùng) vào file xlsx do SheetJS tạo ra */
export async function patchXlsx(buf: ArrayBuffer, sheets: SheetExtras[], names?: DefinedNameEntry[], opts: { fullCalc?: boolean } = {}): Promise<ArrayBuffer> {
  if (!sheets.some((s) => s.pics.length || s.page) && !names?.length && !opts.fullCalc) return buf;
  const zip = await JSZip.loadAsync(buf);
  const paths = await sheetPaths(zip);
  let wbXml = await zip.file('xl/workbook.xml')?.async('string') ?? '';
  const sheetNames = sheetNamesOf(wbXml);
  const defs: DefinedNameEntry[] = [];
  let ct = (await zip.file('[Content_Types].xml')!.async('string'));
  const exts = new Set<string>();
  let media = 0, drawN = 0;
  for (let si = 0; si < sheets.length && si < paths.length; si++) {
    const { pics, page } = sheets[si];
    const sp = paths[si];
    let xml = await zip.file(sp)!.async('string');
    if (page) {
      const fit = page.fit ?? (page.fitWidth ? 'cols' : 'none');
      const [fw, fh] = fit === 'sheet' ? [1, 1] : fit === 'cols' ? [1, 0] : fit === 'rows' ? [0, 1]
        : fit === 'custom' ? [Math.max(0, Math.round(page.fitW ?? 1)), Math.max(0, Math.round(page.fitH ?? 1))] : [-1, -1];
      xml = setSheetPr(xml, fw >= 0);
      xml = xml.replace(/<printOptions\b[^>]*\/>/, '');
      if (page.gridlines || page.centerH || page.centerV || page.headings) {
        const po = `<printOptions${page.centerH ? ' horizontalCentered="1"' : ''}${page.centerV ? ' verticalCentered="1"' : ''}${page.headings ? ' headings="1"' : ''}${page.gridlines ? ' gridLines="1"' : ''}/>`;
        xml = insertBefore(xml, po, ['pageMargins', 'pageSetup', 'headerFooter', ...AFTER_HF]);
      }
      const m = page.margins;
      if (m) xml = xml.replace(/<pageMargins\b[^>]*\/>/, '');
      if (!/<pageMargins\b/.test(xml)) {
        const pm = m ? `<pageMargins left="${inch(m.l)}" right="${inch(m.r)}" top="${inch(m.t)}" bottom="${inch(m.b)}" header="${inch(m.h)}" footer="${inch(m.f)}"/>`
          : '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>';
        xml = insertBefore(xml, pm, ['pageSetup', 'headerFooter', ...AFTER_HF]);
      }
      xml = xml.replace(/<pageSetup\b[^>]*\/>/, '');
      const scale = fw < 0 && page.scale && page.scale !== 100 ? Math.max(10, Math.min(400, Math.round(page.scale))) : 0;
      const ps = `<pageSetup paperSize="${page.paper ?? 9}"${scale ? ` scale="${scale}"` : ''} orientation="${page.landscape ? 'landscape' : 'portrait'}"${fw >= 0 ? ` fitToWidth="${fw}" fitToHeight="${fh}"` : ''}/>`;
      xml = insertBefore(xml, ps, ['headerFooter', ...AFTER_HF]);
      xml = xml.replace(/<headerFooter\b[\s\S]*?<\/headerFooter>|<headerFooter\b[^>]*\/>/, '');
      const hf = hfXml(page);
      if (hf) xml = insertBefore(xml, hf, AFTER_HF);
      // Ngắt trang thủ công
      xml = xml.replace(/<rowBreaks\b[\s\S]*?<\/rowBreaks>|<rowBreaks\b[^>]*\/>/, '').replace(/<colBreaks\b[\s\S]*?<\/colBreaks>|<colBreaks\b[^>]*\/>/, '');
      const rb = breaksXml('rowBreaks', page.rowBreaks), cb = breaksXml('colBreaks', page.colBreaks);
      if (rb) xml = insertBefore(xml, rb, AFTER_HF.slice(1));
      if (cb) xml = insertBefore(xml, cb, AFTER_HF.slice(2));
      // Vùng in và tiêu đề in (tên riêng của trang tính)
      const sn = sheetNames[si];
      if (sn != null && page.printArea?.trim()) defs.push({ name: '_xlnm.Print_Area', local: si, ref: absRef(sn, page.printArea) });
      const titles = [page.titleCols, page.titleRows].map((x) => x?.trim()).filter((x): x is string => !!x);
      if (sn != null && titles.length) defs.push({ name: '_xlnm.Print_Titles', local: si, ref: titles.map((x) => absRef(sn, x)).join(',') });
      // Ẩn đầu đề hàng/cột khi xem
      if (page.hideHeadings) {
        if (/<sheetView\b/.test(xml)) xml = xml.replace(/<sheetView\b(?![^>]*showRowColHeaders=)/, '<sheetView showRowColHeaders="0"');
        else xml = insertBefore(xml, '<sheetViews><sheetView showRowColHeaders="0" workbookViewId="0"/></sheetViews>', ['sheetFormatPr', 'cols', 'sheetData']);
      }
    }
    const good = pics.map((p) => ({ p, d: dataUrlBytes(p.src) })).filter((x) => x.d);
    if (good.length) {
      drawN++;
      const dPath = `xl/drawings/drawing${drawN}.xml`;
      const dRels: string[] = [];
      const anchors = good.map(({ p, d }, i) => {
        media++;
        const name = `image${media}.${d!.ext}`;
        zip.file(`xl/media/${name}`, d!.bytes, { createFolders: false });
        exts.add(d!.ext);
        dRels.push(`<Relationship Id="rId${i + 1}" Type="${NS_R}/image" Target="../media/${name}"/>`);
        return picXml(p, i, `rId${i + 1}`);
      });
      zip.file(dPath, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${NS_R}">${anchors.join('')}</xdr:wsDr>`);
      zip.file(relsOf(dPath), `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${dRels.join('')}</Relationships>`);
      // Quan hệ trang tính -> bản vẽ
      const srPath = relsOf(sp);
      let sr = await zip.file(srPath)?.async('string') ?? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`;
      let n = 1; while (sr.includes(`Id="rIdGL${n}"`)) n++;
      const rid = `rIdGL${n}`;
      sr = sr.replace('</Relationships>', `<Relationship Id="${rid}" Type="${NS_R}/drawing" Target="../drawings/drawing${drawN}.xml"/></Relationships>`);
      zip.file(srPath, sr);
      if (!/xmlns:r=/.test(xml.slice(0, xml.indexOf('>', xml.indexOf('<worksheet'))))) xml = xml.replace(/<worksheet\b/, `<worksheet xmlns:r="${NS_R}"`);
      xml = xml.replace(/<drawing\b[^>]*\/>/, '');
      xml = insertBefore(xml, `<drawing r:id="${rid}"/>`, AFTER_DRAWING);
      ct = ct.replace('</Types>', `<Override PartName="/${dPath}" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`);
    }
    zip.file(sp, xml);
  }
  // Tên vùng của người dùng (Name Manager) + vùng in / tiêu đề in
  for (const n of names ?? []) {
    const ref = n.ref.trim().replace(/^=/, '');
    if (n.name && ref && !/^_xlnm\./i.test(n.name)) defs.push({ ...n, ref });
  }
  if (defs.length && wbXml) {
    wbXml = patchDefinedNames(wbXml, defs);
    zip.file('xl/workbook.xml', wbXml);
  }
  // Lưu khi công thức còn đang tính (tệp rất nhiều công thức): yêu cầu Excel/WPS tính lại toàn bộ khi mở tệp
  if (opts.fullCalc && wbXml) {
    if (/<calcPr\b/.test(wbXml)) wbXml = wbXml.replace(/<calcPr\b([^>]*?)\s*(\/?)>/, (_m, a: string, sl: string) => `<calcPr${a.replace(/\s*fullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${sl}>`);
    else {
      const after = ['oleSize', 'customWorkbookViews', 'pivotCaches', 'smartTagPr', 'smartTagTypes', 'webPublishing', 'fileRecoveryPr', 'webPublishObjects', 'extLst'];
      const m = after.map((t) => wbXml.search(new RegExp(`<${t}\\b`))).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? wbXml.lastIndexOf('</workbook>');
      if (m >= 0) wbXml = wbXml.slice(0, m) + '<calcPr calcId="0" fullCalcOnLoad="1"/>' + wbXml.slice(m);
    }
    zip.file('xl/workbook.xml', wbXml);
  }
  const mime: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml' };
  for (const e of exts) if (!new RegExp(`Extension="${e}"`, 'i').test(ct)) ct = ct.replace(/(<Types\b[^>]*>)/, `$1<Default Extension="${e}" ContentType="${mime[e] ?? 'image/' + e}"/>`);
  zip.file('[Content_Types].xml', ct);
  // Bỏ mục thư mục (JSZip tự thêm) — Excel không cần; xóa trực tiếp để không xóa file bên trong
  for (const p of Object.keys(zip.files)) if (zip.files[p].dir) delete zip.files[p];
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

/* ---------------- Đọc ---------------- */
function parseHF(s: string) {
  const out: { l?: string; c?: string; r?: string } = {};
  let cur: 'l' | 'c' | 'r' = 'c';
  let i = 0, buf = '';
  const flush = () => { if (buf) out[cur] = (out[cur] ?? '') + buf; buf = ''; };
  while (i < s.length) {
    if (s[i] === '&' && /[LCR]/.test(s[i + 1] ?? '')) { flush(); cur = s[i + 1].toLowerCase() as 'l' | 'c' | 'r'; i += 2; continue; }
    buf += s[i++];
  }
  flush();
  return out;
}
const num = (re: RegExp, s: string) => +(re.exec(s)?.[1] ?? 0);

const attr = (s: string, k: string) => new RegExp(`\\b${k}="([^"]*)"`).exec(s)?.[1];
const isOn = (s: string, k: string) => /^(1|true)$/.test(attr(s, k) ?? '');

/** Đọc ảnh và thiết lập trang của từng trang tính (theo thứ tự), kèm tên vùng của sổ làm việc */
export function readXlsxExtras(buf: ArrayBuffer): Promise<XlsxExtras> {
  // Cùng một tệp có thể được đọc từ nhiều nơi (ảnh + thiết lập trang, tên vùng): chỉ giải nén một lần
  let job = extrasCache.get(buf);
  if (!job) { job = readExtras(buf); extrasCache.set(buf, job); }
  return job;
}
const extrasCache = new WeakMap<ArrayBuffer, Promise<XlsxExtras>>();
async function readExtras(buf: ArrayBuffer): Promise<XlsxExtras> {
  let zip: JSZip;
  try { zip = await JSZip.loadAsync(buf); } catch { return []; }
  const paths = await sheetPaths(zip);
  const out: XlsxExtras = [];
  // Tên vùng: vùng in / tiêu đề in theo trang tính, còn lại là tên của người dùng
  const wbXml = await zip.file('xl/workbook.xml')?.async('string') ?? '';
  const printDefs = new Map<number, { area?: string; rows?: string; cols?: string }>();
  const names: DefinedNameEntry[] = [];
  for (const d of wbXml.matchAll(/<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/g)) {
    const name = unesc(attr(d[1], 'name') ?? ''), ref = unesc(d[2]).trim();
    const lsi = attr(d[1], 'localSheetId');
    const local = lsi != null ? +lsi : undefined;
    if (!name || !ref) continue;
    if (/^_xlnm\./i.test(name)) {
      if (local == null) continue;
      const cur = printDefs.get(local) ?? {};
      if (/^_xlnm\.Print_Area$/i.test(name) && !/#REF!/.test(ref)) cur.area = plainRef(ref);
      if (/^_xlnm\.Print_Titles$/i.test(name)) for (const p of plainRef(ref).split(',')) {
        if (/^\d+:\d+$/.test(p)) cur.rows = p;
        else if (/^[A-Z]+:[A-Z]+$/i.test(p)) cur.cols = p.toUpperCase();
      }
      printDefs.set(local, cur);
      continue;
    }
    if (isOn(d[1], 'hidden') || /#REF!|\[\d+\]/.test(ref)) continue; // tên ẩn, tham chiếu hỏng hoặc tới tệp khác
    names.push({ name, ref, local, comment: unesc(attr(d[1], 'comment') ?? '') || undefined });
  }
  if (names.length) out.names = names;
  for (const [si, sp] of paths.entries()) {
    const xml = await zip.file(sp)?.async('string') ?? '';
    const ex: SheetExtras = { pics: [] };
    const page: PageSetup = {};
    const oh = /<oddHeader>([\s\S]*?)<\/oddHeader>/.exec(xml)?.[1], of = /<oddFooter>([\s\S]*?)<\/oddFooter>/.exec(xml)?.[1];
    if (oh) page.header = parseHF(unesc(oh));
    if (of) page.footer = parseHF(unesc(of));
    if (/<headerFooter\b[^>]*differentFirst="(1|true)"/.test(xml)) page.differentFirst = true;
    const ps = /<pageSetup\b([^>]*)\/?>/.exec(xml)?.[1] ?? '';
    if (attr(ps, 'orientation') === 'landscape') page.landscape = true;
    const paper = +(attr(ps, 'paperSize') ?? 0);
    if (paper && paper !== 9) page.paper = paper;
    if (/<pageSetUpPr\b[^>]*fitToPage="(1|true)"/.test(xml)) {
      const w = +(attr(ps, 'fitToWidth') ?? 1), h = +(attr(ps, 'fitToHeight') ?? 1);
      page.fit = w === 1 && h === 1 ? 'sheet' : w === 1 && h === 0 ? 'cols' : w === 0 && h === 1 ? 'rows' : 'custom';
      if (page.fit === 'custom') { page.fitW = w; page.fitH = h; }
      if (page.fit === 'cols') page.fitWidth = true;
    } else {
      const sc = +(attr(ps, 'scale') ?? 100);
      if (sc && sc !== 100) page.scale = sc;
    }
    const po = /<printOptions\b([^>]*)\/?>/.exec(xml)?.[1] ?? '';
    if (isOn(po, 'gridLines')) page.gridlines = true;
    if (isOn(po, 'horizontalCentered')) page.centerH = true;
    if (isOn(po, 'verticalCentered')) page.centerV = true;
    if (isOn(po, 'headings')) page.headings = true;
    const pm = /<pageMargins\b([^>]*)\/?>/.exec(xml)?.[1];
    if (pm) {
      const g = (k: string, d: number) => { const v = parseFloat(attr(pm, k) ?? ''); return Number.isFinite(v) ? v : d; };
      const m = { l: g('left', 0.7), r: g('right', 0.7), t: g('top', 0.75), b: g('bottom', 0.75), h: g('header', 0.3), f: g('footer', 0.3) };
      // Lề mặc định của Excel thì không cần ghi nhớ
      if (!(m.l === 0.7 && m.r === 0.7 && m.t === 0.75 && m.b === 0.75 && m.h === 0.3 && m.f === 0.3)) page.margins = m;
    }
    const brk = (tag: string) => [...(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? '').matchAll(/<brk\b([^>]*)\/?>/g)]
      .map((b) => +(attr(b[1], 'id') ?? 0)).filter((n) => n > 0);
    const rb = brk('rowBreaks'), cb = brk('colBreaks');
    if (rb.length) page.rowBreaks = rb;
    if (cb.length) page.colBreaks = cb;
    if (/<sheetView\b[^>]*showRowColHeaders="(0|false)"/.test(xml)) page.hideHeadings = true;
    const pd = printDefs.get(si);
    if (pd?.area) page.printArea = pd.area;
    if (pd?.rows) page.titleRows = pd.rows;
    if (pd?.cols) page.titleCols = pd.cols;
    if (Object.keys(page).length) ex.page = page;
    const did = /<drawing\b[^>]*r:id="([^"]+)"/.exec(xml)?.[1];
    if (did) {
      const sr = parseRels(await zip.file(relsOf(sp))?.async('string'));
      const t = sr.get(did);
      if (t) {
        const dp = resolve(sp, t.target);
        const dx = await zip.file(dp)?.async('string') ?? '';
        const dr = parseRels(await zip.file(relsOf(dp))?.async('string'));
        for (const a of dx.matchAll(/<(?:xdr:)?(oneCellAnchor|twoCellAnchor|absoluteAnchor)\b[\s\S]*?<\/(?:xdr:)?\1>/g)) {
          const body = a[0];
          const embed = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(body)?.[1];
          if (!embed || !/<(?:xdr:)?pic\b/.test(body)) continue;
          const mt = dr.get(embed); if (!mt) continue;
          const mp = resolve(dp, mt.target);
          const f = zip.file(mp); if (!f) continue;
          const ext = mp.split('.').pop()!.toLowerCase();
          if (!['png', 'jpeg', 'jpg', 'gif', 'bmp', 'webp'].includes(ext)) continue;
          const src = `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${await f.async('base64')}`;
          const from = /<(?:xdr:)?from>([\s\S]*?)<\/(?:xdr:)?from>/.exec(body)?.[1] ?? '';
          const anchor = (s: string) => ({
            col: num(/<(?:xdr:)?col>(\d+)</, s), row: num(/<(?:xdr:)?row>(\d+)</, s),
            colOff: num(/<(?:xdr:)?colOff>(-?\d+)</, s) / EMU, rowOff: num(/<(?:xdr:)?rowOff>(-?\d+)</, s) / EMU,
          });
          const nv = /<(?:xdr:)?cNvPr\b([^>]*)>/.exec(body)?.[1] ?? '';
          const pic: SheetPic = { src, ...anchor(from), w: 0, h: 0,
            name: unesc(/\bname="([^"]*)"/.exec(nv)?.[1] ?? ''), descr: unesc(/\bdescr="([^"]*)"/.exec(nv)?.[1] ?? '') || undefined };
          const ext2 = /<(?:xdr:)?ext\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(body) ?? /<a:ext\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(body);
          if (a[1] === 'twoCellAnchor') {
            const to = /<(?:xdr:)?to>([\s\S]*?)<\/(?:xdr:)?to>/.exec(body)?.[1] ?? '';
            pic.to = anchor(to);
            const x = /<a:xfrm\b[\s\S]*?<a:ext\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(body);
            if (x && +x[1] > 0) { pic.w = +x[1] / EMU; pic.h = +x[2] / EMU; }
          } else if (ext2) { pic.w = +ext2[1] / EMU; pic.h = +ext2[2] / EMU; }
          if (a[1] === 'absoluteAnchor') { const pos = /<(?:xdr:)?pos\b[^>]*x="(\d+)"[^>]*y="(\d+)"/.exec(body); pic.col = 0; pic.row = 0; pic.colOff = +(pos?.[1] ?? 0) / EMU; pic.rowOff = +(pos?.[2] ?? 0) / EMU; }
          ex.pics.push(pic);
        }
      }
    }
    out.push(ex);
  }
  return out;
}

/** Mã trường của Excel trong tiêu đề/chân trang */
export const HF_CODES = [
  { code: '&P', label: 'Page Number' },
  { code: '&N', label: 'Number of Pages' },
  { code: '&D', label: 'Current Date' },
  { code: '&T', label: 'Current Time' },
  { code: '&F', label: 'File Name' },
  { code: '&A', label: 'Sheet Name' },
] as const;
