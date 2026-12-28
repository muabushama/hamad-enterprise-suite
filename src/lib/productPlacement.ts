import {
  catalogUnplacedQty,
  loadCatalog,
  markProductPlaced,
  saveCatalog,
  type CatalogProduct,
} from "@/lib/productCatalogStorage";
import {
  dispenseStock,
  getUnplacedQty,
  loadUnplacedInventoryRows,
  receiveStock,
} from "@/lib/stockMovementsStorage";
import { resolveProductSku } from "@/lib/inventorySync";
import { upsertProductLocationFromPlacement } from "@/lib/slotting/layoutStorage";
import { recomputeWarehouseOccupancy } from "@/lib/warehouseOccupancy";

export type ProductPlacementLine = {
  warehouseName: string;
  warehouseId?: string;
  warehouseCode?: string;
  roomName?: string;
  bayName?: string;
  columnName?: string;
  shelfName?: string;
  qty: number;
  salePrice?: number;
  note?: string;
};

function pullFromUnplaced(sku: string, productName: string, qty: number, refId: string): number {
  let remaining = qty;
  for (const row of loadUnplacedInventoryRows(sku)) {
    if (remaining <= 0) break;
    const move = Math.min(remaining, Number(row.qty) || 0);
    if (move <= 0) continue;
    dispenseStock({
      sku,
      productName,
      qty: move,
      refType: "adjustment",
      refId: `${refId}-OUT`,
      warehouseId: row.warehouseCode,
      warehouseName: row.warehouseName,
      roomName: row.roomName,
      bayName: row.bayName,
      columnName: row.columnName,
      shelfName: row.shelfName,
      note: "نقل من استلام شراء إلى التسكين",
    });
    remaining -= move;
  }
  return qty - remaining;
}

/** تسكين كمية على مكان واحد أو أكتر. المنتج يتشال من قائمة الانتظار لما الكمية غير المحددة توصل صفر. */
export function placeCatalogProduct(product: CatalogProduct, lines: ProductPlacementLine[]) {
  const valid = lines.filter((l) => l.warehouseName && l.qty > 0);
  if (!valid.length) throw new Error("حدد مكاناً واحداً على الأقل وكمية صحيحة");
  const sku = resolveProductSku(product);
  const stamp = Date.now().toString(36);
  let placed = 0;
  for (const [i, line] of valid.entries()) {
    const refId = `PLACE-${product.id}-${stamp}-${i}`;
    const moved = pullFromUnplaced(sku, product.nameAr, line.qty, refId);
    receiveStock({
      sku,
      productName: product.nameAr,
      qty: line.qty,
      refType: moved > 0 ? "transfer" : "opening",
      refId: `${refId}-IN`,
      warehouseId: line.warehouseCode || line.warehouseId,
      warehouseName: line.warehouseName,
      roomName: line.roomName,
      bayName: line.bayName,
      columnName: line.columnName,
      shelfName: line.shelfName,
      salePrice: line.salePrice,
      category: product.categoryPath || product.subCategory || "غير مصنف",
      unit: product.unitPiece || product.preferredUnit || "قطعة",
      note:
        line.note ||
        `تسكين: ${line.warehouseName} ← ${line.roomName || "—"} ← ${line.bayName || "—"} ← ${line.columnName || "—"} ← ${line.shelfName || "—"}`,
    });
    upsertProductLocationFromPlacement({
      productId: product.id,
      sku,
      name: product.nameAr,
      warehouseId: line.warehouseId,
      warehouseName: line.warehouseName,
      roomName: line.roomName,
      bayName: line.bayName,
      columnName: line.columnName,
      shelfName: line.shelfName,
      qty: line.qty,
    });
    placed += line.qty;
  }
  const stillUnplaced = getUnplacedQty(sku);
  const catalogRows = loadCatalog();
  saveCatalog(
    catalogRows.map((p) =>
      p.id === product.id
        ? { ...p, showInSales: true, notForSale: false, pendingPlacement: stillUnplaced > 0 }
        : p
    )
  );
  if (stillUnplaced <= 0) markProductPlaced(product.id);
  recomputeWarehouseOccupancy();
  if (typeof window !== "undefined") window.dispatchEvent(new Event("erp-product-locations-updated"));
  void import("@/lib/cloudSync").then((m) => m.flushCloudSyncNow()).catch(() => {});
  return { placed, stillUnplaced, remainingHint: catalogUnplacedQty({ ...product, pendingPlacement: stillUnplaced > 0 }) };
}
