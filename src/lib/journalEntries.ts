// Journal Entries System - القيود المحاسبية

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  reference: string;
  referenceType: "sales_invoice" | "purchase_invoice" | "receipt" | "payment" | "expense" | "transfer" | "manual";
  lines: JournalLine[];
  createdAt: string;
  status: "posted" | "draft";
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  description?: string;
}

// Global journal entries store
let journalEntries: JournalEntry[] = [
  {
    id: "JE-001",
    date: "2026-03-28",
    description: "فاتورة بيع - شركة النور للتجارة",
    reference: "INV-001",
    referenceType: "sales_invoice",
    lines: [
      { accountCode: "1.1.3", accountName: "العملاء", debit: 45000, credit: 0 },
      { accountCode: "4.1", accountName: "المبيعات", debit: 0, credit: 39130 },
      { accountCode: "2.1.2", accountName: "ضريبة القيمة المضافة", debit: 0, credit: 5870 },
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
    lines: [
      { accountCode: "1.1.3", accountName: "العملاء", debit: 128500, credit: 0 },
      { accountCode: "4.1", accountName: "المبيعات", debit: 0, credit: 111739 },
      { accountCode: "2.1.2", accountName: "ضريبة القيمة المضافة", debit: 0, credit: 16761 },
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
    lines: [
      { accountCode: "5.1.1", accountName: "مشتريات", debit: 1225000, credit: 0 },
      { accountCode: "2.1.1", accountName: "الموردين", debit: 0, credit: 1225000 },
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
      { accountCode: "5.2.1", accountName: "مرتبات وأجور", debit: 150000, credit: 0 },
      { accountCode: "1.1.1", accountName: "الخزنة", debit: 0, credit: 150000 },
    ],
    createdAt: "2026-03-25T11:00:00",
    status: "posted",
  },
  {
    id: "JE-005",
    date: "2026-03-28",
    description: "تحصيل من عميل - شركة النور للتجارة",
    reference: "RCV-001",
    referenceType: "receipt",
    lines: [
      { accountCode: "1.1.2", accountName: "البنك", debit: 45000, credit: 0 },
      { accountCode: "1.1.3", accountName: "العملاء", debit: 0, credit: 45000 },
    ],
    createdAt: "2026-03-28T15:00:00",
    status: "posted",
  },
];

let nextId = 6;

export function getJournalEntries(): JournalEntry[] {
  return [...journalEntries];
}

export function addJournalEntry(entry: Omit<JournalEntry, "id" | "createdAt">): JournalEntry {
  const newEntry: JournalEntry = {
    ...entry,
    id: `JE-${String(nextId++).padStart(3, "0")}`,
    createdAt: new Date().toISOString(),
  };
  journalEntries = [newEntry, ...journalEntries];
  return newEntry;
}

export function deleteJournalEntry(id: string) {
  journalEntries = journalEntries.filter(e => e.id !== id);
}

// Auto journal entry for sales invoice
export function createSalesInvoiceJournal(invoiceId: string, customer: string, amount: number, taxRate = 0.13): JournalEntry {
  const netAmount = Math.round(amount / (1 + taxRate));
  const taxAmount = amount - netAmount;
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `فاتورة بيع - ${customer}`,
    reference: invoiceId,
    referenceType: "sales_invoice",
    status: "posted",
    lines: [
      { accountCode: "1.1.3", accountName: "العملاء", debit: amount, credit: 0 },
      { accountCode: "4.1", accountName: "المبيعات", debit: 0, credit: netAmount },
      { accountCode: "2.1.2", accountName: "ضريبة القيمة المضافة", debit: 0, credit: taxAmount },
    ],
  });
}

// Auto journal entry for purchase invoice
export function createPurchaseInvoiceJournal(invoiceId: string, supplier: string, amountEGP: number): JournalEntry {
  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `فاتورة شراء - ${supplier}`,
    reference: invoiceId,
    referenceType: "purchase_invoice",
    status: "posted",
    lines: [
      { accountCode: "5.1.1", accountName: "مشتريات", debit: amountEGP, credit: 0 },
      { accountCode: "2.1.1", accountName: "الموردين", debit: 0, credit: amountEGP },
    ],
  });
}

// Auto journal for expense
export function createExpenseJournal(expenseId: string, category: string, amount: number, payFrom: "cash" | "bank" = "cash"): JournalEntry {
  const expenseAccounts: Record<string, { code: string; name: string }> = {
    "إيجار": { code: "5.2.2", name: "إيجار" },
    "مرتبات": { code: "5.2.1", name: "مرتبات وأجور" },
    "كهرباء ومياه": { code: "5.2.3", name: "كهرباء ومياه" },
    "تسويق": { code: "5.3.1", name: "تسويق وإعلان" },
    "صيانة": { code: "5.4.1", name: "صيانة" },
    "نقل وشحن": { code: "5.4.2", name: "نقل وشحن" },
    "مصروفات بنكية": { code: "5.6", name: "مصروفات بنكية" },
  };
  const expAcc = expenseAccounts[category] || { code: "5.4.1", name: category };
  const payAcc = payFrom === "cash" ? { code: "1.1.1", name: "الخزنة" } : { code: "1.1.2", name: "البنك" };

  return addJournalEntry({
    date: new Date().toISOString().split("T")[0],
    description: `مصروف - ${category}`,
    reference: expenseId,
    referenceType: "expense",
    status: "posted",
    lines: [
      { accountCode: expAcc.code, accountName: expAcc.name, debit: amount, credit: 0 },
      { accountCode: payAcc.code, accountName: payAcc.name, debit: 0, credit: amount },
    ],
  });
}

export function getEntriesByReference(reference: string): JournalEntry[] {
  return journalEntries.filter(e => e.reference === reference);
}

export const referenceTypeLabels: Record<string, string> = {
  sales_invoice: "فاتورة بيع",
  purchase_invoice: "فاتورة شراء",
  receipt: "سند قبض",
  payment: "سند صرف",
  expense: "مصروف",
  transfer: "تحويل",
  manual: "قيد يدوي",
};
