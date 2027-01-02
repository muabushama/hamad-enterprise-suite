/**
 * فهرس بيانات النظام لشات AI — يقرأ المخازن الحالية كما هي ويبني لقطة موحّدة
 * (بدون أي قاعدة بيانات جديدة). كل أرقام الشات تأتي من هنا وليس من تخمين الموديل.
 */
import { loadSalesInvoiceRows, type SalesInvoiceRow } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows, loadPurchaseReturnRows } from "@/lib/purchaseInvoicesStorage";
import { loadSalesReturns } from "@/lib/commercialStorage";
import { loadCatalog, resolveProductBox, type CatalogProduct } from "@/lib/productCatalogStorage";
import { loadInventory } from "@/lib/inventoryStorage";
import { loadCustomers } from "@/lib/customersStorage";
import { loadSuppliers } from "@/lib/suppliersStorage";
import { loadReceipts } from "@/lib/receiptsStorage";
import { loadLoadingPlans, loadLoadingShipments } from "@/lib/container/loadPlanStorage";
import { loadEmployees } from "@/lib/employeesStorage";
import { loadAttendance } from "@/lib/attendanceStorage";
import { loadLeaves } from "@/lib/leavesStorage";
import { loadHrTasks } from "@/lib/hrTasksStorage";
import { loadCompanyProfile } from "@/lib/companyProfileStorage";
import { loadTreasuryTransactions } from "@/lib/posSaleCommit";
import { loadPosInvoiceRows } from "@/lib/posInvoicesStorage";

export type MoneyPoint = { month: string; value: number };

export type SaleFact = {
  id: string;
  date: string;
  month: string;
  customerId?: string;
  customer: string;
  type: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paid: number;
  due: number;
  cost: number;
  profit: number;
  itemCount: number;
  isReturn: boolean;
  status: string;
  lines: Array<{ sku: string; name: string; qty: number; total: number; cost: number }>;
};

export type PurchaseFact = {
  id: string;
  date: string;
  month: string;
  supplierId?: string;
  supplier: string;
  currency: string;
  subtotal: number;
  total: number;
  paid: number;
  due: number;
  isImport: boolean;
  lines: Array<{ sku: string; name: string; qty: number; unitPrice: number }>;
};

export type ProductFact = {
  productId: string;
  sku: string;
  name: string;
  categoryPath: string;
  qtySold: number;
  revenue: number;
  cost: number;
  profit: number;
  qtyPurchased: number;
  stockQty: number;
  stockValue: number;
  salePrice: number;
  purchasePrice: number;
  hasShippingDims: boolean;
  cbmPerUnit: number;
};

export type PartyFact = {
  id: string;
  name: string;
  invoices: number;
  total: number;
  paid: number;
  due: number;
  lastDate?: string;
};

export type SystemSnapshot = {
  builtAt: string;
  sales: SaleFact[];
  purchases: PurchaseFact[];
  products: ProductFact[];
  customers: PartyFact[];
  suppliers: PartyFact[];
  monthly: {
    sales: MoneyPoint[];
    purchases: MoneyPoint[];
    profit: MoneyPoint[];
    returns: MoneyPoint[];
    collections: MoneyPoint[];
  };
  totals: {
    salesCount: number;
    salesTotal: number;
    salesSubtotal: number;
    salesPaid: number;
    receivable: number;
    purchasesCount: number;
    purchasesTotal: number;
    payable: number;
    salesReturns: number;
    purchaseReturns: number;
    grossProfit: number;
    grossMarginPct: number;
    collections: number;
    stockQty: number;
    stockValue: number;
    productCount: number;
    customerCount: number;
    supplierCount: number;
    shipmentCount: number;
    planCount: number;
    firstDate?: string;
    lastDate?: string;
  };
  lowStock: Array<{ sku: string; name: string; qty: number; minQty: number }>;
  deadStock: Array<{ sku: string; name: string; qty: number; stockValue: number }>;
  companyName: string;
  employees: Array<{
    id: string;
    name: string;
    department: string;
    position: string;
    status: string;
    phone: string;
    salary: string;
  }>;
  attendanceToday: Array<{
    employeeId: string;
    name: string;
    department: string;
    checkIn: string;
    checkOut: string;
    status: string;
    location: string;
  }>;
  leaves: Array<{
    employeeName: string;
    type: string;
    from: string;
    to: string;
    days: number;
    status: string;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    assigneeName: string;
    status: string;
    dueDate: string;
    priority: string;
  }>;
  treasury: { count: number; total: number };
  posCount: number;
};

