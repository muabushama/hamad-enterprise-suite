import { erpTable } from "@/lib/db/client";
import { workspaceFromJwt } from "@/lib/db/workspace";

const LS_KEY = "erp_kv_writes_frozen_v1";

let frozen: boolean | null = null;

export function kvWritesFrozen(): boolean {
  if (frozen != null) return frozen;
  if (typeof localStorage !== "undefined" && localStorage.getItem(LS_KEY) === "1") {
    frozen = true;
    return true;
  }
  return false;
}

export function setKvWritesFrozen(value: boolean) {
  frozen = value;
  if (typeof localStorage === "undefined") return;
  if (value) localStorage.setItem(LS_KEY, "1");
  else localStorage.removeItem(LS_KEY);
}

export function isKvWriteFrozenError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const message = String(err?.message || error || "");
  return err?.code === "P0001" || /erp_kv_write_frozen/i.test(message);
}

export async function probeKvWriteFreeze(workspace?: string): Promise<boolean> {
  const ws = workspace || workspaceFromJwt();
  if (!ws) return kvWritesFrozen();
  try {
    const { data, error } = await erpTable("erp_cutover_control")
      .select("kv_writes_frozen")
      .eq("workspace_id", ws)
      .maybeSingle();
    if (error) {
      if (isKvWriteFrozenError(error)) {
        setKvWritesFrozen(true);
        return true;
      }
      return kvWritesFrozen();
    }
    const next = Boolean((data as { kv_writes_frozen?: boolean } | null)?.kv_writes_frozen);
    setKvWritesFrozen(next);
    return next;
  } catch (error) {
    if (isKvWriteFrozenError(error)) {
      setKvWritesFrozen(true);
      return true;
    }
    return kvWritesFrozen();
  }
}
