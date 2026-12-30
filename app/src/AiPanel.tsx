// Trợ lý AI cạnh trang soạn thảo: kéo thả ảnh / file để AI phân tích và sửa trực tiếp tài liệu đang mở.
// Gọi Claude (Anthropic): mặc định qua máy chủ GreenLight bằng khóa chung của công ty (hạn mức token theo máy);
// nếu người dùng nhập khóa riêng ở Tệp > Tùy chọn thì gọi thẳng bằng khóa đó. Ở đó cũng chọn được GPT (OpenAI) hoặc
// Gemini (Google) bằng khóa riêng (aiProviders.ts). Văn bản mở bằng lõi ONLYOFFICE: công cụ chạy qua cầu nối `oo` (gl/shim.js).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SHEET_SYSTEM, SHEET_TOOLS, SHEET_QUICK, sheetContext, runSheetTool } from './aiSheet';
import { IMAGE_SYSTEM, IMAGE_TOOLS, IMAGE_QUICK, imageContext, runImageTool, type ImageAiApi } from './aiImage';
import { SLIDES_SYSTEM, SLIDES_TOOLS, SLIDES_QUICK, slidesContext, runSlidesTool, type SlidesAiApi } from './aiSlides';
import { SHEET_MORE_TOOLS, isSheetMoreTool, runSheetMoreTool } from './aiSheetMore';
import { SHEET_EDIT_TOOLS, isSheetEditTool, runSheetEditTool } from './aiSheetEdit';
import { OO_MORE_TOOLS, OO_READ_TOOLS, isOoMoreTool, runOoMoreTool } from './aiDocTools';
import { GUIDE_SYSTEM_NOTE, GUIDE_TOOL, runGuideTool } from './aiGuides';
import type { FUniver } from '@univerjs/presets';
import Anthropic from '@anthropic-ai/sdk';
import type { Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import { setImageWrap, type Wrap } from './imgWrap';
import { t } from './i18n';
import type { PageLayout, HFImg, Align } from './docxLayout';
import { getServer } from './converter';
import { PLATFORM, CURRENT_VERSION } from './update';
import { UsageBars, QuotaMeter, fmtTok } from './usageChart';
import { condenseHistory } from './aiHistory';
import { BUILTIN_CLAUDE, FALLBACK_BETA, modelLabel, modelNameOf, modelTuning, nameList, trimClaudeList, type ClaudeModel } from './aiModels';
import { ClaudeOptions } from './aiModelOptions';
import { PROVIDERS, providerLabel, createSession, testKey, listModels, GOOGLE_KEY_PAGE, clipboardGeminiKey, findGeminiKey, geminiCandidates, AiError, type Provider, type ChatSession, type UserPart, type ModelInfo, type KeyTest } from './aiProviders';

/* ---------------- Cấu hình ---------------- */
/** Mã mô hình Claude. Không còn là danh sách ghi cứng: lấy từ danh mục (aiModels.ts), cập nhật bằng nút "Cập nhật model mới nhất". */
export type AiModel = string;
/** Ba tên mô hình mà máy chủ GreenLight trước 1.4.45 nhận trong yêu cầu (xem chỗ gửi yêu cầu) */
const OLD_SERVER_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
/** Danh sách mô hình Claude lấy ở lần cập nhật gần nhất (lưu trên máy này); chưa cập nhật lần nào thì là danh mục có sẵn */
const CLAUDE_KEY = 'gl.ai.claudeModels';
let claudeCache: ClaudeModel[] | null = null;
function claudeModels(): ClaudeModel[] {
  if (claudeCache) return claudeCache;
  let list: ClaudeModel[] = [];
  try { list = trimClaudeList((JSON.parse(localStorage.getItem(CLAUDE_KEY) || 'null') as { models?: unknown } | null)?.models); } catch { /* dữ liệu hỏng: dùng danh mục có sẵn */ }
  return (claudeCache = list.length ? list : BUILTIN_CLAUDE);
}
function cacheClaudeModels(models: ClaudeModel[]) {
  claudeCache = models;
  try { localStorage.setItem(CLAUDE_KEY, JSON.stringify({ at: new Date().toISOString(), models })); } catch { /* chế độ riêng tư: chỉ giữ trong phiên này */ }
}
// Cửa sổ khác của app vừa cập nhật danh sách
window.addEventListener('storage', (e) => { if (e.key === CLAUDE_KEY) claudeCache = null; });
/** provider: nhà cung cấp đang dùng. key/model: Claude (bỏ trống key = dùng token công ty tặng). Khóa của GPT và Gemini lưu riêng. */
export type AiConfig = { provider: Provider; key: string; model: AiModel; openaiKey: string; openaiModel: string; geminiKey: string; geminiModel: string };
const CFG_KEY = 'gl.ai';
// Mặc định khi chưa chọn gì: Gemini bằng tài khoản Google của người dùng (token công ty tặng vẫn chọn được bằng một lần bấm)
const CFG_DEFAULT: AiConfig = { provider: 'gemini', key: '', model: 'claude-opus-5-5', openaiKey: '', openaiModel: '', geminiKey: '', geminiModel: '' };
export function getAiConfig(): AiConfig {
  try {
    const c = { ...CFG_DEFAULT, ...JSON.parse(localStorage.getItem(CFG_KEY) || '{}') } as AiConfig;
    if (!PROVIDERS.some((x) => x.id === c.provider)) c.provider = 'gemini';
    return c;
  } catch { return { ...CFG_DEFAULT }; }
}
/** Khóa và mẫu của nhà cung cấp ngoài Claude đang được chọn (null = đang dùng Claude) */
const otherOf = (c: AiConfig) => c.provider === 'openai' ? { provider: 'openai' as const, key: c.openaiKey, model: c.openaiModel }
  : c.provider === 'gemini' ? { provider: 'gemini' as const, key: c.geminiKey, model: c.geminiModel } : null;
export function setAiConfig(c: AiConfig) { localStorage.setItem(CFG_KEY, JSON.stringify(c)); }

/* ---------------- Hạn mức token công ty tặng (qua máy chủ GreenLight) ---------------- */
/** Mã máy ngẫu nhiên (không chứa thông tin cá nhân) để máy chủ đếm token theo từng máy */
import { deviceId } from './device';
export { deviceId };
export type AiStatus = { model?: string; /** Tên hiển thị của mô hình quản trị viên chọn (máy chủ từ 1.4.45) */ modelName?: string; enabled: boolean; grant: number; dailyGrant?: number; dailyUsed?: number; dailyLeft?: number; dailyResetAt?: string | null; used: number; remaining: number; total: number; input: number; output: number; requests: number; blocked: boolean; resetAt: string | null; daily: { day: string; tokens: number }[] };
export async function fetchAiStatus(): Promise<AiStatus | null> {
  try {
    const r = await fetch(`${getServer()}/api/ai/status`, { headers: { 'x-api-key': deviceId() }, cache: 'no-store' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}
export function useAiStatus() {
  const [s, setS] = useState<AiStatus | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const f = () => fetchAiStatus().then((x) => { if (alive) setS(x); });
    f(); window.addEventListener('gl-ai-usage', f); window.addEventListener('focus', f);
    return () => { alive = false; window.removeEventListener('gl-ai-usage', f); window.removeEventListener('focus', f); };
  }, []);
  return s;
}
const companyOk = (s: AiStatus | null | undefined) => !!s && s.enabled && !s.blocked && s.remaining > 0;
function makeClient(c: AiConfig, opts: { maxRetries?: number } = {}) {
  return c.key
    ? new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true, ...opts })
    : new Anthropic({ apiKey: deviceId(), baseURL: `${getServer()}/api/ai`, dangerouslyAllowBrowser: true, defaultHeaders: { 'x-gl-client': `${PLATFORM} ${CURRENT_VERSION}` }, ...opts });
}
/** Token dùng bằng khóa riêng: chỉ đếm trên máy này để người dùng tự theo dõi */
const OWN_KEY = 'gl.ai.own';
type OwnUsage = { total: number; daily: Record<string, number> };
export function getOwnUsage(): OwnUsage { try { return { total: 0, daily: {}, ...JSON.parse(localStorage.getItem(OWN_KEY) || '{}') }; } catch { return { total: 0, daily: {} }; } }
function addOwnUsage(u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) {
  const n = (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  if (!n) return;
  const o = getOwnUsage(), k = new Date().toISOString().slice(0, 10);
  o.total += n; o.daily[k] = (o.daily[k] || 0) + n;
  for (const d of Object.keys(o.daily).sort().slice(0, -90)) delete o.daily[d];
  localStorage.setItem(OWN_KEY, JSON.stringify(o));
}
const last30 = (daily: Record<string, number>) => Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10); return { day: d, tokens: daily[d] || 0 }; });

/** Kiểm tra khóa API: gọi thử 1 yêu cầu rất nhỏ nhưng cùng kiểu với yêu cầu thật của khung AI (trả lời dạng dòng chảy, có công cụ,
    bộ nhớ đệm, tham số theo mô hình). Mô hình vừa chọn mà không nhận kiểu yêu cầu này thì biết ngay ở đây, trước khi lưu. */
