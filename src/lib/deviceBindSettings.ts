import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
const KEY = "erp_device_bind_enforce_v1";

export function isDeviceBindEnforced(): boolean {
  try {
    return readBusinessRaw(KEY) === "true";
  } catch {
    return false;
  }
}

export function setDeviceBindEnforced(on: boolean) {
  try {
    void writeBusinessRaw(KEY, on ? "true" : "false");
  } catch {
    /* ignore */
  }
}

export const DEVICE_BIND_SYNC_KEY = KEY;
