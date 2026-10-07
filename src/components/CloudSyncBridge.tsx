import { useEffect, type ReactNode } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { installEmployeeGooglePayrollMirror } from "@/lib/payrollEmployeeSync";

/**
 * مزامنة حية بدون إعادة تركيب الشاشة.
 * التبويبات التانية تحدّث بياناتها عبر الحدث بعد ما localStorage يتغير.
 */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  useEffect(() => {
    installEmployeeGooglePayrollMirror();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onStorage = (event: StorageEvent) => {
      if (!event.key || !event.key.startsWith("erp_")) return;
      if (
        event.key === "erp_cloud_sync_meta_v1" ||
        event.key === "erp_cloud_sync_last_seen_v1" ||
        event.key === "erp_cloud_sync_outbox_v1"
      ) {
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        window.dispatchEvent(new Event(ERP_CLOUD_SYNC_EVENT));
      }, 200);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  return <>{children}</>;
}
