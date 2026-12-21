// Trang chủ dạng bảng điều khiển: lời chào + cảm ơn (số ngày dùng, số lần mở), mã thiết bị, thời tiết,
// phần cứng của chính máy này (CPU, RAM, ổ đĩa, mạng), tạo mới nhanh và danh sách tệp gần đây (cột phải).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { t, lang, dateLocale } from './i18n';
import { KIND_META, formatOf } from './formats';
import { FileBadge, Icon, fmtSize, type Shared } from './App';
import { deviceCode, deviceId, localUsage, mergeServerUsage, type LocalUsage } from './device';
import { readSysInfo, type SysInfo } from './sysinfo';
import { CITIES, cachedWeather, fetchWeather, getCity, searchCity, setCity, skyName, skyOf, weatherOff, setWeatherOff, type City, type Sky, type Weather } from './weather';
import { getServer } from './converter';
import { CURRENT_VERSION } from './update';
import { fmtTok } from './usageChart';

const num = (n: number, d = 0) => n.toLocaleString(dateLocale, { maximumFractionDigits: d });
const bytes = (b: number) => (b >= 2 ** 40 ? `${num(b / 2 ** 40, 1)} TB` : b >= 2 ** 30 ? `${num(b / 2 ** 30, 1)} GB` : b >= 2 ** 20 ? `${num(b / 2 ** 20, 0)} MB` : `${num(b / 1024, 0)} KB`);
/** "17,8 / 31,9 GB": cùng đơn vị của số lớn */
const pair = (a: number, b: number) => { const u = b >= 2 ** 40 ? 40 : b >= 2 ** 30 ? 30 : 20; const n = (x: number) => num(x / 2 ** u, 1); return `${n(a)} / ${n(b)} ${u === 40 ? 'TB' : u === 30 ? 'GB' : 'MB'}`; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const rate = (b: number | null | undefined) => (b == null ? '–' : b >= 2 ** 20 ? `${num(b / 2 ** 20, 1)} MB/s` : b >= 1024 ? `${num(b / 1024, 0)} KB/s` : `${num(b, 0)} B/s`);
const level = (p: number) => (p >= 90 ? 'bad' : p >= 75 ? 'warn' : 'good');
const DAY = 86400e3;
function dur(sec: number) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? t('{d} days {h} h', { d, h }) : h ? t('{h} h {m} min', { h, m }) : t('{m} min', { m });
}

const Card = ({ title, extra, children, cls = '' }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; cls?: string }) => (
  <section className={`hd-card ${cls}`}>{(title || extra) && <div className="hd-card-h"><h3>{title}</h3>{extra}</div>}{children}</section>
);

/* ---------------- Biểu tượng thời tiết (SVG tự vẽ) ---------------- */
function SkyIcon({ sky, day, s = 64 }: { sky: Sky; day: boolean; s?: number }) {
  const sun = <g><circle cx="24" cy="24" r="9" fill="#ffc83d" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <line key={a} x1="24" y1="9" x2="24" y2="5" stroke="#ffc83d" strokeWidth="3" strokeLinecap="round" transform={`rotate(${a} 24 24)`} />)}</g>;
  const moon = <path d="M30 10a13 13 0 1 0 10 19A11 11 0 0 1 30 10z" fill="#ffe08a" />;
  const cloud = (fill: string, dx = 0, dy = 0) => <path transform={`translate(${dx} ${dy})`} d="M20 50h26a10 10 0 0 0 0-20 14 14 0 0 0-27-2A11 11 0 0 0 20 50z" fill={fill} />;
  const drops = (n: number, c = '#5aa9ff') => Array.from({ length: n }, (_, i) => <line key={i} x1={24 + i * 8} y1="54" x2={21 + i * 8} y2="61" stroke={c} strokeWidth="3" strokeLinecap="round" />);
  let body: ReactNode;
  switch (sky) {
    case 'clear': body = day ? <g transform="translate(8 8)">{sun}</g> : <g transform="translate(6 6)">{moon}</g>; break;
    case 'partly': body = <>{day ? <g transform="translate(-2 -4)">{sun}</g> : <g transform="translate(-4 -6)">{moon}</g>}{cloud('#f4f7fb', 4, 6)}</>; break;
    case 'cloudy': body = <>{cloud('#c9d3df', -6, -6)}{cloud('#eef2f7', 2, 4)}</>; break;
    case 'fog': body = <>{cloud('#dbe2ea', 0, -6)}{[46, 53, 60].map((y) => <line key={y} x1="12" y1={y} x2="56" y2={y} stroke="#b9c4d1" strokeWidth="3" strokeLinecap="round" />)}</>; break;
    case 'drizzle': body = <>{cloud('#e3e9f1', 0, -6)}{drops(3, '#7dbbff')}</>; break;
    case 'rain': body = <>{cloud('#b8c4d3', 0, -6)}{drops(4)}</>; break;
    case 'storm': body = <>{cloud('#8f9db0', 0, -8)}<path d="M36 44l-8 11h7l-4 10 11-14h-7l4-7z" fill="#ffd23f" /></>; break;
    case 'snow': body = <>{cloud('#e8eef5', 0, -6)}{[24, 34, 44].map((x) => <circle key={x} cx={x} cy="56" r="2.6" fill="#fff" stroke="#a9c7e8" />)}</>; break;
  }
  return <svg width={s} height={s} viewBox="0 0 68 68" aria-hidden="true">{body}</svg>;
}

