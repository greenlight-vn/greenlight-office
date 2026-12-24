// Trình quản lý tệp nén (.zip, .rar): xem cây thư mục, mở xem thẳng tệp bên trong, giải nén, thêm/xóa và nén tạo .zip mới.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { registerSaver, saveOut } from './disk';
import { createPortal } from 'react-dom';
import JSZip from 'jszip';
import { Archive } from 'libarchive.js';
import { combo } from './shortcuts';
import { extOf, formatOf, KIND_META, type FormatInfo } from './formats';
import { dateLocale, t } from './i18n';
import { IS_MOBILE_APP } from './mobile';
import { MobileBottomBar, MobileTopBar } from './mobileUi';
import { Backstage, Big, download, fmtSize, Group, Icon, QatButton, RibbonTabs, ShareButton, type Shared } from './App';

interface DocItem {
  id: string;
  name: string;
  data?: ArrayBuffer;
  fmt: FormatInfo;
}

interface ArchiveEntry {
  path: string;
  size: number | null;
  compressedSize: number | null;
  date: Date | null;
  getBytes: () => Promise<ArrayBuffer>;
}

interface RowItem {
  key: string;
  isDir: boolean;
  name: string;
  path: string;
  size: number | null;
  compressedSize: number | null;
  date: Date | null;
  count?: number;
  entry?: ArchiveEntry;
}

const normPath = (p: string) => p.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').replace(/\/{2,}/g, '/');

// Đọc .rar bằng libarchive (giấy phép BSD, chạy trong một worker riêng). Bộ đọc này mở được RAR4 và RAR5 thường,
// nhưng không giải mã được tệp .rar có mật khẩu.
let archiveReady = false;
function initArchive() {
  if (archiveReady) return;
  Archive.init({ getWorker: () => new Worker(new URL('libarchive.js/dist/worker-bundle.js', import.meta.url), { type: 'module' }) });
  archiveReady = true;
}

function isPwErr(e: unknown) {
  const s = `${(e as { reason?: string })?.reason ?? ''} ${(e as Error)?.message ?? e}`;
  return /PASSWORD|MISSING_PASSWORD|BAD_PASSWORD/i.test(s);
}

