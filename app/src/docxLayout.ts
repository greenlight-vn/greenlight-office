import { t } from './i18n';
// Bố cục trang cho GreenLight Văn bản: khổ giấy, lề, đầu/chân trang, số trang.
// Ghi thẳng vào file .docx (sectPr + header/footer part) để Word, LibreOffice và PDF hiển thị đúng.
import JSZip from 'jszip';
import { anchorXml, readAnchor } from './imgWrap';

export type Align = 'left' | 'center' | 'right';
export type PaperSize = 'A4' | 'A5' | 'Letter';
export type PageNumPos = 'none' | 'header' | 'footer';
export type PageNumFmt = 'n' | 'trang' | 'n/N' | 'trang/N';

/** Ảnh (logo) trong đầu/chân trang: kích thước px ở 100% */
export interface HFImg {
  src: string; w: number; h: number; align: Align;
  /** Bố trí như Word: cùng dòng (mặc định), bao quanh chữ, sau/trước chữ (đặt tự do tại x, y px so với góc trên-trái vùng đầu/chân trang) */
  wrap?: 'inline' | 'square' | 'tight' | 'through' | 'topBottom' | 'behind' | 'front'; x?: number; y?: number;
}
/** Đầu/chân trang: chữ, ảnh, khoảng cách tới mép giấy (cm) */
export interface HFPart { text: string; align: Align; img?: HFImg; dist?: number }

/** Khoảng cách đầu trang / chân trang tới mép giấy (cm): mặc định nằm giữa lề, 0,6–1,25 cm */
export function hfDist(l: PageLayout, k: 'header' | 'footer') {
  const d = l[k].dist;
  if (d != null && d >= 0) return d;
  return Math.max(0.6, Math.min(1.25, (k === 'header' ? l.margin.top : l.margin.bottom) / 2));
}

export interface PageLayout {
  paper: PaperSize;
  landscape: boolean;
  /** Lề tính bằng cm */
  margin: { top: number; bottom: number; left: number; right: number };
  header: HFPart;
  footer: HFPart;
  /** skipFirst: không đánh số ở trang đầu; size: cỡ chữ của số trang (pt, mặc định 11) */
  pageNum: { pos: PageNumPos; align: Align; fmt: PageNumFmt; skipFirst?: boolean; size?: number };
  /** Kẻ viền ô bảng ở chỗ bảng bị ngắt sang trang mới (mặc định có) */
  splitBorder?: boolean;
}

export const PAPERS: Record<PaperSize, { w: number; h: number; label: string }> = {
  A4: { w: 21, h: 29.7, label: 'A4 (21 × 29.7 cm)' },
  A5: { w: 14.8, h: 21, label: 'A5 (14.8 × 21 cm)' },
  Letter: { w: 21.59, h: 27.94, label: 'Letter (21.6 × 27.9 cm)' },
};

export const MARGIN_PRESETS: { key: string; label: string; m: PageLayout['margin'] }[] = [
  { key: 'normal', label: 'Normal_margin', m: { top: 2.54, bottom: 2.54, left: 2.54, right: 2.54 } },
  { key: 'vn', label: 'Vietnamese Administrative', m: { top: 2, bottom: 2, left: 3, right: 2 } },
  { key: 'narrow', label: 'Narrow', m: { top: 1.27, bottom: 1.27, left: 1.27, right: 1.27 } },
  { key: 'wide', label: 'Wide', m: { top: 2.54, bottom: 2.54, left: 5.08, right: 5.08 } },
];

export const DEFAULT_LAYOUT: PageLayout = {
  paper: 'A4', landscape: false,
  margin: { ...MARGIN_PRESETS[0].m },
  header: { text: '', align: 'center' },
  footer: { text: '', align: 'center' },
  pageNum: { pos: 'none', align: 'center', fmt: 'n' },
};

/**
 * Tài liệu Văn bản mới theo Phụ lục I Nghị định 30/2020/NĐ-CP: A4; lề trên, dưới 20-25 mm, trái 30-35 mm, phải 15-20 mm; số trang bằng
 * chữ số Ả Rập cỡ 13-14, canh giữa trong lề trên, không hiện ở trang đầu. Kiểu chữ và đoạn văn: xem newDocx() trong textfile.ts.
 */
