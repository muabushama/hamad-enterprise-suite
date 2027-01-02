import { addAccountingAudit } from "@/lib/accountingAudit";
import { isDateLocked, loadAccountingGovernance } from "@/lib/accountingGovernance";
import { loadAccounts } from "@/lib/accountsStorage";
import {
  enrichJournalLines,
  getExpenseAccount,
  resolveAccountLine,
  validateJournalLines,
} from "@/lib/accountingOperations";
import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { loadSalesInvoiceRows } from "@/lib/salesInvoicesStorage";
import { loadPurchaseInvoiceRows } from "@/lib/purchaseInvoicesStorage";
import { readBusinessRaw, writeBusinessRawAuthoritative } from "@/lib/erpStore";

const KEY = "erp_journal_entries_v3";
const SEED_JOURNAL_IDS = new Set(["JE-001", "JE-002", "JE-003", "JE-004", "JE-005", "JE-006"]);

export function isSeedJournalId(id: string | undefined): boolean {
  return Boolean(id && SEED_JOURNAL_IDS.has(id));
}

export type PartyType = "customer" | "supplier";

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  reference: string;
  referenceType:
    | "sales_invoice"
    | "purchase_invoice"
    | "goods_receipt"
    | "cogs"
    | "sales_return"
    | "purchase_return"
    | "receipt"
    | "payment"
    | "expense"
    | "transfer"
    | "manual"
    | "adjustment"
    | "provision";
  lines: JournalLine[];
  createdAt: string;
  status: "draft" | "in_review" | "approved" | "posted";
  createdBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  postedBy?: string;
  currency?: string;
  exchangeRate?: number;
  costCenter?: string;
  /** وسم الطرف (عميل/مورد) لبناء دفتر الأستاذ والأرصدة الحيّة */
  partyType?: PartyType;
  partyId?: string;
  partyName?: string;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
  costCenter?: string;
}

