// Ribbon bảng tính theo bố cục Excel 2024: Trang chủ (Bảng tạm | Phông | Căn lề | Số | Kiểu | Ô | Chỉnh sửa),
// Chèn, Bố trí Trang, Công thức, Dữ liệu, Xem lại, Xem. Lệnh chạy qua API của Univer.
import { useEffect, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { FUniver } from '@univerjs/presets';
import { RG, RB, DD, MI } from './editors';
import { t } from './i18n';
import { PasteGrid, PasteRow, runPaste } from './sheetPasteUi';
import { hiddenNear, setHidden, type Axis, type PasteOptions } from './sheetPaste';
import { BorderMenu, DrawBar, type BorderKind, type BorderLine, type DrawMode, type LineStyle } from './borderMenu';
import type { PageSetup } from './xlsxExtras';
import { MARGIN_PRESETS, PAPER_SIZES, cmText, keepSheetScaling, marginsOf, paperOf, sameMargins, scaleOf, selectionRefs, withScale, type PageSetupTab } from './sheetPageSetup';
import { CHART_LABEL, ChartDialog, FormatTableDialog, GoalSeekDialog, TABLE_STYLES, type ChartKind } from './sheetMore';
import { DefineNameDialog, FN_LIBRARY, RemoveDuplicatesDialog, SYMBOLS, TextImportDialog, functionAbstract, gotoComment, insertFunction, insertSymbol, listDefinedNames, recentFunctions, selectionOrRegion, startCellEdit, type Box } from './sheetTools';

const FONTS = ['Calibri', 'Aptos', 'Arial', 'Times New Roman', 'Cambria', 'Tahoma', 'Verdana', 'Roboto', 'Segoe UI', 'Courier New'];
const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 36, 48, 72];
const COLORS = ['#000000', '#ffffff', '#44546a', '#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47', '#c00000',
  '#ff0000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0', '#f2f2f2', '#7f7f7f'];
const FILLS = ['#ffff00', '#fff2cc', '#fce4d6', '#e2efda', '#ddebf7', '#ededed', '#d9e1f2', '#ffc7ce', '#c6efce', '#ffeb9c',
  '#f4b084', '#a9d08e', '#9bc2e6', '#ffd966', '#c9c9c9', '#8ea9db', '#ff0000', '#00b050', '#0070c0', '#000000'];

/** Định dạng số như hộp Number Format của Excel. */
const NUMFMTS: { k: string; label: string; pattern: string; sample: string }[] = [
  { k: 'general', label: 'General', pattern: 'General', sample: '1234.5' },
  { k: 'number', label: 'Number', pattern: '#,##0.00', sample: '1,234.50' },
  { k: 'currency', label: 'Currency', pattern: '#,##0 "₫"', sample: '1,235 ₫' },
  { k: 'accounting', label: 'Accounting', pattern: '_-* #,##0 "₫"_-;-* #,##0 "₫"_-;_-* "-" "₫"_-;_-@_-', sample: ' 1,235 ₫' },
  { k: 'shortdate', label: 'Short Date', pattern: 'dd/mm/yyyy', sample: '13/12/2026' },
  { k: 'longdate', label: 'Long Date', pattern: 'dddd, dd mmmm yyyy', sample: 'Sunday, 13 December 2026' },
  { k: 'time', label: 'Time', pattern: 'hh:mm:ss', sample: '19:30:00' },
  { k: 'percent', label: 'Percentage', pattern: '0.00%', sample: '12.50%' },
  { k: 'fraction', label: 'Fraction', pattern: '# ?/?', sample: '1 1/2' },
  { k: 'scientific', label: 'Scientific', pattern: '0.00E+00', sample: '1.23E+03' },
  { k: 'text', label: 'Text', pattern: '@', sample: 'abc' },
];
/** Kiểu ô có sẵn (Cell Styles) giống Excel. */
const CELL_STYLES: { k: string; label: string; bg?: string; cl?: string; bold?: boolean; size?: number }[] = [
  { k: 'normal', label: 'Normal' },
  { k: 'bad', label: 'Bad', bg: '#ffc7ce', cl: '#9c0006' },
  { k: 'good', label: 'Good', bg: '#c6efce', cl: '#006100' },
  { k: 'neutral', label: 'Neutral', bg: '#ffeb9c', cl: '#9c5700' },
  { k: 'title', label: 'Title', cl: '#44546a', bold: true, size: 18 },
  { k: 'h1', label: 'Heading 1', cl: '#44546a', bold: true, size: 15 },
  { k: 'h2', label: 'Heading 2', cl: '#44546a', bold: true, size: 13 },
  { k: 'total', label: 'Total', bold: true },
  { k: 'note', label: 'Note', bg: '#ffffcc' },
  { k: 'accent1', label: 'Accent 1', bg: '#4472c4', cl: '#ffffff' },
  { k: 'accent2', label: 'Accent 2', bg: '#ed7d31', cl: '#ffffff' },
  { k: 'accent6', label: 'Accent 6', bg: '#70ad47', cl: '#ffffff' },
];

