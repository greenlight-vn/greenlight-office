import { useEffect, useRef, useState } from 'react';
import { PDFDocument, degrees } from 'pdf-lib';
import { lang, t } from './i18n';
import { saveHighlights, type Highlight } from './pdfsign';

const label = (vi: string, en: string) => (lang === 'vi' ? vi : en);
export const pdfLabels = {
  merge: label('Gộp PDF', 'Merge PDFs'),
};
type Source = { name: string; file?: File; count: number };
type Props = {
  action: keyof typeof pdfLabels;
  name: string;
  data: ArrayBuffer;
  marks: Highlight[];
  rotation: number;
  close: () => void;
  open: (name: string, data: ArrayBuffer) => Promise<void>;
};

export async function rotatedPdf(
  input: ArrayBuffer,
  angle: number,
  name: string,
) {
  if (!angle) return input;
  const doc = await loadPdf(input, name);
  for (const page of doc.getPages())
    page.setRotation(degrees((page.getRotation().angle + angle + 360) % 360));
  return (await doc.save()).buffer as ArrayBuffer;
}

async function loadPdf(bytes: ArrayBuffer, name: string) {
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    if (!pdf.getPageCount()) throw Error();
    return pdf;
  } catch {
    throw Error(
      label(
        'Không mở được PDF. Hãy kiểm tra mật khẩu hoặc tệp bị lỗi',
        'Cannot read PDF. Check for encryption or file damage',
      ) +
        ' — ' +
        name,
    );
  }
}

export function PdfTools({
  action,
  name,
  data,
  marks,
  rotation,
  close,
  open,
}: Props) {
  const [files, setFiles] = useState<Source[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [output, setOutput] = useState(
    name.replace(/\.pdf$/i, '') + label('-gop', '-merged'),
  );
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const count = files.reduce((n, f) => n + f.count, 0);
  const valid = files.length > 1;
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    let alive = true;
    loadPdf(data, name)
      .then((pdf) => {
        if (alive) setFiles([{ name, count: pdf.getPageCount() }]);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      })
      .finally(() => {
        if (alive) setBusy(false);
      });
    return () => {
      alive = false;
      d.close();
    };
  }, [data, name]);

  async function add(list: File[]) {
    if (!list.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const next: Source[] = [];
      for (const file of list) {
        const pdf = await loadPdf(await file.arrayBuffer(), file.name);
        next.push({ file, name: file.name, count: pdf.getPageCount() });
      }
      setFiles((old) => [...old, ...next]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function move(i: number, offset: number) {
    const next = [...files];
    next.splice(i + offset, 0, ...next.splice(i, 1));
    setFiles(next);
  }
  const base = output
    .trim()
    .replace(/\.pdf$/i, '')
    .trim();
  async function run() {
    if (busy || !valid || !base) return;
    setBusy(true);
    setError('');
    try {
      const input = marks.length
        ? ((await saveHighlights(data, marks, 'GreenLight Office'))
            .buffer as ArrayBuffer)
        : data;
      const out = await PDFDocument.create();

      for (const source of files) {
        const pdf = await loadPdf(
          source.file
            ? await source.file.arrayBuffer()
            : await rotatedPdf(input, rotation, name),
          source.name,
        );
        for (const p of await out.copyPages(pdf, pdf.getPageIndices()))
          out.addPage(p);
      }
      const result = await out.save();
      await open(base + '.pdf', result.buffer as ArrayBuffer);
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const fieldStyle = {
    padding: '7px',
    border: '1px solid #9daebe',
    borderRadius: 4,
    background: 'var(--surface)',
    color: 'var(--text)',
    minWidth: 0,
  };
  return (
    <dialog
      ref={dialog}
      aria-label={pdfLabels[action]}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (files.length) void add(Array.from(e.dataTransfer.files));
      }}
      style={{
        margin: 'auto',
        padding: 0,
        width: 'min(530px,94vw)',
        border: '1px solid #94a8b8',
        borderRadius: 8,
        boxShadow: '0 10px 60px #18263a55',
        background: 'var(--surface)',
        color: 'var(--text)',
      }}
    >
      <div className="modal-title">
        {pdfLabels[action]}
        <span className="spacer" />
        {t('Pages: {n}', { n: count })}
      </div>
      <div style={{ padding: 18, display: 'grid', gap: 14, fontSize: 14 }}>
        <>
          <div style={{ maxHeight: '35vh', overflow: 'auto' }}>
            {files.map((f, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '7px 0',
                  borderBottom: '1px solid #9daebe55',
                }}
              >
                <span>{i + 1}.</span>
                <span style={{ flex: 1, overflowWrap: 'anywhere' }}>
                  {f.name}
                </span>
                <small>
                  {f.count} {label('trang', 'pages')}
                </small>
                <button
                  className="btn"
                  disabled={busy || i === 0}
                  aria-label={label('Đưa lên', 'Move up')}
                  onClick={() => move(i, -1)}
                >
                  ↑
                </button>
                <button
                  className="btn"
                  disabled={busy || i === files.length - 1}
                  aria-label={label('Đưa xuống', 'Move down')}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
                <button
                  className="btn"
                  disabled={busy || !f.file}
                  aria-label={label('Bỏ tệp', 'Remove file')}
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".pdf,application/pdf"
            multiple
            onChange={(e) => {
              void add(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <button
            className="btn"
            disabled={busy || !files.length}
            onClick={() => picker.current?.click()}
          >
            ＋{' '}
            {label(
              'Thêm tệp PDF hoặc kéo thả vào đây',
              'Add PDFs or drop them here',
            )}
          </button>
        </>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {label('Tên bản sao', 'Copy name')}
          <input
            style={{ ...fieldStyle, flex: 1 }}
            value={output}
            onChange={(e) => setOutput(e.target.value)}
          />
          .pdf
        </label>
        <small>
          {label(
            'Bản sao mở ở thẻ mới. Nhấn Ctrl+S để tải xuống. Chữ ký số của tệp gốc không xác thực cho bản sao. Biểu mẫu và dấu trang có thể thay đổi khi gộp.',
            'The copy opens in a new tab. Press Ctrl+S to download. Original digital signatures do not validate the copy. Merging may affect forms and bookmarks.',
          )}
        </small>
        {error && <strong role="alert">{error}</strong>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'end' }}>
          <button className="btn" disabled={busy} onClick={close}>
            {t('Cancel')}
          </button>
          <button
            className="btn primary"
            disabled={busy || !valid || !base || /[\\/:*?"<>|]/.test(base)}
            onClick={run}
          >
            {busy
              ? label('Đang xử lý…', 'Processing…')
              : label('Tạo bản sao', 'Create copy')}
          </button>
        </div>
      </div>
    </dialog>
  );
}