const seedEntries: JournalEntry[] = [
  {
    id: "JE-001",
    date: "2026-03-28",
    description: "فاتورة بيع - شركة النور للتجارة",
    reference: "INV-001",
    referenceType: "sales_invoice",
    partyType: "customer",
    partyId: "C-001",
    partyName: "شركة النور للتجارة",
    lines: [
      { accountCode: "142", accountName: "حسابات العملاء", debit: 45000, credit: 0 },
      { accountCode: "41", accountName: "مبيعات قطع غيار", debit: 0, credit: 39130 },
      { accountCode: "3221", accountName: "مصلحة الضرائب - قيمة مضافة (دائنة)", debit: 0, credit: 5870 },
    ],
    createdAt: "2026-03-28T10:00:00",
    status: "posted",
  },
  {
    id: "JE-002",
    date: "2026-03-27",
    description: "فاتورة بيع - مؤسسة الأمل",
    reference: "INV-002",
    referenceType: "sales_invoice",
    partyType: "customer",
    partyId: "C-002",
    partyName: "مؤسسة الأمل",
    lines: [
      { accountCode: "142", accountName: "حسابات العملاء", debit: 128500, credit: 0 },
      { accountCode: "41", accountName: "مبيعات قطع غيار", debit: 0, credit: 111739 },
      { accountCode: "3221", accountName: "مصلحة الضرائب - قيمة مضافة (دائنة)", debit: 0, credit: 16761 },
    ],
    createdAt: "2026-03-27T09:30:00",
    status: "posted",
  },
  {
    id: "JE-003",
    date: "2026-03-20",
    description: "فاتورة شراء - مورد صيني Guangzhou Trading",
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
  {
    id: "JE-004",
    date: "2026-03-25",
    description: "سداد مصروفات مرتبات",
    reference: "EXP-001",
    referenceType: "expense",
    lines: [
      { accountCode: "531", accountName: "أجور ورواتب إدارية", debit: 150000, credit: 0 },
      { accountCode: "1461", accountName: "الصندوق", debit: 0, credit: 150000 },
    ],
    createdAt: "2026-03-25T11:00:00",
    status: "posted",
  },
  {
    id: "JE-006",
    date: "2026-03-29",
    description: "مرتجع مبيعات - مؤسسة الأمل",
    reference: "RET-001",
    referenceType: "sales_return",
    partyType: "customer",
    partyId: "C-002",
    partyName: "مؤسسة الأمل",
    lines: [
      { accountCode: "421", accountName: "مردودات مبيعات", debit: 5000, credit: 0 },
      { accountCode: "142", accountName: "حسابات العملاء", debit: 0, credit: 5000 },
    ],
    createdAt: "2026-03-29T10:00:00",
    status: "posted",
  },
  {
    id: "JE-005",
    date: "2026-03-28",
    description: "تحصيل من عميل - شركة النور للتجارة",
    reference: "RCV-001",
    referenceType: "receipt",
    partyType: "customer",
    partyId: "C-001",
    partyName: "شركة النور للتجارة",
    lines: [
      { accountCode: "1462", accountName: "بنوك - عملة محلية", debit: 45000, credit: 0 },
      { accountCode: "142", accountName: "حسابات العملاء", debit: 0, credit: 45000 },
    ],
    createdAt: "2026-03-28T15:00:00",
    status: "posted",
  },
];

function isLegacyEntry(rows: JournalEntry[]): boolean {
  return rows.some((e) => e.lines.some((l) => l.accountCode.includes(".")));
}

export const JOURNAL_UPDATED_EVENT = "erp-journal-updated";

function notifyJournalUpdated() {
  try {
    window.dispatchEvent(new CustomEvent(JOURNAL_UPDATED_EVENT));
  } catch {
    /* SSR / non-browser */
  }
}

function dropSeedJournals(rows: JournalEntry[]): JournalEntry[] {
  if (!isSeedDataDisabled()) return rows;
  return rows.filter((e) => !isSeedJournalId(e.id));
}

function load(): JournalEntry[] {
  try {
    const raw = readBusinessRaw(KEY);
    // بعد مسح البيانات: لا ترجع Seed، لكن اقرأ أي قيود حقيقية محفوظة
    if (!raw) return isSeedDataDisabled() ? [] : seedEntries;
    const parsed = JSON.parse(raw) as JournalEntry[];
    if (!Array.isArray(parsed)) return isSeedDataDisabled() ? [] : seedEntries;
    if (isLegacyEntry(parsed)) {
      // لا تمسح قيوداً حقيقية — اتركها كما هي حتى لو كانت أكواد قديمة بنقاط
      if (isSeedDataDisabled()) return dropSeedJournals(parsed);
      // بيئة عرض تجريبية فقط: استبدل بالـ seed إن لم يُمسح النظام
      if (parsed.length === 0) {
        void save(seedEntries);
        return seedEntries;
      }
      return parsed;
    }
    return dropSeedJournals(parsed);
  } catch {
    return isSeedDataDisabled() ? [] : seedEntries;
  }
}

async function save(rows: JournalEntry[]) {
  if (rows.length > 0) markSystemDataActive();
  try {
    await writeBusinessRawAuthoritative(KEY, JSON.stringify(rows));
    notifyJournalUpdated();
  } catch (err) {
    console.warn("[journal] persist failed", err);
    if (import.meta.env.MODE !== "test") {
      void import("sonner").then(({ toast }) => {
        toast.error(err instanceof Error ? err.message : "تعذر حفظ القيود المحاسبية");
      });
    }
    throw err;
  }
}

export async function resetJournalEntriesToSeed(): Promise<JournalEntry[]> {
  await save(seedEntries);
  return seedEntries;
}

function nextId(rows: JournalEntry[]) {
  const max = rows.reduce((m, r) => {
    const n = Number(r.id.replace(/[^\d]/g, ""));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 0);
  let next = Math.max(max + 1, 7);
  while (SEED_JOURNAL_IDS.has(`JE-${String(next).padStart(3, "0")}`)) next += 1;
  return `JE-${String(next).padStart(3, "0")}`;
}

export function getJournalEntries(): JournalEntry[] {
  return load();
}

/** الرصيد الحالي لحساب (افتتاحي + صافي حركة القيود المرحّلة) بإشارة الطبيعة المدينة (موجب = مدين) */
export function getAccountCurrentBalanceRaw(code: string, rows?: JournalEntry[]): number {
  const accounts = loadAccounts();
  const acc = accounts.find((a) => a.code === code);
  const opening = acc?.openingBalance ?? 0;
  // لا نضيف acc.balance — كان يسبب ازدواجاً مع حركة القيود والتقارير
  const entries = rows ?? load();
  let d = 0;
  let c = 0;
  for (const e of entries) {
    if (e.status !== "posted") continue;
    for (const l of e.lines) {
      if (l.accountCode === code) {
        d += l.debit || 0;
        c += l.credit || 0;
      }
    }
  }
  const debitNature = acc?.nature !== "credit";
  if (debitNature) return opening + (d - c);
  return opening + (c - d);
}

/** أكواد الخزنة والبنوك التي يُمنع أن تصبح بالسالب */
function cashBankCodes(): Set<string> {
  const map = loadAccountingGovernance().operationMap;
  return new Set([map.cash, map.bank, "1461", "1462", "1463"].filter(Boolean));
}

/**
 * يمنع أي قيد يجعل رصيد الخزنة/البنك سالباً.
 *
 * `replacingEntryId` يُمرَّر عند تعديل قيد مرحَّل: يجب استبعاد نسخته القديمة من
 * الرصيد الحالي، وإلا حُسب أثر القيد مرتين ورُفض التعديل بلا سبب.
 */
function assertCashBankNotNegative(
  entry: Pick<JournalEntry, "lines" | "status">,
  replacingEntryId?: string,
) {
  if (entry.status !== "posted") return;
  const guarded = cashBankCodes();
  const rows = load().filter((r) => !replacingEntryId || r.id !== replacingEntryId);
  const accounts = loadAccounts();
  for (const line of entry.lines) {
    if (!guarded.has(line.accountCode)) continue;
    const current = getAccountCurrentBalanceRaw(line.accountCode, rows);
    const after = current + (line.debit || 0) - (line.credit || 0);
    if (after < -0.001) {
      const name = accounts.find((a) => a.code === line.accountCode)?.name || line.accountCode;
      throw new Error(
        `لا يمكن إتمام العملية: رصيد «${name}» لا يكفي (المتاح ${current.toLocaleString("ar-EG")} ج.م). الخزنة والبنك لا يمكن أن يكونا بالسالب.`
      );
    }
  }
}

export async function addJournalEntry(entry: Omit<JournalEntry, "id" | "createdAt">): Promise<JournalEntry> {
  if (isDateLocked(entry.date)) {
    throw new Error("لا يمكن الترحيل: الفترة مغلقة محاسبياً");
  }
  const validationError = validateJournalLines(entry.lines);
  if (validationError) {
    throw new Error(validationError);
  }
  assertCashBankNotNegative(entry);
  const rows = load();
  const newEntry: JournalEntry = {
    ...entry,
    lines: enrichJournalLines(entry.lines),
    id: nextId(rows),
    createdAt: new Date().toISOString(),
  };
  const next = [newEntry, ...rows];
  await save(next);
  addAccountingAudit({
    entity: "journal_entry",
    entityId: newEntry.id,
    action: "create",
    by: newEntry.createdBy || "system",
    after: newEntry,
  });
  return newEntry;
}

export async function updateJournalEntryStatus(
  id: string,
  status: JournalEntry["status"],
  by: string
) {
  const rows = load();
  const before = rows.find((r) => r.id === id);
  if (!before) return null;
  const nextRows = rows.map((r) =>
    r.id === id
      ? {
          ...r,
          status,
          reviewedBy: status === "in_review" ? by : r.reviewedBy,
          approvedBy: status === "approved" ? by : r.approvedBy,
          postedBy: status === "posted" ? by : r.postedBy,
        }
      : r
  );
  await save(nextRows);
  addAccountingAudit({
    entity: "journal_entry",
    entityId: id,
    action:
      status === "in_review"
        ? "review"
        : status === "approved"
          ? "approve"
          : "post",
    by,
    before,
    after: nextRows.find((r) => r.id === id),
  });
  return nextRows.find((r) => r.id === id) || null;
}

export async function deleteJournalEntry(id: string) {
  const rows = load();
  const target = rows.find((e) => e.id === id);
  if (!target) return;
  if (target.status !== "draft") {
    throw new Error("لا يمكن حذف قيد غير مسودة");
  }
  if (isDateLocked(target.date)) {
    throw new Error("لا يمكن الحذف: الفترة مغلقة");
  }
  const next = rows.filter((e) => e.id !== id);
  await save(next);
  addAccountingAudit({
    entity: "journal_entry",
    entityId: id,
    action: "delete",
    by: "system",
    before: target,
  });
}

export type PartyRef = { id?: string; name: string };

/**
 * قيد فاتورة البيع — موسوم بالعميل، ويُسمّع فوراً بغضّ النظر عن السداد.
 * مدين 142 بالإجمالي (الصافي − خصم + ضريبة)، دائن 41 بالمبيعات (قبل الخصم)،
 * مدين 422 بالخصم المسموح به، دائن 3221 بالضريبة.
 */
export function cogsFromInvoiceItems(items?: Array<{ qty?: number; costPrice?: number }>): number {
  if (!items?.length) return 0;
  return Math.round(items.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.costPrice) || 0), 0));
}

