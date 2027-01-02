import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import {
  defaultHrPermissions,
  normalizeAccessScope,
  normalizePermissions,
  type AccessScope,
  type PermissionMap,
} from "@/lib/permissions";

const KEY = "erp_hr_staff_accounts_v1";

export type HrStaffRecord = {
  id: string;
  name: string;
  loginEmail: string;
  /** @deprecated نص صريح — يُرحَّل إلى loginPasswordHash تلقائياً */
  loginPassword: string;
  loginPasswordHash?: string;
  permissions?: PermissionMap;
  accessScope?: AccessScope;
};

/** بدون حسابات افتراضية — المدير يضيف الموظفين من صفحة الحسابات */
export const DEFAULT_HR_STAFF: HrStaffRecord[] = [];

function hydrate(row: HrStaffRecord): HrStaffRecord {
  return {
    ...row,
    permissions: normalizePermissions(row.permissions),
    accessScope: normalizeAccessScope(row.accessScope),
  };
}

export function loadHrStaff(): HrStaffRecord[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (raw === null) return [...DEFAULT_HR_STAFF];
    const p = JSON.parse(raw) as HrStaffRecord[];
    if (!Array.isArray(p)) return [...DEFAULT_HR_STAFF];
    return p.map(hydrate);
  } catch {
    return [...DEFAULT_HR_STAFF];
  }
}

export function saveHrStaff(rows: HrStaffRecord[]) {
  return writeBusinessRaw(
    KEY,
    JSON.stringify(
      rows.map((row) => ({
        ...row,
        permissions: normalizePermissions(row.permissions),
        accessScope: normalizeAccessScope(row.accessScope),
      })),
    ),
  );
}

export function staffPermissionsOf(row: HrStaffRecord | undefined | null): PermissionMap {
  if (!row) return defaultHrPermissions();
  return normalizePermissions(row.permissions);
}

export function staffAccessScopeOf(row: HrStaffRecord | undefined | null): AccessScope {
  if (!row) return {};
  return normalizeAccessScope(row.accessScope);
}