/* ---------------- Thời tiết ---------------- */
function WeatherCard() {
  const [off, setOff] = useState(weatherOff());
  const [w, setW] = useState<Weather | null>(cachedWeather());
  const [err, setErr] = useState('');
  const [pick, setPick] = useState(false);
  const [city, setCityS] = useState<City>(getCity());
  const load = (force = false) => { setErr(''); fetchWeather(force).then(setW, () => setErr(t('Cannot load the weather. Check the Internet connection.'))); };
  useEffect(() => {
    if (off) return;
    load();
    const id = setInterval(() => load(), 30 * 60e3);
    return () => clearInterval(id);
  }, [city, off]);
  const choose = (c: City) => { setCity(c); setCityS(c); setW(null); setPick(false); };

  if (off) return (
    <Card cls="hd-wx hd-wx-off">
      <div className="hd-wx-offtxt">{t('Weather is turned off.')} <button className="hd-link" onClick={() => { setWeatherOff(false); setOff(false); }}>{t('Turn on')}</button></div>
    </Card>
  );
  const sky = w ? skyOf(w.code) : 'partly';
  const day = w ? w.day : true;
  return (
    <section className={`hd-card hd-wx sky-${sky} ${day ? 'day' : 'night'}`}>
      <div className="hd-wx-top">
        <button className="hd-wx-city" onClick={() => setPick((p) => !p)} title={t('Change city')}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></svg>
          {city.name} <span className="hd-caret">▾</span>
        </button>
        <span className="hd-wx-date">{cap(new Date().toLocaleDateString(dateLocale, { weekday: 'long', day: 'numeric', month: 'numeric' }))}</span>
      </div>
      {pick && <CityPicker onPick={choose} onClose={() => setPick(false)} onOff={() => { setWeatherOff(true); setOff(true); setPick(false); }} />}
      {w ? (
        <>
          <div className="hd-wx-now">
            <SkyIcon sky={sky} day={day} s={76} />
            <div className="hd-wx-temp">{Math.round(w.temp)}<sup>°C</sup></div>
            <div className="hd-wx-desc">
              <b>{skyName(w.code)}</b>
              <span>{t('Feels like {n}°', { n: Math.round(w.feels) })}</span>
              <span>{t('Humidity {n}%', { n: Math.round(w.humidity) })} · {t('Wind {n} km/h', { n: Math.round(w.wind) })}</span>
            </div>
          </div>
          <div className="hd-wx-days">
            {w.daily.slice(0, 5).map((d, i) => (
              <div key={d.date} className="hd-wx-day" title={skyName(d.code)}>
                <span>{i === 0 ? t('Today') : cap(new Date(d.date + 'T12:00').toLocaleDateString(dateLocale, { weekday: 'short' }))}</span>
                <SkyIcon sky={skyOf(d.code)} day s={30} />
                <b>{Math.round(d.max)}°</b><em>{Math.round(d.min)}°</em>
                {d.rain != null && d.rain >= 30 && <small>💧{d.rain}%</small>}
              </div>
            ))}
          </div>
        </>
      ) : <div className="hd-wx-load">{err || t('Loading weather…')}{err && <button className="hd-link" onClick={() => load(true)}>{t('Try again')}</button>}</div>}
      <a className="hd-wx-src" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">{t('Weather data by Open-Meteo.com')}</a>
    </section>
  );
}

