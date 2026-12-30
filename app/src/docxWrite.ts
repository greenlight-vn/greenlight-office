// Lưu tài liệu GreenLight Văn bản (TipTap JSON) thành .docx ngay trong ứng dụng, không cần máy chủ.
// Bố cục trang (khổ giấy, lề, đầu/chân trang, số trang) được thêm sau bằng applyLayout().
import { anchorXml, distOf, type Wrap } from './imgWrap';
import JSZip from 'jszip';
import type { JSONContent } from '@tiptap/react';
import { lineFactor, type DocDefaults } from './docxRead';
import { parseParaMark } from './paraMark';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
  + 'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
  + 'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" '
  + 'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"';
const tw = (px: number) => Math.round(px * 15);

function hex(c?: string | null): string | null {
  if (!c) return null;
  c = c.trim();
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c);
  if (m) return [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(c)) return c.slice(1).split('').map((x) => x + x).join('').toUpperCase();
  if (/^#[0-9a-f]{6}$/i.test(c)) return c.slice(1).toUpperCase();
  const named: Record<string, string> = { black: '000000', white: 'FFFFFF', red: 'FF0000', yellow: 'FFFF00', blue: '0000FF', green: '008000' };
  return named[c.toLowerCase()] ?? null;
}
const pt = (v?: string | null) => {
  if (!v) return null;
  const n = parseFloat(v);
  if (!n) return null;
  return v.endsWith('px') ? n * 0.75 : v.endsWith('em') ? n * 12 : n;
};
const HL: Record<string, string> = {
  FFFF00: 'yellow', '00FF00': 'green', '00FFFF': 'cyan', FF00FF: 'magenta', '0000FF': 'blue', FF0000: 'red', '000080': 'darkBlue', '008080': 'darkCyan',
  '008000': 'darkGreen', '800080': 'darkMagenta', '800000': 'darkRed', '808000': 'darkYellow', '808080': 'darkGray', C0C0C0: 'lightGray', '000000': 'black', FFFFFF: 'white',
};

