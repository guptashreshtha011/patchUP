import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownAZ,
  ArrowLeft,
  ArrowUpZA,
  BarChart3,
  Bold,
  Columns3,
  CopyPlus,
  FileDown,
  FileSpreadsheet,
  Italic,
  Loader2,
  Lock,
  Minus,
  PaintBucket,
  Palette,
  Pencil,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  colIndexToLetter,
  evaluateSheetCell,
  parseNumeric,
} from '../../engines/sheetFormulaEngine';
import { pushBackHandler } from '../../lib/backButtonStack';
import { friendlyError } from '../../utils/friendlyError';
import type { CustomToolProps } from '../../types/tool';
import { OfficeDraftsScreen, type TemplateOption } from './OfficeDraftsScreen';

const SHEETS_FILES_KEY = 'patchup_sheets_files_v1';
const LEGACY_SHEETS_KEY = 'patchup_sheets_draft_v1';

type NumberFmt = 'plain' | 'number' | 'INR' | 'USD' | 'EUR' | 'GBP' | 'percent' | 'date';
type CellAlign = 'left' | 'center' | 'right';

interface CellStyle {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  bg?: string;
  align?: CellAlign;
  fmt?: NumberFmt;
}

interface SheetTab {
  id: string;
  name: string;
  rows: string[][];
  styles: Record<string, CellStyle>;
  colWidths: number[];
  freezeTop: boolean;
}

interface WorkbookRecord {
  id: string;
  title: string;
  sheets: SheetTab[];
  activeSheetId: string;
  updatedAt: number;
}

function makeEmptyGrid(numRows = 20, numCols = 8): string[][] {
  return Array.from({ length: numRows }, () => Array.from({ length: numCols }, () => ''));
}

