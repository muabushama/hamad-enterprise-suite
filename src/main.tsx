import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { runAccountingDataMigration } from "@/lib/accountingDataMigration";
import { initializeCloudSync } from "@/lib/cloudSync";
import { ensureFreshClientData } from "@/lib/systemDataBackup";
import { ensureStandardSaleUnits } from "@/lib/unitPricing";
import { purgeSeedSerials } from "@/lib/serialsStorage";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";

/** لو المتصفح ماسك نسخة قديمة من التطبيق، الملفات المجزأة تختفي بعد كل نشر — نحدّث الصفحة مرة واحدة */
function reloadStaleBundleOnce() {
  try {
    const key = "erp_stale_bundle_reload";
    if (sessionStorage.getItem(key) === "1") return;
    sessionStorage.setItem(key, "1");
    const url = new URL(window.location.href);
    url.searchParams.set("nocache", Date.now().toString(36));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  reloadStaleBundleOnce();
});

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) void reg.unregister();
  });
}

function bootLocalData() {
  ensureFreshClientData();
  runAccountingDataMigration();
  ensureStandardSaleUnits();
  if (localStorage.getItem("erp_serials_seed_purged_v1") !== "1") {
    purgeSeedSerials();
    localStorage.setItem("erp_serials_seed_purged_v1", "1");
  }
}

bootLocalData();
createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);

void initializeCloudSync().catch((error) => {
  console.warn("[boot] cloud sync failed", error);
});
