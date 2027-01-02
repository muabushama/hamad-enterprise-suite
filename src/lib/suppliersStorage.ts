import { isSeedDataDisabled, markSystemDataActive } from "@/lib/systemDataBackup";
import { loadCatalog } from "@/lib/productCatalogStorage";
import { fromEGP, toEGP } from "@/lib/currencyRatesStorage";
import { adjustHybridSupplierWallet } from "@/lib/hybridPartyWallet";
import { readBusinessRaw, writeBusinessRaw } from "@/lib/erpStore";

const KEY = "erp_suppliers_v1";

export type SupplierCustomField = { id: string; label: string; value: string };

export type Supplier = {
  id: string;
  name: string;
  /** كود المورد الخاص — مثال: et123 */
  codePrefix?: string;
  /** الرقم التسلسلي التالي لمنتجات هذا المورد */
  nextProductSeq?: number;
  country: string;
  phone: string;
  currency: string;
  /** الرصيد الافتتاحي المعروض (يُحسب الرصيد الحيّ من القيود) */
  balance: string;
  status: string;
  title?: string;
  middleName?: string;
  contactPerson?: string;
  activityName?: string;
  phone2?: string;
  email?: string;
  taxNumber?: string;
  commercialReg?: string;
  openingBalance?: string;
  /** رصيد مقدّم عند المورد (فائض سداد) — يُخصم من فواتير لاحقة */
  walletBalance?: number;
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
  /** الدولة (منفصلة عن البلد) */
  nation?: string;
  location1?: string;
  location2?: string;
  /** لينك أو إحداثيات موقع المورد على خرائط جوجل */
  mapsUrl?: string;
  postalCode?: string;
  shippingAddress?: string;
  shippingAddress2?: string;
  bankAccount1?: string;
  bankName1?: string;
  bankBranch1?: string;
  bankAccount2?: string;
  bankName2?: string;
  bankBranch2?: string;
  /** حتى 10 حقول مخصصة */
  customFields?: SupplierCustomField[];
  /** معرفات العلامات التجارية المرتبطة بهذا المورد (تعدد مسموح) */
  brandIds?: string[];
  /** معرفات وحدات المورد من صفحة الوحدات (تعدد مسموح) */
  unitIds?: string[];
  /** مجموعة طريقة التوريد */
  supplierGroup?: string;
};

export function emptySupplierCustomSlots(count = 10): SupplierCustomField[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `sf-empty-${i + 1}`,
    label: "",
    value: "",
  }));
}

export const DEFAULT_SUPPLIERS: Supplier[] = [
  { id: "SUP-001", name: "Guangzhou Trading Co.", country: "الصين", phone: "+86 20 1234", currency: "USD", balance: "0", openingBalance: "0", status: "active" },
  { id: "SUP-002", name: "Istanbul Metals Ltd.", country: "تركيا", phone: "+90 212 5678", currency: "EUR", balance: "0", openingBalance: "0", status: "active" },
  { id: "SUP-003", name: "Mumbai Exports Pvt.", country: "الهند", phone: "+91 22 9012", currency: "USD", balance: "0", openingBalance: "0", status: "active" },
  { id: "SUP-004", name: "Milan Fashion Group", country: "إيطاليا", phone: "+39 02 3456", currency: "EUR", balance: "0", openingBalance: "0", status: "inactive" },
];

export function loadSuppliers(fallback: Supplier[] = DEFAULT_SUPPLIERS): Supplier[] {
  try {
    const raw = readBusinessRaw(KEY);
    if (!raw) return isSeedDataDisabled() ? [] : fallback;
    const parsed = JSON.parse(raw) as Supplier[];
    if (!Array.isArray(parsed)) return isSeedDataDisabled() ? [] : fallback;
    if (parsed.length === 0) return [];
    return normalizeSuppliers(parsed);
  } catch {
    return isSeedDataDisabled() ? [] : fallback;
  }
}

export function saveSuppliers(rows: Supplier[]) {
  if (rows.length > 0) markSystemDataActive();
  return writeBusinessRaw(KEY, JSON.stringify(rows));
}

