import { useEffect, type ReactNode } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";

/**
 * مزامنة حية بدون إعادة تركيب الشاشة.
 * التبويبات التانية تحدّث بياناتها عبر الحدث بعد ما localStorage يتغير.
 */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!event.key || !event.key.startsWith("erp_")) return;
      if (
        event.key === "erp_cloud_sync_meta_v1" ||
        event.key === "erp_cloud_sync_last_seen_v1" ||
        event.key === "erp_cloud_sync_outbox_v1"
      ) {
        return;
      }
      window.dispatchEvent(new Event(ERP_CLOUD_SYNC_EVENT));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  return <>{children}</>;
}
