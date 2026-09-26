import { beforeEach, describe, expect, it } from "vitest";
import { customerArOpening, getCustomerAccountSummary, type Customer } from "@/lib/customersStorage";
import { parseAmount, localIsoDate } from "@/lib/invoiceFormUtils";
import { convertSupplierOpening } from "@/lib/suppliersStorage";
import { posInvoiceAmount } from "@/lib/posInvoicesStorage";

function customer(opening: string): Customer {
  return {
    id: "C-TEST",
    name: "عميل اختبار",
    type: "B2C",
    category: "قطاعي",
    phone: "010",
    balance: "0",
    openingBalance: opening,
    status: "active",
    salesperson: "اختبار",
    walletBalance: 0,
  };
}

describe("customer opening and POS money helpers", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("treats a positive opening balance as credit in the customer favor", () => {
    expect(customerArOpening(customer("15000"))).toBe(-15000);
    const afterInvoice = customerArOpening(customer("15000")) + 10000;
    const summary = getCustomerAccountSummary(customer("15000"), afterInvoice);
    expect(summary.owedByCustomer).toBe(0);
    expect(summary.owedToCustomer).toBe(5000);
  });

  it("adds unpaid invoice remainder as customer debt", () => {
    const openingAr = customerArOpening(0);
    const afterInvoice = openingAr + 10000;
    const afterPartialPay = afterInvoice - 4000;
    const summary = getCustomerAccountSummary(customer("0"), afterPartialPay);
    expect(summary.owedByCustomer).toBe(6000);
    expect(summary.owedToCustomer).toBe(0);
  });

  it("sends standalone overpayment to credit / wallet", () => {
    const afterPay = customerArOpening(0) + 10000 - 11000;
    const summary = getCustomerAccountSummary({ ...customer("0"), walletBalance: 0 }, afterPay);
    expect(summary.owedByCustomer).toBe(0);
    expect(summary.owedToCustomer).toBe(1000);
  });

  it("parses arabic and grouped invoice amounts", () => {
    expect(parseAmount("1,250")).toBe(1250);
    expect(parseAmount("١٬٢٥٠")).toBe(1250);
    expect(posInvoiceAmount({ amount: "", subtotal: 800, discount: 50, tax: 0 })).toBe(750);
    expect(localIsoDate(new Date(2026, 8, 26, 3, 0, 0))).toBe("2026-09-26");
  });

  it("converts supplier opening when currency changes instead of mixing units", () => {
    const egp = convertSupplierOpening(1000, "USD", "EGP");
    expect(egp).toBeGreaterThan(1000);
    expect(convertSupplierOpening(egp, "EGP", "USD")).toBeCloseTo(1000, 0);
  });
});
