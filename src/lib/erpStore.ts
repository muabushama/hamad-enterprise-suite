import { peekCommitted, putCommitted } from "@/lib/erpCommittedCache";
import { isBusinessDatasetKey } from "@/lib/erpStorage";
import {
  persistJson,
  pendingBusinessWrite,
  type ListOpts,
} from "@/lib/db/records";

export { pendingBusinessWrite };

export function readBusinessRaw(key: string): string | null {
  return peekCommitted(key);
}

export function readBusinessArray<T>(key: string, fallback: T[] = []): T[] {
  const raw = readBusinessRaw(key);
  if (raw == null) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function readBusinessObject<T extends object>(key: string, fallback: T): T {
  const raw = readBusinessRaw(key);
  if (raw == null) return fallback;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as T) : fallback;
  } catch {
    return fallback;
  }
}

function persistErrorMessage(err: unknown) {
  const raw = err instanceof Error ? err.message : String(err || "");
  if (/PGRST301|No suitable key or wrong key type|None of the keys was able to decode the JWT/i.test(raw)) {
    return "جلسة الخادم غير صالحة — سجّل الدخول مرة أخرى";
  }
  return raw || "تعذر حفظ البيانات على الخادم";
}

function reportPersistError(key: string, err: unknown) {
  console.warn("[erpStore] persist failed", key, err);
  if (import.meta.env.MODE === "test") return;
  void import("sonner")
    .then(({ toast }) => {
      toast.error(persistErrorMessage(err));
    })
    .catch(() => undefined);
}

export async function writeBusinessRaw(key: string, value: string): Promise<boolean> {
  try {
    await persistJson(key, value);
    return true;
  } catch (err) {
    reportPersistError(key, err);
    throw err;
  }
}

export async function writeBusinessRawAuthoritative(key: string, value: string): Promise<void> {
  await persistJson(key, value);
}

export async function persistBusinessRecord(key: string, rec: Record<string, unknown>) {
  const { upsertRecord } = await import("@/lib/db/records");
  const result = await upsertRecord(key, rec);
  if (!result.ok) throw new Error(result.error);
  return result;
}

export async function removeBusinessRecord(key: string, id: string) {
  const { deleteRecord } = await import("@/lib/db/records");
  const result = await deleteRecord(key, id);
  if (!result.ok) throw new Error(result.error);
  return result;
}

export async function writeBusinessArray<T>(key: string, rows: T[]): Promise<boolean> {
  return writeBusinessRaw(key, JSON.stringify(rows));
}

export async function writeBusinessArrayAuthoritative<T>(key: string, rows: T[]): Promise<void> {
  await writeBusinessRawAuthoritative(key, JSON.stringify(rows));
}

export async function writeBusinessObject(key: string, value: unknown): Promise<boolean> {
  return writeBusinessRaw(key, JSON.stringify(value));
}

/** Test helper: seed cache without SQL. */
export function seedBusiness(key: string, value: unknown) {
  if (!isBusinessDatasetKey(key)) return;
  putCommitted(key, typeof value === "string" ? value : JSON.stringify(value), Date.now(), "local");
}

export type { ListOpts };
