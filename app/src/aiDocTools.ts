// Công cụ AI thao tác trên nội dung CÓ SẴN của Văn bản mở bằng lõi ONLYOFFICE: định dạng chữ / đoạn theo nội dung tìm được,
// sửa bảng, sửa hình ảnh. Phần thực thi nằm ở onlyoffice/gl/shim.js (hàm glCommand, chạy bằng callCommand của trình soạn
// với API Document Builder: Api.GetDocument().Search(...) trả về vùng chữ kể cả khi chữ bị chia thành nhiều run).
import type Anthropic from '@anthropic-ai/sdk';

type Oo = (op: string, args?: Record<string, unknown>) => Promise<unknown>;
type Props = Record<string, unknown>;

const COLOR = '#RRGGBB';
const TEXT_PROPS: Props = {
  bold: { type: 'boolean' }, italic: { type: 'boolean' }, underline: { type: 'boolean' }, strikeout: { type: 'boolean' },
  color: { type: 'string', description: `Font color, ${COLOR}` },
  font_size: { type: 'number', description: 'Points, e.g. 13' },
  font_family: { type: 'string', description: 'Font name, e.g. Times New Roman' },
};
const FIND: Props = {
  find: { type: 'string', description: 'Text to look for (may span several words; it is found even when Word stores it in many small pieces, as in files converted from PDF). Omit to use the text the user has selected.' },
  match_case: { type: 'boolean', description: 'Default false' },
  occurrence: { type: 'integer', description: 'Only the N-th match (1 = first). Omit for every match.' },
};
const CELLS: Props = {
  table: { type: 'integer', description: 'Table number in document order, starting at 1 (see get_tables)' },
  row: { type: 'integer', description: 'First row, starting at 1' }, column: { type: 'integer', description: 'First column, starting at 1' },
  row2: { type: 'integer', description: 'Last row (default = row)' }, column2: { type: 'integer', description: 'Last column (default = column)' },
};

