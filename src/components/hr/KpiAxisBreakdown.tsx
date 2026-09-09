import { cn } from "@/lib/utils";
import { KPI_AXIS_COLORS, KPI_AXIS_HINTS, KPI_AXIS_KEYS, KPI_AXIS_LABELS } from "@/lib/hrKpiSettings";
import type { EmployeeKpiResult } from "@/lib/hrKpiEngine";

export function KpiAxisBreakdown({ result, compact }: { result: EmployeeKpiResult; compact?: boolean }) {
  return (
    <div className={cn("grid gap-3", compact ? "sm:grid-cols-2" : "lg:grid-cols-2")}>
      {KPI_AXIS_KEYS.map((key) => {
        const axis = result.axes[key];
        const color = KPI_AXIS_COLORS[key];
        const missing = typeof axis.score !== "number";
        return (
          <div key={key} className="rounded-xl border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: color }} />
                <span className="text-sm font-semibold">{KPI_AXIS_LABELS[key]}</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-full bg-muted px-2 py-0.5 font-medium">وزن {axis.weight}%</span>
                <span className="text-base font-bold tabular-nums" style={{ color: missing ? undefined : color }}>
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

            {missing ? (
              <p className="mt-2 text-[11px] text-muted-foreground">
                لا توجد بيانات لهذا المحور في الفترة — وزنه أُعيد توزيعه على باقي المحاور.
              </p>
            ) : (
              <p className="mt-2 text-[11px] text-muted-foreground">{KPI_AXIS_HINTS[key]}</p>
            )}

            {!compact && (
              <div className="mt-2 space-y-1">
                {axis.details.map((d) => (
                  <div key={d.label} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="text-muted-foreground">{d.label}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{d.value}</span>
                      {!!d.deducted && d.deducted > 0 && (
                        <span className="rounded bg-rose-500/10 px-1.5 py-px font-semibold text-rose-600">
                          −{d.deducted.toLocaleString("ar-EG", { maximumFractionDigits: 1 })}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
