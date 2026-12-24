// Rút gọn hội thoại với Trợ lý AI trước mỗi câu hỏi mới (khóa Claude của công ty hoặc khóa riêng).
//
// Mỗi câu hỏi gửi kèm bản chụp tài liệu hiện tại. Trước đây các bản chụp cũ, lời gọi công cụ và kết quả của mọi câu
// trước vẫn nằm trong hội thoại và được gửi lại ở TỪNG bước, nên một lượt gọi trung bình tới hơn 160.000 token.
// Câu hỏi mới đã có bản chụp mới nhất, nên phần cũ chỉ cần giữ: lời người dùng, tệp đính kèm, và lời trợ lý.
// Chỉ rút gọn giữa hai câu hỏi, không đụng tới hội thoại khi trợ lý đang làm dở (để còn dùng được bộ nhớ đệm prompt).
import type Anthropic from '@anthropic-ai/sdk';

type Msg = Anthropic.Beta.BetaMessageParam;
type Block = Anthropic.Beta.BetaContentBlockParam;

export function condenseHistory(history: Msg[], isSnapshot: (b: Block) => boolean): Msg[] {
  const out: Msg[] = [];
  let said: string[] = [], tools: string[] = [];
  const flush = () => {
    if (!out.length || out[out.length - 1].role !== 'user') { said = []; tools = []; return; }
    const note = tools.length ? `[Actions already done in the document for this request: ${[...new Set(tools)].join(', ')}]` : '';
    out.push({ role: 'assistant', content: [{ type: 'text', text: [...said, note].filter(Boolean).join('\n') || '[Done]' }] });
    said = []; tools = [];
  };
  for (const m of history) {
    const blocks: Block[] = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content ?? [];
    if (m.role === 'assistant') {
      for (const b of blocks) {
        if (b.type === 'text' && b.text.trim()) said.push(b.text.trim());
        else if (b.type === 'tool_use' && !b.name.startsWith('read_')) tools.push(b.name);
      }
      continue;
    }
    if (blocks.some((b) => b.type === 'tool_result')) continue;
    if (out.length) flush();
    const keep = blocks.filter((b) => !isSnapshot(b));
    out.push({ role: 'user', content: keep.length ? keep : [{ type: 'text', text: '[Earlier request]' }] });
  }
  if (out.length) flush();
  return out;
}