/* ---------- Biểu tượng phẳng kiểu Office 2024 ---------- */
const G = '#107c41', B = '#2b579a', R = '#c43e1c', K = '#424242';
const IC: Record<string, ReactNode> = {
  paste: <><rect x="6" y="5" width="16" height="22" rx="2" fill="#fff" stroke={K} /><rect x="10" y="3" width="8" height="5" rx="1.5" fill="#fff" stroke={K} /><rect x="14" y="13" width="13" height="15" rx="1" fill="#fff" stroke={B} /><path d="M17 18h7M17 21h7M17 24h5" stroke={B} /></>,
  cut: <><circle cx="5" cy="12" r="2.5" fill="none" stroke={K} /><circle cx="11" cy="12" r="2.5" fill="none" stroke={K} /><path d="M6.5 10 12 2M9.5 10 4 2" stroke={K} /></>,
  copy: <><rect x="2.5" y="2.5" width="8" height="10" rx="1" fill="#fff" stroke={K} /><rect x="5.5" y="4.5" width="8" height="10" rx="1" fill="#fff" stroke={B} /></>,
  painter: <><rect x="2" y="2" width="10" height="5" rx="1" fill="#f7c948" stroke="#9a6a00" /><path d="M12 4.5h2v4H7.5v2" fill="none" stroke={K} /><rect x="6" y="10" width="3" height="5" rx=".8" fill={K} /></>,
  grow: <><text x="1" y="14" fontSize="13" fontFamily="Segoe UI" fill={K}>A</text><path d="M11 6l2.5-3L16 6" fill="none" stroke={K} /></>,
  shrink: <><text x="1" y="14" fontSize="11" fontFamily="Segoe UI" fill={K}>A</text><path d="M11 3l2.5 3L16 3" fill="none" stroke={K} /></>,
  border: <><rect x="2.5" y="2.5" width="11" height="11" fill="none" stroke="#9e9e9e" strokeDasharray="1.5 1.5" /><path d="M2.5 13.5h11" stroke={K} strokeWidth="1.6" /></>,
  vtop: <><path d="M2 2.5h12" stroke={K} /><path d="M5 5.5h6M5 8h6M5 10.5h6" stroke={B} /></>,
  vmid: <><path d="M5 5h6M5 8h6M5 11h6" stroke={B} /><path d="M2 8h1.5M12.5 8H14" stroke={K} /></>,
  vbot: <><path d="M2 13.5h12" stroke={K} /><path d="M5 5.5h6M5 8h6M5 10.5h6" stroke={B} /></>,
  orient: <><text x="1" y="13" fontSize="9" fontFamily="Segoe UI" fill={K} transform="rotate(-35 6 10)">ab</text><path d="M10 13 15 4m0 0-3 .5M15 4l.3 3" fill="none" stroke={B} /></>,
  hleft: <path d="M2 3.5h12M2 6.5h8M2 9.5h12M2 12.5h8" stroke={K} />,
  hcenter: <path d="M2 3.5h12M4 6.5h8M2 9.5h12M4 12.5h8" stroke={K} />,
  hright: <path d="M2 3.5h12M6 6.5h8M2 9.5h12M6 12.5h8" stroke={K} />,
  outdent: <><path d="M6 3.5h8M6 6.5h8M6 9.5h8M2 12.5h12" stroke={K} /><path d="M4.5 5 2 8l2.5 3" fill="none" stroke={B} /></>,
  indent: <><path d="M6 3.5h8M6 6.5h8M6 9.5h8M2 12.5h12" stroke={K} /><path d="M2 5l2.5 3L2 11" fill="none" stroke={B} /></>,
  wrap: <><path d="M2 3.5h12M2 7.5h10a2 2 0 0 1 0 4H8" fill="none" stroke={K} /><path d="M9.5 9.5 7.5 11.5l2 2" fill="none" stroke={B} /><path d="M2 11.5h3" stroke={K} /></>,
  merge: <><rect x="1.5" y="3.5" width="13" height="9" fill="#fff" stroke={K} /><path d="M3.5 8h9M5 6l-2 2 2 2M11 6l2 2-2 2" fill="none" stroke={B} /></>,
  currency: <text x="3" y="13" fontSize="13" fontFamily="Segoe UI" fill={K}>₫</text>,
  percent: <text x="1.5" y="13" fontSize="12" fontFamily="Segoe UI" fill={K}>%</text>,
  comma: <text x="5" y="11" fontSize="15" fontWeight="700" fontFamily="Segoe UI" fill={K}>,</text>,
  incdec: <><text x="0" y="7" fontSize="6.5" fontFamily="Segoe UI" fill={K}>←0</text><text x="4" y="15" fontSize="6.5" fontFamily="Segoe UI" fill={K}>.00</text></>,
  decdec: <><text x="1" y="7" fontSize="6.5" fontFamily="Segoe UI" fill={K}>.00</text><text x="4" y="15" fontSize="6.5" fontFamily="Segoe UI" fill={K}>→.0</text></>,
  condfmt: <><rect x="4" y="4" width="22" height="22" fill="#fff" stroke={K} /><path d="M4 11.3h22M4 18.6h22M15 4v22" stroke={K} /><rect x="4.5" y="4.5" width="10" height="6.5" fill="#f4b0a8" /><rect x="15.5" y="12" width="10" height="6.3" fill="#f4b0a8" /><rect x="4.5" y="19" width="10" height="6.5" fill="#c43e1c" opacity=".8" /></>,
  cellstyles: <><rect x="4" y="6" width="22" height="18" fill="#fff" stroke={K} /><rect x="4.5" y="6.5" width="21" height="6" fill="#c6efce" /><rect x="4.5" y="13" width="21" height="5.5" fill="#ffc7ce" /><rect x="4.5" y="19" width="21" height="4.5" fill="#ffeb9c" /><path d="M20 22l6-12 2.5 1.3-6 12-3 1.4z" fill="#fff" stroke={B} /></>,
  insertcells: <><rect x="3" y="9" width="24" height="14" fill="#fff" stroke={K} /><path d="M3 16h24M11 9v14M19 9v14" stroke={K} /><rect x="3.5" y="9.5" width="7" height="6" fill="#cfe2f3" /><path d="M14 4v6m-3-3h6" stroke={G} strokeWidth="1.8" /></>,
  deletecells: <><rect x="3" y="9" width="24" height="14" fill="#fff" stroke={K} /><path d="M3 16h24M11 9v14M19 9v14" stroke={K} /><path d="M12 3l6 6m0-6-6 6" stroke={R} strokeWidth="1.8" /></>,
  formatcells: <><rect x="3" y="7" width="24" height="16" fill="#fff" stroke={K} /><path d="M3 12h24M3 17.5h24M11 7v16M19 7v16" stroke={K} /><path d="M7 3v26M23 3v26" stroke={B} strokeDasharray="2 1.5" /></>,
  autosum: <path d="M12 2.5H3l5 5.5-5 5.5h9" fill="none" stroke={K} strokeWidth="1.3" />,
  fill: <><rect x="2.5" y="2.5" width="11" height="11" fill="#fff" stroke={K} /><path d="M8 4.5v7m-2.5-2.5L8 11.5l2.5-2.5" fill="none" stroke={B} /></>,
  clear: <><path d="M6 13.5 2.5 10 9.5 3l4 4-6.5 6.5z" fill="#f8c8e4" stroke="#b4009e" /><path d="M7 13.5h7" stroke={K} /></>,
  sortfilter: <><text x="2" y="12" fontSize="10" fontFamily="Segoe UI" fill={B}>A</text><text x="2" y="25" fontSize="10" fontFamily="Segoe UI" fill={K}>Z</text><path d="M13 5v20m-3-3 3 3 3-3" fill="none" stroke={K} /><path d="M17 6h12l-4.8 6v7l-2.4 1.5V12z" fill="#fff" stroke={K} /></>,
  find: <><circle cx="17" cy="12" r="7.5" fill="#fff" stroke={K} strokeWidth="1.4" /><path d="M11.5 17.5 4 25" stroke={K} strokeWidth="2.4" /></>,
  picture: <><rect x="3" y="5" width="24" height="20" rx="1.5" fill="#fff" stroke={K} /><path d="M4 23l7-8 5 5 3.5-3.5L26 23" fill="#c8ddf0" stroke={B} /><circle cx="20" cy="11" r="2.4" fill="#f7c948" /></>,
  comment: <><path d="M4 5h22v15H13l-6 5v-5H4z" fill="#fff" stroke={K} /><path d="M15 8.5v8m-4-4h8" stroke={G} strokeWidth="1.8" /></>,
  showcomments: <><path d="M3 4h17v12H11l-5 4v-4H3z" fill="#fff" stroke={K} /><path d="M10 9h17v12h-3v4l-5-4h-9z" fill="#e8f1fb" stroke={B} /></>,
  header: <><path d="M7 3h18v26H7z" fill="#fff" stroke={K} /><rect x="9" y="5" width="14" height="5" fill="#bcd3ee" /><path d="M10 14h12M10 17h12M10 20h9" stroke="#bbb" /></>,
  fx: <text x="4" y="22" fontSize="17" fontStyle="italic" fontFamily="Cambria, serif" fill={K}>fx</text>,
  sigma: <path d="M23 6H8l8 9.5L8 25h15" fill="none" stroke={K} strokeWidth="2" />,
  library: <><rect x="5" y="4" width="5" height="22" fill="#fff" stroke={K} /><rect x="12" y="4" width="5" height="22" fill="#e8f1fb" stroke={B} /><path d="M19.5 6l4.8-1.3 5.4 20.3-4.8 1.3z" fill="#fff" stroke={K} /></>,
  sortaz: <><text x="2" y="7" fontSize="7" fontFamily="Segoe UI" fill={B}>A</text><text x="2" y="15" fontSize="7" fontFamily="Segoe UI" fill={K}>Z</text><path d="M11.5 2v12m-2-2 2 2 2-2" fill="none" stroke={K} /></>,
  sortza: <><text x="2" y="7" fontSize="7" fontFamily="Segoe UI" fill={K}>Z</text><text x="2" y="15" fontSize="7" fontFamily="Segoe UI" fill={B}>A</text><path d="M11.5 2v12m-2-2 2 2 2-2" fill="none" stroke={K} /></>,
  sort: <><rect x="3" y="4" width="14" height="22" fill="#fff" stroke={K} /><path d="M3 9.5h14M3 15h14M3 20.5h14" stroke={K} /><text x="19" y="13" fontSize="9" fontFamily="Segoe UI" fill={B}>A</text><text x="19" y="25" fontSize="9" fontFamily="Segoe UI" fill={K}>Z</text></>,
  filter: <path d="M4 5h22l-8.5 10.5V25L12.5 27V15.5z" fill="#fff" stroke={K} strokeWidth="1.3" />,
  clearfilter: <><path d="M2 2.5h10L8 7.5v5l-2 1.2V7.5z" fill="#fff" stroke={K} /><path d="M10 10l4 4m0-4-4 4" stroke={R} /></>,
  reapply: <><path d="M2 2.5h10L8 7.5v5l-2 1.2V7.5z" fill="#fff" stroke={K} /><path d="M14 9.5a3 3 0 1 1-1-2.2" fill="none" stroke={G} /></>,
  t2c: <><rect x="3" y="7" width="10" height="16" fill="#fff" stroke={K} /><path d="M5 11h6M5 15h6M5 19h6" stroke={K} /><path d="M15 15h4m-2-2 2 2-2 2" fill="none" stroke={B} /><rect x="21" y="7" width="7" height="16" fill="#fff" stroke={K} /><path d="M24.5 7v16" stroke={B} /></>,
  tonum: <><rect x="3" y="7" width="24" height="16" fill="#fff" stroke={K} /><text x="6" y="19" fontSize="9" fontFamily="Segoe UI" fill={B}>123</text></>,
  normalview: <><rect x="3" y="5" width="24" height="20" fill="#fff" stroke={K} /><path d="M3 10h24M3 15h24M3 20h24M10 5v20M17 5v20" stroke="#b0b0b0" /></>,
  pagelayout: <><path d="M8 3h16v26H8z" fill="#fff" stroke={K} /><path d="M11 8h10M11 12h10M11 16h10M11 20h7" stroke="#b0b0b0" /></>,
  zoom: <><circle cx="14" cy="13" r="8" fill="#fff" stroke={K} strokeWidth="1.4" /><path d="M19.5 18.5 26 25" stroke={K} strokeWidth="2.4" /><path d="M10 13h8M14 9v8" stroke={B} strokeWidth="1.5" /></>,
  hundred: <><path d="M6 3h20v26H6z" fill="#fff" stroke={K} /><text x="7.5" y="19.5" fontSize="8.5" fontFamily="Segoe UI" fill={B}>100</text></>,
  freeze: <><rect x="3" y="5" width="24" height="20" fill="#fff" stroke={K} /><rect x="3.5" y="5.5" width="23" height="5" fill="#cfe2f3" /><rect x="3.5" y="5.5" width="6" height="19" fill="#cfe2f3" /><path d="M3 10.5h24M9.5 5v20" stroke={B} strokeWidth="1.5" /></>,
  orientation: <><path d="M4 8h16v20H4z" fill="#fff" stroke={K} /><path d="M10 3h18v14H10z" fill="#e8f1fb" stroke={B} /></>,
  gridlines: <><rect x="3" y="5" width="24" height="20" fill="#fff" stroke={K} /><path d="M3 11.5h24M3 18h24M11 5v20M19 5v20" stroke={K} strokeDasharray="1.5 1.5" /></>,
  insertrow: <><rect x="2.5" y="2.5" width="11" height="11" fill="#fff" stroke={K} /><path d="M2.5 8h11" stroke={G} strokeWidth="1.6" /></>,
  insertcol: <><rect x="2.5" y="2.5" width="11" height="11" fill="#fff" stroke={K} /><path d="M8 2.5v11" stroke={G} strokeWidth="1.6" /></>,
  sheet: <><path d="M3 2.5h7l3 3v8H3z" fill="#fff" stroke={K} /><path d="M5 8h6M5 10.5h6" stroke={G} /></>,
  // --- Bổ sung theo ONLYOFFICE ---
  fx16: <text x="1" y="12" fontSize="11" fontStyle="italic" fontFamily="Cambria, serif" fill={B}>fx</text>,
  sub: <><text x="1" y="11" fontSize="11" fontFamily="Segoe UI" fill={K}>X</text><text x="9.5" y="15" fontSize="7.5" fontFamily="Segoe UI" fill={B}>2</text></>,
  sup: <><text x="1" y="13" fontSize="11" fontFamily="Segoe UI" fill={K}>X</text><text x="9.5" y="7" fontSize="7.5" fontFamily="Segoe UI" fill={B}>2</text></>,
  link: <><path d="M13 17l4-4M11 14.5l-3 3a4.2 4.2 0 0 0 6 6l3-3M19 15.5l3-3a4.2 4.2 0 0 0-6-6l-3 3" fill="none" stroke={B} strokeWidth="2" strokeLinecap="round" /></>,
  symbol: <text x="15" y="23" textAnchor="middle" fontSize="22" fontFamily="Cambria, serif" fill={B}>Ω</text>,
  margins: <><path d="M7 3h16v24H7z" fill="#fff" stroke={K} /><path d="M7 7.5h16M7 22.5h16M11 3v24M19 3v24" stroke={B} strokeDasharray="2 1.5" /></>,
  papersize: <><path d="M9 3h14v24H9z" fill="#fff" stroke={K} /><path d="M5 5v20M3 7l2-2 2 2M3 23l2 2 2-2" stroke={B} fill="none" /><path d="M12 9h8M12 13h8M12 17h5" stroke="#bbb" /></>,
  printarea: <><rect x="3" y="4" width="24" height="22" fill="#fff" stroke={K} /><path d="M3 11.3h24M3 18.6h24M11 4v22M19 4v22" stroke="#c8c8c8" /><rect x="7" y="8" width="16" height="14" fill="#dbe9f8" fillOpacity=".7" stroke={B} strokeWidth="1.6" strokeDasharray="3 2" /></>,
  breaks: <><path d="M6 3h18v10H6zM6 19h18v8H6z" fill="#fff" stroke={K} /><path d="M2 16h26" stroke={R} strokeWidth="1.5" strokeDasharray="3 2" /></>,
  printtitles: <><rect x="4" y="4" width="22" height="22" fill="#fff" stroke={K} /><rect x="4.5" y="4.5" width="21" height="5.5" fill="#bcd3ee" /><rect x="4.5" y="4.5" width="5.5" height="21" fill="#bcd3ee" /><path d="M4 10h22M10 4v22M4 15.5h22M4 21h22M18 4v22" stroke={K} strokeOpacity=".55" /></>,
  pagesetup: <><path d="M7 3h13l4 4v20H7z" fill="#fff" stroke={K} /><circle cx="15.5" cy="17" r="4" fill="none" stroke={B} strokeWidth="1.6" /><path d="M15.5 10.5v2.5M15.5 21v2.5M9 17h2.5M19.5 17H22" stroke={B} strokeWidth="1.6" /></>,
  recent: <><circle cx="15" cy="15" r="10" fill="#fff" stroke={K} strokeWidth="1.3" /><path d="M15 8.5V15l4.5 3" fill="none" stroke={B} strokeWidth="1.8" /></>,
  financial: <><rect x="5" y="5" width="20" height="20" rx="2" fill="#fff" stroke={K} /><text x="15" y="21" textAnchor="middle" fontSize="15" fontFamily="Segoe UI" fill={G}>₫</text></>,
  logical: <><rect x="5" y="5" width="20" height="20" rx="2" fill="#fff" stroke={K} /><text x="15" y="20.5" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="Segoe UI" fill={R}>?</text></>,
  textfn: <><rect x="5" y="5" width="20" height="20" rx="2" fill="#fff" stroke={K} /><text x="15" y="20.5" textAnchor="middle" fontSize="14" fontWeight="700" fontFamily="Segoe UI" fill={B}>A</text></>,
  datetime: <><rect x="5" y="6" width="20" height="19" rx="2" fill="#fff" stroke={K} /><path d="M5 11h20" stroke={K} /><path d="M10 4v4M20 4v4" stroke={R} strokeWidth="1.6" /><circle cx="15" cy="18" r="4" fill="none" stroke={B} /><path d="M15 16v2.2l1.6 1" fill="none" stroke={B} /></>,
  lookup: <><rect x="4" y="5" width="16" height="20" fill="#fff" stroke={K} /><path d="M4 11h16M4 17h16M10 5v20" stroke="#bdbdbd" /><circle cx="20" cy="18" r="5" fill="#fff" stroke={B} strokeWidth="1.5" /><path d="M23.5 21.5 27 25" stroke={B} strokeWidth="2" /></>,
  mathfn: <><rect x="5" y="5" width="20" height="20" rx="2" fill="#fff" stroke={K} /><text x="15" y="20" textAnchor="middle" fontSize="13" fontStyle="italic" fontFamily="Cambria, serif" fill="#7030a0">θ</text></>,
  namemgr: <><rect x="4" y="6" width="22" height="18" fill="#fff" stroke={K} /><path d="M4 11h22M4 15.5h22M4 20h22M12 6v18" stroke="#bdbdbd" /><rect x="4.5" y="6.5" width="21" height="4.5" fill="#bcd3ee" /><path d="M6 13.3h4M6 17.8h4M6 22h4" stroke={B} strokeWidth="1.4" /></>,
  definename: <><rect x="2.5" y="4.5" width="11" height="7" fill="#fff" stroke={K} /><path d="M4.5 8h4" stroke={B} strokeWidth="1.3" /><path d="M11 12.5v3m-1.5-1.5h3" stroke={G} strokeWidth="1.3" /></>,
  useinformula: <><text x="1.5" y="12" fontSize="10" fontStyle="italic" fontFamily="Cambria, serif" fill={K}>fx</text><path d="M11 5.5h3.5M11 8.5h3.5M11 11.5h3.5" stroke={B} /></>,
  calcnow: <><rect x="6" y="3" width="18" height="24" rx="2" fill="#fff" stroke={K} /><rect x="9" y="6" width="12" height="5" fill="#dbe9f8" stroke={B} /><path d="M10 15h2M14 15h2M18 15h2M10 19h2M14 19h2M18 19h2M10 23h2M14 23h2" stroke={K} strokeWidth="1.6" /><path d="M18 23h2" stroke={G} strokeWidth="1.8" /></>,
  calcopts: <><rect x="4" y="3" width="15" height="22" rx="2" fill="#fff" stroke={K} /><rect x="6.5" y="6" width="10" height="4.5" fill="#dbe9f8" stroke={B} /><path d="M7.5 14h2M11 14h2M14.5 14h2M7.5 18h2M11 18h2M7.5 22h2M11 22h2" stroke={K} strokeWidth="1.5" /><circle cx="22" cy="21" r="4" fill="#fff" stroke={B} strokeWidth="1.5" /><path d="M22 15.5v2M22 24.5v2M16.5 21h2M25.5 21h2" stroke={B} strokeWidth="1.5" /></>,
  chart: <><path d="M4 4v22h22" fill="none" stroke={K} /><rect x="8" y="14" width="4" height="10" fill={B} /><rect x="14" y="8" width="4" height="16" fill={G} /><rect x="20" y="17" width="4" height="7" fill={R} /></>,
  tablefmt: <><rect x="4" y="5" width="22" height="20" fill="#fff" stroke={K} /><rect x="4.5" y="5.5" width="21" height="5" fill={B} /><rect x="4.5" y="15.5" width="21" height="4.5" fill="#dbe9f8" /><path d="M4 10.5h22M4 15.5h22M4 20h22M11.5 5v20M18.5 5v20" stroke={K} strokeOpacity=".45" /></>,
  goalseek: <><circle cx="15" cy="15" r="10.5" fill="#fff" stroke={K} /><circle cx="15" cy="15" r="6.5" fill="none" stroke={R} strokeWidth="1.5" /><circle cx="15" cy="15" r="2.3" fill={R} /><path d="M15 15 26 4m-4.5.5H26v4.5" fill="none" stroke={G} strokeWidth="1.6" /></>,
  removedup: <><rect x="4" y="4" width="22" height="22" fill="#fff" stroke={K} /><path d="M4 11.3h22M4 18.6h22M15 4v22" stroke={K} strokeOpacity=".5" /><rect x="4.5" y="11.8" width="21" height="6.3" fill="#f4b0a8" /><path d="M19 12l6 6m0-6-6 6" stroke={R} strokeWidth="1.8" /></>,
  validation: <><rect x="3" y="7" width="24" height="16" fill="#fff" stroke={K} /><path d="M7 15l3 3 5.5-6.5" fill="none" stroke={G} strokeWidth="2" /><circle cx="22" cy="15" r="4.2" fill="none" stroke={R} strokeWidth="1.5" /><path d="M19 18l6-6" stroke={R} strokeWidth="1.5" /></>,
  fromtext: <><path d="M5 3h12l5 5v19H5z" fill="#fff" stroke={K} /><path d="M17 3v5h5" fill="none" stroke={K} /><path d="M8 13h9M8 16.5h9M8 20h6" stroke="#9e9e9e" /><path d="M19 22h8m-3-3 3 3-3 3" fill="none" stroke={G} strokeWidth="1.8" /></>,
  delcomment: <><path d="M4 5h22v15H13l-6 5v-5H4z" fill="#fff" stroke={K} /><path d="M11.5 9l7 7m0-7-7 7" stroke={R} strokeWidth="1.8" /></>,
  prevcomment: <><path d="M4 5h22v15H13l-6 5v-5H4z" fill="#fff" stroke={K} /><path d="M19 12.5h-8m3-3-3 3 3 3" fill="none" stroke={B} strokeWidth="1.8" /></>,
  nextcomment: <><path d="M4 5h22v15H13l-6 5v-5H4z" fill="#fff" stroke={K} /><path d="M11 12.5h8m-3-3 3 3-3 3" fill="none" stroke={B} strokeWidth="1.8" /></>,
};
const I = ({ n, s = 16 }: { n: string; s?: number }) => (
  <svg width={s} height={s} viewBox={s >= 24 ? '0 0 30 30' : '0 0 16 16'} aria-hidden="true">{IC[n]}</svg>
);
const Big = ({ n }: { n: string }) => <I n={n} s={32} />;