function CityPicker({ onPick, onClose, onOff }: { onPick: (c: City) => void; onClose: () => void; onOff: () => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<City[] | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    setTimeout(() => document.addEventListener('mousedown', h));
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, []);
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
  const local = useMemo(() => CITIES.filter((c) => !q.trim() || norm(c.name).includes(norm(q.trim()))), [q]);
  const search = async () => {
    if (q.trim().length < 2) return;
    setBusy(true);
    try { setFound(await searchCity(q)); } catch { setFound([]); } finally { setBusy(false); }
  };
  return (
    <div className="hd-city" ref={box}>
      <form onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input autoFocus value={q} placeholder={t('Find a city…')} onChange={(e) => { setQ(e.target.value); setFound(null); }} />
        <button className="btn" disabled={busy || q.trim().length < 2}>{busy ? '…' : t('Search')}</button>
      </form>
      <div className="hd-city-list">
        {(found ?? local).map((c) => (
          <button key={`${c.name}${c.lat}`} onClick={() => onPick(c)}>{c.name}{c.region && <small>{c.region}</small>}</button>
        ))}
        {found && !found.length && <div className="hd-muted">{t('No city found')}</div>}
        {!found && !local.length && <div className="hd-muted">{t('Press Search to look it up online')}</div>}
      </div>
      <button className="hd-link hd-city-off" onClick={onOff}>{t('Turn off weather')}</button>
    </div>
  );
}

