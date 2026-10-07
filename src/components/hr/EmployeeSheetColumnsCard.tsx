import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  ERP_GOOGLE_PAYROLL_EVENT,
  loadGooglePayrollLive,
  loadLatestLinkedGoogleRun,
  type GoogleSheetColumnMeta,
} from "@/lib/googlePayrollStorage";
import { displaySheetCell, sheetCellValue } from "@/lib/googlePayrollSheet";
import { currentPeriodKey } from "@/lib/payrollStorage";

const REFRESH_EVENTS = [ERP_CLOUD_SYNC_EVENT, ERP_GOOGLE_PAYROLL_EVENT, "storage"];

/** عواميد الشيت اللي عنوانها أصفر — دي اللي الموظف يشوفها في حسابه */
export function employeeVisibleSheetColumns(columns: GoogleSheetColumnMeta[] = [], visibleKeys?: string[]) {
  const allowed = visibleKeys ? new Set(visibleKeys) : null;
  return columns.filter((col) => !col.identity && (allowed ? allowed.has(col.key) : col.isYellow));
}

export function EmployeeSheetColumnsCard({ employeeId, periodKey }: { employeeId: string; periodKey?: string }) {
  const key = periodKey || currentPeriodKey();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const refresh = () => setTick((t) => t + 1);
    REFRESH_EVENTS.forEach((name) => window.addEventListener(name, refresh));
    return () => REFRESH_EVENTS.forEach((name) => window.removeEventListener(name, refresh));
  }, []);

  const view = useMemo(() => {
    const run = loadLatestLinkedGoogleRun(key);
    if (!run) return null;
    const columns = employeeVisibleSheetColumns(run.sheetColumns, run.employeeVisibleKeys);
    if (columns.length === 0) return null;
    const row =
      run.rows.find((r) => r.employeeId === employeeId || r.id === employeeId) ||
      loadGooglePayrollLive(employeeId, run.periodKey);
    return { run, columns, row };
  }, [employeeId, key, tick]);

  if (!view) return null;
  const { run, columns, row } = view;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">من شيت المرتبات — {run.periodKey}</CardTitle>
      </CardHeader>
      <CardContent>
        {!row ? (
          <p className="text-sm text-muted-foreground">مفيش صف للموظف في شيت المرتبات للفترة دي.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {columns.map((col) => (
              <div key={col.key} className="rounded-xl border border-yellow-300/70 bg-yellow-50 p-2.5">
                <p className="text-[11px] font-bold text-muted-foreground">{col.header}</p>
                <p className="text-base font-extrabold tabular-nums">
                  {displaySheetCell(sheetCellValue(row, col.key), col.key) || "—"}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
