// Trợ lý AI dùng khóa API riêng của OpenAI (GPT) hoặc Google (Gemini), bên cạnh Claude (Anthropic) trong AiPanel.tsx.
// Gọi thẳng từ app tới máy chủ của nhà cung cấp bằng fetch (không qua máy chủ GreenLight, khóa chỉ nằm trên máy này).
// Mỗi cuộc trò chuyện giữ lịch sử theo đúng định dạng của nhà cung cấp (Gemini cần gửi lại nguyên các phần của câu trả lời
// trước, kể cả "thoughtSignature" đi kèm lời gọi công cụ).
import { t } from './i18n';

export type Provider = 'anthropic' | 'openai' | 'gemini';
// Gemini đứng đầu: mặc định khi mới cài là kết nối Gemini bằng tài khoản Google của chính người dùng
export const PROVIDERS: { id: Provider; label: string; maker: string; keyHint: string; keyUrl: string }[] = [
  { id: 'gemini', label: 'Gemini', maker: 'Google', keyHint: 'AIza…', keyUrl: 'aistudio.google.com/apikey' },
  { id: 'anthropic', label: 'Claude', maker: 'Anthropic', keyHint: 'sk-ant-…', keyUrl: 'console.anthropic.com' },
  { id: 'openai', label: 'GPT', maker: 'OpenAI', keyHint: 'sk-…', keyUrl: 'platform.openai.com/api-keys' },
];
export const providerLabel = (p: Provider) => PROVIDERS.find((x) => x.id === p)?.label ?? p;

const OPENAI = 'https://api.openai.com/v1';
const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';

export interface ToolDef { name: string; description?: string; input_schema: unknown }
/** snapshot: bản chụp tài liệu lúc hỏi, bỏ khỏi hội thoại khi có câu hỏi mới (aiHistory.ts) */
export type UserPart = { type: 'text'; text: string; snapshot?: boolean } | { type: 'image'; media: string; data: string; snapshot?: boolean } | { type: 'pdf'; data: string; name: string };
export interface ToolCall { id: string; name: string; input: Record<string, unknown> | null }
export interface ToolResult { id: string; name: string; content: string; isError?: boolean }
export interface TurnResult { text: string; tools: ToolCall[]; stop: 'end' | 'tool' | 'length' | 'refusal'; tokens: number }
export interface RunOpts {
  system: string; tools: ToolDef[]; signal?: AbortSignal;
  /** Chữ của câu trả lời, gọi mỗi khi có thêm một đoạn (hiện chữ chạy dần) */
  onText?: (delta: string) => void;
  /** Chờ tối đa bao lâu (ms) cho tới khi máy chủ bắt đầu trả lời; quá hạn báo lỗi "bận" (status 408) */
  wait?: number;
}
export interface ChatSession {
  addUser(parts: UserPart[]): void;
  addToolResults(results: ToolResult[]): void;
  run(opts: RunOpts): Promise<TurnResult>;
  /** Bỏ lượt đang dở (bị dừng hoặc lỗi) để lần gửi sau vẫn hợp lệ */
  rollback(): void;
  reset(): void;
  /** Đổi mẫu, giữ nguyên lịch sử (khi mẫu đang chọn quá tải) */
  setModel(model: string): void;
  readonly model: string;
}

/** Lỗi đã đổi sang câu người dùng hiểu được */
export class AiError extends Error {
  status: number;
  constructor(message: string, status = 0) { super(message); this.status = status; }
  /** Máy chủ quá tải hoặc không trả lời kịp: thử lại hoặc đổi mẫu khác thì được */
  /** Số giây máy chủ bảo chờ rồi thử lại (hết lượt gọi mỗi phút) */
  retryAfter = 0;
  /** Hết số lượt gọi trong ngày của mẫu này (gói miễn phí tính riêng từng mẫu): đổi mẫu khác thì dùng tiếp được */
  dayLimit = false;
  get busy() { return this.status === 503 || this.status === 529 || this.status === 408; }
}

