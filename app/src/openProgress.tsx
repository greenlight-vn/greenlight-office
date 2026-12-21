// Thanh tiến trình khi mở tệp: hiện ngay lúc bấm mở (kể cả bấm đúp trong Explorer), đi qua từng bước
// đọc tệp → chuẩn bị tài liệu → nạp trình soạn → hiển thị, để người dùng biết app đang làm gì chứ không đứng im.
// Thanh chạy dần trong khoảng của bước hiện tại (càng gần cuối càng chậm lại) và nhảy sang khoảng sau khi đổi bước.
import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';

export type OpenStage = 'read' | 'prepare' | 'editor' | 'render';

const RANGE: Record<OpenStage, [number, number]> = {
  read: [3, 18], prepare: [18, 45], editor: [45, 88], render: [88, 99],
};
const LABEL: Record<OpenStage, string> = {
  read: 'Reading the file…', prepare: 'Preparing the document…', editor: 'Loading the editor…', render: 'Displaying the document…',
};

// Lúc bắt đầu mở từng tệp (theo tên), để thanh không chạy lại từ đầu khi chuyển từ màn chờ này sang màn chờ khác
const started = new Map<string, number>();
export function markOpenStart(name: string) { started.set(name.toLowerCase(), performance.now()); }
export function openElapsed(name: string): number {
  const s = started.get(name.toLowerCase());
  return s === undefined ? 0 : performance.now() - s;
}
export function clearOpenStart(name: string) { started.delete(name.toLowerCase()); }

/** Phần trăm của thanh: trong bước hiện tại, tiến dần về cuối khoảng theo thời gian đã ở bước đó (không bao giờ chạm cuối). */
function percent(stage: OpenStage, msInStage: number) {
  const [a, b] = RANGE[stage];
  return a + (b - a) * (1 - Math.exp(-msInStage / 2500));
}

function useTicker(ms: number) {
  const [, setN] = useState(0);
  useEffect(() => { const id = setInterval(() => setN((n) => n + 1), ms); return () => clearInterval(id); }, [ms]);
}

/** Thẻ tiến trình giữa vùng tài liệu. hint: dòng nhỏ giải thích thêm (vd. lần đầu lập danh sách phông chữ). */
export function OpenProgress({ name, stage, hint }: { name: string; stage: OpenStage; hint?: string }) {
  const since = useRef({ stage, at: performance.now() }).current;
  if (since.stage !== stage) { since.stage = stage; since.at = performance.now(); }
  useTicker(150);
  const inStage = performance.now() - since.at;
  const total = openElapsed(name) || inStage;
  const pct = percent(stage, inStage);
  const secs = Math.floor(total / 1000);
  return (
    <div className="open-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={t('Opening "{name}"…', { name })}>
      <div className="op-name" title={name}>{t('Opening "{name}"…', { name })}</div>
      <div className="op-bar"><div className="op-fill" style={{ width: `${pct}%` }} /></div>
      <div className="op-step">{t(LABEL[stage])}{secs >= 2 ? ` · ${t('{n}s', { n: secs })}` : ''}</div>
      {(hint || secs >= 8) && <div className="op-hint">{hint || t('Large or complex files can take a little longer.')}</div>}
    </div>
  );
}

/** Thanh mỏng ở mép trên khi trình soạn đã hiện nhưng tài liệu còn đang dựng (không che hộp thoại của trình soạn như hỏi mật khẩu). */
export function OpenProgressStrip() {
  const [at] = useState(() => performance.now());
  useTicker(150);
  const pct = percent('render', performance.now() - at);
  return <div className="open-strip" aria-hidden="true"><div className="op-fill" style={{ width: `${pct}%` }} /></div>;
}
