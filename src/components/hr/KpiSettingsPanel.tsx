import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_KPI_POLICY,
  DEFAULT_KPI_SETTINGS,
  KPI_AXIS_COLORS,
  KPI_AXIS_HINTS,
  KPI_AXIS_KEYS,
  KPI_AXIS_LABELS,
  KPI_POLICY_LABELS,
  loadKpiSettings,
  resetKpiSettings,
  saveKpiSettings,
  type KpiAttendancePolicy,
  type KpiSettings,
} from "@/lib/hrKpiSettings";

const POLICY_KEYS = Object.keys(DEFAULT_KPI_POLICY) as (keyof KpiAttendancePolicy)[];

function numOr(value: string, fallback: number): number {
  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export function KpiSettingsPanel({ canEdit, onSaved }: { canEdit: boolean; onSaved?: () => void }) {
  const [draft, setDraft] = useState<KpiSettings>(() => {
    const s = loadKpiSettings();
    return { ...s, weights: { ...DEFAULT_KPI_SETTINGS.weights }, policy: { ...DEFAULT_KPI_POLICY, ...s.policy } };
  });

  const save = () => {
    const t = draft.gradeThresholds;
    if (!(t.excellent > t.veryGood && t.veryGood > t.good && t.good > t.fair)) {
      toast.error("حدود التقديرات لازم تكون تنازلية: ممتاز > جيد جداً > جيد > مقبول");
      return;
    }
    saveKpiSettings({ ...draft, weights: { ...DEFAULT_KPI_SETTINGS.weights } });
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
          <CardTitle className="text-base">أوزان المحاور (ثابتة)</CardTitle>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-bold text-emerald-600">
            المجموع 100 / 100
          </span>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {KPI_AXIS_KEYS.map((key) => (
            <div key={key} className="rounded-xl border p-3" style={{ borderColor: `${KPI_AXIS_COLORS[key]}55` }}>
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ backgroundColor: KPI_AXIS_COLORS[key] }} />
                <Label className="text-xs font-semibold">{KPI_AXIS_LABELS[key]}</Label>
              </div>
              <p className="mt-2 text-2xl font-extrabold tabular-nums">{DEFAULT_KPI_SETTINGS.weights[key]}%</p>
              <p className="mt-1 text-[10px] leading-tight text-muted-foreground">{KPI_AXIS_HINTS[key]}</p>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">قواعد الحضور والتأخير (خصم من إجمالي الـ 100%)</CardTitle>
          <p className="text-xs text-muted-foreground">
            الخصم هنا من الدرجة النهائية مباشرة وليس من وزن البند 15%. مثال: 6 أيام غياب → 100 − 5 = 95. اليوم السابع يضيف
            10% إضافية (تراكمي = 15%). أكثر من 7 أيام غياب: الخصم مجمّد عند 15% حتى تُحدَّد القاعدة. التأخير والأذونات يُجمعان؛ بعد 6 ساعات كل ساعة زائدة −5% من الإجمالي.
          </p>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {POLICY_KEYS.map((key) => {
            const isDefault = draft.policy[key] === DEFAULT_KPI_POLICY[key];
            const axis = key.startsWith("absence") ? "attendance" : "punctuality";
            return (
              <div key={key} className="rounded-xl border p-3">
                <div className="flex items-start justify-between gap-2">
                  <Label className="text-xs font-semibold leading-tight">{KPI_POLICY_LABELS[key]}</Label>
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
                  step={key.includes("Hours") || key.includes("Days") ? 1 : 0.5}
                  readOnly={!canEdit}
                  value={draft.policy[key]}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      policy: { ...p.policy, [key]: numOr(e.target.value, p.policy[key]) },
                    }))
                  }
                />
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className="text-[10px] text-muted-foreground">الافتراضي {DEFAULT_KPI_POLICY[key]}</span>
                  {canEdit && !isDefault && (
                    <button
                      type="button"
                      className="text-[10px] text-primary hover:underline"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          policy: { ...p.policy, [key]: DEFAULT_KPI_POLICY[key] },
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

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">أخطاء العمل وإنجاز المهام</CardTitle>
        </CardHeader>
        <CardContent className="text-sm leading-relaxed text-muted-foreground">
          التقييم اليدوي من كارت الموظف أو تبويب التقييم. النسبة تُخصم من إجمالي الـ KPI وتتقف عند سقف البند (40% أخطاء /
          30% مهام). المبلغ يتحوّل تلقائي: المبلغ ÷ الراتب الأساسي × 100، وبعدين نفس سقف البند.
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
            التقسيمة الثابتة: غياب {DEFAULT_KPI_SETTINGS.weights.attendance}% / تأخير{" "}
            {DEFAULT_KPI_SETTINGS.weights.punctuality}% / أخطاء عمل {DEFAULT_KPI_SETTINGS.weights.workErrors}% / إنجاز
            مهام {DEFAULT_KPI_SETTINGS.weights.tasks}%
          </span>
        </div>
      )}
    </div>
  );
}
