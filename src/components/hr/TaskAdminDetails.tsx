import { ExternalLink } from "lucide-react";
import type { HrTaskRow } from "@/lib/hrTasksStorage";

/** النص والموقع واللينك اللي كتبهم الأدمن — يظهر للموظف والأدمن */
export function TaskAdminDetails({
  row,
  compact = false,
}: {
  row: HrTaskRow;
  compact?: boolean;
}) {
  const details = row.details?.trim();
  const site = row.locationName?.trim();
  const link = row.deliveryLocationUrl?.trim();
  if (!details && !site && !link) return null;
  return (
    <div className={compact ? "mt-1 rounded border bg-muted/40 px-2 py-1.5 text-[12px] space-y-1" : "space-y-2"}>
      {compact && <div className="font-semibold text-foreground">تفاصيل المهمة</div>}
      {details && <div className="whitespace-pre-wrap break-words">{details}</div>}
      {site && (
        <div>
          <span className="text-muted-foreground">موقع المهمة: </span>
          {site}
        </div>
      )}
      {link && /^https?:\/\//i.test(link) && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary underline">
          <ExternalLink className="h-3.5 w-3.5" />
          فتح لوكيشن التوصيل
        </a>
      )}
    </div>
  );
}
