// Tệp văn bản thuần. Phần giải mã nằm ở textDecode.ts (dùng được cả trong luồng phụ đọc bảng tính).
export { decodeText, isTextSheet } from './textDecode';

/** Phông, cỡ chữ, giãn dòng của tài liệu mới (Nghị định 30/2020/NĐ-CP): Times New Roman 13, cách đoạn 6 pt, giãn 1,2 dòng */
export const NEW_DEFAULTS = { font: 'Times New Roman', size: 13, after: 6, line: 1.38 };
/** Đoạn đầu của tài liệu mới: canh đều hai lề, lùi đầu dòng 1,27 cm. Đoạn gõ tiếp theo Enter; ô bảng, đề mục, danh sách không bị lùi */
export const NEW_BODY = { type: 'doc', content: [{ type: 'paragraph', attrs: { textAlign: 'justify', textIndent: 48 } }] };

/** Tài liệu Văn bản mới, trống */
export async function newDocx(): Promise<ArrayBuffer> {
  const [{ buildDocx }, { applyLayout, NEW_LAYOUT }] = await Promise.all([import('./docxWrite'), import('./docxLayout')]);
  return applyLayout(await buildDocx(NEW_BODY, NEW_DEFAULTS, 604), NEW_LAYOUT);
}

/** Văn bản thuần -> .docx (mỗi dòng một đoạn) để sửa trong GreenLight Văn bản */
export async function textToDocx(text: string): Promise<ArrayBuffer> {
  const { buildDocx } = await import('./docxWrite');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const json = { type: 'doc', content: lines.map((l) => ({ type: 'paragraph', ...(l ? { content: [{ type: 'text', text: l.replace(/\t/g, '    ') }] } : {}) })) };
  return buildDocx(json, { font: 'Times New Roman', size: 13, after: 0, line: 1.3 }, 642);
}