type Style = { ff?: string; fs?: number; bl?: number; it?: number; ul?: { s?: number }; st?: { s?: number }; va?: number; cl?: { rgb?: string }; bg?: { rgb?: string }; ht?: number; vt?: number; tb?: number };

export interface SheetRibbonProps {
  api: () => FUniver | null;
  tab: string;
  flash?: (m: string) => void;
  onPrintPreview?: () => void;
  openHF: () => void;
  zoom?: number; setZoom?: (z: number) => void;
  /** Thiết lập trang của trang tính đang mở (lề, khổ giấy, vùng in, ngắt trang…) */
  page: PageSetup; setPage: (v: PageSetup) => void;
  openPageSetup: (tab?: PageSetupTab) => void;
  insertPicture: () => void;
  openPasteSpecial: () => void;
}

export function SheetRibbon({ api, tab, flash, onPrintPreview, openHF, zoom = 1, setZoom, page, setPage, openPageSetup, insertPicture, openPasteSpecial }: SheetRibbonProps) {
  const [, refresh] = useReducer((x: number) => x + 1, 0);
  const landscape = !!page.landscape;
  const setLandscape = (v: boolean) => setPage({ ...page, landscape: v });
  const [dupBox, setDupBox] = useState<Box | null>(null);
  const [textFile, setTextFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [nameDlg, setNameDlg] = useState(false);
  const [tblDlg, setTblDlg] = useState<{ box: Box; style: string } | null>(null);
  const [goalDlg, setGoalDlg] = useState(false);
  const [chartDlg, setChartDlg] = useState<{ box: Box; kind: ChartKind } | null>(null);
  const textInput = useRef<HTMLInputElement>(null);
  const [fontColor, setFontColor] = useState('#c00000');
  const [fillColor, setFillColor] = useState('#ffff00');
  const [bMode, setBMode] = useState<DrawMode>('');
  const [bLine, setBLine] = useState<BorderLine>({ color: '#000000', style: 'thin' });
  // Cập nhật trạng thái nút (In đậm, phông, cỡ chữ…) theo ô đang chọn
  useEffect(() => {
    let raf = 0;
    const tick = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(refresh); };
    let sub: { dispose(): void } | undefined;
    const id = setInterval(() => {
      const wb = api()?.getActiveWorkbook();
      if (wb && !sub) { sub = wb.onCommandExecuted(tick); tick(); clearInterval(id); }
    }, 200);
    return () => { clearInterval(id); sub?.dispose(); cancelAnimationFrame(raf); };
  }, [api]);

  const u = api();
  const wb = u?.getActiveWorkbook();
  const ws = wb?.getActiveSheet();
  const rg = ws?.getActiveRange() ?? wb?.getActiveRange() ?? null;
  let st: Style = {};
  try { st = (rg?.getCellStyleData() as Style) ?? {}; } catch { /* chưa sẵn sàng */ }
  let curFmt = 'General';
  try { curFmt = (rg as unknown as { getNumberFormat?: () => string })?.getNumberFormat?.() || 'General'; } catch { /* */ }
  const fmtKey = NUMFMTS.find((f) => f.pattern === curFmt)?.k ?? (curFmt === 'General' || !curFmt ? 'general' : 'custom');
  const curFont = st.ff || 'Calibri';
  const curSize = st.fs || 11;

  const run = (id: string, params?: object) => { if (!u) return; u.executeCommand(id, params).catch((e) => console.warn(id, e)); };
  const hideShow = (axis: Axis, hide: boolean) => { const m = u ? setHidden(u, axis, hide) : ''; if (m) flash?.(m); };
  const R = (fn: (r: NonNullable<typeof rg>) => void) => { if (rg) { try { fn(rg); } catch (e) { console.warn(e); } refresh(); } };
  const on = (b: boolean | undefined) => (b ? 'on' : '');
  const setFmt = (p: string) => R((r) => (r as unknown as { setNumberFormat(p: string): void }).setNumberFormat(p));
  const stepDecimal = (d: 1 | -1) => run(d > 0 ? 'sheet.command.numfmt.add.decimal.command' : 'sheet.command.numfmt.subtract.decimal.command');

  /** AutoSum (Σ): như Excel, lấy dải số liền phía trên (hoặc bên trái) ô đang chọn. */
  const autoSum = (fn = 'SUM') => {
    if (!ws || !rg) return;
    const col = (n: number) => { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    const isNum = (r: number, c: number) => { const v = ws.getRange(r, c).getValue(); return typeof v === 'number'; };
    const r0 = rg.getRow(), c0 = rg.getColumn(), r1 = rg.getLastRow(), c1 = rg.getLastColumn();
    if (r1 > r0 || c1 > c0) {
      // Chọn nhiều ô: ghi kết quả ngay dưới mỗi cột đã chọn
      for (let c = c0; c <= c1; c++) ws.getRange(r1 + 1, c).setFormula(`=${fn}(${col(c)}${r0 + 1}:${col(c)}${r1 + 1})`);
      return;
    }
    let a = r0 - 1;
    while (a >= 0 && isNum(a, c0)) a--;
    if (a < r0 - 1) { rg.setFormula(`=${fn}(${col(c0)}${a + 2}:${col(c0)}${r0})`); return; }
    let b = c0 - 1;
    while (b >= 0 && isNum(r0, b)) b--;
    if (b < c0 - 1) { rg.setFormula(`=${fn}(${col(b + 1)}${r0 + 1}:${col(c0 - 1)}${r0 + 1})`); return; }
    rg.setFormula(`=${fn}()`);
    flash?.(t('Select the cells to add up, then press AutoSum.'));
  };
  const autoSumDD = (big: boolean) => (
    <div className="split sheet-split">
      <RB big={big} title={t('AutoSum')} label={big ? undefined : t('AutoSum')} onClick={() => autoSum()}>{big ? <Big n="sigma" /> : <I n="autosum" />}</RB>
      <DD title={t('AutoSum')} icon={null} cls="split-arrow">
        {(close) => <>{([['SUM', 'Sum'], ['AVERAGE', 'Average'], ['COUNT', 'Count Numbers'], ['MAX', 'Max'], ['MIN', 'Min']] as const).map(([f, l]) => (
          <MI key={f} onClick={() => { close(); autoSum(f); }}>{t(l)}</MI>))}
          <div className="msep" />
          <MI onClick={() => { close(); run('formula-ui.operation.more-functions'); }}>{t('More Functions...')}</MI>
        </>}
      </DD>
    </div>
  );

  const colorSplit = (title: string, icon: ReactNode, color: string, colors: string[], pick: (c: string) => void, none: () => void, noneLabel: string, setCur: (c: string) => void) => (
    <div className="split">
      <RB title={title} onClick={() => pick(color)}><span className="color-ico">{icon}<i style={{ background: color }} /></span></RB>
      <DD title={title} icon={null} cls="split-arrow">
        {(close) => (
          <div className="palette">
            {colors.map((c) => <button key={c} style={{ background: c }} title={c} onClick={() => { setCur(c); pick(c); close(); }} />)}
            <button className="none" onClick={() => { none(); close(); }}>{noneLabel}</button>
          </div>
        )}
      </DD>
    </div>
  );
  // Viền: kiểu đường của Univer (BorderStyleTypes)
  const UST: Record<LineStyle, number> = { thin: 1, hair: 2, dotted: 3, dashed: 4, dashDot: 5, medium: 8, mediumDashed: 9, thick: 13, double: 7 };
  const bset = (type: string, style = UST[bLine.style], color = bLine.color) => run('sheet.command.set-border-basic', { value: { type, color, style } });
  const pickBorder = (k: BorderKind) => {
    const c = bLine.color, s = UST[bLine.style];
    switch (k) {
      case 'thickOutside': return bset('outside', 13, c);
      case 'doubleBottom': return bset('bottom', 7, c);
      case 'thickBottom': return bset('bottom', 13, c);
      case 'topBottom': bset('top', s, c); return bset('bottom', s, c);
      case 'topThickBottom': bset('top', s, c); return bset('bottom', 13, c);
      case 'topDoubleBottom': bset('top', s, c); return bset('bottom', 7, c);
      case 'insideH': return bset('horizontal');
      case 'insideV': return bset('vertical');
      default: return bset(k);
    }
  };
  // Vẽ Viền: kéo chọn vùng ô rồi thả chuột -> kẻ viền ngoài / lưới / xóa viền cho vùng đó
  useEffect(() => {
    if (!bMode) return;
    const up = (e: PointerEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('.univer-container, canvas')) return;
      setTimeout(() => bset(bMode === 'erase' ? 'none' : bMode === 'grid' ? 'all' : 'outside'), 30);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setBMode(''); };
    window.addEventListener('pointerup', up, true); window.addEventListener('keydown', key);
    document.body.classList.add('bd-drawing', `bd-${bMode}`);
    return () => { window.removeEventListener('pointerup', up, true); window.removeEventListener('keydown', key); document.body.classList.remove('bd-drawing', 'bd-draw', 'bd-grid', 'bd-erase'); };
  }, [bMode, bLine]);
  const borderDD = <><BorderMenu onPick={pickBorder} mode={bMode} setMode={setBMode} line={bLine} setLine={setBLine} /><DrawBar mode={bMode} onExit={() => setBMode('')} /></>;

  const applyCellStyle = (k: string) => R((r) => {
    const s = CELL_STYLES.find((x) => x.k === k)!;
    r.setBackgroundColor(s.bg ?? (null as unknown as string));
    r.setFontColor(s.cl ?? (null as unknown as string));
    r.setFontWeight(s.bold ? 'bold' : 'normal');
    if (s.size) r.setFontSize(s.size); else if (k === 'normal') r.setFontSize(11);
    if (k === 'total') run('sheet.command.set-border-basic', { value: { type: 'top', color: '#4472c4', style: 1 } });
  });

  const freezeDD = (big = true) => (
    <DD big={big} title={t('Freeze Panes')} icon={<Big n="freeze" />} width={220}>
      {(close) => <>
        <MI onClick={() => { close(); run('sheet.command.set-selection-frozen'); }}>{t('Freeze Panes')}</MI>
        <MI onClick={() => { close(); run('sheet.command.set-first-row-frozen'); }}>{t('Freeze Top Row')}</MI>
        <MI onClick={() => { close(); run('sheet.command.set-first-column-frozen'); }}>{t('Freeze First Column')}</MI>
        <div className="msep" />
        <MI onClick={() => { close(); run('sheet.command.cancel-frozen'); }}>{t('Unfreeze Panes')}</MI>
      </>}
    </DD>
  );
  const gridOn = !(ws?.hasHiddenGridLines?.() ?? false);
  const gridChk = (
    <label className="chk"><input type="checkbox" checked={gridOn} onChange={(e) => { ws?.setHiddenGridlines(!e.target.checked); refresh(); }} /> {t('Gridlines')}</label>
  );
  const sortItems = (close: () => void) => <>
    <MI icon={<I n="sortaz" />} onClick={() => { close(); run('sheet.command.sort-range-asc'); }}>{t('Sort A to Z')}</MI>
    <MI icon={<I n="sortza" />} onClick={() => { close(); run('sheet.command.sort-range-desc'); }}>{t('Sort Z to A')}</MI>
    <MI onClick={() => { close(); run('sheet.command.sort-range-custom'); }}>{t('Custom Sort...')}</MI>
    <div className="msep" />
    <MI icon={<I n="filter" s={16} />} onClick={() => { close(); run('sheet.command.smart-toggle-filter'); }}>{t('Filter')}</MI>
    <MI icon={<I n="clearfilter" />} onClick={() => { close(); run('sheet.command.clear-filter-criteria'); }}>{t('Clear')}</MI>
    <MI icon={<I n="reapply" />} onClick={() => { close(); run('sheet.command.re-calc-filter'); }}>{t('Reapply')}</MI>
  </>;

  /* ===== Hộp thoại dùng chung (vẽ ngoài Ribbon để không bị thu phóng theo Ribbon) ===== */
  const dialogs = createPortal(<>
    {dupBox && <RemoveDuplicatesDialog api={api} box={dupBox} flash={flash} onClose={() => setDupBox(null)} />}
    {textFile && <TextImportDialog api={api} file={textFile} flash={flash} onClose={() => setTextFile(null)} />}
    {nameDlg && <DefineNameDialog api={api} flash={flash} onClose={() => { setNameDlg(false); refresh(); }} />}
    {tblDlg && <FormatTableDialog api={api} box={tblDlg.box} styleKey={tblDlg.style} flash={flash} onClose={() => setTblDlg(null)} />}
    {goalDlg && <GoalSeekDialog api={api} flash={flash} onClose={() => setGoalDlg(false)} />}
    {chartDlg && <ChartDialog api={api} box={chartDlg.box} kind={chartDlg.kind} flash={flash} onClose={() => setChartDlg(null)} />}
  </>, document.body);
  /** Menu một nhóm hàm: bấm tên hàm để bắt đầu gõ công thức "=TÊN(" trong ô đang chọn */
  const fnItems = (names: string[], close: () => void) => (
    <div className="fx-menu">
      {names.map((n) => (
        <MI key={n} icon={<I n="fx16" />} onClick={() => { close(); if (u) void insertFunction(u, n).then(refresh); }}><b>{n}</b><small>{functionAbstract(u ?? null, n)}</small></MI>
      ))}
      <div className="msep" />
      <MI onClick={() => { close(); run('formula-ui.operation.more-functions'); }}>{t('More Functions...')}</MI>
    </div>
  );
  const fnDD = (cat: string, icon: string) => {
    const c = FN_LIBRARY.find((x) => x.k === cat)!;
    return <DD big title={t(c.label)} icon={<Big n={icon} />} width={340}>{(close) => fnItems(c.fns, close)}</DD>;
  };
  const symbolDD = (
    <DD big title={t('Symbol')} icon={<Big n="symbol" />} width={296}>
      {(close) => <div className="sym-grid">{SYMBOLS.map((x) => <button key={x} title={x} onClick={() => { close(); if (u) void insertSymbol(u, x); }}>{x}</button>)}</div>}
    </DD>
  );
  const headingsOn = !page.hideHeadings;
  const setHeadings = (show: boolean) => { applyHeadings(ws ?? null, show); setPage({ ...page, hideHeadings: show ? undefined : true }); };

  /* ===== Chèn ===== */
  if (tab === 'insert') return (
    <div className="ribbon-body">
      <RG label={t('Illustrations')}>
        <RB big title={t('Pictures')} onClick={insertPicture}><Big n="picture" /></RB>
      </RG>
      <RG label={t('Charts')}>
        <DD big title={t('Chart')} icon={<Big n="chart" />} width={200}>
          {(close) => <>{(Object.keys(CHART_LABEL) as ChartKind[]).map((k) => (
            <MI key={k} onClick={() => {
              close();
              const box = ws ? selectionOrRegion(ws) : null;
              if (!box) { flash?.(t('Select the data to chart first.')); return; }
              setChartDlg({ box, kind: k });
            }}>{t(CHART_LABEL[k])}</MI>
          ))}</>}
        </DD>
      </RG>
      <RG label={t('Links')}>
        <RB big title={t('Link')} onClick={() => run('sheet.operation.insert-hyper-link')}><Big n="link" /></RB>
      </RG>
      <RG label={t('Comments')}>
        <RB big title={t('Comment')} onClick={() => run('sheet.operation.show-comment-modal')}><Big n="comment" /></RB>
      </RG>
      <RG label={t('Text')}>
        <RB big title={t('Header & Footer')} onClick={openHF}><Big n="header" /></RB>
      </RG>
      <RG label={t('Symbols')}>
        {symbolDD}
      </RG>
      <RG label={t('Function')}>
        <RB big title={t('Insert Function')} onClick={() => run('formula-ui.operation.insert-function')}><Big n="fx" /></RB>
      </RG>
      {dialogs}
    </div>
  );

  /* ===== Bố trí Trang ===== */
  if (tab === 'layout') {
    const m = marginsOf(page);
    const preset = MARGIN_PRESETS.find((p) => sameMargins(p.m, m));
    const paper = paperOf(page.paper);
    const sc = scaleOf(page);
    const sel = () => selectionRefs(u ?? null);
    const setScale = (w: number, h: number, scale?: number) => { setPage(withScale(page, w, h, scale)); keepSheetScaling(); };
    const pagesSel = (title: string, v: number, set: (n: number) => void) => (
      <select title={title} value={v} onChange={(e) => set(+e.target.value)}>
        <option value={0}>{t('Automatic')}</option>
        {[...new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, v])].filter((n) => n > 0).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? t('1 page') : t('{n} pages', { n })}</option>)}
      </select>
    );
    const rowBreaks = page.rowBreaks ?? [], colBreaks = page.colBreaks ?? [];
    const uniq = (a: number[]) => [...new Set(a)].sort((x, y) => x - y);
    const addBreak = () => {
      const x = sel();
      if (!x.row && !x.col) { flash?.(t('Select the cell where the new page should start (not A1), then insert the page break.')); return; }
      setPage({ ...page, rowBreaks: x.row ? uniq([...rowBreaks, x.row]) : rowBreaks, colBreaks: x.col ? uniq([...colBreaks, x.col]) : colBreaks });
      flash?.([x.row ? t('Page break inserted above row {r}', { r: x.row + 1 }) : '', x.col ? t('Page break inserted left of column {c}', { c: x.cols.split(':')[0] }) : ''].filter(Boolean).join(' · '));
    };
    const removeBreak = () => {
      const x = sel();
      if (!rowBreaks.includes(x.row) && !colBreaks.includes(x.col)) { flash?.(t('There is no manual page break at the selected cell.')); return; }
      setPage({ ...page, rowBreaks: rowBreaks.filter((r) => r !== x.row), colBreaks: colBreaks.filter((c) => c !== x.col) });
      flash?.(t('Page break removed'));
    };
    const colLetter = (c: number) => { let o = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) o = String.fromCharCode(65 + ((c - 1) % 26)) + o; return o; };
    return (
      <div className="ribbon-body">
        <RG label={t('Page Setup')} launcher={() => openPageSetup('page')}>
          <DD big title={t('Margins')} icon={<Big n="margins" />} width={270}>
            {(close) => <>
              {MARGIN_PRESETS.map((p) => (
                <MI key={p.k} on={preset?.k === p.k} icon={<I n="margins" s={26} />} onClick={() => { close(); setPage({ ...page, margins: p.k === 'normal' ? undefined : { ...p.m } }); }}>
                  <b>{t(p.label)}</b><br />
                  <small>{t('Top')}: {cmText(p.m.t * 2.54)} · {t('Bottom')}: {cmText(p.m.b * 2.54)}<br />{t('Left')}: {cmText(p.m.l * 2.54)} · {t('Right')}: {cmText(p.m.r * 2.54)}</small>
                </MI>
              ))}
              <div className="msep" />
              <MI on={!preset} onClick={() => { close(); openPageSetup('margins'); }}>{t('Custom Margins…')}</MI>
            </>}
          </DD>
          <DD big title={t('Orientation')} icon={<Big n="orientation" />}>
            {(close) => <>
              <MI on={!landscape} onClick={() => { close(); setLandscape(false); }}>{t('Portrait')}</MI>
              <MI on={landscape} onClick={() => { close(); setLandscape(true); }}>{t('Landscape')}</MI>
            </>}
          </DD>
          <DD big title={t('Size')} icon={<Big n="papersize" />} width={230}>
            {(close) => <>{PAPER_SIZES.map((p) => (
              <MI key={p.code} on={paper.code === p.code} onClick={() => { close(); setPage({ ...page, paper: p.code === 9 ? undefined : p.code }); }}>
                <b>{p.label}</b> <small>{cmText(p.w)} × {cmText(p.h)}</small>
              </MI>
            ))}</>}
          </DD>
          <DD big title={t('Print Area')} icon={<Big n="printarea" />} width={230}>
            {(close) => <>
              <MI onClick={() => { close(); const a = sel().area; if (a) { setPage({ ...page, printArea: a }); flash?.(t('Print area set to {a}', { a })); } }}>{t('Set Print Area')}</MI>
              {page.printArea && <MI onClick={() => { close(); const a = sel().area; if (a) { const v = `${page.printArea},${a}`; setPage({ ...page, printArea: v }); flash?.(t('Print area set to {a}', { a: v })); } }}>{t('Add to Print Area')}</MI>}
              <MI onClick={() => { close(); setPage({ ...page, printArea: undefined }); flash?.(t('Print area cleared; the whole sheet will print.')); }}>{t('Clear Print Area')}</MI>
              <div className="msep" />
              <div className="mi-note">{page.printArea ? t('Current print area: {a}', { a: page.printArea }) : t('No print area: the whole sheet prints.')}</div>
            </>}
          </DD>
          <DD big title={t('Breaks')} icon={<Big n="breaks" />} width={250}>
            {(close) => <>
              <MI onClick={() => { close(); addBreak(); }}>{t('Insert Page Break')}</MI>
              <MI onClick={() => { close(); removeBreak(); }}>{t('Remove Page Break')}</MI>
              <MI onClick={() => { close(); setPage({ ...page, rowBreaks: undefined, colBreaks: undefined }); flash?.(t('All manual page breaks removed')); }}>{t('Reset All Page Breaks')}</MI>
              <div className="msep" />
              <div className="mi-note">{rowBreaks.length || colBreaks.length
                ? [rowBreaks.length ? t('New page before row: {list}', { list: rowBreaks.map((r) => r + 1).join(', ') }) : '', colBreaks.length ? t('New page before column: {list}', { list: colBreaks.map(colLetter).join(', ') }) : ''].filter(Boolean).join(' · ')
                : t('No manual page breaks. A break starts a new page above and to the left of the selected cell.')}</div>
            </>}
          </DD>
          <RB big title={t('Print Titles')} cls={on(!!(page.titleRows || page.titleCols))} onClick={() => openPageSetup('sheet')}><Big n="printtitles" /></RB>
          <RB big title={t('Header & Footer')} onClick={openHF}><Big n="header" /></RB>
          <RB big title={t('Print Preview')} onClick={() => onPrintPreview?.()}><Big n="pagelayout" /></RB>
        </RG>
        <RG label={t('Scale to Fit')} launcher={() => openPageSetup('page')}>
          <div className="scale-box">
            <span>{t('Width')}:</span>{pagesSel(t('Shrink the printout to this many pages wide'), sc.w, (n) => setScale(n, sc.h, sc.scale))}
            <span>{t('Height')}:</span>{pagesSel(t('Shrink the printout to this many pages tall'), sc.h, (n) => setScale(sc.w, n, sc.scale))}
            <span>{t('Scale')}:</span><NumBox title={t('Print scale (%), used when Width and Height are Automatic')} value={sc.w || sc.h ? 100 : sc.scale} min={10} max={400} step={5} disabled={sc.w > 0 || sc.h > 0} suffix="%" onCommit={(n) => setScale(0, 0, n)} />
          </div>
        </RG>
        <RG label={t('Sheet Options')} launcher={() => openPageSetup('sheet')}>
          <div className="sopt">
            <span /><b>{t('View')}</b><b>{t('Print')}</b>
            <span>{t('Gridlines')}</span>
            <label className="chk" title={t('View Gridlines')}><input type="checkbox" checked={gridOn} onChange={(e) => { ws?.setHiddenGridlines(!e.target.checked); refresh(); }} /></label>
            <label className="chk" title={t('Print gridlines')}><input type="checkbox" checked={!!page.gridlines} onChange={(e) => setPage({ ...page, gridlines: e.target.checked || undefined })} /></label>
            <span>{t('Headings')}</span>
            <label className="chk" title={t('View row and column headings')}><input type="checkbox" checked={headingsOn} onChange={(e) => setHeadings(e.target.checked)} /></label>
            <label className="chk" title={t('Print row and column headings')}><input type="checkbox" checked={!!page.headings} onChange={(e) => setPage({ ...page, headings: e.target.checked || undefined })} /></label>
          </div>
        </RG>
      </div>
    );
  }

  /* ===== Công thức ===== */
  if (tab === 'formulas') {
    const recent = recentFunctions();
    const names = listDefinedNames(u ?? null);
    return (
      <div className="ribbon-body">
        <RG label={t('Function Library')}>
          <RB big title={t('Insert Function')} onClick={() => run('formula-ui.operation.insert-function')}><Big n="fx" /></RB>
          {autoSumDD(true)}
          <DD big title={t('Recently Used')} icon={<Big n="recent" />} width={340}>
            {(close) => (recent.length ? fnItems(recent, close) : <div className="mi-note">{t('Functions you insert from this tab are listed here.')}</div>)}
          </DD>
          {fnDD('financial', 'financial')}
          {fnDD('logical', 'logical')}
          {fnDD('text', 'textfn')}
          {fnDD('date', 'datetime')}
          {fnDD('lookup', 'lookup')}
          {fnDD('math', 'mathfn')}
          <DD big title={t('More Functions')} icon={<Big n="library" />} width={340}>
            {(close) => <><div className="mh">{t('Statistical')}</div>{fnItems(FN_LIBRARY.find((x) => x.k === 'statistical')!.fns, close)}</>}
          </DD>
        </RG>
        <RG label={t('Defined Names')}>
          <RB big title={t('Name Manager')} onClick={() => run('sidebar.operation.defined-name', { value: 'open' })}><Big n="namemgr" /></RB>
          <div className="rcol">
            <RB title={t('Define Name')} label={t('Define Name')} onClick={() => setNameDlg(true)}><I n="definename" /></RB>
            <DD title={t('Use in Formula')} label={t('Use in Formula')} icon={<I n="useinformula" />} width={260}>
              {(close) => (names.length
                ? <>{names.map((n) => <MI key={n.name + (n.local ?? '')} onClick={() => { close(); if (u) void startCellEdit(u, `=${n.name}`); }}><b>{n.name}</b> <small>{n.ref}</small></MI>)}</>
                : <div className="mi-note">{t('No names yet. Select cells and choose Define Name.')}</div>)}
            </DD>
          </div>
        </RG>
        <RG label={t('Calculation')}>
          <RB big title={t('Calculation Options')} onClick={() => run('sheets-formula-ui.operation.calculation-options')}><Big n="calcopts" /></RB>
          <RB big title={t('Calculate Now')} onClick={() => { try { (u as unknown as { getFormula(): { executeCalculation(): void } }).getFormula().executeCalculation(); flash?.(t('All formulas recalculated')); } catch (e) { console.warn(e); } }}><Big n="calcnow" /></RB>
        </RG>
        {dialogs}
      </div>
    );
  }

  /* ===== Dữ liệu ===== */
  if (tab === 'data') {
    const openDup = () => {
      const box = ws ? selectionOrRegion(ws) : null;
      if (!box || (box.r0 === box.r1)) { flash?.(t('Select the table (or one cell inside it) to remove duplicates from.')); return; }
      setDupBox(box);
    };
    const clearValidation = () => {
      if (!wb || !ws || !rg) return;
      run('sheets.command.clear-range-data-validation', { unitId: wb.getId(), subUnitId: ws.getSheetId(), ranges: [{ startRow: rg.getRow(), endRow: rg.getRow() + rg.getHeight() - 1, startColumn: rg.getColumn(), endColumn: rg.getColumn() + rg.getWidth() - 1 }] });
    };
    return (
      <div className="ribbon-body">
        <RG label={t('Get Data')}>
          <RB big title={t('From Text/CSV')} onClick={() => textInput.current?.click()}><Big n="fromtext" /></RB>
          <input ref={textInput} type="file" accept=".csv,.txt,.tsv,.tab,.prn,text/plain,text/csv" hidden onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void f.arrayBuffer().then((b) => setTextFile({ name: f.name, bytes: new Uint8Array(b) }));
            e.target.value = '';
          }} />
        </RG>
        <RG label={t('Sort & Filter')}>
          <div className="rcol">
            <RB title={t('Sort A to Z')} onClick={() => run('sheet.command.sort-range-asc')}><I n="sortaz" /></RB>
            <RB title={t('Sort Z to A')} onClick={() => run('sheet.command.sort-range-desc')}><I n="sortza" /></RB>
          </div>
          <RB big title={t('Sort')} onClick={() => run('sheet.command.sort-range-custom')}><Big n="sort" /></RB>
          <RB big title={t('Filter')} onClick={() => run('sheet.command.smart-toggle-filter')}><Big n="filter" /></RB>
          <div className="rcol">
            <RB title={t('Clear')} label={t('Clear')} onClick={() => run('sheet.command.clear-filter-criteria')}><I n="clearfilter" /></RB>
            <RB title={t('Reapply')} label={t('Reapply')} onClick={() => run('sheet.command.re-calc-filter')}><I n="reapply" /></RB>
          </div>
        </RG>
        <RG label={t('Data Tools')}>
          <RB big title={t('Text to Columns')} onClick={() => run('sheet.command.split-text-to-columns')}><Big n="t2c" /></RB>
          <RB big title={t('Remove Duplicates')} onClick={openDup}><Big n="removedup" /></RB>
          <DD big title={t('Data Validation')} icon={<Big n="validation" />} width={240}>
            {(close) => <>
              <MI onClick={() => { close(); run('data-validation.command.addRuleAndOpen'); }}>{t('Data Validation...')}</MI>
              <MI onClick={() => { close(); run('data-validation.command.addRuleAndOpen', { rule: { type: 'list' } }); }}>{t('Dropdown list')}</MI>
              <MI onClick={() => { close(); run('data-validation.operation.open-validation-panel', {}); }}>{t('Manage validation rules')}</MI>
              <div className="msep" />
              <MI onClick={() => { close(); clearValidation(); }}>{t('Clear validation in the selected cells')}</MI>
            </>}
          </DD>
          <RB big title={t('Convert to Number')} onClick={() => run('sheet.command.text-to-number')}><Big n="tonum" /></RB>
        </RG>
        <RG label={t('Forecast')}>
          <RB big title={t('Goal Seek')} onClick={() => setGoalDlg(true)}><Big n="goalseek" /></RB>
        </RG>
        {dialogs}
      </div>
    );
  }

  /* ===== Xem lại ===== */
  if (tab === 'review') {
    type Clearable = { clearComments?: () => Promise<boolean> };
    const done = (p: Promise<unknown> | undefined, msg: string) => { void Promise.resolve(p).then(() => { flash?.(msg); refresh(); }).catch((e) => console.warn(e)); };
    const go = (d: 1 | -1) => { if (u && !gotoComment(u, d)) flash?.(t('This sheet has no comments.')); };
    return (
      <div className="ribbon-body">
        <RG label={t('Comments')}>
          <RB big title={t('New Comment')} onClick={() => run('sheet.operation.show-comment-modal')}><Big n="comment" /></RB>
          <DD big title={t('Delete')} icon={<Big n="delcomment" />} width={250}>
            {(close) => <>
              <MI onClick={() => { close(); done((rg as unknown as { clearCommentsAsync?: () => Promise<boolean> } | null)?.clearCommentsAsync?.(), t('Comments in the selected cells deleted')); }}>{t('Delete comments in the selected cells')}</MI>
              <MI onClick={() => { close(); done((ws as unknown as Clearable | undefined)?.clearComments?.(), t('All comments on this sheet deleted')); }}>{t('Delete all comments on this sheet')}</MI>
              <MI onClick={() => { close(); if (confirm(t('Delete every comment in this workbook?'))) done((wb as unknown as Clearable | undefined)?.clearComments?.(), t('All comments in the workbook deleted')); }}>{t('Delete all comments in the workbook')}</MI>
            </>}
          </DD>
          <RB big title={t('Previous')} onClick={() => go(-1)}><Big n="prevcomment" /></RB>
          <RB big title={t('Next')} onClick={() => go(1)}><Big n="nextcomment" /></RB>
          <RB big title={t('Show Comments')} onClick={() => run('sheet.operation.toggle-comment-panel')}><Big n="showcomments" /></RB>
        </RG>
        <RG label={t('Editing')}>
          <RB big title={t('Find & Replace')} onClick={() => run('ui.operation.open-replace-dialog')}><Big n="find" /></RB>
        </RG>
      </div>
    );
  }

  /* ===== Xem ===== */
  if (tab === 'view') return (
    <div className="ribbon-body">
      <RG label={t('Workbook Views')}>
        <RB big title={t('Normal')} cls="on" onClick={() => {}}><Big n="normalview" /></RB>
        <RB big title={t('Page Layout')} onClick={() => onPrintPreview?.()}><Big n="pagelayout" /></RB>
      </RG>
      <RG label={t('Show')}>
        <div className="rcol rcol3">
          <label className="chk"><input type="checkbox" checked={formulaBarOn()} onChange={(e) => { setFormulaBar(e.target.checked); refresh(); }} /> {t('Formula Bar')}</label>
          {gridChk}
          <label className="chk"><input type="checkbox" checked={headingsOn} onChange={(e) => setHeadings(e.target.checked)} /> {t('Headings')}</label>
        </div>
      </RG>
      <RG label={t('Zoom')}>
        <DD big title={t('Zoom')} icon={<Big n="zoom" />}>
          {(close) => <>{[0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => <MI key={z} on={Math.abs(zoom - z) < 0.01} onClick={() => { setZoom?.(z); close(); }}>{z * 100}%</MI>)}</>}
        </DD>
        <RB big title="100%" onClick={() => setZoom?.(1)}><Big n="hundred" /></RB>
      </RG>
      <RG label={t('Window')}>
        {freezeDD()}
      </RG>
    </div>
  );

  /* ===== Trang chủ ===== */
  return (
    <div className="ribbon-body">
      <RG label={t('Clipboard')}>
        <div className="pa-split">
          <RB big title={t('Paste')} onClick={() => runPaste(u, { what: 'all' }, flash)}><Big n="paste" /></RB>
          <DD title={t('Paste special')} icon={null} cls="pa-arrow" width={250}>
            {(close) => <PasteGrid onPick={(o) => { close(); runPaste(u, o, flash); }} onMore={() => { close(); openPasteSpecial(); }} />}
          </DD>
        </div>
        <div className="rcol">
          <RB title={t('Cut')} label={t('Cut')} onClick={() => run('univer.command.cut')}><I n="cut" /></RB>
          <RB title={t('Copy')} label={t('Copy')} onClick={() => run('univer.command.copy')}><I n="copy" /></RB>
          <RB title={t('Format Painter')} label={t('Format Painter')} onClick={() => run('sheet.command.set-once-format-painter')}><I n="painter" /></RB>
        </div>
      </RG>
      <RG label={t('Font')}>
        <div className="rcol">
          <div className="rrow">
            <select className="font-sel" title={t('Font')} value={curFont} onChange={(e) => run('sheet.command.set-range-font-family', { value: e.target.value })}>
              {[...new Set([...FONTS, curFont])].map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
            <select className="size-sel" title={t('Font Size')} value={curSize} onChange={(e) => run('sheet.command.set-range-fontsize', { value: Number(e.target.value) })}>
              {[...new Set([...SIZES, curSize])].sort((a, b) => a - b).map((s) => <option key={s}>{s}</option>)}
            </select>
            <RB title={t('Increase Font Size')} onClick={() => run('sheet.command.set-range-font-increase')}><I n="grow" /></RB>
            <RB title={t('Decrease Font Size')} onClick={() => run('sheet.command.set-range-font-decrease')}><I n="shrink" /></RB>
          </div>
          <div className="rrow">
            <RB title={t('Bold (Ctrl+B)')} cls={on(st.bl === 1)} onClick={() => run('sheet.command.set-range-bold')}><b className="glyph">B</b></RB>
            <RB title={t('Italic (Ctrl+I)')} cls={on(st.it === 1)} onClick={() => run('sheet.command.set-range-italic')}><i className="glyph serif">I</i></RB>
            <RB title={t('Underline (Ctrl+U)')} cls={on(st.ul?.s === 1)} onClick={() => run('sheet.command.set-range-underline')}><u className="glyph">U</u></RB>
            <RB title={t('Strikethrough')} cls={on(st.st?.s === 1)} onClick={() => run('sheet.command.set-range-stroke')}><s className="glyph sm">abc</s></RB>
            <RB title={t('Subscript')} cls={on(st.va === 2)} onClick={() => run('sheet.command.set-range-subscript')}><I n="sub" /></RB>
            <RB title={t('Superscript')} cls={on(st.va === 3)} onClick={() => run('sheet.command.set-range-superscript')}><I n="sup" /></RB>
            <span className="rsep" />
            {borderDD}
            <span className="rsep" />
            {colorSplit(t('Fill Color'), <svg width="16" height="13" viewBox="0 0 16 13"><path d="M3 6.5 8 1.5l5 5-5 5z" fill="#fff" stroke={K} /><path d="M14 8.5c0 1.2-.7 2-1.3 2s-1.2-.8-1.2-2c0-.8 1.2-2.2 1.2-2.2S14 7.7 14 8.5z" fill={K} /></svg>,
              fillColor, FILLS, (c) => run('sheet.command.set-background-color', { value: c }), () => run('sheet.command.reset-background-color'), t('No Fill'), setFillColor)}
            {colorSplit(t('Font Color'), <span className="glyph">A</span>, fontColor, COLORS,
              (c) => run('sheet.command.set-range-text-color', { value: c }), () => run('sheet.command.reset-range-text-color'), t('Automatic'), setFontColor)}
          </div>
        </div>
      </RG>
      <RG label={t('Alignment')}>
        <div className="rcol">
          <div className="rrow">
            <RB title={t('Top Align')} cls={on(st.vt === 1)} onClick={() => run('sheet.command.set-vertical-text-align', { value: 1 })}><I n="vtop" /></RB>
            <RB title={t('Middle Align')} cls={on(st.vt === 2)} onClick={() => run('sheet.command.set-vertical-text-align', { value: 2 })}><I n="vmid" /></RB>
            <RB title={t('Bottom Align')} cls={on(!st.vt || st.vt === 3)} onClick={() => run('sheet.command.set-vertical-text-align', { value: 3 })}><I n="vbot" /></RB>
            <DD title={t('Orientation')} icon={<I n="orient" />}>
              {(close) => <>{([[45, 'Angle Counterclockwise'], [-45, 'Angle Clockwise'], [90, 'Rotate Text Up'], [-90, 'Rotate Text Down'], [0, 'Reset Orientation']] as const).map(([a, l]) => (
                <MI key={l} onClick={() => { close(); R((r) => r.setTextRotation(a)); }}>{t(l)}</MI>))}</>}
            </DD>
            <span className="rsep" />
            <RB title={t('Wrap Text')} label={t('Wrap Text')} cls={on(st.tb === 3)} onClick={() => run('sheet.command.set-text-wrap', { value: st.tb === 3 ? 1 : 3 })}><I n="wrap" /></RB>
          </div>
          <div className="rrow">
            <RB title={t('Align Left')} cls={on(st.ht === 1)} onClick={() => run('sheet.command.set-horizontal-text-align', { value: 1 })}><I n="hleft" /></RB>
            <RB title={t('Center')} cls={on(st.ht === 2)} onClick={() => run('sheet.command.set-horizontal-text-align', { value: 2 })}><I n="hcenter" /></RB>
            <RB title={t('Align Right')} cls={on(st.ht === 3)} onClick={() => run('sheet.command.set-horizontal-text-align', { value: 3 })}><I n="hright" /></RB>
            <span className="rsep" />
            <div className="split">
              <RB title={t('Merge & Center')} label={t('Merge & Center')} onClick={() => { run('sheet.command.add-worksheet-merge-all'); setTimeout(() => run('sheet.command.set-horizontal-text-align', { value: 2 }), 50); }}><I n="merge" /></RB>
              <DD title={t('Merge & Center')} icon={null} cls="split-arrow">
                {(close) => <>
                  <MI onClick={() => { close(); run('sheet.command.add-worksheet-merge-all'); setTimeout(() => run('sheet.command.set-horizontal-text-align', { value: 2 }), 50); }}>{t('Merge & Center')}</MI>
                  <MI onClick={() => { close(); run('sheet.command.add-worksheet-merge-horizontal'); }}>{t('Merge Across')}</MI>
                  <MI onClick={() => { close(); run('sheet.command.add-worksheet-merge-all'); }}>{t('Merge Cells')}</MI>
                  <MI onClick={() => { close(); run('sheet.command.remove-worksheet-merge'); }}>{t('Unmerge Cells')}</MI>
                </>}
              </DD>
            </div>
          </div>
        </div>
      </RG>
      <RG label={t('Number')}>
        <div className="rcol">
          <div className="rrow">
            <select className="numfmt-sel" title={t('Number Format')} value={fmtKey} onChange={(e) => { const f = NUMFMTS.find((x) => x.k === e.target.value); if (f) setFmt(f.pattern); }}>
              {NUMFMTS.map((f) => <option key={f.k} value={f.k}>{t(f.label)}</option>)}
              {fmtKey === 'custom' && <option value="custom">{t('Custom')}</option>}
            </select>
          </div>
          <div className="rrow">
            <RB title={t('Currency (₫)')} onClick={() => setFmt('#,##0 "₫"')}><I n="currency" /></RB>
            <RB title={t('Percent Style')} onClick={() => setFmt('0%')}><I n="percent" /></RB>
            <RB title={t('Comma Style')} onClick={() => setFmt('#,##0')}><I n="comma" /></RB>
            <span className="rsep" />
            <RB title={t('Increase Decimal')} onClick={() => stepDecimal(1)}><I n="incdec" /></RB>
            <RB title={t('Decrease Decimal')} onClick={() => stepDecimal(-1)}><I n="decdec" /></RB>
          </div>
        </div>
      </RG>
      <RG label={t('Styles')}>
        <RB big title={t('Conditional Formatting')} onClick={() => run('sheet.operation.open.conditional.formatting.panel')}><Big n="condfmt" /></RB>
        <DD big title={t('Cell Styles')} icon={<Big n="cellstyles" />} width={300}>
          {(close) => (
            <div className="cell-styles">
              {CELL_STYLES.map((s) => (
                <button key={s.k} style={{ background: s.bg, color: s.cl, fontWeight: s.bold ? 700 : 400, fontSize: s.size ? Math.min(16, s.size) : 12 }}
                  onClick={() => { close(); applyCellStyle(s.k); }}>{t(s.label)}</button>
              ))}
            </div>
          )}
        </DD>
        <DD big title={t('Format as Table')} icon={<Big n="tablefmt" />} width={236}>
          {(close) => (
            <div className="tbl-styles" style={{ padding: 8 }}>
              {TABLE_STYLES.map((s) => (
                <button key={s.k} title={t(s.label)} onClick={() => {
                  close();
                  const box = ws ? selectionOrRegion(ws) : null;
                  if (!box) { flash?.(t('Select the table (or one cell inside it) first.')); return; }
                  setTblDlg({ box, style: s.k });
                }}><i style={{ background: s.head }} /><i style={{ background: '#fff' }} /><i style={{ background: s.band }} /><i style={{ background: '#fff' }} /></button>
              ))}
            </div>
          )}
        </DD>
      </RG>
      <RG label={t('Cells')}>
        <DD big title={t('Insert')} icon={<Big n="insertcells" />} width={210}>
          {(close) => <>
            <MI icon={<I n="insertrow" />} onClick={() => { close(); run('sheet.command.insert-row-before', { value: rg?.getHeight() ?? 1 }); }}>{t('Insert Sheet Rows')}</MI>
            <MI icon={<I n="insertcol" />} onClick={() => { close(); run('sheet.command.insert-col-before', { value: rg?.getWidth() ?? 1 }); }}>{t('Insert Sheet Columns')}</MI>
            <MI onClick={() => { close(); run('sheet.command.insert-range-move-down-confirm'); }}>{t('Insert Cells (shift down)')}</MI>
            <MI onClick={() => { close(); run('sheet.command.insert-range-move-right-confirm'); }}>{t('Insert Cells (shift right)')}</MI>
            <div className="msep" />
            <MI icon={<I n="sheet" />} onClick={() => { close(); run('sheet.command.insert-sheet'); }}>{t('Insert Sheet')}</MI>
          </>}
        </DD>
        <DD big title={t('Delete')} icon={<Big n="deletecells" />} width={210}>
          {(close) => <>
            <MI onClick={() => { close(); run('sheet.command.remove-row-confirm'); }}>{t('Delete Sheet Rows')}</MI>
            <MI onClick={() => { close(); run('sheet.command.remove-col-confirm'); }}>{t('Delete Sheet Columns')}</MI>
            <div className="msep" />
            <MI onClick={() => { close(); run('sheet.command.remove-sheet-confirm'); }}>{t('Delete Sheet')}</MI>
          </>}
        </DD>
        <DD big title={t('Format')} icon={<Big n="formatcells" />} width={220}>
          {(close) => <>
            <div className="mh">{t('Cell Size')}</div>
            <MI onClick={() => { close(); run('sheet.command.set-row-is-auto-height'); }}>{t('AutoFit Row Height')}</MI>
            <MI onClick={() => { close(); run('sheet.command.set-col-auto-width'); }}>{t('AutoFit Column Width')}</MI>
            <div className="mh">{t('Visibility')}</div>
            <MI onClick={() => { close(); hideShow('rows', true); }}>{t('Hide Rows')}</MI>
            <MI onClick={() => { close(); hideShow('cols', true); }}>{t('Hide Columns')}</MI>
            <MI onClick={() => { close(); hideShow('rows', false); }}>{t('Unhide Rows')}</MI>
            <MI onClick={() => { close(); hideShow('cols', false); }}>{t('Unhide Columns')}</MI>
            <div className="mh">{t('Organize Sheets')}</div>
            <MI onClick={() => { close(); const n = prompt(t('Rename Sheet'), ws?.getSheetName() ?? ''); if (n && ws) { ws.setName(n); refresh(); } }}>{t('Rename Sheet')}</MI>
          </>}
        </DD>
      </RG>
      <RG label={t('Editing')}>
        <div className="rcol">
          {autoSumDD(false)}
          <DD title={t('Clear')} label={t('Clear')} icon={<I n="clear" />}>
            {(close) => <>
              <MI onClick={() => { close(); run('sheet.command.clear-selection-all'); }}>{t('Clear All')}</MI>
              <MI onClick={() => { close(); run('sheet.command.clear-selection-format'); }}>{t('Clear Formats')}</MI>
              <MI onClick={() => { close(); run('sheet.command.clear-selection-content'); }}>{t('Clear Contents')}</MI>
            </>}
          </DD>
        </div>
        <DD big title={t('Sort & Filter')} icon={<Big n="sortfilter" />} width={200}>{sortItems}</DD>
        <DD big title={t('Find & Select')} icon={<Big n="find" />}>
          {(close) => <>
            <MI onClick={() => { close(); run('ui.operation.open-find-dialog'); }}>{t('Find...')}</MI>
            <MI onClick={() => { close(); run('ui.operation.open-replace-dialog'); }}>{t('Replace...')}</MI>
          </>}
        </DD>
      </RG>
      {dialogs}
    </div>
  );
}

