import { loadInventory } from "@/lib/inventoryStorage";
import { loadWarehouses, saveWarehouses, notifyWarehousesUpdated } from "@/lib/warehouses";

/** إعادة حساب الإشغال من كميات المخزون الفعلية */
export function recomputeWarehouseOccupancy() {
  const inv = loadInventory([]);
  const warehouses = loadWarehouses();

  const next = warehouses.map((w) => {
    const code = String(w.code || "").toUpperCase();
    const id = String(w.id || "");
    const used = inv.reduce((sum, row) => {
      const q = Number(row.qty) || 0;
      if (q <= 0) return sum;
      const rowCode = String(row.warehouseCode || "").toUpperCase();
      const matchName = Boolean(w.name && row.warehouseName === w.name);
      const matchCode =
        Boolean(rowCode) &&
        (rowCode === code || row.warehouseCode === w.id || rowCode === id.toUpperCase());
      return matchName || matchCode ? sum + q : sum;
    }, 0);
    return { ...w, used };
  });

  saveWarehouses(next);
  notifyWarehousesUpdated();
  return next;
}