function purchaseClearingAccount(invoiceKind?: "local" | "import") {
  const map = loadAccountingGovernance().operationMap;
  if (invoiceKind === "import") {
    return resolveAccountLine(map.inventorySub || map.purchases || "1412");
  }
  return resolveAccountLine(map.purchases || "511");
}

export function createSalesInvoiceJournal(params: {
  invoiceId: string;
  customer: PartyRef;
  subtotal: number;
  discount?: number;
  tax?: number;
  date?: string;
  statement?: string;
  cogs?: number;
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const subtotal = Math.max(0, Math.round(params.subtotal));
  const discount = Math.max(0, Math.round(params.discount || 0));
  const tax = 0; // الضريبة ملغاة من النظام
  const net = subtotal - discount;
  const total = net + tax;
  const customers = resolveAccountLine(map.customers);
  const sales = resolveAccountLine(map.salesRevenue);
  const discountAcc = resolveAccountLine(map.salesDiscount);
  const vat = resolveAccountLine(map.salesVat);
  const lines: JournalLine[] = [
    { accountCode: customers.code, accountName: customers.name, debit: total, credit: 0, description: params.statement },
    { accountCode: sales.code, accountName: sales.name, debit: 0, credit: subtotal },
  ];
  if (discount > 0) {
    lines.push({ accountCode: discountAcc.code, accountName: discountAcc.name, debit: discount, credit: 0 });
  }
  if (tax > 0) {
    lines.push({ accountCode: vat.code, accountName: vat.name, debit: 0, credit: tax });
  }
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `فاتورة بيع - ${params.customer.name}`,
    reference: params.invoiceId,
    referenceType: "sales_invoice",
    status: "posted",
    partyType: "customer",
    partyId: params.customer.id,
    partyName: params.customer.name,
    lines,
  });
}

/**
 * قيد فاتورة الشراء — موسوم بالمورد، يُسمّع فوراً.
 * مدين 511 بالصافي، مدين 1431 بالضريبة، دائن 321 بالإجمالي.
 */
export function createPurchaseInvoiceJournal(params: {
  invoiceId: string;
  supplier: PartyRef;
  subtotal: number;
  /** خصم إجمالي بالجنيه — يُخصم من المشتريات والمستحق للمورد */
  discount?: number;
  tax?: number;
  date?: string;
  statement?: string;
  currency?: string;
  exchangeRate?: number;
  amountForeign?: number;
  invoiceKind?: "local" | "import";
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const subtotal = Math.max(0, Math.round(params.subtotal));
  const discount = Math.min(subtotal, Math.max(0, Math.round(params.discount || 0)));
  const tax = 0; // الضريبة ملغاة من النظام
  const net = Math.max(0, subtotal - discount + tax);
  const clearing = purchaseClearingAccount(params.invoiceKind);
  const vatDebit = resolveAccountLine(map.taxVatDebit);
  const suppliers = resolveAccountLine(map.suppliers);
  const fxNote =
    params.currency && params.currency !== "EGP" && params.exchangeRate
      ? ` | ${params.amountForeign ?? ""} ${params.currency} × ${params.exchangeRate}`
      : "";
  const discNote = discount > 0 ? ` | خصم ${discount}` : "";
  const lines: JournalLine[] = [
    { accountCode: clearing.code, accountName: clearing.name, debit: net, credit: 0, description: params.statement },
  ];
  if (tax > 0) {
    lines.push({ accountCode: vatDebit.code, accountName: vatDebit.name, debit: tax, credit: 0 });
  }
  lines.push({ accountCode: suppliers.code, accountName: suppliers.name, debit: 0, credit: net });
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `فاتورة شراء - ${params.supplier.name}${fxNote}${discNote}`,
    reference: params.invoiceId,
    referenceType: "purchase_invoice",
    status: "posted",
    partyType: "supplier",
    partyId: params.supplier.id,
    partyName: params.supplier.name,
    currency: params.currency,
    exchangeRate: params.exchangeRate,
    lines,
  });
}

