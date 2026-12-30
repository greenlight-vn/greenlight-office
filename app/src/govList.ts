// Danh sách mẫu văn bản hành chính ở trang Mới (nội dung nạp khi bấm: govTemplates.ts, govContent.ts)
import type { GovId } from './govContent';

export interface GovTemplate { id: GovId; label: string; title: string; hint: string }
export const GOV_TEMPLATES: GovTemplate[] = [
  { id: 'cong-van', label: 'Official Letter', title: 'CÔNG VĂN', hint: 'Official letter sent to another organization (form 1.5)' },
  { id: 'quyet-dinh', label: 'Decision', title: 'QUYẾT ĐỊNH', hint: 'Decision with its legal grounds and articles (form 1.2)' },
  { id: 'to-trinh', label: 'Proposal to Superiors', title: 'TỜ TRÌNH', hint: 'Proposal asking a higher level for approval (form 1.4)' },
  { id: 'thong-bao', label: 'Announcement', title: 'THÔNG BÁO', hint: 'Announcement to units and individuals (form 1.4)' },
  { id: 'bao-cao', label: 'Report', title: 'BÁO CÁO', hint: 'Report on results, limits and next tasks (form 1.4)' },
  { id: 'ke-hoach', label: 'Plan', title: 'KẾ HOẠCH', hint: 'Plan with an assignment table (form 1.4)' },
  { id: 'bien-ban', label: 'Meeting Minutes', title: 'BIÊN BẢN', hint: 'Minutes of a meeting or conference (form 1.9)' },
  { id: 'giay-moi', label: 'Invitation Letter', title: 'GIẤY MỜI', hint: 'Invitation to a meeting or conference (form 1.7)' },
  { id: 'giay-gioi-thieu', label: 'Letter of Introduction', title: 'GIẤY GIỚI THIỆU', hint: 'Introduces a person sent to work with another organization (form 1.8)' },
  { id: 'giay-nghi-phep', label: 'Leave Permit', title: 'GIẤY NGHỈ PHÉP', hint: 'Leave permit issued to a staff member (form 1.10)' },
];
