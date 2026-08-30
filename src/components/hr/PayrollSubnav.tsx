import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";

export function PayrollSubnav() {
  const { pathname } = useLocation();
  const items = [
    { to: "/hr/payroll", label: "المرتبات والموظفين" },
    { to: "/hr/payroll/commission", label: "العمولة والموظف" },
    { to: "/hr/payroll/annual", label: "الحوافز والمنح السنوية" },
    { to: "/hr/payroll/reports", label: "التقارير" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium",
            pathname === item.to ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
          )}
        >
          {item.label}
        </Link>
      ))}
    </div>
  );
}
