// Trợ lý AI cho trình soạn thảo PowerPoint (GreenLight Presentation): đọc, sửa, thêm trang, tạo bố cục slide trực tiếp.
import type Anthropic from '@anthropic-ai/sdk';

export interface SlideItemSummary {
  index: number;
  type: 'text' | 'image' | 'rect' | 'ellipse' | 'line' | 'table' | 'chart';
  x: number; y: number; w: number; h: number;
  value?: string;
  size?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  align?: string;
}

export interface SlideSummary {
  slide_number: number;
  bg: string;
  notes: string;
  items: SlideItemSummary[];
}

export interface SlidesSummary {
  name: string;
  activeSlide: number;
  totalSlides: number;
  canvas: { w: 1280; h: 720 };
  slides: SlideSummary[];
}

export interface SlidesAiApi {
  getSummary: () => SlidesSummary;
  goToSlide: (slideNumber: number) => void;
  addSlide: (opts: { layout?: 'cover' | 'content' | 'blank'; after_slide?: number; bg?: string; title?: string; body?: string; notes?: string }) => number;
  deleteSlide: (slideNumber: number) => void;
  duplicateSlide: (slideNumber: number) => number;
  moveSlide: (fromSlide: number, toSlide: number) => void;
  setSlideBackground: (slideNumber: number, color: string, opts?: { gradient_to?: string; angle?: number; all_slides?: boolean }) => void;
  setTheme: (id: string) => void;
  setFooter: (opts: { slide_number?: number; all_slides?: boolean; show_number?: boolean; show_date?: boolean; text?: string }) => void;
  arrangeItem: (opts: { slide_number: number; item_index: number; order?: 'front' | 'back' | 'forward' | 'backward'; align?: string | string[] }) => number;
  setSlideNotes: (slideNumber: number, notes: string) => void;
  updateItem: (opts: {
    slide_number: number; item_index: number;
    text?: string; x?: number; y?: number; w?: number; h?: number;
    size?: number; color?: string; bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean;
    align?: 'left' | 'center' | 'right' | 'justify'; valign?: 'top' | 'middle' | 'bottom'; line_spacing?: number; link?: string; font?: string;
    art?: string; rows?: string[][]; chart?: Record<string, unknown>;
    rotation?: number; flip_h?: boolean; flip_v?: boolean;
    shape?: string; fill?: string; gradient_to?: string; gradient_angle?: number; transparency?: number;
    stroke_color?: string; stroke_width?: number; stroke_dash?: 'solid' | 'dashed' | 'dotted';
    shadow?: string; glow?: string; soft_edge?: number; reflection?: boolean;
    brightness?: number; contrast?: number; recolor?: string;
  }) => void;
  addText: (opts: {
    slide_number: number; text: string; x?: number; y?: number; w?: number; h?: number;
    size?: number; color?: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right';
  }) => number;
  addShape: (opts: { slide_number: number; shape: string; x?: number; y?: number; w?: number; h?: number; color?: string }) => number;
  addTable: (opts: { slide_number: number; rows: string[][]; x?: number; y?: number; w?: number; h?: number; has_header?: boolean; color?: string; size?: number }) => number;
  addChart: (opts: { slide_number: number; type: string; title?: string; categories: string[]; series: { name: string; values: number[] }[]; x?: number; y?: number; w?: number; h?: number }) => number;
  insertImage: (opts: { slide_number: number; dataUrl: string; x?: number; y?: number; w?: number; h?: number }) => Promise<number>;
  deleteItem: (slide_number: number, item_index: number) => void;
  replaceDeck: (opts: {
    name?: string;
    slides: {
      bg?: string;
      notes?: string;
      items: {
        type: 'text' | 'rect' | 'ellipse';
        x: number; y: number; w: number; h: number;
        text?: string; size?: number; color?: string; bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right';
      }[];
    }[];
  }) => void;
}

