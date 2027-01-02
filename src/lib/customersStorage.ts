import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { adjustHybridCustomerWallet } from "@/lib/hybridPartyWallet";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_customers_v1";

export type CustomerCustomField = { id: string; label: string; value: string };

export type Customer = {
  id: string;
  name: string;
  type: string;
  category: string;
  phone: string;
  /** رقم فيسبوك أو رابط */
  facebook?: string;
  /** الرصيد الافتتاحي المعروض (يُحسب الرصيد الحيّ من القيود) */
  balance: string;
  status: string;
  salesperson: string;
  currency?: string;
  title?: string;
  middleName?: string;
  lastName?: string;
  group?: string;
  activityName?: string;
  phone2?: string;
  email?: string;
  taxNumber?: string;
  commercialReg?: string;
  openingBalance?: string;
  /** كاش | آجل */
  dealMethod?: string;
  /** شهري | يومي */
  payPeriod?: string;
  /** يومي | أسبوعي | شهري */
  alertPeriod?: string;
  creditLimit?: string;
  address1?: string;
  addressLine?: string;
  city?: string;
  country?: string;
  /** الدولة (منفصلة عن البلد) */
  nation?: string;
  location1?: string;
  location2?: string;
  postalCode?: string;
  shippingAddress?: string;
  shippingAddress2?: string;
  /** لينك أو إحداثيات موقع العميل على خرائط جوجل */
  mapsUrl?: string;
  /** رصيد محفظة العميل (فائض مدفوعات) بالجنيه */
  walletBalance?: number;
  bankAccount1?: string;
  bankName1?: string;
  bankBranch1?: string;
  bankAccount2?: string;
  bankName2?: string;
  bankBranch2?: string;
  /** حتى 10 حقول مخصصة */
  customFields?: CustomerCustomField[];
  /** عميل أُنشئ أو باع من نقطة البيع */
  source?: "sales" | "pos";
};

export function emptyCustomerCustomSlots(count = 10): CustomerCustomField[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `cf-empty-${i + 1}`,
    label: "",
    value: "",
  }));
}

export const DEFAULT_CUSTOMERS: Customer[] = [
  { id: "C-001", name: "شركة النور للتجارة", type: "B2B", category: "جملة", phone: "01012345678", balance: "45,000", openingBalance: "45000", status: "active", salesperson: "أحمد محمد" },
  { id: "C-002", name: "مؤسسة الأمل", type: "B2B", category: "نصف جملة", phone: "01112345678", balance: "0", openingBalance: "0", status: "active", salesperson: "محمود علي" },
  { id: "C-003", name: "محلات السلام", type: "B2C", category: "قطاعي", phone: "01212345678", balance: "0", openingBalance: "0", status: "active", salesperson: "أحمد محمد" },
  { id: "C-004", name: "شركة المستقبل", type: "B2B", category: "جملة الجملة", phone: "01512345678", balance: "0", openingBalance: "0", status: "inactive", salesperson: "خالد حسن" },
  { id: "C-005", name: "ورشة الفنون", type: "B2C", category: "ورش", phone: "01012345999", balance: "12,000", openingBalance: "12000", status: "active", salesperson: "محمود علي" },
  { id: "C-006", name: "مصنع الإتقان", type: "ورش", category: "ورش", phone: "01099887766", balance: "0", openingBalance: "0", status: "active", salesperson: "محمود علي" },
];

export function loadCustomers(fallback: Customer[] = DEFAULT_CUSTOMERS): Customer[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as Customer[];
    if (!Array.isArray(parsed)) return isSeedDataDisabled() ? [] : fallback;
    if (parsed.length === 0) return [];
    return normalizeCustomers(parsed);
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveCustomers(rows: Customer[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextCustomerId(rows: Customer[], reservedIds: string[] = []): string {
  let max = 0;
  const consider = (id: string) => {
    const m = /^C-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const r of rows) consider(r.id);
  for (const id of reservedIds) consider(id);
  return `C-${String(max + 1).padStart(3, "0")}`;
}

function parseOpeningAmount(value: string | undefined): number | null {
  const normalized = String(value ?? "")
    .trim()
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[^\d.-]/g, "");
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeCustomers(rows: Customer[]): Customer[] {
  return rows.map((c) => {
    const hasExplicitOpening =
      c.openingBalance !== undefined && String(c.openingBalance).trim() !== "";
    // لو الرصيد الافتتاحي مُعرَّف صراحة (حتى لو صفر) — لا ننسخ balance الحيّ فوقه
    if (hasExplicitOpening) {
      return { ...c, walletBalance: Math.max(0, Number(c.walletBalance) || 0) };
    }
    const balance = parseOpeningAmount(c.balance);
    if (balance !== null && Math.abs(balance) > 0.001) {
      return { ...c, openingBalance: String(balance), walletBalance: Math.max(0, Number(c.walletBalance) || 0) };
    }
    return { ...c, openingBalance: "0", walletBalance: Math.max(0, Number(c.walletBalance) || 0) };
  });
}

/** الرصيد الافتتاحي كما أدخله المستخدم — الموجب يعني له (دائن) */
export function getCustomerOpening(c: Customer): number {
  const opening = parseOpeningAmount(c.openingBalance);
  if (opening !== null) return opening;
  // توافق قديم: عملاء بلا openingBalance فقط
  if (c.openingBalance === undefined || c.openingBalance === null) {
    return parseOpeningAmount(c.balance) ?? 0;
  }
  return 0;
}

/**
 * قيمة الافتتاحي داخل دفتر المدينين:
 * الموجب في الفورم = ليه فيُطرح من عليه (إشارة سالبة في AR).
 */
export function customerArOpening(customerOrOpening: Customer | number): number {
  const opening = typeof customerOrOpening === "number" ? customerOrOpening : getCustomerOpening(customerOrOpening);
  return -opening;
}

export function getCustomerWallet(c: Customer): number {
  return Math.max(0, Number(c.walletBalance) || 0);
}

/** إضافة/خصم من محفظة العميل (فائض دفع) */
export function adjustCustomerWallet(customerId: string, delta: number): number {
  const rows = loadCustomers();
  const hit = rows.some((c) => c.id === customerId);
  if (!hit) {
    const hybrid = adjustHybridCustomerWallet(customerId, delta);
    return hybrid ?? 0;
  }
  let nextWallet = 0;
  const next = rows.map((c) => {
    if (c.id !== customerId) return c;
    nextWallet = Math.max(0, Math.round((Number(c.walletBalance) || 0) + delta));
    return { ...c, walletBalance: nextWallet };
  });
  saveCustomers(next);
  return nextWallet;
}

/**
 * ملخص حساب العميل:
 * - owedByCustomer (عليه): رصيد مدين من الفواتير − التحصيلات
 * - owedToCustomer (له): رصيد دائن من القيود + رصيد المحفظة (فائض دفع)
 */
export function getCustomerAccountSummary(
  customer: Customer,
  arBalance: number
): { owedByCustomer: number; owedToCustomer: number; wallet: number; arBalance: number } {
  const wallet = getCustomerWallet(customer);
  const owedByCustomer = Math.max(0, Math.round(arBalance));
  const arCredit = Math.max(0, Math.round(-arBalance));
  const owedToCustomer = arCredit + wallet;
  return { owedByCustomer, owedToCustomer, wallet, arBalance: Math.round(arBalance) };
}
