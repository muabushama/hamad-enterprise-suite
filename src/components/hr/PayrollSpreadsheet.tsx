import { useEffect, useMemo, useRef, useState } from "react";
import jspreadsheetFactory from "jspreadsheet-ce";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jsuites/dist/jsuites.css";
import "@/components/hr/payrollSpreadsheet.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DeleteConfirmDialog } from "@/components/DeleteConfirmDialog";
import { toast } from "sonner";
import {
  clearPayrollSheet,
  loadPayrollSheetRemoved,
  markPayrollRowsRemoved,
  restorePayrollSheetRows,
  type PayrollStoredRow,
} from "@/lib/payrollStorage";
import {
  appendFormulaAddress,
  appendFormulaOperator,
  appendFormulaToken,
  excelColumnLetter,
  excelRangeRef,
  formulaForApplyScope,
  formulaReferencesCoords,
  hideOrRemovePayrollColumn,
  isCellFormula,
  isValidExcelFormula,
  repairStuckCellRefs,
  isPayrollCoreKey,
  isPayrollTextKey,
  loadPayrollSheetLayout,
  newCustomColumnKey,
  payrollCellValue,
  payrollPatchFromCell,
  PAYROLL_FORMULA_FUNCTIONS,
  renamePayrollSheetColumn,
  savePayrollSheetLayout,
  statutoryFormulaFor,
  unhidePayrollSheetColumns,
  visiblePayrollSheetColumns,
  defaultPayrollSheetColumns,
  type FormulaApplyScope,
  type FormulaOperator,
  type PayrollSheetColumn,
} from "@/lib/payrollSheetLayout";
import {
  downloadPayrollXlsx,
  mergeImportedPayrollSheet,
  parsePayrollXlsx,
  createBlankPayrollRow,
  type PayrollImportMode,
} from "@/lib/payrollSheetIo";

const jspreadsheet = (jspreadsheetFactory as { default?: typeof jspreadsheetFactory }).default ?? jspreadsheetFactory;

type JssColumn = { name?: string; title?: string; type?: string };
type JssInstance = {
  destroy: () => void;
  ignoreEvents?: boolean;
  options: { columns?: JssColumn[]; data?: unknown[] };
  getValueFromCoords: (x: number, y: number, processed?: boolean) => string | number | boolean | null;
  setValueFromCoords: (x: number, y: number, value: string, force?: boolean) => void;
  setHeader: (column: number, newValue?: string) => void;
  setData?: (data: string[][]) => void;
};

function asInstance(created: unknown): JssInstance {
  const value = created as JssInstance | JssInstance[];
  return Array.isArray(value) ? value[0] : value;
}

const AR_TEXT = {
  about: "حول",
  copy: "نسخ",
  paste: "لصق",
  renameThisColumn: "إعادة تسمية هذا العمود",
  columnName: "اسم العمود",
  insertANewColumnBefore: "إدراج عمود قبل",
  insertANewColumnAfter: "إدراج عمود بعد",
  deleteSelectedColumns: "حذف الأعمدة المحددة",
  areYouSureToDeleteTheSelectedColumns: "حذف الأعمدة المحددة؟ أعمدة النظام تُخفى ولا تُحذف.",
  insertANewRowBefore: "إدراج صف قبل",
  insertANewRowAfter: "إدراج صف بعد",
  deleteSelectedRows: "حذف الصفوف المحددة",
  orderAscending: "ترتيب تصاعدي",
  orderDescending: "ترتيب تنازلي",
};

const FORMULA_OPS: { op: FormulaOperator; label: string; title: string }[] = [
  { op: "+", label: "+", title: "جمع" },
  { op: "-", label: "−", title: "طرح" },
  { op: "*", label: "×", title: "ضرب" },
  { op: "/", label: "÷", title: "قسمة" },
  { op: "%", label: "%", title: "في المية" },
];

const FORMULA_TOKENS: { token: string; label: string; title: string }[] = [
  { token: "(", label: "(", title: "فتح قوس" },
  { token: ")", label: ")", title: "غلق قوس" },
  { token: ":", label: ":", title: "نطاق من خلية لخلية" },
  { token: ",", label: ",", title: "فاصل بين المعاملات" },
];

