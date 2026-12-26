import JSZip from 'jszip';
import { SHADOWS, SEPIA, withAlpha, pathShape, polygonOf } from './style.js';

const MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  svg: 'image/svg+xml',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
};

const TR_MAP = {
  fade: 'fade',
  dissolve: 'fade',
  circle: 'circle',
  wedge: 'circle',
  wheel: 'circle',
  diamond: 'circle',
  plus: 'circle',
  push: 'push',
  wipe: 'wipe',
  blinds: 'wipe',
  comb: 'wipe',
  randomBar: 'wipe',
  strips: 'wipe',
  zoom: 'zoom',
  split: 'split',
  cover: 'cover',
  pull: 'cover',
  cut: 'cut',
};

const FLY_DIRS = { 1: 'top', 2: 'right', 4: 'bottom', 8: 'left' };

function all(n, k) {
  return n ? Array.from(n.getElementsByTagNameNS('*', k)) : [];
}

function one(n, k) {
  return n ? n.getElementsByTagNameNS('*', k)[0] || null : null;
}

function direct(n, k) {
  if (!n) return null;
  for (const c of n.children) if (c.localName === k) return c;
  return null;
}

function directAll(n, k) {
  const out = [];
  if (!n) return out;
  for (const c of n.children) if (c.localName === k) out.push(c);
  return out;
}

/** Độ rõ (0..1) của màu trong một nút tô màu */
function alphaOf(n) {
  const v = Number(one(n, 'alpha')?.getAttribute('val') ?? 100000) / 100000;
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}

export function typeface(name) {
  return (name || 'Arial').replace(/\s*\(Body\)/gi, '').replace(/^\+m[jn]-lt$/, 'Arial');
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return [h, s, l];
}

