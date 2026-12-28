import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";

const statusMap: Record<string, { label: string; className: string; icon?: "check" | "x" }> = {
  paid: { label: "مدفوعة", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  partial: { label: "مدفوعة جزئياً", className: "bg-amber-50 text-amber-600 border-amber-100" },
  unpaid: { label: "غير مدفوعة", className: "bg-rose-50 text-rose-600 border-rose-100", icon: "x" },
  returned: { label: "مرتجع", className: "bg-sky-50 text-sky-700 border-sky-100" },
  return: { label: "مرتجع", className: "bg-sky-50 text-sky-700 border-sky-100" },

  pending: { label: "قيد الانتظار", className: "bg-sky-50 text-sky-600 border-sky-100" },
  received: { label: "تم الاستلام", className: "bg-indigo-50 text-indigo-600 border-indigo-100" },
  in_progress: { label: "قيد التنفيذ", className: "bg-sky-50 text-sky-600 border-sky-100" },
  completed: { label: "مكتمل", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  archived: { label: "مؤرشفة", className: "bg-slate-100 text-slate-500 border-slate-200" },
  cancelled: { label: "ملغي", className: "bg-rose-50 text-rose-600 border-rose-100", icon: "x" },
  active: { label: "نشط", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  valid: { label: "سارية", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  voided: { label: "ملغية", className: "bg-rose-50 text-rose-600 border-rose-100", icon: "x" },
  converted: { label: "تحوّل لفاتورة", className: "bg-indigo-50 text-indigo-600 border-indigo-100" },
  expired: { label: "انتهت المدة", className: "bg-amber-50 text-amber-600 border-amber-100" },
  inactive: { label: "غير نشط", className: "bg-slate-100 text-slate-500 border-slate-200" },
  shipped: { label: "تم الشحن", className: "bg-sky-50 text-sky-600 border-sky-100" },
  arrived: { label: "وصلت", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  customs: { label: "بالجمارك", className: "bg-amber-50 text-amber-600 border-amber-100" },
  in_stock: { label: "متوفر", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  low_stock: { label: "مخزون منخفض", className: "bg-amber-50 text-amber-600 border-amber-100" },
  out_of_stock: { label: "نفد", className: "bg-rose-50 text-rose-600 border-rose-100", icon: "x" },
  approved: { label: "موافق", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  confirmed: { label: "معتمدة", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  rejected: { label: "مرفوضة", className: "bg-rose-50 text-rose-600 border-rose-100", icon: "x" },
  postponed: { label: "مؤجلة", className: "bg-amber-50 text-amber-600 border-amber-100" },
  new: { label: "جديدة", className: "bg-sky-50 text-sky-600 border-sky-100" },
  assigned: { label: "مُسنَدة", className: "bg-indigo-50 text-indigo-600 border-indigo-100" },
  waiting_customer: { label: "بانتظار العميل", className: "bg-amber-50 text-amber-600 border-amber-100" },
  resolved: { label: "تم الحل", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  closed: { label: "مغلقة", className: "bg-slate-100 text-slate-500 border-slate-200" },
  accepted: { label: "مقبول", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
  draft: { label: "مسودة", className: "bg-slate-100 text-slate-500 border-slate-200" },
  signing: { label: "قيد التوقيع", className: "bg-sky-50 text-sky-600 border-sky-100" },
  delivered: { label: "تم التسليم", className: "bg-emerald-50 text-emerald-600 border-emerald-100", icon: "check" },
};

interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const config = statusMap[status] || { label: status, className: "bg-slate-100 text-slate-500 border-slate-200" };
  const Icon = config.icon === "check" ? Check : config.icon === "x" ? X : null;
  return (
    <Badge
      variant="outline"
      className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 whitespace-nowrap font-semibold", config.className)}
    >
      {config.label}
      {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
    </Badge>
  );
}
