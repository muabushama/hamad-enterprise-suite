import { defaultHrPermissions, normalizePermissions, type PermissionMap } from "@/lib/permissions";

const KEY = "erp_hr_staff_accounts_v1";

export type HrStaffRecord = {
  id: string;
  name: string;
  loginEmail: string;
  /** @deprecated نص صريح — يُرحَّل إلى loginPasswordHash تلقائياً */
  loginPassword: string;
  loginPasswordHash?: string;
  permissions?: PermissionMap;
};

/** بدون حسابات افتراضية — المدير يضيف الموظفين من صفحة الحسابات */
export const DEFAULT_HR_STAFF: HrStaffRecord[] = [];

function hydrate(row: HrStaffRecord): HrStaffRecord {
  return {
    ...row,
    permissions: normalizePermissions(row.permissions),
  };
}

export function loadHrStaff(): HrStaffRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return [...DEFAULT_HR_STAFF];
    const p = JSON.parse(raw) as HrStaffRecord[];
    if (!Array.isArray(p)) return [...DEFAULT_HR_STAFF];
    return p.map(hydrate);
  } catch {
    return [...DEFAULT_HR_STAFF];
  }
}

export function saveHrStaff(rows: HrStaffRecord[]) {
  localStorage.setItem(
    KEY,
    JSON.stringify(
      rows.map((row) => ({
        ...row,
        permissions: normalizePermissions(row.permissions),
      }))
    )
  );
}

export function staffPermissionsOf(row: HrStaffRecord | undefined | null): PermissionMap {
  if (!row) return defaultHrPermissions();
  return normalizePermissions(row.permissions);
}
