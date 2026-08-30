import type { WarehouseLayout, ProductLocation } from "@/lib/slotting/layoutStorage";
import { allBins, findBin } from "@/lib/slotting/layoutStorage";
import { volumeMm3 } from "@/lib/slotting/geometry";
import { pickDistanceMm } from "@/lib/slotting/scoring";
import { downloadExcelTable } from "@/lib/excelExport";

export type SlottingAlert = {
  id: string;
  severity: "info" | "warning" | "danger";
  text: string;
};

export function slottingAlerts(layout: WarehouseLayout | null, locations: ProductLocation[], pendingCount: number): SlottingAlert[] {
  const alerts: SlottingAlert[] = [];
  if (pendingCount > 0) alerts.push({ id: "pending", severity: "warning", text: `${pendingCount} منتج بلا موقع — بانتظار التسكين` });
  if (!layout) return alerts;
  const usedKg: Record<string, number> = {};
  for (const loc of locations) {
    usedKg[loc.binId] = (usedKg[loc.binId] || 0) + 1;
  }
  for (const bin of allBins(layout)) {
    if ((usedKg[bin.id] || 0) > 0 && bin.maxWeightKg < 50) {
      alerts.push({ id: `w-${bin.id}`, severity: "danger", text: `الباكية ${bin.code} قاربت حد الوزن` });
    }
  }
  const bins = allBins(layout);
  if (bins.length && locations.length / bins.length > 0.85) {
    alerts.push({ id: "full", severity: "warning", text: "المخزن يقترب من الامتلاء" });
  }
  return alerts.slice(0, 8);
}

export function exportSlottingExcel(layout: WarehouseLayout, locations: ProductLocation[]) {
  downloadExcelTable({
    filename: `slotting-${layout.name}-${new Date().toISOString().slice(0, 10)}`,
    sheetName: "تسكين",
    columns: ["المنتج", "الكود", "الباكية", "الكمية"],
    rows: locations.map((l) => [l.name, l.sku, findBin(layout, l.binId)?.bin.code || l.binId, l.qty]),
  });
}

export function layoutUtilization(layout: WarehouseLayout, locations: ProductLocation[]): number {
  const bins = allBins(layout);
  const cap = bins.reduce((s, b) => s + (b.maxVolumeMm3 || volumeMm3(b.lengthMm, b.widthMm, b.heightMm)), 0) || 1;
  const used = locations.length * 1e6;
  return Math.min(100, (used / cap) * 100);
}

export function farFastItems(layout: WarehouseLayout, locations: ProductLocation[]): string[] {
  const doorDist = (binId: string) => {
    const bin = findBin(layout, binId)?.bin;
    return bin ? pickDistanceMm(layout, bin) : 0;
  };
  const ranked = [...locations].sort((a, b) => doorDist(b.binId) - doorDist(a.binId));
  return ranked.slice(0, 3).map((l) => l.name);
}
