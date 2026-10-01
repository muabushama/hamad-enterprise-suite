import { beforeEach, describe, expect, it } from "vitest";
import {
  needsOverpaymentDecision,
  resolvePayment,
  splitPayment,
} from "@/lib/overpaymentDecision";
import {
  partyBalanceView,
  supplierBalanceView,
  openingBalanceView,
} from "@/lib/partyBalanceDisplay";
import {
  adjustSupplierWallet,
  getSupplierWallet,
  loadSuppliers,
  saveSuppliers,
  type Supplier,
} from "@/lib/suppliersStorage";

function supplier(partial: Partial<Supplier> = {}): Supplier {
  return {
    id: "SUP-900",
    name: "مورد فائض",
    country: "مصر",
    phone: "",
    currency: "EGP",
    balance: "0",
    openingBalance: "0",
    status: "active",
    ...partial,
  };
}

describe("splitPayment / resolvePayment", () => {
  it("splits an exact payment without overpay", () => {
    expect(splitPayment(1000, 1000)).toEqual({ applied: 1000, overpay: 0 });
    expect(needsOverpaymentDecision(1000, 1000)).toBe(false);
  });

  it("splits a partial payment with no overpay", () => {
    expect(splitPayment(400, 1000)).toEqual({ applied: 400, overpay: 0 });
    expect(needsOverpaymentDecision(400, 1000)).toBe(false);
  });

  it("detects overpay and keeps the applied part capped at the due amount", () => {
    expect(splitPayment(1500, 1000)).toEqual({ applied: 1000, overpay: 500 });
    expect(needsOverpaymentDecision(1500, 1000)).toBe(true);
  });

  it("treats a payment with no due amount as pure overpay", () => {
    expect(splitPayment(300, 0)).toEqual({ applied: 0, overpay: 300 });
  });

  it("records the full amount for the wallet choice", () => {
    expect(resolvePayment(1500, 1000, "wallet")).toEqual({
      applied: 1000,
      overpay: 500,
      recorded: 1500,
      hasOverpay: true,
    });
  });

  it("drops the overpay for the ignore choice", () => {
    expect(resolvePayment(1500, 1000, "ignore")).toEqual({
      applied: 1000,
      overpay: 0,
      recorded: 1000,
      hasOverpay: true,
    });
  });

  it("ignores rounding noise below a piaster", () => {
    expect(needsOverpaymentDecision(1000.004, 1000)).toBe(false);
  });
});

describe("partyBalanceView", () => {
  it("never renders a negative amount", () => {
    expect(partyBalanceView(-1200).amount).toBe(1200);
    expect(partyBalanceView(1200).amount).toBe(1200);
  });

  it("marks a customer debt as عليه in red", () => {
    const view = partyBalanceView(1200);
    expect(view.label).toBe("عليه");
    expect(view.tone).toBe("danger");
    expect(view.text).toContain("عليه");
  });

  it("marks a customer credit as له in green", () => {
    const view = partyBalanceView(-1200);
    expect(view.label).toBe("له");
    expect(view.tone).toBe("success");
  });

  it("shows a zero balance as neutral", () => {
    expect(partyBalanceView(0).label).toBe("—");
    expect(partyBalanceView(0.004).tone).toBe("neutral");
  });

  it("flips the supplier ledger direction so a due amount reads له", () => {
    expect(supplierBalanceView(5000).label).toBe("له");
    expect(supplierBalanceView(5000).amount).toBe(5000);
    expect(supplierBalanceView(-5000).label).toBe("عليه");
  });

  it("reads a positive opening balance as a credit for the party", () => {
    expect(openingBalanceView(3000).label).toBe("له");
    expect(openingBalanceView(3000).amount).toBe(3000);
  });
});

describe("supplier wallet", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("starts at zero and never goes negative", () => {
    saveSuppliers([supplier()]);
    expect(getSupplierWallet(loadSuppliers()[0])).toBe(0);
    expect(adjustSupplierWallet("SUP-900", -500)).toBe(0);
  });

  it("accumulates and consumes advance credit", () => {
    saveSuppliers([supplier()]);
    expect(adjustSupplierWallet("SUP-900", 800)).toBe(800);
    expect(adjustSupplierWallet("SUP-900", 200)).toBe(1000);
    expect(adjustSupplierWallet("SUP-900", -400)).toBe(600);
    expect(getSupplierWallet(loadSuppliers()[0])).toBe(600);
  });

  it("leaves other suppliers untouched", () => {
    saveSuppliers([supplier(), supplier({ id: "SUP-901", name: "مورد تاني" })]);
    adjustSupplierWallet("SUP-900", 500);
    const rows = loadSuppliers();
    expect(getSupplierWallet(rows.find((s) => s.id === "SUP-900")!)).toBe(500);
    expect(getSupplierWallet(rows.find((s) => s.id === "SUP-901")!)).toBe(0);
  });
});
