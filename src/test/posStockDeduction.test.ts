import { beforeEach, describe, expect, it } from "vitest";
import {
  applySalesInvoiceStock,
  assertSalesStockAvailable,
} from "@/lib/invoiceStockOps";
import { getAvailableQty, getItemQty, loadStockMovements } from "@/lib/stockMovementsStorage";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { getSellableQty } from "@/lib/salesHoldStorage";
import { adjustCustomerWallet } from "@/lib/customersStorage";
import { adjustSupplierWallet } from "@/lib/suppliersStorage";
import { loadCustomerSuppliers, saveCustomerSuppliers } from "@/lib/customerSuppliersStorage";

const SKU = "POS-SKU-1";
const SALE_SKU = "SALE-CODE";
const WH_SKU = "WH-CODE";

function product(partial: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: partial.id || "P-POS-1",
    nameAr: partial.nameAr || "صنف نقطة بيع",
    sku: partial.sku || SKU,
    warehouseSku: partial.warehouseSku || SKU,
    openingQty: partial.openingQty ?? 10,
    ...partial,
  } as CatalogProduct;
}

function inv(sku: string, qty: number): InventoryItem {
  return {
    id: `ITM-${sku}`,
    productCode: sku,
    warehouseCode: "MK000",
    name: sku,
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

describe("POS first sale deducts inventory without prior movements", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCatalog([product({ openingQty: 10 })]);
    saveInventory([inv(SKU, 10)]);
  });

  it("shows snapshot qty before any movement, then drops immediately after the first invoice", () => {
    expect(loadStockMovements()).toHaveLength(0);
    expect(getItemQty(SKU)).toBe(10);
    expect(getSellableQty(SKU)).toBe(10);

    applySalesInvoiceStock({
      invoiceId: "POS-INV-1",
      items: [{ sku: SKU, name: "صنف نقطة بيع", qty: 3 }],
    });

    expect(getItemQty(SKU)).toBe(7);
    expect(getAvailableQty(SKU)).toBe(7);
    expect(getSellableQty(SKU)).toBe(7);
    expect(loadStockMovements().some((m) => m.refType === "sales_invoice" && m.qtyOut === 3)).toBe(true);
  });

  it("reaches zero after selling the remainder and blocks a further sale", () => {
    applySalesInvoiceStock({
      invoiceId: "POS-INV-1",
      items: [{ sku: SKU, name: "صنف نقطة بيع", qty: 10 }],
    });
    expect(getItemQty(SKU)).toBe(0);
    expect(getSellableQty(SKU)).toBe(0);

    expect(() =>
      assertSalesStockAvailable([{ sku: SKU, name: "صنف نقطة بيع", qty: 1 }])
    ).toThrow(/غير متاح/);

    expect(() =>
      applySalesInvoiceStock({
        invoiceId: "POS-INV-2",
        items: [{ sku: SKU, name: "صنف نقطة بيع", qty: 1 }],
      })
    ).toThrow();
  });

  it("does not resurrect catalog openingQty after stock hits zero", () => {
    applySalesInvoiceStock({
      invoiceId: "POS-INV-1",
      items: [{ sku: SKU, name: "صنف نقطة بيع", qty: 10 }],
    });
    expect(getAvailableQty(SKU)).toBe(0);
  });
});

describe("SKU aliases (sale sku vs warehouse sku)", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCatalog([
      product({
        id: "P-ALIAS",
        sku: SALE_SKU,
        warehouseSku: WH_SKU,
        openingQty: 5,
      }),
    ]);
    saveInventory([inv(WH_SKU, 5)]);
  });

  it("deducts when the POS line uses the sale sku and stock is stored under warehouseSku", () => {
    expect(getItemQty(SALE_SKU)).toBe(5);
    applySalesInvoiceStock({
      invoiceId: "POS-ALIAS-1",
      items: [{ sku: SALE_SKU, productId: "P-ALIAS", name: "صنف نقاط", qty: 2 }],
    });
    expect(getItemQty(SALE_SKU)).toBe(3);
    expect(getItemQty(WH_SKU)).toBe(3);
  });
});

describe("hybrid party wallets", () => {
  beforeEach(() => {
    localStorage.clear();
    saveCustomerSuppliers([
      {
        id: "CS-001",
        name: "كيان مشترك",
        status: "active",
        phone: "0100",
      },
    ]);
  });

  it("credits a customer-supplier id that is not in the customers list", () => {
    expect(adjustCustomerWallet("CS-001", 400)).toBe(400);
    expect(loadCustomerSuppliers()[0].walletBalanceCustomer).toBe(400);
  });

  it("credits the supplier side of the same hybrid entity", () => {
    expect(adjustSupplierWallet("CS-001", 250)).toBe(250);
    expect(loadCustomerSuppliers()[0].walletBalanceSupplier).toBe(250);
  });
});
