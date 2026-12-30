// Nội dung các mẫu văn bản hành chính, dạng WordprocessingML (xem govTemplates.ts). Đơn vị: twip (1 cm = 567), cỡ chữ: pt.
export type GovId = 'cong-van' | 'quyet-dinh' | 'to-trinh' | 'thong-bao' | 'bao-cao' | 'ke-hoach' | 'bien-ban' | 'giay-moi' | 'giay-gioi-thieu' | 'giay-nghi-phep';

type Jc = 'left' | 'center' | 'both';
interface PO { jc?: Jc; first?: number; left?: number; right?: number; before?: number; after?: number; line?: number; keep?: boolean }

const W = 9071; // bề ngang vùng chữ: A4 trừ lề 3 + 2 cm
const L = 3855, R = W - L; // cột tên cơ quan (6,8 cm), cột Quốc hiệu (9,2 cm)
const D = '……………………';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Một đoạn chữ. style: b đậm, i nghiêng; size: cỡ chữ (mặc định 13 của tài liệu) */
const r = (text: string, style = '', size = 0) => {
  const p = (style.includes('b') ? '<w:b/><w:bCs/>' : '') + (style.includes('i') ? '<w:i/><w:iCs/>' : '') + (size ? `<w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/>` : '');
  return `<w:r>${p ? `<w:rPr>${p}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
};
const p = (runs: string, o: PO = {}) => {
  const sp = [o.before != null && `w:before="${o.before * 20}"`, o.after != null && `w:after="${o.after * 20}"`, o.line != null && `w:line="${o.line}" w:lineRule="auto"`].filter(Boolean).join(' ');
  const ind = [o.left && `w:left="${o.left}"`, o.right && `w:right="${o.right}"`, o.first && `w:firstLine="${o.first}"`].filter(Boolean).join(' ');
  return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${sp ? `<w:spacing ${sp}/>` : ''}${ind ? `<w:ind ${ind}/>` : ''}${o.jc && o.jc !== 'left' ? `<w:jc w:val="${o.jc}"/>` : ''}</w:pPr>${runs}</w:p>`;
};
/** Đoạn trong ô bảng: dòng đơn, không cách đoạn */
const c = (runs: string, o: PO = {}) => p(runs, { jc: 'center', after: 0, line: 240, ...o });
/** Đường kẻ ngang nét liền dài `len`, canh giữa vùng rộng `width` */
const rule = (width: number, len: number, after = 0) => {
  const side = Math.round((width - len) / 2);
  return `<w:p><w:pPr><w:pBdr><w:top w:val="single" w:sz="6" w:space="0" w:color="000000"/></w:pBdr><w:spacing w:before="40" w:after="${after * 20}" w:line="60" w:lineRule="exact"/><w:ind w:left="${side}" w:right="${side}"/><w:rPr><w:sz w:val="4"/><w:szCs w:val="4"/></w:rPr></w:pPr></w:p>`;
};
/** Bảng không viền dùng để dàn hai cột */
const grid = (cols: number[], rows: string[][]) => `<w:tbl><w:tblPr><w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0"/></w:tblPr>`
  + `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`
  + rows.map((cells) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.map((x, i) => `<w:tc><w:tcPr><w:tcW w:w="${cols[i]}" w:type="dxa"/></w:tcPr>${x}</w:tc>`).join('')}</w:tr>`).join('') + '</w:tbl>';

/** Tên cơ quan, Quốc hiệu, Tiêu ngữ; số ký hiệu và địa danh, ngày tháng cùng một dòng */
const head = (sign: string, extra = '', date = true) => grid([L, R], [
  [c(r('TÊN CƠ QUAN CHỦ QUẢN', '', 12)) + c(r('TÊN CƠ QUAN, TỔ CHỨC', 'b', 12)) + rule(L, 1250, 4),
    c(r('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'b', 12)) + c(r('Độc lập - Tự do - Hạnh phúc', 'b')) + rule(R, 3180, 4)],
  [c(r(`Số: …/${sign}`)) + extra, c(date ? r('…, ngày … tháng … năm …', 'i') : '')],
]);
const title = (name: string, sub: string) => p(r(name, 'b', 14), { jc: 'center', before: 18, after: 0, line: 240, keep: true })
  + (sub ? p(r(sub, 'b'), { jc: 'center', after: 0, line: 240, keep: true }) : '') + rule(W, 1980, 12);
/** Đoạn nội dung: canh đều, lùi đầu dòng 1,27 cm */
const t = (s: string, style = '') => p(r(s, style), { jc: 'both', first: 720 });
/** Đoạn có phần đầu in đậm, ví dụ "Điều 1. " */
const bt = (b: string, s: string) => p(r(b, 'b') + r(s), { jc: 'both', first: 720 });
const h = (s: string) => p(r(s, 'b'), { jc: 'both', first: 720, keep: true });
const to = p(r(`Kính gửi: ${D}${D}`), { jc: 'center', before: 12, after: 12 });

const gap = Array.from({ length: 4 }, () => c('')).join('');
const receivers = (list: string[]) => c(r('Nơi nhận:', 'bi', 12), { jc: 'left' }) + list.map((s) => c(r(s, '', 11), { jc: 'left' })).join('');
const signer = c(r('QUYỀN HẠN, CHỨC VỤ CỦA NGƯỜI KÝ', 'b')) + gap + c(r('Họ và tên', 'b'));
const space = p('', { after: 0, line: 240 });
const end = p('', { after: 0, line: 240 }); // Word bắt buộc có một đoạn sau bảng cuối; để cỡ chữ thường vì người dùng có thể gõ tiếp ở đây
const foot = (list: string[]) => space + grid([L, R], [[receivers(list), signer]]) + end;
const AS_ABOVE = ['- Như trên;', '- …;', '- Lưu: VT, ….'];

/** Bảng có viền; hàng đầu là tiêu đề, lặp lại khi sang trang */
const table = (cols: number[], header: string[], rows: string[][]) => {
  const side = (e: string) => `<w:${e} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`;
  const row = (cells: string[], top: boolean) => `<w:tr><w:trPr><w:cantSplit/>${top ? '<w:tblHeader/>' : ''}</w:trPr>${cells.map((x, i) => `<w:tc><w:tcPr><w:tcW w:w="${cols[i]}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${c(r(x, top ? 'b' : '', 12), { before: 3, after: 3, jc: top || i !== 1 ? 'center' : 'left' })}</w:tc>`).join('')}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="${W}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="85" w:type="dxa"/><w:right w:w="85" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="04A0"/></w:tblPr>`
    + `<w:tblGrid>${cols.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>${row(header, true)}${rows.map((x) => row(x, false)).join('')}</w:tbl>`;
};

