// Phan tich ket qua bo thu In net: so tung trang in ra (PDF cua "Microsoft Print to PDF" hoac tep .prn cua driver may in)
// voi trang goc dung tren may (pdf.js, y dinh "print").
// Do: kho giay, 4 o vuong den 5x5 mm cach moi goc 15 mm (vi tri tung goc, ti le ngang/doc),
//     do lech tot nhat va ti le muc khong khop so voi trang goc, so anh/duong/chu trong trang PDF.
// Chay: node analyze.mjs <thu-muc-bo-thu> [duong-dan-node_modules]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dir = path.resolve(process.argv[2] || '.');
const nmArg = process.argv[3] && path.resolve(process.argv[3]);
const candidates = [nmArg, path.join(dir, 'node_modules'), process.env.GL_NODE_MODULES].filter(Boolean);
const nm = candidates.find((p) => fs.existsSync(path.join(p, 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')) && fs.existsSync(path.join(p, '@napi-rs', 'canvas')));
if (!nm) { console.log('NO_PDFJS: tried ' + candidates.join(' | ')); process.exit(2); }
const require = createRequire(path.join(nm, 'x.js'));
const { createCanvas } = require('@napi-rs/canvas');
const pdfjs = await import(pathToFileURL(path.join(nm, 'pdfjs-dist', 'legacy', 'build', 'pdf.mjs')).href);
const std = pathToFileURL(path.join(nm, 'pdfjs-dist', 'standard_fonts') + path.sep).href;
const cmaps = pathToFileURL(path.join(nm, 'pdfjs-dist', 'cmaps') + path.sep).href;
const DPI = 100; // so sanh voi trang goc
const HI = 200; // do o vuong tren trang PDF in ra
const MM = 25.4;
const TILE_MAX = Number(process.env.TILE_MAX || 0.45);

/* ---------- Anh xam 8 bit (0 = den, 255 = trang) ---------- */
function fromRGBA(w, h, rgba) {
  const d = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = (77 * rgba[j] + 150 * rgba[j + 1] + 29 * rgba[j + 2]) >> 8;
  return { w, h, d };
}
function rotCCW(im) { // quay 90 do nguoc chieu kim dong ho
  const W = im.h, H = im.w, d = new Uint8Array(im.d.length);
  for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) d[(im.w - 1 - x) * W + y] = im.d[y * im.w + x];
  return { w: W, h: H, d };
}
function rot180(im) { const d = new Uint8Array(im.d.length); for (let i = 0; i < d.length; i++) d[i] = im.d[d.length - 1 - i]; return { w: im.w, h: im.h, d }; }
function downsample(im, f) {
  if (f === 1) return im;
  const W = Math.floor(im.w / f), H = Math.floor(im.h / f), d = new Uint8Array(W * H), ff = f * f;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let yy = 0; yy < f; yy++) { const row = (y * f + yy) * im.w + x * f; for (let xx = 0; xx < f; xx++) s += im.d[row + xx]; }
    d[y * W + x] = Math.round(s / ff);
  }
  return { w: W, h: H, d };
}

/** 4 o vuong den 5x5 mm, tam cach moi goc 17,5 mm. Tim "loi" o vuong (diem den ma ca o r mm quanh no deu den, net manh bi loai)
 *  trong vung 35 mm o moi goc; tra ve tam tung o (mm tu mep trai/tren) va sai so so voi vi tri dung. */