export function nextSupplierId(rows: Supplier[], reservedIds: string[] = []): string {
  let max = 0;
  const consider = (id: string | undefined) => {
    if (!id) return;
    const m = /^SUP-(\d+)$/i.exec(id);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  };
  for (const r of rows) consider(r.id);
  for (const id of reservedIds) consider(id);
  for (const seed of DEFAULT_SUPPLIERS) consider(seed.id);
  return `SUP-${String(max + 1).padStart(3, "0")}`;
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

function normalizeSuppliers(rows: Supplier[]): Supplier[] {
  return rows.map((s) => {
    let next: Supplier = { ...s, walletBalance: Math.max(0, Number(s.walletBalance) || 0) };
    if (next.codePrefix?.trim()) {
      next = {
        ...next,
        codePrefix: normalizeSupplierCodePrefix(next.codePrefix),
        nextProductSeq: next.nextProductSeq ?? 1,
      };
    }
    return next;
  });
}

export function getSupplierOpening(s: Supplier): number {
  return parseOpeningAmount(s.openingBalance) ?? 0;
}

/** الافتتاحي بالجنيه — عشان الدفتر لا يخلط دولار بجنيه */
export function getSupplierOpeningEgp(s: Supplier): number {
  return toEGP(getSupplierOpening(s), s.currency || "EGP");
}

/** رصيد مقدّم عند المورد (فائض سداد) — مرآة محفظة العميل */
export function getSupplierWallet(s: Supplier): number {
  return Math.max(0, Number(s.walletBalance) || 0);
}

/** إضافة/خصم من رصيد المورد المقدّم — يرجّع الرصيد بعد التعديل */
export function adjustSupplierWallet(supplierId: string, delta: number): number {
  const rows = loadSuppliers();
  const hit = rows.some((s) => s.id === supplierId);
  if (!hit) {
    const hybrid = adjustHybridSupplierWallet(supplierId, delta);
    return hybrid ?? 0;
  }
  let nextWallet = 0;
  const next = rows.map((s) => {
    if (s.id !== supplierId) return s;
    nextWallet = Math.max(0, Math.round((Number(s.walletBalance) || 0) + delta));
    return { ...s, walletBalance: nextWallet };
  });
  saveSuppliers(next);
  return nextWallet;
}

export function convertSupplierOpening(amount: number, fromCurrency: string, toCurrency: string): number {
  if ((fromCurrency || "EGP") === (toCurrency || "EGP")) return amount;
  return fromEGP(toEGP(amount, fromCurrency || "EGP"), toCurrency || "EGP");
}

export function normalizeSupplierCodePrefix(raw: string): string {
  return raw.replace(/\s+/g, "").toLowerCase();
}

export function isSupplierCodePrefixTaken(prefix: string, excludeId?: string): boolean {
  const needle = normalizeSupplierCodePrefix(prefix);
  if (!needle) return false;
  return loadSuppliers().some(
    (s) => s.id !== excludeId && normalizeSupplierCodePrefix(s.codePrefix || "") === needle
  );
}

/** أعلى رقم تسلسلي مستخدم في أكواد المنتجات لهذا البادئة (من الكتالوج) */
function maxUsedProductSeqForPrefix(prefix: string): number {
  const rows = loadCatalog([]);
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`, "i");
  let max = 0;
  for (const p of rows) {
    for (const code of [p.sku, p.warehouseSku]) {
      if (!code) continue;
      const m = re.exec(String(code).trim());
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
  }
  return max;
}

function ensureNextProductSeq(s: Supplier): number {
  const prefix = normalizeSupplierCodePrefix(s.codePrefix || "");
  if (!prefix) return s.nextProductSeq ?? 1;
  const fromStore = s.nextProductSeq ?? 1;
  const fromCatalog = maxUsedProductSeqForPrefix(prefix) + 1;
  return Math.max(fromStore, fromCatalog, 1);
}

function formatSupplierProductCode(prefix: string, seq: number): string {
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

/** نظرة على كود المنتج التالي بدون استهلاك الرقم التسلسلي */
export function peekSupplierProductCode(supplierId: string): string {
  const s = loadSuppliers().find((x) => x.id === supplierId);
  if (!s) throw new Error("المورد غير موجود");
  if (!s.codePrefix?.trim()) throw new Error("المورد ليس له كود خاص — أضف الكود من صفحة الموردين أولاً");
  const prefix = normalizeSupplierCodePrefix(s.codePrefix);
  const seq = ensureNextProductSeq(s);
  return formatSupplierProductCode(prefix, seq);
}

/** توليد كود منتج تلقائي من كود المورد + تسلسل (ويزيد العداد) */
export function allocateSupplierProductCode(supplierId: string): string {
  const rows = loadSuppliers();
  const idx = rows.findIndex((s) => s.id === supplierId);
  if (idx < 0) throw new Error("المورد غير موجود");
  const s = rows[idx];
  if (!s.codePrefix?.trim()) throw new Error("المورد ليس له كود خاص — أضف الكود من صفحة الموردين أولاً");
  const prefix = normalizeSupplierCodePrefix(s.codePrefix);
  const seq = ensureNextProductSeq(s);
  const code = formatSupplierProductCode(prefix, seq);
  rows[idx] = { ...s, codePrefix: prefix, nextProductSeq: seq + 1 };
  saveSuppliers(rows);
  return code;
}
