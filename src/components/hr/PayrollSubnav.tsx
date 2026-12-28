import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { tabTone } from "@/lib/uiPalette";

export function PayrollSubnav() {
  const { pathname } = useLocation();
  const items = [
    { to: "/hr/payroll-2", label: "رفع شيت Excel" },
    { to: "/hr/google-sheets", label: "ربط Google Sheet" },
    { to: "/hr/payroll/commission", label: "العمولة والموظف" },
    { to: "/hr/payroll/annual", label: "الحوافز والمنح السنوية" },
    { to: "/hr/payroll/reports", label: "التقارير" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item, i) => {
        const tone = tabTone(i);
        const on = pathname === item.to;
        return (
          <Link
            key={item.to}
            to={item.to}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold",
              on ? tone.active : tone.idle,
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}