/** استلام بضاعة: مدين مخزون 1411 / دائن مشتريات 511 أو بضاعة بالطريق 1412 */
export function createGoodsReceiptJournal(params: {
  receiptId: string;
  amount: number;
  invoiceKind?: "local" | "import";
  date?: string;
  statement?: string;
  supplier?: PartyRef;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  if (!amount) return null;
  const existing = findPostedJournal(params.receiptId, "goods_receipt");
  if (existing) return existing;
  const map = loadAccountingGovernance().operationMap;
  const inventory = resolveAccountLine(map.inventory || "1411");
  const clearing = purchaseClearingAccount(params.invoiceKind);
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: params.statement || `إذن استلام ${params.receiptId}`,
    reference: params.receiptId,
    referenceType: "goods_receipt",
    status: "posted",
    partyType: params.supplier ? "supplier" : undefined,
    partyId: params.supplier?.id,
    partyName: params.supplier?.name,
    lines: [
      { accountCode: inventory.code, accountName: inventory.name, debit: amount, credit: 0 },
      { accountCode: clearing.code, accountName: clearing.name, debit: 0, credit: amount },
    ],
  });
}

/** تكلفة البضاعة عند الصرف الفعلي من المخزن: مدين 51 / دائن 1411 */
export function createCogsJournal(params: {
  invoiceId: string;
  amount: number;
  date?: string;
  statement?: string;
  customer?: PartyRef;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  if (!amount) return null;
  const existing = findPostedJournal(params.invoiceId, "cogs");
  if (existing) return existing;
  const map = loadAccountingGovernance().operationMap;
  const cogs = resolveAccountLine(map.cogs || "51");
  const inventory = resolveAccountLine(map.inventory || "1411");
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: params.statement || `تكلفة بضاعة مباعة - ${params.invoiceId}`,
    reference: params.invoiceId,
    referenceType: "cogs",
    status: "posted",
    partyType: params.customer ? "customer" : undefined,
    partyId: params.customer?.id,
    partyName: params.customer?.name,
    lines: [
      { accountCode: cogs.code, accountName: cogs.name, debit: amount, credit: 0 },
      { accountCode: inventory.code, accountName: inventory.name, debit: 0, credit: amount },
    ],
  });
}

/** مرتجع بيع: مدين 421 / دائن 142 — يخفّض رصيد العميل ويظهر في قائمة الدخل */
export function createSalesReturnJournal(params: {
  returnId: string;
  customer: PartyRef;
  amount: number;
  date?: string;
  statement?: string;
  /** وصف القيد، مثل مرتجع تالف بسعر الشراء */
  label?: string;
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const amount = Math.max(0, Math.round(params.amount));
  const returns = resolveAccountLine(map.salesReturns);
  const customers = resolveAccountLine(map.customers);
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `${params.label || "مرتجع مبيعات"} - ${params.customer.name}`,
    reference: params.returnId,
    referenceType: "sales_return",
    status: "posted",
    partyType: "customer",
    partyId: params.customer.id,
    partyName: params.customer.name,
    lines: [
      { accountCode: returns.code, accountName: returns.name, debit: amount, credit: 0, description: params.statement },
      { accountCode: customers.code, accountName: customers.name, debit: 0, credit: amount },
    ],
  });
}

/** مرتجع شراء: مدين 321 / دائن 514 — يخفّض رصيد المورد وتكلفة البضاعة */
export function createPurchaseReturnJournal(params: {
  returnId: string;
  supplier: PartyRef;
  amount: number;
  tax?: number;
  date?: string;
  statement?: string;
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const amount = Math.max(0, Math.round(params.amount));
  const tax = 0; // الضريبة ملغاة من النظام
  const total = amount + tax;
  const suppliers = resolveAccountLine(map.suppliers);
  const purchaseReturns = resolveAccountLine(map.purchaseReturns || "514");
  const inventory = resolveAccountLine(map.inventory || "1411");
  const vatDebit = resolveAccountLine(map.taxVatDebit);
  const creditStock = inventory.code ? inventory : purchaseReturns;
  const lines: JournalLine[] = [
    { accountCode: suppliers.code, accountName: suppliers.name, debit: total, credit: 0, description: params.statement },
    { accountCode: creditStock.code, accountName: creditStock.name, debit: 0, credit: amount },
  ];
  if (tax > 0) {
    lines.push({ accountCode: vatDebit.code, accountName: vatDebit.name, debit: 0, credit: tax });
  }
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `مرتجع مشتريات - ${params.supplier.name}`,
    reference: params.returnId,
    referenceType: "purchase_return",
    status: "posted",
    partyType: "supplier",
    partyId: params.supplier.id,
    partyName: params.supplier.name,
    lines,
  });
}

function buildCustomerReceiptLines(
  amount: number,
  payTo: "cash" | "bank",
  statement?: string
): JournalLine[] {
  const map = loadAccountingGovernance().operationMap;
  const debitAcc = resolveAccountLine(payTo === "cash" ? map.cash : map.bank);
  const customers = resolveAccountLine(map.customers);
  return [
    { accountCode: debitAcc.code, accountName: debitAcc.name, debit: amount, credit: 0, description: statement },
    { accountCode: customers.code, accountName: customers.name, debit: 0, credit: amount },
  ];
}

function buildSupplierPaymentLines(
  amount: number,
  payFrom: "cash" | "bank",
  statement?: string
): JournalLine[] {
  const map = loadAccountingGovernance().operationMap;
  const suppliers = resolveAccountLine(map.suppliers);
  const creditAcc = resolveAccountLine(payFrom === "cash" ? map.cash : map.bank);
  return [
    { accountCode: suppliers.code, accountName: suppliers.name, debit: amount, credit: 0, description: statement },
    { accountCode: creditAcc.code, accountName: creditAcc.name, debit: 0, credit: amount },
  ];
}

/** حساب دفعات العملاء المقدمة (التزام) */
const CUSTOMER_ADVANCE_CODE = "3232";
/** حساب دفعات الموردين المقدمة (أصل) */
const SUPPLIER_ADVANCE_CODE = "1443";

/**
 * فائض تحصيل من عميل: مدين خزنة/بنك / دائن 3232 دفعات مقدمة.
 * الفائض لا يمس حساب العملاء 142 — كده رصيد «له» ما يتحسبش مرتين
 * (مرة من الدفتر ومرة من المحفظة).
 */