export const NEW_LAYOUT: PageLayout = {
  ...DEFAULT_LAYOUT,
  margin: { ...MARGIN_PRESETS[1].m },
  pageNum: { pos: 'header', align: 'center', fmt: 'n', skipFirst: true, size: 13 },
};

/** Chữ "Trang"/"Page" theo ngôn ngữ giao diện (ghi vào file khi lưu). */
const PW = () => t('Page');
export const pageNumFmtLabel = (k: PageNumFmt) => ({ n: '1, 2, 3…', trang: `${PW()} 1`, 'n/N': '1 / 10', 'trang/N': `${PW()} 1 / 10` }[k]);
export const PAGE_NUM_FMTS: PageNumFmt[] = ['n', 'trang', 'n/N', 'trang/N'];

export const CM_PX = 96 / 2.54;
const TW = 567; // twip trên 1 cm
const tw = (cm: number) => Math.round(cm * TW);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const jc = (a: Align) => (a === 'left' ? 'left' : a === 'right' ? 'right' : 'center');

/** Văn bản hiển thị của số trang (dùng cho bản xem trên màn hình). */
export function pageNumLabel(fmt: PageNumFmt, n: number | string, total: number | string) {
  return { n: `${n}`, trang: `${PW()} ${n}`, 'n/N': `${n} / ${total}`, 'trang/N': `${PW()} ${n} / ${total}` }[fmt];
}

