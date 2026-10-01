import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currentPeriodKey, ERP_PAYROLL_CHANGED_EVENT, subscribePayrollLive } from "@/lib/payrollStorage";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import {
  loadSalaryColumnLabels,
  salaryColumnLabel,
  SALARY_COMPUTED_FIELDS,
  SALARY_EDITABLE_FIELDS,
} from "@/lib/payrollColumnLabels";
import {
  isPayrollComputedKey,
  payrollCellDisplayValue,
  payrollPatchFromCell,
  visiblePayrollSheetColumns,
  type PayrollSheetColumn,
} from "@/lib/payrollSheetLayout";
import { patchPayrollEmployeeRow, payslipRowForEmployee } from "@/lib/payrollEmployeeSync";

const ALL_FIELDS = [...SALARY_EDITABLE_FIELDS, ...SALARY_COMPUTED_FIELDS] as const;
const CORE_FIELD_KEYS = new Set<string>(ALL_FIELDS);

function SheetFieldInput({
  value,
  readOnly,
  onCommit,
}: {
  value: string;
  readOnly?: boolean;
  onCommit: (v: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(value);
  }, [value]);

  return (
    <Input
      className="h-9 mt-1"
      readOnly={readOnly}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
        setDraft(value);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        onCommit(next);
      }}
      onBlur={() => {
        focusedRef.current = false;
        onCommit(draft);
      }}
    />
  );
}

function fieldColumn(field: string, labels: Record<string, string>): PayrollSheetColumn {
  return {
    key: field,
    label: salaryColumnLabel(field, labels),
    computed: isPayrollComputedKey(field),
  };
}

export function EmployeePayrollSheetCard({
  employeeId,
  canEdit,
  onLinkedChange,
}: {
  employeeId: string;
  canEdit: boolean;
  onLinkedChange?: () => void;
}) {
  const periodKey = currentPeriodKey();
  const cardRef = useRef<HTMLDivElement>(null);
  const [row, setRow] = useState<PayrollStoredRow | undefined>(() => payslipRowForEmployee(employeeId, periodKey));
  const [labels, setLabels] = useState(loadSalaryColumnLabels);
  const [sheetCols, setSheetCols] = useState(visiblePayrollSheetColumns);

  const reload = () => {
    setRow(payslipRowForEmployee(employeeId, periodKey));
    setLabels(loadSalaryColumnLabels());
    setSheetCols(visiblePayrollSheetColumns());
  };

  useEffect(() => {
    reload();
    const refresh = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && cardRef.current?.contains(el) && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) {
        return;
      }
      reload();
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    window.addEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    document.addEventListener("visibilitychange", refresh);
    const unsubLive = subscribePayrollLive(refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      window.removeEventListener(ERP_PAYROLL_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
      document.removeEventListener("visibilitychange", refresh);
      unsubLive();
    };
  }, [employeeId, periodKey]);

  const monthLabel = useMemo(() => {
    const [y, m] = periodKey.split("-");
    return `${m}/${y}`;
  }, [periodKey]);

  if (!row) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">صف كشف المرتبات</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">لا يوجد صف لهذا الموظف في كشف الشهر الحالي.</p>
        </CardContent>
      </Card>
    );
  }

  const patch = (col: PayrollSheetColumn, value: string) => {
    if (!canEdit || !row) return;
    const nextPatch = payrollPatchFromCell(row, col, value);
    if (!nextPatch) return;
    const next = patchPayrollEmployeeRow(employeeId, nextPatch, periodKey);
    if (next) setRow(next);
    onLinkedChange?.();
  };

  return (
    <Card ref={cardRef}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">صف كشف المرتبات — {monthLabel}</CardTitle>
        <Link to="/hr/payroll" className="text-xs text-primary hover:underline">
          فتح الكشف
        </Link>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {ALL_FIELDS.map((field) => {
          const col = sheetCols.find((c) => c.key === field) || fieldColumn(field, labels);
          return (
            <div key={field}>
              <Label className="text-xs">{col.label || salaryColumnLabel(field, labels)}</Label>
              <SheetFieldInput
                value={payrollCellDisplayValue(row, col, sheetCols)}
                readOnly={!canEdit}
                onCommit={(v) => {
                  if (canEdit) patch(col, v);
                }}
              />
            </div>
          );
        })}
        {sheetCols
          .filter((col) => col.custom && !CORE_FIELD_KEYS.has(col.key))
          .map((col) => (
            <div key={col.key}>
              <Label className="text-xs">{col.label || col.key}</Label>
              <SheetFieldInput
                value={payrollCellDisplayValue(row, col, sheetCols)}
                readOnly={!canEdit}
                onCommit={(v) => {
                  if (canEdit) patch(col, v);
                }}
              />
            </div>
          ))}
      </CardContent>
    </Card>
  );
}
