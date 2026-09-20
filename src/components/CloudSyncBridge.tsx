import { useEffect, type ReactNode } from "react";
import { ERP_CLOUD_SYNC_EVENT } from "@/lib/cloudSync";

function isEditingField(el: Element | null) {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest("input, textarea, select, [contenteditable='true']"));
}

/**
 * بعد وصول نسخة سحابية: نحدّث القوائم بدون إعادة تركيب الفورم،
 * عشان الكتابة في الحقول ما تتنضفّش ولا التركيز يضيع.
 */
export function CloudSyncBridge({ children }: { children: ReactNode }) {
  useEffect(() => {
    const refresh = () => {
      if (isEditingField(document.activeElement)) return;
      window.dispatchEvent(new Event("erp-catalog-updated"));
    };
    refresh();
    const later = window.setTimeout(refresh, 300);
    window.addEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    return () => {
      window.clearTimeout(later);
      window.removeEventListener(ERP_CLOUD_SYNC_EVENT, refresh);
    };
  }, []);

  return <div className="contents">{children}</div>;
}