const T = (x: Anthropic.Beta.BetaTool): Anthropic.Beta.BetaTool => ({ ...x, eager_input_streaming: true });
export const OO_MORE_TOOLS: Anthropic.Beta.BetaTool[] = [
  T({ name: 'format_text', description: 'Format text that is ALREADY in the document without retyping it: finds the text (or uses the selection) and sets highlight, bold, italic, underline, strikeout, color, size or font on exactly those characters. Use this to highlight / color / bold words or phrases. Only the properties you give change. Returns how many matches were formatted.', input_schema: { type: 'object', properties: {
    ...FIND,
    highlight: { type: 'string', description: `Highlight (marker) color: yellow, green, cyan, magenta, blue, red, lightGray, darkYellow... or ${COLOR}; "none" removes the highlight` },
    ...TEXT_PROPS,
  }, additionalProperties: false } }),
  T({ name: 'format_paragraphs', description: 'Format whole paragraphs: the paragraphs that contain the text found (or the selected ones, or all with all=true). Sets alignment, line spacing, space before/after, indents, or a paragraph style such as "Heading 1", "Title", "Normal". Only the properties you give change.', input_schema: { type: 'object', properties: {
    ...FIND,
    all: { type: 'boolean', description: 'true = every paragraph of the document' },
    align: { type: 'string', enum: ['left', 'center', 'right', 'justify'] },
    line_spacing: { type: 'number', description: 'Multiple of single spacing, e.g. 1, 1.15, 1.5, 2' },
    space_before: { type: 'number', description: 'Points' }, space_after: { type: 'number', description: 'Points' },
    indent_first_line: { type: 'number', description: 'cm, e.g. 1.27' }, indent_left: { type: 'number', description: 'cm' },
    style: { type: 'string', description: 'Paragraph style name' },
  }, additionalProperties: false } }),
  T({ name: 'get_tables', description: 'List the tables of the document as JSON: number, rows, columns and the text of each cell. Call it before edit_table / format_table to get the table number and the row / column positions.', input_schema: { type: 'object', properties: {}, additionalProperties: false } }),
  T({ name: 'edit_table', description: 'Change the structure or the cell texts of an existing table, keeping its formatting. Actions: insert_rows (count rows after row, or before it with before=true; default: after the last row), delete_rows (count rows starting at row), insert_columns / delete_columns (same with column), set_cells (write values starting at row, column; null leaves a cell unchanged), merge_cells (row, column to row2, column2), delete_table.', input_schema: { type: 'object', properties: {
    ...CELLS,
    action: { type: 'string', enum: ['insert_rows', 'delete_rows', 'insert_columns', 'delete_columns', 'set_cells', 'merge_cells', 'delete_table'] },
    count: { type: 'integer', description: 'How many rows / columns (default 1)' },
    before: { type: 'boolean', description: 'Insert before the given row / column instead of after it' },
    values: { type: 'array', items: { type: 'array', items: { type: ['string', 'number', 'null'] } }, description: 'For set_cells: rows of cell texts' },
  }, required: ['action'], additionalProperties: false } }),
  T({ name: 'format_table', description: 'Format the cells of an existing table: the whole table, or only rows row..row2 and columns column..column2. Sets cell background, text format, alignment, borders, column width, row height. Only the properties you give change.', input_schema: { type: 'object', properties: {
    ...CELLS,
    background: { type: 'string', description: `Cell fill, ${COLOR}; "none" removes it` },
    ...TEXT_PROPS,
    align: { type: 'string', enum: ['left', 'center', 'right', 'justify'], description: 'Text alignment inside the cells' },
    vertical_align: { type: 'string', enum: ['top', 'center', 'bottom'] },
    border: { type: 'object', description: 'Border on every side of each cell in the range', properties: { style: { type: 'string', enum: ['single', 'double', 'dotted', 'dashed', 'none'] }, size: { type: 'number', description: 'Points (default 0.5)' }, color: { type: 'string', description: COLOR } }, required: ['style'], additionalProperties: false },
    column_width_mm: { type: 'number', description: 'Width of the columns in the range, mm' },
    row_height_mm: { type: 'number', description: 'Minimum height of the rows in the range, mm' },
    table_align: { type: 'string', enum: ['left', 'center', 'right'], description: 'Position of the whole table on the page (only without a row / column range)' },
  }, additionalProperties: false } }),
  T({ name: 'get_images', description: 'List the pictures (and shapes / charts) of the document as JSON: number, type, size in px, and the text of the paragraph that holds it (or of the paragraph before). Call it before edit_image.', input_schema: { type: 'object', properties: {}, additionalProperties: false } }),
  T({ name: 'edit_image', description: 'Change an existing picture: size, text wrapping, alignment, position, rotation, flip, or delete it. Give width_px or height_px alone to keep the aspect ratio. wrap works like Word Layout Options: inline (in line with text), square / tight / through (text flows around the picture), topAndBottom, behind, inFront. align moves a floating picture to the left / center / right of the text column when wrap is given and is not inline; otherwise it aligns the paragraph that holds the (inline) picture. x_mm / y_mm place a floating picture from the left of the text column and the top of its paragraph.', input_schema: { type: 'object', properties: {
    image: { type: 'integer', description: 'Picture number from get_images, starting at 1' },
    width_px: { type: 'number' }, height_px: { type: 'number' },
    wrap: { type: 'string', enum: ['inline', 'square', 'tight', 'through', 'topAndBottom', 'behind', 'inFront'] },
    align: { type: 'string', enum: ['left', 'center', 'right'] },
    x_mm: { type: 'number' }, y_mm: { type: 'number' },
    rotation: { type: 'number', description: 'Degrees clockwise' },
    flip_horizontal: { type: 'boolean' }, flip_vertical: { type: 'boolean' },
    delete: { type: 'boolean', description: 'true removes the picture' },
  }, required: ['image'], additionalProperties: false } }),
];
const NAMES = new Set(OO_MORE_TOOLS.map((x) => x.name));
export const isOoMoreTool = (name: string) => NAMES.has(name);
/** Công cụ chỉ đọc: không hiện dòng "đã sửa" trong khung chat */
export const OO_READ_TOOLS = new Set(['get_tables', 'get_images']);

