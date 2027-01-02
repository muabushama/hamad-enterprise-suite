import { beforeEach, describe, expect, it } from "vitest";
import { commitPosSale } from "@/lib/posSaleCommit";
import { getItemQty } from "@/lib/stockMovementsStorage";
import { getSellableQty, upsertLineHold, getSessionHolds } from "@/lib/salesHoldStorage";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { loadPosInvoiceRows } from "@/lib/posInvoicesStorage";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import type { SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import {
  approvePosDiscountRequest,
  loadPosDiscountRequests,
  posDiscountNeedsApproval,
  rejectPosDiscountRequest,
  submitPosDiscountRequest,
} from "@/lib/posDiscountRequestsStorage";

const SKU = "POS-DISC-SKU";

function product(): CatalogProduct {
  return {
    id: "P-DISC-1",
    nameAr: "صنف خصم",
    sku: SKU,
    warehouseSku: SKU,
    openingQty: 10,
  } as CatalogProduct;
}

function inv(): InventoryItem {
  return {
    id: `ITM-${SKU}`,
    productCode: SKU,
    warehouseCode: "MK000",
    name: SKU,
    category: "عام",
    origin: "—",
    warehouseName: "مخزن المحل",
    roomName: "غير محدد",
    bayName: "غير محدد",
    columnName: "عمود 1",
    shelfName: "غير محدد",
    qty: 10,
    unit: "قطعة",
    minQty: 0,
    status: "in_stock",
  };
}

function invoice(): SalesInvoiceRow {
  return {
    id: "POS-DISC-1",
    customerId: "C-POS",
    customer: "عميل نقدي",
    type: "قطاعي",
    subtotal: 200,
    discount: 20,
    tax: 0,
    amount: "180",
    date: "2026-12-06",
    status: "paid",
    confirmed: true,
    items: 1,
    salesperson: "كاشير",
    paidAmount: 180,
    channel: "pos",
    paymentMethod: "cash",
  };
}

describe("pos discount approval", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("erp_demo_data_cleared", "true");
    localStorage.setItem("erp_accounts_schema", "numeric-v7");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
    saveCatalog([product()]);
    saveInventory([inv()]);
  });

  it("needs approval only when there is a discount and the user is not admin", () => {
    expect(posDiscountNeedsApproval(0, false)).toBe(false);
    expect(posDiscountNeedsApproval(15, false)).toBe(true);
    expect(posDiscountNeedsApproval(15, true)).toBe(false);
  });

  it("does not accept the invoice until admin approves", async () => {
    upsertLineHold({ sessionId: "POSDISC-POS-DISC-1", lineId: "l1", sku: SKU, productName: "صنف خصم", qty: 2 });
    submitPosDiscountRequest({
      invoice: invoice(),
      items: [{ sku: SKU, productId: "P-DISC-1", name: "صنف خصم", qty: 2 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
      holdSessionId: "POSDISC-POS-DISC-1",
      requestedBy: "كاشير",
    });
    expect(loadPosInvoiceRows()).toHaveLength(0);
    expect(getItemQty(SKU)).toBe(10);
    expect(getSessionHolds("POSDISC-POS-DISC-1")).toHaveLength(1);

    await approvePosDiscountRequest("POS-DISC-1", "أدمن");
    expect(loadPosInvoiceRows().some((r) => r.id === "POS-DISC-1" && r.confirmed)).toBe(true);
    expect(getItemQty(SKU)).toBe(8);
    expect(loadPosDiscountRequests()[0]?.status).toBe("approved");
    expect(getSessionHolds("POSDISC-POS-DISC-1")).toHaveLength(0);
  });

  it("reject does not create an invoice and releases the hold", () => {
    upsertLineHold({ sessionId: "POSDISC-POS-DISC-1", lineId: "l1", sku: SKU, productName: "صنف خصم", qty: 2 });
    submitPosDiscountRequest({
      invoice: invoice(),
      items: [{ sku: SKU, productId: "P-DISC-1", name: "صنف خصم", qty: 2 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
      holdSessionId: "POSDISC-POS-DISC-1",
      requestedBy: "كاشير",
    });
    rejectPosDiscountRequest("POS-DISC-1", "أدمن");
    expect(loadPosInvoiceRows()).toHaveLength(0);
    expect(getItemQty(SKU)).toBe(10);
    expect(getSellableQty(SKU)).toBe(10);
    expect(loadPosDiscountRequests()[0]?.status).toBe("rejected");
  });

  it("sale without discount still commits immediately", async () => {
    await commitPosSale({
      invoice: { ...invoice(), discount: 0, amount: "200", paidAmount: 200, id: "POS-NODISC" },
      items: [{ sku: SKU, productId: "P-DISC-1", name: "صنف خصم", qty: 1 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
    });
    expect(loadPosInvoiceRows().some((r) => r.id === "POS-NODISC")).toBe(true);
    expect(getItemQty(SKU)).toBe(9);
  });
});
