// Kho hướng dẫn theo từng phân hệ cho Trợ lý AI: tra cứu thao tác giao diện và khả năng AI tự thao tác.
import type Anthropic from '@anthropic-ai/sdk';
import wordGuide from './guides/word.md?raw';
import excelGuide from './guides/excel.md?raw';
import slidesGuide from './guides/slides.md?raw';
import pdfGuide from './guides/pdf.md?raw';
import imageGuide from './guides/image.md?raw';
import archiveGuide from './guides/archive.md?raw';
import generalGuide from './guides/general.md?raw';

export const GUIDE_TOPICS = ['word', 'excel', 'slides', 'pdf', 'image', 'archive', 'general', 'all'] as const;
export type GuideTopic = (typeof GUIDE_TOPICS)[number];

const GUIDES: Record<Exclude<GuideTopic, 'all'>, string> = {
  word: wordGuide,
  excel: excelGuide,
  slides: slidesGuide,
  pdf: pdfGuide,
  image: imageGuide,
  archive: archiveGuide,
  general: generalGuide,
};

export const GUIDE_SYSTEM_NOTE = `You have the \`read_app_guide\` tool containing official GreenLight Office manuals per module (word, excel, slides, pdf, image, archive, general).
- When the user asks how to use any feature, button, menu, shortcut, or asks whether AI can perform an operation in GreenLight Office, call \`read_app_guide\` first so your answer matches the exact UI and real capabilities.
- Whenever the user asks you to perform a supported operation in the active editor, execute it directly using your editor tools rather than only giving instructions.`;

export const GUIDE_TOOL: Anthropic.Beta.BetaTool = {
  name: 'read_app_guide',
  description:
    'Read the official GreenLight Office user & AI-capability manual for a module (word, excel, slides, pdf, image, archive, general, or all). Optionally pass a keyword query to focus on matching sections.',
  input_schema: {
    type: 'object',
    properties: {
      topic: { type: 'string', enum: [...GUIDE_TOPICS] },
      query: { type: 'string', description: 'Optional keyword(s) to filter sections, e.g. "ký số", "hoạt ảnh", "tách nền"' },
    },
    required: ['topic'],
    additionalProperties: false,
  },
  eager_input_streaming: true,
};

function fold(s: string) {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function filterSections(doc: string, query: string): string | null {
  const words = fold(query)
    .split(/[\s,;/]+/)
    .filter((w) => w.length >= 2);
  if (!words.length) return null;
  const blocks = doc.split(/(?=^#{2,3}\s)/m);
  const head = blocks[0] || '';
  const hits = blocks.slice(1).filter((b) => {
    const f = fold(b);
    return words.some((w) => f.includes(w));
  });
  return hits.length ? `${head.trim()}\n\n${hits.join('\n').trim()}` : null;
}

export function runGuideTool(input: Record<string, unknown>): string {
  const rawTopic = typeof input.topic === 'string' ? input.topic : 'general';
  const topic: GuideTopic = (GUIDE_TOPICS as readonly string[]).includes(rawTopic) ? (rawTopic as GuideTopic) : 'general';
  const query = typeof input.query === 'string' ? input.query.trim() : '';

  if (topic === 'all') {
    const allDocs = (Object.keys(GUIDES) as Exclude<GuideTopic, 'all'>[]).map((k) => GUIDES[k]);
    if (!query) return allDocs.join('\n\n---\n\n');
    const matched = allDocs.map((d) => filterSections(d, query)).filter((x): x is string => !!x);
    return matched.length ? matched.join('\n\n---\n\n') : allDocs.join('\n\n---\n\n');
  }

  const doc = GUIDES[topic];
  if (query) {
    const filtered = filterSections(doc, query);
    if (filtered) return filtered;
  }
  return doc;
}