type Prov = 'openai' | 'gemini';
/** Gửi yêu cầu; trả về phản hồi khi thành công, ném AiError (đã đổi sang câu dễ hiểu) khi lỗi */
async function open(provider: Prov, key: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
  const url = (provider === 'openai' ? OPENAI : GEMINI) + path;
  const headers: Record<string, string> = provider === 'openai' ? { Authorization: `Bearer ${key}` } : { 'x-goog-api-key': key };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  let r: Response;
  try { r = await fetch(url, { method: body === undefined ? 'GET' : 'POST', headers, body: body === undefined ? undefined : JSON.stringify(body), signal, cache: 'no-store' }); }
  catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new AiError(t('Cannot reach the AI service. Check the internet connection.'));
  }
  if (r.ok) return r;
  const text = await r.text();
  let j: Record<string, unknown> = {};
  try { j = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { /* trả lời không phải JSON */ }
  const err = (j.error ?? {}) as { message?: string; code?: string | number; status?: string; type?: string };
  const raw = err.message || text.slice(0, 300) || `HTTP ${r.status}`;
  const tag = `${err.code ?? ''} ${err.status ?? ''} ${err.type ?? ''} ${raw}`.toLowerCase();
  const who = providerLabel(provider);
  let msg: string;
  const ra = /"retryDelay":\s*"([\d.]+)s"/.exec(text) ?? /retry in ([\d.]+)\s*s/i.exec(text) ?? (r.headers.get('retry-after') ? [ '', r.headers.get('retry-after')! ] : null);
  let retryAfter = r.status === 429 && ra ? Math.ceil(parseFloat(ra[1])) || 0 : 0;
  // "Please retry in 22h41m27s": giới hạn theo ngày
  const hm = /retry in (?:(\d+)h)?(?:(\d+)m)?[\d.]+s/i.exec(text);
  if (r.status === 429 && hm && (hm[1] || hm[2])) retryAfter = (Number(hm[1]) || 0) * 3600 + (Number(hm[2]) || 0) * 60 + 60;
  const dayLimit = r.status === 429 && (/per day|perday/i.test(text) || retryAfter > 600);
  const perDay = /limit: (\d+)/.exec(text)?.[1];
  if (r.status === 401 || /api[_ ]key[_ ]invalid|api key not valid|invalid_api_key|incorrect api key/.test(tag)) msg = t('Invalid API key.');
  else if (dayLimit) msg = t('The free daily quota of this {p} model is used up{q}. It resets in about {h}. Choose another model, or turn on billing in Google AI Studio for more.', { p: who, q: perDay ? ` (${perDay} ${t('requests per day')})` : '', h: retryAfter >= 3600 ? t('{n} hours', { n: Math.ceil(retryAfter / 3600) }) : t('{n} minutes', { n: Math.max(1, Math.ceil(retryAfter / 60)) }) });
  else if (retryAfter > 0 && retryAfter <= 90) msg = t('{p} per-minute request limit reached. Wait {n} seconds and try again.', { p: who, n: retryAfter });
  else if (/insufficient_quota|billing|exceeded your current quota|credit/.test(tag)) msg = t('This {p} account has no credit or billing is not set up, so the key cannot be used yet. Add credit / turn on billing for the API, then test again.', { p: who });
  else if (r.status === 503 || r.status === 529 || /overloaded|high demand|unavailable/.test(tag)) msg = t('{p} is overloaded right now and did not answer.', { p: who });
  else if (r.status === 429) msg = t('Too many requests or out of credit. Try again later.');
  else if (r.status === 403) msg = t('This API key is not allowed to use this model.');
  else if (r.status === 404 || /model_not_found|is not found|does not exist/.test(tag)) msg = t('This model does not exist or the key has no access to it. Choose another model.');
  else if (r.status === 400) msg = `${t('Request error')}: ${raw}`;
  else msg = `${t('AI service error')} ${r.status}: ${raw}`;
  // Luôn kèm nguyên văn của nhà cung cấp để dễ tra cứu khi khóa đúng mà vẫn không dùng được
  if (!msg.includes(raw) && raw.length < 400) msg += ` (${who}: ${raw})`;
  const ae = new AiError(msg, r.status);
  if (retryAfter <= 90 && !dayLimit) ae.retryAfter = retryAfter;
  ae.dayLimit = dayLimit;
  throw ae;
}
/** Hẹn giờ chờ: quá `ms` mà chưa có gì thì hủy yêu cầu và báo "không trả lời kịp" (408). Hủy từ bên ngoài (nút Dừng) vẫn là AbortError. */
function waiter(provider: Prov, signal?: AbortSignal) {
  const ac = new AbortController();
  let timed = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => ac.abort();
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) ac.abort();
  return {
    signal: ac.signal,
    arm(ms?: number) { clearTimeout(timer); if (ms) timer = setTimeout(() => { timed = ms; ac.abort(); }, ms); },
    done() { clearTimeout(timer); signal?.removeEventListener('abort', stop); },
    wrap(e: unknown) { return timed ? new AiError(t('{p} did not answer within {n} seconds.', { p: providerLabel(provider), n: Math.round(timed / 1000) }), 408) : e; },
  };
}
async function call(provider: Prov, key: string, path: string, body?: unknown, signal?: AbortSignal, wait?: number): Promise<Record<string, unknown>> {
  const w = waiter(provider, signal);
  try {
    w.arm(wait);
    const r = await open(provider, key, path, body, w.signal);
    const text = await r.text();
    try { return text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { return {}; }
  } catch (e) { throw w.wrap(e); } finally { w.done(); }
}
/** Gọi kiểu truyền dần (SSE): trả về từng gói JSON ngay khi máy chủ gửi */
async function* sse(provider: Prov, key: string, path: string, body: unknown, signal?: AbortSignal, wait = 120_000): AsyncGenerator<Record<string, unknown>> {
  const w = waiter(provider, signal);
  try {
    w.arm(wait);
    const r = await open(provider, key, path, body, w.signal);
    const reader = r.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      // Đã bắt đầu trả lời: giữa hai gói cho phép im lặng lâu hơn (mẫu đang suy nghĩ)
      w.arm(Math.max(wait, 120_000));
      const { done, value } = await reader.read();
      buf += dec.decode(value ?? new Uint8Array(), { stream: !done });
      const lines = buf.split(/\r?\n/);
      buf = done ? '' : lines.pop() ?? '';
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        const d = l.slice(5).trim();
        if (!d || d === '[DONE]') continue;
        let j: Record<string, unknown>;
        try { j = JSON.parse(d) as Record<string, unknown>; } catch { continue; }
        const err = j.error as { message?: string; code?: number } | undefined;
        if (err) throw new AiError(`${t('AI service error')}: ${err.message ?? ''}`, Number(err.code) || 0);
        yield j;
      }
      if (done) break;
    }
  } catch (e) { throw w.wrap(e); } finally { w.done(); }
}

