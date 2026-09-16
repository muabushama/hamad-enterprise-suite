import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { cn } from "@/lib/utils";
import { KPI_AXIS_COLORS, KPI_AXIS_HINTS, KPI_AXIS_KEYS, KPI_AXIS_LABELS } from "@/lib/hrKpiSettings";
import type { EmployeeKpiResult, KpiAxisKey } from "@/lib/hrKpiEngine";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function KpiAxisBreakdown({ result, compact }: { result: EmployeeKpiResult; compact?: boolean }) {
  const [openKey, setOpenKey] = useState<KpiAxisKey | null>(null);
  const openAxis = openKey ? result.axes[openKey] : null;

  return (
    <>
      <div className={cn("grid gap-3", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4")}>
        {KPI_AXIS_KEYS.map((key) => {
          const axis = result.axes[key];
          const color = KPI_AXIS_COLORS[key];
          const missing = typeof axis.score !== "number";
          const cuts = (axis.events || []).filter((e) => e.kind === "cut").length;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setOpenKey(key)}
              className="rounded-xl border bg-card p-3 text-right transition hover:shadow-md hover:border-primary/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
                  <span className="text-sm font-bold text-zinc-950 dark:text-white">{KPI_AXIS_LABELS[key]}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-full bg-muted px-2 py-0.5 font-bold">وزن {axis.weight}%</span>
                  <span className="text-base font-extrabold tabular-nums" style={{ color: missing ? undefined : color }}>
                    {missing ? "—" : axis.score!.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}
                  </span>
                </div>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${missing ? 0 : axis.score}%`, backgroundColor: color }}
                />
              </div>

              <p className="mt-2 text-[11px] font-semibold text-zinc-800 dark:text-zinc-200">
                {missing
                  ? "لا توجد بيانات لهذا المحور في الفترة — اضغط للتفاصيل."
                  : `${KPI_AXIS_HINTS[key]} · اضغط لعرض ماذا حصل ومتى ولماذا.`}
              </p>
              {cuts > 0 && (
                <p className="mt-1 text-[11px] font-bold text-rose-600">{cuts} حركة خصم في الفترة</p>
              )}

              {!compact && (
                <div className="mt-2 space-y-1">
                  {axis.details.map((d) => (
                    <div key={d.label} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-zinc-800 dark:text-zinc-200">{d.label}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-bold">{d.value}</span>
                        {!!d.deducted && d.deducted > 0 && (
                          <span className="rounded bg-rose-500/10 px-1.5 py-px font-bold text-rose-600">
                            −{d.deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>

      <KpiAxisDetailDialog result={result} axisKey={openKey} onClose={() => setOpenKey(null)} />
    </>
  );
}

export function KpiAxisDetailDialog({
  result,
  axisKey,
  onClose,
}: {
  result: EmployeeKpiResult;
  axisKey: KpiAxisKey | null;
  onClose: () => void;
}) {
  const openAxis = axisKey ? result.axes[axisKey] : null;
  return (
      <Dialog open={!!axisKey} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="font-extrabold text-zinc-950 dark:text-white">
              {axisKey ? KPI_AXIS_LABELS[axisKey] : ""} — {result.employeeName}
            </DialogTitle>
          </DialogHeader>
          {openAxis && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
                <div>
                  <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">الدرجة</p>
                  <p className="text-2xl font-extrabold tabular-nums" style={{ color: KPI_AXIS_COLORS[openAxis.key] }}>
                    {openAxis.score != null ? openAxis.score.toLocaleString("ar-EG", { maximumFractionDigits: 1 }) : "—"}
                  </p>
                </div>
                <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">الوزن {openAxis.weight}%</p>
              </div>

              <div className="space-y-2">
                {(openAxis.events || []).length === 0 ? (
                  <p className="text-sm font-bold text-zinc-800">لا توجد حركات تفصيلية في هذه الفترة.</p>
                ) : (
                  (openAxis.events || []).map((ev, i) => (
                    <div
                      key={`${ev.date}-${ev.title}-${i}`}
                      className={cn(
                        "rounded-xl border p-3",
                        ev.kind === "cut" && "border-rose-500/40 bg-rose-500/5",
                        ev.kind === "plus" && "border-emerald-500/40 bg-emerald-500/5",
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-extrabold text-zinc-950 dark:text-white">{ev.title}</p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs font-bold text-zinc-700 dark:text-zinc-200">
                            <CalendarClock className="h-3.5 w-3.5" />
                            {ev.when}
                          </p>
                        </div>
                        {ev.impact != null && (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-xs font-extrabold tabular-nums",
                              ev.impact < 0 ? "bg-rose-500/15 text-rose-700" : "bg-emerald-500/15 text-emerald-700",
                            )}
                          >
                            {ev.impact > 0 ? "+" : ""}
                            {ev.impact.toLocaleString("ar-EG", { maximumFractionDigits: 2 })}
                            {openAxis.key === "attendance" || openAxis.key === "punctuality"
                                ? " من الإجمالي"
                                : " نقطة"}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-sm font-bold leading-relaxed text-zinc-900 dark:text-zinc-100">{ev.detail}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
  );
}