/* ---------------- Lời cảm ơn + số liệu sử dụng ---------------- */
function Thanks({ usage }: { usage: LocalUsage }) {
  const h = new Date().getHours();
  const days = Math.max(1, Math.floor((Date.now() - usage.first) / DAY) + 1);
  return (
    <section className="hd-hero">
      <div className="hd-hero-txt">
        <h1>{t(h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening')}</h1>
        <p>{t('Thank you for using GreenLight Office!')}</p>
        <span className="hd-hero-sub">{t('With you since {d}', { d: new Date(usage.first).toLocaleDateString(dateLocale) })} · {t('Version {v}', { v: CURRENT_VERSION })}</span>
      </div>
      <div className="hd-hero-stats">
        <div><b>{num(days)}</b><span>{t('days of use')}</span></div>
        <div><b>{num(usage.launches)}</b><span>{t('times opened')}</span></div>
        <div><b>{num(usage.opens)}</b><span>{t('files opened')}</span></div>
      </div>
    </section>
  );
}

/* ---------------- Mã thiết bị + token AI tặng ---------------- */
function DeviceCard() {
  const code = deviceCode();
  const [copied, setCopied] = useState(false);
  const [ai, setAi] = useState<{ enabled: boolean; grant: number; remaining: number; blocked: boolean } | null>(null);
  useEffect(() => {
    fetch(`${getServer()}/api/ai/status?device=${deviceId()}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) })
      .then((r) => (r.ok ? r.json() : null)).then((j) => j && setAi(j)).catch(() => {});
  }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(code); } catch {
      const ta = document.createElement('textarea'); ta.value = code; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  };
  const p = ai && ai.grant ? Math.min(100, (ai.remaining / ai.grant) * 100) : 0;
  return (
    <Card cls="hd-dev" title={t('Your device code')}>
      <div className="hd-code">
        <span className="mono-code">{code}</span>
        <button className="btn" onClick={copy}>{copied ? t('Copied') : t('Copy')}</button>
      </div>
      <p className="hd-muted">{t('Give this code to GreenLight support when you send feedback or ask for more AI tokens. It is random and does not identify you.')}</p>
      {ai?.enabled && !ai.blocked && (
        <div className="hd-ai">
          <div className="hd-res-h"><span>{t('AI tokens granted by GreenLight')}</span><b>{fmtTok(ai.remaining)} / {fmtTok(ai.grant)}</b></div>
          <div className="hd-track"><i className={p < 10 ? 'bad' : p < 25 ? 'warn' : 'good'} style={{ width: `${Math.max(1.5, p)}%` }} /></div>
        </div>
      )}
    </Card>
  );
}

/* ---------------- Hệ thống: phần cứng của máy này ---------------- */
function Ring({ p, label, value, sub }: { p: number | null; label: string; value: string; sub?: string }) {
  const R = 30, L = 2 * Math.PI * R, v = p == null ? 0 : Math.max(0, Math.min(100, p));
  return (
    <div className="hd-ring">
      <svg width="80" height="80" viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r={R} className="hd-ring-bg" />
        <circle cx="40" cy="40" r={R} fill="none" className={`hd-ring-fg ${level(v)}`} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(L * v) / 100} ${L}`} transform="rotate(-90 40 40)" />
        <text x="40" y="45" textAnchor="middle" className="hd-ring-t">{p == null ? '–' : `${num(v)}%`}</text>
      </svg>
      <div><div className="hd-lbl">{label}</div><b>{value}</b>{sub && <div className="hd-muted">{sub}</div>}</div>
    </div>
  );
}
/** Biểu đồ nhỏ các lần đọc gần nhất */
function Spark({ pts, color, fill = true }: { pts: number[]; color: string; fill?: boolean }) {
  if (pts.length < 2) return <svg className="hd-spark" viewBox="0 0 100 28" />;
  const max = Math.max(1, ...pts), W = 100, H = 28;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (pts.length - 1)) * W},${H - (v / max) * (H - 2) - 1}`).join(' ');
  return <svg className="hd-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">{fill && <path d={`${d} L${W},${H} L0,${H} Z`} fill={color} opacity=".14" />}<path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" /></svg>;
}

function SystemCard() {
  const [s, setS] = useState<SysInfo | null>(null);
  const [hist, setHist] = useState<{ cpu: number[]; rx: number[]; tx: number[] }>({ cpu: [], rx: [], tx: [] });
  useEffect(() => {
    let alive = true, timer = 0;
    const tick = async () => {
      const v = await readSysInfo();
      if (!alive) return;
      setS(v);
      const push = (a: number[], x: number | null | undefined) => (x == null ? a : [...a, x].slice(-40));
      setHist((h) => ({ cpu: push(h.cpu, v.cpu), rx: push(h.rx, v.net?.rx), tx: push(h.tx, v.net?.tx) }));
      // Chỉ đọc khi cửa sổ đang hiện; vỏ Windows đọc lại mỗi 2 giây
      if (v.source === 'shell') timer = window.setTimeout(tick, document.hidden ? 10000 : 2000);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, []);
  if (!s) return <Card cls="hd-sys" title={t('System')}><div className="hd-muted">…</div></Card>;
  const memP = s.memTotal && s.memUsed != null ? (s.memUsed / s.memTotal) * 100 : null;
  const disks = s.disks ?? [];
  const sys = disks.find((d) => /^C:?$/i.test(d.name)) ?? disks[0];
  const diskP = sys ? ((sys.total - sys.free) / sys.total) * 100 : null;
  const worst = Math.max(s.cpu ?? 0, memP ?? 0, diskP ?? 0);
  const st = s.source === 'browser' ? 'unknown' : level(worst);
  const stText = st === 'good' ? t('Running smoothly') : st === 'warn' ? t('Busy') : st === 'bad' ? t('Overloaded') : t('Limited info');
  return (
    <Card cls="hd-sys" title={t('System')} extra={<span className="hd-muted">{s.source === 'shell' ? t('This computer · updates every 2 s') : t('Browser · limited details')}</span>}>
      <div className="hd-sys-top">
        <div className="hd-sys-st">
          <span className={`hd-st ${st}`}>{st === 'good' ? '✓' : st === 'unknown' ? 'i' : '!'}</span>
          <div>
            <div className="hd-lbl">{t('Status')}</div>
            <div className="hd-mid">{stText}</div>
            <div className="hd-muted" title={s.os}>{(s.os || navigator.platform).replace(/\s*\(\d+\)$/, '')}{s.arch ? ` · ${s.arch}` : ''}</div>
            {s.uptime != null && <div className="hd-muted">{t('Computer on for {d}', { d: dur(s.uptime) })}</div>}
          </div>
        </div>
        <Ring p={s.cpu ?? null} label={t('CPU')} value={s.cores ? t('{n} threads', { n: s.cores }) : '–'} sub={s.cpuName || undefined} />
        <Ring p={memP} label={t('RAM')} value={s.memTotal ? (s.memUsed != null ? pair(s.memUsed, s.memTotal) : `≈ ${bytes(s.memTotal)}`) : '–'} sub={s.memTotal && s.memUsed != null ? t('{f} free', { f: bytes(s.memTotal - s.memUsed) }) : undefined} />
        <Ring p={diskP} label={sys ? t('Disk {n}', { n: sys.name === 'Browser storage' ? '' : sys.name }) : t('Disk')} value={sys ? pair(sys.total - sys.free, sys.total) : '–'} sub={sys ? t('{f} free', { f: bytes(sys.free) }) : undefined} />
      </div>
      <div className="hd-sys-bottom">
        <div className="hd-net">
          <div className="hd-res-h"><span>{t('Network')}{s.net?.name ? ` · ${s.net.name}` : ''}</span>
            <span className={`hd-pill ${s.net?.online === false ? 'bad' : 'good'}`}>{s.net?.online === false ? t('Offline') : t('Online')}</span></div>
          <div className="hd-net-rates"><span><i className="rx" />↓ {rate(s.net?.rx)}</span><span><i className="tx" />↑ {rate(s.net?.tx)}</span>
            {!!s.net?.speed && <span className="hd-muted">{t('Link {n}', { n: s.net.speed >= 1e9 ? `${num(s.net.speed / 1e9, 1)} Gbps` : `${num(s.net.speed / 1e6)} Mbps` })}</span>}</div>
          <div className="hd-sparks"><Spark pts={hist.rx} color="var(--hd-s1)" fill={false} /><Spark pts={hist.tx} color="var(--hd-s2)" fill={false} /></div>
        </div>
        {disks.length > 1 && (
          <div className="hd-disks">
            {disks.map((d) => {
              const p = ((d.total - d.free) / d.total) * 100;
              return (
                <div key={d.name} className="hd-disk">
                  <div className="hd-res-h"><span>{d.name}{d.label ? ` ${d.label}` : ''}</span><span className="hd-muted">{t('{f} free of {t}', { f: bytes(d.free), t: bytes(d.total) })}</span></div>
                  <div className="hd-track"><i className={level(p)} style={{ width: `${Math.max(1.5, p)}%` }} /></div>
                </div>
              );
            })}
          </div>
        )}
        {s.source === 'shell' && hist.cpu.length > 1 && (
          <div className="hd-cpu-spark"><div className="hd-res-h"><span>{t('CPU')}</span><span className="hd-muted">{t('last {n} s', { n: hist.cpu.length * 2 })}</span></div><Spark pts={hist.cpu} color="var(--hd-s3)" /></div>
        )}
      </div>
    </Card>
  );
}

/* ---------------- Tạo mới nhanh ---------------- */
function QuickNew({ onNew, onOpen }: Pick<Shared, 'onNew' | 'onOpen'>) {
  return (
    <Card cls="hd-new" title={t('Create new')}>
      <div className="hd-new-row">
        {(['writer', 'sheets', 'slides', 'archive'] as const).map((k) => (
          <button key={k} className="hd-new-btn" onClick={() => onNew(k)} style={{ ['--k' as string]: KIND_META[k].color }}>
            <span className="hd-new-ico">{KIND_META[k].letter}</span>
            {t(k === 'writer' ? 'Blank document' : k === 'sheets' ? 'Blank workbook' : k === 'slides' ? 'Blank presentation' : 'Blank archive (.zip)')}
          </button>
        ))}
        <button className="hd-new-btn open" onClick={onOpen}><span className="hd-new-ico"><Icon n="open" s={18} /></span>{t('Open a file…')}</button>
      </div>
    </Card>
  );
}

/* ---------------- Tệp gần đây (cột phải) ---------------- */
function RecentList({ recent, onRecent, onRemoveRecent, onAll }: Pick<Shared, 'recent' | 'onRecent' | 'onRemoveRecent'> & { onAll: () => void }) {
  const today = new Date().toDateString();
  return (
    <Card cls="hd-recent" title={t('Recent Documents')} extra={recent.length > 0 && <button className="hd-link" onClick={onAll}>{t('See all')}</button>}>
      {recent.length === 0
        ? <div className="hd-empty">{t('No recent files. Click Open (Ctrl+O) or drag Word, Excel, PowerPoint or PDF files into this window.')}</div>
        : (
          <ul className="hd-files">
            {recent.slice(0, 14).map((r) => {
              const fmt = formatOf(r.name), d = new Date(r.openedAt);
              const when = d.toDateString() === today ? d.toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'numeric' });
              return (
                <li key={r.id} onClick={() => onRecent(r)} title={r.path || r.name}>
                  {fmt && <FileBadge fmt={fmt} size={30} />}
                  <div className="hd-file-b"><b>{r.name}</b><span>{fmt && t(fmt.label)} · {fmtSize(r.size)}</span></div>
                  <span className="hd-file-t">{when}</span>
                  <button className="x" title={t('Remove from list')} onClick={(e) => { e.stopPropagation(); onRemoveRecent(r); }}><Icon n="close" s={12} /></button>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}

export function HomeDashboard({ onAll, ...sh }: Shared & { onAll: () => void }) {
  const [usage, setUsage] = useState<LocalUsage>(localUsage());
  useEffect(() => { void mergeServerUsage().then(setUsage); }, []);
  return (
    <div className={`hd lang-${lang}`}>
      <div className="hd-main">
        <Thanks usage={usage} />
        <SystemCard />
        <div className="hd-row2">
          <QuickNew onNew={sh.onNew} onOpen={sh.onOpen} />
          <DeviceCard />
        </div>
      </div>
      <div className="hd-side">
        <WeatherCard />
        <RecentList recent={sh.recent} onRecent={sh.onRecent} onRemoveRecent={sh.onRemoveRecent} onAll={onAll} />
      </div>
    </div>
  );
}