export function createCustomerAdvanceJournal(params: {
  customer: PartyRef;
  amount: number;
  payTo?: "cash" | "bank";
  reference?: string;
  date?: string;
  statement?: string;
  /** ردّ/تسوية دفعة مقدمة — يعكس اتجاه القيد */
  reverse?: boolean;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) return null;
  const map = loadAccountingGovernance().operationMap;
  const cashAcc = resolveAccountLine((params.payTo || "cash") === "cash" ? map.cash : map.bank);
  const advance = resolveAccountLine(CUSTOMER_ADVANCE_CODE);
  const cashDebit = params.reverse ? 0 : amount;
  const cashCredit = params.reverse ? amount : 0;
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `${params.reverse ? "تسوية دفعة مقدمة" : "دفعة مقدمة"} من عميل - ${params.customer.name}`,
    reference: params.reference || `ADV-${Date.now()}`,
    referenceType: "receipt",
    status: "posted",
    partyType: "customer",
    partyId: params.customer.id,
    partyName: params.customer.name,
    lines: [
      {
        accountCode: cashAcc.code,
        accountName: cashAcc.name,
        debit: cashDebit,
        credit: cashCredit,
        description: params.statement,
      },
      {
        accountCode: advance.code,
        accountName: advance.name,
        debit: cashCredit,
        credit: cashDebit,
      },
    ],
  });
}

/** فائض سداد لمورد: مدين 1443 دفعات مقدمة / دائن خزنة-بنك */
export function createSupplierAdvanceJournal(params: {
  supplier: PartyRef;
  amount: number;
  payFrom?: "cash" | "bank";
  reference?: string;
  date?: string;
  statement?: string;
  /** ردّ/تسوية دفعة مقدمة — يعكس اتجاه القيد */
  reverse?: boolean;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  if (amount <= 0) return null;
  const map = loadAccountingGovernance().operationMap;
  const cashAcc = resolveAccountLine((params.payFrom || "cash") === "cash" ? map.cash : map.bank);
  const advance = resolveAccountLine(SUPPLIER_ADVANCE_CODE);
  const advanceDebit = params.reverse ? 0 : amount;
  const advanceCredit = params.reverse ? amount : 0;
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `${params.reverse ? "تسوية دفعة مقدمة" : "دفعة مقدمة"} لمورد - ${params.supplier.name}`,
    reference: params.reference || `ADVP-${Date.now()}`,
    referenceType: "payment",
    status: "posted",
    partyType: "supplier",
    partyId: params.supplier.id,
    partyName: params.supplier.name,
    lines: [
      {
        accountCode: advance.code,
        accountName: advance.name,
        debit: advanceDebit,
        credit: advanceCredit,
        description: params.statement,
      },
      {
        accountCode: cashAcc.code,
        accountName: cashAcc.name,
        debit: advanceCredit,
        credit: advanceDebit,
      },
    ],
  });
}

/** تحصيل من عميل: مدين خزنة/بنك / دائن 142 — موسوم بالعميل */
export function createCustomerReceiptJournal(params: {
  customer: PartyRef;
  amount: number;
  payTo?: "cash" | "bank";
  reference?: string;
  date?: string;
  statement?: string;
}): Promise<JournalEntry> {
  const amount = Math.max(0, Math.round(params.amount));
  const payTo = params.payTo || "bank";
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `تحصيل من عميل - ${params.customer.name}`,
    reference: params.reference || `RCV-${Date.now()}`,
    referenceType: "receipt",
    status: "posted",
    partyType: "customer",
    partyId: params.customer.id,
    partyName: params.customer.name,
    lines: buildCustomerReceiptLines(amount, payTo, params.statement),
  });
}

/**
 * إنشاء أو تحديث تحصيل بنفس المرجع (يمنع تكرار PAY عند تعديل الفاتورة).
 * amount = 0 يلغي القيد إن وُجد.
 */
export function upsertCustomerReceiptJournal(params: {
  customer: PartyRef;
  amount: number;
  payTo?: "cash" | "bank";
  reference: string;
  date?: string;
  statement?: string;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  const payTo = params.payTo || "bank";
  const existing = findPostedJournal(params.reference, "receipt");
  if (amount <= 0) {
    if (existing) voidPostedJournalByReference(params.reference, "receipt");
    return null;
  }
  const lines = buildCustomerReceiptLines(amount, payTo, params.statement);
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `تحصيل من عميل - ${params.customer.name}`,
      partyId: params.customer.id,
      partyName: params.customer.name,
      partyType: "customer",
      date: params.date || existing.date,
      lines,
    });
  }
  return createCustomerReceiptJournal(params);
}

/** سداد لمورد: مدين 321 / دائن خزنة-بنك — موسوم بالمورد (محميّ من السالب) */
export function createSupplierPaymentJournal(params: {
  supplier: PartyRef;
  amount: number;
  payFrom?: "cash" | "bank";
  reference?: string;
  date?: string;
  statement?: string;
}): Promise<JournalEntry> {
  const amount = Math.max(0, Math.round(params.amount));
  const payFrom = params.payFrom || "bank";
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `سداد لمورد - ${params.supplier.name}`,
    reference: params.reference || `PAY-${Date.now()}`,
    referenceType: "payment",
    status: "posted",
    partyType: "supplier",
    partyId: params.supplier.id,
    partyName: params.supplier.name,
    lines: buildSupplierPaymentLines(amount, payFrom, params.statement),
  });
}

/** إنشاء أو تحديث سداد مورد بنفس المرجع (مبلغ إجمالي مسدّد حتى الآن) */
export function upsertSupplierPaymentJournal(params: {
  supplier: PartyRef;
  amount: number;
  payFrom?: "cash" | "bank";
  reference: string;
  date?: string;
  statement?: string;
}): Promise<JournalEntry | null> {
  const amount = Math.max(0, Math.round(params.amount));
  const payFrom = params.payFrom || "bank";
  const existing = findPostedJournal(params.reference, "payment");
  if (amount <= 0) {
    if (existing) voidPostedJournalByReference(params.reference, "payment");
    return null;
  }
  const lines = buildSupplierPaymentLines(amount, payFrom, params.statement);
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `سداد لمورد - ${params.supplier.name}`,
      partyId: params.supplier.id,
      partyName: params.supplier.name,
      partyType: "supplier",
      date: params.date || existing.date,
      lines,
    });
  }
  return createSupplierPaymentJournal(params);
}

