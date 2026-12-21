// Trợ lý AI chỉnh sửa trực tiếp ảnh đang mở (xoay, lật, cắt, đổi kích thước, chỉnh màu, tách nền, khung, ghi chú).
import type Anthropic from '@anthropic-ai/sdk';
import {
  applyAdjust, applyFrame, autoRemoveBackground, clone, crop, flip, keepInk,
  NO_ADJUST, PICTURE_STYLES, resize, rotate,
} from './imageOps';

export interface ImageAiApi {
  getName: () => string;
  getSize: () => { w: number; h: number };
  getPreviewBase64: () => Promise<{ data: string; media: 'image/png' | 'image/jpeg' }>;
  applyCanvas: (fn: (c: HTMLCanvasElement) => HTMLCanvasElement) => Promise<{ w: number; h: number }>;
  reset: () => void;
}

export const IMAGE_SYSTEM = `You are the AI assistant built into GreenLight Image Editor. The user has an image open, and each message attaches the current image along with its filename and pixel dimensions inside <image>.
- Answer in the user's language (usually Vietnamese).
- When the user asks to rotate, flip, crop, resize, adjust brightness/contrast/colors, make black & white, sharpen text/scan, remove background, add a frame/border, annotate (text/arrow/rectangle/circle), or reset the image, execute the edit directly using the tools.
- Coordinate parameters for crop_image and annotate_image use percentages (0 to 100) relative to the current image width and height.
- For scanned documents, receipts, or signatures, keep_ink or high-contrast adjustments work great.
- After editing, reply concisely in 1-2 sentences explaining what you changed. Every edit can be undone with Ctrl+Z.`;

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
export const IMAGE_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({
    name: 'rotate_image',
    description: 'Rotate the image clockwise (positive degrees, e.g. 90, 180) or counter-clockwise (negative, e.g. -90).',
    input_schema: {
      type: 'object',
      properties: { degrees: { type: 'number', description: 'Angle in degrees (-180 to 360)' } },
      required: ['degrees'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'flip_image',
    description: 'Flip the image horizontally or vertically.',
    input_schema: {
      type: 'object',
      properties: { direction: { type: 'string', enum: ['horizontal', 'vertical'] } },
      required: ['direction'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'crop_image',
    description: 'Crop the image using percentage coordinates (0 to 100).',
    input_schema: {
      type: 'object',
      properties: {
        x_pct: { type: 'number', description: 'Left edge (0-99)' },
        y_pct: { type: 'number', description: 'Top edge (0-99)' },
        width_pct: { type: 'number', description: 'Width percent (1-100)' },
        height_pct: { type: 'number', description: 'Height percent (1-100)' },
      },
      required: ['x_pct', 'y_pct', 'width_pct', 'height_pct'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'resize_image',
    description: 'Resize the image by target width/height in pixels or by a scale factor (e.g. 0.5 for 50%).',
    input_schema: {
      type: 'object',
      properties: {
        width: { type: 'number' },
        height: { type: 'number' },
        scale: { type: 'number', description: 'Scale factor (0.1 to 4)' },
      },
      additionalProperties: false,
    },
  }),
  T({
    name: 'adjust_image',
    description: 'Adjust image appearance (100 is neutral for brightness/contrast/saturate/opacity; 0 is neutral for grayscale/sepia/blur).',
    input_schema: {
      type: 'object',
      properties: {
        brightness: { type: 'number', description: '20-200 (default 100)' },
        contrast: { type: 'number', description: '20-200 (default 100)' },
        saturate: { type: 'number', description: '0-250 (default 100)' },
        grayscale: { type: 'number', description: '0-100 (default 0)' },
        sepia: { type: 'number', description: '0-100 (default 0)' },
        blur: { type: 'number', description: '0-10 px (default 0)' },
        opacity: { type: 'number', description: '10-100 (default 100)' },
      },
      additionalProperties: false,
    },
  }),
  T({
    name: 'remove_background',
    description: 'Remove plain background automatically ("auto") or keep only dark ink on paper for signature/document scans ("keep_ink").',
    input_schema: {
      type: 'object',
      properties: {
        mode: { type: 'string', enum: ['auto', 'keep_ink'] },
        tolerance: { type: 'number', description: 'For auto mode: 1-60 (default 18)' },
        threshold: { type: 'number', description: 'For keep_ink mode: 30-95 (default 70)' },
      },
      required: ['mode'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'apply_frame',
    description: 'Add a border, rounded corners, or shadow style to the image.',
    input_schema: {
      type: 'object',
      properties: {
        style: { type: 'string', enum: ['simple', 'thin', 'thick', 'round', 'roundShadow', 'shadow', 'oval'] },
        border: { type: 'number', description: 'Border px (0-30)' },
        color: { type: 'string', description: 'Hex color #rrggbb' },
        radius: { type: 'number', description: 'Corner radius % (0-50)' },
        shadow: { type: 'number', description: 'Shadow px (0-30)' },
      },
      additionalProperties: false,
    },
  }),
  T({
    name: 'annotate_image',
    description: 'Draw a shape (arrow, line, rect, ellipse) or place text at percentage coordinates (0-100).',
    input_schema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['text', 'arrow', 'line', 'rect', 'ellipse'] },
        x1_pct: { type: 'number' },
        y1_pct: { type: 'number' },
        x2_pct: { type: 'number' },
        y2_pct: { type: 'number' },
        text: { type: 'string' },
        color: { type: 'string', description: '#rrggbb (default #e53935)' },
        width: { type: 'number', description: 'Stroke width px (default 4)' },
        font_size: { type: 'number', description: 'Font size px (default 32)' },
      },
      required: ['kind', 'x1_pct', 'y1_pct'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'reset_image',
    description: 'Reset the image back to the original file.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  }),
];

export const IMAGE_QUICK = [
  'Describe this image and suggest improvements',
  'Enhance brightness and contrast automatically',
  'Remove the background cleanly',
  'Make it black & white like a clean document scan',
  'Add a clean frame with rounded corners and shadow',
];

export function imageContext(api: ImageAiApi) {
  const s = api.getSize();
  return `<image name="${api.getName()}" width="${s.w}" height="${s.h}" />`;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export async function runImageTool(api: ImageAiApi, name: string, input: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'rotate_image': {
      const deg = Number(input.degrees);
      if (!Number.isFinite(deg)) throw new Error('Invalid degrees');
      const sz = await api.applyCanvas((c) => rotate(c, deg));
      return `Rotated ${deg}° (${sz.w} × ${sz.h} px).`;
    }
    case 'flip_image': {
      const horiz = input.direction === 'horizontal';
      const sz = await api.applyCanvas((c) => flip(c, horiz));
      return `Flipped ${horiz ? 'horizontally' : 'vertically'} (${sz.w} × ${sz.h} px).`;
    }
    case 'crop_image': {
      const xPct = clamp(Number(input.x_pct), 0, 99);
      const yPct = clamp(Number(input.y_pct), 0, 99);
      const wPct = clamp(Number(input.width_pct), 1, 100 - xPct);
      const hPct = clamp(Number(input.height_pct), 1, 100 - yPct);
      const sz = await api.applyCanvas((c) =>
        crop(c, (xPct / 100) * c.width, (yPct / 100) * c.height, (wPct / 100) * c.width, (hPct / 100) * c.height));
      return `Cropped to ${sz.w} × ${sz.h} px.`;
    }
    case 'resize_image': {
      const sz = await api.applyCanvas((c) => {
        const sc = Number(input.scale);
        let w = Number(input.width), h = Number(input.height);
        if (Number.isFinite(sc) && sc > 0) {
          w = Math.round(c.width * clamp(sc, 0.05, 5));
          h = Math.round(c.height * clamp(sc, 0.05, 5));
        } else if (w > 0 && !(h > 0)) {
          h = Math.round((w * c.height) / c.width);
        } else if (h > 0 && !(w > 0)) {
          w = Math.round((h * c.width) / c.height);
        }
        if (!(w > 0) || !(h > 0)) throw new Error('Specify width, height, or scale');
        return resize(c, clamp(Math.round(w), 1, 10000), clamp(Math.round(h), 1, 10000));
      });
      return `Resized to ${sz.w} × ${sz.h} px.`;
    }
    case 'adjust_image': {
      const adj = {
        ...NO_ADJUST,
        ...(typeof input.brightness === 'number' ? { brightness: clamp(input.brightness, 20, 200) } : {}),
        ...(typeof input.contrast === 'number' ? { contrast: clamp(input.contrast, 20, 200) } : {}),
        ...(typeof input.saturate === 'number' ? { saturate: clamp(input.saturate, 0, 250) } : {}),
        ...(typeof input.grayscale === 'number' ? { grayscale: clamp(input.grayscale, 0, 100) } : {}),
        ...(typeof input.sepia === 'number' ? { sepia: clamp(input.sepia, 0, 100) } : {}),
        ...(typeof input.blur === 'number' ? { blur: clamp(input.blur, 0, 10) } : {}),
        ...(typeof input.opacity === 'number' ? { opacity: clamp(input.opacity, 10, 100) } : {}),
      };
      await api.applyCanvas((c) => applyAdjust(c, adj));
      return 'Applied image adjustments.';
    }
    case 'remove_background': {
      if (input.mode === 'keep_ink') {
        const thr = clamp(Number(input.threshold ?? 70), 30, 95);
        await api.applyCanvas((c) => keepInk(c, thr));
        return 'Kept ink only on transparent background.';
      }
      const tol = clamp(Number(input.tolerance ?? 18), 1, 60);
      await api.applyCanvas((c) => autoRemoveBackground(c, tol));
      return 'Removed background automatically.';
    }
    case 'apply_frame': {
      const preset = PICTURE_STYLES.find((p) => p.key === input.style)?.s;
      const frame = {
        border: typeof input.border === 'number' ? clamp(input.border, 0, 30) : preset?.border ?? 4,
        color: typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : preset?.color ?? '#ffffff',
        radius: typeof input.radius === 'number' ? clamp(input.radius, 0, 50) : preset?.radius ?? 0,
        shadow: typeof input.shadow === 'number' ? clamp(input.shadow, 0, 30) : preset?.shadow ?? 0,
      };
      const sz = await api.applyCanvas((c) => applyFrame(c, frame));
      return `Applied frame (${sz.w} × ${sz.h} px).`;
    }
    case 'annotate_image': {
      const kind = String(input.kind);
      const color = typeof input.color === 'string' ? input.color : '#e53935';
      const x1p = clamp(Number(input.x1_pct), 0, 100);
      const y1p = clamp(Number(input.y1_pct), 0, 100);
      const x2p = clamp(Number(input.x2_pct ?? Math.min(100, x1p + 20)), 0, 100);
      const y2p = clamp(Number(input.y2_pct ?? Math.min(100, y1p + 20)), 0, 100);
      await api.applyCanvas((base) => {
        const c = clone(base), g = c.getContext('2d')!;
        const x1 = (x1p / 100) * c.width, y1 = (y1p / 100) * c.height;
        const x2 = (x2p / 100) * c.width, y2 = (y2p / 100) * c.height;
        const k = Math.max(1, Math.min(c.width, c.height) / 500);
        const lw = clamp(Number(input.width ?? 4), 1, 24) * k;
        g.strokeStyle = color; g.fillStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
        if (kind === 'text') {
          const txt = String(input.text ?? '').trim();
          if (!txt) throw new Error('Text annotation requires non-empty "text"');
          const fs = clamp(Number(input.font_size ?? 32), 10, 160) * k;
          g.font = `600 ${Math.round(fs)}px "Segoe UI", Arial, sans-serif`;
          g.textBaseline = 'top';
          g.lineWidth = Math.max(2, fs / 8);
          g.strokeStyle = color.toLowerCase() === '#ffffff' ? '#000' : '#fff';
          txt.split('\n').forEach((ln, i) => {
            g.strokeText(ln, x1, y1 + i * fs * 1.2);
            g.fillText(ln, x1, y1 + i * fs * 1.2);
          });
        } else if (kind === 'line') {
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        } else if (kind === 'arrow') {
          const ang = Math.atan2(y2 - y1, x2 - x1), head = Math.max(10 * k, lw * 4);
          g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2 - Math.cos(ang) * head * 0.6, y2 - Math.sin(ang) * head * 0.6); g.stroke();
          g.beginPath(); g.moveTo(x2, y2);
          g.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
          g.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
          g.closePath(); g.fill();
        } else if (kind === 'rect') {
          g.strokeRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        } else if (kind === 'ellipse') {
          g.beginPath();
          g.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2 || 1, Math.abs(y2 - y1) / 2 || 1, 0, 0, Math.PI * 2);
          g.stroke();
        }
        return c;
      });
      return `Added ${kind} annotation.`;
    }
    case 'reset_image':
      api.reset();
      return 'Reset image to original.';
  }
  throw new Error(`Unknown image tool ${name}`);
}