const BODY: Record<GovId, () => string> = {
  'cong-van': () => head('…-…', c(r('V/v …………………………', '', 12), { before: 6 })) + to
    + t('[Nêu lý do, căn cứ hoặc tóm tắt văn bản, sự việc cần giải quyết]')
    + t('[Trình bày nội dung chính: ý kiến, đề nghị, trả lời hoặc hướng dẫn]')
    + t('[Nêu yêu cầu, thời hạn thực hiện, người liên hệ]')
    + t('Trân trọng./.') + foot(AS_ABOVE),
  'quyet-dinh': () => head('QĐ-…') + title('QUYẾT ĐỊNH', `Về việc ${D}`)
    + p(r('CHỨC VỤ CỦA NGƯỜI ĐỨNG ĐẦU CƠ QUAN, TỔ CHỨC', 'b'), { jc: 'center', after: 12 })
    + t(`Căn cứ ${D} [văn bản quy định chức năng, nhiệm vụ, quyền hạn của cơ quan, tổ chức];`, 'i') + t(`Căn cứ ${D} [văn bản làm cơ sở để ban hành quyết định];`, 'i') + t(`Theo đề nghị của ${D}.`, 'i')
    + p(r('QUYẾT ĐỊNH:', 'b'), { jc: 'center', before: 12, after: 12, keep: true })
    + bt('Điều 1. ', '[Nội dung quyết định]') + bt('Điều 2. ', 'Quyết định này có hiệu lực kể từ ngày … tháng … năm ….') + bt('Điều 3. ', `${D} [các đơn vị, cá nhân có liên quan] chịu trách nhiệm thi hành Quyết định này./.`)
    + foot(['- Như Điều 3;', '- …;', '- Lưu: VT, ….']),
  'to-trinh': () => head('TTr-…') + title('TỜ TRÌNH', `Về việc ${D}`) + to
    + t(`Căn cứ ${D}, [tên cơ quan, đơn vị trình] kính trình ${D} xem xét, quyết định các nội dung sau:`)
    + h('1. Sự cần thiết') + t('[Nêu thực trạng, lý do và cơ sở pháp lý của đề xuất]')
    + h('2. Nội dung đề xuất') + t('[Trình bày phương án, phạm vi, đối tượng áp dụng]')
    + h('3. Kinh phí và thời gian thực hiện') + t('[Nêu dự toán, nguồn kinh phí, tiến độ]')
    + h('4. Kiến nghị') + t(`Kính đề nghị ${D} xem xét, quyết định./.`) + foot(AS_ABOVE),
  'thong-bao': () => head('TB-…') + title('THÔNG BÁO', `Về việc ${D}`)
    + t(`Căn cứ ${D}, [tên cơ quan, tổ chức] thông báo như sau:`)
    + t('1. [Nội dung thông báo]') + t('2. [Thời gian, địa điểm, đối tượng áp dụng]') + t('3. [Yêu cầu đối với đơn vị, cá nhân; đầu mối liên hệ]')
    + t(`Đề nghị ${D} biết và thực hiện./.`) + foot(['- …;', '- …;', '- Lưu: VT, ….']),
  'bao-cao': () => head('BC-…') + title('BÁO CÁO', `Về ${D}`) + to
    + t(`Thực hiện ${D}, [tên cơ quan, đơn vị] báo cáo kết quả như sau:`)
    + h('I. KẾT QUẢ THỰC HIỆN') + t('1. [Tình hình chung]') + t('2. [Kết quả cụ thể, số liệu]')
    + h('II. TỒN TẠI, HẠN CHẾ VÀ NGUYÊN NHÂN') + t('1. [Tồn tại, hạn chế]') + t('2. [Nguyên nhân]')
    + h('III. NHIỆM VỤ, GIẢI PHÁP THỜI GIAN TỚI') + t('[Nêu nhiệm vụ trọng tâm và giải pháp]')
    + h('IV. ĐỀ XUẤT, KIẾN NGHỊ') + t('[Nêu đề xuất, kiến nghị (nếu có)]')
    + t(`Trên đây là báo cáo về ${D}./.`) + foot(AS_ABOVE),
  'ke-hoach': () => head('KH-…') + title('KẾ HOẠCH', D)
    + t(`Căn cứ ${D}, [tên cơ quan, tổ chức] ban hành Kế hoạch ${D} như sau:`)
    + h('I. MỤC ĐÍCH, YÊU CẦU') + t('1. Mục đích: [nêu mục đích]') + t('2. Yêu cầu: [nêu yêu cầu]')
    + h('II. NỘI DUNG VÀ PHÂN CÔNG THỰC HIỆN')
    + table([680, 3391, 1800, 1700, 1500], ['STT', 'Nội dung công việc', 'Đơn vị chủ trì', 'Đơn vị phối hợp', 'Thời hạn'], ['1', '2', '3'].map((n) => [n, '…', '…', '…', '…']))
    + p(r('III. KINH PHÍ THỰC HIỆN', 'b'), { jc: 'both', first: 720, before: 12, keep: true }) + t('[Nêu dự toán và nguồn kinh phí]')
    + h('IV. TỔ CHỨC THỰC HIỆN') + t('1. [Trách nhiệm của từng đơn vị, cá nhân]') + t('2. [Chế độ báo cáo, đơn vị đầu mối theo dõi]')
    + t(`Trong quá trình thực hiện, nếu có vướng mắc, các đơn vị phản ánh về ${D} để được xem xét, giải quyết./.`) + foot(['- …;', '- …;', '- Lưu: VT, ….']),
  'bien-ban': () => head('BB-…', '', false) + title('BIÊN BẢN', `[Tên cuộc họp, hội nghị, hội thảo]`)
    + t('Thời gian bắt đầu: … giờ …, ngày … tháng … năm …') + t(`Địa điểm: ${D}${D}`) + t(`Thành phần tham dự: ${D}${D}`) + t(`Chủ trì (chủ tọa): ${D}${D}`) + t(`Thư ký (người ghi biên bản): ${D}${D}`)
    + h('Nội dung:') + t('1. [Nội dung chủ trì nêu, báo cáo trình bày tại cuộc họp]') + t('2. [Ý kiến phát biểu của người tham dự]') + t('3. [Kết luận của chủ trì; việc cần làm, người thực hiện, thời hạn]')
    + t('Cuộc họp kết thúc vào … giờ …, ngày … tháng … năm …./.')
    + space + grid([L, R], [[c(r('THƯ KÝ', 'b')) + gap + c(r('Họ và tên', 'b')), c(r('CHỦ TỌA', 'b')) + gap + c(r('Họ và tên', 'b'))]])
    + space + receivers(['- …;', '- Lưu: VT, Hồ sơ.']),
  'giay-moi': () => head('GM-…') + title('GIẤY MỜI', D)
    + t(`[Tên cơ quan, tổ chức] trân trọng kính mời: ${D}`) + t(`Tới dự: ${D}${D}`) + t(`Chủ trì: ${D}${D}`) + t('Thời gian: … giờ …, ngày … tháng … năm …') + t(`Địa điểm: ${D}${D}`)
    + t('[Các vấn đề cần lưu ý: tài liệu, trang phục, xác nhận tham dự, người liên hệ]./.') + foot(['- Như trên;', '- …;', '- Lưu: VT, ….']),
  'giay-gioi-thieu': () => head('GGT-…') + title('GIẤY GIỚI THIỆU', '')
    + t('[Tên cơ quan, tổ chức] trân trọng giới thiệu:') + t(`Ông (bà): ${D}${D}`) + t(`Chức vụ: ${D}${D}`) + t(`Được cử đến: ${D}${D}`) + t(`Về việc: ${D}${D}`)
    + t('Đề nghị Quý cơ quan tạo điều kiện để ông (bà) có tên ở trên hoàn thành nhiệm vụ.') + t('Giấy này có giá trị đến hết ngày … tháng … năm …./.') + foot(['- Như trên;', '- Lưu: VT.']),
  'giay-nghi-phep': () => head('GNP-…') + title('GIẤY NGHỈ PHÉP', '')
    + t(`Xét Đơn đề nghị nghỉ phép ngày … tháng … năm … của ông (bà) ${D}, [tên cơ quan, tổ chức] cấp cho:`) + t(`Ông (bà): ${D}${D}`) + t(`Chức vụ: ${D}${D}`)
    + t(`Được nghỉ phép trong thời gian … ngày, kể từ ngày … tháng … năm … đến hết ngày … tháng … năm … tại ${D}.`)
    + t(`Số ngày nghỉ phép nêu trên được tính vào thời gian ${D}./.`)
    + space + grid([L, R], [[receivers(['- …;', '- Lưu: VT, ….']), signer]])
    + space + grid([5100, W - 5100], [[c(r('Xác nhận của cơ quan (tổ chức) hoặc chính quyền địa phương nơi nghỉ phép (nếu cần)', 'b')) + c(r('(Chữ ký, dấu)', 'i')) + gap + c(r('Họ và tên', 'b')), c('')]]) + end,
};

/** Phần thân (các khối nằm trước sectPr) của một mẫu */
export const docXml = (id: GovId) => BODY[id]();
