// Bảng Lọc của bảng tính, bổ sung cho bảng lọc sẵn có của Univer cho giống WPS/Excel:
// - Hàng nút trên cùng: Tăng dần | Giảm dần | Sắp xếp theo màu (màu nền ô hoặc màu chữ của cột)
// - "Đảo chọn" cạnh "Chọn tất cả"
// - Sắp danh sách giá trị theo Tên (số theo giá trị số, chữ theo ABC tiếng Việt) hoặc theo Số lượng
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ColorKit, createIdentifier, extractPureTextFromCell, ICommandService, InterceptorEffectEnum, IUniverInstanceService, LocaleService, Rectangle, type IColorStyle, type IRange, type Injector, type Nullable, type Workbook, type Worksheet } from '@univerjs/presets';
import { connectInjector, INTERCEPTOR_POINT, IUIPartsService, ReorderRangeCommand, SheetInterceptorService, SheetsUIPart } from '@univerjs/preset-sheets-core';
import { SheetsFilterService } from '@univerjs/preset-sheets-filter';
import { SheetsSortService, SortType } from '@univerjs/preset-sheets-sort';
import { lang, t } from './i18n';

type FItem = { key: string; title: string; count: number; checked: boolean; leaf: boolean; children?: FItem[] };
type Obs<T> = { subscribe(fn: (v: T) => void): { unsubscribe(): void } };
type ValuesModel = {
  col: number; rawFilterItems: FItem[]; filterItems: FItem[]; filterItems$: Obs<FItem[]>;
  onFilterOnly(keys: string[]): void;
  _rawFilterItems$?: { next(v: FItem[]): void }; _manuallyUpdateFilterItems$?: { next(v: FItem[]): void };
};
type FilterModel = { unitId: string; subUnitId: string; getRange(): IRange };
type PanelService = { filterByModel$: Obs<unknown>; filterModel: FilterModel | null };
type Order = { by: 'name' | 'count'; dir: 1 | -1 };
type Msg = (m: string) => void;

// Cách sắp danh sách giữ nguyên trong phiên làm việc (giống WPS nhớ lựa chọn)
let listOrder: Order = { by: 'name', dir: 1 };

// Dịch vụ bảng lọc của Univer không được xuất ra ngoài: lấy lại theo tên định danh của nó
let panelId: unknown;
function panelService(injector: Injector): PanelService | null {
  try {
    if (!panelId) {
      const err = console.error;
      console.error = () => {}; // redi báo "đã tồn tại" khi lấy lại định danh có sẵn
      try { panelId = createIdentifier('sheets-filter-ui.sheets-filter-panel.service'); } finally { console.error = err; }
    }
    return injector.get(panelId as never) as PanelService;
  } catch { return null; }
}
const isValues = (m: unknown): m is ValuesModel => !!m && Array.isArray((m as ValuesModel).rawFilterItems) && typeof (m as ValuesModel).onFilterOnly === 'function';

function sheetOf(injector: Injector, fm: FilterModel): Worksheet | null {
  const wb = injector.get(IUniverInstanceService).getUnit<Workbook>(fm.unitId);
  return wb?.getSheetBySheetId(fm.subUnitId) ?? null;
}

/** Dòng dữ liệu đang hiện (bỏ dòng bị lọc/ẩn) trong vùng lọc, trừ dòng tiêu đề */
function visibleRows(ws: Worksheet, rg: IRange): number[] {
  const out: number[] = [];
  for (let r = rg.startRow + 1; r <= rg.endRow; r++) {
    if (ws.getRowFiltered(r) || ws.getRowRawVisible(r) === false) continue;
    out.push(r);
  }
  return out;
}

const rgbOf = (c: Nullable<IColorStyle>) => {
  if (!c?.rgb) return '';
  try { return new ColorKit(c.rgb).toRgbString(); } catch { return ''; }
};
function cellColors(ws: Worksheet, r: number, c: number) {
  const st = ws.getComposedCellStyleByCellData(r, c, ws.getCell(r, c));
  return { bg: rgbOf(st?.bg), cl: rgbOf(st?.cl) };
}

