import type { CompanyHolidayPeriod, HolidayKind } from "@/lib/hrPolicyStorage";

export type EgyptHolidaySeed = {
  id: string;
  name: string;
  kind: HolidayKind;
  startDate: string;
  endDate: string;
  salaryMultiplierIfWorked: number;
  isWorkDay: boolean;
};

/** عطلات رسمية مصرية محفوظة 2026–2027 — الأدمن يقدر يعدّل بعد التنزيل */
export const EGYPT_OFFICIAL_HOLIDAYS: EgyptHolidaySeed[] = [
  { id: "eg-2026-ny", name: "رأس السنة الميلادية", kind: "custom", startDate: "2026-01-01", endDate: "2026-01-01", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-coptic", name: "عيد الميلاد المجيد", kind: "custom", startDate: "2026-01-07", endDate: "2026-01-07", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-jan25", name: "ثورة 25 يناير / عيد الشرطة", kind: "custom", startDate: "2026-01-25", endDate: "2026-01-25", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-fitr", name: "عيد الفطر المبارك", kind: "eid-fitr", startDate: "2026-03-20", endDate: "2026-03-23", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-sinai", name: "عيد تحرير سيناء", kind: "custom", startDate: "2026-04-25", endDate: "2026-04-25", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-labor", name: "عيد العمال", kind: "custom", startDate: "2026-05-01", endDate: "2026-05-01", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-adha", name: "عيد الأضحى المبارك", kind: "eid-adha", startDate: "2026-05-27", endDate: "2026-05-30", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-hijri", name: "رأس السنة الهجرية", kind: "custom", startDate: "2026-06-16", endDate: "2026-06-16", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-jun30", name: "ثورة 30 يونيو", kind: "custom", startDate: "2026-06-30", endDate: "2026-06-30", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-jul23", name: "عيد ثورة 23 يوليو", kind: "custom", startDate: "2026-07-23", endDate: "2026-07-23", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-mawlid", name: "المولد النبوي الشريف", kind: "custom", startDate: "2026-08-25", endDate: "2026-08-25", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2026-oct6", name: "عيد القوات المسلحة", kind: "custom", startDate: "2026-10-06", endDate: "2026-10-06", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-ny", name: "رأس السنة الميلادية", kind: "custom", startDate: "2027-01-01", endDate: "2027-01-01", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-coptic", name: "عيد الميلاد المجيد", kind: "custom", startDate: "2027-01-07", endDate: "2027-01-07", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-jan25", name: "ثورة 25 يناير / عيد الشرطة", kind: "custom", startDate: "2027-01-25", endDate: "2027-01-25", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-fitr", name: "عيد الفطر المبارك", kind: "eid-fitr", startDate: "2027-03-09", endDate: "2027-03-12", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-sinai", name: "عيد تحرير سيناء", kind: "custom", startDate: "2027-04-25", endDate: "2027-04-25", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-labor", name: "عيد العمال", kind: "custom", startDate: "2027-05-01", endDate: "2027-05-01", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-adha", name: "عيد الأضحى المبارك", kind: "eid-adha", startDate: "2027-05-16", endDate: "2027-05-19", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-jun30", name: "ثورة 30 يونيو", kind: "custom", startDate: "2027-06-30", endDate: "2027-06-30", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-jul23", name: "عيد ثورة 23 يوليو", kind: "custom", startDate: "2027-07-23", endDate: "2027-07-23", salaryMultiplierIfWorked: 2, isWorkDay: false },
  { id: "eg-2027-oct6", name: "عيد القوات المسلحة", kind: "custom", startDate: "2027-10-06", endDate: "2027-10-06", salaryMultiplierIfWorked: 2, isWorkDay: false },
];

export function holidayMatchKey(h: Pick<CompanyHolidayPeriod, "name" | "startDate">) {
  return `${(h.name || "").trim()}|${(h.startDate || "").slice(0, 10)}`;
}

export function mergeEgyptHolidays(existing: CompanyHolidayPeriod[]): {
  next: CompanyHolidayPeriod[];
  added: number;
} {
  const seen = new Set(existing.map((h) => holidayMatchKey(h)));
  const extra: CompanyHolidayPeriod[] = [];
  for (const seed of EGYPT_OFFICIAL_HOLIDAYS) {
    if (seen.has(holidayMatchKey(seed))) continue;
    seen.add(holidayMatchKey(seed));
    extra.push({
      id: seed.id,
      name: seed.name,
      kind: seed.kind,
      startDate: seed.startDate,
      endDate: seed.endDate,
      salaryMultiplierIfWorked: seed.salaryMultiplierIfWorked,
      isWorkDay: seed.isWorkDay,
    });
  }
  return { next: [...existing, ...extra], added: extra.length };
}

export function isOfficialRestHoliday(
  isoDate: string,
  holidays: Array<Pick<CompanyHolidayPeriod, "startDate" | "endDate" | "isWorkDay">>,
): boolean {
  const day = (isoDate || "").slice(0, 10);
  if (!day) return false;
  return holidays.some((h) => !h.isWorkDay && day >= h.startDate && day <= h.endDate);
}

export function isPaidWeeklyOrOfficialRest(
  isoDate: string,
  holidays: Array<Pick<CompanyHolidayPeriod, "startDate" | "endDate" | "isWorkDay">> = [],
): boolean {
  const d = new Date(`${isoDate.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return false;
  if (d.getDay() === 5) return true;
  return isOfficialRestHoliday(isoDate, holidays);
}