/* ---------------- Danh sách mẫu (model) mà khóa này dùng được ---------------- */
export interface ModelInfo { id: string; label: string }
const num = (id: string) => { const m = /(\d+(?:\.\d+)?)/.exec(id); return m ? parseFloat(m[1]) : 0; };
/** Mẫu mới (số phiên bản lớn) đứng trước; bản xem trước, bản ghim ngày và bản nhỏ đứng sau */
function rank(a: ModelInfo, b: ModelInfo) {
  const pen = (id: string) => (/preview|exp|\d{4}-\d{2}-\d{2}|-\d{3,}$/.test(id) ? 2 : 0) + (/mini|nano|lite|flash/.test(id) ? 1 : 0);
  return num(b.id) - num(a.id) || pen(a.id) - pen(b.id) || a.id.localeCompare(b.id);
}
export async function listModels(provider: 'openai' | 'gemini', key: string, signal?: AbortSignal, wait?: number): Promise<ModelInfo[]> {
  if (provider === 'openai') {
    const j = await call('openai', key, '/models', undefined, signal, wait);
    const ids = ((j.data ?? []) as { id: string }[]).map((m) => m.id);
    // Chỉ giữ các mẫu trò chuyện bằng chữ (bỏ mẫu âm thanh, ảnh, nhúng, kiểm duyệt...)
    return ids.filter((id) => /^(gpt-|o\d|chatgpt-)/.test(id) && !/audio|realtime|tts|transcribe|image|embedding|moderation|instruct|search|whisper|dall|codex|computer-use/.test(id))
      .map((id) => ({ id, label: id })).sort(rank);
  }
  const out: ModelInfo[] = [];
  let token = '';
  for (let page = 0; page < 5; page++) {
    const j = await call('gemini', key, `/models?pageSize=200${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`, undefined, signal, wait);
    for (const m of (j.models ?? []) as { name: string; displayName?: string; supportedGenerationMethods?: string[] }[]) {
      const id = m.name.replace(/^models\//, '');
      if (!m.supportedGenerationMethods?.includes('generateContent')) continue;
      if (!/^gemini-/.test(id) || /image|tts|audio|embedding|live|robotics|banana|omni|computer-use|transcribe/.test(id)) continue;
      out.push({ id, label: m.displayName ? `${m.displayName} (${id})` : id });
    }
    token = typeof j.nextPageToken === 'string' ? j.nextPageToken : '';
    if (!token) break;
  }
  return out.sort(rank);
}

/* ---------------- Lược đồ tham số công cụ ---------------- */
/** Bản rút gọn cho Gemini khi máy chủ không nhận JSON Schema đầy đủ: bỏ từ khóa lạ, kiểu dạng mảng lấy kiểu đầu tiên */
function simpleSchema(s: unknown): unknown {
  if (!s || typeof s !== 'object') return s;
  const o = s as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  let type = o.type;
  if (Array.isArray(type)) { const ts = type.filter((x) => x !== 'null'); type = ts.length === 1 ? ts[0] : 'string'; if (type !== o.type && (o.type as unknown[]).includes('null')) out.nullable = true; }
  if (typeof type === 'string') out.type = type;
  if (typeof o.description === 'string') out.description = o.description;
  if (Array.isArray(o.enum)) out.enum = o.enum;
  if (Array.isArray(o.required)) out.required = o.required;
  if (o.items) out.items = simpleSchema(o.items);
  if (o.properties && typeof o.properties === 'object') out.properties = Object.fromEntries(Object.entries(o.properties as Record<string, unknown>).map(([k, v]) => [k, simpleSchema(v)]));
  return out;
}

/* ---------------- OpenAI: Chat Completions ---------------- */
type OaMsg = Record<string, unknown>;
function openaiSession(key: string, model: string): ChatSession {
  let history: OaMsg[] = [];
  let mark = 0;
  return {
    get model() { return model; },
    setModel(m) { model = m; },
    addUser(parts) {
      mark = history.length;
      history.push({ role: 'user', content: parts.map((p) => p.type === 'text' ? { type: 'text', text: p.text }
        : p.type === 'image' ? { type: 'image_url', image_url: { url: `data:${p.media};base64,${p.data}` } }
        : { type: 'file', file: { filename: p.name, file_data: `data:application/pdf;base64,${p.data}` } }) });
    },
    addToolResults(results) { for (const r of results) history.push({ role: 'tool', tool_call_id: r.id, content: r.isError ? `ERROR: ${r.content}` : r.content }); },
    async run({ system, tools, signal, onText, wait }) {
      let content = '', refusal = '', finish = '', tokens = 0, got = false;
      const calls: { id: string; name: string; args: string }[] = [];
      for await (const j of sse('openai', key, '/chat/completions', {
        model, messages: [{ role: 'system', content: system }, ...history], stream: true, stream_options: { include_usage: true },
        ...(tools.length ? { tools: tools.map((x) => ({ type: 'function', function: { name: x.name, description: x.description ?? '', parameters: x.input_schema } })) } : {}),
      }, signal, wait)) {
        const u = j.usage as { total_tokens?: number } | null | undefined;
        if (u?.total_tokens) tokens = Number(u.total_tokens) || 0;
        const ch = ((j.choices ?? []) as { delta?: { content?: string | null; refusal?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[])[0];
        if (!ch) continue;
        got = true;
        const d = ch.delta ?? {};
        if (d.content) { content += d.content; onText?.(d.content); }
        if (d.refusal) refusal += d.refusal;
        for (const c of d.tool_calls ?? []) {
          const k = c.index ?? calls.length;
          const cur = calls[k] ?? (calls[k] = { id: '', name: '', args: '' });
          if (c.id) cur.id = c.id;
          if (c.function?.name) cur.name += c.function.name;
          if (c.function?.arguments) cur.args += c.function.arguments;
        }
        if (ch.finish_reason) finish = ch.finish_reason;
      }
      if (!got) throw new AiError(t('The AI service returned an empty answer.'));
      const used = calls.filter((c) => c && c.name);
      history.push({ role: 'assistant', content: content || null, ...(used.length ? { tool_calls: used.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })) } : {}) });
      return {
        text: content.trim(), tokens,
        tools: used.map((c) => { let input: Record<string, unknown> | null = null; try { const v = JSON.parse(c.args || '{}'); input = v && typeof v === 'object' ? v : null; } catch { /* JSON hỏng */ } return { id: c.id, name: c.name, input }; }),
        stop: refusal || finish === 'content_filter' ? 'refusal' : used.length ? 'tool' : finish === 'length' ? 'length' : 'end',
      };
    },
    rollback() { history = history.slice(0, mark); },
    reset() { history = []; mark = 0; },
  };
}

