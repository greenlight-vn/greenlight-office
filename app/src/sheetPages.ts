// Cầu nối thiết lập trang của bảng tính đang mở (lề, khổ giấy, vùng in, ngắt trang…) cho công cụ AI.
// SheetEditor đăng ký theo đối tượng FUniver; không nhập giá trị nào của Univer để AiPanel (dùng ở mọi phân hệ) không phải tải Univer.
import type { PageSetup } from './xlsxExtras';

export type SheetPages = { get(sheetId: string): PageSetup; set(sheetId: string, v: PageSetup): void };
const registry = new WeakMap<object, SheetPages>();
export const registerSheetPages = (api: object, pages: SheetPages) => { registry.set(api, pages); };
export const sheetPagesOf = (api: object | null | undefined) => (api ? registry.get(api) : undefined);
