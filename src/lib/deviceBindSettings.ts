const KEY = "erp_device_bind_enforce_v1";

export function isDeviceBindEnforced(): boolean {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

export function setDeviceBindEnforced(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "true" : "false");
  } catch {
    /* ignore */
  }
}

export const DEVICE_BIND_SYNC_KEY = KEY;