export function createExpenseJournal(
  expenseId: string,
  category: string,
  amount: number,
  payFrom: "cash" | "bank" = "cash"
): Promise<JournalEntry> {
  const gov = loadAccountingGovernance();
  const map = gov.operationMap;
  const expAcc = getExpenseAccount(category, map.payrollExpense);
  const payAcc = resolveAccountLine(payFrom === "cash" ? map.cash : map.bank);
  const lines: JournalLine[] = [
    { accountCode: expAcc.code, accountName: expAcc.name, debit: amount, credit: 0 },
    { accountCode: payAcc.code, accountName: payAcc.name, debit: 0, credit: amount },
  ];
  const existing = findPostedJournal(expenseId, "expense");
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `مصروف - ${category}`,
      lines,
    });
  }
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `مصروف - ${category}`,
    reference: expenseId,
    referenceType: "expense",
    status: "posted",
    lines,
  });
}

/** سند قبض خزينة عام — دائن إيرادات متنوعة (43) وليس العملاء إلا عند تمرير طرف */
export function createReceiptJournal(
  referenceId: string,
  description: string,
  amount: number,
  payTo: "cash" | "bank" = "bank",
  party?: { type: PartyType; id?: string; name: string }
): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const debitAcc = resolveAccountLine(payTo === "cash" ? map.cash : map.bank);
  if (party?.type === "customer") {
    return createCustomerReceiptJournal({
      customer: { id: party.id, name: party.name },
      amount,
      payTo,
      reference: referenceId,
      statement: description,
    });
  }
  const creditAcc = resolveAccountLine("43");
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `سند قبض - ${description}`,
    reference: referenceId,
    referenceType: "receipt",
    status: "posted",
    lines: [
      { accountCode: debitAcc.code, accountName: debitAcc.name, debit: amount, credit: 0 },
      { accountCode: creditAcc.code, accountName: creditAcc.name, debit: 0, credit: amount },
    ],
  });
}

/** سند صرف خزينة عام — مدين مصروف متنوع؛ للمورد استخدم createSupplierPaymentJournal */
export function createPaymentJournal(
  referenceId: string,
  description: string,
  amount: number,
  payFrom: "cash" | "bank" = "cash",
  party?: { type: PartyType; id?: string; name: string }
): Promise<JournalEntry> {
  if (party?.type === "supplier") {
    return createSupplierPaymentJournal({
      supplier: { id: party.id, name: party.name },
      amount,
      payFrom,
      reference: referenceId,
      statement: description,
    });
  }
  const map = loadAccountingGovernance().operationMap;
  const expense = getExpenseAccount("أخرى", map.payrollExpense);
  const creditAcc = resolveAccountLine(payFrom === "cash" ? map.cash : map.bank);
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `سند صرف - ${description}`,
    reference: referenceId,
    referenceType: "payment",
    status: "posted",
    lines: [
      { accountCode: expense.code, accountName: expense.name, debit: amount, credit: 0 },
      { accountCode: creditAcc.code, accountName: creditAcc.name, debit: 0, credit: amount },
    ],
  });
}

/** تسميع مرتبات الفترة وفق بنود الشيت: رواتب، تأمينات، ضريبة، أسر الشهداء، صافي من الخزنة */
export function createPayrollJournal(params: {
  periodKey: string;
  grossTotal: number;
  netTotal: number;
  tax?: number;
  employeeSi?: number;
  companySi?: number;
  martyrs?: number;
  payFrom?: "cash" | "bank" | "accrual";
  date?: string;
  reference?: string;
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const gross = Math.max(0, Math.round(params.grossTotal));
  const net = Math.max(0, Math.round(params.netTotal));
  const tax = Math.max(0, Math.round(params.tax || 0));
  const employeeSi = Math.max(0, Math.round(params.employeeSi || 0));
  const companySi = Math.max(0, Math.round(params.companySi || 0));
  const martyrs = Math.max(0, Math.round(params.martyrs || 0));
  const cashWithhold = Math.max(0, gross - net);
  const expense = resolveAccountLine(map.payrollExpense);
  const wagesPayable = resolveAccountLine(map.payrollLiability || "3231");
  const taxAcc = resolveAccountLine(map.payrollIncomeTax || "3222");
  const siExpense = resolveAccountLine(map.payrollSiExpense || "532");
  const martyrsAcc = resolveAccountLine(map.payrollMartyrs || "3224");
  const wageDebit = gross + tax + martyrs + employeeSi;
  const lines: JournalLine[] = [];
  const push = (account: { code: string; name: string }, debit: number, credit: number) => {
    if (debit <= 0 && credit <= 0) return;
    const existing = lines.find((l) => l.accountCode === account.code);
    if (existing) {
      existing.debit += debit;
      existing.credit += credit;
      return;
    }
    lines.push({ accountCode: account.code, accountName: account.name, debit, credit });
  };
  push(expense, wageDebit, 0);
  push(siExpense, companySi, 0);
  if (params.payFrom && params.payFrom !== "accrual") {
    const payAcc = resolveAccountLine(params.payFrom === "cash" ? map.cash : map.bank);
    push(payAcc, 0, net);
  } else {
    push(wagesPayable, 0, net);
  }
  push(taxAcc, 0, tax);
  push(martyrsAcc, 0, martyrs);
  push(wagesPayable, 0, employeeSi + companySi + cashWithhold);
  for (const line of lines) {
    if (line.debit > 0 && line.credit > 0) {
      const diff = line.debit - line.credit;
      if (diff > 0) {
        line.debit = diff;
        line.credit = 0;
      } else {
        line.credit = -diff;
        line.debit = 0;
      }
    }
  }
  const balanced = lines.filter((l) => l.debit > 0 || l.credit > 0);
  const ref = params.reference || `PAYROLL-${params.periodKey}`;
  const existing = findPostedJournal(ref, "expense");
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `مرتبات الفترة ${params.periodKey}`,
      date: params.date || existing.date,
      lines: balanced,
    });
  }
  return addJournalEntry({
    date: params.date || new Date().toISOString().split("T")[0],
    description: `مرتبات الفترة ${params.periodKey}`,
    reference: ref,
    referenceType: "expense",
    status: "posted",
    lines: balanced,
  });
}

