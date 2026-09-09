import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { loadKpiSettings } from "@/lib/hrKpiSettings";
import { deleteKpiReview, findKpiReview, upsertKpiReview } from "@/lib/hrKpiStorage";
import { monthLabel } from "@/lib/hrKpiEngine";

function StarRow({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-row-reverse items-center justify-end gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={disabled}
          onClick={() => onChange(value === n ? 0 : n)}
          className={cn("rounded p-0.5 transition", !disabled && "hover:scale-110")}
          aria-label={`${n} من 5`}
        >
          <Star
            className={cn(
              "h-6 w-6",
              n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40",
            )}
          />
        </button>
      ))}
      <span className="ms-2 w-10 text-xs font-semibold tabular-nums text-muted-foreground">
        {value ? `${value}/5` : "—"}
      </span>
    </div>
  );
}

export function KpiReviewDialog({
  open,
  onOpenChange,
  employeeId,
  employeeName,
  periodKey,
  reviewerName,
  canEdit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  employeeId: string;
  employeeName: string;
  periodKey: string;
  reviewerName: string;
  canEdit: boolean;
  onSaved?: () => void;
}) {
  const settings = loadKpiSettings();
  const [scores, setScores] = useState<Record<string, number>>({});
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!open) return;
    const existing = findKpiReview(employeeId, periodKey);
    setScores(existing?.scores ? { ...existing.scores } : {});
    setNote(existing?.note || "");
  }, [open, employeeId, periodKey]);

  const save = () => {
    const filled = settings.criteria.filter((c) => (scores[c.id] || 0) > 0);
    if (filled.length === 0) {
      toast.error("اختر تقييماً لمعيار واحد على الأقل");
      return;
    }
    upsertKpiReview({ employeeId, periodKey, scores, note: note.trim(), reviewedBy: reviewerName });
    toast.success("تم حفظ تقييم المدير");
    onSaved?.();
    onOpenChange(false);
  };

  const clear = () => {
    deleteKpiReview(employeeId, periodKey);
    toast.success("تم حذف التقييم");
    onSaved?.();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            تقييم المدير — {employeeName} ({monthLabel(periodKey)})
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          {settings.criteria.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
              <span className="text-sm font-medium">{c.label}</span>
              <StarRow
                value={scores[c.id] || 0}
                disabled={!canEdit}
                onChange={(v) => setScores((prev) => ({ ...prev, [c.id]: v }))}
              />
            </div>
          ))}

          <div>
            <Label className="text-xs">ملاحظات المدير</Label>
            <Textarea
              className="mt-1"
              rows={3}
              readOnly={!canEdit}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          {canEdit && (
            <Button variant="outline" onClick={clear}>
              حذف التقييم
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            إغلاق
          </Button>
          {canEdit && <Button onClick={save}>حفظ</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
