import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const statusMap: Record<string, { label: string; className: string }> = {
  paid: { label: "مدفوعة", className: "bg-success/10 text-success border-success/20" },
  partial: { label: "جزئي", className: "bg-warning/10 text-warning border-warning/20" },
  unpaid: { label: "غير مدفوعة", className: "bg-destructive/10 text-destructive border-destructive/20" },
  pending: { label: "قيد الانتظار", className: "bg-info/10 text-info border-info/20" },
  completed: { label: "مكتمل", className: "bg-success/10 text-success border-success/20" },
  cancelled: { label: "ملغي", className: "bg-destructive/10 text-destructive border-destructive/20" },
  active: { label: "نشط", className: "bg-success/10 text-success border-success/20" },
  inactive: { label: "غير نشط", className: "bg-muted text-muted-foreground border-border" },
  shipped: { label: "تم الشحن", className: "bg-info/10 text-info border-info/20" },
  arrived: { label: "وصلت", className: "bg-success/10 text-success border-success/20" },
  customs: { label: "بالجمارك", className: "bg-warning/10 text-warning border-warning/20" },
  in_stock: { label: "متوفر", className: "bg-success/10 text-success border-success/20" },
  low_stock: { label: "مخزون منخفض", className: "bg-warning/10 text-warning border-warning/20" },
  out_of_stock: { label: "نفد", className: "bg-destructive/10 text-destructive border-destructive/20" },
};

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusMap[status] || { label: status, className: "bg-muted text-muted-foreground" };
  return (
    <Badge variant="outline" className={cn("font-medium", config.className)}>
      {config.label}
    </Badge>
  );
}
