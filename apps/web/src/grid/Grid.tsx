import { useVirtualizer } from '@tanstack/react-virtual';
import { getCoreRowModel, useLegacyTable, type LegacyColumnDef } from '@tanstack/react-table/legacy';
import { COLUMN_TYPES, type Column, type ListDoc, type Row, type View } from '@slate/core';
import { Button, Card, Checkbox, Modal, ScrollBar, Select, Sheet, TextInput, Toast } from '@slate/ui';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react';
import { addRow, deleteRows, resolveCellConflict, restoreRows, updateCells, updateRow, updateSchema, useCellConflicts, useList } from '../data/lists';
import { CellEditor, type EditMove, type RelationOption } from './editors';
import { cellText, computeTotal } from './format';
import { filterRows, filterToString, parseFilter, parseSort, sortRows, sortToString, type FilterOp, type SortDir } from './query';
import { fitWidths } from './layout';
import { safeHref } from './safe-href';
import { parseTable, serializeCsv, serializeTsv } from './tsv';
import './grid.css';




interface Pos {
  rowId: string;
  colKey: string;
}

interface Controls {
  sortCol: string;
  sortDir: SortDir;
  filterCol: string;
  filterOp: FilterOp;
  filterVal: string;
  groupCol: string;
}

interface DisplayItem {
  kind: 'group' | 'row';
  label?: string;
  row?: Row;
}

