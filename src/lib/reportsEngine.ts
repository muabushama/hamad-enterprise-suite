import { getJournalEntries } from "@/lib/journalEntries";
import { loadInventory } from "@/lib/inventoryStorage";
import {
  loadPurchaseInvoices,
  loadSalesInvoices,
  loadSalesReturns,
} from "@/lib/commercialStorage";

function sumPosted(prefix: string, debitMinusCredit: boolean): number {
  const entries = getJournalEntries().filter((e) => e.status === "posted");
  let total = 0;
  entries.forEach((e) =>
    e.lines.forEach((l) => {
      if (!l.accountCode.startsWith(prefix)) return;
      total += debitMinusCredit ? l.debit - l.credit : l.credit - l.debit;
    })
  );
  return total;
}

export function buildProfitLossReport() {
  const inventory = loadInventory();
  const openingPurchase = inventory.reduce((s, i) => s + (i.qty || 0), 0);
  const openingSale = openingPurchase;

  const sales = loadSalesInvoices();
  const purchases = loadPurchaseInvoices();
  const returns = loadSalesReturns();

  const totalSales = sales.reduce((s, x) => s + x.subtotal, 0);
  const totalSalesWithTax = sales.reduce((s, x) => s + x.total, 0);
  const totalPurchases = purchases.reduce((s, x) => s + x.subtotal, 0);
  const totalPurchaseReturns = 0;
  const salesDiscounts = sales.reduce((s, x) => s + x.discount, 0);
  const salesReturns = returns.reduce((s, x) => s + x.amount, 0);
  const purchaseDiscounts = purchases.reduce((s, x) => s + x.discount, 0);
  const salesShipping = sales.reduce((s, x) => s + x.shipping, 0);
  const purchaseShipping = purchases.reduce((s, x) => s + x.shipping + x.extraExpenses, 0);

  const revenueJournal = sumPosted("4", false);
  const expenseJournal = sumPosted("5", true);
  const cogsJournal = sumPosted("51", true);

  return {
    openingInventoryPurchase: openingPurchase,
    openingInventorySale: openingSale,
    closingInventoryPurchase: openingPurchase,
    closingInventorySale: openingSale,
    totalPurchasesExTax: totalPurchases,
    totalSalesExTax: totalSales,
    totalSalesWithTax,
    currentInventoryTotal: openingPurchase,
    purchaseShippingFees: purchaseShipping,
    purchaseExtraExpenses: purchases.reduce((s, x) => s + x.extraExpenses, 0),
    salesShippingFees: salesShipping,
    salesExtraExpenses: sales.reduce((s, x) => s + x.extraExpenses, 0),
    recoveredInventory: 0,
    purchaseReturns: totalPurchaseReturns,
    purchaseDiscountTotal: purchaseDiscounts,
    salesDiscountTotal: salesDiscounts,
    customerRewards: 0,
    salesReturnsTotal: salesReturns,
    revenueJournal,
    expenseJournal,
    cogsJournal,
    netIncome: revenueJournal - expenseJournal,
  };
}

export function buildPurchasesReport() {
  const rows = loadPurchaseInvoices();
  return {
    totalPurchases: rows.reduce((s, r) => s + r.subtotal, 0),
    totalWithTax: rows.reduce((s, r) => s + r.total, 0),
    totalReturnsPaid: 0,
    payableDue: rows.reduce((s, r) => s + (r.total - r.paid), 0),
    count: rows.length,
  };
}

export function buildSalesReport() {
  const rows = loadSalesInvoices();
  return {
    totalSales: rows.reduce((s, r) => s + r.subtotal, 0),
    totalWithTax: rows.reduce((s, r) => s + r.total, 0),
    totalReturnsPaid: loadSalesReturns().reduce((s, r) => s + r.amount, 0),
    receivableDue: rows.reduce((s, r) => s + (r.total - r.paid), 0),
    count: rows.length,
  };
}
