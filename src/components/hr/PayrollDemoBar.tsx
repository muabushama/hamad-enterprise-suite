import { useEffect, useState } from "react";
import { FlaskConical, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import {
  clearPayrollDemoData,
  hasPayrollDemoData,
  seedPayrollDemoData,
} from "@/lib/payrollDemoData";

export function PayrollDemoBar({ periodKey }: { periodKey: string }) {
  const [active, setActive] = useState(hasPayrollDemoData);
  useEffect(() => {
    const refresh = () => setActive(hasPayrollDemoData());
    refresh();
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, []);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/80 px-3 py-2">
      <p className="text-xs text-amber-950">
        بيانات تجريبية للاختبار فقط — منفصلة عن موظفي ومرتبات النظام، ولا تُزامَن للسيرفر.
      </p>
      <div className="mr-auto flex gap-2">
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            const { count } = seedPayrollDemoData(periodKey);
            toast.success(`تم إدخال ${count} موظفين تجريبيين على كشف ${periodKey} (نموذج اسلام + عمولة + حوافز + سلفة)`);
          }}
        >
          <FlaskConical className="ml-1 h-4 w-4" />
          إضافة بيانات تجريبية
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!active}
          onClick={() => {
            if (!confirm("مسح البيانات التجريبية فقط؟ لن تُمس بيانات الموظفين أو المرتبات الفعلية.")) return;
            clearPayrollDemoData();
            toast.success("تم مسح البيانات التجريبية");
          }}
        >
          <Trash2 className="ml-1 h-4 w-4" />
          مسح البيانات التجريبية
        </Button>
      </div>
    </div>
  );
}
