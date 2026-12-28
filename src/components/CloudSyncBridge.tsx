import { useEffect, type ReactNode } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";
import { installEmployeeGooglePayrollMirror } from "@/lib/payrollEmployeeSync";
import { ensureShiftEndAutoCheckouts } from "@/lib/shiftAutoCheckout";
import { isTemnaMobileApp } from "@/lib/mobileAppShell";

/**
 * مزامنة حية بدون إعادة تركيب الشاشة.
 * التبويبات التانية تحدّث بياناتها عبر الحدث بعد ما localStorage يتغير.
 */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (!isTemnaMobileApp()) installEmployeeGooglePayrollMirror();
    const closeOverdue = () => {
      try {
        ensureShiftEndAutoCheckouts();
      } catch (error) {
        console.warn("[cloudSync] shift-end closer failed", error);
      }
    };
    closeOverdue();
    const id = window.setInterval(closeOverdue, isTemnaMobileApp() ? 90_000 : 30_000);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, closeOverdue);
    window.addEventListener("focus", closeOverdue);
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
      window.clearInterval(id);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, closeOverdue);
      window.removeEventListener("focus", closeOverdue);
    };
  }, []);

  return <>{children}</>;
}
