import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  deductionFromCut,
  deleteKpiReview,
  findKpiReview,
  normalizeCut,
  percentFromCut,
  upsertKpiReview,
  type KpiCutMode,
  type KpiManualCut,
} from "@/lib/hrKpiStorage";

type DraftCut = { mode: KpiCutMode; value: string; note: string };

function emptyCut(): DraftCut {
  return { mode: "percent", value: "", note: "" };
}

function emptyBonus(): DraftCut {
  return { mode: "amount", value: "", note: "" };
}

function toDraft(cut?: KpiManualCut): DraftCut {
  if (!cut || !(cut.value > 0)) return emptyCut();
  return { mode: cut.mode === "amount" ? "amount" : "percent", value: String(cut.value), note: cut.note || "" };
}

function parseDraft(d: DraftCut): KpiManualCut | undefined {
  return normalizeCut({
    mode: d.mode,
    value: Number(String(d.value).replace(/,/g, "")),
    note: d.note,
  });
}

function nf(v: number) {
  return v.toLocaleString("ar-EG", { maximumFractionDigits: 1 });
}

function money(v: number) {
  return `${Math.round(v).toLocaleString("ar-EG")} ج.م`;
}

function CutEditor({
  title,
  weight,
  salary,
  draft,
  onChange,
  canEdit,
}: {
  title: string;
  weight: number;
  salary: number;
  draft: DraftCut;
  onChange: (next: DraftCut) => void;
  canEdit: boolean;
}) {
  const cut = parseDraft(draft);
  const entered = percentFromCut(cut, salary);
  const deducted = deductionFromCut(cut, salary, weight);
  const amountNeedsSalary = draft.mode === "amount" && Number(String(draft.value).replace(/,/g, "")) > 0 && !(salary > 0);

  return (
    <div className="space-y-2 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-extrabold">{title}</p>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-bold">سقف {weight}%</span>
      </div>
      <div className="flex gap-1">
        {(["percent", "amount"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            disabled={!canEdit}
            onClick={() => onChange({ ...draft, mode })}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-bold",
              draft.mode === mode ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {mode === "percent" ? "نسبة %" : "مبلغ ج.م"}
          </button>
        ))}
      </div>
      <div>
        <Label className="text-xs">{draft.mode === "amount" ? "قيمة الخصم بالجنيه" : "نسبة الخصم من إجمالي الـ KPI"}</Label>
        <Input
          className="mt-1"
          type="number"
          min={0}
          step={draft.mode === "amount" ? 1 : 0.5}
          readOnly={!canEdit}
          value={draft.value}
          onChange={(e) => onChange({ ...draft, value: e.target.value })}
          placeholder={draft.mode === "amount" ? "مثال 500" : "مثال 10"}
        />
      </div>
      <Input
        placeholder="سبب الخصم (اختياري)"
        readOnly={!canEdit}
        value={draft.note}
        onChange={(e) => onChange({ ...draft, note: e.target.value })}
      />
      <p className={cn("text-xs font-bold", deducted > 0 ? "text-rose-700" : "text-muted-foreground")}>
        {amountNeedsSalary
          ? "مفيش راتب أساسي على ملف الموظف — حوّل للنسبة أو سجّل الراتب أولاً."
          : cut
            ? draft.mode === "amount"
              ? `${money(cut.value)} ÷ ${money(salary)} = ${nf(entered)}% · الخصم من الإجمالي ${nf(deducted)}%`
              : `خصم ${nf(deducted)}% من الإجمالي${entered > deducted ? ` (اتقف عند سقف ${weight}%)` : ""}`
            : `بدون خصم — الوزن ${weight}% كامل`}
      </p>
    </div>
  );
}

