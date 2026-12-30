// Xử lý ảnh trên trình duyệt (canvas): xoay, lật, cắt, chỉnh màu, tách nền, khung viền.
// Dùng chung cho Word (trình soạn thảo văn bản) và Excel (ảnh nổi trên trang tính).

const IMAGE_MIMES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
};
export function imageMimeOf(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return IMAGE_MIMES[ext] ?? 'image/png';
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Cannot load image'));
    im.src = src;
  });
}

export function newCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export async function toCanvas(src: string) {
  const im = await loadImage(src);
  const c = newCanvas(im.naturalWidth, im.naturalHeight);
  c.getContext('2d')!.drawImage(im, 0, 0);
  return c;
}

export function clone(src: HTMLCanvasElement) {
  const c = newCanvas(src.width, src.height);
  c.getContext('2d')!.drawImage(src, 0, 0);
  return c;
}

/** Có điểm ảnh trong suốt không (để chọn PNG thay vì JPEG khi lưu) */
export function hasAlpha(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4 * 7) if (d[i] < 250) return true;
  return false;
}

/** Xuất ảnh: PNG nếu có vùng trong suốt hoặc ảnh gốc là PNG, ngược lại JPEG để file Word/Excel nhẹ hơn */
export function toDataUrl(c: HTMLCanvasElement, preferPng = false) {
  return preferPng || hasAlpha(c) ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
}