/* ---------------- Gemini: generateContent ---------------- */
type GPart = Record<string, unknown>;
// Máy chủ có nhận "parametersJsonSchema" (JSON Schema đầy đủ) không: thử một lần, bị từ chối thì dùng bản rút gọn
let geminiJsonSchema = true;
function geminiSession(key: string, model: string): ChatSession {
  let history: { role: 'user' | 'model'; parts: GPart[] }[] = [];
  let mark = 0;
  const body = (system: string, tools: ToolDef[]) => ({
    systemInstruction: { parts: [{ text: system }] },
    contents: history,
    ...(tools.length ? { tools: [{ functionDeclarations: tools.map((x) => ({ name: x.name, description: x.description ?? '',
      ...(geminiJsonSchema ? { parametersJsonSchema: x.input_schema } : { parameters: simpleSchema(x.input_schema) }) })) }] } : {}),
  });
  return {
    get model() { return model; },
    setModel(m) { model = m; },
    addUser(parts) {
      mark = history.length;
      history.push({ role: 'user', parts: parts.map((p) => p.type === 'text' ? { text: p.text }
        : { inlineData: { mimeType: p.type === 'pdf' ? 'application/pdf' : p.media, data: p.data } }) });
    },
    addToolResults(results) {
      history.push({ role: 'user', parts: results.map((r) => ({ functionResponse: {
        name: r.name, ...(r.id.startsWith('gl-call-') ? {} : { id: r.id }), response: r.isError ? { error: r.content } : { result: r.content } } })) });
    },
    async run({ system, tools, signal, onText, wait }) {
      const path = `/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
      let parts: GPart[] = [], finish = '', block = '', tokens = 0, got = false;
      const go = async () => {
        parts = []; finish = ''; block = ''; tokens = 0; got = false;
        for await (const j of sse('gemini', key, path, body(system, tools), signal, wait)) {
          got = true;
          const b = (j.promptFeedback as { blockReason?: string } | undefined)?.blockReason;
          if (b) block = b;
          const n = Number((j.usageMetadata as { totalTokenCount?: number } | undefined)?.totalTokenCount);
          if (n) tokens = n;
          const cand = ((j.candidates ?? []) as { content?: { parts?: GPart[] }; finishReason?: string }[])[0];
          if (cand?.finishReason) finish = cand.finishReason;
          for (const p of cand?.content?.parts ?? []) {
            const last = parts[parts.length - 1];
            // Chữ đến từng mẩu: ghép vào phần chữ liền trước (cùng loại, chưa có chữ ký) để lịch sử gửi lại vẫn đúng
            if (typeof p.text === 'string' && !p.functionCall && last && typeof last.text === 'string' && !last.functionCall && !!last.thought === !!p.thought && !last.thoughtSignature) {
              last.text = (last.text as string) + p.text;
              if (p.thoughtSignature) last.thoughtSignature = p.thoughtSignature;
            } else parts.push({ ...p });
            if (typeof p.text === 'string' && p.text && !p.thought && !p.functionCall) onText?.(p.text);
          }
        }
      };
      try { await go(); }
      catch (e) {
        if (!(e instanceof AiError) || e.status !== 400 || !geminiJsonSchema || !tools.length || !/parametersJsonSchema|parameters_json_schema|Unknown name/i.test(e.message)) throw e;
        geminiJsonSchema = false;
        await go();
      }
      if (block || (!parts.length && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION|SPII/.test(finish))) return { text: '', tools: [], stop: 'refusal', tokens };
      if (!got) throw new AiError(t('The AI service returned an empty answer.'));
      // Gửi lại nguyên các phần (kể cả thoughtSignature) ở lượt sau
      history.push({ role: 'model', parts: parts.length ? parts : [{ text: '' }] });
      const tools2: ToolCall[] = [];
      let text = '';
      parts.forEach((p, i) => {
        const fc = p.functionCall as { name: string; args?: Record<string, unknown>; id?: string } | undefined;
        if (fc) tools2.push({ id: fc.id || `gl-call-${history.length}-${i}`, name: fc.name, input: fc.args && typeof fc.args === 'object' ? fc.args : {} });
        else if (typeof p.text === 'string' && !p.thought) text += p.text;
      });
      return { text: text.trim(), tools: tools2, tokens, stop: tools2.length ? 'tool' : finish === 'MAX_TOKENS' ? 'length' : 'end' };
    },
    rollback() { history = history.slice(0, mark); },
    reset() { history = []; mark = 0; },
  };
}

export function createSession(provider: 'openai' | 'gemini', key: string, model: string): ChatSession {
  return provider === 'openai' ? openaiSession(key, model) : geminiSession(key, model);
}

/* ---------------- Kiểm tra khóa trước khi lưu ---------------- */
export interface KeyTest { ok: boolean; steps: { ok: boolean; text: string }[]; models: ModelInfo[]; model: string }
/**
 * Kiểm tra thật trước khi lưu: (1) khóa có hợp lệ không (lấy danh sách mẫu), (2) mẫu đã chọn có trong tài khoản không,
 * (3) gọi thử một câu rất ngắn kèm một công cụ, đúng kiểu yêu cầu mà Trợ lý AI sẽ gửi. Bước 3 bắt được các trường hợp
 * "khóa đúng mà không dùng được": tài khoản chưa nạp tiền / chưa bật thanh toán, hết hạn mức, mẫu không được cấp quyền.
 */
export interface TestOpts {
  /** Báo việc đang làm (hiện cho người dùng trong lúc chờ) */
  onStep?: (text: string) => void;
  /** Mẫu đang chọn quá tải thì tự thử các mẫu Flash khác của Gemini */
  fallback?: boolean;
  signal?: AbortSignal;
}
/** Chờ tối đa cho mỗi bước kiểm tra */
const TEST_WAIT = 20_000;
export async function testKey(provider: 'openai' | 'gemini', key: string, model: string, opts: TestOpts = {}): Promise<KeyTest> {
  const steps: KeyTest['steps'] = [];
  let models: ModelInfo[] = [];
  opts.onStep?.(t('Checking the key with {p}…', { p: providerLabel(provider) }));
  try { models = await listModels(provider, key, opts.signal, TEST_WAIT); steps.push({ ok: true, text: t('The key is valid ({n} models available).', { n: models.length }) }); }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; steps.push({ ok: false, text: (e as Error).message }); return { ok: false, steps, models, model }; }
  if (!models.length) { steps.push({ ok: false, text: t('This key has no chat model available.') }); return { ok: false, steps, models, model }; }
  const has = (id: string) => models.some((m) => m.id === id);
  let queue: string[];
  if (opts.fallback && provider === 'gemini') queue = [...new Set([...(model && has(model) ? [model] : []), ...geminiCandidates(models)])];
  else {
    if (!model || !has(model)) {
      const picked = models[0].id;
      steps.push({ ok: true, text: model ? t('Model "{a}" is not available for this key; using "{b}".', { a: model, b: picked }) : t('Model chosen: {b}.', { b: picked }) });
      model = picked;
    }
    queue = [model];
  }
  const tryModel = async (m: string, signal?: AbortSignal) => {
    const s = createSession(provider, key, m);
    s.addUser([{ type: 'text', text: 'Reply with the single word: OK' }]);
    await s.run({ system: 'You are a connection test. Answer with one word.', signal, wait: TEST_WAIT, tools: [{ name: 'noop', description: 'Does nothing. Do not call it.', input_schema: { type: 'object', properties: { note: { type: 'string' } }, additionalProperties: false } }] });
  };
  const okStep = (m: string) => ({ ok: true, text: t('Test request to "{m}" succeeded: the AI assistant can use this key.', { m }) });
  const badStep = (m: string, e: unknown) => ({ ok: false, text: t('Test request to "{m}" failed: {e}', { m, e: (e as Error).message }) });
  if (queue.length === 1) {
    model = queue[0];
    opts.onStep?.(t('Sending a test request to "{m}"…', { m: model }));
    try { await tryModel(model, opts.signal); steps.push(okStep(model)); return { ok: true, steps, models, model }; }
    catch (e) { if ((e as Error).name === 'AbortError') throw e; steps.push(badStep(model, e)); return { ok: false, steps, models, model }; }
  }
  // Nhiều mẫu dự phòng: gọi thử cùng lúc để không phải chờ lần lượt từng mẫu đang quá tải. Chọn mẫu đứng đầu danh sách trong số
  // các mẫu trả lời được; khi đã có một mẫu trả lời thì chỉ chờ các mẫu ưu tiên hơn thêm vài giây.
  opts.onStep?.(t('Sending test requests to {n} Gemini models…', { n: queue.length }));
  const ac = new AbortController();
  const stop = () => ac.abort();
  opts.signal?.addEventListener('abort', stop);
  const res: ('ok' | Error | undefined)[] = queue.map(() => undefined);
  try {
    await new Promise<void>((resolve) => {
      let grace: ReturnType<typeof setTimeout> | undefined;
      const check = () => {
        const first = res.findIndex((r) => r === 'ok');
        const pending = res.some((r) => r === undefined);
        if (!pending || (first >= 0 && res.slice(0, first).every((r) => r !== undefined))) { clearTimeout(grace); resolve(); }
        else if (first >= 0 && !grace) { grace = setTimeout(resolve, 8000); opts.onStep?.(t('"{m}" answered. Waiting a few seconds for the newer models…', { m: queue[first] })); }
      };
      queue.forEach((m, i) => { tryModel(m, ac.signal).then(() => { res[i] = 'ok'; }, (e) => { res[i] = e as Error; }).then(check); });
    });
  } finally { ac.abort(); opts.signal?.removeEventListener('abort', stop); }
  if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  const win = res.findIndex((r) => r === 'ok');
  queue.forEach((m, i) => { const r = res[i]; if (r instanceof Error && (win < 0 || i < win)) steps.push(badStep(m, r)); });
  if (win < 0) return { ok: false, steps, models, model: queue[0] };
  steps.push(okStep(queue[win]));
  return { ok: true, steps, models, model: queue[win] };
}

/* ---------------- Kết nối Gemini bằng tài khoản Google ---------------- */
// Google không cho ứng dụng bên ngoài "đăng nhập Google" rồi dùng hạn mức Gemini của từng người: mã đăng nhập (OAuth) tính hạn mức
// vào dự án Google Cloud của nhà phát triển ứng dụng, không phải của người dùng. Vì vậy app mở trang khóa API của Google AI Studio
// bằng trình duyệt mặc định: người dùng đăng nhập Google ở đó, bấm tạo và chép khóa, app tự nhận khóa từ bộ nhớ tạm khi họ quay lại.
export const GOOGLE_KEY_PAGE = 'https://aistudio.google.com/apikey';
/** Tìm khóa API Gemini trong một đoạn chữ ('' nếu không có) */
export function findGeminiKey(text: string): string {
  const m = /(?:^|[^\w-])(AIza[\w-]{30,60}|AQ\.[\w-]{30,120})(?![\w-])/.exec(text || '');
  return m ? m[1] : '';
}
/** Các mẫu Gemini hợp với tài khoản miễn phí, mẫu nên thử trước đứng đầu: Flash chính thức mới nhất, rồi các bản Flash cũ hơn, rồi Flash-Lite.
 *  Các bản Pro thường không có hạn mức miễn phí; bản mới nhất hay quá tải nên luôn có mẫu dự phòng. */
/** Mẫu ưu tiên làm mặc định khi khóa có và mẫu đang trả lời được (chủ dự án chọn, 16/12/2026) */
const GEMINI_FIRST = ['gemini-4-hydrogen'];
export function geminiCandidates(models: ModelInfo[]): string[] {
  const ok = models.filter((m) => /^gemini-[\d.]+-flash/.test(m.id) && !/preview|exp|latest|-\d{3,}$/.test(m.id));
  const ver = (id: string) => parseFloat(/^gemini-([\d.]+)/.exec(id)?.[1] ?? '0');
  const by = (a: ModelInfo, b: ModelInfo) => ver(b.id) - ver(a.id);
  const main = ok.filter((m) => !/lite/.test(m.id)).sort(by), lite = ok.filter((m) => /lite/.test(m.id)).sort(by);
  const first = GEMINI_FIRST.filter((id) => models.some((m) => m.id === id));
  const list = [...first, ...[...main.slice(0, 4), ...lite.slice(0, 2)].map((m) => m.id)];
  return list.length ? list : models.slice(0, 1).map((m) => m.id);
}
type Webview = { postMessage(m: string): void; addEventListener(t: 'message', h: (e: MessageEvent) => void): void; removeEventListener(t: 'message', h: (e: MessageEvent) => void): void };
const webview = (window as unknown as { chrome?: { webview?: Webview } }).chrome?.webview;
/** Vỏ Windows tự đọc bộ nhớ tạm và chỉ trả về khóa Gemini (không trả nội dung khác) */
const SHELL_CLIP = !!webview && !!(window as unknown as { __GL_CLIP__?: number }).__GL_CLIP__;
let clipSeq = 0;
let clipDenied = false;
/** Khóa Gemini đang nằm trong bộ nhớ tạm ('' nếu không có hoặc không đọc được) */
export function clipboardGeminiKey(): Promise<string> {
  if (SHELL_CLIP) return new Promise((resolve) => {
    const id = 'c' + Date.now().toString(36) + (++clipSeq).toString(36);
    const timer = setTimeout(() => { webview!.removeEventListener('message', h); resolve(''); }, 3000);
    function h(e: MessageEvent) {
      const m = e.data as { type?: string; id?: string; key?: string };
      if (m?.type !== 'clip-reply' || m.id !== id) return;
      clearTimeout(timer); webview!.removeEventListener('message', h);
      resolve(findGeminiKey(m.key ?? ''));
    }
    webview!.addEventListener('message', h);
    webview!.postMessage(JSON.stringify({ type: 'clip-read', id }));
  });
  // Trình duyệt / vỏ đời cũ: hỏi quyền một lần, bị từ chối thì thôi (người dùng tự dán khóa)
  if (clipDenied || !navigator.clipboard?.readText || !document.hasFocus()) return Promise.resolve('');
  return navigator.clipboard.readText().then(findGeminiKey, () => { clipDenied = true; return ''; });
}
