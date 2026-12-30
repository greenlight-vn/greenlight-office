import { useEffect, useRef, useState } from 'react';
import { t, dateLocale } from './i18n';
import { getUpdateServer } from './converter';
import { CURRENT_VERSION, IS_LINUX, canGoBack, fetchLatest, hasUpdate, installViaShell, onAskUpdate, type Release, type ShellEvent } from './update';

const RETRY_MS = 5 * 60e3;      // kiểm tra lại khi lần trước không kết nối được
const RECHECK_MS = 30 * 60e3;   // kiểm tra định kỳ khi app mở lâu

type Phase = 'closed' | 'prompt' | 'progress' | 'error';

/**
 * Thông báo cập nhật, chỉ dùng trong app Windows (bản web và app di động không báo cập nhật):
 * - Lúc mở app kiểm tra được và có bản mới -> hiện khung thông báo.
 * - Không kiểm tra được lúc mở (mất mạng...), hoặc người dùng chọn "Để sau" -> tự kiểm tra lại,
 *   có bản mới thì hiện chuông ở góc trên bên phải; bấm vào để xem nội dung và cập nhật.
 * - Đổi kênh hoặc bấm nút ở Tùy chọn > Kênh cập nhật (askUpdate) -> kiểm tra lại ngay theo kênh mới.
 */
export function UpdateCenter({ hasUnsaved }: { hasUnsaved: () => boolean }) {
  const [rel, setRel] = useState<Release | null>(null);
  // Có gì để mời cài không: bản mới, hoặc bản ổn định muốn quay về
  const [offer, setOffer] = useState(false);
  const [phase, setPhase] = useState<Phase>('closed');
  const [progress, setProgress] = useState<{ received: number; total: number } | null>(null);
  const [stage, setStage] = useState('');
  const [err, setErr] = useState('');
  // Đang mời cài lại bản ổn định thấp hơn bản đang chạy (không phải bản mới nên không hiện chuông)
  const [back, setBack] = useState(false);
  const stop = useRef<() => void>(() => {});

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let seq = 0;
    const check = async (why: 'start' | 'timer' | 'asked' | 'back') => {
      const my = ++seq;
      clearTimeout(timer);
      let ok = true;
      try {
        const r = await fetchLatest();
        // Vừa đổi kênh trong lúc chờ: câu trả lời này là của kênh cũ
        if (!alive || my !== seq) return;
        const goBack = why === 'back' && canGoBack(r);
        const has = goBack || hasUpdate(r);
        setRel(r); setOffer(has); setBack(goBack);
        // Tự bật khung thông báo ở lần kiểm tra đầu tiên khi mở app (và chưa bỏ qua bản này trong phiên), hoặc khi người dùng vừa yêu cầu
        if (has && (why === 'asked' || goBack || (why === 'start' && sessionStorage.getItem('gl.update.later') !== r!.version))) setPhase('prompt');
      } catch { ok = false; }
      if (alive && my === seq) timer = setTimeout(() => check('timer'), ok ? RECHECK_MS : RETRY_MS);
    };
    check('start');
    const off = onAskUpdate((goBack) => {
      // Bỏ ngay thông báo của kênh cũ, để mất mạng cũng không mời cài nhầm bản thử nghiệm
      setPhase('closed'); setRel(null); setOffer(false); setBack(false);
      void check(goBack ? 'back' : 'asked');
    });
    return () => { alive = false; clearTimeout(timer); off(); stop.current(); };
  }, []);

  if (!rel || !offer) return null;

  const later = () => {
    setPhase('closed');
    if (back) { setOffer(false); setBack(false); } else sessionStorage.setItem('gl.update.later', rel.version);
  };
  const beta = rel.channel === 'beta';
  const start = () => {
    if (hasUnsaved() && !confirm(t('Some documents have unsaved changes. Save them first, or continue and lose the changes?'))) return;
    setErr(''); setProgress(null); setPhase('progress');
    setStage(t('Downloading update…'));
    stop.current = installViaShell(rel, (e: ShellEvent) => {
      if (e.type === 'update-progress') setProgress({ received: e.received, total: e.total });
      if (e.type === 'update-stage') setStage(t(e.stage === 'verifying' ? 'Verifying package…' : e.stage === 'installing' ? 'Installing…' : 'Restarting GreenLight Office…'));
      if (e.type === 'update-error') { setErr(e.message); setPhase('error'); stop.current(); }
    });
  };
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : null;
  const mb = (b: number) => (b / 1048576).toFixed(1);

  return (
    <>
      {!back && <button className="upd-bell" title={t('A new update is available')} onClick={() => setPhase('prompt')}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        <span className="upd-dot" />
        <span className="upd-bell-txt">{t('Update {v}', { v: rel.version })}</span>
      </button>}
      {phase !== 'closed' && (
        <div className="upd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && phase === 'prompt') later(); }}>
          <div className="dialog upd-dlg" role="dialog" aria-modal="true">
            <div className="dlg-title">{t('GreenLight Office Update')}
              {phase !== 'progress' && <button className="x" onClick={later} aria-label={t('Close')}>✕</button>}
            </div>
            <div className="upd-head">
              <img src="/logo-mark.png" alt="" width={44} height={44} />
              <div>
                <b>{back ? t('Return to stable version {v}', { v: rel.version }) : t('A new version is available: {v}', { v: rel.version })}</b>{beta && <span className="upd-beta">{t('Beta')}</span>}
                <div className="muted">{t('Current version: {v}', { v: CURRENT_VERSION })} · {new Date(rel.publishedAt).toLocaleDateString(dateLocale)}</div>
              </div>
            </div>
            <div className="upd-notes-h">{t("What's new")}</div>
            <div className="upd-notes">{rel.notes || '—'}</div>
            {phase === 'progress' && (
              <div className="upd-prog">
                <div className="upd-stage">{stage}</div>
                <div className="upd-bar"><i style={{ width: `${pct ?? 8}%` }} className={pct == null ? 'indet' : ''} /></div>
                <div className="muted">{progress ? `${mb(progress.received)} / ${mb(progress.total)} MB${pct != null ? ` · ${pct}%` : ''}` : ''}</div>
              </div>
            )}
            {phase === 'error' && <div className="upd-err">{t('Update failed: {e}', { e: err })}</div>}
            <div className="dlg-btns">
              {phase === 'prompt' && <>
                <span className="dlg-msg muted">{IS_LINUX ? t('Download the new version and install it over this one. Your settings are kept.') : back ? t('The app will close and reopen with the stable version. Your settings are kept.') : t('The app will close and reopen automatically.')}</span>
                <button className="btn" onClick={later}>{t('Later')}</button>
                {IS_LINUX ? <a className="btn primary" style={{ textDecoration: 'none' }} href={new URL(rel.package!.url, getUpdateServer() + '/').href} target="_blank" rel="noreferrer" onClick={later}>{t('Open download page')}</a>
                  : <button className="btn primary" autoFocus onClick={start}>{back ? t('Install stable version') : t('Update now')}</button>}
              </>}
              {phase === 'error' && <>
                <a className="btn" href={rel.package ? new URL(rel.package.url, getUpdateServer() + '/').href : '#'} download>{t('Download installer')}</a>
                <button className="btn" onClick={later}>{t('Close')}</button>
                <button className="btn primary" onClick={start}>{t('Try again')}</button>
              </>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
