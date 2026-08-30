import { useEffect, useState, type ReactNode } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";

/** يعيد قراءة الصفحة النشطة بعد وصول نسخة سحابية حتى تتحدث كل الحسابات والجداول. */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setRevision((value) => value + 1), 75);
    };
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    };
  }, []);

  return <div key={revision} className="contents">{children}</div>;
}
