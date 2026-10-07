import { beforeEach, describe, expect, it } from "vitest";
import { partyLiveBalance } from "@/lib/partyLedger";
import { getSupplierOpening, nextSupplierId, type Supplier } from "@/lib/suppliersStorage";
import { supplierBalanceView, supplierInvoiceAccountDisplay } from "@/lib/partyBalanceDisplay";

function supplier(partial: Partial<Supplier> = {}): Supplier {
  return {
    id: "SUP-100",
    name: "مورد اختبار",
    country: "مصر",
    phone: "",
    currency: "USD",
    balance: "0",
    openingBalance: "0",
    status: "active",
    ...partial,
  };
}

describe("supplier live balance", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts a new supplier at zero and ignores leftover display balance", () => {
    expect(getSupplierOpening(supplier({ openingBalance: "0", balance: "-25,000" }))).toBe(0);
    expect(getSupplierOpening(supplier({ openingBalance: "", balance: "25000" }))).toBe(0);
    expect(getSupplierOpening(supplier({ openingBalance: "1500" }))).toBe(1500);
  });

  it("does not reuse seed supplier ids", () => {
    expect(nextSupplierId([])).toBe("SUP-005");
    expect(nextSupplierId([], ["SUP-001", "SUP-012"])).toBe("SUP-013");
  });

  it("ignores the demo Guangzhou journal on SUP-001", () => {
    localStorage.setItem(
      "erp_journal_entries_v3",
      JSON.stringify([
        {
          id: "JE-003",
          date: "2026-03-20",
          description: "فاتورة شراء - مورد صيني",
          reference: "PO-001",
          referenceType: "purchase_invoice",
          partyType: "supplier",
          partyId: "SUP-001",
          partyName: "Guangzhou Trading Co.",
          lines: [
            { accountCode: "511", accountName: "مشتريات بضاعة", debit: 1225000, credit: 0 },
            { accountCode: "321", accountName: "الموردون", debit: 0, credit: 1225000 },
          ],
          createdAt: "2026-03-20T14:00:00",
          status: "posted",
        },
      ]),
    );
    expect(partyLiveBalance("supplier", "SUP-001", 0)).toBe(0);
  });

  it("adds a real purchase invoice to the selected supplier only", () => {
    localStorage.setItem(
      "erp_journal_entries_v3",
      JSON.stringify([
        {
          id: "JE-220",
          date: "2026-09-26",
          description: "فاتورة شراء - pxl",
          reference: "PO-220",
          referenceType: "purchase_invoice",
          partyType: "supplier",
          partyId: "SUP-005",
          partyName: "pxl",
          lines: [
            { accountCode: "511", accountName: "مشتريات بضاعة", debit: 49000, credit: 0 },
            { accountCode: "321", accountName: "الموردون", debit: 0, credit: 49000 },
          ],
          createdAt: "2026-09-26T08:00:00",
          status: "posted",
        },
      ]),
    );
    expect(partyLiveBalance("supplier", "SUP-005", 0)).toBe(49000);
    expect(partyLiveBalance("supplier", "SUP-006", 0)).toBe(0);
  });

  it("credit purchase increases what we owe the supplier (له)", () => {
    localStorage.setItem(
      "erp_journal_entries_v3",
      JSON.stringify([
        {
          id: "JE-500",
          date: "2026-10-03",
          description: "فاتورة شراء آجلة",
          reference: "PO-500",
          referenceType: "purchase_invoice",
          partyType: "supplier",
          partyId: "SUP-100",
          partyName: "مورد اختبار",
          lines: [
            { accountCode: "131", accountName: "المخزون", debit: 500, credit: 0 },
            { accountCode: "321", accountName: "الموردون", debit: 0, credit: 500 },
          ],
          createdAt: "2026-10-03T10:00:00",
          status: "posted",
        },
      ]),
    );
    const live = partyLiveBalance("supplier", "SUP-100", 1000);
    expect(live).toBe(1500);
    const view = supplierBalanceView(live);
    expect(view.label).toBe("له");
    expect(view.amount).toBe(1500);
    const sides = supplierInvoiceAccountDisplay(live);
    expect(sides.owedToCustomer).toBe(1500);
    expect(sides.owedByCustomer).toBe(0);
  });
});
