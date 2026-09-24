import { loadInventory } from "@/lib/inventoryStorage";
import { isUnplacedLocation } from "@/lib/placementLocation";
import { isSideBay, loadWarehouses, notifyWarehousesUpdated, saveWarehouses, slotCountInBay, type Warehouse } from "@/lib/warehouses";

export function warehouseSlotCapacity(w: Warehouse): number {
  let slots = 0;
  for (const room of w.rooms) {
    for (const bay of room.bays) {
      const count = slotCountInBay(bay);
      slots += count > 0 ? count : isSideBay(bay) ? 1 : 0;
    }
  }
  return slots;
}

export function warehouseEffectiveCapacity(w: Warehouse): number {
  return w.capacity > 0 ? w.capacity : warehouseSlotCapacity(w);
}

function inventoryMatchesWarehouse(w: Warehouse, row: { warehouseCode?: string; warehouseName?: string }): boolean {
  const code = String(w.code || "").toUpperCase();
  const id = String(w.id || "");
  const rowCode = String(row.warehouseCode || "").toUpperCase();
  const matchName = Boolean(w.name && row.warehouseName === w.name);
  const matchCode =
    Boolean(rowCode) && (rowCode === code || row.warehouseCode === w.id || rowCode === id.toUpperCase());
  return matchName || matchCode;
}

/** إعادة حساب الإشغال من الكميات المسكّنة فقط (بدون «غير محدد») */
export function recomputeWarehouseOccupancy() {
  const inv = loadInventory([]);
  const warehouses = loadWarehouses();

  const next = warehouses.map((w) => {
    const used = inv.reduce((sum, row) => {
      const q = Number(row.qty) || 0;
      if (q <= 0) return sum;
      if (isUnplacedLocation(row.bayName, row.shelfName)) return sum;
      if (!inventoryMatchesWarehouse(w, row)) return sum;
      return sum + q;
    }, 0);
    const capacity = w.capacity > 0 ? w.capacity : warehouseSlotCapacity(w);
    return { ...w, used, capacity: capacity || w.capacity };
  });

  saveWarehouses(next);
  notifyWarehousesUpdated();
  return next;
}