// ---------- Sắp danh sách giá trị ----------
// Giá trị gốc của từng chữ hiển thị (để "1.000.000" xếp sau "500.000" như số, không như chữ)
const rawCache = new WeakMap<object, Map<string, number | string>>();
function rawValues(injector: Injector, model: ValuesModel, fm: FilterModel) {
  let m = rawCache.get(model);
  if (m) return m;
  m = new Map();
  const ws = sheetOf(injector, fm);
  const rg = fm.getRange();
  if (ws) {
    for (let r = rg.startRow + 1; r <= rg.endRow; r++) {
      const text = extractPureTextFromCell(ws.getCell(r, model.col));
      if (!text || m.has(text)) continue;
      const v = ws.getCellRaw(r, model.col)?.v;
      m.set(text, typeof v === 'number' ? v : typeof v === 'boolean' ? String(v) : text);
    }
  }
  rawCache.set(model, m);
  return m;
}

const collator = new Intl.Collator(lang === 'vi' ? 'vi' : 'en', { numeric: true, sensitivity: 'base' });
function cmpValue(a: number | string, b: number | string) {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'number') return -1; // số trước chữ (như Excel)
  if (typeof b === 'number') return 1;
  return collator.compare(a, b);
}
// Nhóm ngày (năm > tháng > ngày) có khóa dạng "2026", "2026-3", "2026-3-25": so theo số trong khóa
function cmpDateKey(a: string, b: string) {
  const x = a.split('-').map(Number), y = b.split('-').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
function sortItems(items: FItem[], o: Order, raw: Map<string, number | string>, inGroup = false): FItem[] {
  const name = (a: FItem, b: FItem) => {
    if (inGroup || (a.children && b.children)) return cmpDateKey(a.key, b.key);
    return cmpValue(raw.get(a.title) ?? a.title, raw.get(b.title) ?? b.title);
  };
  const cmp = (a: FItem, b: FItem) => {
    if (a.key === 'empty') return -1; // (Trống) luôn đứng đầu như WPS
    if (b.key === 'empty') return 1;
    if (!inGroup && !!a.children !== !!b.children) return a.children ? -1 : 1; // nhóm ngày trước
    if (o.by === 'count') return (a.count - b.count) * o.dir || name(a, b);
    return name(a, b) * o.dir;
  };
  return [...items].sort(cmp).map((it) => (it.children ? { ...it, children: sortItems(it.children, o, raw, true) } : it));
}
function applyOrder(injector: Injector, model: ValuesModel, fm: FilterModel, o: Order, keepChecks: boolean) {
  const raw = rawValues(injector, model, fm);
  const current = keepChecks ? sortItems(model.filterItems, o, raw) : null;
  model._rawFilterItems$?.next(sortItems(model.rawFilterItems, o, raw));
  if (current) model._manuallyUpdateFilterItems$?.next(current);
}

// ---------- Sắp xếp dòng ----------
function sortLocation(fm: FilterModel, col: number) {
  const rg = fm.getRange();
  return { unitId: fm.unitId, subUnitId: fm.subUnitId, range: { ...rg, startRow: rg.startRow + 1 }, colIndex: col };
}
function checkSort(injector: Injector, loc: ReturnType<typeof sortLocation>, msg: Msg) {
  const s = injector.get(SheetsSortService);
  const L = injector.get(LocaleService);
  const fail = !s.singleCheck(loc) ? 'single' : !s.mergeCheck(loc) ? 'merge-size' : !s.formulaCheck(loc) ? 'formula-array' : !s.emptyCheck(loc) ? 'empty' : '';
  if (fail) { msg(L.t(`sheets-sort-ui.error.${fail}`)); return false; }
  return true;
}
function sortByValue(injector: Injector, fm: FilterModel, col: number, asc: boolean, msg: Msg) {
  const loc = sortLocation(fm, col);
  if (!checkSort(injector, loc, msg)) return false;
  injector.get(SheetsSortService).applySort({ orderRules: [{ type: asc ? SortType.ASC : SortType.DESC, colIndex: col }], range: loc.range }, loc.unitId, loc.subUnitId);
  return true;
}
/** Đưa các dòng có màu đã chọn (nền ô hoặc chữ) của cột lên đầu, giữ nguyên thứ tự còn lại */
export function sortByColor(injector: Injector, fm: FilterModel, col: number, kind: 'bg' | 'cl', color: string, msg: Msg) {
  const ws = sheetOf(injector, fm);
  if (!ws) return false;
  const loc = sortLocation(fm, col);
  if (!checkSort(injector, loc, msg)) return false;
  // Ô gộp: chỉ di chuyển dòng đầu của mỗi vùng gộp (như lệnh Sắp xếp của Univer)
  const merges = ws.getMergeData().filter((m) => Rectangle.contains(loc.range, m));
  const heads = new Set(merges.map((m) => m.startRow));
  const rows = visibleRows(ws, fm.getRange()).filter((r) => !merges.length || heads.has(r));
  const want = new ColorKit(color).toRgbString();
  const hit = rows.filter((r) => cellColors(ws, r, col)[kind] === want);
  if (!hit.length) return false;
  const sorted = [...hit, ...rows.filter((r) => !hit.includes(r))];
  if (sorted.every((r, i) => r === rows[i])) return true; // đã đúng thứ tự
  const order: Record<number, number> = {};
  rows.forEach((target, i) => { order[target] = sorted[i]; });
  void injector.get(ICommandService).executeCommand(ReorderRangeCommand.id, { unitId: loc.unitId, subUnitId: loc.subUnitId, range: loc.range, order });
  return true;
}
/** Các màu nền/màu chữ đang có trong cột (chỉ dòng đang hiện) */
function columnColors(injector: Injector, fm: FilterModel, col: number) {
  const ws = sheetOf(injector, fm);
  const bg = new Set<string>(), cl = new Set<string>();
  if (ws) {
    for (const r of visibleRows(ws, fm.getRange())) {
      const c = cellColors(ws, r, col);
      if (c.bg) bg.add(c.bg);
      if (c.cl && c.cl !== 'rgb(0,0,0)' && c.cl !== 'rgb(0, 0, 0)') cl.add(c.cl);
      if (bg.size + cl.size > 40) break;
    }
  }
  return { bg: [...bg], cl: [...cl] };
}

// ---------- Giao diện ----------
const Ico = ({ d }: { d: ReactNode }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">{d}</svg>;
const ICON = {
  asc: <><text x="1" y="7" fontSize="7" fontFamily="Segoe UI, sans-serif" fill="#2b579a">A</text><text x="1" y="15" fontSize="7" fontFamily="Segoe UI, sans-serif" fill="#444">Z</text><path d="M11.5 2v12m-2.2-2.2 2.2 2.2 2.2-2.2" fill="none" stroke="#444" /></>,
  desc: <><text x="1" y="7" fontSize="7" fontFamily="Segoe UI, sans-serif" fill="#444">Z</text><text x="1" y="15" fontSize="7" fontFamily="Segoe UI, sans-serif" fill="#2b579a">A</text><path d="M11.5 2v12m-2.2-2.2 2.2 2.2 2.2-2.2" fill="none" stroke="#444" /></>,
  color: <><rect x="1.5" y="2" width="5" height="5" fill="#f4b183" stroke="#999" strokeWidth=".6" /><rect x="1.5" y="9" width="5" height="5" fill="#9dc3e6" stroke="#999" strokeWidth=".6" /><path d="M11.5 2v12m-2.2-2.2 2.2 2.2 2.2-2.2" fill="none" stroke="#444" /></>,
};

function useObs<T>(obs: Obs<T> | undefined | null, init: T): T {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    if (!obs) return;
    const s = obs.subscribe((x) => setV(() => x));
    return () => s.unsubscribe();
  }, [obs]);
  return v;
}