export function getEntriesByReference(reference: string): JournalEntry[] {
  return load().filter((e) => e.reference === reference);
}

/** هل تم إلغاء هذا المرجع مسبقاً بقيد عكسي؟ */
function hasVoidAdjustment(reference: string): boolean {
  return load().some(
    (e) =>
      e.reference === `${reference}-VOID` &&
      e.referenceType === "adjustment" &&
      e.status === "posted"
  );
}

export function findPostedJournal(
  reference: string,
  referenceType: JournalEntry["referenceType"]
): JournalEntry | undefined {
  if (hasVoidAdjustment(reference)) return undefined;
  return load().find(
    (e) =>
      e.reference === reference &&
      e.referenceType === referenceType &&
      e.status === "posted"
  );
}

/** تحديث قيد مرحّل (إعادة تسميع بعد تعديل فاتورة) */
export async function updatePostedJournal(
  id: string,
  patch: Partial<
    Pick<
      JournalEntry,
      "description" | "lines" | "partyId" | "partyName" | "partyType" | "date" | "currency" | "exchangeRate"
    >
  >
): Promise<JournalEntry> {
  const rows = load();
  const before = rows.find((r) => r.id === id);
  if (!before) throw new Error("القيد غير موجود");
  if (before.status !== "posted") throw new Error("لا يمكن تعديل قيد غير مرحّل");
  if (patch.date && isDateLocked(patch.date)) {
    throw new Error("لا يمكن التعديل: الفترة مغلقة محاسبياً");
  }
  const nextLines = patch.lines ? enrichJournalLines(patch.lines) : before.lines;
  const validationError = validateJournalLines(nextLines);
  if (validationError) throw new Error(validationError);
  const updated: JournalEntry = {
    ...before,
    ...patch,
    lines: nextLines,
  };
  assertCashBankNotNegative(updated, id);
  const next = rows.map((r) => (r.id === id ? updated : r));
  await save(next);
  addAccountingAudit({
    entity: "journal_entry",
    entityId: id,
    action: "update",
    by: "system",
    before,
    after: updated,
  });
  return updated;
}

/** إلغاء قيد مرحّل بقيد عكسي (لا يُكرَّر إن وُجد إلغاء سابق) */
export function voidPostedJournalByReference(
  reference: string,
  referenceType: JournalEntry["referenceType"]
): Promise<JournalEntry | null> {
  if (hasVoidAdjustment(reference)) return null;
  const entry = findPostedJournal(reference, referenceType);
  if (!entry) return null;
  const reverseLines = entry.lines.map((l) => ({
    accountCode: l.accountCode,
    accountName: l.accountName,
    debit: l.credit,
    credit: l.debit,
    description: l.description,
    costCenter: l.costCenter,
  }));
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `إلغاء: ${entry.description}`,
    reference: `${reference}-VOID`,
    referenceType: "adjustment",
    status: "posted",
    partyType: entry.partyType,
    partyId: entry.partyId,
    partyName: entry.partyName,
    lines: reverseLines,
  });
}

/** إلغاء فاتورة + قيد السداد المرتبط PAY-{id} */
export function voidInvoiceWithRelatedPayments(
  invoiceId: string,
  kind: "sales" | "purchase"
): void {
  if (kind === "sales") {
    voidPostedJournalByReference(invoiceId, "sales_invoice");
    voidPostedJournalByReference(`PAY-${invoiceId}`, "receipt");
  } else {
    voidPostedJournalByReference(invoiceId, "purchase_invoice");
    voidPostedJournalByReference(`PAY-${invoiceId}`, "payment");
  }
}

/** نقل قيود طرف من معرّف لآخر (دمج عملاء/موردين) */
export async function reassignJournalParty(
  partyType: PartyType,
  fromPartyId: string,
  toPartyId: string,
  toPartyName: string
): Promise<number> {
  const rows = load();
  let count = 0;
  const next = rows.map((e) => {
    if (e.partyType === partyType && e.partyId === fromPartyId) {
      count += 1;
      return { ...e, partyId: toPartyId, partyName: toPartyName };
    }
    return e;
  });
  if (count) await save(next);
  return count;
}

/** إعادة تسميع فاتورة بيع بعد التعديل */
export function repostSalesInvoiceJournal(params: {
  invoiceId: string;
  customer: PartyRef;
  subtotal: number;
  discount?: number;
  tax?: number;
  date?: string;
  statement?: string;
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const subtotal = Math.max(0, Math.round(params.subtotal));
  const discount = Math.max(0, Math.round(params.discount || 0));
  const tax = 0; // الضريبة ملغاة من النظام
  const net = subtotal - discount;
  const total = net + tax;
  const customers = resolveAccountLine(map.customers);
  const sales = resolveAccountLine(map.salesRevenue);
  const discountAcc = resolveAccountLine(map.salesDiscount);
  const vat = resolveAccountLine(map.salesVat);
  const lines: JournalLine[] = [
    { accountCode: customers.code, accountName: customers.name, debit: total, credit: 0, description: params.statement },
    { accountCode: sales.code, accountName: sales.name, debit: 0, credit: subtotal },
  ];
  if (discount > 0) {
    lines.push({ accountCode: discountAcc.code, accountName: discountAcc.name, debit: discount, credit: 0 });
  }
  if (tax > 0) {
    lines.push({ accountCode: vat.code, accountName: vat.name, debit: 0, credit: tax });
  }
  const existing = findPostedJournal(params.invoiceId, "sales_invoice");
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `فاتورة بيع - ${params.customer.name}`,
      partyId: params.customer.id,
      partyName: params.customer.name,
      partyType: "customer",
      date: params.date || existing.date,
      lines,
    });
  }
  return createSalesInvoiceJournal(params);
}

