import { useEffect, useMemo, useRef, useState } from "react";
import jspreadsheetFactory from "jspreadsheet-ce";
import "jspreadsheet-ce/dist/jspreadsheet.css";
import "jsuites/dist/jsuites.css";
import "@/components/hr/payrollSpreadsheet.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import {
  excelColumnLetter,
  hideOrRemovePayrollColumn,
  isCellFormula,
  isPayrollCoreKey,
  isPayrollTextKey,
  loadPayrollSheetLayout,
  newCustomColumnKey,
  payrollCellValue,
  payrollPatchFromCell,
  renamePayrollSheetColumn,
  savePayrollSheetLayout,
  statutoryFormulaFor,
  unhidePayrollSheetColumns,
  visiblePayrollSheetColumns,
  type PayrollSheetColumn,
} from "@/lib/payrollSheetLayout";
import { downloadPayrollXlsx, mergeImportedPayrollSheet, parsePayrollXlsx, createBlankPayrollRow } from "@/lib/payrollSheetIo";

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

function isSheetAddedRow(id: string) {
  return id.startsWith("payrow_") || id.startsWith("imp-");
}

function appendFormulaCell(formula: string, addr: string) {
  const cur = formula.trim();
  if (!cur || cur === "=") return `=${addr}`;
  const base = cur.startsWith("=") ? cur : `=${cur}`;
  if (/[+\-*/(,]$/.test(base)) return `${base}${addr}`;
  return `${base}+${addr}`;
}

export function PayrollSpreadsheet({
  rows,
  onPatch,
  onReplaceRows,
  canEdit,
  selectedId,
  onSelect,
  monthLabel,
  year,
}: {
  rows: PayrollStoredRow[];
  onPatch: (id: string, patch: Partial<PayrollStoredRow>) => void;
  onReplaceRows?: (rows: PayrollStoredRow[]) => void;
  canEdit: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
  monthLabel: string;
  year: number;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<JssInstance | null>(null);
  const applyingRef = useRef(false);
  const rowsRef = useRef(rows);
  const columnsRef = useRef<PayrollSheetColumn[]>([]);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const selRef = useRef({ x: 0, y: 0 });
  const lastGridIdsRef = useRef("");
  const [layout, setLayout] = useState<PayrollSheetColumn[]>(loadPayrollSheetLayout);
  const [cellAddr, setCellAddr] = useState("A1");
  const [formulaDraft, setFormulaDraft] = useState("");
  const [headerDraft, setHeaderDraft] = useState("");
  const formulaDraftRef = useRef("");
  const pickingRef = useRef(false);
  const [picking, setPicking] = useState(false);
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

  const syncFormulaBar = (x: number, y: number, insertCell = false) => {
    selRef.current = { x, y };
    const col = columnsRef.current[x];
    const instance = instanceRef.current;
    const addr = `${excelColumnLetter(x)}${y + 1}`;
    setCellAddr(addr);
    setHeaderDraft(col?.label || "");
    if (insertCell && pickingRef.current) {
      setFormulaDraft((prev) => {
        const next = appendFormulaCell(prev, addr);
        formulaDraftRef.current = next;
        return next;
      });
      const row = rowsRef.current[y];
      if (row) onSelect(row.id);
      return;
    }
    if (pickingRef.current) {
      const row = rowsRef.current[y];
      if (row) onSelect(row.id);
      return;
    }
    const raw = instance ? String(instance.getValueFromCoords(x, y, false) ?? "") : "";
    const computedFormula = col?.computed ? statutoryFormulaFor(col.key, columnsRef.current, y + 1) : null;
    const shown = isCellFormula(raw) ? raw : computedFormula || raw;
    formulaDraftRef.current = shown;
    setFormulaDraft(shown);
    const row = rowsRef.current[y];
    if (row) onSelect(row.id);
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
      rowDrag: false,
      editable: canEdit,
      parseFormulas: true,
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
          const y = Number(rowIndex);
          const target = rowsRef.current[y];
          if (target && isSheetAddedRow(target.id)) {
            items.push({
              title: "حذف هذا الصف",
              onclick: () => removePayrollRow(y),
            });
          }
        }
        return items;
      },
      onbeforeinsertrow: () => false,
      onbeforedeleterow: () => false,
      onselection: (_el, x1, y1) => {
        syncFormulaBar(Number(x1) || 0, Number(y1) || 0, true);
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
    if (visible[0]) {
      setHeaderDraft(visible[0].label);
      setCellAddr("A1");
    }
    return () => {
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

  const applyFormula = () => {
    if (!canEdit) return;
    const { x, y } = selRef.current;
    const col = columnsRef.current[x];
    const row = rowsRef.current[y];
    if (!col || !row) return;
    applyingRef.current = false;
    instanceRef.current?.setValueFromCoords(x, y, formulaDraft, true);
    const patch = payrollPatchFromCell(row, col, formulaDraft);
    if (patch) onPatch(row.id, patch);
    pickingRef.current = false;
    setPicking(false);
  };

  const startFormulaPick = () => {
    if (!canEdit) return;
    pickingRef.current = true;
    setPicking(true);
    setFormulaDraft((prev) => {
      const next = prev.trim().startsWith("=") ? prev : prev.trim() ? `=${prev.trim()}` : "=";
      formulaDraftRef.current = next;
      return next;
    });
    toast.message("اضغط الخلايا لإدراجها في المعادلة، ثم Enter");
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
    if (!target) return;
    if (!isSheetAddedRow(target.id)) {
      toast.error("صف الموظف من ملف الموظفين — لا يُحذف من الشيت");
      return;
    }
    if (!replace) return;
    replace(rowsRef.current.filter((r) => r.id !== target.id));
    toast.success("تم حذف الصف");
  };

  const addFormulaColumn = (afterIndex?: number) => {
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
    toast.message("عمود معادلة جديد — اكتب في شريط fx مثل ‎=E2+F2");
  };

  const addCustomColumn = () => {
    if (!canEdit) return;
    persistLayout([
      ...loadPayrollSheetLayout(),
      { key: newCustomColumnKey(), label: `عمود ${layout.filter((c) => c.custom).length + 1}`, custom: true },
    ]);
  };

  const importFile = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const aoa = parsePayrollXlsx(buffer);
    const merged = mergeImportedPayrollSheet(rowsRef.current, loadPayrollSheetLayout(), aoa);
    persistLayout(merged.columns);
    if (onReplaceRows) onReplaceRows(merged.rows);
    else {
      for (const row of merged.rows) {
        const prev = rowsRef.current.find((r) => r.id === row.id);
        if (!prev) continue;
        onPatch(row.id, row);
      }
    }
    toast.success("تم استيراد الشيت ودمج القيم مع إعادة حساب البنود النظامية");
  };

  const hiddenCount = layout.filter((c) => c.hidden).length;
  const selectedCol = visible[selRef.current.x];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {canEdit ? (
          <>
            <Button size="sm" type="button" onClick={() => addPayrollRow()}>
              صف جديد
            </Button>
            <Button size="sm" variant="outline" type="button" onClick={addCustomColumn}>
              عمود مخصص
            </Button>
            <Button size="sm" variant="outline" type="button" onClick={() => addFormulaColumn()}>
              عمود معادلة
            </Button>
            <Button size="sm" variant={picking ? "default" : "outline"} type="button" onClick={startFormulaPick}>
              بناء معادلة بالنقر
            </Button>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => downloadPayrollXlsx(rows, layout, `payroll-${year}-${monthLabel}.xlsx`)}
            >
              تصدير Excel
            </Button>
            <Button size="sm" variant="outline" type="button" onClick={() => fileRef.current?.click()}>
              استيراد Excel
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importFile(file);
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
      </div>

      <div className="grid gap-2 rounded-xl border bg-muted/30 p-2 sm:grid-cols-[1fr_minmax(12rem,16rem)]">
        <label className="flex min-w-0 items-center gap-2" dir="ltr">
          <span className="w-10 shrink-0 text-center font-mono text-xs font-bold text-primary">{cellAddr}</span>
          <span className="shrink-0 text-xs font-bold italic text-muted-foreground">fx</span>
          <Input
            className="h-8 font-mono text-xs"
            value={formulaDraft}
            readOnly={!canEdit}
            placeholder="=D5+A3"
            onChange={(e) => {
              formulaDraftRef.current = e.target.value;
              setFormulaDraft(e.target.value);
              const on = e.target.value.trim().startsWith("=");
              pickingRef.current = on;
              setPicking(on);
            }}
            onFocus={() => {
              if (formulaDraftRef.current.trim().startsWith("=") || pickingRef.current) {
                pickingRef.current = true;
                setPicking(true);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyFormula();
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
      </div>

      <div
        ref={hostRef}
        className={`payroll-spreadsheet overflow-hidden rounded-xl border bg-card ${canEdit ? "can-edit" : ""}`}
      />
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        المعادلات: اضغط «بناء معادلة بالنقر» ثم اضغط الخلايا — أول خلية تكتب D5 والثانية A3 في شريط fx، ثم Enter.
        <br />
        عناوين الأعمدة: عدّل صندوق «عنوان العمود»، أو اضغط مرتين على رأس العمود، أو كلك يمين ← إعادة تسمية.
        <br />
        الصفوف: زر «صف جديد»، أو كلك يمين ← صف جديد بعد هذا. الصفوف المضافة تُحفظ مع الكشف؛ صفوف ملف الموظفين لا تُحذف من هنا.
        {selectedId ? " الصف المحدد مربوط ببيان الموظف أسفل الشيت." : ""}
      </p>
    </div>
  );
}