function run(text: string, size = 11) {
  return `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="${Math.round(size * 2)}"/></w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}
function field(instr: string, size?: number) {
  return `<w:fldSimple w:instr=" ${instr} ">${run('1', size)}</w:fldSimple>`;
}
function para(align: Align, inner: string) {
  return `<w:p><w:pPr><w:jc w:val="${jc(align)}"/></w:pPr>${inner}</w:p>`;
}
function pageNumPara(l: PageLayout) {
  const { fmt, align, size } = l.pageNum;
  const parts = fmt === 'n' ? field('PAGE', size)
    : fmt === 'trang' ? run(`${PW()} `, size) + field('PAGE', size)
    : fmt === 'n/N' ? field('PAGE', size) + run(' / ', size) + field('NUMPAGES', size)
    : run(`${PW()} `, size) + field('PAGE', size) + run(' / ', size) + field('NUMPAGES', size);
  return para(align, parts);
}
const WP_NS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const PIC_NS = 'http://schemas.openxmlformats.org/drawingml/2006/picture';
const EMU = 9525; // 1 px (96 dpi)
function imgPara(img: HFImg, rid: string, id: number) {
  const cx = Math.round(img.w * EMU), cy = Math.round(img.h * EMU);
  return para(img.align, `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Logo ${id}"/>`
    + `<a:graphic><a:graphicData uri="${PIC_NS}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="logo"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
    + `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`);
}
function imgAnchorRun(img: HFImg, rid: string, id: number) {
  const cx = Math.round(img.w * EMU), cy = Math.round(img.h * EMU);
  const graphic = `<a:graphic><a:graphicData uri="${PIC_NS}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="logo"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
  return `<w:r><w:drawing>${anchorXml({ cx, cy, id, name: `Logo ${id}`, wrap: img.wrap!, side: img.align, x: img.x, y: img.y, graphic })}</w:drawing></w:r>`;
}
function hfXml(tag: 'hdr' | 'ftr', part: HFPart, withNum: string, imgRid: string) {
  const { text, align } = part;
  const lines = text.split('\n');
  const id = tag === 'hdr' ? 9001 : 9002;
  const anchored = !!part.img && !!imgRid && !!part.img.wrap && part.img.wrap !== 'inline' && part.img.wrap !== 'topBottom';
  let body = (part.img && imgRid && !anchored ? imgPara(part.img, imgRid, id) : '')
    + (text ? lines.map((t) => para(align, run(t))).join('') : '') + withNum;
  // Ảnh nổi: gắn vào đoạn đầu tiên (không chiếm một dòng riêng)
  if (anchored) {
    const r = imgAnchorRun(part.img!, imgRid, id);
    body = body ? body.replace(/(<w:p>(?:<w:pPr>[\s\S]*?<\/w:pPr>)?)/, `$1${r}`) : para(align, r);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:${tag} xmlns:w="${W_NS}" xmlns:r="${REL_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}" xmlns:pic="${PIC_NS}">${body || '<w:p/>'}</w:${tag}>`;
}
function dataUrlParts(src: string) {
  const m = src.match(/^data:image\/(png|jpe?g|gif);base64,(.+)$/);
  return m ? { ext: m[1] === 'jpg' ? 'jpeg' : m[1], b64: m[2] } : null;
}

/** Áp bố cục trang vào file .docx (đầu ra của LibreOffice). */
export async function applyLayout(docx: ArrayBuffer, l: PageLayout): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(docx);
  const docPath = 'word/document.xml';
  let doc = await zip.file(docPath)!.async('string');
  const relsPath = 'word/_rels/document.xml.rels';
  let rels = await zip.file(relsPath)!.async('string');
  let ct = await zip.file('[Content_Types].xml')!.async('string');

  const hasHeader = !!l.header.text || !!l.header.img || l.pageNum.pos === 'header';
  const hasFooter = !!l.footer.text || !!l.footer.img || l.pageNum.pos === 'footer';
  // Ảnh trong đầu/chân trang: lưu vào word/media + quan hệ riêng của phần đầu/chân trang
  const imgRel = (file: string, img?: HFImg) => {
    const d = img ? dataUrlParts(img.src) : null;
    if (!d) return '';
    const media = `${file.replace('.xml', '')}-logo.${d.ext === 'jpeg' ? 'jpg' : d.ext}`;
    zip.file(`word/media/${media}`, d.b64, { base64: true });
    zip.file(`word/_rels/${file}.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdGLLogo" Type="${REL_NS}/image" Target="media/${media}"/></Relationships>`);
    const ext = media.split('.').pop()!;
    if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) ct = ct.replace('</Types>', `<Default Extension="${ext}" ContentType="image/${d.ext}"/></Types>`);
    return 'rIdGLLogo';
  };
  const refs: string[] = [];
  const addPart = (tag: 'hdr' | 'ftr', file: string, rid: string, xml: string, which = 'default') => {
    zip.file(`word/${file}`, xml);
    const type = tag === 'hdr' ? 'header' : 'footer';
    rels = rels.replace(new RegExp(`<Relationship Id="${rid}"[^>]*/>`), '');
    rels = rels.replace('</Relationships>', `<Relationship Id="${rid}" Type="${REL_NS}/${type}" Target="${file}"/></Relationships>`);
    if (!ct.includes(`/word/${file}"`)) {
      ct = ct.replace('</Types>', `<Override PartName="/word/${file}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/></Types>`);
    }
    refs.push(`<w:${type}Reference w:type="${which}" r:id="${rid}"/>`);
  };
  if (hasHeader) addPart('hdr', 'glheader1.xml', 'rIdGLHeader', hfXml('hdr', l.header, l.pageNum.pos === 'header' ? pageNumPara(l) : '', imgRel('glheader1.xml', l.header.img)));
  if (hasFooter) addPart('ftr', 'glfooter1.xml', 'rIdGLFooter', hfXml('ftr', l.footer, l.pageNum.pos === 'footer' ? pageNumPara(l) : '', imgRel('glfooter1.xml', l.footer.img)));

  // Trang đầu không đánh số: trang đầu dùng đầu/chân trang riêng, giống các trang khác nhưng không có số
  const first = !!l.pageNum.skipFirst && l.pageNum.pos !== 'none';
  if (first) {
    addPart('hdr', 'glheader2.xml', 'rIdGLHeader1', hfXml('hdr', l.header, '', imgRel('glheader2.xml', l.header.img)), 'first');
    addPart('ftr', 'glfooter2.xml', 'rIdGLFooter1', hfXml('ftr', l.footer, '', imgRel('glfooter2.xml', l.footer.img)), 'first');
  }

  const p = PAPERS[l.paper];
  const [w, h] = l.landscape ? [p.h, p.w] : [p.w, p.h];
  const m = l.margin;
  // Khoảng cách đầu/chân trang tới mép giấy: nằm giữa lề, tối thiểu 0,6 cm
  const hd = hfDist(l, 'header'), fd = hfDist(l, 'footer');
  const sect = `<w:sectPr>${refs.join('')}<w:type w:val="nextPage"/>`
    + `<w:pgSz w:w="${tw(w)}" w:h="${tw(h)}"${l.landscape ? ' w:orient="landscape"' : ''}/>`
    + `<w:pgMar w:top="${tw(m.top)}" w:right="${tw(m.right)}" w:bottom="${tw(m.bottom)}" w:left="${tw(m.left)}" w:header="${tw(hd)}" w:footer="${tw(fd)}" w:gutter="0"/>`
    + `<w:pgNumType w:fmt="decimal" w:start="1"/>${first ? '<w:titlePg/>' : ''}</w:sectPr>`;
  // Chỉ giữ một section: bỏ mọi sectPr cũ rồi đặt sectPr mới cuối body
  doc = doc.replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/g, '').replace(/<w:sectPr[^>]*\/>/g, '');
  doc = doc.replace('</w:body>', `${sect}</w:body>`);
  if (!/xmlns:r=/.test(doc.slice(0, 2000))) doc = doc.replace('<w:document ', `<w:document xmlns:r="${REL_NS}" `);

  zip.file(docPath, doc).file(relsPath, rels).file('[Content_Types].xml', ct);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

