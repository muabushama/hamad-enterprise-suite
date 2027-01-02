import { isGooglePayrollCleared, isHrOperationalKey, isHrResetDone, isProductWipeKey, isProductsResetDone } from "@/lib/systemDataBackup";
import { HR_DIRECT_FLAG_KEY, isHrDirectReadKey } from "@/lib/hrDirectKeys";
import { isBusinessDatasetKey, isBrowserPersistKey } from "@/lib/erpStorage";

const DB_NAME = "erp-durable-backup-v1";
const STORE = "kv";

function catalogLen(raw: string | null): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onerror = () => resolve(null);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
  });
}

export async function durableSet(key: string, value: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

export async function durableDelete(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

export async function restoreDurableBackup(opts?: {
  write?: (key: string, value: string) => void;
  skipKey?: (key: string) => boolean;
}): Promise<number> {
  const db = await openDb();
  if (!db) return 0;
  const entries = await new Promise<Array<[string, string]>>((resolve) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).openCursor();
    const rows: Array<[string, string]> = [];
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return resolve(rows);
      if (typeof cursor.key === "string" && typeof cursor.value === "string") {
        rows.push([cursor.key, cursor.value]);
      }
      cursor.continue();
    };
    req.onerror = () => resolve(rows);
  });
  db.close();

  let restored = 0;
  const write =
    opts?.write ||
    ((key: string, value: string) => {
      Storage.prototype.setItem.call(localStorage, key, value);
    });
  const wiped = localStorage.getItem("erp_system_data_wiped") === "true";
  const hrReset = isHrResetDone();
  for (const [key, value] of entries) {
    if (!key.startsWith("erp_")) continue;
    if (isBusinessDatasetKey(key) && !isBrowserPersistKey(key)) continue;
    if (opts?.skipKey?.(key)) continue;
    if (wiped && key !== "erp_accounts_v3" && key !== "erp_payroll_islam_settings_v1" && key !== "erp_container_types_v1") {
      continue;
    }
    if (hrReset && isHrOperationalKey(key)) continue;
    if (isProductsResetDone() && isProductWipeKey(key)) {
      if (key !== "erp_product_catalog_v1" && key !== "erp_inventory_v1") continue;
      const current = localStorage.getItem(key);
      const curN = catalogLen(current);
      const durN = catalogLen(value);
      if (durN <= curN) continue;
      try {
        const curRows = JSON.parse(current || "[]") as Array<Record<string, unknown>>;
        const durRows = JSON.parse(value) as Array<Record<string, unknown>>;
        if (Array.isArray(curRows) && Array.isArray(durRows)) {
          const map = new Map<string, Record<string, unknown>>();
          for (const row of [...durRows, ...curRows]) {
            const id = String(row?.id || row?.productCode || "");
            if (id) map.set(id, row);
          }
          write(key, JSON.stringify([...map.values()]));
          restored += 1;
          continue;
        }
      } catch {
        /* fall through to skip */
      }
      continue;
    }
    if (localStorage.getItem(HR_DIRECT_FLAG_KEY) === "done" && isHrDirectReadKey(key)) continue;
    if (isGooglePayrollCleared() && key.startsWith("erp_google_payroll") && key !== "erp_google_payroll_settings_v1") continue;
    const current = localStorage.getItem(key);
    if (current !== null) continue;
    write(key, value);
    restored += 1;
  }
  return restored;
}
