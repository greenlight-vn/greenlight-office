// Danh mục mô hình Claude dùng chung cho trang quản trị (admin/AdminApp.tsx) và Tùy chọn > Trợ lý AI (AiPanel.tsx).
// Mỗi mục cùng dạng với Models API của Anthropic; máy chủ GreenLight trả về bản đã lược bớt (server/converter/ai.mjs).
// Danh sách không còn ghi cứng: nút "Cập nhật model mới nhất" lấy danh sách hiện có, phần dưới đây chỉ là danh mục có sẵn lúc cài.
import { t, dateLocale } from './i18n';

type Support = { supported?: boolean } | null;
export interface ClaudeModel {
  id: string;
  display_name?: string | null;
  /** Dòng mô hình: sonnet, opus, haiku, fable… (null: không thuộc dòng nào) */
  line?: string | null;
  /** active | deprecated (sắp ngừng) | unlisted (đang chọn trên máy chủ GreenLight nhưng Anthropic không còn liệt kê) */
  lifecycle?: string | null;
  retires_at?: string | null;
  max_tokens?: number | null;
  /** Mảng rỗng: mô hình không nhận tham số `fallbacks`. null hoặc không có: không rõ */
  allowed_fallback_models?: string[] | null;
  capabilities?: { effort?: { supported?: boolean; low?: Support; medium?: Support; high?: Support; xhigh?: Support; max?: Support } | null } | null;
}

const builtin = (id: string, display_name: string, line: string, fallbacks: string[]): ClaudeModel => ({ id, display_name, line, lifecycle: 'active', allowed_fallback_models: fallbacks });
/** Danh mục có sẵn (mới nhất trước), giống máy chủ */
export const BUILTIN_CLAUDE: ClaudeModel[] = [
  builtin('claude-sonnet-5-6', 'Claude Sonnet 5.6', 'sonnet', ['claude-sonnet-5-5', 'claude-sonnet-5']),
  builtin('claude-opus-5-6', 'Claude Opus 5.6', 'opus', ['claude-opus-5-5', 'claude-opus-5', 'claude-opus-4-8']),
  builtin('claude-haiku-5-5', 'Claude Haiku 5.5', 'haiku', []),
  builtin('claude-sonnet-5-5', 'Claude Sonnet 5.5', 'sonnet', ['claude-sonnet-5']),
  builtin('claude-opus-5-5', 'Claude Opus 5.5', 'opus', ['claude-opus-5', 'claude-opus-4-8']),
];
// Chỉ dùng khi danh mục không cho biết: các mô hình có "chuyển dự phòng" theo tài liệu Anthropic
const FALLBACK_KNOWN = new Set(['claude-fable-5-2', 'claude-mythos-5-2', 'claude-fable-5-1', 'claude-mythos-5-1', 'claude-fable-5',
  'claude-opus-5-6', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5']);
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** claude-sonnet-5-6 -> Claude Sonnet 5.6 (khi không có tên hiển thị từ Anthropic) */
export function prettyModel(id: string): string {
  const parts = id.replace(/^claude-/i, '').split('-').filter(Boolean);
  if (parts.length > 1 && /^\d{8}$/.test(parts[parts.length - 1])) parts.pop();
  const out: string[] = [];
  for (const p of parts) {
    if (/^\d+$/.test(p) && out.length && /^[\d.]+$/.test(out[out.length - 1])) out[out.length - 1] += `.${p}`;
    else out.push(/^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1));
  }
  return `Claude ${out.join(' ')}`.trim();
}
export const modelLabel = (m: ClaudeModel) => m.display_name || prettyModel(m.id);
/** Tên hiển thị của một mã mô hình, tra trong danh sách đã biết */
export const modelNameOf = (id: string | undefined, list: ClaudeModel[]) => (id ? modelLabel(list.find((m) => m.id === id) ?? { id }) : '');

/** Giữ lại những trường cần dùng của một mục Models API (để lưu trên máy); null nếu không hợp lệ hoặc mô hình đã ngừng hẳn */
export function trimClaude(m: unknown): ClaudeModel | null {
  const x = m as (ClaudeModel & { type?: string }) | null;
  if (!x || typeof x.id !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,99}$/i.test(x.id) || (x.type != null && x.type !== 'model') || x.lifecycle === 'retired') return null;
  const str = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 80) : null);
  const eff = x.capabilities?.effort;
  return {
    id: x.id, display_name: str(x.display_name) ?? prettyModel(x.id), line: str(x.line), lifecycle: str(x.lifecycle) ?? 'active', retires_at: str(x.retires_at),
    max_tokens: typeof x.max_tokens === 'number' && x.max_tokens > 0 ? x.max_tokens : null,
    allowed_fallback_models: Array.isArray(x.allowed_fallback_models) ? x.allowed_fallback_models.filter((s) => typeof s === 'string') : null,
    capabilities: eff && typeof eff === 'object' ? { effort: { supported: !!eff.supported, medium: eff.medium ? { supported: !!eff.medium.supported } : null } } : null,
  };
}
export function trimClaudeList(list: unknown): ClaudeModel[] {
  const seen = new Set<string>(), out: ClaudeModel[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const m = trimClaude(raw);
    if (m && !seen.has(m.id)) { seen.add(m.id); out.push(m); }
  }
  return out;
}