/** Đọc bố cục trang từ một file .docx bất kỳ (để mở lại không mất lề, đầu/chân trang). */
export async function readLayout(docx: ArrayBuffer): Promise<PageLayout> {
  const l: PageLayout = structuredClone(DEFAULT_LAYOUT);
  try {
    const zip = await JSZip.loadAsync(docx);
    const doc = await zip.file('word/document.xml')?.async('string');
    if (!doc) return l;
    const sects = doc.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/g);
    const sect = sects?.[sects.length - 1] ?? '';
    const attr = (tag: string, a: string) => sect.match(new RegExp(`<w:${tag}\\b[^>]*\\bw:${a}="([^"]+)"`))?.[1];
    const pw = +(attr('pgSz', 'w') ?? 0) / TW, ph = +(attr('pgSz', 'h') ?? 0) / TW;
    if (pw && ph) {
      l.landscape = pw > ph;
      const [sw, sh] = l.landscape ? [ph, pw] : [pw, ph];
      l.paper = (Object.keys(PAPERS) as PaperSize[]).find((k) => Math.abs(PAPERS[k].w - sw) < 0.3 && Math.abs(PAPERS[k].h - sh) < 0.3) ?? 'A4';
    }
    const hdv = attr('pgMar', 'header'), fdv = attr('pgMar', 'footer');
    for (const k of ['top', 'bottom', 'left', 'right'] as const) {
      const v = attr('pgMar', k);
      if (v) l.margin[k] = Math.round((Math.abs(+v) / TW) * 100) / 100;
    }
    const rels = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';
    /** Đầu/chân trang riêng của trang đầu (chỉ cần biết có số trang không) */
    const firstPart = async (kind: 'header' | 'footer') => {
      const ref = sect.match(new RegExp(`<w:${kind}Reference[^>]*w:type="first"[^>]*>`))?.[0] ?? '', rid = ref.match(/r:id="([^"]+)"/)?.[1];
      const target = (rid && rels.match(new RegExp(`<Relationship [^>]*Id="${rid}"[^>]*>`))?.[0].match(/Target="([^"]+)"/)?.[1]) || '';
      const xml = target && await zip.file(`word/${target.replace(/^\/?word\//, '')}`)?.async('string');
      return (xml || '').match(/w:instr="[^"]*"|<w:instrText[^>]*>[^<]*/g)?.join(' ') ?? '';
    };
    const part = async (kind: 'header' | 'footer') => {
      const rid = sect.match(new RegExp(`<w:${kind}Reference[^>]*w:type="default"[^>]*r:id="([^"]+)"`))?.[1]
        ?? sect.match(new RegExp(`<w:${kind}Reference[^>]*r:id="([^"]+)"[^>]*w:type="default"`))?.[1];
      if (!rid) return;
      const target = rels.match(new RegExp(`Id="${rid}"[^>]*Target="([^"]+)"`))?.[1] ?? rels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${rid}"`))?.[1];
      const xml = target ? await zip.file(`word/${target.replace(/^\/?word\//, '')}`)?.async('string') : undefined;
      if (!xml) return;
      const texts: string[] = [];
      let align: Align = 'center';
      // Ảnh (logo) đầu tiên trong đầu/chân trang
      let img: HFImg | undefined;
      const emb = xml.match(/r:embed="([^"]+)"/)?.[1];
      if (emb && target) {
        const file = target.replace(/^\/?word\//, '');
        const hrels = (await zip.file(`word/_rels/${file.split('/').pop()}.rels`)?.async('string')) ?? '';
        const mt = hrels.match(new RegExp(`Id="${emb}"[^>]*Target="([^"]+)"`))?.[1] ?? hrels.match(new RegExp(`Target="([^"]+)"[^>]*Id="${emb}"`))?.[1];
        const ext = xml.match(/<wp:extent cx="(\d+)" cy="(\d+)"/);
        const mf = mt ? zip.file(`word/${mt.replace(/^\/?word\//, '').replace(/^\.\.\//, '')}`) : null;
        if (mf && ext) {
          const kind = /\.png$/i.test(mt!) ? 'png' : /\.gif$/i.test(mt!) ? 'gif' : 'jpeg';
          const ip = xml.match(/<w:p[ >](?:(?!<\/w:p>)[\s\S])*?r:embed=/)?.[0] ?? '';
          const a = ip.match(/<w:jc w:val="(\w+)"/)?.[1] ?? 'left';
          img = { src: `data:image/${kind};base64,${await mf.async('base64')}`, w: Math.round(+ext[1] / 9525), h: Math.round(+ext[2] / 9525), align: a === 'right' || a === 'end' ? 'right' : a === 'center' ? 'center' : 'left' };
          const an = readAnchor(xml.match(/<wp:anchor[\s>][\s\S]*?<\/wp:anchor>/)?.[0] ?? '');
          if (an) { img.wrap = an.wrap; img.x = an.x; img.y = an.y; if (an.wrap !== 'behind' && an.wrap !== 'front') img.align = an.side === 'none' ? 'left' : an.side; }
        }
      }
      for (const p of xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
        const a = (p.match(/<w:jc w:val="(\w+)"/)?.[1] ?? 'left') as string;
        const al: Align = a === 'right' || a === 'end' ? 'right' : a === 'center' ? 'center' : 'left';
        if (/PAGE/.test(p.match(/w:instr="[^"]*"|<w:instrText[^>]*>[^<]*/g)?.join(' ') ?? '')) {
          const all = p.replace(/<w:fldSimple[\s\S]*?<\/w:fldSimple>/g, '').match(/<w:t[^>]*>([^<]*)/g)?.map((t) => t.replace(/<w:t[^>]*>/, '')).join('') ?? '';
          const hasTotal = /NUMPAGES/.test(p);
          const hasWord = /trang|page/i.test(all);
          l.pageNum = { pos: kind, align: al, fmt: hasTotal ? (hasWord ? 'trang/N' : 'n/N') : hasWord ? 'trang' : 'n' };
          const sz = +(p.match(/<w:sz w:val="(\d+)"/)?.[1] ?? 0) / 2;
          if (sz && sz !== 11) l.pageNum.size = sz;
          if (/<w:titlePg(?:\s*\/>|\s+w:val="(?:1|true|on)")/.test(sect) && !/PAGE/.test(await firstPart(kind))) l.pageNum.skipFirst = true;
          continue;
        }
        const t = (p.match(/<w:t[^>]*>([^<]*)/g) ?? []).map((x) => x.replace(/<w:t[^>]*>/, '')).join('')
          .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
        if (t.trim()) { texts.push(t); align = al; }
      }
      l[kind] = { text: texts.join('\n'), align, ...(img ? { img } : {}) };
    };
    await part('header');
    await part('footer');
    if (hdv) l.header.dist = Math.round((+hdv / TW) * 100) / 100;
    if (fdv) l.footer.dist = Math.round((+fdv / TW) * 100) / 100;
  } catch { /* file không chuẩn: dùng mặc định */ }
  return l;
}
