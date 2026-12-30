// Mẫu văn bản hành chính ở trang Mới. Thể thức theo Phụ lục I, bố cục theo Phụ lục III Nghị định 30/2020/NĐ-CP (mẫu 1.2, 1.4, 1.5, 1.7 đến 1.10).
// Khổ giấy, lề, số trang, phông và giãn dòng lấy từ newDocx(), ở đây chỉ dựng phần thân. Chỗ cần điền là dấu "…"; chữ trong [ ] là gợi ý nội dung.
import JSZip from 'jszip';
import { newDocx } from './textfile';
import { docXml, type GovId } from './govContent';

/** Dựng tệp .docx của một mẫu */
export async function buildGovTemplate(id: GovId): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(await newDocx());
  const path = 'word/document.xml', doc = await zip.file(path)!.async('string');
  const out = doc.replace(/(<w:body>)[\s\S]*?(?=<w:sectPr\b)/, (_, body: string) => body + docXml(id));
  if (out === doc) throw new Error('template');
  zip.file(path, out);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}
