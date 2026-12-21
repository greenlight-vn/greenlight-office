// Biểu đồ token AI: cột theo ngày (một dãy, màu nhấn của chủ đề) và thanh hạn mức.
import { useMemo, useState } from 'react';
import { t, dateLocale } from './i18n';

/** 1 234 567 -> "1,23 Tr" / "1.23M" (gọn cho thẻ số liệu) */
export function fmtTok(n: number) {
  const vi = dateLocale.startsWith('vi');
  if (n >= 1e9) return `${(n / 1e9).toLocaleString(dateLocale, { maximumFractionDigits: 2 })}${vi ? ' Tỷ' : 'B'}`;
  if (n >= 1e6) return `${(n / 1e6).toLocaleString(dateLocale, { maximumFractionDigits: 2 })}${vi ? ' Tr' : 'M'}`;
  if (n >= 1e4) return `${(n / 1e3).toLocaleString(dateLocale, { maximumFractionDigits: 1 })}${vi ? ' N' : 'K'}`;
  return n.toLocaleString(dateLocale);
}
const niceMax = (v: number) => {
  if (v <= 0) return 1000;
  const p = 10 ** Math.floor(Math.log10(v)), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
};
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(dateLocale, { day: '2-digit', month: '2-digit' });

export function UsageBars({ data, height = 170 }: { data: { day: string; tokens: number }[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = height, L = 46, R = 8, T = 10, B = 22;
  const max = useMemo(() => niceMax(Math.max(...data.map((x) => x.tokens), 0)), [data]);
  const n = data.length || 1, slot = (W - L - R) / n, bw = Math.max(3, Math.min(16, slot - 2));
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, max / 2, max];
  const sum = data.reduce((a, x) => a + x.tokens, 0);
  const h = hover != null ? data[hover] : null;
  return (
    <div className="ub">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Tokens used per day')} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className={v === 0 ? 'ub-base' : 'ub-grid'} />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" className="ub-axis">{fmtTok(v)}</text>
          </g>
        ))}
        {data.map((x, i) => {
          const cx = L + slot * i + slot / 2, top = y(x.tokens), hgt = Math.max(0, y(0) - top);
          const r = Math.min(4, bw / 2, hgt);
          // Cột bo tròn 4px ở đầu, đáy vuông bám trục
          const d = hgt <= 0 ? '' : `M${cx - bw / 2},${y(0)} V${top + r} Q${cx - bw / 2},${top} ${cx - bw / 2 + r},${top} H${cx + bw / 2 - r} Q${cx + bw / 2},${top} ${cx + bw / 2},${top + r} V${y(0)} Z`;
          return (
            <g key={x.day}>
              {d && <path d={d} className={`ub-bar ${hover === i ? 'on' : ''}`} />}
              {(i % 5 === 0 || i === n - 1) && <text x={cx} y={H - 6} textAnchor="middle" className="ub-axis">{dayLabel(x.day)}</text>}
              {/* Vùng rê chuột rộng hơn cột */}
              <rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} />
            </g>
          );
        })}
      </svg>
      {h && hover != null && (
        <div className="ub-tip" style={{ left: `${((L + slot * hover + slot / 2) / W) * 100}%` }}>
          <b>{h.tokens.toLocaleString(dateLocale)}</b> {t('tokens')}<div>{new Date(`${h.day}T00:00:00`).toLocaleDateString(dateLocale, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' })}</div>
        </div>
      )}
      <div className="ub-foot">{t('Last 30 days: {n} tokens', { n: sum.toLocaleString(dateLocale) })}</div>
    </div>
  );
}

/** Thanh hạn mức: đã dùng / được tặng */
export function QuotaMeter({ used, grant }: { used: number; grant: number }) {
  const pct = grant > 0 ? Math.min(100, (used / grant) * 100) : 100;
  const state = pct >= 100 ? 'out' : pct >= 85 ? 'low' : '';
  return (
    <div className={`qm ${state}`} role="meter" aria-valuemin={0} aria-valuemax={grant} aria-valuenow={used}>
      <div className="qm-track"><span style={{ width: `${pct}%` }} /></div>
      <div className="qm-legend"><span>{t('{p}% used', { p: pct.toLocaleString(dateLocale, { maximumFractionDigits: 1 }) })}</span>
        {state === 'out' ? <span className="qm-warn">⚠ {t('Used up')}</span> : state === 'low' ? <span className="qm-warn">⚠ {t('Almost used up')}</span> : null}</div>
    </div>
  );
}