/** إعادة تسميع فاتورة شراء بعد التعديل */
export function repostPurchaseInvoiceJournal(params: {
  invoiceId: string;
  supplier: PartyRef;
  subtotal: number;
  discount?: number;
  tax?: number;
  date?: string;
  statement?: string;
  currency?: string;
  exchangeRate?: number;
  amountForeign?: number;
  invoiceKind?: "local" | "import";
}): Promise<JournalEntry> {
  const map = loadAccountingGovernance().operationMap;
  const subtotal = Math.max(0, Math.round(params.subtotal));
  const discount = Math.min(subtotal, Math.max(0, Math.round(params.discount || 0)));
  const tax = 0; // الضريبة ملغاة من النظام
  const total = Math.max(0, subtotal - discount + tax);
  const clearing = purchaseClearingAccount(params.invoiceKind);
  const vatDebit = resolveAccountLine(map.taxVatDebit);
  const suppliers = resolveAccountLine(map.suppliers);
  const fxNote =
    params.currency && params.currency !== "EGP" && params.exchangeRate
      ? ` | ${params.amountForeign ?? ""} ${params.currency} × ${params.exchangeRate}`
      : "";
  const lines: JournalLine[] = [
    { accountCode: clearing.code, accountName: clearing.name, debit: total, credit: 0, description: params.statement },
  ];
  if (tax > 0) {
    lines.push({ accountCode: vatDebit.code, accountName: vatDebit.name, debit: tax, credit: 0 });
  }
  lines.push({ accountCode: suppliers.code, accountName: suppliers.name, debit: 0, credit: total });
  const existing = findPostedJournal(params.invoiceId, "purchase_invoice");
  if (existing) {
    return updatePostedJournal(existing.id, {
      description: `فاتورة شراء - ${params.supplier.name}${fxNote}`,
      partyId: params.supplier.id,
      partyName: params.supplier.name,
      partyType: "supplier",
      date: params.date || existing.date,
      currency: params.currency,
      exchangeRate: params.exchangeRate,
      lines,
    });
  }
  return createPurchaseInvoiceJournal(params);
}

/**
 * تسميع رجعي: أي فاتورة بيع/شراء بدون قيد مطابق يُنشأ لها قيد الآن،
 * وكذلك سندات التحصيل/السداد المفقودة حتى لو وُجد قيد الفاتورة.
 */
export function syncMissingJournalsFromDocuments(): { created: number; errors: string[] } {
  const errors: string[] = [];
  let created = 0;

  for (const inv of loadSalesInvoiceRows()) {
    if (inv.isReturn || inv.status === "returned") continue;
    const invoiceTotal = inv.subtotal - inv.discount;
    const paid = Number(inv.paidAmount) || (inv.status === "paid" ? invoiceTotal : 0);
    try {
      if (!findPostedJournal(inv.id, "sales_invoice") && !hasVoidAdjustment(inv.id)) {
        createSalesInvoiceJournal({
          invoiceId: inv.id,
          customer: { id: inv.customerId, name: inv.customer },
          subtotal: inv.subtotal,
          discount: inv.discount,
          tax: 0,
          date: inv.date,
          statement: inv.statement || `فاتورة بيع ${inv.id}`,
        });
        created += 1;
      }
      const payRef = `PAY-${inv.id}`;
      if (paid > 0 && !findPostedJournal(payRef, "receipt") && !hasVoidAdjustment(payRef)) {
        createCustomerReceiptJournal({
          customer: { id: inv.customerId, name: inv.customer },
          amount: Math.min(paid, invoiceTotal),
          payTo: "cash",
          reference: payRef,
          date: inv.date,
        });
        created += 1;
      }
    } catch (e) {
      errors.push(`${inv.id}: ${(e as Error).message}`);
    }
  }

  for (const po of loadPurchaseInvoiceRows()) {
    const total = Math.max(
      0,
      po.subtotalEGP - (Number(po.discountEGP) || Number(po.discount) || 0)
    );
    const paid =
      Number((po as { paidAmount?: number }).paidAmount) ||
      (po.status === "paid" ? total : 0);
    try {
      if (!findPostedJournal(po.id, "purchase_invoice") && !hasVoidAdjustment(po.id)) {
        createPurchaseInvoiceJournal({
          invoiceId: po.id,
          supplier: { id: po.supplierId, name: po.supplier },
          subtotal: po.subtotalEGP,
          discount: Number(po.discountEGP) || Number(po.discount) || 0,
          tax: 0,
          date: po.date,
          statement: po.statement || `فاتورة شراء ${po.id}`,
          currency: po.currency,
          exchangeRate: po.exchangeRate,
          invoiceKind: po.invoiceKind || (po.shippingType ? "import" : "local"),
        });
        created += 1;
      }
      const payRef = `PAY-${po.id}`;
      if (paid > 0 && !findPostedJournal(payRef, "payment") && !hasVoidAdjustment(payRef)) {
        createSupplierPaymentJournal({
          supplier: { id: po.supplierId, name: po.supplier },
          amount: Math.min(paid, total),
          payFrom: "bank",
          reference: payRef,
          date: po.date,
        });
        created += 1;
      }
    } catch (e) {
      errors.push(`${po.id}: ${(e as Error).message}`);
    }
  }

  return { created, errors };
}

export const referenceTypeLabels: Record<string, string> = {
  sales_invoice: "فاتورة بيع",
  purchase_invoice: "فاتورة شراء",
  goods_receipt: "إذن استلام",
  cogs: "تكلفة البضاعة المباعة",
  sales_return: "مرتجع مبيعات",
  purchase_return: "مرتجع مشتريات",
  receipt: "سند قبض",
  payment: "سند صرف",
  expense: "مصروف",
  transfer: "تحويل",
  manual: "قيد يدوي",
};