export function rotate(src: HTMLCanvasElement, deg: number) {
  const r = (deg * Math.PI) / 180, s = Math.abs(Math.sin(r)), co = Math.abs(Math.cos(r));
  const w = src.width * co + src.height * s, h = src.width * s + src.height * co;
  const c = newCanvas(w, h), g = c.getContext('2d')!;
  g.translate(c.width / 2, c.height / 2); g.rotate(r);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

export function flip(src: HTMLCanvasElement, horizontal: boolean) {
  const c = newCanvas(src.width, src.height), g = c.getContext('2d')!;
  if (horizontal) { g.translate(c.width, 0); g.scale(-1, 1); } else { g.translate(0, c.height); g.scale(1, -1); }
  g.drawImage(src, 0, 0);
  return c;
}

export function crop(src: HTMLCanvasElement, x: number, y: number, w: number, h: number) {
  const c = newCanvas(w, h);
  c.getContext('2d')!.drawImage(src, Math.round(x), Math.round(y), Math.round(w), Math.round(h), 0, 0, c.width, c.height);
  return c;
}

export function resize(src: HTMLCanvasElement, w: number, h: number) {
  const c = newCanvas(w, h), g = c.getContext('2d')!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function canvasToArrayBuffer(c: HTMLCanvasElement, mime: string, quality = 0.92): Promise<ArrayBuffer> {
  return new Promise((res, rej) => {
    c.toBlob((b) => (b ? b.arrayBuffer().then(res, rej) : rej(new Error('Cannot encode image'))), mime, quality);
  });
}

export interface Adjust { brightness: number; contrast: number; saturate: number; grayscale: number; sepia: number; blur: number; opacity: number }
export const NO_ADJUST: Adjust = { brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0, blur: 0, opacity: 100 };
export const adjustFilter = (a: Adjust) =>
  `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturate}%) grayscale(${a.grayscale}%) sepia(${a.sepia}%)${a.blur ? ` blur(${a.blur}px)` : ''} opacity(${a.opacity}%)`;

export function applyAdjust(src: HTMLCanvasElement, a: Adjust) {
  const c = newCanvas(src.width, src.height), g = c.getContext('2d')!;
  g.filter = adjustFilter(a);
  g.drawImage(src, 0, 0);
  return c;
}

/** Bỏ nền: tô loang từ điểm bấm (hoặc từ toàn bộ mép ảnh) qua các điểm có màu gần giống, làm trong suốt. */
export function removeColor(src: HTMLCanvasElement, opts: { seeds: [number, number][]; tolerance: number; contiguous: boolean; feather?: boolean }) {
  const c = clone(src), g = c.getContext('2d')!;
  const W = c.width, H = c.height;
  const img = g.getImageData(0, 0, W, H), d = img.data;
  const tol = (opts.tolerance / 100) * 441.7; // khoảng cách màu tối đa (√(3·255²))
  const mask = new Uint8Array(W * H);
  const near = (i: number, r: number, gg: number, b: number) => {
    const dr = d[i] - r, dg = d[i + 1] - gg, db = d[i + 2] - b;
    return d[i + 3] > 0 && Math.sqrt(dr * dr + dg * dg + db * db) <= tol;
  };
  for (const [sx0, sy0] of opts.seeds) {
    const sx = Math.max(0, Math.min(W - 1, Math.round(sx0))), sy = Math.max(0, Math.min(H - 1, Math.round(sy0)));
    const si = (sy * W + sx) * 4;
    const r = d[si], gg = d[si + 1], b = d[si + 2];
    if (!opts.contiguous) {
      for (let p = 0; p < W * H; p++) if (near(p * 4, r, gg, b)) mask[p] = 1;
      continue;
    }
    const stack = [sy * W + sx];
    while (stack.length) {
      const p = stack.pop()!;
      if (mask[p]) continue;
      if (!near(p * 4, r, gg, b)) continue;
      mask[p] = 1;
      const x = p % W, y = (p / W) | 0;
      if (x > 0) stack.push(p - 1);
      if (x < W - 1) stack.push(p + 1);
      if (y > 0) stack.push(p - W);
      if (y < H - 1) stack.push(p + W);
    }
  }
  for (let p = 0; p < W * H; p++) if (mask[p]) d[p * 4 + 3] = 0;
  // Làm mềm viền: điểm sát vùng đã xoá giảm một nửa độ đục
  if (opts.feather !== false) {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const p = y * W + x;
      if (mask[p]) continue;
      if (mask[p - 1] || mask[p + 1] || mask[p - W] || mask[p + W]) d[p * 4 + 3] = Math.round(d[p * 4 + 3] * 0.55);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Tự động tách nền: lấy các điểm trên mép ảnh làm điểm bắt đầu (hợp với ảnh chụp chữ ký, con dấu, sản phẩm trên nền trơn). */
export function autoRemoveBackground(src: HTMLCanvasElement, tolerance: number) {
  const W = src.width, H = src.height, seeds: [number, number][] = [];
  const step = Math.max(1, Math.round(Math.max(W, H) / 60));
  for (let x = 0; x < W; x += step) seeds.push([x, 0], [x, H - 1]);
  for (let y = 0; y < H; y += step) seeds.push([0, y], [W - 1, y]);
  return removeColor(src, { seeds, tolerance, contiguous: true });
}

/** Giữ lại phần đậm (mực): mọi điểm sáng hơn ngưỡng thành trong suốt. Hợp với chữ ký/con dấu scan trên giấy trắng. */
export function keepInk(src: HTMLCanvasElement, threshold: number) {
  const c = clone(src), g = c.getContext('2d')!;
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  const t = (threshold / 100) * 255;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (l >= t) d[i + 3] = 0;
    else if (l > t - 30) d[i + 3] = Math.round(d[i + 3] * ((t - l) / 30));
  }
  g.putImageData(img, 0, 0);
  return c;
}

export interface FrameStyle { border: number; color: string; radius: number; shadow: number }
export const PICTURE_STYLES: { key: string; label: string; s: FrameStyle }[] = [
  { key: 'simple', label: 'Simple Frame', s: { border: 6, color: '#ffffff', radius: 0, shadow: 10 } },
  { key: 'thin', label: 'Thin Border', s: { border: 2, color: '#404040', radius: 0, shadow: 0 } },
  { key: 'thick', label: 'Thick Border', s: { border: 10, color: '#1f3864', radius: 0, shadow: 0 } },
  { key: 'round', label: 'Rounded Rectangle', s: { border: 0, color: '#ffffff', radius: 8, shadow: 0 } },
  { key: 'roundShadow', label: 'Rounded, Shadow', s: { border: 0, color: '#ffffff', radius: 8, shadow: 12 } },
  { key: 'shadow', label: 'Drop Shadow', s: { border: 0, color: '#ffffff', radius: 0, shadow: 14 } },
  { key: 'oval', label: 'Oval', s: { border: 0, color: '#ffffff', radius: 50, shadow: 0 } },
];

/** Một đơn vị viền, bóng bằng mấy điểm ảnh */
export const frameUnit = (c: { width: number; height: number }) => Math.max(1, Math.min(c.width, c.height) / 300);
/** Cỡ ảnh sau khi thêm khung */
export function framedSize(c: { width: number; height: number }, f: FrameStyle) {
  const u = frameUnit(c), add = Math.round(f.border * u) * 2 + Math.round(f.shadow * u) * 2;
  return { w: c.width + add, h: c.height + add };
}
/** Khung ảnh: viền, bo góc (radius tính theo % cạnh ngắn), đổ bóng — vẽ thẳng vào ảnh để Word/Excel hiện giống hệt. */
export function applyFrame(src: HTMLCanvasElement, f: FrameStyle, scale = frameUnit(src)) {
  const short = Math.min(src.width, src.height);
  const b = Math.round(f.border * scale), sh = Math.round(f.shadow * scale);
  const pad = sh ? sh * 2 : 0;
  const w = src.width + b * 2, h = src.height + b * 2;
  const c = newCanvas(w + pad, h + pad), g = c.getContext('2d')!;
  const r = f.radius >= 50 ? -1 : Math.round((f.radius / 100) * short);
  const path = (x: number, y: number, ww: number, hh: number, rr: number) => {
    g.beginPath();
    if (rr < 0) g.ellipse(x + ww / 2, y + hh / 2, ww / 2, hh / 2, 0, 0, Math.PI * 2);
    else g.roundRect(x, y, ww, hh, rr);
  };
  const ox = sh ? sh * 0.6 : 0, oy = sh ? sh * 0.6 : 0;
  if (sh) {
    g.save(); g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = sh; g.shadowOffsetX = sh * 0.4; g.shadowOffsetY = sh * 0.4;
    path(ox, oy, w, h, r < 0 ? -1 : r + b); g.fillStyle = b ? f.color : '#fff'; g.fill(); g.restore();
  }
  if (b) { path(ox, oy, w, h, r < 0 ? -1 : r + b); g.fillStyle = f.color; g.fill(); }
  g.save(); path(ox + b, oy + b, src.width, src.height, r); g.clip();
  g.clearRect(ox + b, oy + b, src.width, src.height);
  g.drawImage(src, ox + b, oy + b); g.restore();
  return c;
}