export const SLIDES_SYSTEM = `You are the AI assistant built into GreenLight Presentation (like PowerPoint). The user is editing a 1280×720 (16:9) slide deck; each message includes <presentation> JSON summarizing all slides (1-based slide_number) and items (0-based item_index), with text sizes in pt.
- Answer in the user's language (usually Vietnamese).
- When the user asks to create slides, rewrite slide text, translate, format, add notes, change colors/backgrounds, or build a presentation from an outline or attached document, edit the deck directly with the tools — do not paste slide text into chat instead.
- Use clean visual hierarchy on the 1280×720 canvas: keep margins (~70px), crisp titles (36-56pt bold), readable body text (20-28pt), good contrast, and never let boxes overlap unintentionally.
- Keep existing slides and formatting unless asked to replace them. After editing, reply with 1-2 short sentences summarizing what changed. Every edit can be undone with Ctrl+Z.`;

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
/** Trùng với SHAPES trong app/slides/extras.js */
const SHAPE_IDS = ['rect', 'roundRect', 'ellipse', 'triangle', 'rtTriangle', 'diamond', 'parallelogram', 'trapezoid', 'pentagon', 'hexagon', 'octagon', 'decagon', 'star4', 'star5', 'star6', 'star8', 'rightArrow', 'leftArrow', 'upArrow', 'downArrow', 'leftRightArrow', 'upDownArrow', 'homePlate', 'chevron', 'plus', 'heart', 'teardrop', 'corner', 'halfFrame', 'flowChartTerminator', 'flowChartDocument', 'flowChartManualInput', 'wedgeRectCallout', 'wedgeEllipseCallout', 'line', 'arrow'];
export const SLIDES_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({ name: 'read_deck', description: 'Return the current presentation JSON (call again after edits if needed).', input_schema: { type: 'object', properties: {}, additionalProperties: false } }),
  T({
    name: 'add_slide',
    description: 'Insert a new slide (after_slide defaults to active slide; use 0 for start).',
    input_schema: {
      type: 'object',
      properties: {
        layout: { type: 'string', enum: ['cover', 'content', 'blank'] },
        after_slide: { type: 'integer' },
        bg: { type: 'string', description: '#rrggbb' },
        title: { type: 'string' },
        body: { type: 'string' },
        notes: { type: 'string' },
      },
      additionalProperties: false,
    },
  }),
  T({
    name: 'delete_slide',
    description: 'Delete a slide by 1-based slide_number.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' } }, required: ['slide_number'], additionalProperties: false },
  }),
  T({
    name: 'duplicate_slide',
    description: 'Duplicate a slide by 1-based slide_number.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' } }, required: ['slide_number'], additionalProperties: false },
  }),
  T({
    name: 'move_slide',
    description: 'Move slide from_slide to to_slide (1-based).',
    input_schema: { type: 'object', properties: { from_slide: { type: 'integer' }, to_slide: { type: 'integer' } }, required: ['from_slide', 'to_slide'], additionalProperties: false },
  }),
  T({
    name: 'set_slide_background',
    description: 'Set slide background color (#rrggbb). Give gradient_to for a two-colour gradient from color to gradient_to; all_slides applies it to every slide.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' }, color: { type: 'string' }, gradient_to: { type: 'string', description: 'End colour (#rrggbb) of a gradient background' }, angle: { type: 'number', description: 'Gradient direction in degrees (90 = left to right, 180 = top to bottom, default 135)' }, all_slides: { type: 'boolean' } }, required: ['slide_number', 'color'], additionalProperties: false },
  }),
  T({
    name: 'set_deck_theme',
    description: 'Change the colour and font theme of the whole deck (Design > Themes). Recolours slides built from the built-in layouts; objects imported from a .pptx keep their own colours.',
    input_schema: { type: 'object', properties: { theme: { type: 'string', enum: ['default', 'ocean', 'sunset', 'violet', 'mono', 'night'], description: 'default = GreenLight green, ocean = blue, sunset = warm orange, violet = purple, mono = minimal grey, night = dark background' } }, required: ['theme'], additionalProperties: false },
  }),
  T({
    name: 'set_slide_footer',
    description: 'Show or hide the slide number (bottom right), today\'s date (bottom left) and a footer line (bottom centre) on one slide or on all slides (Insert > Footer). Omitted properties keep their current state; text "" removes the footer line.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' }, all_slides: { type: 'boolean' }, show_number: { type: 'boolean' }, show_date: { type: 'boolean' }, text: { type: 'string' } }, additionalProperties: false },
  }),
  T({
    name: 'arrange_slide_item',
    description: 'Change the layer order of an item and/or align it to the slide edges or centre (Home > Align & order). Returns the new item_index.',
    input_schema: { type: 'object', properties: {
      slide_number: { type: 'integer' }, item_index: { type: 'integer' },
      order: { type: 'string', enum: ['front', 'back', 'forward', 'backward'] },
      align: { type: 'array', items: { type: 'string', enum: ['left', 'center', 'right', 'top', 'middle', 'bottom'] }, description: 'e.g. ["center","middle"] centres the item on the slide' },
    }, required: ['slide_number', 'item_index'], additionalProperties: false },
  }),
  T({
    name: 'set_slide_notes',
    description: 'Set presenter notes for a slide.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' }, notes: { type: 'string' } }, required: ['slide_number', 'notes'], additionalProperties: false },
  }),
  T({
    name: 'update_slide_item',
    description: 'Update text, position, size (pt for text), color (#rrggbb), style (bold, italic, underline, strikethrough), horizontal/vertical alignment, line spacing, hyperlink, rotation angle or flip of an existing item; also the look of a shape, text box or picture: fill, gradient, transparency (fade), outline, shadow, glow, soft edges, reflection, picture brightness/contrast/recolour, or change it to another shape. For text inside a shape (inside_shape is set) color changes the text and the look properties change the shape around it.',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        item_index: { type: 'integer' },
        text: { type: 'string' },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
        size: { type: 'number', description: 'Font size in pt' },
        color: { type: 'string' },
        bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' }, strike: { type: 'boolean' },
        align: { type: 'string', enum: ['left', 'center', 'right', 'justify'] },
        valign: { type: 'string', enum: ['top', 'middle', 'bottom'], description: 'Vertical position of the text inside its box' },
        line_spacing: { type: 'number', description: 'Line spacing multiple, e.g. 1, 1.5, 2 (0 = default)' },
        link: { type: 'string', description: 'Web address or email opened when the item is clicked during the show; empty string removes it' },
        art: { type: 'string', enum: ['', 'outline', 'shadow', 'gradient', 'neon', 'block'], description: 'WordArt effect for a text box ("" removes it)' },
        rows: { type: 'array', items: { type: 'array', items: { type: 'string' } }, description: 'For a table item: replace all cells (array of rows)' },
        chart: { type: 'object', description: 'For a chart item: any of type (column|bar|line|pie), title, categories (string[]), series ([{name, values}])' },
        font: { type: 'string' },
        rotation: { type: 'number', description: 'Absolute clockwise rotation in degrees (0 = upright)' },
        flip_h: { type: 'boolean', description: 'Flip horizontally (text glyphs are never mirrored, like PowerPoint)' },
        flip_v: { type: 'boolean', description: 'Flip vertically (text turns upside down)' },
        shape: { type: 'string', enum: SHAPE_IDS.filter((x) => x !== 'line' && x !== 'arrow'), description: 'Change a shape into another shape, or crop a picture to a shape (pictures: straight-edged shapes, roundRect, ellipse, rect)' },
        fill: { type: 'string', description: 'Fill colour (#rrggbb) of a shape or the background of a text box; "none" removes it' },
        gradient_to: { type: 'string', description: 'End colour (#rrggbb) of a gradient fill that starts at the shape colour; "" removes the gradient' },
        gradient_angle: { type: 'number', description: '90 = left to right, 180 = top to bottom, default 135' },
        transparency: { type: 'number', description: 'Fade in percent: 0 = solid, 50 = half see-through, 100 = invisible. Works for shapes, pictures, lines and text' },
        stroke_color: { type: 'string', description: 'Outline colour (#rrggbb); "none" removes the outline' },
        stroke_width: { type: 'number', description: 'Outline width in px (canvas units)' },
        stroke_dash: { type: 'string', enum: ['solid', 'dashed', 'dotted'] },
        shadow: { type: 'string', enum: ['none', 'soft', 'strong', 'right', 'left', 'up', 'hard'] },
        glow: { type: 'string', description: 'Glow colour (#rrggbb) or "none"' },
        soft_edge: { type: 'number', description: 'Soft edge radius in px, 0 = off (shapes and pictures)' },
        reflection: { type: 'boolean' },
        brightness: { type: 'number', description: 'Picture brightness, -100 to 100 (0 = original)' },
        contrast: { type: 'number', description: 'Picture contrast, -100 to 100 (0 = original)' },
        recolor: { type: 'string', description: 'Picture recolour: "none", "grayscale", "black_white", "sepia", or a #rrggbb tint' },
      },
      required: ['slide_number', 'item_index'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'add_slide_text',
    description: 'Add a text box to a slide (canvas is 1280×720).',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        text: { type: 'string' },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
        size: { type: 'number', description: 'Font size in pt (default 28)' },
        color: { type: 'string' },
        bold: { type: 'boolean' }, italic: { type: 'boolean' },
        align: { type: 'string', enum: ['left', 'center', 'right'] },
      },
      required: ['slide_number', 'text'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'add_slide_shape',
    description: 'Add a shape to a slide: rectangle, ellipse, triangle, arrow, star, callout, line and more (Insert > Shapes).',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        shape: { type: 'string', enum: SHAPE_IDS },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
        color: { type: 'string' },
      },
      required: ['slide_number', 'shape'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'add_slide_table',
    description: 'Add a table to a slide (Insert > Table). rows is an array of rows, each an array of cell texts; the first row is the header unless has_header is false.',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        rows: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
        has_header: { type: 'boolean' },
        color: { type: 'string', description: 'Accent colour of the header row (#rrggbb)' },
        size: { type: 'number', description: 'Font size in pt (default 15)' },
      },
      required: ['slide_number', 'rows'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'add_slide_chart',
    description: 'Add a chart to a slide (Insert > Chart): column, bar (horizontal), line or pie. It is saved as a real, editable chart in the .pptx.',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        type: { type: 'string', enum: ['column', 'bar', 'line', 'pie'] },
        title: { type: 'string' },
        categories: { type: 'array', items: { type: 'string' }, description: 'Labels along the axis (or pie slices)' },
        series: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, values: { type: 'array', items: { type: 'number' } } }, required: ['name', 'values'] }, description: 'One entry per data series; a pie uses the first series only' },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
      },
      required: ['slide_number', 'type', 'categories', 'series'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'insert_slide_attachment_image',
    description: 'Insert an image the user attached in chat ([attachment N]) onto a slide.',
    input_schema: {
      type: 'object',
      properties: {
        slide_number: { type: 'integer' },
        attachment_id: { type: 'integer' },
        x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
      },
      required: ['slide_number', 'attachment_id'],
      additionalProperties: false,
    },
  }),
  T({
    name: 'delete_slide_item',
    description: 'Delete an item from a slide.',
    input_schema: { type: 'object', properties: { slide_number: { type: 'integer' }, item_index: { type: 'integer' } }, required: ['slide_number', 'item_index'], additionalProperties: false },
  }),
  T({
    name: 'replace_deck',
    description: 'Replace the whole presentation with a new multi-slide deck (use when building a full deck from scratch).',
    input_schema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        slides: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              bg: { type: 'string' },
              notes: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['text', 'rect', 'ellipse'] },
                    x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' },
                    text: { type: 'string' }, size: { type: 'number' }, color: { type: 'string' },
                    bold: { type: 'boolean' }, italic: { type: 'boolean' }, align: { type: 'string', enum: ['left', 'center', 'right'] },
                  },
                  required: ['type', 'x', 'y', 'w', 'h'],
                },
              },
            },
            required: ['items'],
          },
        },
      },
      required: ['slides'],
      additionalProperties: false,
    },
  }),
];