export function ArchiveWindow({ doc, active, qatEl, flash, shared, onClose, onDirty, onSaved, onOpenNested }: {
  doc: DocItem;
  active: boolean;
  qatEl: HTMLDivElement | null;
  flash: (m: string) => void;
  shared: Shared;
  onClose: () => void;
  onDirty: () => void;
  onSaved: (data: ArrayBuffer, name: string) => Promise<void>;
  onOpenNested: (name: string, data: ArrayBuffer) => Promise<void>;
}) {
  const isRarSource = extOf(doc.name) === 'rar';
  const [entries, setEntries] = useState<ArchiveEntry[]>([]);
  const [rawData, setRawData] = useState<ArrayBuffer | undefined>(doc.data);
  const [saveName, setSaveName] = useState(doc.name);
  const [convertedZip, setConvertedZip] = useState(false);
  const [cwd, setCwd] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(!!doc.data);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [pwModal, setPwModal] = useState(false);
  const [pwInput, setPwInput] = useState('');
  const [pwErr, setPwErr] = useState('');
  const [tab, setTab] = useState('home');
  const [backstage, setBackstage] = useState<'' | 'info' | 'saveas'>('');
  const [dragOver, setDragOver] = useState(false);
  const fileIn = useRef<HTMLInputElement>(null);
  const dirIn = useRef<HTMLInputElement>(null);

  const loadRar = useCallback(async (buf: ArrayBuffer, password?: string) => {
    initArchive();
    const noPw = () => new Error(t('Password-protected RAR archives are not supported. Extract it with another tool, or ask the sender for a .zip file.'));
    let reader;
    try { reader = await Archive.open(new File([buf], 'archive.rar')); } catch (e) { throw /pass|encrypt/i.test(String((e as Error)?.message ?? e)) ? noPw() : e; }
    if (password) await reader.usePassword(password);
    if ((await reader.hasEncryptedData()) === true) throw noPw();
    let files: { file: { name: string; size: number; lastModified: number; extract?: () => Promise<File> }; path: string }[];
    try { files = await reader.getFilesArray(); } catch (e) { throw /pass|encrypt/i.test(String((e as Error)?.message ?? e)) ? noPw() : e; }
    const cache = new Map<string, ArrayBuffer>();
    const out: ArchiveEntry[] = [];
    for (const f of files) {
      if (typeof f.file.extract !== 'function') continue;
      const p = normPath(`${f.path || ''}${f.file.name}`);
      if (!p) continue;
      // libarchive trả thời gian sửa đổi theo nano giây
      const ms = f.file.lastModified > 1e14 ? f.file.lastModified / 1e6 : f.file.lastModified;
      out.push({
        path: p,
        size: f.file.size ?? null,
        compressedSize: null,
        date: ms > 3e11 ? new Date(ms) : null,
        getBytes: async () => {
          const hit = cache.get(p);
          if (hit) return hit;
          let got: File;
          try { got = await f.file.extract!(); } catch (e) { throw /pass|encrypt|Prefix found/i.test(String((e as Error)?.message ?? e)) ? noPw() : new Error(t('Cannot extract "{name}"', { name: p })); }
          const ab = await got.arrayBuffer();
          cache.set(p, ab);
          return ab;
        },
      });
    }
    return out;
  }, []);

  const openArchive = useCallback(async (buf: ArrayBuffer | undefined, password?: string) => {
    if (!buf) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      if (isRarSource) {
        const list = await loadRar(buf, password);
        setEntries(list);
        setPwModal(false);
        setPwErr('');
      } else {
        const zip = await JSZip.loadAsync(buf);
        const list: ArchiveEntry[] = [];
        for (const obj of Object.values(zip.files)) {
          if (obj.dir) continue;
          const p = normPath(obj.name);
          if (!p) continue;
          const raw = (obj as unknown as { _data?: { uncompressedSize?: number; compressedSize?: number } })._data;
          list.push({
            path: p,
            size: typeof raw?.uncompressedSize === 'number' ? raw.uncompressedSize : null,
            compressedSize: typeof raw?.compressedSize === 'number' ? raw.compressedSize : null,
            date: obj.date ?? null,
            getBytes: () => obj.async('arraybuffer'),
          });
        }
        setEntries(list);
      }
    } catch (e) {
      if (isRarSource && isPwErr(e)) {
        setPwModal(true);
        setPwErr(password ? t('Wrong password. Please try again.') : '');
      } else {
        setErr(String((e as Error).message || e));
      }
    } finally {
      setLoading(false);
    }
  }, [isRarSource, loadRar]);

  useEffect(() => {
    void openArchive(doc.data);
  }, [doc.data, openArchive]);

  useEffect(() => {
    if (dirIn.current) dirIn.current.setAttribute('webkitdirectory', '');
  }, []);

  const rows = useMemo<RowItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (q) {
      return entries
        .filter((e) => e.path.toLowerCase().includes(q))
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((e) => ({
          key: e.path,
          isDir: false,
          name: e.path,
          path: e.path,
          size: e.size,
          compressedSize: e.compressedSize,
          date: e.date,
          entry: e,
        }));
    }
    const folders = new Map<string, { size: number; count: number; date: Date | null }>();
    const files: RowItem[] = [];
    for (const e of entries) {
      if (cwd && !e.path.startsWith(cwd)) continue;
      const rel = cwd ? e.path.slice(cwd.length) : e.path;
      const slash = rel.indexOf('/');
      if (slash >= 0) {
        const name = rel.slice(0, slash);
        const dirPath = cwd + name + '/';
        const cur = folders.get(dirPath) ?? { size: 0, count: 0, date: null };
        cur.size += e.size ?? 0;
        cur.count += 1;
        if (e.date && (!cur.date || e.date > cur.date)) cur.date = e.date;
        folders.set(dirPath, cur);
      } else if (rel) {
        files.push({
          key: e.path,
          isDir: false,
          name: rel,
          path: e.path,
          size: e.size,
          compressedSize: e.compressedSize,
          date: e.date,
          entry: e,
        });
      }
    }
    const dirRows: RowItem[] = Array.from(folders.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, info]) => ({
        key: path,
        isDir: true,
        name: path.slice(cwd.length, -1),
        path,
        size: info.size,
        compressedSize: null,
        date: info.date,
        count: info.count,
      }));
    files.sort((a, b) => a.name.localeCompare(b.name));
    return [...dirRows, ...files];
  }, [entries, cwd, query]);

  const markEditableZip = useCallback(() => {
    if (isRarSource && !convertedZip) {
      setConvertedZip(true);
      setSaveName((n) => n.replace(/\.rar$/i, '.zip'));
      flash(t('RAR archives cannot be modified directly; changes will be saved as a .zip file.'));
    }
    onDirty();
  }, [isRarSource, convertedZip, flash, onDirty]);

  const addFiles = useCallback(async (list: FileList | File[]) => {
    const arr = Array.from(list);
    if (!arr.length) return;
    const added: ArchiveEntry[] = [];
    for (const f of arr) {
      const rel = normPath((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
      if (!rel) continue;
      const fullPath = cwd + rel;
      const buf = await f.arrayBuffer();
      added.push({
        path: fullPath,
        size: buf.byteLength,
        compressedSize: null,
        date: f.lastModified ? new Date(f.lastModified) : new Date(),
        getBytes: async () => buf,
      });
    }
    if (!added.length) return;
    const paths = new Set(added.map((a) => a.path));
    setEntries((prev) => [...prev.filter((x) => !paths.has(x.path)), ...added]);
    markEditableZip();
    flash(t('Added {n} file(s) to the archive', { n: added.length }));
  }, [cwd, markEditableZip, flash]);

  const deleteSelected = useCallback(() => {
    if (!selected.size) return;
    const sels = Array.from(selected);
    setEntries((prev) => prev.filter((e) => !sels.some((s) => (s.endsWith('/') ? e.path.startsWith(s) : e.path === s))));
    setSelected(new Set());
    markEditableZip();
  }, [selected, markEditableZip]);

  const buildZip = useCallback(async (list: ArchiveEntry[]) => {
    const zip = new JSZip();
    for (const e of list) zip.file(e.path, await e.getBytes());
    return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }, []);

  /** as: Lưu Như (tên mới, nơi lưu mới) */
  const saveZip = useCallback(async (as?: { name: string; to?: string }): Promise<boolean> => {
    if (busy) return false;
    const targetName = as ? as.name : saveName.toLowerCase().endsWith('.zip') ? saveName : saveName.replace(/\.[^.]+$/, '') + '.zip';
    setBusy(t('Compressing…'));
    try {
      const buf = await buildZip(entries);
      const r = await saveOut(doc.id, buf, targetName, { mime: 'application/zip', as: !!as, to: as?.to });
      if (!r) return false;
      setRawData(buf);
      setSaveName(r.name);
      await onSaved(buf, r.name);
      flash(t('Saved "{name}"', { name: r.path ?? r.name }));
      return true;
    } catch (e) {
      flash(t("Couldn't save: {e}", { e: (e as Error).message }));
      return false;
    } finally {
      setBusy('');
    }
  }, [doc.id, busy, saveName, entries, buildZip, onSaved, flash]);
  // Tự động lưu và hộp hỏi lưu khi đóng
  useLayoutEffect(() => registerSaver(doc.id, {
    snapshot: async () => ({ data: await buildZip(entries), name: saveName.toLowerCase().endsWith('.zip') ? saveName : saveName.replace(/\.[^.]+$/, '') + '.zip' }),
    save: () => saveZip(),
  }));

  const openEntry = useCallback(async (entry: ArchiveEntry) => {
    const baseName = entry.path.split('/').pop() || entry.path;
    setBusy(t('Extracting…'));
    try {
      const bytes = await entry.getBytes();
      if (formatOf(baseName)) {
        await onOpenNested(baseName, bytes);
      } else {
        download(bytes, baseName);
        flash(t('Downloaded "{name}"', { name: baseName }));
      }
    } catch (e) {
      if (isRarSource && isPwErr(e)) {
        setPwModal(true);
        setPwErr(t('Wrong password. Please try again.'));
      } else {
        flash(String((e as Error).message || e));
      }
    } finally {
      setBusy('');
    }
  }, [onOpenNested, flash, isRarSource]);

  const extractList = useCallback(async (list: ArchiveEntry[]) => {
    if (!list.length || busy) return;
    setBusy(t('Extracting…'));
    try {
      const readEntry = (e: ArchiveEntry) => e.getBytes();

      const picker = (window as unknown as {
        showDirectoryPicker?: (o?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
      }).showDirectoryPicker;
      if (picker) {
        const rootDir = await picker({ mode: 'readwrite' });
        for (const e of list) {
          const parts = e.path.split('/').filter(Boolean);
          const fileName = parts.pop();
          if (!fileName) continue;
          let dir = rootDir;
          for (const p of parts) dir = await dir.getDirectoryHandle(p, { create: true });
          const fh = await dir.getFileHandle(fileName, { create: true });
          const ws = await fh.createWritable();
          await ws.write(await readEntry(e));
          await ws.close();
        }
        flash(t('Extracted {n} file(s)', { n: list.length }));
        return;
      }
      if (list.length <= 5) {
        for (const e of list) {
          const name = e.path.split('/').pop() || e.path;
          download(await readEntry(e), name);
        }
        flash(t('Extracted {n} file(s)', { n: list.length }));
      } else {
        const zip = new JSZip();
        for (const e of list) zip.file(e.path, await readEntry(e));
        const out = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
        const zipOut = saveName.replace(/\.[^.]+$/, '') + '-extracted.zip';
        download(out, zipOut, 'application/zip');
        flash(t('Downloaded "{name}"', { name: zipOut }));
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      if (isRarSource && isPwErr(e)) {
        setPwModal(true);
        setPwErr(t('Wrong password. Please try again.'));
      } else {
        flash(String((e as Error).message || e));
      }
    } finally {
      setBusy('');
    }
  }, [busy, isRarSource, saveName, flash]);

  const selectedEntries = useMemo(() => {
    if (!selected.size) return [];
    const sels = Array.from(selected);
    return entries.filter((e) => sels.some((s) => (s.endsWith('/') ? e.path.startsWith(s) : e.path === s)));
  }, [entries, selected]);

  useEffect(() => {
    if (!active || backstage || pwModal) return;
    const onKey = (e: KeyboardEvent) => {
      // F12 / Ctrl+Shift+S: Lưu Như; Alt+F: trang Tệp (như các loại tệp khác)
      const c = combo(e);
      if (!IS_MOBILE_APP && (c === 'F12' || c === 'Ctrl+Shift+S')) { e.preventDefault(); setBackstage('saveas'); return; }
      if (!IS_MOBILE_APP && c === 'Alt+F') { e.preventDefault(); setBackstage('info'); return; }
      if (e.target instanceof Element && e.target.closest('input, textarea')) return;
      if (c === 'Ctrl+S') { e.preventDefault(); void saveZip(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, backstage, pwModal, saveZip]);

  const meta = KIND_META[doc.fmt.kind];
  const totalBytes = useMemo(() => entries.reduce((s, e) => s + (e.size ?? 0), 0), [entries]);
  const crumbs = useMemo(() => cwd.split('/').filter(Boolean), [cwd]);
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.has(r.key));

  const qat = active && qatEl && createPortal(
    <>
      <QatButton icon="save" title={t('Save .zip (Ctrl+S)')} onClick={() => void saveZip()} />
      <QatButton icon="open" title={t('Open')} onClick={shared.onOpen} />
      <QatButton icon="extractAll" title={t('Extract All')} onClick={() => void extractList(entries)} disabled={!entries.length} />
    </>, qatEl);

  if (backstage) {
    return (
      <>
        {qat}
        <Backstage mode="doc" accent={meta.color} initial={backstage} {...shared}
          doc={{
            name: saveName,
            fmt: formatOf(saveName) ?? doc.fmt,
            size: rawData?.byteLength ?? totalBytes,
            id: doc.id,
            onSave: () => saveZip(),
            onSaveAs: (name, _type, to) => saveZip({ name, to }),
            saveTypes: [{ ext: 'zip', label: t('ZIP Archive') }],
            onClose,
            onBack: () => setBackstage(''),
          }} />
      </>
    );
  }

  return (
    <div className={`docwin kind-archive${IS_MOBILE_APP ? ' m-view' : ''}`} style={{ ['--accent' as string]: meta.color }}>
      {!IS_MOBILE_APP && qat}
      <input ref={fileIn} type="file" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />
      <input ref={dirIn} type="file" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ''; }} />

      {IS_MOBILE_APP ? (
        <MobileTopBar name={saveName} sub={busy || t('{n} file(s)', { n: entries.length })} onBack={onClose} />
      ) : (
        <div className="ribbon">
          <RibbonTabs fileColor={meta.color} onFile={() => setBackstage('info')} tab={tab} setTab={setTab}
            tabs={[{ k: 'home', label: t('Home') }]}
            right={<><span className="app-name">{busy || (isRarSource && !convertedZip ? 'RAR' : 'ZIP')}</span><ShareButton flash={flash} getFile={async () => ({ name: saveName, data: rawData && !convertedZip && entries.length && !isRarSource ? rawData : await buildZip(entries) })} /></>} />
          <div className="ribbon-body">
            <Group label={t('File')}>
              <Big icon="open" label={t('Open')} onClick={shared.onOpen} />
              <Big icon="save" label={t('Save .zip')} onClick={() => void saveZip()} disabled={!!busy} />
            </Group>
            <Group label={t('Extract')}>
              <Big icon="extractAll" label={t('Extract All')} onClick={() => void extractList(entries)} disabled={!!busy || !entries.length} />
              <Big icon="extract" label={t('Extract Selected')} onClick={() => void extractList(selectedEntries)} disabled={!!busy || !selectedEntries.length} />
              <Big icon="edit" label={t('Open File')} onClick={() => {
                const first = rows.find((r) => selected.has(r.key) && !r.isDir)?.entry;
                if (first) void openEntry(first);
              }} disabled={!!busy || !rows.some((r) => selected.has(r.key) && !r.isDir)} />
            </Group>
            <Group label={t('Compress (.zip)')}>
              <Big icon="addFile" label={t('Add Files')} onClick={() => fileIn.current?.click()} disabled={!!busy} />
              <Big icon="folderAdd" label={t('Add Folder')} onClick={() => dirIn.current?.click()} disabled={!!busy} />
              <Big icon="trash" label={t('Delete')} onClick={deleteSelected} disabled={!!busy || !selected.size} />
            </Group>
          </div>
        </div>
      )}

      <div className="archive-bar">
        <div className="archive-crumbs">
          <button className={`btn ${!cwd ? 'on' : ''}`} onClick={() => { setCwd(''); setSelected(new Set()); }}>{saveName}</button>
          {crumbs.map((c, i) => {
            const target = crumbs.slice(0, i + 1).join('/') + '/';
            return (
              <span key={target} className="archive-crumb">
                <span>/</span>
                <button className={`btn ${cwd === target ? 'on' : ''}`} onClick={() => { setCwd(target); setSelected(new Set()); }}>{c}</button>
              </span>
            );
          })}
        </div>
        <input className="archive-search" type="search" value={query} placeholder={t('Search in archive…')} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div
        className={`doc-area engine-archive ${dragOver ? 'drop' : ''}`}
        onDragOver={(e) => { if (Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); e.stopPropagation(); setDragOver(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver(false); }}
        onDrop={(e) => { setDragOver(false); if (e.dataTransfer.files.length) { e.preventDefault(); e.stopPropagation(); void addFiles(e.dataTransfer.files); } }}
      >
        {loading ? (
          <div className="loading">{t('Opening "{name}"…', { name: doc.name })}</div>
        ) : err ? (
          <div className="error-box"><b>{t("Can't open the file")}</b><p>{err}</p></div>
        ) : entries.length === 0 ? (
          <div className="archive-empty">
            <b>{t('This archive is empty')}</b>
            <p className="muted">{t('Click Add Files, Add Folder, or drag and drop files here to compress into a .zip archive.')}</p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button className="btn primary" onClick={() => fileIn.current?.click()}>{t('Add Files')}</button>
              <button className="btn" onClick={() => dirIn.current?.click()}>{t('Add Folder')}</button>
            </div>
          </div>
        ) : (
          <table className="archive-table">
            <thead>
              <tr>
                <th className="chk-col"><input type="checkbox" checked={allVisibleSelected} onChange={(e) => {
                  const next = new Set(selected);
                  for (const r of rows) { if (e.target.checked) next.add(r.key); else next.delete(r.key); }
                  setSelected(next);
                }} aria-label={t('Select All')} /></th>
                <th>{t('Name')}</th>
                <th>{t('Type')}</th>
                <th className="num">{t('Size')}</th>
                <th className="num">{t('Compressed')}</th>
                <th>{t('Modified')}</th>
              </tr>
            </thead>
            <tbody>
              {cwd && !query.trim() && (
                <tr className="dir-row"
                  onClick={() => {
                    if (!IS_MOBILE_APP) return;
                    const parts = crumbs.slice(0, -1);
                    setCwd(parts.length ? parts.join('/') + '/' : '');
                    setSelected(new Set());
                  }}
                  onDoubleClick={() => {
                    const parts = crumbs.slice(0, -1);
                    setCwd(parts.length ? parts.join('/') + '/' : '');
                    setSelected(new Set());
                  }}>
                  <td />
                  <td>📁 ..</td>
                  <td>{t('Parent folder')}</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td>—</td>
                </tr>
              )}
              {rows.map((r) => {
                const isSel = selected.has(r.key);
                const nestedFmt = r.isDir ? null : formatOf(r.name);
                return (
                  <tr key={r.key} className={isSel ? 'sel' : ''}
                    onClick={(e) => {
                      if ((e.target as HTMLElement).tagName === 'INPUT') return;
                      if (IS_MOBILE_APP) {
                        if (r.isDir) { setCwd(r.path); setSelected(new Set()); }
                        else if (r.entry) void openEntry(r.entry);
                        return;
                      }
                      const next = new Set(e.ctrlKey || e.metaKey ? selected : []);
                      if (e.ctrlKey || e.metaKey) { if (next.has(r.key)) next.delete(r.key); else next.add(r.key); }
                      else next.add(r.key);
                      setSelected(next);
                    }}
                    onDoubleClick={() => {
                      if (r.isDir) { setCwd(r.path); setSelected(new Set()); }
                      else if (r.entry) void openEntry(r.entry);
                    }}>
                    <td className="chk-col"><input type="checkbox" checked={isSel} onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(r.key); else next.delete(r.key);
                      setSelected(next);
                    }} /></td>
                    <td className="aname">
                      {r.isDir ? `📁 ${r.name}` : `📄 ${r.name}`}
                      {nestedFmt && <span className="arch-open-hint">{t('Double-click to open')}</span>}
                    </td>
                    <td>{r.isDir ? t('Folder ({n} files)', { n: r.count ?? 0 }) : nestedFmt ? t(nestedFmt.label) : (extOf(r.name).toUpperCase() || t('File'))}</td>
                    <td className="num">{r.size != null ? fmtSize(r.size) : '—'}</td>
                    <td className="num">{r.compressedSize != null ? fmtSize(r.compressedSize) : '—'}</td>
                    <td>{r.date && !isNaN(+r.date) ? r.date.toLocaleString(dateLocale) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {pwModal && (
        <div className="modal-back">
          <div className="modal img-resize-dlg" role="dialog" aria-label={t('Archive password')}>
            <div className="modal-title"><Icon n="archive" s={16} /> {t('Archive password')}</div>
            <div className="img-resize-body">
              <p className="muted" style={{ margin: 0 }}>{t('This RAR archive is password-protected.')}</p>
              <input type="password" autoFocus value={pwInput} placeholder={t('Enter password…')}
                style={{ padding: '7px 9px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--surface)', color: 'var(--text)' }}
                onChange={(e) => setPwInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && rawData) void openArchive(rawData, pwInput); }} />
              {pwErr && <div className="status bad">{pwErr}</div>}
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => { setPwModal(false); onClose(); }}>{t('Cancel')}</button>
              <button className="btn primary" disabled={!pwInput} onClick={() => rawData && void openArchive(rawData, pwInput)}>{t('OK')}</button>
            </div>
          </div>
        </div>
      )}

      {IS_MOBILE_APP ? (
        <MobileBottomBar actions={[
          { icon: 'addFile', label: t('Add Files'), disabled: !!busy, onClick: () => fileIn.current?.click() },
          { icon: 'extractAll', label: t('Extract All'), disabled: !!busy || !entries.length, onClick: () => void extractList(entries) },
          { icon: 'save', label: t('Save .zip'), primary: true, disabled: !!busy, onClick: () => void saveZip() },
        ]} />
      ) : (
        <footer className="statusbar">
          <span>{t('{n} file(s)', { n: entries.length })}</span>
          <span className="sb-sep">·</span>
          <span>{fmtSize(totalBytes)}</span>
          {selectedEntries.length > 0 && <><span className="sb-sep">·</span><span>{t('Selected: {n}', { n: selectedEntries.length })}</span></>}
          <span className="spacer" />
          <span>{isRarSource && !convertedZip ? t('RAR (read & extract)') : t('ZIP (read, extract & compress)')}</span>
        </footer>
      )}
    </div>
  );
}