/** CSS viền (vd "1px solid #000") -> phần tử viền Word */
function borderXml(tag: string, css?: string) {
  if (!css || /^\s*none|^\s*0px/.test(css) || css.includes('hidden')) return `<w:${tag} w:val="nil"/>`;
  const px = parseFloat(css) || 1;
  const style = css.includes('double') ? 'double' : css.includes('dotted') ? 'dotted' : css.includes('dashed') ? 'dashed' : 'single';
  const color = hex(/(#[0-9a-f]{3,6}|rgba?\([^)]*\))/i.exec(css)?.[1]) ?? '000000';
  const sz = Math.max(2, Math.round((style === 'double' ? px / 3 : px) * 0.75 * 8));
  return `<w:${tag} w:val="${style}" w:sz="${sz}" w:space="0" w:color="${color}"/>`;
}
function parseCss(s?: string | null) {
  const o: Record<string, string> = {};
  for (const part of (s ?? '').split(';')) { const i = part.indexOf(':'); if (i > 0) o[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
  return o;
}

interface Media { name: string; data: Uint8Array; ext: string }

export interface DocxCommentOut { id: string; author: string; date: string; text: string; replies: { author: string; date: string; text: string }[] }
export async function buildDocx(json: JSONContent, base: DocDefaults, contentPx: number, comments: DocxCommentOut[] = []): Promise<ArrayBuffer> {
  // Bình luận: mã chuỗi -> số (Word cần số); vùng đang mở được theo dõi xuyên suốt các đoạn
  const cNum = new Map<string, number>();
  comments.forEach((c, i) => cNum.set(c.id, i));
  const openC = new Set<string>();
  let revN = comments.length + 1;   // mã thay đổi không trùng mã bình luận
  const cEnd = (id: string) => `<w:commentRangeEnd w:id="${cNum.get(id)}"/><w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:commentReference w:id="${cNum.get(id)}"/></w:r>`;
  const cTrans = (marks: JSONContent['marks']) => {
    const ids = new Set((marks ?? []).filter((m) => m.type === 'comment' && cNum.has(m.attrs?.id)).map((m) => m.attrs!.id as string));
    let x = '';
    for (const id of [...openC]) if (!ids.has(id)) { x += cEnd(id); openC.delete(id); }
    for (const id of ids) if (!openC.has(id)) { x += `<w:commentRangeStart w:id="${cNum.get(id)}"/>`; openC.add(id); }
    return x;
  };
  const media: Media[] = [];
  const rels: string[] = [];
  let relN = 10, docPr = 1;
  const abstracts: string[] = [], numsXml: string[] = [];
  let numN = 0;

  // Kích thước thật của ảnh (để giữ tỉ lệ)
  const imgSize = async (src: string) => new Promise<{ w: number; h: number }>((res) => {
    const im = new Image();
    im.onload = () => res({ w: im.naturalWidth || 100, h: im.naturalHeight || 100 });
    im.onerror = () => res({ w: 100, h: 100 });
    im.src = src;
  });
  const sizes = new Map<string, { w: number; h: number }>();
  const collect = async (n: JSONContent) => {
    if (n.type === 'image' && n.attrs?.src && !sizes.has(n.attrs.src)) sizes.set(n.attrs.src, await imgSize(n.attrs.src));
    for (const c of n.content ?? []) await collect(c);
  };
  await collect(json);

  /* ----- Chữ ----- */
  function runs(nodes: JSONContent[] | undefined): string {
    let out = '';
    for (const n of nodes ?? []) {
      out += cTrans(n.marks);
      const rev = (n.marks ?? []).find((m) => m.type === 'insertion' || m.type === 'deletion');
      const revOpen = rev ? `<w:${rev.type === 'insertion' ? 'ins' : 'del'} w:id="${revN++}" w:author="${esc(String(rev.attrs?.author || 'GreenLight'))}"${rev.attrs?.date ? ` w:date="${esc(String(rev.attrs.date))}"` : ''}>` : '';
      const revClose = rev ? `</w:${rev.type === 'insertion' ? 'ins' : 'del'}>` : '';
      if (n.type === 'hardBreak') { out += `${revOpen}<w:r><w:br/></w:r>${revClose}`; continue; }
      if (n.type === 'image') { out += revOpen + image(n) + revClose; continue; }
      if (n.type !== 'text' || !n.text) continue;
      const rPr: string[] = [];
      let link: string | null = null;
      for (const m of n.marks ?? []) {
        const a = m.attrs ?? {};
        switch (m.type) {
          case 'bold': rPr.push('<w:b/><w:bCs/>'); break;
          case 'italic': rPr.push('<w:i/><w:iCs/>'); break;
          case 'underline': rPr.push('<w:u w:val="single"/>'); break;
          case 'strike': rPr.push('<w:strike/>'); break;
          case 'subscript': rPr.push('<w:vertAlign w:val="subscript"/>'); break;
          case 'superscript': rPr.push('<w:vertAlign w:val="superscript"/>'); break;
          case 'link': link = a.href ?? null; break;
          case 'highlight': {
            const h = hex(a.color) ?? 'FFFF00';
            rPr.push(HL[h] ? `<w:highlight w:val="${HL[h]}"/>` : `<w:shd w:val="clear" w:color="auto" w:fill="${h}"/>`);
            break;
          }
          case 'textStyle': {
            if (a.fontFamily) { const f = esc(String(a.fontFamily).split(',')[0].replace(/["']/g, '').trim()); rPr.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`); }
            const sz = pt(a.fontSize);
            if (sz) rPr.push(`<w:sz w:val="${Math.round(sz * 2)}"/><w:szCs w:val="${Math.round(sz * 2)}"/>`);
            const c = hex(a.color); if (c) rPr.push(`<w:color w:val="${c}"/>`);
            const bg = hex(a.backgroundColor); if (bg) rPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`);
            const ls = pt(a.letterSpacing); if (ls) rPr.push(`<w:spacing w:val="${Math.round(ls * 20)}"/>`);
            break;
          }
        }
      }
      if (link) rPr.push('<w:rStyle w:val="Hyperlink"/>');
      // Thứ tự phần tử trong rPr theo chuẩn OOXML
      const order = ['rStyle', 'rFonts', 'b', 'i', 'strike', 'color', 'spacing', 'sz', 'highlight', 'u', 'shd', 'vertAlign'];
      const sorted = rPr.flatMap((x) => x.match(/<w:[^>]+\/>/g) ?? []).sort((x, y) => order.indexOf(/<w:(\w+)/.exec(x)![1].replace(/Cs$/, '')) - order.indexOf(/<w:(\w+)/.exec(y)![1].replace(/Cs$/, '')));
      const props = sorted.length ? `<w:rPr>${sorted.join('')}</w:rPr>` : '';
      const tTag = rev?.type === 'deletion' ? 'w:delText' : 'w:t';
      const body = n.text.split('\t').map((t) => (t ? `<${tTag} xml:space="preserve">${esc(t)}</${tTag}>` : '')).join('<w:tab/>');
      const r = `<w:r>${props}${body}</w:r>`;
      if (link) {
        const id = `rId${relN++}`;
        rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="${esc(link)}" TargetMode="External"/>`);
        out += revOpen + `<w:hyperlink r:id="${id}">${r}</w:hyperlink>` + revClose;
      } else out += revOpen + r + revClose;
    }
    return out;
  }

  function image(n: JSONContent): string {
    const src: string = n.attrs?.src ?? '';
    const m = /^data:image\/(png|jpe?g|gif|bmp|webp);base64,(.*)$/i.exec(src);
    if (!m) return '';
    const ext = m[1].toLowerCase() === 'jpg' ? 'jpeg' : m[1].toLowerCase();
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    const name = `image${media.length + 1}.${ext}`;
    media.push({ name, data: bin, ext });
    const id = `rId${relN++}`;
    rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${name}"/>`);
    const nat = sizes.get(src) ?? { w: 100, h: 100 };
    const w0 = parseFloat(n.attrs?.width) || nat.w;
    const h0 = parseFloat(n.attrs?.height) || (w0 * nat.h) / nat.w;
    // Ảnh cùng dòng rộng hơn vùng chữ: thu nhỏ giữ tỉ lệ (ảnh nổi giữ nguyên cỡ như Word)
    const wrap = n.attrs?.wrap as Wrap | undefined;
    const k = (!wrap || wrap === 'inline') && w0 > contentPx ? contentPx / w0 : 1;
    const w = w0 * k, h = h0 * k;
    const cx = Math.round(w * 9525), cy = Math.round(h * 9525), pid = docPr++;
    if (wrap && wrap !== 'inline') {
      const graphic = `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>`
        + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
      return `<w:r><w:drawing>${anchorXml({ cx, cy, id: pid, name: `Picture ${pid}`, descr: n.attrs?.alt ? esc(String(n.attrs.alt)) : undefined, wrap, side: n.attrs?.side, x: +n.attrs?.ox || 0, y: +n.attrs?.oy || 0, dist: distOf(wrap, n.attrs?.dist), graphic })}</w:drawing></w:r>`;
    }
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${pid}" name="Picture ${pid}"${n.attrs?.alt ? ` descr="${esc(String(n.attrs.alt))}"` : ''}/>`
      + `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${pid}" name="${name}"/><pic:cNvPicPr/></pic:nvPicPr>`
      + `<pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`
      + `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }

  /* ----- Đoạn ----- */
  interface PCtx { numPr?: string; extraLeft?: number; inCell?: boolean; style?: string; mono?: boolean }
  function paragraph(n: JSONContent, ctx: PCtx = {}): string {
    const a = n.attrs ?? {};
    const pPr: string[] = [];
    const style = n.type === 'heading' ? `Heading${a.level ?? 1}` : ctx.style;
    if (style) pPr.push(`<w:pStyle w:val="${style}"/>`);
    // Ngắt trang đứng ngay trước đoạn: ghi "Ngắt trang phía trước" cho đoạn (đoạn riêng chỉ chứa dấu ngắt trang
    // làm Word thêm một dòng trống ở đầu trang sau, đọc lại cũng dư một đoạn trống)
    if (pendingBreak && !ctx.inCell) { pPr.push('<w:pageBreakBefore/>'); pendingBreak = false; }
    if (ctx.numPr) pPr.push(ctx.numPr);
    if (a.ruleTop || a.ruleBottom) pPr.push(`<w:pBdr>${a.ruleTop ? borderXml('top', a.ruleTop) : ''}${a.ruleBottom ? borderXml('bottom', a.ruleBottom) : ''}</w:pBdr>`);
    if (a.tabSize) {
      const l0 = (a.indent || 0) + (ctx.extraLeft || 0);
      pPr.push(`<w:tabs>${[1, 2, 3, 4, 5, 6].map((k) => `<w:tab w:val="left" w:pos="${tw(l0 + k * a.tabSize)}"/>`).join('')}</w:tabs>`);
    }
    // Khoảng cách & giãn dòng
    const sp: string[] = [];
    if (a.spaceBefore != null) sp.push(`w:before="${Math.round(a.spaceBefore * 20)}"`);
    if (a.spaceAfter != null) sp.push(`w:after="${Math.round(a.spaceAfter * 20)}"`);
    else if (ctx.inCell) sp.push('w:after="0"');
    const lh = a.lineHeight as string | null;
    if (lh) {
      if (/pt$|px$/.test(lh)) {
        // Chiều cao dòng tuyệt đối (từ file Word) -> bội số dòng đơn theo phông/cỡ chữ lớn nhất trong đoạn
        let maxSize = 0; const fonts = new Map<string, number>();
        for (const c of n.content ?? []) {
          const ts = c.marks?.find((m) => m.type === 'textStyle')?.attrs;
          maxSize = Math.max(maxSize, pt(ts?.fontSize) ?? base.size);
          const f = String(ts?.fontFamily || base.font).split(',')[0].replace(/["']/g, '').trim();
          fonts.set(f, (fonts.get(f) ?? 0) + (c.text?.length ?? 0));
        }
        if (!maxSize) maxSize = base.size;
        const font = [...fonts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? base.font;
        sp.push(`w:line="${Math.max(120, Math.round(((pt(lh) ?? 12) / (lineFactor(font) * maxSize)) * 240))}" w:lineRule="auto"`);
      }
      else if (parseFloat(lh)) sp.push(`w:line="${Math.round((parseFloat(lh) / lineFactor(base.font)) * 240)}" w:lineRule="auto"`);
    }
    if (sp.length) pPr.push(`<w:spacing ${sp.join(' ')}/>`);
    const left = (a.indent || 0) + (ctx.extraLeft || 0);
    const ind: string[] = [];
    if (left && !ctx.numPr) ind.push(`w:left="${tw(left)}"`);
    if (a.indentRight) ind.push(`w:right="${tw(a.indentRight)}"`);
    if (a.textIndent && !ctx.numPr) ind.push(a.textIndent > 0 ? `w:firstLine="${tw(a.textIndent)}"` : `w:hanging="${tw(-a.textIndent)}"`);
    if (ind.length) pPr.push(`<w:ind ${ind.join(' ')}/>`);
    const align = a.textAlign as string | undefined;
    if (align && align !== 'left') pPr.push(`<w:jc w:val="${align === 'justify' ? 'both' : align}"/>`);
    // Cấp đề cương (đoạn được đánh dấu làm mục trong Ngăn Dẫn hướng)
    const ol = Number(a.outline) || 0;
    if (ol && n.type === 'paragraph') pPr.push(`<w:outlineLvl w:val="${Math.min(9, ol) - 1}"/>`);
    // Đoạn trống: ghi lại định dạng của dấu đoạn như tệp gốc
    const mk = n.content?.length ? null : parseParaMark(a.paraMark);
    if (mk) {
      const f = mk.font ? esc(mk.font) : '', c = hex(mk.color), sz = Math.round((mk.size ?? 0) * 2);
      pPr.push(`<w:rPr>${f ? `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>` : ''}${mk.b ? '<w:b/><w:bCs/>' : ''}${mk.i ? '<w:i/><w:iCs/>' : ''}${c ? `<w:color w:val="${c}"/>` : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}${mk.u ? '<w:u w:val="single"/>' : ''}</w:rPr>`);
    }
    const pre = pendingFrames; pendingFrames = '';
    const body = pre + (ctx.mono ? runs((n.content ?? []).map((c) => ({ ...c, marks: [...(c.marks ?? []), { type: 'textStyle', attrs: { fontFamily: 'Courier New' } }] }))) : runs(n.content));
    return `<w:p>${pPr.length ? `<w:pPr>${pPr.join('')}</w:pPr>` : ''}${body}</w:p>`;
  }

  /* ----- Danh sách ----- */
  function list(n: JSONContent, depth: number, ctx: PCtx): string {
    const ordered = n.type === 'orderedList';
    const css = parseCss(n.attrs?.listStyle);
    const lst = (css['list-style-type'] ?? (ordered ? 'decimal' : 'disc')).replace(/^["']|["']\s*$/g, '').trim();
    const left = parseFloat(css['padding-left'] ?? '') || 48 * (depth + 1);
    const fmt = ordered ? ({ decimal: 'decimal', 'lower-alpha': 'lowerLetter', 'upper-alpha': 'upperLetter', 'lower-roman': 'lowerRoman', 'upper-roman': 'upperRoman' } as Record<string, string>)[lst] ?? 'decimal' : 'bullet';
    const [text, font] = ordered ? [`%${depth + 1}.`, ''] : lst === 'disc' ? ['', 'Symbol'] : lst === 'circle' ? ['o', 'Courier New'] : lst === 'square' ? ['', 'Wingdings'] : [lst.trim() || '-', ''];
    const absId = numN, numId = ++numN;
    const lvls = Array.from({ length: 9 }, (_, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="${i === depth ? n.attrs?.start ?? 1 : 1}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${esc(i === depth ? text : ordered ? `%${i + 1}.` : text)}"/><w:lvlJc w:val="left"/>`
      + `<w:pPr><w:ind w:left="${tw(left + (i - depth) * 48)}" w:hanging="360"/></w:pPr>${font ? `<w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:hint="default"/></w:rPr>` : ''}</w:lvl>`).join('');
    abstracts.push(`<w:abstractNum w:abstractNumId="${absId}"><w:multiLevelType w:val="hybridMultilevel"/>${lvls}</w:abstractNum>`);
    numsXml.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="${absId}"/></w:num>`);
    let out = '';
    for (const li of n.content ?? []) {
      let first = true;
      for (const c of li.content ?? []) {
        if (c.type === 'paragraph' || c.type === 'heading') {
          out += paragraph(c, { ...ctx, numPr: first ? `<w:numPr><w:ilvl w:val="${depth}"/><w:numId w:val="${numId}"/></w:numPr>` : undefined, extraLeft: first ? 0 : left });
          first = false;
        } else out += block(c, depth + 1, ctx);
      }
    }
    return out;
  }

  /* ----- Bảng ----- */
  function table(n: JSONContent, ctx: PCtx): string {
    const rows = n.content ?? [];
    // Lưới cột: theo hàng đầu tiên (colwidth), nếu thiếu thì chia đều
    const firstWidths: number[] = [];
    for (const c of rows[0]?.content ?? []) {
      const span = c.attrs?.colspan ?? 1;
      const cw = c.attrs?.colwidth as number[] | null;
      for (let i = 0; i < span; i++) firstWidths.push(cw?.[i] ?? 0);
    }
    const nCols = Math.max(firstWidths.length, ...rows.map((r) => (r.content ?? []).reduce((a, c) => a + (c.attrs?.colspan ?? 1), 0)));
    const known = firstWidths.filter(Boolean);
    const rest = Math.max(0, contentPx - known.reduce((a, b) => a + b, 0));
    const unknown = nCols - known.length;
    const grid = Array.from({ length: nCols }, (_, i) => firstWidths[i] || (unknown ? Math.max(30, rest / unknown) : contentPx / nCols));

    // Ô bị chiếm bởi rowspan của hàng trên: cần ô vMerge tiếp nối
    const occupied: Map<number, { span: number; head: string; tail: string }>[] = rows.map(() => new Map());
    const ind = Number(n.attrs?.indent) || 0; // thụt lề bảng (px, âm = lấn ra lề trái)
    let x = `<w:tbl><w:tblPr><w:tblW w:w="${tw(grid.reduce((a, b) => a + b, 0))}" w:type="dxa"/>`
      + (ind ? `<w:tblInd w:w="${tw(ind)}" w:type="dxa"/>` : '')
      + `<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((e) => borderXml(e, '1px solid #000')).join('')}</w:tblBorders>`
      + `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="108" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0"/></w:tblPr>`
      + `<w:tblGrid>${grid.map((g) => `<w:gridCol w:w="${tw(g)}"/>`).join('')}</w:tblGrid>`;
    rows.forEach((r, ri) => {
      const rh = Number(r.attrs?.rowHeight) || 0;
      x += `<w:tr>${rh ? `<w:trPr><w:trHeight w:val="${tw(rh)}" w:hRule="atLeast"/></w:trPr>` : ''}`;
      let col = 0;
      const cont = () => { while (occupied[ri].has(col)) { const o = occupied[ri].get(col)!; x += `<w:tc><w:tcPr>${o.head}<w:vMerge/>${o.tail}</w:tcPr><w:p/></w:tc>`; col += o.span; } };
      for (const c of r.content ?? []) {
        cont();
        const a = c.attrs ?? {};
        const span = a.colspan ?? 1, rowspan = a.rowspan ?? 1;
        const w = grid.slice(col, col + span).reduce((s, v) => s + v, 0);
        const css = parseCss(a.cellStyle);
        // Thứ tự theo chuẩn OOXML: tcW, gridSpan, vMerge, tcBorders, shd, tcMar, vAlign
        const head = `<w:tcW w:w="${tw(w)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ''}`;
        let tcPr = '';
        let borders = '';
        if (a.noBorder) borders = ['top', 'left', 'bottom', 'right'].map((e) => borderXml(e, 'none')).join('');
        else if (a.cellStyle) borders = ['top', 'left', 'bottom', 'right'].map((e) => borderXml(e, css[`border-${e}`] ?? 'none')).join('');
        if (borders) tcPr += `<w:tcBorders>${borders}</w:tcBorders>`;
        const fill = hex(a.backgroundColor);
        const shd = fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : '';
        let mar = '';
        const pad = (a.cellPadding as string | null) || css.padding;
        if (pad) {
          const p = pad.split(/\s+/).map((v) => parseFloat(v) || 0);
          const [t, rr, b, l] = [p[0], p[1] ?? p[0], p[2] ?? p[0], p[3] ?? p[1] ?? p[0]];
          mar = `<w:tcMar><w:top w:w="${tw(t)}" w:type="dxa"/><w:left w:w="${tw(l)}" w:type="dxa"/><w:bottom w:w="${tw(b)}" w:type="dxa"/><w:right w:w="${tw(rr)}" w:type="dxa"/></w:tcMar>`;
        }
        const va = a.verticalAlign === 'middle' ? 'center' : a.verticalAlign;
        const valign = va && va !== 'top' ? `<w:vAlign w:val="${va}"/>` : '';
        const dir = a.textDirection === 'tbRl' || a.textDirection === 'btLr' ? `<w:textDirection w:val="${a.textDirection}"/>` : '';
        for (let k = 1; k < rowspan && ri + k < rows.length; k++) occupied[ri + k].set(col, { span, head, tail: tcPr + shd });
        x += `<w:tc><w:tcPr>${head}${rowspan > 1 ? '<w:vMerge w:val="restart"/>' : ''}${tcPr}${shd}${mar}${dir}${valign}</w:tcPr>`;
        let inner = (c.content ?? []).map((b) => block(b, 0, { ...ctx, inCell: true })).join('');
        if (pendingFrames) { inner += `<w:p>${pendingFrames}</w:p>`; pendingFrames = ''; }
        x += `${inner.endsWith('</w:p>') ? inner : `${inner}<w:p/>`}</w:tc>`;
        col += span;
      }
      cont();
      x += '</w:tr>';
    });
    return `${x}</w:tbl>`;
  }

  /* ----- Hộp chữ nổi (textFrame): <wp:anchor> chứa wps:wsp có w:txbxContent, gắn vào đoạn kế tiếp ----- */
  let pendingFrames = '';
  let pendingBreak = false;
  const hexOf = (c: unknown) => hex(typeof c === 'string' ? c : null);
  function frameRun(n: JSONContent, ctx: PCtx): string {
    const a = n.attrs ?? {};
    const saved = pendingFrames, savedBreak = pendingBreak; pendingFrames = ''; pendingBreak = false;
    let inner = (n.content ?? []).map((c) => block(c, 0, { ...ctx, inCell: false, numPr: undefined })).join('');
    if (pendingFrames) { inner += `<w:p>${pendingFrames}</w:p>`; pendingFrames = ''; }
    pendingFrames = saved; pendingBreak = savedBreak;
    if (!inner.endsWith('</w:p>')) inner += '<w:p/>';
    const w = +a.width || 200, h = +a.height || 100;
    const cx = Math.round(w * 9525), cy = Math.round(h * 9525), pid = docPr++;
    const ins = String(a.inset ?? '').split(/\s+/).map(Number);
    const [ti, ri, bi, li] = (ins.length === 4 && ins.every(Number.isFinite) ? ins : [4.8, 9.6, 4.8, 9.6]).map((v) => Math.round(v * 9525));
    const fill = hexOf(a.fill), line = hexOf(a.line);
    const va = a.valign === 'ctr' || a.valign === 'b' ? a.valign : 't';
    const graphic = `<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp><wps:cNvSpPr txBox="1"/>`
      + `<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`
      + `${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>'}<a:ln w="9525">${line ? `<a:solidFill><a:srgbClr val="${line}"/></a:solidFill>` : '<a:noFill/>'}</a:ln></wps:spPr>`
      + `<wps:txbx><w:txbxContent>${inner}</w:txbxContent></wps:txbx>`
      + `<wps:bodyPr rot="0" vert="horz" wrap="square" lIns="${li}" tIns="${ti}" rIns="${ri}" bIns="${bi}" anchor="${va}" anchorCtr="0">${a.autofit ? '<a:spAutoFit/>' : '<a:noAutofit/>'}</wps:bodyPr></wps:wsp></a:graphicData></a:graphic>`;
    const wrap = (a.wrap || 'square') as Wrap;
    return `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${anchorXml({ cx, cy, id: pid, name: `Text Box ${pid}`, wrap, side: a.side, x: +a.ox || 0, y: +a.oy || 0, dist: distOf(wrap, a.dist), graphic })}</w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
  }

  const PAGE_BREAK = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
  function block(n: JSONContent, depth = 0, ctx: PCtx = {}): string {
    if (n.type === 'pageBreak') { const out = pendingBreak ? PAGE_BREAK : ''; pendingBreak = true; return out; }
    // Sau ngắt trang không phải đoạn văn / danh sách (bảng, đường kẻ...): ghi dấu ngắt trang thành đoạn riêng
    if (pendingBreak && !['paragraph', 'heading', 'bulletList', 'orderedList', 'textFrame'].includes(n.type ?? '')) { pendingBreak = false; return PAGE_BREAK + block(n, depth, ctx); }
    switch (n.type) {
      case 'textFrame': pendingFrames += frameRun(n, ctx); return '';
      case 'paragraph': case 'heading': return paragraph(n, ctx);
      case 'bulletList': case 'orderedList': return list(n, depth, ctx);
      case 'table': return table(n, ctx);
      case 'horizontalRule': return '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="808080"/></w:pBdr></w:pPr></w:p>';
      case 'blockquote': return (n.content ?? []).map((c) => block(c, depth, { ...ctx, extraLeft: (ctx.extraLeft ?? 0) + 48 })).join('');
      case 'codeBlock': return (n.content?.[0]?.text ?? '').split('\n').map((line) => paragraph({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] }, { ...ctx, mono: true })).join('');
      default: return (n.content ?? []).map((c) => block(c, depth, ctx)).join('');
    }
  }

  let bodyXml = (json.content ?? []).map((n) => block(n)).join('');
  if (pendingFrames) { bodyXml += `<w:p>${pendingFrames}</w:p>`; pendingFrames = ''; }
  if (pendingBreak) { bodyXml += PAGE_BREAK; pendingBreak = false; }
  bodyXml ||= '<w:p/>';
  // Đóng các bình luận còn mở ở cuối đoạn cuối cùng
  if (openC.size) {
    const tail = [...openC].map(cEnd).join('');
    const k = bodyXml.lastIndexOf('</w:p>');
    bodyXml = k >= 0 ? bodyXml.slice(0, k) + tail + bodyXml.slice(k) : bodyXml + `<w:p>${tail}</w:p>`;
  }
  const usedC = comments.filter((c) => bodyXml.includes(`<w:commentReference w:id="${cNum.get(c.id)}"/>`));
  const cPara = (text: string, first: boolean) => text.split('\n').map((line, i) => `<w:p><w:pPr><w:pStyle w:val="CommentText"/></w:pPr>${first && i === 0 ? '<w:r><w:rPr><w:rStyle w:val="CommentReference"/></w:rPr><w:annotationRef/></w:r>' : ''}<w:r><w:t xml:space="preserve">${esc(line)}</w:t></w:r></w:p>`).join('');
  const commentsXml = usedC.map((c) => {
    const ini = c.author.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]).join('').toUpperCase();
    return `<w:comment w:id="${cNum.get(c.id)}" w:author="${esc(c.author || 'GreenLight')}" w:date="${esc(c.date.slice(0, 19))}Z" w:initials="${esc(ini)}">${cPara(c.text, true)}${c.replies.map((r) => cPara(`${r.author}: ${r.text}`, false)).join('')}</w:comment>`;
  }).join('');
  const font = esc(base.font);
  const lineAuto = Math.round((base.line / lineFactor(base.font)) * 240);
  const headings = [[1, 16], [2, 13], [3, 12], [4, 11], [5, 11], [6, 11]].map(([l, s]) =>
    `<w:style w:type="paragraph" w:styleId="Heading${l}"><w:name w:val="heading ${l}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>`
    + `<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="60"/><w:outlineLvl w:val="${l - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${s * 2}"/></w:rPr></w:style>`).join('');

  const zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
    + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + ['png', 'jpeg', 'gif', 'bmp', 'webp'].map((e) => `<Default Extension="${e}" ContentType="image/${e}"/>`).join('')
    + `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>`
    + `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>`
    + `<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>`
    + (usedC.length ? `<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>` : '')
    + `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>`
    + `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>`
    + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  zip.file('docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>GreenLight Office</Application></Properties>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
    + `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`
    + `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${usedC.length ? '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>' : ''}${rels.join('')}</Relationships>`);
  if (usedC.length) zip.file('word/comments.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments ${NS}>${commentsXml}</w:comments>`);
  zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  zip.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>`
    + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/><w:sz w:val="${Math.round(base.size * 2)}"/><w:szCs w:val="${Math.round(base.size * 2)}"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault>`
    + `<w:pPrDefault><w:pPr><w:spacing w:after="${Math.round(base.after * 20)}" w:line="${lineAuto}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${headings}`
    + `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="CommentText"><w:name w:val="annotation text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style>`
    + `<w:style w:type="character" w:styleId="CommentReference"><w:name w:val="annotation reference"/><w:rPr><w:sz w:val="16"/></w:rPr></w:style>`
    + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>`
    + `<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`);
  zip.file('word/numbering.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>${abstracts.join('')}${numsXml.join('')}</w:numbering>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${bodyXml}<w:sectPr/></w:body></w:document>`);
  for (const m of media) zip.file(`word/media/${m.name}`, m.data);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}