/** Ô số nhỏ trên Ribbon: chỉ áp dụng khi rời ô hoặc nhấn Enter */
function NumBox({ value, min, max, step = 1, disabled, suffix, title, onCommit }: { value: number; min: number; max: number; step?: number; disabled?: boolean; suffix?: string; title?: string; onCommit: (n: number) => void }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt(String(value)); }, [value]);
  const commit = () => {
    const n = Math.round(+txt);
    if (!Number.isFinite(n)) { setTxt(String(value)); return; }
    const v = Math.max(min, Math.min(max, n));
    setTxt(String(v));
    if (v !== value) onCommit(v);
  };
  return (
    <span className="numbox"><input type="number" title={title} min={min} max={max} step={step} disabled={disabled} value={txt}
      onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} />{suffix}</span>
  );
}

/* ---------- Hiện / ẩn Thanh công thức và Đầu đề hàng, cột ---------- */
const FBAR_KEY = 'gl.sheet.formulaBar';
export const formulaBarOn = () => localStorage.getItem(FBAR_KEY) !== '0';
export function setFormulaBar(show: boolean) {
  localStorage.setItem(FBAR_KEY, show ? '1' : '0');
  document.body.classList.toggle('gl-no-fbar', !show);
  // Univer tính lại chiều cao vùng lưới khi cửa sổ đổi kích thước
  setTimeout(() => window.dispatchEvent(new Event('resize')), 0);
}
if (typeof document !== 'undefined' && !formulaBarOn()) document.body.classList.add('gl-no-fbar');
type HeaderSheet = { setRowHeaderWidth(w: number): unknown; setColumnHeaderHeight(h: number): unknown };
/** Hiện / ẩn đầu đề hàng (1, 2, 3…) và cột (A, B, C…) của một trang tính */
export function applyHeadings(ws: unknown, show: boolean) {
  const s = ws as HeaderSheet | null;
  if (!s?.setRowHeaderWidth) return;
  try { s.setRowHeaderWidth(show ? 46 : 0); s.setColumnHeaderHeight(show ? 20 : 0); } catch (e) { console.warn('headings', e); }
}

