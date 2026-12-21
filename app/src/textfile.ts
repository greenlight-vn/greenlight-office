// Đọc tệp văn bản thuần (.txt, .csv, .tsv): tự nhận UTF-8 / UTF-16 / bảng mã Windows tiếng Việt (1258).
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, ''); }
  catch { return new TextDecoder('windows-1258').decode(b); }
}
export const isTextSheet = (name: string) => /\.(csv|tsv|tab)$/i.test(name);

/** Văn bản thuần -> .docx (mỗi dòng một đoạn) để sửa trong GreenLight Văn bản */
export async function textToDocx(text: string): Promise<ArrayBuffer> {
  const { buildDocx } = await import('./docxWrite');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const json = { type: 'doc', content: lines.map((l) => ({ type: 'paragraph', ...(l ? { content: [{ type: 'text', text: l.replace(/\t/g, '    ') }] } : {}) })) };
  return buildDocx(json, { font: 'Times New Roman', size: 13, after: 0, line: 1.3 }, 642);
}
