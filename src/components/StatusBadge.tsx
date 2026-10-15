import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusMap: Record<string, { label: string; className: string }> = {
  paid: { label: "مدفوعة", className: "bg-success/10 text-success border-success/20" },
  partial: { label: "مدفوعة جزئياً", className: "bg-warning/10 text-warning border-warning/20" },
  unpaid: { label: "غير مدفوعة", className: "bg-destructive/10 text-destructive border-destructive/20" },
  returned: { label: "مرتجع", className: "bg-primary/10 text-primary border-primary/20" },
  return: { label: "مرتجع", className: "bg-primary/10 text-primary border-primary/20" },

  pending: { label: "قيد الانتظار", className: "bg-info/10 text-info border-info/20" },
  received: { label: "تم الاستلام", className: "bg-primary/10 text-primary border-primary/20" },
  in_progress: { label: "قيد التنفيذ", className: "bg-info/10 text-info border-info/20" },
  completed: { label: "مكتمل", className: "bg-success/10 text-success border-success/20" },
  cancelled: { label: "ملغي", className: "bg-destructive/10 text-destructive border-destructive/20" },
  active: { label: "نشط", className: "bg-success/10 text-success border-success/20" },
  valid: { label: "سارية", className: "bg-success/10 text-success border-success/20" },
  voided: { label: "ملغية", className: "bg-destructive/10 text-destructive border-destructive/20" },
  converted: { label: "تحوّل لفاتورة", className: "bg-primary/10 text-primary border-primary/20" },
  expired: { label: "انتهت المدة", className: "bg-warning/10 text-warning border-warning/20" },
  inactive: { label: "غير نشط", className: "bg-muted text-muted-foreground border-border" },
  shipped: { label: "تم الشحن", className: "bg-info/10 text-info border-info/20" },
  arrived: { label: "وصلت", className: "bg-success/10 text-success border-success/20" },
  customs: { label: "بالجمارك", className: "bg-warning/10 text-warning border-warning/20" },
  in_stock: { label: "متوفر", className: "bg-success/10 text-success border-success/20" },
  low_stock: { label: "مخزون منخفض", className: "bg-warning/10 text-warning border-warning/20" },
  out_of_stock: { label: "نفد", className: "bg-destructive/10 text-destructive border-destructive/20" },
  approved: { label: "موافق", className: "bg-success/10 text-success border-success/20" },
  rejected: { label: "مرفوض", className: "bg-destructive/10 text-destructive border-destructive/20" },
  postponed: { label: "مؤجلة", className: "bg-warning/10 text-warning border-warning/20" },
  new: { label: "جديدة", className: "bg-info/10 text-info border-info/20" },
  assigned: { label: "مُسنَدة", className: "bg-primary/10 text-primary border-primary/20" },
  waiting_customer: { label: "بانتظار العميل", className: "bg-warning/10 text-warning border-warning/20" },
  resolved: { label: "تم الحل", className: "bg-success/10 text-success border-success/20" },
  closed: { label: "مغلقة", className: "bg-muted text-muted-foreground border-border" },
  accepted: { label: "مقبول", className: "bg-success/10 text-success border-success/20" },
  draft: { label: "مسودة", className: "bg-muted text-muted-foreground border-border" },
  signing: { label: "قيد التوقيع", className: "bg-info/10 text-info border-info/20" },
  delivered: { label: "تم التسليم", className: "bg-success/10 text-success border-success/20" },
};

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusMap[status] || { label: status, className: "bg-muted text-muted-foreground" };
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap font-semibold", config.className)}>
      {config.label}
    </Badge>
  );
}