const LINE_ORDER = ['sonnet', 'opus', 'haiku', 'fable', 'mythos'];
/** Chia danh sách (mới nhất trước) thành hai nhóm cho ô chọn: mô hình mới nhất của từng dòng, và các mô hình còn lại.
    `current` (mô hình đang chọn) luôn có mặt, kể cả khi danh sách không còn nó. */
export function groupModels(list: ClaudeModel[], current?: string): { newest: ClaudeModel[]; other: ClaudeModel[] } {
  const seen = new Set<string>(), newest: ClaudeModel[] = [], other: ClaudeModel[] = [];
  for (const m of list) {
    if (m.line && (m.lifecycle ?? 'active') === 'active' && !seen.has(m.line)) { seen.add(m.line); newest.push(m); } else other.push(m);
  }
  if (current && !list.some((m) => m.id === current)) other.push({ id: current });
  const rank = (m: ClaudeModel) => { const i = LINE_ORDER.indexOf(m.line ?? ''); return i < 0 ? LINE_ORDER.length : i; };
  newest.sort((a, b) => rank(a) - rank(b));
  return { newest, other };
}
/** Gợi ý ngắn cạnh mô hình mới nhất của từng dòng (chi phí so với Sonnet) */
export function modelHint(line?: string | null): string {
  return line === 'sonnet' ? t('recommended') : line === 'opus' ? t('higher quality, ~2× cost') : line === 'haiku' ? t('fastest, cheapest') : line === 'fable' ? t('most capable, ~4× cost') : '';
}
export const retireDate = (m: ClaudeModel) => (m.retires_at && !Number.isNaN(Date.parse(m.retires_at)) ? new Date(m.retires_at).toLocaleDateString(dateLocale) : '');
/** Chữ của một dòng trong ô chọn mô hình */
export function modelOption(m: ClaudeModel, newest: boolean): string {
  const hint = newest ? modelHint(m.line) : '';
  const end = m.lifecycle === 'deprecated' ? (retireDate(m) ? t('retires {d}', { d: retireDate(m) }) : t('being retired')) : m.lifecycle === 'unlisted' ? t('no longer listed') : '';
  return [modelLabel(m), hint, end].filter(Boolean).join(' — ');
}
/** "A, B, C và 4 model khác" */
export function nameList(names: string[], max = 4): string {
  return names.length > max ? `${names.slice(0, max).join(', ')} ${t('and {n} more', { n: names.length - max })}` : names.join(', ');
}

/** Tham số mà mô hình nhận, để yêu cầu không bị Anthropic từ chối (mô hình cũ không có mức suy nghĩ, chuyển dự phòng, 64000 token).
    viaServer: gửi qua máy chủ GreenLight. Mô hình mà app chưa biết thì cứ gửi `fallbacks`, máy chủ tự bỏ nếu mô hình không nhận. */
export function modelTuning(id: string, list: ClaudeModel[], viaServer = false): { fallbacks: boolean; effort: boolean; maxTokens: number } {
  const m = list.find((x) => x.id === id);
  const fb = m?.allowed_fallback_models, eff = m?.capabilities?.effort;
  return {
    fallbacks: Array.isArray(fb) ? fb.length > 0 : (viaServer && !m) || FALLBACK_KNOWN.has(id),
    effort: !eff || (!!eff.supported && eff.medium?.supported !== false),
    maxTokens: Math.min(64000, m?.max_tokens || 64000),
  };
}
