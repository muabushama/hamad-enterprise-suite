import { useEffect, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

function readRows<T>(key: string, seed: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return isSeedDataDisabled() ? [] : seed;
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed : isSeedDataDisabled() ? [] : seed;
  } catch {
    return isSeedDataDisabled() ? [] : seed;
  }
}

export function usePersistentRows<T>(key: string, seed: T[]): [T[], Dispatch<SetStateAction<T[]>>] {
  const [rows, setRows] = useState<T[]>(() => readRows(key, seed));

  useEffect(() => {
    const refresh = () => setRows(readRows(key, seed));
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
  }, [key, seed]);

  useEffect(() => {
    if (rows.length > 0) markSystemDataActive();
    localStorage.setItem(key, JSON.stringify(rows));
  }, [key, rows]);

  return [rows, setRows];
}