function makeExtras(injector: Injector, msg: Msg) {
  return function GlFilterExtras({ colIndex, onClose }: { range?: IRange; colIndex: number; onClose: () => void }) {
    const root = useRef<HTMLDivElement>(null);
    const svc = useRef(panelService(injector)).current;
    const model = useObs<unknown>(svc?.filterByModel$, null);
    const vm = isValues(model) ? model : null;
    const [order, setOrder] = useState<Order>(listOrder);
    const [colors, setColors] = useState<{ bg: string[]; cl: string[] } | null>(null);
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    const fm = svc?.filterModel ?? null;

    // Phòng khi hàng nút Tăng/Giảm dần mặc định của Univer vẫn hiện: ẩn đi (đã có trong hàng nút này)
    useLayoutEffect(() => {
      for (const el of Array.from(root.current?.parentElement?.children ?? [])) {
        if (el !== root.current && el.classList.contains('univer-grid-cols-2')) (el as HTMLElement).style.display = 'none';
      }
    });
    // Danh sách mới mở: sắp theo lựa chọn hiện tại
    useEffect(() => { if (vm && fm) applyOrder(injector, vm, fm, listOrder, false); }, [vm]);
    // Chỗ gắn "Đảo chọn" và nút sắp danh sách vào hàng "Chọn tất cả"
    useEffect(() => {
      const panel = root.current?.parentElement;
      if (!panel) return;
      const find = () => {
        const row = panel.querySelector<HTMLElement>('[data-u-comp="sheets-filter-panel-values-item-inner"]');
        if (!row) { setSlot(null); return; }
        let s = row.querySelector<HTMLElement>(':scope > .gl-flt-extra');
        if (!s) { s = document.createElement('span'); s.className = 'gl-flt-extra'; row.appendChild(s); }
        setSlot((old) => (old === s ? old : s));
      };
      find();
      const mo = new MutationObserver(find);
      mo.observe(panel, { childList: true, subtree: true });
      return () => mo.disconnect();
    }, []);

    const sortRows = (asc: boolean) => { if (fm && sortByValue(injector, fm, colIndex, asc, msg)) onClose(); };
    const pickColor = (kind: 'bg' | 'cl', c: string) => { if (fm && sortByColor(injector, fm, colIndex, kind, c, msg)) onClose(); };
    const toggleOrder = (by: Order['by']) => {
      const o: Order = order.by === by ? { by, dir: order.dir === 1 ? -1 : 1 } : { by, dir: by === 'count' ? -1 : 1 };
      listOrder = o; setOrder(o);
      if (vm && fm) applyOrder(injector, vm, fm, o, true);
    };
    const invert = () => {
      if (!vm) return;
      const keys: string[] = [];
      const walk = (it: FItem) => { if (it.children?.length) it.children.forEach(walk); else if (!it.checked) keys.push(it.key); };
      vm.filterItems.forEach(walk);
      vm.onFilterOnly(keys);
    };
    const arrow = (by: Order['by']) => (order.by === by ? (order.dir === 1 ? ' ↑' : ' ↓') : '');

    return <div ref={root} className="gl-flt">
      <div className="gl-flt-bar">
        <button type="button" onClick={() => sortRows(true)} title={t('Sort A to Z')}><Ico d={ICON.asc} />{t('Ascending')}</button>
        <button type="button" onClick={() => sortRows(false)} title={t('Sort Z to A')}><Ico d={ICON.desc} />{t('Descending')}</button>
        <button type="button" className={colors ? 'on' : ''} title={t('Sort by Color')}
          onClick={() => setColors((c) => (c ? null : fm ? columnColors(injector, fm, colIndex) : { bg: [], cl: [] }))}>
          <Ico d={ICON.color} />{t('Sort by Color')} <span className="gl-flt-caret">▾</span></button>
      </div>
      {colors && <div className="gl-flt-colors">
        {!colors.bg.length && !colors.cl.length && <div className="gl-flt-none">{t('This column has no colored cells')}</div>}
        {!!colors.bg.length && <div className="gl-flt-crow"><span>{t('Cell Color')}</span>
          {colors.bg.map((c) => <button type="button" key={c} className="gl-flt-sw" style={{ background: c }} title={c} onClick={() => pickColor('bg', c)} />)}</div>}
        {!!colors.cl.length && <div className="gl-flt-crow"><span>{t('Font Color')}</span>
          {colors.cl.map((c) => <button type="button" key={c} className="gl-flt-sw gl-flt-fc" style={{ color: c }} title={c} onClick={() => pickColor('cl', c)}>A</button>)}</div>}
      </div>}
      {slot && vm && createPortal(<>
        <span className="gl-flt-sep">|</span>
        <a className="gl-flt-link" onClick={invert} title={t('Invert selection')}>{t('Invert')}</a>
        <span className="gl-flt-sp" />
        <a className={'gl-flt-ord' + (order.by === 'name' ? ' on' : '')} onClick={() => toggleOrder('name')} title={t('Sort the list by name')}>{t('Name')}{arrow('name')}</a>
        <a className={'gl-flt-ord' + (order.by === 'count' ? ' on' : '')} onClick={() => toggleOrder('count')} title={t('Sort the list by count')}>{t('Count_list')}{arrow('count')}</a>
      </>, slot)}
    </div>;
  };
}