export const SLIDES_QUICK = [
  'Summarize the key points of this presentation',
  'Create a 5-slide presentation outline from the attached file',
  'Polish the wording and make all slides concise',
  'Write presenter notes for every slide',
  'Translate all slides into English',
];

export function slidesContext(api: SlidesAiApi | null) {
  if (!api) return '<presentation>(loading)</presentation>';
  return `<presentation>\n${JSON.stringify(api.getSummary())}\n</presentation>`;
}

export async function runSlidesTool(
  api: SlidesAiApi | null,
  name: string,
  input: Record<string, unknown>,
  getImageAtt: (id: number) => { data: string; media: string } | undefined,
): Promise<string> {
  if (!api) throw new Error('Presentation editor is not ready');
  switch (name) {
    case 'read_deck':
      return JSON.stringify(api.getSummary());
    case 'add_slide': {
      const n = api.addSlide(input as Parameters<SlidesAiApi['addSlide']>[0]);
      return `Added slide ${n}.`;
    }
    case 'delete_slide':
      api.deleteSlide(Number(input.slide_number));
      return 'Deleted slide.';
    case 'duplicate_slide': {
      const n = api.duplicateSlide(Number(input.slide_number));
      return `Duplicated slide as slide ${n}.`;
    }
    case 'move_slide':
      api.moveSlide(Number(input.from_slide), Number(input.to_slide));
      return 'Moved slide.';
    case 'set_slide_background':
      api.setSlideBackground(Number(input.slide_number), String(input.color), {
        gradient_to: typeof input.gradient_to === 'string' && input.gradient_to ? input.gradient_to : undefined,
        angle: typeof input.angle === 'number' ? input.angle : undefined,
        all_slides: input.all_slides === true,
      });
      return 'Updated background.';
    case 'set_deck_theme':
      api.setTheme(String(input.theme));
      return `Theme changed to ${String(input.theme)}.`;
    case 'set_slide_footer':
      api.setFooter(input as Parameters<SlidesAiApi['setFooter']>[0]);
      return 'Updated footer.';
    case 'arrange_slide_item': {
      const idx = api.arrangeItem(input as Parameters<SlidesAiApi['arrangeItem']>[0]);
      return `Arranged item; it is now item #${idx}.`;
    }
    case 'set_slide_notes':
      api.setSlideNotes(Number(input.slide_number), String(input.notes ?? ''));
      return 'Updated presenter notes.';
    case 'update_slide_item':
      api.updateItem(input as Parameters<SlidesAiApi['updateItem']>[0]);
      return 'Updated slide item.';
    case 'add_slide_text': {
      const idx = api.addText(input as Parameters<SlidesAiApi['addText']>[0]);
      return `Added text box #${idx}.`;
    }
    case 'add_slide_shape': {
      const idx = api.addShape(input as Parameters<SlidesAiApi['addShape']>[0]);
      return `Added shape #${idx}.`;
    }
    case 'add_slide_table': {
      const idx = api.addTable(input as Parameters<SlidesAiApi['addTable']>[0]);
      return `Added table #${idx}.`;
    }
    case 'add_slide_chart': {
      const idx = api.addChart(input as Parameters<SlidesAiApi['addChart']>[0]);
      return `Added chart #${idx}.`;
    }
    case 'insert_slide_attachment_image': {
      const att = getImageAtt(Number(input.attachment_id));
      if (!att) throw new Error('No image attachment with that id');
      const idx = await api.insertImage({
        slide_number: Number(input.slide_number),
        dataUrl: `data:${att.media};base64,${att.data}`,
        x: typeof input.x === 'number' ? input.x : undefined,
        y: typeof input.y === 'number' ? input.y : undefined,
        w: typeof input.w === 'number' ? input.w : undefined,
        h: typeof input.h === 'number' ? input.h : undefined,
      });
      return `Inserted image #${idx}.`;
    }
    case 'delete_slide_item':
      api.deleteItem(Number(input.slide_number), Number(input.item_index));
      return 'Deleted slide item.';
    case 'replace_deck':
      api.replaceDeck(input as Parameters<SlidesAiApi['replaceDeck']>[0]);
      return 'Replaced presentation.';
  }
  throw new Error(`Unknown slide tool ${name}`);
}