function getRowHeight(): number {
  if (typeof window === 'undefined') return 44;
  return window.matchMedia('(pointer: fine)').matches ? 36 : 44;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function controlsFromView(v?: View): Controls {
  const s = v?.sort ? parseSort(v.sort) : null;
  const f = v?.filter ? parseFilter(v.filter) : null;
  return {
    sortCol: s?.column ?? '',
    sortDir: s?.dir ?? 'asc',
    filterCol: f?.column ?? '',
    filterOp: f?.op ?? '=',
    filterVal: f ? (f.op === 'in' || f.op === 'not in' ? (f.values ?? []).join(', ') : f.value) : '',
    groupCol: v?.group ?? '',
  };
}

function buildItems(rows: Row[], groupCol: string): DisplayItem[] {
  if (!groupCol) return rows.map((row) => ({ kind: 'row' as const, row }));
  const items: DisplayItem[] = [];
  let last: string | undefined;
  for (const row of rows) {
    const value = row[groupCol] ?? '';
    if (value !== last) {
      items.push({ kind: 'group', label: value });
      last = value;
    }
    items.push({ kind: 'row', row });
  }
  return items;
}

function download(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const FILTER_OPS: FilterOp[] = ['=', '!=', 'contains', '<=', '>=', 'in', 'not in'];
const TOTAL_KINDS = ['', 'sum', 'avg', 'count', 'min', 'max'];

function KeySelect({ value, options, onChange }: { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <select className="gr-select" value={value} onChange={(e) => onChange(e.currentTarget.value)} aria-label="column">
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function RelationList({ column, onLabels }: { column: Column; onLabels: (key: string, map: Map<string, string>) => void }) {
  const { doc } = useList(column.list ?? '');
  useEffect(() => {
    if (!doc) return;
    const first = doc.schema.columns[0]?.key;
    const map = new Map<string, string>();
    for (const row of doc.rows) map.set(row.id, first ? (row[first] ?? row.id) : row.id);
    onLabels(column.key, map);
  }, [doc, column.key, column.list, onLabels]);
  return null;
}

function ColumnMenu({
  column,
  onApply,
  onHide,
  onClose,
}: {
  column: Column;
  onApply(updates: Partial<Pick<Column, 'label' | 'type' | 'width' | 'total'>>): void;
  onHide(): void;
  onClose(): void;
}) {
  const [label, setLabel] = useState(column.label);
  const [type, setType] = useState<string>(column.type);
  const [width, setWidth] = useState(column.width ? String(column.width) : '');
  const [total, setTotal] = useState<string>(column.total ?? '');
  return (
    <Modal open title={`COLUMN: ${column.label}`} onClose={onClose}>
      <div className="gr-menu">
        <TextInput label="LABEL" value={label} onChange={(e) => setLabel(e.currentTarget.value)} />
        <div className="gr-field">
          <span className="gr-field__label">TYPE</span>
          <Select value={type} options={[...COLUMN_TYPES]} onChange={setType} />
        </div>
        <TextInput label="WIDTH (PX)" value={width} inputMode="numeric" onChange={(e) => setWidth(e.currentTarget.value)} />
        <div className="gr-field">
          <span className="gr-field__label">TOTALS</span>
          <Select value={total} options={TOTAL_KINDS} onChange={setTotal} />
        </div>
        <div className="gr-menu__actions">
          <Button onClick={onHide}>HIDE</Button>
          <Button
            variant="primary"
            onClick={() =>
              onApply({
                label: label || column.label,
                type: type as Column['type'],
                width: width === '' ? undefined : Number(width),
                total: (total === '' ? undefined : total) as Column['total'],
              })
            }
          >
            APPLY
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export interface GridProps {
  path: string;
  doc: ListDoc;
  view?: string;
  onOpenRow?: (row: Row) => void;
}

export function Grid({ path, doc, view, onOpenRow }: GridProps) {
  const visibleColumns = useMemo(() => doc.schema.columns.filter((c) => !c.hidden), [doc.schema.columns]);
  const colByKey = useMemo(() => new Map(visibleColumns.map((c) => [c.key, c])), [visibleColumns]);
  const rowHeight = useMemo(() => getRowHeight(), []);

  const [controls, setControls] = useState<Controls>(() => controlsFromView(doc.schema.views.find((v) => v.name === view)));
  const [selectedView, setSelectedView] = useState<string | null>(view ?? null);

  const conflictList = useCellConflicts(path);
  const conflicts = useMemo(() => new Map(conflictList.map((c) => [`${c.row}\u0000${c.key}`, c.mine])), [conflictList]);
  const [conflictAt, setConflictAt] = useState<Pos | null>(null);
  const [active, setActive] = useState<Pos | null>(null);
  const [anchor, setAnchor] = useState<Pos | null>(null);
  const [editing, setEditing] = useState<{ rowId: string; colKey: string; initialValue: string } | null>(null);
  const [menuCol, setMenuCol] = useState<Column | null>(null);
  const [undo, setUndo] = useState<{ removed: Array<{ index: number; row: Row }> } | null>(null);
  const [rowAction, setRowAction] = useState<Row | null>(null);
  const [saveView, setSaveView] = useState(false);
  const [viewName, setViewName] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState<Record<string, Map<string, string>>>({});

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const newRowRef = useRef<HTMLDivElement | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [avail, setAvail] = useState(0);
  const [pendingEdit, setPendingEdit] = useState<string | null>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    // clientWidth excludes the border; that is exactly the room the columns have.
    const measure = () => setAvail(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const widths = useMemo(() => fitWidths(visibleColumns, avail), [visibleColumns, avail]);
  const w = useCallback((col: Column) => widths.get(col.key) ?? 150, [widths]);
  const draggingRef = useRef(false);
  const touchRef = useRef<number | null>(null);

  const handleLabels = useCallback((key: string, map: Map<string, string>) => {
    setLabels((prev) => ({ ...prev, [key]: map }));
  }, []);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 5000);
    return () => clearTimeout(t);
  }, [undo]);

  useEffect(() => {
    const up = () => {
      draggingRef.current = false;
    };
    window.addEventListener('mouseup', up);
    return () => window.removeEventListener('mouseup', up);
  }, []);

  useEffect(() => {
    if (!active) return;
    const el = scrollRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);

  const sortStr = controls.sortCol ? sortToString({ column: controls.sortCol, dir: controls.sortDir }) : '';
  const filterStr = controls.filterCol ? filterToString({ column: controls.filterCol, op: controls.filterOp, value: controls.filterVal }) : '';

  const filtered = useMemo(() => filterRows(doc.rows, parseFilter(filterStr)), [doc.rows, filterStr]);
  const sorted = useMemo(() => sortRows(filtered, parseSort(sortStr)), [filtered, sortStr]);

  const tableColumns = useMemo<LegacyColumnDef<Row>[]>(
    () => visibleColumns.map((c) => ({ id: c.key, accessorKey: c.key })),
    [visibleColumns],
  );
  const table = useLegacyTable({ data: sorted, columns: tableColumns, getCoreRowModel: getCoreRowModel() });
  const rows: Row[] = useMemo(() => table.getRowModel().rows.map((r) => r.original), [table]);

  const items = useMemo(() => buildItems(rows, controls.groupCol), [rows, controls.groupCol]);

  const rowIndexById = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r, i) => m.set(r.id, i));
    return m;
  }, [rows]);
  const colIndexByKey = useMemo(() => {
    const m = new Map<string, number>();
    visibleColumns.forEach((c, i) => m.set(c.key, i));
    return m;
  }, [visibleColumns]);

  const relationOptionsByCol = useMemo(() => {
    const out: Record<string, RelationOption[]> = {};
    for (const c of visibleColumns) {
      if (c.type === 'relation') out[c.key] = Array.from((labels[c.key] ?? new Map()).entries()).map(([value, label]) => ({ value, label }));
    }
    return out;
  }, [visibleColumns, labels]);

  const relationLabel = useCallback((col: Column) => (id: string) => labels[col.key]?.get(id) ?? id, [labels]);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (i) => (items[i]?.kind === 'group' ? 32 : rowHeight),
    overscan: 12,
    getItemKey: (i) => {
      const item = items[i];
      return item?.kind === 'row' && item.row ? item.row.id : `g:${i}`;
    },
  });

  const pinned = visibleColumns.filter((c) => c.pinned);
  const pinnedOffsets = useMemo(() => {
    let acc = 0;
    const out = new Map<string, number>();
    for (const c of pinned) {
      out.set(c.key, acc);
      acc += w(c);
    }
    return out;
  }, [pinned, w]);
  const overflowing = avail > 0 && visibleColumns.reduce((sum, c) => sum + w(c), 0) > avail + 1;
  const totalWidth = visibleColumns.reduce((sum, c) => sum + (w(c)), 0);

  function rect(): { row0: number; row1: number; col0: number; col1: number } | null {
    if (!anchor || !active) return null;
    const aR = rowIndexById.get(anchor.rowId) ?? 0;
    const bR = rowIndexById.get(active.rowId) ?? 0;
    const aC = colIndexByKey.get(anchor.colKey) ?? 0;
    const bC = colIndexByKey.get(active.colKey) ?? 0;
    return { row0: Math.min(aR, bR), row1: Math.max(aR, bR), col0: Math.min(aC, bC), col1: Math.max(aC, bC) };
  }

  function isSelected(rowId: string, colKey: string): boolean {
    const r = rect();
    if (!r) return false;
    const ri = rowIndexById.get(rowId);
    const ci = colIndexByKey.get(colKey);
    if (ri === undefined || ci === undefined) return false;
    return ri >= r.row0 && ri <= r.row1 && ci >= r.col0 && ci <= r.col1;
  }

  function moveActive(dRow: number, dCol: number, extend: boolean): void {
    if (!active) {
      const firstRow = rows[0];
      const firstCol = visibleColumns[0];
      if (firstRow && firstCol) {
        const next: Pos = { rowId: firstRow.id, colKey: firstCol.key };
        setActive(next);
        setAnchor(next);
      }
      return;
    }
    const ri = rowIndexById.get(active.rowId) ?? 0;
    const ci = colIndexByKey.get(active.colKey) ?? 0;
    const nri = clamp(ri + dRow, 0, rows.length - 1);
    const nci = clamp(ci + dCol, 0, visibleColumns.length - 1);
    const nextRow = rows[nri];
    const nextCol = visibleColumns[nci];
    if (!nextRow || !nextCol) return;
    const next: Pos = { rowId: nextRow.id, colKey: nextCol.key };
    setActive(next);
    if (!extend) setAnchor(next);
    virtualizer.scrollToIndex(nri, { align: 'auto' });
  }

  useEffect(() => {
    if (!pendingEdit || !rowIndexById.has(pendingEdit)) return;
    const first = visibleColumns[0];
    setPendingEdit(null);
    if (!first) return;
    setActive({ rowId: pendingEdit, colKey: first.key });
    setEditing({ rowId: pendingEdit, colKey: first.key, initialValue: '' });
  }, [pendingEdit, rowIndexById, visibleColumns]);

  function startEdit(rowId: string, colKey: string, initialValue?: string): void {
    const row = rowIndexById.has(rowId) ? rows[rowIndexById.get(rowId) ?? 0] : undefined;
    if (!row) return;
    setEditing({ rowId, colKey, initialValue: initialValue ?? (row[colKey] ?? '') });
  }

  function commitEdit(value: string, move: EditMove): void {
    if (!editing) return;
    const { rowId, colKey } = editing;
    setEditing(null);
    void updateRow(path, rowId, { [colKey]: value }).catch(() => undefined);
    if (move === 'down') moveActive(1, 0, false);
    else if (move === 'right') moveActive(0, 1, false);
    else if (move === 'left') moveActive(0, -1, false);
    scrollRef.current?.focus();
  }

  function toggleCheckbox(rowId: string, colKey: string): void {
    const index = rowIndexById.get(rowId);
    if (index === undefined) return;
    const row = rows[index];
    if (!row) return;
    const cur = row[colKey] ?? '';
    void updateRow(path, rowId, { [colKey]: cur === 'x' ? '' : 'x' }).catch(() => undefined);
  }

  function deleteSelected(): void {
    const r = rect();
    const ids: string[] = [];
    if (r) {
      for (let ri = r.row0; ri <= r.row1; ri += 1) {
        const row = rows[ri];
        if (row) ids.push(row.id);
      }
    } else if (active) {
      ids.push(active.rowId);
    }
    if (ids.length === 0) return;
    void deleteRows(path, ids)
      .then(({ removed }) => {
        setUndo({ removed });
        setActive(null);
        setAnchor(null);
      })
      .catch(() => undefined);
  }

  async function copySelection(): Promise<void> {
    const r = rect();
    if (!r) return;
    const grid: string[][] = [];
    for (let ri = r.row0; ri <= r.row1; ri += 1) {
      const row = rows[ri];
      if (!row) continue;
      const line: string[] = [];
      for (let ci = r.col0; ci <= r.col1; ci += 1) {
        const col = visibleColumns[ci];
        if (col) line.push(row[col.key] ?? '');
      }
      grid.push(line);
    }
    try {
      await navigator.clipboard.writeText(serializeTsv(grid));
    } catch {
      /* clipboard unavailable */
    }
  }

  async function pasteSelection(): Promise<void> {
    if (!active) return;
    const text = await navigator.clipboard.readText().catch(() => null);
    if (text === null) return;
    const grid = parseTable(text);
    if (grid.length === 0) return;
    const startR = rowIndexById.get(active.rowId) ?? 0;
    const startC = colIndexByKey.get(active.colKey) ?? 0;
    const cells: Record<string, Record<string, string>> = {};
    const overflow: Record<string, string>[] = [];
    const extraRows = Math.max(0, startR + grid.length - rows.length);
    for (let i = 0; i < extraRows; i += 1) overflow.push({});
    for (let r = 0; r < grid.length; r += 1) {
      const rowData = grid[r] ?? [];
      const targetRow = rows[startR + r];
      for (let c = 0; c < rowData.length; c += 1) {
        const col = visibleColumns[startC + c];
        if (!col) continue;
        const val = rowData[c] ?? '';
        if (targetRow) {
          (cells[targetRow.id] ??= {})[col.key] = val;
        } else {
          const oi = startR + r - rows.length;
          const target = overflow[oi];
          if (target) target[col.key] = val;
        }
      }
    }
    void updateCells(path, cells, overflow).catch(() => undefined);
  }

  function onKeyDown(e: ReactKeyboardEvent): void {
    const key = e.key;
    const mod = e.metaKey || e.ctrlKey;
    if (editing) return;
    // Keys typed into a form field (the entry line, a select, an editor) belong to that field.
    // Without this, typing in the entry line would start editing the selected cell and overwrite it.
    const target = e.target as HTMLElement;
    if (target !== e.currentTarget && target.closest('input, select, textarea, button, .gr-row--new')) return;
    if (mod && key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
      return;
    }
    if (mod && key === 'c') {
      e.preventDefault();
      void copySelection();
      return;
    }
    if (mod && key === 'v') {
      e.preventDefault();
      void pasteSelection();
      return;
    }
    switch (key) {
      case 'ArrowLeft':
        e.preventDefault();
        moveActive(0, -1, e.shiftKey);
        return;
      case 'ArrowRight':
        e.preventDefault();
        moveActive(0, 1, e.shiftKey);
        return;
      case 'ArrowUp':
        e.preventDefault();
        moveActive(-1, 0, e.shiftKey);
        return;
      case 'ArrowDown':
        e.preventDefault();
        moveActive(1, 0, e.shiftKey);
        return;
      case 'Enter':
      case 'F2':
        if (active) startEdit(active.rowId, active.colKey);
        return;
      case 'Tab':
        e.preventDefault();
        if (active) moveActive(0, e.shiftKey ? -1 : 1, false);
        return;
      case ' ':
        if (active && colByKey.get(active.colKey)?.type === 'checkbox') {
          e.preventDefault();
          toggleCheckbox(active.rowId, active.colKey);
        }
        return;
      case 'Escape':
        setAnchor(null);
        return;
      default:
        if (key.length === 1 && !mod && active) startEdit(active.rowId, active.colKey, key);
    }
  }

  function onCellMouseDown(rowId: string, colKey: string, e: ReactMouseEvent): void {
    e.preventDefault();
    if (e.altKey && onOpenRow) {
      const row = rows[rowIndexById.get(rowId) ?? 0];
      if (row) onOpenRow(row);
      return;
    }
    if (e.shiftKey) setActive({ rowId, colKey });
    else {
      setAnchor({ rowId, colKey });
      setActive({ rowId, colKey });
    }
    draggingRef.current = true;
    scrollRef.current?.focus();
  }

  function onCellMouseEnter(rowId: string, colKey: string): void {
    if (draggingRef.current) setActive({ rowId, colKey });
  }

  function onCellTouchStart(row: Row, e?: ReactTouchEvent): void {
    if (touchRef.current) window.clearTimeout(touchRef.current);
    const t = e?.touches[0];
    touchStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
    touchRef.current = window.setTimeout(() => setRowAction(row), 500);
  }
  /** A swipe is a scroll, never a long-press. */
  function onCellTouchMove(e: ReactTouchEvent): void {
    const s = touchStartRef.current;
    const t = e.touches[0];
    if (!s || !t) return;
    if (Math.abs(t.clientX - s.x) > 8 || Math.abs(t.clientY - s.y) > 8) {
      if (touchRef.current) window.clearTimeout(touchRef.current);
      touchRef.current = null;
    }
  }
  function onCellTouchEnd(): void {
    if (touchRef.current) window.clearTimeout(touchRef.current);
  }

  function saveCurrentView(): void {
    const name = viewName.trim();
    if (!name) return;
    void updateSchema(path, (d) => {
      const next = d.schema.views.filter((v) => v.name !== name);
      next.push({ name, filter: filterStr || undefined, sort: sortStr || undefined, group: controls.groupCol || undefined });
      d.schema.views = next;
    }).catch(() => undefined);
    setSaveView(false);
    setViewName('');
    setSelectedView(name);
  }

  function selectView(name: string | null): void {
    setSelectedView(name);
    const v = name ? doc.schema.views.find((x) => x.name === name) : undefined;
    setControls(controlsFromView(v));
  }

  function importCsv(text: string): void {
    const grid = parseTable(text);
    if (grid.length === 0) return;
    const header = grid[0] ?? [];
    const keyByLabel = new Map<string, string>();
    for (const c of visibleColumns) keyByLabel.set(c.label.toLowerCase(), c.key);
    const cols = header.map((h) => keyByLabel.get(h.toLowerCase()));
    const newRows: Record<string, string>[] = [];
    for (let r = 1; r < grid.length; r += 1) {
      const line = grid[r] ?? [];
      const values: Record<string, string> = {};
      cols.forEach((key, c) => {
        if (key) values[key] = line[c] ?? '';
      });
      newRows.push(values);
    }
    if (newRows.length) void updateCells(path, {}, newRows).catch(() => undefined);
  }

  function exportCsv(): void {
    const header = visibleColumns.map((c) => c.label);
    const lines = rows.map((r) => visibleColumns.map((c) => r[c.key] ?? ''));
    download(`${doc.schema.title.replace(/\s+/g, '-').toLowerCase()}.csv`, serializeCsv([header, ...lines]));
  }

  function commitNewRow(): void {
    const values = Object.fromEntries(Object.entries(draft).filter(([, v]) => v.trim() !== ''));
    if (Object.keys(values).length === 0) return;
    void addRow(path, values)
      .then(() => {
        setDraft({});
        // Ready for the next row straight away: focus the first field of the entry line.
        requestAnimationFrame(() => {
          const first = newRowRef.current?.querySelector<HTMLElement>('input, select');
          first?.focus();
          newRowRef.current?.scrollIntoView({ block: 'nearest' });
        });
      })
      .catch(() => undefined);
  }

  /** "+ ADD ROW": a blank row at the end, opened for editing in its first column. */
  function addBlankRow(): void {
    void addRow(path, {})
      .then((id) => setPendingEdit(id))
      .catch(() => undefined);
  }

  const hasTotals = visibleColumns.some((c) => c.total);

  function renderValue(col: Column, row: Row): ReactNode {
    const value = row[col.key] ?? '';
    if (col.type === 'checkbox') {
      return <span className={value === 'x' ? 'gr-check gr-check--on' : 'gr-check'} aria-label={value === 'x' ? 'checked' : 'unchecked'} />;
    }
    const href = col.type === 'url' && value ? safeHref(value) : null;
    if (href) {
      return (
        <a className="gr-link" href={href} target="_blank" rel="noreferrer">
          {value}
        </a>
      );
    }
    if (col.type === 'email' && value) {
      return <a className="gr-link" href={`mailto:${value}`}>{value}</a>;
    }
    if (col.type === 'phone' && value) {
      return <a className="gr-link" href={`tel:${value.replace(/\s/g, '')}`}>{value}</a>;
    }
    return <span className="gr-cell__text">{cellText(row, col, relationLabel(col))}</span>;
  }

  function renderCell(row: Row, col: Column): ReactNode {
    const isActive = active?.rowId === row.id && active?.colKey === col.key;
    const editingHere = editing?.rowId === row.id && editing?.colKey === col.key;
    const classes = [
      'gr-cell',
      col.pinned ? 'gr-cell--pinned' : null,
      col.type === 'number' || col.type === 'currency' ? 'gr-cell--right' : null,
      isSelected(row.id, col.key) ? 'gr-cell--selected' : null,
      isActive ? 'gr-cell--active' : null,
    ]
      .filter(Boolean)
      .join(' ');
    const style: CSSProperties = {
      width: w(col),
      minWidth: w(col),
    };
    if (col.pinned) {
      style.position = 'sticky';
      style.left = pinnedOffsets.get(col.key) ?? 0;
      style.zIndex = 2;
    }
    return (
      <div
        key={col.key}
        className={classes}
        style={style}
        data-active={isActive ? 'true' : undefined}
        onMouseDown={(e) => onCellMouseDown(row.id, col.key, e)}
        onMouseEnter={() => onCellMouseEnter(row.id, col.key)}
        onDoubleClick={() => startEdit(row.id, col.key)}
        onTouchStart={(e) => onCellTouchStart(row, e)}
        onTouchMove={onCellTouchMove}
        onTouchEnd={onCellTouchEnd}
      >
        {editingHere ? (
          <CellEditor
            column={col}
            value={editing.initialValue}
            relationOptions={relationOptionsByCol[col.key] ?? []}
            onCommit={commitEdit}
            onCancel={() => setEditing(null)}
          />
        ) : (
          renderValue(col, row)
        )}
        {!editingHere && conflicts.has(`${row.id}\u0000${col.key}`) ? (
          <button
            type="button"
            className="gr-chip"
            aria-label={`Conflict in ${col.label}`}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setConflictAt({ rowId: row.id, colKey: col.key });
            }}
          >
            !
          </button>
        ) : null}
      </div>
    );
  }

  const headerCells = visibleColumns.map((col) => {
    const style: CSSProperties = { width: w(col), minWidth: w(col) };
    if (col.pinned) {
      style.position = 'sticky';
      style.left = pinnedOffsets.get(col.key) ?? 0;
      style.zIndex = 4;
    }
    return (
      <div key={col.key} className="gr-cell gr-cell--head" style={style}>
        <button
          type="button"
          className="gr-cell__headbtn"
          aria-label={`Column menu for ${col.label}`}
          title={col.label}
          onClick={() => setMenuCol(col)}
        >
          <span className="gr-cell__head">{col.label}</span>
          <span className="gr-cell__caret" aria-hidden="true">▾</span>
        </button>
      </div>
    );
  });

  const newRowCells = visibleColumns.map((col) => {
    const value = draft[col.key] ?? '';
    if (col.type === 'checkbox') {
      return (
        <div key={col.key} className="gr-cell gr-cell--new" style={{ width: w(col), minWidth: w(col) }}>
          <Checkbox label="" checked={value === 'x'} onChange={(v) => setDraft((d) => ({ ...d, [col.key]: v ? 'x' : '' }))} />
        </div>
      );
    }
    if (col.type === 'select') {
      const options = col.options ?? [];
      return (
        <div key={col.key} className="gr-cell gr-cell--new" style={{ width: w(col), minWidth: w(col) }}>
          <select className="gr-select gr-select--new" value={value} onChange={(e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [col.key]: v })); }}>
            <option value="">—</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>
      );
    }
    if (col.type === 'relation') {
      const options = relationOptionsByCol[col.key] ?? [];
      return (
        <div key={col.key} className="gr-cell gr-cell--new" style={{ width: w(col), minWidth: w(col) }}>
          <select className="gr-select gr-select--new" value={value} onChange={(e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [col.key]: v })); }}>
            <option value="">—</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      );
    }
    return (
      <div key={col.key} className="gr-cell gr-cell--new" style={{ width: w(col), minWidth: w(col) }}>
        <input
          className="gr-new-input"
          value={value}
          placeholder={col.label}
          onChange={(e) => { const v = e.currentTarget.value; setDraft((d) => ({ ...d, [col.key]: v })); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitNewRow();
            }
          }}
        />
      </div>
    );
  });

  return (
    <div className="gr">
      {visibleColumns.some((c) => c.type === 'relation')
        ? visibleColumns
            .filter((c) => c.type === 'relation' && c.list)
            .map((c) => <RelationList key={c.key} column={c} onLabels={handleLabels} />)
        : null}

      <Card title={doc.schema.title}>
        <div className="gr-toolbar">
          <div className="gr-tabs" role="tablist">
            <Button pressed={selectedView === null} onClick={() => selectView(null)}>
              ALL
            </Button>
            {doc.schema.views.map((v) => (
              <Button key={v.name} pressed={selectedView === v.name} onClick={() => selectView(v.name)}>
                {v.name}
              </Button>
            ))}
            <Button onClick={() => setSaveView(true)}>SAVE VIEW</Button>
            <Button variant="primary" onClick={addBlankRow}>
              + ADD ROW
            </Button>
          </div>
          <div className="gr-controls">
            <KeySelect
              value={controls.sortCol}
              options={[{ value: '', label: 'SORT: —' }, ...visibleColumns.map((c) => ({ value: c.key, label: `SORT: ${c.label}` }))]}
              onChange={(v) => {
                setControls((p) => ({ ...p, sortCol: v }));
                setSelectedView(null);
              }}
            />
            {controls.sortCol ? (
              <Select value={controls.sortDir} options={['asc', 'desc']} onChange={(v) => setControls((p) => ({ ...p, sortDir: v as SortDir }))} />
            ) : null}
            <KeySelect
              value={controls.filterCol}
              options={[{ value: '', label: 'FILTER: —' }, ...visibleColumns.map((c) => ({ value: c.key, label: `FILTER: ${c.label}` }))]}
              onChange={(v) => {
                setControls((p) => ({ ...p, filterCol: v }));
                setSelectedView(null);
              }}
            />
            {controls.filterCol ? (
              <Select value={controls.filterOp} options={[...FILTER_OPS]} onChange={(v) => setControls((p) => ({ ...p, filterOp: v as FilterOp }))} />
            ) : null}
            {controls.filterCol ? (
              <TextInput label="" placeholder="value (e.g. today+3)" value={controls.filterVal} onChange={(e) => { const v = e.currentTarget.value; setControls((p) => ({ ...p, filterVal: v })); }} />
            ) : null}
            <KeySelect
              value={controls.groupCol}
              options={[{ value: '', label: 'GROUP: —' }, ...visibleColumns.map((c) => ({ value: c.key, label: `GROUP: ${c.label}` }))]}
              onChange={(v) => {
                setControls((p) => ({ ...p, groupCol: v }));
                setSelectedView(null);
              }}
            />
            <label className="gr-file">
              IMPORT CSV
              <input type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (!file) return;
                file.text().then(importCsv).catch(() => undefined);
                e.currentTarget.value = '';
              }} />
            </label>
            <Button onClick={exportCsv}>EXPORT CSV</Button>
          </div>
        </div>

        <div className="gr-scrollwrap">
          <div className="gr-scroll" ref={scrollRef} tabIndex={0} onKeyDown={onKeyDown} onMouseUp={() => (draggingRef.current = false)}>
            <div className="gr-inner" style={{ width: totalWidth, minWidth: '100%' }}>
              <div className="gr-row gr-row--head">{headerCells}</div>
              <div className="gr-body" style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
                {virtualizer.getVirtualItems().map((vi) => {
                  const item = items[vi.index];
                  if (!item) return null;
                  const style: CSSProperties = {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: vi.size,
                    transform: `translateY(${vi.start}px)`,
                  };
                  if (item.kind === 'group') {
                    return (
                      <div key={vi.key} className="gr-row gr-row--group" style={style}>
                        <div className="gr-group" style={{ width: totalWidth }}>
                          {item.label && item.label !== '' ? item.label : '—'}
                        </div>
                      </div>
                    );
                  }
                  const row = item.row as Row;
                  return (
                    <div key={vi.key} className="gr-row" style={style}>
                      {visibleColumns.map((col) => renderCell(row, col))}
                    </div>
                  );
                })}
              </div>
              {hasTotals ? (
                <div className="gr-row gr-row--foot">
                  {visibleColumns.map((col) => (
                    <div
                      key={col.key}
                      className="gr-cell gr-cell--foot"
                      style={{ width: w(col), minWidth: w(col) }}
                    >
                      {computeTotal(rows, col)}
                    </div>
                  ))}
                </div>
              ) : null}
              <div className="gr-row gr-row--new" ref={newRowRef}>{newRowCells}</div>
            </div>
          </div>
          <ScrollBar target={scrollRef} orientation="horizontal" />
          <ScrollBar target={scrollRef} orientation="vertical" />
        </div>
        {overflowing ? <p className="gr-hint">{visibleColumns.length} COLUMNS · SWIPE SIDEWAYS FOR MORE →</p> : null}

      </Card>

      {menuCol ? (
        <ColumnMenu
          column={menuCol}
          onClose={() => setMenuCol(null)}
          onHide={() => {
            void updateSchema(path, (d) => {
              const col = d.schema.columns.find((c) => c.key === menuCol.key);
              if (col) col.hidden = true;
            }).catch(() => undefined);
            setMenuCol(null);
          }}
          onApply={(updates) => {
            void updateSchema(path, (d) => {
              const col = d.schema.columns.find((c) => c.key === menuCol.key);
              if (!col) return;
              if (updates.label !== undefined) col.label = updates.label;
              if (updates.type !== undefined) col.type = updates.type;
              if (updates.width !== undefined) col.width = updates.width;
              if (updates.total !== undefined) col.total = updates.total;
            }).catch(() => undefined);
            setMenuCol(null);
          }}
        />
      ) : null}

      <Modal open={saveView} title="SAVE VIEW" onClose={() => setSaveView(false)}>
        <div className="gr-menu">
          <TextInput label="VIEW NAME" value={viewName} onChange={(e) => setViewName(e.currentTarget.value)} />
          <p className="gr-hint">
            Filter: {filterStr || 'none'} · Sort: {sortStr || 'none'} · Group: {controls.groupCol || 'none'}
          </p>
          <div className="gr-menu__actions">
            <Button onClick={() => setSaveView(false)}>CANCEL</Button>
            <Button variant="primary" onClick={saveCurrentView}>
              SAVE
            </Button>
          </div>
        </div>
      </Modal>

      <Sheet open={rowAction !== null} title="ROW ACTIONS" onClose={() => setRowAction(null)} side="bottom">
        {rowAction ? (
          <div className="gr-rowmenu">
            <Button
              onClick={() => {
                void addRow(path, { ...rowAction })
                  .then(() => setRowAction(null))
                  .catch(() => undefined);
              }}
            >
              DUPLICATE
            </Button>
            <Button
              onClick={() => {
                void deleteRows(path, [rowAction.id])
                  .then(({ removed }) => setUndo({ removed }))
                  .catch(() => undefined);
                setRowAction(null);
              }}
            >
              DELETE
            </Button>
            {onOpenRow ? (
              <Button
                onClick={() => {
                  onOpenRow(rowAction);
                  setRowAction(null);
                }}
              >
                OPEN DETAILS
              </Button>
            ) : null}
          </div>
        ) : null}
      </Sheet>

      {conflictAt && conflicts.has(`${conflictAt.rowId}\u0000${conflictAt.colKey}`) ? (
        <Toast
          message={`Changed on another device. Yours was: "${conflicts.get(`${conflictAt.rowId}\u0000${conflictAt.colKey}`) || '(empty)'}"`}
          actionLabel="Keep mine"
          onAction={() => {
            void resolveCellConflict(path, conflictAt.rowId, conflictAt.colKey, 'mine').catch(() => undefined);
            setConflictAt(null);
          }}
          onClose={() => {
            void resolveCellConflict(path, conflictAt.rowId, conflictAt.colKey, 'theirs').catch(() => undefined);
            setConflictAt(null);
          }}
        />
      ) : null}

      {undo ? (
        <Toast
          message={`${undo.removed.length} row(s) deleted`}
          actionLabel="Undo"
          onAction={() => {
            void restoreRows(path, undo.removed).catch(() => undefined);
            setUndo(null);
          }}
          onClose={() => setUndo(null)}
        />
      ) : null}
    </div>
  );
}
