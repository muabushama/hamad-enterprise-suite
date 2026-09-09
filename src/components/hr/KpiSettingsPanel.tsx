import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  DEFAULT_KPI_DEDUCTIONS,
  DEFAULT_KPI_SETTINGS,
  KPI_AXIS_COLORS,
  KPI_AXIS_HINTS,
  KPI_AXIS_KEYS,
  KPI_AXIS_LABELS,
  KPI_DEDUCTION_AXIS,
  KPI_DEDUCTION_LABELS,
  loadKpiSettings,
  resetKpiSettings,
  saveKpiSettings,
  totalWeight,
  type KpiDeductionSettings,
  type KpiSettings,
} from "@/lib/hrKpiSettings";

const DEDUCTION_KEYS = Object.keys(DEFAULT_KPI_DEDUCTIONS) as (keyof KpiDeductionSettings)[];

function numOr(value: string, fallback: number): number {
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function KpiSettingsPanel({ canEdit, onSaved }: { canEdit: boolean; onSaved?: () => void }) {
  const [draft, setDraft] = useState<KpiSettings>(loadKpiSettings);
  const sum = totalWeight(draft.weights);
  const weightsValid = Math.round(sum) === 100;

  const save = () => {
    if (!weightsValid) {
      toast.error(`مجموع أوزان المحاور لازم يساوي 100 — الحالي ${Math.round(sum)}`);
      return;
    }
    const t = draft.gradeThresholds;
    if (!(t.excellent > t.veryGood && t.veryGood > t.good && t.good > t.fair)) {
      toast.error("حدود التقديرات لازم تكون تنازلية: ممتاز > جيد جداً > جيد > مقبول");
      return;
    }
    saveKpiSettings(draft);
    toast.success("تم حفظ إعدادات مؤشر الأداء");
    onSaved?.();
  };

  const reset = () => {
    setDraft(resetKpiSettings());
    toast.success("تمت استعادة الإعدادات الافتراضية");
    onSaved?.();
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <CardTitle className="text-base">أوزان المحاور</CardTitle>
          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs font-bold",
              weightsValid
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600"
                : "border-rose-500/30 bg-rose-500/10 text-rose-600",
            )}
          >
            المجموع {Math.round(sum)} / 100
          </span>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {KPI_AXIS_KEYS.map((key) => (
            <div key={key} className="rounded-xl border p-3" style={{ borderColor: `${KPI_AXIS_COLORS[key]}55` }}>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: KPI_AXIS_COLORS[key] }} />
                <Label className="text-xs font-semibold">{KPI_AXIS_LABELS[key]}</Label>
              </div>
              <Input
                className="mt-2"
                type="number"
                min={0}
                max={100}
                readOnly={!canEdit}
                value={draft.weights[key]}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    weights: { ...p.weights, [key]: numOr(e.target.value, p.weights[key]) },
                  }))
                }
              />
              <p className="mt-1 text-[10px] leading-tight text-muted-foreground">{KPI_AXIS_HINTS[key]}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">نسب الخصم</CardTitle>
          <p className="text-xs text-muted-foreground">
            كل محور يبدأ من 100 ويُخصم منه حسب القيم التالية. أي قيمة تقدر تعدّلها والحساب يتحدّث فوراً بعد الحفظ.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DEDUCTION_KEYS.map((key) => {
            const axis = KPI_DEDUCTION_AXIS[key];
            const isDefault = draft.deductions[key] === DEFAULT_KPI_DEDUCTIONS[key];
            return (
              <div key={key} className="rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Label className="text-xs font-semibold leading-tight">{KPI_DEDUCTION_LABELS[key]}</Label>
                  <span
                    className="shrink-0 rounded-full px-1.5 py-px text-[9px] font-bold"
                    style={{ backgroundColor: `${KPI_AXIS_COLORS[axis]}22`, color: KPI_AXIS_COLORS[axis] }}
                  >
                    {KPI_AXIS_LABELS[axis]}
                  </span>
                </div>
                <Input
                  className="mt-2"
                  type="number"
                  min={0}
                  step={0.5}
                  readOnly={!canEdit}
                  value={draft.deductions[key]}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      deductions: { ...p.deductions, [key]: numOr(e.target.value, p.deductions[key]) },
                    }))
                  }
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-muted-foreground">
                    الافتراضي {DEFAULT_KPI_DEDUCTIONS[key]} نقطة
                  </span>
                  {canEdit && !isDefault && (
                    <button
                      type="button"
                      className="text-[10px] text-primary hover:underline"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          deductions: { ...p.deductions, [key]: DEFAULT_KPI_DEDUCTIONS[key] },
                        }))
                      }
                    >
                      استعادة
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">معاملات إضافية</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">وزن نسبة الإنجاز داخل محور المهام %</Label>
              <Input
                className="mt-1"
                type="number"
                min={0}
                max={100}
                readOnly={!canEdit}
                value={draft.taskCompletionWeight}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, taskCompletionWeight: numOr(e.target.value, p.taskCompletionWeight) }))
                }
              />
              <p className="mt-1 text-[10px] text-muted-foreground">
                الباقي ({100 - draft.taskCompletionWeight}%) لنسبة التسليم في الميعاد
              </p>
            </div>
            <div>
              <Label className="text-xs">نسبة الحوافز المستهدفة من الراتب %</Label>
              <Input
                className="mt-1"
                type="number"
                min={0.1}
                step={0.5}
                readOnly={!canEdit}
                value={draft.incentiveTargetPercent}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, incentiveTargetPercent: numOr(e.target.value, p.incentiveTargetPercent) }))
                }
              />
              <p className="mt-1 text-[10px] text-muted-foreground">النسبة التي توصّل محور المبادرة إلى 100</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">حدود التقديرات</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {(
              [
                ["excellent", "ممتاز من"],
                ["veryGood", "جيد جداً من"],
                ["good", "جيد من"],
                ["fair", "مقبول من"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <Label className="text-xs">{label}</Label>
                <Input
                  className="mt-1"
                  type="number"
                  min={0}
                  max={100}
                  readOnly={!canEdit}
                  value={draft.gradeThresholds[key]}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      gradeThresholds: { ...p.gradeThresholds, [key]: numOr(e.target.value, p.gradeThresholds[key]) },
                    }))
                  }
                />
              </div>
            ))}
            <p className="text-[10px] text-muted-foreground sm:col-span-2">
              أقل من {draft.gradeThresholds.fair} يُعتبر ضعيفاً.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">معايير تقييم المدير</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {draft.criteria.map((c, i) => (
            <div key={c.id}>
              <Label className="text-xs">معيار {i + 1}</Label>
              <Input
                className="mt-1"
                readOnly={!canEdit}
                value={c.label}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    criteria: p.criteria.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)),
                  }))
                }
              />
            </div>
          ))}
          <p className="text-[10px] text-muted-foreground sm:col-span-2 lg:col-span-3">
            كل معيار يُقيَّم من 5 نجوم، ومتوسط المعايير يُحوَّل إلى درجة من 100.
          </p>
        </CardContent>
      </Card>

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={save}>حفظ الإعدادات</Button>
          <Button variant="outline" onClick={reset}>
            <RotateCcw className="ml-1 h-4 w-4" />
            استعادة الافتراضي
          </Button>
          <Button variant="ghost" onClick={() => setDraft(loadKpiSettings())}>
            تراجع عن التغييرات
          </Button>
          <span className="ms-auto self-center text-[11px] text-muted-foreground">
            الافتراضي: حضور {DEFAULT_KPI_SETTINGS.weights.attendance}% / مهام {DEFAULT_KPI_SETTINGS.weights.tasks}% / التزام{" "}
            {DEFAULT_KPI_SETTINGS.weights.discipline}% / مبادرة {DEFAULT_KPI_SETTINGS.weights.initiative}% / تقييم مدير{" "}
            {DEFAULT_KPI_SETTINGS.weights.manual}%
          </span>
        </div>
      )}
    </div>
  );
}
