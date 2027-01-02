import { beforeEach, describe, expect, it } from "vitest";
import { commitPosSale, loadTreasuryTransactions } from "@/lib/posSaleCommit";
import { getJournalEntries } from "@/lib/journalEntries";
import { getSellableQty } from "@/lib/salesHoldStorage";
import { getItemQty } from "@/lib/stockMovementsStorage";
import { saveCatalog, type CatalogProduct } from "@/lib/productCatalogStorage";
import { saveInventory, type InventoryItem } from "@/lib/inventoryStorage";
import { loadPosInvoiceRows } from "@/lib/posInvoicesStorage";
import { loadSalesInvoiceRows, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { chartOfAccountsSeed } from "@/lib/chartOfAccounts";
import { patchPosLiveQty, readPosLiveQty } from "@/lib/posLiveStock";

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

function invoice(partial: Partial<SalesInvoiceRow> = {}): SalesInvoiceRow {
  return {
    id: "POS-001-TEST",
    customerId: "C-POS",
    customer: "عميل نقدي",
    type: "قطاعي",
    subtotal: 200,
    discount: 0,
    tax: 0,
    amount: "200",
    date: "2026-10-04",
    status: "paid",
    confirmed: true,
    items: 1,
    salesperson: "نقطة البيع",
    statement: "فاتورة نقطة بيع",
    paidAmount: 200,
    channel: "pos",
    paymentMethod: "cash",
    ...partial,
  };
}

describe("commitPosSale", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("erp_demo_data_cleared", "true");
    localStorage.setItem("erp_accounts_schema", "numeric-v7");
    localStorage.setItem("erp_accounts_v3", JSON.stringify(chartOfAccountsSeed));
    saveCatalog([product({ openingQty: 10 })]);
    saveInventory([inv(SKU, 10)]);
  });

  it("saves invoice, deducts stock, posts cash receipt and treasury inbound", async () => {
    const result = await commitPosSale({
      invoice: invoice(),
      items: [{ sku: SKU, productId: "P-POS-1", name: "صنف نقطة بيع", qty: 2 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
    });

    expect(result.errors, result.errors.join(" | ")).toEqual([]);
    expect(result.journalPosted).toBe(true);
    expect(result.receiptPosted).toBe(true);
    expect(result.deducted).toBe(1);
    expect(result.remaining[0]?.remaining).toBe(8);
    expect(getSellableQty(SKU)).toBe(8);
    expect(getItemQty(SKU)).toBe(8);

    expect(loadPosInvoiceRows().some((r) => r.id === "POS-001-TEST")).toBe(true);
    expect(loadSalesInvoiceRows().some((r) => r.id === "POS-001-TEST" && r.channel === "pos")).toBe(true);

    const journals = getJournalEntries();
    expect(journals.some((j) => j.reference === "POS-001-TEST" && j.referenceType === "sales_invoice")).toBe(true);
    const receipt = journals.find((j) => j.reference === "PAY-POS-001-TEST" && j.referenceType === "receipt");
    expect(receipt).toBeTruthy();
    expect(receipt?.lines.some((l) => l.accountCode === "1461" && l.debit === 200)).toBe(true);

    const treasury = loadTreasuryTransactions();
    expect(treasury.some((t) => t.id === "TXN-POS-001-TEST" && t.type === "وارد" && t.payVia === "cash")).toBe(true);

    const patched = patchPosLiveQty({}, result.remaining);
    expect(readPosLiveQty(patched, SKU, "P-POS-1")).toBe(8);
  });

  it("rejects a line without sku and does not save", async () => {
    await expect(
      commitPosSale({
        invoice: invoice({ id: "POS-NO-SKU" }),
        items: [{ name: "صنف بلا كود", qty: 1 }],
        customer: { id: "C-POS", name: "عميل نقدي" },
      })
    ).rejects.toThrow(/غير مربوط/);
    expect(loadPosInvoiceRows()).toHaveLength(0);
    expect(getSellableQty(SKU)).toBe(10);
  });

  it("deducts alias sale sku against warehouse sku", async () => {
    saveCatalog([
      product({
        id: "P-ALIAS",
        sku: SALE_SKU,
        warehouseSku: WH_SKU,
        openingQty: 5,
      }),
    ]);
    saveInventory([inv(WH_SKU, 5)]);
    const result = await commitPosSale({
      invoice: invoice({ id: "POS-ALIAS", paidAmount: 50, amount: "50", subtotal: 50 }),
      items: [{ sku: SALE_SKU, productId: "P-ALIAS", name: "صنف نقاط", qty: 2 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
    });
    expect(result.remaining[0]?.remaining).toBe(3);
    expect(getSellableQty(SALE_SKU)).toBe(3);
    expect(getSellableQty(WH_SKU)).toBe(3);
  });

  it("posts card payment to the bank account", async () => {
    await commitPosSale({
      invoice: invoice({ id: "POS-CARD", paymentMethod: "card" }),
      items: [{ sku: SKU, productId: "P-POS-1", name: "صنف نقطة بيع", qty: 1 }],
      customer: { id: "C-POS", name: "عميل نقدي" },
    });
    const receipt = getJournalEntries().find((j) => j.reference === "PAY-POS-CARD");
    expect(receipt?.lines.some((l) => l.accountCode === "1462" && l.debit === 200)).toBe(true);
    expect(loadTreasuryTransactions().some((t) => t.id === "TXN-POS-CARD" && t.payVia === "bank")).toBe(true);
  });
});
