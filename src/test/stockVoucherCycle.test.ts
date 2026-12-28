import { beforeEach, describe, expect, it } from "vitest";
import {
  applyGoodsReceiptStock,
  applyPurchaseInvoiceStock,
  applySalesInvoiceStock,
  purchaseAlreadyInStock,
} from "@/lib/invoiceStockOps";
import { getAvailableQty, getMovementsByRef } from "@/lib/stockMovementsStorage";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";

const SKU = "CYCLE-SKU-1";

function product(): CatalogProduct {
  return {
    id: "P-CYCLE-1",
    nameAr: "صنف دورة",
    sku: SKU,
    warehouseSku: SKU,
    openingQty: 0,
  } as CatalogProduct;
}

function inv(qty: number): InventoryItem {
  return {
    id: "ITM-CYCLE",
    productCode: SKU,
    warehouseCode: "MK000",
    name: "صنف دورة",
    category: "عام",
    origin: "—",
    warehouseName: "مخزن المحل",
    roomName: "غير محدد",
    bayName: "غير محدد",
    columnName: "عمود 1",
    shelfName: "غير محدد",
    qty,
    unit: "قطعة",
    minQty: 0,
    status: "in_stock",
  };
}

describe("purchase goods receipt then sales dispatch", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCatalog([product()]);
    saveInventory([inv(0)]);
  });

  it("does not double-receive when the purchase invoice already has stock", () => {
    applyPurchaseInvoiceStock({
      invoiceId: "PO-OLD",
      items: [{ sku: SKU, name: "صنف دورة", qty: 4 }],
    });
    expect(purchaseAlreadyInStock("PO-OLD")).toBe(true);
    expect(getAvailableQty(SKU)).toBe(4);

    const second = applyGoodsReceiptStock({
      receiptId: "GRN-001",
      purchaseInvoiceId: "PO-OLD",
      items: [{ sku: SKU, name: "صنف دورة", qty: 4 }],
    });
    expect(second).toBe(0);
    expect(getAvailableQty(SKU)).toBe(4);
    expect(getMovementsByRef("GRN-001", "goods_receipt")).toHaveLength(0);
  });

  it("receives on goods receipt then deducts on sales dispatch", () => {
    const received = applyGoodsReceiptStock({
      receiptId: "GRN-NEW",
      purchaseInvoiceId: "PO-NEW",
      items: [{ sku: SKU, name: "صنف دورة", qty: 10 }],
    });
    expect(received).toBe(1);
    expect(getAvailableQty(SKU)).toBe(10);
    expect(getMovementsByRef("GRN-NEW", "goods_receipt").some((m) => m.qtyIn === 10)).toBe(true);

    const sold = applySalesInvoiceStock({
      invoiceId: "INV-NEW",
      items: [{ sku: SKU, name: "صنف دورة", qty: 3 }],
    });
    expect(sold.deducted).toBe(1);
    expect(getAvailableQty(SKU)).toBe(7);
  });

  it("is idempotent on the same goods receipt", () => {
    applyGoodsReceiptStock({
      receiptId: "GRN-ONCE",
      items: [{ sku: SKU, name: "صنف دورة", qty: 2 }],
    });
    const again = applyGoodsReceiptStock({
      receiptId: "GRN-ONCE",
      items: [{ sku: SKU, name: "صنف دورة", qty: 2 }],
    });
    expect(again).toBe(0);
    expect(getAvailableQty(SKU)).toBe(2);
  });
});
