const KEY = "erp_hr_staff_accounts_v1";

export type HrStaffRecord = {
  id: string;
  name: string;
  loginEmail: string;
  loginPassword: string;
};

/** بدون حسابات افتراضية — المدير يضيف موظفي HR من الإعدادات */
export const DEFAULT_HR_STAFF: HrStaffRecord[] = [];

export function loadHrStaff(): HrStaffRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    /** أول تشغيل: لا مفتاح بعد → نعرض حساباً تجريبياً واحداً */
    if (raw === null) return [...DEFAULT_HR_STAFF];
    const p = JSON.parse(raw) as HrStaffRecord[];
    if (!Array.isArray(p)) return [...DEFAULT_HR_STAFF];
    /** إن حفظ المدير قائمة فارغة صراحةً نُرجع فارغة */
    return p;
  } catch {
    return [...DEFAULT_HR_STAFF];
  }
}

export function saveHrStaff(rows: HrStaffRecord[]) {
  localStorage.setItem(KEY, JSON.stringify(rows));
}