/** Nút chọn ảnh từ máy (dùng chung cho thẻ Chèn). */
export function usePicturePicker(onPick: (dataUrl: string) => void) {
  const input = useRef<HTMLInputElement>(null);
  const el = <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
    const f = e.target.files?.[0];
    if (f) { const r = new FileReader(); r.onload = () => onPick(String(r.result)); r.readAsDataURL(f); }
    e.target.value = '';
  }} />;
  return { el, open: () => input.current?.click() };
}

/* ---------- Menu chuột phải của bảng tính (gọn như Google Trang tính) ---------- */
const colName = (c: number) => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + ((c - 1) % 26)) + s; return s; };
const GI: Record<string, ReactNode> = {
  link: <path d="M6.5 9.5l3-3M5 7.5 3.8 8.7a2.3 2.3 0 0 0 3.3 3.3L8.3 10.8M11 8.5l1.2-1.2a2.3 2.3 0 0 0-3.3-3.3L7.7 5.2" fill="none" stroke={K} strokeWidth="1.2" strokeLinecap="round" />,
  dropdown: <><rect x="2" y="4.5" width="12" height="7" rx="3.5" fill="none" stroke={K} /><path d="M9.5 7l1.5 1.6L12.5 7" fill="none" stroke={K} /></>,
  filter: <path d="M2.5 3h11l-4.2 5v4.5l-2.6 1.3V8z" fill="none" stroke={K} strokeLinejoin="round" />,
  plus: <path d="M8 3v10M3 8h10" stroke={K} strokeWidth="1.2" />,
  paste16: <><rect x="2.5" y="2.8" width="9" height="11" rx="1.2" fill="none" stroke={K} /><rect x="5" y="1.5" width="4" height="2.6" rx=".8" fill="#e8b04a" stroke="#8a5a00" strokeWidth=".7" /><rect x="7" y="7" width="7" height="7.5" rx=".8" fill="#fff" stroke={B} /></>,
  hiderow: <><path d="M2 3h12M2 13h12" stroke={K} /><path d="M2 8h12" stroke={R} strokeWidth="1.4" strokeDasharray="2 1.6" /><path d="M6.5 4.6 8 6.1l1.5-1.5M6.5 11.4 8 9.9l1.5 1.5" fill="none" stroke={B} /></>,
  showrow: <><path d="M2 2.5h12M2 13.5h12" stroke={K} /><rect x="2.5" y="6" width="11" height="4" fill="#cfe8d9" stroke={G} /></>,
  hidecol: <><path d="M3 2v12M13 2v12" stroke={K} /><path d="M8 2v12" stroke={R} strokeWidth="1.4" strokeDasharray="2 1.6" /><path d="M4.6 6.5 6.1 8 4.6 9.5M11.4 6.5 9.9 8l1.5 1.5" fill="none" stroke={B} /></>,
  showcol: <><path d="M2.5 2v12M13.5 2v12" stroke={K} /><rect x="6" y="2.5" width="4" height="11" fill="#cfe8d9" stroke={G} /></>,
  trash: <><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 9h5.6l.7-9" fill="none" stroke={K} /><path d="M7 7v4.5M9 7v4.5" stroke={K} /></>,
};
const GIco = ({ n }: { n: string }) => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">{GI[n] ?? IC[n]}</svg>;

