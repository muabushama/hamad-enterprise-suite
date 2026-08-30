import type { DemoSession } from "@/lib/demoAuth";

/** اسم صاحب الحساب الحالي للعرض في الفواتير (بائع…) */
export function resolveCurrentUserDisplayName(opts: {
  employeeName?: string;
  hrStaffName?: string;
  displayEmail?: string;
  demoSession?: DemoSession | null;
}): string {
  const { employeeName, hrStaffName, displayEmail, demoSession } = opts;
  if (demoSession?.mode === "employee" && employeeName?.trim()) return employeeName.trim();
  if (demoSession?.mode === "hr" && hrStaffName?.trim()) return hrStaffName.trim();
  if (employeeName?.trim()) return employeeName.trim();
  if (hrStaffName?.trim()) return hrStaffName.trim();
  if (demoSession?.mode === "admin") return "مدير النظام";
  const fromEmail = displayEmail?.split("@")[0]?.trim();
  return fromEmail || "مستخدم";
}