function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonthKey(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, (m || 1) - 1 + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** يستخرج YYYY-MM من أي صيغة تاريخ شائعة في النظام */
export function monthOf(date: string): string {
  const s = String(date || "").trim();
  if (!s) return "";
  const iso = s.match(/^(\d{4})-(\d{1,2})/);
  if (iso) return `${iso[1]}-${String(Number(iso[2])).padStart(2, "0")}`;
  const dmy = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
  if (dmy) return `${dmy[3]}-${String(Number(dmy[2])).padStart(2, "0")}`;
  const t = Date.parse(s);
  if (!Number.isNaN(t)) {
    const d = new Date(t);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }
  return "";
}
const num = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? "").replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

function addPoint(map: Map<string, number>, month: string, value: number) {
  if (!month) return;
  map.set(month, (map.get(month) ?? 0) + value);
}

function toSeries(map: Map<string, number>): MoneyPoint[] {
  const raw = [...map.entries()]
    .filter(([month]) => /^\d{4}-\d{2}$/.test(month))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, value]) => ({ month, value: Math.round(value * 100) / 100 }));
  if (raw.length <= 1) return raw;
  const lookup = new Map(raw.map((p) => [p.month, p.value]));
  const filled: MoneyPoint[] = [];
  let cursor = raw[0].month;
  const end = raw[raw.length - 1].month;
  while (cursor <= end) {
    filled.push({ month: cursor, value: lookup.get(cursor) ?? 0 });
    cursor = nextMonthKey(cursor);
  }
  return filled;
}

/** تكلفة سطر البيع — من costPrice المحفوظ، وإلا من آخر سعر شراء للمنتج */
function lineCost(
  item: { sku?: string; name: string; qty: number; costPrice?: number },
  costBySku: Map<string, number>
): number {
  const unit = item.costPrice && item.costPrice > 0 ? item.costPrice : costBySku.get(item.sku ?? "") ?? 0;
  return unit * (item.qty || 0);
}

let cache: { snapshot: SystemSnapshot; at: number } | null = null;

