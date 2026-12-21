// Phân loại định dạng file và cách mở tương ứng.
export type AppKind = 'writer' | 'sheets' | 'slides' | 'pdf' | 'image' | 'archive';
export type Engine =
  | 'docx'        // docx-preview, chạy ngay trên máy
  | 'sheet'       // SheetJS: xlsx, xlsm, xlsb, xls (cũ), ods, csv
  | 'pptx'        // bộ đọc PPTX của GreenLight (app/slides)
  | 'pdf'         // pdf.js
  | 'image'       // trình xem & chỉnh sửa ảnh cơ bản
  | 'archive'     // giải nén & nén (.zip, .rar)
  | 'text'        // văn bản thuần .txt: đọc ngay trên máy
  | 'convert';    // định dạng cũ (.doc, .ppt, .rtf, .odt, .odp...) -> gửi máy chủ chuyển sang PDF

/** label: khóa tiếng Anh, hiển thị qua t() */
export interface FormatInfo { kind: AppKind; engine: Engine; label: string }

const MAP: Record<string, FormatInfo> = {
  docx: { kind: 'writer', engine: 'docx', label: 'Word Document' },
  docm: { kind: 'writer', engine: 'docx', label: 'Word Macro-Enabled Document' },
  dotx: { kind: 'writer', engine: 'docx', label: 'Word Template' },
  doc:  { kind: 'writer', engine: 'convert', label: 'Word 97-2003 Document' },
  dot:  { kind: 'writer', engine: 'convert', label: 'Word 97-2003 Template' },
  rtf:  { kind: 'writer', engine: 'convert', label: 'Rich Text Format' },
  odt:  { kind: 'writer', engine: 'convert', label: 'OpenDocument Text' },
  txt:  { kind: 'writer', engine: 'text', label: 'Plain Text' },
  log:  { kind: 'writer', engine: 'text', label: 'Plain Text' },
  md:   { kind: 'writer', engine: 'text', label: 'Plain Text' },

  xlsx: { kind: 'sheets', engine: 'sheet', label: 'Excel Workbook' },
  xlsm: { kind: 'sheets', engine: 'sheet', label: 'Excel Macro-Enabled Workbook' },
  xlsb: { kind: 'sheets', engine: 'sheet', label: 'Excel Binary Workbook' },
  xls:  { kind: 'sheets', engine: 'sheet', label: 'Excel 97-2003 Workbook' },
  xlt:  { kind: 'sheets', engine: 'sheet', label: 'Excel 97-2003 Template' },
  xltx: { kind: 'sheets', engine: 'sheet', label: 'Excel Template' },
  ods:  { kind: 'sheets', engine: 'sheet', label: 'OpenDocument Spreadsheet' },
  csv:  { kind: 'sheets', engine: 'sheet', label: 'CSV (Comma delimited)' },
  tsv:  { kind: 'sheets', engine: 'sheet', label: 'Text (Tab delimited)' },

  pptx: { kind: 'slides', engine: 'pptx', label: 'PowerPoint Presentation' },
  ppsx: { kind: 'slides', engine: 'pptx', label: 'PowerPoint Show' },
  potx: { kind: 'slides', engine: 'pptx', label: 'PowerPoint Template' },
  ppt:  { kind: 'slides', engine: 'convert', label: 'PowerPoint 97-2003 Presentation' },
  pps:  { kind: 'slides', engine: 'convert', label: 'PowerPoint 97-2003 Show' },
  odp:  { kind: 'slides', engine: 'convert', label: 'OpenDocument Presentation' },

  pdf:  { kind: 'pdf', engine: 'pdf', label: 'PDF Document' },

  png:  { kind: 'image', engine: 'image', label: 'PNG Image' },
  jpg:  { kind: 'image', engine: 'image', label: 'JPEG Image' },
  jpeg: { kind: 'image', engine: 'image', label: 'JPEG Image' },
  webp: { kind: 'image', engine: 'image', label: 'WebP Image' },
  gif:  { kind: 'image', engine: 'image', label: 'GIF Image' },
  bmp:  { kind: 'image', engine: 'image', label: 'BMP Image' },
  svg:  { kind: 'image', engine: 'image', label: 'SVG Image' },
  ico:  { kind: 'image', engine: 'image', label: 'ICO Image' },
  avif: { kind: 'image', engine: 'image', label: 'AVIF Image' },

  zip:  { kind: 'archive', engine: 'archive', label: 'ZIP Archive' },
  rar:  { kind: 'archive', engine: 'archive', label: 'RAR Archive' },
};

export const ACCEPT = Object.keys(MAP).map((e) => '.' + e).join(',');

export function extOf(name: string) {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function formatOf(name: string): FormatInfo | null {
  return MAP[extOf(name)] ?? null;
}

export const KIND_META: Record<AppKind, { name: string; color: string; letter: string }> = {
  // Tên mô tả chung (không dùng tên sản phẩm của hãng khác như Word/Excel/PowerPoint, Docs/Sheets/Slides, Writer/Calc/Impress)
  writer: { name: 'GreenLight Document',     color: '#2b6cb0', letter: 'W' },
  sheets: { name: 'GreenLight Spreadsheet',  color: '#1e7a3c', letter: 'E' },
  slides: { name: 'GreenLight Presentation', color: '#c2551f', letter: 'P' },
  pdf:    { name: 'GreenLight PDF',          color: '#b42318', letter: 'PDF' },
  image:  { name: 'GreenLight Image',        color: '#0d7a6f', letter: 'IMG' },
  archive:{ name: 'GreenLight Archive',      color: '#8a5314', letter: 'ZIP' },
};