const Item = ({ ico, label, keys, disabled, title, onClick }: { ico?: string; label: string; keys?: string; disabled?: boolean; title?: string; onClick: () => void }) => (
  <button className="mi" disabled={disabled} title={title} onClick={onClick}><span className="mi-ico">{ico && <GIco n={ico} />}</span><span>{label}</span>{keys && <span className="cm-keys">{keys}</span>}</button>
);
/** Mục có menu con. Menu con tự lật sang trái, dịch lên khi sát mép cửa sổ. */
function Sub({ ico, label, children, onClick }: { ico?: string; label: string; children: ReactNode; onClick?: () => void }) {
  const pop = useRef<HTMLDivElement>(null);
  const place = () => {
    const el = pop.current;
    if (!el) return;
    el.style.left = ''; el.style.right = ''; el.style.top = '';
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth - 6) { el.style.left = 'auto'; el.style.right = '100%'; }
    if (r.bottom > window.innerHeight - 6) el.style.top = `${Math.max(6 - r.top, window.innerHeight - 6 - r.bottom) - 4}px`;
  };
  return (
    <div className="cm-sub" onMouseEnter={place}>
      <button className="mi" onClick={onClick}><span className="mi-ico">{ico && <GIco n={ico} />}</span><span>{label}</span><span className="cm-arrow">›</span></button>
      <div className="cm-subm" ref={pop}>{children}</div>
    </div>
  );
}