/** يبني اللقطة (بكاش قصير لأن القراءة من localStorage متكررة) */
export function buildSystemSnapshot(force = false): SystemSnapshot {
  if (!force && cache && Date.now() - cache.at < 15_000) return cache.snapshot;

  const catalog = loadCatalog();
  const inventory = loadInventory();
  const salesRows = loadSalesInvoiceRows();
  const purchaseRows = loadPurchaseInvoiceRows();
  const purchaseReturns = loadPurchaseReturnRows();
  const salesReturns = loadSalesReturns();
  const receipts = loadReceipts();
  const customers = loadCustomers();
  const suppliers = loadSuppliers();

  const catalogBySku = new Map<string, CatalogProduct>();
  for (const p of catalog) {
    if (p.sku) catalogBySku.set(p.sku, p);
    if (p.warehouseSku) catalogBySku.set(p.warehouseSku, p);
  }

  const costBySku = new Map<string, number>();
  for (const p of catalog) {
    const cost = num(p.lastPurchasePrice) || num(p.defaultPurchasePrice) || num(p.openingUnitCost);
    if (p.sku && cost > 0) costBySku.set(p.sku, cost);
  }
  // آخر سعر شراء فعلي من فواتير الشراء يتغلّب على الكتالوج
  for (const inv of purchaseRows) {
    for (const it of inv.items ?? []) {
      const unit = num((it as { unitPrice?: number }).unitPrice);
      if (it.sku && unit > 0) costBySku.set(it.sku, unit);
    }
  }

  /* ------------------------------- المبيعات ------------------------------- */
  const monthlySales = new Map<string, number>();
  const monthlyProfit = new Map<string, number>();
  const monthlyReturns = new Map<string, number>();
  const monthlyPurchases = new Map<string, number>();
  const monthlyCollections = new Map<string, number>();

  const productAgg = new Map<string, ProductFact>();
  const ensureProduct = (sku: string, name: string): ProductFact => {
    const key = sku || name;
    let row = productAgg.get(key);
    if (!row) {
      const p = catalogBySku.get(sku);
      const box = p ? resolveProductBox(p) : null;
      row = {
        productId: p?.id ?? key,
        sku: sku || "—",
        name: p?.nameAr ?? name,
        categoryPath: p?.categoryPath ?? "",
        qtySold: 0,
        revenue: 0,
        cost: 0,
        profit: 0,
        qtyPurchased: 0,
        stockQty: 0,
        stockValue: 0,
        salePrice: p ? num(p.defaultSalePrice) || num(p.priceRetail) : 0,
        purchasePrice: costBySku.get(sku) ?? 0,
        hasShippingDims: !!(p?.packLengthMm && p?.packWidthMm && p?.packHeightMm),
        cbmPerUnit: box && !box.estimated ? (box.lengthMm / 1000) * (box.widthMm / 1000) * (box.heightMm / 1000) : 0,
      };
      productAgg.set(key, row);
    }
    return row;
  };

  const sales: SaleFact[] = salesRows.map((r: SalesInvoiceRow) => {
    const total = num(r.amount) || r.subtotal - r.discount + r.tax;
    const paid = num(r.paidAmount);
    const items = r.invoiceItems ?? [];
    let cost = 0;
    const lines = items.map((it) => {
      const lineTotal = num(it.total) || num(it.price) * (it.qty || 0);
      const c = lineCost(it, costBySku);
      cost += c;
      const p = ensureProduct(it.sku ?? "", it.name);
      p.qtySold += it.qty || 0;
      p.revenue += lineTotal;
      p.cost += c;
      p.profit += lineTotal - c;
      return { sku: it.sku ?? "", name: it.name, qty: it.qty || 0, total: lineTotal, cost: c };
    });

    const month = monthOf(r.date) || currentMonth();
    const signedTotal = r.isReturn ? -total : total;
    addPoint(monthlySales, month, signedTotal);
    addPoint(monthlyProfit, month, r.isReturn ? -(total - cost) : total - cost);
    if (r.isReturn) addPoint(monthlyReturns, month, total);
    addPoint(monthlyCollections, month, paid);

    return {
      id: r.id,
      date: r.date,
      month,
      customerId: r.customerId,
      customer: r.customer,
      type: r.type,
      subtotal: r.subtotal,
      discount: r.discount,
      tax: r.tax,
      total,
      paid,
      due: Math.max(0, total - paid),
      cost,
      profit: total - cost,
      itemCount: r.items || items.length,
      isReturn: !!r.isReturn,
      status: r.status,
      lines,
    };
  });

  /* ------------------------------- المشتريات ------------------------------- */
  const purchases: PurchaseFact[] = purchaseRows.map((r) => {
    const total = num(r.amountEGP) || r.subtotalEGP - num(r.discountEGP) + num(r.tax);
    const paid = num(r.paidAmount);
    const month = monthOf(r.date) || currentMonth();
    addPoint(monthlyPurchases, month, total);
    const lines = (r.items ?? []).map((it) => {
      const qty = it.qty || 0;
      const unitPrice = num((it as { unitPrice?: number }).unitPrice);
      const p = ensureProduct(it.sku ?? "", it.name);
      p.qtyPurchased += qty;
      return { sku: it.sku ?? "", name: it.name, qty, unitPrice };
    });
    return {
      id: r.id,
      date: r.date,
      month,
      supplierId: r.supplierId,
      supplier: r.supplier,
      currency: r.currency,
      subtotal: r.subtotalEGP,
      total,
      paid,
      due: Math.max(0, total - paid),
      isImport: (r.shippingType ?? "").toUpperCase() !== "LOCAL",
      lines,
    };
  });

  /* ------------------------------- المخزون ------------------------------- */
  let stockQty = 0;
  let stockValue = 0;
  for (const item of inventory) {
    const p = catalogBySku.get(item.productCode ?? "");
    const sku = p?.sku ?? item.productCode ?? item.id;
    const row = ensureProduct(sku, item.name);
    const unitCost = costBySku.get(sku) ?? num(item.salePrice) * 0.7;
    row.stockQty += item.qty || 0;
    row.stockValue += (item.qty || 0) * unitCost;
    stockQty += item.qty || 0;
    stockValue += (item.qty || 0) * unitCost;
  }

  /* ------------------------------- الأطراف ------------------------------- */
  const custAgg = new Map<string, PartyFact>();
  for (const s of sales) {
    const key = s.customerId || s.customer;
    const row =
      custAgg.get(key) ??
      ({ id: key, name: s.customer, invoices: 0, total: 0, paid: 0, due: 0 } as PartyFact);
    row.invoices += 1;
    row.total += s.isReturn ? -s.total : s.total;
    row.paid += s.paid;
    row.due += s.due;
    if (!row.lastDate || s.date > row.lastDate) row.lastDate = s.date;
    custAgg.set(key, row);
  }

  const supAgg = new Map<string, PartyFact>();
  for (const p of purchases) {
    const key = p.supplierId || p.supplier;
    const row =
      supAgg.get(key) ??
      ({ id: key, name: p.supplier, invoices: 0, total: 0, paid: 0, due: 0 } as PartyFact);
    row.invoices += 1;
    row.total += p.total;
    row.paid += p.paid;
    row.due += p.due;
    if (!row.lastDate || p.date > row.lastDate) row.lastDate = p.date;
    supAgg.set(key, row);
  }

  /* ------------------------------- الإجماليات ------------------------------- */
  const salesTotal = sales.filter((s) => !s.isReturn).reduce((a, s) => a + s.total, 0);
  const salesSubtotal = sales.filter((s) => !s.isReturn).reduce((a, s) => a + s.subtotal, 0);
  const salesPaid = sales.reduce((a, s) => a + s.paid, 0);
  const receivable = sales.filter((s) => !s.isReturn).reduce((a, s) => a + s.due, 0);
  const purchasesTotal = purchases.reduce((a, p) => a + p.total, 0);
  const payable = purchases.reduce((a, p) => a + p.due, 0);
  const grossProfit = sales.reduce((a, s) => a + (s.isReturn ? -s.profit : s.profit), 0);
  const collections = receipts.reduce((a, r) => a + num((r as { amount?: unknown }).amount), 0);

  const dates = [...sales.map((s) => s.date), ...purchases.map((p) => p.date)].filter(Boolean).sort();

  const products = [...productAgg.values()].sort((a, b) => b.revenue - a.revenue);

  const lowStock = catalog
    .filter((p) => p.minQtyAlert && p.minQtyAlert > 0)
    .map((p) => {
      const agg = products.find((x) => x.sku === p.sku);
      return {
        sku: p.sku ?? p.id,
        name: p.nameAr,
        qty: agg?.stockQty ?? 0,
        minQty: p.minQtyAlert ?? 0,
      };
    })
    .filter((r) => r.qty <= r.minQty)
    .sort((a, b) => a.qty - b.qty)
    .slice(0, 30);

  const deadStock = products
    .filter((p) => p.stockQty > 0 && p.qtySold === 0)
    .sort((a, b) => b.stockValue - a.stockValue)
    .slice(0, 30)
    .map((p) => ({ sku: p.sku, name: p.name, qty: p.stockQty, stockValue: p.stockValue }));

  const today = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(
    new Date().getDate()
  ).padStart(2, "0")}`;
  const employees = loadEmployees([]).map((e) => ({
    id: e.id,
    name: e.name,
    department: e.department || "",
    position: e.position || "",
    status: e.status || "",
    phone: e.phone || "",
    salary: e.salary || "",
  }));
  const attendanceToday = loadAttendance([])
    .filter((r) => String(r.date || "").slice(0, 10) === today)
    .map((r) => ({
      employeeId: r.employeeId,
      name: r.name,
      department: r.department || "",
      checkIn: r.checkIn || "",
      checkOut: r.checkOut || "",
      status: r.status || "",
      location: r.workLocationName || r.checkInLocation || "",
    }));
  const leaves = loadLeaves()
    .slice()
    .sort((a, b) => String(b.from).localeCompare(String(a.from)))
    .slice(0, 40)
    .map((l) => ({
      employeeName: l.employeeName,
      type: l.type,
      from: l.from,
      to: l.to,
      days: Number(l.days) || 0,
      status: l.status,
    }));
  const tasks = loadHrTasks([])
    .slice()
    .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, 40)
    .map((t) => ({
      id: t.code || t.id,
      title: t.title,
      assigneeName: t.assigneeName || (t.assigneeNames ?? []).join("، "),
      status: t.status,
      dueDate: t.dueDate || "",
      priority: t.priority,
    }));
  const treasuryRows = loadTreasuryTransactions();
  const treasury = {
    count: treasuryRows.length,
    total: treasuryRows.reduce((a, r) => a + num(r.amount), 0),
  };
  let posCount = 0;
  try {
    posCount = loadPosInvoiceRows().length;
  } catch {
    posCount = 0;
  }

  const snapshot: SystemSnapshot = {
    builtAt: new Date().toISOString(),
    sales,
    purchases,
    products,
    customers: [...custAgg.values()].sort((a, b) => b.total - a.total),
    suppliers: [...supAgg.values()].sort((a, b) => b.total - a.total),
    monthly: {
      sales: toSeries(monthlySales),
      purchases: toSeries(monthlyPurchases),
      profit: toSeries(monthlyProfit),
      returns: toSeries(monthlyReturns),
      collections: toSeries(monthlyCollections),
    },
    totals: {
      salesCount: sales.filter((s) => !s.isReturn).length,
      salesTotal,
      salesSubtotal,
      salesPaid,
      receivable,
      purchasesCount: purchases.length,
      purchasesTotal,
      payable,
      salesReturns: salesReturns.reduce((a, r) => a + num(r.amount), 0),
      purchaseReturns: purchaseReturns.reduce((a, r) => a + num(r.amount), 0),
      grossProfit,
      grossMarginPct: salesTotal > 0 ? (grossProfit / salesTotal) * 100 : 0,
      collections,
      stockQty,
      stockValue,
      productCount: catalog.length,
      customerCount: customers.length,
      supplierCount: suppliers.length,
      shipmentCount: loadLoadingShipments().length,
      planCount: loadLoadingPlans().length,
      firstDate: dates[0],
      lastDate: dates[dates.length - 1],
    },
    lowStock,
    deadStock,
    companyName: loadCompanyProfile().nameAr,
    employees,
    attendanceToday,
    leaves,
    tasks,
    treasury,
    posCount,
  };

  cache = { snapshot, at: Date.now() };
  return snapshot;
}

export function invalidateSystemSnapshot() {
  cache = null;
}

/** تصفية اللقطة بمدى زمني */
export function filterByRange(snapshot: SystemSnapshot, fromMonth?: string, toMonth?: string) {
  const inRange = (month: string) =>
    (!fromMonth || month >= fromMonth) && (!toMonth || month <= toMonth);
  return {
    sales: snapshot.sales.filter((s) => inRange(s.month)),
    purchases: snapshot.purchases.filter((p) => inRange(p.month)),
    monthlySales: snapshot.monthly.sales.filter((p) => inRange(p.month)),
    monthlyProfit: snapshot.monthly.profit.filter((p) => inRange(p.month)),
    monthlyPurchases: snapshot.monthly.purchases.filter((p) => inRange(p.month)),
  };
}