/**
 * Như Excel/WPS: nút lọc nằm đè lên cuối chữ tiêu đề, không chiếm chỗ của chữ.
 * (Univer chừa 16px bên phải ô tiêu đề nên tiêu đề vừa một dòng trong WPS lại bị xuống dòng và bị cắt.)
 */
function keepHeaderWidth(injector: Injector) {
  const filters = injector.get(SheetsFilterService);
  return injector.get(SheetInterceptorService).intercept(INTERCEPTOR_POINT.CELL_CONTENT, {
    effect: InterceptorEffectEnum.Style,
    priority: 9, // chạy sau phần vẽ nút lọc (10)
    handler: (cell, pos, next) => {
      if (cell?.fontRenderExtension?.rightOffset === 16) {
        const rg = filters.getFilterModel(pos.unitId, pos.subUnitId)?.getRange();
        if (rg && pos.row === rg.startRow && pos.col >= rg.startColumn && pos.col <= rg.endColumn) {
          cell = { ...cell, fontRenderExtension: { ...cell.fontRenderExtension, rightOffset: 0 } };
        }
      }
      return next(cell);
    },
  });
}

/** Gắn phần bổ sung vào bảng Lọc. Trả về hàm gỡ. */
export function installFilterExtras(injector: Injector, msg: Msg): () => void {
  const off: (() => void)[] = [];
  try {
    const parts = injector.get(IUIPartsService);
    const PART = SheetsUIPart.FILTER_PANEL_EMBED_POINT;
    const mine = connectInjector(makeExtras(injector, msg), injector);
    const d = parts.registerComponent(PART, () => mine);
    // Bỏ hàng nút Tăng/Giảm dần mặc định của Univer (hàng nút ở đây đã có, giống WPS)
    const drop = () => {
      const set = (parts as unknown as { _componentsByPart?: Map<string, Set<unknown>> })._componentsByPart?.get(PART);
      if (set) for (const c of [...set]) if (c !== mine) set.delete(c);
    };
    drop();
    const sub = parts.componentRegistered$.subscribe((p) => { if (p === PART) drop(); });
    off.push(() => { sub.unsubscribe(); d.dispose(); });
  } catch (e) { console.warn('filter extras', e); }
  try { const d = keepHeaderWidth(injector); off.push(() => d.dispose()); } catch (e) { console.warn('filter header', e); }
  return () => off.forEach((f) => f());
}