export function PayrollSpreadsheet({
  rows,
  onPatch,
  onReplaceRows,
  canEdit,
  selectedId,
  onSelect,
  monthLabel,
  year,
  periodKey,
  onSheetReset,
}: {
  rows: PayrollStoredRow[];
  onPatch: (id: string, patch: Partial<PayrollStoredRow>) => void;
  onReplaceRows?: (rows: PayrollStoredRow[]) => void;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  monthLabel: string;
  year: number;
  periodKey?: string;
  onSheetReset?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<JssInstance | null>(null);
  const applyingRef = useRef(false);
  const rowsRef = useRef(rows);
  const columnsRef = useRef<PayrollSheetColumn[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const importModeRef = useRef<PayrollImportMode>("merge");
  const fxRef = useRef<HTMLInputElement | null>(null);
  const selRef = useRef({ x: 0, y: 0 });
  const lastGridIdsRef = useRef("");
  const [layout, setLayout] = useState<PayrollSheetColumn[]>(loadPayrollSheetLayout);
  const [cellAddr, setCellAddr] = useState("A1");
  const [formulaDraft, setFormulaDraft] = useState("");
  const [headerDraft, setHeaderDraft] = useState("");
  const formulaDraftRef = useRef("");
  const pointModeRef = useRef(false);
  const clickPickRef = useRef(false);
  const targetRef = useRef({ x: 0, y: 0 });
  const [pointMode, setPointMode] = useState(false);
  const [targetAddr, setTargetAddr] = useState("A1");
  const [clearAsk, setClearAsk] = useState(false);
  const visible = useMemo(() => visiblePayrollSheetColumns(layout), [layout]);
  const idsKey = rows.map((r) => r.id).join("|");
  const onReplaceRowsRef = useRef(onReplaceRows);
  rowsRef.current = rows;
  columnsRef.current = visible;
  onReplaceRowsRef.current = onReplaceRows;

  const persistLayout = (next: PayrollSheetColumn[]) => {
    savePayrollSheetLayout(next);
    setLayout(next);
  };

  const markTargetCell = (x: number, y: number, on = true) => {
    const root = hostRef.current;
    if (!root) return;
    root.querySelectorAll(".formula-target-cell").forEach((el) => el.classList.remove("formula-target-cell"));
    if (!on) return;
    const td = root.querySelector(`.jexcel tbody tr:nth-child(${y + 1}) td:nth-child(${x + 2})`);
    td?.classList.add("formula-target-cell");
  };

  /** وضع الإشارة زي إكسل: أول ما المعادلة تبدأ بـ = تبقى الخلايا اللي تدوس عليها مراجع */
  const enterPointMode = () => {
    if (pointModeRef.current) return;
    const { x, y } = selRef.current;
    targetRef.current = { x, y };
    setTargetAddr(`${excelColumnLetter(x)}${y + 1}`);
    pointModeRef.current = true;
    setPointMode(true);
    markTargetCell(x, y, true);
  };

  const exitPointMode = () => {
    pointModeRef.current = false;
    setPointMode(false);
    markTargetCell(0, 0, false);
  };

  const setDraft = (next: string) => {
    formulaDraftRef.current = next;
    setFormulaDraft(next);
    if (next.trim().startsWith("=")) enterPointMode();
  };

  const syncFormulaBar = (x: number, y: number, pickRef: string | null = null) => {
    selRef.current = { x, y };
    const col = columnsRef.current[x];
    const instance = instanceRef.current;
    setCellAddr(`${excelColumnLetter(x)}${y + 1}`);
    setHeaderDraft(col?.label || "");
    const row = rowsRef.current[y];
    if (row) onSelect(row.id);
    if (pointModeRef.current) {
      if (pickRef) {
        const next = appendFormulaAddress(formulaDraftRef.current, pickRef);
        formulaDraftRef.current = next;
        setFormulaDraft(next);
        fxRef.current?.focus();
      }
      return;
    }
    const raw = instance ? String(instance.getValueFromCoords(x, y, false) ?? "") : "";
    const computedFormula = col?.computed ? statutoryFormulaFor(col.key, columnsRef.current, y + 1) : null;
    const shown = isCellFormula(raw) ? raw : computedFormula || raw;
    formulaDraftRef.current = shown;
    setFormulaDraft(shown);
  };

  const gridData = () =>
    rows.map((row, y) => visible.map((col) => payrollCellValue(row, col, visible, y)));

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = "";
    applyingRef.current = true;
    const columns = visible.map((col) => ({
      type: "text" as const,
      name: col.key,
      title: col.label,
      readOnly: !canEdit,
      width: col.key === "name" ? 140 : col.key === "jobTitle" ? 110 : 88,
      align: isPayrollTextKey(col.key) ? ("right" as const) : ("left" as const),
    }));
    const created = jspreadsheet(el, {
      data: gridData(),
      columns,
      allowInsertRow: false,
      allowManualInsertRow: false,
      allowDeleteRow: false,
      allowInsertColumn: canEdit,
      allowManualInsertColumn: canEdit,
      allowDeleteColumn: canEdit,
      allowRenameColumn: canEdit,
      columnDrag: canEdit,
      columnSorting: true,
      rowDrag: false,
      editable: canEdit,
      parseFormulas: true,
      selectionCopy: canEdit,
      autoIncrement: false,
      tableOverflow: true,
      tableHeight: "64vh",
      tableWidth: "100%",
      defaultColAlign: "left",
      text: AR_TEXT,
      contextMenu: (_instance, colIndex, rowIndex, event) => {
        event?.preventDefault();
        const items: { title: string; onclick?: () => void }[] = [];
        if (canEdit) {
          if (colIndex != null) {
            const x = Number(colIndex);
            items.push({
              title: "إعادة تسمية العمود",
              onclick: () => {
                const current = columnsRef.current[x]?.label || "";
                const next = window.prompt("اسم العمود", String(current));
                if (next == null) return;
                applyRename(x, next);
              },
            });
            items.push({
              title: "عمود معادلة بعد هذا",
              onclick: () => addFormulaColumn(x),
            });
          }
          items.push({
            title: "صف جديد بعد هذا",
            onclick: () => addPayrollRow(Number(rowIndex)),
          });
          items.push({
            title: "صف جديد في الآخر",
            onclick: () => addPayrollRow(),
          });
          items.push({
            title: "حذف هذا الصف",
            onclick: () => removePayrollRow(Number(rowIndex)),
          });
        }
        return items;
      },
      onbeforeinsertrow: () => false,
      onbeforedeleterow: () => false,
      onselection: (_el, x1, y1, x2, y2) => {
        const fromClick = clickPickRef.current;
        clickPickRef.current = false;
        const ax = Number(x1) || 0;
        const ay = Number(y1) || 0;
        const bx = Number(x2 ?? x1) || 0;
        const by = Number(y2 ?? y1) || 0;
        const pick = fromClick && pointModeRef.current ? excelRangeRef({ x: ax, y: ay }, { x: bx, y: by }) : null;
        syncFormulaBar(ax, ay, pick);
      },
      oneditionstart: () => {
        if (pointModeRef.current) return false;
        return undefined;
      },
      onafterchanges: (_el, changes) => {
        if (applyingRef.current || !canEdit) return;
        const grouped = new Map<number, Partial<PayrollStoredRow>>();
        for (const change of changes || []) {
          const x = Number(change.x);
          const y = Number(change.y);
          if (!Number.isFinite(x) || x < 0) continue;
          const col = columnsRef.current[x];
          if (!col) continue;
          const row = rowsRef.current[y];
          if (!row) continue;
          const entered = String(change.newValue ?? "");
          const patch = payrollPatchFromCell(row, col, entered);
          if (!patch) continue;
          const prev = grouped.get(y) || {};
          grouped.set(y, {
            ...prev,
            ...patch,
            extra: { ...(row.extra || {}), ...(prev.extra || {}), ...(patch.extra || {}) },
          });
        }
        grouped.forEach((patch, y) => {
          const row = rowsRef.current[y];
          if (row) onPatch(row.id, patch);
        });
        syncFormulaBar(selRef.current.x, selRef.current.y);
      },
      onchangeheader: (_el, colIndex, _old, title) => {
        const idx = Number(colIndex);
        if (idx < 0) return;
        const col = columnsRef.current[idx];
        if (!col) return;
        persistLayout(renamePayrollSheetColumn(loadPayrollSheetLayout(), col.key, String(title || col.label)));
        if (selRef.current.x === idx) setHeaderDraft(String(title || col.label));
      },
      onbeforedeletecolumn: (_el, colIndex, numOfColumns) => {
        const start = Number(colIndex);
        const keys = [];
        for (let i = 0; i < numOfColumns; i += 1) keys.push(columnsRef.current[start + i]?.key);
        if (keys.some((k) => !k || isPayrollCoreKey(k))) {
          let next = loadPayrollSheetLayout();
          for (const key of keys) {
            if (key && isPayrollCoreKey(key)) next = hideOrRemovePayrollColumn(next, key);
          }
          persistLayout(next);
          toast.message("أعمدة النظام لا تُحذف — تم إخفاؤها. يمكن إظهارها من الزر أعلى الشيت.");
          return false;
        }
        return true;
      },
      ondeletecolumn: () => {
        const instance = instanceRef.current;
        if (!instance) return;
        const names = (instance.options.columns || []).map((c) => String(c.name || "")).filter(Boolean);
        const prev = loadPayrollSheetLayout();
        const hidden = prev.filter((c) => c.hidden);
        const visibleNext = names.map((key) => {
          const found = prev.find((c) => c.key === key);
          return found || { key, label: key, custom: !isPayrollCoreKey(key) };
        });
        persistLayout([...visibleNext, ...hidden]);
      },
      oninsertcolumn: () => {
        const instance = instanceRef.current;
        if (!instance || !canEdit) return;
        const cols = instance.options.columns || [];
        const prev = loadPayrollSheetLayout();
        const nextVisible: PayrollSheetColumn[] = [];
        for (let i = 0; i < cols.length; i += 1) {
          const col = cols[i];
          let key = String(col.name || "");
          if (!key || prev.every((c) => c.key !== key)) {
            key = newCustomColumnKey();
            col.name = key;
            col.title = col.title || "عمود مخصص";
            col.type = "text";
          }
          const found = prev.find((c) => c.key === key);
          nextVisible.push(
            found
              ? { ...found, label: String(col.title || found.label), hidden: false }
              : { key, label: String(col.title || "عمود مخصص"), custom: true },
          );
        }
        persistLayout([...nextVisible, ...prev.filter((c) => c.hidden)]);
      },
      onmovecolumn: () => {
        const instance = instanceRef.current;
        if (!instance) return;
        const names = (instance.options.columns || []).map((c) => String(c.name || "")).filter(Boolean);
        const prev = loadPayrollSheetLayout();
        const visibleNext = names.map((key) => prev.find((c) => c.key === key)).filter(Boolean) as PayrollSheetColumn[];
        persistLayout([...visibleNext, ...prev.filter((c) => c.hidden || !names.includes(c.key))]);
      },
    });
    instanceRef.current = asInstance(created);
    lastGridIdsRef.current = idsKey;
    applyingRef.current = false;
    const onPointerDown = () => {
      clickPickRef.current = true;
    };
    el.addEventListener("pointerdown", onPointerDown);
    if (visible[0]) {
      setHeaderDraft(visible[0].label);
      setCellAddr("A1");
    }
    return () => {
      el.removeEventListener("pointerdown", onPointerDown);
      applyingRef.current = true;
      try {
        const instance = instanceRef.current;
        if (instance?.ignoreEvents !== undefined) instance.ignoreEvents = true;
        instance?.destroy();
      } catch {
        /* ignore */
      }
      instanceRef.current = null;
      el.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, visible.map((c) => c.key).join("|")]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.startsWith("Arrow")) clickPickRef.current = false;
      if (!canEdit) return;
      const inGrid = hostRef.current?.contains(event.target as Node);
      if (!inGrid) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === "d" || key === "r")) {
        event.preventDefault();
        fillFromSelected(key === "d" ? "column" : "row");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit]);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance || applyingRef.current) return;
    applyingRef.current = true;
    try {
      if (instance.ignoreEvents !== undefined) instance.ignoreEvents = true;
      const data = gridData();
      if (idsKey !== lastGridIdsRef.current && typeof instance.setData === "function") {
        instance.setData(data);
      } else {
        rows.forEach((row, y) => {
          visible.forEach((col, x) => {
            if (col.custom || col.computed) return;
            const next = payrollCellValue(row, col, visible, y);
            const current = String(instance.getValueFromCoords(x, y, false) ?? "");
            if (isCellFormula(current)) return;
            if (current !== next) instance.setValueFromCoords(x, y, next, true);
          });
        });
      }
    } catch {
      /* grid may be mid-destroy */
    }
    lastGridIdsRef.current = idsKey;
    if (instance.ignoreEvents !== undefined) instance.ignoreEvents = false;
    applyingRef.current = false;
  }, [rows, visible, idsKey]);

  const applyRename = (x: number, title: string) => {
    const col = columnsRef.current[x];
    if (!col || !canEdit) return;
    const nextLabel = title.trim() || col.label;
    instanceRef.current?.setHeader(x, nextLabel);
    persistLayout(renamePayrollSheetColumn(loadPayrollSheetLayout(), col.key, nextLabel));
    setHeaderDraft(nextLabel);
    toast.success("تم تغيير عنوان العمود");
  };

  const writeFormula = (scope: FormulaApplyScope, rawFormula: string, origin: { x: number; y: number }) => {
    const baseFormula = repairStuckCellRefs(rawFormula.trim());
    if (!isValidExcelFormula(baseFormula)) {
      toast.error("المعادلة ناقصة. مثال صحيح: =E2+F2 أو =SUM(E2:H2)");
      return false;
    }
    const current = rowsRef.current;
    const cols = columnsRef.current;
    const instance = instanceRef.current;
    applyingRef.current = true;
    try {
      if (instance?.ignoreEvents !== undefined) instance.ignoreEvents = true;
      if (scope === "cell") {
        const col = cols[origin.x];
        const row = current[origin.y];
        if (!col || !row) return false;
        if (formulaReferencesCoords(baseFormula, origin.x, origin.y)) {
          toast.error("المعادلة بتشير لنفس الخلية. اختَر خلايا تانية غير خلية النتيجة");
          return false;
        }
        instance?.setValueFromCoords(origin.x, origin.y, baseFormula, true);
        const patch = payrollPatchFromCell(row, col, baseFormula);
        if (patch) onPatch(row.id, patch);
        toast.success(`تم تطبيق المعادلة في ${excelColumnLetter(origin.x)}${origin.y + 1}`);
        return true;
      }
      if (scope === "column") {
        const col = cols[origin.x];
        if (!col) return false;
        const nextRows = current.map((row, index) => {
          const excel = formulaForApplyScope(baseFormula, origin, { x: origin.x, y: index }, "column");
          if (formulaReferencesCoords(excel, origin.x, index)) return row;
          const patch = payrollPatchFromCell(row, col, excel);
          instance?.setValueFromCoords(origin.x, index, excel, true);
          if (!patch) return row;
          return { ...row, ...patch, extra: { ...(row.extra || {}), ...(patch.extra || {}) } };
        });
        const replace = onReplaceRowsRef.current;
        if (replace) replace(nextRows);
        else nextRows.forEach((row) => onPatch(row.id, row));
        toast.success("تم تعبئة المعادلة على العمود");
        return true;
      }
      const row = current[origin.y];
      if (!row) return false;
      let extra = { ...(row.extra || {}) };
      let merged: Partial<PayrollStoredRow> = { extra };
      cols.forEach((col, x) => {
        if (isPayrollTextKey(col.key)) return;
        const excel = formulaForApplyScope(baseFormula, origin, { x, y: origin.y }, "row");
        if (formulaReferencesCoords(excel, x, origin.y)) return;
        const patch = payrollPatchFromCell({ ...row, extra }, col, excel);
        instance?.setValueFromCoords(x, origin.y, excel, true);
        if (!patch) return;
        extra = { ...extra, ...(patch.extra || {}) };
        merged = { ...merged, ...patch, extra };
      });
      onPatch(row.id, merged);
      toast.success("تم تعبئة المعادلة على الصف");
      return true;
    } finally {
      if (instance?.ignoreEvents !== undefined) instance.ignoreEvents = false;
      applyingRef.current = false;
    }
  };

  const applyFormula = (scope: FormulaApplyScope = "cell") => {
    if (!canEdit) return;
    const origin = pointModeRef.current ? targetRef.current : selRef.current;
    const draft = formulaDraftRef.current.trim() || formulaDraft.trim();
    const repaired = repairStuckCellRefs(draft);
    formulaDraftRef.current = repaired;
    setFormulaDraft(repaired);
    if (writeFormula(scope, repaired, origin)) exitPointMode();
  };

  /** تعبئة محتوى الخلية المحددة على العمود أو الصف — زي Ctrl+D و Ctrl+R في إكسل */
  const fillFromSelected = (scope: "column" | "row") => {
    if (!canEdit) return;
    const origin = selRef.current;
    const instance = instanceRef.current;
    const raw = instance ? String(instance.getValueFromCoords(origin.x, origin.y, false) ?? "") : "";
    if (!isCellFormula(raw)) {
      toast.error("اختَر خلية فيها معادلة الأول");
      return;
    }
    writeFormula(scope, raw, origin);
  };

  const pressOperator = (op: FormulaOperator) => {
    if (!canEdit) return;
    setDraft(appendFormulaOperator(formulaDraftRef.current, op));
    fxRef.current?.focus();
  };

  const pressToken = (token: string) => {
    if (!canEdit) return;
    setDraft(appendFormulaToken(formulaDraftRef.current, token));
    fxRef.current?.focus();
  };

  const addPayrollRow = (afterIndex?: number) => {
    if (!canEdit) return;
    const replace = onReplaceRowsRef.current;
    if (!replace) {
      toast.error("لا يمكن إضافة صف في هذا العرض");
      return;
    }
    const current = [...rowsRef.current];
    const after =
      typeof afterIndex === "number" && Number.isFinite(afterIndex) ? afterIndex : current.length - 1;
    const insertAt = Math.min(Math.max(after + 1, 0), current.length);
    const blank = createBlankPayrollRow(`موظف ${current.length + 1}`);
    current.splice(insertAt, 0, blank);
    replace(current);
    onSelect(blank.id);
    toast.success("تمت إضافة صف");
  };

  const removePayrollRow = (rowIndex: number) => {
    if (!canEdit) return;
    const replace = onReplaceRowsRef.current;
    const target = rowsRef.current[rowIndex];
    if (!target || !replace) return;
    if (periodKey) markPayrollRowsRemoved(periodKey, [target.id]);
    replace(rowsRef.current.filter((r) => r.id !== target.id));
    toast.success("تم حذف الصف من الشيت");
  };

  const clearWholeSheet = () => {
    if (!canEdit) return;
    const replace = onReplaceRowsRef.current;
    if (periodKey) clearPayrollSheet(periodKey);
    replace?.([]);
    onSheetReset?.();
    toast.success("تم حذف الشيت بالكامل. ارفع شيت جديد أو أضف صفوف");
  };

  const restoreEmployeeRows = () => {
    if (!canEdit || !periodKey) return;
    restorePayrollSheetRows(periodKey);
    onSheetReset?.();
    toast.success("تم استرجاع صفوف الموظفين");
  };

  const resetColumns = () => {
    if (!canEdit) return;
    persistLayout(defaultPayrollSheetColumns());
    toast.success("رجعت أعمدة الشيت للأصل");
  };

  const importFile = async (file: File, mode: PayrollImportMode) => {
    const buffer = await file.arrayBuffer();
    const aoa = parsePayrollXlsx(buffer);
    if (!aoa.length) {
      toast.error("الملف فاضي أو صيغته غير مدعومة");
      return;
    }
    if (mode === "replace" && periodKey) clearPayrollSheet(periodKey);
    const base = mode === "replace" ? [] : rowsRef.current;
    const merged = mergeImportedPayrollSheet(base, loadPayrollSheetLayout(), aoa, mode);
    persistLayout(merged.columns);
    if (onReplaceRows) onReplaceRows(merged.rows);
    else {
      for (const row of merged.rows) {
        if (!rowsRef.current.some((r) => r.id === row.id)) continue;
        onPatch(row.id, row);
      }
    }
    toast.success(
      mode === "replace"
        ? `تم رفع الشيت الجديد — ${merged.rows.length} صف`
        : "تم دمج الشيت المرفوع مع الصفوف الحالية",
    );
  };

  function addFormulaColumn(afterIndex?: number) {
    if (!canEdit) return;
    const current = loadPayrollSheetLayout();
    const visibleNow = visiblePayrollSheetColumns(current);
    const insertAt = typeof afterIndex === "number" ? afterIndex + 1 : visibleNow.length;
    const col: PayrollSheetColumn = {
      key: newCustomColumnKey(),
      label: `معادلة ${visibleNow.filter((c) => c.custom).length + 1}`,
      custom: true,
    };
    const nextVisible = [...visibleNow.slice(0, insertAt), col, ...visibleNow.slice(insertAt)];
    persistLayout([...nextVisible, ...current.filter((c) => c.hidden)]);
    toast.message("عمود جديد — اختَر أول خلية فيه واكتب = في شريط fx");
  }

  function addCustomColumn() {
    if (!canEdit) return;
    persistLayout([
      ...loadPayrollSheetLayout(),
      { key: newCustomColumnKey(), label: `عمود ${layout.filter((c) => c.custom).length + 1}`, custom: true },
    ]);
  }

  const hiddenCount = layout.filter((c) => c.hidden).length;
  const removedCount = periodKey ? loadPayrollSheetRemoved(periodKey).length : 0;
  const selectedCol = visible[selRef.current.x];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit ? (
          <>
            <Button size="sm" type="button" onClick={() => addPayrollRow()}>
              صف جديد
            </Button>
            <Button size="sm" variant="outline" type="button" onClick={() => addCustomColumn()}>
              عمود مخصص
            </Button>
            <Button size="sm" variant="outline" type="button" onClick={() => addFormulaColumn()}>
              عمود معادلة
            </Button>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => downloadPayrollXlsx(rows, layout, `payroll-${year}-${monthLabel}.xlsx`)}
            >
              تصدير Excel
            </Button>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => {
                importModeRef.current = "merge";
                fileRef.current?.click();
              }}
            >
              دمج شيت Excel
            </Button>
            <Button
              size="sm"
              type="button"
              onClick={() => {
                importModeRef.current = "replace";
                fileRef.current?.click();
              }}
            >
              رفع شيت بديل
            </Button>
            <Button size="sm" variant="destructive" type="button" onClick={() => setClearAsk(true)}>
              حذف الشيت كله
            </Button>
            {removedCount > 0 ? (
              <Button size="sm" variant="ghost" type="button" onClick={restoreEmployeeRows}>
                استرجاع صفوف الموظفين ({removedCount})
              </Button>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importFile(file, importModeRef.current);
                e.target.value = "";
              }}
            />
          </>
        ) : (
          <Button
            size="sm"
            variant="outline"
            type="button"
            onClick={() => downloadPayrollXlsx(rows, layout, `payroll-${year}-${monthLabel}.xlsx`)}
          >
            تصدير Excel
          </Button>
        )}
        {hiddenCount > 0 ? (
          <Button size="sm" variant="ghost" type="button" onClick={() => persistLayout(unhidePayrollSheetColumns(layout))}>
            إظهار الأعمدة المخفية ({hiddenCount})
          </Button>
        ) : null}
        {canEdit ? (
          <Button size="sm" variant="ghost" type="button" onClick={resetColumns}>
            إرجاع الأعمدة للأصل
          </Button>
        ) : null}
      </div>

      <div className="space-y-2 rounded-xl border bg-muted/30 p-2">
        <div className="grid gap-2 sm:grid-cols-[1fr_minmax(12rem,16rem)_auto]">
          <label className="flex min-w-0 items-center gap-2" dir="ltr">
            <span className="w-12 shrink-0 text-center font-mono text-xs font-bold text-primary">
              {pointMode ? targetAddr : cellAddr}
            </span>
            <span className="shrink-0 text-xs font-bold italic text-muted-foreground">fx</span>
            <Input
              ref={fxRef}
              className="h-8 font-mono text-xs"
              value={formulaDraft}
              readOnly={!canEdit}
              placeholder="=E2+F2  أو  =SUM(E2:H2)"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyFormula("cell");
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  exitPointMode();
                }
              }}
            />
          </label>
          <label className="flex min-w-0 items-center gap-2" dir="rtl">
            <span className="shrink-0 text-xs font-bold">عنوان العمود</span>
            <Input
              className="h-8 text-xs"
              value={headerDraft}
              readOnly={!canEdit}
              placeholder="اسم العمود"
              onChange={(e) => setHeaderDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyRename(selRef.current.x, headerDraft);
                }
              }}
              onBlur={() => {
                if (canEdit && headerDraft.trim() && headerDraft.trim() !== selectedCol?.label) {
                  applyRename(selRef.current.x, headerDraft);
                }
              }}
            />
          </label>
          {canEdit ? (
            <Button size="sm" type="button" className="h-8" onClick={() => applyFormula("cell")}>
              تطبيق
            </Button>
          ) : null}
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2" dir="rtl">
            <div className="flex items-center gap-1" dir="ltr">
              {FORMULA_OPS.map((item) => (
                <Button
                  key={item.op}
                  size="sm"
                  type="button"
                  variant="outline"
                  className="h-8 w-9 px-0 font-mono text-base"
                  title={item.title}
                  onClick={() => pressOperator(item.op)}
                >
                  {item.label}
                </Button>
              ))}
              {FORMULA_TOKENS.map((item) => (
                <Button
                  key={item.token}
                  size="sm"
                  type="button"
                  variant="outline"
                  className="h-8 w-9 px-0 font-mono text-base"
                  title={item.title}
                  onClick={() => pressToken(item.token)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1" dir="ltr">
              {PAYROLL_FORMULA_FUNCTIONS.map((fn) => (
                <Button
                  key={fn.name}
                  size="sm"
                  type="button"
                  variant="ghost"
                  className="h-8 px-2 font-mono text-xs"
                  title={fn.label}
                  onClick={() => pressToken(fn.template)}
                >
                  {fn.name}
                </Button>
              ))}
            </div>
            <span className="text-xs font-bold text-muted-foreground">تعبئة</span>
            <Button size="sm" variant="outline" className="h-8" type="button" onClick={() => applyFormula("column")}>
              كل العمود (Ctrl+D)
            </Button>
            <Button size="sm" variant="outline" className="h-8" type="button" onClick={() => applyFormula("row")}>
              كل الصف (Ctrl+R)
            </Button>
            {pointMode ? (
              <span className="font-mono text-xs font-bold text-primary">النتيجة في {targetAddr}</span>
            ) : null}
          </div>
        ) : null}
      </div>

      {canEdit ? (
        <p className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs leading-relaxed text-primary" dir="rtl">
          المعادلة زي إكسل بالحرف: اضغط خلية النتيجة، اكتب <span className="font-mono">=</span> في شريط fx أو جوّه الخلية،
          بعدين دوس على الخلايا أو اسحب على نطاق، واكتب العملية من الكيبورد أو من الأزرار، وبعدين Enter.
          الدوال شغالة: <span className="font-mono">SUM، AVERAGE، ROUND، MIN، MAX، IF</span>. للتعبئة على باقي الموظفين
          اضغط «كل العمود» أو Ctrl+D. Esc يلغي.
        </p>
      ) : null}

      <div
        ref={hostRef}
        className={`payroll-spreadsheet overflow-hidden rounded-xl border bg-card ${canEdit ? "can-edit" : ""}${pointMode ? " is-point-mode" : ""}`}
      />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        عناوين الأعمدة: عدّل صندوق «عنوان العمود»، أو اضغط مرتين على رأس العمود، أو كلك يمين ← إعادة تسمية.
        <br />
        الصفوف: «صف جديد» للإضافة، وكلك يمين ← «حذف هذا الصف» للحذف. «حذف الشيت كله» يفضّي الكشف عشان ترفع شيت بديل،
        و«استرجاع صفوف الموظفين» يرجّعهم.
        {selectedId ? " الصف المحدد مربوط ببيان الموظف أسفل الشيت." : ""}
      </p>

      <DeleteConfirmDialog
        open={clearAsk}
        onOpenChange={setClearAsk}
        title="حذف شيت المرتبات بالكامل"
        description={`سيتم إفراغ كشف ${monthLabel} ${year} من كل الصفوف حتى ترفع شيت بديل. بيانات الموظفين نفسها تبقى كما هي، ويمكن استرجاع صفوفهم بزر الاسترجاع.`}
        onConfirm={() => {
          clearWholeSheet();
          setClearAsk(false);
        }}
      />
    </div>
  );
}
