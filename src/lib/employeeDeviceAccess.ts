export const EMPLOYEE_KV_KEYS = ["erp_attendance_v2", "erp_attendance_presence_v1"] as const;

export const DEVICE_KEY_ALIAS = "erp_emp_device_v1";

export type DeviceAction = "register" | "login";

export type CanonicalDevicePayload = {
  v: 1;
  employeeId: string;
  action: DeviceAction;
  challengeId: string;
  nonce: string;
  exp: number;
  keyId: string;
};

export function canonicalDevicePayloadJson(p: CanonicalDevicePayload): string {
  return JSON.stringify({
    v: 1,
    employeeId: p.employeeId,
    action: p.action,
    challengeId: p.challengeId,
    nonce: p.nonce,
    exp: p.exp,
    keyId: p.keyId,
  });
}

export function employeeMayTouchKvKey(storageKey: string): boolean {
  return (EMPLOYEE_KV_KEYS as readonly string[]).includes(storageKey);
}

export function jwtAllowsKvAccess(claims: {
  app_role?: string;
  storageKey: string;
}): boolean {
  const role = claims.app_role || "";
  if (role === "admin" || role === "hr") return true;
  if (role === "employee") return employeeMayTouchKvKey(claims.storageKey);
  return false;
}

export function deviceConflictStatus(boundKeyId: string | null, presentedKeyId: string): 200 | 409 {
  if (!boundKeyId) return 200;
  return boundKeyId === presentedKeyId ? 200 : 409;
}
