import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { runAccountingDataMigration } from "@/lib/accountingDataMigration";
import { initializeCloudSync, installStorageCloudBridge } from "@/lib/cloudSync";
import { ensureFreshClientData, isSeedDataDisabled } from "@/lib/systemDataBackup";
import { ensureStandardSaleUnits } from "@/lib/unitPricing";
import { purgeSeedSerials } from "@/lib/serialsStorage";
import { runSalaryRepair } from "@/lib/salaryRepair";
import { migratePlaintextPasswords } from "@/lib/passwordMigration";
import { purgeDefaultSeedEmployeesFromStorage } from "@/lib/employeesStorage";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";
import { purgeDefaultSeedCatalogFromStorage, recoverCatalogFromLocalBackup } from "@/lib/productCatalogStorage";
import { applyMandatoryProductsReset } from "@/lib/productsReset";
import { purgeRememberedLogin } from "@/lib/loginRemember";
import { installLiveReleaseWatch } from "@/lib/liveRelease";
import { startCompanyModelWatcher } from "@/lib/ai/companyModel";
import { isTemnaMobileApp } from "@/lib/mobileAppShell";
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


function isIslamSheetPlaceholder(row: { name?: string }) {
  return /^موظف\s+\d+$/.test(String(row?.name || "").trim());
}

/** شيل زرع نموذج اسلام لو اتنفّذ قبل كده — مش هنضيف الشيت دلوقتي */
function clearIslamSheetSeed() {
  try {
    const removed = new Set<string>();
    const empRaw = readBusinessRaw("erp_employees_v1");
    if (empRaw) {
      const list = JSON.parse(empRaw) as { id?: string; name?: string }[];
      if (Array.isArray(list)) {
        const next = list.filter((e) => {
          if (isIslamSheetPlaceholder(e)) {
            if (e.id) removed.add(e.id);
            return false;
          }
          return true;
        });
        if (removed.size > 0) {
          writeBusinessRaw("erp_employees_v1", JSON.stringify(next));
        }
      }
    }
    const drop = (rows: { id?: string; name?: string }[]) =>
      rows.filter((r) => !removed.has(String(r.id || "")) && !isIslamSheetPlaceholder(r));
    const payRaw = readBusinessRaw("erp_payroll_v1");
    if (payRaw) {
      const rows = JSON.parse(payRaw);
      if (Array.isArray(rows)) {
        const next = drop(rows);
        if (next.length !== rows.length) writeBusinessRaw("erp_payroll_v1", JSON.stringify(next));
      }
    }
    const runsRaw = readBusinessRaw("erp_payroll_runs_v1");
    if (runsRaw) {
      const bag = JSON.parse(runsRaw) as Record<string, { rows?: { id?: string; name?: string }[] }>;
      if (bag && typeof bag === "object") {
        let changed = removed.size > 0;
        for (const run of Object.values(bag)) {
          if (!Array.isArray(run?.rows)) continue;
          const next = drop(run.rows);
          if (next.length !== run.rows.length) {
            run.rows = next;
            changed = true;
          }
        }
        if (changed) writeBusinessRaw("erp_payroll_runs_v1", JSON.stringify(bag));
      }
    }
    localStorage.removeItem("erp_islam_jan2026_seed_v2");
    localStorage.removeItem("erp_islam_jan2026_cleared_v1");
  } catch {
    /* ignore */
  }
}

function bootLocalData() {
  ensureFreshClientData();
  purgeDefaultSeedEmployeesFromStorage();
  purgeDefaultSeedCatalogFromStorage();
  applyMandatoryProductsReset();
  if (!isSeedDataDisabled()) recoverCatalogFromLocalBackup();
  ensureStandardSaleUnits();
  purgeRememberedLogin();
  if (isTemnaMobileApp()) return;
  runAccountingDataMigration();
  if (localStorage.getItem("erp_serials_seed_purged_v1") !== "1") {
    purgeSeedSerials();
    localStorage.setItem("erp_serials_seed_purged_v1", "1");
  }
  runSalaryRepair();
  clearIslamSheetSeed();
}

// المزامنة قد تجلب نسخة تالفة من جهاز آخر بعد الإقلاع
window.addEventListener("erp-cloud-data-updated", (event) => {
  clearIslamSheetSeed();
  purgeRememberedLogin();
  purgeDefaultSeedCatalogFromStorage();
  const keys = (event as CustomEvent<{ keys?: string[] }>).detail?.keys;
  if (keys?.includes("erp_employees_v1")) {
    void migratePlaintextPasswords().catch(() => undefined);
  }
});

installStorageCloudBridge();
bootLocalData();
createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);

void migratePlaintextPasswords().catch((error) => {
  console.warn("[boot] password migration failed", error);
});

void initializeCloudSync().catch((error) => {
  console.warn("[boot] cloud sync failed", error);
});

installLiveReleaseWatch();
startCompanyModelWatcher();