function BonusEditor({
  salary,
  draft,
  onChange,
  canEdit,
}: {
  salary: number;
  draft: DraftCut;
  onChange: (next: DraftCut) => void;
  canEdit: boolean;
}) {
  const bonus = parseDraft(draft);
  const amount = bonus ? (bonus.mode === "amount" ? bonus.value : (bonus.value * salary) / 100) : 0;
  const percentNeedsSalary = draft.mode === "percent" && Boolean(bonus) && !(salary > 0);

  return (
    <div className="space-y-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
      <p className="text-sm font-extrabold">مكافأة إتمام المهام</p>
      <div className="flex gap-1">
        {(["amount", "percent"] as const).map((mode) => (
          <button
            key={mode}
            type="button"
            disabled={!canEdit}
            onClick={() => onChange({ ...draft, mode })}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs font-bold",
              draft.mode === mode ? "border-emerald-600 bg-emerald-600 text-white" : "bg-card",
            )}
          >
            {mode === "percent" ? "نسبة من الأساسي %" : "مبلغ ج.م"}
          </button>
        ))}
      </div>
      <Input
        type="number"
        min={0}
        step={draft.mode === "amount" ? 1 : 0.5}
        readOnly={!canEdit}
        value={draft.value}
        onChange={(e) => onChange({ ...draft, value: e.target.value })}
        placeholder={draft.mode === "amount" ? "مثال 300" : "مثال 5"}
      />
      <Input
        placeholder="سبب المكافأة (اختياري)"
        readOnly={!canEdit}
        value={draft.note}
        onChange={(e) => onChange({ ...draft, note: e.target.value })}
      />
      <p className={cn("text-xs font-bold", amount > 0 ? "text-emerald-700" : "text-muted-foreground")}>
        {percentNeedsSalary
          ? "مفيش راتب أساسي — سجّل الراتب أو اكتب المكافأة بالمبلغ."
          : amount > 0
            ? `هتتضاف ${money(amount)} على المرتب الشهري${bonus?.mode === "percent" ? ` (${nf(bonus.value)}% × ${money(salary)})` : ""}`
            : "بدون مكافأة"}
      </p>
    </div>
  );
}

export function KpiManualEvalPanel({
  employeeId,
  periodKey,
  baseSalary,
  errW,
  taskW,
  reviewerName,
  canEdit,
  onSaved,
}: {
  employeeId: string;
  periodKey: string;
  baseSalary: number;
  errW: number;
  taskW: number;
  reviewerName: string;
  canEdit: boolean;
  onSaved?: () => void;
}) {
  const [errors, setErrors] = useState<DraftCut>(emptyCut);
  const [tasks, setTasks] = useState<DraftCut>(emptyCut);
  const [bonus, setBonus] = useState<DraftCut>(emptyBonus);
  const [note, setNote] = useState("");

  useEffect(() => {
    const existing = findKpiReview(employeeId, periodKey);
    setErrors(toDraft(existing?.workErrors));
    setTasks(toDraft(existing?.tasks));
    setBonus(existing?.taskBonus ? toDraft(existing.taskBonus) : emptyBonus());
    setNote(existing?.note || "");
  }, [employeeId, periodKey]);

  const save = () => {
    const workCut = parseDraft(errors);
    const taskCut = parseDraft(tasks);
    const taskBonus = parseDraft(bonus);
    if (bonus.mode === "percent" && taskBonus && !(baseSalary > 0)) {
      toast.error("المكافأة بالنسبة محتاجة راتب أساسي على ملف الموظف");
      return;
    }
    if (errors.mode === "amount" && workCut && !(baseSalary > 0)) {
      toast.error("خصم أخطاء العمل بالمبلغ محتاج راتب أساسي على ملف الموظف");
      return;
    }
    if (tasks.mode === "amount" && taskCut && !(baseSalary > 0)) {
      toast.error("خصم المهام بالمبلغ محتاج راتب أساسي على ملف الموظف");
      return;
    }
    upsertKpiReview({
      employeeId,
      periodKey,
      scores: {},
      note: note.trim(),
      reviewedBy: reviewerName,
      workErrors: workCut,
      tasks: taskCut,
      taskBonus,
    });
    toast.success("تم حفظ التقييم اليدوي");
    onSaved?.();
  };

  const clear = () => {
    deleteKpiReview(employeeId, periodKey);
    setErrors(emptyCut());
    setTasks(emptyCut());
    setBonus(emptyBonus());
    setNote("");
    toast.success("تم حذف التقييم اليدوي");
    onSaved?.();
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        الغياب والتأخير تلقائي من الحضور. أخطاء العمل ({errW}%) وإنجاز المهام ({taskW}%) تتخصم من هنا: بالنسبة من
        إجمالي الـ KPI، أو بالمبلغ فيتحوّل لنسبة من الراتب ({money(baseSalary)}) ويتقف عند سقف البند.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <CutEditor title="أخطاء عمل" weight={errW} salary={baseSalary} draft={errors} onChange={setErrors} canEdit={canEdit} />
        <CutEditor title="إنجاز مهام" weight={taskW} salary={baseSalary} draft={tasks} onChange={setTasks} canEdit={canEdit} />
      </div>
      <BonusEditor salary={baseSalary} draft={bonus} onChange={setBonus} canEdit={canEdit} />
      <div>
        <Label className="text-xs">ملاحظة التقييم</Label>
        <Textarea className="mt-1" rows={2} readOnly={!canEdit} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={save}>حفظ التقييم</Button>
          <Button variant="outline" onClick={clear}>
            حذف التقييم
          </Button>
        </div>
      )}
    </div>
  );
}
