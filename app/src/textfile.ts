// Tệp văn bản thuần. Phần giải mã nằm ở textDecode.ts (dùng được cả trong luồng phụ đọc bảng tính).
export { decodeText, isTextSheet } from './textDecode';

/** Văn bản thuần -> .docx (mỗi dòng một đoạn) để sửa trong GreenLight Văn bản */
export async function textToDocx(text: string): Promise<ArrayBuffer> {
  const { buildDocx } = await import('./docxWrite');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const json = { type: 'doc', content: lines.map((l) => ({ type: 'paragraph', ...(l ? { content: [{ type: 'text', text: l.replace(/\t/g, '    ') }] } : {}) })) };
  return buildDocx(json, { font: 'Times New Roman', size: 13, after: 0, line: 1.3 }, 642);
}
