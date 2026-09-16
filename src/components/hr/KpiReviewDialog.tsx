import { KpiManualEvalPanel } from "@/components/hr/KpiManualEvalPanel";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { monthLabel } from "@/lib/hrKpiEngine";

export function KpiReviewDialog({
  open,
  onOpenChange,
  employeeId,
  employeeName,
  periodKey,
  reviewerName,
  canEdit,
  baseSalary,
  errW,
  taskW,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  employeeId: string;
  employeeName: string;
  periodKey: string;
  reviewerName: string;
  canEdit: boolean;
  baseSalary: number;
  errW: number;
  taskW: number;
  onSaved?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>
            تقييم يدوي — {employeeName} ({monthLabel(periodKey)})
          </DialogTitle>
        </DialogHeader>
        {open && (
          <KpiManualEvalPanel
            employeeId={employeeId}
            periodKey={periodKey}
            baseSalary={baseSalary}
            errW={errW}
            taskW={taskW}
            reviewerName={reviewerName}
            canEdit={canEdit}
            onSaved={() => {
              onSaved?.();
              onOpenChange(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
