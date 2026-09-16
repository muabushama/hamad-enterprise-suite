import { getJournalEntries } from "@/lib/journalEntries";
import { loadInventory } from "@/lib/inventoryStorage";
import {
  DEFAULT_CATALOG,
  getDefaultPurchaseAmount,
  getDefaultSaleAmount,
  loadCatalog,
} from "@/lib/productCatalogStorage";
import {
  loadPurchaseInvoices,
  loadSalesInvoices,
  loadSalesReturns,
} from "@/lib/commercialStorage";

/** قيمة المخزون بالتكلفة وبسعر البيع — الكمية وحدها ليست مبلغاً. */
function valueInventory(): { atCost: number; atSale: number } {
  const catalog = loadCatalog(DEFAULT_CATALOG);
  const bySku = new Map(catalog.map((p) => [p.sku || p.warehouseSku || p.id, p]));

  let atCost = 0;
  let atSale = 0;
  for (const row of loadInventory()) {
    const qty = Number(row.qty) || 0;
    if (qty <= 0) continue;
    const product = bySku.get(row.productCode || row.id) ?? bySku.get(row.id);
    const cost = product ? getDefaultPurchaseAmount(product) : 0;
    const sale = Number(row.salePrice) || (product ? getDefaultSaleAmount(product) : 0);
    atCost += qty * cost;
    atSale += qty * sale;
  }
  return { atCost, atSale };
}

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
  // كانت قيمة المخزون تساوي مجموع الكميات: 150 قطعة تُقرأ كـ 150 ج.م.
  const { atCost, atSale } = valueInventory();
  const openingPurchase = atCost;
  const openingSale = atSale;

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