const JC: Record<string, string> = { left: 'left', center: 'center', right: 'right', justify: 'both' };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const textArgs = (i: Record<string, unknown>) => ({
  bold: i.bold, italic: i.italic, underline: i.underline, strikeout: i.strikeout, color: i.color,
  fontSize: num(i.font_size), fontFamily: typeof i.font_family === 'string' ? i.font_family : undefined,
});
const findArgs = (i: Record<string, unknown>) => ({ find: typeof i.find === 'string' ? i.find : '', matchCase: i.match_case === true, occurrence: num(i.occurrence) });
const cellArgs = (i: Record<string, unknown>) => ({ table: num(i.table), row: num(i.row), column: num(i.column), row2: num(i.row2), column2: num(i.column2) });
const hasAny = (o: Record<string, unknown>, skip: string[]) => Object.entries(o).some(([k, v]) => !skip.includes(k) && v !== undefined && v !== null && v !== '');

export async function runOoMoreTool(oo: Oo, name: string, input: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'format_text': {
      const args = { ...findArgs(input), ...textArgs(input), highlight: input.highlight };
      if (!hasAny(args, ['find', 'matchCase', 'occurrence'])) throw new Error('Give at least one of: highlight, bold, italic, underline, strikeout, color, font_size, font_family');
      const r = (await oo('formatText', args)) as { count: number; sample: string[] };
      if (!r.count) return `No matches found for "${args.find}". Check the exact spelling in <document> (try match_case false or a shorter text).`;
      return `Formatted ${r.count} match(es)${args.find ? '' : ' (the selection)'}: ${r.sample.map((x) => `"${x}"`).join(', ')}${r.count > r.sample.length ? ', …' : ''}`;
    }
    case 'format_paragraphs': {
      const args = {
        ...findArgs(input), all: input.all === true, align: typeof input.align === 'string' ? JC[input.align] : undefined,
        lineSpacing: num(input.line_spacing), spaceBefore: num(input.space_before), spaceAfter: num(input.space_after),
        indentFirstLine: num(input.indent_first_line), indentLeft: num(input.indent_left), style: typeof input.style === 'string' ? input.style : undefined,
      };
      if (!hasAny(args, ['find', 'matchCase', 'occurrence', 'all']) ) throw new Error('Give at least one of: align, line_spacing, space_before, space_after, indent_first_line, indent_left, style');
      const r = (await oo('formatParagraphs', args)) as { count: number };
      return r.count ? `Formatted ${r.count} paragraph(s).` : `No matches found for "${args.find}".`;
    }
    case 'get_tables': return JSON.stringify(await oo('tables'));
    case 'edit_table':
      return `ok. Table now: ${JSON.stringify(await oo('tableEdit', { ...cellArgs(input), action: input.action, count: num(input.count), before: input.before === true, values: input.values }))}`;
    case 'format_table': {
      const args = {
        ...cellArgs(input), ...textArgs(input), background: input.background, border: input.border,
        align: typeof input.align === 'string' ? JC[input.align] : undefined, verticalAlign: input.vertical_align,
        width: num(input.column_width_mm), rowHeight: num(input.row_height_mm), tableAlign: input.table_align,
      };
      if (!hasAny(args, ['table', 'row', 'column', 'row2', 'column2'])) throw new Error('Give at least one formatting property');
      const r = (await oo('tableFormat', args)) as { cells: number };
      return `Formatted ${r.cells} cell(s).`;
    }
    case 'get_images': return JSON.stringify(await oo('images'));
    case 'edit_image':
      return `ok. ${JSON.stringify(await oo('imageEdit', {
        image: num(input.image), width: num(input.width_px), height: num(input.height_px), wrap: input.wrap, align: input.align,
        x: num(input.x_mm), y: num(input.y_mm), rotation: num(input.rotation), flipH: input.flip_horizontal, flipV: input.flip_vertical, remove: input.delete === true,
      }))}`;
  }
  throw new Error(`Unknown tool ${name}`);
}