function hslToRgb(h, s, l) {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p, q, t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function applyLum(hex, modNode) {
  if (!modNode) return '#' + hex;
  const lumMod = direct(modNode, 'lumMod');
  const lumOff = direct(modNode, 'lumOff');
  const satMod = direct(modNode, 'satMod');
  const satOff = direct(modNode, 'satOff');
  const tint = direct(modNode, 'tint');
  const shade = direct(modNode, 'shade');
  let [r, g, b] = hex.match(/../g).map((h) => parseInt(h, 16));
  if (lumMod || lumOff || satMod || satOff) {
    let [h, s, l] = rgbToHsl(r, g, b);
    if (satMod) s *= Number(satMod.getAttribute('val') || 100000) / 100000;
    if (satOff) s += Number(satOff.getAttribute('val') || 0) / 100000;
    if (lumMod) l *= Number(lumMod.getAttribute('val') || 100000) / 100000;
    if (lumOff) l += Number(lumOff.getAttribute('val') || 0) / 100000;
    [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s)), Math.max(0, Math.min(1, l)));
  }
  const tintV = tint ? Number(tint.getAttribute('val') ?? 100000) / 100000 : null;
  const shadeV = shade ? Number(shade.getAttribute('val') ?? 100000) / 100000 : null;
  return (
    '#' +
    [r, g, b]
      .map((v) => {
        if (tintV !== null) v = v * tintV + 255 * (1 - tintV);
        if (shadeV !== null) v = v * shadeV;
        return Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

const PRST_CLR = {
  white: 'FFFFFF',
  black: '000000',
  red: 'FF0000',
  blue: '0000FF',
  green: '008000',
  yellow: 'FFFF00',
  gray: '808080',
  ltgray: 'D3D3D3',
  dkgray: 'A9A9A9',
  orange: 'FFA500',
  navy: '000080',
  teal: '008080',
  purple: '800080',
};

export function palette(theme, oneFn = one) {
  const map = {};
  for (const node of oneFn(theme, 'clrScheme')?.children || []) {
    const color = node.firstElementChild;
    map[node.localName] = color?.getAttribute('lastClr') || color?.getAttribute('val');
  }
  Object.assign(map, { tx1: map.dk1, tx2: map.dk2, bg1: map.lt1, bg2: map.lt2 });
  return (n) => {
    if (!n) return null;
    const srgb = oneFn(n, 'srgbClr');
    const ref = oneFn(n, 'schemeClr');
    const prst = oneFn(n, 'prstClr');
    const colorEl = srgb || ref || prst;
    const value =
      srgb?.getAttribute('val') ||
      map[ref?.getAttribute('val')] ||
      PRST_CLR[(prst?.getAttribute('val') || '').toLowerCase()];
    if (!value || !/^[a-f0-9]{6}$/i.test(value)) return null;
    return applyLum(value, colorEl);
  };
}

function readGradient(gradNode, rgb) {
  const gs = all(gradNode, 'gs')
    .map((g) => ({
      pos: Number(g.getAttribute('pos') || 0) / 1000,
      color: rgb(g),
      a: alphaOf(g),
    }))
    .filter((s) => s.color)
    .sort((a, b) => a.pos - b.pos);
  if (!gs.length) return null;
  const ang = Number(one(gradNode, 'lin')?.getAttribute('ang') || 0) / 60000;
  const cssAng = (ang + 90) % 360;
  // Mọi điểm màu mờ như nhau thì là độ mờ chung của hình; khác nhau thì ghi vào từng màu
  const even = gs.every((s) => Math.abs(s.a - gs[0].a) < 0.004);
  return {
    first: gs[0].color,
    opacity: even ? gs[0].a : 1,
    css: `linear-gradient(${Math.round(cssAng)}deg, ${gs.map((s) => `${even ? s.color : withAlpha(s.color, s.a)} ${Math.round(s.pos)}%`).join(', ')})`,
  };
}

function formatAutoNum(type, n) {
  if (!type || type.startsWith('arabic')) return type?.endsWith('ParenR') ? `${n}) ` : `${n}. `;
  const idx = (n - 1) % 26;
  const ch = String.fromCharCode((type.includes('Uc') ? 65 : 97) + idx);
  return type.endsWith('ParenR') ? `${ch}) ` : `${ch}. `;
}

/** Phông của giao diện (theme): chữ không ghi phông, hoặc ghi "+mn-lt" / "+mj-lt", lấy phông ở đây */
export function readThemeFonts(theme) {
  const face = (k) => direct(one(one(theme, 'fontScheme'), k), 'latin')?.getAttribute('typeface') || 'Arial';
  return { major: face('majorFont'), minor: face('minorFont') };
}
const faceOf = (name, fonts) => (/^\+mj-/.test(name || '') ? fonts.major : /^\+mn-/.test(name || '') ? fonts.minor : name);

/** Phông và cỡ chữ mà một khung chữ thừa hưởng khi chữ không tự ghi: lần lượt từ khung đó, khung cùng loại ở bố cục, ở trang cái,
    rồi kiểu chữ chung. Trả về hàm (cấp đoạn 0..8) => { face, sz } */
function inheritText(node, layoutPh, { masterDoc, pres, fonts }) {
  const ph = one(node, 'ph'), kindOf = (p) => {
    const t = p?.getAttribute('type') || 'body';
    return /title/i.test(t) ? 'title' : /^(dt|ftr|sldNum)$/.test(t) ? t : 'body';
  };
  const kind = ph && kindOf(ph.getAttribute('type') ? ph : one(layoutPh || null, 'ph') || ph);
  const masterPh = ph && all(masterDoc, 'sp').find((p) => one(p, 'ph') && kindOf(one(p, 'ph')) === kind);
  const own = (n) => direct(direct(n, 'txBody'), 'lstStyle');
  const tx = one(masterDoc, 'txStyles'), other = direct(tx, 'otherStyle');
  const ref = direct(direct(node, 'style'), 'fontRef')?.getAttribute('idx');
  const chain = ph
    ? [own(node), own(layoutPh), own(masterPh), direct(tx, kind === 'title' ? 'titleStyle' : kind === 'body' ? 'bodyStyle' : 'otherStyle')]
    : [own(node), one(pres, 'defaultTextStyle'), other];
  return (lvl) => {
    const defs = chain.map((n) => direct(direct(n, `lvl${lvl + 1}pPr`), 'defRPr'));
    const sz = Number(defs.find((d) => d?.getAttribute('sz'))?.getAttribute('sz')) || 1800;
    const at = ref && ref !== 'none' && !direct(defs[0], 'latin') ? (ref === 'major' ? '+mj-lt' : '+mn-lt') : defs.map((d) => direct(d, 'latin')?.getAttribute('typeface')).find(Boolean);
    return { sz, face: faceOf(at || (kind === 'title' ? '+mj-lt' : '+mn-lt'), fonts) };
  };
}

export function readParagraphs(body, o, pt, oneFn, allFn, rgb, inherit, fonts) {
  const prop = oneFn(body, 'bodyPr');
  const scale = Number(oneFn(prop, 'normAutofit')?.getAttribute('fontScale') ?? 100000) / 100000;
  const get = (n, k, f) => Number(n?.getAttribute(k) ?? f);
  o.insets = ['tIns', 'rIns', 'bIns', 'lIns'].map(
    (k, i) => (get(prop, k, i % 2 ? 91440 : 45720) * pt) / 12700,
  );
  o.imported = true;
  o.anchor = prop?.getAttribute('anchor');
  const def = oneFn(body, 'defRPr');
  const align = (n) =>
    ({ ctr: 'center', r: 'right', just: 'justify', l: 'left' })[n?.getAttribute('algn')] ||
    o.align ||
    'left';
  const spacing = (p, k) => (get(oneFn(oneFn(p, k), 'spcPts'), 'val', 0) * pt) / 100;
  const counters = {};
  o.paragraphs = allFn(body, 'p').map((p, i) => {
    const pp = direct(p, 'pPr');
    const lvl = Number(pp?.getAttribute('lvl') || 0);
    let bullet = '';
    const buChar = pp && direct(pp, 'buChar');
    const buAuto = pp && direct(pp, 'buAutoNum');
    if (buAuto) {
      const startAt = Number(buAuto.getAttribute('startAt') || 1);
      counters[lvl] = (counters[lvl] ?? startAt - 1) + 1;
      bullet = formatAutoNum(buAuto.getAttribute('type'), counters[lvl]);
    } else if (buChar) {
      const ch = buChar.getAttribute('char') || '•';
      bullet = ch + ' ';
    }
    const runs = [], base = inherit?.(lvl);
    for (const node of p.children) {
      if (!['r', 'fld', 'br'].includes(node.localName)) continue;
      const own = direct(node, 'rPr'), r = own || def, face = oneFn(own || (base ? null : def), 'latin')?.getAttribute('typeface');
      const rawText = node.localName === 'br' ? '\n' : oneFn(node, 't')?.textContent || '';
      const value = rawText
        .replace(/[\uF0E8\uF0E0\uF0F0]/g, '➔')
        .replace(/\uF0FC/g, '✓')
        .replace(/\uF0A7/g, '▪')
        .replace(/\uF0B7/g, '•');
      const hl = r && direct(r, 'highlight');
      const highlight = hl ? rgb(hl) : null;
      runs.push({
        value,
        size: (get(base ? own : r, 'sz', base ? base.sz : get(def, 'sz', (o.size * 100) / pt)) * pt * scale) / 100,
        color: rgb(r) || o.color,
        bold: get(r, 'b', get(def, 'b', 0)) === 1,
        italic: get(r, 'i', 0) === 1,
        underline: r?.getAttribute('u') === 'sng',
        ...(/^(sng|dbl)Strike$/.test(r?.getAttribute('strike') || '') ? { strike: true } : {}),
        font: typeface((fonts ? faceOf(face, fonts) : face) || base?.face || o.font),
        ...(highlight ? { highlight } : {}),
      });
    }
    const line = pp && oneFn(pp, 'lnSpc');
    const pct = line && oneFn(line, 'spcPct');
    const fixed = line && oneFn(line, 'spcPts');
    return {
      runs,
      bullet: runs.some((r) => r.value.trim()) ? bullet : '',
      align: align(pp),
      before: i ? spacing(pp, 'spcBef') : 0,
      after: spacing(pp, 'spcAft'),
      line: pct
        ? String((1.13 * get(pct, 'val', 100000)) / 100000)
        : fixed
          ? (get(fixed, 'val', 0) * pt) / 100 + 'px'
          : '',
    };
  });
  o.value = o.paragraphs.map((p) => p.runs.map((r) => r.value).join('')).join('\n');
  // Cả hộp chữ mờ như nhau thì là độ mờ của hộp chữ
  const alphas = allFn(body, 'r').filter((r) => oneFn(r, 't')?.textContent.trim()).map((r) => alphaOf(direct(direct(r, 'rPr'), 'solidFill')));
  if (alphas.length && alphas[0] < 1 && alphas.every((a) => Math.abs(a - alphas[0]) < 0.004)) o.opacity = alphas[0];
  const lead = o.paragraphs.flatMap((p) => p.runs).find((r) => r.value.trim());
  if (lead) Object.assign(o, { ...lead, value: o.value, align: o.paragraphs[0].align });
}

export function readCustomGeom(prop, oneFn = one, allFn = all) {
  const cust = oneFn(prop, 'custGeom');
  const path = cust && oneFn(cust, 'path');
  if (!path) return null;
  let w = Number(path.getAttribute('w'));
  let h = Number(path.getAttribute('h'));
  const allPts = allFn(path, 'pt');
  if (!w || !h) {
    w = Math.max(w || 0, ...allPts.map((p) => Number(p.getAttribute('x') || 0)));
    h = Math.max(h || 0, ...allPts.map((p) => Number(p.getAttribute('y') || 0)));
  }
  if (!w || !h) return null;

  const cmds = [];
  const pts = [];
  let hasCurve = false;
  let curX = 0;
  let curY = 0;

  for (const ch of path.children) {
    const op = ch.localName;
    if (op === 'moveTo') {
      const p = oneFn(ch, 'pt');
      if (!p) continue;
      curX = Number(p.getAttribute('x') || 0);
      curY = Number(p.getAttribute('y') || 0);
      cmds.push(`M${curX} ${curY}`);
      pts.push({ t: 'M', x: curX / w, y: curY / h });
    } else if (op === 'lnTo') {
      const p = oneFn(ch, 'pt');
      if (!p) continue;
      curX = Number(p.getAttribute('x') || 0);
      curY = Number(p.getAttribute('y') || 0);
      cmds.push(`L${curX} ${curY}`);
      pts.push({ t: 'L', x: curX / w, y: curY / h });
    } else if (op === 'cubicBezTo') {
      const [p1, p2, p3] = allFn(ch, 'pt');
      if (!p1 || !p2 || !p3) continue;
      hasCurve = true;
      const x1 = Number(p1.getAttribute('x') || 0);
      const y1 = Number(p1.getAttribute('y') || 0);
      const x2 = Number(p2.getAttribute('x') || 0);
      const y2 = Number(p2.getAttribute('y') || 0);
      curX = Number(p3.getAttribute('x') || 0);
      curY = Number(p3.getAttribute('y') || 0);
      cmds.push(`C${x1} ${y1} ${x2} ${y2} ${curX} ${curY}`);
      pts.push({ t: 'C', x1: x1 / w, y1: y1 / h, x2: x2 / w, y2: y2 / h, x: curX / w, y: curY / h });
    } else if (op === 'quadBezTo') {
      const [p1, p2] = allFn(ch, 'pt');
      if (!p1 || !p2) continue;
      hasCurve = true;
      const x1 = Number(p1.getAttribute('x') || 0);
      const y1 = Number(p1.getAttribute('y') || 0);
      curX = Number(p2.getAttribute('x') || 0);
      curY = Number(p2.getAttribute('y') || 0);
      cmds.push(`Q${x1} ${y1} ${curX} ${curY}`);
      pts.push({ t: 'Q', x1: x1 / w, y1: y1 / h, x: curX / w, y: curY / h });
    } else if (op === 'arcTo') {
      hasCurve = true;
      const wR = Number(ch.getAttribute('wR') || 0);
      const hR = Number(ch.getAttribute('hR') || 0);
      const stDeg = Number(ch.getAttribute('stAng') || 0) / 60000;
      const swDeg = Number(ch.getAttribute('swAng') || 0) / 60000;
      const stRad = (stDeg * Math.PI) / 180;
      const swRad = (swDeg * Math.PI) / 180;
      const cx = curX - wR * Math.cos(stRad);
      const cy = curY - hR * Math.sin(stRad);
      curX = cx + wR * Math.cos(stRad + swRad);
      curY = cy + hR * Math.sin(stRad + swRad);
      const largeArc = Math.abs(swRad) >= Math.PI ? 1 : 0;
      const sweep = swRad >= 0 ? 1 : 0;
      cmds.push(`A${wR} ${hR} 0 ${largeArc} ${sweep} ${curX.toFixed(1)} ${curY.toFixed(1)}`);
      pts.push({ t: 'A', wR: wR / w, hR: hR / h, stAng: stDeg, swAng: swDeg });
    } else if (op === 'close') {
      cmds.push('Z');
      pts.push({ t: 'Z' });
    }
  }
  if (!cmds.length) return null;
  if (!hasCurve && pts.filter((p) => p.t === 'M' || p.t === 'L').length >= 4 && pts.filter((p) => p.t === 'M' || p.t === 'L').length <= 5) {
    const isRect = pts
      .filter((p) => p.t === 'M' || p.t === 'L')
      .every((p) => (p.x <= 0.01 || p.x >= 0.99) && (p.y <= 0.01 || p.y >= 0.99));
    if (isRect) return null;
  }
  return { w, h, d: cmds.join(' '), pts };
}

export function clipShape(prop, _xf, oneFn = one, allFn = all) {
  const path = oneFn(prop, 'path');
  if (!path) return '';
  const w = Number(path.getAttribute('w'));
  const h = Number(path.getAttribute('h'));
  if (!w || !h) return '';
  const pts = allFn(path, 'pt');
  const points = pts.map((p) =>
    ['x', 'y']
      .map((k, i) => (Number(p.getAttribute(k)) / (i ? h : w)) * 100 + '%')
      .join(' '),
  );
  // Ignore simple bounding rectangles used by blipFill image frames
  if (points.length >= 4 && points.length <= 5 && !oneFn(path, 'cubicBezTo') && !oneFn(path, 'quadBezTo')) {
    const coords = pts.map((p) => [
      Math.round((Number(p.getAttribute('x')) / w) * 100),
      Math.round((Number(p.getAttribute('y')) / h) * 100),
    ]);
    const isRect = coords.every(([cx, cy]) => (cx <= 1 || cx >= 99) && (cy <= 1 || cy >= 99));
    if (isRect) return '';
  }
  return points.length >= 3 ? 'polygon(' + points.join(',') + ')' : '';
}

function mapAnimationEffect(cls, presetId, subtype) {
  if (cls === 'entr') {
    if (presetId === 1) return { effect: 'appear', dir: '' };
    if (presetId === 2) return { effect: 'fly', dir: FLY_DIRS[subtype] || 'bottom' };
    if (presetId === 22) return { effect: 'wipe', dir: 'right' };
    if (presetId === 23) return { effect: 'zoom', dir: '' };
    if (presetId === 16) return { effect: 'split', dir: '' };
    if (presetId === 42) return { effect: 'float', dir: '' };
    if (presetId === 53) return { effect: 'bounce', dir: '' };
    return { effect: 'fade', dir: '' };
  }
  if (cls === 'emph') {
    if (presetId === 8) return { effect: 'spin', dir: '' };
    if (presetId === 26) return { effect: 'grow', dir: '' };
    if (presetId === 14) return { effect: 'bounce', dir: '' };
    if (presetId === 32) return { effect: 'teeter', dir: '' };
    return { effect: 'pulse', dir: '' };
  }
  if (presetId === 1) return { effect: 'disappear', dir: '' };
  if (presetId === 2) return { effect: 'flyOut', dir: FLY_DIRS[subtype] || 'bottom' };
  if (presetId === 22) return { effect: 'wipeOut', dir: 'right' };
  if (presetId === 23) return { effect: 'zoomOut', dir: '' };
  return { effect: 'fadeOut', dir: '' };
}

function relId(el) {
  if (!el) return '';
  return (
    el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ||
    el.getAttribute('r:embed') ||
    ''
  );
}

async function readTransition(doc, links, loadMedia) {
  const tr = one(doc, 'transition');
  if (!tr) return null;
  let kind = '';
  let dir = '';
  for (const child of tr.children) {
    if (child.localName === 'extLst' || child.localName === 'sndAc') continue;
    kind = TR_MAP[child.localName] || 'fade';
    dir = child.getAttribute('dir') || '';
    break;
  }
  const snd = one(direct(tr, 'sndAc'), 'snd');
  const sndRid = relId(snd);
  const audio = sndRid ? await loadMedia(links.get(sndRid)) : null;
  if (!kind && !audio) return null;
  const spd = tr.getAttribute('spd');
  const p14Dur = tr.getAttribute('dur') || tr.getAttributeNS('http://schemas.microsoft.com/office/powerpoint/2010/main', 'dur');
  const dur = Number(p14Dur) || (spd === 'slow' ? 1000 : spd === 'fast' ? 350 : 600);
  return { type: kind || 'fade', dur, dir, ...(audio ? { audio } : {}) };
}

function condDelay(ctn) {
  const st = direct(ctn, 'stCondLst');
  const cond = st && direct(st, 'cond');
  const raw = cond?.getAttribute('delay');
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export async function readPptx(data, { layout, shape, text, summary, view = false }) {
  // Chế độ chỉ xem: đọc thêm bảng; biểu đồ/SmartArt/đối tượng nhúng chưa vẽ được thì đánh dấu để nơi gọi chuyển sang cách xem khác
  let unsupported = false;
  const zip = await JSZip.loadAsync(data);
  const xmlCache = new Map();
  const relsCache = new Map();
  const mediaCache = new Map();

  const xml = async (path) => {
    if (!path) return null;
    if (xmlCache.has(path)) return xmlCache.get(path);
    const f = zip.file(path);
    if (!f) {
      xmlCache.set(path, null);
      return null;
    }
    const doc = new DOMParser().parseFromString(await f.async('string'), 'application/xml');
    if (one(doc, 'parsererror')) throw Error('XML');
    xmlCache.set(path, doc);
    return doc;
  };

  async function relations(path) {
    if (!path) return new Map();
    if (relsCache.has(path)) return relsCache.get(path);
    const doc = await xml(path.replace(/([^/]+)$/, '_rels/$1.rels'));
    const map = new Map();
    for (const r of all(doc, 'Relationship')) {
      if (r.getAttribute('TargetMode') === 'External') continue;
      const raw = r.getAttribute('Target');
      if (!raw) continue;
      try {
        const target = new URL(raw, 'https://package.invalid/' + path);
        if (target.origin === 'https://package.invalid') {
          map.set(r.getAttribute('Id'), target.pathname.slice(1));
        }
      } catch {}
    }
    relsCache.set(path, map);
    return map;
  }

  async function loadMedia(file) {
    if (!file) return null;
    if (mediaCache.has(file)) return mediaCache.get(file);
    const entry = zip.file(file);
    if (!entry) return null;
    const ext = file.split('.').pop()?.toLowerCase() || '';
    const mime = MIME[ext];
    if (!mime) return null;
    let url;
    if (ext === 'svg') {
      let svg = await entry.async('string');
      if (/<svg[\s>]/i.test(svg) && !/xmlns=/.test(svg)) {
        svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
      }
      url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    } else {
      url = `data:${mime};base64,` + (await entry.async('base64'));
    }
    mediaCache.set(file, url);
    return url;
  }

  async function loadBlip(blipFill, links) {
    if (!blipFill) return null;
    const blip = direct(blipFill, 'blip') || one(blipFill, 'blip');
    if (!blip) return null;
    const svgExt = one(blip, 'svgBlip');
    const rId = relId(svgExt) || relId(blip);
    const dataUrl = await loadMedia(links.get(rId));
    if (!dataUrl) return null;
    const sr = direct(blipFill, 'srcRect');
    let crop = null;
    if (sr) {
      const clamp = (k) => Math.max(0, Math.min(0.95, Number(sr.getAttribute(k) || 0) / 100000));
      const c = { l: clamp('l'), t: clamp('t'), r: clamp('r'), b: clamp('b') };
      if (c.l || c.t || c.r || c.b) crop = c;
    }
    return { data: dataUrl, crop, blip };
  }

  async function readBackground(doc, links, rgb, s) {
    const bg = one(doc, 'bg');
    if (!bg) return false;
    const bgPr = direct(bg, 'bgPr');
    if (bgPr) {
      const solid = direct(bgPr, 'solidFill');
      if (solid) {
        const c = rgb(solid);
        if (c) s.bg = c;
        return true;
      }
      const grad = direct(bgPr, 'gradFill');
      if (grad) {
        const g = readGradient(grad, rgb);
        if (g) {
          s.bg = g.first;
          s.bgGrad = g.css;
        }
        return true;
      }
      const bf = direct(bgPr, 'blipFill');
      if (bf) {
        const loaded = await loadBlip(bf, links);
        if (loaded) s.bgImage = loaded.data;
        return true;
      }
    }
    const bgRef = direct(bg, 'bgRef');
    if (bgRef) {
      const c = rgb(bgRef);
      if (c) s.bg = c;
      return true;
    }
    return false;
  }

  function readStroke(prop, rgb, pt) {
    const ln = direct(prop, 'ln');
    if (!ln || direct(ln, 'noFill')) return null;
    const sf = direct(ln, 'solidFill');
    const color = sf ? rgb(sf) : null;
    if (!color) return null;
    const width = Math.max(1, (Number(ln.getAttribute('w') || 12700) * pt) / 12700);
    const dashVal = direct(ln, 'prstDash')?.getAttribute('val') || 'solid';
    const dash = /dot/i.test(dashVal) ? 'dotted' : /dash/i.test(dashVal) ? 'dashed' : 'solid';
    const headEnd = direct(ln, 'headEnd')?.getAttribute('type');
    const tailEnd = direct(ln, 'tailEnd')?.getAttribute('type');
    return {
      strokeColor: color,
      strokeWidth: width,
      strokeDash: dash,
      alpha: alphaOf(sf),
      ...(headEnd && headEnd !== 'none' ? { headEnd } : {}),
      ...(tailEnd && tailEnd !== 'none' ? { tailEnd } : {}),
    };
  }

  function readShadow(outShdw, pt) {
    const get = (k) => Number(outShdw.getAttribute(k) || 0);
    const blur = get('blurRad');
    const alpha = Number(one(outShdw, 'alpha')?.getAttribute('val') ?? 40000);
    // Đúng một trong các kiểu bóng của app thì giữ nguyên kiểu đó
    const k = pt / 12700, rad = (get('dir') / 60000) * (Math.PI / 180), dist = get('dist') * k;
    const near = (a, b) => Math.abs(a - b) < 1.2;
    for (const [id, sh] of Object.entries(SHADOWS)) {
      if (near(dist * Math.cos(rad), sh.dx) && near(dist * Math.sin(rad), sh.dy) && near((blur * k) / 2, sh.blur) && Math.abs(alpha / 100000 - sh.a) < 0.03) return id;
    }
    return blur >= 95000 || alpha >= 45000 ? 'strong' : 'soft';
  }

  /** Bóng, phát sáng, viền mềm, phản chiếu */
  function readEffects(prop, rgb, pt) {
    const eff = prop && direct(prop, 'effectLst');
    if (!eff) return {};
    const px = (n, k) => (Number(n.getAttribute(k) || 0) * pt) / 12700;
    const sh = direct(eff, 'outerShdw'), glow = direct(eff, 'glow'), soft = direct(eff, 'softEdge');
    const color = glow && rgb(glow), size = glow ? Math.round(px(glow, 'rad') / 1.2) : 0;
    return {
      ...(sh ? { shadow: readShadow(sh, pt) } : {}),
      ...(color && size ? { glow: color, ...(size !== 10 ? { glowSize: size } : {}) } : {}),
      ...(soft && px(soft, 'rad') >= 1 ? { soft: Math.round(px(soft, 'rad')) } : {}),
      ...(direct(eff, 'reflection') ? { reflect: true } : {}),
    };
  }

  /** Độ mờ và chỉnh màu của ảnh */
  function readPictureFx(blip, rgb) {
    const out = {};
    const amt = Number(direct(blip, 'alphaModFix')?.getAttribute('amt') ?? 100000) / 100000;
    if (amt < 1) out.opacity = Math.max(0, amt);
    if (direct(blip, 'grayscl')) out.recolor = 'gray';
    if (direct(blip, 'biLevel')) out.recolor = 'bw';
    const duo = direct(blip, 'duotone');
    if (duo && duo.children.length === 2) {
      const [a, b] = [...duo.children].map((c) => {
        const box = c.ownerDocument.createElementNS(c.namespaceURI, 'a:x');
        box.append(c.cloneNode(true));
        return rgb(box);
      });
      if (a && b) out.recolor = `duo:${a}:${b}` === SEPIA ? SEPIA : `duo:${a}:${b}`;
    }
    const lum = direct(blip, 'lum');
    for (const k of ['bright', 'contrast']) {
      const v = Math.round(Number(lum?.getAttribute(k) || 0) / 1000);
      if (v) out[k] = Math.max(-100, Math.min(100, v));
    }
    return out;
  }

  /** Độ mờ của nền và của viền: hai phần mờ như nhau thì chỉ ghi `opacity` */
  function mixAlpha(fillA, stroke) {
    const line = stroke ? stroke.alpha : fillA;
    return { ...(fillA < 1 ? { opacity: fillA } : {}), ...(Math.abs(line - fillA) > 0.004 ? { strokeOpacity: line } : {}) };
  }
  const lineOf = (stroke) => {
    if (!stroke) return {};
    const { alpha: _, ...rest } = stroke;
    return rest;
  };

  function readShapeRadius(prst, prop, w, h) {
    if (!prst) return {};
    if (prst === 'ellipse') return { radius: 9999 };
    const gd = (name, def = 0.16667) => {
      const node = all(one(prop, 'avLst'), 'gd').find((g) => g.getAttribute('name') === name);
      const m = node?.getAttribute('fmla')?.match(/val\s+(-?\d+)/);
      return m ? Math.max(0, Math.min(0.5, Number(m[1]) / 100000)) : def;
    };
    const px = (f) => Math.min(Math.round(Math.min(w, h) * f), Math.round(Math.min(w, h) / 2));
    if (prst === 'roundRect') {
      const r = px(gd('adj', 0.16667));
      return r > 0 ? { radius: r } : {};
    }
    if (prst === 'round2DiagRect') {
      const r1 = px(gd('adj1', 0.16667));
      const r2 = px(gd('adj2', 0));
      return r1 || r2 ? { radius: r1 || r2, radiusCss: `${r1}px ${r2}px ${r1}px ${r2}px` } : {};
    }
    if (prst === 'round2SameRect') {
      const r1 = px(gd('adj1', 0.16667));
      const r2 = px(gd('adj2', 0));
      return r1 || r2 ? { radius: r1 || r2, radiusCss: `${r1}px ${r1}px ${r2}px ${r2}px` } : {};
    }
    if (prst === 'round1Rect') {
      const r = px(gd('adj', 0.16667));
      return r > 0 ? { radius: r, radiusCss: `0px ${r}px 0px 0px` } : {};
    }
    return {};
  }

  async function parseSpTree(treeNode, links, placeholders, rgb, pt, ctx, out) {
    if (!treeNode) return;
    for (const node of treeNode.children) {
      const tag = node.localName;
      if (tag === 'grpSp') {
        const gPr = direct(node, 'grpSpPr');
        const xf = gPr && direct(gPr, 'xfrm');
        const off = xf && direct(xf, 'off');
        const ext = xf && direct(xf, 'ext');
        const chOff = xf && direct(xf, 'chOff');
        const chExt = xf && direct(xf, 'chExt');
        const gId = direct(direct(node, 'nvGrpSpPr'), 'cNvPr')?.getAttribute('id') || '';
        const gx = Number(off?.getAttribute('x') || 0);
        const gy = Number(off?.getAttribute('y') || 0);
        const gw = Number(ext?.getAttribute('cx') || 0);
        const gh = Number(ext?.getAttribute('cy') || 0);
        const cx = Number(chOff?.getAttribute('x') || 0);
        const cy = Number(chOff?.getAttribute('y') || 0);
        const cw = Number(chExt?.getAttribute('cx') || 0);
        const ch = Number(chExt?.getAttribute('cy') || 0);
        const rx = cw && gw ? gw / cw : 1;
        const ry = ch && gh ? gh / ch : 1;
        const childCtx = {
          ...ctx,
          mapX: (v) => ctx.mapX(gx + (v - cx) * rx),
          mapY: (v) => ctx.mapY(gy + (v - cy) * ry),
          mapW: (v) => ctx.mapW(v * rx),
          mapH: (v) => ctx.mapH(v * ry),
          groupSpids: gId ? [...ctx.groupSpids, gId] : ctx.groupSpids,
        };
        await parseSpTree(node, links, placeholders, rgb, pt, childCtx, out);
        continue;
      }
      if (tag === 'graphicFrame' && view) {
        const tbl = one(node, 'tbl');
        const gxf = direct(node, 'xfrm');
        const goff = gxf && direct(gxf, 'off');
        const gext = gxf && direct(gxf, 'ext');
        if (!tbl || !goff || !gext) {
          unsupported = true;
          continue;
        }
        const trs = directAll(tbl, 'tr');
        const rows = trs.map((tr) =>
          directAll(tr, 'tc').map((tc) =>
            all(tc, 'p')
              .map((p) => all(p, 't').map((t) => t.textContent).join(''))
              .join('\n'),
          ),
        );
        const cols = Math.max(0, ...rows.map((r) => r.length));
        if (!cols) continue;
        for (const r of rows) while (r.length < cols) r.push('');
        const firstTc = trs[0] && direct(trs[0], 'tc');
        const fill = firstTc && direct(direct(firstTc, 'tcPr'), 'solidFill');
        const sz = Number(one(tbl, 'rPr')?.getAttribute('sz')) || 1800;
        const face = one(tbl, 'latin')?.getAttribute('typeface');
        out.push({
          type: 'table',
          x: ctx.mapX(Number(goff.getAttribute('x'))),
          y: ctx.mapY(Number(goff.getAttribute('y'))),
          w: ctx.mapW(Number(gext.getAttribute('cx'))),
          h: ctx.mapH(Number(gext.getAttribute('cy'))),
          rows,
          head: direct(tbl, 'tblPr')?.getAttribute('firstRow') === '1' || Boolean(fill),
          color: (fill && rgb(fill)) || '#4472c4',
          size: (sz * pt) / 100,
          font: typeface(faceOf(face || '+mn-lt', ctx.fonts)),
          ...(ctx.isMaster ? { master: true } : {}),
        });
        continue;
      }
      if (ctx.isMaster && one(node, 'ph')) continue;

      const prop = direct(node, 'spPr');
      const ph = one(node, 'ph');
      const phIdx = ph?.getAttribute('idx');
      const phType = ph?.getAttribute('type') || '';
      const inherited =
        ph &&
        placeholders.find((p) => {
          const lph = one(p, 'ph');
          if (!lph) return false;
          if (phIdx && lph.getAttribute('idx') === phIdx) return true;
          return !phIdx && phType && lph.getAttribute('type') === phType;
        });
      const xf = (prop && direct(prop, 'xfrm')) || one(inherited || null, 'xfrm');
      const off = xf && direct(xf, 'off');
      const ext = xf && direct(xf, 'ext');
      const title = /title/i.test(phType);
      const x = off ? ctx.mapX(Number(off.getAttribute('x'))) : 80;
      const y = off ? ctx.mapY(Number(off.getAttribute('y'))) : title ? 65 : 220;
      const w = ext ? ctx.mapW(Number(ext.getAttribute('cx'))) : 1120;
      const h = ext ? ctx.mapH(Number(ext.getAttribute('cy'))) : title ? 120 : 420;

      const spid = one(node, 'cNvPr')?.getAttribute('id') || '';
      const rot = Number(xf?.getAttribute('rot') || 0) / 60000;
      const flipH = xf?.getAttribute('flipH') === '1';
      const flipV = xf?.getAttribute('flipV') === '1';
      const groupSpids = ctx.groupSpids.length ? [...ctx.groupSpids] : undefined;
      const baseMeta = {
        ...(rot ? { rot } : {}),
        ...(flipH ? { flipH } : {}),
        ...(flipV ? { flipV } : {}),
        ...(spid ? { spid } : {}),
        ...(groupSpids ? { groupSpids } : {}),
        ...(ctx.isMaster ? { master: true } : {}),
      };
      const styleEl = direct(node, 'style');
      const hasNoFill = Boolean(prop && direct(prop, 'noFill'));
      const isTxBox = one(node, 'cNvSpPr')?.getAttribute('txBox') === '1';
      let stroke = prop ? readStroke(prop, rgb, pt) : null;
      if (!stroke && !(prop && direct(prop, 'ln')) && !isTxBox && styleEl) {
        const lnRef = direct(styleEl, 'lnRef');
        if (lnRef && lnRef.getAttribute('idx') !== '0') {
          const lnCol = rgb(lnRef);
          if (lnCol) stroke = { strokeColor: lnCol, strokeWidth: 1, strokeDash: 'solid', alpha: 1 };
        }
      }

      const prst = (prop && one(prop, 'prstGeom')?.getAttribute('prst')) || '';
      const effects = readEffects(prop, rgb, pt);
      const boxesBefore = out.length;
      if (tag === 'pic') {
        const bf = direct(node, 'blipFill') || (prop && direct(prop, 'blipFill'));
        const loaded = await loadBlip(bf, links);
        if (loaded) {
          const rad = readShapeRadius(prst, prop, w, h);
          const clip = clipShape(prop, xf, one, all);
          const fx = readPictureFx(loaded.blip, rgb);
          out.push({
            type: 'image',
            x,
            y,
            w,
            h,
            data: loaded.data,
            ...(loaded.crop ? { crop: loaded.crop } : {}),
            ...(clip ? { clip } : polygonOf(prst) ? { geom: prst, clip: polygonOf(prst) } : {}),
            ...rad,
            ...effects,
            ...lineOf(stroke),
            ...fx,
            ...mixAlpha(fx.opacity ?? 1, stroke),
            ...baseMeta,
          });
        }
        continue;
      }

      // Check image blipFill inside shape properties (illustrations, SVG shapes, cropped banners)
      const spBlip = prop && direct(prop, 'blipFill');
      if (spBlip) {
        const loaded = await loadBlip(spBlip, links);
        if (loaded) {
          const clip = clipShape(prop, xf, one, all);
          const rad = readShapeRadius(prst, prop, w, h);
          const fx = readPictureFx(loaded.blip, rgb);
          out.push({
            type: 'image',
            x,
            y,
            w,
            h,
            data: loaded.data,
            ...(loaded.crop ? { crop: loaded.crop } : {}),
            ...(clip ? { clip } : polygonOf(prst) ? { geom: prst, clip: polygonOf(prst) } : {}),
            ...rad,
            ...effects,
            ...lineOf(stroke),
            ...fx,
            ...mixAlpha(fx.opacity ?? 1, stroke),
            ...baseMeta,
          });
        }
      }

      const solidNode = prop && direct(prop, 'solidFill');
      let fill = solidNode ? rgb(solidNode) : null;
      const gradNode = prop && direct(prop, 'gradFill');
      const grad = gradNode ? readGradient(gradNode, rgb) : null;
      if (!fill && !grad && !spBlip && !hasNoFill && !isTxBox && styleEl) {
        const fillRef = direct(styleEl, 'fillRef');
        if (fillRef && fillRef.getAttribute('idx') !== '0') fill = rgb(fillRef);
      }

      if (tag === 'cxnSp' || prst === 'line' || prst === 'straightConnector1') {
        if (stroke) {
          out.push({
            type: 'line',
            x,
            y,
            w,
            h,
            ...lineOf(stroke),
            ...effects,
            ...(stroke.alpha < 1 ? { opacity: stroke.alpha } : {}),
            ...baseMeta,
          });
        }
      } else if (!spBlip && prst === 'frame' && fill) {
        const gd = all(one(prop, 'avLst'), 'gd').find((g) => g.getAttribute('name') === 'adj1');
        const mAdj = gd?.getAttribute('fmla')?.match(/val\s+(\d+)/);
        const adj = mAdj ? Math.max(0.01, Math.min(0.45, Number(mAdj[1]) / 100000)) : 0.125;
        const sItem = shape('rect', x, y, w, h, 'transparent');
        sItem.strokeColor = fill;
        sItem.strokeWidth = Math.max(4, Math.round(Math.min(w, h) * adj));
        sItem.strokeDash = 'solid';
        Object.assign(sItem, effects, baseMeta);
        out.push(sItem);
      } else if (!spBlip && (fill || grad || stroke)) {
        const sItem = shape(
          prst === 'ellipse' ? 'ellipse' : 'rect',
          x,
          y,
          w,
          h,
          fill || grad?.first || 'transparent',
        );
        const cg = prop ? readCustomGeom(prop, one, all) : null;
        if (cg) {
          sItem.svgPath = { w: cg.w, h: cg.h, d: cg.d };
          sItem.custPts = cg.pts;
        } else {
          const clip = clipShape(prop, xf, one, all);
          const def = pathShape(prst);
          if (clip) sItem.clip = clip;
          else if (def) Object.assign(sItem, { geom: prst, svgPath: { w: 100, h: 100, d: def.d } });
        }
        if (grad) sItem.grad = grad.css;
        const fillA = solidNode ? alphaOf(solidNode) : grad ? grad.opacity : fill ? 1 : stroke.alpha;
        Object.assign(sItem, mixAlpha(fillA, stroke));
        Object.assign(sItem, readShapeRadius(prst, prop, w, h));
        Object.assign(sItem, effects, lineOf(stroke), baseMeta);
        out.push(sItem);
      }

      const body = direct(node, 'txBody');
      if (body) {
        const value = all(body, 'p')
          .map((p) => all(p, 't').map((t) => t.textContent).join(''))
          .join('\n');
        if (value) {
          const r = one(body, 'rPr') || one(body, 'defRPr');
          const fontRefCol = styleEl ? rgb(direct(styleEl, 'fontRef')) : null;
          const o = text(
            value,
            x,
            y,
            w,
            h,
            (Number(r?.getAttribute('sz')) * pt) / 100 || (title ? 36 : 18) * pt,
            rgb(r) || fontRefCol || '#1a2927',
            r?.getAttribute('b') === '1',
          );
          o.italic = r?.getAttribute('i') === '1';
          const inherit = inheritText(node, inherited, ctx);
          o.font = typeface(faceOf(one(r, 'latin')?.getAttribute('typeface'), ctx.fonts) || inherit(0).face);
          o.align = { ctr: 'center', r: 'right' }[one(body, 'pPr')?.getAttribute('algn')] || 'left';
          readParagraphs(body, o, pt, one, all, rgb, inherit, ctx.fonts);
          if (spid) o.sourceId = spid;
          // Không có nền và viền thì hiệu ứng của hình là hiệu ứng của chữ
          if (out.length === boxesBefore) Object.assign(o, effects);
          Object.assign(o, baseMeta);
          out.push(o);
        }
      }
    }
  }

  async function readAnimations(doc, links) {
    const timing = one(doc, 'timing');
    if (!timing) return [];
    const topSeqs = all(timing, 'seq').filter((s) => {
      let p = s.parentElement;
      while (p && p !== timing) {
        if (p.localName === 'seq') return false;
        p = p.parentElement;
      }
      return true;
    });
    const seqs = topSeqs.length ? topSeqs : [timing];
    const out = [];
    for (const seq of seqs) {
      const seqCtn = direct(seq, 'cTn');
      const seqType = seqCtn?.getAttribute('nodeType') || '';
      const triggerSpid =
        seqType === 'interactiveSeq'
          ? one(direct(seq, 'nextCondLst') || direct(seqCtn, 'stCondLst'), 'spTgt')?.getAttribute('spid') || ''
          : '';
      for (const ctn of all(seq, 'cTn')) {
        const cls = ctn.getAttribute('presetClass');
        const pid = Number(ctn.getAttribute('presetID'));
        if (!cls || !Number.isFinite(pid)) continue;
        const subtype = Number(ctn.getAttribute('presetSubtype') || 0);
        const { effect, dir } = mapAnimationEffect(cls, pid, subtype);
        const nt = ctn.getAttribute('nodeType');
        const trigger = nt === 'clickEffect' ? 'click' : nt === 'withEffect' ? 'with' : 'after';

        // Delay can sit on the effect cTn or on its immediate enclosing group cTn (withGroup/afterGroup)
        let delay = condDelay(ctn);
        const parentCtn = ctn.parentElement?.parentElement?.parentElement;
        if (parentCtn?.localName === 'cTn' && !parentCtn.getAttribute('presetClass')) {
          delay = Math.max(delay, condDelay(parentCtn));
        }

        let dur = effect === 'appear' || effect === 'disappear' ? 1 : 500;
        for (const child of all(ctn, 'cTn')) {
          if (child === ctn) continue;
          const d = Number(child.getAttribute('dur'));
          if (Number.isFinite(d) && d > 1) {
            dur = d;
            break;
          }
        }

        const spid = one(ctn, 'spTgt')?.getAttribute('spid') || '';
        if (!spid) continue;
        const sndRid = relId(one(ctn, 'sndTgt'));
        const audio = sndRid ? await loadMedia(links.get(sndRid)) : null;

        out.push({
          cls,
          effect,
          dir,
          trigger,
          delay,
          dur,
          spid,
          ...(triggerSpid ? { triggerSpid } : {}),
          ...(audio ? { audio } : {}),
        });
      }
    }
    return out;
  }

  const main = 'ppt/presentation.xml';
  const pres = await xml(main);
  const rels = await relations(main);
  const size = one(pres, 'sldSz');
  const sx = 1280 / (Number(size?.getAttribute('cx')) || 12192000);
  const sy = 720 / (Number(size?.getAttribute('cy')) || 6858000);
  const pt = 12700 * sy;

  const themePaletteCache = new Map();
  async function getPalette(themePath) {
    const p = themePath || 'ppt/theme/theme1.xml';
    if (themePaletteCache.has(p)) return themePaletteCache.get(p);
    const fn = palette(await xml(p), one);
    themePaletteCache.set(p, fn);
    return fn;
  }

  const slides = [];
  const lines = (n) =>
    all(n, 'p')
      .map((p) => all(p, 't').map((r) => r.textContent).join(''))
      .join('\n');

  for (const id of all(pres, 'sldId')) {
    const path = rels.get(id.getAttribute('r:id'));
    if (!path) throw Error('Slide');
    const doc = await xml(path);
    const links = await relations(path);
    const s = layout(2);
    s.path = path;
    s.pt = pt;
    s.masterItems = [];

    const layoutPath = [...links.values()].find((v) => v.startsWith('ppt/slideLayouts/'));
    const layoutDoc = layoutPath ? await xml(layoutPath) : null;
    const layoutLinks = layoutPath ? await relations(layoutPath) : new Map();
    const masterPath = [...layoutLinks.values()].find((v) => v.startsWith('ppt/slideMasters/'));
    const masterDoc = masterPath ? await xml(masterPath) : null;
    const masterLinks = masterPath ? await relations(masterPath) : new Map();
    const themePath = [...masterLinks.values()].find((v) => v.startsWith('ppt/theme/'));
    const rgb = await getPalette(themePath);

    // Slide background inheritance: slide -> layout -> master -> #ffffff
    if (!(await readBackground(doc, links, rgb, s))) {
      if (!(layoutDoc && (await readBackground(layoutDoc, layoutLinks, rgb, s)))) {
        if (masterDoc) await readBackground(masterDoc, masterLinks, rgb, s);
      }
    }

    const placeholders = layoutDoc ? all(layoutDoc, 'sp') : [];
    const rootCtx = {
      mapX: (v) => v * sx,
      mapY: (v) => v * sy,
      mapW: (v) => v * sx,
      mapH: (v) => v * sy,
      groupSpids: [],
      isMaster: false,
      masterDoc,
      pres,
      fonts: readThemeFonts(themePath ? await xml(themePath) : null),
    };

    const showMaster = doc?.documentElement?.getAttribute('showMasterSp') !== '0';
    if (showMaster && masterDoc) {
      await parseSpTree(one(masterDoc, 'spTree'), masterLinks, [], rgb, pt, { ...rootCtx, isMaster: true }, s.masterItems);
    }
    if (showMaster && layoutDoc) {
      await parseSpTree(one(layoutDoc, 'spTree'), layoutLinks, [], rgb, pt, { ...rootCtx, isMaster: true }, s.masterItems);
    }

    await parseSpTree(one(doc, 'spTree'), links, placeholders, rgb, pt, rootCtx, s.items);

    const tr = await readTransition(doc, links, loadMedia);
    if (tr) s.transition = tr;
    const anims = await readAnimations(doc, links);
    if (anims.length) s.animations = anims;

    const notesPath = [...links.values()].find((v) => v.startsWith('ppt/notesSlides/'));
    if (notesPath) {
      s.notes = all(await xml(notesPath), 'sp')
        .filter((n) => one(n, 'ph')?.getAttribute('type') === 'body')
        .map(lines)
        .join('\n');
    }
    slides.push(s);
  }

  if (
    !slides.length ||
    (!slides.some((s) => s.items.length || s.masterItems?.length) &&
      Object.keys(zip.files).some((k) => k.startsWith('ppt/charts/')))
  ) {
    throw Error('Empty');
  }

  return { slides, unsupported, source: { data, model: slides.map(summary) } };
}
