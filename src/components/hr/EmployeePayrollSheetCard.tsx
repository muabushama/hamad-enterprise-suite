import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { currentPeriodKey } from "@/lib/payrollStorage";
import type { PayrollStoredRow } from "@/lib/payrollStorage";
import {
  loadSalaryColumnLabels,
  salaryColumnLabel,
  SALARY_COMPUTED_FIELDS,
  SALARY_EDITABLE_FIELDS,
} from "@/lib/payrollColumnLabels";
import { isPayrollComputedKey, payrollPatchFromCell } from "@/lib/payrollSheetLayout";
import { loadEmployeePayrollRow, patchPayrollEmployeeRow } from "@/lib/payrollEmployeeSync";

const ALL_FIELDS = [...SALARY_EDITABLE_FIELDS, ...SALARY_COMPUTED_FIELDS] as const;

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
  const [row, setRow] = useState<PayrollStoredRow | undefined>(() => loadEmployeePayrollRow(employeeId, periodKey));
  const [labels, setLabels] = useState(loadSalaryColumnLabels);

  useEffect(() => {
    const refresh = () => {
      const el = document.activeElement;
      if (el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "TEXTAREA")) return;
      setRow(loadEmployeePayrollRow(employeeId, periodKey));
      setLabels(loadSalaryColumnLabels());
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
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

  const patch = (field: keyof PayrollStoredRow, value: string) => {
    if (!canEdit || !row) return;
    const nextPatch = payrollPatchFromCell(row, {
      key: String(field),
      label: String(field),
      computed: isPayrollComputedKey(String(field)),
    }, value);
    if (!nextPatch) return;
    const next = patchPayrollEmployeeRow(employeeId, nextPatch, periodKey);
    if (next) setRow(next);
    onLinkedChange?.();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">صف كشف المرتبات — {monthLabel}</CardTitle>
        <Link to="/hr/payroll" className="text-xs text-primary hover:underline">
          فتح الكشف
        </Link>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {ALL_FIELDS.map((field) => {
          const value = String((row[field as keyof PayrollStoredRow] as string | undefined) ?? "");
          return (
            <div key={field}>
              <Label className="text-xs">{salaryColumnLabel(field, labels)}</Label>
              <SheetFieldInput
                value={value}
                readOnly={!canEdit}
                onCommit={(v) => {
                  if (canEdit) patch(field as keyof PayrollStoredRow, v);
                }}
              />
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