function squares(im, dpi) {
  const px = dpi / MM, reg = Math.round(35 * px), r = Math.max(2, Math.round(1.2 * px));
  const wMm = im.w / px, hMm = im.h / px;
  const corners = [['TL', 0, 0], ['TR', im.w - reg, 0], ['BL', 0, im.h - reg], ['BR', im.w - reg, im.h - reg]];
  const found = {};
  for (const [name, ox, oy] of corners) {
    if (ox < 0 || oy < 0) return null;
    // tich phan diem den trong vung
    const S = new Int32Array((reg + 1) * (reg + 1));
    for (let y = 0; y < reg; y++) {
      let row = 0;
      for (let x = 0; x < reg; x++) {
        row += im.d[(oy + y) * im.w + ox + x] < 128 ? 1 : 0;
        S[(y + 1) * (reg + 1) + x + 1] = S[y * (reg + 1) + x + 1] + row;
      }
    }
    const box = (x0, y0, x1, y1) => S[y1 * (reg + 1) + x1] - S[y0 * (reg + 1) + x1] - S[y1 * (reg + 1) + x0] + S[y0 * (reg + 1) + x0];
    const full = (2 * r + 1) * (2 * r + 1);
    let n = 0, sx = 0, sy = 0;
    for (let y = r; y < reg - r; y++) for (let x = r; x < reg - r; x++) {
      if (box(x - r, y - r, x + r + 1, y + r + 1) === full) { n++; sx += x; sy += y; }
    }
    if (n < 4) { found[name] = null; continue; }
    found[name] = { x: (ox + sx / n + 0.5) / px, y: (oy + sy / n + 0.5) / px, areaMm2: +(n / px / px).toFixed(2) };
  }
  if (Object.values(found).some((v) => !v)) return { missing: Object.keys(found).filter((k) => !found[k]) };
  const exp = { TL: [17.5, 17.5], TR: [wMm - 17.5, 17.5], BL: [17.5, hMm - 17.5], BR: [wMm - 17.5, hMm - 17.5] };
  const err = {};
  let maxErr = 0;
  for (const k of Object.keys(exp)) {
    const ex = found[k].x - exp[k][0], ey = found[k].y - exp[k][1];
    err[k] = [+ex.toFixed(2), +ey.toFixed(2)];
    maxErr = Math.max(maxErr, Math.abs(ex), Math.abs(ey));
  }
  const scaleX = ((found.TR.x - found.TL.x) + (found.BR.x - found.BL.x)) / 2 / (wMm - 35);
  const scaleY = ((found.BL.y - found.TL.y) + (found.BR.y - found.TR.y)) / 2 / (hMm - 35);
  return { err, maxErr: +maxErr.toFixed(2), scaleX: +(scaleX * 100).toFixed(2), scaleY: +(scaleY * 100).toFixed(2) };
}

/** Lech tot nhat giua trang goc a va trang in ra b (cung dpi): tim tho o 1/4 do phan giai (+-8 mm), roi tinh lai.
 *  mis = tong |a-b| / tong muc cua ca hai (0 = trung khop, ~1 = khong chong lan). */
function compare(a, b) {
  const score = (A, B, dx, dy, step) => {
    const W = Math.min(A.w, B.w), H = Math.min(A.h, B.h);
    let diff = 0, ink = 0;
    const y0 = Math.max(0, -dy), y1 = Math.min(H, H - dy), x0 = Math.max(0, -dx), x1 = Math.min(W, W - dx);
    for (let y = y0; y < y1; y += step) {
      const ra = y * A.w, rb = (y + dy) * B.w + dx;
      for (let x = x0; x < x1; x += step) { const p = A.d[ra + x], q = B.d[rb + x]; diff += p > q ? p - q : q - p; ink += 510 - p - q; }
    }
    return ink ? diff / ink : 0;
  };
  const ca = downsample(a, 4), cb = downsample(b, 4);
  let best = { s: Infinity, dx: 0, dy: 0 };
  for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const s = score(ca, cb, dx, dy, 1); if (s < best.s) best = { s, dx, dy }; }
  let fine = { s: Infinity, dx: 0, dy: 0 };
  for (let dy = best.dy * 4 - 5; dy <= best.dy * 4 + 5; dy++) for (let dx = best.dx * 4 - 5; dx <= best.dx * 4 + 5; dx++) {
    const s = score(a, b, dx, dy, 2); if (s < fine.s) fine = { s, dx, dy };
  }
  const zero = score(a, b, 0, 0, 2);
  // O 15 mm kem khop nhat (co du muc): bat loi cuc bo nhu sai trang (so trang khac), thieu o bieu mau, in ca chu thich khong in
  const T = Math.round(15 / MM * DPI), W = Math.min(a.w, b.w), H = Math.min(a.h, b.h);
  let worst = { m: 0, x: 0, y: 0 };
  for (let ty = 0; ty + T <= H; ty += T >> 1) for (let tx = 0; tx + T <= W; tx += T >> 1) { // o chong nhau nua o
    let diff = 0, ink = 0;
    for (let y = ty; y < ty + T; y++) {
      const yb = y + fine.dy; if (yb < 0 || yb >= b.h) continue;
      for (let x = tx; x < tx + T; x++) {
        const xb = x + fine.dx; if (xb < 0 || xb >= b.w) continue;
        const p = a.d[y * a.w + x], q = b.d[yb * b.w + xb]; diff += p > q ? p - q : q - p; ink += 510 - p - q;
      }
    }
    if (ink < T * T * 510 * 0.03) continue;
    const m = diff / ink; if (m > worst.m) worst = { m, x: tx, y: ty };
  }
  return { mis: +fine.s.toFixed(3), mis0: +zero.toFixed(3), dxMm: +(fine.dx / DPI * MM).toFixed(2), dyMm: +(fine.dy / DPI * MM).toFixed(2),
    tile: +worst.m.toFixed(3), tileAt: [Math.round(worst.x / DPI * MM), Math.round(worst.y / DPI * MM)] };
}

