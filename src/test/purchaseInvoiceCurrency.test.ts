import { beforeEach, describe, expect, it } from "vitest";
import {
  formatInvoiceAmount,
  purchaseInvoiceKindOf,
  purchaseInvoiceMoneyView,
  resolvePurchaseInvoiceCurrency,
  type PurchaseInvoiceRow,
} from "@/lib/purchaseInvoicesStorage";
import {
  CURRENCY_RATES_KEY,
  egpToInvoiceAmount,
  invoiceAmountToEgp,
} from "@/lib/currencyRatesStorage";
import { validateTierSaleVsPurchase } from "@/lib/salesGroupsStorage";
import type { CatalogProduct } from "@/lib/productCatalogStorage";

function localInvoice(partial: Partial<PurchaseInvoiceRow> = {}): PurchaseInvoiceRow {
  return {
    id: "PO-1440",
    supplier: "مورد محلي",
    currency: "USD",
    amountForeign: "1,440",
    subtotalEGP: 77760,
    tax: 0,
    amountEGP: "77,760",
    date: "2027-01-01",
    shippingType: "",
    status: "unpaid",
    confirmed: false,
    invoiceKind: "local",
    ...partial,
  };
}

describe("purchase invoice currency separation", () => {
  it("locks Egyptian invoices to EGP even if supplier/stored currency is USD", () => {
    expect(resolvePurchaseInvoiceCurrency("local", "USD", "USD")).toBe("EGP");
    expect(resolvePurchaseInvoiceCurrency("import", "USD", "EGP")).toBe("USD");
    expect(resolvePurchaseInvoiceCurrency("import", undefined, "CNY")).toBe("CNY");
  });

  it("treats invoices without kind and without shipping as local EGP", () => {
    expect(purchaseInvoiceKindOf({ currency: "USD" })).toBe("local");
    expect(purchaseInvoiceKindOf({ shippingType: "FOB" })).toBe("import");
  });

  it("shows a 1440 EGP local invoice as EGP, not USD with a converted equivalent", () => {
    const view = purchaseInvoiceMoneyView(localInvoice());
    expect(view.currency).toBe("EGP");
    expect(view.showFx).toBe(false);
    expect(view.invoiceAmount).toBe(1440);
    expect(view.egpAmount).toBe(1440);
    expect(formatInvoiceAmount(view.invoiceAmount, view.currency)).toContain("ج.م");
    expect(formatInvoiceAmount(view.invoiceAmount, view.currency)).not.toContain("USD");
  });

  it("keeps import USD amounts in USD and EGP equivalent separate", () => {
    const view = purchaseInvoiceMoneyView({
      id: "PO-IMP",
      supplier: "Guangzhou",
      currency: "USD",
      amountForeign: "1,440",
      subtotalEGP: 72720,
      tax: 0,
      amountEGP: "72,720",
      date: "2027-01-01",
      shippingType: "FOB",
      status: "unpaid",
      confirmed: false,
      invoiceKind: "import",
      exchangeRate: 50.5,
    });
    expect(view.currency).toBe("USD");
    expect(view.showFx).toBe(true);
    expect(view.invoiceAmount).toBe(1440);
    expect(view.egpAmount).toBe(72720);
    expect(formatInvoiceAmount(view.invoiceAmount, view.currency)).toContain("USD");
    expect(formatInvoiceAmount(view.egpAmount, "EGP")).toContain("ج.م");
  });
});

describe("import invoice converts catalog EGP prices into USD", () => {
  beforeEach(() => {
    localStorage.setItem(
      CURRENCY_RATES_KEY,
      JSON.stringify([
        {
          code: "USD",
          name: "دولار",
          nameEn: "USD",
          symbol: "$",
          buyRate: 54,
          sellRate: 54,
          centralRate: 54,
          lastUpdate: "2027-01-01",
          change: 0,
        },
      ]),
    );
  });

  it("does not relabel 60 ج.م as 60 USD", () => {
    expect(egpToInvoiceAmount(60, "USD")).toBeCloseTo(1.1111, 4);
    expect(egpToInvoiceAmount(1440, "USD")).toBeCloseTo(26.6667, 4);
    expect(egpToInvoiceAmount(60, "EGP")).toBe(60);
  });

  it("round-trips carton total 1440 ج.م through USD", () => {
    const usd = egpToInvoiceAmount(1440, "USD");
    expect(invoiceAmountToEgp(usd, "USD")).toBe(1440);
  });

  it("formats USD and EGP separately", () => {
    expect(formatInvoiceAmount(26.6667, "USD")).toContain("USD");
    expect(formatInvoiceAmount(26.6667, "USD")).not.toContain("ج.م");
    expect(formatInvoiceAmount(1440, "EGP")).toContain("ج.م");
    expect(formatInvoiceAmount(1440, "EGP")).not.toContain("USD");
  });
});

describe("tier prices can be typed in any order", () => {
  it("still rejects a finished sale below purchase, without blocking partial digits in the UI", () => {
    const group = { id: "sg-retail", name: "قطاعى", active: true, sortOrder: 1 };
    const product = {
      id: "P-1",
      nameAr: "منتج",
      sku: "SKU-1",
      tierPurchasePrices: { "sg-retail": 50 },
      tierPrices: { "sg-retail": 1 },
    } as CatalogProduct;
    const check = validateTierSaleVsPurchase(product, group);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.purchase).toBe(50);
  });
});