export function SheetContextMenu({ api, host, flash, openPasteSpecial }: { api: () => FUniver | null; host: React.RefObject<HTMLDivElement | null>; flash?: (m: string) => void; openPasteSpecial: () => void }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [fix, setFix] = useState({ dx: 0, dy: 0 });
  useEffect(() => {
    const h = host.current;
    if (!h) return;
    const onCtx = (e: MouseEvent) => {
      // Chỉ vùng lưới / tiêu đề hàng-cột (canvas); thanh công thức, thẻ trang tính giữ menu riêng
      if (!(e.target instanceof HTMLCanvasElement)) return;
      e.preventDefault(); e.stopPropagation();
      setFix({ dx: 0, dy: 0 });
      setAt({ x: e.clientX, y: e.clientY });
    };
    h.addEventListener('contextmenu', onCtx, true);
    return () => h.removeEventListener('contextmenu', onCtx, true);
  }, [host]);
  useEffect(() => {
    if (!at) return;
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setAt(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); };
    const close = () => setAt(null);
    document.addEventListener('mousedown', down, true); document.addEventListener('keydown', key);
    window.addEventListener('resize', close); window.addEventListener('blur', close);
    return () => { document.removeEventListener('mousedown', down, true); document.removeEventListener('keydown', key); window.removeEventListener('resize', close); window.removeEventListener('blur', close); };
  }, [at]);
  useLayoutEffect(() => {
    if (!at || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const dx = Math.min(0, window.innerWidth - 6 - r.right);
    const dy = Math.min(0, window.innerHeight - 6 - r.bottom) + Math.max(0, 6 - r.top);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) setFix((f) => ({ dx: f.dx + dx, dy: f.dy + dy }));
  }, [at, fix]);
  if (!at) return null;
  const u = api();
  const ws = u?.getActiveWorkbook()?.getActiveSheet();
  const rg = ws?.getActiveRange();
  if (!u || !rg) return null;
  const r0 = rg.getRow(), r1 = r0 + rg.getHeight() - 1, c0 = rg.getColumn(), c1 = c0 + rg.getWidth() - 1;
  const nRows = r1 - r0 + 1;
  const rowsLbl = r0 === r1 ? `${r0 + 1}` : `${r0 + 1} - ${r1 + 1}`;
  const colsLbl = c0 === c1 ? colName(c0) : `${colName(c0)} - ${colName(c1)}`;
  let hasFilter = false;
  try { hasFilter = !!(ws as unknown as { getFilter(): unknown }).getFilter(); } catch { /* */ }
  const run = (id: string, params?: object) => {
    setAt(null);
    u.executeCommand(id, params).then((ok) => { if (ok === false && /paste/.test(id)) flash?.(t('Use Ctrl+V to paste on this connection.')); })
      .catch((e) => { console.warn(id, e); if (/paste/.test(id)) flash?.(t('Use Ctrl+V to paste on this connection.')); });
  };
  const paste = (o: PasteOptions) => { setAt(null); runPaste(u, o, flash); };
  const more = () => { setAt(null); openPasteSpecial(); };
  // Bấm vào tiêu đề hàng / cột (hay chọn cả hàng, cả cột): menu chỉ còn lệnh hợp với hàng hoặc cột đó, như Excel
  const kind = rg.getRange().rangeType;
  const wholeRows = kind === 1, wholeCols = kind === 2;
  const nCols = c1 - c0 + 1;
  const hidden = { rows: hiddenNear(u, 'rows').length > 0, cols: hiddenNear(u, 'cols').length > 0 };
  const show = (axis: Axis, hide: boolean) => { setAt(null); const m = setHidden(u, axis, hide); if (m) flash?.(m); };
  const hideItems = (axis: Axis, long?: boolean) => {
    const row = axis === 'rows';
    return <>
      <Item ico={row ? 'hiderow' : 'hidecol'} label={!long ? t('Hide') : row ? t('Hide Rows') : t('Hide Columns')} keys={row ? 'Ctrl+9' : 'Ctrl+0'} onClick={() => show(axis, true)} />
      <Item ico={row ? 'showrow' : 'showcol'} label={!long ? t('Unhide') : row ? t('Unhide Rows') : t('Unhide Columns')} keys={row ? 'Ctrl+Shift+9' : 'Ctrl+Shift+0'} disabled={!hidden[axis]}
        title={hidden[axis] ? undefined : row ? t('Select the rows above and below the hidden ones first.') : t('Select the columns on both sides of the hidden ones first.')} onClick={() => show(axis, false)} />
    </>;
  };
  return (
    <div ref={box} className="tcm" style={{ left: at.x + fix.dx, top: at.y + fix.dy }} onMouseDown={(e) => e.preventDefault()} onContextMenu={(e) => e.preventDefault()}>
      <div className="tcm-menu gcm">
        <Item ico="cut" label={t('Cut')} keys="Ctrl+X" onClick={() => run('univer.command.cut')} />
        <Item ico="copy" label={t('Copy')} keys="Ctrl+C" onClick={() => run('univer.command.copy')} />
        <div className="mh pa-head"><span className="mi-ico"><GIco n="paste16" /></span>{t('Paste Options')}:</div>
        <PasteRow onPick={paste} />
        <Sub label={t('Paste special')} onClick={more}><PasteGrid onPick={paste} onMore={more} /></Sub>
        <div className="msep" />
        {!wholeCols && <Item ico="plus" label={t('Insert {n} row(s) above', { n: nRows })} onClick={() => run('sheet.command.insert-row-before', { value: nRows })} />}
        {wholeCols && <Item ico="plus" label={t('Insert {n} column(s) to the left', { n: nCols })} onClick={() => run('sheet.command.insert-col-before', { value: nCols })} />}
        {!wholeRows && !wholeCols && <Sub ico="plus" label={t('Insert cells')}>
          <Item label={t('Insert cells and shift right')} onClick={() => run('sheet.command.insert-range-move-right-confirm')} />
          <Item label={t('Insert cells and shift down')} onClick={() => run('sheet.command.insert-range-move-down-confirm')} />
        </Sub>}
        <div className="msep" />
        {!wholeCols && <Item ico="trash" label={t('Delete row {r}', { r: rowsLbl })} onClick={() => run('sheet.command.remove-row-confirm')} />}
        {!wholeRows && <Item ico="trash" label={t('Delete column {c}', { c: colsLbl })} onClick={() => run('sheet.command.remove-col-confirm')} />}
        {!wholeRows && !wholeCols && <Sub ico="trash" label={t('Delete cells')}>
          <Item label={t('Delete cells and shift left')} onClick={() => run('sheet.command.delete-range-move-left-confirm')} />
          <Item label={t('Delete cells and shift up')} onClick={() => run('sheet.command.delete-range-move-up-confirm')} />
        </Sub>}
        <div className="msep" />
        {wholeRows ? hideItems('rows') : wholeCols ? hideItems('cols') : (
          <Sub ico="hiderow" label={t('Hide / Unhide')}>{hideItems('rows', true)}<div className="msep" />{hideItems('cols', true)}</Sub>
        )}
        <div className="msep" />
        <Item ico="filter" label={hasFilter ? t('Remove filter') : t('Create a filter')} onClick={() => run('sheet.command.smart-toggle-filter')} />
        <div className="msep" />
        <Item ico="link" label={t('Insert link')} keys="Ctrl+K" onClick={() => run('sheet.operation.insert-hyper-link')} />
        <Item ico="dropdown" label={t('Dropdown')} onClick={() => run('data-validation.command.addRuleAndOpen', { rule: { type: 'list' } })} />
      </div>
    </div>
  );
}