/* ---------- PDF ---------- */
async function openDoc(src) {
  return pdfjs.getDocument({ data: new Uint8Array(src), standardFontDataUrl: std, cMapUrl: cmaps, cMapPacked: true, disableFontFace: true, isEvalSupported: false, verbosity: 0 }).promise;
}
async function renderPage(doc, n, dpi, intent) {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: dpi / 72 });
  const c = createCanvas(Math.round(vp.width), Math.round(vp.height));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, canvas: c, viewport: vp, intent }).promise;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const v1 = page.getViewport({ scale: 1 });
  return { im: fromRGBA(c.width, c.height, img.data), mm: [v1.width / 72 * MM, v1.height / 72 * MM] };
}
async function pageOps(doc, n) {
  const page = await doc.getPage(n);
  const ops = await page.getOperatorList({ intent: 'print' });
  let images = 0, paths = 0, text = 0;
  for (const fn of ops.fnArray) {
    if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject || fn === pdfjs.OPS.paintImageMaskXObject) images++;
    else if (fn === pdfjs.OPS.constructPath) paths++;
    else if (fn === pdfjs.OPS.showText) text++;
  }
  return { images, paths, text };
}

/* ---------- Raster cua driver: PWG (RaS2) va Apple URF (UNIRAST) ---------- */
const WHITE_CS = new Set([0, 1, 18, 19, 20]); // W, RGB, sGray, sRGB, AdobeRGB: 255 = trang; con lai (den, CMYK...) 0 = trang
function unpackLines(buf, p, W, H, bpl, bytesPx, fill) {
  const rows = new Array(H);
  let y = 0;
  while (y < H && p < buf.length) {
    const rep = buf[p++] + 1;
    const line = Buffer.alloc(bpl, fill);
    let x = 0;
    while (x < bpl && p < buf.length) {
      const c = buf[p++];
      if (c === 128) break; // phan con lai cua dong la mau nen
      if (c < 128) { const px = buf.subarray(p, p + bytesPx); p += bytesPx; for (let k = 0; k <= c && x < bpl; k++) { px.copy(line, x); x += bytesPx; } }
      else { const n = (257 - c) * bytesPx; buf.copy(line, x, p, p + n); p += n; x += n; }
    }
    for (let k = 0; k < rep && y < H; k++) rows[y++] = line;
  }
  return { rows, p };
}
function toGray(rows, W, H, bpp, cs, whiteHigh) {
  const d = new Uint8Array(W * H).fill(255);
  for (let y = 0; y < H; y++) {
    const line = rows[y]; if (!line) continue;
    for (let x = 0; x < W; x++) {
      let v;
      if (bpp === 1) { const bit = (line[x >> 3] >> (7 - (x & 7))) & 1; v = whiteHigh ? bit * 255 : (1 - bit) * 255; }
      else if (bpp === 8) v = whiteHigh ? line[x] : 255 - line[x];
      else if (bpp === 24) { const o = x * 3; v = (77 * line[o] + 150 * line[o + 1] + 29 * line[o + 2]) >> 8; if (!whiteHigh) v = 255 - v; }
      else if (bpp === 32 && cs === 6) { const o = x * 4; v = 255 - Math.min(255, Math.max(line[o], line[o + 1], line[o + 2]) + line[o + 3]); }
      else v = whiteHigh ? line[x * (bpp >> 3)] : 255 - line[x * (bpp >> 3)];
      d[y * W + x] = v;
    }
  }
  return { w: W, h: H, d };
}
function decodePwg(buf, start) {
  const pages = [];
  let p = start + 4;
  while (p + 1796 <= buf.length) {
    const h = buf.subarray(p, p + 1796); p += 1796;
    const u32 = (o) => h.readUInt32BE(o);
    const res = [u32(276), u32(280)], pageSizePt = [u32(352), u32(356)], W = u32(372), H = u32(376), bpc = u32(384), bpp = u32(388), bpl = u32(392), cs = u32(400);
    if (!W || !H || !bpl || W > 20000 || H > 30000) break;
    const whiteHigh = WHITE_CS.has(cs);
    const u = unpackLines(buf, p, W, H, bpl, Math.max(1, bpp >> 3), whiteHigh ? 0xff : 0x00);
    p = u.p;
    pages.push({ im: toGray(u.rows, W, H, bpp, cs, whiteHigh), res, info: { fmt: 'PWG', res, pageSizePt, px: [W, H], bpc, bpp, cs, duplex: u32(272), copies: u32(340) } });
  }
  return pages;
}
function decodeUrf(buf, start) {
  const pages = [];
  const count = buf.readUInt32BE(start + 8);
  let p = start + 12;
  for (let i = 0; i < count && p + 32 <= buf.length; i++) {
    const bpp = buf[p], cs = buf[p + 1], duplex = buf[p + 2], W = buf.readUInt32BE(p + 12), H = buf.readUInt32BE(p + 16), dpi = buf.readUInt32BE(p + 20);
    p += 32;
    const bytesPx = Math.max(1, bpp >> 3);
    const u = unpackLines(buf, p, W, H, W * bytesPx, bytesPx, 0xff);
    p = u.p;
    pages.push({ im: toGray(u.rows, W, H, bpp, cs, true), res: [dpi, dpi], info: { fmt: 'URF', res: [dpi, dpi], px: [W, H], bpp, cs, duplex } });
  }
  return pages;
}
function findSig(buf, sig) { const i = buf.subarray(0, Math.min(buf.length, 65536)).indexOf(Buffer.from(sig, 'latin1')); return i; }

