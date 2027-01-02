import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { peekCommitted, subscribeCommitted } from "@/lib/erpCommittedCache";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";

function readRows<T>(key: string, seed: T[]): T[] {
  const raw = peekCommitted(key) ?? localStorage.getItem(key);
  // مفتاح غير موجود = تثبيت جديد، فتُستخدم بيانات البدء.
  if (raw === null) return isSeedDataDisabled() ? [] : seed;
  try {
    const parsed = JSON.parse(raw) as T[];
    if (Array.isArray(parsed)) return parsed;
  } catch {
    /* يسقط للأسفل */
  }
  // بيانات موجودة لكن تالفة: لا نستبدلها ببيانات البدء حتى لا تُكتب فوقها.
  console.warn(`[usePersistentRows] بيانات تالفة في ${key} — تم التحميل كقائمة فارغة بدون الكتابة فوقها`);
  return [];
}

export function usePersistentRows<T>(key: string, seed: T[]): [T[], Dispatch<SetStateAction<T[]>>] {
  const [rows, setRows] = useState<T[]>(() => readRows(key, seed));

  useEffect(() => {
    const refresh = () => setRows(readRows(key, seed));
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    const unsub = subscribeCommitted(key, refresh);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
      unsub();
    };
  }, [key, seed]);

  // لا نكتب عند أول تحميل — الكتابة الفورية كانت تدفن بيانات المستخدم تحت بيانات البدء.
  const hydrated = useRef(false);
  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    if (rows.length > 0) markSystemDataActive();
    const serialized = JSON.stringify(rows);
    const current = peekCommitted(key) ?? localStorage.getItem(key);
    if (current === serialized) return;
    localStorage.setItem(key, serialized);
  }, [key, rows]);

  return [rows, setRows];
}