function makeSheet(name: string, rows?: string[][], styles: Record<string, CellStyle> = {}): SheetTab {
  const r = rows ?? makeEmptyGrid(20, 8);
  const cols = r[0]?.length ?? 8;
  return {
    id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    rows: r,
    styles,
    colWidths: Array.from({ length: cols }, () => 96),
    freezeTop: true,
  };
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/\u20B9/g, 'Rs.')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function formatCellDisplay(val: string, style?: CellStyle): string {
  if (!val.trim()) return '';
  const fmt = style?.fmt ?? 'plain';
  if (fmt === 'plain') return val;
  const n = parseNumeric(val);
  if (n === null || val.startsWith('#')) return val;

  if (fmt === 'number') return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (fmt === 'INR') return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  if (fmt === 'USD') return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (fmt === 'EUR') return `€${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (fmt === 'GBP') return `£${n.toLocaleString('en-GB', { maximumFractionDigits: 2 })}`;
  if (fmt === 'percent') return `${(n * 100).toFixed(1)}%`;
  if (fmt === 'date') return val;
  return val;
}

const SHEET_TEMPLATES: Array<
  TemplateOption & { title: string; buildSheet: () => SheetTab }
> = [
  {
    id: 'blank',
    label: 'Blank Sheet',
    description: '20 rows × 8 columns ready for anything.',
    title: 'Untitled Sheet',
    buildSheet: () => makeSheet('Sheet1'),
  },
  {
    id: 'expense',
    label: 'Expense Tracker',
    description: 'Monthly expenses in ₹ with auto SUM.',
    title: 'Monthly Expenses',
    buildSheet: () => {
      const g = makeEmptyGrid(16, 6);
      g[0] = ['Date', 'Item', 'Category', 'Amount', 'Notes', ''];
      g[1] = ['01 Dec', 'Groceries', 'Food', '1250', 'Weekly', ''];
      g[2] = ['02 Dec', 'Metro Card', 'Travel', '500', 'Commute', ''];
      g[3] = ['03 Dec', 'Coffee', 'Food', '180', '', ''];
      g[5] = ['Total', '', '', '=SUM(D2:D4)', '', ''];
      const styles: Record<string, CellStyle> = {
        '0:0': { bold: true },
        '0:1': { bold: true },
        '0:2': { bold: true },
        '0:3': { bold: true },
        '0:4': { bold: true },
        '1:3': { fmt: 'INR' },
        '2:3': { fmt: 'INR' },
        '3:3': { fmt: 'INR' },
        '5:0': { bold: true },
        '5:3': { bold: true, fmt: 'INR' },
      };
      return makeSheet('Expenses', g, styles);
    },
  },
  {
    id: 'invoice_log',
    label: 'Invoice Log',
    description: 'Track client bills, status & totals.',
    title: 'Invoice Log',
    buildSheet: () => {
      const g = makeEmptyGrid(16, 6);
      g[0] = ['Invoice #', 'Client', 'Amount', 'Tax', 'Total', 'Status'];
      g[1] = ['INV-01', 'Acme Co', '12000', '2160', '=C2+D2', 'Paid'];
      g[2] = ['INV-02', 'Studio X', '8500', '1530', '=C3+D3', 'Unpaid'];
      g[4] = ['Total', '', '', '', '=SUM(E2:E3)', ''];
      return makeSheet('Invoices', g, { '0:0': { bold: true }, '0:4': { bold: true }, '4:4': { bold: true } });
    },
  },
  {
    id: 'attendance',
    label: 'Attendance / Checklist',
    description: 'Track tasks or attendance cleanly.',
    title: 'Attendance Log',
    buildSheet: () => {
      const g = makeEmptyGrid(16, 5);
      g[0] = ['Name', 'Mon', 'Tue', 'Wed', 'Total'];
      g[1] = ['Aarav', '1', '1', '1', '=SUM(B2:D2)'];
      g[2] = ['Priya', '1', '0', '1', '=SUM(B3:D3)'];
      return makeSheet('Attendance', g, { '0:0': { bold: true }, '0:4': { bold: true } });
    },
  },
  {
    id: 'cgpa',
    label: 'Grade / CGPA Calc',
    description: 'Calculate average & GPA automatically.',
    title: 'Grade Calculator',
    buildSheet: () => {
      const g = makeEmptyGrid(14, 5);
      g[0] = ['Subject', 'Credits', 'Grade Pt', 'Weighted', ''];
      g[1] = ['Math', '4', '9', '=B2*C2', ''];
      g[2] = ['Physics', '3', '8', '=B3*C3', ''];
      g[3] = ['CS', '4', '10', '=B4*C4', ''];
      g[5] = ['CGPA', '=SUM(B2:B4)', '', '=ROUND(SUM(D2:D4)/B6, 2)', ''];
      return makeSheet('Grades', g, { '0:0': { bold: true }, '5:0': { bold: true }, '5:3': { bold: true } });
    },
  },
];

function loadWorkbooksLibrary(): WorkbookRecord[] {
  try {
    const raw = localStorage.getItem(SHEETS_FILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WorkbookRecord[];
      if (Array.isArray(parsed)) return parsed;
    }
    const legacyRaw = localStorage.getItem(LEGACY_SHEETS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        drafts?: Array<{ id: string; title: string; rows: string[][]; updatedAt: number }>;
      };
      if (Array.isArray(legacy?.drafts) && legacy.drafts.length > 0) {
        const migrated: WorkbookRecord[] = legacy.drafts.map((d) => {
          const tab = makeSheet('Sheet1', d.rows);
          return {
            id: d.id,
            title: d.title,
            sheets: [tab],
            activeSheetId: tab.id,
            updatedAt: d.updatedAt,
          };
        });
        localStorage.setItem(SHEETS_FILES_KEY, JSON.stringify(migrated));
        return migrated;
      }
    }
  } catch {
    // ignore corrupt storage
  }
  return [];
}

function saveWorkbooksLibrary(list: WorkbookRecord[]): string | null {
  try {
    localStorage.setItem(SHEETS_FILES_KEY, JSON.stringify(list.slice(0, 20)));
    return null;
  } catch (err) {
    return friendlyError(
      err,
      'Your phone storage for sheets is full. Delete an old draft to free up space.'
    );
  }
}

function toSafeFileName(raw: string, fallback: string): string {
  return raw.replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || fallback;
}

const TEXT_COLORS = ['#18181b', '#e11d48', '#2563eb', '#059669', '#d97706'];
const FILL_COLORS = ['transparent', '#fef08a', '#bbf7d0', '#bfdbfe', '#fecdd3'];

export default function QuickSheets({ initialFiles, onResult }: CustomToolProps) {
  const autoLoadedKeyRef = useRef<string | null>(null);
  const [workbooks, setWorkbooks] = useState<WorkbookRecord[]>(() => loadWorkbooksLibrary());
  const [activeWbId, setActiveWbId] = useState<string | null>(null);

  const [title, setTitle] = useState('Untitled Sheet');
  const [sheets, setSheets] = useState<SheetTab[]>([makeSheet('Sheet1')]);
  const [activeSheetId, setActiveSheetId] = useState<string>('');
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');

  // Undo / Redo snapshots of sheets array
  const undoRef = useRef<SheetTab[][]>([]);
  const redoRef = useRef<SheetTab[][]>([]);

  // Selection & UI overlays
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [showFind, setShowFind] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'fill' | null>(null);
  const [showChartModal, setShowChartModal] = useState<'bar' | 'pie' | null>(null);
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [renameTabValue, setRenameTabValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSheet = useMemo(
    () => sheets.find((s) => s.id === activeSheetId) ?? sheets[0],
    [sheets, activeSheetId]
  );

  const openWorkbook = useCallback((wb: WorkbookRecord) => {
    setActiveWbId(wb.id);
    setTitle(wb.title);
    setSheets(wb.sheets);
    setActiveSheetId(wb.activeSheetId || wb.sheets[0]?.id || '');
    setSelectedCell({ r: 0, c: 0 });
    undoRef.current = [];
    redoRef.current = [];
    setError(null);
    setShowFind(false);
    setShowColorMenu(null);
    setShowChartModal(null);
  }, []);

  // Auto-save active workbook
  useEffect(() => {
    if (!activeWbId) return;
    setSaveState('saving');
    const timer = window.setTimeout(() => {
      setWorkbooks((prev) => {
        const next = prev.map((w) =>
          w.id === activeWbId
            ? {
                ...w,
                title: title.trim() || 'Untitled Sheet',
                sheets,
                activeSheetId,
                updatedAt: Date.now(),
              }
            : w
        );
        const errMsg = saveWorkbooksLibrary(next);
        if (errMsg) setError(errMsg);
        return next;
      });
      setSaveState('saved');
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activeWbId, title, sheets, activeSheetId]);

  // Android hardware Back button stack
  useEffect(() => {
    if (!activeWbId && !showFind && !showChartModal && !showColorMenu) return;
    return pushBackHandler(() => {
      if (showChartModal) {
        setShowChartModal(null);
        return true;
      }
      if (showColorMenu) {
        setShowColorMenu(null);
        return true;
      }
      if (showFind) {
        setShowFind(false);
        return true;
      }
      if (activeWbId) {
        setActiveWbId(null);
        return true;
      }
      return false;
    });
  }, [activeWbId, showFind, showChartModal, showColorMenu]);

  const createNewWorkbook = useCallback(
    (nextTitle: string, initialSheets: SheetTab[]) => {
      const wb: WorkbookRecord = {
        id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: nextTitle,
        sheets: initialSheets,
        activeSheetId: initialSheets[0].id,
        updatedAt: Date.now(),
      };
      setWorkbooks((prev) => {
        const next = [wb, ...prev].slice(0, 20);
        const errMsg = saveWorkbooksLibrary(next);
        if (errMsg) setError(errMsg);
        return next;
      });
      openWorkbook(wb);
    },
    [openWorkbook]
  );

  const importSheetFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        if (!wb.SheetNames.length) throw new Error('Empty workbook');

        const importedSheets: SheetTab[] = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
          const maxCols = Math.max(8, ...matrix.map((r) => (Array.isArray(r) ? r.length : 0)));
          const minRows = Math.max(20, matrix.length);
          const grid = Array.from({ length: minRows }, (_, rIdx) => {
            const rowArr = Array.isArray(matrix[rIdx]) ? matrix[rIdx] : [];
            return Array.from({ length: maxCols }, (_, cIdx) =>
              rowArr[cIdx] !== undefined && rowArr[cIdx] !== null ? String(rowArr[cIdx]) : ''
            );
          });
          return makeSheet(name, grid, {});
        });

        const baseTitle = file.name.replace(/\.[^.]+$/, '') || 'Imported Sheet';
        createNewWorkbook(baseTitle, importedSheets);
      } catch {
        setError("Couldn't open this file. Try a different .xlsx or .csv file.");
      } finally {
        setBusy(false);
      }
    },
    [createNewWorkbook]
  );

  useEffect(() => {
    const first = initialFiles?.[0];
    if (!first) return;
    const key = `${first.name}:${first.size}:${first.lastModified}`;
    if (autoLoadedKeyRef.current === key) return;
    autoLoadedKeyRef.current = key;
    void importSheetFile(first);
  }, [initialFiles, importSheetFile]);

  const mutateActiveSheet = useCallback(
    (updater: (sheet: SheetTab) => SheetTab, recordUndo = true) => {
      setSheets((prev) => {
        if (recordUndo) {
          undoRef.current = [...undoRef.current.slice(-24), prev];
          redoRef.current = [];
        }
        return prev.map((s) => (s.id === activeSheet.id ? updater(s) : s));
      });
    },
    [activeSheet.id]
  );

  const handleUndo = () => {
    const prev = undoRef.current.pop();
    if (!prev) return;
    redoRef.current.push(sheets);
    setSheets(prev);
  };

  const handleRedo = () => {
    const next = redoRef.current.pop();
    if (!next) return;
    undoRef.current.push(sheets);
    setSheets(next);
  };

  const evaluatedGrid = useMemo(
    () =>
      activeSheet.rows.map((row, r) =>
        row.map((cell, c) => evaluateSheetCell(cell, activeSheet.rows, new Set(), r, c))
      ),
    [activeSheet.rows]
  );

  const colCount = activeSheet.rows[0]?.length ?? 8;
  const activeCellKey = `${selectedCell.r}:${selectedCell.c}`;
  const activeCellStyle = activeSheet.styles[activeCellKey] ?? {};

  const updateActiveCellStyle = (patch: Partial<CellStyle>) => {
    mutateActiveSheet((s) => ({
      ...s,
      styles: {
        ...s.styles,
        [activeCellKey]: { ...(s.styles[activeCellKey] ?? {}), ...patch },
      },
    }));
  };

  const handleSortCol = (dir: 'asc' | 'desc') => {
    const colIdx = selectedCell.c;
    mutateActiveSheet((s) => {
      const start = s.freezeTop ? 1 : 0;
      const head = s.rows.slice(0, start);
      const body = [...s.rows.slice(start)];
      const nonEmpty = body.filter((r) => r.some((cell) => cell.trim() !== ''));
      const empty = body.filter((r) => r.every((cell) => cell.trim() === ''));

      nonEmpty.sort((a, b) => {
        const va = (a[colIdx] ?? '').trim();
        const vb = (b[colIdx] ?? '').trim();
        const na = parseNumeric(va);
        const nb = parseNumeric(vb);
        if (na !== null && nb !== null) return dir === 'asc' ? na - nb : nb - na;
        return dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      });

      return { ...s, rows: [...head, ...nonEmpty, ...empty] };
    });
  };

  const handleAutoFitCols = () => {
    mutateActiveSheet((s) => {
      const widths = Array.from({ length: colCount }, (_, c) => {
        let maxLen = 6;
        evaluatedGrid.forEach((row) => {
          const len = (row[c] ?? '').length;
          if (len > maxLen) maxLen = len;
        });
        return Math.min(200, Math.max(78, maxLen * 8 + 20));
      });
      return { ...s, colWidths: widths };
    }, false);
  };

  // Column stats (Sum, Avg, Min, Max, Count)
  const colStats = useMemo(() => {
    const start = activeSheet.freezeTop ? 1 : 0;
    const nums: number[] = [];
    for (let r = start; r < evaluatedGrid.length; r++) {
      const n = parseNumeric(evaluatedGrid[r]?.[selectedCell.c] ?? '');
      if (n !== null) nums.push(n);
    }
    if (nums.length === 0) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    return {
      sum: Number(sum.toFixed(2)),
      avg: Number((sum / nums.length).toFixed(2)),
      min: Math.min(...nums),
      max: Math.max(...nums),
      count: nums.length,
    };
  }, [evaluatedGrid, selectedCell.c, activeSheet.freezeTop]);

  // Chart data from active numeric column & left label column
  const chartPoints = useMemo(() => {
    const start = activeSheet.freezeTop ? 1 : 0;
    const labelCol = selectedCell.c > 0 ? selectedCell.c - 1 : 0;
    const pts: Array<{ label: string; value: number }> = [];
    for (let r = start; r < evaluatedGrid.length; r++) {
      const val = parseNumeric(evaluatedGrid[r]?.[selectedCell.c] ?? '');
      if (val !== null && val > 0) {
        const lbl =
          labelCol !== selectedCell.c && evaluatedGrid[r]?.[labelCol]?.trim()
            ? evaluatedGrid[r][labelCol].trim()
            : `Row ${r + 1}`;
        pts.push({ label: lbl.slice(0, 14), value: val });
      }
      if (pts.length >= 10) break;
    }
    return pts;
  }, [evaluatedGrid, selectedCell.c, activeSheet.freezeTop]);

  const trimRows = (grid: string[][]) => {
    let lastR = 0;
    let lastC = 0;
    grid.forEach((row, r) => {
      row.forEach((v, c) => {
        if (v.trim() !== '') {
          lastR = Math.max(lastR, r);
          lastC = Math.max(lastC, c);
        }
      });
    });
    return grid.slice(0, lastR + 1).map((r) => r.slice(0, lastC + 1));
  };

  const handleExportWorkbook = async (ext: 'xlsx' | 'csv', targetSheets = sheets, targetTitle = title) => {
    setBusy(true);
    setError(null);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      targetSheets.forEach((s) => {
        const evalRows = s.rows.map((row, r) =>
          row.map((cell, c) => evaluateSheetCell(cell, s.rows, new Set(), r, c))
        );
        const ws = XLSX.utils.aoa_to_sheet(trimRows(evalRows));
        XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31) || 'Sheet');
      });

      const safeName = toSafeFileName(targetTitle, 'sheet');
      if (ext === 'csv') {
        const firstWs = wb.Sheets[wb.SheetNames[0]];
        const csvStr = XLSX.utils.sheet_to_csv(firstWs);
        const blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8' });
        onResult?.({
          type: 'file',
          file: { name: `${safeName}.csv`, mimeType: 'text/csv', data: blob },
          meta: [{ label: 'Format', value: 'CSV' }],
        });
      } else {
        const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
        const blob = new Blob([out], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        onResult?.({
          type: 'file',
          file: {
            name: `${safeName}.xlsx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            data: blob,
          },
          meta: [
            { label: 'Sheets', value: String(targetSheets.length) },
            { label: 'Format', value: 'Excel (.xlsx)' },
          ],
        });
      }
    } catch {
      setError("Couldn't export this sheet. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = async () => {
    setBusy(true);
    setError(null);
    try {
      const doc = await PDFDocument.create();
      const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
      const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
      const pageW = 842;
      const pageH = 595;
      const margin = 36;
      const usableW = pageW - margin * 2;
      const exportRows = trimRows(evaluatedGrid);
      const cols = Math.max(1, exportRows[0]?.length ?? 1);
      const colW = usableW / cols;
      const rowH = 22;

      let page = doc.addPage([pageW, pageH]);
      let y = pageH - margin;

      page.drawText(sanitizeWinAnsi(`${title} — ${activeSheet.name}`), {
        x: margin,
        y: y - 16,
        size: 14,
        font: fontBold,
        color: rgb(0.1, 0.1, 0.12),
      });
      y -= 30;

      for (let r = 0; r < exportRows.length; r++) {
        if (y - rowH < margin) {
          page = doc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
        const isHdr = activeSheet.freezeTop && r === 0;
        if (isHdr) {
          page.drawRectangle({
            x: margin,
            y: y - rowH,
            width: usableW,
            height: rowH,
            color: rgb(0.95, 0.93, 0.89),
          });
        }
        for (let c = 0; c < cols; c++) {
          const x = margin + c * colW;
          page.drawRectangle({
            x,
            y: y - rowH,
            width: colW,
            height: rowH,
            borderColor: rgb(0.75, 0.75, 0.78),
            borderWidth: 0.7,
          });
          const style = activeSheet.styles[`${r}:${c}`];
          const formatted = formatCellDisplay(exportRows[r][c] ?? '', style);
          const safe = sanitizeWinAnsi(formatted);
          const maxChars = Math.max(4, Math.floor((colW - 8) / 5.5));
          const clipped = safe.length > maxChars ? `${safe.slice(0, maxChars - 1)}…` : safe;
          if (clipped) {
            page.drawText(clipped, {
              x: x + 4,
              y: y - rowH + 7,
              size: 9.5,
              font: isHdr || style?.bold ? fontBold : fontRegular,
              color: rgb(0.12, 0.12, 0.15),
            });
          }
        }
        y -= rowH;
      }

      const bytes = await doc.save();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      const safeName = toSafeFileName(title, 'sheet');

      onResult?.({
        type: 'preview',
        file: {
          name: `${safeName}.pdf`,
          mimeType: 'application/pdf',
          data: blob,
          previewUrl: URL.createObjectURL(blob),
        },
        meta: [
          { label: 'Rows', value: String(exportRows.length) },
          { label: 'Format', value: 'PDF Table' },
        ],
      });
    } catch {
      setError("Couldn't create the PDF. Try again.");
    } finally {
      setBusy(false);
    }
  };

  // Screen 1: Local Workbooks / Drafts Manager
  if (!activeWbId) {
    return (
      <OfficeDraftsScreen
        toolLabel="Sheet"
        accentIcon="sheet"
        accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        templates={SHEET_TEMPLATES}
        drafts={workbooks.map((w) => ({
          id: w.id,
          title: w.title,
          updatedAt: w.updatedAt,
          summary: `${w.sheets.length} ${w.sheets.length === 1 ? 'sheet' : 'sheets'} · ${
            w.sheets[0]?.rows.length ?? 20
          } rows`,
        }))}
        onCreateBlank={() => createNewWorkbook('Untitled Sheet', [makeSheet('Sheet1')])}
        onSelectTemplate={(tplId) => {
          const tpl = SHEET_TEMPLATES.find((t) => t.id === tplId) ?? SHEET_TEMPLATES[0];
          createNewWorkbook(tpl.title, [tpl.buildSheet()]);
        }}
        onImportFile={(f) => void importSheetFile(f)}
        onOpenDraft={(id) => {
          const found = workbooks.find((w) => w.id === id);
          if (found) openWorkbook(found);
        }}
        onRenameDraft={(id, newTitle) => {
          setWorkbooks((prev) => {
            const next = prev.map((w) =>
              w.id === id ? { ...w, title: newTitle, updatedAt: Date.now() } : w
            );
            saveWorkbooksLibrary(next);
            return next;
          });
        }}
        onDuplicateDraft={(id) => {
          const src = workbooks.find((w) => w.id === id);
          if (src) {
            createNewWorkbook(
              `${src.title} (Copy)`,
              src.sheets.map((s) => ({ ...s, id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` }))
            );
          }
        }}
        onShareDraft={(id) => {
          const src = workbooks.find((w) => w.id === id);
          if (src) void handleExportWorkbook('xlsx', src.sheets, src.title);
        }}
        onDeleteDraft={(id) => {
          setWorkbooks((prev) => {
            const next = prev.filter((w) => w.id !== id);
            saveWorkbooksLibrary(next);
            return next;
          });
        }}
        busy={busy}
        error={error}
      />
    );
  }

  const activeCellAddress = `${colIndexToLetter(selectedCell.c)}${selectedCell.r + 1}`;
  const activeCellRaw = activeSheet.rows[selectedCell.r]?.[selectedCell.c] ?? '';

  // Screen 2: Multi-Sheet Mobile Editor
  return (
    <div className="space-y-3 pb-safe pb-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setActiveWbId(null)}
          className="wb-card-sm wb-press inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-extrabold wb-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Files
        </button>

        <span className="text-[11px] font-bold wb-muted">
          {saveState === 'saving' ? 'Saving…' : 'Saved'}
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={chartPoints.length === 0}
            onClick={() => setShowChartModal('bar')}
            aria-label="Chart preview"
            className="wb-card-sm wb-press flex h-9 items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold wb-ink disabled:opacity-40"
          >
            <BarChart3 className="h-3.5 w-3.5 text-orange-500" />
            Chart
          </button>
          <button
            type="button"
            onClick={() => setShowFind((v) => !v)}
            aria-label="Find in sheet"
            className={`wb-card-sm wb-press flex h-9 w-9 items-center justify-center rounded-xl ${
              showFind ? 'bg-orange-500 text-white' : 'wb-ink'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showFind && (
        <div className="wb-card-sm flex items-center gap-2 rounded-2xl px-3 py-2">
          <Search className="h-3.5 w-3.5 shrink-0 wb-muted" />
          <input
            type="text"
            value={findQuery}
            onChange={(e) => setFindQuery(e.target.value)}
            placeholder="Highlight matching cells..."
            className="min-w-0 flex-1 bg-transparent text-xs font-bold outline-none wb-ink"
          />
          {findQuery && (
            <button
              type="button"
              onClick={() => setFindQuery('')}
              className="text-[11px] font-extrabold text-orange-500"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border-[1.5px] border-rose-500 bg-rose-100 px-3.5 py-2.5 text-xs font-bold text-rose-900 dark:bg-rose-500/20 dark:text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Workbook Card */}
      <div className="wb-card overflow-hidden rounded-3xl">
        <div className="border-b-[1.5px] border-[var(--wb-border)] px-3.5 py-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Workbook title..."
            className="w-full bg-transparent text-base font-black outline-none wb-ink placeholder:wb-muted"
          />
        </div>

        {/* Scrollable Toolbar */}
        <div className="no-scrollbar wb-surface-alt flex items-center gap-1 overflow-x-auto border-b-[1.5px] border-[var(--wb-border)] px-2.5 py-2">
          <button type="button" onClick={handleUndo} disabled={undoRef.current.length === 0} aria-label="Undo" className="wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl wb-ink disabled:opacity-35"><Undo2 className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={handleRedo} disabled={redoRef.current.length === 0} aria-label="Redo" className="wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl wb-ink disabled:opacity-35"><Redo2 className="h-3.5 w-3.5" /></button>

          <span className="mx-0.5 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

          <button
            type="button"
            onClick={() => updateActiveCellStyle({ bold: !activeCellStyle.bold })}
            aria-label="Bold cell"
            className={`wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              activeCellStyle.bold ? 'bg-amber-300 text-zinc-950' : 'wb-ink'
            }`}
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => updateActiveCellStyle({ italic: !activeCellStyle.italic })}
            aria-label="Italic cell"
            className={`wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
              activeCellStyle.italic ? 'bg-amber-300 text-zinc-950' : 'wb-ink'
            }`}
          >
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowColorMenu((m) => (m === 'text' ? null : 'text'))}
            aria-label="Text color"
            className="wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl wb-ink"
          >
            <Palette className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowColorMenu((m) => (m === 'fill' ? null : 'fill'))}
            aria-label="Fill color"
            className="wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl wb-ink"
          >
            <PaintBucket className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const cur = activeCellStyle.align ?? 'left';
              updateActiveCellStyle({
                align: cur === 'left' ? 'center' : cur === 'center' ? 'right' : 'left',
              });
            }}
            aria-label="Align cell"
            className="wb-card-sm flex h-8 w-8 shrink-0 items-center justify-center rounded-xl wb-ink"
          >
            {activeCellStyle.align === 'center' ? (
              <AlignCenter className="h-3.5 w-3.5" />
            ) : activeCellStyle.align === 'right' ? (
              <AlignRight className="h-3.5 w-3.5" />
            ) : (
              <AlignLeft className="h-3.5 w-3.5" />
            )}
          </button>

          <select
            aria-label="Number format"
            value={activeCellStyle.fmt ?? 'plain'}
            onChange={(e) => updateActiveCellStyle({ fmt: e.target.value as NumberFmt })}
            className="wb-card-sm h-8 shrink-0 rounded-xl px-2 text-[11px] font-extrabold wb-ink outline-none"
          >
            <option value="plain">Plain</option>
            <option value="number">1,234</option>
            <option value="INR">₹ INR</option>
            <option value="USD">$ USD</option>
            <option value="EUR">€ EUR</option>
            <option value="GBP">£ GBP</option>
            <option value="percent">%</option>
          </select>

          <span className="mx-0.5 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

          <button
            type="button"
            onClick={() => mutateActiveSheet((s) => ({ ...s, freezeTop: !s.freezeTop }), false)}
            className={`wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold ${
              activeSheet.freezeTop ? 'bg-amber-300 text-zinc-950' : 'wb-ink'
            }`}
          >
            <Lock className="h-3 w-3" /> Top
          </button>
          <button type="button" onClick={() => handleSortCol('asc')} className="wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold wb-ink"><ArrowDownAZ className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => handleSortCol('desc')} className="wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold wb-ink"><ArrowUpZA className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={handleAutoFitCols} className="wb-card-sm flex h-8 shrink-0 items-center rounded-xl px-2 text-[11px] font-extrabold wb-ink">Fit</button>

          <span className="mx-0.5 h-5 w-[1.5px] shrink-0 bg-[var(--wb-border)] opacity-30" />

          <button
            type="button"
            onClick={() =>
              mutateActiveSheet((s) => ({
                ...s,
                rows: [...s.rows, Array.from({ length: colCount }, () => '')],
              }))
            }
            className="wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold wb-ink"
          >
            <Plus className="h-3 w-3" /> Row
          </button>
          <button
            type="button"
            onClick={() => {
              if (activeSheet.rows.length <= 1) return;
              mutateActiveSheet((s) => ({
                ...s,
                rows: s.rows.filter((_, idx) => idx !== selectedCell.r),
              }));
            }}
            className="wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold text-rose-500"
          >
            <Minus className="h-3 w-3" /> Row
          </button>
          <button
            type="button"
            onClick={() =>
              mutateActiveSheet((s) => ({
                ...s,
                rows: s.rows.map((r) => [...r, '']),
                colWidths: [...s.colWidths, 96],
              }))
            }
            className="wb-card-sm flex h-8 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold wb-ink"
          >
            <Columns3 className="h-3 w-3" /> +Col
          </button>
          <button
            type="button"
            onClick={() => {
              if (colCount <= 1) return;
              mutateActiveSheet((s) => ({
                ...s,
                rows: s.rows.map((r) => r.filter((_, idx) => idx !== selectedCell.c)),
                colWidths: s.colWidths.filter((_, idx) => idx !== selectedCell.c),
              }));
            }}
            className="wb-card-sm flex h-8 shrink-0 items-center rounded-xl px-2 text-[11px] font-extrabold text-rose-500"
          >
            -Col
          </button>
        </div>

        {/* Color Swatches */}
        {showColorMenu && (
          <div className="wb-surface-alt flex items-center gap-2 border-b-[1.5px] border-[var(--wb-border)] px-3 py-2">
            <span className="text-[11px] font-bold wb-muted">
              {showColorMenu === 'text' ? 'Text:' : 'Fill:'}
            </span>
            {(showColorMenu === 'text' ? TEXT_COLORS : FILL_COLORS).map((clr) => (
              <button
                key={clr}
                type="button"
                onClick={() => {
                  updateActiveCellStyle(showColorMenu === 'text' ? { color: clr } : { bg: clr });
                  setShowColorMenu(null);
                }}
                style={{ backgroundColor: clr === 'transparent' ? '#ffffff' : clr }}
                className="h-6 w-6 rounded-full border-[1.5px] border-[var(--wb-border)]"
                aria-label={`Color ${clr}`}
              />
            ))}
          </div>
        )}

        {/* Pinned Formula Bar */}
        <div className="flex items-center gap-2 border-b-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface)] px-3 py-2">
          <span className="rounded-lg border-[1.5px] border-[var(--wb-border)] bg-amber-300 px-2 py-0.5 font-mono text-[11px] font-black text-zinc-950">
            {activeCellAddress}
          </span>
          <span className="font-mono text-xs font-bold wb-muted">fx</span>
          <input
            type="text"
            value={activeCellRaw}
            onChange={(e) => {
              const v = e.target.value;
              mutateActiveSheet((s) => {
                const next = s.rows.map((r) => [...r]);
                if (next[selectedCell.r]) next[selectedCell.r][selectedCell.c] = v;
                return { ...s, rows: next };
              });
            }}
            placeholder="Value or formula (e.g. =SUM(A1:A5), =IF(A1>10,1,0))"
            className="min-w-0 flex-1 bg-transparent font-mono text-xs font-bold outline-none wb-ink placeholder:font-sans placeholder:font-medium placeholder:wb-muted"
          />
        </div>

        {/* 2D Scrollable Grid */}
        <div
          className="max-h-[44dvh] overflow-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <table className="border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="sticky left-0 z-20 w-9 border-b-[1.5px] border-r-[1.5px] border-[var(--wb-border)] bg-[var(--wb-surface-alt)] py-1.5 text-center font-mono text-[10px] font-black wb-muted">
                  #
                </th>
                {Array.from({ length: colCount }, (_, c) => (
                  <th
                    key={c}
                    style={{ minWidth: `${activeSheet.colWidths[c] ?? 96}px` }}
                    className={`border-b-[1.5px] border-r border-[var(--wb-border)] py-1.5 text-center font-mono text-[10.5px] font-black ${
                      selectedCell.c === c
                        ? 'bg-amber-300/40 wb-ink'
                        : 'bg-[var(--wb-surface-alt)] wb-muted'
                    }`}
                  >
                    {colIndexToLetter(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {activeSheet.rows.map((row, r) => {
                const isFrozenHdr = activeSheet.freezeTop && r === 0;
                return (
                  <tr
                    key={r}
                    className={isFrozenHdr ? 'sticky top-[29px] z-[8] bg-[var(--wb-surface-alt)]' : ''}
                  >
                    <td
                      className={`sticky left-0 z-10 w-9 border-b border-r-[1.5px] border-[var(--wb-border)] text-center font-mono text-[10px] font-bold ${
                        selectedCell.r === r
                          ? 'bg-amber-300/40 wb-ink'
                          : 'bg-[var(--wb-surface-alt)] wb-muted'
                      }`}
                    >
                      {r + 1}
                    </td>
                    {row.map((cellVal, c) => {
                      const isSel = selectedCell.r === r && selectedCell.c === c;
                      const style = activeSheet.styles[`${r}:${c}`];
                      const evalVal = evaluatedGrid[r]?.[c] ?? cellVal;
                      const displayVal = formatCellDisplay(evalVal, style);
                      const matchesFind =
                        Boolean(findQuery.trim()) &&
                        displayVal.toLowerCase().includes(findQuery.trim().toLowerCase());

                      return (
                        <td
                          key={c}
                          onClick={() => setSelectedCell({ r, c })}
                          style={{
                            minWidth: `${activeSheet.colWidths[c] ?? 96}px`,
                            backgroundColor:
                              style?.bg && style.bg !== 'transparent' ? style.bg : undefined,
                          }}
                          className={`border-b border-r border-[var(--wb-border)]/45 p-0 ${
                            isSel
                              ? 'ring-2 ring-inset ring-orange-500'
                              : matchesFind
                                ? 'bg-amber-300/40'
                                : ''
                          }`}
                        >
                          <input
                            type="text"
                            value={isSel ? cellVal : displayVal}
                            onFocus={() => setSelectedCell({ r, c })}
                            onChange={(e) => {
                              const v = e.target.value;
                              mutateActiveSheet((s) => {
                                const next = s.rows.map((rw) => [...rw]);
                                if (next[r]) next[r][c] = v;
                                return { ...s, rows: next };
                              });
                            }}
                            style={{ color: style?.color }}
                            className={`h-9 w-full bg-transparent px-2 text-xs outline-none wb-ink ${
                              isFrozenHdr || style?.bold ? 'font-black' : 'font-medium'
                            } ${style?.italic ? 'italic' : ''} ${
                              style?.align === 'center'
                                ? 'text-center'
                                : style?.align === 'right'
                                  ? 'text-right'
                                  : 'text-left'
                            }`}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Bottom Sheet Tabs */}
        <div className="no-scrollbar wb-surface-alt flex items-center gap-1.5 overflow-x-auto border-t-[1.5px] border-[var(--wb-border)] px-2.5 py-2">
          {sheets.map((s) => (
            <div key={s.id} className="flex shrink-0 items-center gap-1">
              {renamingTabId === s.id ? (
                <input
                  type="text"
                  autoFocus
                  value={renameTabValue}
                  onChange={(e) => setRenameTabValue(e.target.value)}
                  onBlur={() => {
                    if (renameTabValue.trim()) {
                      mutateActiveSheet((sh) => ({ ...sh, name: renameTabValue.trim() }), false);
                    }
                    setRenamingTabId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (renameTabValue.trim()) {
                        mutateActiveSheet((sh) => ({ ...sh, name: renameTabValue.trim() }), false);
                      }
                      setRenamingTabId(null);
                    }
                  }}
                  className="wb-surface h-7 w-24 rounded-xl border-[1.5px] border-orange-500 px-2 text-[11px] font-extrabold wb-ink outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSheetId(s.id)}
                  className={`rounded-xl border-[1.5px] px-3 py-1 text-[11px] font-extrabold ${
                    s.id === activeSheet.id
                      ? 'border-[var(--wb-border)] bg-orange-500 text-white'
                      : 'border-[var(--wb-border)] wb-surface wb-ink'
                  }`}
                >
                  {s.name}
                </button>
              )}
              {s.id === activeSheet.id && renamingTabId !== s.id && (
                <button
                  type="button"
                  aria-label="Rename sheet"
                  onClick={() => {
                    setRenamingTabId(s.id);
                    setRenameTabValue(s.name);
                  }}
                  className="p-1 wb-muted hover:wb-ink"
                >
                  <Pencil className="h-3 w-3" />
                </button>
              )}
              {s.id === activeSheet.id && sheets.length > 1 && (
                <button
                  type="button"
                  aria-label="Delete sheet"
                  onClick={() => {
                    const remaining = sheets.filter((x) => x.id !== s.id);
                    setSheets(remaining);
                    setActiveSheetId(remaining[0].id);
                  }}
                  className="p-1 text-rose-500"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              const nextTab = makeSheet(`Sheet${sheets.length + 1}`);
              setSheets((prev) => [...prev, nextTab]);
              setActiveSheetId(nextTab.id);
            }}
            className="wb-card-sm inline-flex h-7 shrink-0 items-center gap-1 rounded-xl px-2.5 text-[11px] font-extrabold wb-ink"
          >
            <Plus className="h-3 w-3" /> Sheet
          </button>
          <button
            type="button"
            onClick={() => {
              const copy = makeSheet(
                `${activeSheet.name} 2`,
                activeSheet.rows.map((r) => [...r]),
                { ...activeSheet.styles }
              );
              setSheets((prev) => [...prev, copy]);
              setActiveSheetId(copy.id);
            }}
            aria-label="Duplicate active sheet"
            className="wb-card-sm inline-flex h-7 shrink-0 items-center gap-1 rounded-xl px-2 text-[11px] font-extrabold wb-ink"
          >
            <CopyPlus className="h-3 w-3" />
          </button>
        </div>

        {/* Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t-[1.5px] border-[var(--wb-border)] px-3.5 py-2 text-[11px] font-bold wb-muted">
          {colStats ? (
            <span className="font-mono text-[10.5px] font-extrabold wb-ink tabular-nums">
              Sum: {colStats.sum} · Avg: {colStats.avg} · Min: {colStats.min} · Max: {colStats.max} ·
              Count: {colStats.count}
            </span>
          ) : (
            <span>Tap a numeric column for Sum / Avg / Min / Max</span>
          )}
        </div>
      </div>

      {/* Export Bar */}
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportWorkbook('xlsx')}
          className="wb-btn-accent wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-black disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          Export .xlsx
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportWorkbook('csv')}
          className="wb-btn-dark wb-press flex h-11 items-center justify-center rounded-xl text-xs font-extrabold disabled:opacity-50"
        >
          Export .csv
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleExportPdf()}
          className="wb-card-sm wb-press flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-extrabold wb-ink disabled:opacity-50"
        >
          <FileDown className="h-4 w-4 text-rose-500" />
          Save PDF
        </button>
      </div>

      {/* Quick Bar / Pie Chart Preview Modal */}
      {showChartModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowChartModal(null)}
          className="animate-modal-fade fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="wb-card w-full max-w-md space-y-4 rounded-3xl p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black wb-ink">
                Column {colIndexToLetter(selectedCell.c)} Chart
              </h2>
              <button
                type="button"
                onClick={() => setShowChartModal(null)}
                className="wb-card-sm flex h-8 w-8 items-center justify-center rounded-xl wb-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowChartModal('bar')}
                className={`flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] py-1.5 text-xs font-extrabold ${
                  showChartModal === 'bar' ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                Bar Chart
              </button>
              <button
                type="button"
                onClick={() => setShowChartModal('pie')}
                className={`flex-1 rounded-xl border-[1.5px] border-[var(--wb-border)] py-1.5 text-xs font-extrabold ${
                  showChartModal === 'pie' ? 'bg-orange-500 text-white' : 'wb-surface wb-ink'
                }`}
              >
                Breakdown
              </button>
            </div>

            <div className="space-y-2">
              {(() => {
                const maxV = Math.max(1, ...chartPoints.map((p) => p.value));
                const totalV = Math.max(1, chartPoints.reduce((a, b) => a + b.value, 0));
                return chartPoints.map((p, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-bold wb-ink">
                      <span>{p.label}</span>
                      <span className="font-mono tabular-nums">
                        {p.value}
                        {showChartModal === 'pie'
                          ? ` (${Math.round((p.value / totalV) * 100)}%)`
                          : ''}
                      </span>
                    </div>
                    <div className="h-3 w-full overflow-hidden rounded-full border border-[var(--wb-border)] bg-[var(--wb-surface-alt)]">
                      <div
                        className="h-full bg-orange-500"
                        style={{
                          width: `${Math.max(4, Math.round(((showChartModal === 'pie' ? p.value / totalV : p.value / maxV)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
