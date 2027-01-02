import { useQueryClient } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";
import { toast } from "sonner";
import { persistCollection } from "@/lib/db/records";
import { useErpRecords } from "@/lib/db/queries";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { putCommitted } from "@/lib/erpCommittedCache";
import { readBusinessArray } from "@/lib/erpStore";
import { permissionScopeFromJwt, workspaceFromJwt } from "@/lib/db/workspace";

export function usePersistentRows<T>(key: string, seed: T[]): [T[], Dispatch<SetStateAction<T[]>>] {
  const client = useQueryClient();
  const query = useErpRecords<T>(key, { select: "detail" });
  const cached = readBusinessArray<T>(key, isSeedDataDisabled() ? [] : seed);
  const rows = query.data?.rows ?? cached;

  const setRows: Dispatch<SetStateAction<T[]>> = (update) => {
    const next = typeof update === "function" ? (update as (prev: T[]) => T[])(rows) : update;
    if (next.length > 0) markSystemDataActive();
    const previousIds = rows
      .map((row) => String((row as { id?: string; code?: string }).id || (row as { code?: string }).code || ""))
      .filter(Boolean);
    putCommitted(key, JSON.stringify(next), Date.now(), "pending");
    client.setQueriesData(
      { queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] },
      (old) => {
        if (old == null) return { rows: next, count: next.length };
        if (Array.isArray(old)) return next;
        if (typeof old === "object" && old && "rows" in (old as { rows?: unknown })) {
          return { ...(old as object), rows: next, count: next.length };
        }
        return old;
      },
    );
    void persistCollection(key, next, previousIds).catch((err) => {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("[usePersistentRows] save failed", key, err);
      toast.error(
        /PGRST301|No suitable key or wrong key type|None of the keys was able to decode the JWT/i.test(message)
          ? "جلسة الخادم غير صالحة — سجّل الدخول مرة أخرى"
          : message || "تعذر حفظ البيانات على الخادم",
      );
      void client.invalidateQueries({ queryKey: ["erp", workspaceFromJwt(), permissionScopeFromJwt(), key] });
    });
  };

  return [rows, setRows];
}

export const useErpSyncedRows = usePersistentRows;
