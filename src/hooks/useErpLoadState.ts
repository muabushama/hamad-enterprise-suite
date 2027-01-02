import { useCallback, useEffect, useState } from "react";
import {
  ERP_CLOUD_HYDRATE_EVENT,
  ERP_CLOUD_SYNC_EVENT,
  getCloudHydrateSnapshot,
  retryCloudHydrate,
} from "@/lib/cloudSync";
import { deriveErpDataStatus, type ErpDataStatus } from "@/lib/erpDataStatus";
import { peekCommitted } from "@/lib/erpCommittedCache";

export type { ErpDataStatus };

function snapshotHasRows(keys: string[] | undefined, hasRows: boolean) {
  if (hasRows) return true;
  if (!keys?.length) return false;
  return keys.some((key) => {
    const raw = peekCommitted(key);
    if (raw == null) return false;
    const text = raw.trim();
    if (text === "" || text === "[]" || text === "{}") return false;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) return parsed.length > 0;
      if (parsed && typeof parsed === "object") return Object.keys(parsed as object).length > 0;
    } catch {
      return text.length > 0;
    }
    return false;
  });
}

export function useErpDataRevision() {
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const bump = () => setRev((n) => n + 1);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, bump);
    window.addEventListener(ERP_CLOUD_HYDRATE_EVENT, bump);
    return () => {
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, bump);
      window.removeEventListener(ERP_CLOUD_HYDRATE_EVENT, bump);
    };
  }, []);
  return rev;
}

export function useErpLoadState(options?: { keys?: string[]; hasRows?: boolean }) {
  const rev = useErpDataRevision();
  const hydrate = getCloudHydrateSnapshot();
  const hasRows = snapshotHasRows(options?.keys, Boolean(options?.hasRows));
  const status = deriveErpDataStatus({
    started: hydrate.started,
    ready: hydrate.ready,
    ok: hydrate.ok,
    refreshing: hydrate.refreshing,
    error: hydrate.error,
    hasRows,
  });

  const retry = useCallback(async () => {
    await retryCloudHydrate();
  }, []);

  return {
    status,
    refreshing: status === "refreshing",
    loading: status === "loading",
    error: status === "error" ? hydrate.error || "تعذر تحميل البيانات" : null,
    retry,
    revision: rev,
  };
}