/* ---------- Cac ca ---------- */
const P = (f) => path.join(dir, 'pdfs', f);
const R = (f) => path.join(dir, 'results', f);
// expect: [so trang goc, xoay] cho tung trang in ra; squares: trang co 4 o vuong goc; vector: trang in ra khong duoc co anh (chi PDF)
const cases = [
  ['C01', 't01-a4-ruler.pdf', [[1], [2], [3]], { vector: true }],
  ['C02', 't01-a4-ruler.pdf', [[3], [1], [3]], { vector: true }],
  ['C04', 't01-a4-ruler.pdf', [[2]], { vector: true }],
  ['C05', 't02-mixed-orient.pdf', [[1], [2, 'ccw'], [3, 'ccw']], { vector: true }],
  ['C06', 't03-landscape.pdf', [[1], [2]], { vector: true }],
  ['C07', 't04-letter.pdf', [[1]], { vector: true }],
  ['C09', 't06-form-ap.pdf', [[1]], { vector: true }],
  ['C11', 't08-highlight.pdf', [[1]], { vector: true }],
  ['C15', 't11-image.pdf', [[1]], {}],
  ['C16', 't12-blend.pdf', [[1]], {}],
  ['C17', 't13-word-sample.pdf', [[1]], { vector: true, noSquares: true }],
  ['C18', 't14-40pages.pdf', Array.from({ length: 40 }, (_, i) => [i + 1]), { vector: true, sample: [1, 2, 20, 39, 40] }],
  ['C23', 't01-a4-ruler.pdf', [[1]], {}],
  ['C24', 't12-blend.pdf', [[1]], {}],
  ['C25', 't03-landscape.pdf', [[1]], {}],
];
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const summary = [];
for (const [id, src, expect, opt] of cases) {
  if (only && !only.has(id)) continue;
  const file = ['pdf', 'prn', 'oxps', 'xps'].map((e) => R(`${id}.${e}`)).find((f) => fs.existsSync(f));
  if (!file) { console.log(`${id} NO_OUTPUT`); summary.push({ id, ok: false }); continue; }
  const buf = fs.readFileSync(file);
  const head = buf.subarray(0, 24).toString('latin1').replace(/[^\x20-\x7e]/g, '.');
  let outPages, fmt;
  try {
    const iPdf = findSig(buf, '%PDF'), iPwg = findSig(buf, 'RaS2'), iUrf = findSig(buf, 'UNIRAST');
    const first = [[iPdf, 'pdf'], [iPwg, 'pwg'], [iUrf, 'urf']].filter(([i]) => i >= 0).sort((x, y) => x[0] - y[0])[0];
    if (!first) { console.log(`${id} FORMAT_UNKNOWN ${path.basename(file)} ${buf.length} B head=${head}`); summary.push({ id, ok: false }); continue; }
    fmt = first[1] + (first[0] > 0 ? `@${first[0]}` : '');
    if (first[1] === 'pdf') {
      const odoc = await openDoc(buf.subarray(first[0]));
      fmt += findSig(buf, '%PCLm') >= 0 ? ' (PCLm)' : '';
      outPages = [];
      for (let i = 1; i <= odoc.numPages; i++) {
        if (opt.sample && !opt.sample.includes(i)) { outPages.push(null); continue; }
        const ops = await pageOps(odoc, i);
        const dpi = ops.images ? 600 : HI; // trang co anh (vd. PDFium dung ca trang thanh anh 600 dpi): dung o do phan giai goc cua anh
        const r = await renderPage(odoc, i, dpi, 'display');
        outPages.push({ hi: r.im, hiDpi: dpi, mm: r.mm, ops });
      }
      outPages.count = odoc.numPages;
    } else {
      const pages = first[1] === 'pwg' ? decodePwg(buf, first[0]) : decodeUrf(buf, first[0]);
      outPages = pages.map((p) => ({ hi: p.im, hiDpi: p.res[0], mm: [p.im.w / p.res[0] * MM, p.im.h / p.res[1] * MM], info: p.info }));
      outPages.count = pages.length;
    }
  } catch (e) { console.log(`${id} READ_ERROR ${e.message}`); summary.push({ id, ok: false }); continue; }
  const sdoc = await openDoc(fs.readFileSync(P(src)));
  const lines = [];
  let ok = outPages.count === expect.length;
  for (let i = 0; i < expect.length; i++) {
    const o = outPages[i];
    if (!o) continue;
    const [n, turn] = expect[i];
    // trang goc dung o cung dpi voi trang in ra roi thu nho cung cach (net manh duoc lam mem nhu nhau)
    const f = Math.max(1, Math.round(o.hiDpi / DPI));
    const refR = await renderPage(sdoc, n, DPI * f, 'print');
    let refHi = refR.im, refMm = refR.mm;
    if (turn === 'ccw') { refHi = rotCCW(refHi); refMm = [refMm[1], refMm[0]]; }
    const ref = downsample(refHi, f);
    let hi = o.hi, outMm = o.mm, orient = '';
    if ((refMm[0] > refMm[1]) !== (outMm[0] > outMm[1])) { // giay in nguoc huong voi trang: driver tu quay raster, thu ca hai chieu
      const a = downsample(rotCCW(hi), f), b = rot180(a);
      const ca = compare(ref, a), cb = compare(ref, b);
      hi = ca.mis <= cb.mis ? rotCCW(hi) : rot180(rotCCW(hi));
      orient = ca.mis <= cb.mis ? ' paper-turned(ccw)' : ' paper-turned(cw)';
      outMm = [outMm[1], outMm[0]];
    }
    const out100 = downsample(hi, f);
    const cmp = compare(ref, out100);
    const sq = opt.noSquares ? null : squares(hi, o.hiDpi);
    const sizeOk = Math.abs(outMm[0] - refMm[0]) <= 2.1 && Math.abs(outMm[1] - refMm[1]) <= 2.1;
    const sqOk = opt.noSquares || (sq && !sq.missing && sq.maxErr <= 0.5 && Math.abs(sq.scaleX - 100) <= 0.3 && Math.abs(sq.scaleY - 100) <= 0.3);
    const cmpOk = cmp.mis < 0.45 && cmp.tile < TILE_MAX && Math.abs(cmp.dxMm) <= 0.5 && Math.abs(cmp.dyMm) <= 0.5;
    const vecOk = !(opt.vector && o.ops && o.ops.images > 0);
    const pageOk = sizeOk && sqOk && cmpOk && vecOk;
    ok = ok && pageOk;
    const sqTxt = opt.noSquares ? '' : sq && !sq.missing ? ` squares: scale=${sq.scaleX}%x${sq.scaleY}% maxErr=${sq.maxErr}mm err=${JSON.stringify(sq.err)}` : ` squares: MISSING ${sq ? sq.missing : ''}`;
    lines.push(`  p${i + 1}<-src${n}${turn ? ' ' + turn : ''} ${pageOk ? 'OK ' : 'BAD'} paper=${outMm.map((v) => v.toFixed(1)).join('x')}mm (src ${refMm.map((v) => v.toFixed(1)).join('x')})${orient}${sqTxt} match: shift=${cmp.dxMm},${cmp.dyMm}mm mis=${cmp.mis} (at 0,0: ${cmp.mis0}) worst15mm=${cmp.tile}@${cmp.tileAt.join(',')}mm${o.ops ? ` ops(img=${o.ops.images},path=${o.ops.paths},text=${o.ops.text})` : ''}${o.info ? ' ' + JSON.stringify(o.info) : ''}`);
  }
  console.log(`${id} ${ok ? 'PASS' : 'FAIL'} ${path.basename(file)} ${buf.length} B fmt=${fmt} pages=${outPages.count}/${expect.length}`);
  lines.forEach((l) => console.log(l));
  summary.push({ id, ok });
}
console.log(`ANALYSIS ${summary.filter((s) => s.ok).length}/${summary.length} passed`);