export async function testAiKey(c: AiConfig): Promise<string | null> {
  try {
    const client = makeClient(c, { maxRetries: 0 });
    const tune = modelTuning(c.model, claudeModels(), !c.key);
    await client.beta.messages.stream({
      model: c.model, max_tokens: 16, system: 'Reply with the single word OK.', messages: [{ role: 'user', content: 'ping' }],
      tools: [{ name: 'noop', description: 'Test tool. Never call it.', input_schema: { type: 'object', properties: {}, additionalProperties: false }, eager_input_streaming: true }],
      cache_control: { type: 'ephemeral' },
      ...(tune.effort ? { output_config: { effort: 'medium' as const } } : {}),
      ...(tune.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    }).finalMessage();
    return null;
  } catch (e) { return errText(e); }
}
/** Danh sách mô hình Claude hiện có, mới nhất trước. Có khóa riêng: hỏi thẳng Anthropic bằng khóa đó.
    Không có khóa: hỏi máy chủ GreenLight (danh mục của khóa công ty, cùng dạng với Models API). */
async function listClaudeModels(c: AiConfig): Promise<ClaudeModel[]> {
  const client = makeClient(c, { maxRetries: 0 });
  const read = async (beta: boolean) => {
    const out: unknown[] = [];
    for await (const m of client.beta.models.list({ limit: 1000, ...(beta ? { betas: [FALLBACK_BETA] } : {}) }, { timeout: 20_000 })) out.push(m);
    return trimClaudeList(out);
  };
  // Kèm bản beta thì mỗi mô hình có thêm danh sách chuyển dự phòng; Anthropic không nhận bản beta thì lấy danh sách thường
  let list: ClaudeModel[];
  try { list = await read(true); } catch (e) { if (!(e instanceof Anthropic.BadRequestError)) throw e; list = await read(false); }
  if (!list.length) throw new Error(t('No models were returned.'));
  return list;
}
// Thông báo từ máy chủ GreenLight (hạn mức công ty)
const SERVER_MSG = [
  'The company AI token quota for this computer is used up. Enter your own API key in Options.',
  'The company AI service is turned off. Enter your own API key in Options.',
  'This computer is not allowed to use the company AI service.',
  'The company AI key on the server is invalid or not allowed. Please tell your administrator.',
  'Cannot reach the AI service from the GreenLight server.',
];
function errText(e: unknown) {
  if (e instanceof Anthropic.APIError) {
    const m = (e.error as { error?: { message?: string } } | undefined)?.error?.message;
    if (m && SERVER_MSG.includes(m)) return t(m);
  }
  if (e instanceof Anthropic.AuthenticationError) return t('Invalid API key.');
  if (e instanceof Anthropic.PermissionDeniedError) return t('This API key is not allowed to use this model.');
  if (e instanceof Anthropic.RateLimitError) return t('Too many requests or out of credit. Try again later.');
  if (e instanceof Anthropic.BadRequestError) return `${t('Request error')}: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return t('Cannot reach the AI service. Check the internet connection.');
  if (e instanceof Anthropic.APIError) return `${t('AI service error')} ${e.status ?? ''}: ${e.message}`;
  return (e as Error).message;
}

/* ---------------- Tệp đính kèm ---------------- */
type Att = { id: number; name: string; kind: 'image' | 'pdf' | 'text'; data: string; media?: string; thumb?: string };
const IMG_OK = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const readAs = (f: File, how: 'url' | 'buf' | 'text') => new Promise<string | ArrayBuffer>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result!);
  r.onerror = () => rej(r.error);
  if (how === 'url') r.readAsDataURL(f); else if (how === 'buf') r.readAsArrayBuffer(f); else r.readAsText(f);
});
/** Ảnh: đưa về PNG/JPEG và thu nhỏ cạnh dài tối đa 1568px (đủ cho AI, giảm dung lượng) */
async function normImage(url: string, type: string): Promise<{ data: string; media: string }> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const s = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
  if (s === 1 && IMG_OK.includes(type)) return { data: url.split(',')[1], media: type };
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const media = type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  return { data: c.toDataURL(media, 0.9).split(',')[1], media };
}
let attSeq = 0;
async function toAttachment(f: File): Promise<Att> {
  const name = f.name || 'clipboard.png';
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const id = ++attSeq;
  if (f.type.startsWith('image/')) {
    const url = (await readAs(f, 'url')) as string;
    const n = await normImage(url, f.type);
    return { id, name, kind: 'image', ...n, thumb: `data:${n.media};base64,${n.data}` };
  }
  if (f.type === 'application/pdf' || ext === 'pdf') {
    const url = (await readAs(f, 'url')) as string;
    return { id, name, kind: 'pdf', data: url.split(',')[1], media: 'application/pdf' };
  }
  if (['docx', 'docm', 'dotx'].includes(ext)) {
    const { docxToHtml } = await import('./docxRead');
    const r = await docxToHtml((await readAs(f, 'buf')) as ArrayBuffer, 600);
    return { id, name, kind: 'text', data: stripImages(r.html).html };
  }
  if (['xlsx', 'xlsm', 'xls', 'xlsb', 'ods', 'csv'].includes(ext)) {
    const { sheetText } = await import('./sheetParse');
    return { id, name, kind: 'text', data: await sheetText((await readAs(f, 'buf')) as ArrayBuffer, name) };
  }
  if (f.type.startsWith('text/') || ['txt', 'md', 'json', 'xml', 'html', 'htm', 'log'].includes(ext)) {
    return { id, name, kind: 'text', data: (await readAs(f, 'text')) as string };
  }
  throw new Error(t('"{name}" is not supported. Use images, PDF, Word, Excel or text files.', { name }));
}

/* ---------------- Tài liệu <-> HTML gửi cho AI ---------------- */
/** Thay ảnh base64 trong HTML bằng "img:N" để không gửi dữ liệu ảnh nặng; giữ bảng tra để khôi phục */
function stripImages(html: string, map = new Map<string, string>()) {
  const out = html.replace(/src="(data:[^"]+)"/g, (_m, src: string) => {
    let k = [...map.entries()].find(([, v]) => v === src)?.[0];
    if (!k) { k = `img:${map.size + 1}`; map.set(k, src); }
    return `src="${k}"`;
  });
  return { html: out, map };
}
const restoreImages = (html: string, map: Map<string, string>) => html.replace(/src="(img:\d+)"/g, (m, k: string) => (map.has(k) ? `src="${map.get(k)}"` : m));

/* ---------------- Công cụ AI dùng để sửa tài liệu ---------------- */
const HTML_DESC = 'HTML using only: p, h1-h3, strong, em, u, s, sub, sup, mark, span style="color|font-size|font-family", ul, ol, li, blockquote, table/tbody/tr/th/td (colspan/rowspan), img, br, a. Use style="text-align:center|right|justify" on p/h for alignment. Keep src="img:N" for existing images, keep the data-wrap / data-side / data-ox / data-oy / data-dist attributes of img (floating picture layout; change them with set_image_layout) and keep <div data-textframe ...> blocks (floating text boxes from Word) with all their attributes.';
const TOOL_DEFS: Anthropic.Beta.BetaTool[] = [
  { name: 'read_document', description: 'Return the current document as HTML (call again after edits to see the latest state).', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'replace_document', description: `Replace the whole document. Use only when most of the document changes. ${HTML_DESC}`, input_schema: { type: 'object', properties: { html: { type: 'string' } }, required: ['html'], additionalProperties: false } },
  { name: 'insert_content', description: `Insert content at the cursor, the start or the end of the document. ${HTML_DESC}`, input_schema: { type: 'object', properties: { html: { type: 'string' }, position: { type: 'string', enum: ['cursor', 'start', 'end'] } }, required: ['html', 'position'], additionalProperties: false } },
  { name: 'replace_selection', description: `Replace the text the user has selected (or insert at the cursor if nothing is selected). ${HTML_DESC}`, input_schema: { type: 'object', properties: { html: { type: 'string' } }, required: ['html'], additionalProperties: false } },
  { name: 'find_and_replace', description: 'Replace every occurrence of plain text inside paragraphs (formatting of the surrounding text is kept). Returns the number of replacements.', input_schema: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' }, match_case: { type: 'boolean' } }, required: ['find', 'replace'], additionalProperties: false } },
  { name: 'insert_attachment_image', description: 'Insert an image the user attached in this chat into the document.', input_schema: { type: 'object', properties: { attachment_id: { type: 'integer', description: 'The id shown as [attachment N]' }, position: { type: 'string', enum: ['cursor', 'start', 'end'] }, width_px: { type: 'integer', description: 'Display width in px (page text width is about 600)' } }, required: ['attachment_id', 'position'], additionalProperties: false } },
];
const WRAP_ENUM = ['inline', 'square', 'tight', 'through', 'topBottom', 'behind', 'front'];
TOOL_DEFS.push(
  { name: 'get_page_setup', description: 'Return the page setup as JSON: paper, orientation, margins (cm), header and footer (text, alignment, logo picture with its size/alignment/wrap/position), page numbers. The header/footer are NOT part of <document>; use this to see them.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'set_header_footer', description: 'Change the header or footer shown on every page: its text and alignment, and its picture (logo). image_wrap works like Word Layout Options: inline = picture on its own line above the text, square/tight/through = text beside the picture, topBottom = own line, behind/front = picture placed freely at image_x/image_y px from the top-left of the header area (does not push text). To put a logo on the left with the header text on the same line use image_wrap "square" with image_align "left" (or "behind" with image_x 0). Only the fields you give are changed.', input_schema: { type: 'object', properties: {
    part: { type: 'string', enum: ['header', 'footer'] }, text: { type: 'string', description: 'Use \n for several lines' }, text_align: { type: 'string', enum: ['left', 'center', 'right'] },
    image_align: { type: 'string', enum: ['left', 'center', 'right'] }, image_wrap: { type: 'string', enum: WRAP_ENUM }, image_x: { type: 'number' }, image_y: { type: 'number' }, image_width: { type: 'number', description: 'px, height keeps the aspect ratio' },
    image_attachment_id: { type: 'integer', description: 'Set the picture from an image the user attached' }, remove_image: { type: 'boolean' },
    distance_cm: { type: 'number', description: 'Distance from the paper edge' } }, required: ['part'], additionalProperties: false } },
  { name: 'set_page_setup', description: 'Change paper size, orientation, margins (cm) or page numbering. Only the fields you give are changed.', input_schema: { type: 'object', properties: {
    paper: { type: 'string', enum: ['A4', 'A5', 'Letter'] }, landscape: { type: 'boolean' },
    margin_top: { type: 'number' }, margin_bottom: { type: 'number' }, margin_left: { type: 'number' }, margin_right: { type: 'number' },
    page_numbers: { type: 'string', enum: ['none', 'header', 'footer'] }, page_number_align: { type: 'string', enum: ['left', 'center', 'right'] }, page_number_format: { type: 'string', enum: ['n', 'trang', 'n/N', 'trang/N'] }, page_number_skip_first: { type: 'boolean', description: 'true = no number on the first page' } }, additionalProperties: false } },
  { name: 'set_image_layout', description: 'Change a picture in the document body (count img tags in document order, starting at 1). wrap = Word Layout Options: inline (in line with text), square/tight/through (text wraps around the picture), topBottom (text only above and below; pictures at the same height stand side by side), behind/front (no wrapping). Every wrap except inline makes the picture float at a position measured like Word: side aligns it to the left/center/right of the text column, or x = px from the left edge of the text column (table cell) and y = px from the top of the paragraph that holds the picture. In <document> these are the img attributes data-wrap, data-side, data-ox, data-oy. A floating picture that does not fit in the rest of the page moves to the next page. width in px (height keeps the aspect ratio).', input_schema: { type: 'object', properties: {
    image_index: { type: 'integer' }, wrap: { type: 'string', enum: WRAP_ENUM }, side: { type: 'string', enum: ['left', 'center', 'right'] }, x: { type: 'number', description: 'px from the left edge of the text column; overrides side' }, y: { type: 'number', description: 'px from the top of the paragraph holding the picture' }, width: { type: 'number' } }, required: ['image_index'], additionalProperties: false } },
);
export interface PageApi { get: () => PageLayout; set: (fn: (l: PageLayout) => PageLayout) => void; contentPx: number }
const describeImg = (i?: HFImg) => i && { width: i.w, height: i.h, align: i.align, wrap: i.wrap ?? 'inline', ...(i.wrap === 'behind' || i.wrap === 'front' ? { x: i.x ?? 0, y: i.y ?? 0 } : {}) };
export function pageSummary(l: PageLayout) {
  return JSON.stringify({ paper: l.paper, landscape: l.landscape, margins_cm: l.margin,
    header: { text: l.header.text, align: l.header.align, image: describeImg(l.header.img) ?? null },
    footer: { text: l.footer.text, align: l.footer.align, image: describeImg(l.footer.img) ?? null },
    page_numbers: l.pageNum });
}
export function runPageTool(page: PageApi, name: string, input: Record<string, unknown>, atts: Map<number, Att>): Promise<string> | string {
  const al = (v: unknown) => (v === 'left' || v === 'right' || v === 'center' ? v as Align : undefined);
  if (name === 'get_page_setup') return pageSummary(page.get());
  if (name === 'set_page_setup') {
    page.set((l) => {
      if (input.paper) l.paper = input.paper as PageLayout['paper'];
      if (typeof input.landscape === 'boolean') l.landscape = input.landscape;
      for (const k of ['top', 'bottom', 'left', 'right'] as const) { const v = Number(input[`margin_${k}`]); if (v > 0) l.margin[k] = v; }
      if (input.page_numbers) l.pageNum.pos = input.page_numbers as PageLayout['pageNum']['pos'];
      if (al(input.page_number_align)) l.pageNum.align = al(input.page_number_align)!;
      if (typeof input.page_number_skip_first === 'boolean') l.pageNum.skipFirst = input.page_number_skip_first;
      if (input.page_number_format) l.pageNum.fmt = input.page_number_format as PageLayout['pageNum']['fmt'];
      return l;
    });
    return 'ok';
  }
  // set_header_footer
  const k = input.part === 'footer' ? 'footer' : 'header';
  const apply = (img?: HFImg) => {
    page.set((l) => {
      const p = l[k];
      if (typeof input.text === 'string') p.text = input.text;
      if (al(input.text_align)) p.align = al(input.text_align)!;
      if (typeof input.distance_cm === 'number') p.dist = input.distance_cm;
      if (input.remove_image) delete p.img;
      if (img) p.img = img;
      const im = p.img;
      if (im) {
        if (al(input.image_align)) im.align = al(input.image_align)!;
        const w0 = Number(input.image_width);
        if (w0 > 0) { im.h = Math.round((im.h * w0) / im.w); im.w = Math.round(w0); }
        if (input.image_wrap) {
          const w = input.image_wrap as HFImg['wrap'];
          if ((w === 'behind' || w === 'front') && im.wrap !== 'behind' && im.wrap !== 'front' && input.image_x == null) {
            im.x = im.align === 'right' ? page.contentPx - im.w : im.align === 'center' ? Math.round((page.contentPx - im.w) / 2) : 0; im.y = 0;
          }
          im.wrap = w;
        }
        if (typeof input.image_x === 'number') im.x = Math.round(input.image_x);
        if (typeof input.image_y === 'number') im.y = Math.round(input.image_y);
      }
      return l;
    });
    return `ok. Now: ${pageSummary(page.get())}`;
  };
  if (input.image_attachment_id != null) {
    const a = atts.get(Number(input.image_attachment_id));
    if (!a || a.kind !== 'image') throw new Error('No image attachment with that id');
    const src = `data:${a.media};base64,${a.data}`;
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => { const w = Math.min(page.contentPx, im.naturalWidth, 200); res(apply({ src, w, h: Math.round((w * im.naturalHeight) / im.naturalWidth), align: 'left' })); };
      im.onerror = () => rej(new Error('Cannot read the image'));
      im.src = src;
    });
  }
  return apply();
}
const PAGE_TOOLS = new Set(['get_page_setup', 'set_header_footer', 'set_page_setup']);
const TOOLS: Anthropic.Beta.BetaTool[] = TOOL_DEFS.map((x) => ({ ...x, eager_input_streaming: true }));

/* ---------------- Văn bản mở bằng lõi ONLYOFFICE ---------------- */
/** Gửi một lệnh vào khung trình soạn ONLYOFFICE (onlyoffice/gl/shim.js: read, insert, insertAfter, replaceSelection, replaceAll, findReplace, pageGet, pageSet; các lệnh định dạng / bảng / hình ở aiDocTools.ts) */
export type OoAiApi = (op: string, args?: Record<string, unknown>) => Promise<unknown>;
const OO_HTML = 'Plain HTML: p, h1-h6, b/strong, i/em, u, s, sub, sup, span style="color|background|font-size|font-family", ul, ol, li, table/tr/th/td (colspan/rowspan), img, br, a. Use style="text-align:center|right|justify" on p/h for alignment. Keep src="img:N" for pictures that are already in the document.';
const OO_TOOL_DEFS: Anthropic.Beta.BetaTool[] = [
  { name: 'read_document', description: 'Return the current document body as HTML (call again after edits to see the latest state).', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'insert_content', description: `Insert content at the cursor, the start or the end of the document. ${OO_HTML}`, input_schema: { type: 'object', properties: { html: { type: 'string' }, position: { type: 'string', enum: ['cursor', 'start', 'end'] } }, required: ['html', 'position'], additionalProperties: false } },
  { name: 'replace_selection', description: `Replace the text the user has selected (or insert at the cursor if nothing is selected). ${OO_HTML}`, input_schema: { type: 'object', properties: { html: { type: 'string' } }, required: ['html'], additionalProperties: false } },
  { name: 'find_and_replace', description: 'Replace every occurrence of plain text (the formatting of the surrounding text is kept). The text to find must lie inside one paragraph. Returns the number of replacements. Best tool for small corrections.', input_schema: { type: 'object', properties: { find: { type: 'string' }, replace: { type: 'string' }, match_case: { type: 'boolean' } }, required: ['find', 'replace'], additionalProperties: false } },
  { name: 'replace_document', description: `Replace the whole document body. The document is rebuilt from your HTML, so fine layout of the original Word file (floating pictures, text boxes, special spacing) is lost: use it only when the user asks to rewrite or restructure most of the document, otherwise prefer find_and_replace / replace_selection / insert_content. ${OO_HTML}`, input_schema: { type: 'object', properties: { html: { type: 'string' } }, required: ['html'], additionalProperties: false } },
  { name: 'insert_attachment_image', description: 'Insert an image the user attached in this chat into the document.', input_schema: { type: 'object', properties: { attachment_id: { type: 'integer', description: 'The id shown as [attachment N]' }, position: { type: 'string', enum: ['cursor', 'start', 'end'] }, after_text: { type: 'string', description: 'Instead of position: put the image in a new paragraph right after the paragraph that contains this text' }, width_px: { type: 'integer', description: 'Display width in px (page text width is about 600)' } }, required: ['attachment_id'], additionalProperties: false } },
  { name: 'get_page_setup', description: 'Return paper size, orientation and margins (cm) as JSON.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'set_page_setup', description: 'Change paper size, orientation or margins (cm). Only the fields you give are changed.', input_schema: { type: 'object', properties: {
    paper: { type: 'string', enum: ['A4', 'A5', 'A3', 'Letter', 'Legal'] }, landscape: { type: 'boolean' },
    margin_top: { type: 'number' }, margin_bottom: { type: 'number' }, margin_left: { type: 'number' }, margin_right: { type: 'number' } }, additionalProperties: false } },
];
const OO_TOOLS: Anthropic.Beta.BetaTool[] = [...OO_TOOL_DEFS.map((x) => ({ ...x, eager_input_streaming: true })), ...OO_MORE_TOOLS];
const OO_SYSTEM = `You are the AI assistant built into GreenLight Document, a word processor (the document is shown with the ONLYOFFICE engine, which keeps the layout of Word files). The user is editing a document; its current body HTML is given with each message inside <document>, any selected text inside <selection>, and the page setup inside <page_setup>.
- Answer in the user's language (usually Vietnamese).
- When the user asks to write, edit, format, translate, summarize into the document, fill in, or insert something, change the document with the tools - do not paste the result into the chat instead. Prefer the smallest edit (find_and_replace, replace_selection, insert_content). Use replace_document only when most of the document must be rewritten, because it rebuilds the document from HTML and drops the fine layout of the original file.
- To change how EXISTING content looks, never retype it and never put HTML tags into find_and_replace (its replacement is plain text). Use format_text to highlight / color / bold / underline / resize words or phrases found by their text (works even when the text is split into many small runs, as in files converted from PDF), and format_paragraphs for alignment, spacing, indents and styles.
- Existing tables: get_tables, then edit_table (add / delete rows and columns, cell texts, merge, delete) and format_table (fill, borders, text format, alignment, widths). Existing pictures: get_images, then edit_image (size, wrapping, alignment, position, rotation, delete). Use HTML (insert_content) only to create a NEW table.
- Keep the user's existing content and formatting unless asked to change it. Never invent facts, numbers or names; ask when information is missing.
- You can change the body content and the page setup (paper, orientation, margins with set_page_setup). Headers, footers and page numbers are edited by the user in the editor itself (double-click the header area; Insert tab): explain the steps instead of pretending to change them.
- Files and images the user attaches are labelled [attachment N]. Analyze them when asked; use insert_attachment_image to place an attached image in the document.
- After editing, reply with one or two short sentences saying what you changed. Edits can be undone with Ctrl+Z.`;
const imgTag = (a: Att, w: number) => `<p><img src="data:${a.media};base64,${a.data}"${w ? ` width="${w}"` : ''} alt=""></p>`;
export async function runOoTool(oo: OoAiApi, name: string, input: Record<string, unknown>, ctx: { map: Map<string, string>; atts: Map<number, Att> }): Promise<string> {
  const str = (k: string) => { const v = input[k]; if (typeof v !== 'string') throw new Error(`"${k}" must be a string`); return v; };
  const html = () => restoreImages(str('html'), ctx.map);
  const pos = () => (input.position === 'start' || input.position === 'end' ? input.position : 'cursor');
  switch (name) {
    case 'read_document': return stripImages(((await oo('read')) as { html: string }).html, ctx.map).html;
    case 'replace_document': return String(await oo('replaceAll', { html: html() }));
    case 'insert_content': return String(await oo('insert', { html: html(), position: pos() }));
    case 'replace_selection': return String(await oo('replaceSelection', { html: html() }));
    case 'find_and_replace': return String(await oo('findReplace', { find: str('find'), replace: str('replace'), matchCase: input.match_case === true }));
    case 'insert_attachment_image': {
      const a = ctx.atts.get(Number(input.attachment_id));
      if (!a || a.kind !== 'image') throw new Error('No image attachment with that id');
      if (typeof input.after_text === 'string' && input.after_text) return String(await oo('insertAfter', { find: input.after_text, html: imgTag(a, Number(input.width_px) || 0) }));
      return String(await oo('insert', { html: imgTag(a, Number(input.width_px) || 0), position: pos() }));
    }
    case 'get_page_setup': return JSON.stringify(await oo('pageGet'));
    case 'set_page_setup': return `ok. Now: ${JSON.stringify(await oo('pageSet', input))}`;
  }
  throw new Error(`Unknown tool ${name}`);
}

const SYSTEM = `You are the AI assistant built into GreenLight Document, a word processor. The user is editing a document; its current HTML is given with each message inside <document>, and any selected text inside <selection>.
- Answer in the user's language (usually Vietnamese).
- When the user asks to write, edit, format, translate, summarize into the document, fill in, or insert something, change the document with the tools - do not paste the result into the chat instead. Prefer the smallest edit (replace_selection, insert_content, find_and_replace) over replace_document.
- Keep the user's existing content and formatting unless asked to change it. Never invent facts, numbers or names; ask when information is missing.
- You have full control of the document: body content, pictures and their layout (set_image_layout), the header and footer with their logo (set_header_footer), margins, paper, orientation and page numbers (set_page_setup). The header/footer and page setup are given in <page_setup>, not in <document>. Never tell the user you cannot reach the header or footer - change it with the tools.
- Files and images the user attaches are labelled [attachment N]. Analyze them when asked; use insert_attachment_image to place an attached image in the document.
- After editing, reply with one or two short sentences saying what you changed. Body edits can be undone with Ctrl+Z (header/footer and page setup changes cannot; tell the user to ask you to change them back).`;

type Msg = Anthropic.Beta.BetaMessageParam;
type ChatItem = { role: 'user' | 'ai' | 'info' | 'error'; text: string; atts?: Att[] };

export function runTool(editor: Editor, name: string, input: Record<string, unknown>, ctx: { map: Map<string, string>; atts: Map<number, Att> }): string {
  const str = (k: string) => { const v = input[k]; if (typeof v !== 'string') throw new Error(`"${k}" must be a string`); return v; };
  const html = () => restoreImages(str('html'), ctx.map);
  const at = (pos: unknown) => (pos === 'start' ? 0 : pos === 'end' ? editor.state.doc.content.size : editor.state.selection.to);
  switch (name) {
    case 'read_document': return stripImages(editor.getHTML(), ctx.map).html;
    case 'replace_document': editor.chain().focus().setContent(html(), { emitUpdate: true }).run(); return 'ok';
    case 'insert_content': editor.chain().focus().insertContentAt(at(input.position), html()).run(); return 'ok';
    case 'replace_selection': {
      const { from, to } = editor.state.selection;
      editor.chain().focus().insertContentAt({ from, to }, html()).run();
      return 'ok';
    }
    case 'find_and_replace': {
      const find = str('find'), rep = str('replace');
      if (!find) throw new Error('"find" is empty');
      const cs = input.match_case === true;
      const norm = (s: string) => (cs ? s : s.toLocaleLowerCase('vi'));
      const hits: { from: number; to: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (!node.isText || !node.text) return;
        const txt = norm(node.text), f = norm(find);
        for (let i = txt.indexOf(f); i >= 0; i = txt.indexOf(f, i + f.length)) hits.push({ from: pos + i, to: pos + i + find.length });
      });
      if (!hits.length) return 'No matches found.';
      const tr = editor.state.tr;
      for (const h of hits.reverse()) tr.insertText(rep, h.from, h.to);
      editor.view.dispatch(tr);
      return `Replaced ${hits.length} occurrence(s).`;
    }
    case 'set_image_layout': {
      let n = 0, pos = -1;
      editor.state.doc.descendants((node, p) => { if (pos < 0 && node.type.name === 'image' && ++n === Number(input.image_index)) pos = p; return pos < 0; });
      if (pos < 0) throw new Error(`There are only ${n} image(s) in the document`);
      // Đổi kiểu bố trí bằng cùng hàm với nút Tùy chọn Bố trí (ảnh cùng dòng chuyển sang nổi thì giữ nguyên chỗ đang hiển thị);
      // ảnh nổi được đưa về đầu đoạn neo nên vị trí của nó có thể đổi: lấy lại từ vùng chọn
      if (input.wrap && input.wrap !== (editor.state.doc.nodeAt(pos)!.attrs.wrap || 'inline')) {
        setImageWrap(editor.view, pos, input.wrap as Wrap);
        const sel = editor.state.selection;
        if (sel instanceof NodeSelection && sel.node.type.name === 'image') pos = sel.from;
      }
      const node = editor.state.doc.nodeAt(pos)!;
      const a: Record<string, unknown> = {};
      if (input.side) a.side = input.side;
      if (typeof input.x === 'number') { a.ox = Math.round(input.x); a.side = 'none'; }
      if (typeof input.y === 'number') a.oy = Math.round(input.y);
      if (Number(input.width) > 0) {
        const w = Math.round(Number(input.width)), w0 = Number(node.attrs.width) || 0, h0 = Number(node.attrs.height) || 0;
        a.width = w; a.height = w0 && h0 ? Math.round((h0 * w) / w0) : null;
      }
      if (Object.keys(a).length) editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...a }));
      return 'ok';
    }
    case 'insert_attachment_image': {
      const a = ctx.atts.get(Number(input.attachment_id));
      if (!a || a.kind !== 'image') throw new Error('No image attachment with that id');
      const w = Number(input.width_px) || 0;
      editor.chain().focus().insertContentAt(at(input.position), { type: 'image', attrs: { src: `data:${a.media};base64,${a.data}`, alt: a.name, ...(w ? { width: w } : {}) } }).run();
      return 'ok';
    }
  }
  throw new Error(`Unknown tool ${name}`);
}

/* ---------------- Khung AI ---------------- */
const QUICK = ['Summarize this document', 'Check spelling and grammar and fix it', 'Rewrite the selected text more formally', 'Translate the document into English', 'Make a table from the attached file'];

export function AiPanel({ editor, sheet, page, image, slides, oo, onClose, onOpenSettings }: {
  editor?: Editor | null; sheet?: () => FUniver | null; page?: PageApi;
  image?: ImageAiApi; slides?: () => SlidesAiApi | null;
  /** Văn bản mở bằng lõi ONLYOFFICE */
  oo?: OoAiApi;
  onClose: () => void; onOpenSettings: () => void;
}) {
  const isSheet = !!sheet;
  const isImage = !!image;
  const isSlides = !!slides;
  const [cfg, setCfg] = useState(getAiConfig);
  const status = useAiStatus();
  const other = otherOf(cfg);
  const ready = other ? !!other.key && !!other.model : !!cfg.key || companyOk(status);
  // Mô hình Claude thật sự chạy: token công ty thì theo quản trị viên (máy chủ báo trong status), khóa riêng thì theo Tùy chọn
  const claudeModel = !cfg.key && status?.model ? status.model : cfg.model;
  const claudeName = (!cfg.key && status?.model && status.modelName) || modelNameOf(claudeModel, claudeModels());
  // Cuộc trò chuyện với GPT / Gemini (lịch sử theo định dạng riêng của từng nhà cung cấp)
  const session = useRef<{ id: string; s: ChatSession } | null>(null);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [atts, setAtts] = useState<Att[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState('');
  // Việc đang làm trong lúc chờ (hiện kèm số giây) để người dùng biết AI không bị treo
  const [stage, setStage] = useState('');
  const [over, setOver] = useState(false);
  const [width, setWidth] = useState(() => Math.max(300, Math.min(720, Number(localStorage.getItem('gl.aiW')) || 400)));
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX, w0 = width;
    const mv = (ev: PointerEvent) => setWidth(Math.max(300, Math.min(Math.min(760, window.innerWidth - 360), w0 + x0 - ev.clientX)));
    document.body.classList.add('ai-resizing');
    const up = () => { document.body.classList.remove('ai-resizing'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setWidth((w) => { localStorage.setItem('gl.aiW', String(w)); return w; }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const history = useRef<Msg[]>([]);
  /** Các khối là bản chụp tài liệu lúc hỏi: câu hỏi sau có bản chụp mới nên bỏ bản cũ (aiHistory.ts) */
  const snapshots = useRef(new WeakSet<object>());
  const allAtts = useRef(new Map<number, Att>());
  const imgMap = useRef(new Map<string, string>());
  const abort = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);

  // Cập nhật khi người dùng vừa lưu khóa ở Tùy chọn
  useEffect(() => {
    const f = () => setCfg(getAiConfig());
    window.addEventListener('focus', f); window.addEventListener('gl-ai-config', f);
    return () => { window.removeEventListener('focus', f); window.removeEventListener('gl-ai-config', f); };
  }, []);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [items, live]);

  const add = async (files: FileList | File[]) => {
    for (const f of Array.from(files)) {
      try { const a = await toAttachment(f); allAtts.current.set(a.id, a); setAtts((x) => [...x, a]); }
      catch (e) { setItems((x) => [...x, { role: 'error', text: (e as Error).message }]); }
    }
  };

  const send = async (prompt: string) => {
    prompt = prompt.trim();
    if ((!prompt && !atts.length) || busy) return;
    if (!ready) { setItems((x) => [...x, { role: 'error', text: other ? t('Enter and test your {p} API key in File > Options > AI Assistant first.', { p: providerLabel(other.provider) }) : t('Enter your Anthropic API key in File > Options > AI Assistant first.') }]); return; }
    const sent = atts;
    setItems((x) => [...x, { role: 'user', text: prompt, atts: sent }]);
    setText(''); setAtts([]); setBusy(true); setLive(''); setStage(t('Reading the document…'));
    let ctxText = '';
    if (sheet) ctxText = sheetContext(sheet());
    else if (image) ctxText = imageContext(image);
    else if (slides) ctxText = slidesContext(slides());
    else if (oo) {
      try {
        const r = (await oo('read')) as { html: string; selection: string; page: unknown };
        ctxText = `<document>\n${stripImages(r.html, imgMap.current).html}\n</document>\n<page_setup>${JSON.stringify(r.page)}</page_setup>\n${r.selection.trim() ? `<selection>${r.selection}</selection>\n` : ''}`;
      } catch (e) { setBusy(false); setItems((x) => [...x, { role: 'error', text: (e as Error).message }]); return; }
    }
    else if (editor) {
      const { from, to } = editor.state.selection;
      const sel = from !== to ? editor.state.doc.textBetween(from, to, '\n') : '';
      ctxText = `<document>\n${stripImages(editor.getHTML(), imgMap.current).html}\n</document>\n${page ? `<page_setup>${pageSummary(page.get())}</page_setup>\n` : ''}${sel ? `<selection>${sel}</selection>\n` : ''}`;
    }
    // Nội dung lượt hỏi, dùng chung cho mọi nhà cung cấp
    const parts: UserPart[] = [];
    if (image) {
      try {
        const curImg = await image.getPreviewBase64();
        parts.push({ type: 'image', media: curImg.media, data: curImg.data, snapshot: true });
      } catch { /* bỏ qua nếu ảnh chưa sẵn sàng */ }
    }
    for (const a of sent) {
      parts.push({ type: 'text', text: `[attachment ${a.id}] ${a.name}` });
      if (a.kind === 'image') parts.push({ type: 'image', media: a.media!, data: a.data });
      else if (a.kind === 'pdf') parts.push({ type: 'pdf', data: a.data, name: a.name });
      else parts.push({ type: 'text', text: `<file name="${a.name}">\n${a.data}\n</file>` });
    }
    if (ctxText) parts.push({ type: 'text', text: ctxText, snapshot: true });
    parts.push({ type: 'text', text: prompt || t('Analyze the attached file(s).') });

    const baseSystem = isSheet ? SHEET_SYSTEM : isImage ? IMAGE_SYSTEM : isSlides ? SLIDES_SYSTEM : oo ? OO_SYSTEM : SYSTEM;
    const baseTools = isSheet ? [...SHEET_TOOLS, ...SHEET_EDIT_TOOLS, ...SHEET_MORE_TOOLS] : isImage ? IMAGE_TOOLS : isSlides ? SLIDES_TOOLS : oo ? OO_TOOLS : TOOLS;
    const system = `${baseSystem}\n${GUIDE_SYSTEM_NOTE}`;
    const tools = [...baseTools, GUIDE_TOOL];
    /** Chạy một công cụ AI gọi; lỗi trả về cho AI dưới dạng kết quả lỗi để nó tự sửa */
    const execTool = async (name: string, input: Record<string, unknown> | null): Promise<{ content: string; isError?: boolean }> => {
      try {
        if (!input) throw new Error('INVALID_JSON');
        const out =
          name === 'read_app_guide'
            ? runGuideTool(input)
            : sheet && isSheetEditTool(name)
              ? await runSheetEditTool(sheet(), name, input, (id) => {
                  const a = allAtts.current.get(id);
                  return a && a.kind === 'image' && a.media ? { data: a.data, media: a.media } : undefined;
                })
            : sheet && isSheetMoreTool(name)
              ? await runSheetMoreTool(sheet(), name, input)
            : sheet
              ? await runSheetTool(sheet(), name, input)
              : image
                ? await runImageTool(image, name, input)
                : slides
                  ? await runSlidesTool(slides(), name, input, (id) => {
                      const a = allAtts.current.get(id);
                      return a && a.kind === 'image' && a.media ? { data: a.data, media: a.media } : undefined;
                    })
                  : oo
                    ? isOoMoreTool(name) ? await runOoMoreTool(oo, name, input) : await runOoTool(oo, name, input, { map: imgMap.current, atts: allAtts.current })
                  : page && PAGE_TOOLS.has(name)
                    ? await runPageTool(page, name, input, allAtts.current)
                    : runTool(editor!, name, input, { map: imgMap.current, atts: allAtts.current });
        if (name !== 'read_document' && name !== 'read_range' && name !== 'read_deck' && name !== 'read_app_guide' && !OO_READ_TOOLS.has(name)) {
          setItems((x) => [...x, { role: 'info', text: toolLabel(name) }]);
        }
        return { content: out };
      } catch (e) { return { content: (e as Error).message, isError: true }; }
    };
    const ac = new AbortController();
    abort.current = ac;

    // GPT (OpenAI) / Gemini (Google) bằng khóa riêng
    if (other) {
      const sid = `${other.provider}|${other.model}|${other.key}`;
      if (session.current?.id !== sid) session.current = { id: sid, s: createSession(other.provider, other.key, other.model) };
      const chat = session.current.s;
      chat.addUser(parts);
      const who = providerLabel(other.provider);
      const sleep = (sec: number, why: (left: number) => string) => new Promise<void>((res, rej) => {
        let left = sec;
        setStage(why(left));
        const iv = setInterval(() => { if (ac.signal.aborted) { clearInterval(iv); rej(new DOMException('Aborted', 'AbortError')); } else if (--left <= 0) { clearInterval(iv); res(); } else setStage(why(left)); }, 1000);
      });
      // Mẫu dự phòng khi mẫu đang chọn quá tải (chỉ Gemini: lấy từ danh sách mẫu của khóa)
      const spare = other.provider === 'gemini' ? geminiCandidates(cachedModels('gemini')).filter((m) => m !== chat.model) : [];
      /** Một lượt gọi AI: hiện chữ chạy dần; quá tải thì thử lại rồi đổi mẫu; hết lượt gọi mỗi phút thì chờ rồi gọi tiếp */
      const runStep = async (toolsDef: { name: string; description?: string; input_schema: unknown }[]) => {
        let retried = false, waits = 0;
        for (;;) {
          let acc = '';
          setLive(''); setStage(t('Waiting for {p} ({m}) to answer…', { p: who, m: chat.model }));
          try {
            const r = await chat.run({ system, tools: toolsDef, signal: ac.signal, wait: 45_000, onText: (d) => { acc += d; setLive(acc); setStage(t('{p} is writing…', { p: who })); } });
            setLive('');
            return r;
          } catch (e) {
            setLive('');
            if (!(e instanceof AiError) || ac.signal.aborted) throw e;
            if (e.retryAfter > 0 && waits < 3) { waits++; await sleep(e.retryAfter + 1, (n) => t('{p} per-minute limit reached. Continuing in {n} seconds…', { p: who, n })); continue; }
            if (!e.busy && !e.dayLimit) throw e;
            // Quá tải: thử lại một lần. Không trả lời kịp hoặc hết lượt trong ngày của mẫu: đổi mẫu ngay
            if (e.status !== 408 && !e.dayLimit && !retried) { retried = true; await sleep(3, (n) => t('{m} is overloaded. Trying again in {n} seconds…', { m: chat.model, n })); continue; }
            const next = spare.shift();
            if (!next) throw e;
            setItems((x) => [...x, { role: 'info', text: e.dayLimit ? t('{a} has no free requests left today; switched to {b}.', { a: chat.model, b: next }) : t('{a} is overloaded; switched to {b}.', { a: chat.model, b: next }) }]);
            // Hết lượt trong ngày: lưu luôn mẫu mới để các lần hỏi sau không vấp lại
            if (e.dayLimit) { const c = getAiConfig(); if (c.geminiModel === chat.model) { session.current!.id = `gemini|${next}|${c.geminiKey}`; persist({ ...c, geminiModel: next }); } }
            chat.setModel(next); retried = false;
          }
        }
      };
      try {
        const toolsDef = tools.map((x) => ({ name: x.name, description: x.description, input_schema: x.input_schema }));
        for (let step = 0; step < 25; step++) {
          const r = await runStep(toolsDef);
          if (r.tokens) addOwnUsage({ input_tokens: r.tokens });
          if (r.text) setItems((x) => [...x, { role: 'ai', text: r.text }]);
          if (r.stop === 'refusal') { setItems((x) => [...x, { role: 'error', text: t('The AI declined this request.') }]); break; }
          if (r.stop === 'length') { setItems((x) => [...x, { role: 'error', text: t('The answer was too long and was cut off. Ask for a shorter result or split the task.') }]); break; }
          if (r.stop !== 'tool' || !r.tools.length) break;
          const results = [];
          for (const u of r.tools) { setStage(t('Working in the document: {x}', { x: toolLabel(u.name).replace(/^✎ /, '') })); results.push({ id: u.id, name: u.name, ...(await execTool(u.name, u.input)) }); }
          chat.addToolResults(results);
        }
      } catch (e) {
        if (!ac.signal.aborted) setItems((x) => [...x, { role: 'error', text: (e as Error).message }]);
        else setItems((x) => [...x, { role: 'info', text: t('Stopped.') }]);
        chat.rollback();
      } finally { setBusy(false); setLive(''); setStage(''); abort.current = null; }
      return;
    }

    const content: Anthropic.Beta.BetaContentBlockParam[] = parts.map((p) => p.type === 'text' ? { type: 'text', text: p.text }
      : p.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: p.media as 'image/png', data: p.data } }
      : { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: p.data }, title: p.name });
    parts.forEach((p, i) => { if ((p.type === 'text' || p.type === 'image') && p.snapshot) snapshots.current.add(content[i]); });
    history.current = condenseHistory(history.current, (b) => snapshots.current.has(b));
    const mark = history.current.length;
    history.current.push({ role: 'user', content });

    const client = makeClient(cfg);
    // Token công ty: máy chủ luôn chạy mô hình quản trị viên chọn, nên gửi đúng tên đó. Khóa riêng: mô hình chọn ở Tùy chọn.
    // Tham số theo mô hình (mức suy nghĩ, chuyển dự phòng, số token trả lời) lấy từ danh mục để mô hình nào cũng nhận.
    const tune = modelTuning(claudeModel, claudeModels(), !cfg.key);
    // Máy chủ GreenLight trước 1.4.45 (status chưa có modelName) chỉ nhận ba tên mô hình đời 5.5 trong yêu cầu rồi tự đổi sang mô hình
    // quản trị viên chọn. Gặp máy chủ như vậy mà mô hình đang chọn không thuộc ba tên đó (vd. máy chủ vừa bị lùi về bản cũ) thì gửi tên cũ.
    const model = !cfg.key && status && !status.modelName && !OLD_SERVER_MODELS.includes(claudeModel) ? 'claude-sonnet-5-5' : claudeModel;
    try {
      for (let step = 0; step < 25; step++) {
        const stream = client.beta.messages.stream({
          model,
          max_tokens: tune.maxTokens,
          system,
          tools,
          messages: history.current,
          cache_control: { type: 'ephemeral' },
          ...(tune.effort ? { output_config: { effort: 'medium' as const } } : {}),
          ...(tune.fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
        }, { signal: ac.signal });
        let acc = '';
        setStage(t('Waiting for {p} ({m}) to answer…', { p: 'Claude', m: claudeName }));
        stream.on('text', (d) => { acc += d; setLive(acc); setStage(t('{p} is writing…', { p: 'Claude' })); });
        const msg = await stream.finalMessage();
        setLive('');
        if (cfg.key) addOwnUsage(msg.usage);
        history.current.push({ role: 'assistant', content: msg.content });
        const said = msg.content.filter((b) => b.type === 'text').map((b) => (b as Anthropic.Beta.BetaTextBlock).text).join('\n').trim();
        if (said) setItems((x) => [...x, { role: 'ai', text: said }]);
        if (msg.stop_reason === 'refusal') { setItems((x) => [...x, { role: 'error', text: t('The AI declined this request.') }]); break; }
        if (msg.stop_reason === 'max_tokens') { setItems((x) => [...x, { role: 'error', text: t('The answer was too long and was cut off. Ask for a shorter result or split the task.') }]); break; }
        if (msg.stop_reason === 'pause_turn') continue;
        const uses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
        if (msg.stop_reason !== 'tool_use' || !uses.length) break;
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const u of uses) {
          setStage(t('Working in the document: {x}', { x: toolLabel(u.name).replace(/^✎ /, '') }));
          const r = await execTool(u.name, u.input && typeof u.input === 'object' ? (u.input as Record<string, unknown>) : null);
          results.push({ type: 'tool_result', tool_use_id: u.id, content: r.content, ...(r.isError ? { is_error: true } : {}) });
        }
        history.current.push({ role: 'user', content: results });
      }
    } catch (e) {
      setLive('');
      if (!ac.signal.aborted) setItems((x) => [...x, { role: 'error', text: errText(e) }]);
      else setItems((x) => [...x, { role: 'info', text: t('Stopped.') }]);
      // Bỏ cả lượt dở dang để lần sau gửi lại hợp lệ (trước đây chỉ bỏ bước cuối: dừng ở bước thứ hai trở đi thì
      // hội thoại còn lời gọi công cụ chưa có kết quả và mọi câu hỏi sau đều bị từ chối)
      history.current = history.current.slice(0, mark);
    } finally { setBusy(false); setStage(''); abort.current = null; window.dispatchEvent(new Event('gl-ai-usage')); }
  };

  const reset = () => { history.current = []; session.current = null; imgMap.current.clear(); setItems([]); setAtts([]); };
  const stopDrag = (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); };

  return (
    <aside className={`ai-panel ${over ? 'drop' : ''}`} style={{ width }}
      onDragOver={(e) => { stopDrag(e); setOver(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { stopDrag(e); setOver(false); add(e.dataTransfer.files); }}>
      <div className="ai-resize" onPointerDown={startResize} title={t('Drag to resize')} />
      <div className="ai-head">
        <span className="ai-logo">✦</span><b>{t('AI Assistant')}</b>
        <span className="ai-model" title={other ? other.model : claudeModel}>{other ? `${providerLabel(other.provider)}${other.model ? ` · ${other.model}` : ''}` : claudeName}</span>
        {!other && !cfg.key && status && status.enabled && <span className={`ai-quota ${status.remaining <= 0 ? 'out' : ''}`} title={t('Tokens granted by the company: {g} · used: {u}', { g: status.grant.toLocaleString(), u: status.used.toLocaleString() })}>{t('{n} left', { n: fmtTok(status.remaining) })}</span>}
        <span className="spacer" />
        <button title={t('New chat')} onClick={reset} disabled={busy}>⟲</button>
        <button title={t('Settings')} onClick={onOpenSettings}>⚙</button>
        <button title={t('Close')} onClick={onClose}>✕</button>
      </div>
      <div className="ai-list" ref={listRef}>
        {!ready && other?.provider === 'gemini' && (
          <GoogleConnect>
            {companyOk(status) && <button className="btn" onClick={() => persist({ ...getAiConfig(), provider: 'anthropic' })}>{t('Use the tokens granted by GreenLight (Claude)')}</button>}
            <button className="link" onClick={onOpenSettings}>{t('Other ways: Claude or GPT API key')}</button>
          </GoogleConnect>
        )}
        {!ready && other?.provider !== 'gemini' && (other || status !== undefined) && (
          <div className="ai-note">
            {other ? t('To use {p}, enter and test your {p} API key in File > Options > AI Assistant.', { p: providerLabel(other.provider) })
              : status && status.enabled && status.remaining <= 0 && status.dailyGrant ? t('You have used today\'s AI tokens granted by the company. They renew at {h}. To keep using the AI assistant now, enter your own API key in File > Options > AI Assistant.', { h: status.dailyResetAt ? new Date(status.dailyResetAt).toLocaleString() : '00:00' })
              : status && status.enabled && status.remaining <= 0 ? t('You have used all {n} tokens granted by the company. To keep using the AI assistant, enter your own Anthropic API key in File > Options > AI Assistant.', { n: fmtTok(status.grant) })
              : t('To use the AI assistant, enter an Anthropic API key in File > Options > AI Assistant.')}
            <button className="btn primary" onClick={onOpenSettings}>{t('Open settings')}</button>
          </div>
        )}
        {!items.length && ready && (
          <div className="ai-empty">
            <p>{t(isImage ? 'Ask the AI to enhance, crop, rotate, remove background, or annotate this picture.' : isSlides ? 'Ask the AI to write, redesign, add slides, or translate this presentation.' : 'Ask the AI to write, edit or format this document. Drag images or files (PDF, Word, Excel) here for it to analyze.')}</p>
            {(isSheet ? SHEET_QUICK : isImage ? IMAGE_QUICK : isSlides ? SLIDES_QUICK : QUICK).map((q) => <button key={q} className="ai-chip" onClick={() => send(t(q))}>{t(q)}</button>)}
          </div>
        )}
        {items.map((it, i) => (
          <div key={i} className={`ai-msg ai-${it.role}`}>
            {it.atts?.length ? <div className="ai-atts">{it.atts.map((a) => <AttChip key={a.id} a={a} />)}</div> : null}
            {it.text && <Md text={it.text} />}
          </div>
        ))}
        {busy && <div className="ai-msg ai-ai">{live && <Md text={live} />}<Progress text={stage || t('Working')} /></div>}
      </div>
      <div className="ai-input">
        {atts.length > 0 && <div className="ai-atts">{atts.map((a) => <AttChip key={a.id} a={a} onRemove={() => setAtts((x) => x.filter((y) => y.id !== a.id))} />)}</div>}
        <textarea value={text} rows={3} placeholder={t('Ask AI… (Enter to send, Shift+Enter for a new line)')}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { const fs = Array.from(e.clipboardData.files); if (fs.length) { e.preventDefault(); add(fs); } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(text); } }} />
        <div className="ai-actions">
          <button className="btn" title={t('Attach images or files')} onClick={() => fileIn.current?.click()}>📎 {t('Attach')}</button>
          <input ref={fileIn} type="file" multiple hidden accept="image/*,.pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
            onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ''; }} />
          <span className="spacer" />
          {busy ? <button className="btn" onClick={() => abort.current?.abort()}>■ {t('Stop')}</button>
            : <button className="btn primary" disabled={!text.trim() && !atts.length} onClick={() => send(text)}>{t('Send')}</button>}
        </div>
        {over && <div className="ai-dropzone">{t('Drop files here')}</div>}
      </div>
    </aside>
  );
}
/** Dòng tiến trình: việc đang làm và số giây đã chờ ở lượt này */
function Progress({ text }: { text: string }) {
  const [sec, setSec] = useState(0);
  useEffect(() => { const t0 = Date.now(); const iv = setInterval(() => setSec(Math.round((Date.now() - t0) / 1000)), 1000); return () => clearInterval(iv); }, []);
  return <div className="ai-progress"><i className="ai-spin" /><span>{text}</span>{sec >= 3 && <b>{t('{n}s', { n: sec })}</b>}</div>;
}
function toolLabel(n: string) {
  const map: Record<string, string> = {
    replace_document: '✎ Rewrote the document',
    insert_content: '✎ Inserted content',
    replace_selection: '✎ Replaced the selection',
    find_and_replace: '✎ Find and replace',
    insert_attachment_image: '✎ Inserted the image',
    format_range: '✎ Formatted cells', format_matching_cells: '✎ Formatted matching cells', edit_rows_columns: '✎ Changed rows / columns', copy_range: '✎ Copied cells', merge_cells: '✎ Formatted cells',
    format_text: '✎ Formatted text', format_paragraphs: '✎ Formatted paragraphs', edit_table: '✎ Edited table', format_table: '✎ Formatted table', edit_image: '✎ Changed the picture',
    set_header_footer: '✎ Changed the header/footer',
    set_page_setup: '✎ Changed the page setup',
    set_image_layout: '✎ Changed the picture layout',
    get_page_setup: 'Read the page setup',
    rotate_image: '✎ Rotated picture',
    flip_image: '✎ Flipped picture',
    crop_image: '✎ Cropped picture',
    resize_image: '✎ Resized picture',
    adjust_image: '✎ Adjusted picture colors',
    remove_background: '✎ Removed background',
    apply_frame: '✎ Applied picture style',
    annotate_image: '✎ Annotated picture',
    reset_image: '✎ Reset picture',
    add_slide: '✎ Added slide',
    delete_slide: '✎ Deleted slide',
    duplicate_slide: '✎ Duplicated slide',
    move_slide: '✎ Moved slide',
    set_slide_background: '✎ Changed slide background',
    set_deck_theme: '✎ Changed theme', set_slide_footer: '✎ Updated footer', arrange_slide_item: '✎ Arranged item',
    set_slide_notes: '✎ Updated speaker notes',
    update_slide_item: '✎ Updated slide item',
    add_slide_text: '✎ Added text box',
    add_slide_shape: '✎ Added shape',
    add_slide_table: '✎ Added table', add_slide_chart: '✎ Added chart',
    insert_slide_attachment_image: '✎ Inserted image on slide',
    delete_slide_item: '✎ Deleted slide item',
    replace_deck: '✎ Rebuilt presentation',
    page_setup: '✎ Page setup',
    remove_duplicates: '✎ Removed duplicates',
    define_name: '✎ Defined names',
    format_as_table: '✎ Formatted as table', goal_seek: '✎ Goal seek', insert_chart: '✎ Inserted chart',
  };
  return map[n] ? t(map[n]) : n;
}
function AttChip({ a, onRemove }: { a: Att; onRemove?: () => void }) {
  return (
    <span className="ai-att" title={a.name}>
      {a.thumb ? <img src={a.thumb} alt="" /> : <span className="ai-att-ic">{a.kind === 'pdf' ? 'PDF' : 'TXT'}</span>}
      <span className="ai-att-n">#{a.id} {a.name}</span>
      {onRemove && <button onClick={onRemove}>✕</button>}
    </span>
  );
}
/** Hiển thị Markdown đơn giản: **đậm**, `mã`, danh sách, xuống dòng */
function Md({ text }: { text: string }) {
  const inline = (s: string, k: number): ReactNode[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p, i) =>
    p.startsWith('**') ? <b key={`${k}-${i}`}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={`${k}-${i}`}>{p.slice(1, -1)}</code> : p);
  return <div className="ai-md">{text.split('\n').map((l, i) => {
    const m = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(l);
    const h = /^#{1,3}\s+(.*)$/.exec(l);
    return m ? <div key={i} className="ai-li">• {inline(m[1], i)}</div> : h ? <div key={i} className="ai-h">{inline(h[1], i)}</div> : <div key={i}>{l ? inline(l, i) : ' '}</div>;
  })}</div>;
}

/* ---------------- Mục cài đặt trong Tùy chọn ---------------- */
const MODELS_KEY = 'gl.ai.models';
function cachedModels(p: Provider): ModelInfo[] { try { return (JSON.parse(localStorage.getItem(MODELS_KEY) || '{}') as Record<string, ModelInfo[]>)[p] ?? []; } catch { return []; } }
function cacheModels(p: Provider, list: ModelInfo[]) { try { const o = JSON.parse(localStorage.getItem(MODELS_KEY) || '{}') as Record<string, ModelInfo[]>; o[p] = list; localStorage.setItem(MODELS_KEY, JSON.stringify(o)); } catch { /* chế độ riêng tư */ } }
const persist = (c: AiConfig) => { setAiConfig(c); window.dispatchEvent(new Event('gl-ai-config')); };

/**
 * Ô "Đăng nhập Google" để dùng Gemini bằng tài khoản của chính người dùng. Bấm nút: trình duyệt mặc định mở trang khóa API của
 * Google AI Studio (đăng nhập Google ở đó), người dùng bấm tạo và chép khóa; khi họ quay lại, app tự nhận khóa từ bộ nhớ tạm,
 * gọi thử thật rồi mới lưu và chuyển Trợ lý AI sang Gemini.
 */
export function GoogleConnect({ children, onDone }: { children?: ReactNode; onDone?: () => void }) {
  // waiting: đã mở trang Google, đang chờ người dùng chép khóa (app tự điền khóa vào ô, chưa kiểm tra)
  const [waiting, setWaiting] = useState(false);
  const [testing, setTesting] = useState('');
  const [test, setTest] = useState<KeyTest | null>(null);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [cfg, setCfg] = useState(getAiConfig);
  const seen = useRef('');
  const stopTest = useRef<AbortController | null>(null);
  useEffect(() => { const f = () => setCfg(getAiConfig()); window.addEventListener('gl-ai-config', f); return () => window.removeEventListener('gl-ai-config', f); }, []);
  useEffect(() => () => stopTest.current?.abort(), []);
  const connected = cfg.provider === 'gemini' && !!cfg.geminiKey && !!cfg.geminiModel;

  /** Chỉ chạy khi người dùng bấm Kết nối: kiểm tra thật, mẫu quá tải thì tự thử mẫu khác, dùng được mới lưu */
  const connect = async () => {
    const k = findGeminiKey(key) || key.trim();
    if (!k || testing) return;
    const ac = new AbortController();
    stopTest.current = ac;
    setTest(null); setNote(''); setTesting(t('Checking the key with {p}…', { p: 'Gemini' }));
    try {
      const r = await testKey('gemini', k, getAiConfig().geminiModel, { fallback: true, signal: ac.signal, onStep: setTesting });
      setTest(r);
      if (r.models.length) cacheModels('gemini', r.models);
      if (r.ok) { persist({ ...getAiConfig(), provider: 'gemini', geminiKey: k, geminiModel: r.model }); setKey(''); setWaiting(false); onDone?.(); }
    } catch { setNote(t('Stopped.')); }
    setTesting(''); stopTest.current = null;
  };
  /** Lấy khóa từ bộ nhớ tạm vào ô (không kiểm tra) */
  const paste = async (quiet = false) => {
    const k = await clipboardGeminiKey();
    if (k) { if (k !== seen.current || !quiet) { seen.current = k; setKey(k); setTest(null); setNote(t('Key received. Click Connect to test it.')); } }
    else if (!quiet) setNote(t('No Gemini key in the clipboard yet. Copy the key on the Google page first, or type it here.'));
  };
  // Sau khi mở trang Google: mỗi lần quay lại app thì tự điền khóa vừa chép vào ô; tối đa 15 phút
  useEffect(() => {
    if (!waiting) return;
    const look = () => { paste(true); };
    const iv = setInterval(look, 1500);
    const stop = setTimeout(() => setWaiting(false), 15 * 60 * 1000);
    window.addEventListener('focus', look);
    return () => { clearInterval(iv); clearTimeout(stop); window.removeEventListener('focus', look); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting]);
  const start = () => { seen.current = ''; setTest(null); setNote(''); setWaiting(true); window.open(GOOGLE_KEY_PAGE, '_blank', 'noopener'); };
  const disconnect = () => { persist({ ...getAiConfig(), geminiKey: '', geminiModel: '' }); setTest(null); setNote(''); onDone?.(); };
  const showKey = !connected || waiting || !!key;

  return (
    <div className="ai-google">
      <div className="ai-google-head"><GoogleMark /><b>{t('Use Gemini with your Google account')}</b></div>
      {connected ? (
        <>
          <p className="status ok">✓ {t('Connected. The AI assistant uses your Gemini ({m}).', { m: cfg.geminiModel })}</p>
          <div className="ai-google-row">
            <button className="btn" onClick={start}>{t('Connect another Google account')}</button>
            <button className="btn" onClick={disconnect}>{t('Disconnect')}</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">{t('Free with a Google account (Google limits the number of requests per day). The AI runs on your own Gemini quota; the key stays on this computer.')}</p>
          <button className="btn primary ai-google-btn" onClick={start}>{t('Sign in with Google')}</button>
        </>
      )}
      {showKey && (
        <>
          <ol className="ai-google-steps">
            <li>{t('Sign in to Google in the browser window that just opened.')}</li>
            <li>{t('Click "Create API key", then click the copy button next to the key.')}</li>
            <li>{t('Come back here, click Paste key, then click Connect.')}</li>
          </ol>
          <div className="ai-google-row">
            <input type="password" value={key} placeholder={t('Gemini key')} autoComplete="off" spellCheck={false} disabled={!!testing}
              onChange={(e) => { setKey(e.target.value.trim()); setTest(null); setNote(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') connect(); }} />
            <button className="btn" disabled={!!testing} onClick={() => paste()}>{t('Paste key')}</button>
            {testing ? <button className="btn" onClick={() => stopTest.current?.abort()}>■ {t('Stop')}</button>
              : <button className="btn primary" disabled={!key} onClick={connect}>{t('Connect')}</button>}
          </div>
          {testing ? <Progress key={testing} text={testing} /> : note ? <span className="ai-wait-note">{note}</span>
            : waiting && <span className="ai-wait-note">{t('Waiting for you to copy the key on the Google page…')} <button className="link" onClick={() => window.open(GOOGLE_KEY_PAGE, '_blank', 'noopener')}>{t('Open the Google page again')}</button></span>}
        </>
      )}
      {test && (!test.ok || test.steps.some((x) => !x.ok)) && (
        <div className={`ai-test ${test.ok ? 'ok' : 'bad'}`}>
          <ul>{test.steps.map((x, i) => <li key={i} className={x.ok ? 'ok' : 'bad'}>{x.ok ? '✓' : '✗'} {x.text}</li>)}</ul>
        </div>
      )}
      {children && <div className="ai-google-alt">{children}</div>}
    </div>
  );
}
const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.2 5.500-4.700 7.200l7.600 5.900c4.400-4.100 6.900-10.100 6.900-17.600z" />
    <path fill="#FBBC05" d="M10.500 28.600A14.500 14.500 0 0 1 9.500 24c0-1.600.300-3.100.800-4.600l-7.900-6.200A24 24 0 0 0 0 24c0 3.900.900 7.500 2.600 10.800l7.900-6.200z" />
    <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.800 2.300-8.300 2.300-6.300 0-11.600-4.100-13.500-9.900l-7.900 6.200C6.500 42.600 14.600 48 24 48z" />
  </svg>
);

export function AiSettings() {
  // saved: cấu hình đang dùng thật; c: bản đang sửa trên màn hình. Chỉ ghi vào saved sau khi kiểm tra khóa thành công.
  const [saved, setSaved] = useState(getAiConfig);
  const [c, setC] = useState(saved);
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [test, setTest] = useState<KeyTest | null>(null);
  const [busy, setBusy] = useState(false);
  // Bước đang kiểm tra (hiện kèm số giây) và nút Dừng
  const [step, setStep] = useState('');
  const stopper = useRef<AbortController | null>(null);
  const [models, setModels] = useState<ModelInfo[]>(() => cachedModels(saved.provider));
  const [claude, setClaude] = useState<ClaudeModel[]>(claudeModels);
  const status = useAiStatus();
  const own = getOwnUsage();
  const tab = c.provider;
  const info = PROVIDERS.find((x) => x.id === tab)!;
  const pick = (p: Provider) => { setC({ ...c, provider: p }); setMsg(null); setTest(null); setShow(false); setModels(cachedModels(p)); };
  const done = (next: AiConfig, text: string) => { persist(next); setSaved(next); setC(next); setMsg({ ok: true, text }); };
  const sync = () => { const n = getAiConfig(); setSaved(n); setC(n); setMsg(null); setTest(null); setModels(cachedModels(n.provider)); };
  const usable = (p: Provider) => p === 'anthropic' ? !!saved.key || companyOk(status) : p === 'openai' ? !!saved.openaiKey && !!saved.openaiModel : !!saved.geminiKey && !!saved.geminiModel;

  /** Kiểm tra trước, chỉ lưu khi dùng được thật */
  const save = async () => {
    setMsg(null); setTest(null);
    if (tab === 'anthropic') {
      if (!c.key) { done({ ...c }, companyOk(status) ? t('Saved. The AI assistant uses the tokens granted by the company.') : t('Saved. The AI assistant is turned off.')); return; }
      setBusy(true); setStep(t('Checking the key with {p}…', { p: 'Claude' }));
      const err = await testAiKey(c);
      setBusy(false); setStep('');
      if (err) setMsg({ ok: false, text: `${t('Not saved.')} ${err}` });
      else done({ ...c }, t('Saved. The key works.'));
      return;
    }
    const key = tab === 'openai' ? c.openaiKey : c.geminiKey;
    if (!key) { setMsg({ ok: false, text: t('Enter the API key first.') }); return; }
    setBusy(true);
    const ac = new AbortController();
    stopper.current = ac;
    let r: KeyTest;
    try { r = await testKey(tab, key, tab === 'openai' ? c.openaiModel : c.geminiModel, { onStep: setStep, signal: ac.signal }); }
    catch { setBusy(false); setStep(''); setMsg({ ok: false, text: t('Stopped.') }); return; }
    finally { stopper.current = null; }
    setBusy(false); setStep('');
    setTest(r);
    if (r.models.length) { setModels(r.models); cacheModels(tab, r.models); }
    if (!r.ok) { setMsg({ ok: false, text: t('Not saved: this key cannot be used yet. See the steps below.') }); return; }
    done(tab === 'openai' ? { ...c, openaiModel: r.model } : { ...c, geminiModel: r.model }, t('Saved. The AI assistant now uses {p} ({m}).', { p: info.label, m: r.model }));
  };
  /** Nút "Cập nhật model mới nhất": lấy danh sách mô hình hiện có của nhà cung cấp đang xem (chưa lưu gì) */
  const loadModels = async () => {
    if (tab === 'anthropic') {
      setBusy(true); setMsg(null); setTest(null);
      setStep(t('Updating the model list…'));
      try {
        const before = new Set(claude.map((m) => m.id));
        const list = await listClaudeModels(c);
        cacheClaudeModels(list); setClaude(list);
        const added = list.filter((m) => !before.has(m.id)).map(modelLabel);
        setMsg({ ok: true, text: `${c.key ? t('Model list updated from your Anthropic account: {n} models.', { n: list.length }) : t('Model list updated from the GreenLight server: {n} models.', { n: list.length })} ${added.length ? t('New: {list}.', { list: nameList(added) }) : t('No new models since the last update.')}` });
      } catch (e) {
        // Máy chủ GreenLight đời cũ chưa có danh mục
        const why = !c.key && e instanceof Anthropic.NotFoundError ? t('This GreenLight server does not provide a model list yet. Enter your own API key to read the list from Anthropic.') : errText(e);
        setMsg({ ok: false, text: t('The model list was not updated: {e}', { e: why }) });
      }
      setBusy(false); setStep('');
      return;
    }
    const key = tab === 'openai' ? c.openaiKey : c.geminiKey;
    if (!key) { setMsg({ ok: false, text: t('Enter the API key first.') }); return; }
    setBusy(true); setMsg(null); setTest(null);
    setStep(t('Loading the model list…'));
    try {
      // Đã có danh sách từ lần trước thì nói rõ lần này có thêm mẫu nào
      const before = new Set(models.map((m) => m.id));
      const l = await listModels(tab, key, undefined, 20_000); setModels(l); cacheModels(tab, l);
      const added = l.filter((m) => !before.has(m.id)).map((m) => m.id);
      setMsg({ ok: true, text: `${t('The key is valid ({n} models available).', { n: l.length })}${before.size ? ` ${added.length ? t('New: {list}.', { list: nameList(added) }) : t('No new models since the last update.')}` : ''}` });
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
    setBusy(false); setStep('');
  };
  const dirty = JSON.stringify(c) !== JSON.stringify(saved);
  const curModel = tab === 'openai' ? c.openaiModel : c.geminiModel;
  const modelList = curModel && !models.some((m) => m.id === curModel) ? [{ id: curModel, label: curModel }, ...models] : models;

  return (
    <>
      <p className="muted">{t('Choose which AI the assistant uses. Gemini runs on your own Google account; Claude can run on the tokens granted by the company; GPT needs your own API key.')}</p>
      <div className="ai-providers">
        {PROVIDERS.map((x) => (
          <button key={x.id} type="button" className={`ai-provider ${tab === x.id ? 'on' : ''}`} onClick={() => pick(x.id)}>
            <b>{x.label}</b>
            <span><i className={`ai-dot ${usable(x.id) ? 'ok' : ''}`} />{x.maker}{saved.provider === x.id ? ` · ${t('in use')}` : ''}</span>
          </button>
        ))}
      </div>

      {tab === 'anthropic' ? (
        <>
          {status === undefined ? <p className="muted">…</p> : status && status.enabled ? (
            <div className="ai-usage">
              <div className="ai-usage-head">🎁 <b>{t('Tokens granted by the company')}</b>{c.key && <span className="ai-usage-note">{t('Not in use: you entered your own API key')}</span>}</div>
              <div className="ai-tiles">
                <div className="ai-tile"><span>{t('Granted')}</span><b>{status.grant.toLocaleString()}</b></div>
                <div className="ai-tile"><span>{t('Used')}</span><b>{status.used.toLocaleString()}</b></div>
                <div className="ai-tile accent"><span>{t('Remaining')}</span><b>{status.remaining.toLocaleString()}</b></div>
              </div>
              <QuotaMeter used={status.used} grant={status.grant} />
              {status.model && !c.key && <p className="muted ai-company-model">{t('Model in use: {m} (chosen by the administrator; the model you pick below only applies to your own API key).', { m: status.modelName || modelNameOf(status.model, claude) })}</p>}
              {!!status.dailyGrant && <p className="muted">{t('{n} free tokens every day: {u} used today, renews at {h}.', { n: status.dailyGrant.toLocaleString(), u: (status.dailyUsed ?? 0).toLocaleString(), h: status.dailyResetAt ? new Date(status.dailyResetAt).toLocaleString() : '00:00' })}</p>}
              {status.blocked && <div className="status bad">{t('This computer is not allowed to use the company AI service.')}</div>}
              <div className="ai-usage-sub">{t('Tokens used per day')}</div>
              <UsageBars data={status.daily} />
              <p className="muted">{t('Tokens count everything sent to and written by the AI (document, attachments, answers). When the granted tokens run out, enter your own API key below.')}
                {status.resetAt ? ' ' + t('Last renewed: {d}', { d: new Date(status.resetAt).toLocaleDateString() }) : ''}</p>
            </div>
          ) : <p className="muted">{t('The company AI service is not available on this server. Enter your own API key to use the AI assistant.')}</p>}
          <p className="muted">{t('Own API key (optional): used instead of the company tokens. Create one at console.anthropic.com (Settings > API Keys). It is stored only on this computer.')}</p>
          <div className="opt-row ai-opt">
            <label>{t('API key')}
              <span className="ai-key"><input type={show ? 'text' : 'password'} value={c.key} placeholder="sk-ant-…" autoComplete="off" spellCheck={false}
                onChange={(e) => setC({ ...c, key: e.target.value.trim() })} />
                <button className="btn" onClick={() => setShow(!show)}>{show ? t('Hide') : t('Show')}</button></span>
            </label>
            <label>{t('Model')}
              <select value={c.model} onChange={(e) => setC({ ...c, model: e.target.value })}>
                <ClaudeOptions list={claude} current={c.model} />
              </select>
            </label>
            <button className="btn" disabled={busy} onClick={loadModels}>{t('Update to the newest models')}</button>
            <button className="btn primary" disabled={busy} onClick={save}>{busy ? t('Checking…') : t('Test & save')}</button>
          </div>
        </>
      ) : (
        <>
          {tab === 'gemini' && <GoogleConnect onDone={sync} />}
          <p className="muted">{t('Create a {p} API key at {u}. It is stored only on this computer and used to call {m} directly.', { p: info.label, u: info.keyUrl, m: info.maker })}</p>
          <div className="opt-row ai-opt">
            <label>{t('{p} API key', { p: info.label })}
              <span className="ai-key"><input type={show ? 'text' : 'password'} value={tab === 'openai' ? c.openaiKey : c.geminiKey} placeholder={info.keyHint} autoComplete="off" spellCheck={false}
                onChange={(e) => { const v = e.target.value.trim(); setC(tab === 'openai' ? { ...c, openaiKey: v } : { ...c, geminiKey: v }); setTest(null); setMsg(null); }} />
                <button className="btn" onClick={() => setShow(!show)}>{show ? t('Hide') : t('Show')}</button></span>
            </label>
            <label>{t('Model')}
              <select value={curModel} onChange={(e) => setC(tab === 'openai' ? { ...c, openaiModel: e.target.value } : { ...c, geminiModel: e.target.value })}>
                {!curModel && <option value="">{modelList.length ? t('Newest model (chosen automatically)') : t('Chosen automatically when the key is tested')}</option>}
                {modelList.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <button className="btn" disabled={busy} onClick={loadModels}>{t('Update to the newest models')}</button>
            <button className="btn primary" disabled={busy} onClick={save}>{busy ? t('Checking…') : t('Test & save')}</button>
            {busy && <button className="btn" onClick={() => stopper.current?.abort()}>■ {t('Stop')}</button>}
          </div>
        </>
      )}
      {busy && step && <Progress key={step} text={step} />}
      {msg && <p className={`status ${msg.ok ? 'ok' : 'bad'}`}>{msg.text}</p>}
      {test && (
        <div className={`ai-test ${test.ok ? 'ok' : 'bad'}`}>
          <ul>{test.steps.map((x, i) => <li key={i} className={x.ok ? 'ok' : 'bad'}>{x.ok ? '✓' : '✗'} {x.text}</li>)}</ul>
        </div>
      )}
      {dirty && !busy && <p className="muted">{t('Changes are not saved yet. "Test & save" checks the key with a real request first and only saves when it works.')}</p>}
      {own.total > 0 && (
        <div className="ai-usage">
          <div className="ai-usage-head">🔑 <b>{t('Your own API key')}</b><span className="ai-usage-note">{t('Total used on this computer: {n} tokens', { n: own.total.toLocaleString() })}</span></div>
          <UsageBars data={last30(own.daily)} height={130} />
        </div>
      )}
      <p className="muted">{t('Document content and attached files are sent to {m} to process each request.', { m: PROVIDERS.find((x) => x.id === saved.provider)!.maker })}</p>
    </>
  );
}
